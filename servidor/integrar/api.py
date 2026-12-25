"""O que o administrador vê das integrações: as chaves, e como se cria e se revoga uma."""
from django.urls import path

from ..informes.api import pedido_fijo
from ..models import Llave
from ..nucleo import validar as v
from ..nucleo.http import admin, ruta
from . import llaves

PERMISOS = (Llave.LEER, Llave.ENVIAR, Llave.ENLACE)


@admin
def ver_llaves(request, datos):
    return {"filas": llaves.lista(request.user)}


@admin
def crear_llave(request, datos):
    u, mas = request.user, {}
    permiso = v.opcion(datos.get("permiso"), PERMISOS, "Elige qué puede hacer la llave.")
    if permiso == Llave.ENLACE:
        clave = v.texto(datos.get("informe"), "el informe", 40, obligatorio=True)
        mas = {"informe": clave, "pedido": pedido_fijo(u, clave, datos.get("pedido"))}
    llave, texto = llaves.crear(u, datos, permiso, **mas)
    return {"id": llave.pk, "nombre": llave.nombre, "llave": texto}, 201


@admin
def revocar_llave(request, datos, pk):
    llaves.revocar(request.user, pk)
    return {}


rutas = [
    path("llaves", ruta(GET=ver_llaves, POST=crear_llave)),
    path("llaves/<int:pk>", ruta(DELETE=revocar_llave)),
]
