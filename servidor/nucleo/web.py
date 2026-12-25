"""Entrega a pasta web, da memória. Só o que existe nela."""
import gzip
import hashlib
import json
import mimetypes
from functools import cached_property

from django.conf import settings
from django.http import Http404, HttpResponse

_archivos = {}
# wasm-unsafe-eval: só para o leitor de código dos aparelhos que não têm um próprio (iPhone).
CSP = ("default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' data:; object-src 'none'; "
       "base-uri 'none'; form-action 'self'; frame-ancestors 'none'")
TIPOS = {".js": "text/javascript", ".webmanifest": "application/manifest+json", ".wasm": "application/wasm",
         ".woff2": "font/woff2"}


class Archivo:
    """Comprime e calcula a marca uma vez só, no primeiro pedido, e não em todos."""

    def __init__(self, contenido, tipo):
        self.contenido, self.tipo = contenido, tipo

    @cached_property
    def comprimido(self):
        return gzip.compress(self.contenido, mtime=0)

    @cached_property
    def marca(self):
        return f'W/"{hashlib.sha256(self.contenido).hexdigest()[:16]}"'


def _cargar():
    """Monta tudo à parte e troca de uma vez: outro pedido nunca vê a lista pela metade."""
    global _archivos
    r = {}
    for f in settings.WEB.rglob("*"):
        if f.is_file():
            tipo = TIPOS.get(f.suffix) or mimetypes.guess_type(f.name)[0] or "application/octet-stream"
            r[f.relative_to(settings.WEB).as_posix()] = (f.read_bytes(), tipo)
    # O sw.js recebe a lista de arquivos e uma versão que muda sozinha quando qualquer um deles muda.
    version = hashlib.sha256(b"".join(n.encode() + c for n, (c, _) in sorted(r.items()))).hexdigest()[:12]
    guarda = ["/"] + ["/" + n for n in sorted(r) if n not in ("sw.js", "index.html") and not n.startswith(("lib/", "idiomas/"))]
    _poner(r, "sw.js", b"__VERSION__", version)
    _poner(r, "sw.js", b"['__ARCHIVOS__']", json.dumps(guarda))
    # O navegador baixa todos os módulos juntos, em vez de descobrir um dentro do outro.
    modulos = [n for n in guarda if n.endswith(".js") and n != "/tema.js"]
    _poner(r, "index.html", b"<!-- modulos -->", "".join(f'<link rel="modulepreload" href="{n}">' for n in modulos))
    _archivos = {n: Archivo(*x) for n, x in r.items()}


def _poner(archivos, nombre, marca, texto):
    contenido, tipo = archivos[nombre]
    archivos[nombre] = contenido.replace(marca, texto.encode()), tipo


def web(request, archivo="index.html"):
    if settings.DEBUG or not _archivos:
        _cargar()
    archivos = _archivos
    if archivo not in archivos or request.method not in ("GET", "HEAD"):
        raise Http404
    a, comprimido = archivos[archivo], "gzip" in request.headers.get("Accept-Encoding", "")
    r = HttpResponse(a.comprimido if comprimido else a.contenido, content_type=f"{a.tipo}; charset=utf-8" if "text" in a.tipo else a.tipo)
    if comprimido:
        r["Content-Encoding"] = "gzip"
    r["Vary"] = "Accept-Encoding"
    r["ETag"] = a.marca
    r["Cache-Control"] = "no-cache"
    r["Content-Security-Policy"] = CSP
    r["Permissions-Policy"] = "camera=(self), microphone=(), geolocation=()"
    return r
