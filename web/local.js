// O que o aparelho guarda para trabalhar sem sinal: catálogo com saldos, fila do que falta subir e contagens.
// Uma base por usuário. Tudo fica também na memória, por isso ler um código não espera a internet.
import { api, avisar, estado, Falla, hoy, red, varios } from './piezas.js';

const VACIO = () => ({
  listo: false, productos: new Map(), codigos: new Map(), skus: new Map(), contactos: [],
  version: 0, hora: 0, desfase: 0, rol: '', pin: null, cola: [], conteos: new Map(), pendientes: [],
});
export const local = { ...VACIO(), guarda: false, alCambiar: () => {} };

// ------------------------------------------------------------ base do navegador

let base = null, duenno = null;
const nombreBase = (id) => 'bodega-' + id;

const abrirBase = (id) => new Promise((si, no) => {
  const r = indexedDB.open(nombreBase(id), 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('productos', { keyPath: 'id' });
    r.result.createObjectStore('cola', { keyPath: 'n', autoIncrement: true });
    r.result.createObjectStore('conteos', { keyPath: 'uid' });
    r.result.createObjectStore('datos');
  };
  r.onsuccess = () => si(r.result);
  r.onerror = () => no(r.error);
});

/** Uma transação só: ou grava tudo ou nada. `f(t)` faz os pedidos. */
async function tocar(almacenes, modo, f, otra = true) {
  try {
    return await new Promise((si, no) => {
      const t = base.transaction(almacenes, modo);
      let r;
      t.oncomplete = () => si(r?.result);
      t.onerror = t.onabort = () => no(t.error);
      r = f(t);
    });
  } catch (e) {
    // O iPhone fecha a base quando o app fica muito tempo atrás.
    if (!otra || e?.name !== 'InvalidStateError') throw e;
    base = await abrirBase(duenno);
    return tocar(almacenes, modo, f, false);
  }
}
const leerTodo = (almacen) => tocar([almacen], 'readonly', (t) => t.objectStore(almacen).getAll());
async function escribir(almacenes, f) {
  if (base) await tocar(almacenes, 'readwrite', f);
}

/** Abre os dados de um usuário. Devolve o `yo` guardado, para entrar sem sinal. */
export async function abrirLocal(id) {
  if (duenno === id) return null;
  cerrarLocal();
  duenno = id;
  try {
    base = await abrirBase(id);
    const [productos, cola, conteos, datos] = [
      await leerTodo('productos'), await leerTodo('cola'), await leerTodo('conteos'),
      await tocar(['datos'], 'readonly', (t) => t.objectStore('datos').get('todo'))];
    Object.assign(local, datos, { cola, conteos: new Map(conteos.map((c) => [c.uid, c])), guarda: true });
    // Pela hora, não pela versão: conta nova, ainda sem produto, está na versão 0 e também abre sem sinal.
    local.listo = local.hora > 0;
    if (local.listo) indice(productos);
    contarCola();
    return datos?.yo || null;
  } catch {
    // Navegador sem base (modo privado antigo): funciona só com sinal.
    base = null;
    Object.assign(local, VACIO(), { guarda: false });
    return null;
  }
}
export function cerrarLocal() {
  base?.close();
  base = duenno = null;
  Object.assign(local, VACIO(), { guarda: false });
  deltas.clear();
}
/** Ao sair: apaga tudo deste aparelho, a não ser que falte subir alguma coisa. */
export function olvidarLocal() {
  const id = duenno, queda = porSubir() > 0;
  cerrarLocal();
  if (id && !queda) indexedDB.deleteDatabase(nombreBase(id));
}
const guardarDatos = (t) => t.objectStore('datos').put({
  version: local.version, hora: local.hora, desfase: local.desfase, rol: local.rol, contactos: local.contactos, pin: local.pin,
  pendientes: local.pendientes,
  yo: { usuario: estado.usuario, empresa: estado.empresa, bodegas: estado.bodegas, danados: estado.danados, conteos: estado.conteos },
}, 'todo');

