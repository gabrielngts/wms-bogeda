"""O que as palavras de uma pergunta querem dizer. Entende os três idiomas de uma vez, sem acento e com erro de digitação."""
import re
from datetime import date, timedelta
from difflib import get_close_matches

from django.utils import timezone

from ..informes.consulta import PERIODOS
from ..nucleo.base import SIN_TILDES
from ..nucleo.idioma import t

# Não dizem de que se fala.
VACIAS = set("""
    a al con de del e el en es esta estan este esto ha he la las le les lo los me mi mis nos o para pero por que se si son su sus te tu tus un una uno y ya yo
    ao aos as com da das do dos em essa esse eu isso isto meu meus minha minhas na nas no nos os ou pelo pela pra pro sao sem seu sua ta tao tem um uma voce
    am an and are at be been by did do does for from had has have i in is it its my of on or our the there this that to was we were what which will with you your
    hasta ate until todavia ahora aun mismo favor porfa por hola oye dime dame ver muestra quiero saber agora ainda mesmo ola diga mostre quero hello please show tell now still me
    necesito necesita debo puedo cual cuales gracias preciso precisa devo posso qual quais obrigado obrigada need should can want thanks thank
""".split())

# O que se pode perguntar de um produto. As palavras que dizem isso, nos três idiomas.
VOZ = {
    "proveedor": "proveedor fornecedor supplier vendor",
    "quien": "quien quem who",
    "comprar": "compro compre compra compras comprar compramos comprado comprei pedir pido pedido peco reponer repor buy bought order reorder restock",
    "ganar": "gano gana ganancia ganancias ganamos margen margem lucro lucros ganho profit margin earn utilidad deja",
    "llegar": "llego llegaron llega llegan llegar llegada chegou chegaram chega chegar chegada arrive arrived arrival entro entraron entrou recibi recebi received viene vienen vem",
    "cuando": "cuando quando when",
    "vencer": "vence vencen vencido vencidos vencimiento vencimento caduca validade expire expires expired expiry lote lotes batch batches",
    "mover": "movio movieron movimiento movimientos mexeu mexeram movimento movimentos moved movement movements historial historico history tirou took",
    "costo": "costo custo",
    "precio": "precio precios preco precos price prices cuesta cuestan custa custam cost costs vale valen sale worth",
    "vender": "vendi vendio vendieron vendido vendidos vendemos vendeu venderam vendas venta ventas sold sell sales salio salieron saiu sairam",
    "donde": "donde onde where ubicacion ubicado localizacao pasillo corredor estante prateleira location aisle shelf fica encuentro encontro",
    "durar": "dura duran alcanza alcanzan durar acaba acabar last lasts long days dias",
    "quedar": "queda quedan hay tengo tenemos disponible disponibles stock existencia resta restam ha temos tenho disponivel estoque left available any",
}
# A primeira que se cumpre inteira diz o que se pergunta.
REGLAS = [("proveedor", "proveedor"), ("proveedor", "quien comprar"), ("ganancia", "ganar"), ("llegada", "cuando comprar"), ("llegada", "llegar"),
          ("vence", "vencer"), ("movio", "mover"), ("movio", "quien"), ("vendido", "vender"), ("costo", "costo"), ("precio", "precio"),
          ("donde", "donde"), ("durar", "durar"), ("pedir", "comprar"), ("queda", "quedar")]
# Acompanham a pergunta mas não são o nome de um produto.
GENERICAS = set("""
    cuanto cuanta cuantos cuantas quanto quanta quantos quantas how much many producto productos produto produtos product products articulo articulos item items
    unidad unidades unidade units unit bodega bodegas deposito depositos warehouse vez veces vezes time ultima ultimo last más mas mais more tanto
    plata dinero dinheiro money total hacer hago falta faltan
""".split())
COMO = {"como", "how"}
NO_COMO = {"much", "many", "long", "esta", "estan", "va", "anda", "is", "are", "estuvo", "foi", "was"}


def llano(texto):
    return texto.lower().translate(SIN_TILDES)


def sueltas(texto):
    return re.findall(r"[a-z0-9]+", llano(texto))


def raiz(palabra):
    """martillos, martillo -> martill. Só para comparar, nunca se mostra."""
    if len(palabra) < 4 or palabra.isdigit() or palabra == "custo":  # em português «custo» não é «custa»
        return palabra
    return re.sub(r"[aeo]?s$|[aeo]$", "", palabra)[:7]


def raices(texto):
    return {raiz(p) for p in sueltas(texto) if p not in VACIAS}


_VOZ = {k: {raiz(p) for p in v.split()} for k, v in VOZ.items()}
_DE_PREGUNTA = {raiz(p) for p in GENERICAS | COMO} | set().union(*_VOZ.values())


def intencion(raices_):
    return next((que for que, grupos in REGLAS if all(raices_ & _VOZ[g] for g in grupos.split())), "")


