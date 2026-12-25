"""Do relatório ao resultado: confere o que a pessoa pediu, monta o SQL com as peças de fuentes.py e o executa."""
import re
from dataclasses import replace
from datetime import date, timedelta

from django.db import OperationalError, connection, transaction
from django.utils import timezone

from ..models import Bodega, Contacto, Producto
from ..nucleo import validar as v
from ..nucleo.base import LIMPIO, SIN_TILDES
from ..nucleo.idioma import t
from ..nucleo.validar import Aviso
from .fuentes import CLAVES, DOCUMENTOS, FUENTES

EN_PANTALLA, EN_ARCHIVO, SEGUNDOS = 1000, 20_000, 10
PERIODOS = {"1": "Hoy", "7": "Últimos 7 días", "30": "Últimos 30 días", "90": "Últimos 90 días", "mes": "Este mes",
            "mes_pasado": "El mes pasado", "ano": "Este año", "ano_pasado": "El año pasado"}


# ---------------------------------------------------------------- o que esta pessoa pode ver


def se_ve(usuario, informe):
    return usuario.rol in informe.roles and (not informe.si or getattr(usuario.empresa, informe.si))


def columnas_de(usuario, informe):
    """As que existem para esta pessoa com as linhas soltas ou juntas."""
    varias = _bodegas(usuario, True).count() > 1
    return {k: c for k, c in FUENTES[informe.fuente].columnas.items()
            if (usuario.es_admin or not c.costo) and (varias or k not in ("bodega", "destino"))}


def cambiar(usuario, informe, cambios):
    """O mesmo relatório com outras colunas, ordem ou filtros. Vale para olhar uma vez e para guardar."""
    fuente, hay = FUENTES[informe.fuente], columnas_de(usuario, informe)
    nuevo = {}
    if "junta" in cambios:
        nuevo["junta"] = cambios["junta"] in (True, "1")
    junta = nuevo.get("junta", informe.junta)
    if "columnas" in cambios:
        pide = _nombres(cambios["columnas"], hay, "Elige columnas de la lista.")
        nuevo["columnas"] = tuple(k for k in pide if junta or not hay[k].solo_junta)
        if not nuevo["columnas"]:
            raise Aviso("Elige al menos una columna.")
    if "orden" in cambios:
        nuevo["orden"] = v.texto(cambios["orden"], "el orden", 40)
    if "filtros" in cambios:
        nuevo["filtros"] = tuple(_nombres(cambios["filtros"], fuente.filtros.keys() - informe.fijos.keys(), "Elige filtros de la lista."))
    return replace(informe, **nuevo)


def _nombres(crudo, hay, mensaje):
    lista = crudo.split(",") if isinstance(crudo, str) else crudo
    if not isinstance(lista, list) or not all(isinstance(k, str) for k in lista):
        raise Aviso(mensaje)
    lista = list(dict.fromkeys(k for k in lista if k))
    if any(k not in hay for k in lista):
        raise Aviso(mensaje)
    return lista


# ---------------------------------------------------------------- filtros


def valores_de(usuario, informe, pedido):
    """O valor de cada filtro: o fixo do relatório ou o que a pessoa escolheu entre os que ele pergunta."""
    r = {**informe.valores, **{k: pedido[k] for k in informe.filtros if k in pedido}}
    if r.get("vence_en") == "aviso":
        r["vence_en"] = usuario.empresa.dias_aviso
    if r.get("bodega") == "primera" or (informe.fuente == "productos" and not r.get("bodega")):
        r["bodega"] = _bodegas(usuario, True).values_list("pk", flat=True).first()
    return {k: leer(FUENTES[informe.fuente].filtros[k], x) for k, x in r.items() if x not in (None, "")}


def leer(filtro, crudo):
    if filtro.tipo == "opciones":
        return v.opcion(crudo, filtro.opciones, t("Revisa el filtro {nombre}.", nombre=t(filtro.nombre)))
    if filtro.tipo == "categoria":
        return v.texto(crudo, filtro.nombre, 60)
    if filtro.tipo == "periodo":
        fechas_de(crudo)
        return crudo
    n = v.entero(crudo, filtro.nombre)
    if filtro.tipo == "numero" and n > 3650:
        raise Aviso(t("Revisa el filtro {nombre}.", nombre=t(filtro.nombre)))
    return n


