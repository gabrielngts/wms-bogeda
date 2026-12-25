// Leitor de código com a câmera. Usa o leitor do próprio aparelho quando existe (Android);
// no iPhone usa o zxing, que vem em lib/ e só é baixado por quem precisa.
import { avisar, Falla, h, icono } from './piezas.js';

export const hayCamara = () => Boolean(navigator.mediaDevices?.getUserMedia) && matchMedia('(pointer: coarse)').matches;

const LIB = '/lib/zxing-3.1.9/';
const NATIVOS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code'];
const DE_LIB = ['EAN13', 'EAN8', 'UPCA', 'UPCE', 'Code128', 'Code39', 'ITF', 'QRCode'];

async function propio() {
  if (!('BarcodeDetector' in window)) return null;
  const hay = await BarcodeDetector.getSupportedFormats().catch(() => []);
  if (!hay.includes('ean_13') || !hay.includes('code_128')) return null;
  const d = new BarcodeDetector({ formats: NATIVOS.filter((f) => hay.includes(f)) });
  return async (video) => (await d.detect(video)).map((x) => [x.rawValue, x.format]);
}
async function deLib() {
  const z = await import(LIB + 'reader/index.js');
  await z.prepareZXingModule({ overrides: { locateFile: (n) => LIB + n }, fireImmediately: true });
  const lienzo = document.createElement('canvas'), dibujo = lienzo.getContext('2d', { willReadFrequently: true });
  return async (video) => {
    const w = video.videoWidth, alto = video.videoHeight, k = Math.min(1, 1280 / Math.max(w, alto));
    lienzo.width = w * k;
    lienzo.height = alto * k;
    dibujo.drawImage(video, 0, 0, lienzo.width, lienzo.height);
    const r = await z.readBarcodes(dibujo.getImageData(0, 0, lienzo.width, lienzo.height), { formats: DE_LIB, maxNumberOfSymbols: 1 });
    return r.filter((x) => x.isValid).map((x) => [x.text, x.format]);
  };
}
let motor = null;
const abrirMotor = () => (motor ??= (async () => await propio() || deLib())().catch((e) => { motor = null; throw e; }));

/** Deixa a lib guardada enquanto há sinal: sem isso o iPhone não leria nada no modo avião. */
export async function prepararCamara() {
  if (hayCamara() && navigator.serviceWorker?.controller && !await propio()) {
    await Promise.all(['reader/index.js', 'share.js', 'zxing_reader.wasm'].map((n) => fetch(LIB + n))).catch(() => {});
  }
}

let audio;
/** Um toque agudo se leu bem, um grave se não. */
export function sonar(bien) {
  navigator.vibrate?.(bien ? 60 : [80, 60, 80]);
  try { audio ??= new AudioContext(); } catch { return; }
  const o = audio.createOscillator(), g = audio.createGain();
  o.frequency.value = bien ? 1500 : 320;
  g.gain.value = 0.15;
  o.connect(g).connect(audio.destination);
  o.start();
  o.stop(audio.currentTime + (bien ? 0.09 : 0.25));
}

const ERRORES = {
  NotAllowedError: 'La cámara está bloqueada para esta página. Permítela en los ajustes del navegador.',
  NotFoundError: 'Este aparato no tiene cámara.',
  NotReadableError: 'Otra aplicación está usando la cámara. Ciérrala y prueba de nuevo.',
};

/**
 * Abre a câmera. `alLeer(codigo)` devolve o texto a mostrar, ou nada se não achou.
 * `seguido`: continua lendo até tocar em «Listo». Sem ele, fecha na primeira leitura.
 */
export function escanear({ alLeer, seguido = false }) {
  const video = h('video', { muted: true, playsInline: true, autoplay: true });
  video.setAttribute('playsinline', '');
  const dice = h('p.dice', { role: 'status' }, 'Abriendo la cámara…');
  const luz = h('button', { type: 'button', hidden: true, 'aria-pressed': 'false' }, 'Linterna');
  const codigo = h('input', { type: 'text', inputMode: 'numeric', autocomplete: 'off', maxLength: 60, placeholder: 'Escribir el código a mano', 'aria-label': 'Escribir el código a mano' });
  let pista = null, abierta = true, ocupada = false, ultimo = '', visto = 0, previo = '';
  try { audio ??= new AudioContext(); audio.resume(); } catch { audio = null; }

  const d = h('dialog.camara', { 'aria-label': 'Escanear', onclose: cerrar },
    h('header', null,
      h('button.quieto', { type: 'button', 'aria-label': 'Cerrar', onclick: () => d.close() }, icono('cerrar')), luz,
      seguido && h('button.principal', { type: 'button', onclick: () => d.close() }, 'Listo')),
    h('div.visor', null, video, h('i')), dice,
    h('form', { onsubmit: (ev) => { ev.preventDefault(); const c = codigo.value.trim(); codigo.value = ''; if (c) leido(c); } },
      codigo, h('button', { type: 'submit' }, 'Leer')));
  function cerrar() {
    abierta = false;
    pista?.stop();
    video.srcObject = null;
    removeEventListener('visibilitychange', alOcultar);
    d.remove();
  }
  const alOcultar = () => { if (document.hidden) d.close(); };

  async function leido(c) {
    if (ocupada) return;
    ocupada = true;
    try {
      if (!seguido) { sonar(true); d.close(); await alLeer(c); return; }
      const texto = await alLeer(c);
      sonar(Boolean(texto));
      dice.textContent = texto || `${c} no se agregó.`;
      dice.classList.toggle('verde', Boolean(texto));
    } finally {
      ocupada = false;
      visto = Date.now();
    }
  }
  async function mirar(leer) {
    while (abierta) {
      const arriba = [...document.querySelectorAll('dialog[open]')].at(-1) === d;
      if (arriba && !ocupada && video.readyState >= 2) {
        const [r] = await leer(video).catch(() => []);
        if (r && abierta) {
          const [texto, formato] = r;
          // EAN e UPC têm dígito verificador. Os outros precisam de duas leituras iguais.
          const seguro = /ean|upc|qr/i.test(formato) || texto === previo;
          previo = texto;
          // O mesmo código só conta de novo depois de sair da frente da câmera.
          if (texto === ultimo && Date.now() - visto < 1200) visto = Date.now();
          else if (seguro) { ultimo = texto; visto = Date.now(); leido(texto); }
        }
      }
      await new Promise((s) => setTimeout(s, 90));
    }
  }

  document.body.append(d);
  d.showModal();
  addEventListener('visibilitychange', alOcultar);
  (async () => {
    try {
      const [flujo, leer] = await Promise.all([
        navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } }),
        abrirMotor()]);
      [pista] = flujo.getVideoTracks();
      if (!abierta) { pista.stop(); return; }
      video.srcObject = flujo;
      await video.play().catch(() => {});
      dice.textContent = 'Apunta al código';
      if (pista.getCapabilities?.().torch) {
        luz.hidden = false;
        luz.onclick = async () => {
          const on = luz.getAttribute('aria-pressed') !== 'true';
          await pista.applyConstraints({ advanced: [{ torch: on }] }).catch(() => {});
          luz.setAttribute('aria-pressed', String(on));
        };
      }
      mirar(leer);
    } catch (e) {
      if (!abierta) return;
      dice.textContent = ERRORES[e.name] || 'No se pudo abrir la cámara. Escribe el código a mano.';
      dice.classList.add('rojo');
      if (e instanceof Falla) avisar(e.message, true);
    }
  })();
}
