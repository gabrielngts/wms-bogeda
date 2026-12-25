// Quem está usando: entrar, sair, e o PIN depois de um tempo parado.
import { avisar, intentar, pregunta } from '../base/avisos.js';
import { h } from '../base/elementos.js';
import { estado } from '../base/estado.js';
import { varios } from '../base/formato.js';
import { idioma, t, usarIdioma } from '../base/idioma.js';
import { vacio } from '../base/partes.js';
import { api, esperada, red, sesion } from '../base/servidor.js';
import { prepararCamara } from '../lector/camara.js';
import { local } from '../local/almacen.js';
import { abrirLocal, cerrarLocal, ciclo, olvidarLocal } from '../local/ciclo.js';
import { porSubir } from '../local/conteos.js';
import { guardarPin, pinSinSenal } from '../local/pin.js';
import { entrar } from './entrar.js';
import { moldura, pintarChip } from './moldura.js';
import { repintar } from './navegacion.js';
import { recordarConta, subirRecuerdo } from './recuerdo.js';

const app = document.getElementById('app');
const cerrarDialogos = () => document.querySelectorAll('dialog').forEach((d) => d.close());

/** O idioma é da conta: vale em todo aparelho onde a pessoa entra. O que ela acabou de escolher aqui sobe primeiro. */
function acordarIdioma(suyo) {
  const nuevo = localStorage.getItem('idioma-nuevo');
  if (suyo && !nuevo) { if (suyo !== idioma) usarIdioma(suyo); return; }
  api('PATCH', 'yo', { idioma }, { callado: true }).then(() => localStorage.removeItem('idioma-nuevo')).catch(() => {});
}

/** Mostra o app para quem entrou, ou a porta se não há ninguém. */
export function empezar(yo) {
  Object.assign(estado, yo);
  if (!estado.usuario) {
    delete document.body.dataset.seccion;
    document.title = 'Bodega';
    app.replaceChildren(entrar(empezar, estado.alta));
    return;
  }
  if (location.hash.startsWith('#/invitacion/')) history.replaceState(null, '', '#/');
  localStorage.setItem('ultimo-usuario', estado.usuario.id);
  acordarIdioma(estado.usuario.idioma);
  recordarConta(estado.usuario.recuerdo || {});
  moldura();
  tocar();
  // Primeiro o que está no aparelho: uma contagem pela metade não pode começar de novo.
  abrirLocal(estado.usuario.id).then(() => {
    repintar();
    pintarChip();
    return ciclo({ contactos: true });
  }).then(prepararCamara);
}
/** Mudou o nome da empresa, uma bodega ou uma permissão: refaz tudo com o que o servidor diz agora. */
export const recargar = async () => empezar(await api('GET', 'yo'));

// ------------------------------------------------------------ sair

/** Sem usuário lembrado, o app não abre mais sem sinal. A base some se não falta subir nada. */
function cerrarAqui() {
  cerrarDialogos();
  localStorage.removeItem('ultimo-usuario');
  olvidarLocal();
}
sesion.salir = (boton) => intentar(boton, async () => {
  const queda = porSubir();
  if (queda && !await pregunta(t('Falta subir cosas'),
    t('{cuantos} al servidor. Si sales, quedan guardados aquí hasta que vuelvas a entrar con tu usuario.',
      { cuantos: varios(queda, 'registro de este aparato todavía no llega', 'registros de este aparato todavía no llegan') }),
    t('Salir igual'))) return;
  await subirRecuerdo();
  const yo = await api('POST', 'salir');
  cerrarAqui();
  location.hash = '';
  empezar(yo);
});
sesion.terminada = () => {
  if (!estado.usuario) return;
  const queda = porSubir();
  cerrarAqui();
  empezar({ usuario: null });
  avisar(queda ? t('Tu sesión terminó. Vuelve a entrar. Lo que falta subir sigue guardado aquí.') : t('Tu sesión terminó. Vuelve a entrar.'), true);
};

// ------------------------------------------------------------ PIN

