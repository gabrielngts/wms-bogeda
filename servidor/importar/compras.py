"""Compras que já chegaram. Cada fatura vira uma entrada, e a mesma fatura não entra duas vezes."""
from decimal import ROUND_HALF_UP, Decimal

from ..models import Contacto, Documento, Linea
from ..nucleo import rut
from ..nucleo import validar as v
from ..nucleo.idioma import t
from ..nucleo.validar import Aviso
from ..stock.lectura import leer_lote, lotes_de
from . import archivo as celda
from .comun import CODIGO, cuando, dia_de, documentos, mapas, producto_de, semilla_de, ya_importado

# campo -> (nome na tela, títulos que costumam aparecer nas planilhas)
CAMPOS = {
    "codigo": ("Código o SKU", CODIGO),
    "cantidad": ("Cantidad", "cantidad cant unidades recibidas cantidadrecibida cantidadcomprada quantidade qtd qty quantity received"),
    "costo": ("Costo sin IVA", "costo costoneto costounitario neto precioneto preciounitario preciocompra custo custounitario precodecusto cost unitcost unitprice"),
    "proveedor": ("Proveedor", "proveedor rutproveedor razonsocial fornecedor supplier vendor"),
    "externo": ("Factura N°", "factura nfactura numerofactura nrofactura folio documento guia fatura nota notafiscal invoice invoicenumber"),
    "lote": ("Lote", "lote nlote numerolote batch lot batchnumber lotnumber"),
    "vencimiento": ("Vence", "vence vencimiento fechavencimiento caducidad validade expiry expirydate expires expirationdate"),
}
OBLIGATORIOS = ("codigo", "cantidad")
MAX_FACTURAS = 100
TITULO = "Compras"
EJEMPLO = [["codigo", "cantidad", "costo", "proveedor", "externo", "lote", "vencimiento"],
           ["7800001000019", 24, 1150, "Distribuidora Sur", "45910", "L-204", "31-12-2027"],
           ["ACE01", 12, 1150, "Distribuidora Sur", "45910", "", ""]]


def leer(empresa, usuario, bodega, filas, datos, grabar):
    mapa, dia, contactos = mapas(empresa), dia_de(datos, "Solo se importan compras de los últimos 30 días."), _Contactos(empresa)
    problemas, facturas, lotes, rotas = [], {}, {}, set()
    conocidos = lotes_de(mapa[0].values())
    for n, f in filas:
        llave = None
        try:
            llave = contactos.llave(f.get("proveedor")), v.texto(celda.como_texto(f.get("externo")), "el número de documento", 40)
            x = _fila(f, mapa, dia, lotes, conocidos)
            de = facturas.setdefault(llave, {"lineas": {}, "huella": [], "filas": []})
            de["huella"].append([str(f.get(k)) for k in ("codigo", "cantidad", "costo", "lote", "vencimiento")])
            de["filas"].append(n)
            # O mesmo produto e lote em duas linhas da mesma fatura é uma linha só, com o custo médio.
            suma = de["lineas"].setdefault((x["p"].pk, x["lote"]), {**x, "n": Decimal(0), "total": Decimal(0)})
            suma["n"] += x["n"]
            suma["total"] += x["total"]
        except Aviso as a:
            problemas.append({"fila": n, "texto": a.texto})
            if llave and llave[1]:  # sem número não se sabe que linhas são da mesma fatura
                rotas.add(llave)
    # Uma fatura entra inteira ou não entra. Pela metade ela já contaria como registrada, e o que faltou não entraria mais.
    for llave in rotas & set(facturas):
        problemas += [{"fila": n, "texto": t("otra fila de la misma factura tiene un problema")} for n in facturas.pop(llave)["filas"]]
    if len(facturas) > MAX_FACTURAS:
        raise Aviso("Son demasiadas facturas. Sepáralo en archivos de 100 facturas.")
    nuevas, ya, previos = [], 0, []
    for (quien, externo), de in facturas.items():
        de["semilla"], docs = ya_importado(empresa, semilla_de(empresa, bodega, dia, datos, ["compra", quien, externo, sorted(de["huella"])]))
        contacto = contactos.de.get(quien)
        if externo and (contacto or not quien) and datos.get("confirmar") is not True:
            docs = docs or list(Documento.objects.filter(
                empresa=empresa, contacto=contacto, externo=externo, motivo="COMPRA", estado__in=[Documento.CERRADO, Documento.PENDIENTE])[:5])
        if docs:
            ya += 1
            previos += docs
        else:
            nuevas.append((quien, externo, de))
    lineas = [x for _, _, de in nuevas for x in de["lineas"].values()]
    faltan = {quien for quien, _, _ in nuevas if quien and quien not in contactos.de}
    r = {"correctos": sum(len(de["filas"]) for _, _, de in nuevas), "compras": len(nuevas),
         "productos": len({x["p"].pk for x in lineas}), "unidades": sum(x["n"] for x in lineas),
         "total": v.redondear(sum((x["total"] for x in lineas), Decimal(0))),
         "proveedores_nuevos": sorted(contactos.nombres[q] for q in faltan)[:50], "ya_importados": ya, "problemas": problemas,
         "documentos_previos": [{"id": d.pk, "tipo": d.tipo, "numero": d.numero} for d in previos[:50]]}
    if not grabar or not nuevas:
        return r
    r["documentos"] = []
    for quien, externo, de in nuevas:
        contacto = contactos.asegurar(quien)
        r["documentos"] += documentos(
            usuario, bodega, "ENTRADA", "COMPRA",
            [{"producto": x["p"].pk, "cantidad": str(x["n"]), "costo": str((x["total"] / x["n"]).quantize(v.DIEZMIL, ROUND_HALF_UP)),
              "lote": x["lote"], "vencimiento": x["vence"] and x["vence"].isoformat()} for x in de["lineas"].values()],
            de["semilla"], datos.get("nota"), contacto=contacto and contacto.pk, externo=externo, confirmar=True, **cuando(dia))
    return {**r, "hecho": True}


