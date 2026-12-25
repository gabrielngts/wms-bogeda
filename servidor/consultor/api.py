"""O consultor: uma pergunta escrita, uma resposta com os dados de agora ou com o passo a passo."""
from django.urls import path

from ..nucleo import validar as v
from ..nucleo.http import ruta, todos
from .respuestas import responder, sugerencias


@todos
def preguntar(request, datos):
    """Sem pergunta, com o que começar."""
    q, u = v.texto(datos.get("q"), "la pregunta", 200), request.user
    if not q:
        return {"opciones": sugerencias(u, v.texto(datos.get("pantalla"), "la pantalla", 40))}
    producto = v.entero(datos["producto"], "el producto") if datos.get("producto") else None
    return responder(u, q, v.texto(datos.get("antes"), "la pregunta", 200), producto, datos.get("elegido") == "1")


rutas = [path("consultor", ruta(GET=preguntar))]
