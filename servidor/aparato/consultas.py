"""O resumo da tela inicial e o catálogo que o aparelho guarda."""
from ..nucleo.base import filas
from ..stock.consultas import VENCE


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
                   and {VENCE} and s.vencimiento >= current_date) as vencen,
               (select count(*) from saldo s where s.empresa_id = %(e)s and s.bodega_id = %(b)s
                   and s.cantidad > 0 and s.vencimiento < current_date) as vencidos,
               (select count(*) from producto where empresa_id = %(e)s) as productos
        """,
        e=empresa, b=bodega,
    )[0]


def catalogo(empresa, desde):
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
