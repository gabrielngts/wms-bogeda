"""Os parâmetros da instalação: um texto que se copia e cola, numa tela que só abre com a chave do suporte.

O cliente vê como o app trabalha, mas não muda. Quem vende dá a chave: «bodega soporte CODIGO» mostra a do dia.
"""
import hmac
import time
from decimal import Decimal

from django.db import transaction
from django.urls import path

from ..models import Producto
from ..nucleo import validar as v
from ..nucleo.base import anotar, cambiar, turno
from ..nucleo.freno import fallar, frenar, resumen
from ..nucleo.http import admin, ruta
from ..nucleo.idioma import t
from ..nucleo.validar import Aviso
from ..nucleo.version import clave_de_soporte, instalacion
from ..stock.fichas import abiertos

DURA = 30 * 60  # a tela se fecha sozinha
SI, NO = {"si", "sí", "sim", "yes", "1"}, {"no", "não", "nao", "0"}


def _si_no(x):
    if x.lower() not in SI | NO:
        raise Aviso("Escribe si o no.")
    return x.lower() in SI


def _hasta(tope, decimales=0):
    def leer(x):
        try:
            n = v.numero(x.replace(",", "."), "valor", paso=Decimal(10) ** -decimales)
        except Aviso:
            n = None
        if n is None or n > tope:
            raise Aviso(t("Escribe un número de 0 a {tope}." if decimales else "Escribe un número entero de 0 a {tope}.", tope=v.bonito(tope)))
        return n if decimales else int(n)
    return leer


# título -> {nome: (como se lê, o que faz)}. Parâmetro novo é uma linha aqui e uma coluna em Empresa.
PARAMETROS = {
    "ventas": {
        "iva": (_hasta(100, 2), "IVA en %. También cambia el neto de los documentos ya registrados."),
        "vende_sin_stock": (_si_no, "Vender aunque el stock no alcance: queda en negativo."),
    },
    "funciones": {
        "usa_pedidos": (_si_no, "Pedidos de clientes y compras por llegar."),
        "usa_lotes": (_si_no, "Lotes y vencimiento."),
        "dias_aviso": (_hasta(365), "Con cuántos días se avisa lo que vence."),
    },
    "stock": {
        "bodega_ajusta": (_si_no, "El rol Bodega ajusta el stock y cierra conteos."),
        "tolerancia_conteo": (_hasta(99999, 3), "Al contar, se vuelve a contar si la diferencia pasa de esto. Con 0, siempre."),
    },
    "acceso": {
        "minutos_bloqueo": (_hasta(1440), "Minutos sin uso para pedir el PIN. Con 0, nunca."),
    },
}
LEER = {k: leer for grupo in PARAMETROS.values() for k, (leer, _) in grupo.items()}


def _decir(x):
    if isinstance(x, bool):
        return "si" if x else "no"
    return v.bonito(x).replace(".", "")


def escribir(e):
    """O texto de uma empresa, pronto para copiar para outra."""
    lineas = [f"; Bodega · {e.nombre} · {instalacion(e.pk)}",
              "; " + t("Una línea por parámetro: nombre = valor. Lo que no aparece queda como está.")]
    for titulo, grupo in PARAMETROS.items():
        lineas += ["", f"[{titulo}]"]
        for k, (_, ayuda) in grupo.items():
            lineas += ["; " + t(ayuda), f"{k} = {_decir(getattr(e, k))}"]
    return "\n".join(lineas) + "\n"


def leer(texto):
    """Do texto aos valores. Uma linha errada para tudo, com o número dela: nada fica pela metade."""
    r = {}
    if not isinstance(texto, str) or len(texto) > 10_000:
        raise Aviso("No se entendió el pedido.")
    for n, linea in enumerate(texto.splitlines(), 1):
        linea = linea.strip().lstrip("\ufeff")
        if not linea or linea[0] in ";#[":
            continue
        k, igual, valor = (x.strip() for x in linea.partition("="))
        k = k.lower()
        if not igual or k not in LEER:
            raise Aviso(t("Línea {n}: no existe el parámetro «{nombre}».", n=n, nombre=k[:40]))
        if k in r:
            raise Aviso(t("Línea {n}: «{nombre}» está dos veces.", n=n, nombre=k))
        try:
            r[k] = LEER[k](valor)
        except Aviso as a:
            raise Aviso(t("Línea {n}: {nombre}. {problema}", n=n, nombre=k, problema=a.texto)) from None
    if not r:
        raise Aviso("No hay ningún parámetro en el texto.")
    return r


def _se_puede(e, c):
    """Desligar esconde as telas: não pode sobrar nada preso atrás delas."""
    if c.get("usa_pedidos") is False and abiertos(e.pk).exists():
        raise Aviso("Todavía hay pedidos o compras pendientes. Ciérralos o anúlalos primero.", 409)
    n = Producto.objects.filter(empresa=e, controla_lote=True).count() if c.get("usa_lotes") is False else 0
    if n:
        raise Aviso(t("Hay {n} productos con vencimiento. Quítaselo a cada uno en su ficha primero.", n=n), 409)


# ---------------------------------------------------------------- a tela


@admin
def abrir_soporte(request, datos):
    """Só vale nesta sessão, por meia hora."""
    clave, topes = datos.get("clave"), {resumen(f"soporte {request.user.empresa_id}"): 5}
    frenar(topes)
    limpia = "".join(x for x in clave.upper() if x.isalnum()) if isinstance(clave, str) else ""
    if not hmac.compare_digest(limpia.encode(), clave_de_soporte(request.user.empresa_id).replace("-", "").encode()):
        fallar(topes)
        raise Aviso("Esa clave no sirve. La da el soporte de Bodega y vale solo por hoy.", 403)
    request.session["soporte"] = time.time()
    anotar(request.user, "soporte", request.user.empresa)
    return ver_parametros(request, datos)


def _abierta(request):
    if time.time() - request.session.get("soporte", 0) > DURA:
        raise Aviso("Escribe la clave del soporte.", 403, "soporte")


@admin
def ver_parametros(request, datos):
    _abierta(request)
    return {"texto": escribir(request.user.empresa)}


@admin
def cambiar_parametros(request, datos):
    """Com `probar`, só diz o que mudaria."""
    _abierta(request)
    c = leer(datos.get("texto"))
    with transaction.atomic():
        e = turno(request.user)
        cambios = [{"nombre": k, "antes": _decir(getattr(e, k)), "despues": _decir(x)}
                   for k, x in c.items() if getattr(e, k) != x]
        _se_puede(e, c)
        if not datos.get("probar"):
            cambiar(request.user, e, c)
    return {"texto": escribir(e), "cambios": cambios}


rutas = [
    path("soporte", ruta(POST=abrir_soporte)),
    path("parametros", ruta(GET=ver_parametros, PATCH=cambiar_parametros)),
]
