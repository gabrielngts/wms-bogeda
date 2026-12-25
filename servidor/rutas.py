"""Todos os endereços: cada área traz os seus."""
from django.urls import include, path

from .aparato import api as aparato
from .catalogo import api as catalogo
from .conteo import api as conteo
from .cuentas import api as cuentas
from .cuentas import sesion
from .importar import api as importar
from .informes import api as informes
from .integrar import api as integrar
from .integrar import v1
from .nucleo.web import web
from .stock import api as stock

AREAS = (sesion, cuentas, catalogo, stock, conteo, importar, informes, aparato, integrar, v1)

urlpatterns = [
    path("api/", include([r for area in AREAS for r in area.rutas])),
    path("", web),
    path("<path:archivo>", web),
]
