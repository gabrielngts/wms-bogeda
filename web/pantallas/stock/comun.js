// Perguntas e campos que servem a tudo que move estoque.
import { pregunta } from '../../base/avisos.js';
import { h, icono } from '../../base/elementos.js';
import { nombreDanados } from '../../base/estado.js';
import { corta } from '../../base/formato.js';
import { campo, escrito } from '../../base/formularios.js';
import { hoy } from '../../local/almacen.js';

/** Ao entrar, o lote se escreve em `x`. Basta o número ou o vencimento. */
export const camposDeLote = (x, alCambiar, otroLote) => h('div.lote-linea', null,
  campo('Lote N°', escrito(x, 'lote', alCambiar, { maxLength: 40 })),
  campo('Vence', escrito(x, 'vencimiento', alCambiar, { type: 'date' })),
  h('button.quieto', { onclick: otroLote }, icono('mas1'), 'Otro lote'));

export const sinDecirLote = (x) => x.controla_lote && !x.lote?.trim() && !x.vencimiento;
export const llegaVencida = (x) => x.controla_lote && x.vencimiento && x.vencimiento < hoy();
export const esVencida = (titulo, x, si, boton) => pregunta(titulo,
  `${x.nombre} venció el ${corta(x.vencimiento)}. Si lo ${si}, va a ${nombreDanados()} y no se vende.`, boton, 'Corregir');

export const esOtraFactura = (texto) => pregunta('Factura repetida', texto, 'Sí, es otra', 'No, cancelar');
