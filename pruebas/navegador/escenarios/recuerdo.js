// Seguir em outro aparelho: o que se abriu por último, a bodega e as cores vão com a conta.
const { abrir, ana, luis, ok, correr } = require('../base');
const { producto, documentos, usarBodega } = require('../pasos');

const vistos = (p) => p.locator('.vistos a').allInnerTexts();

async function abrirCosas(p) {
  ok('quem começa não tem histórico', !(await vistos(p)).length, await vistos(p));
  const { id } = await producto(p, 'candado');
  const [doc] = await documentos(p, 'tipo=SALIDA');
  for (const ruta of ['productos', `productos/${id}`, 'informes/reponer', `documentos/${doc.id}`, `productos/${id}`]) await p.ir(ruta);
  await p.ir('');
  const lista = await vistos(p);
  ok('do mais novo ao mais velho, sem repetir', lista.length === 3 && /Candado/.test(lista[0]) && /Reponer/.test(lista[2]), lista);
  await p.foto('inicio');
}

async function dejarASuGusto(p) {
  await usarBodega(p, 'Local');
  await p.ir('mas');
  await p.selectOption('.rejilla select >> nth=1', 'oscuro');
  await p.espera(5500); // sobe sozinho, uns segundos depois
}

async function seguirEnOtro(antes) {
  const p = await abrir(ana);
  ok('outro aparelho traz o histórico', JSON.stringify(await vistos(p)) === JSON.stringify(antes), await vistos(p));
  ok('e a bodega', await p.innerText('.lugar option:checked') === 'Local', await p.innerText('.lugar option:checked'));
  ok('e as cores', await p.evaluate(() => localStorage.tema) === 'oscuro');
  await p.click('.vistos a >> nth=0');
  await p.waitForSelector('.placa');
  ok('com um toque volta ao que estava vendo', /productos\/\d+$/.test(p.url()), p.url());
  await p.ir('mas');
  await p.selectOption('.rejilla select >> nth=1', '');
  await p.api('POST', 'salir');
}

async function cadaCuentaLoSuyo() {
  const p = await abrir(luis);
  ok('outra pessoa não vê o histórico dela', !(await vistos(p)).length, await vistos(p));
}

correr(async () => {
  const p = await abrir(ana);
  await abrirCosas(p);
  const antes = await vistos(p);
  await dejarASuGusto(p);
  await seguirEnOtro(antes);
  await cadaCuentaLoSuyo();
});
