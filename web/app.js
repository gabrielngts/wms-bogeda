// Navegação: qual tela mostrar para cada endereço, e a moldura em volta dela.
import { api, avisar, elegir, estado, Falla, h, icono, intentar, mueve, num, pregunta, red, sesion, vacio, varios } from './piezas.js';
import {
  abrirLocal, cerrarLocal, ciclo, guardarPin, local, olvidarLocal, pinSinSenal, porSubir, rechazados,
} from './local.js';
import { escanear, hayCamara, prepararCamara } from './camara.js';
import { buscador } from './buscador.js';
import { entrar } from './pantallas/entrar.js';
import { inicio } from './pantallas/inicio.js';
import { productos } from './pantallas/productos.js';
import { editarProducto, historial, producto } from './pantallas/producto.js';
import { mover } from './pantallas/mover.js';
import { ajuste } from './pantallas/ajuste.js';
import { documento, documentos } from './pantallas/documentos.js';
import { conteo, revisar } from './pantallas/contar.js';
import { pendientes } from './pantallas/pendientes.js';
import { importar } from './pantallas/importar.js';
import { bodegas, contactos, empresa, mas, usuarios } from './pantallas/mas.js';

const RUTAS = [
  [/^$/, inicio, 'inicio'],
  [/^productos$/, productos, 'productos'],
  [/^productos\/nuevo$/, editarProducto, 'productos', 'mueve'],
  [/^productos\/(\d+)$/, producto, 'productos'],
  [/^productos\/(\d+)\/editar$/, editarProducto, 'productos', 'mueve'],
  [/^productos\/(\d+)\/historial$/, historial, 'productos'],
  [/^productos\/(\d+)\/ajustar$/, ajuste, 'productos', 'ajusta'],
  [/^(entrada)$/, mover, 'entrada', 'mueve'],
  [/^(salida)$/, mover, 'salida', 'mueve'],
  [/^(traslado)$/, mover, 'traslado', 'mueve'],
  [/^conteo$/, conteo, 'conteo', 'mueve'],
  [/^conteo\/revisar$/, revisar, 'conteo', 'mueve'],
  [/^pendientes$/, pendientes, 'mas', 'mueve'],
  [/^documentos$/, documentos, 'documentos', 'mueve'],
  [/^documentos\/(\d+)$/, documento, 'documentos', 'mueve'],
  [/^mas$/, mas, 'mas'],
  [/^mas\/contactos$/, contactos, 'mas', 'mueve'],
  [/^mas\/importar$/, importar, 'mas', 'admin'],
  [/^mas\/empresa$/, empresa, 'mas', 'admin'],
  [/^mas\/bodegas$/, bodegas, 'mas', 'admin'],
  [/^mas\/usuarios$/, usuarios, 'mas', 'admin'],
];
const PERMISO = {
  mueve,
  admin: () => estado.usuario.rol === 'ADMIN',
  ajusta: () => estado.empresa.puede_ajustar,
};

const app = document.getElementById('app');
let hayVersion = false, main, vuelta = 0, anterior = null;
const alturas = new Map();

