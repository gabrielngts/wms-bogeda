"""A planilha que entra: produtos, contatos, compras, ou vendas do dia feitas em outro sistema.

Nada é gravado até a pessoa ver o resumo e confirmar. O arquivo é lido de novo a cada passo,
e o que se grava é sempre o que o servidor acabou de conferir, nunca o que a tela mandou de volta.
"""
from django.http import Http404
from django.urls import path

from ..nucleo import validar as v
from ..nucleo.base import bodega_de
from ..nucleo.http import admin, ruta
from ..nucleo.idioma import t, usar_el_de
from ..nucleo.planilla import descargar
from ..nucleo.validar import Aviso
from . import archivo, comparar
from .tipos import TIPOS, pasar

# Comparar entra pelo mesmo caminho, mas não importa nada: por isso não está em TIPOS, que é o que a API recebe.
DE_LA_PANTALLA = {**TIPOS, "comparar": comparar}


@admin
def importar(request, datos):
    usuario = request.user
    tipo = v.opcion(datos.get("tipo"), DE_LA_PANTALLA, "Elige qué vas a importar.")
    campos, obligatorios = DE_LA_PANTALLA[tipo].CAMPOS, DE_LA_PANTALLA[tipo].OBLIGATORIOS
    hojas, hoja, filas = archivo.leer_archivo(datos.get("archivo"), datos.get("hoja"))
    inicio = archivo.titulos(filas)
    titulos = [str(x).strip()[:60] if archivo.hay(x) else "" for x in filas[inicio]]
    columnas = datos.get("columnas")
    if columnas is None:
        columnas = archivo.adivinar(campos, titulos, datos.get("recuerda"))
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
    if tipo == "comparar":
        r = comparar.leer(usuario.empresa, bodega, van)
        return comparar.en_archivo(r) if datos.get("bajar") is True else {**base, **comparar.en_pantalla(r)}
    return {**base, **pasar(usuario, tipo, bodega, van, datos, datos.get("importar") is True)}


def planilla(request, tipo):
    """Exemplo para baixar. Não tem dado de ninguém, por isso não pede sessão."""
    if tipo not in DE_LA_PANTALLA:
        raise Http404
    usar_el_de(request)
    de, (columnas, *filas) = DE_LA_PANTALLA[tipo], DE_LA_PANTALLA[tipo].EJEMPLO
    return descargar("xlsx", t(de.TITULO), [t(de.CAMPOS[k][0]) for k in columnas], ["texto"] * len(columnas), filas)


rutas = [
    path("importar", ruta(POST=importar)),
    path("planilla/<slug:tipo>.xlsx", planilla),
]