def de_que_habla(raices_):
    """O que sobra: aqui estaria o nome do produto."""
    return raices_ - _DE_PREGUNTA


def pide_pasos(palabras):
    """«Cómo hago…», mas não «cómo está el stock»."""
    return any(p in COMO and (palabras[i + 1:i + 2] or [""])[0] not in NO_COMO for i, p in enumerate(palabras))


def entender(texto, de_la_ayuda, de_productos):
    """({raiz: como se escribió}, dudosas). O que ninguém conhece vale pelo mais parecido: «qeda» é «queda».

    Com o nome de um produto não se supõe nada: «aciete» fica em `dudosas`, e a resposta diz que não o achou.
    """
    r, dudosas, propias = {}, set(), _DE_PREGUNTA | set(de_la_ayuda)
    for p in sueltas(texto):
        x = raiz(p)
        if p in VACIAS:
            continue
        if len(p) > 3 and not p.isdigit() and x not in propias and x not in de_productos:
            if get_close_matches(p, VACIAS, 1, .85):
                continue
            x = (get_close_matches(x, propias, 1, .85) or get_close_matches(x, de_productos, 1, .75) or [x])[0]
            if x not in propias and x in de_productos:
                dudosas.add(x)
        r.setdefault(x, p)
    return r, dudosas


# ---------------------------------------------------------------- de quando

_MESES = ("enero janeiro january", "febrero fevereiro february", "marzo marco march", "abril april", "mayo maio may", "junio junho june", "julio julho july",
          "agosto august", "septiembre setembro september", "octubre outubro october", "noviembre novembro november", "diciembre dezembro december")
_MES = {n: i for i, x in enumerate(_MESES, 1) for n in x.split()}
_DIAS = re.compile(r"\b(?:(?:los|os|the|en|em|nos|in) )*(?:ultimos|last|past) (\d{1,3}) (?:dias|days)\b")
_EN_MES = re.compile(rf"\b(?:en|em|in|de) ({'|'.join(_MES)})\b")
_FRASES = [(re.compile(rf"\b(?:{x})\b"), k) for x, k in (
    ("hoy|hoje|today", "1"), ("anteayer|antes de ayer|anteontem", "anteayer"), ("ayer|ontem|yesterday", "ayer"),
    ("(?:la |na |a )?semana (?:pasada|passada)|last week", "semana_pasada"), ("(?:esta|essa|nesta|la|a|the|this) (?:semana|week)", "semana"),
    ("(?:el |no |o )?mes (?:pasado|passado)|last month", "mes_pasado"), ("(?:este|esse|neste|el|del|o|do|the|this) (?:mes|month)", "mes"),
    ("(?:el |no |o )?ano (?:pasado|passado)|last year", "ano_pasado"), ("(?:este|esse|neste|el|del|o|do|the|this) (?:ano|year)", "ano"))]


def _buscar_periodo(texto):
    """(o que achou, o que falta fazer com isso) no texto já sem acento."""
    for forma in (_DIAS, _EN_MES, *(x for x, _ in _FRASES)):
        m = forma.search(texto)
        if m:
            return forma, m
    return None, None


def sin_periodo(texto):
    texto = llano(texto)
    _, m = _buscar_periodo(texto)
    return texto[:m.start()] + " " + texto[m.end():] if m else texto


def periodo_de(texto):
    """«cuánto vendí ayer» -> (período como o filtro dos informes o espera, como se chama). Sem período, (None, "")."""
    forma, m = _buscar_periodo(llano(texto))
    if not m:
        return None, ""
    hoy = timezone.localdate()
    lunes, ayer = hoy - timedelta(hoy.weekday()), hoy - timedelta(1)
    if forma is _DIAS:
        n = max(int(m[1]), 1)
        return _entre(hoy - timedelta(n - 1), hoy), t("Últimos {n} días", n=n)
    if forma is _EN_MES:
        primero = date(hoy.year - (_MES[m[1]] > hoy.month), _MES[m[1]], 1)
        ultimo = min((primero + timedelta(31)).replace(day=1) - timedelta(1), hoy)
        return _entre(primero, ultimo), _nombre(primero, ultimo)
    k = next(k for x, k in _FRASES if x is forma)
    if k in PERIODOS:
        return k, t(PERIODOS[k])
    return {"ayer": (_entre(ayer, ayer), t("Ayer")), "semana": (_entre(lunes, hoy), t("Esta semana")),
            "anteayer": (_entre(ayer - timedelta(1), ayer - timedelta(1)), _nombre(ayer - timedelta(1))),
            "semana_pasada": (_entre(lunes - timedelta(7), lunes - timedelta(1)), t("La semana pasada"))}[k]


def _entre(desde, hasta):
    return f"{desde}_{hasta}"


def _nombre(desde, hasta=None):
    return f"{desde:%d-%m-%Y}" + (f" a {hasta:%d-%m-%Y}" if hasta and hasta != desde else "")
