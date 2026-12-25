"""As 16 tabelas. Saldo e movimento só são escritos em stock/libro.py."""
from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.db import models
from django.db.models import F, Q


def _cantidad(**extra):
    return models.DecimalField(max_digits=14, decimal_places=3, **extra)


def _costo(**extra):
    return models.DecimalField(max_digits=14, decimal_places=4, **extra)


def ref(modelo, **extra):
    extra.setdefault("related_name", "+")
    return models.ForeignKey(modelo, on_delete=models.PROTECT, **extra)


class Empresa(models.Model):
    nombre = models.TextField()
    rut = models.TextField(blank=True, default="")
    giro = models.TextField(blank=True, default="")
    direccion = models.TextField(blank=True, default="")
    comuna = models.TextField(blank=True, default="")
    iva = models.DecimalField(max_digits=5, decimal_places=2, default=19)
    # as 7 opções
    vende_sin_stock = models.BooleanField(default=False)
    usa_pedidos = models.BooleanField(default=False)
    usa_lotes = models.BooleanField(default=False)
    dias_aviso = models.PositiveIntegerField(default=30)
    bodega_ajusta = models.BooleanField(default=False)
    tolerancia_conteo = models.DecimalField(max_digits=12, decimal_places=3, default=0)
    minutos_bloqueo = models.PositiveIntegerField(default=15)
    creada = models.DateTimeField(auto_now_add=True)
    # sobe um a cada mudança de produto ou saldo: o celular pede só o que mudou desde a última
    version = models.PositiveBigIntegerField(default=0)

    class Meta:
        db_table = "empresa"


class Usuarios(BaseUserManager):
    def get_queryset(self):
        return super().get_queryset().select_related("empresa")  # todo pedido usa os dois


class Usuario(AbstractBaseUser):
    ADMIN, BODEGA, CONSULTA = "ADMIN", "BODEGA", "CONSULTA"
    ROLES = [(ADMIN, "Administrador"), (BODEGA, "Bodega"), (CONSULTA, "Solo consulta")]

    empresa = ref(Empresa)
    nombre = models.TextField()
    email = models.EmailField(unique=True)
    password = models.CharField("clave", max_length=128, db_column="clave")
    pin = models.CharField(max_length=128, blank=True, default="")
    rol = models.CharField(max_length=10, choices=ROLES, default=BODEGA)
    activo = models.BooleanField(default=True)
    # O da última tela que usou. Vazio: ainda não entrou desde que há idiomas.
    idioma = models.CharField(max_length=2, blank=True, default="")
    # O que a tela lembra para seguir em outro aparelho: bodega, cores e o que se abriu por último.
    recuerdo = models.JSONField(blank=True, default=dict)
    last_login = models.DateTimeField(null=True, blank=True, db_column="ultimo_ingreso")

    objects = Usuarios()
    USERNAME_FIELD = "email"

    class Meta:
        db_table = "usuario"
        constraints = [
            models.CheckConstraint(
                condition=Q(rol__in=["ADMIN", "BODEGA", "CONSULTA"]), name="usuario_rol"
            )
        ]

    @property
    def is_active(self):
        return self.activo

    @property
    def es_admin(self):
        return self.rol == self.ADMIN

    @property
    def puede_ajustar(self):
        return self.es_admin or (self.rol == self.BODEGA and self.empresa.bodega_ajusta)


class Bodega(models.Model):
    NORMAL, DANADOS = "NORMAL", "DANADOS"

    empresa = ref(Empresa)
    nombre = models.TextField()
    direccion = models.TextField(blank=True, default="")
    comuna = models.TextField(blank=True, default="")
    tipo = models.CharField(max_length=10, default=NORMAL)
    activa = models.BooleanField(default=True)

    class Meta:
        db_table = "bodega"
        ordering = ["id"]
        constraints = [
            models.UniqueConstraint(fields=["empresa", "nombre"], name="bodega_unica"),
            models.CheckConstraint(condition=Q(tipo__in=["NORMAL", "DANADOS"]), name="bodega_tipo"),
        ]


