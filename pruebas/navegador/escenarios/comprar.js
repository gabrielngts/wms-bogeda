// De Reponer à compra: uma lista por fornecedor, escrita em Entrada ou mandada pelo WhatsApp.
const { abrir, ana, ok, correr } = require('../base');
const { DIALOGO, producto, idBodega, documentos, mover, registrar, responder, esperarDialogo, confirmar, usarBodega, ponerParametros } = require('../pasos');

const pedir = async (p) => {
  await p.ir('informes/reponer');
  await p.click('.cabeza .acciones button:has-text("Pedir")');
  return esperarDialogo(p);
};
const mensaje = async (p, donde) => new URL(await p.locator(`${donde} a[href^="https://wa.me/"]`).first().getAttribute('href'));

/** Deixa o cemento abaixo do mínimo na Central e um produto sem fornecedor no Local. */
async function preparar(p) {
  const central = await idBodega(p, 'Central'), local = await idBodega(p, 'Local');
  const cemento = await producto(p, 'cemento'), sur = (await p.api('GET', 'contactos?tipo=proveedor')).filas[0];
  await p.api('PATCH', 'contactos/' + sur.id, { telefono: '9 1234 5678' });
  if (cemento.disponible > 5) {
    await mover(p, { tipo: 'SALIDA', motivo: 'CONSUMO', bodega: central, lineas: [{ producto: cemento.id, cantidad: cemento.disponible - 5 }] });
  }
  const clavos = await p.api('POST', 'productos', { nombre: 'Clavos 2 pulgadas', unidad: 'KG', precio: 3000, bodega: local, minimo: 2, maximo: 7.5 });
  await p.reload();
  await p.espera(900);
  return clavos;
}

async function verLosGrupos(p) {
  const texto = await pedir(p);
  ok('um grupo por fornecedor e bodega', /Distribuidora Sur Central · \d+ producto/.test(texto) && /Sin proveedor Local · 1 producto/.test(texto), texto);
  const grupos = await p.locator(`${DIALOGO} section > b`).allInnerTexts();
  ok('sem fornecedor vai no fim', grupos.at(-1) === 'Sin proveedor', grupos);
  const url = await mensaje(p, `${DIALOGO} section:has-text("Distribuidora Sur")`), dicho = url.searchParams.get('text');
  ok('o número leva o 56', url.pathname === '/56912345678', url.pathname);
  ok('a mensagem diz empresa, produto, código e quanto', /Ferretería Ana/.test(dicho) && /• Cemento 25 kg \(780000100009\): 95 unidades/.test(dicho), dicho);
  const suelto = await mensaje(p, `${DIALOGO} section:has-text("Sin proveedor")`);
  ok('sem telefone, a pessoa escolhe com quem fala', suelto.pathname === '/' && /Clavos 2 pulgadas: 7,5 kilos/.test(suelto.searchParams.get('text')), suelto.href);
  await p.foto('pedir');
}

async function crearLaCompra(p) {
  await p.click(`${DIALOGO} section:has-text("Distribuidora Sur") button:has-text("Crear compra")`);
  await p.waitForSelector('.mover.entrada .linea');
  const cemento = p.locator('.linea:has-text("Cemento")');
  ok('a quantidade chega ao máximo', await cemento.locator('.cuenta input').inputValue() === '95');
  ok('com o fornecedor escolhido', await p.locator('.contacto select').evaluate((s) => s.selectedOptions[0].text) === 'Distribuidora Sur');
  ok('o botão cheio é o de deixar por chegar', /Dejar por llegar/.test(await p.texto('.pie .principal')), await p.texto('.pie'));
  await p.foto('compra');
  await pedir(p);
  await p.click(`${DIALOGO} button:has-text("Crear compra") >> nth=0`);
  await p.espera(300);
  ok('não apaga a entrada a medias', /Primero termina la entrada/.test(await p.texto('#avisos')), await p.texto('#avisos'));
  await p.ir('entrada');
  await cemento.locator('.cuenta input').fill('100');
  await p.click('.pie .deja');
  await esperarDialogo(p);
  await confirmar(p);
  await p.waitForSelector('.hecho:not([hidden])');
  ok('fica por chegar', /Compra \d+/.test(await p.texto('.hecho')), await p.texto('.hecho'));
  ok('depois o botão cheio volta a ser registrar', await p.locator('.pie .deja.principal').count() === 0);
  await p.click('.hecho a');
  await p.waitForSelector('.recibir .linea');
  const url = await mensaje(p, '.recibo');
  ok('a compra se manda com o que ficou nela', /Cemento 25 kg \(780000100009\): 100 unidades/.test(url.searchParams.get('text')), url.href);
  await p.foto('por-llegar');
}

async function yaNoFalta(p) {
  await p.ir('informes/reponer');
  ok('o que está por chegar já não se pede', !/Cemento/.test(await p.texto('.informe')), await p.texto('.informe'));
  await pedir(p);
  await responder(p, 'Crear compra');
  await p.waitForSelector('.mover.entrada .linea');
  ok('leva à bodega do grupo', /Llega a Local/.test(await p.texto('.mover .cabeza')), await p.texto('.mover .cabeza'));
  ok('o que se pesa leva decimais', await p.locator('.linea:has-text("Clavos") .cuenta input').inputValue() === '7,5');
  await p.selectOption('.datos-doc select >> nth=0', 'SALDO_INICIAL');
  ok('sem nada que deixar pendente, o cheio é registrar', /Registrar entrada/.test(await p.texto('.pie .principal')), await p.texto('.pie'));
  await registrar(p);
  await usarBodega(p, 'Central');
}

async function sinPedidos(p) {
  for (const d of await documentos(p, 'filtro=pendientes')) await p.api('POST', `documentos/${d.id}/anular`, {});
  await ponerParametros(p, 'usa_pedidos = no');
  const central = await idBodega(p, 'Central'), candado = await producto(p, 'candado');
  await mover(p, { tipo: 'SALIDA', motivo: 'CONSUMO', bodega: central, lineas: [{ producto: candado.id, cantidad: candado.disponible }] });
  await p.reload();
  await p.espera(900);
  const texto = await pedir(p);
  ok('sem pedidos só se manda a lista', !/Crear compra/.test(texto) && /WhatsApp/.test(texto), texto);
  await p.keyboard.press('Escape');
  await p.ir('informes/reponer?columnas=producto,sku');
  ok('sem a coluna Pedir não há o que pedir', await p.locator('.cabeza button:has-text("Pedir")').count() === 0);
}

correr(async () => {
  const p = await abrir(ana);
  await preparar(p);
  await verLosGrupos(p);
  await crearLaCompra(p);
  await yaNoFalta(p);
  await sinPedidos(p);
});
