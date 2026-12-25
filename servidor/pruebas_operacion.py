"""Testes da etapa 3: pedido, compra por chegar, traslado, lote e avaria."""
import uuid
from datetime import timedelta

from django.db import transaction
from django.test import TestCase, TransactionTestCase, override_settings
from django.utils import timezone

from . import conteo, listas, motor, pedidos
from .models import Bodega, Contacto, Documento, Empresa, Linea, Movimiento, Saldo
from .pruebas import Base, Simultaneo
from .validar import Aviso


def dentro(dias):
    return str(timezone.localdate() + timedelta(days=dias))


class Operacion(Base):
    def preparar(self):
        super().preparar()
        self.roble = Contacto.objects.create(empresa=self.e, nombre="El Roble", es_cliente=True)
        self.sur = Contacto.objects.create(empresa=self.e, nombre="Sur", es_proveedor=True)

    def pedido(self, n, p=None, quien=None, **extra):
        extra.setdefault("contacto", self.roble.pk)
        return self.doc("SALIDA", "VENTA", {"producto": (p or self.p).pk, "cantidad": n}, quien=quien,
                        pendiente=True, **extra)

    def compra(self, n, costo=1000, p=None, **extra):
        return self.doc("ENTRADA", "COMPRA", {"producto": (p or self.p).pk, "cantidad": n, "costo": costo},
                        pendiente=True, contacto=self.sur.pk, **extra)

    def cierra(self, d, *lineas, quien=None, **extra):
        return pedidos.cerrar(quien or self.admin, d.pk, {"lineas": [
            x if isinstance(x, dict) else {"producto": self.p.pk, "cantidad": x} for x in lineas], **extra})

    def traslada(self, n, p=None, de=None, a=None, **extra):
        linea = {"producto": (p or self.p).pk, "cantidad": n, **extra.pop("linea", {})}
        return self.doc("TRASLADO", "TRASLADO", linea, bodega=(de or self.central).pk,
                        destino=(a or self.local).pk, **extra)

    def yogur(self):
        return self.producto("YOG", "Yogur", controla_lote=True)

    def lote(self, p, lote, vence, n, bodega=None, motivo="SALDO_INICIAL"):
        return self.doc("ENTRADA", motivo, {"producto": p.pk, "cantidad": n, "costo": 300, "lote": lote,
                                            "vencimiento": vence}, bodega=(bodega or self.central).pk)

    def stock(self, p=None, bodega=None):
        b = (bodega or self.central).pk
        return next(s for s in listas.stock(self.e.pk, (p or self.p).pk) if s["bodega"] == b)

    def lotes(self, p, bodega=None):
        return {s.lote: s.cantidad for s in Saldo.objects.filter(producto=p, bodega=bodega or self.central) if s.cantidad}

    def valor(self):
        return sum(s.cantidad * s.producto.costo for s in Saldo.objects.select_related("producto"))

    def falla(self, texto, f, *a, codigo=None, **k):
        antes = (Documento.objects.count(), Movimiento.objects.count(), list(Saldo.objects.order_by("id").values()))
        with self.assertRaises(Aviso) as c, transaction.atomic():
            f(*a, **k)
        self.assertIn(texto, c.exception.texto)
        if codigo:
            self.assertEqual(c.exception.codigo, codigo)
        self.assertEqual(antes, (Documento.objects.count(), Movimiento.objects.count(),
                                 list(Saldo.objects.order_by("id").values())))
        return c.exception


