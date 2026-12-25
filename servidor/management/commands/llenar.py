"""Enche uma empresa de prova: de tudo o que se pode criar, cinco ou mais, em 29 dias de trabalho.

Entra pelos mesmos endereços que a tela usa. Então cada linha passou pelas mesmas regras, e isto também prova o app.
"""
import random
import secrets
import time
import uuid
from datetime import timedelta
from itertools import cycle

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.test import Client
from django.utils import timezone

from servidor.models import Producto, Usuario
from servidor.nucleo.rut import digito

BODEGAS = [("Providencia", "Av. Los Leones 1200"), ("Maipú", "Pajaritos 3400"), ("Viña del Mar", "Libertad 850"),
           ("Concepción", "Barros Arana 610"), ("La Serena", "Balmaceda 940")]
USUARIOS = [("Marta", "ADMIN"), ("Pedro", "BODEGA"), ("Camila", "BODEGA"), ("Rosa", "CONSULTA"), ("Diego", "CONSULTA"), ("Jorge", "BODEGA")]
PROVEEDORES = [("Ferretera del Maipo", "Ferretería mayorista"), ("Lácteos Los Tilos", "Alimentos"), ("Pinturas Andina", "Pinturas"),
               ("Eléctrica Central", "Material eléctrico"), ("Química Limpia", "Aseo"), ("Importadora Pacífico", "Herramientas")]
CLIENTES = [("Constructora Los Robles", "Construcción"), ("Café Alameda", "Cafetería"), ("Hotel Plaza Norte", "Hotelería"),
            ("Colegio San Martín", "Educación"), ("Minimarket Doña Inés", "Almacén"), ("Edificio Mirador", "Administración")]
# categoria, corredor, fornecedor: [(nome, unidade, preço com IVA, custo, saída por dia, tem vencimento)]
PRODUCTOS = {
    ("Herramientas", "D", 5): [
        ("Martillo carpintero 16 oz", "UN", 8990, 4700, 1, 0), ("Taladro percutor 650 W", "UN", 44990, 27500, 0, 0),
        ("Destornillador cruz", "UN", 2990, 1350, 1, 0), ("Huincha de medir 5 m", "UN", 4990, 2300, 1, 0),
        ("Alicate universal 8 pulgadas", "UN", 6990, 3400, 1, 0), ("Nivel de aluminio 60 cm", "UN", 9990, 5200, 0, 0)],
    ("Ferretería", "E", 0): [
        ("Clavo corriente 3 pulgadas", "KG", 2490, 1280, 3, 0), ("Alambre negro N° 18", "KG", 2990, 1590, 2, 0),
        ("Yeso a granel", "KG", 690, 310, 5, 0), ("Tornillo volcanita a granel", "KG", 5490, 2900, 1, 0),
        ("Grasa multiuso a granel", "KG", 6490, 3600, 1, 0), ("Cadena galvanizada 5 mm", "MT", 3990, 2100, 2, 0),
        ("Cuerda de nylon 8 mm", "MT", 890, 390, 6, 0)],
    ("Electricidad", "F", 3): [
        ("Cable eléctrico 2,5 mm", "MT", 690, 340, 12, 0), ("Cable paralelo 1,5 mm", "MT", 490, 230, 8, 0),
        ("Canaleta 20 x 10 mm", "MT", 1290, 600, 3, 0), ("Enchufe doble con tierra", "UN", 3490, 1650, 2, 0),
        ("Foco LED exterior 50 W", "UN", 12990, 7100, 1, 0)],
    ("Pinturas", "G", 2): [
        ("Látex blanco 1 galón", "UN", 15990, 9200, 1, 0), ("Esmalte al agua negro 1/4", "UN", 6990, 3800, 1, 0),
        ("Aguarrás a granel", "LT", 2990, 1400, 3, 0), ("Barniz marino a granel", "LT", 8990, 5100, 1, 0),
        ("Diluyente a granel", "LT", 2790, 1300, 2, 0), ("Rodillo chiporro 18 cm", "UN", 3990, 1800, 1, 0)],
    ("Aseo", "H", 4): [
        ("Detergente líquido 3 L", "UN", 7990, 4600, 2, 0), ("Cloro a granel", "LT", 990, 380, 5, 0),
        ("Lavaloza a granel", "LT", 1890, 820, 3, 0), ("Papel higiénico 12 rollos", "UN", 6490, 3900, 3, 0),
        ("Escoba plástica", "UN", 3290, 1500, 1, 0), ("Bolsa de basura 80 x 110", "UN", 1990, 890, 3, 0)],
    ("Lácteos y fiambres", "R", 1): [
        ("Leche entera 1 L", "UN", 1190, 790, 8, 1), ("Yogur frutilla 125 g", "UN", 390, 210, 9, 1),
        ("Queso laminado 250 g", "UN", 3290, 2100, 3, 1), ("Mantequilla 250 g", "UN", 2890, 1850, 2, 1),
        ("Jamón de pavo 200 g", "UN", 2690, 1600, 3, 1)],
}
APAGADOS = ["Linterna a pilas antigua", "Candado de clave 30 mm", "Pintura spray dorada", "Ampolleta halógena 50 W", "Cera líquida roja"]
INFORMES = [("Reponer en Providencia", "reponer", {}), ("Ventas de la semana", "ventas_producto", {"periodo": "7"}),
            ("Vence en 15 días", "vencimientos", {"vence_en": "15"}), ("Merma del mes", "merma", {"periodo": "mes"}),
            ("Ventas por semana", "ventas_periodo", {"cada": "week"})]


