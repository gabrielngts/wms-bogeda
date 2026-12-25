// Contatos, bodegas e usuários: uma lista, e o mesmo formulário para criar e para editar.
import { avisar } from '../../base/avisos.js';
import { h, icono } from '../../base/elementos.js';
import { cuando, juntar, llano, ROL, varios } from '../../base/formato.js';
import { formulario } from '../../base/formularios.js';
import { t } from '../../base/idioma.js';
import { cabeza } from '../../base/partes.js';
import { api } from '../../base/servidor.js';
import { tabla } from '../../base/tabla.js';
import { ciclo } from '../../local/ciclo.js';
import { recargar } from '../../marco/sesion.js';

/** `campos(x)`: os do formulário, com `x` nulo ao criar. `columnas`: as da tabela, como em base/tabla.js. */
const mantenedor = ({ titulo, dibujo, ruta, uno, cosas, campos, columnas, vive, nuevo = t('Nuevo') }) => async () => {
  const { filas } = await api('GET', ruta);
  const abrir = async (x) => {
    const g = await formulario(x ? x.nombre : uno, campos(x).filter(Boolean), x, (d) => api(x ? 'PATCH' : 'POST', ruta + (x ? '/' + x.id : ''), d));
    if (!g) return;
    avisar(t('Guardado.'));
    ciclo({ contactos: true });
    recargar();
  };
  const { nodo, fila } = tabla(columnas, (x) => ({ class: vive(x) ? '' : 'anulado', onclick: () => abrir(x) }));
  const nodos = filas.map(fila), pie = h('div.pie-lista', null, varios(filas.length, ...cosas));
  nodo.append(...nodos);
  const busca = filas.length > 10 && h('input', { type: 'search', placeholder: t('Buscar'), 'aria-label': t('Buscar'), oninput: () => {
    const palabras = llano(busca.value).split(' ');
    filas.forEach((x, i) => {
      const suyo = llano(Object.values(x).filter((dato) => typeof dato === 'string').join(' '));
      nodos[i].hidden = !palabras.every((p) => suyo.includes(p));
    });
    pie.textContent = varios(nodos.filter((n) => !n.hidden).length, ...cosas);
  } });
  return h('div', null,
    cabeza(titulo, { volver: '#/mas', dibujo, acciones: h('button.principal', { onclick: () => abrir(null) }, icono('mas1'), nuevo) }),
    busca && h('div.filtros', null, h('div.buscador', null, icono('buscar'), busca)),
    filas.length ? [nodo, pie] : h('p.nota', null, t('Todavía no hay ninguno.')));
};

export const contactos = mantenedor({
  titulo: t('Proveedores y clientes'), dibujo: 'contactos', ruta: 'contactos', uno: t('Contacto nuevo'), cosas: ['contacto', 'contactos'],
  campos: (x) => [
    { k: 'nombre', nombre: t('Nombre'), maximo: 120 },
    { k: 'rut', nombre: t('RUT (opcional)'), maximo: 20 },
    { k: 'es_proveedor', nombre: t('Es proveedor'), si_no: true },
    { k: 'es_cliente', nombre: t('Es cliente'), si_no: true },
    { k: 'telefono', nombre: t('Teléfono'), tipo: 'tel' },
    { k: 'email', nombre: t('Correo'), tipo: 'email' },
    { k: 'giro', nombre: t('Giro') },
    { k: 'direccion', nombre: t('Dirección') },
    { k: 'comuna', nombre: t('Comuna') },
    x && { k: 'activo', nombre: t('Activo'), si_no: true, ayuda: t('Si lo apagas, deja de aparecer al registrar.') },
  ],
  vive: (c) => c.activo,
  columnas: [
    [t('Nombre'), (c) => c.nombre, '', 'minmax(150px, 2fr)'],
    [t('Es'), (c) => juntar(c.es_proveedor && t('Proveedor'), c.es_cliente && t('Cliente'))],
    [t('RUT'), (c) => c.rut], [t('Teléfono'), (c) => c.telefono],
    [t('Correo'), (c) => c.email, 'solo-pc', 'minmax(120px, 1fr)'], [t('Comuna'), (c) => c.comuna, 'solo-pc'],
    [t('Estado'), (c) => !c.activo && h('span.estado', null, t('desactivado')), 'fin'],
  ],
});

export const bodegas = mantenedor({
  titulo: t('Bodegas'), dibujo: 'bodegas', ruta: 'bodegas', uno: t('Bodega nueva'), cosas: ['bodega', 'bodegas'], nuevo: t('Bodega nueva'),
  campos: (x) => [
    { k: 'nombre', nombre: t('Nombre'), maximo: 60 }, { k: 'direccion', nombre: t('Dirección') }, { k: 'comuna', nombre: t('Comuna') },
    x?.tipo === 'NORMAL' && { k: 'activa', nombre: t('Activa'), si_no: true, ayuda: t('Solo se puede apagar si no tiene stock.') },
  ],
  vive: (b) => b.activa,
  columnas: [
    [t('Nombre'), (b) => b.nombre, '', 'minmax(150px, 1fr)'],
    [t('Dirección'), (b) => (b.tipo === 'DANADOS' ? t('Para lo que llega o queda dañado. No se vende.') : [b.direccion, b.comuna].filter(Boolean).join(', ')),
      '', 'minmax(150px, 3fr)'],
    [t('Estado'), (b) => !b.activa && h('span.estado', null, t('desactivada')), 'fin'],
  ],
});

export const usuarios = mantenedor({
  titulo: t('Usuarios'), dibujo: 'usuarios', ruta: 'usuarios', uno: t('Usuario nuevo'), cosas: ['usuario', 'usuarios'],
  campos: (x) => [
    { k: 'nombre', nombre: t('Nombre'), maximo: 80 },
    !x && { k: 'email', nombre: t('Correo'), tipo: 'email', maximo: 254 },
    { k: 'rol', nombre: t('Qué puede hacer'),
      opciones: [['BODEGA', t('Bodega: registra, no ve costos')], ['ADMIN', t('Administrador: todo')], ['CONSULTA', t('Solo consulta: mira productos y stock')]], inicial: 'BODEGA' },
    { k: 'clave', nombre: x ? t('Clave nueva (vacía = no cambia)') : t('Clave'), tipo: 'password', auto: 'new-password', maximo: 200, ayuda: t('Al menos 8 letras o números.') },
    x && { k: 'activo', nombre: t('Puede entrar'), si_no: true, ayuda: t('Si lo apagas, sale al instante de todos sus aparatos.') },
  ],
  vive: (u) => u.activo,
  columnas: [
    [t('Nombre'), (u) => u.nombre, '', 'minmax(150px, 1fr)'], [t('Permiso'), (u) => ROL[u.rol]],
    [t('Correo'), (u) => u.email, '', 'minmax(150px, 2fr)'],
    [t('Último ingreso'), (u) => (u.last_login ? cuando(u.last_login) : t('nunca ha entrado'))],
    [t('Estado'), (u) => !u.activo && h('span.estado', null, t('desactivado')), 'fin'],
  ],
});
