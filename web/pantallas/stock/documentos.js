// Tudo que entrou, saiu e foi ajustado, do mais novo ao mais velho.
import { h } from '../../base/elementos.js';
import { estado } from '../../base/estado.js';
import { dia } from '../../base/formato.js';
import { cabeza, listaFiltrada, listaLarga, vacio } from '../../base/partes.js';
import { api } from '../../base/servidor.js';
import { conRespaldo } from '../../local/ciclo.js';
import { abiertosDeAqui } from '../../local/cola.js';
import { tablaDocs } from '../comun.js';

const ESTADOS = ['pendientes', 'revisar']; // os outros filtros são tipos de documento
const filtros = () => [['', 'Todos'], estado.empresa.usa_pedidos && ['pendientes', 'Pendientes'], ['revisar', 'Por revisar'], ['ENTRADA', 'Entradas'],
  ['SALIDA', 'Salidas'], ['TRASLADO', 'Traslados'], ['AJUSTE', 'Ajustes'], ['CONTEO', 'Conteos']].filter(Boolean);

const nada = (texto, filtro) => (filtro === 'revisar' ? vacio('Nada por revisar')
  : filtro === 'pendientes' ? vacio('Nada pendiente', 'Aquí quedan los pedidos por preparar y las compras por llegar.')
    : vacio('Sin documentos', texto || filtro ? 'Nada coincide con lo que buscas.' : 'Aquí aparecen las entradas, salidas y ajustes.'));

function lista(texto, filtro) {
  const pendientes = filtro === 'pendientes', p = new URLSearchParams();
  if (texto) p.set('q', texto);
  if (filtro) p.set(ESTADOS.includes(filtro) ? 'filtro' : 'tipo', filtro);
  const traer = (pagina) => {
    const pedir = () => api('GET', `documentos?${p}&pagina=${pagina}`);
    return pendientes ? conRespaldo(pedir, () => ({ filas: abiertosDeAqui(), hay_mas: false })) : pedir();
  };
  let ultimo = '';
  const { nodo, fila } = tablaDocs({ porDia: !pendientes });
  const porDia = (d) => {
    const g = dia(d.fecha);
    return g === ultimo ? fila(d) : [h('h3.solo-movil', null, ultimo = g), fila(d)];
  };
  return listaLarga(traer, pendientes ? fila : porDia, () => nada(texto, filtro), nodo, ['documento', 'documentos']);
}

export const documentos = async ({ q }) => h('div', null, cabeza('Documentos', { dibujo: 'documentos' }), await listaFiltrada({
  ruta: 'documentos', q, filtros: filtros(), marcador: 'Número, contacto o factura', nombre: 'Buscar documentos', mostrar: lista,
}));
