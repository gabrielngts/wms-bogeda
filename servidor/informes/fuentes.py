"""O que se pode consultar: cada fonte com as suas colunas e os seus filtros.

É a lista fechada de tudo o que entra num SQL. Um relatório só cita nomes daqui, então ninguém escreve
consulta e nada do que a pessoa manda vira texto de SQL. Coluna nova é uma linha nesta lista.
"""
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Columna:
    nombre: str
    sql: str
    tipo: str = "texto"  # texto, numero, plata, costo, por_ciento, fecha, momento, mes, documento, clave, si_no
    junta: str = ""  # como se resume ao agrupar. Vazio: é uma das coisas pelas quais se agrupa
    sumable: bool = False  # leva total no pé
    costo: bool = False  # só o administrador vê
    de: str = ""  # o id do que a célula nomeia: «p.id» leva à ficha do produto

    @property
    def solo_junta(self):
        return not self.sql


def suma(nombre, sql, tipo="numero", **mas):
    return Columna(nombre, sql, tipo, junta=f"sum({sql})", sumable=True, **mas)


def cuenta(nombre, que, tipo="numero", **mas):
    """Só existe com as linhas agrupadas: quantos documentos, que margem."""
    return Columna(nombre, "", tipo, junta=que, **mas)


@dataclass(frozen=True)
class Filtro:
    nombre: str
    sql: str = ""  # usa %(chave)s. Vazio: o valor só serve dentro das colunas
    tipo: str = "opciones"  # opciones, periodo, numero, bodega, categoria, proveedor, cliente
    opciones: dict = field(default_factory=dict)  # valor -> nome, ou valor -> (nome, sql)
    sin_nada: str = ""  # a condição quando não se escolhe


@dataclass(frozen=True)
class Fuente:
    desde: str
    columnas: dict
    filtros: dict


# ---------------------------------------------------------------- pedaços que se repetem

TIPOS = {"ENTRADA": "Entrada", "SALIDA": "Salida", "TRASLADO": "Traslado", "AJUSTE": "Ajuste", "CONTEO": "Conteo"}
MOTIVOS = {
    "COMPRA": "Compra", "SALDO_INICIAL": "Stock inicial", "DEVOLUCION": "Devolución de cliente", "TRASLADO": "Traslado",
    "VENTA": "Venta", "CONSUMO": "Consumo interno", "MERMA": "Merma", "DEV_PROVEEDOR": "Devolución a proveedor",
    "ROTO": "Se rompió o venció", "PERDIDA": "Se perdió o robaron", "ERROR": "Error al registrar", "OTRO": "Otro motivo",
    "ANULACION": "Anulación", "CONTEO": "Diferencia de conteo"}
ESTADOS = {"CERRADO": "Cerrado", "PENDIENTE": "Pendiente", "ANULADO": "Anulado"}
# Os códigos que o banco guarda e o nome de cada um. `documento` leva o número atrás.
CLAVES = {**MOTIVOS, **ESTADOS, "TODO": "Toda la bodega", "CATEGORIA": "Categoría", "PASILLO": "Pasillo"}
DOCUMENTOS = {**TIPOS, "PEDIDO": "Pedido", "COMPRA": "Compra"}

_DOCUMENTO = """case when d.cerrado is null and d.tipo = 'SALIDA' then 'PEDIDO'
                     when d.cerrado is null and d.tipo = 'ENTRADA' then 'COMPRA' else d.tipo end || ' ' || d.numero"""
_PRODUCTO = {
    "producto": Columna("Producto", "p.nombre", de="p.id"),
    "sku": Columna("SKU", "p.sku"),
    "categoria": Columna("Categoría", "p.categoria"),
    "proveedor": Columna("Proveedor", "coalesce(pr.nombre, '')"),
    "unidad": Columna("Se mide en", "p.unidad"),
}
_LUGAR = {"bodega": Columna("Bodega", "b.nombre")}
_FILTROS_PRODUCTO = {
    "categoria": Filtro("Categoría", "p.categoria = %(categoria)s", "categoria"),
    "proveedor": Filtro("Proveedor", "p.proveedor_id = %(proveedor)s", "proveedor"),
}
_BODEGA = {"bodega": Filtro("Bodega", "b.id = %(bodega)s", "bodega")}
_CLIENTE = {"cliente": Filtro("Cliente", "d.contacto_id = %(cliente)s", "cliente")}


