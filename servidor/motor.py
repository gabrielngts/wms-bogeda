"""Motor de estoque. É o único lugar que escreve saldo, movimento e custo médio.

Leis:
1. O saldo só muda quando um documento fecha.
2. Movimento não se edita. Erro se corrige com outro documento.
3. Fechar é tudo ou nada.
4. O mesmo uid enviado duas vezes não faz nada na segunda.

Cada operação começa travando a linha da empresa. Duas vendas da mesma empresa
passam uma de cada vez, e por isso não existe disputa de saldo nem de número.
"""
import uuid
from datetime import datetime, timedelta
from decimal import Decimal

from django.db import transaction
from django.db.models import Max, Sum
from django.utils import timezone

from . import validar as v
from .models import (
    Bodega, Contacto, Documento, Empresa, Linea, Movimiento, Producto, Registro, Saldo, Usuario,
)
from .validar import Aviso, bonito

D = Documento
MOTIVOS = {
    D.ENTRADA: ("COMPRA", "SALDO_INICIAL"),
    D.SALIDA: ("VENTA", "CONSUMO", "MERMA", "DEV_PROVEEDOR"),
    D.TRASLADO: ("TRASLADO",),
    D.AJUSTE: ("ROTO", "PERDIDA", "ERROR", "OTRO"),
}
CERO = Decimal(0)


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
        doc, lineas = _leer(empresa, usuario, uid, datos)
        if doc.estado == D.PENDIENTE:
            tocar(empresa, [x.producto_id for x in lineas])  # reservar também muda o disponível
            return doc, True
        sin_senal = datos.get("sin_senal") is True
        libro = _libro(doc, usuario, lineas)
        if doc.tipo == D.ENTRADA:
            _entrada(libro, lineas)
        elif doc.tipo == D.AJUSTE:
            _ajuste(libro, lineas)
        else:
            _salida(empresa, libro, lineas, sin_senal, _reservas(doc, lineas))
        if sin_senal and (_contado_despues(doc, lineas) or any(not x.producto.activo for x in lineas)
                          or (doc.contacto and not doc.contacto.activo)):
            doc.revisar = True
        libro.cerrar(empresa)
    return doc, True


def turno(usuario):
    """Trava a linha da empresa. Quem escreve produto ou saldo passa por aqui, um de cada vez."""
    return Empresa.objects.select_for_update(no_key=True).get(pk=usuario.empresa_id)


def tocar(empresa, ids):
    """Marca os produtos que mudaram. Só vale com a empresa travada: assim a versão nunca pula."""
    empresa.version += 1
    empresa.save(update_fields=["version"])
    Producto.objects.filter(pk__in=set(ids)).update(version=empresa.version)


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
    guardado, pedido, igual = {}, {}, True
    lineas, campo_n = {}, "pedida" if datos.get("pendiente") is True else "hecha"
    for x in doc.lineas.all():
        guardado[x.producto_id] = guardado.get(x.producto_id, CERO) + getattr(x, campo_n)
        lineas[x.producto_id] = x
    for x in v.lista(datos.get("lineas"), "productos"):
        pid = v.entero(x.get("producto"), "el producto")
        n = v.numero(x.get("cantidad", x.get("hecha")), "la cantidad")
        pedido[pid] = pedido.get(pid, CERO) + n
        for campo in ("costo", "precio"):
            if pid in lineas and x.get(campo) not in (None, "") and doc.motivo in ("COMPRA", "VENTA"):
                if campo == "precio" and doc.creado_por.rol != Usuario.ADMIN:
                    continue
                igual &= v.numero(x[campo], campo, paso=v.DIEZMIL) == getattr(lineas[pid], campo)
    for campo in ("tipo", "motivo"):
        igual &= datos.get(campo, getattr(doc, campo)) == getattr(doc, campo)
    for campo in ("bodega", "destino"):
        if datos.get(campo):
            igual &= v.entero(datos[campo], "la bodega") == getattr(doc, campo + "_id")
    con_algo = lambda d: {k: n for k, n in d.items() if n}  # noqa: E731
    if igual and con_algo(guardado) == con_algo(pedido):
        return doc
    raise _otra_version(doc)


def _otra_version(doc):
    return Aviso(f"Esto ya quedó guardado como {nombre(doc)}, sin tus últimos cambios.",
                 409, "ya_guardado", documento=doc.pk)


def nombre(doc):
    """Enquanto não fecha, a saída é um pedido e a entrada é uma compra."""
    tipo = doc.tipo.capitalize()
    if doc.cerrado is None:
        tipo = {D.SALIDA: "Pedido", D.ENTRADA: "Compra"}.get(doc.tipo, tipo)
    return f"{tipo} {doc.numero}"


