"""Em produção, um defeito do programa fica escrito: com o rastro, a quem aconteceu, e sem nenhuma chave."""
import logging
import os
import subprocess
import sys
from types import SimpleNamespace

from django.conf import settings
from django.test import RequestFactory, SimpleTestCase

from ..nucleo.fallas import Formato

# Noutro processo: os ajustes de produção só valem ao ligar.
FALLA = """
import django; django.setup()
from django.test import Client
from servidor.cuentas import sesion
def romper(*a): raise RuntimeError("se rompió adentro")
c = Client(raise_request_exception=False, headers={"host": "app.cl"})
print(c.get("/api/no-existe", secure=True).status_code)
sesion._yo = romper
print(c.get("/api/yo", secure=True).status_code)
"""


class Fallas(SimpleTestCase):
    def test_en_produccion_el_error_queda_escrito(self):
        r = subprocess.run([sys.executable, "-X", "utf8", "-c", FALLA], cwd=settings.RAIZ, capture_output=True, encoding="utf-8", timeout=60,
                           env={**os.environ, "DJANGO_SETTINGS_MODULE": "servidor.config", "DESARROLLO": "0", "DOMINIO": "app.cl"})
        self.assertEqual(r.stdout.split(), ["404", "500"], r.stderr)
        self.assertIn("ERROR Internal Server Error: /api/yo", r.stderr)
        self.assertIn("Traceback", r.stderr)
        self.assertIn("RuntimeError: se rompió adentro", r.stderr)
        self.assertNotIn("no-existe", r.stderr)  # um endereço que não existe não é defeito

    def escribir(self, request, texto="Internal Server Error: %s"):
        x = logging.LogRecord("django.request", logging.ERROR, "", 0, texto, (request.path,), None)
        x.request = request
        return Formato("{message}", style="{").format(x)

    def test_dice_a_quien_le_paso(self):
        request = RequestFactory().post("/api/documentos")
        request.session = SimpleNamespace(_session_cache={"codigo": "A1B2C3"})
        request._cached_user = SimpleNamespace(pk=7, empresa_id=3)
        self.assertEqual(self.escribir(request), "Internal Server Error: /api/documentos [POST empresa 3 usuario 7 sesion A1B2C3]")

    def test_sin_entrar_no_pregunta_al_banco(self):
        request = RequestFactory().get("/api/yo")  # SimpleTestCase recusa qualquer consulta
        self.assertEqual(self.escribir(request), "Internal Server Error: /api/yo")

    def test_la_llave_no_se_escribe(self):
        texto = self.escribir(RequestFactory().get("/api/v1/enlace/bdg_Abc-12_3xyz.csv"))
        self.assertEqual(texto, "Internal Server Error: /api/v1/enlace/bdg_***.csv")
