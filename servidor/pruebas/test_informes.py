"""Os relatórios: as somas batem com o que se registrou, ninguém vê o que não é seu, e nada escrito vira SQL."""
import io
import json
import uuid
from datetime import date, timedelta
from decimal import Decimal
from unittest import mock

import openpyxl
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase, TestCase
from django.utils import timezone

from ..informes import consulta
from ..informes.fuentes import FUENTES
from ..informes.listos import LISTOS, Informe
from ..models import Bodega, Codigo, Contacto, Empresa, Producto, ProductoBodega
from ..stock import motor
from .base import Base

COSTOS = {k for f in FUENTES.values() for k, c in f.columnas.items() if c.costo}


class Informes(Base, TestCase):
    def setUp(self):
        self.preparar()
        self.e.usa_lotes = self.e.usa_pedidos = True
        self.e.save()
        self.pan = self.producto("PAN", "Pan", precio=1000, categoria="Comida")
        self.sur = Contacto.objects.create(empresa=self.e, nombre="Sur", es_proveedor=True)
        ProductoBodega.objects.create(producto=self.pan, bodega=self.central, minimo=50, maximo=80, ubicacion="A-1")
        self.entra(100, 600, contacto=self.sur.pk)
        self.entra(40, 300, self.pan, contacto=self.sur.pk)

    def ver(self, clave, quien=None, espera=200, **datos):
        r = self.cliente(quien or self.admin).get(f"/api/informes/{clave}", datos)
        self.assertEqual(r.status_code, espera, r.content.decode()[:400])
        return r.json()

    def tabla(self, clave, quien=None, **datos):
        """As linhas como dicionários, sem os ids dos enlaces."""
        r = self.ver(clave, quien, **datos)
        nombres = [c["k"] for c in r["columnas"]]
        return [dict(zip(nombres, [x[0] if isinstance(x, list) else x for x in f])) for f in r["filas"]]

    def bajar(self, clave, formato, quien=None, espera=200, **datos):
        r = self.cliente(quien or self.admin).get(f"/api/informes/{clave}.{formato}", datos)
        self.assertEqual(r.status_code, espera, r.content[:400])
        return r

    # ------------------------------------------------ as somas

    def test_cambiar_el_iva_no_toca_lo_ya_vendido(self):
        def vender():
            return self.doc("SALIDA", "VENTA", {"producto": self.p.pk, "cantidad": 10, "precio": 1190})

        def neto(d):
            r = self.cliente(self.admin).get(f"/api/documentos/{d.pk}").json()
            return r["neto"], r["impuesto"]

        vieja = vender()
        pedido = self.doc("SALIDA", "VENTA", {"producto": self.p.pk, "cantidad": 10, "precio": 1190}, pendiente=True,
                          contacto=Contacto.objects.create(empresa=self.e, nombre="Obra", es_cliente=True).pk)
        self.e.iva = 0
        self.e.save()
        nueva = vender()
        motor.entregar(self.admin, pedido.pk, {"lineas": [{"producto": self.p.pk, "hecha": 10}]})
        self.assertEqual([neto(x) for x in (vieja, nueva, pedido)], [(10000, 1900), (11900, 0), (11900, 0)])
        self.assertEqual(self.tabla("ventas_producto")[0]["neto"], 33800)
        # O que volta da venda velha resta com o IVA dela.
        motor.devolver(self.admin, vieja.pk, {"uid": str(uuid.uuid4()), "lineas": [{"producto": self.p.pk, "cantidad": 10}]})
        self.assertEqual(self.tabla("ventas_producto")[0]["neto"], 23800)

    def test_ventas_restan_devoluciones_y_olvidan_lo_anulado(self):
        v1 = self.doc("SALIDA", "VENTA", {"producto": self.p.pk, "cantidad": 10, "precio": 1190}, {"producto": self.pan.pk, "cantidad": 5, "precio": 1000})
        self.doc("SALIDA", "CONSUMO", {"producto": self.p.pk, "cantidad": 3})
        anulada = self.doc("SALIDA", "VENTA", {"producto": self.p.pk, "cantidad": 7, "precio": 1190})
        motor.anular(self.admin, anulada.pk)
        motor.devolver(self.admin, v1.pk, {"uid": str(uuid.uuid4()), "lineas": [{"producto": self.p.pk, "cantidad": 4}]})
        aceite, pan = self.tabla("ventas_producto")
        self.assertEqual((aceite["cantidad"], aceite["total"], aceite["neto"], aceite["costo"], aceite["margen"]), (6, 7140, 6000, 3600, 2400))
        self.assertEqual((aceite["margen_por"], pan["cantidad"], pan["total"]), (40, 5, 5000))
        self.assertEqual(self.ver("ventas_producto")["totales"]["total"], 12140)
        dia, = self.tabla("ventas_periodo")
        self.assertEqual((dia["ventas"], dia["total"], dia["promedio"]), (1, 12140, 12140))
        mes = self.ver("ventas_periodo", cada="month")
        self.assertEqual((mes["columnas"][0]["tipo"], mes["filas"][0][0]), ("mes", timezone.localdate().replace(day=1).isoformat()))

    def test_abc(self):
        for sku, vende in (("A1", 60), ("A2", 25), ("B1", 9), ("C1", 6)):
            p = self.producto(sku, sku, precio=100)
            self.entra(100, 10, p)
            self.doc("SALIDA", "VENTA", {"producto": p.pk, "cantidad": vende, "precio": 100})
        self.assertEqual([(f["sku"], f["clase"], f["acumulado"]) for f in self.tabla("abc")],
                         [("A1", "A", 60), ("A2", "A", 85), ("B1", "B", 94), ("C1", "B", 100)])

    def test_stock_reponer_y_valor(self):
        f, = self.tabla("reponer")
        self.assertEqual((f["producto"], f["disponible"], f["minimo"], f["pedir"]), ("Pan", 40, 50, 40))
        r = self.ver("valor")
        self.assertEqual(r["totales"], {"fisico": 140, "valor": 72000, "valor_venta": 100 * 1990 + 40 * 1000})
        self.assertEqual([x["sku"] for x in self.tabla("valor", orden="fisico")], ["PAN", "ACE"])

    def test_vencimientos_usa_el_aviso_de_la_empresa(self):
        leche = self.producto("LEC", "Leche", controla_lote=True)
        hoy = timezone.localdate()
        for lote, dias in (("L1", 10), ("L2", 40), ("L0", 0)):
            self.entra(5, 100, leche, linea={"lote": lote, "vencimiento": (hoy + timedelta(dias)).isoformat()})
        self.assertEqual([(f["lote"], f["dias"]) for f in self.tabla("vencimientos")], [("L0", 0), ("L1", 10)])
        self.assertEqual(len(self.tabla("vencimientos", vence_en=60)), 3)

    def test_quietos_merma_compras_y_conteo(self):
        self.assertEqual(self.tabla("quietos"), [])
        Producto.objects.filter(pk=self.p.pk).update(creado=timezone.now() - timedelta(100))
        self.assertEqual([f["quieto"] for f in self.tabla("quietos")], [100])
        self.sale(2, motivo="MERMA")
        self.assertEqual([(f["salio"], f["valor_salio"], f["motivo"]) for f in self.tabla("merma")], [(2, 1200, "Merma")])
        c, = self.tabla("compras_proveedor")
        self.assertEqual((c["contacto"], c["documentos"], c["cantidad"], c["valor"]), ("Sur", 2, 140, 72000))

    # ------------------------------------------------ quem vê o quê

    def test_cada_papel_ve_lo_suyo(self):
        listas = {u.rol: {f["clave"] for f in self.cliente(u).get("/api/informes").json()["filas"]} for u in (self.admin, self.luis, self.eva)}
        self.assertEqual(listas["CONSULTA"], {"reponer", "vencimientos"})
        self.assertEqual(listas["ADMIN"], set(LISTOS))
        self.assertEqual(listas["ADMIN"] - listas["BODEGA"], {"valor", "ventas_producto", "ventas_periodo", "abc", "compras_proveedor"})
        for u in (self.luis, self.eva):
            for clave in LISTOS:
                if clave not in listas[u.rol]:
                    self.ver(clave, u, 404)
                    self.bajar(clave, "csv", u, 404)
                    continue
                r = self.ver(clave, u)
                self.assertFalse(COSTOS & {c["k"] for c in [*r["columnas"], *r["todas"]]}, clave)
                self.ver(clave, u, 400, columnas="producto,valor" if clave != "contactos" else "nombre,valor")
        self.assertEqual(self.cliente(self.eva).post("/api/informes", {}, content_type="application/json").status_code, 403)
        self.assertEqual(self.client.get("/api/informes/reponer.csv").status_code, 401)

    def test_pendientes_dice_lo_que_falta(self):
        roble = Contacto.objects.create(empresa=self.e, nombre="Roble", es_cliente=True)
        manana = timezone.localdate() + timedelta(1)
        self.sale(3, pendiente=True, contacto=roble.pk, entrega=str(manana))
        self.entra(7, 600, pendiente=True, contacto=self.sur.pk)
        self.sale(2)
        filas = self.tabla("pendientes")
        self.assertEqual([(f["contacto"], f["pedida"], f["entrega"]) for f in filas], [("Roble", 3, str(manana)), ("Sur", 7, None)])
        self.assertEqual([f["contacto"] for f in self.tabla("pendientes", tipo="ENTRADA")], ["Sur"])
        self.e.usa_pedidos = False
        self.e.save()
        self.ver("pendientes", espera=404)

    def test_dos_empresas_no_se_ven(self):
        otra = Empresa.objects.create(nombre="Otra", usa_lotes=True, usa_pedidos=True)
        Bodega.objects.create(empresa=otra, nombre="Suya")
        ella = self.usuario("eli@y.cl", "ADMIN", otra)
        self.sale(1, pendiente=True, contacto=Contacto.objects.create(empresa=self.e, nombre="Roble", es_cliente=True).pk)
        self.doc("SALIDA", "VENTA", {"producto": self.p.pk, "cantidad": 1, "precio": 1990})
        for clave, i in LISTOS.items():
            self.assertTrue(clave in ("quietos", "vencimientos", "merma", "diferencias") or self.ver(clave)["total"], clave)
            for datos in ({}, {"bodega": self.central.pk} if "bodega" in i.filtros else {}):
                r = self.ver(clave, ella, **datos)
                self.assertEqual((r["total"], r["filas"]), (0, []), clave)
                self.assertNotIn("Sur", json.dumps(r["filtros"]))
        mio = self.guardar(nombre="Mío", de="valor")
        self.ver(mio["clave"], ella, 404)
        self.ver(mio["clave"], self.luis, 404)

    # ------------------------------------------------ nada do que se escreve vira SQL

    def test_todas_las_piezas_se_montan(self):
        """Cada coluna de cada fonte, solta e agrupada, e cada opção de cada filtro."""
        for nombre, f in FUENTES.items():
            de = next(k for k, i in LISTOS.items() if i.fuente == nombre)
            for junta in (True, False):
                i = Informe(nombre, "", "", nombre, tuple(f.columnas), junta=junta, clave=de)
                r = consulta.ejecutar(self.admin, i, {}, 10)
                self.assertEqual(set(r["columnas"]), {k for k, c in f.columnas.items() if junta or not c.solo_junta})
                for k in r["columnas"]:
                    for orden in (k, "-" + k):
                        consulta.ejecutar(self.admin, Informe(nombre, "", "", nombre, (k,), orden=orden, junta=junta, clave=de), {}, 10, "pan")
            for k, x in f.filtros.items():
                valores = x.opciones or {"periodo": consulta.PERIODOS, "numero": ["30"], "categoria": ["Comida"]}.get(x.tipo, ["1"])
                for valor in valores:
                    primera = next(iter(f.columnas))
                    consulta.ejecutar(self.admin, Informe(nombre, "", "", nombre, (primera,), (k,), clave=de), {k: valor}, 10)

    def test_lo_que_no_esta_en_la_lista_no_pasa(self):
        malo = "p.nombre; drop table saldo"
        for datos in ({"columnas": malo}, {"columnas": "producto,nada"}, {"columnas": ""}, {"bodega": "1 or 1=1"}, {"quieto": "99999"}, {"quieto": "-1"}):
            self.ver("quietos", espera=400, **datos)
        for datos in ({"periodo": "x"}, {"periodo": "2026-02-31_2026-03-01"}, {"periodo": "2026-03-02_2026-03-01"}, {"cada": "year"}):
            self.ver("ventas_periodo", espera=400, **datos)
        self.assertEqual(len(self.ver("valor", orden=malo)["filas"]), 2)  # uma ordem que não existe não ordena
        self.assertEqual(self.ver("valor", q="'); drop table saldo; --")["filas"], [])
        self.assertEqual(self.ver("valor", ver="sin")["total"], 2)  # o que é fixo não se muda pelo endereço
        self.ver("nada", espera=404)

    def test_consulta_larga_se_corta(self):
        with mock.patch.object(consulta, "SEGUNDOS", .05), mock.patch.object(
                consulta, "montar", return_value=({}, "select pg_sleep(2), %(limite)s", {})):
            self.assertIn("demasiado", self.ver("valor", espera=422)["error"])

    def test_buscar_y_cortar(self):
        self.assertEqual([f["producto"] for f in self.tabla("valor", q="ACEITÉ")], ["Aceite 1 L"])
        with mock.patch.object(consulta, "EN_PANTALLA", 1):
            r = self.ver("valor")
            self.assertEqual((len(r["filas"]), r["total"], r["totales"]["fisico"]), (1, 2, 140))
        with mock.patch.object(consulta, "EN_ARCHIVO", 1):
            self.assertIn("lleva hasta", self.bajar("valor", "xlsx", espera=422).json()["error"])

    # ------------------------------------------------ os próprios

    def guardar(self, quien=None, espera=201, metodo="post", ruta="/api/informes", **datos):
        r = getattr(self.cliente(quien or self.admin), metodo)(ruta, datos, content_type="application/json")
        self.assertEqual(r.status_code, espera, r.content.decode()[:300])
        return r.json()

    def test_guardar_cambiar_y_borrar(self):
        mio = self.guardar(nombre="Panes", de="valor", columnas=["producto", "fisico"], orden="-fisico", valores={"categoria": "Comida"}, filtros=["bodega"])
        self.assertEqual(mio, {"clave": mio["clave"], "nombre": "Panes", "ayuda": LISTOS["valor"].ayuda, "categoria": "stock", "mio": True})
        r = self.ver(mio["clave"])
        self.assertEqual([f[0][0] for f in r["filas"]], ["Pan"])  # a categoria já não se pergunta, mas continua valendo
        self.assertEqual(([f["k"] for f in r["filtros"]], len(r["columnas"])), (["bodega"], 2))
        self.assertIn("categoria", [f["k"] for f in r["otros_filtros"]])
        self.assertNotIn("ver", [f["k"] for f in r["otros_filtros"]])
        self.guardar(espera=409, nombre="panes", de="valor")
        self.guardar(espera=400, nombre="Otro", de="valor", columnas=["nada"])
        self.guardar(espera=400, nombre="Otro", de="valor", filtros=["ver"])
        self.guardar(espera=400, nombre="Otro", de="quietos", valores={"quieto": "muchos"})
        ruta = f"/api/informes/{mio['clave']}"
        self.guardar(metodo="patch", ruta=ruta, espera=200, nombre="Pan", junta=True, columnas=["categoria", "fisico"], filtros=["categoria"], valores={"categoria": ""})
        self.assertEqual(self.tabla(mio["clave"]), [{"categoria": "Comida", "fisico": 40}, {"categoria": "", "fisico": 100}][::-1])
        self.guardar(metodo="patch", ruta="/api/informes/valor", espera=409, nombre="x")
        self.guardar(metodo="delete", ruta=ruta, espera=404, quien=self.luis)
        self.guardar(metodo="delete", ruta=ruta, espera=200)
        self.ver(mio["clave"], espera=404)

    def test_quien_pierde_permiso_pierde_el_costo(self):
        mio = self.guardar(nombre="Stock", de="quietos", columnas=["producto", "valor"], orden="-valor")
        self.admin.rol = "BODEGA"
        self.admin.save()
        self.assertEqual([c["k"] for c in self.ver(mio["clave"])["columnas"]], ["producto"])

    # ------------------------------------------------ arquivos

    def test_excel_guarda_tipos_y_no_ejecuta_nada(self):
        malo = self.producto("=1+1", "=cmd|' /C calc'!A0", categoria="@SUM(1)")
        self.entra(3, 100, malo)
        Codigo.objects.create(empresa=self.e, producto=malo, codigo="000123")
        s = openpyxl.load_workbook(io.BytesIO(self.bajar("productos", "xlsx").content)).active
        fila = next(f for f in s.iter_rows() if f[2].value == "=1+1")
        self.assertEqual([c.data_type for c in fila[:4]], ["s", "s", "s", "n"])
        self.assertEqual((fila[1].value, fila[3].value), ("000123", 3))
        texto = self.bajar("productos", "csv").content.decode("utf-8-sig")
        self.assertIn("'=cmd|", texto)
        self.assertIn(";000123;'=1+1;3;", texto)
        self.assertNotIn(";=", texto.replace("\r\n", ";"))
        self.assertEqual(self.bajar("productos", "txt").content.decode("utf-8-sig").splitlines()[0].split("\t")[:2], ["Producto", "Código de barra"])
        self.bajar("productos", "exe", espera=400)

    def test_lo_que_se_baja_se_vuelve_a_subir(self):
        Producto.objects.filter(pk=self.p.pk).update(costo=Decimal("600.5"), categoria="Ñandú")
        Codigo.objects.create(empresa=self.e, producto=self.p, codigo="0007")
        for formato in ("xlsx", "csv", "txt"):
            for idioma in ("es", "pt", "en"):
                archivo = self.cliente(self.admin).get(f"/api/informes/productos.{formato}", headers={"X-Idioma": idioma}).content
                r = self.cliente(self.admin).post("/api/importar", {
                    "archivo": SimpleUploadedFile("x." + formato, archivo),
                    "datos": json.dumps({"tipo": "productos", "bodega": self.central.pk, "importar": True})}).json()
                self.assertEqual((r["problemas"], r["correctos"], r["nuevos"], len(r["columnas"])), ([], 2, 0, 11), (formato, idioma))
        self.p.refresh_from_db()
        self.assertEqual((self.p.nombre, self.p.categoria, self.p.codigos.count(), self.saldo()), ("Aceite 1 L", "Ñandú", 1, 100))


class Periodos(SimpleTestCase):
    def test_fechas(self):
        with mock.patch.object(consulta.timezone, "localdate", return_value=date(2026, 3, 5)):
            dice = {k: consulta.fechas_de(k) for k in consulta.PERIODOS}
        self.assertEqual(dice["1"], (date(2026, 3, 5), date(2026, 3, 6)))
        self.assertEqual(dice["7"], (date(2026, 2, 27), date(2026, 3, 6)))
        self.assertEqual(dice["mes_pasado"], (date(2026, 2, 1), date(2026, 3, 1)))
        self.assertEqual(dice["ano_pasado"], (date(2025, 1, 1), date(2026, 1, 1)))
        self.assertEqual(consulta.fechas_de("2026-01-05_2026-01-05"), (date(2026, 1, 5), date(2026, 1, 6)))
