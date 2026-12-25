"""Excel que entra: produtos com estoque inicial, ou vendas do dia feitas em outro sistema.

Nada é gravado até a pessoa ver o resumo e confirmar. O arquivo é lido de novo a cada passo,
e o que se grava é sempre o que o servidor acabou de conferir, nunca o que a tela mandou de volta.
"""
import csv
import hashlib
import io
import json
import re
import unicodedata
import uuid
import zipfile
from datetime import datetime, time
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

import openpyxl
from django.db import transaction
from django.db.models import Sum
from django.utils import timezone

from . import listas, motor
from . import validar as v
from .models import (
    Bodega, Codigo, Documento, Linea, Movimiento, Producto, ProductoBodega, Registro, Saldo,
)
from .validar import Aviso, bonito

MAX_BYTES, MAX_FILAS, MAX_ABIERTO, POR_DOCUMENTO = 5_000_000, 5_000, 80_000_000, 500
_ESPACIO = uuid.UUID("6f0f6b0e-3c1e-4a57-9d0a-5d1f0c7a2b11")

# campo -> (nome na tela, títulos que costumam aparecer nas planilhas)
CAMPOS = {
    "productos": {
        "nombre": ("Nombre", "nombre producto descripcion articulo detalle item glosa"),
        "codigo": ("Código de barra", "codigodebarra codigodebarras codigobarra codigobarras codbarra codbarras ean ean13 upc barcode gtin"),
        "sku": ("SKU", "sku codigo codigointerno codinterno cod referencia ref codigoproducto"),
        "stock": ("Stock", "stock cantidad cant existencia existencias saldo unidades stockactual inventario"),
        "precio": ("Precio con IVA", "precio pvp precioventa preciodeventa precioconiva preciobruto valorventa valor"),
        "costo": ("Costo sin IVA", "costo costoneto costounitario costopromedio preciocosto preciocompra preciodecompra"),
        "categoria": ("Categoría", "categoria familia rubro linea grupo tipo tipodeproducto"),
        "unidad": ("Se mide en", "unidad unidadmedida unidaddemedida medida um"),
        "ubicacion": ("Ubicación", "ubicacion pasillo estante ubic"),
        "minimo": ("Mínimo", "minimo stockminimo min stockcritico"),
        "maximo": ("Máximo", "maximo stockmaximo max"),
    },
    "ventas": {
        "codigo": ("Código o SKU", "codigodebarra codigodebarras codigobarra codigobarras codbarra codbarras ean barcode sku codigo codigointerno cod referencia codigoproducto"),
        "cantidad": ("Cantidad vendida", "cantidad cant unidades vendidas cantidadvendida qty"),
        "precio": ("Precio con IVA", "precio pvp precioventa preciounitario preciobruto precioconiva"),
    },
}
OBLIGATORIOS = {"productos": ["nombre"], "ventas": ["codigo", "cantidad"]}
UNIDADES = {"KG": "KG", "KILO": "KG", "KILOS": "KG", "KGS": "KG", "LT": "LT", "L": "LT", "LITRO": "LT",
            "LITROS": "LT", "LTS": "LT", "MT": "MT", "M": "MT", "METRO": "MT", "METROS": "MT", "MTS": "MT"}


# ---------------------------------------------------------------- ler o arquivo


def _llano(t):
    t = unicodedata.normalize("NFD", str(t).lower())
    return re.sub(r"[^a-z0-9]", "", t)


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
                raise Aviso(f"Son demasiadas filas. Sepáralo en archivos de {MAX_FILAS} filas.".replace("5000", "5.000"))
        return nombres, nombre, filas
    except Aviso:
        raise
    except Exception:  # openpyxl levanta de tudo com arquivo estragado
        raise Aviso("No se pudo leer el archivo. Ábrelo en Excel y guárdalo de nuevo como .xlsx.") from None


