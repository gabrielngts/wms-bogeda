// Passa por todas as telas e aperta todos os botões, um por um: nenhum pode dar erro de JavaScript.
// Com `node corre.js --sin-traducir`, também acha o texto que ninguém traduziu.
const { abrir, entrar, ana, luis, ok, correr } = require('../base');
const { CODIGO, DIALOGO, producto, documentos } = require('../pasos');

const CON_LISTA = ['entrada', 'salida', 'traslado'];
const FIJAS = [
  '', ...CON_LISTA, 'conteo', 'productos', 'productos?filtro=bajo', 'productos?filtro=vence', 'productos/nuevo',
  'documentos', 'pendientes', 'no-existe', 'informes', 'informes/reponer', 'informes/ventas_producto',
  'informes/ventas_periodo', 'informes/movimientos', 'informes/diferencias', 'informes/contactos', 'mas',
  'mas/contactos', 'mas/importar', 'mas/integraciones', 'mas/bodegas', 'mas/usuarios', 'mas/empresa',
];
const APRETABLES = ['button', 'summary', 'select'].map((x) => `#contenido ${x}:visible`).join();
const MAX_POR_PANTALLA = 25; // uma lista comprida repete os mesmos botões
const MAX_POR_DIALOGO = 6;
const APURO = { timeout: 800 };
const daIgual = () => {}; // o botão pode ter sumido com o anterior: não é o que se prova aqui

async function todasLasRutas(p) {
  const { id } = await producto(p, 'pegamento');
  const unoDeCada = Object.values(Object.fromEntries((await documentos(p, '')).map((d) => [d.tipo + d.motivo, d.id])));
  const abiertos = (await documentos(p, 'filtro=pendientes')).map((d) => d.id);
  return [
    ...FIJAS,
    ...['', '/editar', '/ajustar', '/historial'].map((x) => `productos/${id}${x}`),
    ...new Set([...unoDeCada, ...abiertos].map((x) => 'documentos/' + x)),
  ];
}

/** Cada botão se aperta na tela recém-aberta: o anterior pode ter saído da conta ou deixado algo aberto. */
async function empezarDeNuevo(p, quien, ruta) {
  if (await p.locator('.puerta').count()) {
    await entrar(p, quien);
    await p.waitForSelector('main > *');
  }
  await p.evaluate((dialogo) => document.querySelectorAll(dialogo).forEach((d) => d.close()), DIALOGO);
  await p.ir(ruta);
  if (CON_LISTA.includes(ruta) && !await p.locator('.linea').count()) await p.leer(CODIGO.pegamento);
}

async function elegirTodo(p, lista) {
  const opciones = Math.min(await lista.locator('option').count(), MAX_POR_DIALOGO);
  for (let i = 0; i < opciones; i++) {
    await lista.selectOption({ index: i }, APURO).catch(daIgual);
    await p.espera(80);
  }
}
async function apretar(p, boton) {
  await boton.click(APURO).catch(daIgual);
  await p.espera(300);
  const delDialogo = p.locator(`${DIALOGO} button:visible`);
  const cuantos = Math.min(await delDialogo.count(), MAX_POR_DIALOGO);
  for (let i = 0; i < cuantos && i < await delDialogo.count(); i++) {
    await delDialogo.nth(i).click(APURO).catch(daIgual);
    await p.espera(200);
  }
}

async function apretarTodo(p, quien, ruta) {
  let cuantos = 0;
  for (; cuantos < MAX_POR_PANTALLA; cuantos++) {
    await empezarDeNuevo(p, quien, ruta);
    const apretables = p.locator(APRETABLES);
    if (cuantos >= await apretables.count()) break;
    const uno = apretables.nth(cuantos);
    const { esLista, cambiaIdioma } = await uno.evaluate((e) =>
      ({ esLista: e.tagName === 'SELECT', cambiaIdioma: /Português/.test(e.textContent) }));
    if (cambiaIdioma) continue; // trocar de idioma tiraria as marcas que --sin-traducir procura
    if (esLista) await elegirTodo(p, uno);
    else await apretar(p, uno);
  }
  return cuantos;
}

async function usarMenuYBusca(p) {
  await p.click('button.perfil');
  await p.espera(200);
  await p.keyboard.press('Escape');
  await p.keyboard.press('/');
  await p.keyboard.type('con');
  await p.espera(600);
  await p.keyboard.press('Escape');
}

async function recorrer(quien, nombre, ancho) {
  const p = await abrir(quien, { ancho, alto: 900 });
  let cuantos = 0;
  for (const ruta of await todasLasRutas(p)) {
    const antes = p.errores.length;
    cuantos += await apretarTodo(p, quien, ruta);
    if (p.errores.length > antes) ok(`${nombre}: ${ruta} sem erro de JS`, false, p.errores.slice(antes));
  }
  if (ancho >= 900) await usarMenuYBusca(p);
  ok(`${nombre}: ${cuantos} botões`, cuantos > 100, cuantos);
}

correr(() => Promise.all([recorrer(ana, 'Administradora', 1280), recorrer(luis, 'Bodega', 390)]));
