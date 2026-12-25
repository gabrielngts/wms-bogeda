"""Os relatórios prontos. São só dados: um novo é mais uma entrada nesta lista, sem tela nem endereço novos."""
from dataclasses import dataclass, field

from ..models import Usuario

TODOS = (Usuario.ADMIN, Usuario.BODEGA, Usuario.CONSULTA)
MUEVE = (Usuario.ADMIN, Usuario.BODEGA)
ADMIN = (Usuario.ADMIN,)

CATEGORIAS = {"stock": "Stock", "ventas": "Ventas", "control": "Control", "listas": "Listas"}


@dataclass(frozen=True)
class Informe:
    nombre: str
    ayuda: str
    categoria: str
    fuente: str
    columnas: tuple
    filtros: tuple = ()  # os que a tela pergunta
    valores: dict = field(default_factory=dict)  # como começam. O que não está em `filtros` fica fixo
    orden: str = ""  # «-valor»: do maior ao menor
    junta: bool = False  # soma as linhas iguais
    roles: tuple = MUEVE
    si: str = ""  # a opção da empresa que ele precisa
    nombres: dict = field(default_factory=dict)  # colunas que aqui se chamam de outro jeito
    clave: str = ""
    base: str = ""  # de qual pronto nasceu um próprio
    mio: bool = False

    @property
    def fijos(self):
        """Os filtros que fazem deste relatório o que ele é: não se perguntam nem se mudam."""
        de = LISTOS[self.base or self.clave]
        return {k: x for k, x in de.valores.items() if k not in de.filtros}


LISTOS = {
    "reponer": Informe(
        "Reponer", "Lo que está en el mínimo o menos, y cuánto pedir para llegar al máximo. Sin máximo, el doble del mínimo.",
        "stock", "stock", ("producto", "sku", "bodega", "proveedor", "disponible", "pedir", "por_llegar", "minimo", "maximo", "salida30"),
        ("bodega", "categoria", "proveedor"), {"ver": "bajo"}, "producto", roles=TODOS),
    "vencimientos": Informe(
        "Vencimientos", "Lo vencido y lo que vence pronto, lote por lote.",
        "stock", "lotes", ("producto", "sku", "bodega", "lote", "vencimiento", "dias", "cantidad", "valor"),
        ("vence_en", "bodega", "categoria", "proveedor"), {"vence_en": "aviso"}, "vencimiento", roles=TODOS, si="usa_lotes"),
    "quietos": Informe(
        "Sin movimiento", "Productos con stock que no salen hace tiempo.",
        "stock", "stock", ("producto", "sku", "categoria", "bodega", "fisico", "ultima", "quieto", "valor"),
        ("quieto", "bodega", "categoria", "proveedor"), {"quieto": 90, "ver": "con"}, "-quieto"),
    "valor": Informe(
        "Valor del stock", "Cuánto vale lo que tienes, al costo y a precio de venta.",
        "stock", "stock", ("producto", "sku", "categoria", "bodega", "fisico", "costo", "valor", "valor_venta"),
        ("bodega", "categoria", "proveedor"), {"ver": "con"}, "-valor", roles=ADMIN),
    "ventas_producto": Informe(
        "Ventas por producto", "Cuánto se vendió de cada producto y cuánto dejó. Las devoluciones se restan.",
        "ventas", "ventas", ("producto", "sku", "categoria", "cantidad", "total", "neto", "costo", "margen", "margen_por"),
        ("periodo", "bodega", "categoria", "proveedor", "cliente"), {"periodo": "30"}, "-total", junta=True, roles=ADMIN),
    "ventas_periodo": Informe(
        "Ventas por período", "Las ventas por día, semana o mes.",
        "ventas", "ventas", ("cada", "ventas", "cantidad", "total", "promedio", "neto", "margen", "margen_por"),
        ("periodo", "cada", "bodega", "categoria", "cliente"), {"periodo": "30", "cada": "day"}, "-cada", junta=True, roles=ADMIN),
    "abc": Informe(
        "ABC", "Los productos A hacen el 80 % de la venta, los B el 15 % que sigue y los C el resto.",
        "ventas", "ventas", ("producto", "sku", "clase", "cantidad", "total", "parte", "acumulado"),
        ("periodo", "bodega", "categoria"), {"periodo": "90"}, "-total", junta=True, roles=ADMIN),
    "compras_proveedor": Informe(
        "Compras por proveedor", "Cuánto le compraste a cada uno y cuánto llegó dañado.",
        "control", "documentos", ("contacto", "documentos", "cantidad", "danada", "valor"),
        ("periodo", "bodega", "de"), {"periodo": "30", "motivo": "COMPRA", "estado": "CERRADO"}, "-valor", junta=True, roles=ADMIN,
        nombres={"contacto": "Proveedor", "documentos": "Compras", "cantidad": "Llegaron"}),
    "merma": Informe(
        "Merma", "Lo que se rompió, se venció o se perdió.",
        "control", "movimientos", ("producto", "sku", "motivo", "salio", "valor_salio"),
        ("periodo", "bodega", "categoria", "proveedor"), {"periodo": "30", "ver": "perdida"}, "-salio", junta=True),
    "diferencias": Informe(
        "Diferencias de conteo", "Lo que no calzó en los conteos cerrados.",
        "control", "documentos", ("dia", "documento", "producto", "sku", "bodega", "sistema", "contada", "diferencia", "valor_diferencia", "quien"),
        ("periodo", "bodega", "categoria"), {"periodo": "90", "ver": "diferencias"}, "-dia"),
    "pendientes": Informe(
        "Por entregar y por llegar", "Los pedidos que faltan entregar y las compras que no han llegado, producto por producto.",
        "control", "documentos", ("entrega", "documento", "contacto", "producto", "sku", "bodega", "pedida"),
        ("tipo", "bodega", "categoria"), {"ver": "abiertos"}, "entrega", si="usa_pedidos"),
    "movimientos": Informe(
        "Movimientos", "Todo lo que entró y salió, producto por producto.",
        "control", "movimientos", ("fecha", "documento", "motivo", "producto", "sku", "bodega", "cantidad", "saldo", "quien"),
        ("periodo", "motivo", "bodega", "categoria", "proveedor"), {"periodo": "30"}, "-fecha"),
    "productos": Informe(
        "Lista de productos", "La misma planilla que se importa: bájala, corrígela y súbela.",
        "listas", "productos",
        ("producto", "codigo", "sku", "stock", "precio", "costo", "categoria", "unidad", "ubicacion", "minimo", "maximo"),
        ("bodega", "ver", "categoria", "proveedor"), {"bodega": "primera"}, "producto"),
    "documentos": Informe(
        "Lista de documentos", "Entradas, salidas, traslados, ajustes y conteos.",
        "listas", "documentos", ("fecha", "documento", "motivo", "contacto", "externo", "bodega", "estado", "productos", "unidades", "total", "quien"),
        ("periodo", "tipo", "estado", "bodega", "ver"), {"periodo": "30"}, "-fecha", junta=True),
    "contactos": Informe(
        "Lista de contactos", "Proveedores y clientes con sus datos.",
        "listas", "contactos", ("nombre", "rut", "es_proveedor", "es_cliente", "giro", "direccion", "comuna", "telefono", "email"),
        ("ver",), {}, "nombre"),
}
