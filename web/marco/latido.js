// Manter em dia: de tempo em tempo sobe o que falta e baixa o que mudou.
import { red } from '../base/servidor.js';
import { ciclo } from '../local/ciclo.js';
import { porSubir } from '../local/conteos.js';

let reloj;
/** Recomeça a espera. Sem sinal, com algo por subir ou contando, tenta bem mais seguido. */
export function latir() {
  clearTimeout(reloj);
  reloj = setTimeout(async () => {
    if (!document.hidden) await ciclo();
    latir();
  }, red.sinSenal || porSubir() || document.body.dataset.seccion === 'conteo' ? 12e3 : 60e3);
}
addEventListener('online', () => ciclo());
document.addEventListener('visibilitychange', () => { if (!document.hidden) { ciclo(); latir(); } });
