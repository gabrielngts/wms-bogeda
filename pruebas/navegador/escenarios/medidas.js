// Nada sai da tela, nada fica cortado e todo botão se acerta com o dedo, em cada largura e idioma.
const { abrir, ana, ok, correr } = require('../base');
const { CODIGO, producto, documentos } = require('../pasos');

const ANCHOS = {
  es: [320, 360, 390, 412, 768, 899, 900, 1024, 1100, 1280, 1440],
  pt: [360, 390, 768, 1024, 1280],
  en: [360, 390, 768, 1024, 1280],
};
const CON_LISTA = ['entrada', 'salida', 'traslado'];
const FIJAS = [
  '', ...CON_LISTA, 'conteo', 'productos', 'productos/nuevo', 'documentos', 'documentos?filtro=pendientes',
  'pendientes', 'informes', 'informes/reponer', 'informes/ventas_producto', 'informes/ventas_periodo',
  'informes/movimientos', 'informes/diferencias', 'informes/contactos', 'mas', 'mas/contactos', 'mas/importar',
  'mas/integraciones', 'mas/bodegas', 'mas/usuarios', 'mas/empresa', 'consultor', 'mas/etiquetas', 'mas/soporte',
];

async function todasLasRutas(p) {
  const { id } = await producto(p, 'pegamento');
  const cerrado = (await documentos(p, 'tipo=SALIDA')).find((d) => !d.pendiente);
  const abiertos = await documentos(p, 'filtro=pendientes');
  return [
    ...FIJAS,
    ...['', '/editar', '/historial', '/ajustar'].map((x) => `productos/${id}${x}`),
    ...[cerrado, ...abiertos].map((d) => 'documentos/' + d.id),
  ];
}

/** Roda dentro da página. Devolve o que está mal, em palavras. */
function medir() {
  const celular = innerWidth < 900;
  const males = new Set();
  const medidas = (e) => e.getBoundingClientRect();
  const nombre = (e) => `${e.tagName}.${e.className} «${e.textContent.trim().slice(0, 40)}»`;
  // As fichas no celular e a folha do informe rolam para o lado de propósito.
  const visibles = (selector) => [...document.querySelectorAll(selector)]
    .filter((e) => medidas(e).width && !e.closest(celular ? '.fichas, .hoja' : '.hoja'));

  if (document.documentElement.scrollWidth > innerWidth) males.add('a tela rola para o lado');
  for (const e of visibles('#contenido *, nav *, header *')) {
    if (medidas(e).right > innerWidth + 1) males.add('sai da tela: ' + nombre(e));
  }
  const borde = medidas(document.getElementById('contenido')).left;
  for (const e of visibles('#contenido *')) if (medidas(e).left < borde - 1 && !e.closest('.oculto')) males.add('fica embaixo do menu: ' + nombre(e));
  for (const e of visibles('button, a, h1, h2, h3, label, summary, th, small, b, .tabla > * > *, .cinta')) {
    const { display, overflowX } = getComputedStyle(e);
    const recorta = display !== 'inline' && overflowX !== 'visible' && !e.classList.contains('oculto');
    if (recorta && e.scrollWidth > e.clientWidth + 1) males.add('texto cortado: ' + nombre(e));
  }
  // Uma palavra partida em duas linhas, ou uma letra embaixo da outra: a coluna ficou estreita demais.
  const letras = document.createTreeWalker(document.getElementById('contenido'), NodeFilter.SHOW_TEXT);
  while (letras.nextNode()) {
    const nodo = letras.currentNode;
    if (!nodo.parentElement.checkVisibility() || nodo.parentElement.closest('.oculto') || nodo.data.includes('@')) continue;
    for (const { 0: palabra, index } of nodo.data.matchAll(/[\p{L}\d]{4,16}/gu)) {
      const trozo = document.createRange();
      trozo.setStart(nodo, index);
      trozo.setEnd(nodo, index + palabra.length);
      if (new Set([...trozo.getClientRects()].map((x) => Math.round(x.top))).size > 1) males.add('palavra partida: ' + palabra);
    }
  }
  for (const e of visibles('button:not(.fila), a.boton:not(.grande)')) {
    if (e.offsetHeight > 70 && e.innerText.length < 60) males.add('botão com linhas demais: ' + nombre(e));
  }
  const paraElDedo = 'button, a.boton, input:not([type=checkbox], [type=radio], .oculto), select';
  for (const e of celular ? document.querySelectorAll(paraElDedo) : []) {
    const { width, height } = medidas(e);
    if (width && (width < 40 || height < 44)) males.add(`pequeno para o dedo, ${width} x ${height}: ` + nombre(e));
  }
  return [...males];
}

async function probarAncho(lengua, ancho) {
  const p = await abrir(ana, { lengua, ancho, alto: 800 });
  const males = [];
  for (const ruta of await todasLasRutas(p)) {
    await p.ir(ruta);
    if (CON_LISTA.includes(ruta)) await p.leer(CODIGO.pegamento);
    const mal = await p.evaluate(medir);
    if (mal.length) males.push([ruta, ...mal.slice(0, 3)]);
    await p.foto(`${lengua}-${ancho}-${ruta.replace(/\W+/g, '_') || 'inicio'}`);
  }
  ok(`${lengua} ${ancho} px`, !males.length, males);
  await p.fin();
}

async function temaOscuro() {
  for (const ancho of [390, 1280]) {
    const p = await abrir(ana, { ancho, colorScheme: 'dark' });
    for (const ruta of ['', 'productos', 'salida', 'informes/ventas_producto']) {
      await p.ir(ruta);
      await p.foto(`oscuro-${ancho}-${ruta.replace(/\W+/g, '_') || 'inicio'}`);
    }
    const fondo = await p.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const claridad = fondo.match(/[\d.]+/g).slice(0, 3).reduce((s, x) => s + Number(x), 0) / 3;
    ok(`segue o tema escuro do aparelho em ${ancho} px`, claridad < 80, fondo);
    await p.fin();
  }
}

correr(async () => {
  // Uma chave com nome comprido: é o que mais aperta a tela de integrações.
  const p = await abrir(ana);
  await p.api('POST', 'llaves', { nombre: 'Caja del local de Providencia', permiso: 'ENVIAR', dura: '30' });
  await p.fin();
  await Promise.all(Object.entries(ANCHOS).map(async ([lengua, anchos]) => {
    for (const ancho of anchos) await probarAncho(lengua, ancho);
  }));
  await temaOscuro();
});
