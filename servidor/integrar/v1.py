"""O que outro sistema pode pedir: ler uma fonte, enviar dados ou baixar um relatório por enlace.

Não tem regra própria. Lê pelas fontes de informes/ e grava pelos tipos de importar/:
o que se acrescenta lá aparece aqui, e no guia, sem tocar neste arquivo.
"""
import hashlib
import json
from dataclasses import replace
from datetime import timedelta

from django.db import transaction
from django.urls import path
from django.utils import timezone

from ..importar.archivo import MAX_FILAS, MUCHAS
from ..importar.tipos import TIPOS, pasar
from ..informes import consulta
from ..informes.api import archivo, buscar
from ..informes.fuentes import FUENTES
from ..informes.listos import Informe
from ..models import Bodega, Envio, Llave
from ..nucleo import validar as v
from ..nucleo.base import Json, bodega_actual, turno
from ..nucleo.http import ruta, solo
from ..nucleo.idioma import t
from ..nucleo.validar import Aviso
from .llaves import puerta

POR_PAGINA, RECUERDA = 500, timedelta(days=90)
PARAMETROS = ("uid", "filas", "bodega", "fecha", "papel", "probar", "parcial", "confirmar")
# Num arquivo «1.500» é mil e quinhentos. Num JSON quem manda texto pode querer dizer um e meio: só se aceita número.
NUMEROS = {"cantidad", "costo", "precio", "stock", "minimo", "maximo"}
FORMA = ("columnas", "orden", "junta", "q", "pagina", "idioma")
lee = solo(puerta=puerta(Llave.LEER, Llave.ENVIAR))
envia = solo(puerta=puerta(Llave.ENVIAR))
enlaza = solo(puerta=puerta(Llave.ENLACE))


def _informe(usuario, nombre):
    """A fonte inteira, vista como um relatório: todas as colunas e todos os filtros."""
    if nombre not in FUENTES:
        raise Aviso(t("No existe «{nombre}». Mira la guía en /api/v1/", nombre=nombre[:40]), 404)
    f = FUENTES[nombre]
    todo = Informe(nombre, "", "", nombre, tuple(k for k, c in f.columnas.items() if not c.solo_junta), tuple(f.filtros))
    suyas = consulta.columnas_de(usuario, todo)
    return replace(todo, columnas=tuple(k for k in todo.columnas if k in suyas))


@lee
def guia(request, datos):
    """O que há para ler e para enviar. Sai do próprio código, então nunca fica velha."""
    u = request.user
    leer = {}
    for nombre in FUENTES:
        informe = _informe(u, nombre)
        leer[nombre] = {
            "direccion": f"/api/v1/{nombre}",
            "columnas": {k: {"nombre": t(c.nombre), "tipo": c.tipo, **({"solo_con_junta": True} if c.solo_junta else {})}
                         for k, c in consulta.columnas_de(u, informe).items()},
            "filtros": {f["k"]: {"nombre": f["nombre"], "tipo": f["tipo"], **({"valores": dict(f["opciones"])} if f["tipo"] in ("opciones", "periodo") else {})}
                        for f in consulta.filtros_de(u, informe, {})},
        }
    return {
        "empresa": u.empresa.nombre, "permiso": request.llave.permiso,
        "bodegas": [{"id": b.pk, "nombre": b.nombre} for b in Bodega.objects.filter(empresa_id=u.empresa_id, activa=True, tipo=Bodega.NORMAL)],
        "leer": {"parametros": {
            "pagina": t("Desde 0. Cada página trae {n} filas. Si «hay_mas» es verdadero, pide la siguiente.", n=POR_PAGINA),
            "columnas": t("Los nombres separados por comas. Sin esto vienen todas."),
            "orden": t("Una columna. Con «-» delante, de mayor a menor."),
            "junta": t("Con 1, suma las filas iguales."),
            "q": t("Texto que se busca."),
            "periodo": t("Uno de la lista o dos fechas: 2026-12-01_2026-12-31"),
        }, "fuentes": leer},
        "enviar": {"parametros": {
            "uid": t("Obligatorio. Un UUID nuevo por envío. Si repites el mismo, no se graba dos veces."),
            "filas": t("La lista de filas, hasta {n}.", n=v.bonito(MAX_FILAS)),
            "bodega": t("El id de la bodega. Sin esto, la primera."),
            "fecha": t("Solo en ventas y compras: 2026-12-31. Sin esto, hoy."),
            "probar": t("Con true, revisa y no graba nada."),
            "parcial": t("Con true, graba las filas buenas aunque otras tengan problemas."),
            "confirmar": t("Solo en compras. Con true, registra la factura aunque ya exista otra con ese número."),
        }, "tipos": {k: {"direccion": f"/api/v1/{k}", "campos": {c: {"nombre": t(n), "obligatorio": c in x.OBLIGATORIOS} for c, (n, _) in x.CAMPOS.items()},
                         "ejemplo": dict(zip(*x.EJEMPLO[:2]))} for k, x in TIPOS.items()}},
    }


