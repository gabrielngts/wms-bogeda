"""O que junta várias áreas: a tela inicial e o que o aparelho guarda para trabalhar sem sinal."""
from django.urls import path
from django.utils import timezone

from ..conteo.api import abiertos as conteos_abiertos
from ..cuentas.sesion import quien
from ..models import Contacto, Documento, Empresa
from ..nucleo import validar as v
from ..nucleo.base import bodega_actual, sin_costo
from ..nucleo.http import ruta, solo, todos
from ..stock.fichas import abierto, abiertos, fila, para_lista
from . import consultas


@todos
def inicio(request, datos):
    u, b = request.user, bodega_actual(request.user, datos)
    r = consultas.pendientes(b.empresa_id, b.pk)
    r["ultimos"], r["conteos"] = [], conteos_abiertos(u)
    if u.rol != u.CONSULTA:
        docs = Documento.objects.filter(empresa_id=b.empresa_id, cerrado__isnull=False).exclude(motivo="ANULACION")
        r["ultimos"] = [fila(d) for d in para_lista(docs)[:5]]
    return r


@solo(callado=True)
def sincronizar(request, datos):
    """`desde` é a versão que o aparelho já tem."""
    desde, u = v.entero(datos.get("desde") or 0, "la versión"), request.user
    # Lê a versão antes dos produtos: o que mudar no meio volta de novo na próxima, nunca se perde.
    version = Empresa.objects.values_list("version", flat=True).get(pk=u.empresa_id)
    completo = desde == 0 or desde > version  # maior que a do servidor: voltou um backup
    r = {"version": version, "completo": completo, "ahora": timezone.now().timestamp(), "yo": quien(u), "productos": []}
    if completo or version > desde:
        r["productos"] = [sin_costo(u, p) for p in consultas.catalogo(u.empresa_id, -1 if completo else desde)]
    if u.rol == u.CONSULTA:
        return r
    if datos.get("contactos"):
        r["contactos"] = list(Contacto.objects.filter(empresa_id=u.empresa_id, activo=True)
                              .values("id", "nombre", "es_proveedor", "es_cliente", "telefono")[:5000])
    # Criar, entregar ou anular um pendente sempre sobe a versão: sem versão nova, nada mudou aqui.
    if completo or version > desde:
        r["abiertos"] = [abierto(u, d) for d in para_lista(abiertos(u.empresa_id))]
    return r


rutas = [
    path("inicio", ruta(GET=inicio)),
    path("sync", ruta(GET=sincronizar)),
]