class Contacto(models.Model):
    empresa = ref(Empresa)
    nombre = models.TextField()
    rut = models.TextField(blank=True, default="")
    es_proveedor = models.BooleanField(default=False)
    es_cliente = models.BooleanField(default=False)
    giro = models.TextField(blank=True, default="")
    direccion = models.TextField(blank=True, default="")
    comuna = models.TextField(blank=True, default="")
    telefono = models.TextField(blank=True, default="")
    email = models.TextField(blank=True, default="")
    activo = models.BooleanField(default=True)

    class Meta:
        db_table = "contacto"
        ordering = ["nombre"]
        constraints = [
            models.CheckConstraint(
                condition=Q(es_proveedor=True) | Q(es_cliente=True), name="contacto_papel"
            )
        ]


class Producto(models.Model):
    UNIDADES = {"UN": "Unidad", "KG": "Kilo", "LT": "Litro", "MT": "Metro"}

    empresa = ref(Empresa)
    sku = models.TextField()
    nombre = models.TextField()
    categoria = models.TextField(blank=True, default="")
    unidad = models.CharField(max_length=2, default="UN")
    costo = _costo(default=0)  # custo médio, sem IVA
    precio = models.PositiveBigIntegerField(default=0)  # venda, com IVA, pesos inteiros
    proveedor = ref(Contacto, null=True, blank=True)
    controla_lote = models.BooleanField(default=False)
    foto = models.TextField(blank=True, default="")
    activo = models.BooleanField(default=True)
    creado = models.DateTimeField(auto_now_add=True)
    version = models.PositiveBigIntegerField(default=0)

    class Meta:
        db_table = "producto"
        ordering = ["nombre"]
        constraints = [
            models.UniqueConstraint(fields=["empresa", "sku"], name="producto_sku"),
            models.CheckConstraint(
                condition=Q(unidad__in=["UN", "KG", "LT", "MT"]), name="producto_unidad"
            ),
        ]
        indexes = [models.Index(fields=["empresa", "version"], name="producto_version")]


class Codigo(models.Model):
    """factor 12 = ler o código da caixa vale 12 unidades."""

    empresa = ref(Empresa)
    producto = models.ForeignKey(Producto, on_delete=models.PROTECT, related_name="codigos")
    codigo = models.TextField()
    factor = models.DecimalField(max_digits=12, decimal_places=3, default=1)

    class Meta:
        db_table = "codigo"
        ordering = ["factor", "id"]
        constraints = [
            models.UniqueConstraint(fields=["empresa", "codigo"], name="codigo_unico"),
            models.CheckConstraint(condition=Q(factor__gt=0), name="codigo_factor"),
        ]


class ProductoBodega(models.Model):
    pk = models.CompositePrimaryKey("producto_id", "bodega_id")
    producto = ref(Producto)
    bodega = ref(Bodega)
    ubicacion = models.TextField(blank=True, default="")
    minimo = _cantidad(default=0)
    maximo = _cantidad(default=0)

    class Meta:
        db_table = "producto_bodega"
        constraints = [
            models.CheckConstraint(
                condition=Q(maximo=0) | Q(maximo__gte=F("minimo")), name="producto_bodega_maximo"
            )
        ]


class Saldo(models.Model):
    empresa = ref(Empresa)
    producto = ref(Producto)
    bodega = ref(Bodega)
    lote = models.TextField(blank=True, default="")
    vencimiento = models.DateField(null=True, blank=True)
    cantidad = _cantidad(default=0)

    class Meta:
        db_table = "saldo"
        constraints = [
            models.UniqueConstraint(fields=["producto", "bodega", "lote"], name="saldo_unico")
        ]
        indexes = [
            models.Index(
                fields=["empresa", "vencimiento"], condition=Q(cantidad__gt=0), name="saldo_vence"
            )
        ]


