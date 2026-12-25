// Tudo que entrou, saiu e foi ajustado, do mais novo ao mais velho.
import { h } from '../../base/elementos.js';
import { estado } from '../../base/estado.js';
import { dia } from '../../base/formato.js';
import { t } from '../../base/idioma.js';
import { cabeza, listaFiltrada, listaLarga, vacio } from '../../base/partes.js';
import { api } from '../../base/servidor.js';
import { conRespaldo } from '../../local/ciclo.js';
import { abiertosDeAqui } from '../../local/cola.js';
import { botonExportar, tablaDocs } from '../comun.js';

const ESTADOS = ['pendientes', 'revisar']; // os outros filtros são tipos de documento
const filtros = () => [['', t('Todos')], estado.empresa.usa_pedidos && ['pendientes', t('Pendientes')], ['revisar', t('Por revisar')], ['ENTRADA', t('Entradas')],
  ['SALIDA', t('Salidas')], ['TRASLADO', t('Traslados')], ['AJUSTE', t('Ajustes')], ['CONTEO', t('Conteos')]].filter(Boolean);

const nada = (texto, filtro) => (filtro === 'revisar' ? vacio(t('Nada por revisar'))
  : filtro === 'pendientes' ? vacio(t('Nada pendiente'), t('Aquí quedan los pedidos por preparar y las compras por llegar.'))
    : vacio(t('Sin documentos'), texto || filtro ? t('Nada coincide con lo que buscas.') : t('Aquí aparecen las entradas, salidas y ajustes.')));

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

export const documentos = async ({ q }) => h('div', null, cabeza(t('Documentos'), {
  dibujo: 'documentos', acciones: botonExportar('documentos', (f) => (f === 'pendientes' ? { estado: 'PENDIENTE', periodo: '' } : f === 'revisar' ? { ver: f, periodo: '' } : { tipo: f, periodo: '' })),
}), await listaFiltrada({
  ruta: 'documentos', q, filtros: filtros(), marcador: t('Número, contacto o factura'), nombre: t('Buscar documentos'), mostrar: lista,
}));