def _leer_csv(crudo):
    try:
        t = crudo.decode("utf-8-sig")
    except UnicodeDecodeError:
        t = crudo.decode("cp1252", "replace")  # o CSV do Excel em espanhol
    if "\x00" in t:
        raise Aviso("Ese archivo no es una planilla. Usa .xlsx o .csv.")
    cabeza = "\n".join(t.splitlines()[:5])
    separador = max(";,\t", key=cabeza.count)
    try:
        filas = [f[:60] for f in csv.reader(io.StringIO(t), delimiter=separador)]
    except csv.Error:
        raise Aviso("No se pudo leer el archivo. Guárdalo como .xlsx.") from None
    if len(filas) > MAX_FILAS + 50:
        raise Aviso("Son demasiadas filas. Sepáralo en archivos de 5.000 filas.")
    return ["CSV"], "CSV", filas


def _hay(x):
    return x is not None and str(x).strip() != ""


def _titulos(filas):
    """A primeira linha com 2 ou mais textos. Muita planilha tem o nome da loja em cima."""
    for i, f in enumerate(filas[:20]):
        if sum(isinstance(x, str) and _hay(x) and not re.fullmatch(r"[\d.,$ ]+", x) for x in f) >= 2:
            return i
    raise Aviso("No encontré los títulos de las columnas. La primera fila debe decir qué es cada una.")


def _adivinar(tipo, titulos):
    libres = {i: _llano(t) for i, t in enumerate(titulos) if _hay(t)}
    r = {}
    for campo, (_, conocidos) in CAMPOS[tipo].items():
        # na ordem da lista: «sku» ganha de «cod» quando a planilha tem os dois
        for conocido in conocidos.split():
            i = next((i for i, t in libres.items() if t == conocido), None)
            if i is not None:
                r[campo] = i
                del libres[i]
                break
    return r


# ---------------------------------------------------------------- células


def _numero(x):
    """Célula numérica ou texto escrito como no Chile: 1.234,5 · $1.990 · 12,5."""
    if isinstance(x, bool) or not _hay(x):
        return None
    if isinstance(x, (int, float, Decimal)):
        n = Decimal(str(x))
    else:
        t = re.sub(r"[\s$\u00a0]", "", str(x)).replace("−", "-")
        if "." in t and t.rfind(".") > t.rfind(",") > -1:  # 1,990.50: escrito como nos Estados Unidos
            t = t.replace(",", "")
        elif "," in t:
            t = t.replace(".", "").replace(",", ".")
        elif re.fullmatch(r"-?\d{1,3}(\.\d{3})+", t):
            t = t.replace(".", "")
        try:
            n = Decimal(t)
        except InvalidOperation:
            raise Aviso(f"«{str(x)[:20]}» no es un número") from None
    if not n.is_finite() or abs(n) > v.TOPE:
        raise Aviso(f"«{str(x)[:20]}» no es un número válido")
    return n


def _plata(x):
    """Preço ou custo. Em pesos não há centavos: «1,990» em texto é mil novecentos e noventa."""
    if isinstance(x, str) and re.fullmatch(r"\d{1,3}(,\d{3})+", re.sub(r"[\s$\u00a0]", "", x)):
        x = x.replace(",", "")
    return _numero(x)


def _precio(x):
    """Um preço de 1,99 é o 1.990 que o Excel entendeu mal."""
    n = _plata(x)
    if n is not None and n % 1 and n < 1000:
        raise Aviso(f"el precio dice {bonito(n)}. Escríbelo sin puntos, comas ni decimales")
    return n


def _codigo(x):
    """Código que o Excel guardou como número volta a ser texto, sem .0 nem E+12."""
    if not _hay(x) or isinstance(x, bool):
        return ""
    if isinstance(x, float):
        if x % 1:
            raise Aviso("el código tiene decimales")
        return str(int(x))
    t = str(x).strip()
    if re.fullmatch(r"\d[.,]?\d*E\+\d+", t, re.I):
        raise Aviso("Excel cortó el código (sale con E+). Cambia la columna a formato número y guarda de nuevo")
    return v.texto(t, "código", 60)


