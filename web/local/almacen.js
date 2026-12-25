// O que o aparelho guarda para trabalhar sem sinal. Uma base por usuário.
// Tudo fica também na memória (`local`), por isso ler um código não espera a internet.
import { clave } from '../base/formato.js';
import { estado } from '../base/estado.js';

// Muda quando muda o formato do que o servidor manda: o aparelho joga fora o catálogo velho e baixa outro.
export const FORMATO = 2;
const VACIO = () => ({
  listo: false, guarda: false, productos: new Map(), codigos: new Map(), skus: new Map(), contactos: [], abiertos: [],
  formato: FORMATO, version: 0, hora: 0, desfase: 0, rol: '', pin: null, cola: [], conteos: new Map(),
});
export const local = { ...VACIO(), alCambiar: () => {} };

/** A hora do servidor, ainda que o relógio do aparelho esteja errado. */
const corregida = () => new Date(Date.now() + local.desfase);
export const ahora = () => corregida().toISOString();
export const hoy = () => clave(corregida());

// ------------------------------------------------------------ base do navegador

let base = null, duenno = null;
export const esDe = (id) => duenno === id;
export const deQuien = () => duenno;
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

/** Uma transação só: ou grava tudo ou nada. `f(almacen, ...)` recebe as gavetas pedidas. */
async function tocar(almacenes, modo, f, otra = true) {
  try {
    return await new Promise((si, no) => {
      const t = base.transaction(almacenes, modo);
      let r;
      t.oncomplete = () => si(r?.result);
      t.onerror = t.onabort = () => no(t.error);
      r = f(...almacenes.map((n) => t.objectStore(n)));
    });
  } catch (e) {
    // O iPhone fecha a base quando o app fica muito tempo atrás.
    if (!otra || e?.name !== 'InvalidStateError') throw e;
    base = await abrirBase(duenno);
    return tocar(almacenes, modo, f, false);
  }
}
export const leerTodo = (almacen) => tocar([almacen], 'readonly', (s) => s.getAll());
/** Grava, se este navegador consegue. Sem base, segue só na memória. */
export const escribir = async (almacenes, f) => (base ? tocar(almacenes, 'readwrite', f) : undefined);
export const hayBase = () => base !== null;

/** Lê tudo o que é deste usuário para a memória. Devolve [produtos, dados], ou nada se o navegador não guarda. */
export async function abrirAlmacen(id) {
  cerrarAlmacen();
  duenno = id;
  try {
    base = await abrirBase(id);
    const productos = await leerTodo('productos'), cola = await leerTodo('cola'), conteos = await leerTodo('conteos');
    const datos = await tocar(['datos'], 'readonly', (s) => s.get('todo'));
    Object.assign(local, datos, { cola, conteos: new Map(conteos.map((c) => [c.uid, c])), guarda: true });
    return [productos, datos];
  } catch {
    // Navegador sem base (modo privado antigo): funciona só com sinal.
    base = null;
    Object.assign(local, VACIO());
    return [[], null];
  }
}
export function cerrarAlmacen() {
  base?.close();
  base = duenno = null;
  Object.assign(local, VACIO());
}
export const borrarAlmacen = (id) => indexedDB.deleteDatabase(nombreBase(id));

/** Tudo que não é lista: versão, hora, quem é e o PIN. `s` é a gaveta «datos». */
export const guardarDatos = (s) => s.put({
  version: local.version, hora: local.hora, desfase: local.desfase, rol: local.rol, contactos: local.contactos, pin: local.pin,
  abiertos: local.abiertos, formato: FORMATO,
  yo: { usuario: estado.usuario, empresa: estado.empresa, bodegas: estado.bodegas, danados: estado.danados, conteos: estado.conteos, sistema: estado.sistema },
}, 'todo');
