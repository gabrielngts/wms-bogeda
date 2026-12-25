"""As quatro operações de estoque: registrar, entregar, anular e devolver.

Cada uma trava a empresa, confere e grava tudo ou nada. O mesmo uid enviado duas vezes
não faz nada na segunda. Quem mexe no saldo é o Libro.
"""
import uuid

from django.db import transaction
from django.utils import timezone

from ..models import Documento, Linea, Movimiento
from ..nucleo import validar as v
from ..nucleo.base import mio, tocar, turno
from ..nucleo.idioma import t
from ..nucleo.validar import Aviso, bonito
from .lectura import cuando, factura_repetida, leer_documento, leer_hechas
from .libro import CERO, Libro, ajuste, costos_desde_cero, entrada, nuevo_documento, reservas, salida

D = Documento


def buscar(usuario, pk):
    return mio(usuario, D.objects, pk, "Ese documento")


# ---------------------------------------------------------------- registrar


def registrar(usuario, datos):
    """Cria e fecha um documento. Com `pendiente`, só cria: pedido ou compra por chegar.

    Devolve (documento, é_novo).
    """
    uid = v.clave_unica(datos.get("uid"))
    with transaction.atomic():
        empresa = turno(usuario)
        previo = _ya_guardado(empresa, uid, datos)
        if previo:
            return previo, False
        doc, lineas = leer_documento(empresa, usuario, uid, datos)
        if doc.estado == D.PENDIENTE:
            tocar(empresa, [x.producto_id for x in lineas])  # reservar também muda o disponível
            return doc, True
        sin_senal, libro = datos.get("sin_senal") is True, Libro(doc, usuario, lineas)
        if doc.tipo == D.ENTRADA:
            entrada(libro, lineas)
        elif doc.tipo == D.AJUSTE:
            ajuste(libro, lineas)
        else:
            salida(libro, lineas, empresa, sin_senal, reservas(doc, lineas))
        if sin_senal and (_contado_despues(doc, lineas) or not all(x.producto.activo for x in lineas)
                          or (doc.contacto and not doc.contacto.activo)):
            doc.revisar = True
        libro.cerrar(empresa)
    return doc, True


def _contado_despues(doc, lineas):
    """A primeira linha de uma contagem já fechada que contou estes produtos depois deste documento."""
    return Linea.objects.filter(
        documento__tipo=D.CONTEO, documento__estado=D.CERRADO,
        documento__bodega_id__in=[doc.bodega_id, doc.destino_id], contado_en__gt=doc.fecha,
        producto_id__in=[x.producto_id for x in lineas],
    ).select_related("producto", "documento").order_by("id").first()


def _ya_guardado(empresa, uid, datos):
    """Mesmo uid: devolve o que já foi gravado.

    Se a lista mudou depois do primeiro envio, avisa. Devolver o documento antigo
    como se estivesse tudo certo faria a mudança sumir sem ninguém notar.
    """
    doc = D.objects.filter(empresa=empresa, uid=uid).first()
    if not doc:
        return None
    lineas = list(doc.lineas.all())
    guardado = v.sumar((x.producto_id, x.pedida if datos.get("pendiente") is True else x.hecha) for x in lineas)
    pedido, igual = [], True
    for x in v.lista(datos.get("lineas"), "productos"):
        pid = v.entero(x.get("producto"), "el producto")
        pedido.append((pid, v.numero(x.get("cantidad", x.get("hecha")), "la cantidad")))
        # O mesmo produto pode vir em dois lotes, cada um com o seu custo.
        suyas = [y for y in lineas if y.producto_id == pid and x.get("lote") in (None, "", y.lote)]
        for campo in ("costo", "precio"):
            if suyas and x.get(campo) not in (None, "") and doc.motivo in ("COMPRA", "VENTA"):
                if campo == "costo" or doc.creado_por.es_admin:  # o preço de quem não é admin não vale
                    igual &= v.numero(x[campo], campo, paso=v.DIEZMIL) in {getattr(y, campo) for y in suyas}
    for campo in ("tipo", "motivo"):
        igual &= datos.get(campo, getattr(doc, campo)) == getattr(doc, campo)
    for campo in ("bodega", "destino"):
        if datos.get(campo):
            igual &= v.entero(datos[campo], "la bodega") == getattr(doc, campo + "_id")
    if igual and guardado == v.sumar(pedido):
        return doc
    raise _otra_version(doc)