# ---------------------------------------------------------------- o passo a passo


def importar(usuario, datos):
    tipo = v.opcion(datos.get("tipo"), CAMPOS, "Elige qué vas a importar.")
    hojas, hoja, filas = leer_archivo(datos.get("archivo"), datos.get("hoja"))
    inicio = _titulos(filas)
    titulos = [str(t).strip()[:60] if _hay(t) else "" for t in filas[inicio]]
    columnas = datos.get("columnas")
    if columnas is None:
        columnas = _adivinar(tipo, titulos)
    if not isinstance(columnas, dict):
        raise Aviso("Revisa las columnas.")
    columnas = {k: v.entero(i, "las columnas") for k, i in columnas.items() if k in CAMPOS[tipo] and i not in (None, "")}
    if any(i >= len(titulos) for i in columnas.values()):
        raise Aviso("Revisa las columnas.")
    faltan = [CAMPOS[tipo][k][0] for k in OBLIGATORIOS[tipo] if k not in columnas]

    bodega = Bodega.objects.filter(
        empresa_id=usuario.empresa_id, activa=True, tipo=Bodega.NORMAL, pk=v.entero(datos.get("bodega"), "la bodega")
    ).first()
    if not bodega:
        raise Aviso("Esa bodega no existe.", 404)
    base = {
        "hojas": hojas, "hoja": hoja, "titulos": titulos, "columnas": columnas, "faltan": faltan,
        "campos": [{"k": k, "nombre": n, "obligatorio": k in OBLIGATORIOS[tipo]} for k, (n, _) in CAMPOS[tipo].items()],
        "correctos": 0, "problemas": [], "hecho": False,
    }
    if faltan:
        return base
    datos_filas = [
        (inicio + 2 + i, {k: f[c] if c < len(f) else None for k, c in columnas.items()})
        for i, f in enumerate(filas[inicio + 1:])
    ]
    datos_filas = [(n, f) for n, f in datos_filas if any(_hay(x) for x in f.values())]
    if len(datos_filas) > MAX_FILAS:
        raise Aviso("Son demasiadas filas. Sepáralo en archivos de 5.000 filas.")
    with transaction.atomic():
        empresa = motor.turno(usuario)
        hacer = _productos if tipo == "productos" else _ventas
        r = hacer(empresa, usuario, bodega, datos_filas, datos, datos.get("importar") is True)
    r["problemas"].sort(key=lambda p: p["fila"])
    return {**base, **r, "total_problemas": len(r["problemas"]), "problemas": r["problemas"][:200]}


def _mapas(empresa):
    productos = {p.pk: p for p in Producto.objects.filter(empresa=empresa)}
    por_sku = {p.sku.lower(): p for p in productos.values()}
    por_codigo = {}
    for c, pid, f in Codigo.objects.filter(empresa=empresa).values_list("codigo", "producto_id", "factor"):
        por_codigo.update(dict.fromkeys(v.mismo_codigo(c), (productos[pid], f)))
    return productos, por_sku, por_codigo


# ---------------------------------------------------------------- produtos


