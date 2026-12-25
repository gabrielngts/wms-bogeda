"""As regras de um produto: nome e SKU únicos, códigos de barra, lugar na bodega."""
import uuid

from django.db import transaction
from django.db.models.functions import Lower

from ..models import Bodega, Codigo, Contacto, Documento, Linea, Producto, ProductoBodega, Saldo
from ..nucleo import validar as v
from ..nucleo.base import anotar, bodega_actual, cambiar, mio, otro_igual, sin_costo, tocar, turno
from ..nucleo.idioma import t
from ..nucleo.validar import Aviso
from ..stock import consultas, motor


def buscar(usuario, pk):
    return mio(usuario, Producto.objects.select_related("proveedor"), pk, "Ese producto")


def ficha(usuario, p):
    e, stock = usuario.empresa, consultas.stock(p.empresa_id, p.pk)
    normales = [s for s in stock if s["tipo"] == Bodega.NORMAL]
    total = {k: sum(s[k] for s in normales)
             for k in ("fisico", "reservado", "por_llegar", "vencido", "disponible")}
    salida30 = sum(s.pop("salida30") for s in stock)
    neto = p.precio / (1 + e.iva / 100)  # só para a margem
    return sin_costo(usuario, {
        "id": p.pk, "sku": p.sku, "nombre": p.nombre, "categoria": p.categoria,
        "unidad": p.unidad, "precio": p.precio, "activo": p.activo, "costo": p.costo,
        "controla_lote": p.controla_lote, "lotes": consultas.lotes(e.pk, p.pk) if p.controla_lote else [],
        "margen": round((neto - p.costo) / neto * 100) if neto and p.costo else None,
        "valor": v.redondear(sum(s["fisico"] for s in stock) * p.costo),
        "proveedor": {"id": p.proveedor.pk, "nombre": p.proveedor.nombre} if p.proveedor else None,
        "codigos": list(p.codigos.values("codigo", "factor")),
        "stock": stock, "total": total,
        "dias": int(total["disponible"] / (salida30 / 30))
        if salida30 > 0 and total["disponible"] > 0 else None,
    })


def crear(usuario, datos):
    with transaction.atomic():
        empresa = turno(usuario)
        p = Producto(empresa=empresa, **_leer(usuario, {"nombre": None, **datos}))
        p.sku = p.sku or _sku_libre(empresa.pk)
        p.save()
        _guardar_codigos(usuario, p, datos.get("codigos") or [])
        _guardar_lugar(usuario, p, datos)
        tocar(empresa, [p.pk])
        if v.numero(datos.get("stock") or 0, "cuántos hay"):
            if p.controla_lote:
                raise Aviso("Con vencimiento, lo que hay se registra con una entrada: pide el lote.")
            motor.registrar(usuario, {
                "uid": str(uuid.uuid4()), "tipo": "ENTRADA", "motivo": "SALDO_INICIAL",
                "bodega": bodega_actual(usuario, datos).pk,
                "lineas": [{"producto": p.pk, "cantidad": datos["stock"], "costo": datos.get("costo")}]})
            p.refresh_from_db()
    return p


def modificar(usuario, pk, datos):
    with transaction.atomic():
        empresa = turno(usuario)
        p = buscar(usuario, pk)
        cambios = _leer(usuario, datos, p)
        if "activo" in datos:
            cambios["activo"] = v.si_no(datos["activo"], "activo")
            if p.activo and not cambios["activo"]:
                _se_puede_desactivar(p)
        if cambios.get("unidad") == "UN" and p.unidad != "UN":
            if any(s.cantidad % 1 for s in Saldo.objects.filter(producto=p)):
                raise Aviso("Hay stock con decimales. Ajústalo antes de pasar a unidades.", 409)
        cambiar(usuario, p, cambios)
        if "codigos" in datos:
            _guardar_codigos(usuario, p, datos["codigos"] or [])
        _guardar_lugar(usuario, p, datos)
        tocar(empresa, [p.pk])
    return p


def _se_puede_desactivar(p):
    if Saldo.objects.filter(producto=p).exclude(cantidad=0).exists():
        raise Aviso("Todavía hay stock. Déjalo en cero antes de desactivarlo.", 409)
    if Linea.objects.filter(producto=p, documento__estado=Documento.PENDIENTE).exists():
        raise Aviso("Está en un pedido, una compra o un conteo que sigue abierto.", 409)