class Pedidos(Operacion, TestCase):
    def setUp(self):
        self.preparar()

    def tearDown(self):
        self.assertEqual(listas.auditoria(), [])

    def test_t08_el_pedido_reserva(self):
        self.entra(20)
        d = self.pedido(8, entrega=dentro(1))
        s = self.stock()
        self.assertEqual((s["fisico"], s["reservado"], s["disponible"]), (20, 8, 12))
        self.assertEqual((d.estado, d.movimientos.count()), ("PENDIENTE", 0))
        self.falla("Solo quedan 12 de Aceite 1 L. Hay 8 en pedidos anteriores.", self.sale, 13)
        self.falla("Solo quedan 12", self.traslada, 13)
        self.sale(12)
        self.assertEqual(self.stock()["disponible"], 0)

    def test_t09_entrega_incompleta_deja_pendiente(self):
        self.entra(20)
        d = self.pedido(10, entrega=dentro(1), nota="timbre 2")
        e = self.falla("incompleto", self.cierra, d, 6, codigo="incompleto")
        self.assertEqual([(x["nombre"], x["faltan"]) for x in e.datos["faltan"]], [("Aceite 1 L", 4)])
        self.cierra(d, 6, resto="pendiente")
        d.refresh_from_db()
        self.assertEqual((d.estado, self.saldo()), ("CERRADO", 14))
        x = d.lineas.get()
        self.assertEqual((x.pedida, x.hecha), (10, 6))
        nuevo = d.derivados.get()
        self.assertEqual((nuevo.estado, nuevo.contacto, nuevo.entrega, nuevo.nota, nuevo.lineas.get().pedida),
                         ("PENDIENTE", self.roble, d.entrega, "timbre 2", 4))
        self.assertEqual(self.stock()["disponible"], 10)
        self.cierra(nuevo, 4)
        self.assertEqual((self.saldo(), self.stock()["reservado"]), (10, 0))

    def test_no_se_entregara_lo_que_falta(self):
        self.entra(20)
        d = self.pedido(10)
        self.cierra(d, 6, resto="nada")
        self.assertEqual((d.derivados.count(), self.stock()["disponible"]), (0, 14))

    def test_anular_libera_la_reserva(self):
        self.entra(20)
        d = self.pedido(8)
        motor.anular(self.admin, d.pk)
        d.refresh_from_db()
        self.assertEqual((d.estado, self.stock()["disponible"], d.derivados.count()), ("ANULADO", 20, 0))
        self.falla("lo anularon", self.cierra, d, 8, codigo="anulado")
        motor.anular(self.admin, d.pk)

    def test_cliente_obligatorio_solo_en_pedido(self):
        self.entra(20)
        self.falla("Elige el cliente", self.pedido, 1, contacto=None)
        self.sale(1)
        self.falla("puede quedar pendiente", self.doc, "SALIDA", "MERMA",
                   {"producto": self.p.pk, "cantidad": 1}, pendiente=True)

    def test_pedido_mayor_que_el_stock_avisa(self):
        self.entra(5)
        self.falla("Solo quedan 5", self.pedido, 8, codigo="no_alcanza")
        d = self.pedido(8, confirmar=["no_alcanza"])
        self.assertEqual(self.stock()["disponible"], -3)
        self.falla("Solo quedan 5", self.cierra, d, 8, codigo="sin_stock")
        self.cierra(d, 5, resto="pendiente")
        self.assertEqual((self.saldo(), self.stock()["disponible"]), (0, -3))

    def test_el_pedido_mas_antiguo_va_primero(self):
        """Dois pedidos que juntos passam do estoque não podem travar um ao outro."""
        self.entra(10)
        a = self.pedido(8)
        b = self.pedido(5, confirmar=True)
        self.falla("Solo quedan 2 de Aceite 1 L. Hay 8 en pedidos", self.cierra, b, 5)
        self.cierra(a, 8)
        self.cierra(b, 2, resto="nada")
        self.assertEqual(self.saldo(), 0)

    def test_no_sale_mas_ni_otra_cosa_que_lo_pedido(self):
        self.entra(20)
        otro = self.producto("CLO", "Cloro 5 L")
        self.entra(20, p=otro)
        d = self.pedido(4)
        self.falla("Se pidieron 4", self.cierra, d, 5)
        self.falla("Cloro 5 L no está en este pedido", self.cierra, d, 4, {"producto": otro.pk, "cantidad": 1})
        self.falla("nada preparado", self.cierra, d, 0)
        self.falla("nada preparado", self.cierra, d)
        # Sem sinal, a mercadoria já saiu: entra e fica para revisar.
        d = self.cierra(d, 5, {"producto": otro.pk, "cantidad": 1}, sin_senal=True)
        self.assertEqual((d.revisar, self.saldo(), self.saldo(otro)), (True, 15, 19))

    def test_precio_combinado(self):
        self.entra(20)
        d = self.pedido(4)
        self.p.precio = 2500
        self.p.save()
        pedidos.cambiar(self.luis, d.pk, {"lineas": [{"producto": self.p.pk, "cantidad": 3}]})
        self.assertEqual(d.lineas.get().precio, 1990)
        self.cierra(d, 3, quien=self.luis)
        self.assertEqual(d.lineas.get().precio, 1990)

    def test_cambiar_un_pedido(self):
        self.entra(20)
        otro = self.producto("CLO", "Cloro 5 L")
        self.entra(20, p=otro)
        d = self.pedido(8)
        antes = Empresa.objects.get().version
        pedidos.cambiar(self.admin, d.pk, {"entrega": dentro(3), "lineas": [{"producto": otro.pk, "cantidad": 2}]})
        self.assertEqual((self.stock()["disponible"], self.stock(otro)["disponible"]), (20, 18))
        self.assertGreater(Empresa.objects.get().version, antes)
        self.falla("Solo quedan 20", pedidos.cambiar, self.admin, d.pk,
                   {"lineas": [{"producto": otro.pk, "cantidad": 21}]})
        self.falla("Elige el cliente", pedidos.cambiar, self.admin, d.pk, {"contacto": None})
        self.cierra(d, {"producto": otro.pk, "cantidad": 2})
        self.falla("ya está cerrada", pedidos.cambiar, self.admin, d.pk, {"nota": "x"})

    def test_cerrar_dos_veces(self):
        self.entra(20)
        d = self.pedido(10)
        self.cierra(d, 6, resto="pendiente")
        self.cierra(d, 6, resto="pendiente")
        self.assertEqual((self.saldo(), d.derivados.count()), (14, 1))
        self.falla("ya la cerró Ana, con otras cantidades", self.cierra, d, 7, codigo="ya_guardado")

    def test_mismo_uid(self):
        self.entra(20)
        uid = uuid.uuid4()
        a, b = self.pedido(8, uid=uid), self.pedido(8, uid=uid)
        self.assertEqual((a.pk, self.stock()["reservado"]), (b.pk, 8))
        # Não teve resposta, e a pessoa tentou registrar como venda: não pode virar as duas coisas.
        self.falla("ya quedó guardado como Pedido", self.sale, 8, uid=uid, codigo="ya_guardado")
        self.cierra(a, 8)
        self.assertEqual(self.pedido(8, uid=uid).pk, a.pk)

    def test_anular_un_pedido_entregado(self):
        self.entra(20)
        d = self.pedido(8, quien=self.admin)
        self.cierra(d, 8, quien=self.luis)
        motor.anular(self.luis, d.pk)  # quem entregou hoje pode desfazer
        self.assertEqual((self.saldo(), self.stock()["disponible"]), (20, 20))

    def test_bodega_solo_anula_sus_pedidos(self):
        self.entra(20)
        ajeno, suyo = self.pedido(1), self.pedido(1, quien=self.luis)
        self.falla("quien lo creó", motor.anular, self.luis, ajeno.pk)
        motor.anular(self.luis, suyo.pk)

    def test_vender_sin_stock_y_pedido(self):
        Empresa.objects.update(vende_sin_stock=True)
        self.entra(3)
        d = self.pedido(5, confirmar=True)
        self.cierra(d, 5)
        self.assertEqual((self.saldo(), d.revisar), (-2, False))
        self.falla("No queda", self.traslada, 1)


