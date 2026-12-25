// Pedidos e compras por chegar: preparar, entregar uma parte, receber com quebradas, mudar e anular.
const { abrir, ana, ok, correr } = require('../base');
const {
  CODIGO, CAJA_DE_12, fecha, producto, mover, idBodega, registrar, confirmar, responder, esperarDialogo,
  elegirContacto, abrirPendiente,
} = require('../pasos');

const ACEITE = '.linea:has-text("Aceite")';
const CLORO = '.recibir .linea:has-text("Cloro")';
const PEGAMENTO = '.recibir .linea:has-text("Pegamento")';

async function verLoQueHayQueHacer(p) {
  const inicio = await p.texto('#contenido');
  ok('início avisa o pedido', /1 pedido por preparar/.test(inicio), inicio);
  ok('início avisa a compra', /1 compra por llegar/.test(inicio), inicio);
  ok('início avisa o lote por vencer', /1 lote vence/.test(inicio), inicio);
  await p.foto('inicio');
  await p.ir('documentos?filtro=pendientes');
  const filas = await p.texto('#contenido .fila');
  ok('lista de pendentes com cliente', /Pedido \d+ · Restaurante El Roble/.test(filas), filas);
  ok('lista de pendentes com data', /mañana/.test(filas), filas);
  await p.foto('pendientes');
}

async function prepararConElLector(p) {
  await abrirPendiente(p, 'Pedido');
  const nombres = await p.locator('.preparar .linea .que > b').allInnerTexts();
  ok('ordem pela ubicación', nombres[0].startsWith('Aceite') && nombres[1].startsWith('Cloro'), nombres);
  await p.leer(CODIGO.aceite);
  await p.leer(CODIGO.aceite);
  ok('cada leitura soma', /2 de 10/.test(await p.texto(`${ACEITE} .avance`)));
  await p.leer(CODIGO.cinta);
  ok('produto alheio avisa', /no es de este pedido/.test(await p.texto('#avisos')), await p.texto('#avisos'));
  await p.leer(CAJA_DE_12.aceite);
  ok('caixa maior que o que falta avisa', /solo faltan 8/.test(await p.texto('#avisos')), await p.texto('#avisos'));
  await p.fill(`${ACEITE} .cuenta input`, '6');
  await p.click('.linea:has-text("Pegamento") [aria-label*="Uno más"]');
  ok('rodapé diz o que falta', /3 productos incompletos/.test(await p.texto('.pie')), await p.texto('.pie'));
  await p.foto('preparar');
  await p.reload();
  await p.waitForSelector('.preparar .linea');
  ok('rascunho sobrevive a recarregar', /6 de 10/.test(await p.texto(`${ACEITE} .avance`)));
}

async function entregarUnaParte(p) {
  await p.click('.pie .principal');
  const pregunta = await esperarDialogo(p);
  ok('pergunta o que fazer com o que falta', [4, 2, 5].every((n) => pregunta.includes(`faltan ${n}`)), pregunta);
  await p.foto('incompleto');
  await responder(p, 'Dejarlo pendiente');
  await p.waitForSelector('.documento .datos');
  await p.espera(400);
  const salida = await p.texto('#contenido');
  ok('saída fechada', /Salida \d+/.test(salida) && /pedidas 10/.test(salida), salida);
  ok('diz onde ficou o que faltou', /Lo que faltó quedó en Pedido/.test(salida), salida);
  ok('lote saiu do que vence antes', /L-118/.test(salida), salida);
  await p.foto('entregado');
  await p.click('.documento .nota a');
  await p.waitForSelector('.preparar .linea');
  ok('novo pedido com o resto', /0 de 4 unidades/.test(await p.texto(`${ACEITE} .avance`)), await p.texto('.avance'));
}

async function recibirCompra(p) {
  await abrirPendiente(p, 'Compra');
  await p.fill(`${CLORO} .numeros input >> nth=0`, '48');
  await p.fill(`${CLORO} .numeros input >> nth=1`, '3');
  await p.fill(`${PEGAMENTO} .numeros input >> nth=0`, '20');
  const reparto = await p.texto('.reparto');
  ok('resumo: o que entra', /Entran a Central 65/.test(reparto), reparto);
  ok('resumo: o quebrado e o que falta', /Dañados 3/.test(reparto) && /Faltan 2/.test(reparto), reparto);
  await p.foto('recibir');
  await p.click('.pie .principal');
  await p.espera(200);
  const errores = await p.texto('.errores');
  ok('exige o lote', /Falta el lote o el vencimiento de Pegamento/.test(errores), errores);
  await p.fill(`${PEGAMENTO} .lote-linea input >> nth=0`, 'L-130');
  await p.fill(`${PEGAMENTO} input[type=date]`, fecha(450));
  await p.click('.pie .principal');
  await esperarDialogo(p);
  await responder(p, 'Sigue por llegar');
  await p.waitForSelector('.documento .datos');
  await p.espera(400);
  const entrada = await p.texto('#contenido');
  ok('entrada fechada', /Entrada \d+/.test(entrada) && /pedidas 50/.test(entrada), entrada);
  ok('quebradas foram para Dañados', /3 a Dañados/.test(entrada), entrada);
  ok('o que falta segue por chegar', /quedó en Compra/.test(entrada), entrada);
  await p.foto('recibido');
}

