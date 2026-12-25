// Peças comuns: criar elementos, falar com o servidor, formatar e avisar.

export const estado = { usuario: null, empresa: null, bodegas: [], bodega: null, conteos: [] };
export const esAdmin = () => estado.usuario?.rol === 'ADMIN';
export const mueve = () => estado.usuario?.rol !== 'CONSULTA';

// ------------------------------------------------------------ elementos

/** h('button.principal', {onclick}, 'texto', hijo, [hijos]) */
export function h(tag, props, ...hijos) {
  const [nombre, ...clases] = tag.split('.');
  const el = document.createElement(nombre);
  if (clases.length) el.className = clases.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null) continue;
    if (k === 'class') el.className += ' ' + v;
    else if (k === 'data') Object.assign(el.dataset, v);
    else if (k in el && k !== 'list' && k !== 'form') el[k] = v;
    else if (v !== false) el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...hijos.flat(3).filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}

const TRAZOS = {
  inicio: 'M4 11 12 4l8 7v9H4zM10 20v-6h4v6',
  productos: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
  documentos: 'M6 3h9l4 4v14H6zM9 11h7M9 15h7',
  mas: 'M4 7h16M4 12h16M4 17h16',
  entrada: 'M12 3v11M7 10l5 5 5-5M4 16v5h16v-5',
  salida: 'M12 15V4M7 8l5-5 5 5M4 16v5h16v-5',
  traslado: 'M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4',
  buscar: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M16.5 16.5 21 21',
  volver: 'M15 5l-7 7 7 7',
  sigue: 'M9 5l7 7-7 7',
  cerrar: 'M6 6l12 12M18 6 6 18',
  mas1: 'M12 5v14M5 12h14',
  menos: 'M5 12h14',
  bien: 'M5 12.5l4.5 4.5L19 7.5',
  ojo: 'M12 4 2.5 20h19zM12 10v4.5M12 17v.5',
  conteo: 'M9 4h6v3H9zM9 5H5v16h14V5h-4M8.5 13.5l2.5 2.5 4.5-5',
  camara: 'M4 8h4l1.5-3h5L16 8h4v11H4zM12 10a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4',
  codigo: 'M4 6v12M7 6v12M11 6v12M14 6v12M17 6v12M20 6v12',
};

export function icono(nombre) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icono');
  const p = document.createElementNS(svg.namespaceURI, 'path');
  p.setAttribute('d', TRAZOS[nombre]);
  svg.append(p);
  return svg;
}

// ------------------------------------------------------------ servidor

export class Falla extends Error {
  constructor(texto, estadoHttp, datos = {}) {
    super(texto);
    Object.assign(this, { estado: estadoHttp, codigo: datos.codigo || '', datos });
  }
}

const galleta = (n) => document.cookie.split('; ').find((c) => c.startsWith(n + '='))?.slice(n.length + 1);

// app.js coloca aqui o que fazer quando pede PIN ou quando a sessão acabou.
export const sesion = { pedirPin: null, terminada: null };

// Se o último pedido não teve resposta, não há sinal. app.js escuta a mudança.
export const red = { sinSenal: false, alCambiar: null };
function senal(hay) {
  if (red.sinSenal !== hay) return;
  red.sinSenal = !hay;
  red.alCambiar?.();
}

/**
 * `callado`: pedido que o app faz sozinho, não abre a pergunta do PIN.
 * Com um FormData em `datos`, manda um arquivo.
 */
export async function api(metodo, ruta, datos, { callado = false, repetido = false } = {}) {
  const op = { method: metodo, headers: {} }, archivo = datos instanceof FormData;
  // Outra aba pode ter entrado com outra pessoa: o servidor confere em nome de quem esta aba fala.
  if (estado.usuario) op.headers['X-Usuario'] = estado.usuario.id;
  if (metodo !== 'GET') {
    if (!archivo) op.headers['Content-Type'] = 'application/json';
    op.headers['X-CSRFToken'] = galleta('csrftoken') || '';
    op.body = archivo ? datos : JSON.stringify(datos || {});
  }
  // Sinal fraco é pior que nenhum: sem limite, a tela ficaria esperando para sempre.
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), archivo ? 90e3 : metodo !== 'GET' ? 15e3 : red.sinSenal ? 4e3 : 10e3);
  let r, cuerpo;
  try {
    r = await fetch('/api/' + ruta, { ...op, signal: corte.signal });
    // Página que não é do app (proxy caído, portal de wifi) conta como sem sinal.
    cuerpo = r.status === 500 ? {} : await r.json();
  } catch {
    senal(false);
    throw new Falla(
      metodo === 'GET' ? 'Sin conexión con el servidor.'
        : 'No hubo respuesta. Prueba de nuevo: si ya se guardó, no se repite.', 0);
  } finally {
    clearTimeout(reloj);
  }
  senal(true);
  if (r.ok) return cuerpo;
  if (r.status === 423 && !callado) {
    await sesion.pedirPin(cuerpo.tiene_pin);
    return api(metodo, ruta, datos, { repetido });
  }
  if (cuerpo.codigo === 'csrf' && !repetido) {
    await fetch('/api/yo').catch(() => {});
    return api(metodo, ruta, datos, { callado, repetido: true });
  }
  if (cuerpo.codigo === 'otro') {
    localStorage.removeItem('ultimo-usuario');
    location.reload();
    return new Promise(() => {}); // a página já vai embora
  }
  if (r.status === 401) sesion.terminada();
  throw new Falla(cuerpo.error || 'Algo falló. Prueba de nuevo.', r.status, cuerpo);
}

