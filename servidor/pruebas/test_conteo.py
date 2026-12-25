"""Contagem às cegas, com vendas no meio."""
import json
import uuid

from django.db import IntegrityError, transaction
from django.test import TestCase

from ..conteo import reglas as conteo
from ..models import (
    Documento,
    ProductoBodega,
)
from ..stock import motor
from .base import ConConteo, hace


class Conteo(ConConteo, TestCase):
    def test_t11_venta_durante_el_conteo(self):
        self.tolera(2)
        d = self.abrir()
        self.cuenta(d, 18)
        self.sale(3)
        self.cierra(d)
        self.assertEqual(self.saldo(), 15)
        a = Documento.objects.get(motivo="CONTEO")
        self.assertEqual(a.movimientos.get().cantidad, -2)
        self.assertEqual(a.origen, d)

    def test_t12_pasa_la_tolerancia(self):
        self.tolera(1)
        d = self.abrir()
        self.cuenta(d, 18)
        self.falla("recontar", self.cierra, d)
        self.assertEqual(self.saldo(), 20)
        self.cuenta(d, 17, segunda=True)
        self.cierra(d)
        self.assertEqual(self.saldo(), 17)
        x = d.lineas.get(producto=self.p)
        self.assertEqual((x.hecha, x.segunda, x.sistema), (18, 17, 20))

    def test_t13_un_conteo_por_bodega(self):
        d = self.abrir()
        e = self.falla("conteo_abierto", self.abrir, self.admin)
        self.assertEqual(e.datos["conteo"], d.pk)
        self.abrir(bodega=self.local)
        with self.assertRaises(IntegrityError), transaction.atomic():
            Documento.objects.create(empresa=self.e, uid=uuid.uuid4(), numero=99, tipo="CONTEO", motivo="TODO",
                                     estado="PENDIENTE", bodega=self.central, creado_por=self.admin)

    def test_abrir_dos_veces_el_mismo(self):
        uid = str(uuid.uuid4())
        a = conteo.abrir(self.luis, {"uid": uid, "bodega": self.central.pk})
        b = conteo.abrir(self.luis, {"uid": uid, "bodega": self.central.pk})
        self.assertEqual(a.pk, b.pk)

    def test_venta_sin_senal_que_llega_antes_de_cerrar(self):
        d = self.abrir()
        cuando = hace(30)
        self.cuenta(d, 17)
        self.sale(3, sin_senal=True, fecha=cuando)
        self.assertEqual(conteo.diferencias(self.e, d)[0][2], 0)

    def test_venta_sin_senal_que_llega_tarde_se_revisa(self):
        self.tolera(5)
        d = self.abrir()
        antes = hace(30)
        self.cuenta(d, 17)
        self.cierra(d)
        self.assertTrue(self.sale(3, sin_senal=True, fecha=antes).revisar)
        self.assertFalse(self.sale(1, sin_senal=True, fecha=hace()).revisar)

    def test_no_contado_no_es_cero(self):
        d = self.abrir()
        self.cuenta(d, 20)
        filas = {str(self.p.pk): "0"}
        self.falla("no_contados", conteo.cerrar, self.admin, d.pk, {"diferencias": filas})
        self.cierra(d)
        self.assertEqual(self.saldo(self.q), 20)

    def test_no_contado_en_cero(self):
        d = self.abrir()
        self.cuenta(d, 20)
        self.cierra(d, no_contados="cero")
        self.assertEqual((self.saldo(), self.saldo(self.q)), (20, 0))

    def test_alcance(self):
        self.q.categoria = "Limpieza"
        self.q.save()
        ProductoBodega.objects.create(producto=self.p, bodega=self.central, ubicacion="A-03")
        d = self.abrir(alcance="CATEGORIA", valor="limpieza")
        self.cuenta(d, 20, self.q)
        self.cierra(d, no_contados=None)
        d = self.abrir(alcance="PASILLO", valor="a")
        self.cuenta(d, 20)
        self.cierra(d, no_contados=None)
        self.falla("", self.abrir, alcance="PASILLO")

    def test_cambia_mientras_se_revisa(self):
        self.tolera(5)
        d = self.abrir()
        self.cuenta(d, 20)
        vistas = {str(self.p.pk): "0"}
        self.cuenta(d, 19, previa="20")
        self.falla("cambio", conteo.cerrar, self.admin, d.pk, {"diferencias": vistas, "no_contados": "dejar"})

    def test_dos_personas_el_mismo_producto(self):
        d = self.abrir()
        self.assertEqual(self.cuenta(d, 8)["estado"], "ok")
        r = self.cuenta(d, 12, quien=self.admin)
        self.assertEqual((r["estado"], r["cantidad"], r["quien"]), ("ya_contado", 8, "Luis"))
        self.assertEqual(self.cuenta(d, 20, quien=self.admin, previa="8")["estado"], "ok")
        self.assertEqual(d.lineas.get().hecha, 20)

    def test_reenviar_lo_contado(self):
        d = self.abrir()
        hora = hace(1)
        for _ in range(3):
            self.assertEqual(self.cuenta(d, 8, contado_en=hora)["estado"], "ok")
        self.assertEqual(d.lineas.count(), 1)

    def test_quitar_no_es_cero(self):
        d = self.abrir()
        self.cuenta(d, 1)
        self.cuenta(d, 20, self.q)
        self.assertEqual(self.cuenta(d, None, quitar=True)["estado"], "ok")
        self.cierra(d)
        self.assertEqual(self.saldo(), 20)

    def test_un_error_no_frena_lo_demas(self):
        d = self.abrir()
        r = conteo.contar(self.luis, d.pk, {"lineas": [
            {"producto": 999999, "cantidad": 1}, {"producto": self.p.pk, "cantidad": 1.5},
            {"producto": "x"}, {"producto": self.q.pk, "cantidad": 20}]})
        self.assertEqual([x["estado"] for x in r], ["error", "error", "error", "ok"])

    def test_quien_cierra(self):
        d = self.abrir()
        self.cuenta(d, 20)
        self.falla("", self.cierra, d, self.luis)
        self.e.bodega_ajusta = True
        self.e.save()
        self.luis.refresh_from_db()
        self.cierra(d, self.luis)
        self.assertEqual(conteo.cerrar(self.admin, d.pk, {}).pk, d.pk)  # cerrar dos veces no repite
        self.falla("conteo_cerrado", self.cuenta, d, 5)
        self.falla("", motor.anular, self.admin, d.pk)

    def test_descartar(self):
        d = self.abrir(self.admin)
        self.falla("", conteo.descartar, self.luis, d.pk)
        conteo.descartar(self.admin, d.pk)
        self.abrir()

    def test_es_ciego(self):
        """Quem só conta não recebe o número do sistema em nenhuma resposta."""
        d = self.abrir()
        c = self.cliente(self.luis)
        r = c.post(f"/api/conteos/{d.pk}/contar", json.dumps(
            {"lineas": [{"producto": self.p.pk, "cantidad": 13}]}), content_type="application/json")
        self.assertEqual(r.json(), {"lineas": [{"producto": self.p.pk, "estado": "ok", "cantidad": 13}]})
        for camino in ("", "/revision"):
            r = c.get(f"/api/conteos/{d.pk}{camino}")
            self.assertEqual(r.status_code, 200)
            self.assertNotIn("sistema", r.content.decode())
            self.assertNotIn("diferencia", r.content.decode())
        r = self.cliente(self.admin).get(f"/api/conteos/{d.pk}/revision").json()
        self.assertEqual((r["diferencias"][0]["diferencia"], r["valor"], r["no_contados"]), (-7, -7000, 1))

    def test_otra_empresa(self):
        d = self.abrir()
        otra = type(self.e).objects.create(nombre="Otra")
        c = self.cliente(self.usuario("x@y.cl", "ADMIN", otra))
        self.assertEqual(c.get(f"/api/conteos/{d.pk}").status_code, 404)
        self.assertEqual(c.post(f"/api/conteos/{d.pk}/descartar", "{}", content_type="application/json").status_code, 404)
        self.assertEqual(self.cliente(self.eva).get("/api/conteos").status_code, 403)


