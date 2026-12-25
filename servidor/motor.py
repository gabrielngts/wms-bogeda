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
from datetime import date, datetime, timedelta
from decimal import Decimal

from django.db import transaction
from django.db.models import Max, Sum
from django.utils import timezone

from . import validar as v
from .models import (
    Bodega, Contacto, Documento, Empresa, Linea, Movimiento, Producto, Saldo, Usuario,
)
from .validar import Aviso, bonito

D = Documento
MOTIVOS = {
    D.ENTRADA: ("COMPRA", "SALDO_INICIAL"),
    D.SALIDA: ("VENTA", "CONSUMO", "MERMA", "DEV_PROVEEDOR"),
    D.TRASLADO: ("TRASLADO",),
    D.AJUSTE: ("ROTO", "PERDIDA", "ERROR", "OTRO"),
}
# O que pode ficar esperando: pedido de cliente e compra por chegar.
ESPERAN = ("VENTA", "COMPRA")
CERO = Decimal(0)


# ---------------------------------------------------------------- registrar


def registrar(usuario, datos):
    """Cria um documento e já o fecha, a não ser que `pendiente` peça para esperar. Devolve (documento, é_novo)."""
    uid = v.clave_unica(datos.get("uid"))
    with transaction.atomic():
        empresa = turno(usuario)
        previo = _ya_guardado(empresa, uid, datos)
        if previo:
            return previo, False
        doc, lineas = _leer(empresa, usuario, uid, datos)
        if doc.estado == D.PENDIENTE:
            si_no_alcanza(doc, lineas, datos)
            tocar(empresa, {x.producto_id for x in lineas})
        else:
            mover(empresa, usuario, doc, lineas, datos)
    return doc, True


def mover(empresa, usuario, doc, lineas, datos):
    """Aplica o documento ao saldo e fecha. Daqui não se volta: só anulando."""
    sin_senal = datos.get("sin_senal") is True
    libro = Libro(doc, usuario, {x.producto_id for x in lineas})
    if doc.tipo == D.ENTRADA:
        _entrada(libro, lineas, datos)
    elif doc.tipo == D.AJUSTE:
        _ajuste(libro, lineas)
    else:
        _salida(empresa, libro, lineas, sin_senal)
    if sin_senal and (_llego_tarde(libro) or any(not x.producto.activo for x in lineas)):
        doc.revisar = True
    libro.cerrar(empresa)


def turno(usuario):
    """Trava a linha da empresa. Quem escreve produto ou saldo passa por aqui, um de cada vez."""
    return Empresa.objects.select_for_update(no_key=True).get(pk=usuario.empresa_id)


def tocar(empresa, ids):
    """Marca os produtos que mudaram. Só vale com a empresa travada: assim a versão nunca pula."""
    empresa.version += 1
    empresa.save(update_fields=["version"])
    Producto.objects.filter(pk__in=set(ids)).update(version=empresa.version)


def _llego_tarde(libro):
    """Foi feito antes de uma contagem que já fechou: a contagem não sabia dele."""
    return Linea.objects.filter(
        documento__tipo=D.CONTEO, documento__estado=D.CERRADO,
        documento__bodega_id__in={m.bodega_id for m in libro.movimientos},
        documento__cerrado__lt=timezone.now(), contado_en__gt=libro.doc.fecha,
        producto_id__in=[m.producto_id for m in libro.movimientos],
    ).exists()


def confirmado(datos, que):
    """A pessoa já viu esse aviso e disse que sim. `true` vale para todos."""
    c = datos.get("confirmar")
    return c is True or (isinstance(c, list) and que in c)


def titulo(doc):
    """O nome que a pessoa vê: um pedido só vira salida quando sai."""
    if doc.cerrado is None and doc.tipo in (D.SALIDA, D.ENTRADA):
        return f"{'Pedido' if doc.tipo == D.SALIDA else 'Compra'} {doc.numero}"
    return f"{doc.tipo.capitalize()} {doc.numero}"


