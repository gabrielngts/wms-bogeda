// Em que idioma se lê o app. O texto em espanhol é a própria chave: t('{n} por subir', { n }).
// Sem tradução, fica o espanhol. O que a pessoa escreveu (nomes, notas) nunca passa por aqui.

export const IDIOMAS = { es: 'Español', pt: 'Português', en: 'English' };

/** O que se escolheu neste aparelho ou, na primeira vez, o do navegador. */
export const elegido = localStorage.getItem('idioma');
export const idioma = [elegido, ...navigator.languages.map((x) => x.slice(0, 2))].find((x) => IDIOMAS[x]) || 'es';

/** Só para nomes de meses. Os números seguem sempre a regra do Chile: base/formato.js. */
export const region = { es: 'es-CL', pt: 'pt-BR', en: 'en-GB' }[idioma];
document.documentElement.lang = region;

const RUTA = `/idiomas/${idioma}.json`;
const pedir = async () => (idioma === 'es' ? {} : (await fetch(RUTA, { signal: AbortSignal.timeout(10e3) })).json());
// Espera aqui: assim t() já vale para as constantes de todos os outros arquivos.
const frases = await pedir().catch(() => ({}));

export function t(texto, campos) {
  const r = frases[texto] ?? texto;
  return campos ? r.replace(/\{(\w+)\}/g, (_, k) => campos[k]) : r;
}
/** O mesmo, com nós nos campos. Devolve os pedaços em ordem, para h(). */
export const tn = (texto, nodos) => t(texto).split(/\{(\w+)\}/).map((x, i) => (i % 2 ? nodos[x] : x));

/** Na primeira visita o arquivo veio antes de existir o sw.js: pede outra vez, para que fique guardado. */
export const guardarIdioma = () => pedir().catch(() => {});

export function usarIdioma(cual) {
  localStorage.setItem('idioma', cual);
  location.reload();
}
