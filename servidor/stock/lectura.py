"""O que a tela mandou vira documento e linhas. Aqui se confere tudo antes de tocar no saldo."""
from datetime import datetime, timedelta
from decimal import Decimal

from django.utils import timezone

from ..models import Bodega, Contacto, Documento, Linea, Producto, Saldo
from ..nucleo import validar as v
from ..nucleo.base import bodega_de
from ..nucleo.idioma import t
from ..nucleo.validar import Aviso
from .libro import CERO, nuevo_documento

D = Documento
MOTIVOS = {
    D.ENTRADA: ("COMPRA", "SALDO_INICIAL"),
    D.SALIDA: ("VENTA", "CONSUMO", "MERMA", "DEV_PROVEEDOR"),
    D.TRASLADO: ("TRASLADO",),
    D.AJUSTE: ("ROTO", "PERDIDA", "ERROR", "OTRO"),
}


def leer_documento(empresa, usuario, uid, datos):
    """Cria o documento com as linhas. Ainda não move nada. Devolve (documento, linhas)."""
    tipo = v.opcion(datos.get("tipo"), MOTIVOS, "Tipo de movimiento desconocido.")
    if tipo == D.AJUSTE and not (usuario.es_admin or empresa.bodega_ajusta):
        raise Aviso("Solo el administrador puede ajustar.", 403)
    motivo = v.opcion(datos.get("motivo"), MOTIVOS[tipo], "Falta el motivo.", codigo="motivo")

    bodega = bodega_de(usuario, datos.get("bodega"), normal=False)
    if bodega.tipo == Bodega.DANADOS and motivo in ("VENTA", "CONSUMO", "COMPRA", "SALDO_INICIAL"):
        raise Aviso(t("La bodega {nombre} no se usa para esto.", nombre=bodega.nombre))
    destino = None
    if tipo == D.TRASLADO:
        destino = bodega_de(usuario, datos.get("destino"), "la bodega de destino", normal=False)
        if destino.pk == bodega.pk:
            raise Aviso("Elige dos bodegas distintas.", codigo="misma_bodega")

    contacto = None
    if datos.get("contacto"):
        contacto = Contacto.objects.filter(empresa=empresa, pk=v.entero(datos["contacto"], "el contacto")).first()
        # Sem sinal, ninguém sabia que o contato tinha sido desativado. O que aconteceu se registra.
        if not contacto or not (contacto.activo or datos.get("sin_senal") is True):
            raise Aviso("Ese contacto no existe.", 404)

    nota = v.texto(datos.get("nota"), "la nota", 300)
    if motivo == "OTRO" and not nota:
        raise Aviso("Escribe el motivo del ajuste.", codigo="motivo")
    externo = v.texto(datos.get("externo"), "el número de documento", 40)
    pendiente = datos.get("pendiente") is True
    if pendiente:
        if not empresa.usa_pedidos or motivo not in ("VENTA", "COMPRA"):
            raise Aviso("Esto no se puede dejar pendiente. Revisa las opciones de la empresa.")
        if motivo == "VENTA" and not contacto:
            raise Aviso("Elige el cliente del pedido.", codigo="cliente")
    if motivo == "COMPRA":
        factura_repetida(contacto, externo, datos)

    doc = nuevo_documento(
        usuario, tipo, motivo, uid=uid, bodega=bodega, destino=destino, contacto=contacto, externo=externo,
        nota=nota, fecha=cuando(datos), estado=D.PENDIENTE if pendiente else D.BORRADOR,
        entrega=v.dia(datos["entrega"], "la entrega") if pendiente and datos.get("entrega") else None,
    )
    return doc, Linea.objects.bulk_create(_leer_lineas(usuario, doc, datos))


def factura_repetida(contacto, externo, datos):
    if not contacto or not externo or datos.get("confirmar") is True:
        return
    otra = D.objects.filter(contacto=contacto, externo=externo, motivo="COMPRA", estado=D.CERRADO).first()
    if otra:
        dia = timezone.localtime(otra.fecha).strftime("%d-%m")
        raise Aviso(t("Ya registraste la factura {externo} de {nombre} el {dia}. ¿Es otra?",
                      externo=externo, nombre=contacto.nombre, dia=dia), 409, "repetida")


def cuando(datos):
    """Só o que foi feito sem sinal traz data própria."""
    return hora_del_aparato(datos.get("fecha")) if datos.get("sin_senal") is True else timezone.now()


def hora_del_aparato(valor):
    """Hora anotada pelo celular. Futura, velha demais ou ilegível vira a de agora."""
    ahora = timezone.now()
    try:
        fecha = datetime.fromisoformat(valor)
    except (TypeError, ValueError):
        return ahora
    if timezone.is_naive(fecha) or not ahora - timedelta(days=30) <= fecha <= ahora:
        return ahora
    return fecha


# ---------------------------------------------------------------- linhas


def _pares(empresa_id, datos):
    """Cada linha crua com o seu produto. Produto de outra empresa vem como None."""
    crudas = v.lista(datos.get("lineas"), "productos")
    ids = [v.entero(x.get("producto"), "el producto") for x in crudas]
    productos = Producto.objects.filter(empresa_id=empresa_id).in_bulk(ids)
    return [(x, productos.get(pid)) for x, pid in zip(crudas, ids)]


