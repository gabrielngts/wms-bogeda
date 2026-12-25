"""Testes do uso real: contagem, sincronização e Excel que entra."""
import io
import json
import time
import uuid
from datetime import timedelta
from decimal import Decimal

import openpyxl
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.db import IntegrityError, transaction
from django.test import TestCase
from django.utils import timezone

from . import conteo, motor
from .models import Codigo, Contacto, Documento, Movimiento, Producto, ProductoBodega, Registro, Saldo
from .pruebas import Base
from .validar import Aviso


def hace(minutos=0, **k):
    return (timezone.now() - timedelta(minutes=minutos, **k)).isoformat()


class Conteo(Base, TestCase):
    def setUp(self):
        self.preparar()
        self.q = self.producto("CLO", "Cloro 5 L")
        self.entra(20)
        self.entra(20, 2000, p=self.q)

    def tearDown(self):
        fuera = io.StringIO()
        call_command("auditoria", stdout=fuera)

    def abrir(self, quien=None, bodega=None, **extra):
        return conteo.abrir(quien or self.luis, {
            "uid": str(uuid.uuid4()), "bodega": (bodega or self.central).pk, **extra})

    def cuenta(self, d, n, p=None, quien=None, **extra):
        return conteo.contar(quien or self.luis, d.pk, {"lineas": [
            {"producto": (p or self.p).pk, "cantidad": n, "contado_en": hace(), **extra}]})[0]

    def cierra(self, d, quien=None, **extra):
        filas = conteo.diferencias(self.e, d)
        return conteo.cerrar(quien or self.admin, d.pk, {
            "diferencias": {str(x.producto_id): str(dif) for x, _, dif, _ in filas}, "no_contados": "dejar", **extra})

    def falla(self, codigo, f, *a, **k):
        with self.assertRaises(Aviso) as c, transaction.atomic():
            f(*a, **k)
        self.assertEqual(c.exception.codigo, codigo, c.exception.texto)
        return c.exception

    def tolera(self, n):
        self.e.tolerancia_conteo = n
        self.e.save()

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


