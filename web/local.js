// O que o aparelho guarda para trabalhar sem sinal: catálogo com saldos, fila do que falta subir e contagens.
// Uma base por usuário. Tudo fica também na memória, por isso ler um código não espera a internet.
import { api, avisar, clave, estado, Falla, red, sesion, varios } from './piezas.js';

// Muda quando muda o formato do que o servidor manda: o aparelho joga fora o catálogo velho e baixa outro.
const FORMATO = 2;
const VACIO = () => ({
  listo: false, productos: new Map(), codigos: new Map(), skus: new Map(), contactos: [], abiertos: [], formato: FORMATO,
  version: 0, hora: 0, desfase: 0, rol: '', pin: null, cola: [], conteos: new Map(),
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
    local.listo = local.hora > 0 && datos.formato === FORMATO;
    if (local.listo) indice(productos);
    else Object.assign(local, { version: 0, formato: FORMATO });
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
  abiertos: local.abiertos, formato: FORMATO,
  yo: { usuario: estado.usuario, empresa: estado.empresa, bodegas: estado.bodegas, danados: estado.danados, conteos: estado.conteos },
}, 'todo');

/** A hora do servidor, ainda que o relógio do aparelho esteja errado. */
export const ahora = () => new Date(Date.now() + local.desfase).toISOString();
export const hoy = () => clave(new Date(Date.now() + local.desfase));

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
  if (r.abiertos) local.abiertos = r.abiertos;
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