def _fechas(de):
    return {
        "fecha": Columna("Fecha y hora", de, "momento"),
        "dia": Columna("Día", f"{de}::date", "fecha"),
        "semana": Columna("Semana del", f"date_trunc('week', {de})::date", "fecha"),
        "mes": Columna("Mes", f"date_trunc('month', {de})::date", "mes"),
    }


def _periodo(de):
    return {"periodo": Filtro("Período", f"{de} >= %(periodo_desde)s and {de} < %(periodo_hasta)s", "periodo")}


# ---------------------------------------------------------------- stock de hoje

_PEDIR = """greatest(case when pb.maximo > 0 then pb.maximo else coalesce(pb.minimo, 0) * 2 end
                     - v.disponible - v.por_llegar, 0)"""
_ULTIMA = "coalesce(us.fecha, p.creado)"

stock = Fuente(
    """v_stock v
       join producto p on p.id = v.producto_id and p.activo
       join bodega b on b.id = v.bodega_id and b.activa
       left join contacto pr on pr.id = p.proveedor_id
       left join producto_bodega pb on pb.producto_id = v.producto_id and pb.bodega_id = v.bodega_id
       left join v_salida30 s30 on s30.empresa_id = %(empresa)s and s30.producto_id = v.producto_id
                               and s30.bodega_id = v.bodega_id
       left join (select m.producto_id, m.bodega_id, max(m.fecha) as fecha
                    from movimiento m join documento d on d.id = m.documento_id
                   where m.empresa_id = %(empresa)s and d.tipo = 'SALIDA' and d.estado = 'CERRADO'
                     and d.motivo in ('VENTA', 'CONSUMO')
                   group by 1, 2) us on us.producto_id = v.producto_id and us.bodega_id = v.bodega_id
       where v.empresa_id = %(empresa)s""",
    {
        **_PRODUCTO, **_LUGAR,
        "ubicacion": Columna("Ubicación", "coalesce(pb.ubicacion, '')"),
        "fisico": suma("Stock", "v.fisico"),
        "reservado": suma("Reservado", "v.reservado"),
        "por_llegar": suma("Por llegar", "v.por_llegar"),
        "vencido": suma("Vencido", "v.vencido"),
        "disponible": suma("Disponible", "v.disponible"),
        "minimo": suma("Mínimo", "coalesce(pb.minimo, 0)"),
        "maximo": suma("Máximo", "coalesce(pb.maximo, 0)"),
        "pedir": suma("Pedir", _PEDIR),
        "salida30": suma("Salió en 30 días", "coalesce(s30.cantidad, 0)"),
        "alcanza": Columna("Alcanza para (días)", "floor(v.disponible / nullif(s30.cantidad, 0) * 30)", "numero",
                           "floor(sum(v.disponible) / nullif(sum(s30.cantidad), 0) * 30)"),
        "ultima": Columna("Última salida", "us.fecha::date", "fecha", "max(us.fecha)::date"),
        "quieto": Columna("Días sin salir", f"current_date - {_ULTIMA}::date", "numero",
                          f"current_date - max({_ULTIMA})::date"),
        "precio": Columna("Precio con IVA", "p.precio", "plata"),
        "costo": Columna("Costo promedio", "p.costo", "costo", costo=True),
        "valor": suma("Valor al costo", "v.fisico * p.costo", "plata", costo=True),
        "valor_venta": suma("Valor a precio de venta", "v.fisico * p.precio", "plata"),
    },
    {
        **_BODEGA, **_FILTROS_PRODUCTO,
        "ver": Filtro("Mostrar", opciones={
            "con": ("Con stock", "v.fisico <> 0"),
            "bajo": ("En el mínimo o menos", "pb.minimo > 0 and v.disponible + v.por_llegar <= pb.minimo"),
            "sin": ("Sin stock", "v.disponible <= 0")}),
        "quieto": Filtro("Sin salir hace (días)", f"{_ULTIMA} < current_date - %(quieto)s::int", "numero"),
    },
)

lotes = Fuente(
    """saldo s
       join producto p on p.id = s.producto_id
       join bodega b on b.id = s.bodega_id and b.activa
       left join contacto pr on pr.id = p.proveedor_id
       where s.empresa_id = %(empresa)s and s.cantidad <> 0""",
    {
        **_PRODUCTO, **_LUGAR,
        "lote": Columna("Lote", "s.lote"),
        "vencimiento": Columna("Vence", "s.vencimiento", "fecha"),
        "dias": Columna("Días para vencer", "s.vencimiento - current_date", "numero", "min(s.vencimiento - current_date)"),
        "cantidad": suma("Cantidad", "s.cantidad"),
        "costo": Columna("Costo promedio", "p.costo", "costo", costo=True),
        "valor": suma("Valor al costo", "s.cantidad * p.costo", "plata", costo=True),
    },
    {
        # O danificado já saiu da venda: só aparece se a pessoa pede essa bodega.
        "bodega": Filtro("Bodega", "b.id = %(bodega)s", "bodega", sin_nada="b.tipo = 'NORMAL'"),
        **_FILTROS_PRODUCTO,
        "vence_en": Filtro("Vence dentro de (días)", "s.cantidad > 0 and s.vencimiento <= current_date + %(vence_en)s::int", "numero"),
    },
)

