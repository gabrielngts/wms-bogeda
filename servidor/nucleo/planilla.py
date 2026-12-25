"""Arquivos que saem: Excel, CSV e texto. Quem chama entrega os títulos, os tipos e as linhas prontas."""
import csv
import io
from datetime import date, datetime

import openpyxl
from django.http import HttpResponse
from django.utils import timezone
from django.utils.http import content_disposition_header
from openpyxl.cell import WriteOnlyCell
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
from openpyxl.styles import Font
from openpyxl.utils import get_column_letter

from .idioma import t

TIPOS = {"xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
         "csv": "text/csv; charset=utf-8", "txt": "text/plain; charset=utf-8"}
# Como o Excel mostra cada tipo. O separador de milhar é o do computador de quem abre.
FORMATOS = {"numero": "#,##0.###", "plata": "#,##0", "costo": "#,##0.##", "por_ciento": "0.0",
            "fecha": "dd-mm-yyyy", "momento": "dd-mm-yyyy hh:mm", "mes": "mm-yyyy"}
ANCHOS = {"texto": 28, "momento": 17, "fecha": 12, "documento": 16, "clave": 22}


def descargar(formato, nombre, titulos, tipos, filas, maquina=False):
    crudo = xlsx(nombre, titulos, tipos, filas) if formato == "xlsx" else plano(titulos, tipos, filas, formato, maquina)
    r = HttpResponse(crudo, content_type=TIPOS[formato])
    r["Content-Disposition"] = content_disposition_header(True, f"{nombre}.{formato}")
    r["Cache-Control"] = "no-store"
    return r


def xlsx(hoja, titulos, tipos, filas):
    libro = openpyxl.Workbook(write_only=True)
    s = libro.create_sheet(hoja[:31])
    s.freeze_panes = "A2"
    for i, (titulo, tipo) in enumerate(zip(titulos, tipos), 1):
        s.column_dimensions[get_column_letter(i)].width = max(ANCHOS.get(tipo, 12), len(titulo) + 3)
    s.append([_celda(s, x, negrita=True) for x in titulos])
    for f in filas:
        s.append([_celda(s, _valor(x), FORMATOS.get(tipo)) for x, tipo in zip(f, tipos)])
    if filas:
        s.auto_filter.ref = f"A1:{get_column_letter(len(titulos))}{len(filas) + 1}"
    fuera = io.BytesIO()
    libro.save(fuera)
    return fuera.getvalue()


def _celda(hoja, x, formato=None, negrita=False):
    if isinstance(x, str):
        x = ILLEGAL_CHARACTERS_RE.sub("", x)  # um caractere de controle impede de abrir o arquivo
    c = WriteOnlyCell(hoja, x)
    if isinstance(x, str):
        c.data_type = "s"  # um nome que começa com «=» é um nome, não uma fórmula
    elif formato:
        c.number_format = formato
    if negrita:
        c.font = Font(bold=True)
    return c


def _valor(x):
    if isinstance(x, datetime):
        return timezone.localtime(x).replace(tzinfo=None)  # o Excel não conhece fuso
    if isinstance(x, bool):
        return t("Sí") if x else t("No")
    return x


def plano(titulos, tipos, filas, formato, maquina=False):
    """O CSV que o Excel do Chile abre com dois cliques, ou texto separado por tabulações.

    `maquina`: quem lê é outro programa. Vírgula entre colunas, ponto decimal e datas 2026-12-31.
    """
    fuera = io.StringIO()
    w = csv.writer(fuera, delimiter="," if maquina else ";" if formato == "csv" else "\t", lineterminator="\r\n")
    w.writerow(titulos)
    w.writerows([_texto(x, tipo, maquina) for x, tipo in zip(f, tipos)] for f in filas)
    return ("" if maquina else "\ufeff") + fuera.getvalue()


def _texto(x, tipo, maquina):
    x = _valor(x)
    if x is None:
        return ""
    if maquina and isinstance(x, date):  # também um datetime
        return x.isoformat(sep=" ", timespec="minutes") if isinstance(x, datetime) else x.isoformat()
    if isinstance(x, datetime):
        return x.strftime("%d-%m-%Y %H:%M")
    if isinstance(x, date):
        return x.strftime("%m-%Y" if tipo == "mes" else "%d-%m-%Y")
    if isinstance(x, str):
        # Num CSV não há como dizer que é texto: o apóstrofo impede que o Excel o execute.
        x = " ".join(x.split())
        return "'" + x if x[:1] in ("=", "+", "-", "@") else x
    x = f"{x:.4f}".rstrip("0").rstrip(".")
    return x if maquina else x.replace(".", ",")