def _fila(f, mapa, dia, lotes, conocidos):
    p, factor = producto_de(mapa, celda.codigo(f.get("codigo")))
    cantidad, costo = celda.numero(f.get("cantidad")) or Decimal(0), celda.plata(f.get("costo"))
    if not p.activo:
        raise Aviso(t("{nombre} está desactivado", nombre=p.nombre))
    if cantidad < 0:
        raise Aviso("cantidad negativa: registra la devolución aparte")
    cantidad = (cantidad * factor).quantize(v.MIL, ROUND_HALF_UP)
    if not cantidad:
        raise Aviso("cantidad vacía")
    v.enteras(p, cantidad)
    costo = p.costo if costo is None else celda.no_negativo(costo, "el costo") / factor
    # O mesmo exame de quem registra à mão: que lote é, e se já não chegou vencido.
    x = Linea(producto=p, hecha=cantidad, lote=v.texto(celda.como_texto(f.get("lote")), "el lote", 40))
    vence = celda.fecha(f.get("vencimiento")) if p.controla_lote else None
    leer_lote(Documento(), x, {"vencimiento": vence and vence.isoformat()}, {"vencido": True}, conocidos)
    if x.vencimiento and x.vencimiento < dia:
        raise Aviso(t("{nombre} llegó vencido: regístralo con una entrada", nombre=p.nombre))
    if lotes.setdefault((p.pk, x.lote), x.vencimiento) != x.vencimiento:
        raise Aviso(t("el lote {lote} aparece con dos vencimientos", lote=x.lote))
    return {"p": p, "n": cantidad, "total": cantidad * costo, "lote": x.lote, "vence": x.vencimiento}


class _Contactos:
    """Quem vendeu: por RUT ou por nome. O que não existe se cria ao gravar, e o resumo avisa antes."""

    def __init__(self, empresa):
        self.empresa, self.nombres = empresa, {}
        self.de = {c.nombre.lower(): c for c in Contacto.objects.filter(empresa=empresa)}
        self.por_rut = {c.rut: c for c in self.de.values() if c.rut}

    def llave(self, crudo):
        """O nome em minúsculas: o mesmo antes e depois de criá-lo."""
        texto = v.texto(celda.como_texto(crudo), "el proveedor", 120)
        try:
            suyo = rut.normalizar(texto)
        except ValueError:
            pass
        else:
            if suyo not in self.por_rut:
                raise Aviso(t("no hay un proveedor con el RUT {rut}. Impórtalo primero", rut=suyo))
            texto = self.por_rut[suyo].nombre
        llave = texto.lower()
        c = self.de.get(llave)
        if c and not c.activo:
            raise Aviso(t("{nombre} está desactivado", nombre=c.nombre))
        self.nombres[llave] = texto
        return llave

    def asegurar(self, llave):
        if not llave:
            return None
        c = self.de.get(llave)
        if not c:
            c = self.de[llave] = Contacto.objects.create(empresa=self.empresa, nombre=self.nombres[llave], es_proveedor=True)
        elif not c.es_proveedor:
            c.es_proveedor = True
            c.save(update_fields=["es_proveedor"])
        return c
