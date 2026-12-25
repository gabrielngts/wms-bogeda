"""Como um defeito do programa fica escrito: o que falhou, onde, e a quem. É o que `bodega registro` mostra."""
import logging
import re

# O endereço de um enlace vivo leva a chave dentro. O registro se copia e se manda: ela não pode ir junto.
_LLAVE = re.compile(r"bdg_[\w-]+")


class Formato(logging.Formatter):
    def format(self, record):
        return _LLAVE.sub("bdg_***", super().format(record))

    def formatMessage(self, record):
        return super().formatMessage(record) + _quien(getattr(record, "request", None))


def _quien(request):
    """O que ajuda a achar o caso com `bodega soporte`. Só o que já está na memória: o banco pode ser o que falhou."""
    u = getattr(request, "_cached_user", None) or (getattr(request, "llave", None) and request.user)
    if not getattr(u, "pk", None):
        return ""
    sesion = getattr(request.session, "_session_cache", {}).get("codigo", "-")
    return f" [{request.method} empresa {u.empresa_id} usuario {u.pk} sesion {sesion}]"
