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

/** Teclas desta tela: { F10: registrar }. Com um diálogo aberto, não valem. */
export const atajos = (zona, teclas) => escuchar(zona, 'keydown', (ev) => {
  if (!teclas[ev.key] || document.querySelector('dialog[open]')) return;
  // Sem isto, o mesmo Esc fecharia a pergunta que acabou de abrir.
  ev.preventDefault();
  teclas[ev.key]();
});

/** No computador o foco volta sozinho ao campo. No celular isso abriria o teclado. */
export const conRaton = () => matchMedia('(pointer: fine)').matches;