def numero_siguiente(empresa, tipo):
    ultimo = D.objects.filter(empresa=empresa, tipo=tipo).aggregate(n=Max("numero"))["n"]
    return (ultimo or 0) + 1


def cerrar_documento(doc, usuario):
    doc.estado, doc.cerrado_por, doc.cerrado = D.CERRADO, usuario, timezone.now()
    doc.save()


def _leer(empresa, usuario, uid, datos):
    tipo = v.opcion(datos.get("tipo"), MOTIVOS, "Tipo de movimiento desconocido.")
    if tipo == D.AJUSTE and not (usuario.es_admin or empresa.bodega_ajusta):
        raise Aviso("Solo el administrador puede ajustar.", 403)
    motivo = v.opcion(datos.get("motivo"), MOTIVOS[tipo], "Falta el motivo.", codigo="motivo")

    bodega = Bodega.objects.filter(
        empresa=empresa, activa=True, pk=v.entero(datos.get("bodega"), "la bodega")
    ).first()
    if not bodega:
        raise Aviso("Esa bodega no existe.", 404)
    if bodega.tipo == Bodega.DANADOS and motivo in ("VENTA", "CONSUMO", "COMPRA", "SALDO_INICIAL"):
        raise Aviso(f"La bodega {bodega.nombre} no se usa para esto.")

    destino = None
    if tipo == D.TRASLADO:
        destino = Bodega.objects.filter(
            empresa=empresa, activa=True, pk=v.entero(datos.get("destino"), "la bodega de destino")
        ).first()
        if not destino:
            raise Aviso("Esa bodega no existe.", 404)
        if destino.pk == bodega.pk:
            raise Aviso("Elige dos bodegas distintas.", codigo="misma_bodega")

    contacto = None
    if datos.get("contacto"):
        contacto = Contacto.objects.filter(empresa=empresa, pk=v.entero(datos["contacto"], "el contacto")).first()
        # Sem sinal, ninguém sabia que o contato tinha sido desativado. O que aconteceu se registra.
        if not contacto or not (contacto.activo or datos.get("sin_senal") is True):
            raise Aviso("Ese contacto no existe.", 404)

    nota = v.texto(datos.get("nota"), "la nota", 300)
    if motivo == "OTRO" and not nota:
        raise Aviso("Escribe el motivo del ajuste.", codigo="motivo")
    externo = v.texto(datos.get("externo"), "el número de documento", 40)
    pendiente = datos.get("pendiente") is True
    if pendiente:
        if not empresa.usa_pedidos or motivo not in ("VENTA", "COMPRA"):
            raise Aviso("Esto no se puede dejar pendiente. Revisa las opciones de la empresa.")
        if motivo == "VENTA" and not contacto:
            raise Aviso("Elige el cliente del pedido.", codigo="cliente")
    if motivo == "COMPRA" and externo and contacto and datos.get("confirmar") is not True:
        _factura_repetida(empresa, contacto, externo)

    doc = D(
        empresa=empresa, uid=uid, numero=numero_siguiente(empresa, tipo), tipo=tipo, motivo=motivo,
        bodega=bodega, destino=destino, contacto=contacto, externo=externo, nota=nota, creado_por=usuario,
        fecha=_cuando(datos), estado=D.PENDIENTE if pendiente else D.BORRADOR,
        entrega=v.dia(datos["entrega"], "la entrega") if pendiente and datos.get("entrega") else None,
    )
    lineas = _leer_lineas(empresa, usuario, doc, datos)
    doc.save()
    for linea in lineas:
        linea.documento = doc
    Linea.objects.bulk_create(lineas)
    return doc, lineas


def _cuando(datos):
    """Só o que foi feito sem sinal traz data própria."""
    return hora_del_aparato(datos.get("fecha")) if datos.get("sin_senal") is True else timezone.now()


def hora_del_aparato(valor):
    """Hora anotada pelo celular. Futura, velha demais ou ilegível vira a de agora."""
    ahora = timezone.now()
    try:
        fecha = datetime.fromisoformat(valor)
    except (TypeError, ValueError):
        return ahora
    if timezone.is_naive(fecha) or not ahora - timedelta(days=30) <= fecha <= ahora:
        return ahora
    return fecha


def _factura_repetida(empresa, contacto, externo):
    otra = D.objects.filter(
        empresa=empresa, contacto=contacto, externo=externo, motivo="COMPRA", estado=D.CERRADO
    ).first()
    if otra:
        dia = timezone.localtime(otra.fecha).strftime("%d-%m")
        raise Aviso(
            f"Ya registraste la factura {externo} de {contacto.nombre} el {dia}. ¿Es otra?",
            409, "repetida",
        )


