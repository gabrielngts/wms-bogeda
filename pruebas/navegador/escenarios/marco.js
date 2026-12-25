// O que fica em volta das telas: rodapé para o suporte, menu, atalhos, e o que o aparelho lembra.
const { abrir, abrirPuerta, ana, ok, correr } = require('../base');
const { python } = require('../entorno');

const ENTRADA = '.menu a[data-seccion=entrada]';

async function copiarParaElSoporte(p) {
  await p.click('.sello button');
  await p.espera(200);
  const datos = await p.evaluate(() => navigator.clipboard.readText());
  const galletas = await p.context().cookies();
  ok('o bloco para o suporte não leva a sessão', !galletas.some((x) => datos.includes(x.value)));
  const [, sesion] = datos.match(/Sesión: (\w+)/);
  const encontrado = python('manage.py', 'soporte', sesion);
  ok('com o código, o suporte acha a pessoa', encontrado.includes(ana), encontrado);
}

async function recordarFiltroYBodega(p) {
  await p.ir('productos');
  await p.click('.fichas button:nth-child(2)');
  await p.espera(300);
  await p.ir('');
  await p.ir('productos');
  ok('lembra o filtro', p.url().includes('filtro=bajo'), p.url());
  const elegida = () => p.innerText('.lugar option:checked');
  await p.selectOption('.lugar select', { index: 1 });
  await p.espera(600);
  const bodega = await elegida();
  await p.reload();
  await p.waitForSelector('.lugar');
  ok('lembra a bodega', await elegida() === bodega, [bodega, await elegida()]);
}

async function cerrarUnGrupoDelMenu(p) {
  await p.click('.menu button >> nth=0');
  await p.reload();
  await p.waitForSelector('.menu');
  ok('lembra o grupo fechado', await p.locator(ENTRADA).isHidden());
  await p.keyboard.press('Escape');
  await p.keyboard.press('F2');
  await p.espera(400);
  ok('F2 funciona com o grupo fechado', p.url().endsWith('#/entrada'), p.url());
  ok('o item atual aparece mesmo com o grupo fechado', await p.locator(ENTRADA).isVisible());
  ok('só um item é o atual', await p.locator('.menu [aria-current=page]').count() === 1);
  ok('título da aba', (await p.title()).startsWith('Entrada'), await p.title());
}

/** Num notebook as F podem não chegar: cada uma tem outra tecla. E uma tecla solta não pode travar as seguintes. */
async function probarTeclas(p) {
  const abre = async (tecla, ruta) => {
    await p.keyboard.press(tecla);
    await p.espera(300);
    ok(`${tecla} abre ${ruta}`, p.url().endsWith('#/' + ruta), p.url());
  };
  await p.ir('');
  for (const [tecla, ruta] of [['Alt+1', 'entrada'], ['Alt+2', 'salida'], ['Alt+3', 'traslado'], ['Alt+4', 'conteo'], ['F4', 'salida']]) await abre(tecla, ruta);
  await p.ir('productos');
  for (const tecla of ['F9', 'F10']) {
    const seguia = await p.evaluate((key) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })), tecla);
    ok(`${tecla} sem uso não abre o menu do navegador`, !seguia);
  }
  await p.focus('.menu a >> nth=0');
  await p.keyboard.press('/');
  const foco = () => p.evaluate(() => document.activeElement.closest('.techo, main, .menu')?.className ?? '');
  ok('/ busca mesmo com um link em foco', await foco() === 'techo', await foco());
  await p.ir('salida');
  await p.focus('.menu a >> nth=0');
  await p.keyboard.type('780000100003');
  ok('o que o leitor escreve vai para o campo de leitura', await p.inputValue('main [data-lector]') === '780000100003');
  await p.keyboard.press('Enter');
  await p.espera(400);
  await p.keyboard.press('Control+Enter');
  await p.waitForSelector('.hecho:not([hidden])');
  ok('Ctrl+Enter registra', true);
}

async function recogerElMenu(p) {
  const corto = () => p.locator('#app.corto').count();
  await p.click('.recoger');
  await p.reload();
  await p.waitForSelector('.menu');
  ok('lembra o menu recolhido', await corto() === 1);
  await p.click('.recoger');
  ok('o menu volta a abrir', await corto() === 0);
}

/** Na primeira visita ainda nada está guardado no aparelho: um arquivo que não chega deixaria a tela crua. */
async function seRecuperaDeUnaMalaCarga() {
  for (const archivo of ['estilo.css', 'base/partes.js']) {
    const p = await abrirPuerta();
    let pedidos = 0;
    await p.route('**/' + archivo, (r) => (pedidos++ ? r.continue() : r.abort()));
    await p.reload();
    await p.waitForSelector('.puerta form');
    await p.espera(2000);
    const fondo = await p.evaluate(() => getComputedStyle(document.querySelector('button[type=submit]')).backgroundColor);
    ok(`sem ${archivo}, carrega de novo`, pedidos > 1 && fondo === 'rgb(0, 122, 82)', [pedidos, fondo]);
  }
}

async function direccionQueNoExiste(p) {
  await p.ir('no-hay');
  const texto = await p.texto('#contenido');
  ok('página que não existe explica', /Aquí no hay nada/.test(texto), texto);
}

correr(async () => {
  const p = await abrir(ana, { ancho: 1280, permissions: ['clipboard-read', 'clipboard-write'] });
  await copiarParaElSoporte(p);
  await recordarFiltroYBodega(p);
  await cerrarUnGrupoDelMenu(p);
  await probarTeclas(p);
  await recogerElMenu(p);
  await direccionQueNoExiste(p);
  await seRecuperaDeUnaMalaCarga();
});