# ---------------------------------------------------------------- o que passou

movimientos = Fuente(
    """movimiento m
       join documento d on d.id = m.documento_id
       join producto p on p.id = m.producto_id
       join bodega b on b.id = m.bodega_id
       join usuario u on u.id = m.usuario_id
       left join contacto c on c.id = d.contacto_id
       left join contacto pr on pr.id = p.proveedor_id
       where m.empresa_id = %(empresa)s""",
    {
        **_fechas("m.fecha"),
        "documento": Columna("Documento", _DOCUMENTO, "documento", de="d.id"),
        "motivo": Columna("Motivo", "d.motivo", "clave"),
        **_PRODUCTO, **_LUGAR,
        "lote": Columna("Lote", "m.lote"),
        "entro": suma("Entró", "greatest(m.cantidad, 0)"),
        "salio": suma("Salió", "greatest(-m.cantidad, 0)"),
        "cantidad": suma("Cantidad", "m.cantidad"),
        "saldo": Columna("Quedó", "m.saldo_despues", "numero"),
        "costo": Columna("Costo sin IVA", "m.costo", "costo", costo=True),
        "valor": suma("Valor al costo", "m.cantidad * m.costo", "plata", costo=True),
        "valor_salio": suma("Costo de lo que salió", "greatest(-m.cantidad, 0) * m.costo", "plata", costo=True),
        "contacto": Columna("Contacto", "coalesce(c.nombre, '')"),
        "externo": Columna("Boleta o factura", "d.externo"),
        "nota": Columna("Nota", "d.nota"),
        "quien": Columna("Registró", "u.nombre"),
    },
    {
        **_periodo("m.fecha"), **_BODEGA, **_FILTROS_PRODUCTO,
        "motivo": Filtro("Motivo", "d.motivo = %(motivo)s", opciones=MOTIVOS),
        "ver": Filtro("Mostrar", opciones={
            "vale": ("Sin lo anulado", "d.estado = 'CERRADO' and d.motivo <> 'ANULACION'"),
            "perdida": ("Solo merma", "d.estado = 'CERRADO' and d.motivo in ('MERMA', 'ROTO', 'PERDIDA')")}),
    },
)

# A devolução de uma venda resta, com o preço e o custo da venda original.
_SIGNO = "(case d.motivo when 'VENTA' then 1 else -1 end)"
_TOTAL = f"{_SIGNO} * round(l.hecha * l.precio)"
_NETO = f"{_TOTAL} / (1 + d.iva / 100)"  # o IVA de cada venda, não o de hoje
_COSTO = f"{_SIGNO} * l.hecha * l.costo"
_VENTAS = "count(distinct d.id) filter (where d.motivo = 'VENTA')"
# Quanto somam as que vendem mais que esta, sem contar esta: até 80 % é A, até 95 % é B.
_ANTES = f"(sum(sum({_TOTAL})) over (order by sum({_TOTAL}) desc, min(l.id)) - sum({_TOTAL}))"
_TODO = f"nullif(sum(sum({_TOTAL})) over (), 0)"

