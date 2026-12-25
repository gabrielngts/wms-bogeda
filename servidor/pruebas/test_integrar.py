"""Outro sistema: entra só com chave, lê e envia pelo mesmo caminho das telas, e não repete o que já gravou."""
import csv
import io
import uuid
from datetime import timedelta

import openpyxl
from django.test import Client, TestCase, TransactionTestCase
from django.utils import timezone

from ..importar import compras
from ..importar.archivo import adivinar
from ..importar.tipos import pasar
from ..integrar import llaves
from ..models import Bodega, Contacto, Documento, Empresa, Envio, Intento, Llave, Producto, Registro
from ..nucleo.planilla import xlsx
from ..nucleo.validar import Aviso
from ..stock import motor
from .base import Base


class ConLlave(Base):
    def setUp(self):
        self.preparar()
        self.c = self.cliente(self.admin)
        self.entra(50, 600)

    def llave(self, permiso="LEER", quien=None, espera=201, **datos):
        r = self.post(self.cliente(quien) if quien else self.c, "llaves", nombre="Caja", permiso=permiso, **datos)
        self.assertEqual(r.status_code, espera, r.content)
        return r.json().get("llave")

    def lee(self, llave, ruta="", espera=200, **datos):
        r = self.client.get("/api/v1/" + ruta, datos, headers={"Authorization": f"Bearer {llave}"} if llave else {})
        self.assertEqual(r.status_code, espera, r.content.decode()[:500])
        return r.json()

    def envia(self, llave, tipo, *filas, espera=201, uid=None, **datos):
        r = self.client.post("/api/v1/" + tipo, {"uid": str(uid or uuid.uuid4()), "filas": list(filas), **datos},
                             "application/json", headers={"Authorization": f"Bearer {llave}"})
        self.assertEqual(r.status_code, espera, r.content.decode()[:500])
        return r.json()


