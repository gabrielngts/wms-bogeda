// Minha conta e o menu do que se usa pouco.
import { avisar } from '../../base/avisos.js';
import { h } from '../../base/elementos.js';
import { esAdmin, estado, mueve } from '../../base/estado.js';
import { formulario } from '../../base/formularios.js';
import { cabeza } from '../../base/partes.js';
import { api } from '../../base/servidor.js';
import { guardarPin } from '../../local/pin.js';
import { empezar, salir } from '../../marco/sesion.js';
import { filaQueSigue } from '../comun.js';
import { ROL } from './mantenedores.js';

export async function mas({ q }) {
  const { usuario, empresa } = estado;
  const enlace = (ruta, titulo, texto) => filaQueSigue({ href: '#/mas/' + ruta }, titulo, texto);
  if (q.get('abrir') === 'pin') {
    history.replaceState(history.state, '', '#/mas');
    setTimeout(pin);
  }
  return h('div', null, cabeza('Más'),
    mueve() && h('section', null, h('h2', null, empresa.nombre), h('div.lista', null,
      enlace('contactos', 'Proveedores y clientes', 'A quién le compras y a quién le vendes'),
      esAdmin() && [
        enlace('importar', 'Importar desde Excel', 'Productos con su stock, o las ventas del día'),
        enlace('bodegas', 'Bodegas', 'Los lugares donde guardas productos'),
        enlace('usuarios', 'Usuarios', 'Quién entra y qué puede hacer'),
        enlace('empresa', 'Empresa y opciones', 'Datos, pedidos, vencimientos, ajustes y bloqueo')])),
    h('section', null, h('h2', null, `${usuario.nombre} · ${ROL[usuario.rol]}`), h('div.lista', null,
      filaQueSigue({ onclick: pin }, usuario.tiene_pin ? 'Cambiar PIN' : 'Crear PIN', '4 números para volver a entrar rápido'),
      filaQueSigue({ onclick: clave }, 'Cambiar clave', usuario.email),
      h('button.fila', { onclick: (ev) => salir(ev.currentTarget) }, h('span.crece', null, h('b', null, 'Salir'))))));
}

const deClave = (k, nombre, props) => ({ k, nombre, tipo: 'password', maximo: 200, ...props });

async function pin() {
  let nuevo;
  const yo = await formulario(estado.usuario.tiene_pin ? 'Cambiar PIN' : 'Crear PIN', [
    deClave('pin', 'PIN de 4 números', { teclado: 'numeric', maximo: 4, auto: 'new-password' }),
    deClave('clave', 'Tu clave actual', { auto: 'current-password' }),
  ], null, (d) => { nuevo = d.pin; return api('PATCH', 'yo', d); });
  if (!yo) return;
  await guardarPin(nuevo);
  empezar(yo);
  avisar('PIN guardado.');
}
async function clave() {
  const yo = await formulario('Cambiar clave', [
    deClave('clave', 'Clave actual', { auto: 'current-password' }),
    deClave('clave_nueva', 'Clave nueva', { auto: 'new-password', ayuda: 'Al menos 8 letras o números.' }),
  ], null, (d) => api('PATCH', 'yo', d));
  if (yo) avisar('Clave cambiada.');
}
