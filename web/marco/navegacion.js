// Qual tela mostrar para cada endereço. A tabela quem traz é app.js: assim nenhuma tela depende de outra.
import { conRaton, h } from '../base/elementos.js';
import { estado } from '../base/estado.js';
import { t } from '../base/idioma.js';
import { vacio } from '../base/partes.js';
import { esperada } from '../base/servidor.js';
import { latir } from './latido.js';
import { anotarVisita } from './recuerdo.js';
import { hayVersion } from './version.js';

let rutas = [], main = null, vuelta = 0, anterior = null;
const alturas = new Map(); // endereço -> até onde a pessoa tinha descido

export const ir = (ruta) => { location.hash = '#/' + ruta; };
/** Criar o produto de um código lido e voltar para `volver` com ele. */
export const irACrear = (codigo, volver = '') =>
  ir(`productos/nuevo?${volver && `volver=${encodeURIComponent(volver)}&`}codigo=${encodeURIComponent(codigo)}`);

/** `tabla`: [padrão do endereço, tela, seção do menu, quem pode?]. */
export function navegar(tabla) {
  rutas = tabla;
  addEventListener('hashchange', repintar);
}
/** Moldura nova: as telas passam a aparecer neste <main>. */
export function pintarEn(nodo) {
  main = nodo;
  anterior = null;
}

function buscarRuta(camino) {
  for (const [patron, pantalla, seccion, puede] of rutas) {
    const m = camino.match(patron);
    if (m && (!puede || puede())) return { pantalla, seccion, arg: m[1] };
  }
  return { pantalla: noExiste, seccion: '' };
}
const noExiste = () => vacio(t('Aquí no hay nada'), t('Esa página no existe o no tienes permiso para verla.'), h('a.boton', { href: '#/' }, t('Ir al inicio')));

/** Mostra a tela do endereço atual. Também serve para refazê-la com o que acabou de mudar. */
export async function repintar() {
  if (!estado.usuario) return;
  // Chegou versão nova do app: troca de tela é a hora de carregar, não se perde nada.
  if (hayVersion()) { location.reload(); return; }
  const mia = ++vuelta;
  if (anterior !== null) alturas.set(anterior, scrollY);
  document.querySelectorAll('dialog[open]:not(.candado)').forEach((d) => d.close());
  const volviendo = history.state?.visto;
  history.replaceState({ visto: true }, '');
  const donde = location.hash.replace(/^#\/?/, ''), [camino, consulta] = donde.split('?');
  const { pantalla, seccion, arg } = buscarRuta(camino);
  main.setAttribute('aria-busy', 'true');
  let nodo;
  try {
    nodo = await pantalla({ arg, q: new URLSearchParams(consulta) });
  } catch (e) {
    if (esperada(e).estado === 401) return;
    nodo = vacio(t('No se pudo abrir'), e.message, h('button', { onclick: repintar }, t('Reintentar')));
  }
  if (mia !== vuelta) return;
  anterior = donde;
  document.body.dataset.seccion = seccion;
  // No celular, o que não cabe na barra de baixo está em Más.
  const enBarra = document.querySelector(`.barra-baja [data-seccion="${seccion}"]`);
  document.querySelectorAll('nav a').forEach((a) => {
    const aqui = a.dataset.seccion === seccion || (!enBarra && a.dataset.seccion === 'mas');
    a.classList.toggle('aqui', aqui);
    if (aqui) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  main.removeAttribute('aria-busy');
  main.replaceChildren(nodo);
  latir();
  const titulo = main.querySelector('h1')?.textContent;
  document.title = `${titulo || t('Inicio')} · Bodega`;
  anotarVisita(camino, titulo, seccion);
  scrollTo(0, volviendo ? alturas.get(donde) || 0 : 0);
  if (conRaton()) main.querySelector('[data-foco], .lector [data-lector]')?.focus();
}
