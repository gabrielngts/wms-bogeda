// O que mais de uma seção usa.
import { copiar, dialogo } from '../base/avisos.js';
import { h, icono } from '../base/elementos.js';
import { estado } from '../base/estado.js';
import { conSigno, cuando, dia, diaSolo, enFrase, hora, medida, MOTIVO, num, tituloDoc, varios } from '../base/formato.js';
import { elegir, formulario } from '../base/formularios.js';
import { t } from '../base/idioma.js';
import { api, red } from '../base/servidor.js';
import { tabla } from '../base/tabla.js';
import { hoy, local } from '../local/almacen.js';
import { deAqui } from '../local/catalogo.js';
import { ciclo, conRespaldo } from '../local/ciclo.js';

/** Sem sinal, diz de quando é o que se vê. A tela se refaz sozinha quando o sinal volta. */
export const notaGuardado = (extra = '') => red.sinSenal
  && h('p.nota.guardado', { data: { guardado: '' } }, [t('Sin señal.'), extra, t('Stock de {hora}.', { hora: cuando(local.hora) })].filter(Boolean).join(' '));

/** Linha que leva a outra parte: com `href`, um enlace. Com `onclick`, um botão. */
export const filaQueSigue = (props, titulo, texto) => h(props.href ? 'a.fila' : 'button.fila', props,
  h('span.crece', null, !texto ? titulo : [h('b', null, titulo), h('small', null, texto)]), icono('sigue'));

/** Leva a lista, com o que se busca e se filtra agora, ao relatório que a exporta. `filtros(filtro)`: os nomes de lá. */
export const botonExportar = (informe, filtros) => h('a.boton', { href: '#/informes/' + informe, onclick: (ev) => {
  const q = new URLSearchParams(location.hash.split('?')[1]), p = new URLSearchParams(filtros(q.get('filtro') || ''));
  if (q.get('q')) p.set('q', q.get('q'));
  ev.currentTarget.href = `#/informes/${informe}?${p}`;
} }, icono('importar'), t('Exportar'));

// ------------------------------------------------------------ chaves para outro sistema

export const duraciones = () => [['30', t('30 días')], ['90', t('90 días')], ['365', t('1 año')], ['', t('Hasta que la revoque')]];

/** Uma chave recém-criada. `cosas`: [[o que é, texto que se copia]]. */
export const mostrarUnaVez = (titulo, cosas) => dialogo(titulo, (cerrar) => [
  h('p.cinta', null, t('Cópialo ahora: no se vuelve a mostrar. Quien lo tenga entra con tu permiso.')),
  cosas.map(([que, texto]) => h('div.copiable', null, h('b', null, que), h('code', null, texto),
    h('button', { onclick: () => copiar(texto) }, icono('copiar'), t('Copiar')))),
  h('div.botones', null, h('button.principal', { onclick: () => cerrar(true) }, t('Listo')))]);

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

// ------------------------------------------------------------ comprar

/** Já há outro a medias na tela onde este ia ser escrito. */
export const TERMINA = {
  entrada: t('Primero termina la entrada que tienes a medias.'), salida: t('Primero termina la salida que tienes a medias.'),
  traslado: t('Primero termina el traslado que tienes a medias.'),
};
const MAX_ENLACE = 6000; // letras: um endereço maior que isto não abre

/** Leva a lista de uma compra ao chat do fornecedor. `lineas`: [[produto, quantas]]. Um celular do Chile se guarda sem o 56. */
export function porWhatsApp(contacto, lineas) {
  const fono = (local.contactos.find((c) => c.id === contacto)?.telefono || '').replace(/\D/g, '');
  const texto = [t('Hola. Este es un pedido de {empresa}:', { empresa: estado.empresa.nombre }), ...lineas.map(([id, n]) => {
    const p = local.productos.get(id), codigo = p?.codigos.find(([, factor]) => factor === 1)?.[0];
    return p && `• ${p.nombre}${codigo ? ` (${codigo})` : ''}: ${medida(n, p.unidad)}`;
  })].filter(Boolean).join('\n');
  const href = `https://wa.me/${fono.length === 9 ? '56' + fono : fono.length > 10 ? fono : ''}?text=${encodeURIComponent(texto)}`;
  return href.length > MAX_ENLACE ? h('button', { onclick: () => copiar(texto) }, icono('copiar'), t('Copiar la lista'))
    : h('a.boton', { href, target: '_blank', rel: 'noopener' }, icono('mensaje'), t('Enviar por WhatsApp'));
}

// ------------------------------------------------------------ documentos em uma lista

const deQue = (d) => d.contacto || (d.tipo === 'TRASLADO' ? `${d.bodega} → ${d.destino}`
  : ['ENTRADA', 'SALIDA', 'CONTEO'].includes(d.tipo) ? MOTIVO[d.motivo].toLowerCase() : MOTIVO[d.motivo]);

