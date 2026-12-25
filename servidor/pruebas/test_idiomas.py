"""Nenhum texto sem tradução, nenhuma tradução sem texto, e os mesmos campos dos dois lados."""
import ast
import json
import re
import uuid
from pathlib import Path

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase, TestCase

from ..consultor.respuestas import DE_INFORME
from ..cuentas.parametros import PARAMETROS
from ..informes import consulta, fuentes, listos
from ..models import Bodega, Usuario
from .base import Base

SERVIDOR = Path(__file__).resolve().parent.parent
WEB = SERVIDOR.parent / "web"
CADENA = r"'((?:[^'\\]|\\.)*)'"
# Quem recebe um texto em espanhol e o traduz.
TRADUCEN = {"Aviso", "t", "texto", "numero", "positivo", "pesos", "si_no", "opcion", "entero", "dia", "lista", "mio",
            "bodega_de", "usuario_nuevo", "_es_la_persona", "no_negativo"}


def de_la_web():
    r = set()
    for f in WEB.rglob("*.js"):
        if "lib" in f.parts:
            continue
        c = f.read_text(encoding="utf-8")
        r |= set(re.findall(rf"(?<![\w$])(?<!\w\.)tn?\({CADENA}", c)) | set(re.findall(rf"(?<!\w)tn\([^'\n]*\|\| {CADENA}", c))
        for par in re.findall(rf"\bvarios\([^\n]*?{CADENA},\s*{CADENA}\)", c) + re.findall(r"\['(\w+)', '(\1e?s)'\]", c):
            r |= set(par)
    return {x.replace("\\'", "'") for x in r}


def _del_archivo(arbol):
    """Os textos que chegam a uma função que traduz, também dentro de um «a if x else b» ou de v.campos()."""
    for x in ast.walk(arbol):
        if isinstance(x, ast.Call):
            nombre = getattr(x.func, "id", getattr(x.func, "attr", ""))
            partes = x.args if nombre in TRADUCEN else []
        elif isinstance(x, ast.Tuple) and x.elts and isinstance(x.elts[0], ast.Attribute):
            partes = x.elts[1:]
        else:
            continue
        for p in partes:
            for y in [p.body, p.orelse] if isinstance(p, ast.IfExp) else [p]:
                if isinstance(y, ast.Constant) and isinstance(y.value, str):
                    yield y.value


def del_servidor():
    r = set()
    for f in SERVIDOR.rglob("*.py"):
        if {"pruebas", "migrations", "management"} & set(f.parts):
            continue
        arbol = ast.parse(f.read_text(encoding="utf-8"))
        r |= set(_del_archivo(arbol))
        for x in ast.walk(arbol):
            if isinstance(x, ast.Constant) and isinstance(x.value, str) and re.match(r"(el|la|los|las) \w", x.value):
                r.add(x.value)  # o nome de um campo, que entra no meio de um aviso
            if isinstance(x, ast.Assign) and getattr(x.targets[0], "id", "") in ("TITULO", "MUCHAS", "CAMPOS", "texto"):
                de = [y.elts[0] for y in x.value.values] if isinstance(x.value, ast.Dict) else ast.walk(x.value)
                r |= {y.value for y in de if isinstance(y, ast.Constant) and isinstance(y.value, str)}
    # Chaves de um dicionário e códigos de erro não são texto: o texto tem espaço, acento ou começa com maiúscula.
    return {x for x in r if re.search(r"[ áéíóúñÁÉÍÓÚÑ]|^[A-Z][a-z]|^(nombre|producto)$", x)}


def de_los_datos():
    """Nomes de colunas, filtros, relatórios e parâmetros, e o que o consultor diz: estão em listas de dados, não em chamadas."""
    yield from (x for hay, nada, _ in DE_INFORME.values() for x in (hay, nada))
    yield from (ayuda for grupo in PARAMETROS.values() for _, ayuda in grupo.values())
    for f in fuentes.FUENTES.values():
        yield from (c.nombre for c in f.columnas.values())
        for x in f.filtros.values():
            yield from [x.nombre, *(o[0] if isinstance(o, tuple) else o for o in x.opciones.values())]
    for i in listos.LISTOS.values():
        yield from [i.nombre, i.ayuda, *i.nombres.values()]
    for d in (listos.CATEGORIAS, consulta.PERIODOS, fuentes.CLAVES, fuentes.DOCUMENTOS):
        yield from d.values()