class Integrar(ConLlave, TestCase):
    # ------------------------------------------------ a chave

    def test_la_llave_se_ve_una_vez_y_no_se_guarda(self):
        k = self.llave()
        x = Llave.objects.get()
        self.assertTrue(k.startswith(x.prefijo) and len(k) == 40)
        self.assertNotIn(k, str(vars(x)))
        self.assertNotIn(k, self.c.get("/api/llaves").content.decode())
        self.assertNotIn(k, str(list(Registro.objects.values())))

    def test_solo_el_administrador(self):
        for u in (self.luis, self.eva):
            self.llave(quien=u, espera=403)
            self.assertEqual(self.cliente(u).get("/api/llaves").status_code, 403)
        otra = Empresa.objects.create(nombre="Otra")
        ajeno = self.usuario("z@z.cl", "ADMIN", otra)
        self.llave()
        self.assertEqual(self.cliente(ajeno).get("/api/llaves").json()["filas"], [])
        self.assertEqual(self.cliente(ajeno).delete(f"/api/llaves/{Llave.objects.get().pk}").status_code, 404)

    def test_sin_llave_no_se_entra(self):
        self.assertEqual(self.lee("", espera=401)["codigo"], "llave")
        self.lee("bdg_inventada", espera=401)
        # A sessão de quem está no navegador não vale aqui.
        self.assertEqual(self.c.get("/api/v1/productos").status_code, 401)
        # E a chave não vale no resto do app.
        k = self.llave("ENVIAR")
        for ruta in ("productos", "usuarios", "llaves", "informes"):
            self.assertEqual(self.client.get("/api/" + ruta, headers={"Authorization": f"Bearer {k}"}).status_code, 401)

    def test_la_que_ya_no_vale(self):
        k = self.llave()
        x = Llave.objects.get()
        self.lee(k)
        Llave.objects.update(vence=timezone.localdate() - timedelta(1))
        self.assertIn("venció", self.lee(k, espera=401)["error"])
        Llave.objects.update(vence=timezone.localdate())
        self.lee(k)
        self.admin.rol = "BODEGA"
        self.admin.save()
        self.lee(k, espera=401)
        self.admin.rol, self.admin.activo = "ADMIN", False
        self.admin.save()
        self.lee(k, espera=401)
        self.admin.activo = True
        self.admin.save()
        self.lee(k)
        self.assertEqual(self.c.delete(f"/api/llaves/{x.pk}").status_code, 200)
        self.assertIn("revocó", self.lee(k, espera=401)["error"])
        self.assertEqual(self.c.get("/api/llaves").json()["filas"][0]["estado"], "revocada")

    def test_cada_permiso_lo_suyo(self):
        leer, enlace = self.llave(), self.llave("ENLACE", informe="reponer", pedido={})
        self.envia(leer, "ventas", {"codigo": "ACE", "cantidad": 1}, espera=403)
        self.lee(enlace, espera=403)
        self.lee(enlace, "productos", espera=403)
        self.lee(None, f"enlace/{leer}.csv", espera=403)
        self.llave("TODO", espera=400)

    def test_quien_prueba_llaves_espera(self):
        k = self.llave()
        for _ in range(llaves.MALAS):
            Intento.objects.create(llave=llaves.resumen("llave 127.0.0.1"))
        self.lee("bdg_otra", espera=429)
        # Quem tem a chave certa, ou usa o app no mesmo lugar, entra igual.
        self.lee(k)
        self.assertEqual(self.c.get("/api/productos").status_code, 200)

    def test_no_mas_de_tantos_por_minuto(self):
        k = self.llave()
        self.lee(k)
        Llave.objects.update(van=llaves.POR_MINUTO["LEER"])
        self.assertEqual(self.lee(k, espera=429)["codigo"], "rapido")
        Llave.objects.update(minuto=timezone.now() - timedelta(minutes=2))
        self.lee(k)
        self.assertEqual(Llave.objects.get().van, 1)

    # ------------------------------------------------ ler

    def test_la_guia_dice_lo_que_hay(self):
        g = self.lee(self.llave())
        self.assertEqual(set(g["leer"]["fuentes"]), {"stock", "lotes", "movimientos", "ventas", "documentos", "productos", "contactos"})
        self.assertEqual(set(g["enviar"]["tipos"]), {"productos", "contactos", "compras", "ventas"})
        self.assertTrue(g["enviar"]["tipos"]["ventas"]["campos"]["codigo"]["obligatorio"])
        self.assertEqual([b["nombre"] for b in g["bodegas"]], ["Central", "Local"])
        # Quem copia o exemplo do guia não recebe um erro de forma.
        k = self.llave("ENVIAR")
        for tipo, x in g["enviar"]["tipos"].items():
            self.assertIn("problemas", self.envia(k, tipo, x["ejemplo"], probar=True, espera=200), tipo)

    def test_paginas_sin_repetir_ni_saltar(self):
        Producto.objects.bulk_create(Producto(empresa=self.e, sku=f"S{i}", nombre="Igual") for i in range(1100))
        k, vistos, pagina = self.llave(), [], 0
        while True:
            r = self.lee(k, "productos", pagina=pagina, columnas="producto,sku", orden="producto")
            vistos += [f["sku"] for f in r["filas"]]
            if not r["hay_mas"]:
                break
            pagina += 1
        self.assertEqual((r["total"], len(vistos), len(set(vistos))), (1101, 1101, 1101))
        self.assertEqual(self.lee(k, "productos", pagina=9)["filas"], [])

    def test_datos_para_maquinas(self):
        self.sale(3)
        f = self.lee(self.llave(), "movimientos", motivo="VENTA")["filas"][0]
        doc = Documento.objects.get(motivo="VENTA")
        self.assertEqual((f["motivo"], f["documento"], f["documento_id"], f["producto_id"], f["cantidad"], f["costo"]),
                         ("VENTA", f"SALIDA {doc.numero}", doc.pk, self.p.pk, -3, 600))

    def test_filtro_mal_escrito_avisa(self):
        k = self.llave()
        self.assertIn("bodegas", self.lee(k, "stock", espera=400, bodegas=1)["error"])
        self.lee(k, "stock", espera=400, columnas="clave")
        self.lee(k, "stock", espera=400, bodega="1 or 1=1")
        self.lee(k, "usuarios", espera=404)
        # Ordenar pelo que não se pede não ordena nada: avisa em vez de calar.
        self.lee(k, "productos", espera=400, orden="nada")
        self.lee(k, "productos", espera=400, orden="-precio", columnas="producto")
        self.lee(k, "productos", orden="-precio", columnas="producto,precio")

    def test_otra_empresa_no_se_ve(self):
        otra = Empresa.objects.create(nombre="Otra")
        ajeno = self.usuario("z@z.cl", "ADMIN", otra)
        b = Bodega.objects.create(empresa=otra, nombre="Suya")
        k = self.llave("ENVIAR", quien=ajeno)
        for fuente in self.lee(k)["leer"]["fuentes"]:
            self.assertEqual(self.lee(k, fuente)["filas"], [], fuente)
        self.envia(k, "ventas", {"codigo": "ACE", "cantidad": 1}, espera=422)
        self.envia(k, "ventas", {"codigo": "ACE", "cantidad": 1}, espera=404, bodega=self.central.pk)
        self.envia(self.llave("ENVIAR"), "ventas", {"codigo": "ACE", "cantidad": 1}, espera=404, bodega=b.pk)

    # ------------------------------------------------ enviar

    def test_el_mismo_uid_graba_una_vez(self):
        k, uid = self.llave("ENVIAR"), uuid.uuid4()
        a = self.envia(k, "ventas", {"codigo": "ACE", "cantidad": 2, "precio": 1990}, uid=uid)
        b = self.envia(k, "ventas", {"codigo": "ACE", "cantidad": 2, "precio": 1990}, uid=uid, espera=200)
        self.assertEqual((b.pop("repetido"), b), (True, a))
        self.assertEqual(self.saldo(), 48)
        self.assertEqual(self.envia(k, "ventas", {"codigo": "ACE", "cantidad": 3}, uid=uid, espera=409)["codigo"], "uid")
        # Outra venda igual, com outro uid, é outra venda.
        self.envia(k, "ventas", {"codigo": "ACE", "cantidad": 2, "precio": 1990})
        self.assertEqual(self.saldo(), 46)
        d = Documento.objects.filter(motivo="VENTA").first()
        self.assertEqual((d.creado_por, d.nota), (self.admin, "Enviado por Caja"))
        self.assertEqual(Envio.objects.count(), 2)

    def test_todo_o_nada(self):
        k, uid = self.llave("ENVIAR"), uuid.uuid4()
        filas = {"codigo": "ACE", "cantidad": 1}, {"codigo": "NADA", "cantidad": 1}
        r = self.envia(k, "ventas", *filas, espera=422, uid=uid)
        self.assertEqual((r["problemas"][0]["fila"], self.saldo(), Envio.objects.count()), (2, 50, 0))
        r = self.envia(k, "ventas", *filas, uid=uid, parcial=True)
        self.assertEqual((r["correctos"], r["total_problemas"], self.saldo()), (1, 1, 49))

    def test_probar_no_graba(self):
        r = self.envia(self.llave("ENVIAR"), "ventas", {"codigo": "ACE", "cantidad": 1}, probar=True, espera=200)
        self.assertEqual((r["hecho"], r["correctos"], self.saldo(), Envio.objects.count()), (False, 1, 50, 0))

    def test_lo_mal_armado(self):
        k = self.llave("ENVIAR")
        bien = {"codigo": "ACE", "cantidad": 1}
        self.envia(k, "ventas", {**bien, "codgo": 1}, espera=400)
        self.envia(k, "ventas", {**bien, "precio": [1]}, espera=400)
        self.envia(k, "ventas", espera=400)
        self.envia(k, "ventas", *[bien] * 5001, espera=400)
        self.envia(k, "ventas", bien, uid="x", espera=400)
        self.envia(k, "stock", bien, espera=404)
        r = self.client.post("/api/v1/ventas", "{", "application/json", headers={"Authorization": f"Bearer {k}"})
        self.assertEqual(r.status_code, 400)
        r = self.client.post("/api/v1/ventas", "x" * 3_000_000, "application/json", headers={"Authorization": f"Bearer {k}"})
        self.assertEqual(r.status_code, 413)
        self.assertEqual(self.saldo(), 50)

    def test_los_cuatro_tipos(self):
        k = self.llave("ENVIAR")
        self.envia(k, "productos", {"nombre": "Clavo 2''", "sku": "CLA", "precio": 100, "stock": 40, "costo": 50})
        self.envia(k, "contactos", {"nombre": "Sur", "es_proveedor": True}, {"nombre": "Roble", "es_cliente": True})
        self.envia(k, "compras", {"codigo": "CLA", "cantidad": 10, "costo": 55.5, "proveedor": "Sur", "externo": "77"})
        self.envia(k, "ventas", {"codigo": "CLA", "cantidad": 5})
        self.assertEqual(self.saldo(Producto.objects.get(sku="CLA")), 45)
        # A mesma fatura com outro uid não entra duas vezes.
        r = self.envia(k, "compras", {"codigo": "CLA", "cantidad": 10, "costo": 55.5, "proveedor": "Sur", "externo": "77"}, espera=409)
        self.assertEqual((r["codigo"], len(r["documentos_previos"]), self.saldo(Producto.objects.get(sku="CLA"))), ("repetida", 1, 45))

    def test_factura_repetida_avisa(self):
        k = self.llave("ENVIAR")
        una, dos = ({"codigo": "ACE", "cantidad": 10, "costo": 600, "externo": n} for n in "12")
        self.envia(k, "compras", una)
        # Sem fornecedor também se reconhece. E a que é nova não entra calada ao lado da repetida.
        r = self.envia(k, "compras", una, dos, espera=409)
        self.assertEqual((r["codigo"], self.saldo()), ("repetida", 60))
        self.assertEqual(self.envia(k, "compras", una, dos, espera=200, probar=True)["ya_importados"], 1)
        r = self.envia(k, "compras", una, dos, parcial=True)
        self.assertEqual((r["compras"], r["ya_importados"], self.saldo()), (1, 1, 70))
        self.envia(k, "compras", una, confirmar=True)
        self.assertEqual(self.saldo(), 80)

    def test_numero_entre_comillas_no_se_adivina(self):
        k = self.llave("ENVIAR")
        # «1.500» num arquivo é mil e quinhentos; quem o manda num JSON pode querer dizer um e meio.
        r = self.envia(k, "ventas", {"codigo": "ACE", "cantidad": 1}, {"codigo": "ACE", "cantidad": "1.500"}, espera=400)
        self.assertEqual((r["error"], self.saldo()), ("Fila 2: «cantidad» va como número, sin comillas.", 50))
        self.envia(k, "ventas", {"codigo": "ACE", "cantidad": 1, "precio": ""})

    def test_parametro_mal_escrito_avisa(self):
        k, bien = self.llave("ENVIAR"), {"codigo": "ACE", "cantidad": 1}
        for malo in ({"provar": True}, {"probar": "true"}, {"parcial": 1}, {"bodega_id": 1}, {"otra": str(uuid.uuid4())}, {"nota": "x"}):
            self.envia(k, "ventas", bien, espera=400, **malo)
        self.envia(k, "ventas", bien, espera=404, bodega=0)
        self.assertEqual(self.saldo(), 50)

    def test_nada_tumba_el_servidor(self):
        k = {"Authorization": f"Bearer {self.llave('ENVIAR')}"}
        uid = str(uuid.uuid4())
        fila = '{"uid": "' + uid + '", "filas": [{"codigo": "ACE", "cantidad": %s}]}'
        raros = '1, "precio": "a\\u0000"', "1e999999", "NaN", "-1e400", '1}, {"codigo": "a\\u0000b"'
        for crudo in ("[" * 200_000, '{"a":' * 200_000, *(fila % x for x in raros)):
            r = self.client.post("/api/v1/ventas", crudo, "application/json", headers=k)
            self.assertIn(r.status_code, (400, 422), crudo[:80])
        r = self.client.post("/api/v1/ventas", {"datos": fila % 1, "archivo": io.BytesIO(b"x")}, headers=k)
        self.assertEqual((r.status_code, self.saldo()), (400, 50))

    def test_cantidad_que_se_vuelve_cero(self):
        kilo = self.producto("ARR", "Arroz", unidad="KG")
        k = self.llave("ENVIAR")
        for tipo in ("ventas", "compras"):
            r = self.envia(k, tipo, {"codigo": "ARR", "cantidad": 0.0001}, espera=422)
            self.assertEqual(r["problemas"][0]["texto"], "cantidad vacía")
        self.assertEqual(self.saldo(kilo), 0)

    def test_el_total_es_el_de_la_caja(self):
        """O mesmo produto a dois preços vira uma linha com o preço médio. A soma não pode mudar."""
        r = self.envia(self.llave("ENVIAR"), "ventas", {"codigo": "ACE", "cantidad": 20, "precio": 1990}, {"codigo": "ACE", "cantidad": 10, "precio": 1890})
        d = self.c.get(f"/api/documentos/{r['documentos'][0]['id']}").json()
        self.assertEqual((r["total"], d["total"]), (58700, 58700))
        self.assertEqual(self.lee(self.llave(), "ventas")["filas"][0]["total"], 58700)

    def test_pagina_que_no_existe_dice_el_total(self):
        r = self.lee(self.llave(), "productos", pagina=9)
        self.assertEqual((r["filas"], r["hay_mas"], r["total"]), ([], False, 1))

    def test_idioma_en_la_direccion(self):
        self.assertEqual(self.lee(self.llave(), "productos", idioma="pt", nada="1", espera=400)["error"],
                         "Não existe o filtro «nada». Veja o guia em /api/v1/")

    # ------------------------------------------------ enlace vivo

    def baja(self, llave, formato, espera=200):
        r = self.client.get(f"/api/v1/enlace/{llave}.{formato}")
        self.assertEqual(r.status_code, espera, r.content[:300])
        return r.content

    def test_enlace_se_actualiza_solo(self):
        k = self.llave("ENLACE", informe="movimientos", pedido={"motivo": "VENTA", "columnas": "fecha,producto,cantidad,costo", "nada": "x"})
        leer = lambda: list(csv.reader(io.StringIO(self.baja(k, "csv").decode())))  # noqa: E731
        self.assertEqual(len(leer()), 1)
        self.sale(2)
        self.p.nombre = "=1+1"
        self.p.save()
        titulos, fila = leer()
        # Para outro programa: vírgula entre colunas, ponto decimal, data ISO, e nada que se execute.
        self.assertRegex(fila[0], r"^\d{4}-\d\d-\d\d \d\d:\d\d$")
        self.assertEqual(fila[1:], ["'=1+1", "-2", "600"])
        s = openpyxl.load_workbook(io.BytesIO(self.baja(k, "xlsx"))).active
        self.assertEqual((s["B2"].value, s["B2"].data_type, s["C2"].value), ("=1+1", "s", -2))
        self.baja(k, "exe", 400)

    def test_un_caracter_de_control_no_rompe_el_excel(self):
        s = openpyxl.load_workbook(io.BytesIO(xlsx("H", ["a"], ["texto"], [["x\x0by"]]))).active
        self.assertEqual(s["A2"].value, "xy")

    def test_enlace_a_lo_que_no_existe(self):
        self.llave("ENLACE", informe="movimientos", pedido={"bodega": self.central.pk}, espera=400)
        self.llave("ENLACE", informe="nada", pedido={}, espera=404)
        self.llave("ENLACE", informe="movimientos", pedido={"columnas": "clave"}, espera=400)
        self.llave("ENLACE", informe="movimientos", pedido={"periodo": "ayer"}, espera=400)
        g = self.post(self.c, "informes", de="movimientos", nombre="Mío", columnas=["fecha"]).json()["clave"]
        k = self.llave("ENLACE", informe=g, pedido={})
        self.baja(k, "csv")
        self.c.delete("/api/informes/" + g)
        self.baja(k, "csv", 404)

    def test_tope_de_llaves(self):
        k = self.llave()
        x = Llave.objects.get()
        Llave.objects.bulk_create(Llave(empresa=self.e, usuario=self.admin, nombre="n", prefijo="bdg_", resumen=str(i), permiso="LEER") for i in range(29))
        self.llave(espera=409)
        llaves.revocar(self.admin, x.pk)
        self.llave()
        self.lee(k, espera=401)


