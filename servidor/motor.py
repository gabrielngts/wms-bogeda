"""Motor de estoque. É o único lugar que escreve saldo, movimento e custo médio.

Leis:
1. O saldo só muda quando um documento fecha.
2. Movimento não se edita. Erro se corrige com outro documento.
3. Fechar é tudo ou nada.
4. O mesmo uid enviado duas vezes não faz nada na segunda.

Cada operação começa travando a linha da empresa. Duas vendas da mesma empresa
passam uma de cada vez, e por isso não existe disputa de saldo nem de número.
"""
import uuid
from datetime import datetime, timedelta
from decimal import Decimal

from django.db import transaction
from django.db.models import F, Max, Sum
from django.utils import timezone

from . import validar as v
from .models import (
    Bodega, Contacto, Documento, Empresa, Linea, Movimiento, Producto, Saldo, Usuario,
)
from .validar import Aviso, bonito

D = Documento
MOTIVOS = {
    D.ENTRADA: ("COMPRA", "SALDO_INICIAL"),
    D.SALIDA: ("VENTA", "CONSUMO", "MERMA", "DEV_PROVEEDOR"),
    D.AJUSTE: ("ROTO", "PERDIDA", "ERROR", "OTRO"),
}
CERO = Decimal(0)


# ---------------------------------------------------------------- registrar


def registrar(usuario, datos):
    """Cria e fecha um documento. Devolve (documento, é_novo)."""
    uid = v.clave_unica(datos.get("uid"))
    with transaction.atomic():
        empresa = _turno(usuario)
        previo = _ya_guardado(empresa, uid, datos)
        if previo:
            return previo, False
        doc, lineas = _leer(empresa, usuario, uid, datos)
        sin_senal = datos.get("sin_senal") is True
        if doc.tipo == D.ENTRADA:
            _entrada(doc, lineas, usuario)
        elif doc.tipo == D.SALIDA:
            _salida(empresa, doc, lineas, usuario, sin_senal)
        else:
            _ajuste(doc, lineas, usuario)
        _cerrado(doc, usuario)
    return doc, True


def _turno(usuario):
    return Empresa.objects.select_for_update(no_key=True).get(pk=usuario.empresa_id)


def _ya_guardado(empresa, uid, datos):
    """Mesmo uid: devolve o que já foi gravado.

    Se a lista mudou depois do primeiro envio, avisa. Devolver o documento antigo
    como se estivesse tudo certo faria a mudança sumir sem ninguém notar.
    """
    doc = D.objects.filter(empresa=empresa, uid=uid).first()
    if not doc:
        return None
    guardado, pedido, igual = {}, {}, True
    lineas = {}
    for x in doc.lineas.all():
        guardado[x.producto_id] = guardado.get(x.producto_id, CERO) + x.hecha
        lineas[x.producto_id] = x
    for x in v.lista(datos.get("lineas"), "productos"):
        pid = v.entero(x.get("producto"), "el producto")
        n = v.numero(x.get("cantidad", x.get("hecha")), "la cantidad")
        pedido[pid] = pedido.get(pid, CERO) + n
        for campo in ("costo", "precio"):
            if pid in lineas and x.get(campo) not in (None, "") and doc.motivo in ("COMPRA", "VENTA"):
                if campo == "precio" and doc.creado_por.rol != Usuario.ADMIN:
                    continue
                igual &= v.numero(x[campo], campo, paso=v.DIEZMIL) == getattr(lineas[pid], campo)
    for campo in ("tipo", "motivo"):
        igual &= datos.get(campo, getattr(doc, campo)) == getattr(doc, campo)
    if igual and guardado == pedido:
        return doc
    raise Aviso(
        f"Esto ya quedó guardado como {doc.tipo.capitalize()} {doc.numero}, sin tus últimos cambios.",
        409, "ya_guardado", documento=doc.pk,
    )


def _numero(empresa, tipo):
    ultimo = D.objects.filter(empresa=empresa, tipo=tipo).aggregate(n=Max("numero"))["n"]
    return (ultimo or 0) + 1


def _cerrado(doc, usuario):
    doc.estado, doc.cerrado_por, doc.cerrado = D.CERRADO, usuario, timezone.now()
    doc.save()


