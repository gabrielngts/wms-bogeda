"""Consultas de leitura. Todas partem de v_stock, então duas telas nunca divergem."""
from django.db import connection

_LIMPIO = "translate(lower({}), 'áéíóúüñ', 'aeiouun')"
_TILDES = str.maketrans("áéíóúüñ", "aeiouun")


def filas(sql, **p):
    with connection.cursor() as c:
        c.execute(sql, p)
        nombres = [x.name for x in c.description]
        return [dict(zip(nombres, f)) for f in c.fetchall()]


def productos(empresa, bodega, q="", filtro="", limite=50, salto=0):
    donde, p = ["p.empresa_id = %(e)s"], {}
    donde.append("not p.activo" if filtro == "inactivos" else "p.activo")
    if filtro == "bajo":
        donde.append("pb.minimo > 0 and coalesce(v.disponible, 0) + coalesce(v.por_llegar, 0) <= pb.minimo")
    elif filtro == "sin":
        donde.append("coalesce(v.disponible, 0) <= 0")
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
        select p.id, p.sku, p.nombre, p.categoria, p.unidad, p.precio, p.costo, p.activo,
               coalesce(v.disponible, 0) as disponible,
               coalesce(t.total, 0) - coalesce(v.disponible, 0) as en_otras,
               coalesce(pb.ubicacion, '') as ubicacion,
               coalesce(pb.minimo, 0) as minimo, coalesce(pb.maximo, 0) as maximo,
               coalesce(pb.minimo, 0) > 0 and
                 coalesce(v.disponible, 0) + coalesce(v.por_llegar, 0) <= pb.minimo as bajo
          from producto p
          left join v_stock v on v.empresa_id = %(e)s and v.producto_id = p.id
                             and v.bodega_id = %(b)s
          left join producto_bodega pb on pb.producto_id = p.id and pb.bodega_id = %(b)s
          left join (select producto_id, sum(disponible) as total from v_stock
                      where empresa_id = %(e)s group by 1) t on t.producto_id = p.id
         where {' and '.join(donde)}
         order by lower(p.nombre), p.id
         limit %(limite)s offset %(salto)s
        """,
        e=empresa, b=bodega, limite=limite, salto=salto, **p,
    )


def stock(empresa, producto):
    """Uma linha por bodega, inclusive as que não têm nada."""
    return filas(
        """
        select b.id as bodega, b.nombre, b.tipo,
               case when b.tipo = 'NORMAL' then coalesce(v.fisico, 0)
                    else coalesce((select sum(cantidad) from saldo s
                                    where s.producto_id = %(p)s and s.bodega_id = b.id), 0)
                end as fisico,
               coalesce(v.reservado, 0) as reservado, coalesce(v.por_llegar, 0) as por_llegar,
               coalesce(v.vencido, 0) as vencido, coalesce(v.disponible, 0) as disponible,
               coalesce(pb.ubicacion, '') as ubicacion,
               coalesce(pb.minimo, 0) as minimo, coalesce(pb.maximo, 0) as maximo,
               coalesce(s30.cantidad, 0) as salida30
          from bodega b
          left join v_stock v on v.empresa_id = %(e)s and v.producto_id = %(p)s and v.bodega_id = b.id
          left join v_salida30 s30 on s30.empresa_id = %(e)s and s30.producto_id = %(p)s
                                  and s30.bodega_id = b.id
          left join producto_bodega pb on pb.producto_id = %(p)s and pb.bodega_id = b.id
         where b.empresa_id = %(e)s and b.activa
         order by b.tipo desc, b.id
        """,
        e=empresa, p=producto,
    )


def historial(empresa, producto, limite=50, salto=0):
    return filas(
        """
        select m.id, m.fecha, d.id as documento, d.tipo, d.motivo, d.numero, d.estado,
               b.nombre as bodega, m.lote, m.cantidad, m.saldo_despues, m.costo,
               u.nombre as quien, c.nombre as contacto
          from movimiento m
          join documento d on d.id = m.documento_id
          join bodega    b on b.id = m.bodega_id
          join usuario   u on u.id = m.usuario_id
          left join contacto c on c.id = d.contacto_id
         where m.empresa_id = %(e)s and m.producto_id = %(p)s
         order by m.id desc
         limit %(limite)s offset %(salto)s
        """,
        e=empresa, p=producto, limite=limite, salto=salto,
    )


def pendientes(empresa, bodega):
    """O que precisa de atenção na tela inicial."""
    return filas(
        """
        select (select count(*) from v_stock v
                  join producto_bodega pb using (producto_id, bodega_id)
                  join producto p on p.id = v.producto_id
                 where v.empresa_id = %(e)s and v.bodega_id = %(b)s and p.activo
                   and pb.minimo > 0 and v.disponible + v.por_llegar <= pb.minimo) as bajo,
               (select count(*) from documento
                 where empresa_id = %(e)s and revisar) as revisar,
               (select count(*) from producto where empresa_id = %(e)s) as productos
        """,
        e=empresa, b=bodega,
    )[0]


def auditoria(empresa=None):
    """saldo = soma dos movimentos. Tem que voltar vazia."""
    return filas(
        """
        select coalesce(s.producto_id, m.producto_id) as producto,
               coalesce(s.bodega_id, m.bodega_id) as bodega,
               coalesce(s.lote, m.lote) as lote,
               coalesce(s.q, 0) as saldo, coalesce(m.q, 0) as movimientos
          from (select producto_id, bodega_id, lote, cantidad as q from saldo
                 where %(e)s::bigint is null or empresa_id = %(e)s) s
          full join (select producto_id, bodega_id, lote, sum(cantidad) as q from movimiento
                      where %(e)s::bigint is null or empresa_id = %(e)s group by 1, 2, 3) m
            on (s.producto_id, s.bodega_id, s.lote) = (m.producto_id, m.bodega_id, m.lote)
         where coalesce(s.q, 0) <> coalesce(m.q, 0)
        """,
        e=empresa,
    )
