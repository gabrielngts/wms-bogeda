"""Os relatórios pela rede: a lista, o resultado, o arquivo, e os que cada pessoa guarda."""
from dataclasses import replace

from django.urls import path
from django.utils import timezone

from ..models import Informe as Guardado
from ..nucleo import validar as v
from ..nucleo.base import mio, otro_igual
from ..nucleo.http import mueve, ruta, todos
from ..nucleo.idioma import t
from ..nucleo.planilla import TIPOS, descargar
from ..nucleo.validar import Aviso
from . import consulta
from .fuentes import FUENTES
from .listos import CATEGORIAS, LISTOS

MIOS = 50


def buscar(usuario, clave):
    """Um pronto pelo nome, ou um próprio pelo número. O que a pessoa não pode ver, para ela não existe."""
    if clave.isascii() and clave.isdigit():
        informe = _propio(usuario, mio(usuario, Guardado.objects.filter(usuario=usuario), int(clave), "Ese informe"))
    else:
        informe = LISTOS.get(clave) and replace(LISTOS[clave], clave=clave)
    if not informe or not consulta.se_ve(usuario, informe):
        raise Aviso("Ese informe no existe.", 404)
    return informe


def _propio(usuario, g):
    """O pronto de onde nasceu, com o que a pessoa mudou. Se uma coluna deixou de existir, sai sem ela."""
    base = LISTOS.get(g.base)
    if not base:
        return None
    base = replace(base, base=g.base)
    d, fuente = g.definicion, FUENTES[base.fuente]
    return replace(
        base, nombre=g.nombre, clave=str(g.pk), mio=True, orden=d["orden"], junta=d["junta"],
        columnas=tuple(k for k in d["columnas"] if k in fuente.columnas),
        filtros=tuple(k for k in d["filtros"] if k in fuente.filtros and k not in base.fijos),
        valores={**{k: x for k, x in d["valores"].items() if k in fuente.filtros}, **base.fijos})


def ver_en_lista(i):
    return {"clave": i.clave, "nombre": i.nombre if i.mio else t(i.nombre), "ayuda": t(i.ayuda), "categoria": i.categoria, "mio": i.mio}


def visibles(usuario):
    listos = [replace(i, clave=k) for k, i in LISTOS.items()]
    propios = [_propio(usuario, g) for g in Guardado.objects.filter(usuario=usuario).order_by("nombre")]
    return [i for i in [*listos, *propios] if i and consulta.se_ve(usuario, i)]


@todos
def ver_informes(request, datos):
    return {"filas": [ver_en_lista(i) for i in visibles(request.user)],
            "categorias": [[k, t(n)] for k, n in CATEGORIAS.items()]}


def _pedido(request, datos, clave):
    informe = consulta.cambiar(request.user, buscar(request.user, clave),
                               {k: datos[k] for k in ("columnas", "orden", "junta") if k in datos})
    return informe, v.texto(datos.get("q"), "la búsqueda", 80)


def titulo(informe, k, c):
    return t(informe.nombres.get(k, c.nombre))


@todos
def ver_informe(request, datos, clave):
    u = request.user
    informe, q = _pedido(request, datos, clave)
    r = consulta.ejecutar(u, informe, datos, consulta.EN_PANTALLA, q)
    todas, de = consulta.columnas_de(u, informe), LISTOS[informe.base or informe.clave]
    return {
        **ver_en_lista(informe), "orden": informe.orden, "junta": informe.junta,
        "columnas": [{"k": k, "nombre": titulo(informe, k, c), "tipo": _tipo(k, c, r["valores"]),
                      "va_a": {"p.id": "productos", "d.id": "documentos"}.get(c.de) if u.rol != u.CONSULTA or c.de == "p.id" else None}
                     for k, c in r["columnas"].items()],
        "todas": [{"k": k, "nombre": titulo(informe, k, c), "solo_junta": c.solo_junta} for k, c in todas.items()],
        "filtros": consulta.filtros_de(u, informe, r["valores"]),
        "otros_filtros": [{"k": k, "nombre": t(f.nombre)} for k, f in FUENTES[informe.fuente].filtros.items()
                          if k in de.filtros or k not in informe.fijos and k != "cada"],
        "filas": r["filas"], "total": r["total"], "totales": r["totales"], "hora": timezone.now(),
    }


def _tipo(k, c, valores):
    return "mes" if k == "cada" and valores.get("cada") == "month" else c.tipo


@todos
def bajar_informe(request, datos, clave, formato):
    informe, q = _pedido(request, datos, clave)
    r = consulta.ejecutar(request.user, informe, datos, consulta.EN_ARCHIVO, q)
    return archivo(informe, r, formato)