class Juntos(ConLlave, TransactionTestCase):
    """Outro sistema que repete o pedido antes de a resposta chegar."""

    def test_el_mismo_uid_a_la_vez(self):
        k, uid = self.llave("ENVIAR"), str(uuid.uuid4())
        self.juntos(*[lambda: self.manda(k, "ventas", {"codigo": "ACE", "cantidad": 2}, uid)] * 4)
        self.assertEqual((self.saldo(), Envio.objects.count()), (48, 1))

    def test_la_misma_factura_a_la_vez(self):
        k = self.llave("ENVIAR")
        r = self.juntos(*[lambda: self.manda(k, "compras", {"codigo": "ACE", "cantidad": 5, "proveedor": "Sur", "externo": "9"}, str(uuid.uuid4()))] * 4)
        self.assertEqual((sorted(r), self.saldo(), Contacto.objects.count()), ([201, 409, 409, 409], 55, 1))

    def test_el_mismo_contacto_y_el_tope_de_llaves_a_la_vez(self):
        Llave.objects.bulk_create(Llave(empresa=self.e, usuario=self.admin, nombre="n", prefijo="bdg_", resumen=str(i), permiso="LEER") for i in range(29))
        crear = lambda url, **d: lambda: self.post(self.cliente(self.admin), url, **d).status_code  # noqa: E731
        self.assertEqual(sorted(self.juntos(*[crear("contactos", nombre="Sur", es_proveedor=True)] * 4)), [201, 409, 409, 409])
        self.assertEqual(sorted(self.juntos(*[crear("llaves", nombre="x", permiso="LEER")] * 4)), [201, 409, 409, 409])

    def manda(self, llave, tipo, fila, uid):
        return Client().post("/api/v1/" + tipo, {"uid": uid, "filas": [fila]}, "application/json",
                             headers={"Authorization": f"Bearer {llave}"}).status_code