class Documento(models.Model):
    ENTRADA, SALIDA, TRASLADO, CONTEO, AJUSTE = "ENTRADA", "SALIDA", "TRASLADO", "CONTEO", "AJUSTE"
    BORRADOR, PENDIENTE, CERRADO, ANULADO = "BORRADOR", "PENDIENTE", "CERRADO", "ANULADO"

    empresa = ref(Empresa)
    uid = models.UUIDField()  # nasce no aparelho: reenviar não duplica
    numero = models.PositiveBigIntegerField()
    tipo = models.CharField(max_length=10)
    motivo = models.CharField(max_length=20)
    estado = models.CharField(max_length=10, default=BORRADOR)
    bodega = ref(Bodega)
    destino = ref(Bodega, null=True, blank=True)
    contacto = ref(Contacto, null=True, blank=True)
    origen = ref("self", null=True, blank=True, related_name="derivados")
    externo = models.TextField(blank=True, default="")  # nº da fatura, boleta ou guía
    fecha = models.DateTimeField()  # quando aconteceu
    entrega = models.DateField(null=True, blank=True)
    nota = models.TextField(blank=True, default="")
    revisar = models.BooleanField(default=False)
    creado_por = ref(Usuario)
    cerrado_por = ref(Usuario, null=True, blank=True)
    cerrado = models.DateTimeField(null=True, blank=True)
    iva = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)  # o do dia em que fechou

    class Meta:
        db_table = "documento"
        ordering = ["-id"]
        constraints = [
            models.UniqueConstraint(fields=["empresa", "uid"], name="documento_uid"),
            models.UniqueConstraint(fields=["empresa", "tipo", "numero"], name="documento_numero"),
            models.CheckConstraint(
                condition=Q(tipo__in=["ENTRADA", "SALIDA", "TRASLADO", "CONTEO", "AJUSTE"]),
                name="documento_tipo",
            ),
            models.CheckConstraint(
                condition=Q(estado__in=["BORRADOR", "PENDIENTE", "CERRADO", "ANULADO"]),
                name="documento_estado",
            ),
            models.CheckConstraint(
                condition=(
                    Q(tipo="TRASLADO", destino__isnull=False)
                    | (~Q(tipo="TRASLADO") & Q(destino__isnull=True))
                ),
                name="documento_destino",
            ),
            models.CheckConstraint(
                condition=Q(destino__isnull=True) | ~Q(destino=F("bodega")),
                name="documento_origen_destino",
            ),
            # Sem ele, a venda sumiria calada da soma do neto.
            models.CheckConstraint(
                condition=Q(cerrado__isnull=True) | Q(tipo="CONTEO") | Q(iva__isnull=False), name="documento_iva"
            ),
        ]
        indexes = [models.Index(fields=["empresa", "estado", "tipo"], name="documento_estado_i")]
        # R28: uma contagem aberta por bodega. O banco garante, não só o programa.
        constraints += [
            models.UniqueConstraint(
                fields=["bodega"], condition=Q(tipo="CONTEO", estado="PENDIENTE"), name="conteo_abierto"
            )
        ]

    @property
    def sin_cerrar(self):
        """Pedido ou compra por chegar. Continua assim se foi anulado antes de fechar."""
        return self.cerrado is None and self.tipo in (self.SALIDA, self.ENTRADA)


class Linea(models.Model):
    documento = models.ForeignKey(Documento, on_delete=models.CASCADE, related_name="lineas")
    producto = ref(Producto)
    lote = models.TextField(blank=True, default="")
    vencimiento = models.DateField(null=True, blank=True)
    pedida = _cantidad(default=0)  # o que era para ser
    hecha = _cantidad(default=0)  # o que foi de verdade
    danada = _cantidad(default=0)  # chegou quebrado
    sistema = _cantidad(null=True, blank=True)  # contagem e ajuste: saldo na hora
    segunda = _cantidad(null=True, blank=True)  # contagem: recontagem
    contado_en = models.DateTimeField(null=True, blank=True)
    contado_por = ref(Usuario, null=True, blank=True)
    costo = _costo(default=0)
    precio = _costo(default=0)  # com IVA. Tem decimais quando é a média de várias vendas importadas

    class Meta:
        db_table = "linea"
        ordering = ["id"]
        constraints = [
            models.UniqueConstraint(fields=["documento", "producto", "lote"], name="linea_unica")
        ]

    @property
    def contado(self):
        """A segunda contagem vale mais que a primeira."""
        return self.hecha if self.segunda is None else self.segunda


