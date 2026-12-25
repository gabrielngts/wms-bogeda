"""Responde uma pergunta escrita. Sem adivinhar: o número vem do banco, o passo a passo vem de ayuda/, e o resto é «não entendi»."""
from collections import Counter
from math import log
from typing import NamedTuple

from ..catalogo import productos as catalogo
from ..informes import api as informes
from ..informes import consulta
from ..informes.listos import LISTOS, Informe
from ..models import Bodega, Codigo, Producto
from ..nucleo import validar as v
from ..nucleo.base import filas
from ..nucleo.idioma import actual, t
from . import palabras as p
from . import temas

IGUAL, SEGURO, BASTA, CERCA = .99, .8, .5, .3  # quanto se parece com um tema: é ele, quase certo, serve, é bom oferecer
OPCIONES = 8
UNIDAD = {"UN": "", "KG": " kg", "LT": " L", "MT": " m"}
# informe: (o que dizer quando há algo, quando não há, a coluna que vai ao lado de cada nome). O texto cita totais e {n}, que são as linhas.
DE_INFORME = {
    "reponer?orden=disponible": ("Hay {n} por pedir. Esto es lo que conviene pedir de cada uno.", "Nada por pedir: todo está sobre su mínimo.", "pedir"),
    "vencimientos": ("Hay {n} vencidos o por vencer.", "No hay nada vencido ni por vencer.", "vencimiento"),
    "quietos": ("Hay {n} con stock que no salen hace 90 días.", "Todo lo que tiene stock salió en los últimos 90 días.", "fisico"),
    "ventas_producto": ("{periodo}: esto es lo que más se vendió.", "{periodo}: no hay ventas.", "cantidad"),
    "ventas_producto?orden=-margen": ("{periodo}: esto es lo que más te dejó, sin IVA.", "{periodo}: no hay ventas.", "margen"),
    "valor": ("Tu stock vale {valor} al costo y {valor_venta} a precio de venta.", "No hay stock.", "valor"),
    "ventas_periodo": ("{periodo}: vendiste {total} con IVA, en {ventas}.", "{periodo}: no hay ventas.", "total"),
    "merma": ("{periodo}: esto es lo que se perdió.", "{periodo}: no se perdió nada.", "salio"),
    "compras_proveedor": ("{periodo}: compraste {valor}, sin IVA.", "{periodo}: no hay compras.", "valor"),
    "movimientos": ("{periodo}: hay {n}. Estos son los últimos.", "{periodo}: no hay movimientos.", "cantidad"),
    "diferencias": ("{periodo}: {n} no calzaron en los conteos.", "{periodo}: no hay diferencias en los conteos cerrados.", "diferencia"),
    "pendientes?tipo=SALIDA": ("Esto es lo que falta entregar.", "No falta entregar nada.", "pedida"),
    "pendientes?tipo=ENTRADA": ("Esto es lo que falta por llegar.", "No falta que llegue nada.", "pedida"),
}
# O que se vendeu de um produto. Só junta e soma: a permissão se vê aqui embaixo.
VENDIDO = Informe("", "", "ventas", "ventas", ("producto", "cantidad", "total", "margen"), ("periodo", "bodega"), junta=True)


def plata(n):
    return "$" + v.bonito(v.redondear(n))


def fecha(d):
    return f"{d:%d-%m-%Y}"


# ---------------------------------------------------------------- de que se fala