def _leer(usuario, datos, p=None):
    c = v.campos(
        datos, nombre=(v.texto, "el nombre", 160, True), categoria=(v.texto, "la categoría", 60),
        unidad=(v.opcion, Producto.UNIDADES, "Elige cómo se mide el producto."),
        controla_lote=(v.si_no, "el vencimiento"))
    if "nombre" in c and (not p or c["nombre"].lower() != p.nombre.lower()):
        # Dois iguais na lista ninguém distingue. E tentar de novo após um corte não cria outro.
        otro = otro_igual(usuario, Producto.objects, p, nombre__iexact=c["nombre"])
        if otro:
            texto = "Ya tienes {nombre} (SKU {sku})." if otro.activo else "Ya tienes {nombre}, desactivado (SKU {sku})."
            raise Aviso(t(texto, nombre=otro.nombre, sku=otro.sku),
                        409, "repetido", producto=otro.pk)
    if "precio" in datos:
        c["precio"] = v.pesos(datos["precio"] or 0, "el precio")
        if not usuario.es_admin and c["precio"] != (p.precio if p else 0):
            raise Aviso("Solo el administrador puede cambiar precios.", 403)
    if "proveedor" in datos:
        c["proveedor"] = datos["proveedor"] and mio(
            usuario, Contacto.objects, v.entero(datos["proveedor"], "el proveedor"), "Ese proveedor") or None
    if "sku" in datos and (datos["sku"] or p):
        c["sku"] = v.texto(datos["sku"], "el SKU", 40, obligatorio=True)
        otro = otro_igual(usuario, Producto.objects, p, sku__iexact=c["sku"])
        if otro:
            raise Aviso(t("Ese SKU ya es de {nombre}.", nombre=otro.nombre), 409)
        ajeno = _codigo_ajeno(usuario, p, [c["sku"]])
        if ajeno:
            raise Aviso(t("Ese SKU es un código de barra de {nombre}.", nombre=ajeno.producto.nombre), 409)
    if "controla_lote" in c and c["controla_lote"] != bool(p and p.controla_lote):
        if c["controla_lote"] and not usuario.empresa.usa_lotes:
            raise Aviso("Esta empresa no usa lotes. Los activa el soporte de Bodega.")
        if not c["controla_lote"] and Saldo.objects.filter(producto=p).exclude(lote="").exclude(cantidad=0):
            raise Aviso("Todavía hay lotes con stock. Déjalos en cero antes de quitar el vencimiento.", 409)
    return c


def _codigo_ajeno(usuario, p, codigos):
    """O primeiro destes códigos que já é de outro produto."""
    iguales = [x for c in codigos for x in v.mismo_codigo(c)]
    return Codigo.objects.filter(empresa_id=usuario.empresa_id, codigo__in=iguales).exclude(
        producto=p).select_related("producto").first()


def _guardar_codigos(usuario, p, crudos):
    nuevos = {}
    for x in v.lista(crudos, "códigos", 30):
        codigo = v.texto(x.get("codigo"), "el código", 60)
        if not codigo:
            continue
        factor = v.positivo(x.get("factor", 1), "la caja")
        if set(v.mismo_codigo(codigo)) & set(nuevos):
            raise Aviso(t("El código {codigo} está dos veces.", codigo=codigo))
        nuevos[codigo] = factor
    actuales = {c.codigo: c.factor for c in p.codigos.all()}
    if actuales == nuevos:
        return
    otro = Producto.objects.filter(empresa_id=p.empresa_id).exclude(pk=p.pk).annotate(llano=Lower("sku")).filter(
        llano__in=[c.lower() for c in nuevos]).first()
    if otro:
        raise Aviso(t("El código {sku} es el SKU de {nombre}.", sku=otro.sku, nombre=otro.nombre), 409)
    ajeno = _codigo_ajeno(usuario, p, nuevos)
    if ajeno:
        raise Aviso(t("El código {codigo} ya es de {nombre}.", codigo=ajeno.codigo, nombre=ajeno.producto.nombre), 409, "codigo_ajeno",
                    producto=ajeno.producto_id)
    p.codigos.all().delete()
    Codigo.objects.bulk_create(
        Codigo(empresa_id=p.empresa_id, producto=p, codigo=c, factor=f) for c, f in nuevos.items())
    if actuales:
        anotar(usuario, "codigos", p, *({k: str(n) for k, n in x.items()} for x in (actuales, nuevos)))


def _guardar_lugar(usuario, p, datos):
    """Local, mínimo e máximo valem para uma bodega."""
    lugar = v.campos(datos, ubicacion=(v.texto, "la ubicación", 40), minimo=(_limite, "el mínimo"),
                     maximo=(_limite, "el máximo"))
    if not lugar:
        return
    b = bodega_actual(usuario, datos)
    antes = ProductoBodega.objects.filter(producto=p, bodega=b).values("ubicacion", "minimo", "maximo").first()
    lugar = {"minimo": 0, "maximo": 0, **(antes or {}), **lugar}
    if lugar["maximo"] and lugar["maximo"] < lugar["minimo"]:
        raise Aviso("El máximo no puede ser menor que el mínimo.")
    ProductoBodega.objects.update_or_create(producto=p, bodega=b, defaults=lugar)


def _limite(valor, campo):
    return v.numero(valor or 0, campo)


def _sku_libre(empresa_id):
    n = Producto.objects.filter(empresa_id=empresa_id).count() + 1
    while Producto.objects.filter(empresa_id=empresa_id, sku=f"P{n:04d}").exists():
        n += 1
    return f"P{n:04d}"
