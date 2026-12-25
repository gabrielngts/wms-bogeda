// O controle de cada filtro, segundo o tipo que diz o servidor. Todos têm valor(): o texto que vai no endereço.
import { h } from '../../base/elementos.js';
import { claveEn, corta } from '../../base/formato.js';
import { elegir, numero } from '../../base/formularios.js';
import { t } from '../../base/idioma.js';

const OTRO = 'otro';

export function controlDe(f) {
  if (f.tipo === 'numero') {
    const el = numero(f.valor, { decimales: false });
    return Object.assign(el, { valor: () => el.leer() ?? '' });
  }
  if (f.tipo === 'periodo') return periodo(f);
  const femenino = ['bodega', 'categoria'].includes(f.tipo);
  const el = elegir([...(f.exige ? [] : [['', femenino ? t('Todas') : t('Todos')]]), ...f.opciones], f.valor);
  return Object.assign(el, { valor: () => el.value });
}

/** Um dos períodos prontos ou duas datas. */
function periodo(f) {
  const libre = f.valor?.includes('_'), [a, b] = libre ? f.valor.split('_') : [claveEn(-29), claveEn(0)];
  const desde = h('input', { type: 'date', value: a, 'aria-label': t('Desde') }), hasta = h('input', { type: 'date', value: b, 'aria-label': t('Hasta') });
  const fechas = h('div.dos', { hidden: !libre }, desde, hasta);
  const cual = elegir([['', t('Desde siempre')], ...f.opciones, [OTRO, t('Entre dos fechas')]], libre ? OTRO : f.valor,
    { 'aria-label': f.nombre, onchange: () => { fechas.hidden = cual.value !== OTRO; } });
  return Object.assign(h('div.periodo', null, cual, fechas), { valor: () => (cual.value === OTRO ? `${desde.value}_${hasta.value}` : cual.value) });
}

/** ['Período: Últimos 30 días', …]: o que se pediu, para a folha impressa. */
export const enPalabras = (filtros) => filtros.filter((f) => f.valor).map((f) => {
  const opcion = f.opciones?.find(([k]) => String(k) === String(f.valor));
  return `${f.nombre}: ${opcion ? opcion[1] : f.tipo === 'periodo' ? f.valor.split('_').map(corta).join(' – ') : f.valor}`;
});
