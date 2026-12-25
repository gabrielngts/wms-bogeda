// Traslado entre bodegas e ajuste com motivo: o que muda o estoque sem comprar nem vender.
const { abrir, ana, ok, correr } = require('../base');
const { CODIGO, HECHO, producto, ficha, en, mover, idBodega, registrar } = require('../pasos');

const DESTINO = '.ruta select >> nth=1';
const HAY = 'form.papel .numero >> nth=0';

async function trasladar(p) {
  await p.ir('traslado');
  await p.waitForSelector('.ruta');
  ok('destino já escolhido', await p.inputValue(DESTINO) !== '');
  await p.leer(CODIGO.aceite);
  await p.fill('.linea .cuenta input', '5');
  await p.espera(200);
  ok('diz quanto fica', /quedan \d+ en Central/.test(await p.texto('.linea')), await p.texto('.linea'));
  await p.foto('traslado');
  await p.selectOption(DESTINO, { label: 'Central' });
  await p.click('.pie .principal');
  await p.espera(200);
  ok('de uma bodega para ela mesma não vale', /dos bodegas distintas/.test(await p.texto('.errores')));
  await p.selectOption(DESTINO, { label: 'Local' });
  const hecho = await registrar(p);
  ok('traslado registrado', /Traslado 1 registrado/.test(hecho), hecho);
  await p.click(`${HECHO} a`);
  await p.waitForSelector('.documento .datos');
  ok('documento mostra a rota', /Central → Local/.test(await p.texto('#contenido')), await p.texto('#contenido'));
}

async function ajustar(p) {
  const antes = await producto(p, 'candado');
  await p.ir(`productos/${antes.id}/ajustar`);
  await p.fill(HAY, String(antes.disponible - 1));
  await p.check('input[type=radio] >> nth=0');
  await p.click('form.papel .principal');
  await p.waitForSelector('.placa');
  const despues = await producto(p, 'candado');
  ok('ajuste baixa um', despues.disponible === antes.disponible - 1, [antes.disponible, despues.disponible]);
}

async function ajustarMientrasOtroVende(p) {
  const cinta = await ficha(p, 'cinta');
  const habia = en(cinta, 'Central').fisico;
  await p.ir(`productos/${cinta.id}/ajustar`);
  await mover(p, {
    tipo: 'SALIDA', motivo: 'VENTA', bodega: await idBodega(p, 'Central'),
    lineas: [{ producto: cinta.id, cantidad: 1, precio: 990 }],
  });
  await p.fill(HAY, String(habia - 3));
  await p.check('input[type=radio] >> nth=1');
  await p.click('form.papel .principal');
  await p.espera(700);
  const [error, sistema] = [await p.texto('.error'), await p.texto('form.papel .par')];
  ok('avisa que o estoque mudou', error.length > 10 && sistema.includes(String(habia - 1)), [error, sistema]);
  await p.click('form.papel .principal');
  await p.espera(900);
  const { fisico } = en(await ficha(p, 'cinta'), 'Central');
  ok('na segunda vez ajusta', fisico === habia - 3, [habia, fisico]);
}

async function ajustarConLote(p) {
  await p.ir('productos/' + (await producto(p, 'pegamento')).id);
  await p.click('a:has-text("Ajustar:")');
  await p.waitForSelector('form.papel');
  ok('ajuste pede o lote', await p.locator('form.papel select').count() === 2);
  await p.foto('ajuste');
}

correr(async () => {
  const p = await abrir(ana);
  await trasladar(p);
  await ajustar(p);
  await ajustarMientrasOtroVende(p);
  await ajustarConLote(p);
});