def _nombre(doc):
    """Enquanto não fecha, a saída é um pedido e a entrada é uma compra."""
    tipos = {D.ENTRADA: t("Entrada"), D.SALIDA: t("Salida"), D.TRASLADO: t("Traslado"), D.AJUSTE: t("Ajuste"), D.CONTEO: t("Conteo")}
    tipo = {D.SALIDA: t("Pedido"), D.ENTRADA: t("Compra")}[doc.tipo] if doc.sin_cerrar else tipos[doc.tipo]
    return f"{tipo} {doc.numero}"


def _otra_version(doc):
    return Aviso(t("Esto ya quedó guardado como {nombre}, sin tus últimos cambios.", nombre=_nombre(doc)),
                 409, "ya_guardado", documento=doc.pk)


# ---------------------------------------------------------------- entregar um pedido, receber uma compra


def entregar(usuario, pk, datos):
    """Fecha um pendente com o que aconteceu de verdade. O que faltou fica em outro, ou não fica."""
    with transaction.atomic():
        empresa = turno(usuario)
        doc = buscar(usuario, pk)
        if doc.tipo not in (D.SALIDA, D.ENTRADA):
            raise Aviso("Este documento no se entrega ni se recibe.")
        if doc.estado == D.ANULADO:
            raise Aviso(t("{nombre} se anuló.", nombre=_nombre(doc)), 409, "anulado")
        entra, sin_senal = doc.tipo == D.ENTRADA, datos.get("sin_senal") is True
        era = list(doc.lineas.select_related("producto"))
        lineas = leer_hechas(doc, era, datos)
        hechas = v.sumar((x.producto_id, x.hecha) for x in lineas)
        if doc.estado == D.CERRADO:
            if v.sumar((x.producto_id, x.hecha) for x in era) == hechas:
                return doc  # reenvio
            raise _otra_version(doc)

        faltan = []
        for x in era:
            n = x.pedida - hechas.get(x.producto_id, CERO)
            if n < 0 and not entra:
                raise Aviso(t("El pedido es de {pedida} de {nombre}.", pedida=bonito(x.pedida), nombre=x.producto.nombre))
            if n > 0:
                faltan.append((x, n))
        resto = datos.get("resto")
        if faltan and resto not in ("pendiente", "no"):
            raise Aviso("Falta decidir qué pasa con lo que falta.", 409, "faltan")

        if "externo" in datos:
            doc.externo = v.texto(datos["externo"], "el número de documento", 40)
        if entra:
            factura_repetida(doc.contacto, doc.externo, datos)
        doc.fecha = cuando(datos)  # quando a mercadoria se moveu, não quando se pediu
        _cambiar_lineas(doc, era, lineas)
        libro = Libro(doc, usuario, lineas)
        if entra:
            entrada(libro, lineas)
        else:
            salida(libro, lineas, empresa, sin_senal, {})  # a reserva é dele mesmo
        if sin_senal and _contado_despues(doc, lineas):
            doc.revisar = True
        libro.cerrar(empresa, [x.producto_id for x in era])
        if faltan and resto == "pendiente":
            otro = nuevo_documento(usuario, doc.tipo, doc.motivo, uid=uuid.uuid5(doc.uid, "resto"), origen=doc,
                                   estado=D.PENDIENTE, bodega_id=doc.bodega_id, contacto_id=doc.contacto_id,
                                   entrega=doc.entrega, nota=doc.nota)
            Linea.objects.bulk_create(
                Linea(documento=otro, producto=x.producto, pedida=n, costo=x.costo, precio=x.precio) for x, n in faltan)
    return doc