def _leer(empresa, usuario, uid, datos):
    tipo = v.opcion(datos.get("tipo"), MOTIVOS, "Tipo de movimiento desconocido.")
    if tipo == D.AJUSTE and not (usuario.es_admin or empresa.bodega_ajusta):
        raise Aviso("Solo el administrador puede ajustar.", 403)
    motivo = v.opcion(datos.get("motivo"), MOTIVOS[tipo], "Falta el motivo.", codigo="motivo")

    bodega = Bodega.objects.filter(
        empresa=empresa, activa=True, pk=v.entero(datos.get("bodega"), "la bodega")
    ).first()
    if not bodega:
        raise Aviso("Esa bodega no existe.", 404)
    if bodega.tipo == Bodega.DANADOS and motivo in ("VENTA", "CONSUMO", "COMPRA", "SALDO_INICIAL"):
        raise Aviso(f"La bodega {bodega.nombre} no se usa para esto.")

    contacto = None
    if datos.get("contacto"):
        contacto = Contacto.objects.filter(
            empresa=empresa, activo=True, pk=v.entero(datos["contacto"], "el contacto")
        ).first()
        if not contacto:
            raise Aviso("Ese contacto no existe.", 404)

    nota = v.texto(datos.get("nota"), "la nota", 300)
    if motivo == "OTRO" and not nota:
        raise Aviso("Escribe el motivo del ajuste.", codigo="motivo")
    externo = v.texto(datos.get("externo"), "el número de documento", 40)
    if motivo == "COMPRA" and externo and contacto and datos.get("confirmar") is not True:
        _factura_repetida(empresa, contacto, externo)

    doc = D(
        empresa=empresa, uid=uid, numero=_numero(empresa, tipo), tipo=tipo, motivo=motivo,
        bodega=bodega, contacto=contacto, externo=externo, nota=nota, creado_por=usuario,
        fecha=_cuando(datos),
    )
    lineas = _leer_lineas(empresa, usuario, doc, datos)
    doc.save()
    for linea in lineas:
        linea.documento = doc
    Linea.objects.bulk_create(lineas)
    return doc, lineas


def _cuando(datos):
    """Só o que foi feito sem sinal traz data própria, e nunca do futuro."""
    ahora = timezone.now()
    if datos.get("sin_senal") is not True or not datos.get("fecha"):
        return ahora
    try:
        fecha = datetime.fromisoformat(str(datos["fecha"]))
    except ValueError:
        return ahora
    if timezone.is_naive(fecha) or not ahora - timedelta(days=30) <= fecha <= ahora:
        return ahora
    return fecha


def _factura_repetida(empresa, contacto, externo):
    otra = D.objects.filter(
        empresa=empresa, contacto=contacto, externo=externo, motivo="COMPRA", estado=D.CERRADO
    ).first()
    if otra:
        dia = timezone.localtime(otra.fecha).strftime("%d-%m")
        raise Aviso(
            f"Ya registraste la factura {externo} de {contacto.nombre} el {dia}. ¿Es otra?",
            409, "repetida",
        )


def _leer_lineas(empresa, usuario, doc, datos):
    crudas = v.lista(datos.get("lineas"), "productos")
    if not crudas:
        raise Aviso("Agrega al menos un producto.")
    ids = [v.entero(x.get("producto"), "el producto") for x in crudas]
    productos = {p.pk: p for p in Producto.objects.filter(empresa=empresa, pk__in=ids)}
    lineas, vistas = [], set()
    for cruda, pid in zip(crudas, ids):
        p = productos.get(pid)
        if not p:
            raise Aviso("Ese producto no existe.", 404)
        if not p.activo and doc.tipo != D.AJUSTE:
            raise Aviso(f"{p.nombre} está desactivado.")
        linea = Linea(producto=p, lote=v.texto(cruda.get("lote"), "el lote", 40))
        if doc.tipo == D.AJUSTE:
            linea.hecha = v.numero(cruda.get("hecha"), p.nombre)
            linea.sistema = v.numero(cruda.get("sistema"), p.nombre, minimo=-v.TOPE)
        else:
            linea.hecha = v.positivo(cruda.get("cantidad"), p.nombre)
        if p.unidad == "UN" and linea.hecha % 1:
            raise Aviso(f"{p.nombre} se cuenta en unidades enteras.")
        if doc.tipo == D.ENTRADA:
            if cruda.get("costo") in (None, ""):
                linea.costo = p.costo
            else:
                linea.costo = v.numero(cruda["costo"], f"el costo de {p.nombre}", paso=v.DIEZMIL)
            _leer_lote(p, linea, cruda)
        elif doc.motivo == "VENTA":
            linea.precio = p.precio
            if usuario.es_admin and cruda.get("precio") not in (None, ""):
                linea.precio = v.pesos(cruda["precio"], f"el precio de {p.nombre}")
        if (pid, linea.lote) in vistas:
            raise Aviso(f"{p.nombre} está dos veces. Déjalo en una sola línea.")
        vistas.add((pid, linea.lote))
        lineas.append(linea)
    return lineas