def responder(usuario, texto, antes="", producto=None, elegido=False):
    """`antes` e `producto`: de que se falava, para entender «¿y ayer?» ou «¿y dónde está?». `elegido`: a pessoa o tocou numa lista."""
    todos, periodo = _Productos(usuario), p.periodo_de(texto)
    dichas, dudosas = p.entender(p.sin_periodo(texto), temas.conocidas(), todos.pesos)
    if periodo[0] and not dichas and antes:  # «¿y ayer?»: a mesma pergunta de antes, noutra data
        return responder(usuario, f"{p.sin_periodo(antes)} {texto}", producto=producto, elegido=elegido)
    bodega, suyas = _bodega_dicha(usuario, set(dichas))
    raices = set(dichas) - suyas
    cerca, que, nombra = temas.parecidos(raices), p.intencion(raices), p.de_que_habla(raices)
    parecido, tema = cerca[0] if cerca else (0, "")
    de = _De(periodo, bodega)

    if elegido and producto:
        return _de_producto(usuario, producto, que, de)
    if not raices:
        return {"texto": t("Pregúntame por un producto, por tus ventas o cómo se hace algo."), "opciones": sugerencias(usuario)}
    if p.pide_pasos(p.sueltas(texto)) and parecido >= BASTA:
        return _tema(usuario, tema)
    hallados, faltan = todos.buscar(texto, nombra)
    faltan |= dudosas & nombra
    if parecido < (IGUAL if hallados and not faltan and que else SEGURO):
        if not faltan and (len(hallados) == 1 or producto in hallados):
            return _de_producto(usuario, producto if producto in hallados else hallados[0], que, de)
        if hallados and (que or parecido < BASTA):
            return _cual(usuario, texto, hallados, [dichas[x] for x in dichas if x in faltan])
        if producto and que and not nombra:
            return _de_producto(usuario, producto, que, de)
    if que and nombra and not nombra & temas.conocidas() or que and nombra and parecido < BASTA:
        return {"texto": t("No encontré ningún producto que se llame «{que}».", que=" ".join(dichas[x] for x in dichas if x in nombra)),
                "enlaces": [["productos", t("Ver los productos")]]}
    if parecido >= BASTA:
        return _informe(usuario, tema, de) if "informe" in temas.temas("es")[tema] else _tema(usuario, tema)
    return {"texto": t("No entendí. Puedo decirte cuánto queda de un producto, qué comprar, qué vence, cuánto vendiste, o cómo se hace algo."),
            "opciones": [_opcion_de(k) for x, k in cerca[:3] if x >= CERCA] or sugerencias(usuario)}


class _De(NamedTuple):
    """De quando e de onde se pergunta."""
    periodo: tuple  # (como o filtro o espera, como se chama)
    bodega: Bodega | None

    def llamado(self, sin_decir="30"):
        return self.periodo[1] or t(consulta.PERIODOS[sin_decir])


def _bodega_dicha(usuario, dichas):
    """(a bodega que se nomeou, as palabras do seu nome)."""
    for b in Bodega.objects.filter(empresa_id=usuario.empresa_id, activa=True, tipo=Bodega.NORMAL):
        suyas = p.raices(b.nombre)
        if suyas and suyas <= dichas:
            return b, suyas
    return None, set()


class _Productos:
    """Os nomes da empresa, e quanto diz cada palavra: «aceite» diz mais que «de 1 litro»."""

    def __init__(self, usuario):
        self.empresa = usuario.empresa_id
        self.nombres = [(pk, p.raices(f"{nombre} {sku}"), p.raices(categoria)) for pk, nombre, sku, categoria in
                        Producto.objects.filter(empresa_id=self.empresa, activo=True).order_by("nombre").values_list("pk", "nombre", "sku", "categoria")]
        veces = Counter(x for _, nombre, categoria in self.nombres for x in nombre | categoria)
        self.pesos = {x: log(1 + len(self.nombres) / n) for x, n in veces.items()}

    def buscar(self, texto, nombra):
        """(os que levam mais do que se disse, o que se disse e nenhum deles leva)."""
        exacto = self._por_codigo(texto)
        if exacto:
            return [exacto], set()
        dichas = {x for x in nombra if x in self.pesos}
        # A categoria também acha, mas o nome vale mais.
        puntos = [(sum(self.pesos[x] / (1 if x in nombre else 2) for x in dichas & (nombre | categoria)), pk, nombre) for pk, nombre, categoria in self.nombres
                  if dichas & (nombre | categoria)]
        if not puntos:
            return [], nombra
        mejor = max(x for x, _, _ in puntos)
        van = [(pk, nombre) for x, pk, nombre in puntos if x > mejor - .001]
        justo = [pk for pk, nombre in van if nombre <= nombra]
        faltan = {x for x in nombra if x not in dichas or not any(x in n | c for pk, n, c in self.nombres if pk in {k for k, _ in van})}
        return (justo if len(justo) == 1 else [pk for pk, _ in van]), faltan

    def _por_codigo(self, texto):
        for x in (y.strip(".,;:¿?¡!«»\"'()") for y in texto.split()):
            if any(c.isdigit() for c in x):
                pk = (Codigo.objects.filter(empresa_id=self.empresa, codigo__in=v.mismo_codigo(x)).values_list("producto", flat=True).first()
                      or Producto.objects.filter(empresa_id=self.empresa, activo=True, sku__iexact=x).values_list("pk", flat=True).first())
                if pk:
                    return pk
        return None