def _leer_lineas(empresa, usuario, doc, datos):
    crudas = v.lista(datos.get("lineas"), "productos")
    if not crudas:
        raise Aviso("Agrega al menos un producto.")
    ids = [v.entero(x.get("producto"), "el producto") for x in crudas]
    productos = {p.pk: p for p in Producto.objects.filter(empresa=empresa, pk__in=ids)}
    lineas, vistas = [], set()
    for cruda, pid in zip(crudas, ids):
        p = productos.get(pid)
        if not p:
            raise Aviso("Ese producto no existe.", 404)
        if not p.activo and doc.tipo != D.AJUSTE and datos.get("sin_senal") is not True:
            raise Aviso(f"{p.nombre} está desactivado.")
        linea = Linea(producto=p, lote=v.texto(cruda.get("lote"), "el lote", 40))
        if doc.tipo == D.AJUSTE:
            linea.hecha = v.numero(cruda.get("hecha"), p.nombre)
            linea.sistema = v.numero(cruda.get("sistema"), p.nombre, minimo=-v.TOPE)
        else:
            linea.hecha = v.positivo(cruda.get("cantidad"), p.nombre)
        if p.unidad == "UN" and linea.hecha % 1:
            raise Aviso(f"{p.nombre} se cuenta en unidades enteras.")
        if doc.tipo == D.ENTRADA:
            if cruda.get("costo") in (None, ""):
                linea.costo = p.costo
            else:
                linea.costo = v.numero(cruda["costo"], f"el costo de {p.nombre}", paso=v.DIEZMIL)
            if doc.estado != D.PENDIENTE:  # numa compra por chegar o lote ainda não se conhece
                _leer_lote(doc, linea, cruda, datos)
        elif doc.motivo == "VENTA":
            linea.precio = p.precio
            if usuario.es_admin and cruda.get("precio") not in (None, ""):
                linea.precio = v.pesos(cruda["precio"], f"el precio de {p.nombre}")
        if doc.estado == D.PENDIENTE:
            linea.pedida, linea.hecha, linea.lote = linea.hecha, CERO, ""
        if (pid, linea.lote) in vistas:
            raise Aviso(f"{p.nombre} está dos veces. Déjalo en una sola línea.")
        vistas.add((pid, linea.lote))
        lineas.append(linea)
    return lineas


def _leer_lote(doc, linea, cruda, datos):
    p = linea.producto
    if not p.controla_lote:
        linea.lote = ""
        return
    if cruda.get("vencimiento"):
        linea.vencimiento = v.dia(cruda["vencimiento"], p.nombre)
        linea.lote = linea.lote or f"V{linea.vencimiento.isoformat()}"
    if not linea.lote:
        raise Aviso(f"Falta el lote o el vencimiento de {p.nombre}.")
    otro = Saldo.objects.filter(producto=p, lote=linea.lote).first()
    if otro and otro.vencimiento != linea.vencimiento:
        raise Aviso(f"El lote {linea.lote} de {p.nombre} ya existe con otro vencimiento.")
    if linea.vencimiento and linea.vencimiento < timezone.localdate():
        # Já chegou vencido: não vai para a prateleira.
        if datos.get("vencido") is not True:
            if datos.get("sin_senal") is not True:
                raise Aviso(f"{p.nombre} venció el {linea.vencimiento:%d-%m-%Y}. Si entra, va a Dañados.",
                            409, "vencido")
            doc.revisar = True
        linea.danada = linea.hecha


# ---------------------------------------------------------------- o que muda o saldo


