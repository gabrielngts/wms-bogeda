// O consultor: perguntar, escolher entre parecidos, seguir a conversa, e abrir o que ele indica.
const { abrir, ana, luis, ok, correr } = require('../base');
const { producto } = require('../pasos');

const preguntar = async (p, texto) => {
  const antes = await p.locator('.turno').count();
  await p.fill('.consultor form input', texto);
  await p.press('.consultor form input', 'Enter');
  await p.waitForFunction((n) => document.querySelectorAll('.turno').length > n, antes);
  return p.texto('.turno:last-child .respuesta');
};

async function conversa(p) {
  await p.ir('consultor');
  ok('começa com o que se pode perguntar', await p.locator('.opciones button').count() >= 5, await p.texto('.charla'));
  const aceite = await producto(p, 'aceite');
  let r = await preguntar(p, 'cuánto queda de aceite');
  ok('diz quanto resta, igual à ficha', r.includes(aceite.nombre) && r.includes(String(aceite.disponible)), [r, aceite.disponible]);
  r = await preguntar(p, 'y dónde está');
  ok('segue no mesmo produto', r.includes(aceite.nombre), r);
  r = await preguntar(p, 'cuánto queda de lavadora');
  ok('o que não existe, não inventa', /No encontré/.test(r) && !/hay \d/.test(r), r);
  r = await preguntar(p, 'cuánto vendí ayer');
  ok('responde com o informe', /^Ayer:/.test(r) && /Ver el informe/.test(r), r);
  ok('a pergunta fica à vista e o campo limpo', await p.inputValue('.consultor form input') === '' && /ayer/.test(await p.texto('.turno:last-child .pregunta')));
  await p.foto('conversa');
  await p.click('.turno:last-child .botones a');
  await p.waitForSelector('.informe');
  ok('o enlace leva ao informe com o período', /periodo=/.test(p.url()), p.url());
  await p.goBack();
  await p.waitForSelector('.turno');
  ok('ao voltar, a conversa continua', await p.locator('.turno').count() === 4);
}

async function pasoAPaso(p) {
  await p.ir('salida');
  await p.click('.techo a[aria-label="Consultor"]');
  await p.waitForSelector('.consultor');
  ok('abre com a ajuda da tela de onde se vem', /Registrar una venta/.test(await p.texto('.charla')), await p.texto('.charla'));
  await p.click('.opciones button:has-text("Registrar una venta")');
  await p.waitForSelector('.pasos ol');
  ok('mostra os passos numerados, sem marcas de texto', await p.locator('.pasos ol li').count() >= 3 && !/\*\*|`/.test(await p.texto('.pasos')), await p.texto('.pasos'));
  await p.foto('pasos');
}

async function parecidos(p) {
  for (const nombre of ['Broca para madera', 'Broca para concreto']) await p.api('POST', 'productos', { nombre, precio: 1990 });
  await p.ir('consultor');
  const r = await preguntar(p, 'cuánto cuesta la broca');
  ok('se há vários, pergunta qual', /¿Cuál de estos 2\?/.test(r), r);
  await p.click('.turno:last-child .opciones button:has-text("concreto")');
  await p.waitForFunction(() => /se vende a/.test(document.querySelector('.turno:last-child .respuesta')?.textContent));
  ok('responde do que se escolheu', /concreto se vende a \$1\.990/.test(await p.texto('.turno:last-child')), await p.texto('.turno:last-child'));
}

async function raros(p) {
  const r = await preguntar(p, '<img src=x onerror=alert(1)> "\' %s');
  ok('o que se escreve é só texto', await p.locator('.charla img').count() === 0, r);
  await p.context().setOffline(true);
  await p.fill('.consultor form input', 'cuánto queda de aceite');
  await p.press('.consultor form input', 'Enter');
  await p.waitForSelector('#avisos >> text=/conexión/');
  ok('sem sinal, diz e não apaga o que se escreveu', await p.inputValue('.consultor form input') === 'cuánto queda de aceite');
  await p.context().setOffline(false);
}

correr(async () => {
  const p = await abrir(ana, { ancho: 1280 });
  await conversa(p);
  await pasoAPaso(p);
  await parecidos(p);
  await raros(p);
  const m = await abrir(luis);
  await m.click('.techo a[aria-label="Consultor"]');
  await m.waitForSelector('.consultor');
  const r = await preguntar(m, 'cuánto vendí ayer');
  ok('cada um vê o seu', /Tu usuario no ve eso/.test(r), r);
  await preguntar(m, 'cuánto queda de aceite');
  await m.foto('celular');
});