def _leer_lote(p, linea, cruda):
    if not p.controla_lote:
        linea.lote = ""
        return
    if cruda.get("vencimiento"):
        linea.vencimiento = v.dia(cruda["vencimiento"], p.nombre)
        linea.lote = linea.lote or f"V{linea.vencimiento.isoformat()}"
    if not linea.lote:
        raise Aviso(f"Falta el lote o el vencimiento de {p.nombre}.")
    otro = Saldo.objects.filter(producto=p, lote=linea.lote).first()
    if otro and otro.vencimiento != linea.vencimiento:
        raise Aviso(f"El lote {linea.lote} de {p.nombre} ya existe con otro vencimiento.")


# ---------------------------------------------------------------- o que muda o saldo


def _mover(doc, producto, bodega_id, lote, vencimiento, cantidad, costo, usuario):
    """Soma `cantidad` (com sinal) ao saldo e grava o movimento. Devolve o saldo na bodega."""
    saldo, _ = Saldo.objects.get_or_create(
        producto=producto, bodega_id=bodega_id, lote=lote,
        defaults={"empresa_id": doc.empresa_id, "vencimiento": vencimiento},
    )
    saldo.cantidad += cantidad
    saldo.save(update_fields=["cantidad"])
    queda = _total(producto, bodega_id)
    Movimiento.objects.create(
        empresa_id=doc.empresa_id, documento=doc, producto=producto, bodega_id=bodega_id,
        lote=lote, vencimiento=saldo.vencimiento, cantidad=cantidad, costo=costo,
        saldo_despues=queda, usuario=usuario, fecha=doc.fecha,
    )
    return queda


def _total(producto, bodega_id=None):
    saldos = Saldo.objects.filter(producto=producto)
    if bodega_id:
        saldos = saldos.filter(bodega_id=bodega_id)
    return saldos.aggregate(n=Sum("cantidad"))["n"] or CERO


def _promedio(total, costo, entra, costo_nuevo):
    if total <= 0:
        return costo_nuevo
    return ((total * costo + entra * costo_nuevo) / (total + entra)).quantize(v.DIEZMIL)


def _entrada(doc, lineas, usuario):
    for linea in lineas:
        p = linea.producto
        # Relido do banco: o mesmo produto pode vir em dois lotes no mesmo documento.
        p.refresh_from_db(fields=["costo"])
        p.costo = _promedio(_total(p), p.costo, linea.hecha, linea.costo)
        p.save(update_fields=["costo"])
        _mover(doc, p, doc.bodega_id, linea.lote, linea.vencimiento, linea.hecha, linea.costo, usuario)


def _salida(empresa, doc, lineas, usuario, sin_senal):
    faltas = []
    for linea in lineas:
        p = linea.producto
        lotes, disponible = _lotes(doc, linea)
        if linea.hecha > disponible and not (empresa.vende_sin_stock or sin_senal):
            faltas.append(_texto_falta(doc, p, disponible))
            continue
        linea.costo = p.costo
        linea.save(update_fields=["costo"])
        resta = linea.hecha
        for saldo in lotes:
            toma = min(saldo.cantidad, resta)
            if toma > 0:
                _mover(doc, p, doc.bodega_id, saldo.lote, saldo.vencimiento, -toma, p.costo, usuario)
                resta -= toma
        if resta > 0:
            _mover(doc, p, doc.bodega_id, linea.lote, None, -resta, p.costo, usuario)
            if not empresa.vende_sin_stock:
                doc.revisar = True
    if faltas:
        raise Aviso("\n".join(faltas), 409, "sin_stock")


def _lotes(doc, linea):
    """Lotes que podem sair, o que vence primeiro na frente, e quanto há disponível."""
    hoy = timezone.localdate()
    acepta_vencido = doc.motivo in ("MERMA", "DEV_PROVEEDOR")
    lotes = list(
        Saldo.objects.filter(producto=linea.producto, bodega_id=doc.bodega_id)
        .order_by(F("vencimiento").asc(nulls_last=True), "lote")
    )
    if linea.lote:
        lotes = [s for s in lotes if s.lote == linea.lote]
    if not acepta_vencido:
        vencidos = [s for s in lotes if s.vencimiento and s.vencimiento < hoy]
        if linea.lote and vencidos:
            raise Aviso(
                f"El lote {linea.lote} venció el {vencidos[0].vencimiento:%d-%m}. "
                "Regístralo como merma."
            )
        lotes = [s for s in lotes if s not in vencidos]
    disponible = sum((s.cantidad for s in lotes), CERO)
    if not acepta_vencido:
        disponible -= (
            Linea.objects.filter(
                producto=linea.producto, documento__bodega_id=doc.bodega_id,
                documento__tipo=D.SALIDA, documento__estado=D.PENDIENTE,
            ).aggregate(n=Sum("pedida"))["n"] or CERO
        )
    return lotes, disponible


