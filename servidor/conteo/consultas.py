"""O que o sistema achava que havia na hora da contagem, e o que ninguém contou."""
from ..nucleo.base import filas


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
