"""Sessão, permissões, e o que um pedido errado recebe."""
import io
import json
import uuid
from datetime import timedelta
from decimal import Decimal

from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.db import connection, transaction
from django.test import Client, TestCase, override_settings
from django.utils import timezone

from ..importar.productos import refrescar_estadisticas
from ..models import (
    Bodega,
    Codigo,
    Contacto,
    Documento,
    Empresa,
    Intento,
    Producto,
    ProductoBodega,
    Registro,
    Saldo,
    Usuario,
)
from ..nucleo import rut
from ..nucleo.validar import Aviso, bonito
from ..stock import motor
from .base import Base, hace


# Hash rápido só no teste: o verdadeiro é lento de propósito.
@override_settings(PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])
class Api(Base, TestCase):
    def setUp(self):
        self.preparar()
        self.a, self.b, self.c = map(self.cliente, (self.admin, self.luis, self.eva))

    def test_cambiar_el_proveedor_de_un_producto(self):
        sur, norte = (Contacto.objects.create(empresa=self.e, nombre=n, es_proveedor=True) for n in ("Sur", "Norte"))
        for c in (sur, norte):
            r = self.patch(self.a, f"productos/{self.p.pk}", proveedor=c.pk)
            self.assertEqual((r.status_code, r.json()["proveedor"]["nombre"]), (200, c.nombre))
        cambio = Registro.objects.filter(objeto="producto", accion="cambio").order_by("-id").first()
        self.assertEqual((cambio.antes, cambio.despues), ({"proveedor": sur.pk}, {"proveedor": norte.pk}))

    def test_el_total_va_con_la_primera_pagina(self):
        for i in range(52):
            self.producto(f"X{i}", f"Extra {i}")
        self.entra(5)
        r = self.a.get("/api/productos").json()
        self.assertEqual((len(r["filas"]), r["hay_mas"], r["total"]), (50, True, 53))
        self.assertNotIn("total", r["filas"][0])
        self.assertNotIn("total", self.a.get("/api/productos?pagina=1").json())
        self.assertEqual(self.a.get("/api/productos?q=nada").json()["total"], 0)
        self.assertEqual(self.a.get("/api/documentos").json()["total"], 1)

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
                    f"documentos/{d.pk}", f"inicio?bodega={self.central.pk}", f"consultor?q=x&elegido=1&producto={self.p.pk}"):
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
        self.parametros("usa_pedidos = si")  # deixa aberta a tela do suporte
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
            ("patch", "empresa", {"nombre": "x", "rut": "", "giro": "x", "direccion": "x", "comuna": "x"}),
            ("post", "soporte", {"clave": "x"}), ("patch", "parametros", {"texto": "iva = 19", "probar": True}),
            ("patch", "yo", {"pin": "1234", "clave": "x", "clave_nueva": "martillo-97"}),
            ("patch", "yo", {"idioma": "pt", "recuerdo": {"bodega": 1, "tema": "claro", "historial": [["productos/1", "x", "productos", 1]]}}),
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


class Errores(Base, TestCase):
    def setUp(self):
        self.preparar()
        self.a, self.b = self.cliente(self.admin), self.cliente(self.luis)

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
        refrescar_estadisticas()

    def test_anulacion_de_pendiente_no_pregunta(self):
        self.e.usa_pedidos = True
        self.e.save()
        d = self.doc("ENTRADA", "COMPRA", {"producto": self.p.pk, "cantidad": 5}, pendiente=True)
        self.assertEqual(self.post(self.a, f"documentos/{d.pk}/anular").status_code, 200)
        self.assertEqual(self.saldo(), Decimal(0))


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
