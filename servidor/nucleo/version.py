"""Qual código roda aqui, e os códigos curtos que o suporte pede. Nenhum deles dá acesso a nada."""
import base64
import hashlib
import hmac
import os
import subprocess
from datetime import date
from functools import cache

from django.conf import settings

VERSION = "1.8"


@cache
def programa():
    """Versão, hash e data. No servidor vêm da construção da imagem; no computador de quem programa, do git."""
    marca, dia = os.environ.get("VERSION_HASH", ""), os.environ.get("VERSION_FECHA", "")
    if not marca:
        marca, dia = _del_git() or _del_contenido()
    return {"version": VERSION, "hash": marca[:7], "fecha": dia}


def _del_git():
    try:
        r = subprocess.run(["git", "-C", str(settings.RAIZ), "log", "-1", "--format=%h %cs"],
                           capture_output=True, text=True, timeout=5, check=True)
    except (OSError, subprocess.SubprocessError):
        return None
    return r.stdout.split()


def _del_contenido():
    """Sem git nem construção: o resumo dos próprios arquivos, e o dia do mais novo."""
    archivos = sorted(f for f in (settings.RAIZ / "servidor").rglob("*.py"))
    resumen = hashlib.sha256(b"".join(f.read_bytes() for f in archivos)).hexdigest()
    return resumen, date.fromtimestamp(max(f.stat().st_mtime for f in archivos)).isoformat()


def instalacion(empresa_id):
    """K7Q2-9F4M: sempre o mesmo para esta empresa neste servidor."""
    marca = hmac.new(settings.SECRET_KEY.encode(), f"instalacion:{empresa_id}".encode(), hashlib.sha256).digest()
    t = base64.b32encode(marca).decode()[:8]
    return f"{t[:4]}-{t[4:]}"
