// O que mais de uma seção usa.
import { h, icono } from '../base/elementos.js';
import { estado } from '../base/estado.js';
import { conSigno, cuando, dia, diaSolo, hora, MOTIVO, num, tituloDoc, varios } from '../base/formato.js';
import { elegir, formulario } from '../base/formularios.js';
import { api, red } from '../base/servidor.js';
import { tabla } from '../base/tabla.js';
import { hoy, local } from '../local/almacen.js';
import { deAqui } from '../local/catalogo.js';
import { ciclo, conRespaldo } from '../local/ciclo.js';

/** Sem sinal, diz de quando é o que se vê. A tela se refaz sozinha quando o sinal volta. */
export const notaGuardado = (extra = '') => red.sinSenal
  && h('p.nota.guardado', { data: { guardado: '' } }, `Sin señal. ${extra}Stock de ${cuando(local.hora)}.`);

/** Linha que leva a outra parte: com `href`, um enlace. Com `onclick`, um botão. */
export const filaQueSigue = (props, titulo, texto) => h(props.href ? 'a.fila' : 'button.fila', props,
  h('span.crece', null, !texto ? titulo : [h('b', null, titulo), h('small', null, texto)]), icono('sigue'));

/**
 * O produto que vem no endereço (?agregar=12&factor=6), como ao voltar de criá-lo. Devolve [produto, fator] ou nada.
 * Tira do endereço: recarregar a página não pode somar de novo.
 */
export async function productoDelCamino(q, ruta) {
  if (String(q)) history.replaceState(history.state, '', '#/' + ruta);
  const id = Number(q.get('agregar'));
  if (!id) return null;
  if (!deAqui(id)) await ciclo(); // recém-criado: ainda não estava neste aparelho
  const p = deAqui(id);
  return p && [p, Number(q.get('factor')) || 1];
}

// ------------------------------------------------------------ documentos em uma lista

const deQue = (d) => d.contacto || (d.tipo === 'TRASLADO' ? `${d.bodega} → ${d.destino}`
  : ['ENTRADA', 'SALIDA', 'CONTEO'].includes(d.tipo) ? MOTIVO[d.motivo].toLowerCase() : MOTIVO[d.motivo]);

/** A situação, sempre com palavra. Um documento fechado e em ordem não leva nada. */
function estadoDe(d) {
  const conteo = d.tipo === 'CONTEO', entra = d.tipo === 'ENTRADA';
  if (d.estado === 'ANULADO') return h('span.estado', null, conteo ? 'descartado' : 'anulado');
  if (d.revisar) return h('span.estado.malo', null, 'por revisar');
  if (d.estado !== 'PENDIENTE') return null;
  if (conteo) return h('span.estado.medio', null, 'abierto');
  return d.entrega && d.entrega < hoy() ? h('span.estado.malo', null, entra ? 'atrasada' : 'atrasado')
    : h('span.estado.medio', null, entra ? 'por llegar' : 'por preparar');
}
function cantidadDe(d) {
  if (d.tipo === 'CONTEO') return d.diferencias === null ? null : h('small', null, d.diferencias ? varios(d.diferencias, 'diferencia', 'diferencias') : 'todo calzó');
  if (d.cantidad === null) return null;
  const conSentido = d.tipo !== 'TRASLADO' && !d.pendiente && d.cantidad;
  return h('b.cifra', { class: conSentido > 0 && d.estado !== 'ANULADO' ? 'verde' : '' }, (conSentido ? conSigno : num)(d.cantidad));
}
const fechaDe = (d, porDia) => (d.pendiente && d.estado === 'PENDIENTE'
  ? d.entrega && `${d.tipo === 'ENTRADA' ? 'llega' : 'para'} ${diaSolo(d.entrega).toLowerCase()}`
  : porDia ? [h('span.solo-pc', null, dia(d.fecha), ', '), hora(d.fecha)] : cuando(d.fecha));

/** `porDia`: no celular a lista já vem separada por dia, então basta a hora. `corta`: sem o que se vê ao abrir. */
export const tablaDocs = ({ porDia = false, corta = false } = {}) => tabla([
  ['Documento', (d) => [tituloDoc(d), h('span.suave.solo-movil', null, ' · ', deQue(d))]],
  ['Contacto o motivo', deQue, 'solo-pc', 'minmax(150px, 2fr)'],
  ['Productos', (d) => d.resumen || varios(d.productos, 'producto', 'productos'), '', 'minmax(120px, 2fr)'],
  ['Fecha', (d) => fechaDe(d, porDia)],
  ...(estado.bodegas.length > 1 && !corta ? [['Bodega', (d) => d.bodega, 'solo-pc']] : []),
  ['Registró', (d) => (d.pendiente ? '' : d.quien)],
  ...(corta ? [] : [['Estado', estadoDe, 'situacion']]),
  ['Cantidad', cantidadDe, 'fin'],
], (d) => ({ href: d.tipo === 'CONTEO' && d.estado === 'PENDIENTE' ? '#/conteo' : '#/documentos/' + d.id, class: d.estado === 'ANULADO' ? 'anulado' : '' }));

// ------------------------------------------------------------ fornecedor ou cliente

/** Select de fornecedor ou cliente, com a opção de criar um na hora. */
export async function elegirContacto(rol, valor) {
  const cliente = rol === 'cliente';
  const { filas } = await conRespaldo(() => api('GET', 'contactos?tipo=' + rol), () => ({ filas: local.contactos.filter((c) => c['es_' + rol]) }));
  const s = elegir([['', cliente ? 'Sin cliente' : 'Sin proveedor'], ...filas.map((c) => [c.id, c.nombre]), ['nuevo', `+ Crear ${rol}…`]],
    filas.some((c) => String(c.id) === String(valor)) ? valor : '');
  let antes = s.value;
  s.addEventListener('change', async (ev) => {
    if (s.value !== 'nuevo') { antes = s.value; return; }
    ev.stopImmediatePropagation();
    s.value = antes;
    const c = await formulario(cliente ? 'Cliente nuevo' : 'Proveedor nuevo',
      [{ k: 'nombre', nombre: 'Nombre', maximo: 120 }, { k: 'rut', nombre: 'RUT (opcional)', maximo: 20 }], null,
      (d) => api('POST', 'contactos', { ...d, ['es_' + rol]: true }));
    if (!c) return;
    local.contactos.push(c);
    s.insertBefore(h('option', { value: c.id }, c.nombre), s.lastElementChild);
    s.value = antes = String(c.id);
    s.dispatchEvent(new Event('change'));
  });
  return s;
}
