"""O caminho de um pedido: quem chama, o que mandou, o que recebe de volta.

Cada área declara seus endereços assim:

    @admin
    def crear_bodega(request, datos): ...

    rutas = [path("bodegas", ruta(GET=ver_bodegas, POST=crear_bodega))]
"""
import json
import time

from django.core.exceptions import RequestDataTooBig
from django.db import DataError, IntegrityError
from django.http import HttpResponse, JsonResponse

from ..models import Usuario
from . import validar as v
from .base import Json
from .idioma import t, usar_el_de
from .validar import Aviso

PAGINA = 50


def responder(datos, estado=200):
    r = JsonResponse(datos, encoder=Json, status=estado)
    r["Cache-Control"] = "no-store"
    return r


def solo(*roles, abierta=False, sin_bloqueo=False, callado=False, puerta=None):
    """Quem pode chamar. `callado`: o aparelho pede sozinho, então não conta como atividade da pessoa.

    `puerta`: entra-se por ela, não pela sessão do navegador. Diz quem é, ou recusa.
    """

    def marca(f):
        f.roles, f.abierta, f.sin_bloqueo, f.callado, f.puerta = roles, abierta, sin_bloqueo, callado, puerta
        return f

    return marca


admin = solo(Usuario.ADMIN)
mueve = solo(Usuario.ADMIN, Usuario.BODEGA)
todos = solo()  # qualquer um que entrou, também quem só consulta


def ruta(**metodos):
    """Cada função diz quem pode chamá-la. Sem isso o servidor nem liga."""
    for f in metodos.values():
        if not hasattr(f, "roles"):
            raise TypeError(f"{f.__module__}.{f.__name__} não diz quem pode chamar")

    def vista(request, **kw):
        usar_el_de(request)
        f = metodos.get(request.method)
        if not f:
            return responder({"error": t("Método no permitido.")}, 405)
        try:
            if f.puerta:
                f.puerta(request, kw.pop("llave", None))
            elif not f.abierta:
                comprobar(request, f.sin_bloqueo, f.callado)
                if f.roles and request.user.rol not in f.roles:
                    raise Aviso("No tienes permiso para hacer esto.", 403)
            r = f(request, request.GET if request.method == "GET" else _cuerpo(request), **kw)
        except Aviso as a:
            return responder({"error": a.texto, "codigo": a.codigo, **a.datos}, a.estado)
        except DataError:  # um valor que o banco não aceita
            return responder({"error": t("No se entendió el pedido."), "codigo": ""}, 400)
        except IntegrityError:
            # Dois pedidos iguais no mesmo instante: o banco segurou o segundo.
            return responder({"error": t("Alguien guardó lo mismo recién. Recarga y revisa."), "codigo": "choque"}, 409)
        if isinstance(r, HttpResponse):  # um arquivo para baixar
            return r
        return responder(*r) if isinstance(r, tuple) else responder(r)

    vista.metodos = metodos
    # Quem vem com chave não traz a cookie, e é da cookie que essa defesa cuida.
    vista.csrf_exempt = all(f.puerta for f in metodos.values())
    return vista


def _cuerpo(request):
    archivo = None
    try:
        if request.content_type == "multipart/form-data":
            archivo = request.FILES.get("archivo")
            datos = json.loads(request.POST.get("datos") or "{}")
        else:
            datos = json.loads(request.body or b"{}")
        texto = json.dumps(datos, ensure_ascii=False)
        texto.encode()  # metade de emoji não é texto válido
        if "\\u0000" in texto:  # o banco não guarda o byte nulo
            datos = None
    except RequestDataTooBig:
        raise Aviso("Es demasiado de una vez. Sepáralo en partes.", 413) from None
    except (ValueError, RecursionError):
        datos = None
    if not isinstance(datos, dict):
        raise Aviso("No se entendió el pedido.")
    datos.pop("archivo", None)
    return {**datos, "archivo": archivo} if archivo else datos


def comprobar(request, sin_bloqueo=False, callado=False):
    """Entrou, é a mesma pessoa desta aba e a sessão não está bloqueada."""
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


def pagina(datos):
    """Quantas linhas saltar."""
    n = v.entero(datos.get("pagina") or 0, "la página")
    if n > 10000:
        raise Aviso("Esa página no existe.", 404)
    return n * PAGINA


def con_mas(filas, total=None):
    """Pede-se uma linha a mais que a página: se ela veio, há outra página. O total vai só na primeira."""
    r = {"filas": filas[:PAGINA], "hay_mas": len(filas) > PAGINA}
    return r if total is None else {**r, "total": total}


def sin_csrf(request, reason=""):
    usar_el_de(request)
    return responder({"error": t("La página quedó vieja. Recárgala y prueba de nuevo."), "codigo": "csrf"}, 403)