ventas = Fuente(
    """documento d
       join linea l on l.documento_id = d.id
       join producto p on p.id = l.producto_id
       join bodega b on b.id = d.bodega_id
       join usuario u on u.id = d.creado_por_id
       left join documento o on o.id = d.origen_id
       left join contacto c on c.id = d.contacto_id
       left join contacto pr on pr.id = p.proveedor_id
       where d.empresa_id = %(empresa)s and d.estado = 'CERRADO'
         and (d.motivo = 'VENTA' or (d.motivo = 'DEVOLUCION' and o.motivo = 'VENTA'))""",
    {
        **_fechas("d.fecha"),
        "cada": Columna("Período", "date_trunc(%(cada)s, d.fecha)::date", "fecha"),
        "documento": Columna("Documento", _DOCUMENTO, "documento", de="d.id"),
        "cliente": Columna("Cliente", "coalesce(c.nombre, '')"),
        "externo": Columna("Boleta o factura", "d.externo"),
        **_PRODUCTO, **_LUGAR,
        "quien": Columna("Registró", "u.nombre"),
        "ventas": cuenta("Ventas", _VENTAS),
        "cantidad": suma("Vendidas", f"{_SIGNO} * l.hecha"),
        "total": suma("Venta con IVA", _TOTAL, "plata"),
        "promedio": cuenta("Venta promedio", f"sum({_TOTAL}) / nullif({_VENTAS}, 0)", "plata"),
        "neto": suma("Venta neta", _NETO, "plata"),
        "costo": suma("Costo", _COSTO, "plata", costo=True),
        "margen": suma("Margen", f"{_NETO} - {_COSTO}", "plata", costo=True),
        "margen_por": Columna("Margen %", f"100 * (1 - ({_COSTO}) / nullif({_NETO}, 0))", "por_ciento",
                              f"100 * (1 - sum({_COSTO}) / nullif(sum({_NETO}), 0))", costo=True),
        "parte": cuenta("Parte de la venta", f"100 * sum({_TOTAL}) / {_TODO}", "por_ciento"),
        "acumulado": cuenta("Acumulado", f"100 * ({_ANTES} + sum({_TOTAL})) / {_TODO}", "por_ciento"),
        "clase": cuenta("Clase", f"case when {_ANTES} < .8 * {_TODO} then 'A' when {_ANTES} < .95 * {_TODO} then 'B' else 'C' end", "texto"),
    },
    {
        **_periodo("d.fecha"),
        "cada": Filtro("Agrupar por", opciones={"day": "Día", "week": "Semana", "month": "Mes"}),
        **_BODEGA, **_FILTROS_PRODUCTO, **_CLIENTE,
    },
)

_CONTADA = "coalesce(l.segunda, l.hecha)"
_CUANTAS = f"case when d.cerrado is null and d.tipo in ('ENTRADA', 'SALIDA') then l.pedida else {_CONTADA} end"

documentos = Fuente(
    """documento d
       join linea l on l.documento_id = d.id
       join producto p on p.id = l.producto_id
       join bodega b on b.id = d.bodega_id
       join usuario u on u.id = d.creado_por_id
       left join bodega bd on bd.id = d.destino_id
       left join contacto c on c.id = d.contacto_id
       left join contacto pr on pr.id = p.proveedor_id
       where d.empresa_id = %(empresa)s and d.estado <> 'BORRADOR'""",
    {
        **_fechas("d.fecha"),
        "documento": Columna("Documento", _DOCUMENTO, "documento", de="d.id"),
        "motivo": Columna("Motivo", "d.motivo", "clave"),
        "estado": Columna("Estado", "d.estado", "clave"),
        "contacto": Columna("Contacto", "coalesce(c.nombre, '')"),
        "externo": Columna("Boleta o factura", "d.externo"),
        **_LUGAR,
        "destino": Columna("Destino", "coalesce(bd.nombre, '')"),
        "entrega": Columna("Entrega", "d.entrega", "fecha"),
        "quien": Columna("Registró", "u.nombre"),
        "nota": Columna("Nota", "d.nota"),
        **_PRODUCTO,
        "lote": Columna("Lote", "l.lote"),
        "documentos": cuenta("Documentos", "count(distinct d.id)"),
        "productos": cuenta("Productos", "count(distinct l.producto_id)"),
        "pedida": suma("Pedida", "l.pedida"),
        "cantidad": suma("Cantidad", _CUANTAS),
        "unidades": cuenta("Unidades", f"sum({_CUANTAS})"),  # sem total: somar o que entra com o que sai não diz nada
        "danada": suma("Dañada", "l.danada"),
        "precio": Columna("Precio con IVA", "l.precio", "plata"),
        "total": suma("Venta con IVA", "case when d.motivo = 'VENTA' then round(l.hecha * l.precio) else 0 end", "plata"),
        "costo": Columna("Costo sin IVA", "l.costo", "costo", costo=True),
        "valor": suma("Valor al costo", f"({_CUANTAS}) * l.costo", "plata", costo=True),
        "sistema": suma("Sistema", "l.sistema"),
        "contada": suma("Contada", _CONTADA),
        "diferencia": suma("Diferencia", f"{_CONTADA} - l.sistema"),
        "valor_diferencia": suma("Diferencia al costo", f"({_CONTADA} - l.sistema) * p.costo", "plata", costo=True),
    },
    {
        **_periodo("d.fecha"), **_BODEGA,
        "tipo": Filtro("Tipo", "d.tipo = %(tipo)s", opciones=TIPOS),
        "motivo": Filtro("Motivo", "d.motivo = %(motivo)s", opciones=MOTIVOS),
        "estado": Filtro("Estado", "d.estado = %(estado)s", opciones=ESTADOS),
        **_FILTROS_PRODUCTO, **_CLIENTE,
        "de": Filtro("Proveedor", "d.contacto_id = %(de)s", "proveedor"),
        "ver": Filtro("Mostrar", opciones={
            "revisar": ("Por revisar", "d.revisar"),
            "abiertos": ("Por entregar o por llegar", "d.estado = 'PENDIENTE' and d.tipo in ('SALIDA', 'ENTRADA')"),
            "diferencias": ("Solo diferencias de conteo", f"d.tipo = 'CONTEO' and d.estado = 'CERRADO' and {_CONTADA} <> l.sistema")}),
    },
)