class Libro:
    """Os saldos dos produtos de um documento: lidos uma vez, gravados uma vez no fim.

    Só funciona com a empresa travada. Assim, 5 ou 500 linhas custam as mesmas consultas.
    """

    def __init__(self, doc, usuario, ids):
        self.doc, self.usuario, self.movimientos = doc, usuario, []
        self.saldos = {pid: {} for pid in ids}  # produto -> {(bodega, lote): saldo}
        for s in Saldo.objects.filter(producto__in=self.saldos):
            self.saldos[s.producto_id][s.bodega_id, s.lote] = s
        self.cambiados, self.costos = {}, {}

    def total(self, producto_id, bodega_id=None):
        return sum((s.cantidad for s in self.saldos[producto_id].values()
                    if bodega_id in (None, s.bodega_id)), CERO)

    def saldo(self, producto_id, bodega_id, lote=""):
        return self.saldos[producto_id].get((bodega_id, lote))

    def mover(self, producto, bodega_id, lote, vencimiento, cantidad, costo):
        """Soma `cantidad` (com sinal) ao saldo e anota o movimento. Devolve o saldo na bodega."""
        s = self.saldo(producto.pk, bodega_id, lote)
        if s is None:
            s = self.saldos[producto.pk][bodega_id, lote] = Saldo(
                empresa_id=self.doc.empresa_id, producto=producto, bodega_id=bodega_id, lote=lote,
                vencimiento=vencimiento, cantidad=CERO)
        s.cantidad += cantidad
        self.cambiados[producto.pk, bodega_id, lote] = s
        queda = self.total(producto.pk, bodega_id)
        self.movimientos.append(Movimiento(
            empresa_id=self.doc.empresa_id, documento=self.doc, producto=producto, bodega_id=bodega_id,
            lote=lote, vencimiento=s.vencimiento, cantidad=cantidad, costo=costo,
            saldo_despues=queda, usuario=self.usuario, fecha=self.doc.fecha,
        ))
        return queda

    def costo(self, producto, valor):
        producto.costo = valor
        self.costos[producto.pk] = producto

    def cerrar(self, empresa, tambien=()):
        """Grava saldos, movimentos e custos, fecha o documento e avisa os aparelhos."""
        saldos = list(self.cambiados.values())
        Saldo.objects.bulk_create([s for s in saldos if s.pk is None])
        Saldo.objects.bulk_update([s for s in saldos if s.pk is not None], ["cantidad"], batch_size=500)
        Movimiento.objects.bulk_create(self.movimientos)
        Producto.objects.bulk_update(self.costos.values(), ["costo"], batch_size=500)
        cerrar_documento(self.doc, self.usuario)
        tocar(empresa, {m.producto_id for m in self.movimientos} | set(tambien))


def _libro(doc, usuario, lineas):
    return Libro(doc, usuario, {x.producto_id for x in lineas})


def _promedio(total, costo, entra, costo_nuevo):
    # Custo zero é custo que ninguém informou, não mercadoria de graça: vale o primeiro que se souber.
    if total <= 0 or not costo:
        return costo_nuevo
    return ((total * costo + entra * costo_nuevo) / (total + entra)).quantize(v.DIEZMIL)


def _entrada(libro, lineas):
    """`hecha` é tudo que chegou. A parte `danada` vai para a bodega de danificados."""
    for linea in lineas:
        p = linea.producto
        libro.costo(p, _promedio(libro.total(p.pk), p.costo, linea.hecha, linea.costo))
        buenas = linea.hecha - linea.danada
        if buenas:
            libro.mover(p, libro.doc.bodega_id, linea.lote, linea.vencimiento, buenas, linea.costo)
        if linea.danada:
            libro.mover(p, _danados(libro.doc.empresa_id), linea.lote, linea.vencimiento, linea.danada, linea.costo)


def _danados(empresa_id):
    b = Bodega.objects.filter(empresa_id=empresa_id, tipo=Bodega.DANADOS).first()
    return (b or Bodega.objects.create(empresa_id=empresa_id, nombre="Dañados", tipo=Bodega.DANADOS)).pk


def _salida(empresa, libro, lineas, sin_senal, reservas):
    """Saída ou traslado. No traslado, cada lote que sai da origem entra igual no destino."""
    doc, faltas = libro.doc, []
    # O traslado não cria negativo nem com a opção ligada: mover o que não existe é erro (R25).
    sin_stock = empresa.vende_sin_stock and doc.tipo == D.SALIDA

    def sacar(p, lote, vencimiento, n):
        libro.mover(p, doc.bodega_id, lote, vencimiento, -n, p.costo)
        if doc.destino_id:
            libro.mover(p, doc.destino_id, lote, vencimiento, n, p.costo)

    for linea in lineas:
        p = linea.producto
        lotes, disponible = _lotes(libro, linea, reservas)
        if linea.hecha > disponible and not (sin_stock or sin_senal):
            faltas.append(_texto_falta(doc, p, disponible, reservas.get(p.pk, CERO)))
            continue
        linea.costo = p.costo
        resta = linea.hecha
        for saldo in lotes:
            toma = min(saldo.cantidad, resta)
            if toma > 0:
                sacar(p, saldo.lote, saldo.vencimiento, toma)
                resta -= toma
        if resta > 0:
            sacar(p, linea.lote, None, resta)
            if not sin_stock:
                doc.revisar = True
    if faltas:
        raise Aviso("\n".join(faltas), 409, "sin_stock")
    Linea.objects.bulk_update(lineas, ["costo"], batch_size=500)