class Compras(Operacion, TestCase):
    def setUp(self):
        self.preparar()

    def tearDown(self):
        self.assertEqual(listas.auditoria(), [])

    def llega(self, d, n, danada=0, p=None, **extra):
        linea = {"producto": (p or self.p).pk, "cantidad": n, "danada": danada, **extra.pop("linea", {})}
        return self.cierra(d, linea, **extra)

    def test_t10_llegan_menos_y_rotas(self):
        d = self.compra(50)
        self.assertEqual((self.saldo(), self.stock()["por_llegar"]), (0, 50))
        e = self.falla("incompleto", self.llega, d, 48, 3, codigo="incompleto")
        self.assertEqual(e.datos["faltan"][0]["faltan"], 2)
        self.llega(d, 48, 3, resto="pendiente", externo="45910")
        d.refresh_from_db()
        self.assertEqual((self.saldo(), self.saldo(bodega=self.danados)), (45, 3))
        x = d.lineas.get()
        self.assertEqual((x.pedida, x.hecha, x.danada, d.externo), (50, 45, 3, "45910"))
        s = self.stock()
        self.assertEqual((s["disponible"], s["por_llegar"]), (45, 2))
        self.assertEqual(d.derivados.get().externo, "")

    def test_costo_con_danadas_y_al_anular(self):
        self.entra(10, 1000)
        d = self.compra(30, 1200)
        self.llega(d, 30, 5)
        self.assertEqual(self.costo(), 1150)
        self.assertEqual(motor._costo_desde_cero(self.p), 1150)
        motor.anular(self.admin, d.pk)
        self.assertEqual((self.saldo(), self.saldo(bodega=self.danados), self.costo()), (10, 0, 1000))
        self.assertEqual(sum(x.hecha for x in d.derivados.get().lineas.all()), 30)

    def test_el_costo_de_la_factura_manda(self):
        d = self.compra(10, 1000)
        self.llega(d, 10, linea={"costo": 1300}, quien=self.luis)
        self.assertEqual(self.costo(), 1300)
        d = self.compra(10, 1500)
        self.llega(d, 10, quien=self.luis)  # quem recebe não vê custo: vale o da compra
        self.assertEqual(self.costo(), 1400)

    def test_llega_mas_y_algo_que_no_se_pidio(self):
        otro = self.producto("CLO", "Cloro 5 L")
        d = self.compra(10)
        self.cierra(d, 12, {"producto": otro.pk, "cantidad": 3, "costo": 500})
        self.assertEqual((self.saldo(), self.saldo(otro), d.revisar), (12, 3, False))

    def test_danadas_no_pasan_de_las_que_llegaron(self):
        d = self.compra(10)
        self.falla("más dañadas", self.llega, d, 2, 3)
        self.falla("nada de lo que llegó", self.llega, d, 0)

    def test_dos_lotes_en_una_compra(self):
        y = self.yogur()
        d = self.compra(50, 300, y)
        self.falla("Falta el lote", self.llega, d, 50, p=y)
        a = {"producto": y.pk, "cantidad": 30, "danada": 2, "lote": "A", "vencimiento": dentro(20)}
        b = {"producto": y.pk, "cantidad": 20, "vencimiento": dentro(60)}
        self.falla("dos veces con el mismo lote", self.cierra, d, a, a)
        self.cierra(d, a, b)
        self.assertEqual((self.lotes(y), self.lotes(y, self.danados)),
                         ({"A": 28, f"V{dentro(60)}": 20}, {"A": 2}))
        self.assertEqual(sorted(x.pedida for x in d.lineas.all()), [0, 50])

    def test_llega_vencido(self):
        """R12: pergunta antes, e vai para Dañados."""
        y = self.yogur()
        self.falla("ya venció", self.lote, y, "V", dentro(-1), 5, motivo="COMPRA", codigo="vencido")
        d = self.compra(5, 300, y)
        linea = {"lote": "V", "vencimiento": dentro(-1)}
        self.falla("ya venció", self.llega, d, 5, p=y, linea=linea, codigo="vencido")
        self.llega(d, 5, p=y, linea=linea, confirmar=["vencido"])
        self.assertEqual((self.saldo(y), self.saldo(y, self.danados)), (0, 5))
        uid = uuid.uuid4()
        for _ in range(2):
            self.doc("ENTRADA", "COMPRA", {"producto": y.pk, "cantidad": 2, "costo": 300, **linea},
                     uid=uid, confirmar=["vencido"])
        self.assertEqual(self.saldo(y, self.danados), 7)

    def test_factura_repetida_al_recibir(self):
        self.entra(1, contacto=self.sur.pk, externo="77")
        d = self.compra(5)
        self.falla("Ya registraste la factura 77", self.llega, d, 5, externo="77", codigo="repetida")
        self.llega(d, 5, externo="77", confirmar=["repetida"])

    def test_devolver_desde_danados(self):
        d = self.compra(10)
        self.llega(d, 10, 4)
        self.sale(4, motivo="DEV_PROVEEDOR", bodega=self.danados.pk)
        self.assertEqual((self.saldo(bodega=self.danados), self.saldo()), (0, 6))
        self.falla("no se usa para esto", self.sale, 1, bodega=self.danados.pk)