def _productos(empresa, usuario, bodega, filas, datos, grabar):
    productos, por_sku, por_codigo = _mapas(empresa)
    por_nombre = {p.nombre.lower(): p for p in productos.values()}
    movidos = Movimiento.objects.filter(empresa=empresa)
    con_historia = set(movidos.filter(bodega=bodega).values_list("producto_id", flat=True))
    con_costo = set(movidos.values_list("producto_id", flat=True))  # o custo destes sai das compras
    problemas, buenas, vistos = [], [], {}
    for n, f in filas:
        try:
            p, c = _fila_producto(n, f, por_sku, por_codigo, por_nombre, vistos)
            if p and p.controla_lote and c.get("stock") and p.pk not in con_historia:
                raise Aviso(f"{p.nombre} tiene vencimiento: registra su stock con una entrada")
            buenas.append((n, p, c))
        except Aviso as a:
            problemas.append({"fila": n, "texto": a.texto})
    nuevos = sum(p is None for _, p, _ in buenas)
    con_stock = [(p, c) for _, p, c in buenas if c.get("stock")]
    ignorado = sum(p is not None and p.pk in con_historia for p, _ in con_stock)
    r = {"correctos": len(buenas), "nuevos": nuevos, "actualizados": len(buenas) - nuevos,
         "con_stock": len(con_stock) - ignorado, "stock_ignorado": ignorado, "problemas": problemas,
         "costo_ignorado": sum(p is not None and p.pk in con_costo and c.get("costo", p.costo) != p.costo
                               and not (c.get("stock") and p.pk not in con_historia) for _, p, c in buenas),
         "muestra": [{"nombre": c["nombre"] or p.nombre, "codigo": c["codigo"] or c["sku"], "precio": c.get("precio"),
                      "costo": c.get("costo"), "stock": c.get("stock")} for _, p, c in buenas[:3]]}
    if not grabar or not buenas:
        return r
    r["documentos"] = _grabar_productos(empresa, usuario, bodega, buenas, por_codigo, con_historia, con_costo)
    if len(buenas) > 100:
        listas.refrescar_estadisticas()
    r["hecho"] = True
    return r


def _fila_producto(n, f, por_sku, por_codigo, por_nombre, vistos):
    c = {
        "nombre": v.texto(_como_texto(f.get("nombre")), "nombre", 160),
        "sku": _codigo(f.get("sku"))[:40], "codigo": _codigo(f.get("codigo")),
        "categoria": v.texto(_como_texto(f.get("categoria")), "categoría", 60),
        "ubicacion": v.texto(_como_texto(f.get("ubicacion")), "ubicación", 40),
    }
    p = por_codigo[c["codigo"]][0] if c["codigo"] in por_codigo else None
    q = por_sku.get(c["sku"].lower()) if c["sku"] else None
    if p and q and p.pk != q.pk:
        raise Aviso(f"el código es de {p.nombre} y el SKU es de {q.nombre}")
    p = p or q
    for otro in (por_sku.get(c["codigo"].lower()), por_codigo.get(c["sku"], [None])[0]):
        if otro and otro is not p:
            raise Aviso(f"ese código ya es de {otro.nombre}")
    if not p and not c["sku"] and not c["codigo"]:
        p = por_nombre.get(c["nombre"].lower())
    if not p and not c["nombre"]:
        raise Aviso("falta el nombre")
    if p and not p.activo:
        raise Aviso(f"{p.nombre} está desactivado")
    if _hay(f.get("unidad")):
        c["unidad"] = UNIDADES.get(re.sub(r"[^A-Z]", "", str(f["unidad"]).upper()), "UN")
    if p and c.get("unidad", "UN") not in ("UN", p.unidad):
        raise Aviso(f"{p.nombre} se mide distinto en la app. Cámbialo en su ficha")
    unidad = p.unidad if p else c.get("unidad", "UN")
    if "precio" in f:
        precio = _precio(f["precio"])
        if precio is None:
            raise Aviso("precio vacío")
        c["precio"] = v.redondear(_no_negativo(precio, "el precio"))
    for k, nombre in (("costo", "el costo"), ("stock", "el stock"), ("minimo", "el mínimo"), ("maximo", "el máximo")):
        x = _plata(f.get(k)) if k == "costo" else _numero(f.get(k))
        if x is not None:
            c[k] = _no_negativo(x, nombre).quantize(v.DIEZMIL if k == "costo" else v.MIL, ROUND_HALF_UP)
    if unidad == "UN" and c.get("stock", 0) % 1:
        raise Aviso("el stock tiene decimales y se cuenta en unidades")
    if c.get("maximo") and c["maximo"] < c.get("minimo", 0):
        raise Aviso("el máximo es menor que el mínimo")
    # Repetido dentro do próprio arquivo.
    llaves = [("código", max(v.mismo_codigo(c["codigo"]))), ("SKU", c["sku"].lower())]
    if not c["sku"] and not c["codigo"]:
        llaves.append(("nombre", c["nombre"].lower()))
    if p:
        llaves.append(("producto", p.pk))
    llaves = [k for k in llaves if k[1]]
    for k in llaves:
        if k in vistos:
            raise Aviso(f"{k[0]} repetido, ya está en la fila {vistos[k]}")
    vistos.update(dict.fromkeys(llaves, n))
    return p, c


