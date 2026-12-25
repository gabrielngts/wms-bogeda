// A fila de documentos registrados sem sinal, e os pendentes que este aparelho conhece.
import { avisar } from '../base/avisos.js';
import { varios } from '../base/formato.js';
import { t } from '../base/idioma.js';
import { api, Falla } from '../base/servidor.js';
import { ahora, escribir, hayBase, leerTodo, local } from './almacen.js';
import { contarCola } from './catalogo.js';

/** Pedidos e compras abertos que este aparelho ainda não entregou. */
export const abiertosDeAqui = () => local.abiertos.filter((d) => !enColaDe(d.id));
export const enColaDe = (documento) => local.cola.find((x) => x.abierto?.id === documento);
export function abiertoDeAqui(id) {
  const d = local.abiertos.find((x) => x.id === Number(id));
  if (!d) throw new Falla(t('Sin señal solo se abren los pedidos y las compras pendientes.'), 0);
  return d;
}
export const enEspera = () => local.cola.some((x) => x.estado === 'espera');
export const rechazados = () => local.cola.filter((x) => x.estado === 'rechazado');

function cambio() {
  contarCola();
  local.alCambiar();
}
const guardarItem = (x) => escribir(['cola'], (s) => s.put(x));

/**
 * `borrador` volta para a tela se o servidor recusar e for preciso corrigir.
 * `abierto` é o pedido ou a compra que se está fechando. Sem ele, é um documento novo.
 */
export async function encolar(datos, borrador, texto, abierto = null) {
  if (!local.guarda) throw new Falla(t('No hay señal y este navegador no puede guardar datos. No cierres la página y prueba de nuevo.'), 0);
  const x = { datos: { ...datos, sin_senal: true, fecha: datos.fecha || ahora() }, borrador, texto, abierto, estado: 'espera' };
  try {
    x.n = await escribir(['cola'], (s) => s.add(x));
  } catch {
    throw new Falla(t('No se pudo guardar en este aparato. Revisa si le queda espacio.'), 0);
  }
  navigator.storage?.persist?.();
  local.cola.push(x);
  cambio();
}
export async function quitarDeCola(x) {
  await escribir(['cola'], (s) => s.delete(x.n));
  local.cola = local.cola.filter((y) => y.n !== x.n);
  cambio();
}
/** Volta para a fila o que o servidor recusou. Sobe na próxima volta. */
export async function reintentar(x, cambios = {}) {
  Object.assign(x, { estado: 'espera', error: '', codigo: '', intentos: 0 });
  Object.assign(x.datos, cambios);
  await guardarItem(x);
  cambio();
}

/** Não é recusa: falta sinal, sessão, PIN, ou outra pessoa gravou no mesmo instante. */
export const seReintenta = (e) => e.estado === 0 || [401, 423, 429].includes(e.estado) || ['csrf', 'choque'].includes(e.codigo);

export async function subirCola() {
  if (hayBase()) { local.cola = await leerTodo('cola'); contarCola(); } // outra aba pode ter subido
  let bien = 0, mal = 0;
  try {
    for (const x of local.cola.filter((y) => y.estado === 'espera')) {
      try {
        await api('POST', x.abierto ? `documentos/${x.abierto.id}/entregar` : 'documentos', x.datos, { callado: true });
        await quitarDeCola(x);
        bien++;
      } catch (e) {
        if (!(e instanceof Falla) || seReintenta(e)) throw e;
        x.intentos = (x.intentos || 0) + 1;
        if (e.estado >= 500 && x.intentos < 3) { await guardarItem(x); throw e; }
        Object.assign(x, { estado: 'rechazado', error: e.message, codigo: e.codigo, documento: e.datos.documento });
        await guardarItem(x);
        contarCola();
        mal++;
      }
    }
  } finally {
    if (mal) avisar(t('{cuantos}. Revisa lo pendiente.', { cuantos: varios(mal, 'movimiento no se pudo subir', 'movimientos no se pudieron subir') }), true);
    else if (bien) avisar(`${varios(bien, 'movimiento subido', 'movimientos subidos')}.`);
  }
}
