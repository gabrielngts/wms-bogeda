// Conta: contatos, nome da empresa, trocar a clave, duas pessoas no mesmo aparelho, sair e criar conta.
const { randomBytes } = require('node:crypto');
const { abrir, abrirPuerta, entrar, ana, luis, clave, ok, correr } = require('../base');
const { DIALOGO, correoNuevo } = require('../pasos');

const ENVIAR = `${DIALOGO} [type=submit]`;
const ERROR = `${DIALOGO} .error`;
const otraClave = () => randomBytes(12).toString('base64url');

async function crearContacto(p) {
  await p.ir('mas/contactos');
  await p.click('.acciones button');
  await p.click(ENVIAR);
  await p.espera();
  ok('contato sem nome avisa', /nombre/i.test(await p.texto(ERROR)), await p.texto(DIALOGO));
  await p.fill(`${DIALOGO} input >> nth=0`, 'Cliente Prueba');
  await p.check(`${DIALOGO} input[type=checkbox] >> nth=1`);
  await p.click(ENVIAR);
  await p.espera(1200);
  ok('contato criado', /Cliente Prueba/.test(await p.texto('#contenido')), await p.texto('#contenido'));
}

async function cambiarNombreDeEmpresa(p) {
  await p.ir('mas/empresa');
  await p.click('h2 button >> nth=0');
  await p.fill(`${DIALOGO} input >> nth=0`, 'Ferretería Nueva');
  await p.click(ENVIAR);
  await p.espera(1200);
  ok('o nome da empresa muda em cima', /Ferretería Nueva/.test(await p.texto('.marca')), await p.texto('.marca'));
}

async function cambiarClaveSinSaberla(p) {
  await p.ir('mas');
  await p.click('.fila:has-text("clave")');
  await p.fill(`${DIALOGO} input >> nth=0`, 'errada');
  await p.fill(`${DIALOGO} input >> nth=1`, otraClave());
  await p.click(ENVIAR);
  await p.espera(900);
  ok('clave atual errada avisa', (await p.texto(ERROR)).length > 5, await p.texto(DIALOGO));
  await p.click(`${DIALOGO} header button`);
}

/** Duas abas dividem a sessão: a que ficou aberta não pode seguir em nome de quem saiu. */
async function entrarOtroEnOtraPestana(p) {
  const pestana = await p.context().newPage();
  await pestana.goto(p.url().split('#')[0]);
  await pestana.waitForSelector('#contenido .fila');
  await pestana.evaluate(async () => (await import('/base/servidor.js')).api('POST', 'salir'));
  await pestana.reload();
  await entrar(pestana, luis);
  await pestana.waitForSelector('#contenido .fila');
  await p.bringToFront();
  await p.ir('productos').catch(() => {}); // recarrega no meio do caminho
  await p.espera(2500);
  const quien = await p.evaluate(async () => (await import('/base/estado.js')).estado.usuario?.nombre);
  ok('a primeira aba passa a ser de quem entrou', quien === 'Luis', quien);
  await pestana.close();
}

async function salir(p) {
  await p.ir('mas');
  await p.click('button.fila:has-text("Salir")');
  await p.waitForSelector('input[type=email]');
  await entrar(p, ana, 'mala-mala');
  await p.espera(900);
  ok('sair leva à porta, e clave errada avisa', (await p.texto('.error')).length > 5, await p.texto('body'));
}

async function crearCuenta() {
  const p = await abrirPuerta();
  await p.click('button:has-text("Crear una cuenta")');
  const campos = p.locator('.tarjeta input');
  const datos = ['Negocio X', 'Eva', correoNuevo('eva'), clave];
  for (const [i, dato] of datos.entries()) await campos.nth(i).fill(dato);
  await p.click('[type=submit]');
  await p.waitForSelector('#contenido > *');
  await p.espera();
  const inicio = await p.texto('#contenido');
  ok('conta nova começa pelo primeiro produto', /Empieza por tu primer producto/.test(inicio), inicio);
}

correr(async () => {
  const p = await abrir(ana);
  await crearContacto(p);
  await cambiarNombreDeEmpresa(p);
  await cambiarClaveSinSaberla(p);
  await entrarOtroEnOtraPestana(p);
  await salir(p);
  await crearCuenta();
});