def _ya_guardado(empresa, uid, datos):
    """Mesmo uid: devolve o que já foi gravado.

    Se a lista mudou depois do primeiro envio, avisa. Devolver o documento antigo
    como se estivesse tudo certo faria a mudança sumir sem ninguém notar.
    """
    doc = D.objects.filter(empresa=empresa, uid=uid).first()
    if not doc:
        return None
    guardado, pedido, igual = {}, {}, True
    lineas, espera = {}, datos.get("pendiente") is True
    for x in doc.lineas.all():
        n = x.pedida if espera else x.hecha + x.danada
        guardado[x.producto_id] = guardado.get(x.producto_id, CERO) + n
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
    if doc.destino_id:
        igual &= (datos.get("bodega"), datos.get("destino")) == (doc.bodega_id, doc.destino_id)
    if igual and guardado == pedido:
        return doc
    raise Aviso(
        f"Esto ya quedó guardado como {titulo(doc)}, sin tus últimos cambios.",
        409, "ya_guardado", documento=doc.pk,
    )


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
    espera = datos.get("pendiente") is True
    if espera and motivo not in ESPERAN:
        raise Aviso("Solo una venta o una compra puede quedar pendiente.")

    bodega, destino = _bodega(empresa, datos.get("bodega")), None
    if tipo == D.TRASLADO:
        destino = _bodega(empresa, datos.get("destino"))
        if destino == bodega:
            raise Aviso("Elige dos bodegas distintas.")
    if bodega.tipo == Bodega.DANADOS and motivo in ("VENTA", "CONSUMO", "COMPRA", "SALDO_INICIAL"):
        raise Aviso(f"La bodega {bodega.nombre} no se usa para esto.")

    contacto = leer_contacto(empresa, datos)
    if espera and tipo == D.SALIDA and not contacto:
        raise Aviso("Elige el cliente del pedido.", codigo="cliente")

    nota = v.texto(datos.get("nota"), "la nota", 300)
    if motivo == "OTRO" and not nota:
        raise Aviso("Escribe el motivo del ajuste.", codigo="motivo")
    externo = v.texto(datos.get("externo"), "el número de documento", 40)
    if motivo == "COMPRA" and not espera:
        factura_repetida(empresa, contacto, externo, datos)

    doc = D(
        empresa=empresa, uid=uid, numero=numero_siguiente(empresa, tipo), tipo=tipo, motivo=motivo,
        bodega=bodega, destino=destino, contacto=contacto, externo=externo, nota=nota, creado_por=usuario,
        fecha=cuando(datos), estado=D.PENDIENTE if espera else D.BORRADOR,
        entrega=v.dia(datos["entrega"], "la entrega") if espera and datos.get("entrega") else None,
    )
    lineas = leer_lineas(empresa, usuario, doc, datos)
    doc.save()
    for linea in lineas:
        linea.documento = doc
    Linea.objects.bulk_create(lineas)
    return doc, lineas


def _bodega(empresa, pk):
    b = Bodega.objects.filter(empresa=empresa, activa=True, pk=v.entero(pk, "la bodega")).first()
    if not b:
        raise Aviso("Esa bodega no existe.", 404)
    return b


def leer_contacto(empresa, datos):
    if not datos.get("contacto"):
        return None
    c = Contacto.objects.filter(
        empresa=empresa, activo=True, pk=v.entero(datos["contacto"], "el contacto")).first()
    if not c:
        raise Aviso("Ese contacto no existe.", 404)
    return c


def cuando(datos):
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


def factura_repetida(empresa, contacto, externo, datos):
    if not (contacto and externo) or confirmado(datos, "repetida"):
        return
    otra = D.objects.filter(
        empresa=empresa, contacto=contacto, externo=externo, motivo="COMPRA", estado=D.CERRADO
    ).first()
    if otra:
        dia = timezone.localtime(otra.fecha).strftime("%d-%m")
        raise Aviso(
            f"Ya registraste la factura {externo} de {contacto.nombre} el {dia}. ¿Es otra?",
            409, "repetida",
        )


