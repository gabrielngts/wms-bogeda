"""Fornecedores e clientes. Importar de novo atualiza: o mesmo RUT, ou o mesmo nome, é o mesmo contato."""
from ..catalogo.contactos import FORMA
from ..models import Contacto, Registro
from ..nucleo import validar as v
from ..nucleo.idioma import t
from ..nucleo.validar import Aviso
from . import archivo as celda

# campo -> (nome na tela, títulos que costumam aparecer nas planilhas)
CAMPOS = {
    "nombre": ("Nombre", "nombre razonsocial cliente proveedor contacto empresa nome razaosocial fornecedor name company companyname customer supplier vendor"),
    "rut": ("RUT", "rut rutempresa rutcliente rutproveedor identificacion taxid cnpj"),
    "es_proveedor": ("Es proveedor", "esproveedor efornecedor issupplier isvendor"),
    "es_cliente": ("Es cliente", "escliente ecliente iscustomer"),
    "giro": ("Giro", "giro rubro actividad ramo atividade lineofbusiness industry"),
    "direccion": ("Dirección", "direccion domicilio calle endereco rua address street"),
    "comuna": ("Comuna", "comuna ciudad localidad municipio cidade district city"),
    "telefono": ("Teléfono", "telefono fono celular movil whatsapp telefone phone mobile phonenumber"),
    "email": ("Correo", "correo email correoelectronico mail emailaddress"),
}
OBLIGATORIOS = ("nombre",)
TITULO = "Proveedores y clientes"
EJEMPLO = [["nombre", "rut", "es_proveedor", "es_cliente", "telefono", "email", "comuna"],
           ["Distribuidora Sur", "76543210-3", "Sí", "No", "+56 9 1234 5678", "ventas@ejemplo.cl", "Santiago"]]
TEXTOS = ("nombre", "rut", "giro", "direccion", "comuna", "telefono", "email")
PAPELES = ("es_proveedor", "es_cliente")


def leer(empresa, usuario, bodega, filas, datos, grabar):
    suyos = list(Contacto.objects.filter(empresa=empresa))
    por_rut, por_nombre = {c.rut: c for c in suyos if c.rut}, {c.nombre.lower(): c for c in suyos}
    # Uma lista de clientes não costuma dizer que são clientes: quem importa diz.
    papel = "es_" + str(datos.get("papel") or "")
    problemas, buenas, vistos = [], [], {}
    for n, f in filas:
        try:
            buenas.append(_fila(n, f, por_rut, por_nombre, papel, vistos))
        except Aviso as a:
            problemas.append({"fila": n, "texto": a.texto})
    nuevos = sum(c.pk is None for c, _ in buenas)
    r = {"correctos": len(buenas), "nuevos": nuevos, "actualizados": len(buenas) - nuevos, "problemas": problemas,
         "muestra": [{"nombre": d.get("nombre", c.nombre), "rut": d.get("rut", c.rut)} for c, d in buenas[:3]]}
    if not grabar or not buenas:
        return r
    registros, cambiados = [], []
    for c, d in buenas:
        antes = {k: getattr(c, k) for k in d if getattr(c, k) != d[k]}
        for k in antes:
            setattr(c, k, d[k])
        if c.pk and antes:
            cambiados.append(c)
            registros.append(Registro(empresa=empresa, usuario=usuario, accion="importar", objeto="contacto",
                                      objeto_id=c.pk, antes=antes, despues={k: d[k] for k in antes}))
        c.empresa = empresa
    Contacto.objects.bulk_create([c for c, _ in buenas if c.pk is None], batch_size=500)
    Contacto.objects.bulk_update(cambiados, [*TEXTOS, *PAPELES], batch_size=500)
    Registro.objects.bulk_create(registros, batch_size=500)
    return {**r, "hecho": True, "documentos": []}


def _fila(n, f, por_rut, por_nombre, papel, vistos):
    """Devolve (contato, o que esta linha traz). Uma célula vazia não apaga o que já havia."""
    d = {k: " ".join(celda.como_texto(f.get(k)).split()) for k in TEXTOS}
    d = v.campos({k: x for k, x in d.items() if x}, **{k: FORMA[k] for k in TEXTOS})
    nombre = d.get("nombre", "").lower()
    por_su_rut, por_su_nombre = por_rut.get(d.get("rut")), por_nombre.get(nombre)
    if por_su_rut and por_su_nombre and por_su_rut is not por_su_nombre:
        raise Aviso(t("el RUT es de {uno} y el nombre es de {otro}", uno=por_su_rut.nombre, otro=por_su_nombre.nombre))
    c = por_su_rut or por_su_nombre
    if not c and not nombre:
        raise Aviso("falta el nombre")
    if c and not c.activo:
        raise Aviso(t("{nombre} está desactivado", nombre=c.nombre))
    c = c or Contacto()
    for k in PAPELES:
        dice = celda.si_no(f.get(k))
        d[k] = getattr(c, k) or k == papel if dice is None else dice
    if not (d["es_proveedor"] or d["es_cliente"]):
        raise Aviso("no dice si es proveedor o cliente")
    for llave in (d.get("rut"), nombre, c.pk):
        if llave and vistos.setdefault(llave, n) != n:
            raise Aviso(t("{campo} repetido, ya está en la fila {n}", campo=t("contacto"), n=vistos[llave]))
    return c, d