def _como_texto(x):
    if isinstance(x, float) and x % 1 == 0:
        x = int(x)
    return "" if x is None else str(x)


def _no_negativo(n, nombre):
    if n < 0:
        raise Aviso(f"{nombre} es negativo")
    return n


def _grabar_productos(empresa, usuario, bodega, buenas, por_codigo, con_historia, con_costo):
    usados = set(Producto.objects.filter(empresa=empresa).values_list("sku", flat=True))
    usados |= {c["sku"] for _, _, c in buenas if c["sku"]}
    cuenta = len(usados)
    nuevos, cambios, registros = [], [], []
    for i, (n, p, c) in enumerate(buenas):
        if p is None:
            sku = c["sku"]
            while not sku or (sku in usados and sku != c["sku"]):
                cuenta += 1
                sku = f"P{cuenta:04d}"
            usados.add(sku)
            p = Producto(empresa=empresa, sku=sku, nombre=c["nombre"], categoria=c["categoria"],
                         unidad=c.get("unidad", "UN"), precio=c.get("precio", 0), costo=c.get("costo", 0))
            nuevos.append(p)
            buenas[i] = (n, p, c)
            continue
        antes = {}
        for k in ("nombre", "categoria", "precio"):
            if c.get(k) not in (None, "") and c[k] != getattr(p, k):
                antes[k] = getattr(p, k)
                setattr(p, k, c[k])
        if "costo" in c and p.pk not in con_costo and not c.get("stock"):
            p.costo = c["costo"]
            cambios.append(p)
        if antes:
            cambios.append(p)
            registros.append(Registro(empresa=empresa, usuario=usuario, accion="importar", objeto="producto",
                                      objeto_id=p.pk, antes=antes, despues={k: getattr(p, k) for k in antes}))
    Producto.objects.bulk_create(nuevos, batch_size=500)
    Producto.objects.bulk_update({p.pk: p for p in cambios}.values(), ["nombre", "categoria", "precio", "costo"], batch_size=500)
    # Custo que não veio de uma compra: anular a única compra volta a ele.
    registros += [Registro(empresa=empresa, usuario=usuario, accion="costo", objeto="producto", objeto_id=p.pk,
                           despues={"costo": str(c["costo"])})
                  for _, p, c in buenas if "costo" in c and p.pk not in con_costo]
    Registro.objects.bulk_create(registros, batch_size=500)
    Codigo.objects.bulk_create(
        [Codigo(empresa=empresa, producto=p, codigo=c["codigo"]) for _, p, c in buenas
         if c["codigo"] and c["codigo"] not in por_codigo], batch_size=500)
    _grabar_lugares(bodega, buenas)
    motor.tocar(empresa, [p.pk for _, p, _ in buenas])

    # Só entra estoque inicial em quem nunca teve movimento: importar de novo não dobra nada.
    lineas = [{"producto": p.pk, "cantidad": str(c["stock"]), "costo": str(c["costo"]) if "costo" in c else None}
              for _, p, c in buenas if c.get("stock") and p.pk not in con_historia]
    return _documentos(usuario, bodega, "ENTRADA", "SALDO_INICIAL", lineas, uuid.uuid4())


