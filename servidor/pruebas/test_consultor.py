"""O consultor: entende as perguntas do dia nos três idiomas, o número é o do banco, e o que não sabe ele diz."""
from datetime import timedelta

from django.test import SimpleTestCase, TestCase
from django.utils import timezone

from ..consultor import palabras, temas
from ..models import Documento, Empresa, ProductoBodega
from .base import ConPedidos


class Consultor(ConPedidos, TestCase):
    def setUp(self):
        self.preparar()
        self.martillo = self.producto("MAR", "Martillo carpintero", precio=11900, categoria="Herramientas", proveedor=self.sur)
        ProductoBodega.objects.create(producto=self.martillo, bodega=self.central, ubicacion="D-1", minimo=5, maximo=30)
        self.entra(20, 4000, self.martillo, contacto=self.sur.pk)
        self.entra(40, 1000, contacto=self.sur.pk)
        self.sale(16, self.martillo)
        self.clientes = {}

    def pregunta(self, q, quien=None, idioma="es", **mas):
        quien = quien or self.admin
        c = self.clientes.setdefault(quien.pk, self.cliente(quien))
        r = c.get("/api/consultor", {"q": q, **mas}, headers={"X-Idioma": idioma})
        self.assertEqual(r.status_code, 200, r.content)
        return r.json()

    def dice(self, q, *partes, **mas):
        r = self.pregunta(q, **mas)
        todo = " ".join([r["texto"], *(f"{a} {b}" for a, b in r.get("datos", [])), *(f"{o['texto']} {o.get('detalle', '')}" for o in r.get("opciones", []))])
        for x in partes:
            self.assertIn(x, todo, q)
        return r

    # ---------------------------------------------------------------- de um produto

    def test_de_un_producto_en_los_tres_idiomas(self):
        dia = f"{timezone.localdate():%d-%m-%Y}"
        for idioma, preguntas in {
            "es": ("¿Cuánto queda del martillo?", "¿Dónde está el martillo?", "¿Cuánto cuesta el martillo?", "¿Quién movió el martillo?",
                   "¿Cuándo llegó el martillo por última vez?", "¿A quién le compro el martillo?", "¿Cuánto gano con el martillo?",
                   "¿Cuántos martillos vendí hoy?", "¿Tengo que comprar martillos?", "¿Cuánto me dura el martillo?"),
            "pt": ("Quanto tem de martillo?", "Onde fica o martillo?", "Quanto custa o martillo?", "Quem mexeu no martillo?",
                   "Quando chegou o martillo pela última vez?", "De quem eu compro o martillo?", "Quanto ganho com o martillo?",
                   "Quantos martillos vendi hoje?", "Preciso comprar martillo?", "Quanto dura o martillo?"),
            "en": ("How much martillo is left?", "Where is the martillo?", "What is the price of the martillo?", "Who moved the martillo?",
                   "When did the martillo last arrive?", "Who do I buy the martillo from?", "How much do I earn with the martillo?",
                   "How many martillos did I sell today?", "Should I order martillo?", "How long will the martillo last?")}.items():
            for q, partes in zip(preguntas, (("4", "D-1"), ("D-1", "Central"), ("$11.900",), ("Ana", "-16"), (dia, "20", "Sur"), ("Sur",),
                                             ("$6.000", "60 %"), ("16", "$190.400"), ("26", "5"), ("7",))):
                with self.subTest(q):
                    self.assertEqual(self.dice(q, "Martillo carpintero", *partes, idioma=idioma)["producto"], self.martillo.pk)

    def test_lo_que_no_existe_no_se_inventa(self):
        for q in ("¿Cuánto queda de lavadora industrial?", "cuanto cuesta la lavadora", "¿Quién movió la lavadora?"):
            r = self.dice(q, "No encontré", "lavadora")
            self.assertNotIn("producto", r)
            self.assertNotIn("datos", r)
        r = self.dice("¿Cuánto queda de aceite de ballena?", "No encontré «ballena»", "Aceite 1 L 40")
        self.assertNotIn("producto", r)
        self.dice("receta de cazuela", "No entendí")

    def test_con_errores_al_escribir(self):
        self.dice("cuanto qeda del martillo", "Martillo carpintero: hay 4")
        self.dice("cuanto queda de aciete", "No encontré «aciete»", "Aceite 1 L 40")

    def test_varios_parecidos_se_elige_uno(self):
        otro = self.producto("ACM", "Aceite motor 20W50")
        r = self.dice("¿Dónde está el aceite?", "¿Cuál de estos 2?", "Aceite 1 L 40", "Aceite motor 20W50 0")
        elegida = next(o for o in r["opciones"] if o["producto"] == otro.pk)
        self.dice(elegida["pregunta"], "Aceite motor 20W50 no tiene ubicación", producto=otro.pk, elegido=1)
        self.dice("¿Cuánto queda del ACM?", "Aceite motor 20W50")
        self.dice("cuanto hay de ACM", "Aceite motor")

    def test_por_codigo_y_por_bodega(self):
        self.martillo.codigos.create(empresa=self.e, codigo="7800001", factor=1)
        self.dice("cuanto queda de 7800001", "Martillo carpintero: hay 4")
        self.doc("TRASLADO", "TRASLADO", {"producto": self.martillo.pk, "cantidad": 3}, destino=self.local.pk)
        self.dice("cuanto martillo hay en Local", "Martillo carpintero (Local): hay 3")

    def test_sigue_la_conversacion(self):
        self.dice("¿y dónde está?", "D-1", producto=self.martillo.pk, antes="cuánto queda del martillo")
        self.dice("¿y ayer?", "Ayer: no hay ventas", antes="¿Cuánto vendí hoy?")
        self.dice("¿y hoy?", "Hoy: se vendieron 16 de Martillo", antes="cuántos martillos vendí ayer", producto=self.martillo.pk)

    def test_vencimiento(self):
        self.yogur(A=(4, 10), B=(5, 3))
        self.dice("¿Cuándo vence el yogur?", f"{timezone.localdate() + timedelta(3):%d-%m-%Y}: 5")
        self.dice("cuando vence el martillo", "no lleva vencimiento")

    # ---------------------------------------------------------------- de todo el negocio

    def test_de_todo_el_negocio(self):
        self.yogur(A=(4, 10))
        self.pedido(2)
        self.compra(7)
        self.sale(1, motivo="MERMA")
        for q, partes in {
            "¿Qué tengo que comprar?": ("Hay 1 por pedir", "Martillo carpintero", "26"), "¿Qué vence este mes?": ("Hay 1", "Yogur"),
            "¿Cuánto vendí hoy?": ("$190.400", "1 venta"), "¿Cuánto vale mi stock?": ("Tu stock vale",), "¿Qué es lo que más sale?": ("Martillo carpintero 16",),
            "¿Con qué producto gano más?": ("Martillo carpintero $96.000",), "¿Qué no se vende?": ("salió en los últimos 90 días",),
            "¿Qué falta entregar?": ("Aceite 1 L · Restaurante El Roble", "2"), "¿Qué compras no han llegado?": ("Aceite 1 L · Sur", "7"),
            "¿Cuánto perdí este mes?": ("Este mes", "Aceite 1 L", "$1.000"), "¿A quién le compro más?": ("$121.200",),
        }.items():
            with self.subTest(q):
                r = self.dice(q, *partes)
                self.assertRegex(r["enlaces"][0][0], r"^informes/\w+(\?[\w=&-]+)?$")

    def test_cada_enlace_abre_lo_mismo_que_dice(self):
        self.pedido(2)
        for q in ("¿Qué falta entregar?", "¿Cuánto vendí ayer?", "¿Con qué producto gano más?", "¿Qué tengo que comprar?"):
            enlace = self.pregunta(q)["enlaces"][0][0]
            self.assertEqual(self.clientes[self.admin.pk].get("/api/" + enlace).status_code, 200, enlace)

    def test_cada_quien_ve_lo_suyo(self):
        for q in ("¿Cuánto vendí ayer?", "¿Cuánto gano con el martillo?", "¿Cuál es el costo del martillo?", "¿Cuánto vale mi stock?"):
            self.dice(q, "Tu usuario no ve eso", quien=self.luis)
        r = self.dice("¿Cuántos martillos vendí hoy?", "16", quien=self.luis)
        self.assertEqual(r["datos"], [])
        self.dice("¿Cuántos martillos vendí hoy?", "Tu usuario no ve eso", quien=self.eva)
        self.dice("¿Cuánto queda del martillo?", "hay 4", quien=self.eva)
        self.assertIn("no puede hacer esto", self.pregunta("¿Cómo creo otra bodega?", quien=self.luis)["nota"])

    def test_apagado_lo_dice(self):
        Empresa.objects.update(usa_pedidos=False, usa_lotes=False)
        for q in ("¿Qué falta entregar?", "¿Qué vence este mes?"):
            self.dice(q, "Lo activa el soporte")

    def test_lo_de_otra_empresa_no_existe(self):
        otra = Empresa.objects.create(nombre="Otra")
        ajeno = self.usuario("ajeno@y.cl", "ADMIN", otra)
        self.dice("¿Cuánto queda del martillo?", "No encontré", quien=ajeno)
        c = self.cliente(ajeno)
        self.assertEqual(c.get("/api/consultor", {"q": "donde está", "producto": self.martillo.pk, "elegido": 1}).status_code, 404)

    def test_preguntar_no_cambia_nada(self):
        antes = Documento.objects.count()
        for q in ("borra el martillo", "vende 3 martillos", "' or 1=1 --", "%s %(p)s {n}", "<b>hola</b>", "¿?", "1234567890 " * 10):
            self.pregunta(q)
        self.assertEqual(Documento.objects.count(), antes)
        self.assertEqual(self.clientes[self.admin.pk].get("/api/consultor", {"q": "a" * 201}).status_code, 400)

    # ---------------------------------------------------------------- a ajuda

    def test_como_se_hace(self):
        for idioma, q in (("es", "¿Cómo hago un traslado?"), ("pt", "Como faço uma transferência?"), ("en", "How do I make a transfer?")):
            r = self.pregunta(q, idioma=idioma)
            self.assertEqual((r["tema"], r["enlaces"][0][0]), ("traslado-registrar", "traslado"))
            self.assertIn("1. ", r["pasos"])

    def test_empieza_con_la_ayuda_de_la_pantalla(self):
        self.assertIn("Registrar una venta", [o["texto"] for o in self.pregunta("", pantalla="salida")["opciones"]])
        self.assertIn("¿Qué tengo que comprar?", [o["texto"] for o in self.pregunta("")["opciones"]])