def _texto_falta(doc, producto, disponible):
    if disponible > 0:
        t = f"Solo quedan {bonito(disponible)} de {producto.nombre}."
    else:
        t = f"No queda {producto.nombre} en {doc.bodega.nombre}."
    otras = (
        Saldo.objects.filter(producto=producto, bodega__tipo=Bodega.NORMAL, bodega__activa=True)
        .exclude(bodega_id=doc.bodega_id)
        .values("bodega__nombre").annotate(n=Sum("cantidad")).filter(n__gt=0)
    )
    for o in otras:
        t += f" Tienes {bonito(o['n'])} en {o['bodega__nombre']}."
    return t


def _ajuste(doc, lineas, usuario):
    for linea in lineas:
        p = linea.producto
        saldo = Saldo.objects.filter(producto=p, bodega_id=doc.bodega_id, lote=linea.lote).first()
        real = saldo.cantidad if saldo else CERO
        if real != linea.sistema:
            raise Aviso(
                f"El stock de {p.nombre} cambió de {bonito(linea.sistema)} a {bonito(real)} "
                "mientras ajustabas. Revísalo y confirma de nuevo.",
                409, "cambio", sistema=real,
            )
        if linea.hecha == real:
            raise Aviso(f"{p.nombre} ya tiene {bonito(real)}. No hay nada que ajustar.")
        linea.costo = p.costo
        linea.save(update_fields=["costo"])
        vence = saldo.vencimiento if saldo else None
        _mover(doc, p, doc.bodega_id, linea.lote, vence, linea.hecha - real, p.costo, usuario)


# ---------------------------------------------------------------- desfazer


def _buscar(empresa, documento_id):
    doc = D.objects.filter(empresa=empresa, pk=documento_id).first()
    if not doc:
        raise Aviso("Ese documento no existe.", 404)
    return doc


def anular(usuario, documento_id):
    """Cria o documento inverso. O original continua visível, como ANULADO."""
    with transaction.atomic():
        empresa = _turno(usuario)
        doc = _buscar(empresa, documento_id)
        if doc.estado == D.ANULADO:
            return doc
        if doc.estado != D.CERRADO or doc.motivo == "ANULACION":
            raise Aviso("Este documento no se puede anular.")
        hoy = timezone.localdate()
        if usuario.rol == Usuario.BODEGA and (
            doc.creado_por_id != usuario.pk or timezone.localdate(doc.cerrado) != hoy
        ):
            raise Aviso("Solo puedes anular lo que registraste hoy. Pídeselo al administrador.", 403)
        if doc.derivados.filter(motivo="DEVOLUCION", estado=D.CERRADO).exists():
            raise Aviso("Esta salida tiene una devolución. Anula primero la devolución.")

        movs = list(doc.movimientos.select_related("producto"))
        if not empresa.vende_sin_stock:
            _comprobar_anulable(movs)

        inverso = D.objects.create(
            empresa=empresa, uid=uuid.uuid4(), numero=_numero(empresa, D.AJUSTE),
            tipo=D.AJUSTE, motivo="ANULACION", bodega_id=doc.bodega_id, origen=doc,
            contacto_id=doc.contacto_id, fecha=timezone.now(), creado_por=usuario,
        )
        suma = {}
        for m in movs:
            _mover(inverso, m.producto, m.bodega_id, m.lote, m.vencimiento, -m.cantidad, m.costo, usuario)
            clave = (m.producto_id, m.lote)
            suma.setdefault(clave, [m, CERO])[1] += abs(m.cantidad)
        Linea.objects.bulk_create(
            Linea(documento=inverso, producto_id=pid, lote=lote, vencimiento=m.vencimiento,
                  hecha=n, costo=m.costo)
            for (pid, lote), (m, n) in suma.items()
        )
        _cerrado(inverso, usuario)
        doc.estado, doc.revisar = D.ANULADO, False
        doc.save(update_fields=["estado", "revisar"])
        for producto in {m.producto_id: m.producto for m in movs}.values():
            producto.costo = _costo_desde_cero(producto)
            producto.save(update_fields=["costo"])
    return doc


