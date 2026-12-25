// Trabalhar sem sinal: o aparelho calcula o estoque, guarda tudo e, quando a rede volta, bate com o servidor.
const { abrir, luis, ok, correr } = require('../base');
const {
  CODIGO, fecha, documentos, registrar, confirmar, responder, elegirContacto, abrirPendiente,
} = require('../pasos');

const sinRed = (p, si) => p.context().setOffline(si);

/** O que este aparelho acha que há: { Central: { fisico, reservado, por_llegar }, Local: … } */
const stockDeAqui = (p, nombre) => p.evaluate(async (n) => {
  const { local } = await import('/local/almacen.js');
  const { fichaDeAqui } = await import('/local/catalogo.js');
  const { id } = [...local.productos.values()].find((x) => x.nombre.startsWith(n));
  const { stock } = fichaDeAqui(id);
  return Object.fromEntries(stock.map(({ nombre: bodega, fisico, reservado, por_llegar }) =>
    [bodega, { fisico, reservado, por_llegar }]));
}, nombre);

async function abrirInstalado() {
  const p = await abrir(luis, { sw: 'allow' });
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await p.espera(1500);
  await p.reload();
  await p.waitForSelector('#contenido .fila');
  await p.espera(800);
  return p;
}

async function abrirSinSenal(p) {
  await sinRed(p, true);
  await p.reload();
  await p.waitForSelector('#contenido .fila', { timeout: 15000 });
  const inicio = await p.texto('#contenido');
  ok('abre com o pedido por preparar', /1 pedido por preparar/.test(inicio), inicio);
  ok('abre com a compra por chegar', /1 compra por llegar/.test(inicio), inicio);
  await p.foto('inicio');
  await p.ir('documentos?filtro=pendientes');
  const lista = await p.texto('#contenido');
  ok('lista de pendentes', /Pedido \d+/.test(lista) && /Compra \d+/.test(lista), lista);
}

async function entregarPedido(p, antes) {
  await abrirPendiente(p, 'Pedido');
  ok('sem sinal não oferece anular', await p.locator('.acciones').count() === 0);
  await p.click('.barra-lista button');
  await p.fill('.linea:has-text("Aceite") .cuenta input', '6');
  await p.click('.pie .principal');
  await responder(p, 'Dejarlo pendiente');
  await p.waitForSelector('.cinta:has-text("Ya lo entregaste")');
  const { Central: aceite } = await stockDeAqui(p, 'Aceite');
  const { Central: pegamento } = await stockDeAqui(p, 'Pegamento');
  const deAceite = antes.aceite.Central;
  ok('aceite: saem 6 e se soltam 6 reservadas',
    aceite.fisico === deAceite.fisico - 6 && aceite.reservado === deAceite.reservado - 6, [deAceite, aceite]);
  ok('pegamento: saem as 6 e nada fica reservado',
    pegamento.fisico === antes.pegamento.Central.fisico - 6 && pegamento.reservado === 0, [antes.pegamento, pegamento]);
  await p.ir('documentos?filtro=pendientes');
  const lista = await p.texto('#contenido');
  ok('o entregue some da lista', !/Pedido \d+/.test(lista) && /Compra \d+/.test(lista), lista);
}

async function recibirCompra(p, antes) {
  await abrirPendiente(p, 'Compra');
  await p.click('.barra-lista button');
  await p.fill('.recibir .linea:has-text("Cloro") .numeros input >> nth=1', '3');
  await p.fill('.recibir .linea:has-text("Pegamento") .lote-linea input >> nth=0', 'L-130');
  await p.click('.pie .principal');
  await p.waitForSelector('.cinta:has-text("Ya la recibiste")');
  const cloro = await stockDeAqui(p, 'Cloro');
  const { Central, Dañados } = antes.cloro;
  const cambio = [antes.cloro, cloro];
  ok('cloro: entram 47 boas, menos as 2 do pedido', cloro.Central.fisico === Central.fisico - 2 + 47, cambio);
  ok('cloro: as 3 quebradas vão para Dañados', cloro.Dañados.fisico === Dañados.fisico + 3, cambio);
  ok('cloro: nada mais por chegar', cloro.Central.por_llegar === 0, cambio);
}

async function trasladar(p) {
  await p.ir('traslado');
  await p.leer(CODIGO.aceite);
  await p.fill('.linea .cuenta input', '5');
  const hecho = await registrar(p);
  ok('traslado fica na fila', /Guardado en este aparato/.test(hecho), hecho);
}