/** A situação, sempre com palavra. Um documento fechado e em ordem não leva nada. */
function estadoDe(d) {
  const conteo = d.tipo === 'CONTEO', entra = d.tipo === 'ENTRADA';
  if (d.estado === 'ANULADO') return h('span.estado', null, conteo ? t('descartado') : t('anulado'));
  if (d.revisar) return h('span.estado.malo', null, t('por revisar'));
  if (d.estado !== 'PENDIENTE') return null;
  if (conteo) return h('span.estado.medio', null, t('abierto'));
  return d.entrega && d.entrega < hoy() ? h('span.estado.malo', null, entra ? t('atrasada') : t('atrasado'))
    : h('span.estado.medio', null, entra ? t('por llegar') : t('por preparar'));
}
function cantidadDe(d) {
  if (d.tipo === 'CONTEO') return d.diferencias === null ? null : h('small', null, d.diferencias ? varios(d.diferencias, 'diferencia', 'diferencias') : t('todo calzó'));
  if (d.cantidad === null) return null;
  const conSentido = d.tipo !== 'TRASLADO' && !d.pendiente && d.cantidad;
  return h('b.cifra', { class: conSentido > 0 && d.estado !== 'ANULADO' ? 'verde' : '' }, (conSentido ? conSigno : num)(d.cantidad));
}
const fechaDe = (d, porDia) => (d.pendiente && d.estado === 'PENDIENTE'
  ? d.entrega && (d.tipo === 'ENTRADA' ? t('llega {cuando}', { cuando: enFrase(diaSolo(d.entrega)) }) : t('para {cuando}', { cuando: enFrase(diaSolo(d.entrega)) }))
  : porDia ? [h('span.solo-pc', null, dia(d.fecha), ', '), hora(d.fecha)] : cuando(d.fecha));

/** `porDia`: no celular a lista já vem separada por dia, então basta a hora. `corta`: sem o que se vê ao abrir. */
export const tablaDocs = ({ porDia = false, corta = false } = {}) => tabla([
  [t('Documento'), (d) => [tituloDoc(d), h('span.suave.solo-movil', null, ' · ', deQue(d))]],
  [t('Contacto o motivo'), deQue, 'solo-pc', 'minmax(150px, 2fr)'],
  [t('Productos'), (d) => d.resumen || varios(d.productos, 'producto', 'productos'), '', 'minmax(120px, 2fr)'],
  [t('Fecha'), (d) => fechaDe(d, porDia)],
  ...(estado.bodegas.length > 1 && !corta ? [[t('Bodega'), (d) => d.bodega, 'solo-pc']] : []),
  [t('Registró'), (d) => (d.pendiente ? '' : d.quien)],
  ...(corta ? [] : [[t('Estado'), estadoDe, 'situacion']]),
  [t('Cantidad'), cantidadDe, 'fin'],
], (d) => ({ href: d.tipo === 'CONTEO' && d.estado === 'PENDIENTE' ? '#/conteo?bodega=' + d.bodega_id : '#/documentos/' + d.id, class: d.estado === 'ANULADO' ? 'anulado' : '' }));

// ------------------------------------------------------------ fornecedor ou cliente

/** Select de fornecedor ou cliente, com a opção de criar um na hora. */
export async function elegirContacto(rol, valor) {
  const cliente = rol === 'cliente';
  const { filas } = await conRespaldo(() => api('GET', 'contactos?tipo=' + rol), () => ({ filas: local.contactos.filter((c) => c['es_' + rol]) }));
  const s = elegir([['', cliente ? t('Sin cliente') : t('Sin proveedor')], ...filas.map((c) => [c.id, c.nombre]),
    ['nuevo', cliente ? t('+ Crear cliente…') : t('+ Crear proveedor…')]],
    filas.some((c) => String(c.id) === String(valor)) ? valor : '');
  let antes = s.value;
  s.addEventListener('change', async (ev) => {
    if (s.value !== 'nuevo') { antes = s.value; return; }
    ev.stopImmediatePropagation();
    s.value = antes;
    const c = await formulario(cliente ? t('Cliente nuevo') : t('Proveedor nuevo'),
      [{ k: 'nombre', nombre: t('Nombre'), maximo: 120 }, { k: 'rut', nombre: t('RUT (opcional)'), maximo: 20 }], null,
      (d) => api('POST', 'contactos', { ...d, ['es_' + rol]: true }));
    if (!c) return;
    local.contactos.push(c);
    s.insertBefore(h('option', { value: c.id }, c.nombre), s.lastElementChild);
    s.value = antes = String(c.id);
    s.dispatchEvent(new Event('change'));
  });
  return s;
}