def fechas_de(periodo):
    """«30», «mes» ou «2026-12-01_2026-12-24» -> (primeiro dia, dia seguinte ao último)."""
    hoy = timezone.localdate()
    if not isinstance(periodo, str):
        raise Aviso("Revisa el período.")
    if periodo.isdigit() and periodo in PERIODOS:
        return hoy - timedelta(int(periodo) - 1), hoy + timedelta(1)
    primero = hoy.replace(day=1)
    if periodo in PERIODOS:
        return {"mes": (primero, hoy + timedelta(1)),
                "mes_pasado": ((primero - timedelta(1)).replace(day=1), primero),
                "ano": (date(hoy.year, 1, 1), hoy + timedelta(1)),
                "ano_pasado": (date(hoy.year - 1, 1, 1), date(hoy.year, 1, 1))}[periodo]
    if not re.fullmatch(r"[\d-]{10}_[\d-]{10}", periodo):
        raise Aviso("Revisa el período.")
    desde, hasta = (v.dia(x, "el período") for x in periodo.split("_"))
    if hasta < desde:
        raise Aviso("La primera fecha va antes que la última.")
    return desde, hasta + timedelta(1)


def _bodegas(usuario, normales=False):
    r = Bodega.objects.filter(empresa_id=usuario.empresa_id, activa=True)
    return r.filter(tipo=Bodega.NORMAL) if normales else r


def filtros_de(usuario, informe, valores):
    """O que a tela desenha para cada filtro."""
    listas = {
        "bodega": lambda: _bodegas(usuario, informe.fuente in ("stock", "productos")).values_list("id", "nombre"),
        "categoria": lambda: [(x, x) for x in Producto.objects.filter(empresa_id=usuario.empresa_id).exclude(categoria="")
                              .order_by("categoria").values_list("categoria", flat=True).distinct()],
        "proveedor": lambda: _contactos(usuario, es_proveedor=True), "cliente": lambda: _contactos(usuario, es_cliente=True),
        "periodo": lambda: [(k, t(x)) for k, x in PERIODOS.items()],
    }
    r = []
    for k in informe.filtros:
        f = FUENTES[informe.fuente].filtros[k]
        opciones = [(o, t(x[0] if isinstance(x, tuple) else x)) for o, x in f.opciones.items()]
        r.append({"k": k, "nombre": t(f.nombre), "tipo": f.tipo, "valor": valores.get(k),
                  "opciones": opciones or [*map(list, listas[f.tipo]())] if f.tipo != "numero" else None,
                  "exige": k == "cada" or informe.fuente == "productos" and k == "bodega"})
    return r


def _contactos(usuario, **papel):
    return Contacto.objects.filter(empresa_id=usuario.empresa_id, activo=True, **papel).values_list("id", "nombre")[:2000]


# ---------------------------------------------------------------- o SQL


def _donde(usuario, informe, valores):
    """As condições e os seus valores. A empresa vai sempre, e quem a põe é este arquivo."""
    e = usuario.empresa
    p = {"empresa": e.pk, "iva": e.iva, "dias_aviso": e.dias_aviso, "bodega": None, "cada": "day"}
    partes = []
    for k, f in FUENTES[informe.fuente].filtros.items():
        x = valores.get(k)
        if x is None:
            partes.append(f.sin_nada)
            continue
        if f.tipo == "periodo":
            p[k + "_desde"], p[k + "_hasta"] = fechas_de(x)
        p[k] = x
        elegida = f.opciones.get(x)
        partes.append(elegida[1] if isinstance(elegida, tuple) else f.sql)
    return "".join(f" and ({x})" for x in partes if x), p


