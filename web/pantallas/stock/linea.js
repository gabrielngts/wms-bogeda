// Uma linha da entrada, da saída ou do traslado.
import { h, icono } from '../../base/elementos.js';
import { esAdmin, estado } from '../../base/estado.js';
import { corta, juntar, num, pesos, redondo, varios } from '../../base/formato.js';
import { elegir, numero } from '../../base/formularios.js';
import { t } from '../../base/idioma.js';
import { conPasos, etiquetaLotes, letrero } from '../../base/partes.js';
import { cantidad } from '../../lector/cantidad.js';
import { hoy } from '../../local/almacen.js';
import { camposDeLote } from './comun.js';

/** `m` é o Movimiento. `alCambiar()` refaz a soma. O nó sabe se pintar(tambienCantidad). */
export function linea(m, x, { lector, alCambiar, quitar, otroLote }) {
  const { entra } = m;
  const cambio = (tambienCantidad) => { m.guardar(); nodo.pintar(tambienCantidad); alCambiar(); };
  const cuantos = cantidad(x, 'cantidad', { unidad: x.unidad, 'aria-label': t('Cantidad de {nombre}', { nombre: x.nombre }), lector, alCambiar: () => cambio() });
  const alPoner = (clave) => (n) => { x[clave] = n; cambio(); };
  const dinero = entra
    ? numero(x.costo, { costo: true, placeholder: x.actual ? num(Math.round(x.actual)) : '',
      'aria-label': t('Costo de {nombre}', { nombre: x.nombre }), alCambiar: alPoner('costo') })
    : esAdmin() ? numero(x.precio, { decimales: false, 'aria-label': t('Precio de {nombre}', { nombre: x.nombre }), alCambiar: alPoner('precio') })
      : h('span', null, pesos(x.precio));
  const total = h('span.total'), queda = h('span.queda'), aviso = h('small.nota-linea'), lotes = h('div.lote-linea');
  const nodo = h('div.linea', null,
    h('div.que', null, h('b', null, x.nombre), h('small', null, x.sku, ' ', letrero(x.ubicacion)), aviso),
    conPasos(cuantos, (d) => cuantos.mover(d, 1)),
    h('label.dinero', null, h('span', null, entra ? t('Costo sin IVA') : t('Precio')), dinero),
    total, queda,
    h('button.quieto.quitar', { 'aria-label': t('Quitar {nombre}', { nombre: x.nombre }), onclick: quitar }, icono('cerrar')),
    x.controla_lote && (entra ? camposDeLote(x, () => m.guardar(), otroLote) : lotes));

  nodo.pintar = (tambienCantidad) => {
    if (tambienCantidad) cuantos.poner(x.cantidad);
    const n = x.cantidad || 0, resta = redondo(x.disponible + (entra ? n : -n)), falta = !entra && resta < 0;
    total.textContent = entra && !esAdmin() && x.costo === null ? '' : pesos(n * m.valor(x));
    queda.textContent = num(resta);
    queda.classList.toggle('rojo', falta);
    aviso.textContent = juntar(
      x.caja && n % x.caja === 0 && x.unidad === 'UN' && t('{cuantos} de {caja}', { cuantos: varios(n / x.caja, 'caja', 'cajas'), caja: num(x.caja) }),
      falta ? (x.disponible > 0 ? t('solo quedan {n}', { n: num(x.disponible) }) : t('no queda'))
        : m.traslado && t('quedan {n} en {bodega}', { n: num(resta), bodega: m.nombreDe(m.origen) }),
      m.sinCosto(x) && t('sin costo no se puede calcular el margen'),
      m.esVenta && !x.precio && t('sin precio'));
    aviso.classList.toggle('rojo', falta || m.sinCosto(x));
    if (x.controla_lote && !entra) lotesQueSalen();
  };

  /** O app escolhe o que vence primeiro. Dá para trocar. Só se refaz se algo mudou: a pessoa pode estar escolhendo. */
  let vistos = '';
  function lotesQueSalen() {
    const marca = JSON.stringify([m.origen, m.llevaVencido, x.cantidad, x.lote]);
    if (marca === vistos) return;
    vistos = marca;
    const { hay, van } = m.lotes(x);
    const nombre = ([lote, vence, n]) => juntar(t('Lote {lote}', { lote }), vence && t('vence {fecha}', { fecha: corta(vence) }), t('hay {n}', { n: num(n) }));
    lotes.replaceChildren(h('div', null,
      hay.length > 1 && elegir([['', t('Sale primero lo que vence antes')], ...hay.filter(([lote]) => lote).map((l) => [l[0], nombre(l)])], x.lote || '',
        { 'aria-label': t('Lote de {nombre}', { nombre: x.nombre }), onchange: (ev) => { x.lote = ev.target.value; cambio(); } }),
      etiquetaLotes(van, hoy(), estado.empresa.dias_aviso)));
  }
  nodo.pintar();
  return nodo;
}
