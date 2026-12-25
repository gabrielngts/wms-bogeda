// Lista de produtos. No PC a mesma linha vira tabela.
import { h, icono } from '../../base/elementos.js';
import { estado, mueve } from '../../base/estado.js';
import { num, pesos } from '../../base/formato.js';
import { cabeza, letrero, listaFiltrada, listaLarga, titulos, vacio } from '../../base/partes.js';
import { api, enBodega, red } from '../../base/servidor.js';
import { buscarAqui, porCodigo } from '../../local/catalogo.js';
import { conRespaldo } from '../../local/ciclo.js';
import { ir } from '../../marco/navegacion.js';
import { notaGuardado } from '../comun.js';

const filtros = () => [['', 'Todos'], ['bajo', 'Bajo mínimo'], ['sin', 'Sin stock'], estado.empresa.usa_lotes && ['vence', 'Por vencer'],
  ['inactivos', 'Desactivados']].filter(Boolean);

const nada = (texto, filtro) => (texto || filtro
  ? vacio('Nada por aquí', texto ? `Ningún producto coincide con «${texto}».` : 'Ningún producto en este filtro.')
  : vacio('Todavía no hay productos', 'Solo necesitas el nombre para empezar.',
    mueve() && h('a.boton.principal', { href: '#/productos/nuevo' }, 'Crear producto')));

async function lista(texto, filtro) {
  const p = new URLSearchParams();
  if (texto) p.set('q', texto);
  if (filtro) p.set('filtro', filtro);
  const nodo = await listaLarga(
    (pagina) => conRespaldo(() => api('GET', enBodega(`productos?${p}&pagina=${pagina}`)), () => buscarAqui(texto, filtro, pagina)),
    fila, () => nada(texto, filtro),
    h('div.lista.tabla-productos', null, titulos('Producto', 'SKU', 'Ubicación', 'Mínimo', 'Precio', 'Disponible')));
  return [notaGuardado(), nodo];
}
/** Leitor físico no campo de busca: o código abre a ficha. */
async function porLector(texto) {
  const p = porCodigo(texto) || (!red.sinSenal && await api('GET', enBodega('codigo/' + encodeURIComponent(texto))).catch(() => null));
  return p && (() => ir('productos/' + p.id));
}

export const productos = async ({ q }) => h('div', null,
  cabeza('Productos', { acciones: mueve() && h('a.boton', { href: '#/productos/nuevo' }, icono('mas1'), 'Nuevo') }),
  await listaFiltrada({
    ruta: 'productos', q, filtros: filtros(), marcador: 'Nombre, SKU, categoría o código', nombre: 'Buscar productos',
    data: { lector: '' }, mostrar: lista, alEnter: porLector,
  }));

function fila(p) {
  const falta = p.disponible <= 0 ? 'sin stock' : p.bajo ? 'bajo mínimo' : '';
  return h('a.fila', { href: '#/productos/' + p.id },
    h('span.nombre', null, h('b', null, p.nombre), p.categoria && h('small.solo-pc', null, p.categoria)),
    h('span.sku', null, p.sku),
    h('span.ubi', null, letrero(p.ubicacion)),
    h('span.min', null, p.minimo ? num(p.minimo) : ''),
    h('span.precio', null, p.precio ? pesos(p.precio) : ''),
    h('span.disp', null,
      h('b.cifra', { class: falta ? 'rojo' : '' }, num(p.disponible)),
      falta ? h('small.rojo', null, falta) : p.en_otras > 0 && h('small', null, `${num(p.en_otras)} en otra bodega`)));
}
