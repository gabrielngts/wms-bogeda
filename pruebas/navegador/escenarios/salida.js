// Saída com teclado e leitor: quantidades, preços, motivos, lotes, lista pela metade, devolução e anulação.
const { abrir, ana, ok, correr } = require('../base');
const {
  CODIGO, DIALOGO, HECHO, producto, documentos, registrar, confirmar, responder, esperarDialogo, usarBodega,
} = require('../pasos');

const LARGO = '.datos-doc .larga input'; // boleta numa venda, «para quién» num consumo
const CANTIDAD = '.linea .cuenta input';

/** O leitor escreve onde está o cursor: se for em cima da quantidade, o app tem que separar. */
async function leerSobreLaCantidad(p) {
  await p.ir('salida');
  await p.leer(CODIGO.silicona);
  await p.focus(CANTIDAD);
  await p.keyboard.type('9' + CODIGO.cloro);
  await p.keyboard.press('Enter');
  await p.espera(300);
  ok('leitura em cima da quantidade entra como outro produto', await p.locator('.linea').count() === 2);
  const cantidad = await p.inputValue('.linea:has-text("Silicona") .cuenta input');
  ok('a quantidade digitada fica', cantidad === '9', cantidad);
  ok('total com IVA na venda', /IVA/.test(await p.texto('.pie')), await p.texto('.pie'));
  await p.foto('salida');
}

async function pedirDeMas(p) {
  const cloro = '.linea:has-text("Cloro")';
  await p.fill(`${cloro} .cuenta input`, '5000');
  await p.keyboard.press('F10');
  await p.espera(700);
  ok('sem estoque, a linha diz quanto há', /solo quedan/.test(await p.texto(cloro)), await p.texto(cloro));
  ok('sem estoque não registra', /Cloro/.test(await p.texto('.errores')), await p.texto('.pie'));
  await p.fill(`${cloro} .cuenta input`, '1');
  await registrar(p, 'F10');
}

async function anularLaUltima(p) {
  const antes = await producto(p, 'cloro');
  await p.click(`${HECHO} a`);
  await p.waitForSelector('.documento .datos');
  await p.foto('documento');
  await p.click('.cabeza .peligro, .documento button:has-text("Anular")');
  await confirmar(p);
  await p.waitForSelector('.cinta:has-text("nulad")');
  const despues = await producto(p, 'cloro');
  ok('anular devolve ao estoque', despues.disponible === antes.disponible + 1, [antes.disponible, despues.disponible]);
}

/** Os campos têm que servir para a próxima saída, sem herdar nada da anterior. */
async function registrarVariasSeguidas(p) {
  await p.ir('');
  await p.keyboard.press('F4');
  await p.waitForSelector('.mover.salida');
  await p.espera();
  for (const boleta of ['7001', '7002']) {
    await p.leer(CODIGO.cloro);
    await p.fill(LARGO, boleta);
    ok(`registra a boleta ${boleta}`, /registrada/.test(await registrar(p, 'F10')));
    ok(`campo vazio depois da ${boleta}`, await p.inputValue(LARGO) === '');
  }
  const [segunda, primera] = await documentos(p, 'tipo=SALIDA');
  const boletas = [];
  for (const { id } of [primera, segunda]) boletas.push((await p.api('GET', 'documentos/' + id)).externo);
  ok('cada saída ficou com a sua boleta', boletas.join() === '7001,7002', boletas);
}

async function sacarParaConsumo(p) {
  await p.leer(CODIGO.cloro);
  await p.selectOption('.datos-doc select', 'CONSUMO');
  await p.espera(300);
  const campos = await p.texto('.datos-doc');
  ok('consumo pergunta para quem, sem boleta', /¿Para quién/.test(campos) && !/Boleta/.test(campos), campos);
  await p.fill(LARGO, 'Taller');
  await registrar(p, 'F10');
  const [ultima] = await documentos(p, 'tipo=SALIDA');
  const consumo = await p.api('GET', 'documentos/' + ultima.id);
  ok('consumo guarda a nota', consumo.nota === 'Taller' && consumo.motivo === 'CONSUMO', consumo);
}

async function corregirYDescartar(p) {
  await p.leer(CODIGO.cloro);
  await p.leer(CODIGO.aceite);
  await p.click('.linea .quitar >> nth=0');
  ok('quitar tira a linha', await p.locator('.linea').count() === 1);
  await p.click('.linea .cuenta button >> nth=-1');
  ok('o botão soma um', await p.inputValue(CANTIDAD) === '2', await p.inputValue(CANTIDAD));
  await p.keyboard.press('Escape');
  ok('Esc pergunta antes de perder a lista', /Dejarlo para después/.test(await esperarDialogo(p)));
  await responder(p, 'Descartarlo');
  await p.espera();
  ok('descartou e voltou ao início', p.url().endsWith('#/'), p.url());
}

