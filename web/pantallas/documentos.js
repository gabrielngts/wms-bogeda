// Tudo que entrou, saiu e foi ajustado. Documento fechado não se edita: anula-se ou devolve-se.
import {
  api, avisar, cabeza, campo, clave, conSigno, corta, cuando, dia, dialogo, esAdmin, estado, etiquetaLotes, Falla, h, hora, icono, intentar,
  listaLarga, medida, MOTIVO, num, numero, pesos, pregunta, red, tituloDoc, uuid, vacio,
} from '../piezas.js';
import { ir, repintar } from '../app.js';
import { filaDoc } from './inicio.js';
import { preparar } from './pedido.js';
import { abiertoDeAqui, abiertosDeAqui, ciclo, conRespaldo } from '../local.js';

const filtros = () => [['', 'Todos'], estado.empresa.usa_pedidos && ['pendientes', 'Pendientes'], ['revisar', 'Por revisar'], ['ENTRADA', 'Entradas'],
  ['SALIDA', 'Salidas'], ['TRASLADO', 'Traslados'], ['AJUSTE', 'Ajustes'], ['CONTEO', 'Conteos']].filter(Boolean);

export async function documentos({ q }) {
  let filtro = q.get('filtro') || '', turno = 0, espera;
  const zona = h('div');
  const input = h('input', {
    type: 'search', value: q.get('q') || '', placeholder: 'Número, contacto o factura', 'aria-label': 'Buscar documentos', autocomplete: 'off',
    oninput: () => { clearTimeout(espera); espera = setTimeout(cargar, 200); },
  });
  const chips = h('div.fichas', { role: 'group', 'aria-label': 'Filtro' }, filtros().map(([v, t]) =>
    h('button', { type: 'button', 'aria-pressed': String(v === filtro), onclick: (ev) => {
      filtro = v;
      [...chips.children].forEach((b) => b.setAttribute('aria-pressed', String(b === ev.currentTarget)));
      cargar();
    } }, t)));
  async function cargar() {
    const mio = ++turno, texto = input.value.trim(), p = new URLSearchParams();
    if (texto) p.set('q', texto);
    if (filtro) p.set('filtro', filtro);
    if (/^#\/documentos(\?|$)/.test(location.hash)) history.replaceState(history.state, '', '#/documentos' + (p.size ? '?' + p : ''));
    const pedido = new URLSearchParams(p);
    const pendientes = filtro === 'pendientes';
    if (filtro && !pendientes && filtro !== 'revisar') { pedido.delete('filtro'); pedido.set('tipo', filtro); }
    let ultimo = '';
    const nodo = await listaLarga(
      (pagina) => {
        pedido.set('pagina', pagina);
        const pedir = () => api('GET', 'documentos?' + pedido);
        return pendientes ? conRespaldo(pedir, () => ({ filas: abiertosDeAqui(), hay_mas: false })) : pedir();
      },
      (d) => { if (pendientes) return [filaDoc(d)]; const g = dia(d.fecha); const f = filaDoc(d, hora(d.fecha)); return g === ultimo ? [f] : [h('h3', null, ultimo = g), f]; },
      () => (filtro === 'revisar' ? vacio('Nada por revisar') : pendientes ? vacio('Nada pendiente', 'Aquí quedan los pedidos por preparar y las compras por llegar.') : vacio('Sin documentos', texto || filtro ? 'Nada coincide con lo que buscas.' : 'Aquí aparecen las entradas, salidas y ajustes.')));
    if (mio === turno) zona.replaceChildren(nodo);
  }
  await cargar();
  return h('div', null, cabeza('Documentos'),
    h('div.filtros', null, h('div.buscador', null, icono('buscar'), input), chips), zona);
}

export async function documento({ arg, q }) {
  const d = await conRespaldo(() => api('GET', 'documentos/' + arg), () => abiertoDeAqui(arg));
  return d.pendiente && d.estado === 'PENDIENTE' ? preparar(d, q) : pintar(d);
}

function pintar(d) {
  const sale = d.tipo === 'SALIDA', traslado = d.tipo === 'TRASLADO', derivados = d.derivados || [], hoy = clave(new Date()), conteo = d.tipo === 'CONTEO', ajuste = (conteo && d.estado === 'CERRADO') || (d.tipo === 'AJUSTE' && d.motivo !== 'ANULACION');
  const enlace = (x) => h('a', { href: '#/documentos/' + x.id }, tituloDoc(x));
  const dinero = (x) => (d.motivo === 'VENTA' ? x.precio : d.tipo === 'ENTRADA' ? x.costo : undefined);
  const btnAnular = h('button.peligro', { type: 'button', onclick: async () => {
    const queHace = traslado ? `Lo movido vuelve a ${d.bodega}.` : sale ? 'Lo que salió vuelve al stock.' : d.tipo === 'ENTRADA' ? 'Lo que entró se descuenta del stock.' : 'El stock vuelve a como estaba antes.';
    if (!await pregunta(`¿Anular ${tituloDoc(d)}?`, `${queHace} El documento queda visible como anulado.`, 'Anular')) return;
    const mandar = async (confirmar) => {
      await api('POST', `documentos/${d.id}/anular`, { confirmar });
      avisar(`${tituloDoc(d)}: anulado.`);
      ciclo();
      repintar();
    };
    intentar(btnAnular, () => mandar(false).catch(async (e) => {
      if (e.codigo !== 'contado') throw e;
      if (await pregunta('Ya se contó después', e.message, 'Se movió: anular', 'No anular')) await mandar(true);
    }));
  } }, 'Anular');

  return h('div.documento', { class: d.tipo.toLowerCase() },
    cabeza(tituloDoc(d), { volver: '#/documentos', bajo: [traslado ? `${d.bodega} → ${d.destino}` : MOTIVO[d.motivo], conteo && d.nota, d.contacto].filter(Boolean).join(' · ') }),
    d.estado === 'ANULADO' && h('p.cinta', null, conteo || d.pendiente ? `${conteo ? 'Descartado' : 'Anulado'}. No cambió el stock.` : 'Anulado. Ya no cuenta en el stock.'),
    d.revisar && h('div.cinta.roja', null,
      h('p', null, 'Se registró después de los hechos y el stock puede no calzar. Cuenta el producto y ajústalo si hace falta.'),
      esAdmin() && h('button', { type: 'button', onclick: (ev) => intentar(ev.currentTarget, async () => {
        await api('PATCH', 'documentos/' + d.id, { revisar: false });
        repintar();
      }) }, 'Ya lo revisé')),
    h('dl.datos', null,
      [['Fecha', cuando(d.fecha)], ['Bodega', d.bodega], ['Registró', d.quien], d.externo && ['Documento N°', d.externo], d.nota && !conteo && ['Nota', d.nota]]
        .filter(Boolean).map(([t, v]) => h('div', null, h('dt', null, t), h('dd', null, v)))),
    (d.origen || derivados.length > 0) && h('p.nota', null,
      d.origen && [{ ANULACION: 'Anula ', CONTEO: 'Diferencias de ', DEVOLUCION: 'Devolución de ' }[d.motivo] || 'Es lo que faltó de ', enlace(d.origen), '. '],
      derivados.map((x) => [{ ANULACION: 'Anulada por ', CONTEO: 'Sus diferencias están en ', DEVOLUCION: 'Tiene la devolución ' }[x.motivo] || 'Lo que faltó quedó en ', enlace(x), x.estado === 'ANULADO' ? ' (anulada). ' : '. '])),
    h('div.lista', null, d.lineas.map((x) => h('a.fila', { href: '#/productos/' + x.producto },
      h('span.crece', null, h('b', null, x.nombre),
        h('small', null, x.sku, x.lote && ` · lote ${x.lote}${x.vencimiento ? `, vence ${corta(x.vencimiento)}` : ''}`,
          !d.pendiente && x.pedida > 0 && x.pedida !== x.hecha && ` · pedidas ${num(x.pedida)}`,
          x.danada > 0 && ` · ${num(x.danada)} a ${estado.danados?.nombre || 'Dañados'}`,
          dinero(x) !== undefined && ` · ${pesos(dinero(x))} c/u`,
          x.devuelto > 0 && ` · devolvieron ${num(x.devuelto)}`,
          ajuste && (conteo ? ` · sistema ${num(x.sistema)}, contado ${num(x.hecha)}` : ` · había ${num(x.sistema)}, quedó en ${num(x.hecha)}`)),
        x.lotes?.length > 0 && etiquetaLotes(x.lotes.map((l) => [l.lote, l.vencimiento, l.cantidad]), hoy)),
      h('span.derecha', null,
        h('b.cifra', null, ajuste ? conSigno(Math.round((x.hecha - x.sistema) * 1000) / 1000) : num(d.pendiente ? x.pedida : x.hecha)),
        !d.pendiente && dinero(x) !== undefined && h('small', null, pesos(x.hecha * dinero(x))))))),
    d.total != null && h('div.totales', null,
      h('div.par', null, h('span', null, 'Neto'), h('span', null, pesos(d.neto))),
      h('div.par', null, h('span', null, 'IVA'), h('span', null, pesos(d.impuesto))),
      h('div.par.fuerte', null, h('span', null, 'Total'), h('b', null, pesos(d.total)))),
    d.neto_compra !== undefined && h('div.totales', null,
      h('div.par.fuerte', null, h('span', null, 'Neto de la compra'), h('b', null, pesos(d.neto_compra)))),
    !red.sinSenal && (d.se_anula || d.se_devuelve) && h('div.botones', null,
      d.se_anula && btnAnular,
      d.se_devuelve && h('button', { type: 'button', onclick: () => devolver(d) }, 'Registrar devolución')));
}

async function devolver(d) {
  const uid = uuid();
  const nuevo = await dialogo(`Devolución de ${tituloDoc(d)}`, (listo) => {
    const error = h('p.error', { hidden: true, role: 'alert' });
    // Um produto que saiu de vários lotes aparece uma vez só.
    const porProducto = new Map();
    for (const x of d.lineas) {
      const y = porProducto.get(x.producto) || { ...x, hecha: 0 };
      y.hecha += x.hecha;
      porProducto.set(x.producto, y);
    }
    const filas = [...porProducto.values()].filter((x) => x.hecha > x.devuelto).map((x) => ({
      x, n: numero(null, { decimales: x.unidad !== 'UN', placeholder: '0' }),
    }));
    const btn = h('button.principal', { type: 'submit' }, 'Registrar devolución');
    return h('form', {
      noValidate: true,
      onsubmit: async (ev) => {
        ev.preventDefault();
        if (btn.disabled) return;
        btn.disabled = true;
        error.hidden = true;
        try {
          if (filas.some((f) => Number.isNaN(f.n.leer()))) throw new Falla('Revisa las cantidades.');
          const lineas = filas.filter((f) => f.n.leer() > 0).map((f) => ({ producto: f.x.producto, cantidad: f.n.leer() }));
          if (!lineas.length) throw new Falla('Escribe cuánto devolvieron.');
          listo(await api('POST', `documentos/${d.id}/devolver`, { uid, lineas }));
        } catch (e) {
          if (!(e instanceof Falla)) throw e;
          error.textContent = e.message;
          error.hidden = false;
        } finally {
          btn.disabled = false;
        }
      },
    }, h('p', null, 'Lo devuelto vuelve al stock con el mismo costo con que salió.'),
    filas.map(({ x, n }) => campo(x.nombre, n, `Se pueden devolver ${medida(x.hecha - x.devuelto, x.unidad)}.`)),
    error, h('div.botones', null, h('button', { type: 'button', onclick: () => listo() }, 'Cancelar'), btn));
  });
  if (nuevo) { ciclo(); avisar(`${tituloDoc(nuevo)} registrada.`); ir('documentos/' + nuevo.id); }
}
