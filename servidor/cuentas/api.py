"""O que o administrador configura: usuários, bodegas e as opções da empresa."""
from django.db import transaction
from django.urls import path

from ..models import Bodega, Documento, Producto, Saldo, Usuario
from ..nucleo import rut
from ..nucleo import validar as v
from ..nucleo.base import anotar, cambiar, mio, otro_igual, turno, ver
from ..nucleo.http import admin, ruta
from ..nucleo.idioma import t
from ..nucleo.validar import Aviso
from ..stock.fichas import abiertos
from . import sesion

# ---------------------------------------------------------------- usuários

USUARIO = ("id", "nombre", "email", "rol", "activo", "last_login")
_ROL = (v.opcion, dict(Usuario.ROLES), "Elige qué puede hacer este usuario.")


@admin
def ver_usuarios(request, datos):
    return {"filas": list(
        Usuario.objects.filter(empresa_id=request.user.empresa_id).order_by("nombre").values(*USUARIO))}


@admin
def crear_usuario(request, datos):
    u = sesion.usuario_nuevo(datos, "el nombre", empresa_id=request.user.empresa_id,
                             **v.campos({"rol": datos.get("rol")}, rol=_ROL))
    u.save()
    anotar(request.user, "creado", u, despues={"rol": u.rol})
    return ver(u, USUARIO), 201


@admin
def cambiar_usuario(request, datos, pk):
    with transaction.atomic():
        turno(request.user)
        u = mio(request.user, Usuario.objects, pk, "Ese usuario")
        cambios = v.campos(datos, nombre=(v.texto, "el nombre", 80, True), rol=_ROL, activo=(v.si_no, "activo"))
        deja_admin = cambios.get("rol", u.rol) != Usuario.ADMIN or not cambios.get("activo", u.activo)
        otros = Usuario.objects.filter(empresa_id=u.empresa_id, rol=Usuario.ADMIN, activo=True)
        if u.es_admin and u.activo and deja_admin and not otros.exclude(pk=u.pk).exists():
            raise Aviso("Debe quedar al menos un administrador activo.", 409)
        cambiar(request.user, u, cambios)
        if datos.get("clave"):
            sesion.cambiar_clave(request, u, datos["clave"])
    return ver(u, USUARIO)


# ---------------------------------------------------------------- bodegas

BODEGA = ("id", "nombre", "direccion", "comuna", "tipo", "activa")


@admin
def ver_bodegas(request, datos):
    return {"filas": list(Bodega.objects.filter(empresa_id=request.user.empresa_id).values(*BODEGA))}


def _leer_bodega(usuario, datos, b=None):
    r = v.campos(datos, nombre=(v.texto, "el nombre", 60, True), direccion=(v.texto, "la dirección"),
                 comuna=(v.texto, "la comuna"))
    if "nombre" in r and otro_igual(usuario, Bodega.objects, b, nombre__iexact=r["nombre"]):
        raise Aviso("Ya tienes una bodega con ese nombre.", 409)
    return r


@admin
def crear_bodega(request, datos):
    b = Bodega.objects.create(empresa_id=request.user.empresa_id,
                              **_leer_bodega(request.user, {"nombre": None, **datos}))
    return ver(b, BODEGA), 201


@admin
def cambiar_bodega(request, datos, pk):
    with transaction.atomic():
        turno(request.user)
        b = mio(request.user, Bodega.objects, pk, "Esa bodega")
        cambios = {**_leer_bodega(request.user, datos, b), **v.campos(datos, activa=(v.si_no, "activa"))}
        if cambios.get("activa") is False:
            _se_puede_cerrar(b)
        cambiar(request.user, b, cambios)
    return ver(b, BODEGA)


def _se_puede_cerrar(b):
    if b.tipo == Bodega.DANADOS:
        raise Aviso("Esta bodega la usa el sistema para lo que llega dañado.")
    if Saldo.objects.filter(bodega=b).exclude(cantidad=0).exists():
        raise Aviso("Todavía hay stock en esta bodega.", 409)
    if Documento.objects.filter(bodega=b, estado=Documento.PENDIENTE).exists():
        raise Aviso("Todavía hay pedidos, compras o un conteo abiertos en esta bodega.", 409)
    otras = Bodega.objects.filter(empresa_id=b.empresa_id, activa=True, tipo=Bodega.NORMAL)
    if not otras.exclude(pk=b.pk).exists():
        raise Aviso("Necesitas al menos una bodega activa.")


# ---------------------------------------------------------------- empresa

EMPRESA = ("nombre", "rut", "giro", "direccion", "comuna", "vende_sin_stock", "usa_pedidos",
           "usa_lotes", "dias_aviso", "bodega_ajusta", "tolerancia_conteo", "minutos_bloqueo")


@admin
def ver_empresa(request, datos):
    return ver(request.user.empresa, EMPRESA)


@admin
def cambiar_empresa(request, datos):
    e = request.user.empresa
    c = v.campos(
        datos, nombre=(v.texto, "el nombre", 120, True), rut=(rut.leer,), giro=(v.texto, "giro"),
        direccion=(v.texto, "direccion"), comuna=(v.texto, "comuna"), vende_sin_stock=(v.si_no, "vende_sin_stock"),
        bodega_ajusta=(v.si_no, "bodega_ajusta"), usa_pedidos=(v.si_no, "usa_pedidos"),
        usa_lotes=(v.si_no, "usa_lotes"), dias_aviso=(v.entero, "los días"),
        tolerancia_conteo=(lambda x: v.numero(x or 0, "la tolerancia"),), minutos_bloqueo=(v.entero, "los minutos"))
    # Desligar esconde as telas: não pode sobrar nada preso atrás delas.
    if c.get("usa_pedidos") is False and abiertos(e.pk).exists():
        raise Aviso("Todavía hay pedidos o compras pendientes. Ciérralos o anúlalos primero.", 409)
    n = Producto.objects.filter(empresa=e, controla_lote=True).count() if c.get("usa_lotes") is False else 0
    if n:
        raise Aviso(t("Hay {n} productos con vencimiento. Quítaselo a cada uno en su ficha primero.", n=n), 409)
    if c.get("dias_aviso", 0) > 365:
        raise Aviso("El aviso puede ser de hasta 365 días.")
    if c.get("minutos_bloqueo", 0) > 1440:
        raise Aviso("El bloqueo puede ser de hasta 1.440 minutos.")
    cambiar(request.user, e, c)
    return ver(e, EMPRESA)


rutas = [
    path("usuarios", ruta(GET=ver_usuarios, POST=crear_usuario)),
    path("usuarios/<int:pk>", ruta(PATCH=cambiar_usuario)),
    path("bodegas", ruta(GET=ver_bodegas, POST=crear_bodega)),
    path("bodegas/<int:pk>", ruta(PATCH=cambiar_bodega)),
    path("empresa", ruta(GET=ver_empresa, PATCH=cambiar_empresa)),
]