class Planillas(Base):

    def setUp(self):
        self.preparar()

    def pasa(self, tipo, *filas, grabar=True, **datos):
        return pasar(self.admin, tipo, self.central, list(enumerate(filas, 2)), datos, grabar)


class Contactos(Planillas, TestCase):
    def test_reconoce_por_rut_y_por_nombre(self):
        sur = Contacto.objects.create(empresa=self.e, nombre="Sur", rut="76543210-3", es_proveedor=True, telefono="1")
        roble = Contacto.objects.create(empresa=self.e, nombre="Roble", es_cliente=True)
        r = self.pasa("contactos", {"nombre": "Distribuidora Sur", "rut": "76.543.210-3", "telefono": None, "comuna": "Ñuñoa"},
                      {"nombre": "ROBLE", "email": "a@b.cl", "es_proveedor": "sí"}, {"nombre": "Nuevo"}, {"nombre": "nuevo"},
                      {"nombre": "Malo", "rut": "1-1"}, {"rut": "11111111-1"}, papel="cliente")
        self.assertEqual((r["nuevos"], r["actualizados"], [p["fila"] for p in r["problemas"]]), (1, 2, [5, 6, 7]))
        sur.refresh_from_db()
        roble.refresh_from_db()
        self.assertEqual((sur.nombre, sur.telefono, sur.comuna, sur.es_proveedor), ("Distribuidora Sur", "1", "Ñuñoa", True))
        self.assertEqual((roble.nombre, roble.email, roble.es_proveedor, roble.es_cliente), ("ROBLE", "a@b.cl", True, True))
        self.assertTrue(Contacto.objects.get(nombre="Nuevo").es_cliente)

    def test_sin_papel_no_entra(self):
        r = self.pasa("contactos", {"nombre": "Nadie"})
        self.assertEqual((r["hecho"], r["problemas"][0]["texto"]), (False, "no dice si es proveedor o cliente"))
        self.assertEqual(Contacto.objects.count(), 0)


