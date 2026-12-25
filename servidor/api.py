"""Os endereços do app. Aqui se lê o pedido, se confere permissão e se monta a resposta.
Regra de estoque fica em motor.py; SQL de leitura fica em listas.py."""
import hashlib
import hmac
import ipaddress
import json
import mimetypes
import time
import uuid
from datetime import datetime, timedelta
from decimal import Decimal

from django.conf import settings
from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.contrib.auth.hashers import check_password, make_password
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import IntegrityError, transaction
from django.db.models import Count, F, Q, Sum
from django.http import Http404, HttpResponse, JsonResponse
from django.middleware.csrf import get_token
from django.urls import path
from django.utils import timezone

from . import conteo, importar, listas, motor, rut
from . import validar as v
from .models import (
    Bodega, Codigo, Contacto, Documento, Empresa, Intento, Linea, Movimiento, Producto, ProductoBodega,
    Registro, Saldo, Usuario,
)
from .validar import Aviso

ADMIN, BODEGA, CONSULTA = Usuario.ADMIN, Usuario.BODEGA, Usuario.CONSULTA
PAGINA = 50


# ---------------------------------------------------------------- base


class _Json(json.JSONEncoder):
    def default(self, o):
        if isinstance(o, Decimal):
            return int(o) if o == o.to_integral_value() else float(o)
        if isinstance(o, datetime):
            return timezone.localtime(o).isoformat(timespec="seconds")
        if hasattr(o, "isoformat"):
            return o.isoformat()
        return super().default(o)


def _json(datos, estado=200):
    r = JsonResponse(datos, encoder=_Json, status=estado)
    r["Cache-Control"] = "no-store"
    return r


def solo(*roles, abierta=False, sin_bloqueo=False, callado=False):
    """Quem pode chamar. `callado`: o aparelho pede sozinho, então não conta como atividade da pessoa."""

    def marca(f):
        f.roles, f.abierta, f.sin_bloqueo, f.callado = roles, abierta, sin_bloqueo, callado
        return f

    return marca


def ruta(**metodos):
    def vista(request, **kw):
        f = metodos.get(request.method)
        if not f:
            return _json({"error": "Método no permitido."}, 405)
        try:
            if not getattr(f, "abierta", False):
                _entro(request, getattr(f, "sin_bloqueo", False), getattr(f, "callado", False))
                roles = getattr(f, "roles", ())
                if roles and request.user.rol not in roles:
                    raise Aviso("No tienes permiso para hacer esto.", 403)
            datos = request.GET if request.method == "GET" else _cuerpo(request)
            r = f(request, datos, **kw)
        except Aviso as a:
            return _json({"error": a.texto, "codigo": a.codigo, **a.datos}, a.estado)
        except IntegrityError:
            # Dois pedidos iguais no mesmo instante: o banco segurou o segundo.
            return _json({"error": "Alguien guardó lo mismo recién. Recarga y revisa.", "codigo": "choque"}, 409)
        return _json(*r) if isinstance(r, tuple) else _json(r)

    return vista


def _cuerpo(request):
    archivo = None
    try:
        if request.content_type == "multipart/form-data":
            archivo = request.FILES.get("archivo")
            datos = json.loads(request.POST.get("datos") or "{}")
        else:
            datos = json.loads(request.body or b"{}")
        json.dumps(datos, ensure_ascii=False).encode()  # metade de emoji não é texto válido
    except ValueError:
        datos = None
    if not isinstance(datos, dict):
        raise Aviso("No se entendió el pedido.")
    if archivo:
        datos["archivo"] = archivo
    else:
        datos.pop("archivo", None)
    return datos


def _entro(request, sin_bloqueo, callado=False):
    if not request.user.is_authenticated:
        raise Aviso("Vuelve a entrar.", 401, "entrar")
    # Duas abas dividem a mesma sessão: se noutra entrou outra pessoa, esta não age em nome dela.
    if request.headers.get("X-Usuario") not in (None, str(request.user.pk)):
        raise Aviso("En este navegador entró otra persona.", 401, "otro")
    if sin_bloqueo:
        return
    ahora, minutos = time.time(), request.user.empresa.minutos_bloqueo
    visto = request.session.get("visto", 0)
    if minutos and ahora - visto > minutos * 60:
        raise Aviso("La sesión está bloqueada.", 423, "pin", tiene_pin=bool(request.user.pin))
    if ahora - visto > 30 and not callado:
        request.session["visto"] = ahora


def _mio(modelo, request, pk, que):
    """Busca só dentro da empresa de quem pede. De outra empresa, não existe."""
    obj = modelo.objects.filter(empresa_id=request.user.empresa_id, pk=pk).first()
    if not obj:
        raise Aviso(f"{que} no existe.", 404)
    return obj


def _anotar(request, accion, obj, antes=None, despues=None):
    Registro.objects.create(
        empresa_id=request.user.empresa_id, usuario=request.user, accion=accion,
        objeto=obj._meta.db_table, objeto_id=obj.pk, antes=antes, despues=despues,
    )


def _cambiar(request, obj, cambios):
    """Aplica o que mudou e guarda o antes e o depois."""
    antes = {k: getattr(obj, k) for k in cambios if getattr(obj, k) != cambios[k]}
    if not antes:
        return
    for k in antes:
        setattr(obj, k, cambios[k])
    obj.save(update_fields=list(antes))
    limpio = lambda d: json.loads(json.dumps(d, cls=_Json))  # noqa: E731
    _anotar(request, "cambio", obj, limpio(antes), limpio({k: cambios[k] for k in antes}))


def _pagina(datos):
    n = v.entero(datos.get("pagina") or 0, "la página")
    if n > 10000:
        raise Aviso("Esa página no existe.", 404)
    return n * PAGINA


def _con_mas(filas):
    return {"filas": filas[:PAGINA], "hay_mas": len(filas) > PAGINA}


def _rut(valor):
    valor = v.texto(valor, "el RUT", 20)
    if not valor:
        return ""
    try:
        return rut.normalizar(valor)
    except ValueError:
        raise Aviso("Ese RUT no es válido. Revisa el dígito final.") from None


def _correo(valor):
    valor = v.texto(valor, "el correo", 254, obligatorio=True).lower()
    try:
        validate_email(valor)
    except ValidationError:
        raise Aviso("Ese correo no es válido.") from None
    return valor


def _clave_nueva(valor, usuario):
    if not isinstance(valor, str):
        raise Aviso("Falta la clave.")
    try:
        validate_password(valor, usuario)
    except ValidationError as e:
        raise Aviso(" ".join(e.messages)) from None
    return valor


def sin_csrf(request, reason=""):
    return _json({"error": "La página quedó vieja. Recárgala y prueba de nuevo.", "codigo": "csrf"}, 403)


# ---------------------------------------------------------------- sessão


def _yo(request):
    get_token(request)
    if not request.user.is_authenticated:
        return {"usuario": None, "alta": _alta()}
    return _quien(request.user)


