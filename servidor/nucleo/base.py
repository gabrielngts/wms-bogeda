"""O que toda área usa: a vez da empresa, buscar só o que é dela, anotar o que mudou."""
import json
from datetime import datetime
from decimal import Decimal

from django.db import connection
from django.db.models import Model
from django.utils import timezone

from ..models import Bodega, Empresa, Producto, Registro
from . import validar as v
from .idioma import t
from .validar import Aviso


class Json(json.JSONEncoder):
    def default(self, o):
        if isinstance(o, Decimal):
            return int(o) if o == o.to_integral_value() else float(o)
        if isinstance(o, datetime):
            return timezone.localtime(o).isoformat(timespec="seconds")
        if hasattr(o, "isoformat"):
            return o.isoformat()
        if isinstance(o, Model):
            return o.pk
        return super().default(o)


# Para comparar o que se escreve sem acento, com o de cada idioma: em SQL e em Python.
LIMPIO = "translate(lower({}), 'áéíóúüñàâãêôõç', 'aeiouunaaaeooc')"
SIN_TILDES = str.maketrans("áéíóúüñàâãêôõç", "aeiouunaaaeooc")


def filas(sql, **p):
    """Uma consulta escrita à mão. Cada linha vira um dicionário."""
    with connection.cursor() as c:
        c.execute(sql, p)
        nombres = [x.name for x in c.description]
        return [dict(zip(nombres, f)) for f in c.fetchall()]


# ---------------------------------------------------------------- um de cada vez


def turno(usuario):
    """Trava a linha da empresa. Quem escreve produto ou saldo passa por aqui, um de cada vez."""
    return Empresa.objects.select_for_update(no_key=True).get(pk=usuario.empresa_id)


def tocar(empresa, ids):
    """Marca os produtos que mudaram. Só vale com a empresa travada: assim a versão nunca pula."""
    empresa.version += 1
    empresa.save(update_fields=["version"])
    Producto.objects.filter(pk__in=set(ids)).update(version=empresa.version)


# ---------------------------------------------------------------- só o que é da empresa


def mio(usuario, objetos, pk, que):
    """Busca só dentro da empresa de quem pede. De outra empresa, não existe."""
    obj = objetos.filter(empresa_id=usuario.empresa_id, pk=pk).first()
    if not obj:
        raise Aviso(t("{que} no existe.", que=t(que)), 404)
    return obj


def otro_igual(usuario, objetos, este=None, **campo):
    """Outro da mesma empresa com o mesmo valor."""
    return objetos.filter(empresa_id=usuario.empresa_id, **campo).exclude(pk=este and este.pk).first()


def bodega_de(usuario, pk, campo="la bodega", normal=True):
    b = mio(usuario, Bodega.objects.filter(activa=True), v.entero(pk, campo), "Esa bodega")
    if normal and b.tipo != Bodega.NORMAL:
        raise Aviso("Esa bodega no existe.", 404)
    return b


def bodega_actual(usuario, datos):
    """A que a tela mandou. Sem ela, a primeira."""
    if datos.get("bodega") not in (None, ""):
        return bodega_de(usuario, datos["bodega"])
    return Bodega.objects.filter(empresa_id=usuario.empresa_id, activa=True, tipo=Bodega.NORMAL).first()


# ---------------------------------------------------------------- o que mudou


def anotar(usuario, accion, obj, antes=None, despues=None):
    Registro.objects.create(
        empresa_id=usuario.empresa_id, usuario=usuario, accion=accion,
        objeto=obj._meta.db_table, objeto_id=obj.pk, antes=antes, despues=despues,
    )


def cambiar(usuario, obj, cambios):
    """Aplica o que mudou e guarda o antes e o depois."""
    antes = {k: getattr(obj, k) for k in cambios if getattr(obj, k) != cambios[k]}
    if not antes:
        return
    for k in antes:
        setattr(obj, k, cambios[k])
    obj.save(update_fields=list(antes))
    limpio = lambda d: json.loads(json.dumps(d, cls=Json))  # noqa: E731
    anotar(usuario, "cambio", obj, limpio(antes), limpio({k: cambios[k] for k in antes}))


def sin_costo(usuario, d):
    """Só o admin recebe custo. Quem não pode nem vê o campo na resposta."""
    if not usuario.es_admin:
        for campo in ("costo", "margen", "valor"):
            d.pop(campo, None)
    return d


def ver(obj, campos):
    return {k: getattr(obj, k) for k in campos}
