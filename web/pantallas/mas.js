// Minha conta, empresa, bodegas, contatos e usuários.
import { api, avisar, cabeza, cuando, elegir, esAdmin, estado, formulario, h, icono, mueve, num } from '../piezas.js';
import { empezar, salir } from '../app.js';
import { ciclo, conRespaldo, guardarPin, local } from '../local.js';

const ROL = { ADMIN: 'Administrador', BODEGA: 'Bodega', CONSULTA: 'Solo consulta' };

export async function mas({ q }) {
  const enlace = (href, titulo, texto) => h('a.fila', { href }, h('span.crece', null, h('b', null, titulo), h('small', null, texto)), icono('sigue'));
  const boton = (titulo, texto, onclick) => h('button.fila', { type: 'button', onclick }, h('span.crece', null, h('b', null, titulo), h('small', null, texto)), icono('sigue'));
  if (q.get('abrir') === 'pin') {
    history.replaceState(history.state, '', '#/mas');
    setTimeout(pin);
  }
  return h('div', null, cabeza('Más'),
    (mueve() || esAdmin()) && h('section', null, h('h2', null, estado.empresa.nombre), h('div.lista', null,
      mueve() && enlace('#/mas/contactos', 'Proveedores y clientes', 'A quién le compras y a quién le vendes'),
      esAdmin() && enlace('#/mas/importar', 'Importar desde Excel', 'Productos con su stock, o las ventas del día'),
      esAdmin() && enlace('#/mas/bodegas', 'Bodegas', 'Los lugares donde guardas productos'),
      esAdmin() && enlace('#/mas/usuarios', 'Usuarios', 'Quién entra y qué puede hacer'),
      esAdmin() && enlace('#/mas/empresa', 'Empresa y opciones', 'Datos, pedidos, vencimientos, ajustes y bloqueo'))),
    h('section', null, h('h2', null, `${estado.usuario.nombre} · ${ROL[estado.usuario.rol]}`), h('div.lista', null,
      boton(estado.usuario.tiene_pin ? 'Cambiar PIN' : 'Crear PIN', '4 números para volver a entrar rápido', pin),
      boton('Cambiar clave', estado.usuario.email, clave),
      h('button.fila', { type: 'button', onclick: (ev) => salir(ev.currentTarget) }, h('span.crece', null, h('b', null, 'Salir'))))));
}

async function pin() {
  let nuevo;
  const yo = await formulario(estado.usuario.tiene_pin ? 'Cambiar PIN' : 'Crear PIN',
    [{ k: 'pin', nombre: 'PIN de 4 números', tipo: 'password', teclado: 'numeric', maximo: 4, auto: 'new-password' },
      { k: 'clave', nombre: 'Tu clave actual', tipo: 'password', auto: 'current-password', maximo: 200 }], null,
    (d) => { nuevo = d.pin; return api('PATCH', 'yo', d); });
  if (yo) { await guardarPin(nuevo); empezar(yo); avisar('PIN guardado.'); }
}
async function clave() {
  const yo = await formulario('Cambiar clave', [
    { k: 'clave', nombre: 'Clave actual', tipo: 'password', auto: 'current-password', maximo: 200 },
    { k: 'clave_nueva', nombre: 'Clave nueva', tipo: 'password', auto: 'new-password', maximo: 200, ayuda: 'Al menos 8 letras o números.' },
  ], null, (d) => api('PATCH', 'yo', d));
  if (yo) avisar('Clave cambiada.');
}

// ------------------------------------------------------------ listas simples

/** Tela de cadastro: lista, criar e editar no mesmo formulário. */
async function cadastro({ titulo, ruta, uno, campos, fila }) {
  const r = await api('GET', ruta);
  const abrir = async (x) => {
    const g = await formulario(x ? x.nombre : uno, campos(x), x, (d) => api(x ? 'PATCH' : 'POST', ruta + (x ? '/' + x.id : ''), d));
    if (!g) return;
    avisar('Guardado.');
    ciclo({ contactos: true });
    // Nome da empresa, da bodega ou permissão podem ter mudado: recarrega a moldura.
    empezar(await api('GET', 'yo'));
  };
  return h('div', null,
    cabeza(titulo, { volver: '#/mas', acciones: h('button', { type: 'button', onclick: () => abrir(null) }, icono('mas1'), 'Nuevo') }),
    r.filas.length ? h('div.lista', null, r.filas.map((x) => {
      const [t, s, apagado] = fila(x);
      return h('button.fila', { type: 'button', class: apagado ? 'anulado' : '', onclick: () => abrir(x) },
        h('span.crece', null, h('b', null, t), h('small', null, s)), icono('sigue'));
    })) : h('p.nota', null, 'Todavía no hay ninguno.'));
}

