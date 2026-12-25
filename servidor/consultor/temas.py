"""Os temas de ayuda/, e qual deles responde a uma pergunta."""
import re
from collections import Counter
from functools import cache
from math import log

from django.conf import settings

from ..nucleo.idioma import IDIOMAS
from .palabras import raices, sin_periodo


@cache
def temas(idioma):
    """{id: tema}, na ordem dos arquivos. O formato está em ayuda/README.md."""
    r = {}
    for f in sorted((settings.RAIZ / "ayuda" / idioma).glob("*.md")):
        for trozo in re.split(r"^## ", f.read_text(encoding="utf-8"), flags=re.M)[1:]:
            cabeza, _, texto = trozo.partition("\n\n")
            titulo, *lineas = cabeza.splitlines()
            tema = {"archivo": f.name, "titulo": titulo, "texto": texto.strip(), **dict(x.split(": ", 1) for x in lineas)}
            tema["preguntas"] = [x.strip() for x in tema["preguntas"].split("|")]
            assert tema["id"] not in r, f"{f}: tema repetido, {tema['id']}"
            r[tema["id"]] = tema
    return r


@cache
def _frases():
    """Cada forma de perguntar, nos três idiomas, e quanto pesa cada palavra: a que está em todo lugar não diz nada."""
    frases = [(k, raices(sin_periodo(x))) for i in IDIOMAS for k, tema in temas(i).items() for x in (tema["titulo"], *tema["preguntas"])]
    veces = Counter(p for _, f in frases for p in f)
    return frases, {p: log(1 + len(frases) / n) for p, n in veces.items()}, log(1 + len(frases))


def conocidas():
    return _frases()[1].keys()


def parecidos(pregunta):
    """[(parecido de 0 a 1, id)], do melhor ao pior. `pregunta`: as raízes do que se perguntou."""
    frases, pesos, rara = _frases()
    peso = lambda x: sum(pesos.get(p, rara) for p in x)  # noqa: E731
    todo, mejor, bolsa = peso(pregunta), {}, {}
    if not todo:
        return []
    for k, f in frases:
        bolsa.setdefault(k, set()).update(f)
        mejor[k] = max(mejor.get(k, 0), 2 * peso(pregunta & f) / (todo + peso(f)))
    # A pergunta pode juntar palavras de duas formas de perguntar o mesmo.
    return sorted(((max(x, .75 * peso(pregunta & bolsa[k]) / todo), k) for k, x in mejor.items()), key=lambda x: -x[0])
