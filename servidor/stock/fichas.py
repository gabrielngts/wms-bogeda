"""Como um documento aparece na tela: numa lista, por fechar, ou inteiro."""
from django.db.models import F, Sum

from ..models import Documento, Movimiento
from ..nucleo import validar as v
from ..nucleo.base import mio, sin_costo
from .motor import se_anula

D = Documento


def para_lista(docs):
    return docs.select_related("bodega", "destino", "contacto", "creado_por", "origen").prefetch_related(
        "lineas__producto")


def abiertos(empresa_id):
    """Pedidos e compras que ainda não fecharam. O que tem data de entrega vem primeiro."""
    return D.objects.filter(
        empresa_id=empresa_id, estado=D.PENDIENTE, tipo__in=[D.SALIDA, D.ENTRADA]
    ).order_by(F("entrega").asc(nulls_last=True), "id")


def enlace(d):
    return d and {"id": d.pk, "tipo": d.tipo, "motivo": d.motivo, "numero": d.numero,
                  "estado": d.estado, "pendiente": d.sin_cerrar}


def fila(d):
    lineas = list(d.lineas.all())
    if d.sin_cerrar:
        cantidad = sum(x.pedida for x in lineas)
    elif d.motivo == "ANULACION" or d.tipo == D.CONTEO:
        cantidad = None
    elif d.tipo == D.AJUSTE:
        cantidad = sum(x.hecha - (x.sistema or 0) for x in lineas)
    else:
        cantidad = sum(x.hecha for x in lineas) * (-1 if d.tipo == D.SALIDA else 1)
    return {
        **enlace(d), "entrega": d.entrega, "destino": d.destino.nombre if d.destino else None,
        "fecha": d.fecha, "bodega": d.bodega.nombre, "bodega_id": d.bodega_id, "externo": d.externo, "revisar": d.revisar,
        "contacto": d.contacto.nombre if d.contacto else None, "quien": d.creado_por.nombre,
        "cantidad": cantidad, "productos": len(lineas),
        "resumen": lineas[0].producto.nombre if len(lineas) == 1 else None,
        "diferencias": sum(x.contado != x.sistema for x in lineas)
        if d.tipo == D.CONTEO and d.estado == D.CERRADO else None,
    }


def _linea(usuario, x, **mas):
    return sin_costo(usuario, {
        "producto": x.producto_id, "nombre": x.producto.nombre, "sku": x.producto.sku, "unidad": x.producto.unidad,
        "pedida": x.pedida, "precio": x.precio, "costo": x.costo, **mas})


def abierto(usuario, d):
    """O pendente inteiro: o aparelho guarda para preparar sem sinal."""
    return {**fila(d), "contacto_id": d.contacto_id, "nota": d.nota,
            "origen": enlace(d.origen), "se_anula": se_anula(usuario, d),
            "lineas": [_linea(usuario, x, controla_lote=x.producto.controla_lote) for x in d.lineas.all()]}


def documento(usuario, pk):
    d = mio(usuario, para_lista(D.objects), pk, "Ese documento")
    if d.sin_cerrar:
        return abierto(usuario, d)
    derivados = list(d.derivados.order_by("id"))
    lotes, devuelto = {}, {}  # de que lotes saiu cada produto, e quanto já voltou
    if d.tipo in (D.SALIDA, D.TRASLADO):
        for m in d.movimientos.filter(cantidad__lt=0).exclude(lote="").order_by("id"):
            lotes.setdefault(m.producto_id, []).append(
                {"lote": m.lote, "vencimiento": m.vencimiento, "cantidad": -m.cantidad})
    vueltas = [x.pk for x in derivados if x.motivo == "DEVOLUCION" and x.estado == D.CERRADO]
    if vueltas:
        devuelto = dict(Movimiento.objects.filter(documento__in=vueltas)
                        .values_list("producto").annotate(n=Sum("cantidad")))
    lineas = [_linea(usuario, x, lote=x.lote, vencimiento=x.vencimiento, hecha=x.contado, sistema=x.sistema,
                     danada=x.danada, lotes=lotes.get(x.producto_id, []), devuelto=devuelto.get(x.producto_id, 0))
              for x in d.lineas.all()]
    total = sum(v.redondear(x.hecha * x.precio) for x in d.lineas.all())
    neto = v.redondear(total / (1 + usuario.empresa.iva / 100))
    r = {
        **fila(d), "nota": d.nota, "lineas": lineas, "uid": str(d.uid),
        "origen": enlace(d.origen), "derivados": [enlace(x) for x in derivados],
        "total": total if d.motivo == "VENTA" else None, "neto": neto, "impuesto": total - neto,
        "se_anula": se_anula(usuario, d),
        "se_devuelve": d.estado == D.CERRADO and d.motivo in ("VENTA", "CONSUMO")
        and sum(devuelto.values()) < sum(x["hecha"] for x in lineas),
    }
    if usuario.es_admin and d.tipo == D.ENTRADA:
        r["neto_compra"] = sum(v.redondear(x.hecha * x.costo) for x in d.lineas.all())
    return r