def _cambiar_lineas(doc, era, lineas):
    """Um produto pedido pode chegar em vários lotes. O que se pediu fica na primeira linha dele."""
    suyas = {}
    for x in lineas:
        suyas.setdefault(x.producto_id, []).append(x)
    nuevas = []
    for x in era:
        van = suyas.pop(x.producto_id, None) or [
            Linea(documento=doc, producto=x.producto, costo=x.costo, precio=x.precio)]
        van[0].pedida = x.pedida
        nuevas += van
    doc.lineas.all().delete()
    Linea.objects.bulk_create(nuevas + [x for van in suyas.values() for x in van])  # no fim, o que veio sem pedir


# ---------------------------------------------------------------- anular


def se_anula(usuario, doc):
    """O bodeguero só desfaz o que é dele: o pendente que criou, ou o que fechou hoje."""
    if doc.tipo == D.CONTEO or doc.motivo == "ANULACION" or doc.estado not in (D.PENDIENTE, D.CERRADO):
        return False
    if usuario.es_admin:
        return True
    if doc.estado == D.PENDIENTE:
        return doc.creado_por_id == usuario.pk
    return doc.cerrado_por_id == usuario.pk and timezone.localdate(doc.cerrado) == timezone.localdate()


def anular(usuario, pk, confirmar=False):
    """Cria o documento inverso. O original continua visível, como ANULADO."""
    with transaction.atomic():
        empresa = turno(usuario)
        doc = buscar(usuario, pk)
        if doc.estado == D.ANULADO:
            return doc
        if doc.tipo == D.CONTEO:
            raise Aviso("Un conteo no se anula. Si quedó mal, anula su ajuste.")
        if doc.estado == D.BORRADOR or doc.motivo == "ANULACION":
            raise Aviso("Este documento no se puede anular.")
        pendiente = doc.estado == D.PENDIENTE
        if not se_anula(usuario, doc):
            raise Aviso("Solo puede anularlo quien lo creó o el administrador." if pendiente else
                        "Solo puedes anular lo que registraste hoy. Pídeselo al administrador.", 403)
        if not pendiente:
            _mover_al_reves(empresa, usuario, doc, confirmar)
        doc.estado, doc.revisar = D.ANULADO, False
        doc.save(update_fields=["estado", "revisar"])
        if pendiente:
            tocar(empresa, doc.lineas.values_list("producto_id", flat=True))  # solta a reserva na hora
        else:
            costos_desde_cero({m.producto_id: m.producto for m in doc.movimientos.select_related("producto")}.values())
    return doc


def _mover_al_reves(empresa, usuario, doc, confirmar):
    if doc.derivados.filter(motivo="DEVOLUCION", estado=D.CERRADO).exists():
        raise Aviso("Esta salida tiene una devolución. Anula primero la devolución.")
    movs = list(doc.movimientos.select_related("producto", "bodega"))
    for m in movs:
        _a_la_vista(m.producto, m.bodega)
    contada = None if confirmar else _contado_despues(doc, movs)
    if contada:
        raise Aviso(
            t("{nombre} se contó después de esto, en el Conteo {numero}. Si fue un error de registro, el conteo ya lo "
              "corrigió y anularlo deja mal el stock. Anúlalo solo si la mercadería de verdad se movió de vuelta.",
              nombre=contada.producto.nombre, numero=contada.documento.numero), 409, "contado")
    inverso = nuevo_documento(usuario, D.AJUSTE, "ANULACION", bodega_id=doc.bodega_id, origen=doc,
                              contacto_id=doc.contacto_id)
    libro, lineas = Libro(inverso, usuario, movs), {}
    for m in movs:
        hay = libro.saldo(m.producto_id, m.bodega_id, m.lote).cantidad
        if hay < m.cantidad and m.cantidad > 0 and not empresa.vende_sin_stock:
            raise Aviso(t("No se puede anular: ya salieron {n} de estas {total} de {nombre}.", nombre=m.producto.nombre,
                          n=bonito(min(m.cantidad - hay, m.cantidad)), total=bonito(m.cantidad)), 409)
    for m in movs:
        libro.mover(m.producto, m.bodega_id, m.lote, m.vencimiento, -m.cantidad, m.costo)
        if doc.destino_id and m.cantidad < 0:
            continue  # no traslado, a mesma unidade sai e entra: conta uma vez
        x = lineas.setdefault((m.producto_id, m.lote), Linea(
            documento=inverso, producto=m.producto, lote=m.lote, vencimiento=m.vencimiento, hecha=CERO, costo=m.costo))
        x.hecha += abs(m.cantidad)
    Linea.objects.bulk_create(lineas.values())
    libro.cerrar(empresa)


