from django.db import migrations

VISTAS = """
create view v_stock as
select x.empresa_id, x.producto_id, x.bodega_id,
       sum(fisico)     as fisico,
       sum(reservado)  as reservado,
       sum(por_llegar) as por_llegar,
       sum(vencido)    as vencido,
       sum(fisico) - sum(vencido) - sum(reservado) as disponible
from (
  select s.empresa_id, s.producto_id, s.bodega_id,
         s.cantidad as fisico, 0::numeric as reservado, 0::numeric as por_llegar,
         case when s.vencimiento < current_date and s.cantidad > 0
              then s.cantidad else 0 end as vencido
    from saldo s
  union all
  select d.empresa_id, l.producto_id, d.bodega_id,
         0,
         case when d.tipo = 'SALIDA'  then l.pedida else 0 end,
         case when d.tipo = 'ENTRADA' then l.pedida else 0 end,
         0
    from documento d join linea l on l.documento_id = d.id
   where d.estado = 'PENDIENTE' and d.tipo in ('SALIDA','ENTRADA')
  union all
  select p.empresa_id, pb.producto_id, pb.bodega_id, 0, 0, 0, 0
    from producto_bodega pb join producto p on p.id = pb.producto_id
) x
join bodega b on b.id = x.bodega_id
where b.tipo = 'NORMAL'
group by 1, 2, 3;

create view v_salida30 as
select m.empresa_id, m.producto_id, m.bodega_id, -sum(m.cantidad) as cantidad
  from movimiento m
  join documento d on d.id = m.documento_id
 where d.tipo = 'SALIDA' and d.motivo in ('VENTA','CONSUMO')
   and d.estado = 'CERRADO'
   and m.fecha > now() - interval '30 days'
 group by 1, 2, 3;
"""

# Só proíbe. Não soma nem grava nada.
TRAVA = """
create function no_se_edita() returns trigger language plpgsql as $$
begin
  raise exception 'El movimiento no se edita ni se borra';
end $$;

create trigger movimiento_fijo before update or delete on movimiento
for each row execute function no_se_edita();
"""


class Migration(migrations.Migration):
    dependencies = [("servidor", "0001_tablas")]
    operations = [
        migrations.RunSQL(VISTAS, "drop view v_salida30; drop view v_stock;"),
        migrations.RunSQL(
            TRAVA, "drop trigger movimiento_fijo on movimiento; drop function no_se_edita();"
        ),
    ]
