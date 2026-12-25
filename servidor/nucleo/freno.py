"""Contra quem prova senhas ou chaves até acertar: conta os erros de cada lugar e faz esperar."""
import hashlib
import ipaddress
from datetime import timedelta

from django.conf import settings
from django.db.models import Count
from django.utils import timezone

from ..models import Intento
from .validar import Aviso

ESPERA = timedelta(minutes=15)


def origen(request):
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


def resumen(texto):
    """O que se guarda no lugar de um correio, de um endereço ou de uma chave."""
    return hashlib.sha256(texto.encode()).hexdigest()


def frenar(topes):
    """`topes`: {resumo: erros que se aceitam em 15 minutos}."""
    van = dict(Intento.objects.filter(llave__in=topes, fecha__gt=timezone.now() - ESPERA)
               .values_list("llave").annotate(Count("id")))
    if any(van.get(k, 0) >= tope for k, tope in topes.items()):
        raise Aviso("Demasiados intentos. Espera 15 minutos.", 429)


def fallar(topes):
    Intento.objects.filter(fecha__lt=timezone.now() - ESPERA).delete()
    Intento.objects.bulk_create(Intento(llave=k) for k in topes)
