"""Planilhas que entram."""
import io
import json
import time
import uuid
from datetime import timedelta
from decimal import Decimal

import openpyxl
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from django.utils import timezone

from ..conteo import reglas as conteo
from ..models import (
    Bodega,
    Codigo,
    Documento,
    Empresa,
    Movimiento,
    Producto,
    ProductoBodega,
    Registro,
    Saldo,
)
from ..stock import motor
from .base import Base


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

    def test_avisa_si_ya_se_importaron_ventas_ese_dia(self):
        self.entra(100)
        self.sale(1)  # registrada à mão: não conta
        self.assertEqual(self.manda(self.ventas(["ACE", 6, 1990], ["NUE", 1, 10]), "ventas", importar=True)["otras_del_dia"], [])
        self.producto("NUE", "Nuevo")
        r = self.manda(self.ventas(["ACE", 6, 1990], ["NUE", 2, 10]), "ventas")
        self.assertEqual(([d["numero"] for d in r["otras_del_dia"]], r["ya_importados"]), ([2], 0))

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
        r = self.manda(self.client.get("/api/planilla/comparar.xlsx").content, "comparar")
        self.assertEqual(r["grupos"]["distintos"]["total"], 1)

    def test_comparar_dice_que_cuadra_y_no_graba(self):
        cinta, cloro, clavo = self.producto("CIN", "Cinta"), self.producto("CLO", "Cloro"), self.producto("CLA", "Clavo", unidad="KG")
        self.entra(30)
        self.entra(5, p=cinta)
        self.entra(2, p=cloro)
        self.entra(1.5, p=clavo)
        self.entra(9, p=self.producto("LOC", "Solo en el local"), bodega=self.local.pk)
        Codigo.objects.create(empresa=self.e, producto=self.p, codigo="CAJA", factor=12)
        a = self.xlsx(["Código", "Cantidad", "Nombre"], ["ACE", 6, ""], ["CAJA", 2, ""], ["cin", 7, ""], ["CLA", "1,5", ""],
                      ["NADA", 3, "Martillo"], ["LOC", None, ""], ["CLO", "tres", ""], [None, 4, "Sin código"])
        antes = (Registro.objects.count(), Movimiento.objects.count(), Producto.objects.count())
        r = self.manda(a, "comparar", importar=True)
        g = r["grupos"]
        self.assertEqual({k: x["total"] for k, x in g.items()}, {"cuadran": 3, "distintos": 1, "solo_planilla": 1, "solo_app": 1})
        self.assertEqual(g["distintos"]["filas"], [{"id": cinta.pk, "nombre": "Cinta", "codigo": "CIN", "planilla": 7, "app": 5}])
        self.assertEqual(g["solo_planilla"]["filas"], [{"id": None, "nombre": "Martillo", "codigo": "NADA", "planilla": 3, "app": None}])
        self.assertEqual([x["codigo"] for x in g["solo_app"]["filas"]], ["CLO"])  # a sua linha não se entende
        self.assertEqual([(x["fila"], x["texto"]) for x in r["problemas"]], [(8, "«tres» no es un número"), (9, "falta el código")])
        self.assertEqual(antes, (Registro.objects.count(), Movimiento.objects.count(), Producto.objects.count()))

    def test_comparar_se_baja_en_excel(self):
        self.entra(5)
        a = SimpleUploadedFile("a.csv", "Código;Cantidad\nACE;7\n=1+1;1".encode())
        r = self.c.post("/api/importar", {"archivo": a, "datos": json.dumps({"tipo": "comparar", "bodega": self.central.pk, "bajar": True})})
        filas = list(openpyxl.load_workbook(io.BytesIO(r.content)).active.values)
        self.assertEqual(filas, [("Resultado", "Producto", "Código", "Planilla", "App", "Diferencia"), ("No cuadra", "Aceite 1 L", "ACE", 7, 5, -2),
                                 ("Solo en la planilla", None, "=1+1", 1, None, -1)])

    def test_comparar_es_de_la_propia_bodega_y_del_administrador(self):
        a = self.xlsx(["Código", "Cantidad"], ["ACE", 1])
        self.manda(a, "comparar", quien=self.luis, espera=403)
        otra = Bodega.objects.create(empresa=Empresa.objects.create(nombre="Otra"), nombre="Ajena")
        self.manda(a, "comparar", espera=404, bodega=otra.pk)
        self.assertEqual(self.post(self.c, "llaves", nombre="x", permiso="ENVIAR").status_code, 201)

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
