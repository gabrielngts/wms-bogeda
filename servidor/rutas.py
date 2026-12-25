"""Todos os endereços: cada área traz os seus."""
from django.urls import include, path

from .aparato import api as aparato
from .catalogo import api as catalogo
from .consultor import api as consultor
from .conteo import api as conteo
from .cuentas import api as cuentas
from .cuentas import parametros, sesion
from .importar import api as importar
from .informes import api as informes
from .integrar import api as integrar
from .integrar import v1
from .nucleo.web import web
from .stock import api as stock

AREAS = (sesion, cuentas, parametros, catalogo, stock, conteo, importar, informes, consultor, aparato, integrar, v1)

urlpatterns = [
    path("api/", include([r for area in AREAS for r in area.rutas])),
    path("", web),
    path("<path:archivo>", web),
]
