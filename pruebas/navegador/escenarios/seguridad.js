// O que ninguém pode fazer: ver outra empresa, mandar números absurdos, entregar duas vezes, passar do seu papel.
const { abrir, abrirPuerta, ana, luis, clave, ok, correr } = require('../base');
const { correoNuevo, producto, ficha, en, mover, idBodega, documentos, ponerParametros } = require('../pasos');

const ESPERAS = { denegado: [403], noExiste: [404], ajeno: [400, 404], malo: [400] };

const rechaza = (nombre, r, estados) => ok(nombre, estados.includes(r.estado), r);
const rechazaSinRomperse = (nombre, r) => ok(nombre, r.estado >= 400 && r.estado < 500, r);

async function crearOtraEmpresa() {
  const p = await abrirPuerta();
  const cuenta = { empresa: 'Otra', nombre: 'Eva', email: correoNuevo('eva'), clave };
  const creada = await p.api('POST', 'cuenta', cuenta);
  ok('segunda empresa criada', !creada.error, creada);
  await p.reload();
  await p.waitForSelector('#contenido > *');
  await ponerParametros(p, 'usa_pedidos = si\nusa_lotes = si');
  const bodega = (await p.api('GET', 'yo')).bodegas[0].id;
  const suyo = await p.api('POST', 'productos', { nombre: 'Ajeno', bodega, stock: 5, costo: 10 });
  return { p, bodega, producto: suyo.id };
}

async function conocerLaEmpresa(p) {
  const pendientes = await documentos(p, 'filtro=pendientes');
  const compra = pendientes.find((d) => d.tipo === 'ENTRADA').id;
  return {
    pedido: pendientes.find((d) => d.tipo === 'SALIDA').id,
    compra,
    cloro: (await p.api('GET', 'documentos/' + compra)).lineas[0].producto,
    aceite: (await producto(p, 'aceite')).id,
    central: await idBodega(p, 'Central'),
    local: await idBodega(p, 'Local'),
    cliente: (await p.api('GET', 'contactos')).filas[0].id,
  };
}

async function noTocarOtraEmpresa(p, mia, otra) {
  const entrega = { resto: 'no', lineas: [{ producto: mia.aceite, hecha: 1 }] };
  const suya = (cambios) => mover(otra.p, { lineas: [{ producto: otra.producto, cantidad: 1 }], ...cambios });
  const traslado = { tipo: 'TRASLADO', motivo: 'TRASLADO' };
  const ruta = 'documentos/' + mia.pedido;
  rechaza('outra empresa não vê o pedido', await otra.p.api('GET', ruta), ESPERAS.noExiste);
  rechaza('nem entrega', await otra.p.api('POST', ruta + '/entregar', entrega), ESPERAS.noExiste);
  rechaza('nem anula', await otra.p.api('POST', ruta + '/anular', { confirmar: true }), ESPERAS.noExiste);
  rechaza('traslado para bodega alheia',
    await suya({ ...traslado, bodega: otra.bodega, destino: mia.local }), ESPERAS.ajeno);
  rechaza('traslado de bodega alheia',
    await suya({ ...traslado, bodega: mia.central, destino: otra.bodega }), ESPERAS.ajeno);
  rechaza('pedido com cliente alheio', await suya({
    tipo: 'SALIDA', motivo: 'VENTA', bodega: otra.bodega, pendiente: true, contacto: mia.cliente,
  }), ESPERAS.ajeno);
  rechaza('receber produto alheio', await p.api('POST', `documentos/${mia.compra}/entregar`,
    { resto: 'no', lineas: [{ producto: otra.producto, hecha: 3 }] }), ESPERAS.ajeno);
}

async function numerosAbsurdos(p, mia) {
  const entregar = (id, lineas, resto = 'no') => p.api('POST', `documentos/${id}/entregar`, { resto, lineas });
  const absurdos = {
    negativa: -5, NaN: 'NaN', infinita: 'Infinity', enorme: 1e30, objeto: { a: 1 }, lista: [1], booleana: true,
    'com fração de unidade': 0.5,
  };
  for (const [nombre, hecha] of Object.entries(absurdos)) {
    rechaza(`entrega ${nombre}`, await entregar(mia.pedido, [{ producto: mia.aceite, hecha }]), ESPERAS.malo);
  }
  rechazaSinRomperse('entrega acima do pedido', await entregar(mia.pedido, [{ producto: mia.aceite, hecha: 9999 }]));
  rechazaSinRomperse('mais quebradas do que chegaram',
    await entregar(mia.compra, [{ producto: mia.cloro, hecha: 2, danada: 5 }]));
  rechaza('corpo torto', await entregar(mia.pedido, 'x', 'xx'), ESPERAS.malo);
  rechazaSinRomperse('lista no lugar do corpo', await p.api('POST', `documentos/${mia.compra}/entregar`, []));
}