def leer_lineas(empresa, usuario, doc, datos, antes=None):
    """`antes`: as linhas que o pendente já tinha, por produto. O preço combinado não muda sozinho."""
    espera = doc.estado == D.PENDIENTE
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
        previa = (antes or {}).get(pid)
        linea = Linea(producto=p, lote="" if espera or not p.controla_lote else
                      v.texto(cruda.get("lote"), "el lote", 40))
        if doc.tipo == D.AJUSTE:
            linea.hecha = v.numero(cruda.get("hecha"), p.nombre)
            linea.sistema = v.numero(cruda.get("sistema"), p.nombre, minimo=-v.TOPE)
        else:
            setattr(linea, "pedida" if espera else "hecha", v.positivo(cruda.get("cantidad"), p.nombre))
        enteras(p, linea.hecha + linea.pedida)
        if doc.tipo == D.ENTRADA:
            linea.costo = leer_costo(p, cruda, previa.costo if previa else p.costo)
            if not espera:
                # O que já estava na prateleira pode não ter data anotada. O que se compra, sim.
                leer_lote(p, linea, cruda, obligatorio=doc.motivo != "SALDO_INICIAL")
        elif doc.tipo == D.AJUSTE:
            leer_lote(p, linea, cruda, obligatorio=False)
        elif doc.motivo == "VENTA":
            linea.precio = previa.precio if previa else p.precio
            if usuario.es_admin and cruda.get("precio") not in (None, ""):
                linea.precio = v.pesos(cruda["precio"], f"el precio de {p.nombre}")
        if (pid, linea.lote) in vistas:
            raise Aviso(f"{p.nombre} está dos veces. Déjalo en una sola línea.")
        vistas.add((pid, linea.lote))
        lineas.append(linea)
    return lineas


def enteras(p, n):
    if p.unidad == "UN" and n % 1:
        raise Aviso(f"{p.nombre} se cuenta en unidades enteras.")


def leer_costo(p, cruda, si_falta):
    if cruda.get("costo") in (None, ""):
        return si_falta
    return v.numero(cruda["costo"], f"el costo de {p.nombre}", paso=v.DIEZMIL)


def leer_lote(p, linea, cruda, obligatorio=True):
    """Lote e vencimento de um produto que os controla. Um lote tem um só vencimento em toda a empresa."""
    if not p.controla_lote:
        linea.lote = ""
        return
    if cruda.get("vencimiento"):
        linea.vencimiento = v.dia(cruda["vencimiento"], p.nombre)
        linea.lote = linea.lote or f"V{linea.vencimiento.isoformat()}"
    if not linea.lote:
        if obligatorio:
            raise Aviso(f"Falta el lote o el vencimiento de {p.nombre}.")
        return
    otro = Saldo.objects.filter(producto=p, lote=linea.lote).first()
    if otro and not linea.vencimiento:
        linea.vencimiento = otro.vencimiento
    if otro and otro.vencimiento != linea.vencimiento:
        fecha = f"el {otro.vencimiento:%d-%m-%Y}" if otro.vencimiento else "sin fecha"
        raise Aviso(f"El lote {linea.lote} de {p.nombre} ya existe con otro vencimiento: {fecha}.")


def si_no_alcanza(doc, lineas, datos):
    """Um pedido pode passar do que há, porque ainda pode chegar. Mas não sem alguém saber."""
    if doc.tipo != D.SALIDA or datos.get("sin_senal") is True or confirmado(datos, "no_alcanza"):
        return
    libro, reservas, faltas = Libro(doc, None, {x.producto_id for x in lineas}), _reservas(doc, lineas), []
    for linea in lineas:
        disponible = _lotes(libro, linea, reservas, False)[1]
        if linea.pedida > disponible:
            faltas.append(_texto_falta(doc, linea.producto, disponible, reservas))
    if faltas:
        raise Aviso("\n".join(faltas), 409, "no_alcanza")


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

    def cerrar(self, empresa):
        """Grava saldos, movimentos e custos, fecha o documento e avisa os aparelhos."""
        saldos = list(self.cambiados.values())
        Saldo.objects.bulk_create([s for s in saldos if s.pk is None])
        Saldo.objects.bulk_update([s for s in saldos if s.pk is not None], ["cantidad"], batch_size=500)
        Movimiento.objects.bulk_create(self.movimientos)
        Producto.objects.bulk_update(self.costos.values(), ["costo"], batch_size=500)
        cerrar_documento(self.doc, self.usuario)
        tocar(empresa, self.saldos)


def _promedio(total, costo, entra, costo_nuevo):
    if total <= 0:
        return costo_nuevo
    return ((total * costo + entra * costo_nuevo) / (total + entra)).quantize(v.DIEZMIL)


def _entrada(libro, lineas, datos=None):
    """O bom entra na bodega. O quebrado e o que chega vencido vão para «Dañados»."""
    doc = libro.doc
    if doc.motivo == "COMPRA":
        _apartar_vencidos(doc, lineas, datos)
    danados = _danados(doc.empresa_id) if any(x.danada for x in lineas) else None
    for linea in lineas:
        p = linea.producto
        for bodega_id, n in ((doc.bodega_id, linea.hecha), (danados, linea.danada)):
            if n:
                libro.costo(p, _promedio(libro.total(p.pk), p.costo, n, linea.costo))
                libro.mover(p, bodega_id, linea.lote, linea.vencimiento, n, linea.costo)


