"""Produtos com estoque inicial. Importar de novo atualiza a ficha e nunca dobra o estoque."""
import re
import uuid
from decimal import ROUND_HALF_UP

from django.db import connection

from ..models import Codigo, Movimiento, Producto, ProductoBodega, Registro
from ..nucleo import validar as v
from ..nucleo.base import tocar
from ..nucleo.idioma import t
from ..nucleo.validar import Aviso
from . import archivo as celda
from .comun import documentos, mapas

# campo -> (nome na tela, títulos que costumam aparecer nas planilhas)
CAMPOS = {
    "nombre": ("Nombre", "nombre producto descripcion articulo detalle item glosa nome descricao produto artigo name product description title"),
    "codigo": ("Código de barra", "codigodebarra codigodebarras codigobarra codigobarras codbarra codbarras ean ean13 upc barcode gtin"),
    "sku": ("SKU", "sku codigo codigointerno codinterno cod referencia ref codigoproducto codigoproduto code itemcode productcode reference"),
    "stock": ("Stock", "stock cantidad cant existencia existencias saldo unidades stockactual inventario estoque quantidade qtd quantity qty onhand inventory"),
    "precio": ("Precio con IVA", "precio pvp precioventa preciodeventa precioconiva preciobruto valorventa valor preco precovenda precodevenda price saleprice sellingprice retailprice"),
    "costo": ("Costo sin IVA", "costo costoneto costounitario costopromedio preciocosto preciocompra preciodecompra custo precocusto precodecusto custounitario cost unitcost costprice"),
    "categoria": ("Categoría", "categoria familia rubro linea grupo tipo tipodeproducto category family group"),
    "unidad": ("Se mide en", "unidad unidadmedida unidaddemedida medida um unidade unidadedemedida unit uom unitofmeasure"),
    "ubicacion": ("Ubicación", "ubicacion pasillo estante ubic localizacao corredor prateleira location shelf bin aisle"),
    "minimo": ("Mínimo", "minimo stockminimo min stockcritico estoqueminimo minimum minstock"),
    "maximo": ("Máximo", "maximo stockmaximo max estoquemaximo maximum maxstock"),
}
OBLIGATORIOS = ("nombre",)
TITULO = "Productos"
EJEMPLO = [["nombre", "codigo", "sku", "stock", "precio", "costo", "categoria", "ubicacion", "minimo", "maximo"],
           ["Aceite 1 L", "7800001000019", "ACE01", 24, 1990, 1150, "Abarrotes", "A-03", 20, 80]]
UNIDADES = {"KG": "KG", "KILO": "KG", "KILOS": "KG", "KGS": "KG", "LT": "LT", "L": "LT", "LITRO": "LT",
            "LITROS": "LT", "LTS": "LT", "MT": "MT", "M": "MT", "METRO": "MT", "METROS": "MT", "MTS": "MT"}


def leer(empresa, usuario, bodega, filas, datos, grabar):
    productos, por_sku, por_codigo = mapas(empresa)
    por_nombre = {p.nombre.lower(): p for p in productos.values()}
    movidos = Movimiento.objects.filter(empresa=empresa)
    con_historia = set(movidos.filter(bodega=bodega).values_list("producto_id", flat=True))
    con_costo = set(movidos.values_list("producto_id", flat=True))  # o custo destes sai das compras
    problemas, buenas, vistos = [], [], {}
    for n, f in filas:
        try:
            p, c = _fila_producto(n, f, por_sku, por_codigo, por_nombre, vistos)
            if p and p.controla_lote and c.get("stock") and p.pk not in con_historia:
                raise Aviso(t("{nombre} tiene vencimiento: registra su stock con una entrada", nombre=p.nombre))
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
    r["documentos"] = _grabar_productos(empresa, usuario, bodega, buenas, por_codigo, con_historia, con_costo, datos.get("nota"))
    if len(buenas) > 100:
        refrescar_estadisticas()
    r["hecho"] = True
    return r


