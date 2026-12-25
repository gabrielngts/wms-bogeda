"""Contagem de estoque.

A diferença é calculada na hora em que cada produto foi contado, não na hora de fechar.
Por isso dá para vender durante a contagem. E é recalculada até o último momento, porque
uma venda feita sem sinal antes da contagem pode chegar depois dela.
"""
import uuid
from decimal import Decimal

from django.db import transaction
from django.utils import timezone

from . import listas, motor
from . import validar as v
from .models import Bodega, Documento, Linea, Producto
from .validar import Aviso

D = Documento
ALCANCES = ("TODO", "CATEGORIA", "PASILLO")
CERO = Decimal(0)


def contado(linea):
    """A segunda contagem vale mais que a primeira."""
    return linea.hecha if linea.segunda is None else linea.segunda


def puede_cerrar(usuario):
    return usuario.es_admin or (usuario.rol == usuario.BODEGA and usuario.empresa.bodega_ajusta)


def abrir(usuario, datos):
    uid = v.clave_unica(datos.get("uid"))
    alcance = v.opcion(datos.get("alcance") or "TODO", ALCANCES, "Elige qué vas a contar.")
    valor = v.texto(datos.get("valor"), "qué vas a contar", 60, obligatorio=alcance != "TODO")
    with transaction.atomic():
        empresa = motor.turno(usuario)
        previo = D.objects.filter(empresa=empresa, uid=uid, tipo=D.CONTEO).first()
        if previo:
            return previo
        bodega = Bodega.objects.filter(
            empresa=empresa, activa=True, tipo=Bodega.NORMAL, pk=v.entero(datos.get("bodega"), "la bodega")
        ).first()
        if not bodega:
            raise Aviso("Esa bodega no existe.", 404)
        abierto = D.objects.filter(bodega=bodega, tipo=D.CONTEO, estado=D.PENDIENTE).first()
        if abierto:
            quien = "Ya estás" if abierto.creado_por_id == usuario.pk else f"{abierto.creado_por.nombre} ya está"
            raise Aviso(f"{quien} contando {bodega.nombre}.", 409, "conteo_abierto", conteo=abierto.pk)
        return D.objects.create(
            empresa=empresa, uid=uid, numero=motor.numero_siguiente(empresa, D.CONTEO), tipo=D.CONTEO,
            motivo=alcance, nota=valor if alcance != "TODO" else "", estado=D.PENDIENTE, bodega=bodega,
            fecha=motor.hora_del_aparato(datos.get("fecha")), creado_por=usuario,
        )


def buscar(usuario, pk, abierto=True):
    doc = D.objects.filter(empresa_id=usuario.empresa_id, tipo=D.CONTEO, pk=pk).first()
    if not doc:
        raise Aviso("Ese conteo no existe.", 404)
    if abierto and doc.estado != D.PENDIENTE:
        raise Aviso("Este conteo ya se cerró.", 409, "conteo_cerrado")
    return doc


def contar(usuario, pk, datos):
    """Grava o que foi contado. Cada linha responde sozinha: um erro não segura as outras."""
    crudas = v.lista(datos.get("lineas"), "productos")
    with transaction.atomic():
        motor.turno(usuario)
        doc = buscar(usuario, pk)
        lineas = {x.producto_id: x for x in doc.lineas.select_related("contado_por")}
        viejas = {x.producto_id for x, _, _, otra in diferencias(doc.empresa, doc) if otra == "cambio"} \
            if any(x.get("segunda") is True for x in crudas) else set()
        respuesta = []
        for cruda in crudas:
            r = {"producto": cruda.get("producto") if isinstance(cruda.get("producto"), int) else None}
            try:
                r.update(_contar_uno(usuario, doc, lineas, cruda, viejas))
            except Aviso as a:
                r.update(estado="error", texto=a.texto)
            respuesta.append(r)
    return respuesta


