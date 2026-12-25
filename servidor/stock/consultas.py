"""Saldo por bodega, por lote e por movimento. Partem de v_stock, então duas telas nunca divergem."""
from ..nucleo.base import filas

# O que vence dentro do aviso da empresa, e o que já venceu.
VENCE = "s.cantidad > 0 and s.vencimiento <= current_date + (select dias_aviso from empresa where id = %(e)s)"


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
