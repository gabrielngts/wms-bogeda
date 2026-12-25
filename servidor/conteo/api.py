"""Contagem às cegas: só quem pode fechar vê o que o sistema achava que havia."""
from django.db.models import Count
from django.urls import path

from ..models import Documento
from ..nucleo import validar as v
from ..nucleo.base import bodega_actual
from ..nucleo.http import mueve, ruta, todos
from ..stock.fichas import documento
from . import consultas, reglas


def abiertos(usuario):
    if usuario.rol == usuario.CONSULTA:
        return []
    docs = Documento.objects.filter(
        empresa_id=usuario.empresa_id, tipo=Documento.CONTEO, estado=Documento.PENDIENTE)
    return [_fila(d) for d in docs.select_related("creado_por").annotate(n=Count("lineas"))]


def _fila(d):
    return {"id": d.pk, "uid": str(d.uid), "numero": d.numero, "bodega": d.bodega_id, "alcance": d.motivo,
            "valor": d.nota, "estado": d.estado, "quien": d.creado_por.nombre, "fecha": d.fecha,
            "contados": d.n if hasattr(d, "n") else d.lineas.count()}


def _con_lineas(usuario, d):
    """Aqui não sai nenhum saldo do sistema."""
    return {**_fila(d), "puede_cerrar": usuario.puede_ajustar, "se_descarta": reglas.se_descarta(usuario, d),
            "lineas": [{"producto": x.producto_id, "nombre": x.producto.nombre, "unidad": x.producto.unidad,
                        "cantidad": x.contado, "segunda": x.segunda is not None,
                        "quien": x.contado_por.nombre, "contado_en": x.contado_en}
                       for x in d.lineas.select_related("producto", "contado_por").order_by("-contado_en")]}


@mueve
def ver_conteos(request, datos):
    return {"filas": abiertos(request.user)}


@mueve
def abrir_conteo(request, datos):
    return _con_lineas(request.user, reglas.abrir(request.user, datos)), 201


@mueve
def ver_conteo(request, datos, pk):
    return _con_lineas(request.user, reglas.buscar(request.user, pk, abierto=False))


@mueve
def contar(request, datos, pk):
    return {"lineas": reglas.contar(request.user, pk, datos)}


@mueve
def revisar_conteo(request, datos, pk):
    """Quem pode fechar vê os números. Quem só conta vê apenas o que falta contar de novo."""
    u = request.user
    d = reglas.buscar(u, pk)
    filas = reglas.diferencias(u.empresa, d)
    r = {**_fila(d), "puede_cerrar": u.puede_ajustar,
         "recontar": [{"producto": x.producto_id, "nombre": x.producto.nombre, "unidad": x.producto.unidad, "motivo": otra}
                      for x, _, _, otra in filas if otra]}
    if not u.puede_ajustar:
        return r
    faltan = consultas.no_contados(d)
    r.update(
        tolerancia=u.empresa.tolerancia_conteo, cuadran=sum(not dif for _, _, dif, _ in filas),
        vistas={x.producto_id: dif for x, _, dif, _ in filas},
        diferencias=[{"producto": x.producto_id, "nombre": x.producto.nombre, "sistema": s,
                      "contado": x.contado, "diferencia": dif, "recontar": otra,
                      "quien": x.contado_por.nombre} for x, s, dif, otra in filas if dif],
        no_contados=len(faltan), ejemplos=[f["nombre"] for f in faltan[:200]],
    )
    if u.es_admin:
        r["valor"] = v.redondear(sum(dif * x.producto.costo for x, _, dif, _ in filas))
    return r


@mueve
def cerrar_conteo(request, datos, pk):
    reglas.cerrar(request.user, pk, datos)
    return documento(request.user, pk)


@mueve
def descartar_conteo(request, datos, pk):
    return _fila(reglas.descartar(request.user, pk))


@todos
def ver_pasillos(request, datos):
    b = bodega_actual(request.user, datos)
    return {"filas": consultas.pasillos(b.empresa_id, b.pk)}


rutas = [
    path("conteos", ruta(GET=ver_conteos, POST=abrir_conteo)),
    path("conteos/<int:pk>", ruta(GET=ver_conteo)),
    path("conteos/<int:pk>/contar", ruta(POST=contar)),
    path("conteos/<int:pk>/revision", ruta(GET=revisar_conteo)),
    path("conteos/<int:pk>/cerrar", ruta(POST=cerrar_conteo)),
    path("conteos/<int:pk>/descartar", ruta(POST=descartar_conteo)),
    path("pasillos", ruta(GET=ver_pasillos)),
]