class Traslados(Operacion, TestCase):
    def setUp(self):
        self.preparar()

    def tearDown(self):
        self.assertEqual(listas.auditoria(), [])

    def test_t14_traslado(self):
        self.entra(12)
        antes = self.valor()
        d = self.traslada(5)
        self.assertEqual((self.saldo(), self.saldo(bodega=self.local), self.valor()), (7, 5, antes))
        self.assertEqual([(m.bodega_id, m.cantidad, m.saldo_despues) for m in d.movimientos.all()],
                         [(self.central.pk, -5, 7), (self.local.pk, 5, 5)])
        self.assertEqual(self.costo(), 1000)

    def test_t15_misma_bodega(self):
        self.entra(12)
        self.falla("Elige dos bodegas distintas", self.traslada, 5, a=self.central)
        self.falla("Esa bodega no existe", self.doc, "TRASLADO", "TRASLADO",
                   {"producto": self.p.pk, "cantidad": 1}, destino=10**9)

    def test_no_pasa_de_lo_disponible(self):
        self.entra(3)
        self.falla("Solo quedan 3", self.traslada, 5)
        d = self.traslada(5, sin_senal=True)
        self.assertEqual((self.saldo(), self.saldo(bodega=self.local), d.revisar), (-2, 5, True))

    def test_viajan_lote_y_vencimiento(self):
        y = self.yogur()
        self.lote(y, "B", dentro(80), 20)
        self.lote(y, "A", dentro(10), 4)
        self.lote(y, "V", dentro(-3), 5)
        self.traslada(6, y)
        self.assertEqual((self.lotes(y), self.lotes(y, self.local)), ({"B": 18, "V": 5}, {"A": 4, "B": 2}))
        self.assertEqual(Saldo.objects.get(producto=y, bodega=self.local, lote="A").vencimiento.isoformat(), dentro(10))
        self.traslada(1, y, linea={"lote": "B"})
        self.assertEqual(self.lotes(y, self.local), {"A": 4, "B": 3})

    def test_a_danados_lo_vencido_y_lo_reservado(self):
        y = self.yogur()
        self.lote(y, "V", dentro(-3), 5)
        self.falla("No queda", self.traslada, 1, y)
        self.traslada(5, y, a=self.danados)
        self.assertEqual(self.lotes(y, self.danados), {"V": 5})
        self.entra(5)
        self.pedido(5)
        self.traslada(2, a=self.danados)
        self.assertEqual(self.stock()["disponible"], -2)

    def test_anular_traslado(self):
        self.entra(12)
        d = self.traslada(5)
        motor.anular(self.admin, d.pk)
        self.assertEqual((self.saldo(), self.saldo(bodega=self.local), self.costo()), (12, 0, 1000))
        self.assertEqual(d.derivados.get().lineas.get().hecha, 5)
        d = self.traslada(5)
        self.sale(3, bodega=self.local.pk)
        self.falla("ya salieron 3 de estas 5", motor.anular, self.admin, d.pk)

    def test_mismo_uid_y_otro_destino(self):
        self.entra(12)
        uid = uuid.uuid4()
        self.traslada(5, uid=uid)
        self.traslada(5, uid=uid)
        self.assertEqual(self.saldo(), 7)
        self.falla("ya quedó guardado como Traslado 1", self.traslada, 5, uid=uid, a=self.danados)

    def test_sin_senal_despues_de_contar_el_destino(self):
        self.entra(12)
        antes = timezone.now().isoformat()
        c = conteo.abrir(self.admin, {"uid": str(uuid.uuid4()), "bodega": self.local.pk})
        conteo.contar(self.admin, c.pk, {"lineas": [{"producto": self.p.pk, "cantidad": 5}]})
        conteo.contar(self.admin, c.pk, {"lineas": [{"producto": self.p.pk, "cantidad": 5, "segunda": True}]})
        conteo.cerrar(self.admin, c.pk, {"diferencias": {str(self.p.pk): 5}})
        self.assertTrue(self.traslada(5, sin_senal=True, fecha=antes).revisar)


