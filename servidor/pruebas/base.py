"""A empresa de prova e os atalhos que todos os testes usam."""
import threading
import uuid
from datetime import timedelta

from django.db import connections, transaction
from django.test import Client
from django.utils import timezone

from ..conteo import reglas as conteo
from ..models import (
    Bodega,
    Contacto,
    Empresa,
    Producto,
    Saldo,
    Usuario,
)
from ..nucleo.validar import Aviso
from ..nucleo.version import clave_de_soporte
from ..stock import consultas, motor


class Base:
    """Uma empresa com admin, bodeguero e consulta, duas bodegas e a de danificados."""

    def preparar(self):
        self.e = Empresa.objects.create(nombre="Ferretería Ana")
        self.admin = self.usuario("ana@x.cl", "ADMIN")
        self.luis = self.usuario("luis@x.cl", "BODEGA")
        self.eva = self.usuario("eva@x.cl", "CONSULTA")
        self.central = Bodega.objects.create(empresa=self.e, nombre="Central")
        self.local = Bodega.objects.create(empresa=self.e, nombre="Local")
        self.danados = Bodega.objects.create(empresa=self.e, nombre="Dañados", tipo="DANADOS")
        self.p = self.producto("ACE", "Aceite 1 L", precio=1990)

    def tearDown(self):
        # T30: depois de cada teste, o saldo é a soma dos movimentos.
        self.assertEqual(consultas.auditoria(), [])

    def usuario(self, email, rol, empresa=None):
        u = Usuario(empresa=empresa or self.e, nombre=email.split("@")[0].title(), email=email, rol=rol)
        u.password = "!"
        u.save()
        return u

    def producto(self, sku, nombre, **extra):
        return Producto.objects.create(empresa=self.e, sku=sku, nombre=nombre, **extra)

    def doc(self, tipo, motivo, *lineas, quien=None, uid=None, **extra):
        return motor.registrar(quien or self.admin, {
            "uid": str(uid or uuid.uuid4()), "tipo": tipo, "motivo": motivo,
            "bodega": self.central.pk, "lineas": list(lineas), **extra,
        })[0]

    def entra(self, n, costo=1000, p=None, **extra):
        linea = {"producto": (p or self.p).pk, "cantidad": n, "costo": costo}
        linea.update(extra.pop("linea", {}))
        return self.doc("ENTRADA", "COMPRA", linea, **extra)

    def sale(self, n, p=None, motivo="VENTA", **extra):
        return self.doc("SALIDA", motivo, {"producto": (p or self.p).pk, "cantidad": n}, **extra)

    def saldo(self, p=None, bodega=None):
        return sum(s.cantidad for s in Saldo.objects.filter(
            producto=p or self.p, bodega=bodega or self.central))

    def costo(self):
        self.p.refresh_from_db()
        return self.p.costo

    # ---------------- pela rede

    def cliente(self, usuario):
        c = Client()
        c.force_login(usuario)
        s = c.session
        s["visto"] = timezone.now().timestamp()
        s.save()
        return c

    def post(self, c, url, **datos):
        return c.post(f"/api/{url}", datos, "application/json")

    def patch(self, c, url, **datos):
        return c.patch(f"/api/{url}", datos, "application/json")

    def parametros(self, texto, **datos):
        """Como faz o suporte: abre com a chave do dia e manda o texto."""
        self.post(self.a, "soporte", clave=clave_de_soporte(self.e.pk))
        return self.patch(self.a, "parametros", texto=texto, **datos)

    def juntos(self, *funciones):
        """Todas no mesmo instante, cada uma na sua conexão. Só com TransactionTestCase."""
        barrera, salida = threading.Barrier(len(funciones)), [None] * len(funciones)

        def correr(i, f):
            barrera.wait()
            try:
                salida[i] = f()
            except Aviso as a:
                salida[i] = a
            finally:
                connections.close_all()

        hilos = [threading.Thread(target=correr, args=x) for x in enumerate(funciones)]
        [h.start() for h in hilos]
        [h.join() for h in hilos]
        self.assertEqual(consultas.auditoria(), [])
        return salida


class ConConteo(Base):
    """Dois produtos com 20 de cada, e quem conta é o bodeguero."""

    def setUp(self):
        self.preparar()
        self.q = self.producto("CLO", "Cloro 5 L")
        self.entra(20)
        self.entra(20, 2000, p=self.q)

    def abrir(self, quien=None, bodega=None, **extra):
        return conteo.abrir(quien or self.luis, {
            "uid": str(uuid.uuid4()), "bodega": (bodega or self.central).pk, **extra})

    def cuenta(self, d, n, p=None, quien=None, **extra):
        return conteo.contar(quien or self.luis, d.pk, {"lineas": [
            {"producto": (p or self.p).pk, "cantidad": n, "contado_en": hace(), **extra}]})[0]

    def cierra(self, d, quien=None, **extra):
        filas = conteo.diferencias(self.e, d)
        return conteo.cerrar(quien or self.admin, d.pk, {
            "diferencias": {str(x.producto_id): str(dif) for x, _, dif, _ in filas}, "no_contados": "dejar", **extra})

    def falla(self, codigo, f, *a, **k):
        with self.assertRaises(Aviso) as c, transaction.atomic():
            f(*a, **k)
        self.assertEqual(c.exception.codigo, codigo, c.exception.texto)
        return c.exception

    def tolera(self, n):
        self.e.tolerancia_conteo = n
        self.e.save()


def hace(minutos=0, **k):
    return (timezone.now() - timedelta(minutes=minutos, **k)).isoformat()


class ConPedidos(Base):
    def preparar(self):
        super().preparar()
        Empresa.objects.update(usa_pedidos=True, usa_lotes=True)
        for u in (self.admin, self.luis, self.eva):
            u.refresh_from_db()
        self.roble = Contacto.objects.create(empresa=self.e, nombre="Restaurante El Roble", es_cliente=True)
        self.sur = Contacto.objects.create(empresa=self.e, nombre="Sur", es_proveedor=True)

    def pedido(self, n, p=None, **extra):
        extra.setdefault("contacto", self.roble.pk)
        return self.sale(n, p, pendiente=True, **extra)

    def compra(self, n, costo=1000, p=None, **extra):
        return self.entra(n, costo, p, pendiente=True, contacto=self.sur.pk, **extra)

    def entrega(self, d, *lineas, quien=None, **extra):
        return motor.entregar(quien or self.admin, d.pk, {"lineas": [
            x if isinstance(x, dict) else {"producto": self.p.pk, "hecha": x} for x in lineas], **extra})

    def stock(self, p=None, bodega=None):
        b = (bodega or self.central).pk
        return next(s for s in consultas.stock(self.e.pk, (p or self.p).pk) if s["bodega"] == b)

    def yogur(self, **lotes):
        """yogur(A=(4, 10)): lote A com 4, que vence em 10 dias."""
        y = self.producto("YOG", "Yogur", controla_lote=True, precio=590)
        for lote, (n, dias) in lotes.items():
            self.entra(n, 300, y, linea={"lote": lote, "vencimiento": self.en(dias)})
        return y

    def en(self, dias):
        return str(timezone.localdate() + timedelta(dias))

    def lotes(self, p, bodega=None):
        return {s.lote: s.cantidad for s in Saldo.objects.filter(producto=p, bodega=bodega or self.central) if s.cantidad}
