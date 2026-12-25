"""Os testes do servidor. Os números T são os do arquivo 3 do projeto.

    python manage.py test servidor.pruebas
"""
import io
import threading
import uuid
from datetime import timedelta
from decimal import Decimal

from django.core.management import call_command
from django.db import connection, connections, transaction
from django.db.utils import DatabaseError
from django.test import Client, TestCase, TransactionTestCase, override_settings
from django.utils import timezone

from . import listas, motor, rut
from .models import (
    Bodega, Codigo, Contacto, Documento, Empresa, Intento, Movimiento, Producto, ProductoBodega,
    Registro, Saldo, Usuario,
)
from .validar import Aviso, bonito


class Base:
    """Uma empresa com admin, bodeguero e consulta, duas bodegas e a de danificados."""

    def preparar(self):
        self.e = Empresa.objects.create(nombre="Ferretería Ana")
        self.admin = self.usuario("ana@x.cl", "ADMIN")
        self.luis = self.usuario("luis@x.cl", "BODEGA")
        self.eva = self.usuario("eva@x.cl", "CONSULTA")
        self.central = Bodega.objects.create(empresa=self.e, nombre="Central")
        self.local = Bodega.objects.create(empresa=self.e, nombre="Local")
        self.danados = Bodega.objects.create(empresa=self.e, nombre="Dañados", tipo="DANADOS")
        self.p = self.producto("ACE", "Aceite 1 L", precio=1990)

    def usuario(self, email, rol, empresa=None):
        u = Usuario(empresa=empresa or self.e, nombre=email.split("@")[0].title(), email=email, rol=rol)
        u.password = "!"
        u.save()
        return u

    def producto(self, sku, nombre, **extra):
        return Producto.objects.create(empresa=self.e, sku=sku, nombre=nombre, **extra)

    def doc(self, tipo, motivo, *lineas, quien=None, uid=None, **extra):
        return motor.registrar(quien or self.admin, {
            "uid": str(uid or uuid.uuid4()), "tipo": tipo, "motivo": motivo,
            "bodega": self.central.pk, "lineas": list(lineas), **extra,
        })[0]

    def entra(self, n, costo=1000, p=None, **extra):
        linea = {"producto": (p or self.p).pk, "cantidad": n, "costo": costo}
        linea.update(extra.pop("linea", {}))
        return self.doc("ENTRADA", "COMPRA", linea, **extra)

    def sale(self, n, p=None, motivo="VENTA", **extra):
        return self.doc("SALIDA", motivo, {"producto": (p or self.p).pk, "cantidad": n}, **extra)

    def saldo(self, p=None, bodega=None):
        return sum(s.cantidad for s in Saldo.objects.filter(
            producto=p or self.p, bodega=bodega or self.central))

    def costo(self):
        self.p.refresh_from_db()
        return self.p.costo

    def cliente(self, usuario):
        c = Client()
        c.force_login(usuario)
        s = c.session
        s["visto"] = timezone.now().timestamp()
        s.save()
        return c


class Motor(Base, TestCase):
    def setUp(self):
        self.preparar()

    def tearDown(self):
        # T30: depois de cada teste, o saldo é a soma dos movimentos.
        self.assertEqual(listas.auditoria(), [])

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
        fila = next(s for s in listas.stock(self.e.pk, y.pk) if s["bodega"] == self.central.pk)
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

    def juntos(self, *funciones):
        barrera, salida = threading.Barrier(len(funciones)), [None] * len(funciones)

        def correr(i, f):
            barrera.wait()
            try:
                salida[i] = f()
            except Aviso as a:
                salida[i] = a
            finally:
                connections.close_all()

        hilos = [threading.Thread(target=correr, args=x) for x in enumerate(funciones)]
        [h.start() for h in hilos]
        [h.join() for h in hilos]
        self.assertEqual(listas.auditoria(), [])
        return salida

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


