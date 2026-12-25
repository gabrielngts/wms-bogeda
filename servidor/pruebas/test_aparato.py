"""O que o aparelho baixa e o que sobe depois de ficar sem sinal."""
import gzip
import json
import time

from django.conf import settings
from django.test import TestCase

from ..models import (
    Codigo,
    Contacto,
)
from ..stock import motor
from .base import Base


class Sync(Base, TestCase):
    def setUp(self):
        self.preparar()
        Codigo.objects.create(empresa=self.e, producto=self.p, codigo="780001", factor=12)

    def pide(self, quien=None, **k):
        r = self.cliente(quien or self.admin).get("/api/sync", k)
        self.assertEqual(r.status_code, 200, r.content)
        return r.json()

    def test_solo_lo_que_cambio(self):
        self.entra(20)
        q = self.producto("CLO", "Cloro")
        a = self.pide()
        self.assertTrue(a["completo"])
        self.assertEqual({p["id"] for p in a["productos"]}, {self.p.pk, q.pk})
        p = next(p for p in a["productos"] if p["id"] == self.p.pk)
        self.assertEqual(p["codigos"], [["780001", 12]])
        self.assertEqual(p["stock"][str(self.central.pk)][:3], [20, 0, 0])
        self.assertEqual(self.pide(desde=a["version"])["productos"], [])
        d = self.sale(5)
        b = self.pide(desde=a["version"])
        self.assertEqual([x["id"] for x in b["productos"]], [self.p.pk])
        self.assertEqual(b["productos"][0]["stock"][str(self.central.pk)][0], 15)
        motor.anular(self.admin, d.pk)
        self.assertEqual(len(self.pide(desde=b["version"])["productos"]), 1)

    def test_backup_mas_viejo_que_el_aparato(self):
        self.entra(1)
        self.assertTrue(self.pide(desde=9999)["completo"])

    def test_costo_y_contactos(self):
        self.entra(20)
        Contacto.objects.create(empresa=self.e, nombre="Demaria", es_proveedor=True)
        self.assertIn("costo", self.pide()["productos"][0])
        self.assertNotIn("costo", self.pide(self.luis)["productos"][0])
        self.assertEqual(self.pide(self.luis, contactos=1)["contactos"][0]["nombre"], "Demaria")
        self.assertNotIn("contactos", self.pide(self.eva, contactos=1))

    def test_no_cuenta_como_actividad(self):
        c = self.cliente(self.admin)
        s = c.session
        s["visto"] = visto = time.time() - 120
        s.save()
        c.get("/api/sync")
        self.assertEqual(c.session["visto"], visto)
        c.get("/api/inicio")
        self.assertGreater(c.session["visto"], visto)
        s = c.session
        s["visto"] = time.time() - 9999
        s.save()
        self.assertEqual(c.get("/api/sync").status_code, 423)

    def test_editar_un_producto_viaja(self):
        v = self.pide()["version"]
        c = self.cliente(self.admin)
        r = c.patch(f"/api/productos/{self.p.pk}", json.dumps({"nombre": "Aceite 2 L"}), content_type="application/json")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.pide(desde=v)["productos"][0]["nombre"], "Aceite 2 L")

    def test_upc_y_ean(self):
        Codigo.objects.create(empresa=self.e, producto=self.p, codigo="012345678905")
        c = self.cliente(self.luis)
        for codigo in ("012345678905", "0012345678905"):
            self.assertEqual(c.get("/api/codigo/" + codigo).status_code, 200)

    def test_archivos_para_instalar(self):
        r = self.client.get("/sw.js")
        self.assertEqual(r["Content-Type"], "text/javascript; charset=utf-8")
        t = r.content.decode()
        self.assertNotIn("__VERSION__", t)
        self.assertNotIn("__ARCHIVOS__", t)
        self.assertIn('"/app.js"', t)
        for archivo in json.loads(t[t.index("["):t.index("]") + 1]):
            self.assertEqual(self.client.get(archivo).status_code, 200, archivo)
        m = self.client.get("/manifest.webmanifest")
        self.assertEqual(m["Content-Type"], "application/manifest+json")
        for i in json.loads(m.content)["icons"]:
            self.assertEqual(self.client.get("/" + i["src"].lstrip("/")).status_code, 200)

    def test_archivos_comprimidos(self):
        entero, corto = self.client.get("/app.js"), self.client.get("/app.js", headers={"accept-encoding": "gzip"})
        self.assertFalse(entero.has_header("Content-Encoding"))
        self.assertEqual(gzip.decompress(corto.content), entero.content)
        self.assertEqual(self.client.get("/app.js", headers={"if-none-match": corto["ETag"]}).status_code, 304)
        self.assertEqual(self.client.get("/").content.count(b"modulepreload"), len(list(settings.WEB.rglob("*.js"))) - 1 - len(list((settings.WEB / "lib").rglob("*.js"))))
