// Etiquetas com código de barras, para a impressora de rolo ou para uma folha carta com adesivos.
import { dibujarBarras } from '../../base/barras.js';
import { h, icono } from '../../base/elementos.js';
import { MEDIDA, num, pesos, varios } from '../../base/formato.js';
import { campo, elegir, opcion } from '../../base/formularios.js';
import { t } from '../../base/idioma.js';
import { cabeza, conPasos, destacar, pieConErrores } from '../../base/partes.js';
import { api } from '../../base/servidor.js';
import { buscador } from '../../lector/buscador.js';
import { cantidad } from '../../lector/cantidad.js';
import { local } from '../../local/almacen.js';
import { irACrear } from '../../marco/navegacion.js';
import { productoDelCamino } from '../comun.js';

const RECUERDO = 'etiquetas', MAXIMO = 1000, POR_HOJA = 30;
/** `barras`: milímetros para o código. O desenho de cada um está em estilo.css, com a sua folha em @page. */
const MODELOS = {
  rollo50: { nombre: t('Rollo de 50 × 25 mm'), barras: 47 },
  rollo100: { nombre: t('Rollo de 100 × 50 mm'), barras: 94 },
  carta: { nombre: t('Hoja carta con 30 etiquetas de 67 × 25 mm'), barras: 62 },
};

/** O que uma etiqueta diz. Sem código de barras, leva o SKU: o leitor também o acha. */
function etiquetaDe(id) {
  const p = local.productos.get(id);
  return p && { id, nombre: p.nombre, codigo: p.codigos.find(([, factor]) => factor === 1)?.[0] || p.sku,
    precio: p.precio > 0 ? pesos(p.precio) + (p.unidad === 'UN' ? '' : ` / ${MEDIDA[p.unidad][0]}`) : '' };
}

export async function etiquetas({ q }) {
  const puestas = new Map(), nodos = new Map(); // produto -> etiqueta com `copias`, e a sua linha
  const guardado = JSON.parse(localStorage.getItem(RECUERDO) || '{}');
  const modelo = elegir(Object.entries(MODELOS).map(([k, m]) => [k, m.nombre]), guardado.modelo in MODELOS ? guardado.modelo : 'rollo50', { onchange: pintar });
  const conPrecio = h('input', { type: 'checkbox', checked: guardado.precio ?? true, onchange: pintar });
  const lista = h('div.lista'), papel = h('div.impresion'), total = h('div.resumen');
  const btn = h('button.principal', { onclick: () => print() }, t('Imprimir'));
  const pie = pieConErrores(total, btn);

  function poner(id, copias) {
    const e = puestas.get(id) || etiquetaDe(id);
    if (!e) return undefined;
    e.copias = (e.copias || 0) + copias;
    puestas.set(id, e);
    if (nodos.has(id)) nodos.get(id).copias.poner(e.copias);
    else {
      const copias1 = cantidad(e, 'copias', { unidad: 'UN', lector: () => lector, alCambiar: pintar, 'aria-label': t('Etiquetas de {nombre}', { nombre: e.nombre }) });
      const fila = h('div.fila', null, h('span.crece', null, h('b', null, e.nombre), h('small', null, e.codigo), h('small.rojo')),
        conPasos(copias1, (d) => copias1.mover(d)),
        h('button.quieto', { 'aria-label': t('Quitar {nombre}', { nombre: e.nombre }), onclick: () => { puestas.delete(id); nodos.delete(id); fila.remove(); pintar(); } }, icono('cerrar')));
      nodos.set(id, Object.assign(fila, { copias: copias1 }));
      lista.prepend(fila);
    }
    return e;
  }
  /** Lido outra vez, soma uma cópia. */
  function agregar(p) {
    const e = poner(p.id, 1);
    pintar();
    destacar(nodos.get(p.id));
    return e && `${e.nombre}: ${num(e.copias)}`;
  }

  function dibujar(e) {
    const barras = dibujarBarras(e.codigo, MODELOS[modelo.value].barras);
    return h('div.etiqueta', null, h('b', null, e.nombre), barras || h('i'), h('span', null, e.codigo), conPrecio.checked && e.precio && h('strong', null, e.precio));
  }
  function pintar() {
    localStorage.setItem(RECUERDO, JSON.stringify({ modelo: modelo.value, precio: conPrecio.checked }));
    const van = [...puestas.values()].filter((e) => e.copias > 0), n = van.reduce((s, e) => s + e.copias, 0), cabe = n <= MAXIMO;
    pie.callar();
    if (!cabe) pie.decir(t('Se imprimen hasta {n} etiquetas de una vez.', { n: num(MAXIMO) }));
    const hechas = cabe ? van.flatMap((e) => { const una = dibujar(e); return Array.from({ length: e.copias }, () => una.cloneNode(true)); }) : [];
    for (const [id, nodo] of nodos) {
      nodo.querySelector('.rojo').textContent = dibujarBarras(puestas.get(id).codigo, MODELOS[modelo.value].barras) ? ''
        : t('El código no cabe o lleva letras que un lector no entiende. Sale sin barras.');
    }
    papel.className = 'impresion ' + modelo.value;
    papel.replaceChildren(...(modelo.value === 'carta'
      ? Array.from({ length: Math.ceil(hechas.length / POR_HOJA) }, (_, i) => h('div.pliego', null, hechas.slice(i * POR_HOJA, (i + 1) * POR_HOJA))) : hechas));
    total.replaceChildren(h('span', null, varios(n, 'etiqueta', 'etiquetas')));
    btn.disabled = !n || !cabe;
    vista.hidden = !hechas.length;
  }

  const lector = buscador({ alElegir: agregar, seguido: true, crear: (codigo) => irACrear(codigo, 'mas/etiquetas') });
  const vista = h('section.vista', { hidden: true }, h('h2', null, t('Así salen')), papel);

  // De uma entrada: tantas quantas chegaram. O que se pesa leva uma.
  if (q.get('documento')) {
    const d = await api('GET', 'documentos/' + Number(q.get('documento')));
    for (const x of d.lineas) if (x.hecha > 0) poner(x.producto, x.unidad === 'UN' ? x.hecha : puestas.has(x.producto) ? 0 : 1);
  }
  const traido = await productoDelCamino(q, 'mas/etiquetas');
  if (traido) poner(traido[0].id, 1);
  pintar();
  return h('div.mover.etiquetas', null, cabeza(t('Etiquetas'), { volver: '#/mas', dibujo: 'etiquetas' }),
    h('div.lector', null, lector),
    h('div.papel', null, campo(t('Tamaño'), modelo), opcion(conPrecio, t('Con el precio'))),
    lista, vista,
    h('p.nota', null, t('Al imprimir, elige la impresora de etiquetas, escala 100 % y sin márgenes.')), pie);
}
