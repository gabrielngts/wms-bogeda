// Contar: começar uma contagem, seguir a que está aberta, ou ver o que ficou fora de uma que já fecharam.
import { intentar } from '../../base/avisos.js';
import { h } from '../../base/elementos.js';
import { estado } from '../../base/estado.js';
import { num, varios } from '../../base/formato.js';
import { elegir, formar, opcion } from '../../base/formularios.js';
import { t } from '../../base/idioma.js';
import { cabeza } from '../../base/partes.js';
import { api, enBodega } from '../../base/servidor.js';
import { categoriasDeAqui, pasillosDeAqui } from '../../local/catalogo.js';
import { conRespaldo } from '../../local/ciclo.js';
import { enMano, sinSubir } from '../../local/conteos.js';
import { enBodegaDe } from '../../marco/moldura.js';
import { repintar } from '../../marco/navegacion.js';
import { abrir, conteoAbierto, olvidar } from './abierto.js';
import { contar } from './contar.js';

export async function conteo({ q }) {
  // Veio do enlace de um conteo: abre o daquela bodega. O endereço fica limpo, para poder trocar de bodega depois.
  const suya = Number(q.get('bodega'));
  if (suya) history.replaceState(history.state, '', '#/conteo');
  if (suya !== estado.bodega.id && estado.bodegas.some((b) => b.id === suya)) enBodegaDe(suya);
  const c = await conteoAbierto();
  enMano.producto = null;
  if (!c) return empezar();
  return c.cerrado ? yaCerrado(c) : contar(c, q);
}

async function empezar() {
  const lista = (ruta, aqui) => conRespaldo(() => api('GET', enBodega(ruta)).then((r) => r.filas), aqui);
  const [categorias, pasillos] = await Promise.all([lista('categorias', categoriasDeAqui), lista('pasillos', pasillosDeAqui)]);
  let alcance = 'TODO';
  const valores = (nombres, nombre) => elegir(nombres.map((x) => [x, x]), nombres[0], { 'aria-label': nombre, hidden: true });
  const cual = { CATEGORIA: valores(categorias, t('Categoría')), PASILLO: valores(pasillos, t('Pasillo')) };
  const que = (v, titulo, ayuda) => opcion({
    type: 'radio', name: 'alcance', value: v, checked: v === alcance,
    onchange: () => { alcance = v; for (const [k, s] of Object.entries(cual)) s.hidden = k !== v; },
  }, titulo, ayuda);
  const btn = h('button.principal.ancho', { type: 'submit' }, t('Empezar a contar'));
  return h('div', null, cabeza(t('Contar'), { bajo: estado.bodega.nombre, dibujo: 'conteo' }),
    formar(btn, () => abrir({ alcance, valor: cual[alcance]?.value || '' }), [
      h('fieldset', null, h('legend', null, t('¿Qué vas a contar?')),
        que('TODO', t('Toda la bodega'), t('Pueden contar varias personas a la vez.')),
        categorias.length > 0 && [que('CATEGORIA', t('Una categoría'), t('Al final avisa lo que faltó contar de ella.')), cual.CATEGORIA],
        pasillos.length > 0 && [que('PASILLO', t('Un pasillo'), t('La primera parte de la ubicación: en A-03 es A.')), cual.PASILLO]),
      h('p.nota', null, t('Puedes seguir vendiendo mientras cuentas. Funciona sin señal.'))], btn, { class: 'papel' }));
}

/** Alguém fechou enquanto este aparelho estava sem sinal. O que ficou de fora não some calado. */
function yaCerrado(c) {
  const quedan = sinSubir(c);
  const usarlos = (ev) => intentar(ev.currentTarget, async () => {
    const lineas = Object.fromEntries(quedan.map((l) => [l.producto, { ...l, base: null, choque: null, error: '' }]));
    await olvidar(c);
    await abrir({ alcance: c.alcance, valor: c.valor }, lineas);
  });
  return h('div', null, cabeza(t('Este conteo ya se cerró'), { volver: '#/', bajo: t('Conteo {n}', { n: num(c.numero) }) }),
    h('p.cinta.roja', null, t('Lo cerraron antes de que {cuantos} a subir. No cambiaron el stock.',
      { cuantos: varios(quedan.length, 'producto que contaste alcanzara', 'productos que contaste alcanzaran') })),
    h('div.lista', null, quedan.map((l) => h('div.fila', null, h('span.crece', null, l.nombre), h('span.cifra', null, num(l.cantidad))))),
    h('div.botones', null, h('button', { onclick: async () => { await olvidar(c); repintar(); } }, t('Descartarlos')),
      h('button.principal', { onclick: usarlos }, t('Usarlos en un conteo nuevo'))));
}
