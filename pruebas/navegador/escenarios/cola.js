// A fila do que se fez sem sinal, quando o servidor não aceita: explica, deixa corrigir ou descartar, e pede o PIN.
const { randomInt } = require('node:crypto');
const { abrir, ana, luis, clave, ok, correr } = require('../base');
const {
  CODIGO, HECHO, fecha, producto, mover, idBodega, documentos, registrar, confirmar, abrirPendiente,
} = require('../pasos');

const MALO = '.pendiente.malo';
const VACIA = '.vacio:has-text("Nada pendiente")';
const LOTE = '.lote-linea input >> nth=0';
const PACIENCIA = { timeout: 20000 };

const sinRed = (p, si) => p.context().setOffline(si);

/** A fila também sobe sozinha: às vezes, quando se aperta o botão, já não há o que subir. */
async function subir(p) {
  await sinRed(p, false);
  await p.ir('pendientes');
  await p.click('button:has-text("Subir ahora")', { timeout: 2000 }).catch(() => {});
}

async function entregarLoQueOtroAnulo(p, otra) {
  const [pedido] = (await documentos(p, 'filtro=pendientes')).filter((d) => d.tipo === 'SALIDA');
  await abrirPendiente(p, 'Pedido');
  await sinRed(p, true);
  await p.espera(200);
  await p.click('.barra-lista button');
  await p.click('.pie .principal');
  await p.waitForSelector('.cinta:has-text("Ya lo entregaste")');
  const anulado = await otra.api('POST', `documentos/${pedido.id}/anular`);
  ok('outra pessoa anula o pedido', !anulado.error, anulado);
  await subir(p);
  await p.waitForSelector(MALO, PACIENCIA);
  const motivo = await p.texto(MALO);
  ok('explica por que não entrou', /anul/i.test(motivo), motivo);
  await p.foto('rechazado');
  await p.click(`${MALO} button:has-text("Descartar")`);
  await confirmar(p);
  await p.waitForSelector(VACIA);
}

/** O que já saiu da bodega não se nega: entra, e o administrador confere. */
async function sacarMasDeLoQueHay(p, admin) {
  await p.ir('salida');
  await p.leer(CODIGO.brocha);
  await sinRed(p, true);
  await p.fill('.linea .cuenta input', '900');
  await p.click('.pie .principal');
  await confirmar(p);
  await p.waitForSelector(HECHO);
  ok('fica guardado no aparelho', /Guardado en este aparato/.test(await p.texto(HECHO)), await p.texto(HECHO));
  await subir(p);
  await p.waitForSelector(VACIA, PACIENCIA);
  await admin.ir('documentos?filtro=revisar');
  await admin.click('#contenido a.fila >> nth=0');
  await admin.click('button:has-text("Ya lo revisé")');
  await admin.waitForSelector('button:has-text("Ya lo revisé")', { state: 'detached' });
  const quedan = await documentos(admin, 'filtro=revisar');
  ok('entrou por revisar, e o administrador dá baixa', !quedan.length, quedan);
}

async function trasladarLoQueYaNoHay(p, otra) {
  await p.ir('traslado');
  await sinRed(p, true);
  await p.leer(CODIGO.cloro);
  await p.fill('.linea .cuenta input', '6');
  await registrar(p);
  const cloro = await producto(otra, 'cloro');
  const sacado = await mover(otra, {
    tipo: 'SALIDA', motivo: 'CONSUMO', bodega: await idBodega(otra, 'Central'),
    lineas: [{ producto: cloro.id, cantidad: cloro.disponible - 3 }],
  });
  ok('outra pessoa tira quase tudo', !sacado.error, sacado);
  await subir(p);
  await p.waitForSelector(VACIA, PACIENCIA);
  const raros = await documentos(p, 'filtro=revisar');
  ok('o traslado entra por revisar', raros.length === 1 && raros[0].tipo === 'TRASLADO', raros);
}

/** O servidor não aceita o mesmo lote com outro vencimento, e sem sinal o aparelho não tem como saber. */
async function corregirLoRechazado(p) {
  await p.ir('entrada');
  await sinRed(p, true);
  await p.leer(CODIGO.pegamento);
  await p.fill(LOTE, 'L-118');
  await p.fill('.lote-linea input[type=date]', fecha(500));
  await registrar(p);
  await subir(p);
  await p.waitForSelector(MALO, PACIENCIA);
  const motivo = await p.texto(MALO);
  ok('explica o lote repetido', /ya existe con otro vencimiento/.test(motivo), motivo);
  await p.click(`${MALO} button:has-text("Reintentar")`);
  await p.espera(1200);
  ok('tentar de novo sem corrigir não adianta', await p.locator(MALO).count() === 1, await p.texto('#contenido'));
  await p.click(`${MALO} button:has-text("Corregir")`);
  await p.waitForSelector('.mover.entrada .linea');
  ok('corrigir devolve a lista à entrada', await p.inputValue(LOTE) === 'L-118', await p.inputValue(LOTE));
  await p.fill(LOTE, 'L-150');
  const hecho = await registrar(p);
  ok('corrigido entra', /registrada/.test(hecho), hecho);
}

/** Trabalhou sem sinal por mais tempo que o bloqueio: sem o PIN, o que fez nunca subiria. */
async function subirDespuesDelPin(p) {
  const pin = String(randomInt(1000, 10000));
  const creado = await p.api('PATCH', 'yo', { pin, clave });
  ok('PIN criado', !creado.error, creado);
  await p.espera();
  await sinRed(p, true);
  await p.ir('entrada');
  await p.leer(CODIGO.aceite);
  await registrar(p);

  let abierta = false;
  const BLOQUEADA = { error: 'La sesión está bloqueada.', codigo: 'pin', tiene_pin: true };
  await p.route('**/api/**', (ruta) => {
    if (ruta.request().url().includes('desbloquear')) abierta = true;
    return abierta ? ruta.continue() : ruta.fulfill({ status: 423, json: BLOQUEADA });
  });
  await sinRed(p, false);
  await p.waitForSelector('input.pin', PACIENCIA);
  await p.foto('pin');
  await p.keyboard.type(pin);
  await p.waitForSelector('input.pin', { state: 'detached' });
  await p.espera(2500);
  const quedan = await p.evaluate(async () => (await import('/local/almacen.js')).local.cola.length);
  ok('a fila subiu depois do PIN', quedan === 0, quedan);
}

correr(async () => {
  const p = await abrir(luis, { sw: 'allow' });
  const otra = await abrir(ana);
  await entregarLoQueOtroAnulo(p, otra);
  await sacarMasDeLoQueHay(p, otra);
  await trasladarLoQueYaNoHay(p, otra);
  await corregirLoRechazado(p);
  await subirDespuesDelPin(p);
});
