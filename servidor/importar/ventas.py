"""Vendas do dia feitas em outro sistema. O mesmo arquivo duas vezes não vende duas vezes."""
from datetime import datetime, time
from decimal import ROUND_HALF_UP, Decimal

from django.db.models import Sum
from django.utils import timezone

from ..models import Documento, Linea, Saldo
from ..nucleo import validar as v
from ..nucleo.idioma import t
from ..nucleo.validar import Aviso, bonito
from . import archivo as celda
from .comun import CODIGO, cuando, dia_de, documentos, mapas, producto_de, semilla_de, ya_importado

# campo -> (nome na tela, títulos que costumam aparecer nas planilhas)
CAMPOS = {
    "codigo": ("Código o SKU", CODIGO),
    "cantidad": ("Cantidad vendida", "cantidad cant unidades vendidas cantidadvendida qty quantidade qtd quantidadevendida quantity sold quantitysold"),
    "precio": ("Precio con IVA", "precio pvp precioventa preciounitario preciobruto precioconiva preco precovenda precodevenda price saleprice sellingprice"),
}
OBLIGATORIOS = ("codigo", "cantidad")
TITULO = "Ventas"
EJEMPLO = [["codigo", "cantidad", "precio"], ["7800001000019", 6, 1990], ["ACE01", 2, 1990]]


def leer(empresa, usuario, bodega, filas, datos, grabar):
    mapa, dia = mapas(empresa), dia_de(datos, "Solo se importan ventas de los últimos 30 días.")
    problemas, juntas, huella = [], {}, []
    for n, f in filas:
        try:
            codigo, cantidad = celda.codigo(f.get("codigo")), celda.numero(f.get("cantidad"))
            precio = celda.precio(f.get("precio"))
            huella.append([codigo, str(cantidad), str(precio)])
            p, factor = producto_de(mapa, codigo)
            if cantidad is None:
                raise Aviso("cantidad vacía")
            if cantidad < 0:
                raise Aviso("cantidad negativa: registra la devolución aparte")
            cantidad = (cantidad * factor).quantize(v.MIL, ROUND_HALF_UP)
            if not cantidad:
                raise Aviso("cantidad vacía")
            if p.unidad == "UN" and cantidad % 1:
                raise Aviso(t("{nombre} se vende en unidades enteras", nombre=p.nombre))
            if precio is not None and precio < 0:
                raise Aviso("precio negativo")
            x = juntas.setdefault(p.pk, {"p": p, "n": Decimal(0), "total": Decimal(0), "filas": 0})
            x["n"] += cantidad
            x["filas"] += 1
            x["total"] += cantidad * (p.precio if precio is None else precio / factor)
        except Aviso as a:
            problemas.append({"fila": n, "texto": a.texto})

    semilla, previos = ya_importado(empresa, semilla_de(empresa, bodega, dia, datos, sorted(huella)))
    ya = set(Linea.objects.filter(documento__in=previos).values_list("producto_id", flat=True))
    repetidas = [x for pid, x in juntas.items() if pid in ya]
    nuevas = [x for pid, x in juntas.items() if pid not in ya]

    saldos = dict(Saldo.objects.filter(bodega=bodega, producto__in=[x["p"] for x in nuevas])
                  .values_list("producto_id").annotate(n=Sum("cantidad")))
    negativos = [t("{nombre}: hay {hay}, se vendieron {n}", nombre=x["p"].nombre, n=bonito(x["n"]),
                   hay=bonito(saldos.get(x["p"].pk, 0)))
                 for x in nuevas if x["n"] > saldos.get(x["p"].pk, 0)]
    # Contado nesse dia ou depois: o que se vendeu antes da contagem já não estava lá.
    contados = Linea.objects.filter(
        documento__tipo=Documento.CONTEO, documento__bodega=bodega, producto__in=[x["p"] for x in nuevas],
        documento__estado__in=[Documento.PENDIENTE, Documento.CERRADO],
        contado_en__gte=timezone.make_aware(datetime.combine(dia, time.min)),
    ).values_list("producto_id", flat=True).distinct().count()
    r = {"contados": contados, "correctos": sum(x["filas"] for x in nuevas), "productos": len(nuevas),
         "unidades": sum(x["n"] for x in nuevas), "total": v.redondear(sum((x["total"] for x in nuevas), Decimal(0))),
         "negativos": negativos[:50], "ya_importados": len(repetidas), "problemas": problemas,
         "documentos_previos": _enlaces(previos), "otras_del_dia": [] if previos or datos.get("otra") else _enlaces(_del_dia(bodega, dia))}
    if not grabar or not nuevas:
        return r
    lineas = [{"producto": x["p"].pk, "cantidad": str(x["n"]), "precio": (x["total"] / x["n"]).quantize(v.DIEZMIL, ROUND_HALF_UP)} for x in nuevas]
    # sin_senal: a venda já aconteceu no outro sistema. Recusar não traz a mercadoria de volta.
    r["documentos"] = documentos(usuario, bodega, "SALIDA", "VENTA", lineas,
                                  semilla, datos.get("nota"), **{**cuando(dia), "sin_senal": True})
    r["hecho"] = True
    return r


def _enlaces(docs):
    return [{"id": d.pk, "tipo": d.tipo, "numero": d.numero} for d in docs]


def _del_dia(bodega, dia):
    """O que já se importou desse dia. Um arquivo corrigido é outro conteúdo: se entra inteiro, desconta duas vezes.

    O uid de uma importação é calculado, versão 5. O de um aparelho é ao acaso, versão 4.
    """
    hechas = Documento.objects.filter(bodega=bodega, motivo="VENTA", estado=Documento.CERRADO, fecha__date=dia)
    return [d for d in hechas.only("uid", "tipo", "numero").order_by("id") if d.uid.version == 5][:20]
