"""O que ainda não aconteceu: pedido de cliente e compra por chegar.

Os dois são documentos PENDIENTE. O pedido reserva estoque, a compra avisa que vem. Nenhum muda
o saldo. Ao fechar, cada linha guarda o que se pediu e o que foi de verdade, e o que faltou
pode continuar esperando num documento novo, ligado ao primeiro.
"""
import uuid
from decimal import Decimal

from django.db import transaction

from . import motor
from . import validar as v
from .models import Documento, Linea, Producto
from .validar import Aviso, bonito

D = Documento
CERO = Decimal(0)


def _buscar(empresa, pk):
    doc = motor.buscar(empresa, pk)
    if doc.tipo not in (D.SALIDA, D.ENTRADA):
        raise Aviso("Este documento no se puede cambiar.", 409)
    if doc.estado == D.ANULADO:
        que = "registra una salida" if doc.tipo == D.SALIDA else "registra una entrada"
        raise Aviso(f"{motor.titulo(doc)}: lo anularon. Si igual se hizo, {que}.", 409, "anulado")
    return doc


def cambiar(usuario, pk, datos):
    """Muda um pendente. Depois de fechado não se edita: anula-se e faz-se outro."""
    with transaction.atomic():
        empresa = motor.turno(usuario)
        doc = _buscar(empresa, pk)
        if doc.estado != D.PENDIENTE:
            raise Aviso(f"{motor.titulo(doc)} ya está cerrada. Anúlala y haz otra.", 409)
        if "contacto" in datos:
            doc.contacto = motor.leer_contacto(empresa, datos)
            if doc.tipo == D.SALIDA and not doc.contacto:
                raise Aviso("Elige el cliente del pedido.", codigo="cliente")
        if "entrega" in datos:
            doc.entrega = v.dia(datos["entrega"], "la entrega") if datos["entrega"] else None
        if "externo" in datos:
            doc.externo = v.texto(datos["externo"], "el número de documento", 40)
        if "nota" in datos:
            doc.nota = v.texto(datos["nota"], "la nota", 300)
        doc.save()
        antes = {x.producto_id: x for x in doc.lineas.all()}
        tocados = set(antes)
        if "lineas" in datos:
            nuevas = motor.leer_lineas(empresa, usuario, doc, datos, antes)
            motor.si_no_alcanza(doc, nuevas, datos)
            doc.lineas.all().delete()
            for x in nuevas:
                x.documento = doc
            Linea.objects.bulk_create(nuevas)
            tocados |= {x.producto_id for x in nuevas}
        motor.tocar(empresa, tocados)
    return doc


def cerrar(usuario, pk, datos):
    """Entrega um pedido ou recebe uma compra. O que se manda é o que foi de verdade."""
    with transaction.atomic():
        empresa = motor.turno(usuario)
        doc = _buscar(empresa, pk)
        if doc.estado == D.CERRADO:
            return _ya_cerrado(doc, datos)
        sin_senal = datos.get("sin_senal") is True
        pedido, sale = {x.producto_id: x for x in doc.lineas.select_related("producto")}, doc.tipo == D.SALIDA
        partes = _leer(empresa, doc, pedido, datos)
        lineas, faltan = [], []
        for pid, base in pedido.items():
            suyas = partes.pop(pid, None) or [base]
            suyas[0].pedida = base.pedida
            hecho = sum((x.hecha + x.danada for x in suyas), CERO)
            if hecho < base.pedida:
                faltan.append((base, base.pedida - hecho))
            elif hecho > base.pedida and sale:
                _de_mas(doc, base, sin_senal)
            lineas += suyas
        for suyas in partes.values():  # chegou, ou saiu, algo que não estava pedido
            if sale:
                _de_mas(doc, suyas[0], sin_senal)
            lineas += suyas
        if not any(x.hecha or x.danada for x in lineas):
            raise Aviso("Todavía no hay nada preparado." if sale else "Todavía no marcaste nada de lo que llegó.")
        resto = datos.get("resto")
        if faltan and resto not in ("pendiente", "nada"):
            raise Aviso("Está incompleto. ¿Qué hacemos con lo que falta?", 409, "incompleto", faltan=[
                {"producto": x.producto_id, "nombre": x.producto.nombre, "faltan": n} for x, n in faltan])

        if "externo" in datos:
            doc.externo = v.texto(datos["externo"], "el número de documento", 40)
        if not sale:
            motor.factura_repetida(empresa, doc.contacto, doc.externo, datos)
        doc.fecha = motor.cuando(datos)
        doc.lineas.all().delete()
        for x in lineas:
            x.pk, x.documento = None, doc
        Linea.objects.bulk_create(lineas)
        motor.mover(empresa, usuario, doc, lineas, datos)
        if faltan and resto == "pendiente":
            _dejar_pendiente(empresa, usuario, doc, faltan)
    return doc