def _apartar_vencidos(doc, lineas, datos):
    dia = timezone.localdate(doc.fecha)
    vencidas = [x for x in lineas if x.hecha and x.vencimiento and x.vencimiento < dia]
    if vencidas and not (confirmado(datos, "vencido") or datos.get("sin_senal") is True):
        raise Aviso("\n".join(
            f"{x.producto.nombre}, lote {x.lote}, ya venció el {x.vencimiento:%d-%m-%Y}." for x in vencidas
        ), 409, "vencido")
    for x in vencidas:
        x.danada, x.hecha = x.danada + x.hecha, CERO
    Linea.objects.bulk_update(vencidas, ["hecha", "danada"])


def _danados(empresa_id):
    b = Bodega.objects.filter(empresa_id=empresa_id, tipo=Bodega.DANADOS, activa=True).first()
    return (b or Bodega.objects.create(empresa_id=empresa_id, nombre="Dañados", tipo=Bodega.DANADOS)).pk


def _salida(empresa, libro, lineas, sin_senal):
    """Salida e traslado: o que sai é o mesmo. No traslado, o mesmo lote e custo entram no destino."""
    doc, faltas = libro.doc, []
    reservas = _reservas(doc, lineas)
    negativo = empresa.vende_sin_stock and doc.tipo == D.SALIDA  # a empresa aceita vender sem ter

    def sacar(p, lote, vencimiento, n):
        libro.mover(p, doc.bodega_id, lote, vencimiento, -n, p.costo)
        if doc.destino_id:
            libro.mover(p, doc.destino_id, lote, vencimiento, n, p.costo)

    # Primeiro as linhas com lote escolhido: a automática não pode gastar o lote que alguém pediu.
    for linea in sorted(lineas, key=lambda x: not x.lote):
        p = linea.producto
        lotes, disponible = _lotes(libro, linea, reservas, sin_senal)
        if linea.hecha > disponible and not (negativo or sin_senal):
            faltas.append(_texto_falta(doc, p, disponible, reservas))
            continue
        linea.costo = p.costo
        resta = linea.hecha
        for saldo in lotes:
            toma = min(saldo.cantidad, resta)
            if toma > 0:
                sacar(p, saldo.lote, saldo.vencimiento, toma)
                resta -= toma
                if sin_senal and not _sale_vencido(doc) and _vencio(saldo, doc):
                    doc.revisar = True
        if resta > 0:
            sacar(p, linea.lote, None, resta)
        if linea.hecha > disponible and not negativo:
            doc.revisar = True
    if faltas:
        raise Aviso("\n".join(faltas), 409, "sin_stock")
    Linea.objects.bulk_update(lineas, ["costo"], batch_size=500)


def _vencio(saldo, doc):
    return saldo.vencimiento is not None and saldo.vencimiento < timezone.localdate(doc.fecha)


def _sale_vencido(doc):
    """O que se joga fora, se devolve ao fornecedor ou vai para «Dañados» pode estar vencido ou reservado."""
    return (doc.motivo in ("MERMA", "DEV_PROVEEDOR") or doc.bodega.tipo == Bodega.DANADOS
            or bool(doc.destino_id and doc.destino.tipo == Bodega.DANADOS))


def _reservas(doc, lineas):
    """O que os pedidos anteriores a este documento já apartaram. Assim o mais antigo nunca fica travado."""
    if _sale_vencido(doc):
        return {}
    return dict(
        Linea.objects.filter(
            producto__in=[x.producto_id for x in lineas], documento__bodega_id=doc.bodega_id,
            documento__tipo=D.SALIDA, documento__estado=D.PENDIENTE, documento_id__lt=doc.pk,
        ).values_list("producto_id").annotate(n=Sum("pedida"))
    )


def _lotes(libro, linea, reservas, sin_senal):
    """Lotes que podem sair, o que vence primeiro na frente, e quanto há disponível."""
    doc = libro.doc
    lotes = sorted(
        (s for s in libro.saldos[linea.producto_id].values() if s.bodega_id == doc.bodega_id),
        key=lambda s: (s.vencimiento is None, s.vencimiento or date.max, s.lote),
    )
    if linea.lote:
        lotes = [s for s in lotes if s.lote == linea.lote]
    if not _sale_vencido(doc):
        vencidos = [s for s in lotes if _vencio(s, doc)]
        if linea.lote and vencidos:
            if not sin_senal:
                raise Aviso(f"El lote {linea.lote} venció el {vencidos[0].vencimiento:%d-%m}. "
                            "Regístralo como merma.")
        else:
            lotes = [s for s in lotes if s not in vencidos]
    disponible = sum((s.cantidad for s in lotes), CERO)
    disponible -= reservas.get(linea.producto_id, CERO)
    return lotes, disponible


