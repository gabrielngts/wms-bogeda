// Falar com o servidor e saber se há sinal.
import { estado } from './estado.js';
import { idioma, t } from './idioma.js';

export class Falla extends Error {
  constructor(texto, estadoHttp, datos = {}) {
    super(texto);
    Object.assign(this, { estado: estadoHttp, codigo: datos.codigo || '', datos });
  }
}
/** Só deixa passar o erro que tem texto para a pessoa. O resto é defeito do programa. */
export function esperada(e) {
  if (!(e instanceof Falla)) throw e;
  return e;
}

const galleta = (n) => document.cookie.split('; ').find((c) => c.startsWith(n + '='))?.slice(n.length + 1);

// marco/sesion.js coloca aqui o que fazer quando pede PIN, quando a sessão acabou e quando a pessoa quer sair.
export const sesion = { pedirPin: null, terminada: null, salir: null };

// Se o último pedido não teve resposta, não há sinal. marco/moldura.js escuta a mudança.
export const red = { sinSenal: false, alCambiar: null };
function senal(hay) {
  if (red.sinSenal !== hay) return;
  red.sinSenal = !hay;
  red.alCambiar?.();
}

/**
 * `callado`: pedido que o app faz sozinho, não abre a pergunta do PIN.
 * Com um FormData em `datos`, manda um arquivo. `archivo`: o que volta é um arquivo.
 */
export async function api(metodo, ruta, datos, { callado = false, repetido = false, archivo = false } = {}) {
  const op = { method: metodo, headers: { 'X-Idioma': idioma } }, sube = datos instanceof FormData;
  // Outra aba pode ter entrado com outra pessoa: o servidor confere em nome de quem esta aba fala.
  if (estado.usuario) op.headers['X-Usuario'] = estado.usuario.id;
  if (metodo !== 'GET') {
    if (!sube) op.headers['Content-Type'] = 'application/json';
    op.headers['X-CSRFToken'] = galleta('csrftoken') || '';
    op.body = sube ? datos : JSON.stringify(datos || {});
  }
  // Sinal fraco é pior que nenhum: sem limite, a tela ficaria esperando para sempre.
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), sube || archivo ? 90e3 : metodo !== 'GET' ? 15e3 : red.sinSenal ? 4e3 : 10e3);
  let r, cuerpo;
  try {
    r = await fetch('/api/' + ruta, { ...op, signal: corte.signal });
    // Página que não é do app (proxy caído, portal de wifi) conta como sem sinal.
    cuerpo = r.status === 500 ? {} : r.ok && archivo ? await r.blob() : await r.json();
  } catch {
    senal(false);
    throw new Falla(
      metodo === 'GET' ? t('Sin conexión con el servidor.')
        : t('No hubo respuesta. Prueba de nuevo: si ya se guardó, no se repite.'), 0);
  } finally {
    clearTimeout(reloj);
  }
  senal(true);
  if (r.ok) return cuerpo;
  if (r.status === 423 && !callado) {
    await sesion.pedirPin(cuerpo.tiene_pin);
    return api(metodo, ruta, datos, { repetido, archivo });
  }
  if (cuerpo.codigo === 'csrf' && !repetido) {
    await fetch('/api/yo').catch(() => {});
    return api(metodo, ruta, datos, { callado, repetido: true, archivo });
  }
  if (cuerpo.codigo === 'otro') {
    localStorage.removeItem('ultimo-usuario');
    location.reload();
    return new Promise(() => {}); // a página já vai embora
  }
  if (r.status === 401) sesion.terminada();
  throw new Falla(cuerpo.error || t('Algo falló. Prueba de nuevo.'), r.status, cuerpo);
}

/** Baixa o arquivo pedindo como em qualquer tela: se falta o PIN ou o sinal, diz. Com `datos`, manda-os antes. */
export async function bajar(ruta, nombre, datos) {
  const url = URL.createObjectURL(await api(datos ? 'POST' : 'GET', ruta, datos, { archivo: true }));
  Object.assign(document.createElement('a'), { href: url, download: nombre }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60e3);
}

export const enBodega = (ruta) =>
  estado.bodega ? `${ruta}${ruta.includes('?') ? '&' : '?'}bodega=${estado.bodega.id}` : ruta;

export const uuid = () => crypto.randomUUID?.() ??
  '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
    (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
