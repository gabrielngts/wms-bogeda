"""Pedidos, compras por chegar, lotes, traslado e avaria."""
import uuid
from datetime import timedelta
from decimal import Decimal

from django.db import transaction
from django.test import TestCase, TransactionTestCase
from django.utils import timezone

from ..conteo import reglas as conteo
from ..models import (
    Bodega,
    Documento,
    Empresa,
    Linea,
    Movimiento,
    ProductoBodega,
    Registro,
    Saldo,
)
from ..nucleo.validar import Aviso
from ..stock import motor
from ..stock.fichas import documento
from .base import ConPedidos


class Pedidos(ConPedidos, TestCase):
    def setUp(self):
        self.preparar()

    def falla(self, texto, f, *a, **k):
        antes = (Documento.objects.count(), Movimiento.objects.count(), Linea.objects.count())
        with self.assertRaises(Aviso) as c, transaction.atomic():
            f(*a, **k)
        self.assertIn(texto, c.exception.texto)
        self.assertEqual(antes, (Documento.objects.count(), Movimiento.objects.count(), Linea.objects.count()))
        return c.exception

    # ------------------------------------------------ pedido

    def test_t08_el_pedido_reserva(self):
        self.entra(20)
        d = self.pedido(8)
        s = self.stock()
        self.assertEqual((s["fisico"], s["reservado"], s["disponible"]), (20, 8, 12))
        self.assertEqual((d.estado, d.movimientos.count()), ("PENDIENTE", 0))
        self.falla("quedan 12 libres: 8 están en pedidos", self.sale, 13)
        self.sale(12)
        self.entrega(d, 8)
        self.assertEqual(self.saldo(), 0)

    def test_t09_entrega_incompleta(self):
        self.entra(20)
        d = self.pedido(10, entrega=self.en(1), nota="timbre 2")
        e = self.falla("Falta decidir", self.entrega, d, 6)
        self.assertEqual(e.codigo, "faltan")
        self.entrega(d, 6, resto="pendiente")
        d.refresh_from_db()
        self.assertEqual((d.estado, self.saldo()), ("CERRADO", 14))
        resto = d.derivados.get()
        self.assertEqual((resto.estado, resto.tipo, resto.contacto_id, resto.lineas.get().pedida),
                         ("PENDIENTE", "SALIDA", self.roble.pk, 4))
        self.assertEqual(self.stock()["disponible"], 10)
        self.assertEqual((resto.lineas.get().precio, resto.nota, str(resto.entrega)), (1990, "timbre 2", self.en(1)))

    def test_no_se_entregara_lo_que_falta(self):
        self.entra(20)
        d = self.pedido(10)
        self.entrega(d, 6, resto="no")
        self.assertEqual((d.derivados.count(), self.stock()["disponible"]), (0, 14))

    def test_entregar_dos_veces_no_duplica(self):
        self.entra(20)
        d = self.pedido(10)
        for _ in range(2):
            self.entrega(d, 6, resto="pendiente")
        self.assertEqual((self.saldo(), d.derivados.count()), (14, 1))
        e = self.falla("ya quedó guardado", self.entrega, d, 7, resto="no")
        self.assertEqual((e.codigo, e.datos["documento"]), ("ya_guardado", d.pk))

    def test_pedido_exige_cliente_y_la_opcion(self):
        self.entra(20)
        self.assertEqual(self.falla("Elige el cliente", self.pedido, 1, contacto=None).codigo, "cliente")
        self.falla("no se puede dejar pendiente", self.pedido, 1, motivo="MERMA")
        Empresa.objects.update(usa_pedidos=False)
        self.falla("no se puede dejar pendiente", self.pedido, 1)

    def test_r23_anular_suelta_la_reserva(self):
        self.entra(20)
        d = self.pedido(8)
        version = Empresa.objects.get().version
        motor.anular(self.admin, d.pk)
        d.refresh_from_db()
        self.assertEqual((d.estado, self.stock()["disponible"], d.derivados.count()), ("ANULADO", 20, 0))
        self.assertGreater(Empresa.objects.get().version, version)
        self.falla("Pedido 1 se anuló", self.entrega, d, 8)
        otro = self.pedido(1)
        self.falla("Solo puede anularlo quien lo creó", motor.anular, self.luis, otro.pk)

    def test_pedido_mas_grande_que_el_stock(self):
        self.entra(3)
        d = self.pedido(10)
        self.assertEqual(self.stock()["disponible"], -7)
        self.falla("Solo quedan 3 de Aceite 1 L.", self.entrega, d, 5, resto="no")
        self.entrega(d, 3, resto="pendiente")
        self.assertEqual((self.saldo(), self.stock()["disponible"]), (0, -7))

    def test_dos_pedidos_por_lo_mismo_no_se_bloquean(self):
        self.entra(10)
        a, b = self.pedido(8), self.pedido(8)
        self.entrega(b, 8)
        self.falla("Solo quedan 2", self.entrega, a, 8)
        self.entrega(a, 2, resto="no")
        self.assertEqual(self.saldo(), 0)

    def test_lo_que_no_es_del_pedido(self):
        self.entra(20)
        otro = self.producto("CLO", "Cloro 5 L")
        self.entra(5, p=otro)
        d = self.pedido(4)
        self.falla("Cloro 5 L no es de este pedido", self.entrega, d, {"producto": otro.pk, "hecha": 1})
        self.falla("El pedido es de 4", self.entrega, d, 5)
        self.falla("Todavía no hay nada preparado", self.entrega, d, 0)
        self.falla("Todavía no hay nada preparado", self.entrega, d)

    def test_entregar_sin_senal(self):
        self.entra(5)
        d = self.pedido(5)
        self.sale(5, sin_senal=True)
        hace = timezone.now() - timedelta(hours=2)
        d = self.entrega(d, 5, sin_senal=True, fecha=hace.isoformat())
        self.assertEqual((self.saldo(), d.revisar, d.fecha), (-5, True, hace))

    def test_la_fecha_es_la_de_la_entrega(self):
        self.entra(20)
        d = self.pedido(5)
        Documento.objects.filter(pk=d.pk).update(fecha=timezone.now() - timedelta(days=3))
        d = self.entrega(d, 5)
        self.assertGreater(d.fecha, timezone.now() - timedelta(minutes=1))
        self.assertEqual(d.movimientos.get().fecha, d.fecha)

    def test_pedido_repetido_por_corte(self):
        self.entra(20)
        uid = uuid.uuid4()
        a, b = self.pedido(8, uid=uid), self.pedido(8, uid=uid)
        self.assertEqual(a.pk, b.pk)
        self.entrega(a, 5, resto="no")
        self.assertEqual(self.pedido(8, uid=uid).pk, a.pk)
        self.falla("ya quedó guardado", self.sale, 8, uid=uid, contacto=self.roble.pk)

    def test_anular_un_pedido_entregado_devuelve_el_stock(self):
        self.entra(20)
        d = self.pedido(10)
        self.entrega(d, 6, resto="pendiente")
        motor.anular(self.admin, d.pk)
        self.assertEqual((self.saldo(), self.stock()["disponible"]), (20, 16))

    # ------------------------------------------------ compra por chegar

    def test_quien_entrego_hoy_puede_deshacerlo(self):
        self.entra(20)
        d = self.entrega(self.pedido(8), 8, quien=self.luis)  # o pedido é da Ana
        motor.anular(self.luis, d.pk)
        d = self.entrega(self.pedido(8, quien=self.luis), 8)  # e este quem entregou foi a Ana
        self.falla("Solo puedes anular", motor.anular, self.luis, d.pk)

    def test_t10_recibir_con_danadas(self):
        d = self.compra(50, 2000)
        self.assertEqual((self.stock()["por_llegar"], self.stock()["disponible"]), (50, 0))
        linea = {"producto": self.p.pk, "hecha": 48, "danada": 3}
        self.assertEqual(self.falla("Falta decidir", self.entrega, d, linea).codigo, "faltan")
        self.entrega(d, linea, resto="pendiente", externo="45910")
        self.assertEqual((self.saldo(), self.saldo(bodega=self.danados)), (45, 3))
        self.assertEqual((self.stock()["disponible"], self.stock()["por_llegar"], self.costo()), (45, 2, 2000))
        x = d.lineas.get()
        self.assertEqual((x.pedida, x.hecha, x.danada), (50, 48, 3))
        motor.anular(self.admin, d.pk)
        self.assertEqual((self.saldo(), self.saldo(bodega=self.danados), self.costo()), (0, 0, 0))
        self.assertEqual(Documento.objects.get(motivo="ANULACION").lineas.get().hecha, 48)

    def test_r14_llega_de_mas_o_algo_no_pedido(self):
        otro = self.producto("CLO", "Cloro 5 L")
        d = self.compra(10)
        self.entrega(d, {"producto": self.p.pk, "hecha": 12}, {"producto": otro.pk, "hecha": 2})
        self.assertEqual((self.saldo(), self.saldo(otro), d.derivados.count()), (12, 2, 0))

    def test_recibir_numeros_malos(self):
        d = self.compra(10)
        for linea, texto in (({"hecha": 2, "danada": 3}, "más dañadas"), ({"hecha": 1.5}, "unidades enteras"),
                             ({"hecha": -1}, "Revisa el número"), ({"hecha": 0}, "Escribe cuánto llegó")):
            self.falla(texto, self.entrega, d, {"producto": self.p.pk, **linea})

    def test_recibir_factura_repetida(self):
        self.entra(1, contacto=self.sur.pk, externo="45821")
        d = self.compra(5)
        self.assertEqual(self.falla("Ya registraste la factura 45821", self.entrega, d, 5, externo="45821").codigo,
                         "repetida")
        self.entrega(d, 5, externo="45821", confirmar=True)
        self.assertEqual(self.saldo(), 6)

    def test_un_producto_en_dos_lotes(self):
        y = self.yogur()
        d = self.compra(50, 300, y)
        partes = [{"producto": y.pk, "hecha": 30, "lote": "A", "vencimiento": self.en(10)},
                  {"producto": y.pk, "hecha": 18, "danada": 2, "lote": "B", "vencimiento": self.en(40)}]
        self.falla("Falta el lote", self.entrega, d, {"producto": y.pk, "hecha": 5}, resto="no")
        self.falla("dos veces con el mismo lote", self.entrega, d, partes[0], partes[0], resto="no")
        self.entrega(d, *partes, resto="pendiente")
        self.assertEqual(self.lotes(y), {"A": 30, "B": 16})
        self.assertEqual(self.lotes(y, self.danados), {"B": 2})
        self.assertEqual([(x.lote, x.pedida, x.hecha) for x in d.lineas.all()], [("A", 50, 30), ("B", 0, 18)])
        self.assertEqual(d.derivados.get().lineas.get().pedida, 2)

    def test_r12_llega_vencido(self):
        y = self.yogur()
        linea = {"lote": "V", "vencimiento": self.en(-1)}
        e = self.falla("va a Dañados", self.entra, 5, 300, y, linea=linea)
        self.assertEqual(e.codigo, "vencido")
        self.entra(5, 300, y, linea=linea, vencido=True)
        self.assertEqual((self.saldo(y), self.saldo(y, self.danados)), (0, 5))
        d = self.entra(2, 300, y, linea=linea, sin_senal=True)
        self.assertEqual((self.saldo(y, self.danados), d.revisar), (7, True))
        d = self.compra(4, 300, y)
        linea = {"producto": y.pk, "hecha": 4, **linea}
        self.falla("va a Dañados", self.entrega, d, linea)
        self.entrega(d, linea, vencido=True)
        self.assertEqual(self.saldo(y, self.danados), 11)

    # ------------------------------------------------ traslado

    def traslado(self, n, p=None, destino=None, **extra):
        return self.doc("TRASLADO", "TRASLADO", {"producto": (p or self.p).pk, "cantidad": n, **extra.pop("linea", {})},
                        destino=(destino or self.local).pk, **extra)

    def valor(self):
        return sum(s.cantidad * s.producto.costo for s in Saldo.objects.select_related("producto"))

    def test_t14_traslado(self):
        self.entra(20, 1150)
        antes = self.valor()
        d = self.traslado(5)
        self.assertEqual((self.saldo(), self.saldo(bodega=self.local)), (15, 5))
        self.assertEqual((self.valor(), self.costo()), (antes, 1150))
        motor.anular(self.admin, d.pk)
        self.assertEqual((self.saldo(), self.saldo(bodega=self.local), self.costo()), (20, 0, 1150))
        self.assertEqual(Documento.objects.get(motivo="ANULACION").lineas.get().hecha, 5)

    def test_t15_misma_bodega(self):
        self.entra(20)
        self.falla("Elige dos bodegas distintas", self.traslado, 5, destino=self.central)
        self.falla("Esa bodega no existe", self.doc, "TRASLADO", "TRASLADO",
                   {"producto": self.p.pk, "cantidad": 1}, destino=10**9)

    def test_r25_traslado_solo_lo_disponible(self):
        self.entra(20)
        self.pedido(8)
        self.falla("quedan 12 libres", self.traslado, 13)
        Empresa.objects.update(vende_sin_stock=True)
        self.falla("quedan 12 libres", self.traslado, 13)
        d = self.traslado(25, sin_senal=True)
        self.assertEqual((self.saldo(), self.saldo(bodega=self.local), d.revisar), (-5, 25, True))

    def test_r26_el_lote_viaja(self):
        y = self.yogur(A=(4, 10), B=(20, 90))
        self.traslado(6, y)
        self.assertEqual((self.lotes(y), self.lotes(y, self.local)), ({"B": 18}, {"A": 4, "B": 2}))
        self.assertEqual(Saldo.objects.get(producto=y, bodega=self.local, lote="A").vencimiento.isoformat(), self.en(10))

    def test_vencido_solo_va_a_danados(self):
        y = self.yogur(V=(5, 1), N=(2, 9))
        Saldo.objects.filter(lote="V").update(vencimiento=self.en(-1))
        self.falla("Solo quedan 2", self.traslado, 3, y)
        self.traslado(5, y, self.danados)
        self.assertEqual((self.lotes(y), self.lotes(y, self.danados)), ({"N": 2}, {"V": 5}))
        self.sale(5, y, motivo="MERMA", bodega=self.danados.pk)
        self.assertEqual(self.saldo(y, self.danados), 0)

    def test_traslado_ya_vendido_no_se_anula(self):
        self.entra(20)
        d = self.traslado(5)
        self.sale(4, bodega=self.local.pk)
        self.falla("ya salieron 4 de estas 5", motor.anular, self.admin, d.pk)

    def test_mismo_uid_con_otro_destino_avisa(self):
        self.entra(20)
        uid = uuid.uuid4()
        self.traslado(5, uid=uid)
        self.traslado(5, uid=uid)
        self.assertEqual(self.saldo(), 15)
        self.falla("ya quedó guardado", self.traslado, 5, uid=uid, destino=self.danados)

    # ------------------------------------------------ lote

    def test_elegir_el_lote(self):
        y = self.yogur(A=(4, 10), B=(20, 90))
        self.pedido(8, y)
        self.doc("SALIDA", "VENTA", {"producto": y.pk, "cantidad": 3, "lote": "B"})
        self.assertEqual(self.lotes(y), {"A": 4, "B": 17})
        self.falla("quedan 4 libres", self.doc, "SALIDA", "VENTA", {"producto": y.pk, "cantidad": 5, "lote": "A"})
        self.doc("SALIDA", "VENTA", {"producto": y.pk, "cantidad": 4, "lote": "A"})
        self.assertEqual(self.lotes(y), {"B": 17})

    def test_lote_vencido_elegido(self):
        y = self.yogur(C=(4, 1), B=(20, 90))
        Saldo.objects.filter(lote="C").update(vencimiento=self.en(-1))
        self.falla("El lote C venció el", self.doc, "SALIDA", "VENTA", {"producto": y.pk, "cantidad": 1, "lote": "C"})

    def test_lote_que_vencio_despues_de_venderse_sin_senal(self):
        y = self.yogur(A=(4, 5))
        Saldo.objects.filter(lote="A").update(vencimiento=self.en(-1))
        ayer = (timezone.now() - timedelta(days=1)).isoformat()
        for lote in ("A", ""):  # ontem ainda valia
            d = self.doc("SALIDA", "VENTA", {"producto": y.pk, "cantidad": 1, "lote": lote}, sin_senal=True, fecha=ayer)
            self.assertFalse(d.revisar)
        # R37: vendido já vencido, sem sinal. A mercadoria saiu: entra e se revisa.
        d = self.doc("SALIDA", "VENTA", {"producto": y.pk, "cantidad": 1, "lote": "A"}, sin_senal=True)
        self.assertTrue(d.revisar)
        self.assertEqual(self.lotes(y), {"A": 1})

    def test_la_linea_sin_lote_no_gasta_el_que_otra_pidio(self):
        y = self.yogur(A=(4, 10), B=(20, 80))
        d = self.doc("SALIDA", "VENTA", {"producto": y.pk, "cantidad": 3}, {"producto": y.pk, "cantidad": 3, "lote": "A"})
        self.assertEqual(self.lotes(y), {"B": 18})
        motor.devolver(self.admin, d.pk, {"uid": str(uuid.uuid4()), "lineas": [{"producto": y.pk, "cantidad": 5}]})
        self.assertTrue(documento(self.admin, d.pk)["se_devuelve"])  # ainda falta uma

    def test_lote_conocido_no_pide_la_fecha(self):
        y = self.yogur(A=(4, 10))
        self.doc("ENTRADA", "COMPRA", {"producto": y.pk, "cantidad": 1, "lote": "A"})
        self.assertEqual(self.lotes(y), {"A": 5})
        self.falla("Revisa la fecha", self.doc, "ENTRADA", "COMPRA",
                   {"producto": y.pk, "cantidad": 1, "lote": "B", "vencimiento": "0027-01-05"})

    def test_ajustar_un_lote(self):
        y = self.yogur(A=(4, 10), B=(20, 90))
        linea = {"producto": y.pk, "hecha": 3, "sistema": 4, "lote": "A"}
        self.doc("AJUSTE", "ROTO", linea)
        self.assertEqual(self.lotes(y), {"A": 3, "B": 20})
        self.falla("no está aquí", self.doc, "AJUSTE", "ROTO", {**linea, "lote": "Z", "sistema": 0})

    def contar(self, y, n):
        d = conteo.abrir(self.admin, {"uid": str(uuid.uuid4()), "bodega": self.central.pk})
        conteo.contar(self.admin, d.pk, {"lineas": [{"producto": y.pk, "cantidad": n}]})
        conteo.contar(self.admin, d.pk, {"lineas": [{"producto": y.pk, "cantidad": n, "segunda": True}]})
        dif = {str(x.producto_id): str(d_) for x, _, d_, _ in conteo.diferencias(self.e, d)}
        return conteo.cerrar(self.admin, d.pk, {"diferencias": dif, "no_contados": "dejar"})

    def test_contar_un_producto_con_lotes(self):
        y = self.yogur(A=(4, 10), B=(20, 90))
        self.contar(y, 18)
        self.assertEqual(self.lotes(y), {"B": 18})
        ajuste = Documento.objects.get(motivo="CONTEO", tipo="AJUSTE")
        self.assertEqual([(x.lote, x.sistema, x.hecha) for x in ajuste.lineas.all()], [("A", 4, 0), ("B", 20, 18)])
        self.contar(y, 21)
        self.assertEqual(self.lotes(y), {"B": 21})
        self.sale(25, y, sin_senal=True)
        self.assertEqual(self.lotes(y), {"": -4})
        self.contar(y, 6)
        self.assertEqual((self.saldo(y), Saldo.objects.get(producto=y, bodega=self.central, lote="").cantidad), (6, 0))
        self.contar(y, 0)
        self.assertEqual(self.lotes(y), {})

    def test_devolver_un_traslado_no_existe(self):
        self.entra(20)
        d = self.traslado(5)
        self.falla("Solo se devuelve", motor.devolver, self.admin, d.pk, {
            "uid": str(uuid.uuid4()), "lineas": [{"producto": self.p.pk, "cantidad": 1}]})


