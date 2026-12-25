// Contatos, bodegas e usuários: uma lista, e o mesmo formulário para criar e para editar.
import { avisar } from '../../base/avisos.js';
import { h, icono } from '../../base/elementos.js';
import { cuando, juntar } from '../../base/formato.js';
import { formulario } from '../../base/formularios.js';
import { cabeza } from '../../base/partes.js';
import { api } from '../../base/servidor.js';
import { ciclo } from '../../local/ciclo.js';
import { recargar } from '../../marco/sesion.js';
import { filaQueSigue } from '../comun.js';

export const ROL = { ADMIN: 'Administrador', BODEGA: 'Bodega', CONSULTA: 'Solo consulta' };

/** `campos(x)`: os do formulário, com `x` nulo ao criar. `fila(x)`: [título, texto, desativado]. */
const mantenedor = ({ titulo, ruta, uno, campos, fila }) => async () => {
  const { filas } = await api('GET', ruta);
  const abrir = async (x) => {
    const g = await formulario(x ? x.nombre : uno, campos(x).filter(Boolean), x, (d) => api(x ? 'PATCH' : 'POST', ruta + (x ? '/' + x.id : ''), d));
    if (!g) return;
    avisar('Guardado.');
    ciclo({ contactos: true });
    recargar();
  };
  return h('div', null,
    cabeza(titulo, { volver: '#/mas', acciones: h('button', { onclick: () => abrir(null) }, icono('mas1'), 'Nuevo') }),
    filas.length ? h('div.lista', null, filas.map((x) => {
      const [t, s, apagado] = fila(x);
      return filaQueSigue({ class: apagado ? 'anulado' : '', onclick: () => abrir(x) }, t, s || ' ');
    })) : h('p.nota', null, 'Todavía no hay ninguno.'));
};

export const contactos = mantenedor({
  titulo: 'Proveedores y clientes', ruta: 'contactos', uno: 'Contacto nuevo',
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
  fila: (c) => [c.nombre,
    juntar([c.es_proveedor && 'Proveedor', c.es_cliente && 'Cliente'].filter(Boolean).join(' y '), c.rut, c.telefono, !c.activo && 'desactivado'), !c.activo],
});

export const bodegas = mantenedor({
  titulo: 'Bodegas', ruta: 'bodegas', uno: 'Bodega nueva',
  campos: (x) => [
    { k: 'nombre', nombre: 'Nombre', maximo: 60 }, { k: 'direccion', nombre: 'Dirección' }, { k: 'comuna', nombre: 'Comuna' },
    x?.tipo === 'NORMAL' && { k: 'activa', nombre: 'Activa', si_no: true, ayuda: 'Solo se puede apagar si no tiene stock.' },
  ],
  fila: (b) => [b.nombre, b.tipo === 'DANADOS' ? 'Para lo que llega o queda dañado. No se vende.'
    : juntar([b.direccion, b.comuna].filter(Boolean).join(', '), !b.activa && 'desactivada'), !b.activa],
});

export const usuarios = mantenedor({
  titulo: 'Usuarios', ruta: 'usuarios', uno: 'Usuario nuevo',
  campos: (x) => [
    { k: 'nombre', nombre: 'Nombre', maximo: 80 },
    !x && { k: 'email', nombre: 'Correo', tipo: 'email', maximo: 254 },
    { k: 'rol', nombre: 'Qué puede hacer', opciones: [['BODEGA', 'Bodega: registra, no ve costos'], ['ADMIN', 'Administrador: todo'], ['CONSULTA', 'Solo consulta: mira productos y stock']], inicial: 'BODEGA' },
    { k: 'clave', nombre: x ? 'Clave nueva (vacía = no cambia)' : 'Clave', tipo: 'password', auto: 'new-password', maximo: 200, ayuda: 'Al menos 8 letras o números.' },
    x && { k: 'activo', nombre: 'Puede entrar', si_no: true, ayuda: 'Si lo apagas, sale al instante de todos sus aparatos.' },
  ],
  fila: (u) => [u.nombre, juntar(ROL[u.rol], u.email, u.activo ? (u.last_login ? 'entró ' + cuando(u.last_login) : 'nunca ha entrado') : 'desactivado'), !u.activo],
});