# ---------------------------------------------------------------- as listas do app

productos = Fuente(
    """producto p
       left join contacto pr on pr.id = p.proveedor_id
       left join producto_bodega pb on pb.producto_id = p.id and pb.bodega_id = %(bodega)s
       left join v_stock v on v.empresa_id = %(empresa)s and v.producto_id = p.id and v.bodega_id = %(bodega)s
       left join (select distinct on (producto_id) producto_id, codigo from codigo
                   where empresa_id = %(empresa)s order by producto_id, factor, id) k on k.producto_id = p.id
       where p.empresa_id = %(empresa)s""",
    {
        **_PRODUCTO,
        "codigo": Columna("Código de barra", "coalesce(k.codigo, '')"),
        "ubicacion": Columna("Ubicación", "coalesce(pb.ubicacion, '')"),
        "stock": suma("Stock", "coalesce(v.fisico, 0)"),
        "disponible": suma("Disponible", "coalesce(v.disponible, 0)"),
        "minimo": Columna("Mínimo", "coalesce(pb.minimo, 0)", "numero"),
        "maximo": Columna("Máximo", "coalesce(pb.maximo, 0)", "numero"),
        "precio": Columna("Precio con IVA", "p.precio", "plata"),
        "costo": Columna("Costo sin IVA", "p.costo", "costo", costo=True),
        "vence": Columna("Lleva vencimiento", "p.controla_lote", "si_no"),
        "cuantos": cuenta("Productos", "count(*)"),
    },
    {
        "bodega": Filtro("Bodega", "true", "bodega"),
        **_FILTROS_PRODUCTO,
        "ver": Filtro("Mostrar", sin_nada="p.activo", opciones={
            "bajo": ("En el mínimo o menos", "p.activo and pb.minimo > 0 and coalesce(v.disponible, 0) + coalesce(v.por_llegar, 0) <= pb.minimo"),
            "sin": ("Sin stock", "p.activo and coalesce(v.disponible, 0) <= 0"),
            "vence": ("Por vencer", """p.activo and exists (select 1 from saldo s where s.producto_id = p.id and s.bodega_id = %(bodega)s
                                       and s.cantidad > 0 and s.vencimiento <= current_date + %(dias_aviso)s::int)"""),
            "inactivos": ("Desactivados", "not p.activo")}),
    },
)

contactos = Fuente(
    "contacto c where c.empresa_id = %(empresa)s",
    {
        "nombre": Columna("Nombre", "c.nombre"),
        "rut": Columna("RUT", "c.rut"),
        "es_proveedor": Columna("Es proveedor", "c.es_proveedor", "si_no"),
        "es_cliente": Columna("Es cliente", "c.es_cliente", "si_no"),
        "giro": Columna("Giro", "c.giro"),
        "direccion": Columna("Dirección", "c.direccion"),
        "comuna": Columna("Comuna", "c.comuna"),
        "telefono": Columna("Teléfono", "c.telefono"),
        "email": Columna("Correo", "c.email"),
        "cuantos": cuenta("Contactos", "count(*)"),
    },
    {"ver": Filtro("Mostrar", sin_nada="c.activo", opciones={
        "proveedores": ("Proveedores", "c.activo and c.es_proveedor"), "clientes": ("Clientes", "c.activo and c.es_cliente"),
        "inactivos": ("Desactivados", "not c.activo")})},
)

FUENTES = {"stock": stock, "lotes": lotes, "movimientos": movimientos, "ventas": ventas,
           "documentos": documentos, "productos": productos, "contactos": contactos}
