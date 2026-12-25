// Entrada com teclado e leitor: caixa, custo, fatura repetida, lotes, código que não existe e mercadoria vencida.
const { abrir, ana, ok, correr } = require('../base');
const {
  CODIGO, CAJA_DE_12, DIALOGO, producto, registrar, responder, esperarDialogo, elegirContacto,
} = require('../pasos');

const FACTURA = '.datos-doc input >> nth=0';
const CANTIDAD = '.linea .cuenta input';

async function sumarUnidadYCaja(p) {
  const antes = await producto(p, 'silicona');
  await p.keyboard.press('F2');
  await p.waitForSelector('.mover.entrada');
  await p.espera();
  await p.leer(CODIGO.silicona);
  await p.leer(CAJA_DE_12.silicona);
  ok('unidade + caixa de 12 = 13', await p.inputValue(CANTIDAD) === '13', await p.inputValue(CANTIDAD));
  await p.fill('.linea .dinero input', '1800');
  await elegirContacto(p, 'Distribuidora Sur');
  await p.fill(FACTURA, '99001');
  await p.foto('entrada');
  await registrar(p, 'F10');
  const despues = await producto(p, 'silicona');
  ok('entrada soma', despues.disponible === antes.disponible + 13, [antes.disponible, despues.disponible]);
}

async function repetirFactura(p) {
  await p.leer(CODIGO.silicona);
  await elegirContacto(p, 'Distribuidora Sur');
  await p.fill(FACTURA, '99001');
  await p.keyboard.press('F10');
  ok('fatura repetida pergunta', /repetida/i.test(await esperarDialogo(p)));
  await responder(p, 'No, cancelar');
  await p.fill(FACTURA, '');
  await p.click('.linea .quitar');
}

async function recibirDosLotes(p) {
  await p.leer(CODIGO.pegamento);
  await p.click('.lote-linea button');
  await p.espera(200);
  ok('outro lote abre linha', await p.locator('.linea').count() === 2);
  await p.fill('.lote-linea input >> nth=0', 'LA');
  await p.fill('.lote-linea input >> nth=2', 'LB');
  ok('entrada com dois lotes', /registrada/.test(await registrar(p, 'F10')));
}

async function unirCodigoNuevo(p) {
  await p.leer('4400001');
  await responder(p, 'ya existe');
  await p.fill(`${DIALOGO} input[type=search]`, 'candado');
  await p.click(`${DIALOGO} .sugerencias li >> nth=0`);
  await p.fill(`${DIALOGO} .numero`, '6');
  await responder(p, 'Agregar código');
  await p.waitForSelector('.linea:has-text("Candado")');
  ok('código ligado soma as 6 que traz', await p.inputValue(CANTIDAD) === '6', await p.inputValue(CANTIDAD));
  await p.click('.linea .quitar');
}

/** Quem escaneia não olha a tela: segue lendo com a pergunta aberta. */
async function leerConUnaPreguntaAbierta(p) {
  await p.leer('999000111');
  await esperarDialogo(p, 'Código nuevo');
  await p.keyboard.type(CODIGO.aceite);
  await p.keyboard.press('Enter');
  await p.espera(250);
  ok('o Enter do leitor não aperta o botão', await p.locator(DIALOGO).count() === 1);
  ok('avisa que leu outro', /Leíste otro producto/.test(await p.texto(DIALOGO)), await p.texto(DIALOGO));
  await p.foto('codigo-nuevo');
  await p.keyboard.press('Escape');
  await p.espera(700);
  ok('o segundo produto entrou na lista', /Aceite/.test(await p.texto('.linea')), await p.texto('#contenido'));
  await p.click('.linea .quitar');
}

async function crearYRecibirVencido(p) {
  await p.ir('productos/nuevo?volver=entrada&codigo=7802223334445');
  await p.fill('[data-foco]', 'Yogur natural 1 L');
  await p.click('summary');
  await p.click('.opcion:has-text("vencimiento")');
  await p.click('form .principal');
  await p.waitForSelector('.mover.entrada .linea');
  const VENCE = '.lote-linea input[type=date]';
  ok('produto novo volta à entrada, com campos de lote', await p.locator(VENCE).count() === 1);
  await p.fill(VENCE, '2020-01-01');
  await p.fill('.linea .dinero input', '500');
  await p.keyboard.press('F10');
  ok('vencido pergunta', /vencid/.test(await esperarDialogo(p)));
  await responder(p, 'Registrarlo ahí');
  await p.waitForSelector('.hecho:not([hidden])');
  const yogur = await producto(p, 'yogur');
  ok('vencido vai a Dañados, não ao disponível', yogur.disponible === 0, yogur);
}

correr(async () => {
  const p = await abrir(ana, { ancho: 1280 });
  await sumarUnidadYCaja(p);
  await repetirFactura(p);
  await recibirDosLotes(p);
  await unirCodigoNuevo(p);
  await leerConUnaPreguntaAbierta(p);
  await crearYRecibirVencido(p);
});