def _cual(usuario, texto, hallados, raras):
    """Vários servem, ou nenhum leva tudo o que se disse: a pessoa escolhe. Cada um já mostra quanto queda."""
    hay = filas(
        """select p.id, p.nombre, p.unidad, coalesce(sum(s.disponible), 0) as queda
             from producto p left join v_stock s on s.producto_id = p.id and s.empresa_id = p.empresa_id
            where p.empresa_id = %(e)s and p.id = any(%(p)s) group by p.id order by p.nombre""",
        e=usuario.empresa_id, p=hallados)
    frase = (t("No encontré «{que}». Esto es lo más parecido.", que=" ".join(raras)) if raras
             else t("¿Cuál de estos {n}?", n=len(hay)) if len(hay) <= OPCIONES
             else t("Hay {n} parecidos. Escribe una palabra más.", n=len(hay)))
    return {"texto": frase, "opciones": [
        {"texto": x["nombre"], "detalle": v.bonito(x["queda"]) + UNIDAD[x["unidad"]], "pregunta": texto, "producto": x["id"]} for x in hay[:OPCIONES]]}


# ---------------------------------------------------------------- um produto


def _de_producto(usuario, pk, que, de):
    f = catalogo.ficha(usuario, catalogo.buscar(usuario, pk))
    f["de"] = lambda n: v.bonito(n) + UNIDAD[f["unidad"]]
    if de.bodega:
        f["stock"] = [s for s in f["stock"] if s["bodega"] == de.bodega.pk]
        f |= {"total": f["stock"][0], "nombre": f"{f['nombre']} ({de.bodega.nombre})"}
    r = _RESPUESTAS[que or "queda"](usuario, f, de)
    return {"enlaces": [[f"productos/{pk}", t("Abrir la ficha")]], **r, "producto": pk, "datos": [x for x in r.get("datos", []) if x]}


def _normales(f):
    return [s for s in f["stock"] if s["tipo"] == Bodega.NORMAL]


def _en_bodegas(f):
    con = [s for s in _normales(f) if s["fisico"] or s["ubicacion"]]
    return [[s["nombre"], " · ".join(x for x in (f["de"](s["disponible"]), s["ubicacion"]) if x)] for s in con]


def _queda(usuario, f, _):
    n, total = f["total"]["disponible"], f["total"]
    return {"texto": t("{producto}: hay {n}." if n > 0 else "{producto}: no queda nada.", producto=f["nombre"], n=f["de"](n)), "datos": [
        *_en_bodegas(f),
        total["reservado"] and [t("Reservado para pedidos"), f["de"](total["reservado"])],
        total["por_llegar"] and [t("Por llegar"), f["de"](total["por_llegar"])],
        total["vencido"] and [t("Vencido"), f["de"](total["vencido"])],
        f["dias"] is not None and [t("Alcanza para (días)"), v.bonito(f["dias"])],
        [t("Precio con IVA"), plata(f["precio"])]]}


def _donde(usuario, f, _):
    lugares = [s for s in _normales(f) if s["ubicacion"]]
    if len(lugares) == 1:
        texto = t("{producto} está en {lugar}, en {bodega}.", producto=f["nombre"], lugar=lugares[0]["ubicacion"], bodega=lugares[0]["nombre"])
    else:
        texto = t("{producto} está en estos lugares." if lugares else "{producto} no tiene ubicación anotada. Se escribe en su ficha.", producto=f["nombre"])
    return {"texto": texto, "datos": _en_bodegas(f)}


