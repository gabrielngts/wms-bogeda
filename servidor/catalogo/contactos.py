"""Fornecedores e clientes."""
from django.db import transaction

from ..models import Contacto
from ..nucleo import rut
from ..nucleo import validar as v
from ..nucleo.base import cambiar, mio, otro_igual, turno
from ..nucleo.idioma import t
from ..nucleo.validar import Aviso

CAMPOS = ("id", "nombre", "rut", "es_proveedor", "es_cliente", "giro", "direccion",
          "comuna", "telefono", "email", "activo")


# Como se lê cada campo. A importação lê igual.
FORMA = {
    "nombre": (v.texto, "el nombre", 120, True), "rut": (rut.leer,), "giro": (v.texto, "el giro"),
    "direccion": (v.texto, "la dirección"), "comuna": (v.texto, "la comuna"), "telefono": (v.texto, "el teléfono"),
    "email": (v.texto, "el correo"), "es_proveedor": (v.si_no, "es_proveedor"), "es_cliente": (v.si_no, "es_cliente"),
    "activo": (v.si_no, "activo")}


def lista(usuario, tipo=""):
    c = Contacto.objects.filter(empresa_id=usuario.empresa_id)
    if tipo in ("proveedor", "cliente"):
        c = c.filter(**{"es_" + tipo: True}, activo=True)
    return list(c.values(*CAMPOS)[:5000])


@transaction.atomic
def crear(usuario, datos):
    turno(usuario)
    return Contacto.objects.create(empresa_id=usuario.empresa_id, **_leer(usuario, {"nombre": None, **datos}))


@transaction.atomic
def modificar(usuario, pk, datos):
    turno(usuario)
    c = mio(usuario, Contacto.objects, pk, "Ese contacto")
    cambiar(usuario, c, _leer(usuario, datos, c))
    return c


def _leer(usuario, datos, c=None):
    r = v.campos(datos, **FORMA)
    if "nombre" in r and (not c or c.nombre.lower() != r["nombre"].lower()):
        if otro_igual(usuario, Contacto.objects, c, nombre__iexact=r["nombre"]):
            raise Aviso("Ya tienes un contacto con ese nombre.", 409)
    otro = r.get("rut") and otro_igual(usuario, Contacto.objects, c, rut=r["rut"])
    if otro:
        raise Aviso(t("Ese RUT ya es de {nombre}.", nombre=otro.nombre), 409)
    if not (r.get("es_proveedor", c and c.es_proveedor) or r.get("es_cliente", c and c.es_cliente)):
        raise Aviso("Marca si es proveedor, cliente o ambos.")
    return r