def _contar_uno(usuario, doc, lineas, cruda, viejas):
    p = Producto.objects.filter(
        empresa_id=doc.empresa_id, pk=v.entero(cruda.get("producto"), "el producto")
    ).first()
    if not p:
        raise Aviso("Ese producto no existe.")
    if not p.activo:
        raise Aviso(f"{p.nombre} está desactivado.")
    if cruda.get("quitar") is True:  # leu o produto errado: sai da contagem, não vira zero
        if p.pk in lineas:
            lineas.pop(p.pk).delete()
        return {"estado": "ok", "cantidad": None}
    n = v.numero(cruda.get("cantidad"), p.nombre)
    if p.unidad == "UN" and n % 1:
        raise Aviso(f"{p.nombre} se cuenta en unidades enteras.")
    hora = motor.hora_del_aparato(cruda.get("contado_en"))
    x = lineas.get(p.pk)
    if x is None:
        lineas[p.pk] = Linea.objects.create(
            documento=doc, producto=p, hecha=n, contado_en=hora, contado_por=usuario)
        return {"estado": "ok", "cantidad": n}

    repite = cruda.get("segunda") is True or x.segunda is not None
    if contado(x) == n and x.contado_en == hora:
        return {"estado": "ok", "cantidad": n}  # reenvio
    # `previa` é o que o aparelho sabia. Se não bate, outra pessoa contou no meio: quem decide é gente.
    # Na segunda contagem isso só importa se alguém já fez a segunda antes.
    if (not repite or x.segunda is not None) and p.pk not in viejas:
        previa = None if cruda.get("previa") is None else v.numero(cruda["previa"], p.nombre)
        if previa != contado(x):
            return {"estado": "ya_contado", "cantidad": contado(x), "quien": x.contado_por.nombre}
    if repite:
        x.segunda = n
    else:
        x.hecha = n
    x.contado_en, x.contado_por = hora, usuario
    x.save(update_fields=["segunda", "hecha", "contado_en", "contado_por"])
    return {"estado": "ok", "cantidad": n}


def diferencias(empresa, doc):
    """Cada linha com o saldo que o sistema tinha na hora em que ela foi contada.

    O último valor diz por que é preciso contar de novo: «tolerancia» ou «cambio». Quem ajusta ou anula
    depois da contagem corrige o passado, e o número contado já não serve para comparar.
    """
    sistema, r = listas.sistema_en_conteo(doc), []
    for x in doc.lineas.select_related("producto", "contado_por"):
        habia, corregido = sistema[x.pk]
        dif = contado(x) - habia
        pasa = x.segunda is None and abs(dif) > empresa.tolerancia_conteo
        r.append((x, habia, dif, "cambio" if corregido else "tolerancia" if pasa else ""))
    return r


def cerrar(usuario, pk, datos):
    if not puede_cerrar(usuario):
        raise Aviso("Solo el administrador puede cerrar el conteo.", 403)
    with transaction.atomic():
        empresa = motor.turno(usuario)
        doc = buscar(usuario, pk, abierto=False)
        if doc.estado == D.CERRADO:
            return doc
        if doc.estado != D.PENDIENTE:
            raise Aviso("Este conteo se descartó.", 409)
        filas = diferencias(empresa, doc)
        faltan = listas.no_contados(doc)
        if not filas:
            raise Aviso("Todavía no hay nada contado.")
        sin_resolver = [x.producto.nombre for x, _, _, recontar in filas if recontar]
        if sin_resolver:
            raise Aviso("Falta contar de nuevo: " + ", ".join(sin_resolver[:5]) + ".", 409, "recontar")
        _mismo_que_se_vio(datos.get("diferencias"), filas)
        if faltan:
            que = v.opcion(datos.get("no_contados"), ("dejar", "cero"),
                           f"Hay {len(faltan)} productos sin contar. ¿Los dejas como están o en cero?",
                           estado=409, codigo="no_contados")
            if que == "cero":
                filas += _en_cero(usuario, doc, faltan)
        for x, sistema, _, _ in filas:
            x.sistema = sistema
        Linea.objects.bulk_update([f[0] for f in filas], ["sistema"])
        _ajustar(empresa, usuario, doc, [(x, dif) for x, _, dif, _ in filas if dif])
        motor.cerrar_documento(doc, usuario)
    return doc


