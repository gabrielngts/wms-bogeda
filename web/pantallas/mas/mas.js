// Minha conta e o menu do que se usa pouco.
import { avisar } from '../../base/avisos.js';
import { h } from '../../base/elementos.js';
import { estado } from '../../base/estado.js';
import { ROL } from '../../base/formato.js';
import { formulario } from '../../base/formularios.js';
import { cabeza, par } from '../../base/partes.js';
import { api, sesion } from '../../base/servidor.js';
import { guardarPin } from '../../local/pin.js';
import { ajustesDelAparato } from '../../marco/ajustes.js';
import { grupos } from '../../marco/menu.js';
import { copiarDatos, datosDeSoporte } from '../../marco/pie.js';
import { empezar } from '../../marco/sesion.js';
import { filaQueSigue } from '../comun.js';

export async function mas({ q }) {
  const { usuario, empresa } = estado, abrir = { pin, clave }[q.get('abrir')];
  if (abrir) {
    history.replaceState(history.state, '', '#/mas');
    setTimeout(abrir);
  }
  const administra = grupos().find((g) => g.enlaces.some(([ruta]) => ruta.startsWith('mas/')));
  return h('div', null, cabeza('Más', { dibujo: 'mas' }),
    administra && h('section', null, h('h2', null, empresa.nombre), h('div.lista', null,
      administra.enlaces.map(([ruta,, titulo, texto]) => filaQueSigue({ href: '#/' + ruta }, titulo, texto)))),
    h('section', null, h('h2', null, `${usuario.nombre} · ${ROL[usuario.rol]}`), h('div.lista', null,
      filaQueSigue({ onclick: pin }, usuario.tiene_pin ? 'Cambiar PIN' : 'Crear PIN', '4 números para volver a entrar rápido'),
      filaQueSigue({ onclick: clave }, 'Cambiar clave', usuario.email),
      h('button.fila', { onclick: (ev) => sesion.salir(ev.currentTarget) }, h('span.crece', null, h('b', null, 'Salir'))))),
    h('section', null, h('h2', null, 'Este aparato'), h('div.papel.rejilla', null, ajustesDelAparato())),
    h('section', null, h('h2', null, 'Datos para el soporte', h('button.quieto', { onclick: copiarDatos }, 'Copiar')),
      h('div.papel', null, datosDeSoporte().map(([n, v]) => par(n, v)))));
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