def _todo_sale(doc):
    """Quebrado ou vencido sai igual, ainda que esteja reservado."""
    return doc.motivo in ("MERMA", "DEV_PROVEEDOR") or bool(
        doc.destino_id and doc.destino.tipo == Bodega.DANADOS)


def _reservas(doc, lineas):
    if _todo_sale(doc):
        return {}
    return dict(
        Linea.objects.filter(
            producto__in=[x.producto_id for x in lineas], documento__bodega_id=doc.bodega_id,
            documento__tipo=D.SALIDA, documento__estado=D.PENDIENTE,
        ).values_list("producto_id").annotate(n=Sum("pedida"))
    )


def _lotes(libro, linea, reservas):
    """Lotes que podem sair, o que vence primeiro na frente, e quanto há disponível."""
    hoy = timezone.localdate()
    lotes = sorted(
        (s for s in libro.saldos[linea.producto_id].values() if s.bodega_id == libro.doc.bodega_id),
        key=lambda s: (s.vencimiento is None, s.vencimiento or hoy, s.lote),
    )
    if not _todo_sale(libro.doc):
        vencidos = [s for s in lotes if s.vencimiento and s.vencimiento < hoy]
        for s in vencidos:
            if s.lote == linea.lote:
                raise Aviso(f"El lote {s.lote} venció el {s.vencimiento:%d-%m}. Regístralo como merma.")
        lotes = [s for s in lotes if s not in vencidos]
    disponible = sum((s.cantidad for s in lotes), CERO) - reservas.get(linea.producto_id, CERO)
    if linea.lote:
        lotes = [s for s in lotes if s.lote == linea.lote]
        disponible = min(disponible, sum((s.cantidad for s in lotes), CERO))
    return lotes, disponible


def _texto_falta(doc, producto, disponible, reservado=CERO):
    if reservado > 0:
        t = f"De {producto.nombre} quedan {bonito(max(disponible, CERO))} libres: {bonito(reservado)} están en pedidos."
    elif disponible > 0:
        t = f"Solo quedan {bonito(disponible)} de {producto.nombre}."
    else:
        t = f"No queda {producto.nombre} en {doc.bodega.nombre}."
    otras = (
        Saldo.objects.filter(producto=producto, bodega__tipo=Bodega.NORMAL, bodega__activa=True)
        .exclude(bodega_id__in=[doc.bodega_id, doc.destino_id or doc.bodega_id])
        .values("bodega__nombre").annotate(n=Sum("cantidad")).filter(n__gt=0)
    )
    for o in otras:
        t += f" Tienes {bonito(o['n'])} en {o['bodega__nombre']}."
    return t


def _ajuste(libro, lineas):
    for linea in lineas:
        p = linea.producto
        saldo = libro.saldo(p.pk, libro.doc.bodega_id, linea.lote)
        if linea.lote and not saldo:
            raise Aviso(f"El lote {linea.lote} de {p.nombre} no está aquí. Regístralo con una entrada.")
        real = saldo.cantidad if saldo else CERO
        if real != linea.sistema:
            raise Aviso(
                f"El stock de {p.nombre} cambió de {bonito(linea.sistema)} a {bonito(real)} "
                "mientras ajustabas. Revísalo y confirma de nuevo.",
                409, "cambio", sistema=real,
            )
        if linea.hecha == real:
            raise Aviso(f"{p.nombre} ya tiene {bonito(real)}. No hay nada que ajustar.")
        linea.costo = p.costo
        libro.mover(p, libro.doc.bodega_id, linea.lote, None, linea.hecha - real, p.costo)
    Linea.objects.bulk_update(lineas, ["costo"], batch_size=500)


# ---------------------------------------------------------------- entregar um pedido, receber uma compra


