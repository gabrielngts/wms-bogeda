"""O motor de estoque. Os números T são os do arquivo 3 do projeto."""
import uuid
from datetime import timedelta
from decimal import Decimal

from django.db import connection, transaction
from django.db.utils import DatabaseError
from django.test import TestCase, TransactionTestCase
from django.utils import timezone

from ..models import (
    Contacto,
    Documento,
    Empresa,
    Movimiento,
    Producto,
    Saldo,
)
from ..nucleo.validar import Aviso
from ..stock import consultas, motor
from .base import Base


class Motor(Base, TestCase):
    def setUp(self):
        self.preparar()

    def falla(self, texto, f, *a, **k):
        antes = (Documento.objects.count(), Movimiento.objects.count(), self.saldo())
        with self.assertRaises(Aviso) as c, transaction.atomic():
            f(*a, **k)
        self.assertIn(texto, c.exception.texto)
        self.assertEqual(antes, (Documento.objects.count(), Movimiento.objects.count(), self.saldo()))
        return c.exception

    def test_t01_t02_costo_promedio(self):
        self.entra(10, 1000)
        self.entra(30, 1200)
        self.assertEqual(self.costo(), 1150)
        self.sale(5)
        self.assertEqual((self.saldo(), self.costo()), (35, 1150))

    def test_t03_no_alcanza(self):
        self.entra(3)
        self.falla("Solo quedan 3 de Aceite 1 L.", self.sale, 5)

    def test_t03_dice_donde_hay(self):
        self.entra(3)
        self.entra(8, bodega=self.local.pk)
        self.falla("Tienes 8 en Local.", self.sale, 5)

    def test_t03_todo_o_nada(self):
        self.entra(10)
        otro = self.producto("CLO", "Cloro 5 L")
        self.falla("No queda Cloro 5 L en Central.", self.doc, "SALIDA", "VENTA",
                   {"producto": self.p.pk, "cantidad": 2}, {"producto": otro.pk, "cantidad": 1})
        self.assertEqual(self.saldo(), 10)

    def test_t04_sin_senal_entra_y_se_revisa(self):
        self.entra(3)
        d = self.sale(5, sin_senal=True)
        self.assertEqual((self.saldo(), d.revisar), (-2, True))
        self.entra(10, 1200)
        self.assertEqual((self.saldo(), self.costo()), (8, 1200))

    def test_vender_sin_stock_es_una_opcion(self):
        Empresa.objects.update(vende_sin_stock=True)
        d = self.sale(2)
        self.assertEqual((self.saldo(), d.revisar), (-2, False))

    def test_t05_mismo_uid(self):
        uid = uuid.uuid4()
        a = self.entra(10, uid=uid)
        b = self.entra(10, uid=uid)
        self.assertEqual((a.pk, self.saldo()), (b.pk, 10))

    def test_mismo_uid_con_dos_lotes_de_distinto_costo(self):
        y, uid = self.producto("YOG", "Yogur", controla_lote=True), uuid.uuid4()
        lineas = [{"producto": y.pk, "cantidad": 5, "costo": c, "lote": n, "vencimiento": str(timezone.localdate() + timedelta(30))}
                  for n, c in (("A", 100), ("B", 120))]
        datos = {"uid": str(uid), "tipo": "ENTRADA", "motivo": "COMPRA", "bodega": self.central.pk, "lineas": lineas}
        a, b = motor.registrar(self.admin, datos), motor.registrar(self.admin, datos)
        self.assertEqual((a[0].pk, a[1], b[1], self.saldo(y)), (b[0].pk, True, False, 10))

    def test_mismo_uid_con_otra_lista_avisa(self):
        uid = uuid.uuid4()
        self.entra(10, 1000, uid=uid)
        e = self.falla("Esto ya quedó guardado como Entrada 1", self.entra, 12, 1000, uid=uid)
        self.assertEqual(e.codigo, "ya_guardado")
        self.falla("sin tus últimos cambios", self.entra, 10, 1100, uid=uid)

    def test_t07_sale_primero_lo_que_vence_primero(self):
        y = self.producto("YOG", "Yogur", controla_lote=True)
        hoy = timezone.localdate()
        self.entra(20, 300, y, linea={"lote": "B", "vencimiento": str(hoy + timedelta(90))})
        self.entra(4, 300, y, linea={"lote": "A", "vencimiento": str(hoy + timedelta(10))})
        d = self.sale(6, y)
        self.assertEqual({m.lote: m.cantidad for m in d.movimientos.all()}, {"A": -4, "B": -2})

    def test_t29_lote_vencido_no_se_vende(self):
        y = self.producto("YOG", "Yogur", controla_lote=True)
        hoy = timezone.localdate()
        self.entra(5, 300, y, linea={"lote": "V", "vencimiento": str(hoy + timedelta(1))})
        Saldo.objects.filter(lote="V").update(vencimiento=hoy - timedelta(1))  # venceu na prateleira
        self.entra(2, 300, y, linea={"lote": "N", "vencimiento": str(hoy + timedelta(9))})
        self.falla("Solo quedan 2 de Yogur.", self.sale, 3, y)
        fila = next(s for s in consultas.stock(self.e.pk, y.pk) if s["bodega"] == self.central.pk)
        self.assertEqual((fila["fisico"], fila["vencido"], fila["disponible"]), (7, 5, 2))
        self.sale(5, y, motivo="MERMA")
        self.assertEqual(self.saldo(y), 2)

    def test_lote_con_otro_vencimiento(self):
        y = self.producto("YOG", "Yogur", controla_lote=True)
        self.entra(5, 300, y, linea={"lote": "A", "vencimiento": "2027-01-10"})
        self.falla("ya existe con otro vencimiento", self.entra, 5, 300, y,
                   linea={"lote": "A", "vencimiento": "2027-02-10"})
        self.falla("Falta el lote", self.entra, 5, 300, y)

    def test_t16_anular_venta(self):
        self.entra(10)
        d = self.sale(4)
        motor.anular(self.admin, d.pk)
        d.refresh_from_db()
        self.assertEqual((self.saldo(), d.estado), (10, "ANULADO"))
        inverso = d.derivados.get()
        self.assertEqual((inverso.motivo, inverso.movimientos.get().cantidad), ("ANULACION", 4))
        motor.anular(self.admin, d.pk)
        self.assertEqual(self.saldo(), 10)

    def test_t17_anular_compra_ya_vendida(self):
        d = self.entra(10)
        self.sale(7)
        self.falla("ya salieron 7 de estas 10", motor.anular, self.admin, d.pk)

    def test_anular_compra_rehace_el_costo(self):
        self.entra(10, 1000)
        d = self.entra(30, 1200)
        self.sale(5)
        motor.anular(self.admin, d.pk)
        self.assertEqual((self.saldo(), self.costo()), (5, 1000))

    def test_anular_ajuste(self):
        self.entra(20)
        d = self.ajuste(18, 20)
        self.assertEqual(self.saldo(), 18)
        motor.anular(self.admin, d.pk)
        self.assertEqual(self.saldo(), 20)

    def test_no_se_anula_una_anulacion(self):
        self.entra(10)
        d = self.sale(4)
        motor.anular(self.admin, d.pk)
        self.falla("no se puede anular", motor.anular, self.admin, d.derivados.get().pk)

    def test_bodega_solo_anula_lo_suyo_de_hoy(self):
        suyo, ajeno = self.entra(10, quien=self.luis), self.entra(1)
        self.falla("Solo puedes anular lo que registraste hoy", motor.anular, self.luis, ajeno.pk)
        Documento.objects.filter(pk=suyo.pk).update(cerrado=timezone.now() - timedelta(days=1))
        self.falla("Solo puedes anular lo que registraste hoy", motor.anular, self.luis, suyo.pk)
        otro = self.entra(2, quien=self.luis)
        motor.anular(self.luis, otro.pk)
        self.assertEqual(self.saldo(), 11)

    def devuelve(self, d, n, uid=None):
        return motor.devolver(self.admin, d.pk, {
            "uid": str(uid or uuid.uuid4()), "lineas": [{"producto": self.p.pk, "cantidad": n}]})[0]

    def test_t18_devolver(self):
        self.entra(10, 1000)
        d = self.sale(5)
        self.entra(5, 2000)
        r = self.devuelve(d, 2)
        self.assertEqual((self.saldo(), r.movimientos.get().costo), (12, 1000))

    def test_t19_devolver_de_mas(self):
        self.entra(10)
        d = self.sale(5)
        self.falla("solo se pueden devolver 5", self.devuelve, d, 6)
        self.devuelve(d, 3)
        self.falla("solo se pueden devolver 2", self.devuelve, d, 3)

    def test_devolver_dos_veces_el_mismo_uid(self):
        self.entra(10)
        d, uid = self.sale(5), uuid.uuid4()
        self.devuelve(d, 2, uid)
        self.devuelve(d, 2, uid)
        self.assertEqual(self.saldo(), 7)

    def test_devolucion_vuelve_a_su_lote(self):
        y = self.producto("YOG", "Yogur", controla_lote=True)
        self.entra(4, 300, y, linea={"lote": "A", "vencimiento": "2099-01-10"})
        self.entra(20, 300, y, linea={"lote": "B", "vencimiento": "2099-02-10"})
        d = self.sale(6, y)
        r = motor.devolver(self.admin, d.pk, {
            "uid": str(uuid.uuid4()), "lineas": [{"producto": y.pk, "cantidad": 3}]})[0]
        self.assertEqual({m.lote: m.cantidad for m in r.movimientos.all()}, {"B": 2, "A": 1})

    def test_venta_con_devolucion_no_se_anula(self):
        self.entra(10)
        d = self.sale(5)
        r = self.devuelve(d, 2)
        self.falla("Anula primero la devolución", motor.anular, self.admin, d.pk)
        motor.anular(self.admin, r.pk)
        motor.anular(self.admin, d.pk)
        self.assertEqual(self.saldo(), 10)

    def ajuste(self, hecha, sistema, motivo="PERDIDA", **extra):
        return self.doc("AJUSTE", motivo,
                        {"producto": self.p.pk, "hecha": hecha, "sistema": sistema}, **extra)

    def test_t22_ajuste_sin_motivo(self):
        self.entra(20)
        self.falla("Falta el motivo", self.ajuste, 18, 20, motivo="")
        self.falla("Escribe el motivo", self.ajuste, 18, 20, motivo="OTRO")
        self.ajuste(18, 20, motivo="OTRO", nota="regalo")
        self.assertEqual(self.saldo(), 18)

    def test_t23_bodega_no_ajusta_sin_permiso(self):
        self.entra(20)
        self.falla("Solo el administrador puede ajustar", self.ajuste, 18, 20, quien=self.luis)
        Empresa.objects.update(bodega_ajusta=True)
        self.luis.refresh_from_db()
        self.ajuste(18, 20, quien=self.luis)
        self.assertEqual(self.saldo(), 18)

    def test_ajuste_si_el_stock_cambio(self):
        self.entra(20)
        self.sale(3)
        e = self.falla("cambió de 20 a 17", self.ajuste, 18, 20)
        self.assertEqual(e.datos["sistema"], 17)
        self.falla("No hay nada que ajustar", self.ajuste, 17, 17)

    def test_t26_el_banco_protege_el_movimiento(self):
        self.entra(10)
        for sql in ("update movimiento set cantidad = 1", "delete from movimiento"):
            with self.assertRaises(DatabaseError) as c, transaction.atomic(), connection.cursor() as cur:
                cur.execute(sql)
            self.assertIn("no se edita ni se borra", str(c.exception))

    def test_factura_repetida(self):
        prov = Contacto.objects.create(empresa=self.e, nombre="Sur", es_proveedor=True)
        self.entra(10, contacto=prov.pk, externo="45821")
        self.falla("Ya registraste la factura 45821 de Sur", self.entra, 10, contacto=prov.pk, externo="45821")
        self.entra(10, contacto=prov.pk, externo="45821", confirmar=True)
        self.assertEqual(self.saldo(), 20)

    def test_entradas_malas(self):
        for n in (0, -1, "abc", None, True, float("nan"), "1e30", 1.5, "", [], 0.0001):
            with self.subTest(n=n), self.assertRaises(Aviso), transaction.atomic():
                self.entra(n)
        for extra in ({"lineas": []}, {"lineas": "x"}, {"lineas": [1]}, {"uid": "x"}, {"tipo": "CONTEO"},
                      {"bodega": None}, {"bodega": 10**30}, {"motivo": "VENTA"}, {"nota": 5}):
            datos = {"uid": str(uuid.uuid4()), "tipo": "ENTRADA", "motivo": "COMPRA",
                     "bodega": self.central.pk, "lineas": [{"producto": self.p.pk, "cantidad": 1}]}
            with self.subTest(extra=extra), self.assertRaises(Aviso), transaction.atomic():
                motor.registrar(self.admin, datos | extra)
        self.assertEqual(self.saldo(), 0)

    def test_producto_repetido_y_desactivado(self):
        linea = {"producto": self.p.pk, "cantidad": 1}
        self.falla("está dos veces", self.doc, "ENTRADA", "COMPRA", linea, linea)
        Producto.objects.update(activo=False)
        self.falla("está desactivado", self.entra, 1)

    def test_kilos_con_decimales(self):
        k = self.producto("CLA", "Clavos", unidad="KG")
        self.entra("2.5", 1000, k)
        self.sale(0.75, k)
        self.assertEqual(self.saldo(k), Decimal("1.75"))

    def test_precio_lo_cambia_solo_el_admin(self):
        self.entra(10)
        linea = {"producto": self.p.pk, "cantidad": 1, "precio": 100}
        self.assertEqual(self.doc("SALIDA", "VENTA", linea).lineas.get().precio, 100)
        self.assertEqual(self.doc("SALIDA", "VENTA", linea, quien=self.luis).lineas.get().precio, 1990)

    def test_numeros_seguidos(self):
        self.assertEqual([self.entra(1).numero for _ in range(3)], [1, 2, 3])
        self.assertEqual(self.sale(1).numero, 1)

    def test_no_se_vende_desde_danados(self):
        self.falla("no se usa para esto", self.entra, 1, bodega=self.danados.pk)

    def test_fecha_solo_sin_senal(self):
        ayer = timezone.now() - timedelta(days=1)
        self.assertGreater(self.entra(1, fecha=ayer.isoformat()).fecha, ayer + timedelta(hours=23))
        self.assertEqual(self.entra(1, fecha=ayer.isoformat(), sin_senal=True).fecha, ayer)


class Simultaneo(Base, TransactionTestCase):
    def setUp(self):
        self.preparar()

    def test_t06_dos_ventas_a_la_vez(self):
        self.entra(8)
        r = self.juntos(lambda: self.sale(5), lambda: self.sale(5))
        self.assertEqual(sorted(type(x).__name__ for x in r), ["Aviso", "Documento"])
        self.assertEqual(self.saldo(), 3)

    def test_mismo_uid_a_la_vez(self):
        uid = uuid.uuid4()
        r = self.juntos(*[lambda: self.entra(10, uid=uid)] * 6)
        self.assertEqual(len({d.pk for d in r}), 1)
        self.assertEqual(self.saldo(), 10)

    def test_veinte_a_la_vez(self):
        self.entra(100)
        r = self.juntos(*[lambda: self.sale(3)] * 10, *[lambda: self.entra(1)] * 10)
        self.assertEqual(self.saldo(), 80)
        self.assertEqual(sorted(d.numero for d in r if d.tipo == "SALIDA"), list(range(1, 11)))
