"""Uma planilha ao lado do estoque: o que cuadra, o que não, e o que só está em um dos dois. Só lê, nunca grava."""
from decimal import ROUND_HALF_UP, Decimal

from django.db.models import Sum
from django.utils import timezone

from ..models import Saldo
from ..nucleo import validar as v
from ..nucleo.idioma import t
from ..nucleo.planilla import descargar
from ..nucleo.validar import Aviso
from . import archivo as celda
from .comun import CODIGO, mapas, producto_de

# campo -> (nome na tela, títulos que costumam aparecer nas planilhas)
CAMPOS = {
    "codigo": ("Código o SKU", CODIGO),
    "cantidad": ("Cantidad", "cantidad cant stock existencia existencias saldo unidades stockactual inventario conteo contado contada fisico "
                             "estoque quantidade qtd quantity qty onhand inventory count counted"),
    "nombre": ("Nombre", "nombre producto descripcion articulo detalle item glosa nome descricao produto artigo name product description title"),
}
OBLIGATORIOS = ("codigo", "cantidad")
TITULO = "Planilla para comparar"
EJEMPLO = [["codigo", "cantidad", "nombre"], ["7800001000019", 24, "Aceite 1 L"], ["ACE01", 6, "Aceite 1 L"]]
GRUPOS = ("cuadran", "distintos", "solo_planilla", "solo_app")
EN_PANTALLA = 200  # de cada grupo; o arquivo leva todas


def leer(empresa, bodega, filas):
    """{grupo: [{id, nombre, codigo, planilla, app}], "problemas": [...]}. Uma célula sem quantidade vale zero."""
    mapa, problemas, suma, sueltas = mapas(empresa), [], {}, []
    for n, f in filas:
        try:
            codigo, cantidad = celda.codigo(f.get("codigo")), celda.numero(f.get("cantidad")) or Decimal(0)
            if not codigo:
                raise Aviso("falta el código")
        except Aviso as a:
            problemas.append({"fila": n, "texto": a.texto})
            continue
        try:
            p, factor = producto_de(mapa, codigo)
            suma[p.pk] = suma.get(p.pk, 0) + (cantidad * factor).quantize(v.MIL, ROUND_HALF_UP)
        except Aviso:  # o app não conhece o código: é justo o que se quer saber
            nombre = " ".join(celda.como_texto(f.get("nombre")).split())[:160]
            sueltas.append({"id": None, "nombre": nombre, "codigo": codigo, "planilla": cantidad, "app": None})
    saldos = dict(Saldo.objects.filter(empresa=empresa, bodega=bodega).values_list("producto_id").annotate(n=Sum("cantidad")))
    productos = mapa[0]

    def fila(pid):
        p = productos[pid]
        return {"id": pid, "nombre": p.nombre, "codigo": p.sku, "planilla": suma.get(pid), "app": saldos.get(pid, Decimal(0))}

    comparadas = [fila(pid) for pid in suma]
    r = {"cuadran": [x for x in comparadas if x["planilla"] == x["app"]],
         "distintos": sorted((x for x in comparadas if x["planilla"] != x["app"]), key=lambda x: -abs(x["app"] - x["planilla"])),
         "solo_planilla": sueltas, "solo_app": [fila(pid) for pid, n in saldos.items() if n and pid not in suma]}
    for k in ("cuadran", "solo_app"):
        r[k].sort(key=lambda x: x["nombre"].lower())
    return {**r, "problemas": problemas}


def en_pantalla(r):
    return {"grupos": {k: {"total": len(r[k]), "filas": r[k][:EN_PANTALLA] if k != "cuadran" else []} for k in GRUPOS},
            "correctos": sum(len(r[k]) for k in GRUPOS), "total_problemas": len(r["problemas"]), "problemas": r["problemas"][:200]}


def en_archivo(r):
    nombres = {"distintos": t("No cuadra"), "solo_planilla": t("Solo en la planilla"), "solo_app": t("Solo en la app"), "cuadran": t("Cuadra")}
    filas = [[nombre, x["nombre"], x["codigo"], x["planilla"], x["app"], (x["app"] or 0) - (x["planilla"] or 0)]
             for k, nombre in nombres.items() for x in r[k]]
    return descargar("xlsx", f"{t('Comparación')} {timezone.localdate():%Y-%m-%d}",
                     [t("Resultado"), t("Producto"), t("Código"), t("Planilla"), t("App"), t("Diferencia")],
                     ["clave", "texto", "texto", "numero", "numero", "numero"], filas)
