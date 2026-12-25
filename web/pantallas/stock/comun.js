// Perguntas e campos que servem a tudo que move estoque.
import { pregunta } from '../../base/avisos.js';
import { h, icono } from '../../base/elementos.js';
import { nombreDanados } from '../../base/estado.js';
import { corta } from '../../base/formato.js';
import { campo, escrito } from '../../base/formularios.js';
import { t } from '../../base/idioma.js';
import { hoy } from '../../local/almacen.js';

/** Ao entrar, o lote se escreve em `x`. Basta o número ou o vencimento. */
export const camposDeLote = (x, alCambiar, otroLote) => h('div.lote-linea', null,
  campo(t('Lote N°'), escrito(x, 'lote', alCambiar, { maxLength: 40 })),
  campo(t('Vence'), escrito(x, 'vencimiento', alCambiar, { type: 'date' })),
  h('button.quieto', { onclick: otroLote }, icono('mas1'), t('Otro lote')));

export const sinDecirLote = (x) => x.controla_lote && !x.lote?.trim() && !x.vencimiento;
export const llegaVencida = (x) => x.controla_lote && x.vencimiento && x.vencimiento < hoy();
export const esVencida = (titulo, x, boton) => pregunta(titulo,
  t('{nombre} venció el {fecha}. Si sigues, va a {danados} y no se vende.', { nombre: x.nombre, fecha: corta(x.vencimiento), danados: nombreDanados() }), boton, t('Corregir'));

/** Já há outro a medias na tela onde este ia ser escrito. */
export const TERMINA = {
  entrada: t('Primero termina la entrada que tienes a medias.'), salida: t('Primero termina la salida que tienes a medias.'),
  traslado: t('Primero termina el traslado que tienes a medias.'),
};
export const esOtraFactura = (texto) => pregunta(t('Factura repetida'), texto, t('Sí, es otra'), t('No, cancelar'));
