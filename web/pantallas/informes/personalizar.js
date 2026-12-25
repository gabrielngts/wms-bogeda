// Outras colunas, outra ordem, outros filtros: para olhar uma vez ou para guardar com nome próprio.
import { avisar, dialogo, intentar, pregunta } from '../../base/avisos.js';
import { h, icono } from '../../base/elementos.js';
import { campo, opcion } from '../../base/formularios.js';
import { t } from '../../base/idioma.js';
import { api } from '../../base/servidor.js';
import { ir, repintar } from '../../marco/navegacion.js';
import { olvidarUso } from './usos.js';

/** `r`: o relatório que está na tela. `valores`: os filtros como estão agora. `mirar(cambios)` mostra sem guardar. */
export const personalizar = (r, valores, mirar) => dialogo(t('Personalizar'), (cerrar) => {
  const puestas = r.columnas.map((c) => c.k);
  // As que se veem primeiro e na sua ordem; depois as que se podem somar à tabela.
  let columnas = [...puestas.map((k) => r.todas.find((c) => c.k === k)), ...r.todas.filter((c) => !puestas.includes(c.k))].map((c) => ({ ...c, va: puestas.includes(c.k) }));
  const lista = h('div.columnas-informe'), junta = h('input', { type: 'checkbox', checked: r.junta, onchange: pintar });
  const nombre = h('input', { maxLength: 60, autocomplete: 'off', value: r.mio ? r.nombre : '' });
  const pregunta1 = r.otros_filtros.map((f) => [f.k, h('input', { type: 'checkbox', checked: r.filtros.some((x) => x.k === f.k) }), f.nombre]);

  function mover(i, salto) {
    const [c] = columnas.splice(i, 1);
    columnas.splice(i + salto, 0, c);
    pintar();
    lista.children[i + salto].querySelectorAll('button')[salto < 0 ? 0 : 1].focus();
  }
  function pintar() {
    lista.replaceChildren(...columnas.map((c, i) => h('div', { hidden: c.solo_junta && !junta.checked },
      opcion(h('input', { type: 'checkbox', checked: c.va, onchange: (ev) => { c.va = ev.target.checked; } }), c.nombre),
      h('button.quieto.sube', { 'aria-label': t('Subir {nombre}', { nombre: c.nombre }), disabled: !i, onclick: () => mover(i, -1) }, icono('sigue')),
      h('button.quieto.baja', { 'aria-label': t('Bajar {nombre}', { nombre: c.nombre }), disabled: i === columnas.length - 1, onclick: () => mover(i, 1) }, icono('sigue')))));
  }
  const vista = () => ({ columnas: columnas.filter((c) => c.va && (junta.checked || !c.solo_junta)).map((c) => c.k), junta: junta.checked });

  const ver = (ev) => intentar(ev.currentTarget, async () => {
    const { columnas: van, junta: si } = vista();
    await mirar({ ...valores, columnas: van.join(','), junta: si ? '1' : '0' });
    cerrar();
  });
  const guardar = (ev, encima) => intentar(ev.currentTarget, async () => {
    const definicion = { ...vista(), nombre: nombre.value, orden: r.orden, valores, filtros: pregunta1.filter(([, c]) => c.checked).map(([k]) => k) };
    const g = encima ? await api('PATCH', 'informes/' + r.clave, definicion) : await api('POST', 'informes', { ...definicion, de: r.clave });
    cerrar();
    avisar(t('Informe guardado.'));
    if (!encima) { ir('informes/' + g.clave); return; }
    history.replaceState(history.state, '', '#/informes/' + g.clave);
    repintar();
  });
  async function borrar() {
    if (!await pregunta(t('¿Borrar {nombre}?', { nombre: r.nombre }), t('Se borra solo el informe. Tus datos no cambian.'), t('Borrar'))) return;
    await api('DELETE', 'informes/' + r.clave);
    olvidarUso(r.clave);
    cerrar();
    ir('informes?ver=mios');
  }
  pintar();
  return [
    h('h3', null, t('Columnas')), lista,
    opcion(junta, t('Juntar las filas iguales'), t('Suma las cantidades. Quita el producto y deja la categoría para ver una fila por categoría.')),
    pregunta1.length > 0 && [h('h3', null, t('Filtros que pregunta')), h('div.pregunta-informe', null, pregunta1.map(([, c, n]) => opcion(c, n)))],
    campo(t('Nombre'), nombre, t('Se guarda como está ahora: columnas, orden y filtros. Solo lo ves tú.')),
    r.mio && h('button.quieto.peligro', { onclick: (ev) => intentar(ev.currentTarget, borrar) }, t('Borrar este informe')),
    h('div.botones', null, h('button', { onclick: ver }, t('Solo ver')),
      r.mio && h('button', { onclick: (ev) => guardar(ev, false) }, t('Guardar otro')),
      h('button.principal', { onclick: (ev) => guardar(ev, r.mio) }, t('Guardar'))),
  ];
});