/** Dez aparelhos entregam o mesmo pedido no mesmo instante, com quantidades diferentes. */
async function entregarDiezVeces(p, mia) {
  const enCentral = async () => en(await ficha(p, 'aceite'), 'Central').fisico;
  const deAceite = (r) => r.lineas.find((x) => x.producto === mia.aceite).hecha;
  const antes = await enCentral();
  const respuestas = await Promise.all(Array.from({ length: 10 }, (_, i) =>
    p.api('POST', `documentos/${mia.pedido}/entregar`,
      { resto: 'no', lineas: [{ producto: mia.aceite, hecha: (i % 2) + 1 }] })));
  const entregadas = new Set(respuestas.filter((r) => !r.error).map(deAceite));
  const salieron = antes - await enCentral();
  const unaSola = entregadas.size === 1 && entregadas.has(salieron);
  ok('dez entregas juntas: só uma vale', unaSola, [[...entregadas], salieron]);
  ok('as outras são recusadas', respuestas.some((r) => r.error), respuestas.map((r) => r.codigo || r.estado));
}

async function bodegaNoVeCostos(mia) {
  const p = await abrir(luis);
  const { id } = await producto(p, 'pegamento');
  await p.ir('productos/' + id);
  const pantalla = await p.texto('#contenido');
  ok('Bodega: ficha sem custo', !/Costo|Margen|Vale en total/.test(pantalla), pantalla);
  const conCosto = /"(costo|margen|valor|neto_compra)":\s*"?\d*[1-9]/;
  for (const ruta of ['productos/' + id, 'documentos/' + mia.compra, 'sync?desde=0']) {
    const r = await p.api('GET', ruta);
    const filtrado = JSON.stringify(r).match(conCosto);
    ok(`Bodega: custo fora de ${ruta.replace(/\d+/, 'N')}`, !r.error && !filtrado, r.error || filtrado);
  }
  const { productos } = await p.api('GET', 'sync?desde=0');
  ok('a sincronização traz os produtos', productos.length === 11, productos.length);
}

async function consultaSoloMira(p, mia) {
  const correo = correoNuevo('mira');
  await p.api('POST', 'usuarios', { nombre: 'Mira', email: correo, clave, rol: 'CONSULTA' });
  const mira = await abrirPuerta();
  const entro = await mira.api('POST', 'entrar', { email: correo, clave });
  ok('Consulta entra', !entro.error, entro);
  const linea = { producto: mia.aceite, cantidad: 1 };
  const intentos = {
    'entregar um pedido': [`documentos/${mia.compra}/entregar`, { resto: 'no', lineas: [] }],
    'anular um pedido': [`documentos/${mia.compra}/anular`, {}],
    'criar um produto': ['productos', { nombre: 'x', bodega: mia.central, stock: 5 }],
  };
  for (const [que, [ruta, datos]] of Object.entries(intentos)) {
    rechaza(`Consulta não pode ${que}`, await mira.api('POST', ruta, datos), ESPERAS.denegado);
  }
  const traslado = { tipo: 'TRASLADO', motivo: 'TRASLADO', bodega: mia.central, destino: mia.local, lineas: [linea] };
  rechaza('Consulta não pode mover estoque', await mover(mira, traslado), ESPERAS.denegado);
}

async function pedirSinToken(p, mia) {
  const estado = await p.evaluate(async (id) => {
    const r = await fetch(`/api/documentos/${id}/anular`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
    });
    return r.status;
  }, mia.compra);
  ok('sem token CSRF recusa', estado === 403, estado);
}

async function escribirHtml(p, mia) {
  const html = '<img src=x onerror=window.pwn=1>';
  const { id } = await p.api('POST', 'productos', {
    nombre: html, bodega: mia.central, controla_lote: true, ubicacion: '<b>A</b>-01',
  });
  await mover(p, {
    tipo: 'ENTRADA', motivo: 'COMPRA', bodega: mia.central, nota: html, externo: html,
    lineas: [{ producto: id, cantidad: 2, lote: html, vencimiento: '2030-01-01', costo: 5 }],
  });
  for (const ruta of ['', 'productos', `productos/${id}`, 'documentos', 'conteo', `salida?agregar=${id}`]) {
    await p.ir(ruta);
    const entro = await p.evaluate(() => window.pwn || document.querySelectorAll('#contenido img[src=x]').length);
    ok(`HTML escrito por alguém não executa: ${ruta.replace(/\d+/, 'N') || 'inicio'}`, !entro, entro);
  }
}

correr(async () => {
  const p = await abrir(ana);
  const mia = await conocerLaEmpresa(p);
  await noTocarOtraEmpresa(p, mia, await crearOtraEmpresa());
  await numerosAbsurdos(p, mia);
  await entregarDiezVeces(p, mia);
  await bodegaNoVeCostos(mia);
  await consultaSoloMira(p, mia);
  await pedirSinToken(p, mia);
  await escribirHtml(p, mia);
});
