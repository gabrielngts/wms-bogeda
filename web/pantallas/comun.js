// O que mais de uma seção usa.
import { h, icono } from '../base/elementos.js';
import { estado } from '../base/estado.js';
import { conSigno, cuando, diaSolo, juntar, MOTIVO, num, tituloDoc, varios } from '../base/formato.js';
import { elegir, formulario } from '../base/formularios.js';
import { api, red } from '../base/servidor.js';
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

/** `momento` já formatado: na lista agrupada por dia basta a hora. */
export function filaDoc(d, momento = cuando(d.fecha)) {
  if (d.tipo === 'CONTEO') return filaConteo(d, momento);
  const abierto = d.estado === 'PENDIENTE', anulado = d.estado === 'ANULADO', entra = d.tipo === 'ENTRADA', traslado = d.tipo === 'TRASLADO';
  const que = d.contacto || (traslado ? `${d.bodega} → ${d.destino}` : entra || d.tipo === 'SALIDA' ? MOTIVO[d.motivo].toLowerCase() : MOTIVO[d.motivo]);
  const cosas = d.resumen || varios(d.productos, 'producto', 'productos'), conSentido = !traslado && !d.pendiente && d.cantidad;
  return h('a.fila', { href: '#/documentos/' + d.id, class: anulado ? 'anulado' : '' },
    h('span.crece', null,
      h('b', null, tituloDoc(d), h('span.suave', null, ' · ', que)),
      h('small', null, d.pendiente
        ? juntar(cosas, !abierto ? momento : d.entrega && `${entra ? 'llega' : 'para'} ${diaSolo(d.entrega).toLowerCase()}`, estado.bodegas.length > 1 && d.bodega)
        : juntar(cosas, momento, d.quien)),
      abierto && h('span.estado.pendiente', null, entra ? 'por llegar' : 'por preparar'),
      abierto && d.entrega && d.entrega < hoy() && h('span.marca-roja', null, entra ? 'atrasada' : 'atrasado'),
      d.revisar && h('span.marca-roja', null, 'por revisar'),
      anulado && h('span.marca-gris', null, 'anulado')),
    d.cantidad !== null && h('span.cifra', { class: conSentido > 0 && !anulado ? 'verde' : '' }, (conSentido ? conSigno : num)(d.cantidad)));
}
function filaConteo(d, momento) {
  const abierto = d.estado === 'PENDIENTE', anulado = d.estado === 'ANULADO';
  return h('a.fila', { href: abierto ? '#/conteo' : '#/documentos/' + d.id, class: anulado ? 'anulado' : '' },
    h('span.crece', null,
      h('b', null, tituloDoc(d), h('span.suave', null, ' · ', MOTIVO[d.motivo].toLowerCase())),
      h('small', null, juntar(varios(d.productos, 'producto', 'productos'), momento, d.quien)),
      abierto && h('span.marca-gris', null, 'abierto'), anulado && h('span.marca-gris', null, 'descartado')),
    d.diferencias !== null && h('small', null, d.diferencias ? varios(d.diferencias, 'diferencia', 'diferencias') : 'todo calzó'));
}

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
