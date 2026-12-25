// Um documento fechado não se edita: anula-se ou devolve-se. Se ainda está aberto, prepara-se.
import { avisar, dialogo, intentar, pregunta } from '../../base/avisos.js';
import { h } from '../../base/elementos.js';
import { esAdmin, nombreDanados } from '../../base/estado.js';
import { conSigno, corta, cuando, juntar, medida, MOTIVO, num, pesos, redondo, tituloDoc } from '../../base/formato.js';
import { campo, formar, numero } from '../../base/formularios.js';
import { cabeza, etiquetaLotes, par } from '../../base/partes.js';
import { api, Falla, red, uuid } from '../../base/servidor.js';
import { hoy } from '../../local/almacen.js';
import { ciclo, conRespaldo } from '../../local/ciclo.js';
import { abiertoDeAqui } from '../../local/cola.js';
import { ir, repintar } from '../../marco/navegacion.js';
import { preparar } from './pedido.js';

export async function documento({ arg, q }) {
  const d = await conRespaldo(() => api('GET', 'documentos/' + arg), () => abiertoDeAqui(arg));
  return d.pendiente && d.estado === 'PENDIENTE' ? preparar(d, q) : cerrado(d);
}

const enlace = (x) => h('a', { href: '#/documentos/' + x.id }, tituloDoc(x));
// Como se diz a ligação entre dois documentos, segundo o motivo do que veio depois. Sem motivo próprio, é o que faltou.
const VIENE_DE = { ANULACION: 'Anula ', CONTEO: 'Diferencias de ', DEVOLUCION: 'Devolución de ' };
const DIO_LUGAR_A = { ANULACION: 'Anulada por ', CONTEO: 'Sus diferencias están en ', DEVOLUCION: 'Tiene la devolución ' };

function cerrado(d) {
  const conteo = d.tipo === 'CONTEO', traslado = d.tipo === 'TRASLADO', derivados = d.derivados || [];
  const totales = (...filas) => h('div.totales', null, filas);
  return h('div.documento', { class: d.tipo.toLowerCase() },
    cabeza(tituloDoc(d), { volver: '#/documentos', bajo: juntar(traslado ? `${d.bodega} → ${d.destino}` : MOTIVO[d.motivo], conteo && d.nota, d.contacto) }),
    d.estado === 'ANULADO' && h('p.cinta', null, conteo ? 'Descartado. No cambió el stock.' : d.pendiente ? 'Anulado. No cambió el stock.' : 'Anulado. Ya no cuenta en el stock.'),
    d.revisar && porRevisar(d),
    h('dl.datos', null,
      [['Fecha', cuando(d.fecha)], ['Bodega', d.bodega], ['Registró', d.quien], ['Documento N°', d.externo], ['Nota', !conteo && d.nota]]
        .filter(([, v]) => v).map(([t, v]) => h('div', null, h('dt', null, t), h('dd', null, v)))),
    (d.origen || derivados.length > 0) && h('p.nota', null,
      d.origen && [VIENE_DE[d.motivo] || 'Es lo que faltó de ', enlace(d.origen), '. '],
      derivados.map((x) => [DIO_LUGAR_A[x.motivo] || 'Lo que faltó quedó en ', enlace(x), x.estado === 'ANULADO' ? ' (anulada). ' : '. '])),
    h('div.lista', null, d.lineas.map((x) => fila(d, x))),
    d.total != null && totales(par('Neto', pesos(d.neto)), par('IVA', pesos(d.impuesto)), par('Total', pesos(d.total), 'fuerte')),
    d.neto_compra !== undefined && totales(par('Neto de la compra', pesos(d.neto_compra), 'fuerte')),
    !red.sinSenal && (d.se_anula || d.se_devuelve) && h('div.botones', null,
      d.se_anula && h('button.peligro', { onclick: (ev) => anular(d, ev.currentTarget) }, 'Anular'),
      d.se_devuelve && h('button', { onclick: () => devolver(d) }, 'Registrar devolución')));
}

const porRevisar = (d) => h('div.cinta.roja', null,
  h('p', null, 'Se registró después de los hechos y el stock puede no calzar. Cuenta el producto y ajústalo si hace falta.'),
  esAdmin() && h('button', { onclick: (ev) => intentar(ev.currentTarget, async () => {
    await api('PATCH', 'documentos/' + d.id, { revisar: false });
    repintar();
  }) }, 'Ya lo revisé'));