def _precio(usuario, f, _):
    return {"texto": t("{producto} se vende a {plata}, con IVA." if f["precio"] else "{producto} no tiene precio.", producto=f["nombre"], plata=plata(f["precio"])),
            "datos": _en_bodegas(f)}


def _no_puede(*_):
    return {"texto": t("Tu usuario no ve eso. Pídeselo al administrador.")}


def _costo(usuario, f, _):
    if not usuario.es_admin:
        return _no_puede()
    return {"texto": t("{producto} te cuesta {plata}, sin IVA. Es el promedio de lo que compraste." if f["costo"] else "{producto} no tiene costo. Lo toma de la próxima compra.",
                       producto=f["nombre"], plata=plata(f["costo"])),
            "datos": [[t("Precio con IVA"), plata(f["precio"])], f["margen"] is not None and [t("Margen %"), f"{f['margen']} %"]]}


def _ganancia(usuario, f, de):
    if not usuario.es_admin:
        return _no_puede()
    if f["margen"] is None:
        return {"texto": t("De {producto} falta el precio o el costo: no puedo decir cuánto ganas.", producto=f["nombre"])}
    neto, vendido = f["precio"] / (1 + usuario.empresa.iva / 100), _vendido(usuario, f, de)
    return {"texto": t("Con cada {producto} ganas {plata}: el {margen} % del precio sin IVA.", producto=f["nombre"], plata=plata(neto - f["costo"]), margen=f["margen"]),
            "datos": [[t("Precio sin IVA"), plata(neto)], [t("Costo sin IVA"), plata(f["costo"])],
                      vendido["cantidad"] and [t("{periodo}: ganaste", periodo=de.llamado()), plata(vendido["margen"])]]}


def _vendido(usuario, f, de):
    """O que se busca é texto e «ACE1» também acharia «ACE10»: vale a linha deste produto."""
    r = consulta.ejecutar(usuario, VENDIDO, {"periodo": de.periodo[0] or "30", "bodega": de.bodega and de.bodega.pk}, consulta.EN_PANTALLA, f["sku"])
    fila = next((x for x in r["filas"] if x[0][1] == f["id"]), [None, 0, 0, 0])
    return dict(zip(r["columnas"], fila))


def _cuanto_salio(usuario, f, de):
    if usuario.rol == usuario.CONSULTA:
        return _no_puede()
    r = _vendido(usuario, f, de)
    return {"texto": t("{periodo}: se vendieron {n} de {producto}." if r["cantidad"] else "{periodo}: no se vendió {producto}.",
                       periodo=de.llamado(), n=f["de"](r["cantidad"]), producto=f["nombre"]),
            "datos": usuario.es_admin and r["cantidad"] and [[t("Venta con IVA"), plata(r["total"])], [t("Margen"), plata(r["margen"])]] or []}


def _ultima_compra(usuario, f):
    r = filas(
        """select d.id, d.fecha, c.nombre as proveedor, sum(m.cantidad) as cantidad
             from movimiento m join documento d on d.id = m.documento_id left join contacto c on c.id = d.contacto_id
            where m.empresa_id = %(e)s and m.producto_id = %(p)s and d.motivo = 'COMPRA' and d.estado = 'CERRADO'
            group by d.id, c.nombre order by d.fecha desc, d.id desc limit 1""", e=usuario.empresa_id, p=f["id"])
    return r[0] if r else None


def _llegada(usuario, f, _):
    c, viene = _ultima_compra(usuario, f), f["total"]["por_llegar"]
    texto = (t("{producto} llegó por última vez el {fecha}: {n}.", producto=f["nombre"], fecha=fecha(c["fecha"]), n=f["de"](c["cantidad"])) if c
             else t("De {producto} no hay compras registradas.", producto=f["nombre"]))
    enlaces = [[f"documentos/{c['id']}", t("Abrir esa entrada")]] if c and usuario.rol != usuario.CONSULTA else []
    return {"texto": texto, "enlaces": [*enlaces, [f"productos/{f['id']}", t("Abrir la ficha")]], "datos": [
        c and c["proveedor"] and [t("Proveedor"), c["proveedor"]], [t("Por llegar"), f["de"](viene)] if viene else None]}