def entregar(usuario, documento_id, datos):
    """Fecha um pendente com o que aconteceu de verdade. O que faltou fica em outro, ou não fica."""
    with transaction.atomic():
        empresa = turno(usuario)
        doc = buscar(empresa, documento_id)
        if doc.tipo not in (D.SALIDA, D.ENTRADA):
            raise Aviso("Este documento no se entrega ni se recibe.")
        if doc.estado == D.ANULADO:
            raise Aviso(f"{nombre(doc)} se anuló.", 409, "anulado")
        entra, sin_senal = doc.tipo == D.ENTRADA, datos.get("sin_senal") is True
        era = list(doc.lineas.select_related("producto"))
        lineas = _leer_hechas(doc, era, datos)
        if doc.estado == D.CERRADO:
            suma = {}
            for x in era:
                suma[x.producto_id] = suma.get(x.producto_id, CERO) + x.hecha
            if {k: n for k, n in suma.items() if n} == _sumar(lineas):
                return doc  # reenvio
            raise _otra_version(doc)

        hechas = _sumar(lineas)
        faltan = [(x, x.pedida - hechas.get(x.producto_id, CERO)) for x in era]
        if not entra and any(n < 0 for _, n in faltan):
            x = next(x for x, n in faltan if n < 0)
            raise Aviso(f"El pedido es de {bonito(x.pedida)} de {x.producto.nombre}.")
        faltan = [(x, n) for x, n in faltan if n > 0]
        resto = datos.get("resto")
        if faltan and resto not in ("pendiente", "no"):
            raise Aviso("Falta decidir qué pasa con lo que falta.", 409, "faltan")

        if "externo" in datos:
            doc.externo = v.texto(datos["externo"], "el número de documento", 40)
        if entra and doc.externo and doc.contacto and datos.get("confirmar") is not True:
            _factura_repetida(empresa, doc.contacto, doc.externo)
        doc.fecha = _cuando(datos)  # quando a mercadoria se moveu, não quando se pediu
        _cambiar_lineas(doc, era, lineas)
        libro = _libro(doc, usuario, lineas)
        if entra:
            _entrada(libro, lineas)
        else:
            _salida(empresa, libro, lineas, sin_senal, {})  # a reserva é dele mesmo
        if sin_senal and _contado_despues(doc, lineas):
            doc.revisar = True
        libro.cerrar(empresa, [x.producto_id for x in era])
        if faltan and resto == "pendiente":
            _dejar_resto(doc, usuario, faltan)
    return doc


def _sumar(lineas):
    r = {}
    for x in lineas:
        r[x.producto_id] = r.get(x.producto_id, CERO) + x.hecha
    return r


def _leer_hechas(doc, era, datos):
    entra, pedidas = doc.tipo == D.ENTRADA, {x.producto_id: x for x in era}
    crudas = v.lista(datos.get("lineas"), "productos")
    ids = [v.entero(x.get("producto"), "el producto") for x in crudas]
    otros = {p.pk: p for p in Producto.objects.filter(empresa_id=doc.empresa_id, activo=True, pk__in=ids)}
    lineas, vistas = [], set()
    for cruda, pid in zip(crudas, ids):
        x = pedidas.get(pid)
        p = x.producto if x else otros.get(pid)
        if not p:
            raise Aviso("Ese producto no existe.", 404)
        if not x and not entra:
            raise Aviso(f"{p.nombre} no es de este pedido.")
        linea = Linea(documento=doc, producto=p, hecha=v.numero(cruda.get("hecha"), p.nombre),
                      danada=v.numero(cruda.get("danada") or 0, p.nombre) if entra else CERO,
                      costo=x.costo if x else p.costo, precio=x.precio if x else 0)
        if p.unidad == "UN" and (linea.hecha % 1 or linea.danada % 1):
            raise Aviso(f"{p.nombre} se cuenta en unidades enteras.")
        if linea.danada > linea.hecha:
            raise Aviso(f"{p.nombre}: hay más dañadas que las que llegaron.")
        if not linea.hecha:
            continue
        if entra and doc.estado == D.PENDIENTE:
            linea.lote = v.texto(cruda.get("lote"), "el lote", 40)
            _leer_lote(doc, linea, cruda, datos)
        if (pid, linea.lote) in vistas and doc.estado == D.PENDIENTE:
            raise Aviso(f"{p.nombre} está dos veces con el mismo lote.")
        vistas.add((pid, linea.lote))
        lineas.append(linea)
    if not lineas:
        raise Aviso("Escribe cuánto llegó." if entra else "Todavía no hay nada preparado.")
    return lineas


def _cambiar_lineas(doc, era, lineas):
    """Um produto pedido pode chegar em vários lotes. O que se pediu fica na primeira linha dele."""
    nuevas = []
    for x in era:
        suyas = [y for y in lineas if y.producto_id == x.producto_id]
        if not suyas:
            suyas = [Linea(documento=doc, producto=x.producto, costo=x.costo, precio=x.precio)]
        suyas[0].pedida = x.pedida
        nuevas += suyas
    pedidos = {x.producto_id for x in era}
    nuevas += [y for y in lineas if y.producto_id not in pedidos]
    doc.lineas.all().delete()
    Linea.objects.bulk_create(nuevas)