export const ir = (ruta) => { location.hash = '#/' + ruta; };
/** Muda de bodega e refaz a moldura. */
export function enBodegaDe(id) {
  localStorage.setItem('bodega' + estado.usuario.id, id);
  estado.bodega = estado.bodegas.find((b) => b.id === id) || estado.bodega;
  moldura();
}
export const direccion = () => location.hash.replace(/^#\/?/, '');

async function pintar() {
  if (!estado.usuario) return;
  // Chegou versão nova do app: troca de tela é a hora de carregar, não se perde nada.
  if (hayVersion) { location.reload(); return; }
  const mia = ++vuelta;
  if (anterior !== null) alturas.set(anterior, scrollY);
  document.querySelectorAll('dialog[open]:not(.candado)').forEach((d) => d.close());
  const volviendo = history.state?.visto;
  history.replaceState({ visto: true }, '');
  const [camino, consulta] = direccion().split('?');
  const donde = direccion();
  let pantalla, seccion = '';
  for (const [patron, f, s, permiso] of RUTAS) {
    const m = camino.match(patron);
    if (m && (!permiso || PERMISO[permiso]())) {
      pantalla = () => f({ arg: m[1], q: new URLSearchParams(consulta) });
      seccion = s;
      break;
    }
  }
  main.setAttribute('aria-busy', 'true');
  let nodo;
  try {
    nodo = pantalla ? await pantalla()
      : vacio('Aquí no hay nada', 'Esa página no existe o no tienes permiso para verla.', h('a.boton', { href: '#/' }, 'Ir al inicio'));
  } catch (e) {
    if (!(e instanceof Falla)) throw e;
    if (e.estado === 401) return;
    nodo = vacio('No se pudo abrir', e.message, h('button', { type: 'button', onclick: pintar }, 'Reintentar'));
  }
  if (mia !== vuelta) return;
  anterior = donde;
  document.body.dataset.seccion = seccion;
  document.querySelectorAll('nav a').forEach((a) => a.classList.toggle('aqui', a.dataset.seccion === seccion));
  main.removeAttribute('aria-busy');
  main.replaceChildren(nodo);
  latido();
  document.title = `${main.querySelector('h1')?.textContent || 'Inicio'} · Bodega`;
  scrollTo(0, volviendo ? alturas.get(donde) || 0 : 0);
  if (matchMedia('(pointer: fine)').matches) main.querySelector('[data-foco], .lector [data-lector]')?.focus();
}
export const repintar = pintar;

// ------------------------------------------------------------ moldura

// Sinal e fila, sempre à vista. Sem nada a dizer, não aparece.
const chip = h('a.senal', { href: '#/pendientes', hidden: true });
function pintarChip() {
  const n = porSubir(), malos = rechazados().length;
  chip.hidden = !red.sinSenal && !n;
  chip.classList.toggle('roja', malos > 0);
  chip.textContent = malos ? varios(malos, 'problema', 'problemas') : [red.sinSenal && 'sin señal', n > 0 && `${num(n)} por subir`].filter(Boolean).join(' · ');
}
local.alCambiar = () => {
  pintarChip();
  dispatchEvent(new Event('local'));
};
red.alCambiar = () => {
  pintarChip();
  latido(); // sem sinal, tenta de novo bem mais seguido
  // Voltou o sinal: as telas que mostravam dados guardados se atualizam sozinhas.
  if (!red.sinSenal) ciclo().then(() => main?.querySelector('[data-guardado]') && pintar());
};

function abrirCamara() {
  escanear({ alLeer: (codigo) => {
    document.querySelector('.techo .buscador').leer(codigo);
  } });
}

function moldura() {
  const u = estado.usuario;
  const enlace = (ruta, seccion, texto, tecla) =>
    h('a', { href: '#/' + ruta, data: { seccion } }, icono(seccion), h('span', null, texto), tecla && h('kbd', null, tecla));
  const guardada = Number(localStorage.getItem('bodega' + u.id));
  estado.bodega = estado.bodegas.find((b) => b.id === guardada) || estado.bodegas[0];
  const lugar = estado.bodegas.length > 1
    ? elegir(estado.bodegas.map((b) => [b.id, b.nombre]), estado.bodega.id, {
      'aria-label': 'Bodega',
      onchange: (ev) => {
        estado.bodega = estado.bodegas.find((b) => b.id === Number(ev.target.value));
        localStorage.setItem('bodega' + u.id, estado.bodega.id);
        pintar();
      },
    })
    : h('span', null, estado.bodega.nombre);
  main = h('main', { id: 'contenido' });
  anterior = null;
  app.replaceChildren(
    h('header.techo', null,
      h('a.marca', { href: '#/' }, estado.empresa.nombre),
      h('div.busca', null, buscador({
        alElegir: (p) => ir('productos/' + p.id),
        crear: (codigo) => ir('productos/nuevo?codigo=' + encodeURIComponent(codigo)),
      }), h('kbd', null, '/')),
      chip,
      h('div.lugar', null, lugar)),
    h('nav', { 'aria-label': 'Principal' },
      enlace('', 'inicio', 'Inicio'),
      enlace('productos', 'productos', 'Productos'),
      hayCamara() && h('button.escanear', { type: 'button', 'aria-label': 'Escanear', onclick: abrirCamara }, icono('codigo')),
      mueve() && enlace('documentos', 'documentos', 'Documentos'),
      enlace('mas', 'mas', 'Más'),
      mueve() && h('div.rapidas', null, enlace('entrada', 'entrada', 'Entrada', 'F2'), enlace('salida', 'salida', 'Salida', 'F4'),
        estado.bodegas.length > 1 && enlace('traslado', 'traslado', 'Traslado', 'F6'), enlace('conteo', 'conteo', 'Contar', 'F8'))),
    main);
}

export function empezar(yo) {
  Object.assign(estado, yo);
  if (!estado.usuario) {
    delete document.body.dataset.seccion;
    document.title = 'Bodega';
    app.replaceChildren(entrar(empezar, estado.alta));
    return;
  }
  if (location.hash.startsWith('#/invitacion/')) history.replaceState(null, '', '#/');
  localStorage.setItem('ultimo-usuario', estado.usuario.id);
  moldura();
  tocar();
  // Primeiro o que está no aparelho: uma contagem pela metade não pode começar de novo.
  abrirLocal(estado.usuario.id).then(() => {
    pintar();
    pintarChip();
    return ciclo({ contactos: true });
  }).then(prepararCamara);
}

// ------------------------------------------------------------ sessão e PIN

let candado = null, ultimo = Date.now();
const tocar = () => {
  if (Date.now() - ultimo > 20e3 || !localStorage.getItem('ultimo-uso')) localStorage.setItem('ultimo-uso', Date.now());
  ultimo = Date.now();
};

sesion.terminada = () => {
  if (!estado.usuario) return;
  document.querySelectorAll('dialog').forEach((d) => d.close());
  const queda = porSubir();
  cerrarAqui();
  empezar({ usuario: null });
  avisar(`Tu sesión terminó. Vuelve a entrar.${queda ? ' Lo que falta subir sigue guardado aquí.' : ''}`, true);
};

sesion.pedirPin = (tienePin) => {
  candado ??= new Promise((listo) => {
    abrir(tienePin);
    function abrir(pin) {
      const input = h('input.pin', pin
        ? { type: 'password', inputMode: 'numeric', maxLength: 4, autocomplete: 'off', 'aria-label': 'PIN de 4 números', oninput: () => input.value.length === 4 && probar() }
        : { type: 'password', autocomplete: 'current-password', 'aria-label': 'Clave' });
      const btn = h('button.principal', { type: 'submit' }, 'Desbloquear');
      const probar = () => intentar(btn, async () => {
        try {
          const valor = input.value;
          try {
            await api('POST', 'desbloquear', pin ? { pin: valor } : { clave: valor });
            if (pin) guardarPin(valor);
          } catch (e) {
            if (e.estado !== 0 || !pin) throw e;
            await pinSinSenal(valor);
          }
          d.onclose = null;
          d.close();
          d.remove();
          candado = null;
          tocar();
          listo();
          ciclo();
        } finally {
          input.value = '';
          input.focus();
        }
      });
      const d = h('dialog.candado', { oncancel: (ev) => ev.preventDefault(), onclose: () => { d.remove(); candado = null; } },
        h('div.cuerpo', null,
          h('h2', null, pin ? 'Escribe tu PIN' : 'Escribe tu clave'),
          h('p', null, 'La sesión se bloqueó por inactividad. Lo que estabas haciendo sigue aquí.'),
          h('form', { onsubmit: (ev) => { ev.preventDefault(); probar(); } }, input, btn),
          h('div.pila', null,
            pin && h('button.quieto', { type: 'button', onclick: () => { d.onclose = null; d.close(); d.remove(); abrir(false); } }, 'Usar mi clave'),
            h('button.quieto', { type: 'button', onclick: () => salir(d) }, 'Entrar con otro usuario'))));
      document.body.append(d);
      d.showModal();
      input.focus();
    }
  });
  return candado;
};

/** Sem usuário lembrado, o app não abre mais sem sinal. A base some se não falta subir nada. */
function cerrarAqui() {
  localStorage.removeItem('ultimo-usuario');
  olvidarLocal();
}
export const salir = (boton) => intentar(boton instanceof HTMLButtonElement ? boton : null, async () => {
  const queda = porSubir();
  if (queda && !await pregunta('Falta subir cosas', `${varios(queda, 'registro', 'registros')} de este aparato todavía no ${queda === 1 ? 'llega' : 'llegan'} al servidor. Si sales, quedan guardados aquí hasta que vuelvas a entrar con tu usuario.`, 'Salir igual')) return;
  const yo = await api('POST', 'salir');
  document.querySelectorAll('dialog').forEach((d) => d.close());
  cerrarAqui();
  location.hash = '';
  empezar(yo);
});

for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, tocar, { passive: true, capture: true });
setInterval(() => {
  const m = estado.empresa?.minutos_bloqueo;
  if (!estado.usuario || !m || candado || Date.now() - ultimo < m * 60e3) return;
  // Sem sinal só bloqueia se este aparelho sabe conferir o PIN. Senão ninguém conseguiria voltar.
  if (!red.sinSenal || local.pin) sesion.pedirPin(estado.usuario.tiene_pin);
}, 5000);

