// Pedaços de tela que se repetem.
import { intentar } from './avisos.js';
import { h, icono } from './elementos.js';
import { claveEn, corta, num, varios } from './formato.js';
import { t } from './idioma.js';

/** `dibujo`: o ícone de uma tela do menu. No PC ela tem os botões à esquerda e o nome à direita, sem «voltar». */
export function cabeza(titulo, { volver, acciones, bajo, dibujo } = {}) {
  return h('header.cabeza', { class: dibujo ? 'tope' : '' },
    volver && h('a.quieto', { href: volver, 'aria-label': t('Volver') }, icono('volver')),
    h('div', null, h('h1', null, titulo), bajo && h('p', null, bajo)),
    acciones && h('div.acciones', null, acciones), dibujo && icono(dibujo));
}

export const vacio = (titulo, texto, ...acciones) =>
  h('div.vacio', null, h('h2', null, titulo), texto && h('p', null, texto), acciones.length > 0 && h('div.botones', null, acciones));

/** Um nome à esquerda e o seu valor à direita. */
export const par = (nombre, valor, clase = '') => h('div.par', { class: clase }, h('span', null, nombre), h('b', null, valor));

/** Os títulos das colunas. Quem usa leitor de tela já ouve o nome em cada linha. */
export const titulos = (...textos) => h('div.titulos', { 'aria-hidden': 'true' }, textos.map((x) => h('span', null, x)));

/** Quantidade com «−» e «+» dos lados. `mover(±1)`. */
export const conPasos = (control, mover, clase = '') => h('div.cuenta', { class: clase },
  h('button', { 'aria-label': t('Uno menos'), onclick: () => mover(-1) }, icono('menos')), control,
  h('button', { 'aria-label': t('Uno más'), onclick: () => mover(1) }, icono('mas1')));

/** Mostra a linha que acabou de mudar e a faz piscar. */
export function destacar(nodo) {
  nodo.scrollIntoView({ block: 'nearest' });
  nodo.classList.remove('nueva');
  nodo.getBoundingClientRect();
  nodo.classList.add('nueva');
}

/** Lista curta de lotes. `n` nulo não mostra quantidade. */
export const etiquetaLotes = (lotes, hoy, avisa = 0) => lotes.length > 0 && h('div.lotes', null, lotes.map(([lote, vence, n]) =>
  h('span.lote', { class: !vence ? '' : vence < hoy ? 'vencido' : avisa && vence <= claveEn(avisa) ? 'vence' : '' },
    h('b', null, lote || t('sin lote')), vence && ` ${vence < hoy ? t('venció {fecha}', { fecha: corta(vence) }) : t('vence {fecha}', { fecha: corta(vence) })}`,
      n !== null && n !== undefined && ` · ${num(n)}`)));

/** Etiqueta da estante: o corredor (o que vem antes do primeiro guion) vai na cabeça, com uma de seis cores. */
export function letrero(ubicacion) {
  if (!ubicacion) return ubicacion;
  const [pasillo, ...resto] = ubicacion.split('-');
  const color = [...pasillo.trim().toUpperCase()].reduce((s, c) => s + c.codePointAt(0), 0) % 6;
  return h('span.letrero', { title: t('Ubicación'), data: { pasillo: color } }, h('i', null, pasillo),
    resto.length > 0 && [h('span.oculto', null, '-'), resto.join('-')]);
}

/** Lista com «Ver más». `traer(pagina)` devolve {filas, hay_mas, total}. `cosas`: como se chama o que se conta, ['producto', 'productos']. */
export async function listaLarga(traer, fila, alVacio, envoltura = h('div.lista'), cosas = null) {
  const caja = h('div'), cuenta = h('span');
  let pagina = 0, puestas = 0, total = 0;
  const mas = h('button.ancho', { onclick: () => intentar(mas, poner) }, t('Ver más'));
  async function poner() {
    const r = await traer(pagina++);
    envoltura.append(...r.filas.flatMap(fila));
    mas.hidden = !r.hay_mas;
    puestas += r.filas.length;
    total = r.total ?? total;
    if (cosas) cuenta.textContent = puestas < total ? t('{puestas} de {cuantos}', { puestas: num(puestas), cuantos: varios(total, ...cosas) }) : varios(puestas, ...cosas);
    if (pagina === 1 && !r.filas.length) caja.replaceChildren(alVacio());
  }
  caja.append(envoltura, h('div.pie-lista', null, cuenta, mas));
  await poner();
  return caja;
}

/**
 * Busca e filtros em cima de uma lista. Os dois ficam no endereço: voltar de uma ficha traz a mesma lista.
 * O último filtro que a pessoa tocou fica lembrado por tela, até fechar a aba.
 * `mostrar(texto, filtro)` devolve o que vai embaixo. `alEnter(texto)` diz se já resolveu sozinho.
 */
export async function listaFiltrada({ ruta, q, filtros, marcador, nombre, mostrar, alEnter, ...props }) {
  const recuerdo = 'filtro:' + ruta, limpio = !q.has('q') && !q.has('filtro') && sessionStorage.getItem(recuerdo);
  let filtro = q.get('filtro') || filtros.find(([v]) => v === limpio)?.[0] || '', turno = 0, espera;
  const zona = h('div');
  const input = h('input', {
    type: 'search', value: q.get('q') || '', placeholder: marcador, 'aria-label': nombre, autocomplete: 'off',
    oninput: () => { clearTimeout(espera); espera = setTimeout(cargar, 200); },
    onkeydown: async (ev) => {
      if (!alEnter || ev.key !== 'Enter' || !input.value.trim()) return;
      clearTimeout(espera);
      const mio = turno, seguir = await alEnter(input.value.trim());
      if (seguir && mio === turno) seguir(); else cargar();
    },
    ...props,
  });
  const chips = h('div.fichas', { role: 'group', 'aria-label': t('Filtro') }, filtros.map(([v, titulo]) =>
    h('button', { 'aria-pressed': String(v === filtro), onclick: (ev) => {
      filtro = v;
      sessionStorage.setItem(recuerdo, v);
      [...chips.children].forEach((b) => b.setAttribute('aria-pressed', String(b === ev.currentTarget)));
      cargar();
    } }, titulo)));
  async function cargar() {
    const mio = ++turno, texto = input.value.trim(), p = new URLSearchParams();
    if (texto) p.set('q', texto);
    if (filtro) p.set('filtro', filtro);
    if (location.hash.split('?')[0] === '#/' + ruta) history.replaceState(history.state, '', `#/${ruta}${String(p) && '?' + p}`);
    const nodos = await mostrar(texto, filtro);
    if (mio === turno) zona.replaceChildren(...[nodos].flat().filter(Boolean));
  }
  await cargar();
  return [h('div.filtros', null, h('div.buscador', null, icono('buscar'), input), chips), zona];
}

/** Tela de registrar com leitor: erros, resumo e botões embaixo. */
export function pieConErrores(resumen, ...botones) {
  const errores = h('div.errores', { hidden: true, role: 'alert' });
  return Object.assign(h('div.pie', null, errores, resumen, h('div.botones', null, botones)), {
    decir: (texto) => { errores.replaceChildren(...texto.split('\n').map((x) => h('p', null, x))); errores.hidden = false; },
    callar: () => { errores.hidden = true; },
  });
}