def _quien(u):
    e = u.empresa
    bodegas = list(Bodega.objects.filter(empresa=e, activa=True))
    return {
        "usuario": {"id": u.pk, "nombre": u.nombre, "email": u.email, "rol": u.rol,
                    "tiene_pin": bool(u.pin)},
        "empresa": {"nombre": e.nombre, "iva": e.iva, "minutos_bloqueo": e.minutos_bloqueo,
                    "vende_sin_stock": e.vende_sin_stock, "usa_pedidos": e.usa_pedidos,
                    "usa_lotes": e.usa_lotes, "dias_aviso": e.dias_aviso,
                    "puede_ajustar": u.es_admin or (u.rol == BODEGA and e.bodega_ajusta)},
        "bodegas": [{"id": b.pk, "nombre": b.nombre} for b in bodegas if b.tipo == Bodega.NORMAL],
        "danados": next(({"id": b.pk, "nombre": b.nombre} for b in bodegas if b.tipo == Bodega.DANADOS), None),
        "conteos": _conteos_abiertos(u),
    }


@solo(abierta=True)
def yo(request, datos):
    if request.user.is_authenticated:
        _entro(request, False)
    return _yo(request)


FALLOS, ESPERA = 5, timedelta(minutes=15)


def _origen(request):
    """De onde vem o pedido. Em produção só o Caddy chega aqui, e é ele quem escreve o último endereço."""
    texto = request.META.get("REMOTE_ADDR", "")
    if not settings.DEBUG:
        texto = request.headers.get("X-Forwarded-For", texto).rsplit(",", 1)[-1].strip()
    try:
        ip = ipaddress.ip_address(texto)
    except ValueError:
        return ""
    # Em IPv6 cada casa recebe um bloco inteiro: conta o bloco, não o endereço.
    return str(ip if ip.version == 4 else ipaddress.ip_network((ip, 64), strict=False))


def _topes(request, email):
    """Erros que se aceitam em 15 minutos. O primeiro limite é por correio e lugar: quem erra
    de propósito se tranca sozinho, não tranca o dono da conta. Conta e correio que não existe dão igual."""
    ip = _origen(request)
    resumen = lambda t: hashlib.sha256(t.encode()).hexdigest()  # noqa: E731
    return {resumen(f"{email} {ip}"): FALLOS, resumen(ip): 50, resumen(email): 100}


def _demasiados(topes):
    van = dict(Intento.objects.filter(llave__in=topes, fecha__gt=timezone.now() - ESPERA)
               .values_list("llave").annotate(Count("id")))
    return any(van.get(k, 0) >= tope for k, tope in topes.items())


def _abrir(request, usuario):
    login(request, usuario, backend="django.contrib.auth.backends.ModelBackend")
    request.session["visto"] = time.time()
    request.session["pin_malos"] = 0
    _anotar(request, "ingreso", usuario)


@solo(abierta=True)
def entrar(request, datos):
    email = v.texto(datos.get("email"), "el correo", 254, obligatorio=True).lower()
    clave = datos.get("clave")
    if not isinstance(clave, str) or not clave or len(clave) > 200:
        raise Aviso("Falta la clave.")
    topes = _topes(request, email)
    if _demasiados(topes):
        raise Aviso("Demasiados intentos. Espera 15 minutos.", 429)
    usuario = authenticate(request, username=email, password=clave)
    if not usuario:
        Intento.objects.filter(fecha__lt=timezone.now() - ESPERA).delete()
        Intento.objects.bulk_create(Intento(llave=k) for k in topes)
        conocido = Usuario.objects.filter(email=email).first()
        if conocido:
            Registro.objects.create(empresa_id=conocido.empresa_id, accion="ingreso_fallido",
                                    objeto="usuario", objeto_id=conocido.pk)
        raise Aviso("Correo o clave incorrectos.", 400)
    Intento.objects.filter(llave=next(iter(topes))).delete()
    _abrir(request, usuario)
    return _yo(request)


@solo(abierta=True)
def salir(request, datos):
    logout(request)
    return _yo(request)


def _alta():
    return {"": "cerrada", "abierta": "abierta"}.get(settings.ALTA, "codigo")


@solo(abierta=True)
def crear_cuenta(request, datos):
    if _alta() == "cerrada":
        raise Aviso("Por ahora no se pueden crear cuentas aquí.", 403)
    if _alta() == "codigo":
        codigo = v.texto(datos.get("codigo"), "el código de invitación", 80, True)
        if not hmac.compare_digest(codigo.encode(), settings.ALTA.encode()):
            raise Aviso("Ese código de invitación no sirve. Pide otro.", 403)
    empresa = Empresa(nombre=v.texto(datos.get("empresa"), "el nombre del negocio", 120, True))
    usuario = Usuario(nombre=v.texto(datos.get("nombre"), "tu nombre", 80, True),
                      email=_correo(datos.get("email")), rol=ADMIN)
    usuario.set_password(_clave_nueva(datos.get("clave"), usuario))
    if Usuario.objects.filter(email=usuario.email).exists():
        raise Aviso("Ese correo ya tiene una cuenta.", 409)
    with transaction.atomic():
        empresa.save()
        usuario.empresa = empresa
        usuario.save()
        Bodega.objects.create(empresa=empresa, nombre="Central")
        Bodega.objects.create(empresa=empresa, nombre="Dañados", tipo=Bodega.DANADOS)
        _abrir(request, usuario)
    return _yo(request), 201


@solo(sin_bloqueo=True)
def desbloquear(request, datos):
    u, pin, clave = request.user, datos.get("pin"), datos.get("clave")
    bien = (isinstance(pin, str) and u.pin and check_password(pin, u.pin)) or (
        isinstance(clave, str) and u.check_password(clave)
    )
    _es_la_persona(request, bien, "No coincide. Prueba de nuevo.")
    request.session["visto"] = time.time()
    return _yo(request)


def _es_la_persona(request, bien, texto):
    """PIN ou clave de quem já entrou. Na quinta vez errada, a sessão termina."""
    malos = 0 if bien else request.session.get("pin_malos", 0) + 1
    request.session["pin_malos"] = malos
    if malos >= FALLOS:
        logout(request)
        raise Aviso("Demasiados intentos. Entra con tu correo.", 401, "entrar")
    if not bien:
        raise Aviso(texto)


def cambiar_yo(request, datos):
    u, pin, clave = request.user, datos.get("pin"), datos.get("clave")
    if not {"pin", "clave_nueva"} & set(datos):
        return _yo(request)
    if "pin" in datos and not (isinstance(pin, str) and pin.isascii() and pin.isdigit() and len(pin) == 4):
        raise Aviso("El PIN son 4 números.")
    # O PIN também pede a clave: quem acha o aparelho aberto não pode deixar um PIN próprio.
    _es_la_persona(request, isinstance(clave, str) and u.check_password(clave), "Tu clave actual no coincide.")
    if "pin" in datos:
        u.pin = make_password(pin)
        u.save(update_fields=["pin"])
        _anotar(request, "pin", u)
    if "clave_nueva" in datos:
        u.set_password(_clave_nueva(datos["clave_nueva"], u))
        u.save(update_fields=["password"])
        update_session_auth_hash(request, u)
        _anotar(request, "clave", u)
    return _yo(request)


