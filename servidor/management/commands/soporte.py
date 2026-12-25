"""Do código que o cliente dita, quem é ele. Aceita o da sessão (3F9A1C) ou o da instalação (K7Q2-9F4M)."""
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from servidor.models import Empresa, Registro, Usuario
from servidor.nucleo.version import clave_de_soporte, instalacion, programa


def _hora(d):
    return timezone.localtime(d).strftime("%d-%m-%Y %H:%M") if d else "nunca"


class Command(BaseCommand):
    help = "Mostra de quem é um código do rodapé."

    def add_arguments(self, parser):
        parser.add_argument("codigo")

    def handle(self, codigo, **_):
        codigo, p = codigo.strip().upper(), programa()
        self.stdout.write(f"Este servidor: {p['version']} · {p['hash']} · {p['fecha']}")
        ingresos = Registro.objects.filter(accion__in=["ingreso", "sesion"], despues__sesion=codigo)
        empresa = next((e for e in Empresa.objects.all() if instalacion(e.pk) == codigo), None)
        if empresa:
            ingresos = Registro.objects.filter(accion__in=["ingreso", "ingreso_fallido"], empresa=empresa)
            self.stdout.write(f"Instalación {codigo}: {empresa.nombre} (empresa {empresa.pk}), "
                              f"{Usuario.objects.filter(empresa=empresa, activo=True).count()} usuarios activos")
            self.stdout.write(f"Chave da tela de parâmetros, só hoje: {clave_de_soporte(empresa.pk)}")
        ingresos = list(ingresos.select_related("empresa", "usuario").order_by("-id")[:10])
        if not empresa and not ingresos:
            raise CommandError(f"Nenhuma sessão nem instalação com o código {codigo}.")
        for r in ingresos:
            quien = f"{r.usuario.nombre} <{r.usuario.email}> {r.usuario.rol}" if r.usuario else "senha errada"
            de = r.despues or {}
            self.stdout.write(f"{_hora(r.fecha)}  {r.empresa.nombre}  {quien}  "
                              f"sessão {de.get('sesion', '-')}  versão {de.get('version', '-')}")
