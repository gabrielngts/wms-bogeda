// Um campo só para leitor e busca. O leitor USB ou Bluetooth digita o código e aperta Enter.
import { api, dialogo, enBodega, Falla, avisar, h, icono, letrero, mueve, num, numero, campo, intentar } from './piezas.js';

/**
 * alElegir(producto, factor, codigo) recebe o produto achado.
 * `crear(codigo)` é o que fazer quando a pessoa quer criar o produto do código lido.
 */
export function buscador({ alElegir, crear, texto = 'Busca un producto o lee su código', soloLista = false }) {
  const cola = [];
  let trabajando = false, espera, turno = 0, filas = [], marcada = -1;
  const lista = h('ul.sugerencias', { hidden: true, role: 'listbox' });
  const input = h('input', {
    type: 'search', placeholder: texto, 'aria-label': texto, autocomplete: 'off', enterKeyHint: 'search',
    data: { lector: '' }, autocapitalize: 'off', spellcheck: false,
    oninput: () => {
      clearTimeout(espera);
      const q = input.value.trim();
      if (!q) return cerrar();
      espera = setTimeout(() => sugerir(q), 180);
      return undefined;
    },
    onkeydown: (ev) => {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        if (!filas.length) return;
        ev.preventDefault();
        marcar((marcada + (ev.key === 'ArrowDown' ? 1 : -1) + filas.length) % filas.length);
      } else if (ev.key === 'Escape' && !lista.hidden) {
        ev.stopPropagation();
        cerrar();
      } else if (ev.key === 'Enter') {
        ev.preventDefault();
        clearTimeout(espera);
        if (marcada >= 0) return elegido(filas[marcada]);
        const q = input.value.trim();
        input.value = '';
        cerrar();
        if (q) { cola.push(q); trabajar(); }
      }
      return undefined;
    },
    onblur: () => setTimeout(() => { if (!caja.contains(document.activeElement)) cerrar(); }, 150),
  });
  const caja = h('div.buscador', null, icono('codigo'), input, lista);

  function cerrar() {
    turno++;
    filas = [];
    marcada = -1;
    lista.hidden = true;
    lista.replaceChildren();
  }
  function marcar(i) {
    marcada = i;
    [...lista.children].forEach((li, j) => li.setAttribute('aria-selected', j === i));
    lista.children[i]?.scrollIntoView({ block: 'nearest' });
  }
  const pedir = async (q) => (await api('GET', enBodega('productos?q=' + encodeURIComponent(q)))).filas;

  function elegido(p) {
    input.value = '';
    cerrar();
    alElegir(p, 1, '');
  }
  async function sugerir(q) {
    const mio = ++turno;
    try {
      const r = await pedir(q);
      if (mio !== turno) return;
      mostrar(r.slice(0, 8));
    } catch (e) {
      if (!(e instanceof Falla)) throw e;
    }
  }
  function mostrar(r) {
    filas = r;
    marcada = -1;
    lista.hidden = false;
    lista.replaceChildren(...(r.length ? r.map((p) => h('li', {
      role: 'option', onpointerdown: (ev) => ev.preventDefault(), onclick: () => elegido(p),
    }, h('span', null, h('b', null, p.nombre), h('small', null, p.sku, ' ', letrero(p.ubicacion))),
    h('span.cifra', { class: p.disponible <= 0 ? 'rojo' : '' }, num(p.disponible))))
      : [h('li.nada', null, 'Ningún producto con ese nombre.')]));
  }

  async function trabajar() {
    if (trabajando) return;
    trabajando = true;
    try {
      while (cola.length) {
        const q = cola.shift();
        try {
          await resolver(q);
        } catch (e) {
          if (!(e instanceof Falla)) throw e;
          if (e.estado !== 401) avisar(e.message, true);
        }
      }
    } finally {
      trabajando = false;
    }
  }
  async function resolver(q) {
    if (!soloLista) {
      try {
        const p = await api('GET', enBodega('codigo/' + encodeURIComponent(q)));
        return alElegir(p, p.factor, q);
      } catch (e) {
        if (e.codigo !== 'codigo_nuevo') throw e;
      }
    }
    const r = await pedir(q);
    if (r.length === 1) return alElegir(r[0], 1, '');
    if (r.length) {
      if (!input.value && !cola.length) { input.value = q; mostrar(r.slice(0, 8)); }
      return undefined;
    }
    if (soloLista || !mueve()) return avisar(`No encontré «${q}».`, true);
    return codigoNuevo(q);
  }

  async function codigoNuevo(q) {
    const que = await dialogo('Código nuevo', (listo) => [
      h('p', null, `«${q}» no está registrado.`),
      h('div.pila', null,
        h('button.principal', { type: 'button', onclick: () => listo('crear') }, 'Crear producto'),
        h('button', { type: 'button', onclick: () => listo('sumar') }, 'Agregarlo a uno que ya existe')),
    ]);
    if (que === 'crear') return crear(q);
    if (que !== 'sumar') return undefined;
    const r = await agregarCodigo(q);
    return r && alElegir(r.producto, r.factor, q);
  }
  caja.enfocar = () => input.focus();
  return caja;
}

/** Liga um código a um produto que já existe. */
function agregarCodigo(codigo) {
  return dialogo(`Agregar ${codigo}`, (listo) => {
    const paso = h('div');
    const elegirProducto = () => paso.replaceChildren(
      h('p', null, '¿De qué producto es este código?'),
      buscador({ texto: 'Nombre o SKU', soloLista: true, alElegir: pedirFactor }));
    function pedirFactor(p) {
      const n = numero(1);
      const btn = h('button.principal', { type: 'submit' }, 'Agregar código');
      paso.replaceChildren(h('form', {
        noValidate: true,
        onsubmit: (ev) => {
          ev.preventDefault();
          intentar(btn, async () => {
            const f = n.leer();
            if (!(f > 0)) throw new Falla('Escribe cuántas unidades trae.');
            const ficha = await api('GET', `productos/${p.id}`);
            await api('PATCH', `productos/${p.id}`, { codigos: [...ficha.codigos, { codigo, factor: f }] });
            listo({ producto: p, factor: f });
          });
        },
      }, h('p', null, h('b', null, p.nombre)),
      campo('¿Cuántas unidades trae?', n, 'Pon 1 si es el producto suelto, o 12 si es una caja de 12.'),
      h('div.botones', null, h('button', { type: 'button', onclick: elegirProducto }, 'Elegir otro'), btn)));
      n.focus();
    }
    elegirProducto();
    return paso;
  });
}
