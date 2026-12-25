"""Cria uma empresa de exemplo com 30 dias de movimento, para mostrar o app."""
import random
import secrets
import uuid
from datetime import timedelta

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from servidor.models import (
    Bodega,
    Codigo,
    Contacto,
    Empresa,
    Producto,
    ProductoBodega,
    Saldo,
    Usuario,
)
from servidor.stock import motor

# nome, categoria, preço com IVA, custo, local, mínimo, máximo, saída por dia
PRODUCTOS = [
    ("Aceite 1 L", "Abarrotes", 1990, 1150, "A-03", 20, 80, 3),
    ("Cinta aislante negra 19 mm", "Electricidad", 990, 410, "B-02", 10, 60, 1),
    ("Cloro 5 L", "Aseo", 3990, 2100, "B-01", 5, 30, 1),
    ("Guantes de nitrilo talla M", "Seguridad", 2490, 1300, "A-01", 10, 50, 1),
    ("Ampolleta LED 9 W", "Electricidad", 1790, 820, "B-04", 24, 120, 3),
    ("Silicona transparente 280 ml", "Ferretería", 3290, 1690, "C-02", 12, 48, 1),
    ("Candado 40 mm", "Ferretería", 5990, 3100, "C-01", 4, 16, 0),
    ("Pila AA pack de 4", "Electricidad", 2990, 1480, "B-03", 15, 60, 2),
    ("Cemento 25 kg", "Construcción", 4790, 3350, "P-01", 20, 100, 3),
    ("Brocha 2 pulgadas", "Pintura", 1690, 700, "C-05", 8, 40, 1),
]


class Command(BaseCommand):
    help = "Cria a empresa de exemplo e mostra o correo e a clave."

    @transaction.atomic
    def handle(self, **_):
        azar = random.Random(7)
        ahora = timezone.now()
        marca = secrets.token_hex(2)
        clave = secrets.token_urlsafe(9)
        e = Empresa.objects.create(nombre="Ferretería Ana", usa_pedidos=True, usa_lotes=True)
        ana = Usuario(empresa=e, nombre="Ana", email=f"ana-{marca}@demo.cl", rol="ADMIN")
        luis = Usuario(empresa=e, nombre="Luis", email=f"luis-{marca}@demo.cl", rol="BODEGA")
        for u in (ana, luis):
            u.set_password(clave)
            u.save()
        central = Bodega.objects.create(empresa=e, nombre="Central")
        local = Bodega.objects.create(empresa=e, nombre="Local")
        Bodega.objects.create(empresa=e, nombre="Dañados", tipo="DANADOS")
        sur = Contacto.objects.create(empresa=e, nombre="Distribuidora Sur", es_proveedor=True)
        roble = Contacto.objects.create(empresa=e, nombre="Restaurante El Roble", es_cliente=True)

        def mover(quien, tipo, motivo, dias, bodega, lineas, **extra):
            motor.registrar(quien, {
                "uid": str(uuid.uuid4()), "tipo": tipo, "motivo": motivo, "bodega": bodega.pk,
                "lineas": lineas, "sin_senal": True, "fecha": (ahora - timedelta(days=dias, hours=1)).isoformat(),
                **extra,
            })

        filas = []
        for i, (nombre, categoria, precio, costo, lugar, minimo, maximo, ritmo) in enumerate(PRODUCTOS, 1):
            p = Producto.objects.create(empresa=e, sku=nombre[:3].upper() + f"{i:02d}", nombre=nombre,
                                        categoria=categoria, precio=precio, proveedor=sur)
            Codigo.objects.create(empresa=e, producto=p, codigo=f"78000010{i:04d}")
            Codigo.objects.create(empresa=e, producto=p, codigo=f"17800001{i:04d}", factor=12)
            ProductoBodega.objects.create(producto=p, bodega=central, ubicacion=lugar, minimo=minimo, maximo=maximo)
            filas.append((p, costo, maximo, ritmo))
        mover(ana, "ENTRADA", "SALDO_INICIAL", 29, central,
              [{"producto": p.pk, "cantidad": m, "costo": c} for p, c, m, _ in filas])
        mover(ana, "ENTRADA", "SALDO_INICIAL", 29, local,
              [{"producto": p.pk, "cantidad": 6, "costo": c} for p, c, _, _ in filas[:4]])
        for dias in range(28, 0, -1):
            if dias == 12:
                mover(luis, "ENTRADA", "COMPRA", dias, central,
                      [{"producto": p.pk, "cantidad": r * 12, "costo": round(c * 1.04)} for p, c, _, r in filas if r > 1],
                      contacto=sur.pk, externo="45821")
            lineas = []
            for p, _, _, ritmo in filas:
                n = azar.randint(0, ritmo * 2)
                hay = sum(s.cantidad for s in Saldo.objects.filter(producto=p, bodega=central))
                if 0 < n <= hay:
                    lineas.append({"producto": p.pk, "cantidad": n})
            if lineas:
                mover(luis, "SALIDA", "VENTA", dias, central, lineas,
                      **({"contacto": roble.pk} if dias % 5 == 0 else {}))
        # Um produto com vencimento em dois lotes, um pedido por preparar e uma compra por chegar.
        hoy = timezone.localdate()
        pega = Producto.objects.create(empresa=e, sku="PEG11", nombre="Pegamento de contacto 250 ml", categoria="Ferretería",
                                       precio=2790, proveedor=sur, controla_lote=True)
        Codigo.objects.create(empresa=e, producto=pega, codigo="780000100011")
        ProductoBodega.objects.create(producto=pega, bodega=central, ubicacion="C-03", minimo=6, maximo=40)
        for lote, n, dias in (("L-118", 4, 12), ("L-125", 18, 200)):
            mover(ana, "ENTRADA", "COMPRA", 0, central, [{
                "producto": pega.pk, "cantidad": n, "costo": 1250, "lote": lote,
                "vencimiento": (hoy + timedelta(dias)).isoformat()}], contacto=sur.pk)
        por_nombre = {p.nombre.split()[0]: p.pk for p, *_ in filas}
        mover(ana, "SALIDA", "VENTA", 0, central, [
            {"producto": por_nombre["Aceite"], "cantidad": 10}, {"producto": por_nombre["Cloro"], "cantidad": 2},
            {"producto": pega.pk, "cantidad": 6}],
            pendiente=True, contacto=roble.pk, entrega=(hoy + timedelta(1)).isoformat(), nota="Llamar antes de ir")
        mover(luis, "ENTRADA", "COMPRA", 0, central, [
            {"producto": por_nombre["Cloro"], "cantidad": 50}, {"producto": pega.pk, "cantidad": 20}],
            pendiente=True, contacto=sur.pk, externo="45910")
        self.stdout.write(f"Administradora: {ana.email}\nBodega:         {luis.email}\nClave:          {clave}")
