// Roda um cenário, vários ou todos contra o servidor deste PC. Mostra só o que falhou e um resumo.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const { parseArgs } = require('node:util');
const { encenderCopia } = require('./copia');
const { crearEmpresa, direccionLocal } = require('./entorno');

const CARPETA = path.join(__dirname, 'escenarios');
const ESCENARIOS = fs.readdirSync(CARPETA).filter((x) => x.endsWith('.js')).map((x) => path.basename(x, '.js'));
const USO = `Uso: node corre.js [cenário...] [--detalle] [--fotos] [--sin-traducir]
  --detalle       mostra também o que passou
  --fotos         guarda as fotos das telas em fotos/
  --sin-traducir  aperta todos os botões e lista o texto que ninguém traduziu
Cenários: ${ESCENARIOS.join(', ')}`;

function leerPedido() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      ayuda: { type: 'boolean' },
      detalle: { type: 'boolean' },
      fotos: { type: 'boolean' },
      'sin-traducir': { type: 'boolean' },
    },
  });
  const raro = positionals.find((x) => !ESCENARIOS.includes(x));
  if (raro) throw new Error(`Não existe o cenário «${raro}».\n${USO}`);
  return { ...values, elegidos: positionals.length ? positionals : ESCENARIOS };
}

async function comprobarServidor(url) {
  const responde = await fetch(url, { signal: AbortSignal.timeout(10e3) }).then((r) => r.ok, () => false);
  if (!responde) throw new Error(`Não há servidor em ${url}. Ligue o app ou diga outro endereço em URL_APP.`);
}

/** Cada cenário roda no seu processo e com a sua empresa: a falha de um não atrapalha o outro. */
async function correrUno(nombre, ambiente, detalle) {
  const inicio = Date.now();
  const hijo = spawn(process.execPath, [path.join(CARPETA, nombre + '.js')], {
    env: { ...process.env, ...ambiente, EMPRESA_DEMO: JSON.stringify(crearEmpresa()) },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const cerro = new Promise((listo) => { hijo.once('close', listo); });
  let pasaron = 0;
  let fallaron = 0;
  for await (const linea of readline.createInterface({ input: hijo.stdout })) {
    const paso = linea.startsWith('ok ');
    if (paso) pasaron++;
    if (/^(FALLA|QUEBROU) /.test(linea)) fallaron++;
    if (!paso || detalle) console.log('  ' + linea);
  }
  const bien = (await cerro) === 0;
  const segundos = Math.round((Date.now() - inicio) / 1000);
  console.log(`${bien ? 'ok   ' : 'FALLA'} ${nombre.padEnd(14)} ${pasaron} de ${pasaron + fallaron} em ${segundos} s`);
  return bien;
}

async function correrTodos(url, elegidos, { detalle, fotos }, mas = {}) {
  const ambiente = { URL_APP: url, ...(fotos && { FOTOS: '1' }), ...mas };
  const malos = [];
  for (const nombre of elegidos) {
    if (!await correrUno(nombre, ambiente, detalle)) malos.push(nombre);
  }
  console.log(malos.length ? `\nFalharam ${malos.length} de ${elegidos.length}: ${malos.join(', ')}` : '\nTudo certo.');
  return !malos.length;
}

async function buscarSinTraducir(pedido) {
  const copia = await encenderCopia();
  try {
    return await correrTodos(copia.url, ['botones'], pedido, { SIN_TRADUCIR: '1' });
  } finally {
    await copia.apagar();
  }
}

async function principal() {
  const pedido = leerPedido();
  if (pedido.ayuda) {
    console.log(USO);
    return true;
  }
  if (pedido['sin-traducir']) return buscarSinTraducir(pedido);
  const url = direccionLocal(process.env.URL_APP);
  await comprobarServidor(url);
  return correrTodos(url, pedido.elegidos, pedido);
}

principal().then((bien) => { process.exitCode = bien ? 0 : 1; }, (e) => {
  console.error(e.message);
  process.exitCode = 1;
});