export const enBodega = (ruta) =>
  estado.bodega ? `${ruta}${ruta.includes('?') ? '&' : '?'}bodega=${estado.bodega.id}` : ruta;

// ------------------------------------------------------------ formatos

const nf = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 3, useGrouping: 'always' });
const nfCosto = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 4, useGrouping: 'always' });
export const num = (n) => nf.format(n).replace('-', '−');
export const pesos = (n) => (n < 0 ? '−$' : '$') + nf.format(Math.round(Math.abs(n)));
export const conSigno = (n) => (n > 0 ? '+' : '') + num(n);
export const MEDIDA = { UN: ['unidad', 'unidades'], KG: ['kilo', 'kilos'], LT: ['litro', 'litros'], MT: ['metro', 'metros'] };
export const medida = (n, u) => `${num(n)} ${MEDIDA[u][n === 1 ? 0 : 1]}`;
export const varios = (n, uno, muchos) => `${num(n)} ${n === 1 ? uno : muchos}`;

/** Lê número como se escreve no Chile: 1.234,5. Também aceita 2.5. Vazio = null, ruim = NaN. */
export function leer(texto) {
  let t = String(texto).replace(/[\s$]/g, '').replace('−', '-');
  if (!t) return null;
  if (t.includes(',')) t = t.replaceAll('.', '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replaceAll('.', '');
  return /^-?\d*\.?\d+$|^\d+\.$/.test(t) ? Number(t) : NaN;
}

const zona = { timeZone: 'America/Santiago' };
const fHora = new Intl.DateTimeFormat('es-CL', { ...zona, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const fDia = new Intl.DateTimeFormat('es-CL', { ...zona, day: 'numeric', month: 'long' });
const fDiaAno = new Intl.DateTimeFormat('es-CL', { ...zona, day: 'numeric', month: 'long', year: 'numeric' });
const fClave = new Intl.DateTimeFormat('en-CA', zona);
/** 2027-01-31, no fuso de Santiago. Datas assim se comparam como texto. */
export const clave = (d) => fClave.format(d);
export const hora = (iso) => fHora.format(new Date(iso));
export function dia(iso) {
  const d = new Date(iso), hoy = clave(new Date()), k = clave(d);
  if (k === hoy) return 'Hoy';
  if (k === clave(new Date(Date.now() - 864e5))) return 'Ayer';
  if (k === clave(new Date(Date.now() + 864e5))) return 'Mañana';
  return (k.slice(0, 4) === hoy.slice(0, 4) ? fDia : fDiaAno).format(d);
}
export const cuando = (iso) => (dia(iso) === 'Hoy' ? hora(iso) : `${dia(iso)}, ${hora(iso)}`);

/** Data sem hora, como a de entrega: meio-dia não muda de dia em nenhum fuso do Chile. */
export const diaSolo = (d) => dia(d + 'T12:00:00-04:00');
export const corta = (d) => d.split('-').reverse().join('-');

export const TIPO = { ENTRADA: 'Entrada', SALIDA: 'Salida', TRASLADO: 'Traslado', AJUSTE: 'Ajuste', CONTEO: 'Conteo' };
export const MOTIVO = {
  COMPRA: 'Compra', SALDO_INICIAL: 'Stock inicial', DEVOLUCION: 'Devolución de cliente',
  TRASLADO: 'Traslado', VENTA: 'Venta', CONSUMO: 'Consumo interno', MERMA: 'Merma', DEV_PROVEEDOR: 'Devolución a proveedor',
  ROTO: 'Se rompió o venció', PERDIDA: 'Se perdió o robaron', ERROR: 'Error al registrar',
  OTRO: 'Otro motivo', ANULACION: 'Anulación', CONTEO: 'Diferencia de conteo',
  TODO: 'Toda la bodega', CATEGORIA: 'Categoría', PASILLO: 'Pasillo',
};
/** Enquanto não fecha, a saída é um pedido e a entrada é uma compra. */
export const tituloDoc = (d) => `${(d.pendiente && { SALIDA: 'Pedido', ENTRADA: 'Compra' }[d.tipo]) || TIPO[d.tipo]} ${num(d.numero)}`;

// ------------------------------------------------------------ avisos e diálogos

export function avisar(texto, malo = false) {
  const el = h('div.aviso', { class: malo ? 'malo' : '' }, icono(malo ? 'ojo' : 'bien'), h('span', null, texto));
  const caja = document.getElementById('avisos');
  caja.replaceChildren(el);
  // Reabrir põe o aviso por cima do diálogo que estiver aberto.
  if (caja.showPopover) { if (caja.matches(':popover-open')) caja.hidePopover(); caja.showPopover(); }
  setTimeout(() => el.remove(), malo ? 7000 : 3500);
}

/** Trava o botão. Se a resposta demora, o próprio botão diz que está trabalhando. */
export function ocupado(boton, si, texto = 'Guardando…') {
  if (!boton) return;
  boton.disabled = si;
  clearTimeout(boton.reloj);
  delete boton.dataset.espera;
  if (si) boton.reloj = setTimeout(() => { boton.dataset.espera = texto; }, 500);
}

/** Roda f mostrando o erro na tela. Trava o botão enquanto espera. */
export async function intentar(boton, f, texto = 'Un momento…') {
  if (boton?.disabled) return undefined;
  ocupado(boton, true, texto);
  try {
    return await f();
  } catch (e) {
    if (!(e instanceof Falla)) throw e;
    if (e.estado !== 401) avisar(e.message, true);
    return undefined;
  } finally {
    ocupado(boton, false);
  }
}

/**
 * Abre um diálogo. `armar(cerrar)` devolve o conteúdo. Esc ou ✕ devolvem undefined.
 * Quem escaneia não olha a tela: o Enter do leitor não pode apertar um botão do diálogo.
 * `alLeer(codigo)` recebe o que se leu com ele aberto.
 */
export function dialogo(titulo, armar, alLeer = () => avisar('Responde esto antes de seguir leyendo.', true)) {
  return new Promise((listo) => {
    let valor, leido = '';
    const d = h('dialog', { onclose: () => { d.remove(); listo(valor); } });
    d.addEventListener('keydown', (ev) => {
      if (ev.target.matches('input, select')) return;
      if (ev.key.length === 1 && ev.key !== ' ' && !ev.ctrlKey && !ev.metaKey) { leido += ev.key; return; }
      if (ev.key === 'Enter' && leido.length > 2) {
        ev.preventDefault();
        ev.stopPropagation();
        alLeer(leido);
      }
      if (ev.key !== 'Shift') leido = '';
    }, true);
    const cerrar = (v) => { valor = v; d.close(); };
    d.setAttribute('aria-label', titulo);
    d.append(
      h('header', null, h('h2', null, titulo),
        h('button.quieto', { type: 'button', onclick: () => cerrar(), 'aria-label': 'Cerrar' }, icono('cerrar'))),
      h('div.cuerpo', null, armar(cerrar)));
    document.body.append(d);
    d.showModal();
  });
}

export const pregunta = (titulo, texto, si, no = 'Cancelar') =>
  dialogo(titulo, (cerrar) => [
    texto && h('p', null, texto),
    h('div.botones', null,
      h('button', { type: 'button', onclick: () => cerrar(false) }, no),
      h('button.principal', { type: 'button', onclick: () => cerrar(true) }, si)),
  ]);

// ------------------------------------------------------------ formulários

let _n = 0;
export function campo(nombre, control, ayuda) {
  const id = control.id || (control.id = 'c' + ++_n);
  const nota = ayuda && h('small', { id: id + 'n' }, ayuda);
  if (nota) control.setAttribute('aria-describedby', nota.id);
  return h('div.campo', null, h('label', { htmlFor: id }, nombre), control, nota);
}

/** Campo de número. `alCambiar(n)` recebe null se vazio e NaN se inválido. */
export function numero(valor, { alCambiar, decimales = true, costo = false, ...props } = {}) {
  const escribir = (n) => (n === null || n === undefined ? '' : (costo ? nfCosto : nf).format(n));
  const el = h('input.numero', {
    type: 'text', inputMode: decimales ? 'decimal' : 'numeric', autocomplete: 'off', value: escribir(valor),
    onfocus: () => el.select(),
    oninput: () => { el.classList.toggle('mal', Number.isNaN(el.leer())); alCambiar?.(el.leer()); },
    onblur: () => { if (!Number.isNaN(el.leer())) el.value = escribir(el.leer()); },
    ...props,
  });
  el.leer = () => {
    const n = leer(el.value);
    return n !== null && (n < 0 || (!decimales && n % 1)) ? NaN : n;
  };
  el.poner = (n) => { el.value = escribir(n); el.classList.remove('mal'); };
  return el;
}

export function elegir(opciones, valor, props) {
  const s = h('select', props, opciones.map(([v, t]) => h('option', { value: v }, t)));
  s.value = valor ?? '';
  return s;
}

/** Formulário em diálogo. Só fecha quando o servidor aceita. */
export function formulario(titulo, campos, valores, guardar, boton = 'Guardar') {
  return dialogo(titulo, (cerrar) => {
    const controles = {};
    const error = h('p.error', { hidden: true, role: 'alert' });
    const btn = h('button.principal', { type: 'submit' }, boton);
    const f = h('form', {
      noValidate: true,
      onsubmit: async (ev) => {
        ev.preventDefault();
        if (btn.disabled) return;
        ocupado(btn, true);
        error.hidden = true;
        const datos = {};
        try {
          for (const [k, c] of Object.entries(controles)) {
            datos[k] = c.leer ? c.leer() : c.type === 'checkbox' ? c.checked : c.value;
            if (Number.isNaN(datos[k])) { c.focus(); throw new Falla('Revisa el número.'); }
          }
          cerrar(await guardar(datos));
        } catch (e) {
          if (!(e instanceof Falla)) throw e;
          error.textContent = e.message;
          error.hidden = false;
        } finally {
          ocupado(btn, false);
        }
      },
    }, campos.map((c) => {
      const v = valores?.[c.k];
      if (c.si_no) {
        controles[c.k] = h('input', { type: 'checkbox', checked: v ?? c.inicial ?? false });
        return h('label.opcion', null, controles[c.k], h('span', null, c.nombre, c.ayuda && h('small', null, c.ayuda)));
      }
      controles[c.k] = c.numero ? numero(v) : c.opciones ? elegir(c.opciones, v ?? c.inicial)
        : h('input', { type: c.tipo || 'text', value: v ?? '', autocomplete: c.auto || 'off', inputMode: c.teclado || '', maxLength: c.maximo || 160 });
      return campo(c.nombre, controles[c.k], c.ayuda);
    }), error, h('div.botones', null, h('button', { type: 'button', onclick: () => cerrar() }, 'Cancelar'), btn));
    return f;
  });
}

// ------------------------------------------------------------ pedaços de tela

export function cabeza(titulo, { volver, acciones, bajo } = {}) {
  return h('header.cabeza', null,
    volver && h('a.quieto', { href: volver, 'aria-label': 'Volver' }, icono('volver')),
    h('div', null, h('h1', null, titulo), bajo && h('p', null, bajo)),
    acciones && h('div.acciones', null, acciones));
}

export const vacio = (titulo, texto, ...acciones) =>
  h('div.vacio', null, h('h2', null, titulo), texto && h('p', null, texto), acciones.length > 0 && h('div.botones', null, acciones));

/** Lista curta de lotes. `n` nulo não mostra quantidade. */
export const etiquetaLotes = (lotes, hoy, avisa = 0) => lotes.length > 0 && h('div.lotes', null, lotes.map(([lote, vence, n]) =>
  h('span.lote', { class: !vence ? '' : vence < hoy ? 'vencido' : avisa && vence <= clave(new Date(Date.now() + avisa * 864e5)) ? 'vence' : '' },
    h('b', null, lote || 'sin lote'), vence && ` ${vence < hoy ? 'venció' : 'vence'} ${corta(vence)}`, n !== null && n !== undefined && ` · ${num(n)}`)));

/** Etiqueta da estante: o corredor (o que vem antes do primeiro guion) vai na cabeça, com uma de seis cores. */
export function letrero(ubicacion) {
  if (!ubicacion) return ubicacion;
  const [pasillo, ...resto] = ubicacion.split('-');
  const color = [...pasillo.trim().toUpperCase()].reduce((s, c) => s + c.codePointAt(0), 0) % 6;
  return h('span.letrero', { title: 'Ubicación', data: { pasillo: color } }, h('i', null, pasillo),
    resto.length > 0 && [h('span.oculto', null, '-'), resto.join('-')]);
}

/** Lista com «Ver más». `traer(pagina)` devolve {filas, hay_mas}. */
export async function listaLarga(traer, fila, alVacio, envoltura = h('div.lista')) {
  const caja = h('div');
  let pagina = 0;
  const mas = h('button.ancho', { type: 'button', onclick: () => intentar(mas, poner) }, 'Ver más');
  async function poner() {
    const r = await traer(pagina++);
    envoltura.append(...r.filas.flatMap(fila));
    mas.hidden = !r.hay_mas;
    if (pagina === 1 && !r.filas.length) caja.replaceChildren(alVacio());
  }
  caja.append(envoltura, mas);
  await poner();
  return caja;
}

export const uuid = () => crypto.randomUUID?.() ??
  '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
    (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