def _grabar_lugares(bodega, buenas):
    con_lugar = [(p, c) for _, p, c in buenas if c["ubicacion"] or "minimo" in c or "maximo" in c]
    hay = {x.producto_id: x for x in ProductoBodega.objects.filter(bodega=bodega, producto__in=[p for p, _ in con_lugar])}
    nuevos = []
    for p, c in con_lugar:
        x = hay.get(p.pk) or ProductoBodega(producto=p, bodega=bodega)
        x.ubicacion = c["ubicacion"] or x.ubicacion
        x.minimo, x.maximo = c.get("minimo", x.minimo), c.get("maximo", x.maximo)
        if x.maximo and x.maximo < x.minimo:
            x.maximo = 0
        if p.pk in hay:
            ProductoBodega.objects.filter(producto=p, bodega=bodega).update(
                ubicacion=x.ubicacion, minimo=x.minimo, maximo=x.maximo)
        else:
            nuevos.append(x)
    ProductoBodega.objects.bulk_create(nuevos, batch_size=500)


def _documentos(usuario, bodega, tipo, motivo, lineas, semilla, **extra):
    r = []
    for i in range(0, len(lineas), POR_DOCUMENTO):
        doc, _ = motor.registrar(usuario, {
            "uid": str(uuid.uuid5(semilla, str(i))), "tipo": tipo, "motivo": motivo, "bodega": bodega.pk,
            "lineas": lineas[i:i + POR_DOCUMENTO], "nota": "Importado desde Excel", **extra,
        })
        r.append({"id": doc.pk, "tipo": doc.tipo, "numero": doc.numero})
    return r


# ---------------------------------------------------------------- vendas do dia


def _ventas(empresa, usuario, bodega, filas, datos, grabar):
    _, por_sku, por_codigo = _mapas(empresa)
    dia = v.dia(datos["fecha"], "las ventas") if datos.get("fecha") else timezone.localdate()
    atras = (timezone.localdate() - dia).days
    if not 0 <= atras <= 29:
        raise Aviso("Solo se importan ventas de los últimos 30 días.")
    problemas, juntas, huella = [], {}, []
    for n, f in filas:
        try:
            codigo, cantidad = _codigo(f.get("codigo")), _numero(f.get("cantidad"))
            precio = _precio(f.get("precio"))
            huella.append([codigo, str(cantidad), str(precio)])
            if not codigo:
                raise Aviso("falta el código")
            p, factor = por_codigo.get(codigo) or (por_sku.get(codigo.lower()), 1)
            if not p:
                raise Aviso(f"no existe el código {codigo}")
            if not cantidad:
                raise Aviso("cantidad vacía")
            if cantidad < 0:
                raise Aviso("cantidad negativa: registra la devolución aparte")
            cantidad = (cantidad * factor).quantize(v.MIL, ROUND_HALF_UP)
            if p.unidad == "UN" and cantidad % 1:
                raise Aviso(f"{p.nombre} se vende en unidades enteras")
            if precio is not None and precio < 0:
                raise Aviso("precio negativo")
            x = juntas.setdefault(p.pk, {"p": p, "n": Decimal(0), "total": Decimal(0), "filas": 0})
            x["n"] += cantidad
            x["filas"] += 1
            x["total"] += cantidad * (p.precio if precio is None else precio / factor)
        except Aviso as a:
            problemas.append({"fila": n, "texto": a.texto})

    # O mesmo conteúdo no mesmo dia é o mesmo arquivo, ainda que o nome mude. «otra» diz que são outras vendas.
    otra = str(v.clave_unica(datos["otra"])) if datos.get("otra") else ""
    marca = json.dumps([empresa.pk, bodega.pk, dia.isoformat(), otra, sorted(huella)])
    semilla = uuid.uuid5(_ESPACIO, hashlib.sha256(marca.encode()).hexdigest())
    ya, vuelta = _ya_importadas(empresa, semilla)
    repetidas = [x for pid, x in juntas.items() if pid in ya]
    nuevas = [x for pid, x in juntas.items() if pid not in ya]

    saldos = dict(Saldo.objects.filter(bodega=bodega, producto__in=[x["p"] for x in nuevas])
                  .values_list("producto_id").annotate(n=Sum("cantidad")))
    negativos = [f"{x['p'].nombre}: hay {bonito(saldos.get(x['p'].pk, 0))}, se vendieron {bonito(x['n'])}"
                 for x in nuevas if x["n"] > saldos.get(x["p"].pk, 0)]
    # Contado nesse dia ou depois: o que se vendeu antes da contagem já não estava lá.
    contados = Linea.objects.filter(
        documento__tipo=Documento.CONTEO, documento__bodega=bodega, producto__in=[x["p"] for x in nuevas],
        documento__estado__in=[Documento.PENDIENTE, Documento.CERRADO],
        contado_en__gte=timezone.make_aware(datetime.combine(dia, time.min)),
    ).values_list("producto_id", flat=True).distinct().count()
    r = {"contados": contados, "correctos": sum(x["filas"] for x in nuevas), "productos": len(nuevas),
         "unidades": sum(x["n"] for x in nuevas), "total": v.redondear(sum((x["total"] for x in nuevas), Decimal(0))),
         "negativos": negativos[:50], "ya_importados": len(repetidas), "problemas": problemas,
         "documentos_previos": [{"id": d.pk, "tipo": d.tipo, "numero": d.numero} for d in vuelta]}
    if not grabar or not nuevas:
        return r
    ahora = timezone.now()
    fecha = ahora if not atras else timezone.make_aware(datetime.combine(dia, time(23, 59)))
    lineas = [{"producto": x["p"].pk, "cantidad": str(x["n"]), "precio": v.redondear(x["total"] / x["n"])} for x in nuevas]
    # sin_senal: a venda já aconteceu no outro sistema. Recusar não traz a mercadoria de volta.
    r["documentos"] = _documentos(usuario, bodega, "SALIDA", "VENTA", lineas,
                                  uuid.uuid5(semilla, f"vuelta {_vueltas(empresa, semilla)}"),
                                  sin_senal=True, fecha=fecha.isoformat())
    r["hecho"] = True
    return r


