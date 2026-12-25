// Criar elementos da página e os ícones.

/** h('button.principal', {onclick}, 'texto', hijo, [hijos]). Um botão só envia o formulário se diz type: 'submit'. */
export function h(tag, props, ...hijos) {
  const [nombre, ...clases] = tag.split('.');
  const el = document.createElement(nombre);
  if (nombre === 'button') el.type = 'button';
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
  contactos: 'M4 5h16v14H4zM9 12.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4M6 16.5c.5-1.7 1.6-2 3-2s2.5.3 3 2M15 9.5h2.5M15 13.5h2.5',
  importar: 'M6 3h8l5 5v13H6zM12.5 9.5v7M9 13.5l3.5 3.5 3.5-3.5',
  bodegas: 'M3 21V9.5L12 4l9 5.5V21M7.5 21v-8h9v8M7.5 17h9',
  usuarios: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2.5 20c0-3.6 2.8-5 6.5-5s6.5 1.4 6.5 5M16.5 4.4a3.5 3.5 0 0 1 0 6.3M18.5 15.4c2 .7 3 2.2 3 4.6',
  integrar: 'M9 4v5M15 4v5M6 9h12v3a6 6 0 0 1-12 0zM12 18v3',
  informes: 'M4 20.5h16M7 17v-6M12 17V5M17 17V9',
  columnas: 'M4 5h16v14H4zM9.5 5v14M14.5 5v14',
  filtro: 'M4 5h16l-6 7.5V19l-4-2v-4.5z',
  empresa: 'M4 21V4h10v17M14 10h6v11M2.5 21h19M7.5 8.5h3M7.5 12.5h3M7.5 16.5h3',
  persona: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21c0-4 3.5-6 8-6s8 2 8 6',
  menu: 'M4 5h16v14H4zM9.5 5v14',
  copiar: 'M9 9h11v11H9zM15 9V4H4v11h5',
  etiquetas: 'M3.5 12.5V4h8.5l8.5 8.5-8.5 8.5zM8 8v.5',
  teclado: 'M3 6h18v12H3zM7 10v.5M12 10v.5M17 10v.5M8 14h8',
  mensaje: 'M4 5h16v11H10l-6 4.5z',
  consultor: 'M4 4h16v12H10l-6 4.5zM10 8.6a2 2 0 1 1 2.8 1.8c-.5.3-.8.6-.8 1.1M12 13.4v.4',
  irse: 'M14 4H5v16h9M10 12h11M17 8l4 4-4 4',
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

/** Escuta na janela só enquanto `zona` está na tela. */
export function escuchar(zona, evento, f) {
  const oir = (ev) => { if (zona.isConnected) f(ev); else removeEventListener(evento, oir); };
  addEventListener(evento, oir);
}

/**
 * A tecla com o nome que o app usa. Num notebook as F mudam o volume ou o brilho e não chegam ao navegador:
 * cada uma tem outra que sempre chega. Alt+1 é F2, Ctrl+Enter é F10.
 */
export function teclaDe(ev) {
  const ctrl = ev.ctrlKey || ev.metaKey;
  if (ev.key === 'Enter' && ctrl !== ev.altKey) return ctrl ? 'F10' : 'F9';
  if (!ev.altKey && !ctrl) return ev.key;
  return (!ctrl && { Digit1: 'F2', Digit2: 'F4', Digit3: 'F6', Digit4: 'F8' }[ev.code]) || '';
}

/** Teclas desta tela: { F10: registrar }. Com um diálogo aberto, não valem. */
export const atajos = (zona, teclas) => escuchar(zona, 'keydown', (ev) => {
  const f = teclas[teclaDe(ev)];
  if (!f || document.querySelector('dialog[open]')) return;
  // Sem isto, o mesmo Esc fecharia a pergunta que acabou de abrir.
  ev.preventDefault();
  f();
});

/** No computador o foco volta sozinho ao campo. No celular isso abriria o teclado. */
export const conRaton = () => matchMedia('(pointer: fine)').matches;