def _texto_falta(doc, producto, disponible, reservas):
    if disponible > 0:
        t = f"Solo {'queda' if disponible == 1 else 'quedan'} {bonito(disponible)} de {producto.nombre}."
    else:
        t = f"No queda {producto.nombre} en {doc.bodega.nombre}."
    if reservas.get(producto.pk):
        t += f" Hay {bonito(reservas[producto.pk])} en pedidos anteriores."
    if doc.tipo == D.TRASLADO:
        return t
    otras = (
        Saldo.objects.filter(producto=producto, bodega__tipo=Bodega.NORMAL, bodega__activa=True)
        .exclude(bodega_id=doc.bodega_id)
        .values("bodega__nombre").annotate(n=Sum("cantidad")).filter(n__gt=0)
    )
    for o in otras:
        t += f" Tienes {bonito(o['n'])} en {o['bodega__nombre']}."
    return t


def _ajuste(libro, lineas):
    for linea in lineas:
        p = linea.producto
        saldo = libro.saldo(p.pk, libro.doc.bodega_id, linea.lote)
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
        libro.mover(p, libro.doc.bodega_id, linea.lote, linea.vencimiento, linea.hecha - real, p.costo)
    Linea.objects.bulk_update(lineas, ["costo"], batch_size=500)


# ---------------------------------------------------------------- desfazer


def buscar(empresa, documento_id):
    doc = D.objects.filter(empresa=empresa, pk=documento_id).first()
    if not doc:
        raise Aviso("Ese documento no existe.", 404)
    return doc


def anular(usuario, documento_id):
    """Cria o documento inverso. O original continua visível, como ANULADO."""
    with transaction.atomic():
        empresa = turno(usuario)
        doc = buscar(empresa, documento_id)
        if doc.estado == D.ANULADO:
            return doc
        if doc.tipo == D.CONTEO:
            raise Aviso("Un conteo no se anula. Si quedó mal, anula su ajuste.")
        if doc.estado == D.PENDIENTE:
            return _cancelar(empresa, usuario, doc)
        if doc.estado != D.CERRADO or doc.motivo == "ANULACION":
            raise Aviso("Este documento no se puede anular.")
        hoy = timezone.localdate()
        if usuario.rol == Usuario.BODEGA and (
            doc.cerrado_por_id != usuario.pk or timezone.localdate(doc.cerrado) != hoy
        ):
            raise Aviso("Solo puedes anular lo que registraste hoy. Pídeselo al administrador.", 403)
        if doc.derivados.filter(motivo="DEVOLUCION", estado=D.CERRADO).exists():
            raise Aviso("Esta salida tiene una devolución. Anula primero la devolución.")

        movs = list(doc.movimientos.select_related("producto"))
        libro = Libro(None, usuario, {m.producto_id for m in movs})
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
            if doc.destino_id != m.bodega_id:  # num traslado, a mesma unidade tem dois movimentos
                suma.setdefault((m.producto_id, m.lote), [m, CERO])[1] += abs(m.cantidad)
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


def _cancelar(empresa, usuario, doc):
    """Pedido ou compra que não vai mais acontecer. Nada se moveu: só se solta a reserva."""
    if not usuario.es_admin and doc.creado_por_id != usuario.pk:
        raise Aviso("Solo puede anularlo quien lo creó o el administrador.", 403)
    doc.estado = D.ANULADO
    doc.save(update_fields=["estado"])
    tocar(empresa, set(doc.lineas.values_list("producto_id", flat=True)))
    return doc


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
    total = costo = CERO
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
        libro = Libro(doc, usuario, {x.producto_id for x in lineas})
        _entrada(libro, lineas)
        libro.cerrar(empresa)
    return doc, True


def _lineas_devueltas(origen, doc, producto_id, cantidad, ya):
    salidas = list(origen.movimientos.filter(producto_id=producto_id).select_related("producto"))
    if not salidas:
        raise Aviso("Ese producto no está en esa salida.")
    p = salidas[0].producto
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