class Lotes(Operacion, TestCase):
    def setUp(self):
        self.preparar()
        self.y = self.yogur()

    def tearDown(self):
        self.assertEqual(listas.auditoria(), [])

    def test_elegir_el_lote(self):
        self.lote(self.y, "A", dentro(10), 4)
        self.lote(self.y, "B", dentro(80), 20)
        # A linha automática não gasta o lote que a outra pediu, venha em que ordem vier.
        d = self.doc("SALIDA", "VENTA", {"producto": self.y.pk, "cantidad": 3},
                     {"producto": self.y.pk, "cantidad": 3, "lote": "A"})
        self.assertEqual({m.lote for m in d.movimientos.all()}, {"A", "B"})
        self.assertEqual(self.lotes(self.y), {"B": 18})
        self.falla("No queda Yogur", self.sale, 1, self.y, codigo="sin_stock", **{"lineas": [
            {"producto": self.y.pk, "cantidad": 1, "lote": "A"}]})

    def test_vencido_sin_senal(self):
        """Vendido ontem, quando ainda valia, chega hoje: entra sem reclamar."""
        self.lote(self.y, "A", dentro(-1), 4)
        linea = {"lineas": [{"producto": self.y.pk, "cantidad": 1, "lote": "A"}]}
        self.falla("El lote A venció", self.sale, 1, self.y, **linea)
        ayer = (timezone.now() - timedelta(days=1)).isoformat()
        self.assertFalse(self.sale(1, self.y, sin_senal=True, fecha=ayer, **linea).revisar)
        self.assertTrue(self.sale(1, self.y, sin_senal=True, **linea).revisar)
        self.assertEqual(self.lotes(self.y), {"A": 2})

    def test_ajustar_un_lote(self):
        self.lote(self.y, "A", dentro(10), 4)
        self.doc("AJUSTE", "ERROR", {"producto": self.y.pk, "lote": "A", "hecha": 1, "sistema": 4})
        self.doc("AJUSTE", "ERROR", {"producto": self.y.pk, "lote": "N", "vencimiento": dentro(9), "hecha": 6, "sistema": 0})
        self.assertEqual(self.lotes(self.y), {"A": 1, "N": 6})
        self.assertEqual(Saldo.objects.get(producto=self.y, lote="N").vencimiento.isoformat(), dentro(9))
        self.falla("otro vencimiento", self.doc, "AJUSTE", "ERROR",
                   {"producto": self.y.pk, "lote": "N", "vencimiento": dentro(7), "hecha": 1, "sistema": 6})

    def test_lote_conocido_sin_repetir_la_fecha(self):
        self.lote(self.y, "A", dentro(10), 4)
        self.doc("ENTRADA", "COMPRA", {"producto": self.y.pk, "cantidad": 1, "lote": "A"})
        self.assertEqual(self.lotes(self.y), {"A": 5})

    def test_contar_por_lote(self):
        self.lote(self.y, "A", dentro(10), 4)
        self.lote(self.y, "B", dentro(80), 20)
        self.lote(self.y, "C", dentro(90), 7)
        Empresa.objects.update(tolerancia_conteo=100)
        c = conteo.abrir(self.admin, {"uid": str(uuid.uuid4()), "bodega": self.central.pk})
        linea = {"producto": self.y.pk}
        r = conteo.contar(self.admin, c.pk, {"lineas": [
            {**linea, "lote": "A", "cantidad": 3}, {**linea, "lote": "B", "cantidad": 20},
            {**linea, "lote": "N", "vencimiento": dentro(5), "cantidad": 2},
            {**linea, "lote": "B", "vencimiento": dentro(6), "cantidad": 1}]})
        self.assertEqual([x["estado"] for x in r], ["ok", "ok", "ok", "error"])
        self.sale(2, self.y)  # sai do lote A depois de contado
        vistas = {f"{self.y.pk}|A": -1, f"{self.y.pk}|B": 0, f"{self.y.pk}|N": 2}
        self.assertEqual([(f["lote"], f["saldo"]) for f in listas.no_contados(c)], [("C", 7)])
        conteo.cerrar(self.admin, c.pk, {"diferencias": vistas, "no_contados": "cero"})
        self.assertEqual(self.lotes(self.y), {"A": 1, "B": 20, "N": 2})


