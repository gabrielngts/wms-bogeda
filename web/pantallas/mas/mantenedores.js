// Contatos, bodegas e usuários: uma lista, e o mesmo formulário para criar e para editar.
import { avisar } from '../../base/avisos.js';
import { h, icono } from '../../base/elementos.js';
import { cuando, ROL, varios } from '../../base/formato.js';
import { formulario } from '../../base/formularios.js';
import { cabeza } from '../../base/partes.js';
import { api } from '../../base/servidor.js';
import { tabla } from '../../base/tabla.js';
import { ciclo } from '../../local/ciclo.js';
import { recargar } from '../../marco/sesion.js';

/** `campos(x)`: os do formulário, com `x` nulo ao criar. `columnas`: as da tabela, como em base/tabla.js. */
const mantenedor = ({ titulo, dibujo, ruta, uno, cosas, campos, columnas, vive }) => async () => {
  const { filas } = await api('GET', ruta);
  const abrir = async (x) => {
    const g = await formulario(x ? x.nombre : uno, campos(x).filter(Boolean), x, (d) => api(x ? 'PATCH' : 'POST', ruta + (x ? '/' + x.id : ''), d));
    if (!g) return;
    avisar('Guardado.');
    ciclo({ contactos: true });
    recargar();
  };
  const { nodo, fila } = tabla(columnas, (x) => ({ class: vive(x) ? '' : 'anulado', onclick: () => abrir(x) }));
  nodo.append(...filas.map(fila));
  return h('div', null,
    cabeza(titulo, { volver: '#/mas', dibujo, acciones: h('button.principal', { onclick: () => abrir(null) }, icono('mas1'), 'Nuevo') }),
    filas.length ? [nodo, h('div.pie-lista', null, varios(filas.length, ...cosas))] : h('p.nota', null, 'Todavía no hay ninguno.'));
};

export const contactos = mantenedor({
  titulo: 'Proveedores y clientes', dibujo: 'contactos', ruta: 'contactos', uno: 'Contacto nuevo', cosas: ['contacto', 'contactos'],
  campos: (x) => [
    { k: 'nombre', nombre: 'Nombre', maximo: 120 },
    { k: 'rut', nombre: 'RUT (opcional)', maximo: 20 },
    { k: 'es_proveedor', nombre: 'Es proveedor', si_no: true },
    { k: 'es_cliente', nombre: 'Es cliente', si_no: true },
    { k: 'telefono', nombre: 'Teléfono', tipo: 'tel' },
    { k: 'email', nombre: 'Correo', tipo: 'email' },
    { k: 'giro', nombre: 'Giro' },
    { k: 'direccion', nombre: 'Dirección' },
    { k: 'comuna', nombre: 'Comuna' },
    x && { k: 'activo', nombre: 'Activo', si_no: true, ayuda: 'Si lo apagas, deja de aparecer al registrar.' },
  ],
  vive: (c) => c.activo,
  columnas: [
    ['Nombre', (c) => c.nombre, '', 'minmax(150px, 2fr)'],
    ['Es', (c) => [c.es_proveedor && 'Proveedor', c.es_cliente && 'Cliente'].filter(Boolean).join(' y ')],
    ['RUT', (c) => c.rut], ['Teléfono', (c) => c.telefono],
    ['Correo', (c) => c.email, 'solo-pc', 'minmax(120px, 1fr)'], ['Comuna', (c) => c.comuna, 'solo-pc'],
    ['Estado', (c) => !c.activo && h('span.estado', null, 'desactivado'), 'fin'],
  ],
});

export const bodegas = mantenedor({
  titulo: 'Bodegas', dibujo: 'bodegas', ruta: 'bodegas', uno: 'Bodega nueva', cosas: ['bodega', 'bodegas'],
  campos: (x) => [
    { k: 'nombre', nombre: 'Nombre', maximo: 60 }, { k: 'direccion', nombre: 'Dirección' }, { k: 'comuna', nombre: 'Comuna' },
    x?.tipo === 'NORMAL' && { k: 'activa', nombre: 'Activa', si_no: true, ayuda: 'Solo se puede apagar si no tiene stock.' },
  ],
  vive: (b) => b.activa,
  columnas: [
    ['Nombre', (b) => b.nombre, '', 'minmax(150px, 1fr)'],
    ['Dirección', (b) => (b.tipo === 'DANADOS' ? 'Para lo que llega o queda dañado. No se vende.' : [b.direccion, b.comuna].filter(Boolean).join(', ')), '', 'minmax(150px, 3fr)'],
    ['Estado', (b) => !b.activa && h('span.estado', null, 'desactivada'), 'fin'],
  ],
});

export const usuarios = mantenedor({
  titulo: 'Usuarios', dibujo: 'usuarios', ruta: 'usuarios', uno: 'Usuario nuevo', cosas: ['usuario', 'usuarios'],
  campos: (x) => [
    { k: 'nombre', nombre: 'Nombre', maximo: 80 },
    !x && { k: 'email', nombre: 'Correo', tipo: 'email', maximo: 254 },
    { k: 'rol', nombre: 'Qué puede hacer', opciones: [['BODEGA', 'Bodega: registra, no ve costos'], ['ADMIN', 'Administrador: todo'], ['CONSULTA', 'Solo consulta: mira productos y stock']], inicial: 'BODEGA' },
    { k: 'clave', nombre: x ? 'Clave nueva (vacía = no cambia)' : 'Clave', tipo: 'password', auto: 'new-password', maximo: 200, ayuda: 'Al menos 8 letras o números.' },
    x && { k: 'activo', nombre: 'Puede entrar', si_no: true, ayuda: 'Si lo apagas, sale al instante de todos sus aparatos.' },
  ],
  vive: (u) => u.activo,
  columnas: [
    ['Nombre', (u) => u.nombre, '', 'minmax(150px, 1fr)'], ['Permiso', (u) => ROL[u.rol]],
    ['Correo', (u) => u.email, '', 'minmax(150px, 2fr)'],
    ['Último ingreso', (u) => (u.last_login ? cuando(u.last_login) : 'nunca ha entrado')],
    ['Estado', (u) => !u.activo && h('span.estado', null, 'desactivado'), 'fin'],
  ],
});
