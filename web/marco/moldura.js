// O que fica em volta de toda tela: busca, sinal, bodega e menu.
import { h, icono } from '../base/elementos.js';
import { estado, mueve } from '../base/estado.js';
import { juntar, num, varios } from '../base/formato.js';
import { elegir } from '../base/formularios.js';
import { red } from '../base/servidor.js';
import { buscador } from '../lector/buscador.js';
import { escanear, hayCamara } from '../lector/camara.js';
import { local } from '../local/almacen.js';
import { ciclo } from '../local/ciclo.js';
import { rechazados } from '../local/cola.js';
import { porSubir } from '../local/conteos.js';
import { latir } from './latido.js';
import { ir, irACrear, pintarEn, repintar } from './navegacion.js';

// ------------------------------------------------------------ sinal e fila

// Sempre à vista. Sem nada a dizer, não aparece.
const chip = h('a.senal', { href: '#/pendientes', hidden: true });
export function pintarChip() {
  const n = porSubir(), malos = rechazados().length;
  chip.hidden = !red.sinSenal && !n;
  chip.classList.toggle('roja', malos > 0);
  chip.textContent = malos ? varios(malos, 'problema', 'problemas') : juntar(red.sinSenal && 'sin señal', n > 0 && `${num(n)} por subir`);
}
local.alCambiar = () => {
  pintarChip();
  dispatchEvent(new Event('local'));
};
red.alCambiar = () => {
  pintarChip();
  latir(); // sem sinal, tenta de novo bem mais seguido
  // Voltou o sinal: as telas que mostravam dados guardados se atualizam sozinhas.
  if (!red.sinSenal) ciclo().then(() => document.querySelector('[data-guardado]') && repintar());
};

// ------------------------------------------------------------ bodega

const llave = () => 'bodega' + estado.usuario.id;
const deLaLista = (id) => estado.bodegas.find((b) => b.id === Number(id));
function usarBodega(id) {
  localStorage.setItem(llave(), id);
  estado.bodega = deLaLista(id) || estado.bodega;
}
/** Muda de bodega e refaz a moldura. */
export function enBodegaDe(id) {
  usarBodega(id);
  moldura();
}

// ------------------------------------------------------------ montagem

/** O buscador que abre a ficha do que se achou. */
export const buscadorDeFichas = () => buscador({ alElegir: (p) => ir('productos/' + p.id), crear: irACrear });

const enlace = (ruta, seccion, texto, tecla) =>
  h('a', { href: '#/' + ruta, data: { seccion } }, icono(seccion), h('span', null, texto), tecla && h('kbd', null, tecla));

export function moldura() {
  estado.bodega = deLaLista(localStorage.getItem(llave())) || estado.bodegas[0];
  const varias = estado.bodegas.length > 1, busca = buscadorDeFichas(), main = h('main', { id: 'contenido' });
  document.getElementById('app').replaceChildren(
    h('header.techo', null,
      h('a.marca', { href: '#/' }, estado.empresa.nombre),
      h('div.busca', null, busca, h('kbd', null, '/')),
      chip,
      h('div.lugar', null, varias
        ? elegir(estado.bodegas.map((b) => [b.id, b.nombre]), estado.bodega.id, {
          'aria-label': 'Bodega', onchange: (ev) => { usarBodega(ev.target.value); repintar(); },
        })
        : h('span', null, estado.bodega.nombre))),
    h('nav', { 'aria-label': 'Principal' },
      enlace('', 'inicio', 'Inicio'),
      enlace('productos', 'productos', 'Productos'),
      hayCamara() && h('button.escanear', { 'aria-label': 'Escanear', onclick: () => escanear({ alLeer: (codigo) => { busca.leer(codigo); } }) }, icono('codigo')),
      mueve() && enlace('documentos', 'documentos', 'Documentos'),
      enlace('mas', 'mas', 'Más'),
      mueve() && h('div.rapidas', null, enlace('entrada', 'entrada', 'Entrada', 'F2'), enlace('salida', 'salida', 'Salida', 'F4'),
        varias && enlace('traslado', 'traslado', 'Traslado', 'F6'), enlace('conteo', 'conteo', 'Contar', 'F8'))),
    main);
  pintarEn(main);
}
