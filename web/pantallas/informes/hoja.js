// O resultado: uma tabela de verdade, que se copia para o Excel e se imprime. No celular cada linha é uma ficha.
import { h, icono } from '../../base/elementos.js';
import { clave, corta, hora, mes, num, pesos } from '../../base/formato.js';
import { t } from '../../base/idioma.js';

const ESCRIBE = {
  numero: num, plata: pesos, costo: pesos, por_ciento: (n) => `${num(n)} %`, fecha: corta, mes,
  momento: (iso) => `${corta(clave(new Date(iso)))} ${hora(iso)}`, si_no: (x) => (x ? t('Sí') : t('No')),
};
const NUMEROS = ['numero', 'plata', 'costo', 'por_ciento'];

/** Como se pode ordenar, para o celular, que não mostra os títulos. O maior e o mais novo primeiro. */
export const ordenes = (r) => r.columnas.map((c) => [([...NUMEROS, 'fecha', 'momento', 'mes'].includes(c.tipo) ? '-' : '') + c.k, c.nombre]);

/** `ordenar('-valor')`: do maior ao menor. */
export function hoja(r, ordenar) {
  const texto = (c, x) => (x === null || x === '' ? '' : (ESCRIBE[c.tipo] || String)(x));
  // Um dado comprido leva a linha inteira da ficha, igual em todas as fichas.
  const larga = (c, i) => r.filas.some((f) => texto(c, [f[i]].flat()[0]).length > 9);
  const columnas = r.columnas.map((c, i) => {
    const numero = NUMEROS.includes(c.tipo);
    return { ...c, numero, clase: numero ? 'numero' : larga(c, i) ? 'larga' : '' };
  });
  // Vermelho é perda de dinheiro. Uma saída também é negativa, e não é problema.
  const celda = (c, x) => {
    const [valor, id] = Array.isArray(x) ? x : [x], escrito = texto(c, valor);
    return h('td', { class: c.clase + (c.numero && c.tipo !== 'numero' && valor < 0 ? ' rojo' : ''), data: { titulo: c.nombre }, title: escrito.length > 40 ? escrito : null },
      id && c.va_a ? h('a', { href: `#/${c.va_a}/${id}` }, escrito) : escrito);
  };
  const cabeza = (c) => {
    const sube = r.orden === c.k, baja = r.orden === '-' + c.k;
    // O primeiro toque num número mostra o maior; num nome, o primeiro do abecedário.
    const sigue = (sube || (!baja && c.numero) ? '-' : '') + c.k;
    return h('th', { class: c.clase, scope: 'col', 'aria-sort': sube ? 'ascending' : baja ? 'descending' : 'none' },
      h('button.quieto', { onclick: () => ordenar(sigue) }, c.nombre, (sube || baja) && icono('sigue')));
  };
  const total = (c, i) => (c.k in r.totales ? celda(c, r.totales[c.k]) : h('td', null, i ? '' : t('Total')));
  return h('div.hoja', { tabIndex: 0, role: 'region', 'aria-label': r.nombre }, h('table', null,
    h('thead', null, h('tr', null, columnas.map(cabeza))),
    h('tbody', null, r.filas.map((f) => h('tr', null, columnas.map((c, i) => celda(c, f[i]))))),
    Object.keys(r.totales).length > 0 && h('tfoot', null, h('tr', null, columnas.map(total)))));
}
