// A contagem aberta desta bodega. Só dados: as telas estão ao lado.
import { estado } from '../../base/estado.js';
import { MOTIVO } from '../../base/formato.js';
import { t } from '../../base/idioma.js';
import { api, Falla, red, uuid } from '../../base/servidor.js';
import { ahora, local } from '../../local/almacen.js';
import { ciclo } from '../../local/ciclo.js';
import { adoptar, borrarConteo, conteoDe, guardarConteo, sinSubir, subirConteo } from '../../local/conteos.js';
import { repintar } from '../../marco/navegacion.js';

export const queCuenta = (c) => (c.alcance === 'TODO' ? MOTIVO.TODO : `${MOTIVO[c.alcance]} ${c.valor}`);

export async function olvidar(c) {
  estado.conteos = estado.conteos.filter((x) => x.id !== c.id);
  await borrarConteo(c);
}
/** Fechada em outra parte e sem nada por subir: já não serve aqui. */
const terminada = (c) => c.cerrado && !sinSubir(c).length;

/** A deste aparelho, a de outra pessoa, ou nenhuma. */
export async function conteoAbierto() {
  const c = conteoDe(estado.bodega.id);
  if (c && terminada(c)) { await olvidar(c); return conteoAbierto(); }
  if (red.sinSenal || c?.cerrado) return c;
  try {
    if (c && !c.id) await ciclo();
    const id = c?.id || (await api('GET', 'conteos')).filas.find((x) => x.bodega === estado.bodega.id)?.id;
    if (!id) return c;
    const mio = c || { uid: '', lineas: {}, desconocidos: [] };
    await adoptar(mio, await api('GET', 'conteos/' + id));
    if (!terminada(mio)) return mio;
    await olvidar(mio);
    return conteoAbierto();
  } catch (e) {
    if (e.estado !== 0) throw e;
    return c;
  }
}
/** `que`: { alcance, valor }. `lineas`: o que já se contou em outra que fecharam antes. */
export async function abrir(que, lineas = {}) {
  if (!local.listo && red.sinSenal) throw new Falla(t('Este aparato todavía no tiene los productos. Necesita señal una vez.'), 0);
  const c = { uid: uuid(), id: null, bodega: estado.bodega.id, fecha: ahora(), desconocidos: [], lineas, puede_cerrar: estado.empresa.puede_ajustar, se_descarta: true, ...que };
  await guardarConteo(c);
  try {
    if (!red.sinSenal) await subirConteo(c);
  } catch (e) {
    if (e.estado !== 0 || !local.guarda) { await borrarConteo(c); throw e; }
  }
  navigator.storage?.persist?.();
  repintar();
}