@override_settings(PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])
class ApiOperacion(Operacion, TestCase):
    def setUp(self):
        self.preparar()
        self.a, self.b, self.c = map(self.cliente, (self.admin, self.luis, self.eva))

    def manda(self, c, metodo, url, espera=200, **datos):
        r = getattr(c, metodo)(f"/api/{url}", datos, content_type="application/json")
        self.assertEqual(r.status_code, espera, r.content.decode()[:300])
        return r.json()

    def test_opciones(self):
        y = {"nombre": "Yogur", "controla_lote": True}
        self.manda(self.a, "post", "productos", 409, **y)
        self.manda(self.a, "patch", "empresa", usa_lotes=True, usa_pedidos=True, dias_aviso=10)
        self.manda(self.a, "patch", "empresa", 400, dias_aviso=0)
        p = self.manda(self.a, "post", "productos", 201, **y)
        self.manda(self.a, "patch", "empresa", 409, usa_lotes=False)
        self.doc("ENTRADA", "SALDO_INICIAL", {"producto": p["id"], "cantidad": 2, "lote": "A", "vencimiento": dentro(5)})
        # R05: desligar com lotes em estoque perderia as datas.
        self.manda(self.a, "patch", f"productos/{p['id']}", 409, controla_lote=False)
        r = self.manda(self.a, "get", f"productos/{p['id']}")
        self.assertEqual([(x["lote"], x["vencimiento"], x["cantidad"]) for x in r["lotes"]], [("A", dentro(5), 2)])
        i = self.manda(self.b, "get", "inicio")
        self.assertEqual((i["vencen"], i["pedidos"], i["compras"]), (1, 0, 0))
        self.assertEqual([f["vence"] for f in self.manda(self.b, "get", "productos?filtro=vence")["filas"]], [dentro(5)])
        self.doc("SALIDA", "MERMA", {"producto": p["id"], "cantidad": 2})
        self.manda(self.a, "patch", f"productos/{p['id']}", controla_lote=False)
        self.manda(self.a, "patch", "empresa", usa_lotes=False)
        self.entra(5)
        self.pedido(1)
        self.manda(self.a, "patch", "empresa", 409, usa_pedidos=False)
        self.manda(self.a, "patch", f"bodegas/{self.central.pk}", 409, activa=False)

    def test_documento_y_lotes_elegidos(self):
        y = self.yogur()
        self.lote(y, "A", dentro(10), 4)
        self.lote(y, "B", dentro(80), 20)
        d = self.sale(6, y)
        r = self.manda(self.a, "get", f"documentos/{d.pk}")
        self.assertEqual([(x["lote"], x["cantidad"]) for x in r["lineas"][0]["lotes"]], [("A", 4), ("B", 2)])
        t = self.traslada(5, y)
        f = self.manda(self.a, "get", "documentos?tipo=TRASLADO")["filas"][0]
        self.assertEqual((f["bodega"], f["destino"], f["cantidad"]), ("Central", "Local", 5))
        self.manda(self.b, "post", f"documentos/{t.pk}/anular", 403)

    def test_devolver_venta_de_dos_lineas(self):
        y = self.yogur()
        self.lote(y, "A", dentro(10), 4)
        self.lote(y, "B", dentro(80), 20)
        d = self.doc("SALIDA", "VENTA", {"producto": y.pk, "cantidad": 4, "lote": "A"},
                     {"producto": y.pk, "cantidad": 2, "lote": "B"})
        self.manda(self.a, "post", f"documentos/{d.pk}/devolver", 201, uid=str(uuid.uuid4()),
                   lineas=[{"producto": y.pk, "cantidad": 5}])
        self.assertTrue(self.manda(self.a, "get", f"documentos/{d.pk}")["se_devuelve"])

    def test_pendientes_viajan_y_sin_costo(self):
        d = self.compra(5, 1234)
        r = self.manda(self.b, "get", "sync?desde=0")
        self.assertEqual([x["id"] for x in r["pendientes"]], [d.pk])
        self.assertNotIn("1234", str(r["pendientes"]))
        self.assertIn("1234", str(self.manda(self.a, "get", "sync?desde=0")["pendientes"]))
        self.assertNotIn("1234", str(self.manda(self.b, "get", f"documentos/{d.pk}")))
        self.assertNotIn("pendientes", self.manda(self.b, "get", f"sync?desde={r['version']}"))
        self.assertNotIn("pendientes", self.manda(self.c, "get", "sync?desde=0"))
        motor.anular(self.admin, d.pk)
        self.assertEqual(self.manda(self.b, "get", f"sync?desde={r['version']}")["pendientes"], [])
        self.assertEqual(self.manda(self.b, "get", "inicio")["ultimos"], [])

    def test_danados_viaja_al_aparato(self):
        self.entra(5)
        self.traslada(2, a=self.danados)
        r = self.manda(self.b, "get", "sync?desde=0")
        s = r["productos"][0]["stock"]
        self.assertEqual((s[str(self.central.pk)][:2], s[str(self.danados.pk)][:2]), ([3, 3], [2, 2]))
        self.assertEqual((r["yo"]["danados"]["id"], len(r["yo"]["bodegas"])), (self.danados.pk, 2))

    def test_otra_empresa_y_permisos(self):
        self.entra(5)
        d = self.pedido(2)
        otra = Empresa.objects.create(nombre="Otra")
        Bodega.objects.create(empresa=otra, nombre="Unica")
        x = self.cliente(self.usuario("x@otra.cl", "ADMIN", otra))
        linea = [{"producto": self.p.pk, "cantidad": 2}]
        self.manda(x, "patch", f"documentos/{d.pk}", 404, nota="x")
        self.manda(x, "post", f"documentos/{d.pk}/cerrar", 404, lineas=linea)
        self.manda(self.c, "post", f"documentos/{d.pk}/cerrar", 403, lineas=linea)
        self.manda(self.c, "patch", f"documentos/{d.pk}", 403, nota="x")
        self.manda(self.b, "patch", f"documentos/{d.pk}", 403, revisar=False)
        self.manda(self.b, "patch", f"documentos/{d.pk}", nota="x")
        self.manda(self.b, "post", f"documentos/{d.pk}/cerrar", lineas=linea)
        r = self.entra(1)
        self.manda(self.a, "patch", f"documentos/{r.pk}", 409, nota="x")
        # Destino, produto e contato de outra empresa também não existem.
        ajena = Bodega.objects.get(empresa=otra)
        self.falla("no existe", self.traslada, 1, a=ajena)

    def test_producto_en_un_pedido_no_se_desactiva(self):
        self.compra(5)
        r = self.manda(self.a, "patch", f"productos/{self.p.pk}", 409, activo=False)
        self.assertIn("Compra 1", r["error"])

    def test_basura_nunca_da_500(self):
        Empresa.objects.update(usa_lotes=True, usa_pedidos=True)
        y = self.yogur()
        self.lote(y, "A", dentro(10), 9)
        ped, com = self.pedido(2, y), self.compra(2, p=y)
        linea = {"producto": y.pk, "cantidad": 2, "danada": 0, "costo": 1, "lote": "A", "vencimiento": dentro(10)}
        cierre = {"lineas": [linea], "resto": "nada", "externo": "", "confirmar": ["vencido"], "sin_senal": True, "fecha": None}
        nuevo = {"tipo": "TRASLADO", "motivo": "TRASLADO", "bodega": self.central.pk, "destino": self.local.pk,
                 "pendiente": False, "entrega": None, "lineas": [linea]}
        pend = {**nuevo, "tipo": "SALIDA", "motivo": "VENTA", "contacto": self.roble.pk, "pendiente": True, "entrega": dentro(1)}
        c = conteo.abrir(self.admin, {"uid": str(uuid.uuid4()), "bodega": self.central.pk})
        casos = [("post", f"documentos/{ped.pk}/cerrar", cierre), ("post", f"documentos/{com.pk}/cerrar", cierre),
                 ("patch", f"documentos/{ped.pk}", {"contacto": self.roble.pk, "entrega": None, "externo": "", "nota": "", "lineas": [linea]}),
                 ("post", "documentos", nuevo), ("post", "documentos", pend), ("post", f"conteos/{c.pk}/contar", {"lineas": [linea]}),
                 ("patch", "empresa", {"usa_lotes": True, "usa_pedidos": True, "dias_aviso": 5}),
                 ("patch", f"productos/{y.pk}", {"controla_lote": True})]
        basura = [None, [], {}, [1], {"a": 1}, True, -1, 1e300, 10**25, "", " ", "a\x00b", "x" * 5000, "NaN", "\ud800", "0001-01-01"]
        for metodo, url, bueno in casos:
            variantes = [bueno, {}] + [{**bueno, k: x} for k in bueno for x in basura]
            if "lineas" in bueno:
                variantes += [{**bueno, "lineas": [{**linea, k: x}]} for k in linea for x in basura]
            for datos in variantes:
                if url == "documentos":
                    datos = {**datos, "uid": str(uuid.uuid4())}
                with transaction.atomic():
                    r = getattr(self.a, metodo)(f"/api/{url}", datos, content_type="application/json")
                    transaction.set_rollback(True)
                self.assertLess(r.status_code, 500, (metodo, url, datos))


class Carrera(Operacion, TransactionTestCase):
    juntos = Simultaneo.juntos

    def setUp(self):
        self.preparar()

    def test_dos_entregan_el_mismo_pedido(self):
        self.entra(20)
        d = self.pedido(10)
        r = self.juntos(*[lambda: self.cierra(d, 6, resto="pendiente")] * 4)
        self.assertEqual({type(x).__name__ for x in r}, {"Documento"})
        self.assertEqual((self.saldo(), Documento.objects.filter(origen=d).count()), (14, 1))

    def test_pedido_y_venta_por_lo_ultimo(self):
        self.entra(8)
        r = self.juntos(lambda: self.pedido(8), lambda: self.sale(8))
        self.assertEqual(sorted(type(x).__name__ for x in r), ["Aviso", "Documento"])

    def test_traslados_cruzados(self):
        self.entra(10)
        self.entra(10, bodega=self.local.pk)
        self.juntos(*[lambda: self.traslada(1), lambda: self.traslada(1, de=self.local, a=self.central)] * 5)
        self.assertEqual((self.saldo(), self.saldo(bodega=self.local)), (10, 10))
        self.assertEqual(Linea.objects.filter(documento__tipo="TRASLADO").count(), 10)
