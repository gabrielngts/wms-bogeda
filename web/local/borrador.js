// O que se está escrevendo fica no aparelho até registrar: fechar o app ou perder o sinal não apaga nada.
// Um rascunho por tela («entrada», «salida», «traslado») e um por pendente que se prepara («doc123»).
import { estado, mueve } from '../base/estado.js';
import { uuid } from '../base/servidor.js';

const llave = (cual) => `borrador-${estado.usuario.id}-${cual}`;
export const nuevo = (motivo) => ({ uid: uuid(), motivo, contacto: '', externo: '', nota: '', de: '', a: '', lineas: [] });

/** Uma linha do rascunho. O custo fica vazio: `actual` é o último, para quem não o escreve. */
export const lineaDe = ({ id, nombre, sku, unidad, ubicacion, controla_lote, disponible, costo, precio }, cantidad) =>
  ({ id, nombre, sku, unidad, ubicacion, controla_lote, disponible, cantidad, costo: null, actual: costo, precio });

export function leerBorrador(cual) {
  try {
    const b = JSON.parse(localStorage.getItem(llave(cual)));
    return Array.isArray(b?.lineas) ? b : null;
  } catch { return null; } // ilegível: começa outro
}
export const guardarBorrador = (cual, b) => localStorage.setItem(llave(cual), JSON.stringify(b));
export const borrarBorrador = (cual) => localStorage.removeItem(llave(cual));

/** Devolve à tela um movimento que o servidor recusou, ou um pedido que se vai refazer. Falso se já há outro a medias. */
export function recuperar(tipo, b) {
  if (leerBorrador(tipo)?.lineas.length) return false;
  guardarBorrador(tipo, { ...nuevo(b.motivo), ...b });
  return true;
}
export const aMedias = () => (mueve() ? ['entrada', 'salida', 'traslado'] : [])
  .map((tipo) => ({ tipo, n: leerBorrador(tipo)?.lineas.length || 0 })).filter((b) => b.n);

/** Outra aba registrou ou descartou esta lista: o rascunho é um só por aparelho. `f(uid)` recebe qual era. */
export const siSeBorra = (cual, f) => (ev) => {
  if (ev.key === llave(cual) && ev.newValue === null) f(JSON.parse(ev.oldValue)?.uid);
};