@solo(callado=True)
def sincronizar(request, datos):
    """O que o aparelho guarda para trabalhar sem sinal. `desde` é a versão que ele já tem."""
    desde, u = v.entero(datos.get("desde") or 0, "la versión"), request.user
    # Lê a versão antes dos produtos: o que mudar no meio volta de novo na próxima, nunca se perde.
    version = Empresa.objects.values_list("version", flat=True).get(pk=u.empresa_id)
    completo = desde == 0 or desde > version  # maior que a do servidor: voltou um backup
    productos = listas.para_el_aparato(u.empresa_id, -1 if completo else desde)
    r = {"version": version, "completo": completo, "ahora": timezone.now().timestamp(), "yo": _quien(u),
         "productos": [_ver_costo(u, p) for p in productos]}
    if u.rol != CONSULTA and datos.get("contactos"):
        r["contactos"] = list(Contacto.objects.filter(empresa_id=u.empresa_id, activo=True)
                              .values("id", "nombre", "es_proveedor", "es_cliente")[:5000])
    # Criar, entregar ou anular um pendente sempre sobe a versão: sem versão nova, nada mudou aqui.
    if u.rol != CONSULTA and (completo or version > desde):
        r["abiertos"] = [_abierto(d, u) for d in _para_lista(_abiertos(u.empresa_id))]
    return r


def _abiertos(empresa_id):
    """Pedidos e compras que ainda não fecharam. O que tem data de entrega vem primeiro."""
    return Documento.objects.filter(
        empresa_id=empresa_id, estado=Documento.PENDIENTE, tipo__in=[Documento.SALIDA, Documento.ENTRADA]
    ).order_by(F("entrega").asc(nulls_last=True), "id")


# ---------------------------------------------------------------- inicio


def _bodega_actual(request, datos):
    normales = Bodega.objects.filter(
        empresa_id=request.user.empresa_id, activa=True, tipo=Bodega.NORMAL
    )
    if datos.get("bodega"):
        normales = normales.filter(pk=v.entero(datos["bodega"], "la bodega"))
    b = normales.first()
    if not b:
        raise Aviso("Esa bodega no existe.", 404)
    return b


def inicio(request, datos):
    b = _bodega_actual(request, datos)
    r = listas.pendientes(b.empresa_id, b.pk)
    r["ultimos"], r["conteos"] = [], _conteos_abiertos(request.user)
    if request.user.rol != CONSULTA:
        docs = Documento.objects.filter(empresa_id=b.empresa_id, cerrado__isnull=False).exclude(motivo="ANULACION")
        r["ultimos"] = [_fila_doc(d, request.user) for d in _para_lista(docs)[:5]]
    return r


# ---------------------------------------------------------------- productos


def _ver_costo(usuario, d):
    """Só o admin recebe custo. Quem não pode nem vê o campo na resposta."""
    if not usuario.es_admin:
        for campo in ("costo", "margen", "valor"):
            d.pop(campo, None)
    return d


def ver_productos(request, datos):
    b = _bodega_actual(request, datos)
    q = v.texto(datos.get("q"), "la búsqueda", 80)
    filas = listas.productos(b.empresa_id, b.pk, q, datos.get("filtro", ""), PAGINA + 1, _pagina(datos))
    return _con_mas([_ver_costo(request.user, f) for f in filas])


def _ficha(request, p):
    e, u = request.user.empresa, request.user
    stock = listas.stock(e.pk, p.pk)
    normales = [s for s in stock if s["tipo"] == Bodega.NORMAL]
    total = {k: sum(s[k] for s in normales)
             for k in ("fisico", "reservado", "por_llegar", "vencido", "disponible")}
    salida30 = sum(s.pop("salida30") for s in stock)
    neto = p.precio / (1 + e.iva / 100)  # só para a margem
    d = {
        "id": p.pk, "sku": p.sku, "nombre": p.nombre, "categoria": p.categoria,
        "unidad": p.unidad, "precio": p.precio, "activo": p.activo, "costo": p.costo,
        "controla_lote": p.controla_lote, "lotes": listas.lotes(e.pk, p.pk) if p.controla_lote else [],
        "margen": round((neto - p.costo) / neto * 100) if neto and p.costo else None,
        "valor": v.redondear(sum(s["fisico"] for s in stock) * p.costo),
        "proveedor": {"id": p.proveedor.pk, "nombre": p.proveedor.nombre} if p.proveedor else None,
        "codigos": list(p.codigos.values("codigo", "factor")),
        "stock": stock, "total": total,
        "dias": int(total["disponible"] / (salida30 / 30))
        if salida30 > 0 and total["disponible"] > 0 else None,
    }
    return _ver_costo(u, d)


def ver_producto(request, datos, pk):
    return _ficha(request, _mio(Producto, request, pk, "Ese producto"))


def ver_historial(request, datos, pk):
    p = _mio(Producto, request, pk, "Ese producto")
    filas = listas.historial(p.empresa_id, p.pk, PAGINA + 1, _pagina(datos))
    return _con_mas([_ver_costo(request.user, f) for f in filas])


def ver_codigo(request, datos, codigo):
    e = request.user.empresa_id
    codigo = v.texto(codigo, "el código", 60, obligatorio=True)
    c = Codigo.objects.filter(empresa_id=e, codigo__in=v.mismo_codigo(codigo)).select_related("producto").first()
    p = c.producto if c else Producto.objects.filter(empresa_id=e, sku__iexact=codigo).first()
    if not p:
        raise Aviso(f"El código {codigo} no está registrado.", 404, "codigo_nuevo")
    b = _bodega_actual(request, datos)
    s = next(x for x in listas.stock(e, p.pk) if x["bodega"] == b.pk)
    return _ver_costo(request.user, {
        "id": p.pk, "nombre": p.nombre, "sku": p.sku, "unidad": p.unidad, "precio": p.precio,
        "activo": p.activo, "costo": p.costo, "disponible": s["disponible"], "controla_lote": p.controla_lote,
        "ubicacion": s["ubicacion"], "factor": c.factor if c else 1,
    })


