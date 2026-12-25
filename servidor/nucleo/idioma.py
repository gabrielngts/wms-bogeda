"""Em que idioma responde o servidor. O texto em espanhol é a própria chave: t("Falta {campo}.", campo=...).

Sem tradução, fica o espanhol. O que a pessoa escreveu nunca se traduz. Aviso já passa o seu texto por aqui.
"""
import json
from functools import cache
from pathlib import Path

from django.utils import translation

IDIOMAS = ("es", "pt", "en")
_CARPETA = Path(__file__).resolve().parent.parent / "idiomas"


def usar(codigo):
    """Vale até o fim deste pedido. As mensagens do próprio Django seguem o mesmo idioma."""
    translation.activate({"pt": "pt-br", "en": "en"}.get(codigo, "es"))


def usar_el_de(request):
    """O que a tela diz no cabeçalho, ou no endereço quando é um arquivo para baixar."""
    usar(request.headers.get("X-Idioma") or request.GET.get("idioma"))


def actual():
    return (translation.get_language() or "es")[:2]


@cache
def _frases(idioma):
    archivo = _CARPETA / f"{idioma}.json"
    return json.loads(archivo.read_text(encoding="utf-8")) if archivo.exists() else {}


def en_todos(texto):
    """O mesmo texto nos três idiomas: a planilha pode vir de quem usa outro."""
    return [_frases(i).get(texto, texto) for i in IDIOMAS]


def t(texto, **campos):
    texto = _frases(actual()).get(texto, texto)
    return texto.format(**campos) if campos else texto
