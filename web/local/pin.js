// Conferir o PIN sem sinal: o aparelho guarda só o resumo dele.
import { t } from '../base/idioma.js';
import { Falla } from '../base/servidor.js';
import { escribir, guardarDatos, hayBase, local } from './almacen.js';

let deAhora = null;
/** O PIN com que se desbloqueou sem sinal. Serve uma vez: o servidor confere quando voltar. */
export function usarPin() {
  const pin = deAhora;
  deAhora = null;
  return pin;
}

const bytes = (t) => new TextEncoder().encode(t);
async function resumen(pin, sal) {
  const k = await crypto.subtle.importKey('raw', bytes(pin), 'PBKDF2', false, ['deriveBits']);
  const b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(sal), iterations: 200000 }, k, 256);
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
export async function guardarPin(pin) {
  if (!hayBase() || !crypto.subtle) return;
  const sal = [...crypto.getRandomValues(new Uint8Array(16))].join('.');
  local.pin = { sal, resumen: await resumen(pin, sal), malos: 0 };
  await escribir(['datos'], guardarDatos);
}
export async function pinSinSenal(pin) {
  const p = local.pin;
  if (!p) throw new Falla(t('Sin señal no se puede comprobar. Prueba cuando vuelva.'), 0);
  if (p.malos >= 5) throw new Falla(t('Demasiados intentos. Espera a tener señal.'), 0);
  const bien = await resumen(pin, p.sal) === p.resumen;
  p.malos = bien ? 0 : p.malos + 1;
  await escribir(['datos'], guardarDatos);
  if (!bien) throw new Falla(t('No coincide. Prueba de nuevo.'), 400);
  deAhora = pin;
}