@lee
def leer(request, datos, nombre):
    u, informe = request.user, _informe(request.user, nombre)
    for k in datos:
        if k not in FORMA and k not in informe.filtros:
            raise Aviso(t("No existe el filtro «{nombre}». Mira la guía en /api/v1/", nombre=k[:40]))
    informe = consulta.cambiar(u, informe, {k: datos[k] for k in ("columnas", "orden", "junta") if k in datos})
    por = informe.orden.lstrip("-")
    if por and por not in informe.columnas:
        raise Aviso(t("No se puede ordenar por «{nombre}»: no está en las columnas que pides.", nombre=por))
    pagina = v.entero(datos.get("pagina") or 0, "la página")
    if pagina > 10_000:
        raise Aviso("Esa página no existe.", 404)
    r = consulta.ejecutar(u, informe, datos, POR_PAGINA, v.texto(datos.get("q"), "la búsqueda", 80), salto=pagina * POR_PAGINA, crudo=True)
    if pagina and not r["filas"]:  # passou do fim: o total vem com as linhas, e aqui não veio nenhuma
        r["total"] = consulta.ejecutar(u, informe, datos, 1, v.texto(datos.get("q"), "la búsqueda", 80), crudo=True)["total"]
    return {"filas": [_fila(r["columnas"], f) for f in r["filas"]], "pagina": pagina, "hora": timezone.now(),
            "hay_mas": len(r["filas"]) == POR_PAGINA and r["total"] > (pagina + 1) * POR_PAGINA, "total": r["total"]}


def _fila(columnas, valores):
    """O que nomeia algo leva também o seu id: `producto` e `producto_id`."""
    r = {}
    for k, x in zip(columnas, valores):
        if isinstance(x, list):
            x, r[k + "_id"] = x
        r[k] = x
    return r


@envia
def enviar(request, datos, nombre):
    """Tudo ou nada, salvo com `parcial`. O mesmo uid duas vezes devolve a resposta da primeira."""
    u = request.user
    if nombre not in TIPOS:
        raise Aviso(t("No se puede enviar «{nombre}». Mira la guía en /api/v1/", nombre=nombre[:40]), 404)
    for k in datos:
        if k not in PARAMETROS:
            raise Aviso(t("No existe el parámetro «{nombre}». Mira la guía en /api/v1/", nombre=k[:40]))
    for k in ("probar", "parcial", "confirmar"):
        v.si_no(datos.get(k, False), k)
    uid, filas = v.clave_unica(datos.get("uid")), _filas(nombre, datos)
    huella = hashlib.sha256(json.dumps([nombre, {k: x for k, x in datos.items() if k != "uid"}], sort_keys=True).encode()).hexdigest()
    # O uid distingue dois envios com os mesmos números. O documento diz de que integração veio.
    pedido = {**{k: datos[k] for k in ("fecha", "papel", "confirmar") if k in datos},
              "otra": str(uid), "nota": t("Enviado por {nombre}", nombre=request.llave.nombre)}
    with transaction.atomic():
        turno(u)
        previo = Envio.objects.filter(empresa_id=u.empresa_id, uid=uid).first()
        if previo and previo.huella != huella:
            raise Aviso("Ese uid ya se usó con otros datos. Usa uno nuevo.", 409, "uid")
        if previo:
            return {**previo.respuesta, "repetido": True}
        bodega = bodega_actual(u, datos)
        r = pasar(u, nombre, bodega, filas, pedido, False)
        if datos.get("probar"):
            return r
        if r.get("ya_importados") and not datos.get("parcial"):
            raise Aviso("Hay facturas que ya están registradas. No se grabó nada.", 409, "repetida",
                        documentos_previos=r["documentos_previos"])
        if r["problemas"] and not datos.get("parcial"):
            raise Aviso(t("Hay {n} filas con problemas. No se grabó nada.", n=r["total_problemas"]), 422, "problemas",
                        problemas=r["problemas"], total_problemas=r["total_problemas"])
        r = json.loads(json.dumps(pasar(u, nombre, bodega, filas, pedido, True), cls=Json))
        if not r["hecho"]:  # tudo já estava: nada a gravar, nem a lembrar
            return r
        Envio.objects.filter(empresa_id=u.empresa_id, fecha__lt=timezone.now() - RECUERDA).delete()
        Envio.objects.create(empresa_id=u.empresa_id, llave=request.llave, uid=uid, tipo=nombre, huella=huella, respuesta=r)
    return r, 201


def _filas(nombre, datos):
    campos = TIPOS[nombre].CAMPOS
    filas = datos.get("filas")
    if not isinstance(filas, list) or not filas or not all(isinstance(f, dict) for f in filas):
        raise Aviso("Falta la lista de filas.")
    if len(filas) > MAX_FILAS:
        raise Aviso(MUCHAS)
    for n, f in enumerate(filas, 1):
        for k, x in f.items():
            if k not in campos:
                raise Aviso(t("Fila {n}: no existe el campo «{campo}». Existen: {campos}.", n=n, campo=k[:40], campos=", ".join(campos)))
            if k in NUMEROS and isinstance(x, str) and x.strip():
                raise Aviso(t("Fila {n}: «{campo}» va como número, sin comillas.", n=n, campo=k))
            if not isinstance(x, (str, int, float, type(None))) or isinstance(x, str) and len(x) > 500:
                raise Aviso(t("Fila {n}: revisa el campo «{campo}».", n=n, campo=k))
    return list(enumerate(filas, 1))


@enlaza
def bajar_enlace(request, datos, formato):
    """O relatório de sempre com os dados de agora. O endereço já leva a chave, que só abre isto."""
    u, pedido = request.user, request.llave.pedido
    informe = consulta.cambiar(u, buscar(u, request.llave.informe), {k: pedido[k] for k in ("columnas", "orden", "junta") if k in pedido})
    r = consulta.ejecutar(u, informe, pedido, consulta.EN_ARCHIVO, pedido.get("q", ""))
    return archivo(informe, r, formato, maquina=True)


rutas = [
    path("v1/", ruta(GET=guia)),
    path("v1/enlace/<slug:llave>.<slug:formato>", ruta(GET=bajar_enlace)),
    path("v1/<slug:nombre>", ruta(GET=leer, POST=enviar)),
]
