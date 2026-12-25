"""Confere que o saldo é a soma dos movimentos. Para rodar toda noite."""
import sys

from django.core.management.base import BaseCommand

from servidor.stock.consultas import auditoria


class Command(BaseCommand):
    help = "Compara o saldo com a soma dos movimentos. Sai com erro se algo não bater."

    def handle(self, **_):
        malas = auditoria()
        for f in malas:
            self.stderr.write(
                f"producto {f['producto']} bodega {f['bodega']} lote «{f['lote']}»: "
                f"saldo {f['saldo']}, movimientos {f['movimientos']}"
            )
        if malas:
            sys.exit(1)
        self.stdout.write("Saldo e movimentos batem.")
