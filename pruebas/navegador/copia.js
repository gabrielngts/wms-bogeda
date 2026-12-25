// Uma cópia do app, ligada numa porta livre, em que o português é o espanhol entre marcas invisíveis.
// Assim traduccion.js sabe o que passou por t(). A cópia usa o mesmo banco e some no fim.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { parseEnv } = require('node:util');
const { RAIZ, buscarPython } = require('./entorno');
const { ABRE, CIERRA } = require('./traduccion');

const PARTES = ['servidor', 'web', 'manage.py'];
const FRASES = ['servidor/idiomas/pt.json', 'web/idiomas/pt.json'];

function copiar() {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'bodega-'));
  for (const parte of PARTES) fs.cpSync(path.join(RAIZ, parte), path.join(carpeta, parte), { recursive: true });
  return carpeta;
}

function marcar(archivo) {
  const claves = Object.keys(JSON.parse(fs.readFileSync(archivo, 'utf8')));
  fs.writeFileSync(archivo, JSON.stringify(Object.fromEntries(claves.map((x) => [x, ABRE + x + CIERRA]))));
}

/** O .env fica onde está: a cópia recebe os ajustes pelo ambiente. */
function ajustes() {
  const archivo = path.join(RAIZ, '.env');
  return { ...(fs.existsSync(archivo) ? parseEnv(fs.readFileSync(archivo, 'utf8')) : {}), ...process.env };
}

const puertoLibre = () => new Promise((listo) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => {
    const { port } = s.address();
    s.close(() => listo(port));
  });
});

async function esperar(url, servidor) {
  for (let i = 0; i < 60; i++) {
    if (servidor.exitCode !== null) break;
    if (await fetch(url).then((r) => r.ok, () => false)) return;
    await new Promise((listo) => { setTimeout(listo, 500); });
  }
  throw new Error('A cópia do app não ligou.');
}

/** Liga a cópia. Devolve o endereço e como apagar tudo. */
async function encenderCopia() {
  const carpeta = copiar();
  for (const archivo of FRASES) marcar(path.join(carpeta, archivo));
  const donde = `127.0.0.1:${await puertoLibre()}`;
  const servidor = spawn(buscarPython(), ['manage.py', 'runserver', donde, '--noreload'],
    { cwd: carpeta, env: ajustes(), stdio: 'ignore' });
  const cerro = new Promise((listo) => { servidor.once('exit', listo); });
  const apagar = async () => {
    servidor.kill();
    await cerro;
    fs.rmSync(carpeta, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  };
  const url = `http://${donde}`;
  await esperar(url, servidor).catch(async (e) => {
    await apagar();
    throw e;
  });
  return { url, apagar };
}

module.exports = { encenderCopia };
