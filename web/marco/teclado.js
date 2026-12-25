// Teclas que valem em qualquer tela.
import { dialogo } from '../base/avisos.js';
import { h, teclaDe } from '../base/elementos.js';
import { estado, mueve } from '../base/estado.js';
import { t } from '../base/idioma.js';
import { ir } from './navegacion.js';

const PANTALLAS = { F2: 'entrada', F4: 'salida', F6: 'traslado', F8: 'conteo' };
const visible = (el) => el.offsetParent !== null;
const escribible = (el) => el.matches('input, select, textarea');
/** O campo de leitura que está à vista. */
const lectorDe = (...donde) => donde.flatMap((x) => [...document.querySelectorAll(x + ' [data-lector]')]).find(visible);

export const escucharTeclado = () => addEventListener('keydown', (ev) => {
  const tecla = teclaDe(ev), atajo = PANTALLAS[tecla];
  // Solta, F10 abre o menu do navegador, e a tecla seguinte já não chega aqui.
  if (atajo || tecla === 'F9' || tecla === 'F10') ev.preventDefault();
  if (!estado.usuario || document.querySelector('dialog[open]')) return;
  if (atajo) {
    if (mueve()) ir(atajo);
    return;
  }
  if (tecla.length !== 1 || tecla === ' ') return;
  const aqui = document.activeElement;
  if (tecla === '/' && (!escribible(aqui) || (!aqui.value && aqui.matches('[type=search]')))) {
    const arriba = lectorDe('.techo', 'main');
    if (arriba) { ev.preventDefault(); arriba.focus(); }
    return;
  }
  // Leitor Bluetooth, ou quem escreve sem tocar no campo: a primeira letra já leva para o campo de leitura.
  if (!escribible(aqui)) lectorDe('main', '.techo')?.focus();
});

/** Cada tecla que aparece na tela, e a outra que faz o mesmo. */
export const verAtajos = () => dialogo(t('Atajos de teclado'), () => h('div.atajos', null, [
  ['Alt+1', 'F2', t('Entrada')], ['Alt+2', 'F4', t('Salida')], ['Alt+3', 'F6', t('Traslado')], ['Alt+4', 'F8', t('Contar')],
  ['Ctrl+Enter', 'F10', t('Registrar o entregar')], ['Alt+Enter', 'F9', t('Dejar pendiente')], ['Esc', '', t('Cancelar')], ['/', '', t('Buscar')],
].map(([una, otra, que]) => h('div.par', null, h('span', null, que), h('span', null, h('kbd', null, una), otra && [' ', h('kbd', null, otra)])))));
