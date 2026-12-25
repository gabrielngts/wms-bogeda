"""O único lugar que escreve saldo, movimento e custo médio.

Leis:
1. O saldo só muda quando um documento fecha.
2. Movimento não se edita. Erro se corrige com outro documento.
3. Fechar é tudo ou nada.

Só funciona com a empresa travada (`base.turno`): duas vendas da mesma empresa passam uma de
cada vez, e por isso não existe disputa de saldo nem de número.
"""
import uuid
from datetime import date
from decimal import Decimal
from functools import cached_property

from django.db.models import Max, Sum
from django.utils import timezone

from ..models import Bodega, Documento, Linea, Movimiento, Producto, Registro, Saldo
from ..nucleo import validar as v
from ..nucleo.base import tocar
from ..nucleo.idioma import t
from ..nucleo.validar import Aviso, bonito

D = Documento
CERO = Decimal(0)


def nuevo_documento(usuario, tipo, motivo, **campos):
    """Com o número seguinte do seu tipo. Sem `fecha`, é de agora."""
    ultimo = D.objects.filter(empresa_id=usuario.empresa_id, tipo=tipo).aggregate(n=Max("numero"))["n"]
    return D.objects.create(**{
        "empresa_id": usuario.empresa_id, "uid": uuid.uuid4(), "numero": (ultimo or 0) + 1, "tipo": tipo,
        "motivo": motivo, "fecha": timezone.now(), "creado_por": usuario, **campos})


def cerrar_documento(doc, usuario):
    doc.estado, doc.cerrado_por, doc.cerrado = D.CERRADO, usuario, timezone.now()
    doc.save()


class Libro:
    """Os saldos dos produtos de um documento: lidos uma vez, gravados uma vez no fim.

    Assim, 5 ou 500 linhas custam as mesmas consultas.
    """

    def __init__(self, doc, usuario, lineas):
        self.doc, self.usuario, self.movimientos = doc, usuario, []
        self.saldos = {x.producto_id: {} for x in lineas}  # produto -> {(bodega, lote): saldo}
        for s in Saldo.objects.filter(producto__in=self.saldos):
            self.saldos[s.producto_id][s.bodega_id, s.lote] = s
        self.cambiados, self.costos = {}, {}

    @cached_property
    def danados(self):
        b = Bodega.objects.filter(empresa_id=self.doc.empresa_id, tipo=Bodega.DANADOS).first()
        return (b or Bodega.objects.create(
            empresa_id=self.doc.empresa_id, nombre=t("Dañados"), tipo=Bodega.DANADOS)).pk

    def total(self, producto_id, bodega_id=None):
        return sum((s.cantidad for s in self.saldos[producto_id].values()
                    if bodega_id in (None, s.bodega_id)), CERO)

    def saldo(self, producto_id, bodega_id, lote=""):
        return self.saldos[producto_id].get((bodega_id, lote))

    def lotes(self, producto_id, bodega_id):
        """O que vence primeiro na frente. Sem vencimento, no fim."""
        return sorted((s for s in self.saldos[producto_id].values() if s.bodega_id == bodega_id),
                      key=lambda s: (s.vencimiento or date.max, s.lote))

    def mover(self, producto, bodega_id, lote, vencimiento, cantidad, costo):
        """Soma `cantidad` (com sinal) ao saldo e anota o movimento."""
        s = self.saldo(producto.pk, bodega_id, lote)
        if s is None:
            s = self.saldos[producto.pk][bodega_id, lote] = Saldo(
                empresa_id=self.doc.empresa_id, producto=producto, bodega_id=bodega_id, lote=lote,
                vencimiento=vencimiento, cantidad=CERO)
        s.cantidad += cantidad
        self.cambiados[producto.pk, bodega_id, lote] = s
        self.movimientos.append(Movimiento(
            empresa_id=self.doc.empresa_id, documento=self.doc, producto=producto, bodega_id=bodega_id,
            lote=lote, vencimiento=s.vencimiento, cantidad=cantidad, costo=costo,
            saldo_despues=self.total(producto.pk, bodega_id), usuario=self.usuario, fecha=self.doc.fecha,
        ))

    def costo(self, producto, valor):
        producto.costo = valor
        self.costos[producto.pk] = producto

    def cerrar(self, empresa, tambien=()):
        """Grava saldos, movimentos e custos, fecha o documento e avisa os aparelhos."""
        saldos = list(self.cambiados.values())
        Saldo.objects.bulk_create([s for s in saldos if s.pk is None])
        Saldo.objects.bulk_update([s for s in saldos if s.pk is not None], ["cantidad"], batch_size=500)
        Movimiento.objects.bulk_create(self.movimientos)
        guardar_costos(self.costos.values())
        # O que volta de uma venda leva o IVA dela, ainda que o de hoje seja outro.
        self.doc.iva = self.doc.origen.iva if self.doc.motivo == "DEVOLUCION" else empresa.iva
        cerrar_documento(self.doc, self.usuario)
        tocar(empresa, {m.producto_id for m in self.movimientos} | set(tambien))