def _fila_producto(n, f, por_sku, por_codigo, por_nombre, vistos):
    c = {
        "nombre": v.texto(celda.como_texto(f.get("nombre")), "el nombre", 160),
        "sku": celda.codigo(f.get("sku"))[:40], "codigo": celda.codigo(f.get("codigo")),
        "categoria": v.texto(celda.como_texto(f.get("categoria")), "la categoría", 60),
        "ubicacion": v.texto(celda.como_texto(f.get("ubicacion")), "la ubicación", 40),
    }
    p = por_codigo[c["codigo"]][0] if c["codigo"] in por_codigo else None
    q = por_sku.get(c["sku"].lower()) if c["sku"] else None
    if p and q and p.pk != q.pk:
        raise Aviso(t("el código es de {uno} y el SKU es de {otro}", uno=p.nombre, otro=q.nombre))
    p = p or q
    for otro in (por_sku.get(c["codigo"].lower()), por_codigo.get(c["sku"], [None])[0]):
        if otro and otro is not p:
            raise Aviso(t("ese código ya es de {nombre}", nombre=otro.nombre))
    if not p and not c["sku"] and not c["codigo"]:
        p = por_nombre.get(c["nombre"].lower())
    if not p and not c["nombre"]:
        raise Aviso("falta el nombre")
    if p and not p.activo:
        raise Aviso(t("{nombre} está desactivado", nombre=p.nombre))
    if celda.hay(f.get("unidad")):
        c["unidad"] = UNIDADES.get(re.sub(r"[^A-Z]", "", str(f["unidad"]).upper()), "UN")
    if p and c.get("unidad", "UN") not in ("UN", p.unidad):
        raise Aviso(t("{nombre} se mide distinto en la app. Cámbialo en su ficha", nombre=p.nombre))
    unidad = p.unidad if p else c.get("unidad", "UN")
    if "precio" in f:
        precio = celda.precio(f["precio"])
        if precio is None:
            raise Aviso("precio vacío")
        c["precio"] = v.redondear(celda.no_negativo(precio, "el precio"))
    for k, nombre in (("costo", "el costo"), ("stock", "el stock"), ("minimo", "el mínimo"), ("maximo", "el máximo")):
        x = celda.plata(f.get(k)) if k == "costo" else celda.numero(f.get(k))
        if x is not None:
            c[k] = celda.no_negativo(x, nombre).quantize(v.DIEZMIL if k == "costo" else v.MIL, ROUND_HALF_UP)
    if unidad == "UN" and c.get("stock", 0) % 1:
        raise Aviso("el stock tiene decimales y se cuenta en unidades")
    if c.get("maximo") and c["maximo"] < c.get("minimo", 0):
        raise Aviso("el máximo es menor que el mínimo")
    # Repetido dentro do próprio arquivo.
    llaves = [(t("código"), max(v.mismo_codigo(c["codigo"]))), ("SKU", c["sku"].lower())]
    if not c["sku"] and not c["codigo"]:
        llaves.append((t("nombre"), c["nombre"].lower()))
    if p:
        llaves.append((t("producto"), p.pk))
    llaves = [k for k in llaves if k[1]]
    for k in llaves:
        if k in vistos:
            raise Aviso(t("{campo} repetido, ya está en la fila {n}", campo=k[0], n=vistos[k]))
    vistos.update(dict.fromkeys(llaves, n))
    return p, c


def _grabar_productos(empresa, usuario, bodega, buenas, por_codigo, con_historia, con_costo, nota):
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
    tocar(empresa, [p.pk for _, p, _ in buenas])

    # Só entra estoque inicial em quem nunca teve movimento: importar de novo não dobra nada.
    lineas = [{"producto": p.pk, "cantidad": str(c["stock"]), "costo": str(c["costo"]) if "costo" in c else None}
              for _, p, c in buenas if c.get("stock") and p.pk not in con_historia]
    return documentos(usuario, bodega, "ENTRADA", "SALDO_INICIAL", lineas, uuid.uuid4(), nota)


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


def refrescar_estadisticas():
    """Depois de gravar milhares de linhas, o banco ainda acha que as tabelas estão vazias e planeja mal."""
    with connection.cursor() as c:
        c.execute("analyze producto, codigo, producto_bodega, saldo, movimiento, documento, linea")