def pedido_fijo(usuario, clave, crudo):
    """O que um enlace guarda do relatório que está na tela. Se não se monta, não se guarda."""
    informe = buscar(usuario, clave)
    if not isinstance(crudo, dict) or not all(isinstance(x, str) for x in crudo.values()):
        raise Aviso("Revisa los filtros.")
    pedido = {k: x for k, x in crudo.items() if k in ("columnas", "orden", "junta", "q", *informe.filtros)}
    informe = consulta.cambiar(usuario, informe, {k: pedido[k] for k in ("columnas", "orden", "junta") if k in pedido})
    consulta.montar(usuario, informe, consulta.valores_de(usuario, informe, pedido), v.texto(pedido.get("q"), "la búsqueda", 80))
    return pedido


def archivo(informe, r, formato, maquina=False):
    v.opcion(formato, TIPOS, "Ese formato no existe.")
    if r["total"] > consulta.EN_ARCHIVO:
        raise Aviso(t("Son {n} filas y un archivo lleva hasta {maximo}. Elige un período más corto o una bodega.",
                      n=v.bonito(r["total"]), maximo=v.bonito(consulta.EN_ARCHIVO)), 422)
    columnas = r["columnas"]
    filas = [[x[0] if isinstance(x, list) else x for x in f] for f in r["filas"]]
    nombre = f"{informe.nombre if informe.mio else t(informe.nombre)} {timezone.localdate():%Y-%m-%d}"
    return descargar(formato, nombre, [titulo(informe, k, c) for k, c in columnas.items()],
                     [_tipo(k, c, r["valores"]) for k, c in columnas.items()], filas, maquina)


# ---------------------------------------------------------------- os próprios


def _definicion(usuario, base, datos):
    informe = consulta.cambiar(usuario, base, {k: datos[k] for k in ("columnas", "orden", "junta", "filtros") if k in datos})
    puestos, filtros = datos.get("valores", {}), FUENTES[base.fuente].filtros
    if not isinstance(puestos, dict):
        raise Aviso("Revisa los filtros.")
    # Também se guarda o valor de um filtro que já não se pergunta: fica fixo.
    valores = {k: x for k, x in {**base.valores, **puestos}.items() if k in filtros and k not in base.fijos and x not in (None, "")}
    informe = replace(informe, valores={**valores, **base.fijos})
    consulta.montar(usuario, informe, consulta.valores_de(usuario, informe, {}))  # se não se monta, não se guarda
    return {"columnas": list(informe.columnas), "filtros": list(informe.filtros), "valores": valores,
            "orden": informe.orden, "junta": informe.junta}


def _nombre(usuario, datos, este=None):
    nombre = v.texto(datos.get("nombre"), "el nombre", 60, obligatorio=True)
    if otro_igual(usuario, Guardado.objects.filter(usuario=usuario), este, nombre__iexact=nombre):
        raise Aviso("Ya tienes un informe con ese nombre.", 409)
    return nombre


@mueve
def crear_informe(request, datos):
    u = request.user
    de = buscar(u, v.texto(datos.get("de"), "el informe", 40, obligatorio=True))
    if Guardado.objects.filter(usuario=u).count() >= MIOS:
        raise Aviso("Ya tienes 50 informes. Borra uno que no uses.", 409)
    g = Guardado.objects.create(empresa_id=u.empresa_id, usuario=u, nombre=_nombre(u, datos), base=de.base or de.clave,
                                definicion=_definicion(u, de, datos))
    return ver_en_lista(_propio(u, g)), 201


@mueve
def cambiar_informe(request, datos, clave):
    u = request.user
    de = buscar(u, clave)
    if not de.mio:
        raise Aviso("Los informes listos no se cambian. Guárdalo con otro nombre.", 409)
    g = Guardado.objects.get(pk=int(clave))
    if "nombre" in datos:
        g.nombre = _nombre(u, datos, g)
    g.definicion = _definicion(u, de, datos)
    g.save()
    return ver_en_lista(_propio(u, g))


@mueve
def borrar_informe(request, datos, clave):
    u = request.user
    if not (clave.isascii() and clave.isdigit()):
        buscar(u, clave)
        raise Aviso("Los informes listos no se cambian. Guárdalo con otro nombre.", 409)
    mio(u, Guardado.objects.filter(usuario=u), int(clave), "Ese informe").delete()
    return {}


rutas = [
    path("informes", ruta(GET=ver_informes, POST=crear_informe)),
    path("informes/<slug:clave>", ruta(GET=ver_informe, PATCH=cambiar_informe, DELETE=borrar_informe)),
    path("informes/<slug:clave>.<slug:formato>", ruta(GET=bajar_informe)),
]