def _datos_producto(request, datos, p=None):
    c = {}
    if p is None or "nombre" in datos:
        c["nombre"] = v.texto(datos.get("nombre"), "el nombre", 160, obligatorio=True)
        if not p or c["nombre"].lower() != p.nombre.lower():
            # Dois iguais na lista ninguém distingue. E tentar de novo após um corte não cria outro.
            otro = Producto.objects.filter(empresa_id=request.user.empresa_id, nombre__iexact=c["nombre"]).first()
            if otro:
                raise Aviso(f"Ya tienes {otro.nombre}{'' if otro.activo else ', desactivado'} (SKU {otro.sku}).",
                            409, "repetido", producto=otro.pk)
    if "categoria" in datos:
        c["categoria"] = v.texto(datos["categoria"], "la categoría", 60)
    if "unidad" in datos:
        c["unidad"] = v.opcion(datos["unidad"], Producto.UNIDADES, "Elige cómo se mide el producto.")
    if "precio" in datos:
        c["precio"] = v.pesos(datos["precio"] or 0, "el precio")
        if not request.user.es_admin and c["precio"] != (p.precio if p else 0):
            raise Aviso("Solo el administrador puede cambiar precios.", 403)
    if "proveedor" in datos:
        c["proveedor"] = (
            _mio(Contacto, request, v.entero(datos["proveedor"], "el proveedor"), "Ese proveedor")
            if datos["proveedor"] else None
        )
    if "sku" in datos and (datos["sku"] or p):
        c["sku"] = v.texto(datos["sku"], "el SKU", 40, obligatorio=True)
        otro = Producto.objects.filter(empresa_id=request.user.empresa_id, sku__iexact=c["sku"])
        otro = otro.exclude(pk=p.pk if p else None).first()
        if otro:
            raise Aviso(f"Ese SKU ya es de {otro.nombre}.", 409)
        ajeno = Codigo.objects.filter(empresa_id=request.user.empresa_id, codigo__in=v.mismo_codigo(c["sku"]))
        ajeno = ajeno.exclude(producto=p).select_related("producto").first()
        if ajeno:
            raise Aviso(f"Ese SKU es un código de barra de {ajeno.producto.nombre}.", 409)
    if "controla_lote" in datos:
        c["controla_lote"] = v.si_no(datos["controla_lote"], "vencimiento")
        antes = p.controla_lote if p else False
        if c["controla_lote"] and not antes and not request.user.empresa.usa_lotes:
            raise Aviso("Activa los lotes en Empresa y opciones.")
        if antes and not c["controla_lote"] and Saldo.objects.filter(producto=p).exclude(lote="").exclude(cantidad=0):
            raise Aviso("Todavía hay lotes con stock. Déjalos en cero antes de quitar el vencimiento.", 409)
    return c


def _guardar_codigos(request, p, crudos):
    nuevos = {}
    for x in v.lista(crudos, "códigos", 30):
        codigo = v.texto(x.get("codigo"), "el código", 60)
        if not codigo:
            continue
        factor = v.positivo(x.get("factor", 1), "la caja")
        if set(v.mismo_codigo(codigo)) & set(nuevos):
            raise Aviso(f"El código {codigo} está dos veces.")
        nuevos[codigo] = factor
    ajeno = (
        Codigo.objects.filter(empresa_id=p.empresa_id, codigo__in=[x for c in nuevos for x in v.mismo_codigo(c)])
        .exclude(producto=p).select_related("producto").first()
    )
    for codigo in nuevos:
        otro = Producto.objects.filter(empresa_id=p.empresa_id, sku__iexact=codigo).exclude(pk=p.pk).first()
        if otro:
            raise Aviso(f"El código {codigo} es el SKU de {otro.nombre}.", 409)
    if ajeno:
        raise Aviso(f"El código {ajeno.codigo} ya es de {ajeno.producto.nombre}.", 409, "codigo_ajeno",
                    producto=ajeno.producto_id)
    actuales = {c.codigo: c.factor for c in p.codigos.all()}
    if actuales == nuevos:
        return
    p.codigos.all().delete()
    Codigo.objects.bulk_create(
        Codigo(empresa_id=p.empresa_id, producto=p, codigo=c, factor=f) for c, f in nuevos.items()
    )
    if actuales:
        _anotar(request, "codigos", p, {k: str(x) for k, x in actuales.items()},
                {k: str(x) for k, x in nuevos.items()})


def _guardar_lugar(request, p, datos):
    """Local, mínimo e máximo valem para uma bodega."""
    if not any(k in datos for k in ("ubicacion", "minimo", "maximo")):
        return
    b = _bodega_actual(request, datos)
    lugar = ProductoBodega.objects.filter(producto=p, bodega=b).first() or ProductoBodega(
        producto=p, bodega=b)
    if "ubicacion" in datos:
        lugar.ubicacion = v.texto(datos["ubicacion"], "la ubicación", 40)
    if "minimo" in datos:
        lugar.minimo = v.numero(datos["minimo"] or 0, "el mínimo")
    if "maximo" in datos:
        lugar.maximo = v.numero(datos["maximo"] or 0, "el máximo")
    if lugar.maximo and lugar.maximo < lugar.minimo:
        raise Aviso("El máximo no puede ser menor que el mínimo.")
    ProductoBodega.objects.update_or_create(
        producto=p, bodega=b,
        defaults={"ubicacion": lugar.ubicacion, "minimo": lugar.minimo, "maximo": lugar.maximo},
    )


def _sku_libre(empresa_id):
    n = Producto.objects.filter(empresa_id=empresa_id).count() + 1
    while Producto.objects.filter(empresa_id=empresa_id, sku=f"P{n:04d}").exists():
        n += 1
    return f"P{n:04d}"


@solo(ADMIN, BODEGA)
def crear_producto(request, datos):
    with transaction.atomic():
        empresa = motor.turno(request.user)
        cambios = _datos_producto(request, datos)
        p = Producto(empresa=empresa, **cambios)
        p.sku = p.sku or _sku_libre(empresa.pk)
        p.save()
        _guardar_codigos(request, p, datos.get("codigos") or [])
        _guardar_lugar(request, p, datos)
        motor.tocar(empresa, [p.pk])
        if v.numero(datos.get("stock") or 0, "cuántos hay"):
            if p.controla_lote:
                raise Aviso("Con vencimiento, lo que hay se registra con una entrada: pide el lote.")
            motor.registrar(request.user, {
                "uid": str(uuid.uuid4()), "tipo": "ENTRADA", "motivo": "SALDO_INICIAL",
                "bodega": _bodega_actual(request, datos).pk,
                "lineas": [{"producto": p.pk, "cantidad": datos["stock"], "costo": datos.get("costo")}]})
            p.refresh_from_db()
    return _ficha(request, p), 201


@solo(ADMIN, BODEGA)
def cambiar_producto(request, datos, pk):
    with transaction.atomic():
        empresa = motor.turno(request.user)
        p = _mio(Producto, request, pk, "Ese producto")
        cambios = _datos_producto(request, datos, p)
        if "activo" in datos:
            cambios["activo"] = v.si_no(datos["activo"], "activo")
            hay = Saldo.objects.filter(producto=p).exclude(cantidad=0).exists()
            if p.activo and not cambios["activo"] and hay:
                raise Aviso("Todavía hay stock. Déjalo en cero antes de desactivarlo.", 409)
            if p.activo and not cambios["activo"] and Linea.objects.filter(
                    producto=p, documento__estado=Documento.PENDIENTE).exists():
                raise Aviso("Está en un pedido, una compra o un conteo que sigue abierto.", 409)
        if cambios.get("unidad") == "UN" and p.unidad != "UN":
            if any(s.cantidad % 1 for s in Saldo.objects.filter(producto=p)):
                raise Aviso("Hay stock con decimales. Ajústalo antes de pasar a unidades.", 409)
        _cambiar(request, p, cambios)
        if "codigos" in datos:
            _guardar_codigos(request, p, datos["codigos"] or [])
        _guardar_lugar(request, p, datos)
        motor.tocar(empresa, [p.pk])
    return _ficha(request, p)


