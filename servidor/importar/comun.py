"""O que os dois tipos de importação usam."""
import uuid

from ..models import Codigo, Producto
from ..nucleo import validar as v
from ..nucleo.idioma import t
from ..stock import motor

POR_DOCUMENTO = 500


def mapas(empresa):
    productos = {p.pk: p for p in Producto.objects.filter(empresa=empresa)}
    por_sku = {p.sku.lower(): p for p in productos.values()}
    por_codigo = {}
    for c, pid, f in Codigo.objects.filter(empresa=empresa).values_list("codigo", "producto_id", "factor"):
        por_codigo.update(dict.fromkeys(v.mismo_codigo(c), (productos[pid], f)))
    return productos, por_sku, por_codigo


def documentos(usuario, bodega, tipo, motivo, lineas, semilla, **extra):
    r = []
    for i in range(0, len(lineas), POR_DOCUMENTO):
        doc, _ = motor.registrar(usuario, {
            "uid": str(uuid.uuid5(semilla, str(i))), "tipo": tipo, "motivo": motivo, "bodega": bodega.pk,
            "lineas": lineas[i:i + POR_DOCUMENTO], "nota": t("Importado desde Excel"), **extra,
        })
        r.append({"id": doc.pk, "tipo": doc.tipo, "numero": doc.numero})
    return r