class ApiPedidos(ConPedidos, TestCase):
    def setUp(self):
        self.preparar()
        self.a, self.b, self.c = map(self.cliente, (self.admin, self.luis, self.eva))

    def test_de_punta_a_punta(self):
        self.entra(20, 1234)
        base = {"tipo": "SALIDA", "motivo": "VENTA", "bodega": self.central.pk, "contacto": self.roble.pk,
                "pendiente": True, "entrega": self.en(1), "lineas": [{"producto": self.p.pk, "cantidad": 10}]}
        r = self.post(self.b, "documentos", uid=str(uuid.uuid4()), **base)
        d = r.json()
        self.assertEqual((r.status_code, d["pendiente"], d["cantidad"], d["entrega"]), (201, True, 10, self.en(1)))
        self.assertEqual((d["lineas"][0]["pedida"], d["se_anula"]), (10, True))
        self.assertNotIn("1234", r.content.decode())
        self.assertEqual(self.b.get("/api/inicio").json()["pedidos"], 1)
        self.assertEqual([x["id"] for x in self.b.get("/api/documentos?filtro=pendientes").json()["filas"]], [d["id"]])
        r = self.post(self.b, f"documentos/{d['id']}/entregar", resto="pendiente",
                      lineas=[{"producto": self.p.pk, "hecha": 6}]).json()
        self.assertEqual((r["estado"], r["cantidad"], r["pendiente"], r["total"]), ("CERRADO", -6, False, 11940))
        self.assertEqual((r["lineas"][0]["pedida"], r["resto"]["pendiente"]), (10, True))
        self.assertEqual(self.post(self.c, f"documentos/{d['id']}/entregar").status_code, 403)
        resto = r["resto"]["id"]
        self.assertEqual(self.post(self.a, f"documentos/{resto}/anular").json()["estado"], "ANULADO")
        self.assertTrue(Registro.objects.filter(accion="anulado", objeto_id=resto).exists())
        self.assertEqual(self.b.get("/api/inicio").json()["pedidos"], 0)

    def test_sync_trae_lo_abierto_y_los_lotes(self):
        y = self.yogur(A=(4, 10), B=(20, 90))
        self.entra(9, p=y, linea={"lote": "A", "vencimiento": self.en(10)}, bodega=self.local.pk)
        r = self.b.get("/api/sync").json()
        self.assertEqual((r["abiertos"], r["yo"]["danados"]["nombre"], r["yo"]["empresa"]["usa_lotes"]), ([], "Dañados", True))
        p = next(x for x in r["productos"] if x["id"] == y.pk)
        self.assertEqual(p["lotes"][str(self.central.pk)], [["A", self.en(10), 4], ["B", self.en(90), 20]])
        desde = r["version"]
        self.assertNotIn("abiertos", self.b.get(f"/api/sync?desde={desde}").json())
        d = self.pedido(3, y)
        r = self.b.get(f"/api/sync?desde={desde}").json()
        self.assertEqual([x["id"] for x in r["abiertos"]], [d.pk])
        self.assertEqual(r["productos"][0]["stock"][str(self.central.pk)][:3], [24, 3, 0])
        self.assertNotIn("costo", str(r))
        self.assertNotIn("abiertos", self.c.get("/api/sync").json())

    def test_sync_lleva_lo_danado(self):
        self.entra(20)
        self.doc("TRASLADO", "TRASLADO", {"producto": self.p.pk, "cantidad": 2}, destino=self.danados.pk)
        p = self.b.get("/api/sync").json()["productos"][0]
        self.assertEqual(p["stock"][str(self.danados.pk)][0], 2)

    def test_otra_empresa_no_entrega(self):
        self.entra(20)
        d = self.pedido(3)
        otra = Empresa.objects.create(nombre="Otra", usa_pedidos=True)
        suya = Bodega.objects.create(empresa=otra, nombre="Unica")
        x = self.cliente(self.usuario("x@otra.cl", "ADMIN", otra))
        self.assertEqual(self.post(x, f"documentos/{d.pk}/entregar", resto="no",
                                   lineas=[{"producto": self.p.pk, "hecha": 3}]).status_code, 404)
        self.assertEqual(x.get("/api/sync").json()["abiertos"], [])
        r = self.post(self.a, "documentos", uid=str(uuid.uuid4()), tipo="TRASLADO", motivo="TRASLADO",
                      bodega=self.central.pk, destino=suya.pk, lineas=[{"producto": self.p.pk, "cantidad": 1}])
        self.assertEqual(r.status_code, 404)

    def test_r05_quitar_el_vencimiento(self):
        y = self.yogur(A=(4, 10))
        self.assertEqual(self.patch(self.a, f"productos/{y.pk}", controla_lote=False).status_code, 409)
        self.sale(4, y)
        self.assertFalse(self.patch(self.a, f"productos/{y.pk}", controla_lote=False).json()["controla_lote"])

    def test_opciones(self):
        y = self.yogur()
        self.assertEqual(self.patch(self.a, "empresa", usa_lotes=False).status_code, 409)
        y.controla_lote = False
        y.save()
        self.assertEqual(self.patch(self.a, "empresa", usa_lotes=False, dias_aviso=15).json()["dias_aviso"], 15)
        r = self.patch(self.a, f"productos/{y.pk}", controla_lote=True)
        self.assertIn("Activa los lotes", r.json()["error"])
        self.entra(20)
        d = self.pedido(3)
        self.assertEqual(self.patch(self.a, "empresa", usa_pedidos=False).status_code, 409)
        motor.anular(self.admin, d.pk)
        self.assertEqual(self.patch(self.a, "empresa", usa_pedidos=False).status_code, 200)

    def test_lotes_que_vencen(self):
        y = self.yogur(A=(4, 5), B=(20, 90), C=(3, 2))
        Saldo.objects.filter(lote="C").update(vencimiento=self.en(-1))
        r = self.b.get("/api/inicio").json()
        self.assertEqual((r["vencen"], r["vencidos"]), (1, 1))
        self.assertEqual([p["id"] for p in self.b.get("/api/productos?filtro=vence").json()["filas"]], [y.pk])
        f = self.b.get(f"/api/productos/{y.pk}").json()
        self.assertEqual([(x["lote"], x["cantidad"]) for x in f["lotes"]], [("C", 3), ("A", 4), ("B", 20)])

    def test_documento_dice_de_que_lote_salio(self):
        y = self.yogur(A=(4, 10), B=(20, 90))
        d = self.b.get(f"/api/documentos/{self.sale(6, y).pk}").json()
        self.assertEqual([(x["lote"], x["cantidad"]) for x in d["lineas"][0]["lotes"]], [("A", 4), ("B", 2)])

    def test_bajo_minimo_cuenta_lo_que_viene(self):
        ProductoBodega.objects.create(producto=self.p, bodega=self.central, minimo=10, maximo=30)
        self.entra(5)
        self.assertEqual(self.b.get("/api/inicio").json()["bajo"], 1)
        self.compra(20)
        r = self.b.get("/api/inicio").json()
        self.assertEqual((r["bajo"], r["compras"]), (0, 1))


class Juntos(ConPedidos, TransactionTestCase):
    def setUp(self):
        self.preparar()

    def test_dos_entregan_el_mismo_pedido(self):
        self.entra(20)
        d = self.pedido(10)
        r = self.juntos(*[lambda: self.entrega(d, 6, resto="pendiente")] * 4)
        self.assertEqual((self.saldo(), {type(x).__name__ for x in r}), (14, {"Documento"}))
        self.assertEqual(Documento.objects.filter(origen=d).count(), 1)

    def test_entregar_y_anular_a_la_vez(self):
        self.entra(20)
        d = self.pedido(10)
        self.juntos(lambda: self.entrega(d, 10), lambda: motor.anular(self.admin, d.pk))
        d.refresh_from_db()
        # Se a entrega passou primeiro, o anular a desfez. Se não, a entrega foi recusada.
        self.assertEqual((d.estado, self.saldo(), self.stock()["disponible"]), ("ANULADO", Decimal(20), Decimal(20)))
