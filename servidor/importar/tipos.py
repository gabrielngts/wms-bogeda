"""Os tipos que se importam e o caminho que todos seguem. A planilha e a API passam por aqui."""
from django.db import transaction

from ..nucleo.base import anotar, turno
from . import compras, contactos, productos, ventas

# Cada tipo traz TITULO, CAMPOS, OBLIGATORIOS, EJEMPLO e leer(). Um tipo novo é um arquivo novo.
TIPOS = {"productos": productos, "contactos": contactos, "compras": compras, "ventas": ventas}


def pasar(usuario, tipo, bodega, filas, datos, grabar):
    """`filas`: [(número, {campo: célula})]. Sem `grabar`, só diz o que aconteceria.

    Uma linha com problema fica de fora e volta com o motivo. As outras entram.
    """
    with transaction.atomic():
        r = {"hecho": False, **TIPOS[tipo].leer(turno(usuario), usuario, bodega, filas, datos, grabar)}
        r["problemas"].sort(key=lambda p: p["fila"])
        r["total_problemas"], r["problemas"] = len(r["problemas"]), r["problemas"][:200]
        if r["hecho"]:
            anotar(usuario, "importar", usuario.empresa,
                   despues={"tipo": tipo, **{k: r.get(k) for k in ("correctos", "total_problemas", "documentos")}})
    return r
