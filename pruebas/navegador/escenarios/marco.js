// O que fica em volta das telas: rodapé para o suporte, menu, atalhos, e o que o aparelho lembra.
const { abrir, ana, ok, correr } = require('../base');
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

async function recogerElMenu(p) {
  const corto = () => p.locator('#app.corto').count();
  await p.click('.recoger');
  await p.reload();
  await p.waitForSelector('.menu');
  ok('lembra o menu recolhido', await corto() === 1);
  await p.click('.recoger');
  ok('o menu volta a abrir', await corto() === 0);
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
  await recogerElMenu(p);
  await direccionQueNoExiste(p);
});
