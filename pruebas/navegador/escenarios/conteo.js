// Contagem: com lotes, entre duas pessoas ao mesmo tempo, e o que acontece com o que se anula depois.
const { randomUUID } = require('node:crypto');
const { abrir, ana, luis, ok, correr } = require('../base');
const {
  CODIGO, DIALOGO, producto, ficha, en, mover, idBodega, confirmar, responder, esperarDialogo, usarBodega,
} = require('../pasos');

const PACIENCIA = { timeout: 20000 }; // o que o outro contou chega na volta seguinte, a cada 12 s
const POR_CONFIRMAR = '.cinta.roja button';

async function empezar(p) {
  await p.ir('conteo');
  await p.click('form.papel .principal');
  await p.waitForSelector('.conteo');
}

async function contar(p, codigo, cantidad) {
  await p.leer(codigo);
  await p.fill('.en-mano .cuenta input', String(cantidad));
  await p.click('.en-mano .principal');
  await p.espera(1000);
}

/** Diferença grande pede para contar outra vez. `cuanto` diz o que se conta, pelo texto do botão. */
async function recontar(p, cuanto) {
  await p.click('.pie .principal');
  await p.waitForSelector('.tabla-dif, .cinta.roja, .al-dia');
  for (let i = 0; i < 12 && await p.locator(POR_CONFIRMAR).count(); i++) {
    const boton = p.locator(POR_CONFIRMAR).first();
    const cantidad = cuanto(await boton.innerText());
    await boton.click();
    await p.fill(`${DIALOGO} input`, String(cantidad));
    await confirmar(p);
    await p.espera(900);
  }
}

async function contarConLotes(p) {
  await empezar(p);
  await contar(p, CODIGO.ampolleta, 40);
  await contar(p, CODIGO.pegamento, 20);
  await p.foto('contando');
  await recontar(p, (texto) => (/Pegamento/.test(texto) ? 20 : 40));
  await p.foto('diferencias');
  await p.click('.documento > .botones .principal');
  const pregunta = await esperarDialogo(p);
  ok('pergunta pelos não contados', /no se contaron/.test(pregunta), pregunta);
  await confirmar(p);
  await p.waitForSelector('.documento .datos, .documento .lista');
  await p.espera(600);
  ok('fechou e mostra o documento', /Conteo/.test(await p.texto('h1')) && /documentos\/\d+/.test(p.url()), p.url());
  const ampolleta = await producto(p, 'ampolleta');
  ok('o estoque é o contado', ampolleta.disponible === 40, ampolleta);
  const pegamento = await ficha(p, 'pegamento');
  const central = en(pegamento, 'Central');
  const enLotes = pegamento.lotes.filter((l) => l.bodega === central.bodega).reduce((s, l) => s + l.cantidad, 0);
  ok('a soma dos lotes é o contado', central.fisico === 20 && enLotes === 20, [central, pegamento.lotes]);
}

async function anularLoYaContado(p) {
  const bodega = await idBodega(p, 'Central');
  const cinta = await producto(p, 'cinta');
  const linea = (cantidad) => ({ producto: cinta.id, cantidad });
  const salida = await mover(p, { tipo: 'SALIDA', motivo: 'CONSUMO', bodega, lineas: [linea(2)] });
  const estado = async () => (await p.api('GET', 'documentos/' + salida.id)).estado;
  await p.espera(1200); // a contagem tem que ser de um instante posterior à saída

  const ahora = () => new Date().toISOString();
  const conteo = await p.api('POST', 'conteos', { uid: randomUUID(), bodega, alcance: 'TODO', fecha: ahora() });
  const { fisico } = en(await ficha(p, 'cinta'), 'Central');
  await p.api('POST', `conteos/${conteo.id}/contar`, { lineas: [{ ...linea(fisico), contado_en: ahora() }] });
  const { vistas } = await p.api('GET', `conteos/${conteo.id}/revision`);
  const cierre = await p.api('POST', `conteos/${conteo.id}/cerrar`, { no_contados: 'dejar', diferencias: vistas });
  ok('contagem fechada', !cierre.error, [conteo, cierre]);

  const pedirAnular = async () => {
    await p.click('button:has-text("Anular")');
    await confirmar(p);
    await esperarDialogo(p, 'Ya se contó después');
  };
  await p.ir('documentos/' + salida.id);
  await pedirAnular();
  await responder(p, 'No anular');
  await p.espera(400);
  ok('não anula sem confirmar', await estado() !== 'ANULADO', await estado());
  await pedirAnular();
  await confirmar(p);
  await p.espera(900);
  ok('confirmado: anula', await estado() === 'ANULADO', await estado());
}