def _dejar_resto(doc, usuario, faltan):
    resto = D.objects.create(
        empresa_id=doc.empresa_id, uid=uuid.uuid5(doc.uid, "resto"), numero=numero_siguiente(doc.empresa, doc.tipo),
        tipo=doc.tipo, motivo=doc.motivo, estado=D.PENDIENTE, bodega_id=doc.bodega_id, contacto_id=doc.contacto_id,
        origen=doc, nota=doc.nota, fecha=timezone.now(), creado_por=usuario,
    )
    Linea.objects.bulk_create(
        Linea(documento=resto, producto=x.producto, pedida=n, costo=x.costo, precio=x.precio) for x, n in faltan)


# ---------------------------------------------------------------- desfazer


def buscar(empresa, documento_id):
    doc = D.objects.filter(empresa=empresa, pk=documento_id).first()
    if not doc:
        raise Aviso("Ese documento no existe.", 404)
    return doc


def anular(usuario, documento_id, confirmar=False):
    """Cria o documento inverso. O original continua visível, como ANULADO."""
    with transaction.atomic():
        empresa = turno(usuario)
        doc = buscar(empresa, documento_id)
        if doc.estado == D.ANULADO:
            return doc
        if doc.tipo == D.CONTEO:
            raise Aviso("Un conteo no se anula. Si quedó mal, anula su ajuste.")
        if doc.estado == D.PENDIENTE:
            if not usuario.es_admin and doc.creado_por_id != usuario.pk:
                raise Aviso("Solo puede anularlo quien lo creó o el administrador.", 403)
            doc.estado = D.ANULADO
            doc.save(update_fields=["estado"])
            tocar(empresa, doc.lineas.values_list("producto_id", flat=True))  # solta a reserva na hora
            return doc
        if doc.estado != D.CERRADO or doc.motivo == "ANULACION":
            raise Aviso("Este documento no se puede anular.")
        hoy = timezone.localdate()
        if usuario.rol == Usuario.BODEGA and (
            doc.creado_por_id != usuario.pk or timezone.localdate(doc.cerrado) != hoy
        ):
            raise Aviso("Solo puedes anular lo que registraste hoy. Pídeselo al administrador.", 403)
        if doc.derivados.filter(motivo="DEVOLUCION", estado=D.CERRADO).exists():
            raise Aviso("Esta salida tiene una devolución. Anula primero la devolución.")

        movs = list(doc.movimientos.select_related("producto", "bodega"))
        for m in movs:
            _a_la_vista(m.producto, m.bodega)
        contada = None if confirmar else _contado_despues(doc, movs)
        if contada:
            raise Aviso(
                f"{contada.producto.nombre} se contó después de esto, en el Conteo {contada.documento.numero}. "
                "Si fue un error de registro, el conteo ya lo corrigió y anularlo deja mal el stock. "
                "Anúlalo solo si la mercadería de verdad se movió de vuelta.", 409, "contado")
        libro = _libro(None, usuario, movs)
        if not empresa.vende_sin_stock:
            _comprobar_anulable(libro, movs)

        inverso = D.objects.create(
            empresa=empresa, uid=uuid.uuid4(), numero=numero_siguiente(empresa, D.AJUSTE),
            tipo=D.AJUSTE, motivo="ANULACION", bodega_id=doc.bodega_id, origen=doc,
            contacto_id=doc.contacto_id, fecha=timezone.now(), creado_por=usuario,
        )
        libro.doc, suma = inverso, {}
        for m in movs:
            libro.mover(m.producto, m.bodega_id, m.lote, m.vencimiento, -m.cantidad, m.costo)
            if doc.destino_id and m.cantidad < 0:
                continue  # no traslado, a mesma unidade sai e entra: conta uma vez
            clave = (m.producto_id, m.lote)
            suma.setdefault(clave, [m, CERO])[1] += abs(m.cantidad)
        Linea.objects.bulk_create(
            Linea(documento=inverso, producto_id=pid, lote=lote, vencimiento=m.vencimiento,
                  hecha=n, costo=m.costo)
            for (pid, lote), (m, n) in suma.items()
        )
        libro.cerrar(empresa)
        doc.estado, doc.revisar = D.ANULADO, False
        doc.save(update_fields=["estado", "revisar"])
        for producto in {m.producto_id: m.producto for m in movs}.values():
            producto.costo = _costo_desde_cero(producto)
            producto.save(update_fields=["costo"])
    return doc


def _a_la_vista(producto, bodega):
    """Estoque não volta para onde ninguém o vê."""
    if not producto.activo:
        raise Aviso(f"{producto.nombre} está desactivado. Actívalo primero.", 409)
    if not bodega.activa:
        raise Aviso(f"La bodega {bodega.nombre} está desactivada. Actívala primero.", 409)


