"""Leitura do que chega de fora. Tudo que é inválido vira Aviso, com texto para o usuário."""
import uuid
from datetime import date
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.validators import validate_email

MIL = Decimal("0.001")
DIEZMIL = Decimal("0.0001")
TOPE = Decimal("99999999")


class Aviso(Exception):
    """Erro esperado. `texto` vai para a tela como está."""

    def __init__(self, texto, estado=400, codigo="", **datos):
        super().__init__(texto)
        self.texto, self.estado, self.codigo, self.datos = texto, estado, codigo, datos


def texto(valor, campo, maximo=160, obligatorio=False):
    if valor is None:
        valor = ""
    if not isinstance(valor, str):
        raise Aviso(f"Revisa el campo {campo}.")
    valor = " ".join(valor.replace("\x00", "").split())
    if obligatorio and not valor:
        raise Aviso(f"Falta {campo}.")
    if len(valor) > maximo:
        raise Aviso(f"El campo {campo} es muy largo (máximo {maximo} letras).")
    return valor


def correo(valor):
    valor = texto(valor, "el correo", 254, obligatorio=True).lower()
    try:
        validate_email(valor)
    except ValidationError:
        raise Aviso("Ese correo no es válido.") from None
    return valor


def clave_nueva(valor, usuario):
    if not isinstance(valor, str):
        raise Aviso("Falta la clave.")
    try:
        validate_password(valor, usuario)
    except ValidationError as e:
        raise Aviso(" ".join(e.messages)) from None
    return valor


def numero(valor, campo, minimo=Decimal(0), paso=MIL):
    if isinstance(valor, bool) or not isinstance(valor, (int, float, str)):
        raise Aviso(f"Revisa el número en {campo}.")
    try:
        n = Decimal(str(valor).strip())
    except InvalidOperation:
        raise Aviso(f"Revisa el número en {campo}.") from None
    if not n.is_finite() or n > TOPE or n < minimo:
        raise Aviso(f"Revisa el número en {campo}.")
    if n != n.quantize(paso):
        raise Aviso(f"Demasiados decimales en {campo}.")
    return n.quantize(paso)


def positivo(valor, campo):
    n = numero(valor, campo)
    if n == 0:
        raise Aviso(f"La cantidad de {campo} debe ser mayor que cero.")
    return n


def pesos(valor, campo):
    return int(numero(valor, campo, paso=Decimal(1)))


def redondear(n):
    """Pesos inteiros, com o meio para cima, igual ao que a tela mostra."""
    return int(Decimal(n).quantize(Decimal(1), ROUND_HALF_UP))


def mismo_codigo(codigo):
    """UPC de 12 números e EAN de 13 com zero na frente são o mesmo. Cada leitor entrega de um jeito."""
    if codigo.isascii() and codigo.isdigit():
        if len(codigo) == 12:
            return [codigo, "0" + codigo]
        if len(codigo) == 13 and codigo[0] == "0":
            return [codigo, codigo[1:]]
    return [codigo]


def si_no(valor, campo):
    if not isinstance(valor, bool):
        raise Aviso(f"Revisa el campo {campo}.")
    return valor


def opcion(valor, opciones, mensaje, **extra):
    if not isinstance(valor, str) or valor not in opciones:
        raise Aviso(mensaje, **extra)
    return valor


def clave_unica(valor):
    try:
        return uuid.UUID(str(valor))
    except ValueError:
        raise Aviso("Falta el identificador del documento.") from None


def entero(valor, campo):
    if isinstance(valor, bool) or not isinstance(valor, (int, str)):
        raise Aviso(f"Revisa {campo}.")
    try:
        n = int(valor)
    except ValueError:
        raise Aviso(f"Revisa {campo}.") from None
    if not 0 <= n < 2**62:
        raise Aviso(f"Revisa {campo}.")
    return n


def dia(valor, campo):
    try:
        d = date.fromisoformat(valor)
    except (TypeError, ValueError):
        d = None
    if not d or not 2000 <= d.year <= 2100:  # «0027» é um ano digitado pela metade
        raise Aviso(f"Revisa la fecha en {campo}.")
    return d


def lista(valor, campo, maximo=500):
    if not isinstance(valor, list) or not all(isinstance(x, dict) for x in valor):
        raise Aviso(f"Revisa {campo}.")
    if len(valor) > maximo:
        raise Aviso(f"Son demasiados {campo} de una vez (máximo {maximo}).")
    return valor


def bonito(n):
    """3.000 -> 3 · 2.500 -> 2,5 (como se escribe en Chile)."""
    n = Decimal(n)
    t = f"{n:,.3f}".rstrip("0").rstrip(".") if n % 1 else f"{int(n):,}"
    return t.replace(",", "·").replace(".", ",").replace("·", ".")


def campos(datos, **como):
    """Lê só o que veio: campos(datos, giro=(texto, "el giro")) -> {"giro": ...}."""
    return {k: f(datos[k], *resto) for k, (f, *resto) in como.items() if k in datos}


def enteras(producto, *cantidades):
    """O que se conta em unidades não tem metade."""
    if producto.unidad == "UN" and any(n % 1 for n in cantidades):
        raise Aviso(f"{producto.nombre} se cuenta en unidades enteras.")


def sumar(pares):
    """[(chave, n), ...] -> {chave: soma}, sem os zeros."""
    r = {}
    for k, n in pares:
        r[k] = r.get(k, Decimal(0)) + n
    return {k: n for k, n in r.items() if n}
