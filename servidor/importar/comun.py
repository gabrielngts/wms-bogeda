"""O que mais de um tipo de importação usa."""
import hashlib
import json
import uuid
from datetime import datetime, time

from django.utils import timezone

from ..models import Codigo, Documento, Producto
from ..nucleo import validar as v
from ..nucleo.idioma import t
from ..nucleo.validar import Aviso
from ..stock import motor
from .archivo import MAX_FILAS

POR_DOCUMENTO = 500
_ESPACIO = uuid.UUID("6f0f6b0e-3c1e-4a57-9d0a-5d1f0c7a2b11")
# Os títulos com que as planilhas chamam o código de um produto.
CODIGO = ("codigodebarra codigodebarras codigobarra codigobarras codbarra codbarras ean barcode sku codigo codigointerno cod "
          "referencia codigoproducto codigoproduto code itemcode productcode")


def mapas(empresa):
    productos = {p.pk: p for p in Producto.objects.filter(empresa=empresa)}
    por_sku = {p.sku.lower(): p for p in productos.values()}
    por_codigo = {}
    for c, pid, f in Codigo.objects.filter(empresa=empresa).values_list("codigo", "producto_id", "factor"):
        por_codigo.update(dict.fromkeys(v.mismo_codigo(c), (productos[pid], f)))
    return productos, por_sku, por_codigo


def producto_de(mapa, codigo):
    """(produto, quantas unidades vale o código)."""
    _, por_sku, por_codigo = mapa
    if not codigo:
        raise Aviso("falta el código")
    p, factor = por_codigo.get(codigo) or (por_sku.get(codigo.lower()), 1)
    if not p:
        raise Aviso(t("no existe el código {codigo}", codigo=codigo))
    return p, factor


# ---------------------------------------------------------------- de que dia, e se já entrou


def dia_de(datos, fuera):
    dia = v.dia(datos["fecha"], "el archivo") if datos.get("fecha") else timezone.localdate()
    if not 0 <= (timezone.localdate() - dia).days <= 29:
        raise Aviso(fuera)
    return dia


def cuando(dia):
    """Hoje é agora. O de outro dia já aconteceu: entra no fim dele, como o que se fez sem sinal."""
    if dia == timezone.localdate():
        return {}
    return {"sin_senal": True, "fecha": timezone.make_aware(datetime.combine(dia, time(23, 59))).isoformat()}


def semilla_de(empresa, bodega, dia, datos, contenido):
    """O mesmo conteúdo no mesmo dia é o mesmo arquivo, ainda que o nome mude. «otra» diz que é outro."""
    otra = str(v.clave_unica(datos["otra"])) if datos.get("otra") else ""
    marca = json.dumps([empresa.pk, bodega.pk, dia.isoformat(), otra, contenido])
    return uuid.uuid5(_ESPACIO, hashlib.sha256(marca.encode()).hexdigest())


def ya_importado(empresa, semilla):
    """(a semente para gravar agora, os documentos que este conteúdo já gravou). O que se anulou pode entrar de novo."""
    docs, vuelta = [], 0
    while True:
        marca = uuid.uuid5(semilla, f"vuelta {vuelta}")
        uids = [uuid.uuid5(marca, str(i)) for i in range(0, MAX_FILAS, POR_DOCUMENTO)]
        de_esta = list(Documento.objects.filter(empresa=empresa, uid__in=uids))
        if not de_esta:
            return marca, docs
        docs += [d for d in de_esta if d.estado == Documento.CERRADO]
        vuelta += 1


def documentos(usuario, bodega, tipo, motivo, lineas, semilla, nota, **extra):
    r = []
    for i in range(0, len(lineas), POR_DOCUMENTO):
        doc, _ = motor.registrar(usuario, {
            "uid": str(uuid.uuid5(semilla, str(i))), "tipo": tipo, "motivo": motivo, "bodega": bodega.pk,
            "lineas": lineas[i:i + POR_DOCUMENTO], "nota": nota or t("Importado desde Excel"), **extra,
        })
        r.append({"id": doc.pk, "tipo": doc.tipo, "numero": doc.numero})
    return r
