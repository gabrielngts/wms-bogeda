// Lista de produtos.
import { h, icono } from '../../base/elementos.js';
import { estado, mueve } from '../../base/estado.js';
import { num, pesos } from '../../base/formato.js';
import { cabeza, letrero, listaFiltrada, listaLarga, vacio } from '../../base/partes.js';
import { api, enBodega, red } from '../../base/servidor.js';
import { tabla } from '../../base/tabla.js';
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
  const { nodo, fila } = tablaProductos();
  return [notaGuardado(), await listaLarga(
    (pagina) => conRespaldo(() => api('GET', enBodega(`productos?${p}&pagina=${pagina}`)), () => buscarAqui(texto, filtro, pagina)),
    fila, () => nada(texto, filtro), nodo, ['producto', 'productos'])];
}
/** Leitor físico no campo de busca: o código abre a ficha. */
async function porLector(texto) {
  const p = porCodigo(texto) || (!red.sinSenal && await api('GET', enBodega('codigo/' + encodeURIComponent(texto))).catch(() => null));
  return p && (() => ir('productos/' + p.id));
}

export const productos = async ({ q }) => h('div', null,
  cabeza('Productos', { dibujo: 'productos', acciones: mueve() && h('a.boton.principal', { href: '#/productos/nuevo' }, icono('mas1'), 'Nuevo') }),
  await listaFiltrada({
    ruta: 'productos', q, filtros: filtros(), marcador: 'Nombre, SKU, categoría o código', nombre: 'Buscar productos',
    data: { lector: '' }, mostrar: lista, alEnter: porLector,
  }));

const falta = (p) => (p.disponible <= 0 ? 'sin stock' : p.bajo ? 'bajo mínimo' : '');
const tablaProductos = () => tabla([
  ['Producto', (p) => p.nombre, '', 'minmax(150px, 4fr)'],
  ['SKU', (p) => p.sku],
  ['Categoría', (p) => p.categoria, 'solo-pc', 'minmax(80px, 1fr)'],
  ['Ubicación', (p) => letrero(p.ubicacion)],
  ['Mínimo', (p) => (p.minimo ? num(p.minimo) : ''), 'solo-pc numero'],
  ['Precio', (p) => (p.precio ? pesos(p.precio) : ''), 'solo-pc numero'],
  ...(estado.bodegas.length > 1 ? [['Otras bodegas', (p) => (p.en_otras ? num(p.en_otras) : ''), 'solo-pc numero']] : []),
  ['Estado', (p) => falta(p) && h('span.estado', { class: p.disponible <= 0 ? 'malo' : 'medio' }, falta(p)), 'solo-pc'],
  ['Disponible', (p) => [h('b.cifra', { class: falta(p) ? 'rojo' : '' }, num(p.disponible)),
    falta(p) ? h('small.rojo.solo-movil', null, falta(p)) : p.en_otras > 0 && h('small.solo-movil', null, `${num(p.en_otras)} en otra bodega`)], 'fin'],
], (p) => ({ href: '#/productos/' + p.id }));
