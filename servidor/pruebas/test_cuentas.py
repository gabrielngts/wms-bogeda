"""O que é da conta: os parâmetros que só o suporte muda, e o que ela lembra de um aparelho para outro."""
import io
import time
from datetime import timedelta
from unittest.mock import patch

from django.core.management import call_command
from django.test import TestCase
from django.utils import timezone

from ..models import Empresa, Registro
from ..nucleo.version import clave_de_soporte, instalacion
from .base import Base


class Parametros(Base, TestCase):
    def setUp(self):
        self.preparar()
        self.a, self.b = map(self.cliente, (self.admin, self.luis))
        self.clave = clave_de_soporte(self.e.pk)

    def abre(self, clave, quien=None):
        return self.post(quien or self.a, "soporte", clave=clave)

    def test_sin_la_clave_no_se_ve_ni_se_cambia(self):
        for r in (self.a.get("/api/parametros"), self.patch(self.a, "parametros", texto="iva = 1")):
            self.assertEqual((r.status_code, r.json()["codigo"]), (403, "soporte"))
        self.assertEqual(self.abre(self.clave, self.b).status_code, 403)  # nem com a chave, se não administra

    def test_la_clave_es_de_hoy_y_de_esta_empresa(self):
        otra = Empresa.objects.create(nombre="Otra")
        with patch("servidor.nucleo.version.timezone.localdate", return_value=timezone.localdate() - timedelta(1)):
            ayer = clave_de_soporte(self.e.pk)
        for mala in (clave_de_soporte(otra.pk), ayer, instalacion(self.e.pk), ""):
            self.assertEqual(self.abre(mala).status_code, 403, mala)
        r = self.abre(self.clave.replace("-", " ").lower())  # como se dita por telefone
        self.assertIn("iva = 19", r.json()["texto"])
        self.assertTrue(Registro.objects.filter(accion="soporte", usuario=self.admin).exists())

    def test_a_la_quinta_mala_hay_que_esperar(self):
        self.assertEqual([self.abre("x").status_code for _ in range(6)], [403] * 5 + [429])
        self.assertEqual(self.abre(self.clave).status_code, 429)

    def test_se_cierra_sola(self):
        self.abre(self.clave)
        self.assertEqual(self.a.get("/api/parametros").status_code, 200)
        s = self.a.session
        s["soporte"] = time.time() - 31 * 60
        s.save()
        self.assertEqual(self.a.get("/api/parametros").status_code, 403)

    def test_el_texto_va_y_vuelve(self):
        r = self.parametros("; de otro cliente\n[ventas]\nIVA = 19,5\nvende_sin_stock=sí\n\ntolerancia_conteo = 2,5\nminutos_bloqueo = 0")
        self.assertEqual({c["nombre"]: (c["antes"], c["despues"]) for c in r.json()["cambios"]},
                         {"iva": ("19", "19,5"), "vende_sin_stock": ("no", "si"), "tolerancia_conteo": ("0", "2,5"), "minutos_bloqueo": ("15", "0")})
        self.assertEqual(self.parametros(r.json()["texto"]).json()["cambios"], [])
        self.e.refresh_from_db()
        self.assertEqual((float(self.e.iva), self.e.vende_sin_stock, self.e.minutos_bloqueo, self.e.dias_aviso), (19.5, True, 0, 30))
        cambio = Registro.objects.filter(objeto="empresa", accion="cambio").get()
        self.assertEqual(cambio.antes["minutos_bloqueo"], 15)

    def test_probar_no_guarda(self):
        self.assertEqual(len(self.parametros("iva = 10", probar=True).json()["cambios"]), 1)
        self.e.refresh_from_db()
        self.assertEqual(self.e.iva, 19)

    def test_una_linea_mala_no_deja_nada_a_medias(self):
        for mala in ("iva = mucho", "iva = 101", "iva = 19,555", "dias_aviso = 1,5", "dias_aviso = -1", "usa_lotes = quizás",
                     "usa_lotes", "inventado = 1", "nombre = Otra", "vende_sin_stock = no"):
            r = self.parametros(f"vende_sin_stock = si\n{mala}")
            self.assertEqual(r.status_code, 400, mala)
            self.assertIn("Línea 2", r.json()["error"], mala)
        self.assertEqual(self.parametros("; nada\n").status_code, 400)
        self.e.refresh_from_db()
        self.assertFalse(self.e.vende_sin_stock)

    def test_el_cliente_solo_cambia_sus_datos(self):
        r = self.patch(self.a, "empresa", nombre="Ana y Cía", usa_pedidos=True, minutos_bloqueo=0)
        self.assertEqual((r.json()["nombre"], r.json()["usa_pedidos"], r.json()["minutos_bloqueo"]), ("Ana y Cía", False, 15))

    def test_el_comando_da_la_clave(self):
        fuera = io.StringIO()
        call_command("soporte", instalacion(self.e.pk), stdout=fuera)
        self.assertIn(self.clave, fuera.getvalue())


class Recuerdo(Base, TestCase):
    def setUp(self):
        self.preparar()
        self.b = self.cliente(self.luis)

    def test_vuelve_en_otro_aparato(self):
        r = {"bodega": self.local.pk, "tema": "oscuro", "historial": [[f"productos/{self.p.pk}", "Aceite 1 L", "productos", 1766600000000]]}
        self.assertEqual(self.patch(self.b, "yo", recuerdo=r).status_code, 200)
        self.assertEqual(self.cliente(self.luis).get("/api/yo").json()["usuario"]["recuerdo"], r)

    def test_solo_entra_lo_que_la_pantalla_usa(self):
        bueno = ["productos/1", "x", "productos", 1]
        malos = [
            {"tema": "rosa"}, {"bodega": "1"}, {"bodega": True}, {"historial": "x"}, {"historial": [bueno] * 9},
            *({"historial": [[*bueno[:i], x, *bueno[i + 1:]]]} for i, x in (
                (0, "https://malo.cl/"), (0, "javascript:alert(1)"), (1, "x" * 121), (2, "x y"), (3, 0), (3, "1")))]
        for r in malos:
            self.assertEqual(self.patch(self.b, "yo", recuerdo=r).status_code, 400, r)
        self.patch(self.b, "yo", recuerdo={"tema": "claro", "sobra": 1})
        self.luis.refresh_from_db()
        self.assertEqual(self.luis.recuerdo, {"bodega": None, "tema": "claro", "historial": []})