def _comprobar_anulable(movs):
    for m in movs:
        if m.cantidad <= 0:
            continue
        hay = Saldo.objects.get(
            producto_id=m.producto_id, bodega_id=m.bodega_id, lote=m.lote
        ).cantidad
        if hay < m.cantidad:
            salieron = min(m.cantidad - hay, m.cantidad)
            raise Aviso(
                f"No se puede anular: ya salieron {bonito(salieron)} de "
                f"estas {bonito(m.cantidad)} de {m.producto.nombre}.",
                409,
            )


def _costo_desde_cero(producto):
    """Refaz o custo médio com a história do produto, como se o anulado nunca tivesse existido."""
    total = costo = CERO
    historia = (
        Movimiento.objects.filter(producto=producto)
        .exclude(documento__estado=D.ANULADO).exclude(documento__motivo="ANULACION")
        .order_by("id").values_list("documento__tipo", "cantidad", "costo")
    )
    for tipo, cantidad, costo_mov in historia.iterator():
        if tipo == D.ENTRADA:
            costo = _promedio(total, costo, cantidad, costo_mov)
        total += cantidad
    return costo


def devolver(usuario, documento_id, datos):
    """Devolução de cliente: nasce da saída original, com o custo e o lote dela."""
    uid = v.clave_unica(datos.get("uid"))
    with transaction.atomic():
        empresa = _turno(usuario)
        previo = _ya_guardado(empresa, uid, datos)
        if previo:
            return previo, False
        origen = _buscar(empresa, documento_id)
        if origen.tipo != D.SALIDA or origen.motivo not in ("VENTA", "CONSUMO"):
            raise Aviso("Solo se devuelve una venta o un consumo.")
        if origen.estado != D.CERRADO:
            raise Aviso("Esa salida está anulada.")
        pedidas = v.lista(datos.get("lineas"), "productos")
        if not pedidas:
            raise Aviso("Indica qué devolvieron.")
        doc = D.objects.create(
            empresa=empresa, uid=uid, numero=_numero(empresa, D.ENTRADA), tipo=D.ENTRADA,
            motivo="DEVOLUCION", bodega_id=origen.bodega_id, origen=origen,
            contacto_id=origen.contacto_id, fecha=timezone.now(), creado_por=usuario,
            nota=v.texto(datos.get("nota"), "la nota", 300),
        )
        lineas = []
        for cruda in pedidas:
            pid = v.entero(cruda.get("producto"), "el producto")
            lineas += _lineas_devueltas(origen, doc, pid, cruda.get("cantidad"), lineas)
        Linea.objects.bulk_create(lineas)
        _entrada(doc, lineas, usuario)
        _cerrado(doc, usuario)
    return doc, True


def _lineas_devueltas(origen, doc, producto_id, cantidad, ya):
    salidas = list(origen.movimientos.filter(producto_id=producto_id).select_related("producto"))
    if not salidas:
        raise Aviso("Ese producto no está en esa salida.")
    p = salidas[0].producto
    if any(x.producto_id == p.pk for x in ya):
        raise Aviso(f"{p.nombre} está dos veces.")
    resta = v.positivo(cantidad, p.nombre)
    if p.unidad == "UN" and resta % 1:
        raise Aviso(f"{p.nombre} se cuenta en unidades enteras.")
    por_lote = {}
    for m in salidas:
        por_lote.setdefault(m.lote, [m, CERO])[1] -= m.cantidad
    vueltas = Movimiento.objects.filter(
        documento__origen=origen, documento__motivo="DEVOLUCION", documento__estado=D.CERRADO,
        producto=p,
    )
    for m in vueltas:
        por_lote[m.lote][1] -= m.cantidad
    maximo = sum((n for _, n in por_lote.values()), CERO)
    if resta > maximo:
        raise Aviso(f"De esta salida solo se pueden devolver {bonito(maximo)} de {p.nombre}.", 409)
    precio = origen.lineas.filter(producto=p).first().precio
    nuevas = []
    for m, n in reversed(por_lote.values()):
        toma = min(n, resta)
        if toma > 0:
            nuevas.append(Linea(documento=doc, producto=p, lote=m.lote, vencimiento=m.vencimiento,
                                hecha=toma, costo=m.costo, precio=precio))
            resta -= toma
    return nuevas