def _comprobar_anulable(libro, movs):
    for m in movs:
        if m.cantidad <= 0:
            continue
        hay = libro.saldo(m.producto_id, m.bodega_id, m.lote).cantidad
        if hay < m.cantidad:
            salieron = min(m.cantidad - hay, m.cantidad)
            raise Aviso(
                f"No se puede anular: ya salieron {bonito(salieron)} de "
                f"estas {bonito(m.cantidad)} de {m.producto.nombre}.",
                409,
            )


def _costo_desde_cero(producto):
    """Refaz o custo médio com a história do produto, como se o anulado nunca tivesse existido."""
    ficha = Registro.objects.filter(objeto="producto", objeto_id=producto.pk, accion="costo").order_by("-id").first()
    total, costo = CERO, Decimal(ficha.despues["costo"]) if ficha else CERO  # o que veio no Excel, sem compra
    historia = (
        Movimiento.objects.filter(producto=producto)
        .exclude(documento__estado=D.ANULADO).exclude(documento__motivo="ANULACION")
        .order_by("id").values_list("documento__tipo", "cantidad", "costo")
    )
    for tipo, cantidad, costo_mov in historia.iterator():
        if tipo == D.ENTRADA:
            costo = _promedio(total, costo, cantidad, costo_mov)
        total += cantidad
    return costo


def devolver(usuario, documento_id, datos):
    """Devolução de cliente: nasce da saída original, com o custo e o lote dela."""
    uid = v.clave_unica(datos.get("uid"))
    with transaction.atomic():
        empresa = turno(usuario)
        previo = _ya_guardado(empresa, uid, datos)
        if previo:
            return previo, False
        origen = buscar(empresa, documento_id)
        if origen.tipo != D.SALIDA or origen.motivo not in ("VENTA", "CONSUMO"):
            raise Aviso("Solo se devuelve una venta o un consumo.")
        if origen.estado != D.CERRADO:
            raise Aviso("Esa salida está anulada.")
        pedidas = v.lista(datos.get("lineas"), "productos")
        if not pedidas:
            raise Aviso("Indica qué devolvieron.")
        doc = D.objects.create(
            empresa=empresa, uid=uid, numero=numero_siguiente(empresa, D.ENTRADA), tipo=D.ENTRADA,
            motivo="DEVOLUCION", bodega_id=origen.bodega_id, origen=origen,
            contacto_id=origen.contacto_id, fecha=timezone.now(), creado_por=usuario,
            nota=v.texto(datos.get("nota"), "la nota", 300),
        )
        lineas = []
        for cruda in pedidas:
            pid = v.entero(cruda.get("producto"), "el producto")
            lineas += _lineas_devueltas(origen, doc, pid, cruda.get("cantidad"), lineas)
        Linea.objects.bulk_create(lineas)
        libro = _libro(doc, usuario, lineas)
        _entrada(libro, lineas)
        libro.cerrar(empresa)
    return doc, True


def _lineas_devueltas(origen, doc, producto_id, cantidad, ya):
    salidas = list(origen.movimientos.filter(producto_id=producto_id).select_related("producto"))
    if not salidas:
        raise Aviso("Ese producto no está en esa salida.")
    p = salidas[0].producto
    _a_la_vista(p, origen.bodega)
    if any(x.producto_id == p.pk for x in ya):
        raise Aviso(f"{p.nombre} está dos veces.")
    resta = v.positivo(cantidad, p.nombre)
    if p.unidad == "UN" and resta % 1:
        raise Aviso(f"{p.nombre} se cuenta en unidades enteras.")
    por_lote = {}
    for m in salidas:
        por_lote.setdefault(m.lote, [m, CERO])[1] -= m.cantidad
    vueltas = Movimiento.objects.filter(
        documento__origen=origen, documento__motivo="DEVOLUCION", documento__estado=D.CERRADO,
        producto=p,
    )
    for m in vueltas:
        por_lote[m.lote][1] -= m.cantidad
    maximo = sum((n for _, n in por_lote.values()), CERO)
    if resta > maximo:
        raise Aviso(f"De esta salida solo se pueden devolver {bonito(maximo)} de {p.nombre}.", 409)
    precio = origen.lineas.filter(producto=p).first().precio
    nuevas = []
    for m, n in reversed(por_lote.values()):
        toma = min(n, resta)
        if toma > 0:
            nuevas.append(Linea(documento=doc, producto=p, lote=m.lote, vencimiento=m.vencimiento,
                                hecha=toma, costo=m.costo, precio=precio))
            resta -= toma
    return nuevas
