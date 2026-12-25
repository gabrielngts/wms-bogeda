"""Abre a planilha e entende as células. Não sabe o que é um produto nem uma venda."""
import csv
import io
import re
import unicodedata
import zipfile
from decimal import Decimal, InvalidOperation

import openpyxl

from ..nucleo import validar as v
from ..nucleo.idioma import en_todos, t
from ..nucleo.validar import Aviso, bonito

MAX_BYTES, MAX_FILAS, MAX_ABIERTO = 5_000_000, 5_000, 80_000_000
MUCHAS = "Son demasiadas filas. Sepáralo en archivos de 5.000 filas."


def leer_archivo(archivo, hoja=None):
    """Devolve (nomes das abas, aba usada, linhas como listas de valores)."""
    if archivo is None:
        raise Aviso("Elige un archivo.")
    if archivo.size > MAX_BYTES:
        raise Aviso("El archivo es muy grande (máximo 5 MB).")
    crudo = archivo.read()
    if crudo[:4] == b"PK\x03\x04":
        return _leer_xlsx(crudo, hoja)
    if crudo[:4] == b"\xd0\xcf\x11\xe0":
        raise Aviso("Es un Excel antiguo (.xls). Ábrelo y guárdalo como .xlsx.")
    return _leer_csv(crudo)


def _leer_xlsx(crudo, hoja):
    try:
        with zipfile.ZipFile(io.BytesIO(crudo)) as z:
            # Arquivo pequeno que se abre em gigabytes: recusa antes de abrir.
            if sum(i.file_size for i in z.infolist()) > MAX_ABIERTO:
                raise Aviso("El archivo es muy grande por dentro. Borra las hojas que no usas.")
        libro = openpyxl.load_workbook(io.BytesIO(crudo), read_only=True, data_only=True)
        nombres = [s.title for s in libro.worksheets]
        if not nombres:
            raise Aviso("El archivo no tiene hojas.")
        nombre = hoja if hoja in nombres else nombres[0]
        s = libro[nombre]
        s.reset_dimensions()  # alguns sistemas gravam o tamanho errado
        filas = []
        for f in s.iter_rows(values_only=True):
            filas.append(list(f[:60]))
            if len(filas) > MAX_FILAS + 50:
                raise Aviso(MUCHAS)
        return nombres, nombre, filas
    except Aviso:
        raise
    except Exception:  # openpyxl levanta de tudo com arquivo estragado
        raise Aviso("No se pudo leer el archivo. Ábrelo en Excel y guárdalo de nuevo como .xlsx.") from None


def _leer_csv(crudo):
    try:
        texto = crudo.decode("utf-8-sig")
    except UnicodeDecodeError:
        texto = crudo.decode("cp1252", "replace")  # o CSV do Excel em espanhol
    if "\x00" in texto:
        raise Aviso("Ese archivo no es una planilla. Usa .xlsx o .csv.")
    cabeza = "\n".join(texto.splitlines()[:5])
    separador = max(";,\t", key=cabeza.count)
    try:
        filas = [f[:60] for f in csv.reader(io.StringIO(texto), delimiter=separador)]
    except csv.Error:
        raise Aviso("No se pudo leer el archivo. Guárdalo como .xlsx.") from None
    if len(filas) > MAX_FILAS + 50:
        raise Aviso(MUCHAS)
    return ["CSV"], "CSV", filas


def titulos(filas):
    """A linha dos títulos: a primeira com 2 ou mais textos. Muita planilha tem o nome da loja em cima."""
    for i, f in enumerate(filas[:20]):
        if sum(isinstance(x, str) and hay(x) and not re.fullmatch(r"[\d.,$ ]+", x) for x in f) >= 2:
            return i
    raise Aviso("No encontré los títulos de las columnas. La primera fila debe decir qué es cada una.")


def adivinar(campos, nombres):
    """Que coluna é cada campo, pelo título."""
    libres = {i: _llano(x) for i, x in enumerate(nombres) if hay(x)}
    r = {}
    for campo, (nombre, conocidos) in campos.items():
        # Primeiro o nome que a tela mostra. Depois na ordem da lista: «sku» ganha de «cod» se a planilha tem os dois.
        for conocido in [*map(_llano, en_todos(nombre)), *conocidos.split()]:
            i = next((i for i, x in libres.items() if x == conocido), None)
            if i is not None:
                r[campo] = i
                del libres[i]
                break
    return r


def _llano(x):
    return re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFD", str(x).lower()))


# ---------------------------------------------------------------- células


def hay(x):
    return x is not None and str(x).strip() != ""


def como_texto(x):
    if isinstance(x, float) and x % 1 == 0:
        x = int(x)
    return "" if x is None else str(x)


def numero(x):
    """Célula numérica ou texto escrito como no Chile: 1.234,5 · $1.990 · 12,5."""
    if isinstance(x, bool) or not hay(x):
        return None
    if isinstance(x, (int, float, Decimal)):
        n = Decimal(str(x))
    else:
        s = re.sub(r"[\s$\u00a0]", "", str(x)).replace("−", "-")
        if "." in s and s.rfind(".") > s.rfind(",") > -1:  # 1,990.50: escrito como nos Estados Unidos
            s = s.replace(",", "")
        elif "," in s:
            s = s.replace(".", "").replace(",", ".")
        elif re.fullmatch(r"-?\d{1,3}(\.\d{3})+", s):
            s = s.replace(".", "")
        try:
            n = Decimal(s)
        except InvalidOperation:
            raise Aviso(t("«{x}» no es un número", x=str(x)[:20])) from None
    if not n.is_finite() or abs(n) > v.TOPE:
        raise Aviso(t("«{x}» no es un número válido", x=str(x)[:20]))
    return n


def plata(x):
    """Preço ou custo. Em pesos não há centavos: «1,990» em texto é mil novecentos e noventa."""
    if isinstance(x, str) and re.fullmatch(r"\d{1,3}(,\d{3})+", re.sub(r"[\s$\u00a0]", "", x)):
        x = x.replace(",", "")
    return numero(x)


def precio(x):
    """Um preço de 1,99 é o 1.990 que o Excel entendeu mal."""
    n = plata(x)
    if n is not None and n % 1 and n < 1000:
        raise Aviso(t("el precio dice {n}. Escríbelo sin puntos, comas ni decimales", n=bonito(n)))
    return n


def codigo(x):
    """Código que o Excel guardou como número volta a ser texto, sem .0 nem E+12."""
    if not hay(x) or isinstance(x, bool):
        return ""
    if isinstance(x, float):
        if x % 1:
            raise Aviso("el código tiene decimales")
        return str(int(x))
    s = str(x).strip()
    if re.fullmatch(r"\d[.,]?\d*E\+\d+", s, re.I):
        raise Aviso("Excel cortó el código (sale con E+). Cambia la columna a formato número y guarda de nuevo")
    return v.texto(s, "el código", 60)


def no_negativo(n, nombre):
    if n < 0:
        raise Aviso(t("{nombre} es negativo", nombre=t(nombre)))
    return n


def escribir(titulo, filas):
    """Uma planilha nova, com a primeira linha em negrito."""
    libro = openpyxl.Workbook()
    s = libro.active
    s.title = titulo
    for f in filas:
        s.append(f)
    for celda in s[1]:
        celda.font = openpyxl.styles.Font(bold=True)
        s.column_dimensions[celda.column_letter].width = max(14, len(celda.value) + 4)
    fuera = io.BytesIO()
    libro.save(fuera)
    return fuera.getvalue()