const deltas = new Map(); // o que está na fila já conta no saldo que se mostra
function contarCola() {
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
const red3 = (n) => Math.round(n * 1000) / 1000;
function lugar(p, bodega) {
  const [fisico, reservado, por_llegar, ubicacion, minimo, maximo] = p.stock[bodega] || [0, 0, 0, '', 0, 0];
  const d = deltas.get(`${p.id}-${bodega}`) || [0, 0, 0], lotes = p.lotes?.[bodega] || [];
  const vencido = lotes.reduce((s, [, vence, n]) => s + (vence && n > 0 && vence < hoy() ? n : 0), 0);
  const s = { fisico: red3(fisico + d[0]), reservado: red3(reservado + d[1]), por_llegar: red3(por_llegar + d[2]), vencido, lotes, ubicacion, minimo, maximo };
  // Em Dañados tudo que há se pode dar de baixa ou devolver, vencido ou não.
  return { ...s, disponible: bodega === estado.danados?.id ? s.fisico : red3(s.fisico - vencido - s.reservado) };
}
/** O produto como as telas esperam, com o saldo da bodega atual ou de outra. */
function vista(p, factor = 1, bodega = estado.bodega.id) {
  const s = lugar(p, bodega);
  let otras = 0;
  for (const b of estado.bodegas) if (b.id !== bodega) otras += lugar(p, b.id).disponible;
  return {
    id: p.id, nombre: p.nombre, sku: p.sku, categoria: p.categoria, unidad: p.unidad, precio: p.precio, costo: p.costo,
    activo: p.activo, controla_lote: p.controla_lote, lotes: s.lotes,
    factor, fisico: s.fisico, disponible: s.disponible, ubicacion: s.ubicacion, minimo: s.minimo, en_otras: otras,
    bajo: s.minimo > 0 && s.disponible + s.por_llegar <= s.minimo,
  };
}
export const deAqui = (id, bodega) => { const p = local.productos.get(id); return p ? vista(p, 1, bodega) : null; };
/** Pedidos e compras abertos que este aparelho ainda não entregou. */
export const abiertosDeAqui = () => local.abiertos.filter((d) => !enColaDe(d.id));
export const enColaDe = (documento) => local.cola.find((x) => x.abierto?.id === documento);
export function abiertoDeAqui(id) {
  const d = local.abiertos.find((x) => x.id === Number(id));
  if (!d) throw new Falla('Sin señal solo se abren los pedidos y las compras pendientes.', 0);
  return d;
}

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
export function buscarAqui(q, filtro = '', pagina = 0, porPagina = 50) {
  const palabras = llano(q).split(/\s+/).filter(Boolean), exacto = q && porCodigo(q);
  let filas = [];
  for (const p of local.productos.values()) {
    if (p.activo !== (filtro !== 'inactivos')) continue;
    if (exacto ? p.id !== exacto.id : !palabras.every((x) => p.busca.includes(x))) continue;
    filas.push(p);
  }
  filas.sort((a, b) => (a.busca < b.busca ? -1 : 1));
  if (filtro === 'vence') {
    const tope = clave(new Date(Date.now() + local.desfase + estado.empresa.dias_aviso * 864e5));
    filas = filas.filter((p) => p.lotes?.[estado.bodega.id]?.some(([, vence, n]) => vence && n > 0 && vence <= tope));
  }
  if (filtro === 'bajo' || filtro === 'sin') {
    filas = filas.map((p) => vista(p)).filter((p) => (filtro === 'bajo' ? p.bajo : p.disponible <= 0));
  }
  const hoja = filas.slice(pagina * porPagina, (pagina + 1) * porPagina);
  return { filas: hoja.map((p) => (p.stock ? vista(p) : p)), hay_mas: filas.length > (pagina + 1) * porPagina };
}
export function fichaDeAqui(id) {
  const p = local.productos.get(Number(id));
  if (!p) throw new Falla('Ese producto no está en este aparato.', 404);
  const c = local.contactos.find((x) => x.id === p.proveedor);
  return {
    ...p, codigos: p.codigos.map(([codigo, factor]) => ({ codigo, factor })), proveedor: c || null,
    margen: null, dias: null, valor: 0,
    lotes: Object.entries(p.lotes || {}).flatMap(([bodega, l]) => l.map(([lote, vencimiento, cantidad]) => ({ bodega: Number(bodega), lote, vencimiento, cantidad }))),
    stock: [...estado.bodegas.map((b) => ({ ...b, tipo: 'NORMAL' })), ...(estado.danados ? [{ ...estado.danados, tipo: 'DANADOS' }] : [])]
      .map(({ id: b, nombre, tipo }) => ({ bodega: b, nombre, tipo, ...lugar(p, b) })),
  };
}
export const categoriasDeAqui = () =>
  [...new Set([...local.productos.values()].filter((p) => p.activo && p.categoria).map((p) => p.categoria))].sort((a, b) => a.localeCompare(b));
export const pasillosDeAqui = () =>
  [...new Set([...local.productos.values()].map((p) => (p.stock[estado.bodega.id]?.[3] || '').split('-')[0].toUpperCase()).filter(Boolean))].sort();

/** Pede ao servidor. Sem sinal, ou com sinal tão fraco que demora, usa o que está guardado aqui. */
export async function conRespaldo(pedir, aqui) {
  if (red.sinSenal && local.listo) return aqui();
  try {
    const pedido = pedir(), tarde = {};
    if (local.listo) {
      const r = await Promise.race([pedido, new Promise((si) => { setTimeout(si, 2500, tarde); })]);
      if (r !== tarde) return r;
      try { const x = aqui(); pedido.catch(() => {}); return x; } catch { /* isto não está aqui: espera */ }
    }
    return await pedido;
  } catch (e) {
    if (e.estado !== 0 || !local.listo) throw e;
    return aqui();
  }
}

// ------------------------------------------------------------ fila de documentos

/**
 * `borrador` volta para a tela se o servidor recusar e for preciso corrigir.
 * `abierto` é o pedido ou a compra que se está fechando. Sem ele, é um documento novo.
 */
export async function encolar(datos, borrador, texto, abierto = null) {
  if (!local.guarda) throw new Falla('No hay señal y este navegador no puede guardar datos. No cierres la página y prueba de nuevo.', 0);
  const x = { datos: { ...datos, sin_senal: true, fecha: datos.fecha || ahora() }, borrador, texto, abierto, estado: 'espera' };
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
        await api('POST', x.abierto ? `documentos/${x.abierto.id}/entregar` : 'documentos', x.datos, { callado: true });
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

/** Junta o que o servidor sabe com o que só este aparelho contou. O que não subiu nunca se pisa. */
export async function adoptar(c, r) {
  const antes = c.uid;
  Object.assign(c, {
    uid: r.uid, id: r.id, numero: r.numero, alcance: r.alcance, valor: r.valor, bodega: r.bodega,
    puede_cerrar: r.puede_cerrar, se_descarta: r.se_descarta,
  });
  const suyas = new Map(r.lineas.map((x) => [x.producto, x]));
  for (const [k, l] of Object.entries(c.lineas)) if (l.subido && !suyas.has(l.producto)) delete c.lineas[k];
  for (const x of r.lineas) {
    if (!c.lineas[x.producto] || c.lineas[x.producto].subido) {
      c.lineas[x.producto] = { ...x, base: x.cantidad, subido: true };
    }
  }
  if (r.estado !== 'PENDIENTE') c.cerrado = true;
  if (antes !== c.uid) await borrarConteo({ uid: antes });
  await guardarConteo(c);
}

/** Produto na mão de quem está contando agora: só sobe quando passar ao seguinte. */
export const enMano = { producto: null };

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
      const van = Object.values(c.lineas).filter((l) => !l.subido && !l.choque && !l.error && l.producto !== enMano.producto).slice(0, 200)
        .map((l) => ({ producto: l.producto, cantidad: l.cantidad, contado_en: l.contado_en, previa: l.base ?? null, quitar: l.quitar }));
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
  const l = c.lineas[mandado.producto];
  if (!l) return;
  const igual = l.contado_en === mandado.contado_en && l.cantidad === mandado.cantidad;
  if (x.estado === 'error') { if (igual) l.error = x.texto; return; }
  if (x.estado === 'ya_contado' && x.cantidad !== mandado.cantidad) { l.choque = { cantidad: x.cantidad, quien: x.quien }; return; }
  l.base = x.cantidad;
  if (!igual) return; // mudou enquanto subia: vai na próxima
  if (l.quitar) delete c.lineas[mandado.producto];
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
      if (e.estado !== 423) throw e;
      const pin = pinDeAhora;
      pinDeAhora = null;
      if (pin) {
        // Desbloqueou sem sinal: agora que voltou, o servidor confere o mesmo PIN.
        await api('POST', 'desbloquear', { pin }, { callado: true });
      } else {
        // Trabalhou sem sinal por mais tempo que o bloqueio. Sem o PIN, o que fez aqui nunca subiria.
        if (!porSubir()) throw e;
        await sesion.pedirPin(e.datos.tiene_pin);
      }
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