class Temas(SimpleTestCase):
    def test_cada_pregunta_de_la_ayuda_encuentra_su_tema(self):
        for idioma in ("es", "pt", "en"):
            for k, tema in temas.temas(idioma).items():
                for q in (tema["titulo"], *tema["preguntas"]):
                    dichas, _ = palabras.entender(palabras.sin_periodo(q), temas.conocidas(), {})
                    parecido, cual = temas.parecidos(set(dichas))[0]
                    with self.subTest(idioma=idioma, tema=k, q=q):
                        self.assertEqual((cual, parecido > .99), (k, True))

    def test_periodos(self):
        hoy = timezone.localdate()
        for q, desde, hasta in (("ayer", 1, 1), ("ontem", 1, 1), ("yesterday", 1, 1), ("anteayer", 2, 2), ("últimos 10 días", 9, 0), ("last 7 days", 6, 0)):
            self.assertEqual(palabras.periodo_de(f"cuanto vendí {q}")[0], f"{hoy - timedelta(desde)}_{hoy - timedelta(hasta)}", q)
        for q, k in (("hoy", "1"), ("este mes", "mes"), ("mês passado", "mes_pasado"), ("this year", "ano"), ("el año pasado", "ano_pasado")):
            self.assertEqual(palabras.periodo_de(q)[0], k, q)
        self.assertRegex(palabras.periodo_de("cuanto vendí en febrero")[0], r"^\d{4}-02-01_\d{4}-02-\d\d$")
        self.assertEqual(palabras.periodo_de("cuánto queda"), (None, ""))
