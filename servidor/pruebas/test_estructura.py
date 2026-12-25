"""As regras da estrutura. Se alguém as quebra, o teste diz onde."""
import ast
import re
from pathlib import Path

from django.test import SimpleTestCase
from django.urls import get_resolver

SERVIDOR = Path(__file__).resolve().parent.parent
WEB = SERVIDOR.parent / "web"
# Cada área só usa as que estão antes dela. Na web, cada pasta.
ORDEN_WEB = ["base", "local", "lector", "marco", "pantallas"]
ORDEN = ["nucleo", "stock", "conteo", "catalogo", "importar", "informes", "consultor", "cuentas", "aparato", "integrar"]
ABIERTAS = {"yo", "entrar", "salir", "crear_cuenta"}
SOLO_LECTURA = {  # também para quem só consulta
    "ver_productos", "ver_producto", "ver_historial", "ver_codigo", "ver_categorias", "ver_pasillos", "inicio",
    "sincronizar", "desbloquear", "cambiar_yo", "ver_informes", "ver_informe", "bajar_informe", "preguntar"}


def _importa(archivo):
    """As áreas que um arquivo usa."""
    for x in ast.walk(ast.parse(archivo.read_text(encoding="utf-8"))):
        if isinstance(x, ast.ImportFrom) and x.level == 2 and x.module != "models":
            yield from [x.module.split(".")[0]] if x.module else [a.name for a in x.names]


def _importa_web(archivo):
    """De cada import de um módulo: o arquivo de onde vem e os nomes que pede."""
    for nombres, de in re.findall(r"^import \{([^}]*)\} from '([^']+)'", archivo.read_text(encoding="utf-8"), re.M):
        yield (archivo.parent / de).resolve(), {n.strip() for n in nombres.split(",") if n.strip()}


class Estructura(SimpleTestCase):
    def test_cada_area_solo_usa_las_anteriores(self):
        for i, area in enumerate(ORDEN):
            for archivo in (SERVIDOR / area).glob("*.py"):
                self.assertLessEqual(set(_importa(archivo)), set(ORDEN[:i]), f"{area}/{archivo.name}")

    def test_solo_el_libro_escribe_saldo_y_movimiento(self):
        escribe = ("create", "bulk_create", "bulk_update", "update", "update_or_create", "get_or_create", "delete")
        for area in ORDEN:
            for archivo in (SERVIDOR / area).glob("*.py"):
                if archivo.name == "libro.py":
                    continue
                for x in ast.walk(ast.parse(archivo.read_text(encoding="utf-8"))):
                    if isinstance(x, ast.Call) and isinstance(x.func, ast.Attribute) and x.func.attr in escribe:
                        texto = ast.unparse(x.func)
                        self.assertFalse(texto.startswith(("Saldo.", "Movimiento.")), f"{archivo.name}: {texto}")

    def test_cada_endereco_dice_quien_entra(self):
        abiertas, lectura = set(), set()
        for r in get_resolver().url_patterns[0].url_patterns:
            for f in getattr(r.callback, "metodos", {}).values():
                # Em /api/v1/ só se entra com chave, e a chave não serve em mais nenhum lugar.
                self.assertEqual(bool(f.puerta), str(r.pattern).startswith("v1/"), f.__name__)
                if f.puerta:
                    continue
                if f.abierta:
                    abiertas.add(f.__name__)
                elif not f.roles:
                    lectura.add(f.__name__)
        self.assertEqual((abiertas, lectura), (ABIERTAS, SOLO_LECTURA))

    def test_cada_carpeta_de_la_web_solo_usa_las_anteriores(self):
        for i, carpeta in enumerate(ORDEN_WEB):
            for archivo in (WEB / carpeta).rglob("*.js"):
                for de, _ in _importa_web(archivo):
                    aqui, partes = archivo.relative_to(WEB).as_posix(), de.relative_to(WEB).parts
                    self.assertIn(partes[0], ORDEN_WEB[:i + 1], f"{aqui} usa {de.name}")
                    # Uma seção de telas não usa outra: o que é das duas fica em comun.js.
                    if partes[0] == "pantallas" and len(partes) > 2:
                        self.assertEqual(de.parent, archivo.parent, f"{aqui} usa {de.name}")

    def test_todo_lo_que_un_modulo_pide_existe(self):
        """Sem passo de compilação, um nome errado só apareceria no navegador do cliente."""
        exporta = {f.resolve(): set(re.findall(r"^export (?:async )?(?:const|let|function|class) (\w+)", f.read_text(encoding="utf-8"), re.M))
                   for f in WEB.rglob("*.js")}
        for archivo in exporta:
            for de, nombres in _importa_web(archivo):
                self.assertLessEqual(nombres, exporta.get(de, set()), f"{archivo.name} pide a {de.name}")