class Importar(Base, TestCase):
    def setUp(self):
        self.preparar()
        self.c = self.cliente(self.admin)

    def xlsx(self, *filas):
        libro = openpyxl.Workbook()
        for f in filas:
            libro.active.append(f)
        b = io.BytesIO()
        libro.save(b)
        return b.getvalue()

    def manda(self, crudo, tipo="productos", nombre="a.xlsx", quien=None, espera=200, **datos):
        r = (self.cliente(quien) if quien else self.c).post("/api/importar", {
            "archivo": SimpleUploadedFile(nombre, crudo),
            "datos": json.dumps({"tipo": tipo, "bodega": self.central.pk, **datos})})
        self.assertEqual(r.status_code, espera, r.content.decode()[:500])
        return r.json()

    def test_t27_acentos_coma_y_filas_malas(self):
        a = self.xlsx(
            ["FERRETERÍA ANA"], [],
            ["DESCRIPCIÓN", "COD_BARRA", "CANT", "PVP", "Costo neto", "Categoría", "Unidad", "Ubicación"],
            ["Cáñamo 3 mm", 7800001000019, "1.250", "$1.990", "850,5", "Cordelería", "UN", "B-02"],
            ["Azúcar granel", "7800001000026", "12,5", 1290, 700, "Abarrotes", "kg", None],
            ["Ñandú de peluche", 7800001000019, 3, 5000, None, None, None, None],
            ["Sin precio", None, 3, None, None, None, None, None],
            [None, "7800001000040", 3, 100, None, None, None, None],
            ["Con letras", None, "tres", 100, None, None, None, None],
            [None] * 8)
        r = self.manda(a)
        self.assertEqual((r["correctos"], r["nuevos"], r["con_stock"], r["hecho"]), (2, 2, 2, False))
        self.assertEqual([(p["fila"], p["texto"]) for p in r["problemas"]], [
            (6, "código repetido, ya está en la fila 4"), (7, "precio vacío"),
            (8, "falta el nombre"), (9, "«tres» no es un número")])
        self.assertEqual(Producto.objects.filter(empresa=self.e).count(), 1)  # ainda não gravou nada
        r = self.manda(a, importar=True)
        self.assertTrue(r["hecho"])
        p = Producto.objects.get(empresa=self.e, nombre="Cáñamo 3 mm")
        self.assertEqual((p.precio, p.costo, p.categoria, self.saldo(p)), (1990, Decimal("850.5"), "Cordelería", 1250))
        self.assertEqual(p.codigos.get().codigo, "7800001000019")
        z = Producto.objects.get(empresa=self.e, nombre="Azúcar granel")
        self.assertEqual((z.unidad, self.saldo(z)), ("KG", Decimal("12.5")))
        self.assertEqual(ProductoBodega.objects.get(producto=p).ubicacion, "B-02")

    def test_importar_productos_dos_veces_no_dobla(self):
        a = self.xlsx(["Nombre", "SKU", "Stock", "Precio"], ["Clavo", "CLV", 100, 50], ["Tornillo", None, 30, 60])
        self.manda(a, importar=True)
        r = self.manda(a, importar=True)
        self.assertEqual((r["nuevos"], r["actualizados"], r["con_stock"], r["stock_ignorado"]), (0, 2, 0, 2))
        self.assertEqual(self.saldo(Producto.objects.get(empresa=self.e, sku="CLV")), 100)
        self.assertEqual(Producto.objects.filter(empresa=self.e).count(), 3)

    def test_actualiza_precio_y_deja_rastro(self):
        r = self.manda(self.xlsx(["SKU", "Nombre", "Precio"], ["ace", "Aceite 1 L", 2490]), importar=True)
        self.assertEqual((r["nuevos"], r["actualizados"]), (0, 1))
        self.p.refresh_from_db()
        self.assertEqual(self.p.precio, 2490)
        self.assertEqual(Registro.objects.get(empresa=self.e, accion="importar", objeto="producto").antes, {"precio": 1990})

    def ventas(self, *filas):
        return self.xlsx(["Código", "Cantidad", "Precio"], *filas)

    def test_t28_mismas_ventas_dos_veces(self):
        self.entra(100)
        a = self.ventas(["ACE", 6, 1990], ["ACE", 2, 1990], ["NOEXISTE", 1, 10])
        r = self.manda(a, "ventas")
        self.assertEqual((r["correctos"], r["unidades"], r["total"], r["total_problemas"]), (2, 8, 15920, 1))
        self.assertEqual(self.saldo(), 100)
        self.manda(a, "ventas", importar=True)
        self.assertEqual(self.saldo(), 92)
        # o mesmo arquivo com as linhas em outra ordem e outro nome
        a = self.ventas(["NOEXISTE", 1, 10], ["ACE", 2, 1990], ["ACE", 6, 1990])
        r = self.manda(a, "ventas", "otro.xlsx", importar=True)
        self.assertEqual((r["hecho"], r["ya_importados"], self.saldo()), (False, 1, 92))
        self.assertEqual(len(r["documentos_previos"]), 1)
        # são outras vendas iguais: a pessoa diz, e reenviar isso também não dobra
        otra = str(uuid.uuid4())
        for _ in range(2):
            self.manda(a, "ventas", importar=True, otra=otra)
        self.assertEqual(self.saldo(), 84)

    def test_ventas_anuladas_se_pueden_volver_a_importar(self):
        self.entra(100)
        a = self.ventas(["ACE", 6, 1990])
        r = self.manda(a, "ventas", importar=True)
        motor.anular(self.admin, r["documentos"][0]["id"])
        self.assertTrue(self.manda(a, "ventas", importar=True)["hecho"])
        self.assertEqual(self.saldo(), 94)

    def test_ventas_que_dejan_negativo(self):
        self.entra(2)
        a = self.ventas(["ACE", 5, 1990])
        self.assertEqual(self.manda(a, "ventas")["negativos"], ["Aceite 1 L: hay 2, se vendieron 5"])
        r = self.manda(a, "ventas", importar=True)
        self.assertEqual(self.saldo(), -3)
        self.assertTrue(Documento.objects.get(pk=r["documentos"][0]["id"]).revisar)

    def test_ventas_de_otro_dia(self):
        self.entra(100)
        a = self.ventas(["ACE", 5, 1990])
        ayer = timezone.localdate() - timedelta(days=1)
        r = self.manda(a, "ventas", importar=True, fecha=ayer.isoformat())
        self.assertEqual(timezone.localdate(Documento.objects.get(pk=r["documentos"][0]["id"]).fecha), ayer)
        self.assertTrue(self.manda(a, "ventas", importar=True)["hecho"])  # outro dia, outras vendas
        for f in (timezone.localdate() + timedelta(days=1), timezone.localdate() - timedelta(days=40), "x"):
            self.manda(a, "ventas", espera=400, fecha=str(f))

    def test_ventas_de_algo_contado_hoy(self):
        self.entra(100)
        d = conteo.abrir(self.admin, {"uid": str(uuid.uuid4()), "bodega": self.central.pk})
        conteo.contar(self.admin, d.pk, {"lineas": [{"producto": self.p.pk, "cantidad": 100}]})
        self.assertEqual(self.manda(self.ventas(["ACE", 5, 1990]), "ventas")["contados"], 1)

    def test_caja_y_precio(self):
        self.entra(100)
        Codigo.objects.create(empresa=self.e, producto=self.p, codigo="CAJA", factor=12)
        r = self.manda(self.ventas(["CAJA", 2, 24000]), "ventas", importar=True)
        x = Documento.objects.get(pk=r["documentos"][0]["id"]).lineas.get()
        self.assertEqual((x.hecha, x.precio), (24, 2000))

    def test_csv_de_excel_en_espanol(self):
        crudo = "Descripción;Código;Stock;Precio\r\nCañería ½;A-1;1.500;2.990\r\n".encode("cp1252")
        self.manda(crudo, nombre="a.csv", importar=True)
        p = Producto.objects.get(empresa=self.e, sku="A-1")
        self.assertEqual((p.nombre, p.precio, self.saldo(p)), ("Cañería ½", 2990, 1500))

    def test_elegir_columnas(self):
        a = self.xlsx(["Cosa", "Raro"], ["Clavo", 5])
        r = self.manda(a)
        self.assertEqual((r["faltan"], r["titulos"]), (["Nombre"], ["Cosa", "Raro"]))
        self.assertEqual(self.manda(a, columnas={"nombre": 0, "stock": 1})["con_stock"], 1)
        self.manda(a, columnas={"nombre": 9}, espera=400)
        self.manda(a, columnas=[1], espera=400)

    def test_archivos_malos(self):
        for crudo in (b"", b"PK\x03\x04basura", b"\xd0\xcf\x11\xe0viejo", b"\x00\x01\x02", b"hola", "ñ".encode() * 9):
            self.manda(crudo, espera=400)
        self.manda(b"x" * 5_000_001, espera=400)
        r = self.c.post("/api/importar", "{}", content_type="application/json")
        self.assertEqual(r.status_code, 400)
        # um arquivo citado no JSON não vira arquivo
        r = self.c.post("/api/importar", json.dumps({"tipo": "productos", "archivo": "/etc/passwd"}), content_type="application/json")
        self.assertEqual(r.status_code, 400)
        largo = self.xlsx(["Nombre", "SKU"], *[[f"p{i}", f"s{i}"] for i in range(5001)])
        self.manda(largo, espera=400)

    def test_solo_admin(self):
        self.manda(self.ventas(["ACE", 1, 1]), "ventas", quien=self.luis, espera=403)

    def test_planilla_de_ejemplo_se_importa(self):
        for tipo in ("productos", "ventas"):
            r = self.client.get(f"/api/planilla/{tipo}.xlsx")
            self.assertEqual(r.status_code, 200)
            self.manda(r.content, tipo, importar=True)
        p = Producto.objects.get(empresa=self.e, sku="ACE01")
        self.assertEqual(self.saldo(p), 24 - 8)

    def test_grande(self):
        filas = [[f"Producto {i}", f"S{i}", 780000000000 + i, i % 50 + 1, 1000 + i, 500, "Cat", "A-01", 5, 20]
                 for i in range(2000)]
        a = self.xlsx(["Nombre", "SKU", "Código de barra", "Stock", "Precio", "Costo", "Categoría", "Ubicación",
                       "Mínimo", "Máximo"], *filas)
        t = time.monotonic()
        r = self.manda(a, importar=True)
        self.assertEqual((r["correctos"], len(r["documentos"])), (2000, 4))
        self.assertEqual(Saldo.objects.filter(empresa=self.e).count(), 2000)
        self.assertEqual(Movimiento.objects.filter(empresa=self.e).count(), 2000)
        print(f"[2.000 productos importados en {time.monotonic() - t:.1f} s]", end=" ")
