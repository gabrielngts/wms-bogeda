"""A documentação acompanha o app: se um botão, uma tela, uma tabela ou uma área muda, o texto velho aparece aqui."""
import json
import re

from django.apps import apps
from django.conf import settings
from django.test import SimpleTestCase

from ..consultor.respuestas import DE_INFORME
from ..consultor.temas import temas
from ..informes.listos import LISTOS
from ..models import Usuario
from .test_estructura import ORDEN

RAIZ = settings.RAIZ


def textos(idioma):
    """Tudo o que o app diz nesse idioma. As partes que mudam, como {n}, aceitam qualquer coisa."""
    exactos, formas = set(), []
    for parte in ("web", "servidor"):
        d = json.loads((RAIZ / parte / "idiomas" / f"{'pt' if idioma == 'es' else idioma}.json").read_text(encoding="utf-8"))
        for x in d if idioma == "es" else d.values():
            fijo = re.sub(r"\{\w+\}", "", x)
            if fijo == x:
                exactos.add(x)
            elif len(re.findall(r"\w", fijo)) >= 4:
                formas.append(".+".join(map(re.escape, re.split(r"\{\w+\}", x))))
    return exactos, re.compile("|".join(formas))


class Ayuda(SimpleTestCase):
    maxDiff = None

    def test_cada_tema_esta_completo(self):
        rutas = re.findall(r"^\s*\[/\^(.*?)\$/", (RAIZ / "web" / "app.js").read_text(encoding="utf-8"), re.M)
        pantalla = re.compile("|".join(f"(?:{x})" for x in rutas).replace("\\/", "/"))
        for idioma in ("es", "pt", "en"):
            for x in temas(idioma).values():
                with self.subTest(idioma=idioma, tema=x["id"]):
                    self.assertEqual(set(x) - {"archivo", "titulo", "texto", "informe"}, {"id", "pantalla", "quien", "preguntas"})
                    self.assertRegex(x["id"], r"^[a-z0-9-]+$")
                    self.assertTrue(pantalla.fullmatch(x["pantalla"].replace("inicio", "")), x["pantalla"])
                    self.assertLessEqual(set(x["quien"].split(", ")), {r for r, _ in Usuario.ROLES})
                    self.assertIn(x.get("informe", "valor"), DE_INFORME)
                    self.assertIn(x.get("informe", "valor").split("?")[0], LISTOS)
                    self.assertGreaterEqual(len(x["preguntas"]), 3)
                    self.assertTrue(x["texto"])

    def test_los_tres_idiomas_dicen_lo_mismo(self):
        fijo = lambda i: {k: [x.get(c) for c in ("archivo", "pantalla", "quien", "informe")] for k, x in temas(i).items()}  # noqa: E731
        es = fijo("es")
        self.assertTrue(es)
        self.assertEqual(es, fijo("pt"))
        self.assertEqual(es, fijo("en"))

    def test_lo_que_nombra_existe(self):
        for idioma in ("es", "pt", "en"):
            exactos, formas = textos(idioma)
            faltan = [f"{x['archivo']} {x['id']}: {n}" for x in temas(idioma).values()
                      for par in re.findall(r"\*\*(.+?)\*\*|«(.+?)»", x["texto"]) for n in par
                      if n and n not in exactos and not formas.fullmatch(n)]
            self.assertEqual(faltan, [], f"o app não diz isto em {idioma}")

    def test_cada_pantalla_tiene_su_tema(self):
        menu = set(re.findall(r"^\s*(?:\S+ && )?\['([\w/]*)', '", (RAIZ / "web" / "marco" / "menu.js").read_text(encoding="utf-8"), re.M))
        self.assertGreater(len(menu), 10)
        self.assertEqual(menu - {x["pantalla"] for x in temas("es").values()} - {""}, set())


class Desarrollo(SimpleTestCase):
    def _dice(self, archivo, nombres):
        texto = (RAIZ / "docs" / "dev" / archivo).read_text(encoding="utf-8")
        self.assertEqual([n for n in nombres if f"`{n}`" not in texto], [], f"falta em {archivo}")

    def test_areas_y_tablas(self):
        self._dice("arquitetura.md", ORDEN)
        self._dice("banco.md", [m._meta.db_table for m in apps.get_app_config("servidor").get_models()])