def _leer_lineas(usuario, doc, datos):
    lineas, vistas, pares = [], set(), _pares(doc.empresa_id, datos)
    conocidos = lotes_de(p for _, p in pares) if doc.tipo == D.ENTRADA else {}
    for cruda, p in pares:
        if not p:
            raise Aviso("Ese producto no existe.", 404)
        if not p.activo and doc.tipo != D.AJUSTE and datos.get("sin_senal") is not True:
            raise Aviso(t("{nombre} está desactivado.", nombre=p.nombre))
        x = Linea(documento=doc, producto=p, lote=v.texto(cruda.get("lote"), "el lote", 40))
        if doc.tipo == D.AJUSTE:
            x.hecha = v.numero(cruda.get("hecha"), p.nombre)
            x.sistema = v.numero(cruda.get("sistema"), p.nombre, minimo=-v.TOPE)
        else:
            x.hecha = v.positivo(cruda.get("cantidad"), p.nombre)
        v.enteras(p, x.hecha)
        if doc.tipo == D.ENTRADA:
            x.costo = p.costo
            if cruda.get("costo") not in (None, ""):
                x.costo = v.numero(cruda["costo"], t("el costo de {nombre}", nombre=p.nombre), paso=v.DIEZMIL)
            if doc.estado != D.PENDIENTE:  # numa compra por chegar o lote ainda não se conhece
                leer_lote(doc, x, cruda, datos, conocidos)
        elif doc.motivo == "VENTA":
            x.precio = p.precio
            if isinstance(cruda.get("precio"), Decimal):  # só a importação o manda: a média de várias vendas
                x.precio = cruda["precio"]
            elif usuario.es_admin and cruda.get("precio") not in (None, ""):
                x.precio = v.pesos(cruda["precio"], t("el precio de {nombre}", nombre=p.nombre))
        if doc.estado == D.PENDIENTE:
            x.pedida, x.hecha, x.lote = x.hecha, CERO, ""
        if (p.pk, x.lote) in vistas:
            raise Aviso(t("{nombre} está dos veces. Déjalo en una sola línea.", nombre=p.nombre))
        vistas.add((p.pk, x.lote))
        lineas.append(x)
    if not lineas:
        raise Aviso("Agrega al menos un producto.")
    return lineas


def leer_hechas(doc, era, datos):
    """O que de verdade se entregou ou chegou, comparado com o que se pediu (`era`)."""
    entra, pedidas = doc.tipo == D.ENTRADA, {x.producto_id: x for x in era}
    lineas, vistas, pares = [], set(), _pares(doc.empresa_id, datos)
    conocidos = lotes_de(p for _, p in pares) if entra else {}
    for cruda, p in pares:
        pedida = p and pedidas.get(p.pk)
        if not p or not (pedida or p.activo):
            raise Aviso("Ese producto no existe.", 404)
        if not pedida and not entra:
            raise Aviso(t("{nombre} no es de este pedido.", nombre=p.nombre))
        x = Linea(documento=doc, producto=p, hecha=v.numero(cruda.get("hecha"), p.nombre),
                  danada=v.numero(cruda.get("danada") or 0, p.nombre) if entra else CERO,
                  costo=pedida.costo if pedida else p.costo, precio=pedida.precio if pedida else 0)
        v.enteras(p, x.hecha, x.danada)
        if x.danada > x.hecha:
            raise Aviso(t("{nombre}: hay más dañadas que las que llegaron.", nombre=p.nombre))
        if not x.hecha:
            continue
        if entra and doc.estado == D.PENDIENTE:
            x.lote = v.texto(cruda.get("lote"), "el lote", 40)
            leer_lote(doc, x, cruda, datos, conocidos)
        if (p.pk, x.lote) in vistas and doc.estado == D.PENDIENTE:
            raise Aviso(t("{nombre} está dos veces con el mismo lote.", nombre=p.nombre))
        vistas.add((p.pk, x.lote))
        lineas.append(x)
    if not lineas:
        raise Aviso("Escribe cuánto llegó." if entra else "Todavía no hay nada preparado.")
    return lineas


def lotes_de(productos):
    """Os lotes que já se conhecem, numa consulta só: {(produto, lote): vencimento}."""
    ids = {p.pk for p in productos if p and p.controla_lote}
    return {(p, lote): vence for p, lote, vence in Saldo.objects.filter(producto__in=ids).values_list("producto_id", "lote", "vencimiento")} if ids else {}


def leer_lote(doc, x, cruda, datos, conocidos):
    p = x.producto
    if not p.controla_lote:
        x.lote = ""
        return
    if cruda.get("vencimiento"):
        x.vencimiento = v.dia(cruda["vencimiento"], p.nombre)
        x.lote = x.lote or f"V{x.vencimiento.isoformat()}"
    if not x.lote:
        raise Aviso(t("Falta el lote o el vencimiento de {nombre}.", nombre=p.nombre))
    otro, suyo = (p.pk, x.lote) in conocidos, conocidos.get((p.pk, x.lote))
    if otro and not x.vencimiento:
        x.vencimiento = suyo  # lote que já se conhece: basta o número
    if otro and suyo != x.vencimiento:
        raise Aviso(t("El lote {lote} de {nombre} ya existe con otro vencimiento.", lote=x.lote, nombre=p.nombre))
    if x.vencimiento and x.vencimiento < timezone.localdate(cuando(datos)):
        # Já chegou vencido: não vai para a prateleira.
        if datos.get("vencido") is not True:
            if datos.get("sin_senal") is not True:
                raise Aviso(t("{nombre} venció el {vencimiento:%d-%m-%Y}. Si entra, va a Dañados.",
                              nombre=p.nombre, vencimiento=x.vencimiento), 409, "vencido")
            doc.revisar = True
        x.danada = x.hecha