class Contado(ConConteo, TestCase):
    """Uma contagem não pode corrigir duas vezes o mesmo erro."""

    def test_venta_errada_que_se_anula_despues_de_contar(self):
        venta = self.sale(3)  # nunca aconteceu: na prateleira seguem 20
        d = self.abrir()
        self.tolera(5)
        self.cuenta(d, 20)
        motor.anular(self.admin, venta.pk)
        self.falla("recontar", self.cierra, d)
        self.cuenta(d, 20, segunda=True)
        self.cierra(d)
        self.assertEqual(self.saldo(), 20)

    def test_ajuste_en_medio_del_conteo(self):
        self.sale(3)
        d = self.abrir()
        self.tolera(5)
        self.cuenta(d, 20)
        for n in (19, 20):  # ajustar de novo, já recontado, volta a pedir
            self.doc("AJUSTE", "ERROR", {"producto": self.p.pk, "hecha": n, "sistema": int(self.saldo())})
            self.falla("recontar", self.cierra, d)
            self.assertEqual(self.cuenta(d, 20, segunda=True)["estado"], "ok")
        self.cierra(d)
        self.assertEqual(self.saldo(), 20)

    def test_lo_que_se_vende_y_se_anula_despues_no_molesta(self):
        d = self.abrir()
        self.cuenta(d, 20)
        motor.anular(self.admin, self.sale(3).pk)
        self.cierra(d)
        self.assertEqual(self.saldo(), 20)

    def test_anular_algo_anterior_a_un_conteo_cerrado_pregunta(self):
        venta = self.sale(3)
        d = self.abrir()
        self.tolera(5)
        self.cuenta(d, 20)
        self.cierra(d)
        self.falla("contado", motor.anular, self.admin, venta.pk)
        self.assertEqual(self.saldo(), 20)
        motor.anular(self.admin, venta.pk, confirmar=True)
        self.assertEqual(self.saldo(), 23)
