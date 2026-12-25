"""Entrar, sair, criar a conta, PIN e senha própria."""
import hashlib
import hmac
import ipaddress
import secrets
import time
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.contrib.auth.hashers import check_password, make_password
from django.db import transaction
from django.db.models import Count
from django.middleware.csrf import get_token
from django.urls import path
from django.utils import timezone

from ..conteo.api import abiertos
from ..models import Bodega, Empresa, Intento, Registro, Usuario
from ..nucleo import validar as v
from ..nucleo.base import anotar, ver
from ..nucleo.http import comprobar, ruta, solo, todos
from ..nucleo.idioma import IDIOMAS, t
from ..nucleo.validar import Aviso
from ..nucleo.version import instalacion, programa

FALLOS, ESPERA = 5, timedelta(minutes=15)


def quien(u):
    """A pessoa, a empresa e as bodegas: o que toda tela precisa saber."""
    e, bodegas = u.empresa, {Bodega.NORMAL: [], Bodega.DANADOS: []}
    for b in Bodega.objects.filter(empresa=e, activa=True):
        bodegas[b.tipo].append({"id": b.pk, "nombre": b.nombre})
    return {
        "usuario": {**ver(u, ("id", "nombre", "email", "rol", "idioma")), "tiene_pin": bool(u.pin)},
        "empresa": {**ver(e, ("nombre", "iva", "minutos_bloqueo", "vende_sin_stock", "usa_pedidos", "usa_lotes",
                              "dias_aviso")), "puede_ajustar": u.puede_ajustar},
        "bodegas": bodegas[Bodega.NORMAL], "danados": next(iter(bodegas[Bodega.DANADOS]), None),
        "conteos": abiertos(u),
    }


def _yo(request):
    get_token(request)
    u = request.user
    if not u.is_authenticated:
        return {"usuario": None, "alta": _alta(), "sistema": programa()}
    if "codigo" not in request.session:  # entrou antes de existir o código
        _marcar(request, u, "sesion")
    return {**quien(u), "sistema": {**programa(), "instalacion": instalacion(u.empresa_id),
                                    "sesion": request.session["codigo"]}}


def _marcar(request, usuario, accion):
    """O código que a pessoa lê no rodapé e dita ao suporte. É outro, nunca o da cookie."""
    request.session["codigo"] = secrets.token_hex(3).upper()
    p = programa()
    anotar(usuario, accion, usuario, despues={"sesion": request.session["codigo"], "version": f"{p['version']} {p['hash']}"})


@solo(abierta=True)
def yo(request, datos):
    if request.user.is_authenticated:
        comprobar(request)
    return _yo(request)


# ---------------------------------------------------------------- entrar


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
    resumen = lambda x: hashlib.sha256(x.encode()).hexdigest()  # noqa: E731
    return {resumen(f"{email} {ip}"): FALLOS, resumen(ip): 50, resumen(email): 100}


def _demasiados(topes):
    van = dict(Intento.objects.filter(llave__in=topes, fecha__gt=timezone.now() - ESPERA)
               .values_list("llave").annotate(Count("id")))
    return any(van.get(k, 0) >= tope for k, tope in topes.items())


def _abrir(request, usuario):
    login(request, usuario, backend="django.contrib.auth.backends.ModelBackend")
    request.session["visto"] = time.time()
    request.session["pin_malos"] = 0
    _marcar(request, usuario, "ingreso")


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


# ---------------------------------------------------------------- conta nova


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
    usuario = usuario_nuevo(datos, "tu nombre", empresa=empresa, rol=Usuario.ADMIN)
    with transaction.atomic():
        empresa.save()
        usuario.empresa = empresa
        usuario.save()
        Bodega.objects.create(empresa=empresa, nombre="Central")
        Bodega.objects.create(empresa=empresa, nombre=t("Dañados"), tipo=Bodega.DANADOS)
        _abrir(request, usuario)
    return _yo(request), 201


def usuario_nuevo(datos, campo_nombre, **mas):
    """Conferido e com a senha posta. Falta gravar."""
    u = Usuario(nombre=v.texto(datos.get("nombre"), campo_nombre, 80, True), email=v.correo(datos.get("email")), **mas)
    u.set_password(v.clave_nueva(datos.get("clave"), u))
    if Usuario.objects.filter(email=u.email).exists():
        raise Aviso("Ese correo ya tiene una cuenta.", 409)
    return u


# ---------------------------------------------------------------- PIN e senha própria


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


@todos
def cambiar_yo(request, datos):
    u, pin, clave = request.user, datos.get("pin"), datos.get("clave")
    if "idioma" in datos:
        u.idioma = v.opcion(datos["idioma"], IDIOMAS, "Elige un idioma de la lista.")
        u.save(update_fields=["idioma"])
    if not {"pin", "clave_nueva"} & set(datos):
        return _yo(request)
    if "pin" in datos and not (isinstance(pin, str) and pin.isascii() and pin.isdigit() and len(pin) == 4):
        raise Aviso("El PIN son 4 números.")
    # O PIN também pede a clave: quem acha o aparelho aberto não pode deixar um PIN próprio.
    _es_la_persona(request, isinstance(clave, str) and u.check_password(clave), "Tu clave actual no coincide.")
    if "pin" in datos:
        u.pin = make_password(pin)
        u.save(update_fields=["pin"])
        anotar(u, "pin", u)
    if "clave_nueva" in datos:
        cambiar_clave(request, u, datos["clave_nueva"])
    return _yo(request)


def cambiar_clave(request, u, clave):
    u.set_password(v.clave_nueva(clave, u))
    u.save(update_fields=["password"])
    if u.pk == request.user.pk:
        update_session_auth_hash(request, u)
    anotar(request.user, "clave", u)


rutas = [
    path("yo", ruta(GET=yo, PATCH=cambiar_yo)),
    path("entrar", ruta(POST=entrar)),
    path("salir", ruta(POST=salir)),
    path("cuenta", ruta(POST=crear_cuenta)),
    path("desbloquear", ruta(POST=desbloquear)),
]
