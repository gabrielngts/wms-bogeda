// Passos que se repetem entre cenários, e o que se sabe da empresa que `manage.py demo` cria.
const { randomUUID } = require('node:crypto');
const { python } = require('./entorno');

const CODIGO = {
  aceite: '780000100001',
  cinta: '780000100002',
  cloro: '780000100003',
  ampolleta: '780000100005',
  silicona: '780000100006',
  candado: '780000100007',
  cemento: '780000100009',
  brocha: '780000100010',
  pegamento: '780000100011', // o único com lote: L-118 vence antes, L-125 depois
};
const CAJA_DE_12 = { aceite: '178000010001', silicona: '178000010006' };

const DIALOGO = 'dialog[open]';
const HECHO = '.hecho:not([hidden])';

/** O dia no Chile, contado desde hoje: 2027-01-31. */
const fecha = (dias) =>
  new Date(Date.now() + dias * 864e5).toLocaleDateString('sv-SE', { timeZone: 'America/Santiago' });

const correoNuevo = (nombre) => `${nombre}-${randomUUID().slice(0, 8)}@demo.cl`;

// ------------------------------------------------------------ pela API

const producto = async (p, q) => (await p.api('GET', 'productos?q=' + encodeURIComponent(q))).filas[0];

const ficha = async (p, q) => p.api('GET', 'productos/' + (await producto(p, q)).id);

/** O estoque de uma bodega dentro de uma ficha. */
const en = (laFicha, bodega) => laFicha.stock.find((s) => s.nombre === bodega);

const idBodega = async (p, nombre) => (await p.api('GET', 'yo')).bodegas.find((b) => b.nombre === nombre).id;

const documentos = async (p, consulta) => (await p.api('GET', 'documentos?' + consulta)).filas;

/** Outra pessoa, ou outro aparelho, registra enquanto a tela está aberta. */
const mover = (p, datos) => p.api('POST', 'documentos', { uid: randomUUID(), ...datos });

/** Como faz o suporte: com a chave de hoje, que só o servidor sabe dizer. */
const claveDeSoporte = (instalacion) => python('manage.py', 'soporte', instalacion).match(/só hoje: (\S+)/)[1];
async function ponerParametros(p, texto) {
  const { sistema } = await p.api('GET', 'yo');
  await p.api('POST', 'soporte', { clave: claveDeSoporte(sistema.instalacion) });
  return p.api('PATCH', 'parametros', { texto });
}

// ------------------------------------------------------------ na tela

/** Aperta o botão e espera o aviso de que ficou guardado. Devolve o que diz. */
async function registrar(p, tecla) {
  if (tecla) await p.keyboard.press(tecla);
  else await p.click('.pie .principal');
  await p.waitForSelector(HECHO);
  return p.texto(HECHO);
}

async function confirmar(p) {
  await p.click(`${DIALOGO} .principal`);
}

const responder = (p, texto) => p.click(`${DIALOGO} button:has-text("${texto}")`);

async function esperarDialogo(p, texto = '') {
  await p.waitForSelector(texto ? `${DIALOGO}:has-text("${texto}")` : DIALOGO);
  return p.texto(DIALOGO);
}

/** Muda a bodega em que se trabalha, em cima da tela. */
async function usarBodega(p, nombre) {
  await p.selectOption('.lugar select', { label: nombre });
  await p.espera();
}

const elegirContacto = (p, nombre) => p.selectOption('.contacto select', { label: nombre });

/** Abre o primeiro «Pedido» ou a primeira «Compra» que está por fazer. */
async function abrirPendiente(p, tipo) {
  await p.ir('documentos?filtro=pendientes');
  await p.click(`a.fila:has-text("${tipo}") >> nth=0`);
  await p.waitForSelector(tipo === 'Pedido' ? '.preparar .linea' : '.recibir .linea');
}

module.exports = {
  CODIGO, CAJA_DE_12, DIALOGO, HECHO, fecha, correoNuevo, producto, ficha, en, idBodega, documentos, mover, claveDeSoporte, ponerParametros,
  registrar, confirmar, responder, esperarDialogo, usarBodega, elegirContacto, abrirPendiente,
};
