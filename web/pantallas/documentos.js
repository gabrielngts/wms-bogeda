// Tudo que entrou, saiu e foi ajustado. Documento fechado não se edita: anula-se ou devolve-se.
import {
  api, avisar, cabeza, campo, conSigno, cuando, deLotes, dia, dialogo, esAdmin, Falla, h, hora, icono, intentar, listaLarga,
  medida, MOTIVO, nombreLote, num, numero, pesos, plazo, pregunta, red, tituloDoc, traslada, uuid, vacio, varios,
} from '../piezas.js';
import { ir, repintar } from '../app.js';
import { filaDoc, filaPendiente } from './inicio.js';
import { ciclo, pendientes } from '../local.js';

const FILTROS = [['', 'Todos'], ['pendientes', 'Pendientes'], ['ENTRADA', 'Entradas'], ['SALIDA', 'Salidas'], ['TRASLADO', 'Traslados'], ['AJUSTE', 'Ajustes'], ['CONTEO', 'Conteos'], ['revisar', 'Por revisar']];

export async function documentos({ q }) {
  let filtro = q.get('filtro') || '', turno = 0, espera;
  const zona = h('div');
  const input = h('input', {
    type: 'search', value: q.get('q') || '', placeholder: 'Número, contacto o factura', 'aria-label': 'Buscar documentos', autocomplete: 'off',
    oninput: () => { clearTimeout(espera); espera = setTimeout(cargar, 200); },
  });
  const chips = h('div.fichas', { role: 'group', 'aria-label': 'Filtro' }, FILTROS.filter(([v]) => v !== 'TRASLADO' || traslada()).map(([v, t]) =>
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
    if (filtro === 'pendientes') { await esperan(texto, mio); return; }
    const pedido = new URLSearchParams(p);
    if (filtro && filtro !== 'revisar') { pedido.delete('filtro'); pedido.set('tipo', filtro); }
    let ultimo = '';
    const nodo = await listaLarga(
      (pagina) => { pedido.set('pagina', pagina); return api('GET', 'documentos?' + pedido); },
      (d) => { const g = dia(d.fecha); const f = filaDoc(d, hora(d.fecha)); return g === ultimo ? [f] : [h('h3', null, ultimo = g), f]; },
      () => (filtro === 'revisar' ? vacio('Nada por revisar') : vacio('Sin documentos', texto || filtro ? 'Nada coincide con lo que buscas.' : 'Aquí aparece todo lo que entra, sale y se corrige.')));
    if (mio === turno) zona.replaceChildren(nodo);
  }
  /** Pedidos e compras em aberto, o mais urgente na frente. Também abre sem sinal. */
  async function esperan(texto, mio) {
    if (!red.sinSenal) await ciclo();
    const vale = (d) => `${tituloDoc({ ...d, cerrado: null })} ${d.nombre} ${d.externo}`.toLowerCase().includes(texto.toLowerCase());
    const grupos = [['SALIDA', 'Pedidos por preparar'], ['ENTRADA', 'Compras por llegar']].map(([tipo, t]) => [t, pendientes(tipo).filter(vale)]).filter(([, d]) => d.length);
    if (mio !== turno) return;
    zona.replaceChildren(grupos.length ? h('div.lista', null, grupos.flatMap(([t, docs]) => [h('h3', null, t), docs.map(filaPendiente)]))
      : vacio('Nada pendiente', texto ? 'Nada coincide con lo que buscas.' : 'Aquí aparecen los pedidos por preparar y las compras por llegar.'));
  }
  await cargar();
  return h('div', null, cabeza('Documentos'),
    h('div.filtros', null, h('div.buscador', null, icono('buscar'), input), chips), zona);
}

export async function documento({ arg }) {
  return pintar(await api('GET', 'documentos/' + arg));
}

function pintar(d) {
  const sale = d.tipo === 'SALIDA', viaja = d.tipo === 'TRASLADO', espera = d.estado === 'PENDIENTE' && ['SALIDA', 'ENTRADA'].includes(d.tipo);
  const nunca = d.cerrado === null; // não chegou a mexer no estoque
  const enTotal = (x) => d.lineas.reduce((s, y) => s + (y.producto === x.producto ? cuantas(y) : 0), 0); // pode ter vindo em vários lotes
  const cuantas = (x) => (nunca && !conteo ? x.pedida : x.hecha + x.danada);
  const conteo = d.tipo === 'CONTEO', ajuste = (conteo && d.estado === 'CERRADO') || (d.tipo === 'AJUSTE' && d.motivo !== 'ANULACION');
  const enlace = (x) => h('a', { href: '#/documentos/' + x.id }, tituloDoc(x));
  const dinero = (x) => (d.motivo === 'VENTA' ? x.precio : d.tipo === 'ENTRADA' ? x.costo : undefined);
  const btnAnular = h('button.peligro', { type: 'button', onclick: async () => {
    const queHace = viaja ? `Todo vuelve a ${d.bodega}.` : sale ? 'Lo que salió vuelve al stock.' : d.tipo === 'ENTRADA' ? 'Lo que entró se descuenta del stock.' : 'El stock vuelve a como estaba antes.';
    if (!await pregunta(`¿Anular ${tituloDoc(d)}?`, `${queHace} El documento queda visible como anulado.`, 'Anular')) return;
    intentar(btnAnular, async () => { await api('POST', `documentos/${d.id}/anular`); avisar(`${tituloDoc(d)}: anulado.`); ciclo(); repintar(); });
  } }, 'Anular');

  return h('div.documento', null,
    cabeza(tituloDoc(d), { volver: '#/documentos', bajo: [viaja ? `${d.bodega} → ${d.destino}` : MOTIVO[d.motivo], conteo && d.nota, d.contacto].filter(Boolean).join(' · ') }),
    d.estado === 'ANULADO' && h('p.cinta', null, nunca ? `${conteo ? 'Descartado' : 'Anulado'}. No cambió el stock.` : 'Anulado. Ya no cuenta en el stock.'),
    espera && h('div.cinta', null, h('p', null, sale ? 'Está reservado. El stock baja cuando se entregue.' : 'Todavía no llega. El stock sube cuando lo recibas.'),
      h('a.boton.principal.ancho', { href: '#/pedido/' + d.id }, sale ? 'Preparar' : 'Recibir')),
    d.revisar && h('div.cinta.roja', null,
      h('p', null, 'Se registró después de los hechos y el stock puede no calzar. Cuenta el producto y ajústalo si hace falta.'),
      esAdmin() && h('button', { type: 'button', onclick: (ev) => intentar(ev.currentTarget, async () => {
        await api('PATCH', 'documentos/' + d.id, { revisar: false });
        repintar();
      }) }, 'Ya lo revisé')),
    h('dl.datos', null,
      [['Fecha', cuando(d.fecha)], !viaja && ['Bodega', d.bodega], ['Registró', d.quien], espera && d.entrega && [sale ? 'Se entrega' : 'Llega', plazo(d.entrega)], d.externo && ['Documento N°', d.externo], d.nota && !conteo && ['Nota', d.nota]]
        .filter(Boolean).map(([t, v]) => h('div', null, h('dt', null, t), h('dd', null, v)))),
    (d.origen || d.derivados.length > 0) && h('p.nota', null,
      d.origen && [d.motivo === 'ANULACION' ? 'Anula ' : d.motivo === 'CONTEO' ? 'Diferencias de ' : d.motivo === 'DEVOLUCION' ? 'Devolución de ' : 'Es lo que faltó de ', enlace(d.origen), '. '],
      d.derivados.map((x) => [x.motivo === 'ANULACION' ? 'Anulada por ' : x.motivo === 'CONTEO' ? 'Sus diferencias están en ' : x.motivo === 'DEVOLUCION' ? 'Tiene la devolución ' : 'Lo que faltó quedó en ', enlace(x), x.estado === 'ANULADO' ? ' (anulado). ' : '. '])),
    h('div.lista', null, d.lineas.map((x) => h('a.fila', { href: '#/productos/' + x.producto },
      h('span.crece', null, h('b', null, x.nombre),
        h('small', null, x.sku, x.lote && ` · ${nombreLote(x)}`,
          dinero(x) !== undefined && ` · ${pesos(dinero(x))} c/u`,
          !nunca && x.pedida > 0 && x.pedida !== enTotal(x) && ` · se pidieron ${num(x.pedida)}`,
          x.danada > 0 && ` · ${varios(x.danada, 'dañada', 'dañadas')}`,
          x.lotes.length > 0 && ` · ${deLotes(x.lotes)}`,
          x.devuelto > 0 && ` · devolvieron ${num(x.devuelto)}`,
          ajuste && (conteo ? ` · sistema ${num(x.sistema)}, contado ${num(x.hecha)}` : ` · había ${num(x.sistema)}, quedó en ${num(x.hecha)}`))),
      h('span.derecha', null,
        h('b.cifra', null, ajuste ? conSigno(Math.round((x.hecha - x.sistema) * 1000) / 1000) : num(cuantas(x))),
        dinero(x) !== undefined && h('small', null, pesos(cuantas(x) * dinero(x))))))),
    d.total !== null && h('div.totales', null,
      h('div.par', null, h('span', null, 'Neto'), h('span', null, pesos(d.neto))),
      h('div.par', null, h('span', null, 'IVA'), h('span', null, pesos(d.impuesto))),
      h('div.par.fuerte', null, h('span', null, 'Total'), h('b', null, pesos(d.total)))),
    d.neto_compra !== undefined && h('div.totales', null,
      h('div.par.fuerte', null, h('span', null, 'Neto de la compra'), h('b', null, pesos(d.neto_compra)))),
    (d.se_anula || d.se_devuelve) && h('div.botones', null,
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