async function dejarParaDespues(p) {
  await p.ir('salida');
  await p.leer(CODIGO.aceite);
  await p.keyboard.press('Escape');
  await esperarDialogo(p);
  await responder(p, 'Dejarlo para después');
  await p.espera();
  const inicio = await p.texto('#contenido');
  ok('início avisa a saída sem terminar', /Dejaste una salida sin terminar/.test(inicio), inicio);
  await p.ir('salida');
  await p.keyboard.press('Escape');
  await responder(p, 'Descartarlo');
  await p.espera(300);
}

/** Só a merma escolhe de onde sai: a lista pela metade não pode ficar com a bodega de antes. */
async function cambiarDeBodegaConMerma(p) {
  const saleDe = () => p.innerText('.datos-doc select >> nth=1 >> option:checked');
  await p.ir('salida');
  await p.selectOption('.datos-doc select >> nth=0', 'MERMA');
  await p.leer(CODIGO.aceite);
  ok('merma sai da bodega em que se trabalha', await saleDe() === 'Central', await saleDe());
  await usarBodega(p, 'Local');
  ok('trocar de bodega muda de onde sai a merma', await saleDe() === 'Local', await saleDe());
  await usarBodega(p, 'Central');
  await p.click('.linea .quitar');
  await p.selectOption('.datos-doc select >> nth=0', 'VENTA');
}

async function exigirPrecio(p) {
  await p.ir('salida');
  await p.leer(CODIGO.aceite);
  await p.fill('.linea .dinero input', '');
  await p.click('.pie .principal');
  const errores = await p.texto('.errores');
  ok('preço vazio avisa', /Falta el precio de Aceite/.test(errores), errores);
  await p.fill('.linea .dinero input', '0');
  ok('preço zero é presente, e passa', /registrada/.test(await registrar(p)));
}

async function registrarConRedLenta(p) {
  const lenta = async (ruta) => {
    await new Promise((listo) => { setTimeout(listo, 1500); });
    await ruta.continue();
  };
  const espera = () => p.getAttribute('.pie .principal', 'data-espera');
  await p.route('**/api/documentos', lenta);
  await p.leer(CODIGO.aceite);
  await p.click('.pie .principal');
  await p.espera(900);
  ok('botão diz que está guardando', await espera() === 'Guardando…', await espera());
  await p.waitForSelector(HECHO);
  ok('botão volta', await espera() === null, await espera());
  await p.unroute('**/api/documentos', lenta);
}

async function elegirLote(p) {
  await p.leer(CODIGO.pegamento);
  await p.fill(CANTIDAD, '6');
  await p.espera(200);
  const solos = await p.texto('.linea .lotes');
  ok('mostra de que lotes sai', /L-118/.test(solos) && /L-125/.test(solos), solos);
  await p.selectOption('.lote-linea select', 'L-125');
  await p.espera(150);
  const elegido = await p.texto('.linea .lotes');
  ok('dá para trocar o lote', !/L-118/.test(elegido) && /L-125/.test(elegido), elegido);
  await p.click('.linea .quitar');
}

async function pedirConClienteNuevo(p) {
  await p.leer(CODIGO.ampolleta);
  await p.selectOption('.contacto select', 'nuevo');
  await p.fill(`${DIALOGO} input`, 'Don Pepe');
  await p.click(`${DIALOGO} [type=submit]`);
  await p.espera(700);
  const elegido = await p.innerText('.contacto option:checked');
  ok('cliente criado na hora fica escolhido', elegido === 'Don Pepe', elegido);
  await p.keyboard.press('F9');
  await p.click(`${DIALOGO} [type=submit]`);
  await p.waitForSelector(HECHO);
  ok('pedido guardado', /guardado/.test(await p.texto(HECHO)), await p.texto(HECHO));
  ok('o cliente volta a vazio', await p.inputValue('.contacto select') === '');
}

async function devolver(p) {
  const venta = (await documentos(p, 'tipo=SALIDA')).find((d) => d.motivo === 'VENTA' && !d.pendiente);
  await p.ir('documentos/' + venta.id);
  await p.click('button:has-text("Registrar devolución")');
  await p.click(`${DIALOGO} [type=submit]`);
  await p.espera(200);
  const error = await p.texto(`${DIALOGO} .error`);
  ok('devolução vazia avisa', /Escribe cuánto/.test(error), error);
  await p.fill(`${DIALOGO} .numero`, '1');
  await p.click(`${DIALOGO} [type=submit]`);
  await p.espera(900);
  const documento = await p.texto('.documento');
  ok('devolução registrada', /Devolución de/.test(documento), documento);
}

correr(async () => {
  const p = await abrir(ana, { ancho: 1280 });
  await leerSobreLaCantidad(p);
  await pedirDeMas(p);
  await anularLaUltima(p);
  await registrarVariasSeguidas(p);
  await sacarParaConsumo(p);
  await corregirYDescartar(p);
  await dejarParaDespues(p);
  await cambiarDeBodegaConMerma(p);
  await exigirPrecio(p);
  await registrarConRedLenta(p);
  await elegirLote(p);
  await pedirConClienteNuevo(p);
  await devolver(p);
});
