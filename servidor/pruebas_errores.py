"""Defeitos que já existiram. Cada teste repete um deles e garante que não volta."""
import json
import uuid
from decimal import Decimal

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase

from . import listas, motor, pruebas, pruebas_uso
from .models import Contacto, Documento, Producto
from .validar import Aviso

hace = pruebas_uso.hace


class Contado(pruebas.Base, TestCase):
    """Uma contagem não pode corrigir duas vezes o mesmo erro."""

    setUp = pruebas_uso.Conteo.setUp
    abrir, cuenta, cierra = pruebas_uso.Conteo.abrir, pruebas_uso.Conteo.cuenta, pruebas_uso.Conteo.cierra
    falla, tolera = pruebas_uso.Conteo.falla, pruebas_uso.Conteo.tolera

    def tearDown(self):
        self.assertEqual(listas.auditoria(), [])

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


class Errores(pruebas.Base, TestCase):
    def setUp(self):
        self.preparar()
        self.a, self.b = self.cliente(self.admin), self.cliente(self.luis)

    def tearDown(self):
        self.assertEqual(listas.auditoria(), [])

    def post(self, c, url, **datos):
        return c.post(f"/api/{url}", datos, "application/json")

    def patch(self, c, url, **datos):
        return c.patch(f"/api/{url}", datos, "application/json")

    def importa(self, texto, grabar=False, **datos):
        archivo = SimpleUploadedFile("p.csv", texto.encode())
        r = self.a.post("/api/importar", {"archivo": archivo, "datos": json.dumps(
            {"tipo": "productos", "bodega": self.central.pk, "importar": grabar, **datos})})
        self.assertEqual(r.status_code, 200, r.content.decode())
        return r.json()

    # ---------------- custo

    def test_costo_desconocido_no_es_cero(self):
        self.entra(100, None)
        self.assertEqual(self.costo(), 0)
        self.entra(20, 1500)
        self.assertEqual(self.costo(), 1500)
        self.entra(30, None, quien=self.luis)  # quem recebe não sabe o custo: não muda
        self.assertEqual(self.costo(), 1500)
        self.entra(150, 0)  # zero escrito: é mercadoria de presente
        self.assertEqual(self.costo(), 750)

    def test_anular_la_unica_compra_vuelve_al_costo_del_excel(self):
        self.importa("SKU;Nombre;Costo\nTOR;Tornillo;500\n", True)
        p = Producto.objects.get(sku="TOR")
        self.assertEqual(p.costo, 500)
        d = self.entra(10, 800, p=p)
        motor.anular(self.admin, d.pk)
        p.refresh_from_db()
        self.assertEqual(p.costo, 500)

    # ---------------- cadastro

    def test_crear_dos_veces_no_duplica(self):
        self.assertEqual(self.post(self.a, "productos", nombre="Martillo").status_code, 201)
        r = self.post(self.a, "productos", nombre="  martillo ")
        self.assertEqual((r.status_code, r.json()["codigo"]), (409, "repetido"))
        self.assertEqual(Producto.objects.filter(nombre__iexact="martillo").count(), 1)
        self.assertEqual(self.post(self.a, "contactos", nombre="Sur", es_cliente=True).status_code, 201)
        self.assertEqual(self.post(self.a, "contactos", nombre="SUR", es_cliente=True).status_code, 409)
        # Editar sem mexer no nome não reclama do próprio nome.
        self.assertEqual(self.patch(self.a, f"productos/{self.p.pk}", nombre="Aceite 1 l").status_code, 200)

    def test_producto_nuevo_con_lo_que_hay(self):
        r = self.post(self.b, "productos", nombre="Martillo", stock=12, costo=3000)
        self.assertEqual(r.status_code, 201)
        p = Producto.objects.get(nombre="Martillo")
        self.assertEqual((self.saldo(p), p.costo), (12, 3000))
        self.assertEqual(Documento.objects.get().motivo, "SALDO_INICIAL")
        self.e.usa_lotes = True
        self.e.save()
        r = self.post(self.a, "productos", nombre="Yogur", stock=5, controla_lote=True)
        self.assertEqual(r.status_code, 400)
        self.assertFalse(Producto.objects.filter(nombre="Yogur").exists())

    def test_codigos_que_un_lector_no_distingue(self):
        otro = self.producto("MAR", "Martillo")
        self.assertEqual(self.patch(self.a, f"productos/{self.p.pk}", codigos=[{"codigo": "076174123456"}]).status_code, 200)
        for codigo in ("0076174123456", "076174123456", "ace"):
            r = self.patch(self.a, f"productos/{otro.pk}", codigos=[{"codigo": codigo}])
            self.assertEqual(r.status_code, 409, codigo)
        self.assertEqual(self.patch(self.a, f"productos/{otro.pk}", sku="0076174123456").status_code, 409)
        r = self.patch(self.a, f"productos/{otro.pk}", codigos=[{"codigo": "012345678905"}, {"codigo": "0012345678905"}])
        self.assertEqual(r.status_code, 400)

    # ---------------- nada escondido

    def test_no_vuelve_stock_a_un_producto_desactivado(self):
        self.entra(3)
        venta = self.sale(3)
        self.assertEqual(self.patch(self.a, f"productos/{self.p.pk}", activo=False).status_code, 200)
        self.assertEqual(self.post(self.a, f"documentos/{venta.pk}/anular").status_code, 409)
        r = self.post(self.a, f"documentos/{venta.pk}/devolver", uid=str(uuid.uuid4()),
                      lineas=[{"producto": self.p.pk, "cantidad": 1}])
        self.assertEqual(r.status_code, 409)
        self.patch(self.a, f"productos/{self.p.pk}", activo=True)
        self.assertEqual(self.post(self.a, f"documentos/{venta.pk}/anular").status_code, 200)

    def test_no_se_desactiva_lo_que_esta_pedido(self):
        self.e.usa_pedidos = True
        self.e.save()
        c = Contacto.objects.create(empresa=self.e, nombre="Roble", es_cliente=True)
        d = self.sale(3, contacto=c.pk, pendiente=True)
        self.assertEqual(self.patch(self.a, f"productos/{self.p.pk}", activo=False).status_code, 409)
        self.assertEqual(self.patch(self.a, f"bodegas/{self.central.pk}", activa=False).status_code, 409)
        self.post(self.a, f"documentos/{d.pk}/anular")
        self.assertEqual(self.patch(self.a, f"productos/{self.p.pk}", activo=False).status_code, 200)

    def test_r37_venta_sin_senal_a_un_cliente_desactivado(self):
        self.entra(5)
        c = Contacto.objects.create(empresa=self.e, nombre="Roble", es_cliente=True, activo=False)
        with self.assertRaises(Aviso):
            self.sale(1, contacto=c.pk)
        d = self.sale(1, contacto=c.pk, sin_senal=True, fecha=hace(5))
        self.assertTrue(d.revisar)

    # ---------------- duas abas

    def test_otra_pestana_con_otro_usuario(self):
        r = self.b.get("/api/productos", headers={"X-Usuario": str(self.admin.pk)})
        self.assertEqual((r.status_code, r.json()["codigo"]), (401, "otro"))
        r = self.b.post("/api/documentos", {}, "application/json", headers={"X-Usuario": str(self.admin.pk)})
        self.assertEqual(r.json()["codigo"], "otro")
        self.assertEqual(self.b.get("/api/productos", headers={"X-Usuario": str(self.luis.pk)}).status_code, 200)

    # ---------------- dinheiro

    def test_medio_peso_sube(self):
        q = self.producto("QUE", "Queso", unidad="KG", precio=1989)
        self.entra(5, p=q)
        d = self.sale(0.5, p=q)
        self.assertEqual(self.a.get(f"/api/documentos/{d.pk}").json()["total"], 995)

    # ---------------- Excel

    def test_precio_con_coma_de_miles(self):
        r = self.importa('Nombre\tPrecio\tCosto\nA\t1,990\t1,100\nB\t$ 12.990\t1.100,5\nC\t1,990.00\t10,5\nD\t1,99\t10\n')
        self.assertEqual([x["precio"] for x in r["muestra"]], [1990, 12990, 1990])
        self.assertEqual([x["costo"] for x in r["muestra"]], [1100, 1100.5, 10.5])
        self.assertEqual([p["fila"] for p in r["problemas"]], [5])

    def test_la_revision_dice_lo_que_despues_no_entra(self):
        self.producto("MAR", "Martillo", activo=False)
        self.producto("CAB", "Cable")
        texto = "SKU;Nombre;Stock;Se mide en\nMAR;Martillo;5;\nCAB;Cable;12,5;MT\nNUE;Nuevo;3;\n"
        r = self.importa(texto)
        self.assertEqual((r["correctos"], [p["fila"] for p in r["problemas"]]), (1, [2, 3]))
        self.assertTrue(self.importa(texto, True)["hecho"])

    def test_dice_que_el_costo_no_se_actualiza(self):
        self.entra(5, 1000)
        r = self.importa("SKU;Nombre;Costo\nACE;Aceite 1 L;1500\n", True)
        self.assertEqual((r["costo_ignorado"], self.costo()), (1, 1000))
        q = self.producto("CLO", "Cloro")  # sem nenhuma compra ainda: o do Excel vale
        self.importa("SKU;Nombre;Costo\nCLO;Cloro;700\n", True)
        q.refresh_from_db()
        self.assertEqual(q.costo, 700)

    def test_excel_con_codigo_de_otro(self):
        self.patch(self.a, f"productos/{self.p.pk}", codigos=[{"codigo": "076174123456"}])
        r = self.importa("Nombre;Código de barra;SKU\nUno;0076174123456;UNO\nDos;ACE;DOS\n")
        # O mesmo código com zero na frente é o mesmo produto. Um código igual ao SKU de outro não entra.
        self.assertEqual((r["actualizados"], [p["fila"] for p in r["problemas"]]), (1, [3]))

    def test_estadisticas_en_una_transaccion(self):
        listas.refrescar_estadisticas()

    def test_anulacion_de_pendiente_no_pregunta(self):
        self.e.usa_pedidos = True
        self.e.save()
        d = self.doc("ENTRADA", "COMPRA", {"producto": self.p.pk, "cantidad": 5}, pendiente=True)
        self.assertEqual(self.post(self.a, f"documentos/{d.pk}/anular").status_code, 200)
        self.assertEqual(self.saldo(), Decimal(0))
