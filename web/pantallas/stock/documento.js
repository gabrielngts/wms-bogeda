// Um documento fechado não se edita: anula-se ou devolve-se. Se ainda está aberto, prepara-se.
import { avisar, dialogo, intentar, pregunta } from '../../base/avisos.js';
import { h } from '../../base/elementos.js';
import { esAdmin, nombreDanados } from '../../base/estado.js';
import { conSigno, corta, cuando, juntar, medida, MOTIVO, num, pesos, redondo, tituloDoc } from '../../base/formato.js';
import { campo, formar, numero } from '../../base/formularios.js';
import { t, tn } from '../../base/idioma.js';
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

const enlace = (x) => h('a', { href: '#/documentos/' + x.id }, x.estado === 'ANULADO' ? t('{documento} (anulada)', { documento: tituloDoc(x) }) : tituloDoc(x));
// Como se diz a ligação entre dois documentos, segundo o motivo do que veio depois. Sem motivo próprio, é o que faltou.
const VIENE_DE = { ANULACION: t('Anula {documento}.'), CONTEO: t('Diferencias de {documento}.'), DEVOLUCION: t('Devolución de {documento}.') };
const DIO_LUGAR_A = {
  ANULACION: t('Anulada por {documento}.'), CONTEO: t('Sus diferencias están en {documento}.'), DEVOLUCION: t('Tiene la devolución {documento}.'),
};

function cerrado(d) {
  const conteo = d.tipo === 'CONTEO', traslado = d.tipo === 'TRASLADO', derivados = d.derivados || [];
  const llego = d.tipo === 'ENTRADA' && d.estado === 'CERRADO' && ['COMPRA', 'SALDO_INICIAL'].includes(d.motivo);
  const totales = (...filas) => h('div.totales', null, filas);
  return h('div.documento', { class: d.tipo.toLowerCase() },
    cabeza(tituloDoc(d), { volver: '#/documentos', bajo: juntar(traslado ? `${d.bodega} → ${d.destino}` : MOTIVO[d.motivo], conteo && d.nota, d.contacto) }),
    d.estado === 'ANULADO' && h('p.cinta', null,
      conteo ? t('Descartado. No cambió el stock.') : d.pendiente ? t('Anulado. No cambió el stock.') : t('Anulado. Ya no cuenta en el stock.')),
    d.revisar && porRevisar(d),
    h('dl.datos', null,
      [[t('Fecha'), cuando(d.fecha)], [t('Bodega'), d.bodega], [t('Registró'), d.quien], [t('Documento N°'), d.externo], [t('Nota'), !conteo && d.nota]]
        .filter(([, v]) => v).map(([nombre, v]) => h('div', null, h('dt', null, nombre), h('dd', null, v)))),
    (d.origen || derivados.length > 0) && h('p.nota', null,
      d.origen && [tn(VIENE_DE[d.motivo] || 'Es lo que faltó de {documento}.', { documento: enlace(d.origen) }), ' '],
      derivados.map((x) => [tn(DIO_LUGAR_A[x.motivo] || 'Lo que faltó quedó en {documento}.', { documento: enlace(x) }), ' '])),
    h('div.lista', null, d.lineas.map((x) => fila(d, x))),
    d.total != null && totales(par(t('Neto'), pesos(d.neto)), par(t('IVA'), pesos(d.impuesto)), par(t('Total'), pesos(d.total), 'fuerte')),
    d.neto_compra !== undefined && totales(par(t('Neto de la compra'), pesos(d.neto_compra), 'fuerte')),
    !red.sinSenal && (d.se_anula || d.se_devuelve || llego) && h('div.botones', null,
      llego && h('a.boton', { href: '#/mas/etiquetas?documento=' + d.id }, t('Imprimir etiquetas')),
      d.se_anula && h('button.peligro', { onclick: (ev) => anular(d, ev.currentTarget) }, t('Anular')),
      d.se_devuelve && h('button', { onclick: () => devolver(d) }, t('Registrar devolución'))));
}

const porRevisar = (d) => h('div.cinta.roja', null,
  h('p', null, t('Se registró después de los hechos y el stock puede no calzar. Cuenta el producto y ajústalo si hace falta.')),
  esAdmin() && h('button', { onclick: (ev) => intentar(ev.currentTarget, async () => {
    await api('PATCH', 'documentos/' + d.id, { revisar: false });
    repintar();
  }) }, t('Ya lo revisé')));

