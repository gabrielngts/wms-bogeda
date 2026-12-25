// Uma linha do pedido que se prepara ou da compra que chega.
import { h, icono } from '../../base/elementos.js';
import { medida, num } from '../../base/formato.js';
import { campo, numero } from '../../base/formularios.js';
import { conPasos, letrero } from '../../base/partes.js';
import { cantidad } from '../../lector/cantidad.js';
import { camposDeLote } from './comun.js';

/** `p` é a Preparacion. `alCambiar()` refaz a tela toda: linhas do mesmo produto dependem umas das outras. */
export function lineaPedido(p, x, { lector, alCambiar, quitar, otroLote }) {
  const { entra } = p, estaba = p.d.lineas.some((l) => l.producto === x.id);
  const guardar = () => p.guardar();
  const cambio = () => { guardar(); alCambiar(); };
  const cuantos = cantidad(x, 'hecha', {
    unidad: x.unidad, placeholder: '0', 'aria-label': `${entra ? 'Llegaron' : 'Preparadas'} de ${x.nombre}`, lector, alCambiar: cambio,
  });
  const avance = h('p.avance');
  const nodo = h('div.linea', null,
    h('div.que', null, h('b', null, x.nombre), h('small', null, x.sku, ' ', letrero(x.ubicacion)), avance),
    entra ? [
      h('div.numeros', null, campo('Llegaron', cuantos),
        campo('Dañadas', numero(x.danada, { decimales: x.unidad !== 'UN', placeholder: '0', alCambiar: (n) => { x.danada = n; cambio(); } }))),
      x.controla_lote && camposDeLote(x, guardar, otroLote),
      !x.pedida && h('button.quieto.quitar', { 'aria-label': `Quitar ${x.nombre}`, onclick: quitar }, icono('cerrar')),
    ] : conPasos(cuantos, (d) => cuantos.mover(d, 0, x.pedida)));

  nodo.fijar = (n) => cuantos.fijar(n);
  nodo.pintar = () => {
    const van = p.hecha(x.id), falta = p.falta(x);
    avance.replaceChildren(...(x.pedida
      ? [h('b', null, num(van)), ` de ${medida(x.pedida, x.unidad)}`, falta > 0 && van > 0 ? ` · ${falta === 1 ? 'falta' : 'faltan'} ${num(falta)}` : falta < 0 ? ` · ${num(-falta)} de más` : '']
      : [estaba ? 'otro lote' : 'no estaba en la compra']));
    avance.classList.toggle('completo', x.pedida > 0 && falta <= 0);
    avance.classList.toggle('falta', falta > 0 && van > 0);
  };
  return nodo;
}