def _proveedor(usuario, f, _):
    c, suyo = _ultima_compra(usuario, f), f["proveedor"] and f["proveedor"]["nombre"]
    quien = suyo or c and c["proveedor"]
    return {"texto": t("{producto} se lo compras a {proveedor}." if quien else "{producto} no tiene proveedor. Se elige en su ficha.", producto=f["nombre"], proveedor=quien),
            "datos": [c and [t("Última compra"), " · ".join(x for x in (fecha(c["fecha"]), f["de"](c["cantidad"]), c["proveedor"]) if x)]]}


def _movio(usuario, f, _):
    r = catalogo.consultas.historial(usuario.empresa_id, f["id"], 5)
    return {"texto": t("Lo último que se movió de {producto}." if r else "{producto} todavía no se mueve.", producto=f["nombre"]),
            "datos": [[f"{fecha(x['fecha'])} · {x['quien']}", f"{t(consulta.CLAVES.get(x['motivo'], x['motivo']))}: {'+' if x['cantidad'] > 0 else ''}{f['de'](x['cantidad'])}"] for x in r],
            "enlaces": [[f"productos/{f['id']}/historial", t("Ver todo el historial")]]}


def _vence(usuario, f, _):
    if not f["controla_lote"]:
        return {"texto": t("{producto} no lleva vencimiento.", producto=f["nombre"])}
    en = {s["bodega"]: s["nombre"] for s in _normales(f)}
    lotes = [x for x in f["lotes"] if x["cantidad"] > 0 and x["bodega"] in en]
    primero = next((x for x in lotes if x["vencimiento"]), None)
    texto = (t("Lo primero que vence de {producto} es el {fecha}: {n}.", producto=f["nombre"], fecha=fecha(primero["vencimiento"]), n=f["de"](primero["cantidad"]))
             if primero else t("{producto}: no queda nada.", producto=f["nombre"]))
    return {"texto": texto, "datos": [[" · ".join(x for x in (y["vencimiento"] and fecha(y["vencimiento"]), y["lote"], len(en) > 1 and en[y["bodega"]]) if x), f["de"](y["cantidad"])] for y in lotes[:6]]}


def _dura(usuario, f, _):
    if f["dias"] is None:
        return {**_queda(usuario, f, _), "texto": t("{producto}: hay {n}, pero no salió en 30 días. No puedo decir cuánto dura.", producto=f["nombre"], n=f["de"](f["total"]["disponible"]))}
    return {"texto": t("{producto}: al ritmo de los últimos 30 días, alcanza para {n} días.", producto=f["nombre"], n=v.bonito(f["dias"])), "datos": _en_bodegas(f)}


def _pedir(usuario, f, _):
    pide = [(s, max((s["maximo"] or s["minimo"] * 2) - s["disponible"] - s["por_llegar"], 0)) for s in _normales(f)
            if s["minimo"] and s["disponible"] + s["por_llegar"] <= s["minimo"]]
    total = sum(n for _, n in pide)
    if total:
        texto = t("Conviene pedir {n} de {producto}.", n=f["de"](total), producto=f["nombre"])
    elif any(s["minimo"] for s in _normales(f)):
        texto = t("No hace falta pedir {producto}: está sobre su mínimo.", producto=f["nombre"])
    else:
        texto = t("{producto} no tiene mínimo. Ponlo en su ficha y te aviso cuándo pedir.", producto=f["nombre"])
    return {"texto": texto, "datos": [*([s["nombre"], t("hay {n}, mínimo {minimo}", n=f["de"](s["disponible"]), minimo=f["de"](s["minimo"]))] for s in _normales(f) if s["minimo"]),
                                      f["proveedor"] and [t("Proveedor"), f["proveedor"]["nombre"]]]}


_RESPUESTAS = {"queda": _queda, "donde": _donde, "precio": _precio, "costo": _costo, "ganancia": _ganancia, "vendido": _cuanto_salio, "llegada": _llegada,
               "proveedor": _proveedor, "movio": _movio, "vence": _vence, "durar": _dura, "pedir": _pedir}