def montar(usuario, informe, valores, q=""):
    """Devolve (colunas que saem, SQL, valores)."""
    fuente, hay, junta = FUENTES[informe.fuente], columnas_de(usuario, informe), informe.junta
    columnas = {k: hay[k] for k in informe.columnas if k in hay and (junta or not hay[k].solo_junta)}
    if not columnas:
        raise Aviso("Elige al menos una columna.")
    salen, grupo = [], []
    for k, c in columnas.items():
        salen.append(f'{c.junta if junta and c.junta else c.sql} as "{k}"')
        if junta and not c.junta:
            grupo.append(str(len(salen)))
        if c.de and not (junta and c.junta):
            salen.append(f'{c.de} as "_{k}"')
            grupo.append(str(len(salen)))
    donde, p = _donde(usuario, informe, valores)
    adentro = f"select {', '.join(salen)} from {fuente.desde}{donde}"
    if junta and grupo:
        adentro += f" group by {', '.join(grupo)}"
    totales = "".join(f', sum(r."{k}") over () as "+{k}"' for k, c in columnas.items() if c.sumable)
    busca = ""
    textos = [f'r."{k}"' for k, c in columnas.items() if c.tipo in ("texto", "documento")]
    for i, palabra in enumerate(q.lower().translate(SIN_TILDES).split()[:6]):
        p[f"q{i}"] = palabra
        campo = LIMPIO.format(f"concat_ws(' ', {', '.join(textos)})") if textos else "''"
        busca += f"{' and' if busca else ' where'} position(%(q{i})s in {campo}) > 0"
    return columnas, (f"select r.*, count(*) over () as \"+\"{totales} from ({adentro}) r{busca}"
                      f" order by {_orden(informe, columnas)} limit %(limite)s offset %(salto)s"), p


def _orden(informe, columnas):
    k = informe.orden.lstrip("-")
    if k not in columnas:
        return "1, r"
    c, sentido = columnas[k], " desc" if informe.orden.startswith("-") else ""
    # Um documento se ordena pelo seu id: «Salida 9» vem antes de «Salida 10».
    campo = f'r."_{k}"' if c.tipo == "documento" else f'lower(r."{k}")' if c.tipo == "texto" else f'r."{k}"'
    return f"{campo}{sentido} nulls last, r"  # linhas iguais no pedido, sempre na mesma ordem: uma página não repete a outra


def ejecutar(usuario, informe, pedido, maximo, q="", salto=0, crudo=False):
    """`crudo`: os códigos do banco, sem traduzir. É o que serve a outro sistema."""
    valores = valores_de(usuario, informe, pedido)
    columnas, sql, p = montar(usuario, informe, valores, q)
    try:
        with transaction.atomic(), connection.cursor() as c:
            # O banco calcula mal quantas linhas saem das somas e as cruza uma a uma. Com tabelas grandes isso é lento.
            c.execute(f"set local statement_timeout = {SEGUNDOS * 1000}; set local enable_nestloop = off")
            c.execute(sql, {**p, "limite": maximo, "salto": salto})
            nombres, crudas = [x.name for x in c.description], c.fetchall()
            c.execute("set local statement_timeout = 0; set local enable_nestloop = on")
    except OperationalError as e:
        if "statement timeout" not in str(e) and getattr(e.__cause__, "sqlstate", "") != "57014":
            raise
        raise Aviso("Es demasiado para una sola consulta. Elige un período más corto o una bodega.", 422) from None
    lugar = {n: i for i, n in enumerate(nombres)}
    sacar = [(lugar[k], lugar.get("_" + k), None if crudo and c.tipo in ("documento", "clave") else MUESTRA.get(c.tipo))
             for k, c in columnas.items()]
    filas = [[_celda(f[i], j and f[j], mostrar) for i, j, mostrar in sacar] for f in crudas]
    primera = crudas[0] if crudas else None
    return {
        "valores": valores, "columnas": columnas, "filas": filas, "total": primera[lugar["+"]] if primera else 0,
        "totales": {k: MUESTRA.get(c.tipo, lambda x: x)(primera[lugar["+" + k]]) if primera else 0
                    for k, c in columnas.items() if c.sumable},
    }


def _celda(x, a, mostrar):
    """O valor, ou [valor, id] quando nomeia algo que se pode abrir."""
    x = mostrar(x) if mostrar else x
    return [x, a] if a else x


def _documento(x):
    tipo, numero = x.split(" ")
    return f"{t(DOCUMENTOS[tipo])} {v.bonito(numero)}"


MUESTRA = {"documento": _documento, "clave": lambda x: t(CLAVES.get(x, x)), "por_ciento": lambda x: None if x is None else round(x, 1),
           "plata": lambda x: None if x is None else v.redondear(x)}