class Traducciones(SimpleTestCase):
    def _revisa(self, carpeta, pide, codigo):
        for idioma in ("pt", "en"):
            hay = json.loads((carpeta / f"{idioma}.json").read_text(encoding="utf-8"))
            self.assertEqual(sorted(pide - set(hay)), [], f"sem tradução em {idioma}")
            self.assertEqual([k for k in hay if k not in pide and k not in codigo], [], f"sobra em {idioma}")
            for k, v in hay.items():
                self.assertEqual(set(re.findall(r"\{[^}]*\}", k)), set(re.findall(r"\{[^}]*\}", v)), f"{idioma}: {k}")
                self.assertEqual((v[-1] in ".?…", v), (k[-1] in ".?…" or v[-3:] == "No.", v.strip()), f"{idioma}: {k}")

    def test_la_web(self):
        self._revisa(WEB / "idiomas", de_la_web(), "")

    def test_el_servidor(self):
        codigo = "\n".join(f.read_text(encoding="utf-8") for f in SERVIDOR.rglob("*.py") if "pruebas" not in f.parts)
        self._revisa(SERVIDOR / "idiomas", del_servidor() | set(de_los_datos()), codigo)


class Respuestas(Base, TestCase):
    def setUp(self):
        self.preparar()

    def pide(self, lengua, metodo="post", ruta="/api/documentos", quien=None, **datos):
        c = self.cliente(quien or self.admin)
        return getattr(c, metodo)(ruta, datos, content_type="application/json", headers={"X-Idioma": lengua})

    def test_cada_pedido_en_su_idioma(self):
        dice = {i: self.pide(i, uid=str(uuid.uuid4()), tipo="NADA").json()["error"] for i in ("pt", "es", "en", "xx", "")}
        self.assertEqual(dice, {"pt": "Tipo de movimento desconhecido.", "en": "Unknown movement type.",
                                **dict.fromkeys(("es", "xx", ""), "Tipo de movimiento desconocido.")})

    def test_con_partes_que_cambian(self):
        self.pide("pt", ruta="/api/contactos", nombre="Ana", es_cliente=True)
        r = self.pide("en", ruta="/api/productos", nombre="")
        self.assertEqual(r.json()["error"], "Enter the name.")

    def test_la_clave_la_explica_django(self):
        datos = {"nombre": "Rita", "email": "rita@x.cl", "rol": "BODEGA", "clave": "123"}
        self.assertIn("muito curta", self.pide("pt", ruta="/api/usuarios", **datos).json()["error"])
        self.assertIn("too short", self.pide("en", ruta="/api/usuarios", **datos).json()["error"])

    def test_se_recuerda_en_la_cuenta(self):
        self.assertEqual(self.pide("pt", "patch", "/api/yo", self.eva, idioma="pt").json()["usuario"]["idioma"], "pt")
        self.assertEqual(Usuario.objects.get(pk=self.eva.pk).idioma, "pt")
        self.assertEqual(self.pide("pt", "patch", "/api/yo", idioma="fr").status_code, 400)

    def test_cuenta_nueva(self):
        with self.settings(ALTA="abierta"):
            r = self.client.post("/api/cuenta", {"empresa": "Loja", "nombre": "Rui", "email": "rui@x.cl", "clave": "uma frase longa 9"},
                                 content_type="application/json", headers={"X-Idioma": "pt"})
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(Bodega.objects.get(empresa__nombre="Loja", tipo=Bodega.DANADOS).nombre, "Avariados")

    def test_la_planilla_de_ejemplo_se_entiende_en_cualquier_idioma(self):
        for tipo, campos in (("productos", 10), ("ventas", 3)):
            for baja in ("es", "pt", "en"):
                hoja = self.client.get(f"/api/planilla/{tipo}.xlsx?idioma={baja}").content
                for sube in ("es", "pt", "en"):
                    r = self.cliente(self.admin).post("/api/importar", {
                        "archivo": SimpleUploadedFile("x.xlsx", hoja), "datos": json.dumps({"tipo": tipo, "bodega": self.central.pk}),
                    }, headers={"X-Idioma": sube}).json()
                    self.assertEqual((len(r["columnas"]), r["faltan"]), (campos, []), (tipo, baja, sube))
