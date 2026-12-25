// Produtos e saldos deste aparelho, já com o que está na fila por subir.
import { estado, todasLasBodegas } from '../base/estado.js';
import { claveEn, redondo } from '../base/formato.js';
import { Falla } from '../base/servidor.js';
import { hoy, local } from './almacen.js';

const llano = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Junta os produtos que chegaram e refaz os índices de código e SKU. */
export function indice(productos) {
  for (const p of productos) {
    p.busca = llano(`${p.nombre} ${p.sku} ${p.categoria || ''}`);
    local.productos.set(p.id, p);
  }
  local.codigos.clear();
  local.skus.clear();
  for (const p of local.productos.values()) {
    local.skus.set(p.sku.toLowerCase(), p);
    for (const [codigo, factor] of p.codigos) local.codigos.set(codigo, [p, factor]);
  }
}

// ------------------------------------------------------------ o que está na fila já conta no saldo

const deltas = new Map(); // «produto-bodega» -> [físico, reservado, por chegar]
export function contarCola() {
  deltas.clear();
  for (const x of local.cola) {
    if (x.estado !== 'espera') continue;
    for (const [producto, bodega, ...n] of efectos(x)) {
      const k = `${producto}-${bodega}`, d = deltas.get(k) || [0, 0, 0];
      deltas.set(k, d.map((y, i) => y + n[i]));
    }
  }
}
/** O que um movimento da fila muda: [produto, bodega, físico, reservado, por chegar]. */
function efectos({ datos: d, abierto: a }) {
  const malas = estado.danados?.id;
  if (!a) {
    return d.lineas.flatMap(({ producto: p, cantidad: n, vencimiento }) => {
      if (d.pendiente) return [[p, d.bodega, 0, d.tipo === 'SALIDA' ? n : 0, d.tipo === 'ENTRADA' ? n : 0]];
      if (d.tipo === 'TRASLADO') return [[p, d.bodega, -n, 0, 0], [p, d.destino, n, 0, 0]];
      if (d.tipo === 'ENTRADA') return [[p, vencimiento && vencimiento < hoy() ? malas : d.bodega, n, 0, 0]];
      return [[p, d.bodega, -n, 0, 0]];
    });
  }
  // Entregou um pedido ou recebeu uma compra: solta o que estava reservado ou por chegar.
  const sale = a.tipo === 'SALIDA', hecha = new Map(), r = [];
  for (const l of d.lineas) {
    hecha.set(l.producto, (hecha.get(l.producto) || 0) + l.hecha);
    const mala = l.vencimiento && l.vencimiento < hoy() ? l.hecha : l.danada || 0;
    r.push([l.producto, a.bodega_id, sale ? -l.hecha : l.hecha - mala, 0, 0], [l.producto, malas, mala, 0, 0]);
  }
  for (const l of a.lineas) {
    const suelta = -(d.resto === 'pendiente' ? Math.min(l.pedida, hecha.get(l.producto) || 0) : l.pedida);
    r.push([l.producto, a.bodega_id, 0, sale ? suelta : 0, sale ? 0 : suelta]);
  }
  return r;
}

// ------------------------------------------------------------ um produto

function lugar(p, bodega) {
  const [fisico, reservado, por_llegar, ubicacion, minimo, maximo] = p.stock[bodega] || [0, 0, 0, '', 0, 0];
  const d = deltas.get(`${p.id}-${bodega}`) || [0, 0, 0], lotes = p.lotes?.[bodega] || [];
  const vencido = lotes.reduce((s, [, vence, n]) => s + (vence && n > 0 && vence < hoy() ? n : 0), 0);
  const s = { fisico: redondo(fisico + d[0]), reservado: redondo(reservado + d[1]), por_llegar: redondo(por_llegar + d[2]), vencido, lotes, ubicacion, minimo, maximo };
  // Em Dañados tudo que há se pode dar de baixa ou devolver, vencido ou não.
  return { ...s, disponible: bodega === estado.danados?.id ? s.fisico : redondo(s.fisico - vencido - s.reservado) };
}
/** O produto como as telas esperam, com o saldo da bodega atual ou de outra. */
function vista(p, factor = 1, bodega = estado.bodega.id) {
  const { fisico, disponible, por_llegar, ubicacion, minimo, lotes } = lugar(p, bodega);
  let otras = 0;
  for (const b of estado.bodegas) if (b.id !== bodega) otras += lugar(p, b.id).disponible;
  return {
    id: p.id, nombre: p.nombre, sku: p.sku, categoria: p.categoria, unidad: p.unidad, precio: p.precio, costo: p.costo,
    activo: p.activo, controla_lote: p.controla_lote, factor, lotes, fisico, disponible, ubicacion, minimo, en_otras: otras,
    bajo: minimo > 0 && disponible + por_llegar <= minimo,
  };
}
export const deAqui = (id, bodega) => { const p = local.productos.get(id); return p ? vista(p, 1, bodega) : null; };