# ---------------------------------------------------------------- o que já responde um informe, e a ajuda


def _informe(usuario, k, de):
    clave, _, fijo = temas.temas("es")[k]["informe"].partition("?")
    listo, (hay, nada, columna) = LISTOS[clave], DE_INFORME[temas.temas("es")[k]["informe"]]
    if usuario.rol not in listo.roles:
        return _no_puede()
    if not consulta.se_ve(usuario, listo):
        return {"texto": t("Tu negocio no usa eso. Lo activa el soporte de Bodega.")}
    pedido = {**dict(x.split("=") for x in fijo.split("&") if x), "periodo": de.periodo[0], "bodega": de.bodega and str(de.bodega.pk)}
    pedido = {a: b for a, b in pedido.items() if b and (a in listo.filtros or a == "orden")}
    informe = consulta.cambiar(usuario, informes.buscar(usuario, clave), {a: b for a, b in pedido.items() if a == "orden"})
    r = consulta.ejecutar(usuario, informe, pedido, consulta.EN_PANTALLA)
    ks, tipos = list(r["columnas"]), {x: c.tipo for x, c in r["columnas"].items()}
    cosas = {x: _muestra(n, tipos[x]) for x, n in r["totales"].items()}
    if "ventas" in ks:
        n = sum(f[ks.index("ventas")] for f in r["filas"])
        cosas["ventas"] = f"{v.bonito(n)} {t('venta' if n == 1 else 'ventas')}"
    cosas |= {"n": v.bonito(r["total"]), "periodo": de.llamado(listo.valores.get("periodo", "30"))}
    datos = [[_quien_es(f, ks, tipos), _muestra(f[ks.index(columna)], tipos[columna])] for f in r["filas"][:5]]
    if clave == "merma" and usuario.es_admin and r["total"]:
        datos.append([t("Total al costo"), cosas["valor_salio"]])
    return {
        "texto": t(hay if r["total"] else nada, **cosas), "datos": datos if len(datos) > 1 or clave != "ventas_periodo" else [], "tema": k,
        "enlaces": [["?".join(x for x in (f"informes/{clave}", "&".join(f"{a}={b}" for a, b in pedido.items())) if x), t("Ver el informe «{nombre}»", nombre=t(listo.nombre))]]}


def _muestra(x, tipo):
    return plata(x) if tipo == "plata" else fecha(x) if tipo in ("fecha", "momento") else x if isinstance(x, str) else v.bonito(x)


def _quien_es(fila, ks, tipos):
    """O nome de uma linha: o produto, o fornecedor ou o dia, com a bodega se há várias."""
    sirven = [x for x in ("entrega", "cada", "documento", "producto", "contacto", "lote", "bodega", "quien") if x in ks and fila[ks.index(x)]]
    return " · ".join(_muestra(y[0] if isinstance(y, list) else y, tipos[x]) for x in sirven for y in [fila[ks.index(x)]])


def _tema(usuario, k):
    tema = temas.temas(actual())[k]
    puede = usuario.rol in tema["quien"].split(", ")
    return {"texto": tema["titulo"], "pasos": tema["texto"], "tema": k, "nota": "" if puede else t("Tu usuario no puede hacer esto. Pídeselo al administrador."),
            "enlaces": [[tema["pantalla"] if tema["pantalla"] != "inicio" else "", t("Ir a esa pantalla")]] if puede else []}


def _opcion_de(k):
    titulo = temas.temas(actual())[k]["titulo"]
    return {"texto": titulo, "pregunta": titulo}


def sugerencias(usuario, pantalla=""):
    """Com o que começar: a ajuda da tela de onde a pessoa vem, ou o que mais se pergunta."""
    suyos = [k for k, x in temas.temas("es").items() if usuario.rol in x["quien"].split(", ")]
    de_ahi = [k for k in suyos if pantalla and temas.temas("es")[k]["pantalla"] == pantalla]
    return [_opcion_de(k) for k in (de_ahi or [x for x in suyos if "informe" in temas.temas("es")[x]])[:6]]
