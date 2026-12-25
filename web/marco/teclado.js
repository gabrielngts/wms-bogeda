// Teclas que valem em qualquer tela.
import { estado, mueve } from '../base/estado.js';
import { ir } from './navegacion.js';

const visible = (el) => el.offsetParent !== null;

export const escucharTeclado = () => addEventListener('keydown', (ev) => {
  if (!estado.usuario || document.querySelector('dialog[open]')) return;
  const atajo = { F2: 'entrada', F4: 'salida', F6: 'traslado', F8: 'conteo' }[ev.key];
  if (atajo) {
    if (mueve() && !ev.altKey && !ev.ctrlKey) { ev.preventDefault(); ir(atajo); }
    return;
  }
  if (document.activeElement !== document.body || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  // Leitor Bluetooth no celular: a primeira letra já leva para o campo de leitura. Primeiro o da tela, depois o de cima.
  if (ev.key.length !== 1 || ev.key === ' ') return;
  const lector = ['main', '.techo'].flatMap((x) => [...document.querySelectorAll(x + ' [data-lector]')]).find(visible);
  if (!lector) return;
  lector.focus();
  if (ev.key === '/') ev.preventDefault();
});
