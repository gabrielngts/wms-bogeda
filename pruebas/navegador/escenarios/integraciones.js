// Chaves, API v1 e enlace vivo: o que cada chave pode, e o que deixa de poder quando se revoga.
const { randomUUID } = require('node:crypto');
const { URL_APP, abrir, ana, luis, ok, correr } = require('../base');
const { DIALOGO, idBodega, responder } = require('../pasos');

const COPIABLE = `${DIALOGO} .copiable`;

/** Como faz outro sistema: só a chave, sem sessão nem cookie. */
async function pedir(ruta, llave, cuerpo) {
  const r = await fetch(`${URL_APP}/api/v1/${ruta}`, {
    method: cuerpo ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${llave}`, 'Content-Type': 'application/json' },
    body: cuerpo && JSON.stringify(cuerpo),
  });
  return { estado: r.status, ...await r.json() };
}

/** Sem permissão do navegador para a área de transferência, guarda aqui o que o app copia. */
const vigilarCopiado = (p) => p.evaluate(() => {
  window.copiado = '';
  const clipboard = { writeText: async (x) => { window.copiado = x; } };
  Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true });
});

async function crearLlave(p, nombre, permiso) {
  await p.click('.cabeza button:has-text("Nueva")');
  await p.fill(`${DIALOGO} input`, nombre);
  if (permiso) await p.selectOption(`${DIALOGO} select >> nth=0`, permiso);
  await responder(p, 'Crear llave');
  await p.waitForSelector(COPIABLE);
  const llave = await p.innerText(`${COPIABLE} code >> nth=0`);
  await p.foto('llave');
  await p.click(`${COPIABLE} button >> nth=0`);
  const copiado = await p.evaluate(() => window.copiado);
  ok(`copia a chave ${nombre}`, copiado === llave, copiado.length);
  await responder(p, 'Listo');
  await p.espera(700);
  return llave;
}

async function crearLlaves(p, marca) {
  await p.ir('mas/integraciones');
  const lee = await crearLlave(p, `Lee ${marca}`);
  const envia = await crearLlave(p, `Caja ${marca}`, 'ENVIAR');
  const lista = await p.texto('#contenido');
  ok(`${marca} as duas na lista`, lista.includes(`Lee ${marca}`) && lista.includes(`Caja ${marca}`), lista);
  ok(`${marca} a lista não mostra a chave`, !lista.includes(lee) && !lista.includes(envia));
  return { lee, envia };
}

async function leer(p, marca, { lee }) {
  const guia = await pedir('', lee);
  ok(`${marca} o endereço é o guia`, guia.leer?.fuentes.stock && guia.enviar?.tipos.ventas.ejemplo, guia);
  ok(`${marca} o guia diz o permiso`, guia.permiso === 'LEER', guia.permiso);
  await p.api('POST', 'productos', { nombre: `Ñandú ${marca}`, bodega: await idBodega(p, 'Central') });
  const { estado, filas } = await pedir('productos?columnas=producto,sku', lee);
  const nandu = filas?.find((x) => x.producto === `Ñandú ${marca}`);
  ok(`${marca} lê produtos, com id`, estado === 200 && nandu?.producto_id, filas);
  const envio = await pedir('ventas', lee, { uid: randomUUID(), filas: [{ codigo: 'ACE01', cantidad: 1 }] });
  ok(`${marca} chave de ler não envia`, envio.estado === 403, envio);
}

async function enviar(p, marca, { envia }) {
  const venta = { uid: randomUUID(), filas: [{ codigo: 'ACE01', cantidad: 1 }] };
  const prueba = await pedir('ventas', envia, { ...venta, probar: true });
  ok(`${marca} probar não grava`, prueba.estado === 200 && !prueba.hecho, prueba);
  const hecha = await pedir('ventas', envia, venta);
  ok(`${marca} envia`, hecha.estado === 201 && hecha.hecho, hecha);
  const { id } = hecha.documentos[0];
  const otraVez = await pedir('ventas', envia, venta);
  ok(`${marca} o mesmo uid não repete`, otraVez.repetido && otraVez.documentos[0].id === id, otraVez);
  await p.ir('documentos/' + id);
  const documento = await p.texto('#contenido');
  ok(`${marca} o documento diz de onde veio`, documento.includes(`Enviado por Caja ${marca}`), documento);
}

async function revocar(p, marca, { lee }) {
  await p.ir('mas/integraciones');
  const fila = p.locator('.fila', { hasText: `Lee ${marca}` });
  await fila.locator('button:has-text("Revocar")').click();
  await responder(p, 'Revocar');
  await p.espera(700);
  ok(`${marca} revogada na lista`, /revocada/.test(await fila.innerText()), await fila.innerText());
  const r = await pedir('productos', lee);
  ok(`${marca} revogada não entra`, r.estado === 401 && /revocó/.test(r.error), r);
}

async function enlaceVivo(p, marca) {
  await p.ir('informes/reponer');
  await p.click('.cabeza .acciones button:has-text("Exportar")');
  await responder(p, 'Enlace vivo');
  await responder(p, 'Crear enlace');
  await p.waitForSelector(COPIABLE);
  await p.foto(`enlace-${marca}`);
  const [url, formula] = await p.locator(`${COPIABLE} code`).allInnerTexts();
  const [, urlCsv] = formula.match(/^=IMPORTDATA\("(http[^"]+\.csv[^"]*)"/) || [];
  ok(`${marca} fórmula do Google Sheets`, Boolean(urlCsv), formula);
  const xlsx = await fetch(url);
  const firma = Buffer.from(await xlsx.arrayBuffer()).subarray(0, 2).toString();
  ok(`${marca} o xlsx abre sem sessão`, xlsx.status === 200 && firma === 'PK', [xlsx.status, firma]);
  const csv = Buffer.from(await (await fetch(urlCsv)).arrayBuffer()).toString();
  ok(`${marca} o csv usa vírgula e não tem BOM`, csv.split('\n')[0].includes(',') && !csv.startsWith('\ufeff'), csv);
  const r = await pedir('productos', url.match(/bdg_[\w-]+/)[0]);
  ok(`${marca} a chave do enlace não lê o resto`, r.estado === 403, r);
  await responder(p, 'Listo');
}

async function loQueVeBodega() {
  const p = await abrir(luis, { ancho: 1280 });
  await p.ir('mas/integraciones');
  ok('Bodega não vê integrações', !/Tres formas/.test(await p.texto('body')));
  await p.ir('informes/reponer');
  await p.click('.cabeza .acciones button:has-text("Exportar")');
  const formas = await p.texto(DIALOGO);
  ok('Bodega exporta, mas sem enlace vivo', /Excel/.test(formas) && !/Enlace vivo/.test(formas), formas);
  const r = await p.api('GET', 'llaves');
  ok('nem pela API da tela', r.estado === 403, r);
}

correr(async () => {
  for (const [marca, ancho] of [['pc', 1280], ['celular', 390]]) {
    const p = await abrir(ana, { ancho });
    await vigilarCopiado(p);
    const llaves = await crearLlaves(p, marca);
    await leer(p, marca, llaves);
    await enviar(p, marca, llaves);
    await revocar(p, marca, llaves);
    await enlaceVivo(p, marca);
    await p.fin();
  }
  await loQueVeBodega();
});
