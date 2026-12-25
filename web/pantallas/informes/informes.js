// Os relatórios que esta pessoa pode ver. Um novo aparece aqui sozinho: a lista vem do servidor.
import { h, icono } from '../../base/elementos.js';
import { llano, num, varios } from '../../base/formato.js';
import { elegir } from '../../base/formularios.js';
import { t } from '../../base/idioma.js';
import { cabeza, vacio } from '../../base/partes.js';
import { api } from '../../base/servidor.js';
import { filaQueSigue } from '../comun.js';
import { usos } from './usos.js';

export async function informes({ q }) {
  const { filas, categorias } = await api('GET', 'informes'), usado = usos();
  const veces = (i) => usado[i.clave]?.[0] || 0, ultima = (i) => usado[i.clave]?.[1] || 0;
  const grupos = [
    ['', t('Todos'), () => true], ['recientes', t('Recientes'), ultima], ['listos', t('Listos'), (i) => !i.mio], ['mios', t('Míos'), (i) => i.mio],
    ...categorias.map(([k, nombre]) => [k, nombre, (i) => i.categoria === k]),
  ].map(([k, nombre, es]) => ({ k, nombre, es, n: filas.filter(es).length })).filter((g) => g.n || g.k === 'mios');
  let grupo = grupos.find((g) => g.k === q.get('ver')) || grupos[0];

  const lista = h('div.resultado'), busca = h('input', { type: 'search', placeholder: t('Buscar un informe'), 'aria-label': t('Buscar un informe'), autocomplete: 'off', oninput: pintar });
  const orden = elegir([['uso', t('Más usados primero')], ['nombre', t('Por nombre')]], localStorage.getItem('orden-informes') || 'uso',
    { class: 'orden', 'aria-label': t('Orden'), onchange: () => { localStorage.setItem('orden-informes', orden.value); pintar(); } });
  const lateral = h('div.fichas.lateral', { role: 'group', 'aria-label': t('Categoría') }, grupos.map((g) =>
    h('button', { onclick: () => { grupo = g; pintar(); } }, g.nombre, h('small', null, num(g.n)))));

  function pintar() {
    history.replaceState(history.state, '', '#/informes' + (grupo.k && '?ver=' + grupo.k));
    [...lateral.children].forEach((b, i) => b.setAttribute('aria-pressed', String(grupos[i] === grupo)));
    const texto = llano(busca.value.trim());
    const van = filas.filter((i) => grupo.es(i) && llano(`${i.nombre} ${i.ayuda}`).includes(texto));
    if (grupo.k === 'recientes') van.sort((a, b) => ultima(b) - ultima(a));
    else if (orden.value === 'nombre') van.sort((a, b) => a.nombre.localeCompare(b.nombre));
    else van.sort((a, b) => veces(b) - veces(a));
    lista.replaceChildren(van.length
      ? h('div.lista', null, van.map((i) => filaQueSigue({ href: '#/informes/' + i.clave }, i.nombre, i.ayuda)))
      : grupo.k === 'mios' && !texto ? vacio(t('Todavía no tienes informes propios'), t('Abre uno listo, toca «Personalizar» y guárdalo con tu nombre.'))
        : vacio(t('Nada por aquí'), t('Ningún informe coincide.')),
    h('p.nota', null, varios(van.length, 'informe', 'informes')));
  }
  pintar();
  return h('div.informes', null, cabeza(t('Informes'), { dibujo: 'informes' }),
    h('div.filtros', null, h('div.buscador', null, icono('buscar'), busca), lateral, orden), lista);
}