def _mismo_que_se_vio(vistas, filas):
    """Fecha com os números que a pessoa viu na tela, ou não fecha."""
    if not isinstance(vistas, dict):
        raise Aviso("Revisa las diferencias antes de cerrar.")
    ahora = {str(x.producto_id): dif for x, _, dif, _ in filas}
    antes = {k: v.numero(n, "la diferencia", minimo=-v.TOPE * 2) for k, n in vistas.items()}
    if ahora != antes:
        raise Aviso("El conteo cambió mientras lo revisabas. Míralo de nuevo.", 409, "cambio")


def _en_cero(usuario, doc, faltan):
    ahora = timezone.now()
    productos = Producto.objects.in_bulk([f["id"] for f in faltan])
    nuevas = Linea.objects.bulk_create(
        Linea(documento=doc, producto=productos[f["id"]], hecha=0, contado_en=ahora, contado_por=usuario)
        for f in faltan)
    return [(x, f["saldo"], -f["saldo"], "") for x, f in zip(nuevas, faltan)]


def _ajustar(empresa, usuario, conteo, cambios):
    if not cambios:
        return
    ajuste = D.objects.create(
        empresa=empresa, uid=uuid.uuid4(), numero=motor.numero_siguiente(empresa, D.AJUSTE), tipo=D.AJUSTE,
        motivo="CONTEO", bodega_id=conteo.bodega_id, origen=conteo, fecha=timezone.now(), creado_por=usuario,
    )
    lineas, libro = [], motor.Libro(ajuste, usuario, {x.producto_id for x, _ in cambios})
    for x, dif in cambios:
        p = x.producto
        for lote, vence, n in _por_lote(libro, p, conteo.bodega_id, dif):
            s = libro.saldo(p.pk, conteo.bodega_id, lote)
            habia = s.cantidad if s else CERO
            libro.mover(p, conteo.bodega_id, lote, vence, n, p.costo)
            lineas.append(Linea(documento=ajuste, producto=p, lote=lote, vencimiento=vence,
                                sistema=habia, hecha=habia + n, costo=p.costo))
    Linea.objects.bulk_create(lineas)
    libro.cerrar(empresa)


def _por_lote(libro, p, bodega_id, dif):
    """Conta-se o produto inteiro. O que falta sai do lote que vence primeiro; o que sobra entra no último."""
    lotes = sorted((s for s in libro.saldos[p.pk].values() if s.bodega_id == bodega_id),
                   key=lambda s: (s.vencimiento is None, s.vencimiento or timezone.localdate(), s.lote))
    r = []
    for s in lotes:
        # Falta: tira do que há. Sobra: primeiro cobre o lote que ficou negativo por uma venda sem sinal.
        n = max(dif, -s.cantidad) if dif < 0 < s.cantidad else min(dif, -s.cantidad) if s.cantidad < 0 < dif else CERO
        if n:
            r.append([s.lote, s.vencimiento, n])
            dif -= n
    if dif:
        con_fecha = [s for s in lotes if s.vencimiento]
        lote, vence = (con_fecha[-1].lote, con_fecha[-1].vencimiento) if con_fecha and dif > 0 else ("", None)
        igual = next((x for x in r if x[0] == lote), None)
        if igual:
            igual[2] += dif
        else:
            r.append([lote, vence, dif])
    return r


def descartar(usuario, pk):
    with transaction.atomic():
        motor.turno(usuario)
        doc = buscar(usuario, pk, abierto=False)
        if doc.estado == D.ANULADO:
            return doc
        if doc.estado != D.PENDIENTE:
            raise Aviso("Este conteo ya se cerró.", 409, "conteo_cerrado")
        if not usuario.es_admin and doc.creado_por_id != usuario.pk:
            raise Aviso("Solo puede descartarlo quien lo abrió o el administrador.", 403)
        doc.estado = D.ANULADO
        doc.save(update_fields=["estado"])
    return doc