async function darDeBajaLoQuebrado(p) {
  await p.ir('salida');
  await p.selectOption('.datos-doc select >> nth=0', 'MERMA');
  await p.espera(200);
  await p.selectOption('.datos-doc select >> nth=1', { label: 'Dañados' });
  await p.leer(CODIGO.cloro);
  await p.fill('.linea .cuenta input', '3');
  await p.espera(150);
  ok('merma sai de Dañados', !/solo quedan|no queda/.test(await p.texto('.linea')), await p.texto('.linea'));
  ok('merma registrada', /registrada/.test(await registrar(p)));
}

async function guardarPedidoNuevo(p) {
  await p.ir('salida');
  await p.selectOption('.datos-doc select >> nth=0', 'VENTA');
  await p.leer(CODIGO.pegamento);
  await p.click('.pie .deja');
  await p.espera(200);
  ok('pedido exige cliente', /Elige el cliente/.test(await p.texto('.errores')), await p.texto('.errores'));
  await elegirContacto(p, 'Restaurante El Roble');
  await p.keyboard.press('Escape');
  const pregunta = await esperarDialogo(p);
  ok('ao parar, diz onde fica e como seguir em outro', /solo en este aparato/.test(pregunta) && /seguir en otro/.test(pregunta), pregunta);
  await p.foto('parar');
  await responder(p, 'Guardar como pedido');
  await esperarDialogo(p, '¿Para cuándo es?');
  await p.foto('guardar-pedido');
  await confirmar(p);
  await p.waitForSelector('.hecho:not([hidden])');
  ok('pedido guardado', /Pedido \d+ guardado/.test(await p.texto('.hecho')), await p.texto('.hecho'));
}

async function seguirEnOtroAparato() {
  const p = await abrir(ana, { ancho: 1280 });
  const inicio = await p.texto('#contenido');
  ok('o pedido guardado aparece em outro aparelho', /2 pedidos por preparar/.test(inicio), inicio);
}

async function verFicha(p) {
  await p.ir('productos/' + (await producto(p, 'pegamento')).id);
  const texto = await p.texto('#contenido');
  ok('ficha diz o reservado', /reservadas/.test(texto), texto);
  ok('ficha mostra o lote que chegou', /L-130/.test(texto), texto);
  ok('ficha oferece mover', /Mover a otra bodega/.test(texto), texto);
  await p.foto('ficha');
}

async function cambiarPedido(p) {
  await abrirPendiente(p, 'Pedido');
  await p.click('.acciones button:has-text("Cambiar")');
  await confirmar(p);
  await p.waitForSelector('.mover.salida .linea');
  await p.click('.pie .deja');
  await esperarDialogo(p);
  await confirmar(p);
  await p.waitForSelector('.hecho:not([hidden])');
  ok('mudar devolve a lista à saída e guarda de novo', /Pedido \d+ guardado/.test(await p.texto('.hecho')));
}

async function anularPedido(p) {
  await p.ir('documentos?filtro=pendientes');
  const antes = await p.locator('a.fila').count();
  await abrirPendiente(p, 'Pedido');
  await p.click('.acciones .peligro');
  await confirmar(p);
  await p.waitForSelector('.cinta:has-text("Anulado")');
  await p.ir('documentos?filtro=pendientes');
  const quedan = await p.locator('a.fila').count();
  ok('anular tira dos pendentes', quedan === antes - 1, [antes, quedan]);
}

async function verAtrasados(p) {
  const bodega = await idBodega(p, 'Central');
  const aceite = await producto(p, 'aceite');
  const cliente = (await p.api('GET', 'contactos?tipo=cliente')).filas[0];
  const pedidoPara = async (dia) => (await mover(p, {
    tipo: 'SALIDA', motivo: 'VENTA', bodega, contacto: cliente.id, pendiente: true, entrega: dia,
    lineas: [{ producto: aceite.id, cantidad: 1 }],
  })).numero;
  const viejo = await pedidoPara(fecha(-5));
  const futuro = await pedidoPara(fecha(300));
  await p.ir('documentos?filtro=pendientes');
  await p.waitForSelector(`a.fila:has-text("Pedido ${futuro}")`);
  ok('o de data passada diz atrasado', /atrasado/.test(await p.texto(`a.fila:has-text("Pedido ${viejo}")`)));
  ok('o de data futura não', !/atrasado/.test(await p.texto(`a.fila:has-text("Pedido ${futuro}")`)));
}

correr(async () => {
  const p = await abrir(ana);
  await verLoQueHayQueHacer(p);
  await prepararConElLector(p);
  await entregarUnaParte(p);
  await recibirCompra(p);
  await darDeBajaLoQuebrado(p);
  await guardarPedidoNuevo(p);
  await seguirEnOtroAparato();
  await verFicha(p);
  await cambiarPedido(p);
  await anularPedido(p);
  await verAtrasados(p);
});
