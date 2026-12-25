// Minha conta e o menu do que se usa pouco.
import { avisar } from '../../base/avisos.js';
import { h } from '../../base/elementos.js';
import { estado } from '../../base/estado.js';
import { ROL } from '../../base/formato.js';
import { formulario } from '../../base/formularios.js';
import { t } from '../../base/idioma.js';
import { cabeza, par } from '../../base/partes.js';
import { api, sesion } from '../../base/servidor.js';
import { guardarPin } from '../../local/pin.js';
import { ajustesDelAparato } from '../../marco/ajustes.js';
import { grupos } from '../../marco/menu.js';
import { contactoDeSoporte, copiarDatos, datosDeSoporte, versionConPuerta } from '../../marco/pie.js';
import { empezar } from '../../marco/sesion.js';
import { filaQueSigue } from '../comun.js';

export async function mas({ q }) {
  const { usuario, empresa } = estado, contacto = contactoDeSoporte(), abrir = { pin, clave }[q.get('abrir')];
  if (abrir) {
    history.replaceState(history.state, '', '#/mas');
    setTimeout(abrir);
  }
  const administra = grupos().find((g) => g.enlaces.some(([ruta]) => ruta.startsWith('mas/')));
  return h('div', null, cabeza(t('Más'), { dibujo: 'mas' }),
    h('section.solo-movil', null, h('div.lista', null,
      filaQueSigue({ href: '#/consultor' }, t('Consultor'), t('Pregunta por tu stock o cómo se hace algo')),
      filaQueSigue({ href: '#/informes' }, t('Informes'), t('Ventas, stock y compras, para ver o llevar a Excel')))),
    administra && h('section', null, h('h2', null, empresa.nombre), h('div.lista', null,
      administra.enlaces.map(([ruta,, titulo, texto]) => filaQueSigue({ href: '#/' + ruta }, titulo, texto)))),
    h('section', null, h('h2', null, `${usuario.nombre} · ${ROL[usuario.rol]}`), h('div.lista', null,
      filaQueSigue({ onclick: pin }, usuario.tiene_pin ? t('Cambiar PIN') : t('Crear PIN'), t('4 números para volver a entrar rápido')),
      filaQueSigue({ onclick: clave }, t('Cambiar clave'), usuario.email),
      h('button.fila', { onclick: (ev) => sesion.salir(ev.currentTarget) }, h('span.crece', null, h('b', null, t('Salir')))))),
    h('section', null, h('h2', null, t('Este aparato')), h('div.papel.rejilla', null, ajustesDelAparato())),
    h('section', null, h('h2', null, t('Datos para el soporte'), h('button.quieto', { onclick: copiarDatos }, t('Copiar'))),
      h('div.papel', null, contacto && par(t('Contacto'), contacto),
        datosDeSoporte().map(([n, v], i) => par(n, i ? v : versionConPuerta())))));
}

const deClave = (k, nombre, props) => ({ k, nombre, tipo: 'password', maximo: 200, ...props });

async function pin() {
  let nuevo;
  const yo = await formulario(estado.usuario.tiene_pin ? t('Cambiar PIN') : t('Crear PIN'), [
    deClave('pin', t('PIN de 4 números'), { teclado: 'numeric', maximo: 4, auto: 'new-password' }),
    deClave('clave', t('Tu clave actual'), { auto: 'current-password' }),
  ], null, (d) => { nuevo = d.pin; return api('PATCH', 'yo', d); });
  if (!yo) return;
  await guardarPin(nuevo);
  empezar(yo);
  avisar(t('PIN guardado.'));
}
async function clave() {
  const yo = await formulario(t('Cambiar clave'), [
    deClave('clave', t('Clave actual'), { auto: 'current-password' }),
    deClave('clave_nueva', t('Clave nueva'), { auto: 'new-password', ayuda: t('Al menos 8 letras o números.') }),
  ], null, (d) => api('PATCH', 'yo', d));
  if (yo) avisar(t('Clave cambiada.'));
}
