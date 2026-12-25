"""Excel que entra: produtos com estoque inicial, ou vendas do dia feitas em outro sistema.

Nada é gravado até a pessoa ver o resumo e confirmar. O arquivo é lido de novo a cada passo,
e o que se grava é sempre o que o servidor acabou de conferir, nunca o que a tela mandou de volta.
"""
from django.db import transaction
from django.http import Http404, HttpResponse
from django.urls import path

from ..nucleo import validar as v
from ..nucleo.base import anotar, bodega_de, turno
from ..nucleo.http import admin, ruta
from ..nucleo.idioma import t, usar_el_de
from ..nucleo.validar import Aviso
from . import archivo, productos, ventas

# Cada tipo traz TITULO, CAMPOS, OBLIGATORIOS, EJEMPLO e leer(). Um tipo novo é um arquivo novo.
TIPOS = {"productos": productos, "ventas": ventas}


@admin
def importar(request, datos):
    usuario = request.user
    tipo = v.opcion(datos.get("tipo"), TIPOS, "Elige qué vas a importar.")
    campos, obligatorios = TIPOS[tipo].CAMPOS, TIPOS[tipo].OBLIGATORIOS
    hojas, hoja, filas = archivo.leer_archivo(datos.get("archivo"), datos.get("hoja"))
    inicio = archivo.titulos(filas)
    titulos = [str(x).strip()[:60] if archivo.hay(x) else "" for x in filas[inicio]]
    columnas = datos.get("columnas")
    if columnas is None:
        columnas = archivo.adivinar(campos, titulos)
    if not isinstance(columnas, dict):
        raise Aviso("Revisa las columnas.")
    columnas = {k: v.entero(i, "las columnas") for k, i in columnas.items() if k in campos and i not in (None, "")}
    if any(i >= len(titulos) for i in columnas.values()):
        raise Aviso("Revisa las columnas.")
    faltan = [t(campos[k][0]) for k in obligatorios if k not in columnas]
    bodega = bodega_de(usuario, datos.get("bodega"))
    base = {
        "hojas": hojas, "hoja": hoja, "titulos": titulos, "columnas": columnas, "faltan": faltan,
        "campos": [{"k": k, "nombre": t(n), "obligatorio": k in obligatorios} for k, (n, _) in campos.items()],
        "correctos": 0, "problemas": [], "hecho": False,
    }
    if faltan:
        return base
    van = [(n, {k: f[c] if c < len(f) else None for k, c in columnas.items()})
           for n, f in enumerate(filas[inicio + 1:], inicio + 2)]
    van = [(n, f) for n, f in van if any(archivo.hay(x) for x in f.values())]
    if len(van) > archivo.MAX_FILAS:
        raise Aviso(archivo.MUCHAS)
    with transaction.atomic():
        r = {**base, **TIPOS[tipo].leer(turno(usuario), usuario, bodega, van, datos, datos.get("importar") is True)}
        r["problemas"].sort(key=lambda p: p["fila"])
        r["total_problemas"], r["problemas"] = len(r["problemas"]), r["problemas"][:200]
        if r["hecho"]:
            anotar(usuario, "importar", usuario.empresa,
                   despues={"tipo": tipo, **{k: r.get(k) for k in ("correctos", "total_problemas", "documentos")}})
    return r


def planilla(request, tipo):
    """Exemplo para baixar. Não tem dado de ninguém, por isso não pede sessão."""
    if tipo not in TIPOS:
        raise Http404
    usar_el_de(request)
    de, (columnas, *filas) = TIPOS[tipo], TIPOS[tipo].EJEMPLO
    r = HttpResponse(archivo.escribir(t(de.TITULO), [[t(de.CAMPOS[k][0]) for k in columnas], *filas]),
                     content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    r["Content-Disposition"] = f'attachment; filename="{tipo}.xlsx"'
    return r


rutas = [
    path("importar", ruta(POST=importar)),
    path("planilla/<slug:tipo>.xlsx", planilla),
]
