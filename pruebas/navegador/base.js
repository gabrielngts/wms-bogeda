// O que todo cenário usa: um navegador já dentro da conta, uma forma de conferir e o resultado no fim.
const fs = require('node:fs');
const path = require('node:path');
const { stripVTControlCharacters } = require('node:util');
const { chromium } = require('playwright');
const { direccionLocal } = require('./entorno');
const { espiar, faltaTraducir, quitarMarcas } = require('./traduccion');

if (!process.env.EMPRESA_DEMO) throw new Error('Rode com: node corre.js <cenário>');
const { ana, luis, clave } = JSON.parse(process.env.EMPRESA_DEMO);

const URL_APP = direccionLocal(process.env.URL_APP);
const SIN_TRADUCIR = process.env.SIN_TRADUCIR === '1';
const FOTOS = path.join(__dirname, 'fotos', path.basename(require.main.filename, '.js'));
const DESDE_PC = 900; // px: a mesma medida em que estilo.css troca o menu

// ------------------------------------------------------------ conferir

let fallas = 0;

/** `detalle` só aparece quando falha. */
function ok(nombre, bien, detalle) {
  if (!bien) fallas++;
  const porque = bien || detalle === undefined ? '' : ' -> ' + JSON.stringify(detalle);
  console.log((bien ? 'ok   ' : 'FALLA ') + nombre + porque);
}

// ------------------------------------------------------------ navegador

let navegador;
const paginas = [];

const pedirApi = async ([metodo, ruta, datos]) => {
  const { api } = await import('/base/servidor.js');
  return api(metodo, ruta, datos).catch((e) => ({ error: e.message, codigo: e.codigo, estado: e.estado }));
};

/** Também refaz a tela quando ela já está nesse endereço. */
const irA = (ruta) => {
  if (location.hash === ruta) dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = ruta;
};

async function fotografiar(p, nombre) {
  fs.mkdirSync(FOTOS, { recursive: true });
  await p.screenshot({ path: path.join(FOTOS, nombre + '.png') });
}

/** O que se faz numa tela do app, com nome curto. */
const herramientas = (p) => ({
  errores: [],
  espera: (ms = 500) => p.waitForTimeout(ms),
  async ir(ruta) {
    await p.evaluate(irA, '#/' + ruta);
    await p.waitForTimeout(100);
    await p.waitForSelector('main[aria-busy]', { state: 'detached' });
    await p.waitForTimeout(300);
  },
  /** Como o leitor de código: escreve no buscador da tela e aperta Enter. */
  async leer(codigo) {
    await p.fill('.lector [data-lector]', codigo);
    await p.press('.lector [data-lector]', 'Enter');
    await p.waitForTimeout(250);
  },
  /** O texto de tudo o que combina, numa linha só. */
  async texto(selector) {
    const textos = await p.locator(selector).allInnerTexts();
    return quitarMarcas(textos.join(' | ')).replace(/\s+/g, ' ');
  },
  /** O mesmo pedido que faz a tela, com a sessão dela. Um erro volta como { error, codigo, estado }. */
  api: (metodo, ruta, datos) => p.evaluate(pedirApi, [metodo, ruta, datos]),
  foto: (nombre) => (process.env.FOTOS === '1' ? fotografiar(p, nombre) : undefined),
  fin: () => p.context().close(),
});

function vigilarErrores(p) {
  p.on('pageerror', (e) => p.errores.push(e.message));
  p.on('console', (m) => {
    // Pedido recusado ou sem sinal também sai no console, e muitos cenários o provocam de propósito.
    const esperado = /Failed to load resource|ERR_/.test(m.text());
    if (m.type() === 'error' && !esperado) p.errores.push(m.text());
  });
}

/** Um aparelho novo, na porta do app. O que sobra em `mas` vai para o Playwright. */
async function abrirPuerta({ ancho = 390, alto, sw = 'block', lengua = SIN_TRADUCIR ? 'pt' : 'es', ...mas } = {}) {
  const tactil = ancho < DESDE_PC;
  navegador ||= chromium.launch({ channel: process.env.NAVEGADOR || 'chrome' });
  const contexto = await (await navegador).newContext({
    viewport: { width: ancho, height: alto || (tactil ? 844 : 800) },
    hasTouch: tactil,
    isMobile: tactil,
    serviceWorkers: sw,
    locale: 'es-CL',
    timezoneId: 'America/Santiago',
    ...mas,
  });
  // Como se a pessoa o tivesse escolhido neste aparelho: manda sobre o da conta.
  if (lengua) await contexto.addInitScript((l) => { if (!localStorage.idioma) Object.assign(localStorage, { idioma: l, 'idioma-nuevo': '1' }); }, lengua);
  if (SIN_TRADUCIR) await espiar(contexto);
  const p = await contexto.newPage();
  Object.assign(p, herramientas(p));
  p.setDefaultTimeout(8000);
  vigilarErrores(p);
  paginas.push(p);
  await p.goto(URL_APP);
  return p;
}

async function entrar(p, correo, suClave = clave) {
  await p.fill('input[type=email]', correo);
  await p.fill('input[type=password]', suClave);
  await p.click('button[type=submit]');
}

/** Um aparelho novo, já dentro da conta. */
async function abrir(correo, opciones) {
  const p = await abrirPuerta(opciones);
  await entrar(p, correo);
  await p.waitForSelector('#contenido .fila, #contenido .vacio');
  await p.waitForTimeout(700);
  return p;
}

// ------------------------------------------------------------ correr

async function fotosDeLaFalla() {
  for (const [i, p] of paginas.entries()) {
    if (!p.isClosed()) await fotografiar(p, `falla-${i + 1}`).catch(() => {});
  }
}

/** Roda o cenário, fecha o navegador e sai com 1 se algo falhou. */
async function correr(escenario) {
  try {
    await escenario();
    const errores = paginas.flatMap((p) => p.errores);
    ok('sem erro de JS', !errores.length, errores);
    if (SIN_TRADUCIR) ok('tudo traduzido', !faltaTraducir().length, faltaTraducir());
  } catch (e) {
    fallas++;
    console.log(`QUEBROU ${stripVTControlCharacters(e.stack)}`);
    await fotosDeLaFalla();
  }
  await (await navegador)?.close();
  process.exitCode = fallas ? 1 : 0;
}

module.exports = { URL_APP, ana, luis, clave, ok, abrir, abrirPuerta, entrar, correr };
