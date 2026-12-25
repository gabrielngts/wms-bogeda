// Onde está o app, qual é o Python dele e contra que endereço se prova.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const DE_ESTE_PC = ['127.0.0.1', 'localhost'];
const DE_SIEMPRE = 'http://127.0.0.1:8200';

/** Os cenários criam dados e um deles tenta ataques: nunca contra o servidor de um cliente. */
function direccionLocal(texto) {
  const url = new URL(texto || DE_SIEMPRE);
  if (url.protocol !== 'http:' || !DE_ESTE_PC.includes(url.hostname)) {
    throw new Error(`URL_APP só pode ser http://127.0.0.1 ou http://localhost, e é ${url.origin}.`);
  }
  return url.origin;
}

function buscarPython() {
  const deLaVenv = ['.venv/Scripts/python.exe', '.venv/bin/python'].map((x) => path.join(RAIZ, x));
  const cual = process.env.PYTHON || deLaVenv.find((x) => fs.existsSync(x));
  if (!cual) throw new Error('Falta o Python do app. Crie a .venv (veja o README do app) ou diga qual é em PYTHON.');
  return cual;
}

/** Roda na pasta do app e devolve o que escreveu. */
const python = (...partes) =>
  execFileSync(buscarPython(), ['-X', 'utf8', ...partes], { cwd: RAIZ, encoding: 'utf8', stdio: 'pipe' });

/** `demo` sorteia os correos entre 65 mil: num banco com muitas empresas de exemplo, às vezes repete um. */
function correrDemo(intentos = 5) {
  try {
    return python('manage.py', 'demo');
  } catch (e) {
    if (intentos > 1 && /usuario_email_key/.test(e.stderr)) return correrDemo(intentos - 1);
    throw e;
  }
}

/** Uma ferretería nova, com 30 dias de movimento. A clave só existe na memória. */
function crearEmpresa() {
  const salida = correrDemo();
  const dato = (nombre) => salida.match(new RegExp(`${nombre}:\\s+(\\S+)`))[1];
  return { ana: dato('Administradora'), luis: dato('Bodega'), clave: dato('Clave') };
}

module.exports = { RAIZ, direccionLocal, buscarPython, python, crearEmpresa };
