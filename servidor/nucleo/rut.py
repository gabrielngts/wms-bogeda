"""RUT chileno: validação por módulo 11 e formatação."""
import re

from . import validar as v
from .validar import Aviso


def digito(cuerpo: str) -> str:
    suma, factor = 0, 2
    for c in reversed(cuerpo):
        suma += int(c) * factor
        factor = 2 if factor == 7 else factor + 1
    resto = 11 - suma % 11
    return {11: "0", 10: "K"}.get(resto, str(resto))


def normalizar(rut: str) -> str:
    """'12.345.678-5' -> '12345678-5'. Lança ValueError se for inválido."""
    limpio = re.sub(r"[.\s-]", "", rut or "").upper()
    if not re.fullmatch(r"[0-9]{6,9}[0-9K]", limpio):
        raise ValueError("RUT inválido")
    cuerpo, dv = limpio[:-1].lstrip("0"), limpio[-1]
    if not cuerpo or digito(cuerpo) != dv:
        raise ValueError("RUT inválido: el dígito verificador no corresponde")
    return f"{cuerpo}-{dv}"


def leer(valor):
    """O RUT que a tela mandou. Vazio pode; errado não."""
    valor = v.texto(valor, "el RUT", 20)
    try:
        return normalizar(valor) if valor else ""
    except ValueError:
        raise Aviso("Ese RUT no es válido. Revisa el dígito final.") from None
