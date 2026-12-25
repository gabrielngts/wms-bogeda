// O ciclo: abrir o que há no aparelho, subir o que falta e baixar o que mudou.
import { estado } from '../base/estado.js';
import { t } from '../base/idioma.js';
import { api, Falla, red, sesion } from '../base/servidor.js';
import {
  abrirAlmacen, borrarAlmacen, cerrarAlmacen, deQuien, esDe, escribir, FORMATO, guardarDatos, local,
} from './almacen.js';
import { contarCola, indice } from './catalogo.js';
import { enEspera, subirCola } from './cola.js';
import { porSubir, subirConteo, verOtros } from './conteos.js';
import { usarPin } from './pin.js';

/** Abre os dados de um usuário. Devolve o `yo` guardado, para entrar sem sinal. */
export async function abrirLocal(id) {
  if (esDe(id)) return null;
  const [productos, datos] = await abrirAlmacen(id);
  // Pela hora, não pela versão: conta nova, ainda sem produto, está na versão 0 e também abre sem sinal.
  local.listo = local.hora > 0 && datos?.formato === FORMATO;
  if (local.listo) indice(productos);
  else Object.assign(local, { version: 0, formato: FORMATO });
  contarCola();
  return datos?.yo || null;
}
export function cerrarLocal() {
  cerrarAlmacen();
  contarCola();
}
/** Ao sair: apaga tudo deste aparelho, a não ser que falte subir alguma coisa. */
export function olvidarLocal() {
  const id = deQuien(), queda = porSubir() > 0;
  cerrarLocal();
  if (id && !queda) borrarAlmacen(id);
}

async function sincronizar(contactos) {
  const id = deQuien(), desde = local.rol === estado.usuario.rol ? local.version : 0, t0 = Date.now();
  const r = await api('GET', `sync?desde=${desde}${contactos || !local.listo ? '&contactos=1' : ''}`, null, { callado: true });
  if (!esDe(id) || !estado.usuario) return;
  Object.assign(estado, r.yo);
  if (r.completo) local.productos.clear();
  if (r.completo || r.productos.length) indice(r.productos);
  Object.assign(local, {
    listo: true, version: r.version, rol: r.yo.usuario.rol, hora: Date.now(),
    desfase: Math.round(r.ahora * 1000 - (t0 + Date.now()) / 2),
    contactos: r.contactos || local.contactos, abiertos: r.abiertos || local.abiertos,
  });
  await escribir(['productos', 'datos'], (productos, datos) => {
    if (r.completo) productos.clear();
    r.productos.forEach((p) => productos.put(p));
    guardarDatos(datos);
  });
}

let corriendo = null, siguiente = null;

/** Sobe o que falta e traz o que mudou. Nunca roda duas vezes ao mesmo tempo. */
export function ciclo(op) {
  if (!corriendo) {
    corriendo = vuelta(op).finally(() => { corriendo = null; });
    return corriendo;
  }
  siguiente ??= corriendo.then(() => { siguiente = null; return ciclo(op); });
  return siguiente;
}
async function vuelta(op) {
  if (!estado.usuario || !deQuien()) return;
  try {
    try {
      await subirYBajar(op);
    } catch (e) {
      if (e.estado !== 423) throw e;
      await desbloquear(e);
      await subirYBajar(op);
    }
  } catch (e) {
    if (!(e instanceof Falla)) console.error(e);
  }
  local.alCambiar();
}
async function subirYBajar({ contactos } = {}) {
  const id = deQuien();
  const conteos = async (f) => { for (const c of [...local.conteos.values()]) if (esDe(id)) await f(c); };
  // Sem sinal, um pedido curto diz se ele voltou antes de tentar mandar a fila.
  if (red.sinSenal) await sincronizar(contactos);
  if (porSubir() || [...local.conteos.values()].some((c) => !c.id)) {
    await subirCola();
    await conteos(subirConteo);
  }
  if (esDe(id)) await sincronizar(contactos);
  await conteos(verOtros);
}
async function desbloquear(e) {
  const pin = usarPin();
  // Desbloqueou sem sinal: agora que voltou, o servidor confere o mesmo PIN.
  if (pin) await api('POST', 'desbloquear', { pin }, { callado: true });
  // Trabalhou sem sinal por mais tempo que o bloqueio. Sem o PIN, o que fez aqui nunca subiria.
  else if (porSubir()) await sesion.pedirPin(e.datos.tiene_pin);
  else throw e;
}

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

/** Registra algo que muda estoque. Se já faltava subir algo, vai primeiro: a ordem importa. */
export async function mandar(ruta, datos) {
  if (red.sinSenal || enEspera()) await ciclo();
  if (red.sinSenal && local.listo) throw new Falla(t('Sin señal.'), 0);
  return api('POST', ruta, datos);
}
/** Não houve resposta, mas este aparelho sabe guardar para depois. */
export const seGuardaAqui = (e) => e?.estado === 0 && local.guarda && local.listo;