def _leer(empresa, doc, pedido, datos):
    """{produto: [linhas]}. Um produto pode vir em várias linhas, uma por lote."""
    crudas = v.lista(datos.get("lineas"), "productos")
    ids = [v.entero(x.get("producto"), "el producto") for x in crudas]
    productos = {p.pk: p for p in Producto.objects.filter(empresa=empresa, pk__in=ids)}
    partes, vistas = {}, set()
    for cruda, pid in zip(crudas, ids):
        p = productos.get(pid)
        if not p:
            raise Aviso("Ese producto no existe.", 404)
        total = v.numero(cruda.get("cantidad"), p.nombre)
        danada = v.numero(cruda.get("danada") or 0, p.nombre)
        if not total and not danada:
            continue
        motor.enteras(p, total)
        motor.enteras(p, danada)
        if danada > total:
            raise Aviso(f"{p.nombre}: no pueden venir más dañadas que las que llegaron.")
        base = pedido.get(pid)
        x = Linea(producto=p, hecha=total - danada, precio=base.precio if base else p.precio,
                  costo=base.costo if base else p.costo)
        if doc.tipo == D.ENTRADA:
            x.danada = danada
            x.costo = motor.leer_costo(p, cruda, x.costo)
            x.lote = v.texto(cruda.get("lote"), "el lote", 40)
            motor.leer_lote(p, x, cruda)
        elif danada:
            raise Aviso("Lo dañado se anota al recibir, no al entregar.")
        elif p.controla_lote:
            x.lote = v.texto(cruda.get("lote"), "el lote", 40)
        if (pid, x.lote) in vistas:
            raise Aviso(f"{p.nombre} está dos veces con el mismo lote. Déjalo en una sola línea.")
        vistas.add((pid, x.lote))
        partes.setdefault(pid, []).append(x)
    return partes


def _de_mas(doc, linea, sin_senal):
    """Sair mais do que se pediu é engano. Se já saiu, sem sinal, entra e fica para revisar."""
    if not sin_senal:
        if linea.pedida:
            raise Aviso(f"Se pidieron {bonito(linea.pedida)} de {linea.producto.nombre}. "
                        "Para entregar más, cambia el pedido.", 409)
        raise Aviso(f"{linea.producto.nombre} no está en este pedido.", 409)
    doc.revisar = True


def _ya_cerrado(doc, datos):
    """Reenvio do mesmo fechamento devolve o que já foi. Se é outra coisa, avisa."""
    guardado, enviado = {}, {}
    for x in doc.lineas.all():
        a, b = guardado.get(x.producto_id, (CERO, CERO))
        guardado[x.producto_id] = (a + x.hecha + x.danada, b + x.danada)
    for x in v.lista(datos.get("lineas"), "productos"):
        pid = v.entero(x.get("producto"), "el producto")
        a, b = enviado.get(pid, (CERO, CERO))
        enviado[pid] = (a + v.numero(x.get("cantidad"), "la cantidad"), b + v.numero(x.get("danada") or 0, "la cantidad"))
    vivo = lambda d: {k: a for k, (a, _) in d.items() if a}  # noqa: E731
    if vivo(guardado) == vivo(enviado):
        return doc
    raise Aviso(f"{motor.titulo(doc)} ya la cerró {doc.cerrado_por.nombre}, con otras cantidades.",
                409, "ya_guardado", documento=doc.pk)


def _dejar_pendiente(empresa, usuario, doc, faltan):
    nuevo = D.objects.create(
        empresa=empresa, uid=uuid.uuid4(), numero=motor.numero_siguiente(empresa, doc.tipo), tipo=doc.tipo,
        motivo=doc.motivo, estado=D.PENDIENTE, bodega_id=doc.bodega_id, contacto_id=doc.contacto_id,
        origen=doc, fecha=doc.fecha, entrega=doc.entrega, nota=doc.nota, creado_por=usuario,
    )
    Linea.objects.bulk_create(
        Linea(documento=nuevo, producto_id=x.producto_id, pedida=n, precio=x.precio, costo=x.costo)
        for x, n in faltan)