class Movimiento(models.Model):
    """Nunca se edita nem se apaga: um gatilho no banco proíbe."""

    empresa = ref(Empresa)
    documento = models.ForeignKey(Documento, on_delete=models.PROTECT, related_name="movimientos")
    producto = ref(Producto)
    bodega = ref(Bodega)
    lote = models.TextField(blank=True, default="")
    vencimiento = models.DateField(null=True, blank=True)
    cantidad = _cantidad()  # + entra, - sai
    costo = _costo()
    saldo_despues = _cantidad()  # do produto na bodega, somando os lotes
    usuario = ref(Usuario)
    fecha = models.DateTimeField()
    creado = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "movimiento"
        ordering = ["id"]
        constraints = [
            models.CheckConstraint(condition=~Q(cantidad=0), name="movimiento_no_cero")
        ]
        indexes = [
            models.Index(fields=["producto", "id"], name="movimiento_producto"),
            models.Index(fields=["empresa", "fecha"], name="movimiento_fecha"),
        ]


class Registro(models.Model):
    """O que mudou fora do estoque: preço, permissão, opção, tentativa de acesso."""

    empresa = ref(Empresa)
    usuario = ref(Usuario, null=True, blank=True)
    fecha = models.DateTimeField(auto_now_add=True)
    accion = models.TextField()
    objeto = models.TextField()
    objeto_id = models.BigIntegerField(null=True, blank=True)
    antes = models.JSONField(null=True, blank=True)
    despues = models.JSONField(null=True, blank=True)

    class Meta:
        db_table = "registro"
        indexes = [models.Index(fields=["objeto", "objeto_id", "accion"], name="registro_objeto")]


class Informe(models.Model):
    """Um relatório que a pessoa ajustou e guardou. As peças da definição são as de informes/fuentes.py."""

    empresa = ref(Empresa)
    usuario = ref(Usuario)
    nombre = models.TextField()
    base = models.TextField()  # o pronto de onde nasceu
    definicion = models.JSONField()
    cambiado = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "informe"
        constraints = [models.UniqueConstraint(fields=["usuario", "nombre"], name="informe_nombre")]


class Llave(models.Model):
    """Com o que outro sistema entra. O texto da chave não se guarda: só o resumo."""

    LEER, ENVIAR, ENLACE = "LEER", "ENVIAR", "ENLACE"

    empresa = ref(Empresa)
    usuario = ref(Usuario)  # quem a criou, e em nome de quem age
    nombre = models.TextField()
    prefijo = models.CharField(max_length=8)
    resumen = models.CharField(max_length=64, unique=True)
    permiso = models.CharField(max_length=6)
    informe = models.TextField(blank=True, default="")  # só no enlace: qual relatório mostra
    pedido = models.JSONField(default=dict)  # e com que filtros
    vence = models.DateField(null=True, blank=True)
    activa = models.BooleanField(default=True)
    creada = models.DateTimeField(auto_now_add=True)
    usada = models.DateTimeField(null=True, blank=True)
    ip = models.TextField(blank=True, default="")
    minuto = models.DateTimeField(null=True, blank=True)
    van = models.PositiveIntegerField(default=0)  # pedidos nesse minuto

    class Meta:
        db_table = "llave"
        constraints = [models.CheckConstraint(condition=Q(permiso__in=["LEER", "ENVIAR", "ENLACE"]), name="llave_permiso")]


class Envio(models.Model):
    """O que outro sistema mandou gravar. O mesmo uid de novo recebe a mesma resposta."""

    empresa = ref(Empresa)
    llave = ref(Llave)
    uid = models.UUIDField()
    tipo = models.TextField()
    huella = models.CharField(max_length=64)
    respuesta = models.JSONField()
    fecha = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "envio"
        constraints = [models.UniqueConstraint(fields=["empresa", "uid"], name="envio_uid")]


class Intento(models.Model):
    """Senha errada. Guarda só o resumo do correio e do endereço, e se apaga sozinho."""

    llave = models.CharField(max_length=64)
    fecha = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "intento"
        indexes = [models.Index(fields=["llave", "fecha"], name="intento_llave")]