class Command(BaseCommand):
    help = "Enche com dados de prova a empresa de uma conta de administrador. Só funciona em desenvolvimento."

    def add_arguments(self, parser):
        parser.add_argument("correo")

    @transaction.atomic
    def handle(self, correo, **_):
        if not settings.DEBUG:
            raise CommandError("Só com DESARROLLO=1: isto não é para a empresa de um cliente.")
        dueno = Usuario.objects.filter(email=correo.lower(), rol="ADMIN", activo=True).first()
        if not dueno:
            raise CommandError("Não há um administrador ativo com esse correo.")
        if Producto.objects.filter(empresa=dueno.empresa_id, nombre=APAGADOS[0]).exists():
            raise CommandError("Esta empresa já foi enchida.")
        type(dueno.empresa).objects.filter(pk=dueno.empresa_id).update(usa_pedidos=True, usa_lotes=True)
        self.azar, self.ahora, self.clave = random.Random(11), timezone.now(), secrets.token_urlsafe(9)
        self.puertas = {"yo": self.entrar(dueno)}
        self.personas(dueno)
        self.catalogo()
        self.un_mes()
        self.lo_que_hay()
        self.pendientes()
        self.correcciones()
        self.conteos()
        self.informes_y_llaves()
        for c in self.puertas.values():
            c.logout()
        r = [f"{n:4} {que}" for que, n in sorted(self.hechos.items())]
        self.stdout.write("\n".join([*r, "", *self.correos, f"Clave de todos eles: {self.clave}"]))

    # ------------------------------------------------------------ pela rede

    hechos = None

    def entrar(self, usuario):
        c = Client()
        c.force_login(usuario)
        s = c.session
        s["visto"] = time.time()
        s.save()
        return c

    def pedir(self, metodo, url, datos=None, quien="yo"):
        r = getattr(self.puertas[quien], metodo)(f"/api/{url}", datos, "application/json") if datos is not None \
            else self.puertas[quien].get(f"/api/{url}")
        if r.status_code >= 400:
            raise CommandError(f"{quien} {metodo} {url}: {r.json()['error']}\n{datos}")
        if metodo == "post":
            self.hechos = self.hechos or {}
            que = " ".join(x for x in (url if not url[-1].isdigit() else url.split("/")[0], (datos.get("motivo") or "") if url == "documentos" else "",
                                       "pendiente" if datos.get("pendiente") else "") if x)
            que = "/".join(x for x in que.split("/") if not x.isdigit())
            self.hechos[que] = self.hechos.get(que, 0) + 1
        return r.json()

    def mover(self, tipo, motivo, dias, bodega, lineas, quien="Pedro", **mas):
        hora = self.ahora - timedelta(days=dias, minutes=self.azar.randint(5, 400) if dias else 0)
        return self.pedir("post", "documentos", {
            "uid": str(uuid.uuid4()), "tipo": tipo, "motivo": motivo, "bodega": bodega, "lineas": lineas, "confirmar": True,
            **({"sin_senal": True, "fecha": hora.isoformat()} if dias else {}), **mas}, quien)["id"]

    def linea(self, p, n, **mas):
        return {"producto": p["id"], "cantidad": n, **mas}

    def lote(self, p, dias):
        """Cada entrada de um perecível traz o seu lote, com a data de quando entrou."""
        if not p["vence"]:
            return {}
        vence = timezone.localdate() + timedelta(p["vence"] - dias)
        return {"lote": f"L{vence:%d%m}", "vencimiento": vence.isoformat()}

    def lo_que_hay(self):
        """Troca as contas daqui pelo que o app diz. O que tem vencimento fica de fora: parte já não se pode vender."""
        for p in self.productos:
            stock = self.pedir("get", f"productos/{p['id']}")["stock"]
            p["queda"] = {} if p["vence"] else {s["bodega"]: s["disponible"] for s in stock}

    def algunos(self, n, bodega):
        """Produtos que ainda têm estoque de sobra nesta bodega."""
        hay = [p for p in self.productos if p["queda"].get(bodega, 0) > 4]
        return self.azar.sample(hay, min(n, len(hay)))

    def sacar(self, bodega, n, tope=3):
        lineas = []
        for p in self.algunos(n, bodega):
            cuanto = self.azar.randint(1, tope) if p["unidad"] == "UN" else self.azar.choice([0.5, 1.5, 2, 2.5])
            p["queda"][bodega] -= cuanto
            lineas.append(self.linea(p, cuanto))
        return lineas

    # ------------------------------------------------------------ quem e o quê

    def personas(self, dueno):
        self.correos = []
        for nombre, rol in USUARIOS:
            correo = f"{nombre.lower()}-{dueno.empresa_id}@demo.cl"
            u = self.pedir("post", "usuarios", {"nombre": nombre, "email": correo, "rol": rol, "clave": self.clave})
            self.puertas[nombre] = self.entrar(Usuario.objects.get(pk=u["id"]))
            self.correos.append(f"{correo:28} {rol}{' (desativado)' if nombre == 'Jorge' else ''}")
        self.pedir("patch", f"usuarios/{u['id']}", {"activo": False})
        ya = [b["id"] for b in self.pedir("get", "yo")["bodegas"]]
        self.nuevas = [self.pedir("post", "bodegas", {"nombre": n, "direccion": d, "comuna": n})["id"] for n, d in BODEGAS]
        self.bodegas = ya + self.nuevas
        cerrada = self.pedir("post", "bodegas", {"nombre": "Local antiguo", "direccion": "San Diego 100", "comuna": "Santiago"})
        self.pedir("patch", f"bodegas/{cerrada['id']}", {"activa": False})
        self.danados = self.pedir("get", "yo")["danados"]["id"]

        def contacto(i, nombre, giro, **papel):
            # Telefone e correio que não são de ninguém.
            cuerpo = str(76000100 + i)
            return self.pedir("post", "contactos", {
                "nombre": nombre, "giro": giro, "rut": f"{cuerpo}-{digito(cuerpo)}", "telefono": f"+56 9 0000 00{i:02d}",
                "email": f"contacto{i}@example.com", "direccion": f"Calle de prueba {100 + i}", "comuna": "Santiago", **papel})["id"]
        self.proveedores = [contacto(i, n, g, es_proveedor=True) for i, (n, g) in enumerate(PROVEEDORES, 1)]
        self.clientes = [contacto(i, n, g, es_cliente=True) for i, (n, g) in enumerate(CLIENTES, 20)]
        contacto(40, "Comercial Doble Vía", "Compra y vende", es_cliente=True, es_proveedor=True)
        viejo = contacto(41, "Proveedor que cerró", "Ferretería", es_proveedor=True)
        self.pedir("patch", f"contactos/{viejo}", {"activo": False})

    def catalogo(self):
        self.productos, n = [], 0
        for (categoria, pasillo, de), suyos in PRODUCTOS.items():
            for i, (nombre, unidad, precio, costo, ritmo, vence) in enumerate(suyos, 1):
                n += 1
                minimo = max(4, ritmo * 5)
                # 2xx: a faixa que cada loja usa para os seus. Assim nenhum código é de um produto de verdade.
                codigo = _ean(f"2000000{n:05d}")
                p = self.pedir("post", "productos", {
                    "nombre": nombre, "categoria": categoria, "unidad": unidad, "precio": precio, "controla_lote": bool(vence),
                    "proveedor": self.proveedores[de], "ubicacion": f"{pasillo}-{i:02d}", "minimo": minimo, "maximo": minimo * 4,
                    "bodega": self.bodegas[0], "sku": f"{categoria[:3].upper()}{i:02d}",
                    "codigos": [] if unidad != "UN" and i % 2 else
                    [{"codigo": codigo, "factor": 1}, *([{"codigo": _ean(f"2100000{n:05d}"), "factor": 12}] if unidad == "UN" and i % 3 == 0 else [])]})
                for b in self.bodegas[1:]:
                    self.pedir("patch", f"productos/{p['id']}", {"bodega": b, "ubicacion": f"{pasillo}-{i:02d}", "minimo": minimo // 2, "maximo": minimo * 2})
                self.productos.append({"id": p["id"], "unidad": unidad, "costo": costo, "ritmo": ritmo, "de": de, "queda": {},
                                       "vence": vence and (24, 20, 45, 70, 27)[i - 1], "categoria": categoria})
        for nombre in APAGADOS:
            p = self.pedir("post", "productos", {"nombre": nombre, "precio": 1990, "categoria": "Descontinuados"})
            self.pedir("patch", f"productos/{p['id']}", {"activo": False})

    # ------------------------------------------------------------ um mês de trabalho

    def un_mes(self):
        for b in self.bodegas:
            lineas = []
            for p in self.productos:
                cuanto = max(6, p["ritmo"] * (12 if b == self.bodegas[0] else 7))
                p["queda"][b] = cuanto
                lineas.append(self.linea(p, cuanto, costo=p["costo"], **self.lote(p, 29)))
            self.mover("ENTRADA", "SALDO_INICIAL", 29, b, lineas, "Marta")
        turno, factura = cycle(self.bodegas), 7000
        for dias in range(28, 0, -1):
            for _ in range(2):
                b = next(turno)
                lineas = self.sacar(b, self.azar.randint(2, 6))
                if lineas:
                    self.mover("SALIDA", "VENTA", dias, b, lineas, self.azar.choice(["Pedro", "Camila"]),
                               **({"contacto": self.azar.choice(self.clientes)} if dias % 3 else {}))
            if dias % 3 == 0:
                de, b, factura = self.azar.randrange(len(self.proveedores)), next(turno), factura + 13
                suyos = [p for p in self.productos if p["de"] == de]
                for p in suyos:
                    p["queda"][b] += (p["ritmo"] or 1) * 6
                self.mover("ENTRADA", "COMPRA", dias, b, [
                    self.linea(p, (p["ritmo"] or 1) * 6, costo=round(p["costo"] * self.azar.uniform(0.97, 1.06)), **self.lote(p, dias))
                    for p in suyos], "Marta", contacto=self.proveedores[de], externo=str(factura))
            if dias % 5 == 0:
                b = next(turno)
                self.mover("SALIDA", "CONSUMO", dias, b, self.sacar(b, 2, 2), nota="Para la mantención del local")
                self.mover("SALIDA", "MERMA", dias, b, self.sacar(b, 1, 2), "Camila", nota="Se rompió al descargar")
                self.mover("SALIDA", "DEV_PROVEEDOR", dias, b, self.sacar(b, 1, 2), "Marta", contacto=self.azar.choice(self.proveedores))
                a = next(turno)
                self.mover("TRASLADO", "TRASLADO", dias, b, self.sacar(b, 3), destino=a)
        self.mover("TRASLADO", "TRASLADO", 1, self.bodegas[0], self.sacar(self.bodegas[0], 1, 1), destino=self.danados, nota="Llegó golpeado")

    def pendientes(self):
        hoy = timezone.localdate()
        for i, (cliente, entrega) in enumerate(zip(self.clientes, (-3, -1, 0, 1, 2, 6))):
            b = self.bodegas[i // 2]
            self.mover("SALIDA", "VENTA", 0, b, self.sacar(b, 3), pendiente=True, contacto=cliente,
                       entrega=(hoy + timedelta(entrega)).isoformat(), nota="Llamar antes de ir" if i % 2 else "")
        for i, proveedor in enumerate(self.proveedores):
            suyos = [p for p in self.productos if p["de"] == i][:5]
            d = self.mover("ENTRADA", "COMPRA", 0, self.bodegas[i // 2], [self.linea(p, 24) for p in suyos], "Marta",
                           pendiente=True, contacto=proveedor, externo=str(9100 + i))
            if i == 0:  # chegou só uma parte, e algo quebrado: o resto continua por chegar
                self.pedir("post", f"documentos/{d}/entregar", {"resto": "pendiente", "lineas": [
                    {"producto": p["id"], "hecha": 10, "danada": 2 if j == 0 else 0} for j, p in enumerate(suyos[:3])]}, "Camila")

    def correcciones(self):
        for i in range(6):  # o que voltou, e o que se registrou errado
            b = self.bodegas[i % 5]
            lineas = self.sacar(b, 2)
            d = self.mover("SALIDA", "VENTA", 0, b, lineas, contacto=self.clientes[i])
            self.pedir("post", f"documentos/{d}/devolver", {"uid": str(uuid.uuid4()), "nota": "No era lo que necesitaba", "lineas": lineas[:1]})
            d = self.mover("SALIDA", "VENTA", 0, b, self.sacar(b, 1, 1))
            self.pedir("post", f"documentos/{d}/anular", {})
        for motivo, nota in (("ROTO", ""), ("PERDIDA", ""), ("ERROR", ""), ("OTRO", "Muestra para un cliente")) * 2:
            b = self.azar.choice(self.bodegas)
            [p] = self.algunos(1, b)
            hay = next(s["fisico"] for s in self.pedir("get", f"productos/{p['id']}")["stock"] if s["bodega"] == b)
            self.mover("AJUSTE", motivo, 0, b, [{"producto": p["id"], "sistema": hay, "hecha": hay - 1}], "Marta", nota=nota)

    def conteos(self):
        categorias = list(dict.fromkeys(p["categoria"] for p in self.productos))
        for i in range(6):
            b, categoria = self.nuevas[i % 5], categorias[i % 5]  # nas de antes pode haver um aberto
            c = self.pedir("post", "conteos", {"uid": str(uuid.uuid4()), "bodega": b, "alcance": "CATEGORIA", "valor": categoria}, "Camila")["id"]
            suyos = [p for p in self.productos if p["categoria"] == categoria]
            if i == 5:  # este fica aberto, pela metade
                self.contar(c, b, suyos[:3], 0)
                continue
            self.contar(c, b, suyos, i)
            r = self.pedir("get", f"conteos/{c}/revision")
            self.contar(c, b, [p for p in suyos if p["id"] in {x["producto"] for x in r["recontar"]}], i, segunda=True)
            r = self.pedir("get", f"conteos/{c}/revision")
            self.pedir("post", f"conteos/{c}/cerrar", {"diferencias": r["vistas"], "no_contados": "dejar"})
            # Uma venda que esperava sinal e chega depois da contagem: alguém tem de revisar.
            self.mover("SALIDA", "VENTA", 1, b, [self.linea(suyos[0], 1)])
        c = self.pedir("post", "conteos", {"uid": str(uuid.uuid4()), "bodega": self.nuevas[1], "alcance": "PASILLO", "valor": "D"}, "Camila")["id"]
        self.pedir("post", f"conteos/{c}/descartar", {}, "Camila")

    def contar(self, c, b, productos, i, segunda=False):
        lineas = []
        for j, p in enumerate(productos):
            hay = next(s["fisico"] for s in self.pedir("get", f"productos/{p['id']}")["stock"] if s["bodega"] == b)
            lineas.append(self.linea(p, max(0, hay - 1) if j == i % 3 else hay, contado_en=timezone.now().isoformat(), segunda=segunda))
        if lineas:
            self.pedir("post", f"conteos/{c}/contar", {"lineas": lineas}, "Camila")

    def informes_y_llaves(self):
        for nombre, de, valores in INFORMES:
            if de == "reponer":
                valores = {"bodega": str(self.nuevas[0])}
            self.pedir("post", "informes", {"nombre": nombre, "de": de, "valores": valores})
        for nombre, permiso, mas in (
                ("Caja de Providencia", "ENVIAR", {}), ("Tienda en línea", "LEER", {}), ("Contador", "LEER", {"dura": "30"}),
                ("Planilla de precios", "ENLACE", {"informe": "productos", "pedido": {}}),
                ("Reponer para compras", "ENLACE", {"informe": "reponer", "pedido": {}}), ("Prueba antigua", "LEER", {})):
            k = self.pedir("post", "llaves", {"nombre": nombre, "permiso": permiso, "dura": "365", **mas})
        self.puertas["yo"].delete(f"/api/llaves/{k['id']}")


def _ean(doce):
    suma = sum(int(x) * (3 if i % 2 else 1) for i, x in enumerate(doce))
    return doce + str(-suma % 10)
