// O que fica em volta de toda tela: busca, sinal, bodega, menu e rodapé.
import { h, icono } from '../base/elementos.js';
import { estado, mueve } from '../base/estado.js';
import { juntar, llano, num, ROL, varios } from '../base/formato.js';
import { elegir } from '../base/formularios.js';
import { t } from '../base/idioma.js';
import { red, sesion } from '../base/servidor.js';
import { buscador } from '../lector/buscador.js';
import { escanear, hayCamara } from '../lector/camara.js';
import { local } from '../local/almacen.js';
import { ciclo } from '../local/ciclo.js';
import { rechazados } from '../local/cola.js';
import { porSubir } from '../local/conteos.js';
import { ajustesDelAparato } from './ajustes.js';
import { latir } from './latido.js';
import { grupos } from './menu.js';
import { ir, irACrear, pintarEn, repintar } from './navegacion.js';
import { copiarDatos, pie } from './pie.js';
import { avisarCambio } from './recuerdo.js';
import { verAtajos } from './teclado.js';

// ------------------------------------------------------------ sinal e fila

// Sempre à vista. Sem nada a dizer, não aparece.
const chip = h('a.senal', { hidden: true });
export function pintarChip() {
  const n = porSubir(), malos = rechazados().length;
  chip.hidden = !red.sinSenal && !n;
  if (mueve()) chip.href = '#/pendientes'; else chip.removeAttribute('href'); // quem só consulta não tem nada por subir
  chip.classList.toggle('roja', malos > 0);
  chip.textContent = malos ? varios(malos, 'problema', 'problemas') : juntar(red.sinSenal && t('sin señal'), n > 0 && t('{n} por subir', { n: num(n) }));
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
  avisarCambio();
}
/** Muda de bodega e refaz a moldura. */
export function enBodegaDe(id) {
  usarBodega(id);
  moldura();
}

// ------------------------------------------------------------ montagem

/** O buscador que abre a ficha do que se achou. `telas`: também acha as telas do menu. */
export const buscadorDeFichas = (telas = false) => buscador({
  alElegir: (p) => ir('productos/' + p.id), crear: irACrear, texto: telas ? t('Busca un producto, un código o una pantalla') : undefined,
  otros: telas ? (q) => grupos().flatMap((g) => g.enlaces).filter(([,, nombre]) => llano(nombre).split(' ').some((x) => x.startsWith(llano(q))))
    .map(([ruta, dibujo, nombre]) => ({ dibujo, nombre, abrir: () => ir(ruta) })) : undefined,
});

const enlace = ([ruta, seccion, nombre,, tecla], corto = '') =>
  h('a', { href: '#/' + ruta, data: { seccion }, title: nombre }, icono(seccion), h('span', null, corto || nombre), tecla && h('kbd', null, tecla));

/** Os grupos do menu abrem e fecham, e o aparelho lembra. */
function grupo({ nombre, enlaces }) {
  if (!nombre) return enlaces.map((x) => enlace(x));
  const llaveGrupo = 'menu:' + nombre, caja = h('div'), boton = h('button', { onclick: () => {
    localStorage.setItem(llaveGrupo, caja.classList.contains('cerrado') ? '' : 'cerrado');
    pintar();
  } }, nombre, icono('sigue'));
  function pintar() {
    const cerrado = localStorage.getItem(llaveGrupo) === 'cerrado';
    caja.classList.toggle('cerrado', cerrado);
    boton.setAttribute('aria-expanded', String(!cerrado));
  }
  caja.append(boton, ...enlaces.map((x) => enlace(x)));
  pintar();
  return caja;
}

/** O que é da pessoa: aparência, PIN, clave e sair. */
function perfil() {
  const { usuario } = estado;
  const caja = h('div.perfil-caja', { popover: 'auto', onclick: (ev) => ev.target.closest('a, button') && caja.hidePopover() },
    h('p', null, h('b', null, usuario.nombre), h('span.suave', null, usuario.email), h('span.suave', null, ROL[usuario.rol])),
    ajustesDelAparato(),
    h('div.enlaces', null,
      h('a', { href: '#/mas?abrir=pin' }, icono('bien'), usuario.tiene_pin ? t('Cambiar PIN') : t('Crear PIN')),
      h('a', { href: '#/mas?abrir=clave' }, icono('ojo'), t('Cambiar clave')),
      h('button', { onclick: verAtajos }, icono('teclado'), t('Atajos de teclado')),
      h('button', { onclick: copiarDatos }, icono('copiar'), t('Copiar datos para el soporte')),
      h('button', { onclick: (ev) => sesion.salir(ev.currentTarget) }, icono('irse'), t('Salir'))));
  return [h('button.perfil', { popoverTargetElement: caja, title: t('Tu cuenta') }, icono('persona'), h('span', null, usuario.nombre.split(' ')[0])), caja];
}

export function moldura() {
  estado.bodega = deLaLista(localStorage.getItem(llave())) || estado.bodegas[0];
  const busca = buscadorDeFichas(true), main = h('main', { id: 'contenido' }), app = document.getElementById('app');
  // Enquanto a pessoa não escolhe, a janela estreita começa com o menu recolhido.
  const recoger = () => app.classList.toggle('corto', (localStorage.getItem('menu') || (innerWidth < 1080 ? 'corto' : 'largo')) === 'corto');
  app.replaceChildren(
    h('header.techo', null,
      h('button.quieto.recoger', { 'aria-label': t('Recoger el menú'), title: t('Recoger el menú'), onclick: () => {
        localStorage.setItem('menu', app.classList.contains('corto') ? 'largo' : 'corto');
        recoger();
      } }, icono('menu')),
      h('a.marca', { href: '#/' }, h('img', { src: 'icono.svg', alt: '', width: 26, height: 26 }), h('span', null, estado.empresa.nombre)),
      h('div.busca', null, busca, h('kbd', null, '/')),
      h('div.lados', null, chip,
        // A ajuda da tela onde a pessoa está.
        h('a.quieto', { href: '#/consultor', 'aria-label': t('Consultor'), title: t('Pregunta por tu stock o cómo se hace algo'), onclick: (ev) => {
          ev.currentTarget.href = '#/consultor?de=' + location.hash.replace(/^#\/?/, '').split('?')[0].replace(/\/(\d+|nuevo).*/, '');
        } }, icono('consultor')),
        h('div.lugar', null, estado.bodegas.length > 1
          ? elegir(estado.bodegas.map((b) => [b.id, b.nombre]), estado.bodega.id, {
            'aria-label': t('Bodega'), onchange: (ev) => { usarBodega(ev.target.value); repintar(); },
          })
          : h('span', null, estado.bodega.nombre)),
        perfil())),
    h('nav', { 'aria-label': t('Principal') },
      h('div.menu', null, grupos().map(grupo)),
      h('div.barra-baja', null,
        enlace(['', 'inicio', t('Inicio')]),
        enlace(['productos', 'productos', t('Productos')]),
        hayCamara() && h('button.escanear', { 'aria-label': t('Escanear'), onclick: () => escanear({ alLeer: (codigo) => { busca.leer(codigo); } }) }, icono('codigo')),
        mueve() && enlace(['documentos', 'documentos', t('Documentos')]),
        enlace(['mas', 'mas', t('Más')]))),
    main, pie());
  recoger();
  pintarEn(main);
}