async function entrarConLote(p) {
  await p.ir('entrada');
  await p.leer(CODIGO.pegamento);
  await p.fill('.linea .cuenta input', '8');
  await p.fill('.lote-linea input >> nth=0', 'L-140');
  await p.fill('.lote-linea input[type=date]', fecha(400));
  await registrar(p);
}

async function guardarPedido(p, antes) {
  await p.ir('salida');
  await p.leer(CODIGO.aceite);
  await p.fill('.linea .cuenta input', '7');
  await elegirContacto(p, 'Restaurante El Roble');
  await p.click('.pie .deja');
  await confirmar(p);
  await p.waitForSelector('.hecho:not([hidden])');
  const aceite = await stockDeAqui(p, 'Aceite');
  const { Central, Local } = antes.aceite;
  ok('aceite: 6 do pedido e 5 do traslado saíram', aceite.Central.fisico === Central.fisico - 11, [Central, aceite]);
  ok('aceite: as 5 chegaram ao Local', aceite.Local.fisico === Local.fisico + 5, [Local, aceite]);
  ok('aceite: o pedido novo reserva 7', aceite.Central.reservado === Central.reservado - 6 + 7, [Central, aceite]);
}

async function subirTodo(p) {
  const losDos = async () => JSON.stringify([await stockDeAqui(p, 'Aceite'), await stockDeAqui(p, 'Cloro')]);
  await p.ir('pendientes');
  ok('cinco na fila', await p.locator('.papel.pendiente').count() === 5, await p.texto('#contenido'));
  await p.foto('por-subir');
  const deAqui = await losDos();
  await sinRed(p, false);
  await p.click('button:has-text("Subir ahora")');
  await p.waitForSelector('.vacio:has-text("Nada pendiente")', { timeout: 20000 });
  await p.espera();
  const delServidor = await losDos();
  ok('o servidor chega ao mesmo estoque', deAqui === delServidor, [deAqui, delServidor]);
  const abiertos = await documentos(p, 'filtro=pendientes');
  ok('ficam o resto do pedido e o pedido novo', abiertos.length === 2, abiertos);
  const raros = await documentos(p, 'filtro=revisar');
  ok('nada por revisar', !raros.length, raros);
}

/** Um aparelho que não abre desde a versão anterior guarda os dados sem `formato`. */
async function abrirConDatosViejos(p) {
  await p.evaluate(async () => {
    const { estado } = await import('/base/estado.js');
    const abrirBase = indexedDB.open('bodega-' + estado.usuario.id, 1);
    await new Promise((listo) => { abrirBase.onsuccess = listo; });
    const cambio = abrirBase.result.transaction(['datos'], 'readwrite');
    const datos = cambio.objectStore('datos');
    const leido = datos.get('todo');
    leido.onsuccess = () => {
      const viejo = leido.result;
      delete viejo.formato;
      delete viejo.abiertos;
      datos.put(viejo, 'todo');
    };
    await new Promise((listo) => { cambio.oncomplete = listo; });
    abrirBase.result.close();
  });
  await p.reload();
  await p.waitForSelector('#contenido .fila');
  await p.espera(1200);
  const hay = await p.evaluate(async () => {
    const { local } = await import('/local/almacen.js');
    return { listo: local.listo, productos: local.productos.size, formato: local.formato };
  });
  ok('dados de formato antigo: baixa tudo de novo', hay.listo && hay.productos === 11 && hay.formato === 2, hay);
}

/** Sinal fraco é pior que nenhum: abre com o que está no aparelho, sem esperar a resposta. */
async function abrirConSenalDebil(p) {
  await p.route('**/api/yo', async (ruta) => {
    await new Promise((listo) => { setTimeout(listo, 6000); });
    await ruta.continue().catch(() => {});
  });
  const inicio = Date.now();
  await p.reload();
  await p.waitForSelector('#contenido .fila');
  const tardo = Date.now() - inicio;
  ok('sinal fraco: abre antes da resposta', tardo < 5000, tardo);
  await p.unrouteAll({ behavior: 'ignoreErrors' });
}

correr(async () => {
  const p = await abrirInstalado();
  const antes = {
    aceite: await stockDeAqui(p, 'Aceite'),
    cloro: await stockDeAqui(p, 'Cloro'),
    pegamento: await stockDeAqui(p, 'Pegamento'),
  };
  await abrirSinSenal(p);
  await entregarPedido(p, antes);
  await recibirCompra(p, antes);
  await trasladar(p);
  await entrarConLote(p);
  await guardarPedido(p, antes);
  await subirTodo(p);
  await p.ir('');
  await abrirConDatosViejos(p);
  await abrirConSenalDebil(p);
});