function fila(d, x) {
  const conteo = d.tipo === 'CONTEO', cada = d.motivo === 'VENTA' ? x.precio : d.tipo === 'ENTRADA' ? x.costo : undefined;
  // Num ajuste e numa contagem fechada, o que importa é quanto mudou.
  const ajuste = (conteo && d.estado === 'CERRADO') || (d.tipo === 'AJUSTE' && d.motivo !== 'ANULACION');
  return h('a.fila', { href: '#/productos/' + x.producto },
    h('span.crece', null, h('b', null, x.nombre),
      h('small', null, juntar(x.sku,
        x.lote && t('lote {lote}', { lote: x.lote }), x.lote && x.vencimiento && t('vence {fecha}', { fecha: corta(x.vencimiento) }),
        !d.pendiente && x.pedida > 0 && x.pedida !== x.hecha && t('pedidas {n}', { n: num(x.pedida) }),
        x.danada > 0 && t('{n} a {danados}', { n: num(x.danada), danados: nombreDanados() }),
        cada !== undefined && t('{precio} c/u', { precio: pesos(cada) }),
        x.devuelto > 0 && t('devolvieron {n}', { n: num(x.devuelto) }),
        ajuste && (conteo ? t('sistema {sistema}, contado {hecha}', { sistema: num(x.sistema), hecha: num(x.hecha) })
          : t('había {sistema}, quedó en {hecha}', { sistema: num(x.sistema), hecha: num(x.hecha) })))),
      x.lotes?.length > 0 && etiquetaLotes(x.lotes.map((l) => [l.lote, l.vencimiento, l.cantidad]), hoy())),
    h('span.derecha', null,
      h('b.cifra', null, ajuste ? conSigno(redondo(x.hecha - x.sistema)) : num(d.pendiente ? x.pedida : x.hecha)),
      !d.pendiente && cada !== undefined && h('small', null, pesos(x.hecha * cada))));
}

// ------------------------------------------------------------ anular e devolver

async function anular(d, boton) {
  const que = { TRASLADO: t('Lo movido vuelve a {bodega}.', { bodega: d.bodega }), SALIDA: t('Lo que salió vuelve al stock.'),
    ENTRADA: t('Lo que entró se descuenta del stock.') }[d.tipo]
    || t('El stock vuelve a como estaba antes.');
  if (!await pregunta(t('¿Anular {documento}?', { documento: tituloDoc(d) }), t('{que} El documento queda visible como anulado.', { que }), t('Anular'))) return;
  const mandar = async (confirmar) => {
    await api('POST', `documentos/${d.id}/anular`, { confirmar });
    avisar(t('{documento}: anulado.', { documento: tituloDoc(d) }));
    ciclo();
    repintar();
  };
  intentar(boton, () => mandar(false).catch(async (e) => {
    if (e.codigo !== 'contado') throw e;
    if (await pregunta(t('Ya se contó después'), e.message, t('Se movió: anular'), t('No anular'))) await mandar(true);
  }));
}

async function devolver(d) {
  const uid = uuid();
  // Um produto que saiu de vários lotes aparece uma vez só.
  const porProducto = new Map();
  for (const x of d.lineas) porProducto.set(x.producto, { ...x, hecha: x.hecha + (porProducto.get(x.producto)?.hecha || 0) });
  const nuevo = await dialogo(t('Devolución de {documento}', { documento: tituloDoc(d) }), (listo) => {
    const filas = [...porProducto.values()].filter((x) => x.hecha > x.devuelto).map((x) => ({
      x, n: numero(null, { decimales: x.unidad !== 'UN', placeholder: '0' }),
    }));
    const btn = h('button.principal', { type: 'submit' }, t('Registrar devolución'));
    return formar(btn, async () => {
      if (filas.some(({ n }) => Number.isNaN(n.leer()))) throw new Falla(t('Revisa las cantidades.'));
      const lineas = filas.filter(({ n }) => n.leer() > 0).map(({ x, n }) => ({ producto: x.producto, cantidad: n.leer() }));
      if (!lineas.length) throw new Falla(t('Escribe cuánto devolvieron.'));
      listo(await api('POST', `documentos/${d.id}/devolver`, { uid, lineas }));
    }, [h('p', null, t('Lo devuelto vuelve al stock con el mismo costo con que salió.')),
      filas.map(({ x, n }) => campo(x.nombre, n, t('Se pueden devolver {n}.', { n: medida(redondo(x.hecha - x.devuelto), x.unidad) })))],
    h('div.botones', null, h('button', { onclick: () => listo() }, t('Cancelar')), btn));
  });
  if (!nuevo) return;
  ciclo();
  avisar(t('{documento} registrada.', { documento: tituloDoc(nuevo) }));
  ir('documentos/' + nuevo.id);
}