function fila(d, x) {
  const conteo = d.tipo === 'CONTEO', cada = d.motivo === 'VENTA' ? x.precio : d.tipo === 'ENTRADA' ? x.costo : undefined;
  // Num ajuste e numa contagem fechada, o que importa é quanto mudou.
  const ajuste = (conteo && d.estado === 'CERRADO') || (d.tipo === 'AJUSTE' && d.motivo !== 'ANULACION');
  return h('a.fila', { href: '#/productos/' + x.producto },
    h('span.crece', null, h('b', null, x.nombre),
      h('small', null, juntar(x.sku,
        x.lote && `lote ${x.lote}${x.vencimiento ? `, vence ${corta(x.vencimiento)}` : ''}`,
        !d.pendiente && x.pedida > 0 && x.pedida !== x.hecha && `pedidas ${num(x.pedida)}`,
        x.danada > 0 && `${num(x.danada)} a ${nombreDanados()}`,
        cada !== undefined && `${pesos(cada)} c/u`,
        x.devuelto > 0 && `devolvieron ${num(x.devuelto)}`,
        ajuste && (conteo ? `sistema ${num(x.sistema)}, contado ${num(x.hecha)}` : `había ${num(x.sistema)}, quedó en ${num(x.hecha)}`))),
      x.lotes?.length > 0 && etiquetaLotes(x.lotes.map((l) => [l.lote, l.vencimiento, l.cantidad]), hoy())),
    h('span.derecha', null,
      h('b.cifra', null, ajuste ? conSigno(redondo(x.hecha - x.sistema)) : num(d.pendiente ? x.pedida : x.hecha)),
      !d.pendiente && cada !== undefined && h('small', null, pesos(x.hecha * cada))));
}

// ------------------------------------------------------------ anular e devolver

async function anular(d, boton) {
  const que = { TRASLADO: `Lo movido vuelve a ${d.bodega}.`, SALIDA: 'Lo que salió vuelve al stock.', ENTRADA: 'Lo que entró se descuenta del stock.' }[d.tipo]
    || 'El stock vuelve a como estaba antes.';
  if (!await pregunta(`¿Anular ${tituloDoc(d)}?`, `${que} El documento queda visible como anulado.`, 'Anular')) return;
  const mandar = async (confirmar) => {
    await api('POST', `documentos/${d.id}/anular`, { confirmar });
    avisar(`${tituloDoc(d)}: anulado.`);
    ciclo();
    repintar();
  };
  intentar(boton, () => mandar(false).catch(async (e) => {
    if (e.codigo !== 'contado') throw e;
    if (await pregunta('Ya se contó después', e.message, 'Se movió: anular', 'No anular')) await mandar(true);
  }));
}

async function devolver(d) {
  const uid = uuid();
  // Um produto que saiu de vários lotes aparece uma vez só.
  const porProducto = new Map();
  for (const x of d.lineas) porProducto.set(x.producto, { ...x, hecha: x.hecha + (porProducto.get(x.producto)?.hecha || 0) });
  const nuevo = await dialogo(`Devolución de ${tituloDoc(d)}`, (listo) => {
    const filas = [...porProducto.values()].filter((x) => x.hecha > x.devuelto).map((x) => ({
      x, n: numero(null, { decimales: x.unidad !== 'UN', placeholder: '0' }),
    }));
    const btn = h('button.principal', { type: 'submit' }, 'Registrar devolución');
    return formar(btn, async () => {
      if (filas.some(({ n }) => Number.isNaN(n.leer()))) throw new Falla('Revisa las cantidades.');
      const lineas = filas.filter(({ n }) => n.leer() > 0).map(({ x, n }) => ({ producto: x.producto, cantidad: n.leer() }));
      if (!lineas.length) throw new Falla('Escribe cuánto devolvieron.');
      listo(await api('POST', `documentos/${d.id}/devolver`, { uid, lineas }));
    }, [h('p', null, 'Lo devuelto vuelve al stock con el mismo costo con que salió.'),
      filas.map(({ x, n }) => campo(x.nombre, n, `Se pueden devolver ${medida(redondo(x.hecha - x.devuelto), x.unidad)}.`))],
    h('div.botones', null, h('button', { onclick: () => listo() }, 'Cancelar'), btn));
  });
  if (!nuevo) return;
  ciclo();
  avisar(`${tituloDoc(nuevo)} registrada.`);
  ir('documentos/' + nuevo.id);
}
