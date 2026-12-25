// Avisos, botões ocupados e diálogos.
import { h, icono } from './elementos.js';
import { t } from './idioma.js';
import { esperada } from './servidor.js';

export function avisar(texto, malo = false) {
  const el = h('div.aviso', { class: malo ? 'malo' : '' }, icono(malo ? 'ojo' : 'bien'), h('span', null, texto));
  const caja = document.getElementById('avisos');
  caja.replaceChildren(el);
  // Reabrir põe o aviso por cima do diálogo que estiver aberto.
  if (caja.showPopover) { if (caja.matches(':popover-open')) caja.hidePopover(); caja.showPopover(); }
  setTimeout(() => el.remove(), malo ? 7000 : 3500);
}
export async function copiar(texto, dicho = t('Copiado.')) {
  try {
    await navigator.clipboard.writeText(texto);
    avisar(dicho);
  } catch {
    avisar(t('Este navegador no deja copiar. Márcalo y cópialo a mano.'), true);
  }
}
/** O erro na tela. Sessão terminada já se avisa em outro lugar. */
export function avisarFalla(e) {
  if (esperada(e).estado !== 401) avisar(e.message, true);
}

/** Trava o botão. Se a resposta demora, o próprio botão diz que está trabalhando. */
export function ocupado(boton, si, texto = t('Guardando…')) {
  if (!boton) return;
  boton.disabled = si;
  clearTimeout(boton.reloj);
  delete boton.dataset.espera;
  if (si) boton.reloj = setTimeout(() => { boton.dataset.espera = texto; }, 500);
}

/** Roda f com o botão travado. O que falhar vai para `alFallar`: um aviso, ou o texto de erro do formulário. */
export async function intentar(boton, f, texto = t('Un momento…'), alFallar = avisarFalla) {
  if (boton?.disabled) return undefined;
  ocupado(boton, true, texto);
  try {
    return await f();
  } catch (e) {
    alFallar(e);
    return undefined;
  } finally {
    ocupado(boton, false);
  }
}

/**
 * Abre um diálogo. `armar(cerrar)` devolve o conteúdo. Esc ou ✕ devolvem undefined.
 * Quem escaneia não olha a tela: o Enter do leitor não pode apertar um botão do diálogo.
 * `alLeer(codigo)` recebe o que se leu com ele aberto.
 */
export function dialogo(titulo, armar, alLeer = () => avisar(t('Responde esto antes de seguir leyendo.'), true)) {
  return new Promise((listo) => {
    let valor, leido = '';
    const d = h('dialog', { onclose: () => { d.remove(); listo(valor); } });
    d.addEventListener('keydown', (ev) => {
      if (ev.target.matches('input, select')) return;
      if (ev.key.length === 1 && ev.key !== ' ' && !ev.ctrlKey && !ev.metaKey) { leido += ev.key; return; }
      if (ev.key === 'Enter' && leido.length > 2) {
        ev.preventDefault();
        ev.stopPropagation();
        alLeer(leido);
      }
      if (ev.key !== 'Shift') leido = '';
    }, true);
    const cerrar = (v) => { valor = v; d.close(); };
    d.setAttribute('aria-label', titulo);
    d.append(
      h('header', null, h('h2', null, titulo),
        h('button.quieto', { onclick: () => cerrar(), 'aria-label': t('Cerrar') }, icono('cerrar'))),
      h('div.cuerpo', null, armar(cerrar)));
    document.body.append(d);
    d.showModal();
  });
}

const parrafo = (texto) => (typeof texto === 'string' ? texto && h('p', null, texto) : texto);

export const pregunta = (titulo, texto, si, no = t('Cancelar')) => dialogo(titulo, (cerrar) => [
  parrafo(texto),
  h('div.botones', null, no && h('button', { onclick: () => cerrar(false) }, no),
    h('button.principal', { onclick: () => cerrar(true) }, si))]);

/** Pergunta com várias saídas: [['clave', 'Texto', 'clase'], ...]. A primeira é a principal. Devolve a chave. */
export const escoger = (titulo, texto, salidas, alLeer) => dialogo(titulo, (cerrar) => [
  parrafo(texto),
  h('div.pila', null, salidas.map(([k, nombre, clase = ''], i) =>
    h('button', { class: i ? clase : 'principal', onclick: () => cerrar(k) }, nombre)))], alLeer);
