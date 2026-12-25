// Lista de produtos. No PC a mesma linha vira tabela.
import { api, cabeza, cuando, enBodega, estado, fecha, h, hoy, icono, letrero, listaLarga, mueve, num, pesos, red, vacio } from '../piezas.js';
import { buscarAqui, conRespaldo, local, porCodigo } from '../local.js';
import { ir } from '../app.js';

const FILTROS = [['', 'Todos'], ['bajo', 'Bajo mínimo'], ['sin', 'Sin stock'], ['vence', 'Por vencer'], ['inactivos', 'Desactivados']];

export async function productos({ q }) {
  let texto = q.get('q') || '', filtro = q.get('filtro') || '', turno = 0, espera;
  const zona = h('div');
  const input = h('input', {
    type: 'search', value: texto, placeholder: 'Nombre, SKU, categoría o código', 'aria-label': 'Buscar productos',
    autocomplete: 'off', data: { lector: '' },
    oninput: () => { clearTimeout(espera); espera = setTimeout(cargar, 200); },
    onkeydown: async (ev) => {
      if (ev.key !== 'Enter' || !input.value.trim()) return;
      clearTimeout(espera);
      const mio = turno;
      const p = porCodigo(input.value.trim()) || (!red.sinSenal && await api('GET', enBodega('codigo/' + encodeURIComponent(input.value.trim()))).catch(() => null));
      if (p && mio === turno) ir('productos/' + p.id);
      else cargar();
    },
  });
  const chips = h('div.fichas', { role: 'group', 'aria-label': 'Filtro' }, FILTROS.filter(([v]) => v !== 'vence' || estado.empresa.usa_lotes).map(([v, t]) =>
    h('button', { type: 'button', 'aria-pressed': String(v === filtro), onclick: (ev) => {
      filtro = v;
      [...chips.children].forEach((b) => b.setAttribute('aria-pressed', String(b === ev.currentTarget)));
      cargar();
    } }, t)));

  async function cargar() {
    const mio = ++turno;
    texto = input.value.trim();
    const p = new URLSearchParams();
    if (texto) p.set('q', texto);
    if (filtro) p.set('filtro', filtro);
    // Guarda a busca no endereço: voltar da ficha traz a mesma lista.
    if (location.hash.startsWith('#/productos') && !/productos\/./.test(location.hash)) {
      history.replaceState(history.state, '', '#/productos' + (p.size ? '?' + p : ''));
    }
    const lista = h('div.lista.tabla-productos', null, h('div.titulos', { 'aria-hidden': 'true' },
      ['Producto', 'SKU', 'Ubicación', 'Mínimo', 'Precio', 'Disponible'].map((t) => h('span', null, t))));
    const nodo = await listaLarga(
      (pagina) => {
        p.set('pagina', pagina);
        return conRespaldo(() => api('GET', enBodega('productos?' + p)), () => buscarAqui(texto, filtro, pagina));
      },
      fila, sinNada, lista);
    if (mio !== turno) return;
    zona.replaceChildren(...[red.sinSenal && h('p.nota.guardado', { data: { guardado: '' } }, `Sin señal. Stock de ${cuando(local.hora)}.`), nodo].filter(Boolean));
  }
  const sinNada = () => (texto || filtro
    ? vacio('Nada por aquí', texto ? `Ningún producto coincide con «${texto}».` : 'Ningún producto en este filtro.')
    : vacio('Todavía no hay productos', 'Solo necesitas el nombre para empezar.',
      mueve() && h('a.boton.principal', { href: '#/productos/nuevo' }, 'Crear producto')));

  await cargar();
  return h('div', null,
    cabeza('Productos', { acciones: mueve() && h('a.boton', { href: '#/productos/nuevo' }, icono('mas1'), 'Nuevo') }),
    h('div.filtros', null, h('div.buscador', null, icono('buscar'), input), chips),
    zona);
}

function fila(p) {
  const estadoStock = p.disponible <= 0 ? 'sin stock' : p.bajo ? 'bajo mínimo' : '';
  return h('a.fila', { href: '#/productos/' + p.id },
    h('span.nombre', null, h('b', null, p.nombre), p.vence && h('small.rojo.vence', null, `${p.vence < hoy() ? 'venció' : 'vence'} el ${fecha(p.vence)}`),
      p.categoria && h('small.solo-pc', null, p.categoria)),
    h('span.sku', null, p.sku),
    h('span.ubi', null, letrero(p.ubicacion)),
    h('span.min', null, p.minimo ? num(p.minimo) : ''),
    h('span.precio', null, p.precio ? pesos(p.precio) : ''),
    h('span.disp', null,
      h('b.cifra', { class: estadoStock ? 'rojo' : '' }, num(p.disponible)),
      estadoStock ? h('small.rojo', null, estadoStock) : p.en_otras > 0 && h('small', null, `${num(p.en_otras)} en otra bodega`)));
}