# ---------------------------------------------------------------- como cada tipo move o saldo


def entrada(libro, lineas):
    """`hecha` é tudo que chegou. A parte `danada` vai para a bodega de danificados."""
    for x in lineas:
        p = x.producto
        libro.costo(p, _promedio(libro.total(p.pk), p.costo, x.hecha, x.costo))
        if x.hecha > x.danada:
            libro.mover(p, libro.doc.bodega_id, x.lote, x.vencimiento, x.hecha - x.danada, x.costo)
        if x.danada:
            libro.mover(p, libro.danados, x.lote, x.vencimiento, x.danada, x.costo)


def salida(libro, lineas, empresa, sin_senal, reservado):
    """Saída ou traslado. No traslado, cada lote que sai da origem entra igual no destino."""
    doc, faltas = libro.doc, []
    # O traslado não cria negativo nem com a opção ligada: mover o que não existe é erro (R25).
    sin_stock = empresa.vende_sin_stock and doc.tipo == D.SALIDA

    def sacar(p, lote, vencimiento, n):
        libro.mover(p, doc.bodega_id, lote, vencimiento, -n, p.costo)
        if doc.destino_id:
            libro.mover(p, doc.destino_id, lote, vencimiento, n, p.costo)

    for x in sorted(lineas, key=lambda x: not x.lote):  # quem pediu um lote tira antes de quem aceita qualquer um
        p = x.producto
        lotes, disponible = _pueden_salir(libro, x, reservado.get(p.pk, CERO), sin_senal)
        if x.hecha > disponible and not (sin_stock or sin_senal):
            faltas.append(_texto_falta(doc, p, disponible, reservado.get(p.pk, CERO)))
            continue
        x.costo, resta = p.costo, x.hecha
        for s in lotes:
            toma = min(s.cantidad, resta)
            if toma > 0:
                sacar(p, s.lote, s.vencimiento, toma)
                resta -= toma
        if resta > 0:
            sacar(p, x.lote, None, resta)
            if not sin_stock:
                doc.revisar = True
    if faltas:
        raise Aviso("\n".join(faltas), 409, "sin_stock")
    Linea.objects.bulk_update(lineas, ["costo"], batch_size=500)


def _todo_sale(doc):
    """Quebrado ou vencido sai igual, ainda que esteja reservado."""
    return doc.motivo in ("MERMA", "DEV_PROVEEDOR") or bool(
        doc.destino_id and doc.destino.tipo == Bodega.DANADOS)


def reservas(doc, lineas):
    """O que os outros pedidos já prenderam: {produto: quantidade}."""
    if _todo_sale(doc):
        return {}
    return dict(
        Linea.objects.filter(
            producto__in=[x.producto_id for x in lineas], documento__bodega_id=doc.bodega_id,
            documento__tipo=D.SALIDA, documento__estado=D.PENDIENTE,
        ).values_list("producto_id").annotate(n=Sum("pedida"))
    )


def _pueden_salir(libro, linea, reservado, sin_senal):
    """Os lotes que podem sair e quanto há disponível. Vencido é o que já não valia no dia em que saiu."""
    doc, lotes = libro.doc, libro.lotes(linea.producto_id, libro.doc.bodega_id)
    if not _todo_sale(doc):
        dia = timezone.localdate(doc.fecha)
        vencidos = [s for s in lotes if s.vencimiento and s.vencimiento < dia]
        elegido = next((s for s in vencidos if s.lote == linea.lote), None)
        if elegido and not sin_senal:
            raise Aviso(t("El lote {lote} venció el {vencimiento:%d-%m}. Regístralo como merma.",
                          lote=elegido.lote, vencimiento=elegido.vencimiento))
        if elegido:  # sem sinal já saiu (R37): se registra e se revisa
            doc.revisar = True
        else:
            lotes = lotes[len(vencidos):]  # vêm na frente
    disponible = sum((s.cantidad for s in lotes), CERO) - reservado
    if linea.lote:
        lotes = [s for s in lotes if s.lote == linea.lote]
        disponible = min(disponible, sum((s.cantidad for s in lotes), CERO))
    return lotes, disponible


