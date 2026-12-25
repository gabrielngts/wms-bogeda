"""Consultas de leitura. Todas partem de v_stock, então duas telas nunca divergem."""
from django.db import connection

_LIMPIO = "translate(lower({}), 'áéíóúüñ', 'aeiouun')"
_TILDES = str.maketrans("áéíóúüñ", "aeiouun")


_VENCE = """s.cantidad > 0 and s.vencimiento <= current_date + (select dias_aviso from empresa where id = %(e)s)"""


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
    elif filtro == "vence":
        donde.append(f"exists (select 1 from saldo s where s.producto_id = p.id and s.bodega_id = %(b)s and {_VENCE})")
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
        select p.id, p.sku, p.nombre, p.categoria, p.unidad, p.precio, p.costo, p.activo, p.controla_lote,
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


def lotes(empresa, producto):
    return filas(
        """
        select s.bodega_id as bodega, s.lote, s.vencimiento, s.cantidad
          from saldo s join bodega b on b.id = s.bodega_id and b.activa
         where s.empresa_id = %(e)s and s.producto_id = %(p)s and s.cantidad <> 0
         order by s.vencimiento nulls last, s.lote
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
        f"""
        select (select count(*) from v_stock v
                  join producto_bodega pb using (producto_id, bodega_id)
                  join producto p on p.id = v.producto_id
                 where v.empresa_id = %(e)s and v.bodega_id = %(b)s and p.activo
                   and pb.minimo > 0 and v.disponible + v.por_llegar <= pb.minimo) as bajo,
               (select count(*) from documento
                 where empresa_id = %(e)s and revisar) as revisar,
               (select count(*) from documento
                 where bodega_id = %(b)s and estado = 'PENDIENTE' and tipo = 'SALIDA') as pedidos,
               (select count(*) from documento
                 where bodega_id = %(b)s and estado = 'PENDIENTE' and tipo = 'ENTRADA') as compras,
               (select count(*) from saldo s where s.empresa_id = %(e)s and s.bodega_id = %(b)s
                   and {_VENCE} and s.vencimiento >= current_date) as vencen,
               (select count(*) from saldo s where s.empresa_id = %(e)s and s.bodega_id = %(b)s
                   and s.cantidad > 0 and s.vencimiento < current_date) as vencidos,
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


def sistema_en_conteo(doc):
    """{linha: (saldo que havia quando ela foi contada, se depois alguém corrigiu o passado)}.

    Saldo que havia = saldo de agora menos o que se moveu depois. Um ajuste, ou anular algo anterior à
    contagem, não é mercadoria que se moveu: é correção, e a pessoa precisa contar de novo.
    """
    return {f["id"]: (f["sistema"], f["corregido"]) for f in filas(
        """
        select l.id,
               coalesce((select sum(s.cantidad) from saldo s
                          where s.producto_id = l.producto_id and s.bodega_id = d.bodega_id), 0)
             - coalesce((select sum(m.cantidad) from movimiento m
                          where m.producto_id = l.producto_id and m.bodega_id = d.bodega_id
                            and m.fecha > l.contado_en), 0) as sistema,
               exists (select 1 from movimiento m
                         join documento x on x.id = m.documento_id and x.tipo = 'AJUSTE' and x.estado <> 'ANULADO'
                         left join documento o on o.id = x.origen_id
                        where m.producto_id = l.producto_id and m.bodega_id = d.bodega_id
                          and m.fecha > l.contado_en
                          and (x.motivo <> 'ANULACION' or o.fecha <= l.contado_en)) as corregido
          from linea l join documento d on d.id = l.documento_id
         where d.id = %(d)s
        """,
        d=doc.pk,
    )}


def no_contados(doc):
    """Produtos com saldo, dentro do que se decidiu contar, que ninguém contou."""
    donde = {
        "TODO": "true",
        "CATEGORIA": "lower(p.categoria) = lower(%(valor)s)",
        "PASILLO": "lower(split_part(coalesce(pb.ubicacion, ''), '-', 1)) = lower(%(valor)s)",
    }[doc.motivo]
    return filas(
        f"""
        select p.id, p.nombre, s.saldo
          from producto p
          join (select producto_id, sum(cantidad) as saldo from saldo
                 where bodega_id = %(b)s group by 1 having sum(cantidad) <> 0) s on s.producto_id = p.id
          left join producto_bodega pb on pb.producto_id = p.id and pb.bodega_id = %(b)s
         where p.empresa_id = %(e)s and {donde}
           and not exists (select 1 from linea l where l.documento_id = %(d)s and l.producto_id = p.id)
         order by lower(p.nombre)
        """,
        b=doc.bodega_id, e=doc.empresa_id, d=doc.pk, valor=doc.nota,
    )


def pasillos(empresa, bodega):
    return [f["p"] for f in filas(
        """
        select distinct upper(split_part(pb.ubicacion, '-', 1)) as p
          from producto_bodega pb join producto x on x.id = pb.producto_id
         where x.empresa_id = %(e)s and pb.bodega_id = %(b)s and pb.ubicacion <> '' order by 1
        """,
        e=empresa, b=bodega,
    )]


def refrescar_estadisticas():
    """Depois de gravar milhares de linhas, o banco ainda acha que as tabelas estão vazias e planeja mal."""
    with connection.cursor() as c:
        c.execute("analyze producto, codigo, producto_bodega, saldo, movimiento, documento, linea")


def para_el_aparato(empresa, desde):
    """Produtos que mudaram depois da versão `desde`, com códigos e saldo por bodega."""
    p = filas(
        """
        select p.id, p.sku, p.nombre, p.categoria, p.unidad, p.precio, p.costo, p.activo, p.controla_lote,
               p.proveedor_id as proveedor,
               coalesce((select json_agg(json_build_array(c.codigo, c.factor) order by c.factor, c.id)
                           from codigo c where c.producto_id = p.id), '[]') as codigos
          from producto p where p.empresa_id = %(e)s and p.version > %(v)s
        """,
        e=empresa, v=desde,
    )
    todos = {x["id"]: x for x in p}
    for x in p:
        x["stock"] = {}
    for s in filas(
        """
        with aqui as materialized (select * from v_stock where empresa_id = %(e)s)
        select p.id, b.id as bodega, coalesce(v.fisico, d.fisico, 0) as fisico, coalesce(v.reservado, 0) as reservado,
               coalesce(v.por_llegar, 0) as por_llegar, coalesce(pb.ubicacion, '') as ubicacion,
               coalesce(pb.minimo, 0) as minimo, coalesce(pb.maximo, 0) as maximo
          from producto p
          join bodega b on b.empresa_id = p.empresa_id and b.activa
          left join aqui v on v.producto_id = p.id and v.bodega_id = b.id
          left join (select s.producto_id, s.bodega_id, sum(s.cantidad) as fisico
                       from saldo s join bodega x on x.id = s.bodega_id and x.tipo = 'DANADOS'
                      where s.empresa_id = %(e)s group by 1, 2 having sum(s.cantidad) <> 0) d
                 on d.producto_id = p.id and d.bodega_id = b.id
          left join producto_bodega pb on pb.producto_id = p.id and pb.bodega_id = b.id
         where p.empresa_id = %(e)s and p.version > %(v)s
           and (v.producto_id is not null or pb.producto_id is not null or d.producto_id is not null)
        """,
        e=empresa, v=desde,
    ):
        # Lista curta em vez de nomes repetidos: com 10 mil produtos isso pesa no celular.
        todos[s["id"]]["stock"][s["bodega"]] = [
            s["fisico"], s["reservado"], s["por_llegar"], s["ubicacion"], s["minimo"], s["maximo"]]
    # O aparelho calcula o vencido sozinho: um lote vence à meia-noite, sem ninguém mexer nele.
    for s in filas(
        """
        select s.producto_id as id, s.bodega_id as bodega, s.lote, s.vencimiento, s.cantidad
          from saldo s join producto p on p.id = s.producto_id
         where s.empresa_id = %(e)s and p.controla_lote and p.version > %(v)s and s.cantidad <> 0
         order by s.vencimiento nulls last, s.lote
        """,
        e=empresa, v=desde,
    ):
        todos[s["id"]].setdefault("lotes", {}).setdefault(s["bodega"], []).append(
            [s["lote"], s["vencimiento"], s["cantidad"]])
    return p