class Compras(Planillas, TestCase):
    def test_una_entrada_por_factura(self):
        fila = {"codigo": "ACE", "cantidad": 10, "costo": 100, "proveedor": "Nueva Ltda", "externo": "1"}
        filas = fila, {**fila, "cantidad": 10, "costo": 200}, {**fila, "externo": "2"}, {**fila, "externo": "3", "codigo": "NO"}
        r = self.pasa("compras", *filas, grabar=False)
        self.assertEqual((r["compras"], r["correctos"], r["unidades"], r["total"], r["proveedores_nuevos"]), (2, 3, 30, 4000, ["Nueva Ltda"]))
        self.assertEqual(Contacto.objects.count(), 0)
        r = self.pasa("compras", *filas)
        self.assertEqual((len(r["documentos"]), self.saldo()), (2, 30))
        self.assertAlmostEqual(float(self.costo()), 4000 / 30, 3)
        self.assertEqual(Documento.objects.filter(motivo="COMPRA", contacto__nombre="Nueva Ltda").count(), 2)
        r = self.pasa("compras", *filas)
        self.assertEqual((r["hecho"], r["ya_importados"], self.saldo()), (False, 2, 30))
        # Anulada, pode entrar de novo.
        motor.anular(self.admin, Documento.objects.get(externo="2").pk)
        r = self.pasa("compras", *filas)
        self.assertEqual((r["compras"], r["ya_importados"], self.saldo()), (1, 1, 30))

    def test_la_factura_entra_entera_o_no_entra(self):
        buena, mala = {"codigo": "ACE", "cantidad": 10, "costo": 100, "externo": "1"}, {"codigo": "NUE", "cantidad": 5, "externo": "1"}
        r = self.pasa("compras", buena, mala, {**buena, "externo": "2"})
        self.assertEqual(([p["fila"] for p in r["problemas"]], r["correctos"], self.saldo()), ([2, 3], 1, 10))
        # Corrigido o que faltava, o mesmo arquivo completa só essa fatura.
        nuevo = self.producto("NUE", "Nuevo")
        r = self.pasa("compras", buena, mala, {**buena, "externo": "2"})
        self.assertEqual((r["correctos"], r["ya_importados"], self.saldo(), self.saldo(nuevo)), (2, 1, 20, 5))

    def test_sin_numero_cada_fila_va_por_su_cuenta(self):
        r = self.pasa("compras", {"codigo": "ACE", "cantidad": 5}, {"codigo": "NO", "cantidad": 5}, {"codigo": "ACE", "cantidad": 2})
        self.assertEqual(([p["fila"] for p in r["problemas"]], r["correctos"], self.saldo()), ([3], 2, 7))

    def test_sin_factura_el_mismo_archivo_no_repite(self):
        fila = {"codigo": "ACE", "cantidad": 5, "costo": None}
        self.pasa("compras", fila)
        self.assertEqual(self.pasa("compras", fila)["ya_importados"], 1)
        r = self.pasa("compras", fila, otra=str(uuid.uuid4()))
        self.assertEqual((r["hecho"], self.saldo()), (True, 10))

    def test_titulos_iguales_a_los_campos_de_la_api(self):
        self.assertEqual(adivinar(compras.CAMPOS, list(compras.CAMPOS)), {k: i for i, k in enumerate(compras.CAMPOS)})
        self.assertEqual(adivinar(compras.CAMPOS, ["Quién", "SKU"], {"proveedor": "quien"}), {"proveedor": 0, "codigo": 1})

    def test_tope_de_facturas(self):
        filas = [{"codigo": "ACE", "cantidad": 1, "externo": str(n)} for n in range(101)]
        with self.assertRaisesRegex(Aviso, "demasiadas facturas"):
            self.pasa("compras", *filas)
        self.assertEqual(self.pasa("compras", *filas[1:], grabar=False)["compras"], 100)

    def test_lote_y_fecha(self):
        self.e.usa_lotes = True
        self.e.save()
        y = self.producto("YOG", "Yogur", controla_lote=True)
        hoy = timezone.localdate()
        lotes = ({}, {"vencimiento": f"{hoy + timedelta(9):%d-%m-%Y}"}, {"lote": "B", "vencimiento": "01/01/2020"},
                 {"lote": "C", "vencimiento": hoy + timedelta(20)}, {"lote": "C", "vencimiento": hoy + timedelta(21)})
        r = self.pasa("compras", *({"codigo": "YOG", "cantidad": 5, "costo": 10, "externo": n, **x} for n, x in enumerate(lotes)),
                      fecha=str(hoy - timedelta(3)))
        self.assertEqual([p["fila"] for p in r["problemas"]], [2, 4, 6])
        self.assertEqual(self.saldo(y), 10)
        self.assertEqual(timezone.localdate(Documento.objects.first().fecha), hoy - timedelta(3))
