// Navegação: qual tela mostrar para cada endereço, e a moldura em volta dela.
import { api, avisar, elegir, estado, Falla, h, icono, intentar, mueve, sesion, vacio } from './piezas.js';
import { buscador } from './buscador.js';
import { entrar } from './pantallas/entrar.js';
import { inicio } from './pantallas/inicio.js';
import { productos } from './pantallas/productos.js';
import { editarProducto, historial, producto } from './pantallas/producto.js';
import { mover } from './pantallas/mover.js';
import { ajuste } from './pantallas/ajuste.js';
import { documento, documentos } from './pantallas/documentos.js';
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
  [/^documentos$/, documentos, 'documentos', 'mueve'],
  [/^documentos\/(\d+)$/, documento, 'documentos', 'mueve'],
  [/^mas$/, mas, 'mas'],
  [/^mas\/contactos$/, contactos, 'mas', 'mueve'],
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
let main, vuelta = 0, anterior = null;
const alturas = new Map();

export const ir = (ruta) => { location.hash = '#/' + ruta; };
export const direccion = () => location.hash.replace(/^#\/?/, '');

async function pintar() {
  if (!estado.usuario) return;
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
  document.title = `${main.querySelector('h1')?.textContent || 'Inicio'} · Bodega`;
  scrollTo(0, volviendo ? alturas.get(donde) || 0 : 0);
  if (matchMedia('(pointer: fine)').matches) main.querySelector('[data-foco], .lector [data-lector]')?.focus();
}
export const repintar = pintar;

// ------------------------------------------------------------ moldura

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
      h('div.lugar', null, lugar)),
    h('nav', { 'aria-label': 'Principal' },
      enlace('', 'inicio', 'Inicio'),
      enlace('productos', 'productos', 'Productos'),
      mueve() && enlace('documentos', 'documentos', 'Documentos'),
      enlace('mas', 'mas', 'Más'),
      mueve() && h('div.rapidas', null, enlace('entrada', 'entrada', 'Entrada', 'F2'), enlace('salida', 'salida', 'Salida', 'F4'))),
    main);
}

export function empezar(yo) {
  Object.assign(estado, yo);
  if (!estado.usuario) {
    delete document.body.dataset.seccion;
    document.title = 'Bodega';
    app.replaceChildren(entrar(empezar));
    return;
  }
  moldura();
  tocar();
  pintar();
}

// ------------------------------------------------------------ sessão e PIN

let candado = null, ultimo = Date.now();
const tocar = () => { ultimo = Date.now(); };

sesion.terminada = () => {
  if (!estado.usuario) return;
  document.querySelectorAll('dialog').forEach((d) => d.close());
  empezar({ usuario: null });
  avisar('Tu sesión terminó. Vuelve a entrar.', true);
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
          await api('POST', 'desbloquear', pin ? { pin: input.value } : { clave: input.value });
          d.onclose = null;
          d.close();
          d.remove();
          candado = null;
          tocar();
          listo();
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

export const salir = (boton) => intentar(boton instanceof HTMLButtonElement ? boton : null, async () => {
  const yo = await api('POST', 'salir');
  document.querySelectorAll('dialog').forEach((d) => d.close());
  location.hash = '';
  empezar(yo);
});

for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, tocar, { passive: true, capture: true });
setInterval(() => {
  const m = estado.empresa?.minutos_bloqueo;
  if (estado.usuario && m && !candado && Date.now() - ultimo > m * 60e3) sesion.pedirPin(estado.usuario.tiene_pin);
}, 5000);

// ------------------------------------------------------------ teclado

const visible = (el) => el.offsetParent !== null;
addEventListener('keydown', (ev) => {
  if (!estado.usuario || document.querySelector('dialog[open]')) return;
  if (ev.key === 'F2' || ev.key === 'F4') {
    if (mueve() && !ev.altKey && !ev.ctrlKey) { ev.preventDefault(); ir(ev.key === 'F2' ? 'entrada' : 'salida'); }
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

(async function arrancar() {
  try {
    const yo = await api('GET', 'yo');
    empezar(yo);
  } catch (e) {
    if (!(e instanceof Falla)) throw e;
    app.replaceChildren(vacio('No se pudo abrir', e.message, h('button', { type: 'button', onclick: arrancar }, 'Reintentar')));
  }
})();
