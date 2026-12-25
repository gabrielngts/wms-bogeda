"""O que se vende e com quem: produtos, códigos, contatos."""
from django.urls import path

from ..models import Codigo, Producto
from ..nucleo import validar as v
from ..nucleo.base import bodega_actual, sin_costo, ver
from ..nucleo.http import PAGINA, con_mas, mueve, pagina, ruta, todos
from ..nucleo.idioma import t
from ..nucleo.validar import Aviso
from ..stock import consultas as stock
from . import consultas, contactos, productos


@todos
def ver_productos(request, datos):
    b = bodega_actual(request.user, datos)
    q = v.texto(datos.get("q"), "la búsqueda", 80)
    salto = pagina(datos)
    filas = consultas.productos(b.empresa_id, b.pk, q, datos.get("filtro", ""), PAGINA + 1, salto)
    totales = [f.pop("total") for f in filas]
    return con_mas([sin_costo(request.user, f) for f in filas], None if salto else max(totales, default=0))


@todos
def ver_producto(request, datos, pk):
    return productos.ficha(request.user, productos.buscar(request.user, pk))


@mueve
def crear_producto(request, datos):
    return productos.ficha(request.user, productos.crear(request.user, datos)), 201


@mueve
def cambiar_producto(request, datos, pk):
    return productos.ficha(request.user, productos.modificar(request.user, pk, datos))


@todos
def ver_historial(request, datos, pk):
    p = productos.buscar(request.user, pk)
    filas = stock.historial(p.empresa_id, p.pk, PAGINA + 1, pagina(datos))
    return con_mas([sin_costo(request.user, f) for f in filas])


@todos
def ver_codigo(request, datos, codigo):
    e, codigo = request.user.empresa_id, v.texto(codigo, "el código", 60, obligatorio=True)
    c = Codigo.objects.filter(empresa_id=e, codigo__in=v.mismo_codigo(codigo)).select_related("producto").first()
    p = c.producto if c else Producto.objects.filter(empresa_id=e, sku__iexact=codigo).first()
    if not p:
        raise Aviso(t("El código {codigo} no está registrado.", codigo=codigo), 404, "codigo_nuevo")
    b = bodega_actual(request.user, datos)
    s = next(x for x in stock.stock(e, p.pk) if x["bodega"] == b.pk)
    return sin_costo(request.user, {
        **ver(p, ("id", "nombre", "sku", "unidad", "precio", "activo", "costo", "controla_lote")),
        "disponible": s["disponible"], "ubicacion": s["ubicacion"], "factor": c.factor if c else 1})


@todos
def ver_categorias(request, datos):
    return {"filas": list(
        Producto.objects.filter(empresa_id=request.user.empresa_id).exclude(categoria="")
        .order_by("categoria").values_list("categoria", flat=True).distinct()
    )}


@mueve
def ver_contactos(request, datos):
    return {"filas": contactos.lista(request.user, datos.get("tipo"))}


@mueve
def crear_contacto(request, datos):
    return ver(contactos.crear(request.user, datos), contactos.CAMPOS), 201


@mueve
def cambiar_contacto(request, datos, pk):
    return ver(contactos.modificar(request.user, pk, datos), contactos.CAMPOS)


rutas = [
    path("productos", ruta(GET=ver_productos, POST=crear_producto)),
    path("productos/<int:pk>", ruta(GET=ver_producto, PATCH=cambiar_producto)),
    path("productos/<int:pk>/historial", ruta(GET=ver_historial)),
    path("codigo/<path:codigo>", ruta(GET=ver_codigo)),
    path("categorias", ruta(GET=ver_categorias)),
    path("contactos", ruta(GET=ver_contactos, POST=crear_contacto)),
    path("contactos/<int:pk>", ruta(PATCH=cambiar_contacto)),
]