/** UPC de 12 e EAN de 13 com zero na frente são o mesmo código: cada leitor entrega de um jeito. */
export function porCodigo(codigo) {
  const c = local.codigos.get(codigo)
    || (/^\d{12}$/.test(codigo) && local.codigos.get('0' + codigo))
    || (/^0\d{12}$/.test(codigo) && local.codigos.get(codigo.slice(1)));
  if (c) return vista(c[0], c[1]);
  const p = local.skus.get(codigo.toLowerCase());
  return p ? vista(p) : null;
}
/**
 * Leitor físico apontado para o campo de quantidade: 7.800.001.000.019 unidades não existem.
 * Quem escreve 9 e lê o seguinte sem apertar Enter deixa «9780001000019»: separa os dois.
 * Devolve nada se o texto é mesmo uma quantidade.
 */
export function separarCodigo(texto) {
  const t = texto.trim();
  if (!/^\d{8,}$/.test(t)) return null;
  for (let i = 0; i < 6 && t.length - i >= 6; i++) {
    if (porCodigo(t.slice(i))) return { cantidad: i ? Number(t.slice(0, i)) : null, codigo: t.slice(i) };
  }
  return { cantidad: null, codigo: t };
}

// ------------------------------------------------------------ listas

export function buscarAqui(q, filtro = '', pagina = 0, porPagina = 50) {
  const palabras = llano(q).split(/\s+/).filter(Boolean), exacto = q && porCodigo(q);
  const tope = filtro === 'vence' && claveEn(estado.empresa.dias_aviso, local.desfase);
  const pasa = {
    vence: (p) => p.lotes?.[estado.bodega.id]?.some(([, vence, n]) => vence && n > 0 && vence <= tope),
    bajo: (p) => vista(p).bajo,
    sin: (p) => vista(p).disponible <= 0,
  }[filtro] || (() => true);
  const filas = [...local.productos.values()].filter((p) => p.activo === (filtro !== 'inactivos')
    && (exacto ? p.id === exacto.id : palabras.every((x) => p.busca.includes(x))) && pasa(p));
  filas.sort((a, b) => (a.busca < b.busca ? -1 : 1));
  const desde = pagina * porPagina;
  return { filas: filas.slice(desde, desde + porPagina).map((p) => vista(p)), hay_mas: filas.length > desde + porPagina, total: filas.length };
}
export function fichaDeAqui(id) {
  const p = local.productos.get(Number(id));
  if (!p) throw new Falla('Ese producto no está en este aparato.', 404);
  return {
    ...p, codigos: p.codigos.map(([codigo, factor]) => ({ codigo, factor })),
    proveedor: local.contactos.find((x) => x.id === p.proveedor) || null, margen: null, dias: null, valor: 0,
    lotes: Object.entries(p.lotes || {}).flatMap(([bodega, l]) => l.map(([lote, vencimiento, cantidad]) => ({ bodega: Number(bodega), lote, vencimiento, cantidad }))),
    stock: todasLasBodegas().map((b) => ({ bodega: b.id, nombre: b.nombre, tipo: b === estado.danados ? 'DANADOS' : 'NORMAL', ...lugar(p, b.id) })),
  };
}
const distintos = (textos) => [...new Set(textos.filter(Boolean))];
export const categoriasDeAqui = () =>
  distintos([...local.productos.values()].filter((p) => p.activo).map((p) => p.categoria)).sort((a, b) => a.localeCompare(b));
export const pasillosDeAqui = () =>
  distintos([...local.productos.values()].map((p) => (p.stock[estado.bodega.id]?.[3] || '').split('-')[0].toUpperCase())).sort();
