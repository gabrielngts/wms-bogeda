"""A busca de produtos."""
from ..nucleo.base import filas
from ..stock.consultas import VENCE

_LIMPIO = "translate(lower({}), 'áéíóúüñ', 'aeiouun')"
_TILDES = str.maketrans("áéíóúüñ", "aeiouun")


def productos(empresa, bodega, q="", filtro="", limite=50, salto=0):
    donde, p = ["p.empresa_id = %(e)s"], {}
    donde.append("not p.activo" if filtro == "inactivos" else "p.activo")
    if filtro == "bajo":
        donde.append("pb.minimo > 0 and coalesce(v.disponible, 0) + coalesce(v.por_llegar, 0) <= pb.minimo")
    elif filtro == "sin":
        donde.append("coalesce(v.disponible, 0) <= 0")
    elif filtro == "vence":
        donde.append(f"exists (select 1 from saldo s where s.producto_id = p.id and s.bodega_id = %(b)s and {VENCE})")
    if q:
        campo = _LIMPIO.format("p.nombre || ' ' || p.sku || ' ' || p.categoria")
        palabras = []
        for i, palabra in enumerate(q.lower().translate(_TILDES).split()[:6]):
            p[f"w{i}"] = palabra
            palabras.append(f"position(%(w{i})s in {campo}) > 0")
        p["q"] = q
        donde.append(
            f"(({' and '.join(palabras) or 'false'}) or exists "
            "(select 1 from codigo c where c.producto_id = p.id and c.codigo = %(q)s))"
        )
    return filas(
        f"""
        with aqui as materialized (select * from v_stock where empresa_id = %(e)s)
        select count(*) over () as total, p.id, p.sku, p.nombre, p.categoria, p.unidad, p.precio, p.costo, p.activo, p.controla_lote,
               coalesce(v.disponible, 0) as disponible,
               coalesce(t.total, 0) - coalesce(v.disponible, 0) as en_otras,
               coalesce(pb.ubicacion, '') as ubicacion,
               coalesce(pb.minimo, 0) as minimo, coalesce(pb.maximo, 0) as maximo,
               coalesce(pb.minimo, 0) > 0 and
                 coalesce(v.disponible, 0) + coalesce(v.por_llegar, 0) <= pb.minimo as bajo
          from producto p
          left join aqui v on v.producto_id = p.id and v.bodega_id = %(b)s
          left join producto_bodega pb on pb.producto_id = p.id and pb.bodega_id = %(b)s
          left join (select producto_id, sum(disponible) as total from aqui group by 1) t on t.producto_id = p.id
         where {' and '.join(donde)}
         order by lower(p.nombre), p.id
         limit %(limite)s offset %(salto)s
        """,
        e=empresa, b=bodega, limite=limite, salto=salto, **p,
    )