/** A hora do servidor, ainda que o relógio do aparelho esteja errado. */
export const ahora = () => new Date(Date.now() + local.desfase).toISOString();

// ------------------------------------------------------------ catálogo

const llano = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function indice(productos) {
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

async function sincronizar(contactos) {
  const id = duenno, desde = local.rol === estado.usuario.rol ? local.version : 0, t0 = Date.now();
  const r = await api('GET', `sync?desde=${desde}${contactos || !local.listo ? '&contactos=1' : ''}`, null, { callado: true });
  if (duenno !== id || !estado.usuario) return;
  Object.assign(estado, r.yo);
  if (r.completo) local.productos.clear();
  indice(r.productos);
  if (r.contactos) local.contactos = r.contactos;
  if (r.pendientes) local.pendientes = r.pendientes;
  Object.assign(local, {
    listo: true, version: r.version, rol: r.yo.usuario.rol, hora: Date.now(),
    desfase: Math.round(r.ahora * 1000 - (t0 + Date.now()) / 2),
  });
  await escribir(['productos', 'datos'], (t) => {
    const s = t.objectStore('productos');
    if (r.completo) s.clear();
    r.productos.forEach((p) => s.put(p));
    guardarDatos(t);
  });
}

const red3 = (n) => Math.round(n * 1000) / 1000;
const deltas = new Map(); // o que está na fila já conta no que se mostra: «produto-bodega» -> { f, r, l, lotes }

/** O que um movimento da fila muda: [produto, bodega, físico, reservado, por chegar, lote, vencimento]. */
function efectoDe(d, pend) {
  const r = [], pon = (...x) => r.push(x), malos = estado.danados?.id, espera = pend ? d.resto === 'pendiente' : d.pendiente;
  const hecho = new Map();
  for (const l of d.lineas) {
    hecho.set(l.producto, (hecho.get(l.producto) || 0) + l.cantidad);
    if (d.pendiente) { pon(l.producto, d.bodega, 0, d.tipo === 'SALIDA' ? l.cantidad : 0, d.tipo === 'ENTRADA' ? l.cantidad : 0); continue; }
    if (d.tipo === 'ENTRADA') {
      const vencido = d.motivo === 'COMPRA' && l.vencimiento && l.vencimiento < hoy(), malas = vencido ? l.cantidad : l.danada || 0;
      const lote = l.lote || (l.vencimiento ? `V${l.vencimiento}` : '');
      pon(l.producto, d.bodega, l.cantidad - malas, 0, 0, lote, l.vencimiento);
      if (malas) pon(l.producto, malos, malas, 0, 0, lote, l.vencimiento);
      continue;
    }
    const van = l.lote ? [{ lote: l.lote, cantidad: l.cantidad }] : repartir(l.producto, d.bodega, l.cantidad, saleVencido(d));
    for (const x of van) {
      pon(l.producto, d.bodega, -x.cantidad, 0, 0, x.lote, x.vencimiento);
      if (d.destino) pon(l.producto, d.destino, x.cantidad, 0, 0, x.lote, x.vencimiento);
    }
  }
  for (const l of pend?.lineas || []) {
    const queda = espera ? Math.max(0, l.pedida - (hecho.get(l.producto) || 0)) : 0;
    pon(l.producto, d.bodega, 0, d.tipo === 'SALIDA' ? queda - l.pedida : 0, d.tipo === 'ENTRADA' ? queda - l.pedida : 0);
  }
  return r;
}
/** O que se joga fora, se devolve ao fornecedor ou vai para «Dañados» pode estar vencido. */
export const saleVencido = (d) => ['MERMA', 'DEV_PROVEEDOR'].includes(d.motivo) || [d.bodega, d.destino].includes(estado.danados?.id);

function contarCola() {
  deltas.clear();
  for (const x of local.cola) {
    if (x.estado !== 'espera') continue;
    x.efecto ||= efectoDe(x.datos);
    for (const [p, b, f, r, l, lote, vencimiento] of x.efecto) {
      const k = `${p}-${b}`, d = deltas.get(k) || { f: 0, r: 0, l: 0, lotes: new Map() };
      d.f += f; d.r += r; d.l += l;
      if (f) d.lotes.set(lote || '', { vencimiento, cantidad: (d.lotes.get(lote || '')?.cantidad || 0) + f });
      deltas.set(k, d);
    }
  }
}
/** Lotes de um produto numa bodega, o que vence primeiro na frente. */
export function lotesDe(id, bodega) {
  const p = local.productos.get(id);
  if (!p?.controla_lote) return [];
  const r = new Map((p.lotes?.[bodega] || []).map(([lote, vencimiento, cantidad]) => [lote, { lote, vencimiento, cantidad }]));
  for (const [lote, d] of deltas.get(`${id}-${bodega}`)?.lotes || []) {
    const x = r.get(lote) || { lote, vencimiento: d.vencimiento || null, cantidad: 0 };
    r.set(lote, { ...x, cantidad: red3(x.cantidad + d.cantidad) });
  }
  return [...r.values()].filter((x) => x.cantidad)
    .sort((a, b) => ((a.vencimiento || '9') + a.lote < (b.vencimiento || '9') + b.lote ? -1 : 1));
}
/** De que lotes sairiam `n`, do mesmo jeito que o servidor decide. O que não alcança fica sem lote. */
export function repartir(id, bodega, n, conVencidos = false) {
  const r = [];
  for (const x of lotesDe(id, bodega)) {
    if (!conVencidos && x.vencimiento && x.vencimiento < hoy()) continue;
    const toma = Math.min(x.cantidad, n);
    if (toma > 0) { r.push({ ...x, cantidad: toma }); n = red3(n - toma); }
  }
  return n > 0 ? [...r, { lote: '', vencimiento: null, cantidad: n }] : r;
}
function lugar(p, bodega) {
  const [fisico = 0, disponible = 0, ubicacion = '', minimo = 0, maximo = 0, por_llegar = 0, reservado = 0] = p.stock[bodega] || [];
  const d = deltas.get(`${p.id}-${bodega}`) || { f: 0, r: 0, l: 0 };
  const r = {
    fisico: red3(fisico + d.f), reservado: red3(reservado + d.r), por_llegar: red3(por_llegar + d.l), vencido: 0,
    disponible: red3(disponible + d.f - d.r), ubicacion, minimo, maximo, vence: null,
  };
  if (!p.controla_lote) return r;
  // Com lote, o que vence esta noite deixa de estar disponível amanhã, mesmo que ninguém mexa nele.
  const dia = hoy(), aviso = hoy(estado.empresa.dias_aviso), con = lotesDe(p.id, bodega).filter((x) => x.vencimiento && x.cantidad > 0);
  r.vencido = con.reduce((n, x) => n + (x.vencimiento < dia ? x.cantidad : 0), 0);
  r.disponible = red3(r.fisico - r.reservado - r.vencido);
  r.vence = con.find((x) => x.vencimiento <= aviso)?.vencimiento || null;
  return r;
}
/** O produto como as telas esperam, com o saldo de uma bodega. */
function vista(p, factor = 1, bodega = estado.bodega.id) {
  const s = lugar(p, bodega);
  let otras = 0;
  for (const b of estado.bodegas) if (b.id !== bodega) otras += lugar(p, b.id).disponible;
  return {
    id: p.id, nombre: p.nombre, sku: p.sku, categoria: p.categoria, unidad: p.unidad, precio: p.precio, costo: p.costo,
    activo: p.activo, controla_lote: Boolean(p.controla_lote), factor, disponible: s.disponible, fisico: s.fisico, ubicacion: s.ubicacion, minimo: s.minimo,
    en_otras: otras, vence: s.vence, bajo: s.minimo > 0 && s.disponible + s.por_llegar <= s.minimo,
  };
}
export const deAqui = (id, bodega) => { const p = local.productos.get(id); return p ? vista(p, 1, bodega) : null; };

/** UPC de 12 e EAN de 13 com zero na frente são o mesmo código: cada leitor entrega de um jeito. */
export function porCodigo(codigo, bodega) {
  const c = local.codigos.get(codigo)
    || (/^\d{12}$/.test(codigo) && local.codigos.get('0' + codigo))
    || (/^0\d{12}$/.test(codigo) && local.codigos.get(codigo.slice(1)));
  if (c) return vista(c[0], c[1], bodega);
  const p = local.skus.get(codigo.toLowerCase());
  return p ? vista(p, 1, bodega) : null;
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
export function buscarAqui(q, filtro = '', pagina = 0, porPagina = 50, bodega = estado.bodega.id) {
  const palabras = llano(q).split(/\s+/).filter(Boolean), exacto = q && porCodigo(q);
  let filas = [];
  for (const p of local.productos.values()) {
    if (p.activo !== (filtro !== 'inactivos')) continue;
    if (exacto ? p.id !== exacto.id : !palabras.every((x) => p.busca.includes(x))) continue;
    filas.push(p);
  }
  filas.sort((a, b) => (a.busca < b.busca ? -1 : 1));
  if (['bajo', 'sin', 'vence'].includes(filtro)) {
    filas = filas.map((p) => vista(p, 1, bodega)).filter((p) => (filtro === 'bajo' ? p.bajo : filtro === 'vence' ? p.vence : p.disponible <= 0));
    if (filtro === 'vence') filas.sort((a, b) => (a.vence < b.vence ? -1 : a.vence > b.vence ? 1 : 0));
  }
  const hoja = filas.slice(pagina * porPagina, (pagina + 1) * porPagina);
  return { filas: hoja.map((p) => (p.stock ? vista(p, 1, bodega) : p)), hay_mas: filas.length > (pagina + 1) * porPagina };
}
export function fichaDeAqui(id) {
  const p = local.productos.get(Number(id));
  if (!p) throw new Falla('Ese producto no está en este aparato.', 404);
  const c = local.contactos.find((x) => x.id === p.proveedor);
  return {
    ...p, codigos: p.codigos.map(([codigo, factor]) => ({ codigo, factor })), proveedor: c || null,
    margen: null, dias: null, valor: 0,
    stock: [...estado.bodegas, ...(estado.danados ? [estado.danados] : [])].map((b) => ({
      bodega: b.id, nombre: b.nombre, tipo: b === estado.danados ? 'DANADOS' : 'NORMAL', ...lugar(p, b.id) })),
    lotes: [...estado.bodegas, ...(estado.danados ? [estado.danados] : [])].flatMap((b) => lotesDe(p.id, b.id).map((x) => ({ bodega: b.id, ...x }))),
  };
}
export const categoriasDeAqui = () =>
  [...new Set([...local.productos.values()].filter((p) => p.activo && p.categoria).map((p) => p.categoria))].sort((a, b) => a.localeCompare(b));
export const pasillosDeAqui = () =>
  [...new Set([...local.productos.values()].map((p) => (p.stock[estado.bodega.id]?.[2] || '').split('-')[0].toUpperCase()).filter(Boolean))].sort();

/** Pede ao servidor. Sem sinal, usa o que está guardado aqui. */
export async function conRespaldo(pedir, aqui) {
  if (red.sinSenal && local.listo) return aqui();
  try {
    return await pedir();
  } catch (e) {
    if (e.estado !== 0 || !local.listo) throw e;
    return aqui();
  }
}

// ------------------------------------------------------------ fila de documentos

/**
 * `borrador` volta para a tela se o servidor recusar e for preciso corrigir.
 * `pend`: o pedido ou a compra que este movimento fecha.
 */
export async function encolar(datos, borrador, texto, pend) {
  if (!local.guarda) throw new Falla('No hay señal y este navegador no puede guardar datos. No cierres la página y prueba de nuevo.', 0);
  const x = { datos: { ...datos, sin_senal: true, fecha: datos.fecha || ahora() }, borrador, texto, estado: 'espera', efecto: efectoDe(datos, pend) };
  if (pend) Object.assign(x, { cierra: pend.id, numero: pend.numero });
  try {
    x.n = await tocar(['cola'], 'readwrite', (t) => t.objectStore('cola').add(x));
  } catch {
    throw new Falla('No se pudo guardar en este aparato. Revisa si le queda espacio.', 0);
  }
  navigator.storage?.persist?.();
  local.cola.push(x);
  contarCola();
  local.alCambiar();
}
const guardarItem = (x) => escribir(['cola'], (t) => t.objectStore('cola').put(x));
export async function quitarDeCola(x) {
  await escribir(['cola'], (t) => t.objectStore('cola').delete(x.n));
  local.cola = local.cola.filter((y) => y.n !== x.n);
  contarCola();
  local.alCambiar();
}
export async function reintentar(x, cambios = {}) {
  Object.assign(x, { estado: 'espera', error: '', codigo: '', intentos: 0 });
  Object.assign(x.datos, cambios);
  await guardarItem(x);
  contarCola();
  local.alCambiar();
  return ciclo();
}
/** Pedidos e compras em aberto. O que este aparelho já fechou e ainda não subiu não aparece. */
export const pendientes = (tipo, bodega) => local.pendientes.filter((d) =>
  (!tipo || d.tipo === tipo) && (!bodega || d.bodega === bodega) && !local.cola.some((x) => x.cierra === d.id && x.estado === 'espera'));

export const rechazados = () => local.cola.filter((x) => x.estado === 'rechazado');
const lineasPorSubir = (c) => Object.values(c.lineas).filter((l) => !l.subido).length;
export const porSubir = () =>
  local.cola.length + [...local.conteos.values()].reduce((s, c) => s + lineasPorSubir(c), 0);

const SE_REINTENTA = (e) => e.estado === 0 || [401, 423, 429].includes(e.estado) || ['csrf', 'choque'].includes(e.codigo);

async function subirCola() {
  if (base) { local.cola = await leerTodo('cola'); contarCola(); } // outra aba pode ter subido
  let bien = 0, mal = 0;
  try {
    for (const x of local.cola.filter((y) => y.estado === 'espera')) {
      try {
        await api('POST', x.cierra ? `documentos/${x.cierra}/cerrar` : 'documentos', x.datos, { callado: true });
        await quitarDeCola(x);
        bien++;
      } catch (e) {
        if (!(e instanceof Falla) || SE_REINTENTA(e)) throw e;
        x.intentos = (x.intentos || 0) + 1;
        if (e.estado >= 500 && x.intentos < 3) { await guardarItem(x); throw e; }
        Object.assign(x, { estado: 'rechazado', error: e.message, codigo: e.codigo, documento: e.datos.documento });
        await guardarItem(x);
        contarCola();
        mal++;
      }
    }
  } finally {
    if (mal) avisar(`${varios(mal, 'movimiento no se pudo subir', 'movimientos no se pudieron subir')}. Revisa lo pendiente.`, true);
    else if (bien) avisar(`${varios(bien, 'movimiento subido', 'movimientos subidos')}.`);
  }
}

// ------------------------------------------------------------ contagens

export const guardarConteo = (c) => {
  local.conteos.set(c.uid, c);
  return escribir(['conteos'], (t) => t.objectStore('conteos').put(c));
};
export async function borrarConteo(c) {
  local.conteos.delete(c.uid);
  await escribir(['conteos'], (t) => t.objectStore('conteos').delete(c.uid));
  local.alCambiar();
}
export const conteoDe = (bodega) => [...local.conteos.values()].find((c) => c.bodega === bodega);

/** Quem se controla por lote se conta lote por lote. A mesma chave que usa o servidor. */
export const claveLinea = (l) => (l.lote ? `${l.producto}|${l.lote}` : String(l.producto));

/** Junta o que o servidor sabe com o que só este aparelho contou. O que não subiu nunca se pisa. */
export async function adoptar(c, r) {
  const antes = c.uid;
  Object.assign(c, {
    uid: r.uid, id: r.id, numero: r.numero, alcance: r.alcance, valor: r.valor, bodega: r.bodega,
    puede_cerrar: r.puede_cerrar, se_descarta: r.se_descarta,
  });
  const suyas = new Map(r.lineas.map((x) => [claveLinea(x), x]));
  for (const [k, l] of Object.entries(c.lineas)) if (l.subido && !suyas.has(claveLinea(l))) delete c.lineas[k];
  for (const x of r.lineas) {
    if (!c.lineas[claveLinea(x)] || c.lineas[claveLinea(x)].subido) {
      c.lineas[claveLinea(x)] = { ...x, base: x.cantidad, subido: true };
    }
  }
  if (r.estado !== 'PENDIENTE') c.cerrado = true;
  if (antes !== c.uid) await borrarConteo({ uid: antes });
  await guardarConteo(c);
}

/** Produto na mão de quem está contando agora: só sobe quando passar ao seguinte. */
export const enMano = { clave: null };

export async function subirConteo(c) {
  if (c.cerrado) return;
  try {
    if (!c.id) {
      const d = { uid: c.uid, bodega: c.bodega, alcance: c.alcance, valor: c.valor, fecha: c.fecha };
      try {
        await adoptar(c, await api('POST', 'conteos', d, { callado: true }));
      } catch (e) {
        if (e.codigo !== 'conteo_abierto') throw e;
        // Outra pessoa abriu antes: as duas contagens viram uma.
        await adoptar(c, await api('GET', 'conteos/' + e.datos.conteo, null, { callado: true }));
        avisar(`Ya había un conteo abierto. Lo tuyo se sumó al Conteo ${c.numero}.`);
      }
    }
    for (;;) {
      const van = Object.values(c.lineas).filter((l) => !l.subido && !l.choque && !l.error && claveLinea(l) !== enMano.clave).slice(0, 200)
        .map((l) => ({ producto: l.producto, lote: l.lote, vencimiento: l.vencimiento, cantidad: l.cantidad, contado_en: l.contado_en, previa: l.base ?? null, quitar: l.quitar }));
      if (!van.length) return;
      const r = await api('POST', `conteos/${c.id}/contar`, { lineas: van }, { callado: true });
      r.lineas.forEach((x, i) => respuesta(c, van[i], x));
      await guardarConteo(c);
      local.alCambiar();
    }
  } catch (e) {
    if (e.codigo !== 'conteo_cerrado') {
      if (e instanceof Falla && !SE_REINTENTA(e)) avisar(e.message, true);
      throw e;
    }
    await terminado(c);
  }
}
/** Fechada em outro aparelho. Se aqui não falta nada, some. Se falta, a tela mostra o que ficou de fora. */
async function terminado(c) {
  c.cerrado = true;
  if (lineasPorSubir(c)) { await guardarConteo(c); return; }
  avisar(`El Conteo ${c.numero} ya se cerró.`);
  await borrarConteo(c);
}
/** O que os outros contaram. Só pede se a quantidade mudou, ou se a contagem já não está aberta. */
async function verOtros(c) {
  if (!c.id || c.cerrado) return;
  const suyo = estado.conteos.find((x) => x.id === c.id);
  if (suyo?.contados === Object.values(c.lineas).filter((l) => (l.base ?? null) !== null).length) return;
  await adoptar(c, await api('GET', 'conteos/' + c.id, null, { callado: true }));
  if (c.cerrado) await terminado(c);
}
function respuesta(c, mandado, x) {
  const l = c.lineas[claveLinea(mandado)];
  if (!l) return;
  const igual = l.contado_en === mandado.contado_en && l.cantidad === mandado.cantidad;
  if (x.estado === 'error') { if (igual) l.error = x.texto; return; }
  if (x.estado === 'ya_contado' && x.cantidad !== mandado.cantidad) { l.choque = { cantidad: x.cantidad, quien: x.quien }; return; }
  l.base = x.cantidad;
  if (!igual) return; // mudou enquanto subia: vai na próxima
  if (l.quitar) delete c.lineas[claveLinea(mandado)];
  else l.subido = true;
}

// ------------------------------------------------------------ o ciclo: subir e depois baixar

let corriendo = null, siguiente = null, pinDeAhora = null;

/** Sobe o que falta e traz o que mudou. Nunca roda duas vezes ao mesmo tempo. */
export function ciclo(op) {
  if (!corriendo) {
    corriendo = vuelta(op).finally(() => { corriendo = null; });
    return corriendo;
  }
  siguiente ??= corriendo.then(() => { siguiente = null; return ciclo(op); });
  return siguiente;
}
async function vuelta({ contactos } = {}) {
  if (!estado.usuario || !duenno) return;
  const id = duenno;
  const hacer = async () => {
    // Sem sinal, um pedido curto diz se ele voltou antes de tentar mandar a fila.
    if (red.sinSenal) await sincronizar(contactos);
    if (porSubir() || [...local.conteos.values()].some((c) => !c.id)) {
      await subirCola();
      for (const c of [...local.conteos.values()]) if (duenno === id) await subirConteo(c);
    }
    if (duenno === id) await sincronizar(contactos);
    for (const c of [...local.conteos.values()]) if (duenno === id) await verOtros(c);
  };
  try {
    try {
      await hacer();
    } catch (e) {
      // Desbloqueou sem sinal: agora que voltou, o servidor confere o mesmo PIN.
      if (e.estado !== 423 || !pinDeAhora) throw e;
      const pin = pinDeAhora;
      pinDeAhora = null;
      await api('POST', 'desbloquear', { pin }, { callado: true });
      await hacer();
    }
  } catch (e) {
    if (!(e instanceof Falla)) console.error(e);
  }
  local.alCambiar();
}

// ------------------------------------------------------------ PIN sem sinal

const bytes = (t) => new TextEncoder().encode(t);
async function resumen(pin, sal) {
  const k = await crypto.subtle.importKey('raw', bytes(pin), 'PBKDF2', false, ['deriveBits']);
  const b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(sal), iterations: 200000 }, k, 256);
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
/** Depois que o servidor aceita um PIN, guarda só o resumo dele para poder conferir sem sinal. */
export async function guardarPin(pin) {
  if (!base || !crypto.subtle) return;
  const sal = [...crypto.getRandomValues(new Uint8Array(16))].join('.');
  local.pin = { sal, resumen: await resumen(pin, sal), malos: 0 };
  await escribir(['datos'], guardarDatos);
}
export async function pinSinSenal(pin) {
  const p = local.pin;
  if (!p) throw new Falla('Sin señal no se puede comprobar. Prueba cuando vuelva.', 0);
  if (p.malos >= 5) throw new Falla('Demasiados intentos. Espera a tener señal.', 0);
  const bien = await resumen(pin, p.sal) === p.resumen;
  p.malos = bien ? 0 : p.malos + 1;
  await escribir(['datos'], guardarDatos);
  if (!bien) throw new Falla('No coincide. Prueba de nuevo.', 400);
  pinDeAhora = pin;
}
