// Uma linha do pedido que se prepara ou da compra que chega.
import { h, icono } from '../../base/elementos.js';
import { medida, num } from '../../base/formato.js';
import { campo, numero } from '../../base/formularios.js';
import { t, tn } from '../../base/idioma.js';
import { conPasos, letrero } from '../../base/partes.js';
import { cantidad } from '../../lector/cantidad.js';
import { camposDeLote } from './comun.js';

/** `p` é a Preparacion. `alCambiar()` refaz a tela toda: linhas do mesmo produto dependem umas das outras. */
export function lineaPedido(p, x, { lector, alCambiar, quitar, otroLote }) {
  const { entra } = p, estaba = p.d.lineas.some((l) => l.producto === x.id);
  const guardar = () => p.guardar();
  const cambio = () => { guardar(); alCambiar(); };
  const cuantos = cantidad(x, 'hecha', {
    unidad: x.unidad, placeholder: '0',
      'aria-label': entra ? t('Llegaron de {nombre}', { nombre: x.nombre }) : t('Preparadas de {nombre}', { nombre: x.nombre }), lector, alCambiar: cambio,
  });
  const avance = h('p.avance');
  const nodo = h('div.linea', null,
    h('div.que', null, h('b', null, x.nombre), h('small', null, x.sku, ' ', letrero(x.ubicacion)), avance),
    entra ? [
      h('div.numeros', null, campo(t('Llegaron'), cuantos),
        campo(t('Dañadas'), numero(x.danada, { decimales: x.unidad !== 'UN', placeholder: '0', alCambiar: (n) => { x.danada = n; cambio(); } }))),
      x.controla_lote && camposDeLote(x, guardar, otroLote),
      !x.pedida && h('button.quieto.quitar', { 'aria-label': t('Quitar {nombre}', { nombre: x.nombre }), onclick: quitar }, icono('cerrar')),
    ] : conPasos(cuantos, (d) => cuantos.mover(d, 0, x.pedida)));

  nodo.fijar = (n) => cuantos.fijar(n);
  nodo.pintar = () => {
    const van = p.hecha(x.id), falta = p.falta(x);
    const resto = falta < 0 ? t('{n} de más', { n: num(-falta) }) : falta > 0 && van > 0 ? (falta === 1 ? t('falta 1') : t('faltan {n}', { n: num(falta) })) : '';
    avance.replaceChildren(...(x.pedida
      ? [...tn('{van} de {pedida}', { van: h('b', null, num(van)), pedida: medida(x.pedida, x.unidad) }), resto && ` · ${resto}`]
      : [estaba ? t('otro lote') : t('no estaba en la compra')]));
    avance.classList.toggle('completo', x.pedida > 0 && falta <= 0);
    avance.classList.toggle('falta', falta > 0 && van > 0);
  };
  return nodo;
}