const camposContacto = (x) => [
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
].filter(Boolean);

export const contactos = () => cadastro({
  titulo: 'Proveedores y clientes', ruta: 'contactos', uno: 'Contacto nuevo', campos: camposContacto,
  fila: (c) => [c.nombre, [[c.es_proveedor && 'Proveedor', c.es_cliente && 'Cliente'].filter(Boolean).join(' y '), c.rut, c.telefono].filter(Boolean).join(' · ') + (c.activo ? '' : ' · desactivado'), !c.activo],
});

export const bodegas = () => cadastro({
  titulo: 'Bodegas', ruta: 'bodegas', uno: 'Bodega nueva',
  campos: (x) => [
    { k: 'nombre', nombre: 'Nombre', maximo: 60 }, { k: 'direccion', nombre: 'Dirección' }, { k: 'comuna', nombre: 'Comuna' },
    x && x.tipo === 'NORMAL' && { k: 'activa', nombre: 'Activa', si_no: true, ayuda: 'Solo se puede apagar si no tiene stock.' },
  ].filter(Boolean),
  fila: (b) => [b.nombre, b.tipo === 'DANADOS' ? 'Para lo que llega o queda dañado. No se vende.' : [b.direccion, b.comuna].filter(Boolean).join(', ') + (b.activa ? '' : ' desactivada'), !b.activa],
});

export const usuarios = () => cadastro({
  titulo: 'Usuarios', ruta: 'usuarios', uno: 'Usuario nuevo',
  campos: (x) => [
    { k: 'nombre', nombre: 'Nombre', maximo: 80 },
    !x && { k: 'email', nombre: 'Correo', tipo: 'email', maximo: 254 },
    { k: 'rol', nombre: 'Qué puede hacer', opciones: [['BODEGA', 'Bodega: registra, no ve costos'], ['ADMIN', 'Administrador: todo'], ['CONSULTA', 'Solo consulta: mira productos y stock']], inicial: 'BODEGA' },
    { k: 'clave', nombre: x ? 'Clave nueva (vacía = no cambia)' : 'Clave', tipo: 'password', auto: 'new-password', maximo: 200, ayuda: 'Al menos 8 letras o números.' },
    x && { k: 'activo', nombre: 'Puede entrar', si_no: true, ayuda: 'Si lo apagas, sale al instante de todos sus aparatos.' },
  ].filter(Boolean),
  fila: (u) => [u.nombre, `${ROL[u.rol]} · ${u.email} · ${u.activo ? (u.last_login ? 'entró ' + cuando(u.last_login) : 'nunca ha entrado') : 'desactivado'}`, !u.activo],
});

// ------------------------------------------------------------ empresa

