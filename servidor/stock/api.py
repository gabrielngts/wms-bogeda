"""Documentos: entradas, saídas, traslados, ajustes, pedidos e compras."""
from django.db.models import Q
from django.urls import path

from ..models import Documento
from ..nucleo import validar as v
from ..nucleo.base import anotar, cambiar
from ..nucleo.http import PAGINA, admin, con_mas, mueve, pagina, ruta
from ..nucleo.validar import Aviso
from . import motor
from .fichas import abiertos, documento, enlace, fila, para_lista


@mueve
def ver_documentos(request, datos):
    filtro = datos.get("filtro")
    if filtro == "pendientes":
        docs = abiertos(request.user.empresa_id)
    else:
        docs = Documento.objects.filter(empresa_id=request.user.empresa_id).order_by("-fecha", "-id")
    if filtro == "revisar":
        docs = docs.filter(revisar=True)
    if datos.get("tipo") in ("ENTRADA", "SALIDA", "TRASLADO", "AJUSTE", "CONTEO"):
        docs = docs.filter(tipo=datos["tipo"])
    q = v.texto(datos.get("q"), "la búsqueda", 60)
    if q:
        busca = Q(contacto__nombre__icontains=q) | Q(externo__icontains=q) | Q(nota__icontains=q)
        if q.isascii() and q.isdigit() and len(q) < 12:
            busca |= Q(numero=int(q))
        docs = docs.filter(busca)
    salto = pagina(datos)
    return con_mas([fila(d) for d in para_lista(docs)[salto:salto + PAGINA + 1]], None if salto else docs.count())


@mueve
def ver_documento(request, datos, pk):
    return documento(request.user, pk)


@mueve
def crear_documento(request, datos):
    d, nuevo = motor.registrar(request.user, datos)
    return documento(request.user, d.pk), 201 if nuevo else 200


@admin
def cambiar_documento(request, datos, pk):
    """Documento fechado não se edita. Só se dá baixa na revisão."""
    d = motor.buscar(request.user, pk)
    if datos.get("revisar") is not False:
        raise Aviso("Un documento cerrado no se edita. Anúlalo y haz otro.", 409)
    cambiar(request.user, d, {"revisar": False})
    return documento(request.user, pk)


@mueve
def anular_documento(request, datos, pk):
    d = motor.anular(request.user, pk, datos.get("confirmar") is True)
    if d.sin_cerrar:  # não gera documento inverso: anota aqui quem anulou
        anotar(request.user, "anulado", d)
    return documento(request.user, pk)


@mueve
def entregar_documento(request, datos, pk):
    d = motor.entregar(request.user, pk, datos)
    return {**documento(request.user, pk), "resto": enlace(d.derivados.filter(estado=Documento.PENDIENTE).first())}


@mueve
def devolver_documento(request, datos, pk):
    d, nuevo = motor.devolver(request.user, pk, datos)
    return documento(request.user, d.pk), 201 if nuevo else 200


rutas = [
    path("documentos", ruta(GET=ver_documentos, POST=crear_documento)),
    path("documentos/<int:pk>", ruta(GET=ver_documento, PATCH=cambiar_documento)),
    path("documentos/<int:pk>/anular", ruta(POST=anular_documento)),
    path("documentos/<int:pk>/devolver", ruta(POST=devolver_documento)),
    path("documentos/<int:pk>/entregar", ruta(POST=entregar_documento)),
]
