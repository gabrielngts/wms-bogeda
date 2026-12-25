"""As chaves com que outro sistema entra. Quem a cria a vê uma vez: aqui fica só o resumo dela.

Três permissões, da menor à maior. ENLACE mostra um relatório só, e por isso pode ir num endereço.
LEER lê todas as fontes. ENVIAR também grava, pelo mesmo caminho da importação.
"""
import secrets
from datetime import timedelta

from django.db import connection, transaction
from django.db.models import F
from django.utils import timezone

from ..models import Llave
from ..nucleo import validar as v
from ..nucleo.base import anotar, mio, turno
from ..nucleo.freno import fallar, frenar, origen, resumen
from ..nucleo.idioma import IDIOMAS, t, usar
from ..nucleo.validar import Aviso

MAXIMO, MALAS = 30, 50
POR_MINUTO = {Llave.LEER: 120, Llave.ENVIAR: 120, Llave.ENLACE: 20}  # um enlace monta o arquivo inteiro cada vez
DURA = {"30": 30, "90": 90, "365": 365, "": None}


@transaction.atomic
def crear(usuario, datos, permiso, **mas):
    """Devolve (chave guardada, texto que se mostra uma vez)."""
    turno(usuario)
    if Llave.objects.filter(empresa_id=usuario.empresa_id, activa=True).count() >= MAXIMO:
        raise Aviso("Ya tienes 30 llaves. Revoca una que no uses.", 409)
    texto = "bdg_" + secrets.token_urlsafe(27)
    dias = DURA[v.opcion(datos.get("dura", "365"), DURA, "Elige cuánto dura la llave.")]
    llave = Llave.objects.create(
        empresa_id=usuario.empresa_id, usuario=usuario, nombre=v.texto(datos.get("nombre"), "el nombre", 60, True),
        prefijo=texto[:8], resumen=resumen(texto), permiso=permiso,
        vence=dias and timezone.localdate() + timedelta(dias), **mas)
    anotar(usuario, "creado", llave, despues={"nombre": llave.nombre, "permiso": permiso})
    return llave, texto


def revocar(usuario, pk):
    llave = mio(usuario, Llave.objects, pk, "Esa llave")
    if llave.activa:
        llave.activa = False
        llave.save(update_fields=["activa"])
        anotar(usuario, "revocada", llave)


def lista(usuario):
    """As que valem primeiro, e as revogadas dos últimos 90 dias."""
    hoy = timezone.localdate()
    suyas = Llave.objects.filter(empresa_id=usuario.empresa_id).exclude(
        activa=False, creada__lt=timezone.now() - timedelta(90)).select_related("usuario")
    return [{
        **{k: getattr(x, k) for k in ("id", "nombre", "prefijo", "permiso", "vence", "creada", "usada", "ip")},
        "quien": x.usuario.nombre, "estado": _estado(x, hoy), "quedan": x.vence and (x.vence - hoy).days,
    } for x in suyas.order_by("-activa", F("usada").desc(nulls_last=True), "-id")]


def _estado(llave, hoy):
    if not llave.activa:
        return "revocada"
    if llave.vence and llave.vence < hoy:
        return "vencida"
    return "activa" if llave.usuario.activo and llave.usuario.es_admin else "parada"


FALLA = {"revocada": "Esta llave se revocó.", "vencida": "Esta llave venció. Crea otra.",
         "parada": "Esta llave se detuvo: quien la creó ya no es administrador."}


def puerta(*permisos):
    """Entra-se com uma chave, nunca com a sessão do navegador. Serve de `puerta` em nucleo/http.py."""

    def entrar(request, llave=None):
        if llave is None:
            tipo, _, llave = request.headers.get("Authorization", "").partition(" ")
            if tipo.lower() != "bearer" or not llave.strip():
                raise Aviso("Falta la llave. Va en la cabecera: Authorization: Bearer TU_LLAVE", 401, "llave")
        ip = origen(request)
        malas = {resumen(f"llave {ip}"): MALAS}
        x = Llave.objects.select_related("usuario__empresa").filter(resumen=resumen(llave.strip())).first()
        if not x:  # só conta contra quem erra: a chave certa entra, ainda que outro da mesma rede erre
            frenar(malas)
            fallar(malas)
            raise Aviso("Esa llave no existe.", 401, "llave")
        pide = request.headers.get("X-Idioma") or request.GET.get("idioma")
        usar(pide if pide in IDIOMAS else x.usuario.idioma)
        estado = _estado(x, timezone.localdate())
        if estado != "activa":
            raise Aviso(FALLA[estado], 401, "llave")
        if x.permiso not in permisos:
            raise Aviso("Esta llave no tiene permiso para esto.", 403, "permiso")
        if _anotar_uso(x, ip) > POR_MINUTO[x.permiso]:
            raise Aviso(t("Son demasiados pedidos: hasta {n} por minuto.", n=POR_MINUTO[x.permiso]), 429, "rapido")
        request.user, request.llave = x.usuario, x

    return entrar


def _anotar_uso(llave, ip):
    """Quantos pedidos vão neste minuto. Conta-se na própria linha, num comando só."""
    with connection.cursor() as c:
        c.execute("""update llave set usada = now(), ip = %s, minuto = date_trunc('minute', now()),
                            van = case when minuto = date_trunc('minute', now()) then van + 1 else 1 end
                      where id = %s returning van""", [ip, llave.pk])
        return c.fetchone()[0]
