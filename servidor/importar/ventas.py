"""Vendas do dia feitas em outro sistema. O mesmo arquivo duas vezes não vende duas vezes."""
import hashlib
import json
import uuid
from datetime import datetime, time
from decimal import ROUND_HALF_UP, Decimal

from django.db.models import Sum
from django.utils import timezone

from ..models import Documento, Linea, Saldo
from ..nucleo import validar as v
from ..nucleo.idioma import t
from ..nucleo.validar import Aviso, bonito
from . import archivo as celda
from .archivo import MAX_FILAS
from .comun import POR_DOCUMENTO, documentos, mapas

_ESPACIO = uuid.UUID("6f0f6b0e-3c1e-4a57-9d0a-5d1f0c7a2b11")
# campo -> (nome na tela, títulos que costumam aparecer nas planilhas)
CAMPOS = {
    "codigo": ("Código o SKU", "codigodebarra codigodebarras codigobarra codigobarras codbarra codbarras ean barcode sku codigo codigointerno cod referencia codigoproducto codigoproduto code itemcode productcode"),
    "cantidad": ("Cantidad vendida", "cantidad cant unidades vendidas cantidadvendida qty quantidade qtd quantidadevendida quantity sold quantitysold"),
    "precio": ("Precio con IVA", "precio pvp precioventa preciounitario preciobruto precioconiva preco precovenda precodevenda price saleprice sellingprice"),
}
OBLIGATORIOS = ("codigo", "cantidad")
TITULO = "Ventas"
EJEMPLO = [["codigo", "cantidad", "precio"], ["7800001000019", 6, 1990], ["ACE01", 2, 1990]]


def leer(empresa, usuario, bodega, filas, datos, grabar):
    _, por_sku, por_codigo = mapas(empresa)
    dia = v.dia(datos["fecha"], "las ventas") if datos.get("fecha") else timezone.localdate()
    atras = (timezone.localdate() - dia).days
    if not 0 <= atras <= 29:
        raise Aviso("Solo se importan ventas de los últimos 30 días.")
    problemas, juntas, huella = [], {}, []
    for n, f in filas:
        try:
            codigo, cantidad = celda.codigo(f.get("codigo")), celda.numero(f.get("cantidad"))
            precio = celda.precio(f.get("precio"))
            huella.append([codigo, str(cantidad), str(precio)])
            if not codigo:
                raise Aviso("falta el código")
            p, factor = por_codigo.get(codigo) or (por_sku.get(codigo.lower()), 1)
            if not p:
                raise Aviso(t("no existe el código {codigo}", codigo=codigo))
            if not cantidad:
                raise Aviso("cantidad vacía")
            if cantidad < 0:
                raise Aviso("cantidad negativa: registra la devolución aparte")
            cantidad = (cantidad * factor).quantize(v.MIL, ROUND_HALF_UP)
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

    # O mesmo conteúdo no mesmo dia é o mesmo arquivo, ainda que o nome mude. «otra» diz que são outras vendas.
    otra = str(v.clave_unica(datos["otra"])) if datos.get("otra") else ""
    marca = json.dumps([empresa.pk, bodega.pk, dia.isoformat(), otra, sorted(huella)])
    semilla = uuid.uuid5(_ESPACIO, hashlib.sha256(marca.encode()).hexdigest())
    ya, previos, vueltas = _ya_importadas(empresa, semilla)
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
         "documentos_previos": [{"id": d.pk, "tipo": d.tipo, "numero": d.numero} for d in previos]}
    if not grabar or not nuevas:
        return r
    ahora = timezone.now()
    fecha = ahora if not atras else timezone.make_aware(datetime.combine(dia, time(23, 59)))
    lineas = [{"producto": x["p"].pk, "cantidad": str(x["n"]), "precio": v.redondear(x["total"] / x["n"])} for x in nuevas]
    # sin_senal: a venda já aconteceu no outro sistema. Recusar não traz a mercadoria de volta.
    r["documentos"] = documentos(usuario, bodega, "SALIDA", "VENTA", lineas,
                                  uuid.uuid5(semilla, f"vuelta {vueltas}"),
                                  sin_senal=True, fecha=fecha.isoformat())
    r["hecho"] = True
    return r


def _ya_importadas(empresa, semilla):
    """O que este arquivo já gravou: produtos, documentos e quantas vezes, contando o que depois foi anulado."""
    docs, vueltas = [], 0
    while True:
        marca = uuid.uuid5(semilla, f"vuelta {vueltas}")
        uids = [uuid.uuid5(marca, str(i)) for i in range(0, MAX_FILAS, POR_DOCUMENTO)]
        de_esta = list(Documento.objects.filter(empresa=empresa, uid__in=uids))
        if not de_esta:
            break
        docs += [d for d in de_esta if d.estado == Documento.CERRADO]
        vueltas += 1
    productos = set(Linea.objects.filter(documento__in=docs).values_list("producto_id", flat=True))
    return productos, docs, vueltas
