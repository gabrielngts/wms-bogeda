// O que a conta lembra para seguir em qualquer aparelho: o que se abriu por último, a bodega e as cores.
import { estado } from '../base/estado.js';
import { api } from '../base/servidor.js';

const CUANTOS = 8, ESPERA = 4000;
// Só o que tem nome próprio. As telas do menu estão sempre à mão.
const SE_ANOTA = /^(productos\/\d+|documentos\/\d+|informes\/[\w-]+)$/;

const llave = () => 'recuerdo' + estado.usuario.id;
/** [[endereço, nome, seção, momento]], do mais novo ao mais velho. */
export const historial = () => JSON.parse(localStorage.getItem(llave()) || '[]');
const unir = (...listas) => {
  const r = new Map();
  for (const x of listas.flat().sort((a, b) => b[3] - a[3])) if (!r.has(x[0])) r.set(x[0], x);
  return [...r.values()].slice(0, CUANTOS);
};

/** Ao entrar: junta o que a conta traz. A bodega e as cores escolhidas neste aparelho mandam; num aparelho novo, as da conta. */
export function recordarConta({ bodega, tema, historial: suyo = [] }) {
  localStorage.setItem(llave(), JSON.stringify(unir(historial(), suyo)));
  if (bodega && !localStorage.getItem('bodega' + estado.usuario.id)) localStorage.setItem('bodega' + estado.usuario.id, bodega);
  if (tema && localStorage.getItem('tema') === null) {
    localStorage.setItem('tema', tema);
    dispatchEvent(new Event('tema'));
  }
}

let reloj;
/** Espera um pouco: quem passa por dez telas não faz dez pedidos. Sem sinal, vai na próxima. */
export function avisarCambio() {
  clearTimeout(reloj);
  reloj = setTimeout(subirRecuerdo, ESPERA);
}
export async function subirRecuerdo() {
  clearTimeout(reloj);
  if (!estado.usuario) return;
  const recuerdo = { bodega: estado.bodega?.id ?? null, tema: localStorage.getItem('tema') || '', historial: historial() };
  await api('PATCH', 'yo', { recuerdo }, { callado: true }).catch(() => {});
}

export function anotarVisita(ruta, nombre, seccion) {
  if (!SE_ANOTA.test(ruta) || !nombre) return;
  localStorage.setItem(llave(), JSON.stringify(unir([[ruta, nombre.slice(0, 120), seccion, Date.now()]], historial())));
  avisarCambio();
}