let candado = null, ultimo = Date.now();
function tocar() {
  if (Date.now() - ultimo > 20e3 || !localStorage.getItem('ultimo-uso')) localStorage.setItem('ultimo-uso', Date.now());
  ultimo = Date.now();
}
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, tocar, { passive: true, capture: true });
setInterval(() => {
  const m = estado.empresa?.minutos_bloqueo;
  if (!estado.usuario || !m || candado || Date.now() - ultimo < m * 60e3) return;
  // Sem sinal só bloqueia se este aparelho sabe conferir o PIN. Senão ninguém conseguiria voltar.
  if (!red.sinSenal || local.pin) sesion.pedirPin(estado.usuario.tiene_pin);
}, 5000);

sesion.pedirPin = (tienePin) => (candado ??= new Promise((listo) => { pedir(tienePin, listo); }));

function pedir(conPin, listo) {
  const input = h('input.pin', conPin
    ? { type: 'password', inputMode: 'numeric', maxLength: 4, autocomplete: 'off', 'aria-label': t('PIN de 4 números'), oninput: () => input.value.length === 4 && probar() }
    : { type: 'password', autocomplete: 'current-password', 'aria-label': t('Clave') });
  const btn = h('button.principal', { type: 'submit' }, t('Desbloquear'));
  const quitar = () => { d.onclose = null; d.close(); d.remove(); };
  const probar = () => intentar(btn, async () => {
    try {
      await comprobar(conPin, input.value);
    } finally {
      input.value = '';
      input.focus();
    }
    quitar();
    candado = null;
    tocar();
    listo();
    ciclo();
  });
  const d = h('dialog.candado', { oncancel: (ev) => ev.preventDefault(), onclose: () => { d.remove(); candado = null; } },
    h('div.cuerpo', null,
      h('h2', null, conPin ? t('Escribe tu PIN') : t('Escribe tu clave')),
      h('p', null, t('La sesión se bloqueó por inactividad. Lo que estabas haciendo sigue aquí.')),
      h('form', { onsubmit: (ev) => { ev.preventDefault(); probar(); } }, input, btn),
      h('div.pila', null,
        conPin && h('button.quieto', { onclick: () => { quitar(); pedir(false, listo); } }, t('Usar mi clave')),
        h('button.quieto', { onclick: () => sesion.salir() }, t('Entrar con otro usuario')))));
  document.body.append(d);
  d.showModal();
  input.focus();
}
async function comprobar(conPin, valor) {
  try {
    await api('POST', 'desbloquear', conPin ? { pin: valor } : { clave: valor });
  } catch (e) {
    if (e.estado !== 0 || !conPin) throw e;
    await pinSinSenal(valor);
    return;
  }
  if (conPin) guardarPin(valor);
}

// ------------------------------------------------------------ abrir o app

/** Abre com o que está neste aparelho. Falso se não há nada, ou se só o servidor pode desbloquear. */
async function abrirAqui(id, conSenal) {
  const yo = id && await abrirLocal(id);
  if (!yo) return false;
  const m = yo.empresa.minutos_bloqueo, parado = m && Date.now() - Number(localStorage.getItem('ultimo-uso')) > m * 60e3;
  if (conSenal && parado && !local.pin) return false;
  empezar(yo);
  if (parado && local.pin) sesion.pedirPin(true);
  return true;
}
export async function arrancar() {
  const id = Number(localStorage.getItem('ultimo-usuario')), servidor = api('GET', 'yo');
  servidor.catch(() => {});
  try {
    // Sinal fraco: quem já usou este aparelho não espera a resposta para começar.
    const yo = await Promise.race([servidor, id ? new Promise((si) => { setTimeout(si, 1500); }) : servidor]);
    if (yo || !await abrirAqui(id, true)) empezar(yo || await servidor);
  } catch (e) {
    if (esperada(e).estado === 0 && await abrirAqui(id, false)) return;
    cerrarLocal();
    app.replaceChildren(vacio(t('No se pudo abrir'), e.message, h('button', { onclick: arrancar }, t('Reintentar'))));
  }
}