def _texto_falta(doc, producto, disponible, reservado):
    if reservado > 0:
        r = t("De {nombre} quedan {n} libres: {reservado} están en pedidos.", nombre=producto.nombre,
              n=bonito(max(disponible, CERO)), reservado=bonito(reservado))
    elif disponible > 0:
        r = t("Solo quedan {n} de {nombre}.", n=bonito(disponible), nombre=producto.nombre)
    else:
        r = t("No queda {nombre} en {bodega}.", nombre=producto.nombre, bodega=doc.bodega.nombre)
    otras = (
        Saldo.objects.filter(producto=producto, bodega__tipo=Bodega.NORMAL, bodega__activa=True)
        .exclude(bodega_id__in=[doc.bodega_id, doc.destino_id or doc.bodega_id])
        .values("bodega__nombre").annotate(n=Sum("cantidad")).filter(n__gt=0)
    )
    return " ".join([r, *(t("Tienes {n} en {bodega}.", n=bonito(o["n"]), bodega=o["bodega__nombre"]) for o in otras)])


def ajuste(libro, lineas):
    for x in lineas:
        p = x.producto
        saldo = libro.saldo(p.pk, libro.doc.bodega_id, x.lote)
        if x.lote and not saldo:
            raise Aviso(t("El lote {lote} de {nombre} no está aquí. Regístralo con una entrada.", lote=x.lote, nombre=p.nombre))
        real = saldo.cantidad if saldo else CERO
        if real != x.sistema:
            raise Aviso(
                t("El stock de {nombre} cambió de {sistema} a {real} mientras ajustabas. Revísalo y confirma de nuevo.",
                  nombre=p.nombre, sistema=bonito(x.sistema), real=bonito(real)),
                409, "cambio", sistema=real,
            )
        if x.hecha == real:
            raise Aviso(t("{nombre} ya tiene {real}. No hay nada que ajustar.", nombre=p.nombre, real=bonito(real)))
        x.costo = p.costo
        libro.mover(p, libro.doc.bodega_id, x.lote, None, x.hecha - real, p.costo)
    Linea.objects.bulk_update(lineas, ["costo"], batch_size=500)


# ---------------------------------------------------------------- custo médio


def _promedio(total, costo, entra, costo_nuevo):
    # Custo zero é custo que ninguém informou, não mercadoria de graça: vale o primeiro que se souber.
    if total <= 0 or not costo:
        return costo_nuevo
    return ((total * costo + entra * costo_nuevo) / (total + entra)).quantize(v.DIEZMIL)


def guardar_costos(productos):
    Producto.objects.bulk_update(productos, ["costo"], batch_size=500)


def costos_desde_cero(productos):
    """Refaz o custo médio com a história de cada produto, como se o anulado nunca tivesse existido."""
    ids = [p.pk for p in productos]
    # Começa pelo que veio no Excel, sem compra.
    fichas = Registro.objects.filter(objeto="producto", objeto_id__in=ids, accion="costo").order_by("id")
    costos = {f.objeto_id: Decimal(f.despues["costo"]) for f in fichas}
    totales = {}
    historia = (
        Movimiento.objects.filter(producto__in=ids)
        .exclude(documento__estado=D.ANULADO).exclude(documento__motivo="ANULACION")
        .order_by("id").values_list("producto_id", "documento__tipo", "cantidad", "costo")
    )
    for pid, tipo, cantidad, costo in historia.iterator():
        total = totales.get(pid, CERO)
        if tipo == D.ENTRADA:
            costos[pid] = _promedio(total, costos.get(pid, CERO), cantidad, costo)
        totales[pid] = total + cantidad
    for p in productos:
        p.costo = costos.get(p.pk, CERO)
    guardar_costos(productos)