// ------------------------------------------------------------ manter em dia

let reloj;
function latido() {
  clearTimeout(reloj);
  reloj = setTimeout(async () => {
    if (!document.hidden) await ciclo();
    latido();
  }, red.sinSenal || porSubir() || document.body.dataset.seccion === 'conteo' ? 12e3 : 60e3);
}
latido();
addEventListener('online', () => ciclo());
document.addEventListener('visibilitychange', () => { if (!document.hidden) { ciclo(); latido(); } });

if ('serviceWorker' in navigator) {
  // A primeira troca de quem abre pela primeira vez é só a instalação. Daí em diante, é versão nova.
  let habia = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (habia) hayVersion = true; else prepararCamara();
    habia = true;
  });
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

// ------------------------------------------------------------ teclado

const visible = (el) => el.offsetParent !== null;
addEventListener('keydown', (ev) => {
  if (!estado.usuario || document.querySelector('dialog[open]')) return;
  const atajo = { F2: 'entrada', F4: 'salida', F6: 'traslado', F8: 'conteo' }[ev.key];
  if (atajo) {
    if (mueve() && !ev.altKey && !ev.ctrlKey) { ev.preventDefault(); ir(atajo); }
    return;
  }
  if (document.activeElement !== document.body || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  // Leitor Bluetooth no celular: a primeira letra já leva para o campo de leitura.
  if (ev.key.length !== 1 || ev.key === ' ') return;
  const lector = [...main.querySelectorAll('[data-lector]'), ...document.querySelectorAll('.techo [data-lector]')].find(visible);
  if (!lector) return;
  lector.focus();
  if (ev.key === '/') ev.preventDefault();
});

addEventListener('hashchange', pintar);

/** Abre com o que está neste aparelho. Falso se não há nada, ou se só o servidor pode desbloquear. */
async function abrirAqui(id, conSenal) {
  const yo = id && await abrirLocal(id);
  if (!yo) return false;
  const m = yo.empresa.minutos_bloqueo, parado = m && Date.now() - Number(localStorage.getItem('ultimo-uso')) > m * 60e3;
  if (conSenal && parado && !local.pin) return false;
  empezar(yo);
  if (parado && local.pin) sesion.pedirPin(true);
  return true;
}

(async function arrancar() {
  const id = Number(localStorage.getItem('ultimo-usuario')), servidor = api('GET', 'yo');
  servidor.catch(() => {});
  try {
    // Sinal fraco: quem já usou este aparelho não espera a resposta para começar.
    const yo = await Promise.race([servidor, id ? new Promise((si) => { setTimeout(si, 1500); }) : servidor]);
    if (yo || !await abrirAqui(id, true)) empezar(yo || await servidor);
  } catch (e) {
    if (!(e instanceof Falla)) throw e;
    if (e.estado === 0 && await abrirAqui(id, false)) return;
    cerrarLocal();
    app.replaceChildren(vacio('No se pudo abrir', e.message, h('button', { type: 'button', onclick: arrancar }, 'Reintentar')));
  }
})();