def ver_categorias(request, datos):
    return {"filas": list(
        Producto.objects.filter(empresa_id=request.user.empresa_id).exclude(categoria="")
        .order_by("categoria").values_list("categoria", flat=True).distinct()
    )}


# ---------------------------------------------------------------- documentos


def _para_lista(docs):
    return docs.select_related("bodega", "destino", "contacto", "creado_por", "origen").prefetch_related(
        "lineas__producto")


def _pendiente(d):
    """Pedido ou compra por chegar. Continua assim se foi anulado antes de fechar."""
    return d.cerrado is None and d.tipo in (Documento.SALIDA, Documento.ENTRADA)


def _abierto(d, u):
    """O pendente inteiro: o aparelho guarda para preparar sem sinal."""
    return {**_fila_doc(d, u), "bodega_id": d.bodega_id, "contacto_id": d.contacto_id, "nota": d.nota,
            "origen": _enlace(d.origen), "se_anula": _se_anula(u, d),
            "lineas": [_ver_costo(u, {
                "producto": x.producto_id, "nombre": x.producto.nombre, "sku": x.producto.sku,
                "unidad": x.producto.unidad, "controla_lote": x.producto.controla_lote,
                "pedida": x.pedida, "precio": x.precio, "costo": x.costo}) for x in d.lineas.all()]}


def _fila_doc(d, usuario):
    lineas = list(d.lineas.all())
    signo = {"ENTRADA": 1, "SALIDA": -1, "TRASLADO": 1}.get(d.tipo)
    pendiente = _pendiente(d)
    if pendiente:
        cantidad = sum(x.pedida for x in lineas)
    elif signo:
        cantidad = signo * sum(x.hecha for x in lineas)
    elif d.motivo == "ANULACION" or d.tipo == Documento.CONTEO:
        cantidad = None
    else:
        cantidad = sum(x.hecha - (x.sistema or 0) for x in lineas)
    return {
        "id": d.pk, "tipo": d.tipo, "motivo": d.motivo, "numero": d.numero, "estado": d.estado,
        "pendiente": pendiente, "entrega": d.entrega, "destino": d.destino.nombre if d.destino else None,
        "fecha": d.fecha, "bodega": d.bodega.nombre, "externo": d.externo, "revisar": d.revisar,
        "contacto": d.contacto.nombre if d.contacto else None, "quien": d.creado_por.nombre,
        "cantidad": cantidad, "productos": len(lineas),
        "resumen": lineas[0].producto.nombre if len(lineas) == 1 else None,
        "diferencias": sum(conteo.contado(x) != x.sistema for x in lineas)
        if d.tipo == Documento.CONTEO and d.estado == Documento.CERRADO else None,
    }


@solo(ADMIN, BODEGA)
def ver_documentos(request, datos):
    docs = Documento.objects.filter(empresa_id=request.user.empresa_id)
    if datos.get("filtro") == "revisar":
        docs = docs.filter(revisar=True)
    if datos.get("filtro") == "pendientes":
        docs = _abiertos(request.user.empresa_id)
    if datos.get("tipo") in ("ENTRADA", "SALIDA", "TRASLADO", "AJUSTE", "CONTEO"):
        docs = docs.filter(tipo=datos["tipo"])
    q = v.texto(datos.get("q"), "la búsqueda", 60)
    if q:
        busca = Q(contacto__nombre__icontains=q) | Q(externo__icontains=q) | Q(nota__icontains=q)
        if q.isascii() and q.isdigit() and len(q) < 12:
            busca |= Q(numero=int(q))
        docs = docs.filter(busca)
    salto = _pagina(datos)
    if datos.get("filtro") != "pendientes":
        docs = docs.order_by("-fecha", "-id")
    filas = _para_lista(docs)[salto:salto + PAGINA + 1]
    return _con_mas([_fila_doc(d, request.user) for d in filas])


def _documento(request, d):
    u = request.user
    d = _para_lista(Documento.objects.filter(pk=d.pk)).get()
    if _pendiente(d):
        return _abierto(d, u)
    r = _fila_doc(d, u)
    salio = {}  # de que lotes saiu cada produto
    if d.tipo in (Documento.SALIDA, Documento.TRASLADO):
        for m in d.movimientos.filter(cantidad__lt=0).exclude(lote="").order_by("id"):
            salio.setdefault(m.producto_id, []).append(
                {"lote": m.lote, "vencimiento": m.vencimiento, "cantidad": -m.cantidad})
    devuelto = dict(
        Movimiento.objects.filter(documento__origen=d, documento__motivo="DEVOLUCION",
                                  documento__estado=Documento.CERRADO)
        .values_list("producto").annotate(n=Sum("cantidad"))
    )
    lineas = []
    for x in d.lineas.select_related("producto"):
        lineas.append(_ver_costo(u, {
            "producto": x.producto_id, "nombre": x.producto.nombre, "sku": x.producto.sku,
            "unidad": x.producto.unidad, "lote": x.lote, "vencimiento": x.vencimiento,
            "hecha": conteo.contado(x), "sistema": x.sistema, "precio": x.precio, "costo": x.costo,
            "pedida": x.pedida, "danada": x.danada, "lotes": salio.get(x.producto_id, []),
            "devuelto": devuelto.get(x.producto_id, 0),
        }))
    total = sum(v.redondear(x.hecha * x.precio) for x in d.lineas.all())
    neto = v.redondear(total / (1 + u.empresa.iva / 100))
    r.update(
        nota=d.nota, lineas=lineas, uid=str(d.uid),
        origen=_enlace(d.origen), derivados=[_enlace(x) for x in d.derivados.order_by("id")],
        total=total if d.motivo == "VENTA" else None, neto=neto, impuesto=total - neto,
        se_anula=_se_anula(u, d),
        se_devuelve=d.estado == Documento.CERRADO and d.motivo in ("VENTA", "CONSUMO")
        and any(x["devuelto"] < x["hecha"] for x in lineas),
    )
    if u.es_admin and d.tipo == Documento.ENTRADA:
        r["neto_compra"] = sum(v.redondear(x.hecha * x.costo) for x in d.lineas.all())
    return r


def _se_anula(u, d):
    if _pendiente(d):
        return d.estado == Documento.PENDIENTE and (u.es_admin or d.creado_por_id == u.pk)
    if d.estado != Documento.CERRADO or d.motivo == "ANULACION" or d.tipo == Documento.CONTEO:
        return False
    return u.es_admin or (
        d.creado_por_id == u.pk and timezone.localdate(d.cerrado) == timezone.localdate()
    )


def _enlace(d):
    return d and {"id": d.pk, "tipo": d.tipo, "motivo": d.motivo, "numero": d.numero,
                  "estado": d.estado, "pendiente": _pendiente(d)}