def _a_la_vista(producto, bodega):
    """Estoque não volta para onde ninguém o vê."""
    if not producto.activo:
        raise Aviso(t("{nombre} está desactivado. Actívalo primero.", nombre=producto.nombre), 409)
    if not bodega.activa:
        raise Aviso(t("La bodega {nombre} está desactivada. Actívala primero.", nombre=bodega.nombre), 409)


# ---------------------------------------------------------------- devolver


def devolver(usuario, pk, datos):
    """Devolução de cliente: nasce da saída original, com o custo e o lote dela."""
    uid = v.clave_unica(datos.get("uid"))
    with transaction.atomic():
        empresa = turno(usuario)
        previo = _ya_guardado(empresa, uid, datos)
        if previo:
            return previo, False
        origen = buscar(usuario, pk)
        if origen.tipo != D.SALIDA or origen.motivo not in ("VENTA", "CONSUMO"):
            raise Aviso("Solo se devuelve una venta o un consumo.")
        if origen.estado != D.CERRADO:
            raise Aviso("Esa salida está anulada.")
        doc = nuevo_documento(usuario, D.ENTRADA, "DEVOLUCION", uid=uid, bodega_id=origen.bodega_id, origen=origen,
                              contacto_id=origen.contacto_id, nota=v.texto(datos.get("nota"), "la nota", 300))
        lineas = Linea.objects.bulk_create(_lineas_devueltas(origen, doc, v.lista(datos.get("lineas"), "productos")))
        libro = Libro(doc, usuario, lineas)
        entrada(libro, lineas)
        libro.cerrar(empresa)
    return doc, True


def _lineas_devueltas(origen, doc, pedidas):
    if not pedidas:
        raise Aviso("Indica qué devolvieron.")
    quedan, precios = {}, dict(origen.lineas.values_list("producto_id", "precio"))
    for m in origen.movimientos.select_related("producto"):  # produto -> lote -> [movimento, quanto ainda pode voltar]
        quedan.setdefault(m.producto_id, {}).setdefault(m.lote, [m, CERO])[1] -= m.cantidad
    for m in Movimiento.objects.filter(documento__origen=origen, documento__motivo="DEVOLUCION",
                                       documento__estado=D.CERRADO):
        quedan[m.producto_id][m.lote][1] -= m.cantidad
    lineas, vistos = [], set()
    for cruda in pedidas:
        pid = v.entero(cruda.get("producto"), "el producto")
        if pid not in quedan:
            raise Aviso("Ese producto no está en esa salida.")
        lotes = list(quedan[pid].values())
        p = lotes[0][0].producto
        _a_la_vista(p, origen.bodega)
        if pid in vistos:
            raise Aviso(t("{nombre} está dos veces.", nombre=p.nombre))
        vistos.add(pid)
        resta, maximo = v.positivo(cruda.get("cantidad"), p.nombre), sum(n for _, n in lotes)
        v.enteras(p, resta)
        if resta > maximo:
            raise Aviso(t("De esta salida solo se pueden devolver {maximo} de {nombre}.", maximo=bonito(maximo), nombre=p.nombre), 409)
        for m, n in reversed(lotes):
            toma = min(n, resta)
            if toma > 0:
                lineas.append(Linea(documento=doc, producto=p, lote=m.lote, vencimiento=m.vencimiento,
                                    hecha=toma, costo=m.costo, precio=precios[pid]))
                resta -= toma
    return lineas