def _uids(semilla, vuelta):
    return [uuid.uuid5(uuid.uuid5(semilla, f"vuelta {vuelta}"), str(i)) for i in range(0, MAX_FILAS, POR_DOCUMENTO)]


def _vueltas(empresa, semilla):
    """Quantas vezes este arquivo já gravou algo, contando o que depois foi anulado."""
    n = 0
    while Documento.objects.filter(empresa=empresa, uid__in=_uids(semilla, n)).exists():
        n += 1
    return n


def _ya_importadas(empresa, semilla):
    uids = [u for n in range(_vueltas(empresa, semilla)) for u in _uids(semilla, n)]
    docs = list(Documento.objects.filter(empresa=empresa, uid__in=uids, estado=Documento.CERRADO))
    return {x for d in docs for x in d.lineas.values_list("producto_id", flat=True)}, docs


# ---------------------------------------------------------------- planilha de exemplo


def planilla(tipo):
    libro = openpyxl.Workbook()
    s = libro.active
    if tipo == "ventas":
        s.title = "Ventas"
        filas = [["Código", "Cantidad", "Precio"], ["7800001000019", 6, 1990], ["ACE01", 2, 1990]]
    else:
        s.title = "Productos"
        filas = [["Nombre", "Código de barra", "SKU", "Stock", "Precio con IVA", "Costo sin IVA", "Categoría",
                  "Ubicación", "Mínimo", "Máximo"],
                 ["Aceite 1 L", "7800001000019", "ACE01", 24, 1990, 1150, "Abarrotes", "A-03", 20, 80]]
    for f in filas:
        s.append(f)
    for i, t in enumerate(filas[0]):
        s.column_dimensions[openpyxl.utils.get_column_letter(i + 1)].width = max(14, len(t) + 4)
    for celda in s[1]:
        celda.font = openpyxl.styles.Font(bold=True)
    fuera = io.BytesIO()
    libro.save(fuera)
    return fuera.getvalue()