@solo(ADMIN, BODEGA)
def ver_documento(request, datos, pk):
    return _documento(request, _mio(Documento, request, pk, "Ese documento"))


@solo(ADMIN, BODEGA)
def crear_documento(request, datos):
    d, nuevo = motor.registrar(request.user, datos)
    return _documento(request, d), 201 if nuevo else 200


@solo(ADMIN)
def cambiar_documento(request, datos, pk):
    """Documento fechado não se edita. Só se dá baixa na revisão."""
    d = _mio(Documento, request, pk, "Ese documento")
    if datos.get("revisar") is not False:
        raise Aviso("Un documento cerrado no se edita. Anúlalo y haz otro.", 409)
    _cambiar(request, d, {"revisar": False})
    return _documento(request, d)


@solo(ADMIN, BODEGA)
def anular_documento(request, datos, pk):
    d = motor.anular(request.user, pk, datos.get("confirmar") is True)
    if _pendiente(d):  # não gera documento inverso: anota aqui quem anulou
        _anotar(request, "anulado", d)
    return _documento(request, d)


@solo(ADMIN, BODEGA)
def entregar_documento(request, datos, pk):
    d = motor.entregar(request.user, pk, datos)
    resto = d.derivados.filter(estado=Documento.PENDIENTE).first()
    return {**_documento(request, d), "resto": _enlace(resto)}


@solo(ADMIN, BODEGA)
def devolver_documento(request, datos, pk):
    d, nuevo = motor.devolver(request.user, pk, datos)
    return _documento(request, d), 201 if nuevo else 200


# ---------------------------------------------------------------- contagem


def _conteos_abiertos(u):
    if u.rol == CONSULTA:
        return []
    docs = Documento.objects.filter(empresa_id=u.empresa_id, tipo=Documento.CONTEO, estado=Documento.PENDIENTE)
    return [_conteo(d) for d in docs.select_related("creado_por", "bodega").annotate(n=Count("lineas"))]


def _conteo(d):
    return {"id": d.pk, "uid": str(d.uid), "numero": d.numero, "bodega": d.bodega_id, "alcance": d.motivo,
            "valor": d.nota, "estado": d.estado, "quien": d.creado_por.nombre, "fecha": d.fecha,
            "contados": d.n if hasattr(d, "n") else d.lineas.count()}


@solo(ADMIN, BODEGA)
def ver_conteos(request, datos):
    return {"filas": _conteos_abiertos(request.user)}


@solo(ADMIN, BODEGA)
def abrir_conteo(request, datos):
    return _conteo_con_lineas(request, conteo.abrir(request.user, datos)), 201


def _conteo_con_lineas(request, d):
    """Contagem cega: aqui não sai nenhum saldo do sistema."""
    return {**_conteo(d), "puede_cerrar": conteo.puede_cerrar(request.user),
            "se_descarta": request.user.es_admin or d.creado_por_id == request.user.pk,
            "lineas": [{"producto": x.producto_id, "nombre": x.producto.nombre, "unidad": x.producto.unidad,
                        "cantidad": conteo.contado(x), "segunda": x.segunda is not None,
                        "quien": x.contado_por.nombre, "contado_en": x.contado_en}
                       for x in d.lineas.select_related("producto", "contado_por").order_by("-contado_en")]}


@solo(ADMIN, BODEGA)
def ver_conteo(request, datos, pk):
    return _conteo_con_lineas(request, conteo.buscar(request.user, pk, abierto=False))


@solo(ADMIN, BODEGA)
def contar(request, datos, pk):
    return {"lineas": conteo.contar(request.user, pk, datos)}


@solo(ADMIN, BODEGA)
def revisar_conteo(request, datos, pk):
    """Quem pode fechar vê os números. Quem só conta vê apenas o que falta contar de novo."""
    u = request.user
    d = conteo.buscar(u, pk)
    filas = conteo.diferencias(u.empresa, d)
    r = {**_conteo(d), "puede_cerrar": conteo.puede_cerrar(u),
         "recontar": [{"producto": x.producto_id, "nombre": x.producto.nombre, "unidad": x.producto.unidad, "motivo": otra}
                      for x, _, _, otra in filas if otra]}
    if not r["puede_cerrar"]:
        return r
    faltan = listas.no_contados(d)
    r.update(
        tolerancia=u.empresa.tolerancia_conteo, cuadran=sum(not dif for _, _, dif, _ in filas),
        vistas={x.producto_id: dif for x, _, dif, _ in filas},
        diferencias=[{"producto": x.producto_id, "nombre": x.producto.nombre, "sistema": s,
                      "contado": conteo.contado(x), "diferencia": dif, "recontar": otra,
                      "quien": x.contado_por.nombre} for x, s, dif, otra in filas if dif],
        no_contados=len(faltan), ejemplos=[f["nombre"] for f in faltan[:200]],
    )
    if u.es_admin:
        r["valor"] = v.redondear(sum(dif * x.producto.costo for x, _, dif, _ in filas))
    return r


@solo(ADMIN, BODEGA)
def cerrar_conteo(request, datos, pk):
    return _documento(request, conteo.cerrar(request.user, pk, datos))


@solo(ADMIN, BODEGA)
def descartar_conteo(request, datos, pk):
    return _conteo(conteo.descartar(request.user, pk))


def ver_pasillos(request, datos):
    b = _bodega_actual(request, datos)
    return {"filas": listas.pasillos(b.empresa_id, b.pk)}


# ---------------------------------------------------------------- importar


@solo(ADMIN)
def importar_excel(request, datos):
    r = importar.importar(request.user, datos)
    if r["hecho"]:
        _anotar(request, "importar", request.user.empresa,
                despues={k: r.get(k) for k in ("correctos", "total_problemas", "documentos")} | {"tipo": datos["tipo"]})
    return r