export async function empresa() {
  const e = await api('GET', 'empresa');
  const datos = [
    { k: 'nombre', nombre: 'Nombre', maximo: 120 }, { k: 'rut', nombre: 'RUT', maximo: 20 }, { k: 'giro', nombre: 'Giro' },
    { k: 'direccion', nombre: 'Dirección' }, { k: 'comuna', nombre: 'Comuna' },
  ];
  const opciones = [
    { k: 'usa_pedidos', nombre: 'Usar pedidos y compras por llegar', si_no: true, ayuda: 'Guardas lo que te piden y queda reservado hasta entregarlo. También anotas lo que compraste y todavía no llega.' },
    { k: 'usa_lotes', nombre: 'Usar lotes y vencimiento', si_no: true, ayuda: 'Para alimentos, cosméticos o químicos. Después marcas qué productos tienen vencimiento.' },
    { k: 'dias_aviso', nombre: 'Avisar lo que vence con cuántos días', numero: true },
    { k: 'vende_sin_stock', nombre: 'Vender sin stock', si_no: true, ayuda: 'La salida pasa aunque no alcance y el stock queda en negativo. Sirve si registras la compra después.' },
    { k: 'bodega_ajusta', nombre: 'Bodega puede ajustar', si_no: true, ayuda: 'Los usuarios de bodega corrigen el stock sin pedir permiso. Cada ajuste queda con su nombre.' },
    { k: 'tolerancia_conteo', nombre: 'Al contar, volver a contar si la diferencia pasa de', numero: true, ayuda: 'Con 0, toda diferencia se cuenta dos veces antes de cerrar.' },
    { k: 'minutos_bloqueo', nombre: 'Pedir PIN después de', opciones: [[0, 'Nunca'], [5, '5 minutos'], [15, '15 minutos'], [30, '30 minutos'], [60, '1 hora'], [240, '4 horas']] },
  ];
  const minutos = opciones.at(-1).opciones;
  if (!minutos.some(([m]) => m === e.minutos_bloqueo)) minutos.push([e.minutos_bloqueo, `${e.minutos_bloqueo} minutos`]);
  const abrir = (titulo, campos) => async () => {
    if (!await formulario(titulo, campos, e, (d) => api('PATCH', 'empresa', d))) return;
    avisar('Guardado.');
    empezar(await api('GET', 'yo'));
  };
  const fila = (t, v) => h('div.par', null, h('span', null, t), h('b', null, v));
  const si = (x) => (x ? 'Sí' : 'No');
  return h('div', null, cabeza('Empresa y opciones', { volver: '#/mas' }),
    h('section', null, h('h2', null, 'Datos', h('button.quieto', { type: 'button', onclick: abrir('Datos de la empresa', datos) }, 'Cambiar')),
      h('div.papel', null, datos.map((c) => fila(c.nombre, e[c.k] || 'sin completar')))),
    h('section', null, h('h2', null, 'Opciones', h('button.quieto', { type: 'button', onclick: abrir('Opciones', opciones) }, 'Cambiar')),
      h('div.papel', null, fila('Usar pedidos y compras por llegar', si(e.usa_pedidos)), fila('Usar lotes y vencimiento', si(e.usa_lotes)),
        e.usa_lotes && fila('Avisar lo que vence', `${num(e.dias_aviso)} días antes`), fila('Vender sin stock', si(e.vende_sin_stock)), fila('Bodega puede ajustar', si(e.bodega_ajusta)),
        fila('Volver a contar si la diferencia pasa de', num(e.tolerancia_conteo)),
        fila('Pedir PIN después de', minutos.find(([m]) => m === e.minutos_bloqueo)[1]))));
}

// ------------------------------------------------------------ escolher contato

/** Select de fornecedor ou cliente, com a opção de criar um na hora. */
export async function elegirContacto(rol, valor) {
  const { filas } = await conRespaldo(() => api('GET', 'contactos?tipo=' + rol), () => ({ filas: local.contactos.filter((c) => c['es_' + rol]) }));
  const s = elegir([['', rol === 'cliente' ? 'Sin cliente' : 'Sin proveedor'], ...filas.map((c) => [c.id, c.nombre]), ['nuevo', `+ Crear ${rol}…`]],
    filas.some((c) => String(c.id) === String(valor)) ? valor : '');
  let antes = s.value;
  s.addEventListener('change', async (ev) => {
    if (s.value !== 'nuevo') { antes = s.value; return; }
    ev.stopImmediatePropagation();
    s.value = antes;
    const c = await formulario(rol === 'cliente' ? 'Cliente nuevo' : 'Proveedor nuevo',
      [{ k: 'nombre', nombre: 'Nombre', maximo: 120 }, { k: 'rut', nombre: 'RUT (opcional)', maximo: 20 }], null,
      (d) => api('POST', 'contactos', { ...d, ['es_' + rol]: true }));
    if (!c) return;
    local.contactos.push(c);
    s.insertBefore(h('option', { value: c.id }, c.nombre), s.lastElementChild);
    s.value = antes = String(c.id);
    s.dispatchEvent(new Event('change'));
  });
  return s;
}
