// Vender e contar em espanhol, português e inglês, com e sem sinal, e o idioma que segue a conta.
const { abrir, abrirPuerta, entrar, ana, luis, ok, correr } = require('../base');
const { CODIGO, DIALOGO, registrar } = require('../pasos');

const DICE = {
  es: {
    inicio: 'Inicio', venta: /registrada/, guardada: /Guardado en este aparato/, conteo: /Revisión|Diferencias/,
  },
  pt: {
    inicio: 'Início', venta: /registrada/, guardada: /salv[ao]|guardad[ao]/i, conteo: /Revisão|Diferenças/,
    lengua: 'Português', claveMala: /incorret/i,
  },
  en: {
    inicio: 'Home', venta: /recorded/, guardada: /saved/i, conteo: /Review|Differences/,
    lengua: 'English', claveMala: /wrong|incorrect/i,
  },
};
const lenguaDe = (p) => p.evaluate(() => document.documentElement.lang);

async function vender(p, lengua, sinSenal) {
  const donde = `${lengua} ${sinSenal ? 'sem' : 'com'} sinal`;
  await p.ir('');
  await p.context().setOffline(sinSenal);
  await p.reload();
  await p.waitForSelector('#contenido .fila', { timeout: 15000 });
  const menu = await p.texto('.barra-baja');
  ok(`${donde}: idioma certo`, (await lenguaDe(p)).startsWith(lengua) && menu.includes(DICE[lengua].inicio), menu);
  await p.ir('salida');
  await p.leer(CODIGO.cloro);
  const hecho = await registrar(p);
  ok(`${donde}: venda`, DICE[lengua][sinSenal ? 'guardada' : 'venta'].test(hecho), hecho);
  await p.foto(`${lengua}-${sinSenal ? 'sin' : 'con'}-senal`);
}

async function contar(p, lengua) {
  await p.ir('conteo');
  await p.click('form.papel .principal');
  await p.waitForSelector('.conteo');
  await p.context().setOffline(true);
  await p.leer(CODIGO.cloro);
  await p.fill('.en-mano .cuenta input', '7');
  await p.click('.en-mano .principal');
  await p.espera();
  await p.context().setOffline(false);
  await p.espera(5000); // o que se contou sem sinal sobe sozinho
  await p.click('.pie .principal');
  await p.waitForSelector('.tabla-dif, .cinta.roja, .al-dia');
  const titulo = await p.texto('h1');
  ok(`${lengua}: revisão`, DICE[lengua].conteo.test(titulo), titulo);
  await p.foto(`${lengua}-revisar`);
  while (await p.locator('.cinta.roja button').count()) {
    await p.click('.cinta.roja button >> nth=0');
    await p.fill(`${DIALOGO} input`, '7');
    await p.click(`${DIALOGO} [type=submit]`);
    await p.espera(900);
  }
  await p.click('.documento > .botones .principal');
  await p.click(`${DIALOGO} .principal`);
  await p.waitForSelector('.documento .datos, .documento .lista');
  await p.espera(600);
  ok(`${lengua}: contagem fechada`, /documentos\/\d+/.test(p.url()), p.url());
}

async function trabajarEn(lengua) {
  const p = await abrir(ana, { lengua, sw: 'allow' });
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await p.espera(1500);
  await vender(p, lengua, false);
  await vender(p, lengua, true);
  await p.context().setOffline(false);
  await p.espera(3500);
  await contar(p, lengua);
  await p.fin();
}

async function elegirEnLaPuerta() {
  const p = await abrirPuerta({ lengua: '', locale: 'fr-FR' });
  await p.waitForSelector('.lenguas');
  ok('navegador em francês cai no espanhol', await lenguaDe(p) === 'es-CL', await lenguaDe(p));
  for (const lengua of ['pt', 'en']) {
    await p.click(`.lenguas button:has-text("${DICE[lengua].lengua}")`);
    await p.espera(900);
    await p.foto(`${lengua}-puerta`);
    await entrar(p, luis, 'errada123');
    await p.espera(900);
    const puerta = await p.texto('.puerta');
    ok(`${lengua}: erro do servidor no idioma`, DICE[lengua].claveMala.test(puerta), puerta);
  }
  await entrar(p, luis);
  await p.waitForSelector('main > *');
  await p.espera(900);
}

async function seguirEnOtroAparato() {
  const p = await abrirPuerta({ lengua: '' });
  await entrar(p, luis);
  await p.waitForSelector('main > *');
  await p.espera(1800); // recarrega com o idioma da conta
  ok('outro aparelho segue o idioma da conta', await lenguaDe(p) === 'en-GB', await lenguaDe(p));
}

correr(async () => {
  for (const lengua of ['es', 'pt', 'en']) await trabajarEn(lengua);
  await elegirEnLaPuerta();
  await seguirEnOtroAparato();
});