def planilla(request, tipo):
    """Exemplo para baixar. Não tem dado de ninguém, por isso não pede sessão."""
    if tipo not in importar.CAMPOS:
        raise Http404
    r = HttpResponse(importar.planilla(tipo),
                     content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    r["Content-Disposition"] = f'attachment; filename="{tipo}.xlsx"'
    return r


# ---------------------------------------------------------------- cadastros


CAMPOS_CONTACTO = ("id", "nombre", "rut", "es_proveedor", "es_cliente", "giro", "direccion",
                   "comuna", "telefono", "email", "activo")


@solo(ADMIN, BODEGA)
def ver_contactos(request, datos):
    c = Contacto.objects.filter(empresa_id=request.user.empresa_id)
    if datos.get("tipo") == "proveedor":
        c = c.filter(es_proveedor=True, activo=True)
    elif datos.get("tipo") == "cliente":
        c = c.filter(es_cliente=True, activo=True)
    return {"filas": list(c.values(*CAMPOS_CONTACTO)[:5000])}


def _datos_contacto(request, datos, c=None):
    r = {}
    if c is None or "nombre" in datos:
        r["nombre"] = v.texto(datos.get("nombre"), "el nombre", 120, obligatorio=True)
        igual = Contacto.objects.filter(empresa_id=request.user.empresa_id, nombre__iexact=r["nombre"])
        if (not c or c.nombre.lower() != r["nombre"].lower()) and igual.exists():
            raise Aviso("Ya tienes un contacto con ese nombre.", 409)
    if "rut" in datos:
        r["rut"] = _rut(datos["rut"])
        otro = Contacto.objects.filter(empresa_id=request.user.empresa_id, rut=r["rut"])
        otro = r["rut"] and otro.exclude(pk=c.pk if c else None).first()
        if otro:
            raise Aviso(f"Ese RUT ya es de {otro.nombre}.", 409)
    for campo, nombre in (("giro", "el giro"), ("direccion", "la dirección"),
                          ("comuna", "la comuna"), ("telefono", "el teléfono"),
                          ("email", "el correo")):
        if campo in datos:
            r[campo] = v.texto(datos[campo], nombre, 160)
    for campo in ("es_proveedor", "es_cliente", "activo"):
        if campo in datos:
            r[campo] = v.si_no(datos[campo], campo)
    if not (r.get("es_proveedor", c and c.es_proveedor) or r.get("es_cliente", c and c.es_cliente)):
        raise Aviso("Marca si es proveedor, cliente o ambos.")
    return r


def _contacto(c):
    return {k: getattr(c, k) for k in CAMPOS_CONTACTO}


@solo(ADMIN, BODEGA)
def crear_contacto(request, datos):
    c = Contacto.objects.create(empresa_id=request.user.empresa_id, **_datos_contacto(request, datos))
    return _contacto(c), 201


@solo(ADMIN, BODEGA)
def cambiar_contacto(request, datos, pk):
    c = _mio(Contacto, request, pk, "Ese contacto")
    _cambiar(request, c, _datos_contacto(request, datos, c))
    return _contacto(c)


CAMPOS_BODEGA = ("id", "nombre", "direccion", "comuna", "tipo", "activa")


@solo(ADMIN)
def ver_bodegas(request, datos):
    return {"filas": list(
        Bodega.objects.filter(empresa_id=request.user.empresa_id).values(*CAMPOS_BODEGA))}


def _datos_bodega(request, datos, b=None):
    r = {}
    if b is None or "nombre" in datos:
        r["nombre"] = v.texto(datos.get("nombre"), "el nombre", 60, obligatorio=True)
        igual = Bodega.objects.filter(empresa_id=request.user.empresa_id, nombre__iexact=r["nombre"])
        if igual.exclude(pk=b.pk if b else None).exists():
            raise Aviso("Ya tienes una bodega con ese nombre.", 409)
    for campo, nombre in (("direccion", "la dirección"), ("comuna", "la comuna")):
        if campo in datos:
            r[campo] = v.texto(datos[campo], nombre)
    return r


@solo(ADMIN)
def crear_bodega(request, datos):
    b = Bodega.objects.create(empresa_id=request.user.empresa_id, **_datos_bodega(request, datos))
    return {k: getattr(b, k) for k in CAMPOS_BODEGA}, 201


@solo(ADMIN)
def cambiar_bodega(request, datos, pk):
    with transaction.atomic():
        Empresa.objects.select_for_update(no_key=True).get(pk=request.user.empresa_id)
        b = _mio(Bodega, request, pk, "Esa bodega")
        cambios = _datos_bodega(request, datos, b)
        if "activa" in datos:
            cambios["activa"] = v.si_no(datos["activa"], "activa")
        if cambios.get("activa") is False:
            if b.tipo == Bodega.DANADOS:
                raise Aviso("Esta bodega la usa el sistema para lo que llega dañado.")
            if Saldo.objects.filter(bodega=b).exclude(cantidad=0).exists():
                raise Aviso("Todavía hay stock en esta bodega.", 409)
            if Documento.objects.filter(bodega=b, estado=Documento.PENDIENTE).exists():
                raise Aviso("Todavía hay pedidos, compras o un conteo abiertos en esta bodega.", 409)
            otras = Bodega.objects.filter(empresa_id=b.empresa_id, activa=True, tipo=Bodega.NORMAL)
            if not otras.exclude(pk=b.pk).exists():
                raise Aviso("Necesitas al menos una bodega activa.")
        _cambiar(request, b, cambios)
    return {k: getattr(b, k) for k in CAMPOS_BODEGA}


CAMPOS_USUARIO = ("id", "nombre", "email", "rol", "activo", "last_login")


@solo(ADMIN)
def ver_usuarios(request, datos):
    return {"filas": list(Usuario.objects.filter(empresa_id=request.user.empresa_id)
                          .order_by("nombre").values(*CAMPOS_USUARIO))}


def _rol(valor):
    return v.opcion(valor, dict(Usuario.ROLES), "Elige qué puede hacer este usuario.")


@solo(ADMIN)
def crear_usuario(request, datos):
    u = Usuario(empresa_id=request.user.empresa_id, email=_correo(datos.get("email")),
                nombre=v.texto(datos.get("nombre"), "el nombre", 80, True), rol=_rol(datos.get("rol")))
    u.set_password(_clave_nueva(datos.get("clave"), u))
    if Usuario.objects.filter(email=u.email).exists():
        raise Aviso("Ese correo ya tiene una cuenta.", 409)
    u.save()
    _anotar(request, "creado", u, despues={"rol": u.rol})
    return {k: getattr(u, k) for k in CAMPOS_USUARIO}, 201


@solo(ADMIN)
def cambiar_usuario(request, datos, pk):
    with transaction.atomic():
        Empresa.objects.select_for_update(no_key=True).get(pk=request.user.empresa_id)
        u = _mio(Usuario, request, pk, "Ese usuario")
        cambios = {}
        if "nombre" in datos:
            cambios["nombre"] = v.texto(datos["nombre"], "el nombre", 80, True)
        if "rol" in datos:
            cambios["rol"] = _rol(datos["rol"])
        if "activo" in datos:
            cambios["activo"] = v.si_no(datos["activo"], "activo")
        deja_admin = cambios.get("rol", u.rol) != ADMIN or not cambios.get("activo", u.activo)
        otros = Usuario.objects.filter(empresa_id=u.empresa_id, rol=ADMIN, activo=True)
        if u.es_admin and u.activo and deja_admin and not otros.exclude(pk=u.pk).exists():
            raise Aviso("Debe quedar al menos un administrador activo.", 409)
        _cambiar(request, u, cambios)
        if datos.get("clave"):
            u.set_password(_clave_nueva(datos["clave"], u))
            u.save(update_fields=["password"])
            _anotar(request, "clave", u)
            if u.pk == request.user.pk:
                update_session_auth_hash(request, u)
    return {k: getattr(u, k) for k in CAMPOS_USUARIO}


CAMPOS_EMPRESA = ("nombre", "rut", "giro", "direccion", "comuna", "vende_sin_stock", "usa_pedidos",
                  "usa_lotes", "dias_aviso", "bodega_ajusta", "tolerancia_conteo", "minutos_bloqueo")


@solo(ADMIN)
def ver_empresa(request, datos):
    return {k: getattr(request.user.empresa, k) for k in CAMPOS_EMPRESA}


@solo(ADMIN)
def cambiar_empresa(request, datos):
    c = {}
    if "nombre" in datos:
        c["nombre"] = v.texto(datos["nombre"], "el nombre", 120, True)
    if "rut" in datos:
        c["rut"] = _rut(datos["rut"])
    for campo in ("giro", "direccion", "comuna"):
        if campo in datos:
            c[campo] = v.texto(datos[campo], campo)
    for campo in ("vende_sin_stock", "bodega_ajusta", "usa_pedidos", "usa_lotes"):
        if campo in datos:
            c[campo] = v.si_no(datos[campo], campo)
    # Desligar esconde as telas: não pode sobrar nada preso atrás delas.
    e = request.user.empresa
    if c.get("usa_pedidos") is False and _abiertos(e.pk).exists():
        raise Aviso("Todavía hay pedidos o compras pendientes. Ciérralos o anúlalos primero.", 409)
    if c.get("usa_lotes") is False:
        n = Producto.objects.filter(empresa=e, controla_lote=True).count()
        if n:
            raise Aviso(f"Hay {n} productos con vencimiento. Quítaselo a cada uno en su ficha primero.", 409)
    if "dias_aviso" in datos:
        c["dias_aviso"] = v.entero(datos["dias_aviso"], "los días")
        if c["dias_aviso"] > 365:
            raise Aviso("El aviso puede ser de hasta 365 días.")
    if "tolerancia_conteo" in datos:
        c["tolerancia_conteo"] = v.numero(datos["tolerancia_conteo"] or 0, "la tolerancia")
    if "minutos_bloqueo" in datos:
        c["minutos_bloqueo"] = v.entero(datos["minutos_bloqueo"], "los minutos")
        if c["minutos_bloqueo"] > 1440:
            raise Aviso("El bloqueo puede ser de hasta 1.440 minutos.")
    _cambiar(request, request.user.empresa, c)
    return ver_empresa(request, datos)


# ---------------------------------------------------------------- tela


_archivos = {}
# wasm-unsafe-eval: só para o leitor de código dos aparelhos que não têm um próprio (iPhone).
CSP = ("default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' data:; object-src 'none'; "
       "base-uri 'none'; form-action 'self'; frame-ancestors 'none'")
TIPOS = {".js": "text/javascript", ".webmanifest": "application/manifest+json", ".wasm": "application/wasm",
         ".woff2": "font/woff2"}


def _cargar():
    """Monta tudo à parte e troca de uma vez: outro pedido nunca vê a lista pela metade."""
    global _archivos
    r = {}
    for f in settings.WEB.rglob("*"):
        if f.is_file():
            tipo = TIPOS.get(f.suffix) or mimetypes.guess_type(f.name)[0] or "application/octet-stream"
            r[f.relative_to(settings.WEB).as_posix()] = (f.read_bytes(), tipo)
    # O sw.js recebe a lista de arquivos e uma versão que muda sozinha quando qualquer um deles muda.
    crudo, tipo = r["sw.js"]
    version = hashlib.sha256(b"".join(n.encode() + c for n, (c, _) in sorted(r.items()))).hexdigest()[:12]
    guarda = ["/"] + ["/" + n for n in sorted(r) if n not in ("sw.js", "index.html") and not n.startswith("lib/")]
    crudo = crudo.replace(b"__VERSION__", version.encode()).replace(b"['__ARCHIVOS__']", json.dumps(guarda).encode())
    r["sw.js"] = (crudo, tipo)
    _archivos = r


def web(request, archivo="index.html"):
    """Serve a pasta web da memória. Só entrega o que existe nela."""
    if settings.DEBUG or not _archivos:
        _cargar()
    archivos = _archivos
    if archivo not in archivos or request.method not in ("GET", "HEAD"):
        raise Http404
    contenido, tipo = archivos[archivo]
    r = HttpResponse(contenido, content_type=f"{tipo}; charset=utf-8" if "text" in tipo else tipo)
    r["Cache-Control"] = "no-cache"
    r["Content-Security-Policy"] = CSP
    r["Permissions-Policy"] = "camera=(self), microphone=(), geolocation=()"
    return r


urlpatterns = [
    path("api/yo", ruta(GET=yo, PATCH=cambiar_yo)),
    path("api/entrar", ruta(POST=entrar)),
    path("api/salir", ruta(POST=salir)),
    path("api/cuenta", ruta(POST=crear_cuenta)),
    path("api/desbloquear", ruta(POST=desbloquear)),
    path("api/inicio", ruta(GET=inicio)),
    path("api/productos", ruta(GET=ver_productos, POST=crear_producto)),
    path("api/productos/<int:pk>", ruta(GET=ver_producto, PATCH=cambiar_producto)),
    path("api/productos/<int:pk>/historial", ruta(GET=ver_historial)),
    path("api/categorias", ruta(GET=ver_categorias)),
    path("api/codigo/<path:codigo>", ruta(GET=ver_codigo)),
    path("api/documentos", ruta(GET=ver_documentos, POST=crear_documento)),
    path("api/documentos/<int:pk>", ruta(GET=ver_documento, PATCH=cambiar_documento)),
    path("api/documentos/<int:pk>/anular", ruta(POST=anular_documento)),
    path("api/documentos/<int:pk>/devolver", ruta(POST=devolver_documento)),
    path("api/documentos/<int:pk>/entregar", ruta(POST=entregar_documento)),
    path("api/sync", ruta(GET=sincronizar)),
    path("api/conteos", ruta(GET=ver_conteos, POST=abrir_conteo)),
    path("api/conteos/<int:pk>", ruta(GET=ver_conteo)),
    path("api/conteos/<int:pk>/contar", ruta(POST=contar)),
    path("api/conteos/<int:pk>/revision", ruta(GET=revisar_conteo)),
    path("api/conteos/<int:pk>/cerrar", ruta(POST=cerrar_conteo)),
    path("api/conteos/<int:pk>/descartar", ruta(POST=descartar_conteo)),
    path("api/pasillos", ruta(GET=ver_pasillos)),
    path("api/importar", ruta(POST=importar_excel)),
    path("api/planilla/<slug:tipo>.xlsx", planilla),
    path("api/contactos", ruta(GET=ver_contactos, POST=crear_contacto)),
    path("api/contactos/<int:pk>", ruta(PATCH=cambiar_contacto)),
    path("api/bodegas", ruta(GET=ver_bodegas, POST=crear_bodega)),
    path("api/bodegas/<int:pk>", ruta(PATCH=cambiar_bodega)),
    path("api/usuarios", ruta(GET=ver_usuarios, POST=crear_usuario)),
    path("api/usuarios/<int:pk>", ruta(PATCH=cambiar_usuario)),
    path("api/empresa", ruta(GET=ver_empresa, PATCH=cambiar_empresa)),
    path("", web),
    path("<path:archivo>", web),
]