async function chocarYSumar(p, otro) {
  await otro.context().setOffline(true);
  await contar(otro, CODIGO.cemento, 7);
  await contar(p, CODIGO.cemento, 5);
  await otro.context().setOffline(false);
  const choque = '.fila:has-text("Toca para decidir")';
  await otro.waitForSelector(choque, PACIENCIA);
  ok('choque marcado', /Cemento/.test(await otro.texto(choque)), await otro.texto(choque));
  await otro.click(choque);
  const pregunta = await esperarDialogo(otro);
  ok('oferece somar', /suman 12/.test(pregunta), pregunta);
  await confirmar(otro);
  await otro.espera(1800);
  const cemento = await otro.texto('.fila:has-text("Cemento")');
  ok('somou', /12/.test(cemento), cemento);
}

async function contarProductoNuevo(p) {
  await p.leer('5512345');
  await responder(p, 'Crear producto');
  await p.waitForSelector('form.papel [data-foco]');
  await p.espera(300);
  await p.fill('[data-foco]', 'Nuevo contado');
  await p.click('form.papel .principal');
  await p.waitForSelector('.en-mano .principal');
  await p.espera();
  const enMano = await p.texto('.en-mano');
  ok('criar volta à contagem com o novo na mão', /Nuevo contado/.test(enMano), enMano);
  await p.click('.en-mano .principal');
  await p.espera(1000);
}

async function contarEntreDos(p, otro) {
  await empezar(p);
  await contar(p, CODIGO.cinta, 9);
  await otro.ir('conteo');
  await otro.espera();
  const lista = await otro.texto('#contenido .lista');
  ok('outro entra na mesma contagem', /Cinta/.test(lista), lista);
  await chocarYSumar(p, otro);
  await contarProductoNuevo(p);
  await recontar(p, () => 9);
  ok('revisão', /Diferencias/.test(await p.texto('h1')), await p.texto('h1'));
  await p.click('.documento > .botones .principal');
  await confirmar(p);
  await p.waitForSelector('.documento .datos, .documento .lista');
  const sale = await otro.waitForSelector(':text("Terminar y revisar")', { ...PACIENCIA, state: 'detached' })
    .then(() => true, () => false);
  ok('o outro sai da contagem', sale, await otro.texto('#contenido'));
}

async function abrirElDeOtraBodega(p) {
  await p.ir('conteo?bodega=' + await idBodega(p, 'Local'));
  const bodega = await p.innerText('.lugar option:checked');
  ok('o enlace de um conteo leva à bodega dele', bodega === 'Local', bodega);
  ok('e deixa o endereço limpo', p.url().endsWith('#/conteo'), p.url());
  await usarBodega(p, 'Central');
}

async function descartarConteo(p) {
  await empezar(p);
  await p.click('.acciones button');
  await confirmar(p);
  await p.espera(900);
  ok('descartar volta ao início', p.url().endsWith('#/'), p.url());
}

correr(async () => {
  const p = await abrir(ana, { ancho: 1280 });
  const otro = await abrir(luis);
  await contarConLotes(p);
  await anularLoYaContado(p);
  await contarEntreDos(p, otro);
  await abrirElDeOtraBodega(otro);
  await descartarConteo(otro);
});