# Hash rápido só no teste: o verdadeiro é lento de propósito.
@override_settings(PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])
class Api(Base, TestCase):
    def setUp(self):
        self.preparar()
        self.a, self.b, self.c = map(self.cliente, (self.admin, self.luis, self.eva))

    def post(self, c, url, **datos):
        return c.post(f"/api/{url}", datos, content_type="application/json")

    def patch(self, c, url, **datos):
        return c.patch(f"/api/{url}", datos, content_type="application/json")

    def test_t20_codigo_de_caja(self):
        Codigo.objects.create(empresa=self.e, producto=self.p, codigo="180001", factor=12)
        r = self.a.get("/api/codigo/180001").json()
        self.assertEqual((r["id"], r["factor"], r["factor"] * 2), (self.p.pk, 12, 24))
        self.assertEqual(self.a.get("/api/codigo/ace").json()["factor"], 1)
        self.assertEqual(self.a.get("/api/codigo/999").json()["codigo"], "codigo_nuevo")

    def test_t21_codigo_de_otro(self):
        Codigo.objects.create(empresa=self.e, producto=self.p, codigo="780001")
        r = self.post(self.a, "productos", nombre="Otro", codigos=[{"codigo": "780001"}])
        self.assertEqual(r.status_code, 409)
        self.assertEqual(r.json()["error"], "El código 780001 ya es de Aceite 1 L.")
        self.assertFalse(Producto.objects.filter(nombre="Otro").exists())

    def test_t24_otra_empresa_no_existe(self):
        """Todos os endereços com id, vistos por um admin de outra empresa."""
        d = self.entra(5)
        prov = Contacto.objects.create(empresa=self.e, nombre="Sur", es_proveedor=True)
        Codigo.objects.create(empresa=self.e, producto=self.p, codigo="780001")
        otra = Empresa.objects.create(nombre="Otra")
        suya = Bodega.objects.create(empresa=otra, nombre="Unica")
        x = self.cliente(self.usuario("x@otra.cl", "ADMIN", otra))
        for url in (f"productos/{self.p.pk}", f"productos/{self.p.pk}/historial", "codigo/780001",
                    f"documentos/{d.pk}", f"inicio?bodega={self.central.pk}"):
            self.assertEqual(x.get(f"/api/{url}").status_code, 404, url)
        for url, datos in ((f"productos/{self.p.pk}", {"nombre": "x"}), (f"documentos/{d.pk}", {"revisar": False}),
                           (f"contactos/{prov.pk}", {"nombre": "x"}), (f"bodegas/{self.central.pk}", {"nombre": "x"}),
                           (f"usuarios/{self.luis.pk}", {"activo": False})):
            self.assertEqual(self.patch(x, url, **datos).status_code, 404, url)
        self.assertEqual(self.post(x, f"documentos/{d.pk}/anular").status_code, 404)
        self.assertEqual(self.post(x, f"documentos/{d.pk}/devolver", uid=str(uuid.uuid4()),
                                   lineas=[{"producto": self.p.pk, "cantidad": 1}]).status_code, 404)
        base = {"tipo": "ENTRADA", "motivo": "COMPRA", "lineas": [{"producto": self.p.pk, "cantidad": 1}]}
        for bodega in (self.central.pk, suya.pk):
            r = self.post(x, "documentos", uid=str(uuid.uuid4()), bodega=bodega, **base)
            self.assertEqual(r.status_code, 404)
        for url in ("productos", "documentos", "contactos", "bodegas", "usuarios"):
            self.assertNotIn("Aceite", x.get(f"/api/{url}").content.decode())
            self.assertNotIn("Luis", x.get(f"/api/{url}").content.decode())
        self.assertEqual(self.saldo(), 5)

    def test_t25_costo_solo_para_admin(self):
        d = self.entra(5, 1234)
        for url in (f"productos/{self.p.pk}", "productos", f"productos/{self.p.pk}/historial", "codigo/ACE"):
            self.assertIn("1234", self.a.get(f"/api/{url}").content.decode(), url)
            for c in (self.b, self.c):
                texto = c.get(f"/api/{url}").content.decode()
                self.assertNotIn("1234", texto, url)
                self.assertNotIn("costo", texto, url)
        self.assertNotIn("1234", self.b.get(f"/api/documentos/{d.pk}").content.decode())

    def test_permisos(self):
        for url in ("documentos", "usuarios", "bodegas", "contactos", "empresa"):
            self.assertEqual(self.c.get(f"/api/{url}").status_code, 403, url)
        for url in ("usuarios", "bodegas", "empresa"):
            self.assertEqual(self.b.get(f"/api/{url}").status_code, 403, url)
        self.assertEqual(self.post(self.c, "documentos").status_code, 403)
        self.assertEqual(self.post(self.c, "productos", nombre="x").status_code, 403)
        self.assertEqual(self.patch(self.b, f"productos/{self.p.pk}", precio=1).status_code, 403)
        self.assertEqual(self.patch(self.b, f"productos/{self.p.pk}", nombre="Aceite").status_code, 200)

    def test_sin_entrar(self):
        c = Client()
        for url in ("productos", "inicio", "documentos", "empresa", f"productos/{self.p.pk}"):
            self.assertEqual(c.get(f"/api/{url}").status_code, 401, url)
        self.assertIsNone(c.get("/api/yo").json()["usuario"])

    def test_usuario_desactivado_sale_al_tiro(self):
        self.assertEqual(self.b.get("/api/productos").status_code, 200)
        self.patch(self.a, f"usuarios/{self.luis.pk}", activo=False)
        self.assertEqual(self.b.get("/api/productos").status_code, 401)

    def test_alta_cerrada_o_con_codigo(self):
        datos = {"empresa": "Taller", "nombre": "Eva", "email": "eva@taller.cl", "clave": "martillo-97"}
        with override_settings(ALTA=""):
            self.assertEqual(Client().get("/api/yo").json()["alta"], "cerrada")
            self.assertEqual(self.post(Client(), "cuenta", **datos, codigo="").status_code, 403)
        with override_settings(ALTA="k7-Secreto"):
            self.assertEqual(Client().get("/api/yo").json()["alta"], "codigo")
            for malo, espera in ((None, 400), ("", 400), ("abierta", 403), ("k7-secreto", 403), ("ñ", 403), (7, 400)):
                self.assertEqual(self.post(Client(), "cuenta", **datos, codigo=malo).status_code, espera, malo)
            self.assertFalse(Usuario.objects.filter(email="eva@taller.cl").exists())
            self.assertEqual(self.post(Client(), "cuenta", **datos, codigo="k7-Secreto").status_code, 201)

    @override_settings(ALTA="abierta")
    def test_cuenta_entrar_y_bloqueo(self):
        c = Client()
        datos = {"empresa": "Taller", "nombre": "Eva", "email": "Eva@Taller.cl", "clave": "martillo-97"}
        self.assertEqual(self.post(c, "cuenta", **{**datos, "clave": "12345678"}).status_code, 400)
        r = self.post(c, "cuenta", **datos)
        self.assertEqual((r.status_code, r.json()["usuario"]["rol"]), (201, "ADMIN"))
        self.assertEqual([b["nombre"] for b in r.json()["bodegas"]], ["Central"])
        self.assertEqual(self.post(Client(), "cuenta", **datos).status_code, 409)
        c = Client()
        # Um correio que não existe responde igual: não se descobre quem tem conta.
        for correo in ("eva@taller.cl", "nadie@taller.cl"):
            for _ in range(5):
                self.assertEqual(self.post(c, "entrar", email=correo, clave="no").status_code, 400)
            self.assertEqual(self.post(c, "entrar", email=correo, clave="martillo-97").status_code, 429)
        Intento.objects.update(fecha=timezone.now() - timedelta(minutes=16))
        self.assertEqual(self.post(c, "entrar", email="EVA@taller.cl", clave="martillo-97").status_code, 200)

    def test_quien_ataca_no_tranca_al_dueno(self):
        def entrar(ip, clave, correo):
            return Client().post("/api/entrar", {"email": correo, "clave": clave}, "application/json",
                                 HTTP_X_FORWARDED_FOR=ip).status_code

        self.admin.set_password("martillo-97")
        self.admin.save()
        ana = self.admin.email
        for i in range(5):
            # O começo da lista vem de quem pede e não vale nada.
            self.assertEqual(entrar(f"10.0.0.{i}, 200.1.1.1", "no", ana), 400)
        self.assertEqual(entrar("200.1.1.1", "martillo-97", ana), 429)
        self.assertEqual(entrar("200.2.2.2", "martillo-97", ana), 200)
        # Um lugar só provando muitos correios também para.
        for i in range(45):
            self.assertEqual(entrar("200.1.1.1", "no", f"n{i}@demo.cl"), 400)
        self.assertEqual(entrar("200.1.1.1", "no", "otro@demo.cl"), 429)
        for i in range(5):
            self.assertEqual(entrar(f"2001:db8:1:2::{i + 1}", "no", ana), 400)
        self.assertEqual(entrar("2001:db8:1:2::99", "martillo-97", ana), 429)

    def test_pin(self):
        clave = "martillo-97"
        self.admin.set_password(clave)
        self.admin.save()
        self.a = self.cliente(self.admin)
        self.assertEqual(self.patch(self.a, "yo", pin="12a4", clave=clave).status_code, 400)
        self.assertEqual(self.patch(self.a, "yo", pin="4821").status_code, 400)
        self.assertEqual(self.patch(self.a, "yo", pin="4821", clave="no").status_code, 400)
        self.assertEqual(self.patch(self.a, "yo", pin="4821", clave=clave).status_code, 200)

        def dormir():
            s = self.a.session
            s["visto"] = timezone.now().timestamp() - 16 * 60
            s.save()

        dormir()
        self.assertEqual(self.a.get("/api/productos").status_code, 423)
        self.assertEqual(self.post(self.a, "desbloquear", pin="0000").status_code, 400)
        self.assertEqual(self.a.get("/api/productos").status_code, 423)
        self.assertEqual(self.post(self.a, "desbloquear", pin="4821").status_code, 200)
        self.assertEqual(self.a.get("/api/productos").status_code, 200)
        dormir()
        for _ in range(4):
            self.assertEqual(self.post(self.a, "desbloquear", pin="0000").status_code, 400)
        self.assertEqual(self.post(self.a, "desbloquear", pin="0000").status_code, 401)
        self.assertEqual(self.post(self.a, "desbloquear", pin="4821").status_code, 401)

    def test_siempre_queda_un_admin(self):
        self.assertEqual(self.patch(self.a, f"usuarios/{self.admin.pk}", rol="BODEGA").status_code, 409)
        self.assertEqual(self.patch(self.a, f"usuarios/{self.admin.pk}", activo=False).status_code, 409)

    def test_producto_completo(self):
        r = self.post(self.a, "productos", nombre="  Cloro   5 L ", precio=3990, ubicacion="B-01", minimo=5,
                      maximo=30, codigos=[{"codigo": "780002"}, {"codigo": "180002", "factor": 6}]).json()
        self.assertEqual((r["nombre"], r["sku"], len(r["codigos"])), ("Cloro 5 L", "P0002", 2))
        lugar = next(s for s in r["stock"] if s["nombre"] == "Central")
        self.assertEqual((lugar["ubicacion"], lugar["minimo"], lugar["maximo"]), ("B-01", 5, 30))
        url = f"productos/{r['id']}"
        self.assertEqual(self.patch(self.a, url, minimo=50).json()["error"],
                         "El máximo no puede ser menor que el mínimo.")
        self.assertEqual(self.patch(self.a, url, sku="ace").status_code, 409)
        self.patch(self.a, url, precio=4500, codigos=[{"codigo": "780002"}])
        cambio = Registro.objects.get(objeto="producto", accion="cambio")
        self.assertEqual((cambio.antes, cambio.despues), ({"precio": 3990}, {"precio": 4500}))
        self.assertEqual(self.a.get("/api/codigo/180002").status_code, 404)

    def test_no_se_desactiva_con_stock(self):
        self.entra(5)
        self.assertEqual(self.patch(self.a, f"productos/{self.p.pk}", activo=False).status_code, 409)
        self.assertEqual(self.patch(self.a, f"bodegas/{self.central.pk}", activa=False).status_code, 409)
        self.sale(5)
        self.assertEqual(self.patch(self.a, f"productos/{self.p.pk}", activo=False).status_code, 200)

    def test_busqueda(self):
        self.producto("AZU", "Azúcar Ñuble", categoria="Abarrotes")
        Codigo.objects.create(empresa=self.e, producto=self.p, codigo="7800012345")
        for q, espera in (("azucar", ["Azúcar Ñuble"]), ("AZÚ nub", ["Azúcar Ñuble"]), ("abarr", ["Azúcar Ñuble"]),
                          ("7800012345", ["Aceite 1 L"]), ("%", []), ("ace", ["Aceite 1 L"]), ("", ["Aceite 1 L", "Azúcar Ñuble"])):
            r = self.a.get("/api/productos", {"q": q}).json()["filas"]
            self.assertEqual([p["nombre"] for p in r], espera, q)

    def test_filtros_e_inicio(self):
        ProductoBodega.objects.create(producto=self.p, bodega=self.central, minimo=20, maximo=80)
        self.entra(12)
        self.entra(4, bodega=self.local.pk)
        r = self.a.get("/api/productos", {"filtro": "bajo"}).json()["filas"][0]
        self.assertEqual((r["disponible"], r["en_otras"], r["bajo"]), (12, 4, True))
        self.sale(20, sin_senal=True)
        r = self.a.get("/api/inicio").json()
        self.assertEqual((r["bajo"], r["revisar"], len(r["ultimos"])), (1, 1, 3))
        d = r["ultimos"][0]
        self.assertTrue(d["revisar"])
        self.assertEqual(self.patch(self.b, f"documentos/{d['id']}", revisar=False).status_code, 403)
        self.patch(self.a, f"documentos/{d['id']}", revisar=False)
        self.assertEqual(self.a.get("/api/inicio").json()["revisar"], 0)

    def test_ficha_margen_y_dias(self):
        self.entra(110, 1150)
        self.sale(90)
        r = self.a.get(f"/api/productos/{self.p.pk}").json()
        self.assertEqual((r["margen"], r["dias"], r["valor"]), (31, 6, 23000))

    def test_documento_totales(self):
        self.entra(20, 1150)
        otro = self.producto("YOG", "Yogur", precio=590)
        self.entra(20, 300, otro)
        r = self.post(self.a, "documentos", uid=str(uuid.uuid4()), tipo="SALIDA", motivo="VENTA",
                      bodega=self.central.pk, lineas=[{"producto": self.p.pk, "cantidad": 6},
                                                      {"producto": otro.pk, "cantidad": 6}])
        d = r.json()
        self.assertEqual((r.status_code, d["total"], d["neto"], d["impuesto"]), (201, 15480, 13008, 2472))
        self.assertEqual((d["se_anula"], d["se_devuelve"], d["cantidad"]), (True, True, -12))

    def test_historial(self):
        self.entra(20)
        self.motor_anula = motor.anular(self.admin, self.sale(5).pk)
        r = self.a.get(f"/api/productos/{self.p.pk}/historial").json()["filas"]
        self.assertEqual([(f["cantidad"], f["saldo_despues"]) for f in r], [(5, 20), (-5, 15), (20, 20)])

    def test_documento_cerrado_no_se_edita(self):
        d = self.entra(5)
        self.assertEqual(self.patch(self.a, f"documentos/{d.pk}", nota="x").status_code, 409)

    def test_csrf(self):
        c = Client(enforce_csrf_checks=True)
        r = c.post("/api/entrar", {}, content_type="application/json")
        self.assertEqual((r.status_code, r.json()["codigo"]), (403, "csrf"))

    def test_cuerpo_raro(self):
        for cuerpo in ("[]", "x", '"a"', "null", '{"uid": {}}'):
            r = self.a.post("/api/documentos", cuerpo, content_type="application/json")
            self.assertEqual(r.status_code, 400, cuerpo)

    def test_basura_nunca_da_500(self):
        """Cada campo de cada endereço com valores absurdos: sempre responde 4xx ou aceita."""
        Empresa.objects.update(usa_pedidos=True, usa_lotes=True)
        self.admin.refresh_from_db()
        d, compra = self.entra(5), self.entra(5, pendiente=True)
        prov = Contacto.objects.create(empresa=self.e, nombre="Sur", es_proveedor=True)
        linea = {"producto": self.p.pk, "cantidad": 1, "costo": 1, "precio": 1, "lote": "", "vencimiento": "2027-01-01"}
        doc = {"tipo": "SALIDA", "motivo": "VENTA", "bodega": self.central.pk, "contacto": None, "externo": "1",
               "nota": "", "fecha": None, "sin_senal": True, "confirmar": True, "lineas": [linea]}
        prod = {"nombre": "x", "sku": "x", "categoria": "x", "unidad": "UN", "precio": 1, "proveedor": None, "controla_lote": True,
                "codigos": [{"codigo": "1", "factor": 1}], "ubicacion": "", "minimo": 1, "maximo": 2, "bodega": self.central.pk}
        cont = {"nombre": "x", "rut": "", "es_proveedor": True, "email": "", "activo": True}
        usu = {"nombre": "x", "email": "n@x.cl", "rol": "BODEGA", "clave": "martillo-97"}
        casos = [
            ("post", "documentos", doc), ("post", f"documentos/{d.pk}/devolver", {"lineas": [linea]}),
            ("post", "documentos", {**doc, "tipo": "TRASLADO", "motivo": "TRASLADO", "destino": self.local.pk}),
            ("post", "documentos", {**doc, "contacto": prov.pk, "pendiente": True, "entrega": "2027-01-01"}),
            ("post", f"documentos/{compra.pk}/entregar", {
                "externo": "1", "resto": "no", "confirmar": True, "vencido": True, "sin_senal": True, "fecha": None,
                "lineas": [{"producto": self.p.pk, "hecha": 2, "danada": 1, "lote": "", "vencimiento": "2027-01-01"}]}),
            ("patch", f"documentos/{d.pk}", {"revisar": False}),
            ("post", "productos", prod), ("patch", f"productos/{self.p.pk}", {**prod, "activo": True}),
            ("post", "contactos", cont), ("patch", f"contactos/{prov.pk}", cont),
            ("post", "bodegas", {"nombre": "x", "direccion": "", "comuna": ""}),
            ("patch", f"bodegas/{self.local.pk}", {"nombre": "Local", "activa": True}),
            ("post", "usuarios", usu), ("patch", f"usuarios/{self.luis.pk}", {**usu, "activo": True}),
            ("patch", "empresa", {"nombre": "x", "rut": "", "vende_sin_stock": True, "minutos_bloqueo": 5,
                                  "usa_pedidos": True, "usa_lotes": False, "dias_aviso": 30}),
            ("patch", "yo", {"pin": "1234", "clave": "x", "clave_nueva": "martillo-97"}),
            ("post", "entrar", {"email": "a@b.cl", "clave": "x"}), ("post", "cuenta", {**usu, "empresa": "x"}),
        ]
        basura = [None, [], {}, [1], {"a": 1}, True, -1, 1e300, 10**25, "", " ", "a\x00b", "x" * 5000, "¿?", "NaN", "\ud800"]
        for metodo, url, bueno in casos:
            variantes = [{**bueno, k: x} for k in bueno for x in basura]
            if "lineas" in bueno:
                una = bueno["lineas"][0]
                variantes += [{**bueno, "lineas": [{**una, k: x}]} for k in una for x in basura]
            if "codigos" in bueno:
                variantes += [{**bueno, "codigos": [{"codigo": "1", "factor": 1, k: x}]} for k in ("codigo", "factor") for x in basura]
            for datos in variantes:
                if "documentos" in url:
                    datos["uid"] = str(uuid.uuid4())
                c = self.cliente(self.admin) if url in ("entrar", "cuenta", "yo") else self.a
                with transaction.atomic():
                    r = getattr(self, metodo)(c, url, **datos)
                    transaction.set_rollback(True)
                self.assertLess(r.status_code, 500, (metodo, url, datos))
        for url in ("productos/99999999999999999999999", "codigo/a%00b", "codigo/%ED%A0%80", "productos?q=%00&pagina=1",
                    "productos?pagina=-1", "productos?pagina=99999999999999999999", "inicio?bodega=x", "documentos?q=%25&tipo=%00",
                    "productos?filtro=%27", "codigo/" + "9" * 3000):
            self.assertLess(self.a.get(f"/api/{url}").status_code, 500, url)

    def test_contacto(self):
        r = self.post(self.b, "contactos", nombre="Sur", rut="12345678-9", es_proveedor=True)
        self.assertIn("RUT no es válido", r.json()["error"])
        r = self.post(self.b, "contactos", nombre="Sur", rut="12.345.678-5", es_proveedor=True)
        self.assertEqual(r.json()["rut"], "12345678-5")
        self.assertEqual(self.post(self.b, "contactos", nombre="Z", rut="123456785", es_cliente=True).status_code, 409)
        self.assertEqual(self.post(self.b, "contactos", nombre="Z").status_code, 400)

    def test_archivos(self):
        self.assertEqual(self.a.get("/").status_code, 200)
        self.assertIn("default-src 'self'", self.a.get("/")["Content-Security-Policy"])
        for malo in ("/../.env", "/.env", "/servidor/config.py", "/%2e%2e/.env"):
            self.assertEqual(self.a.get(malo).status_code, 404, malo)


class Sueltos(TestCase):
    def test_rut(self):
        self.assertEqual(rut.normalizar("12.345.678-5"), "12345678-5")
        with self.assertRaises(ValueError):
            rut.normalizar("12345678-9")

    def test_bonito(self):
        self.assertEqual([bonito(x) for x in (3, Decimal("2.500"), 1234567, Decimal("1234.5"), -2)],
                         ["3", "2,5", "1.234.567", "1.234,5", "-2"])

    def test_dia_de_santiago_en_el_banco(self):
        with connection.cursor() as c:
            c.execute("select current_date, current_setting('TimeZone')")
            self.assertEqual(c.fetchone(), (timezone.localdate(), "America/Santiago"))

    def test_t30_auditoria_detecta_un_error(self):
        b = Base()
        b.preparar()
        b.entra(5)
        fuera = io.StringIO()
        call_command("auditoria", stdout=fuera)
        self.assertIn("batem", fuera.getvalue())
        Saldo.objects.update(cantidad=6)
        with self.assertRaises(SystemExit):
            call_command("auditoria", stderr=io.StringIO())
