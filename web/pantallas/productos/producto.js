// Ficha e histórico de um produto.
import { h, icono } from '../../base/elementos.js';
import { esAdmin, estado, mueve } from '../../base/estado.js';
import { conSigno, dia, hora, juntar, MEDIDA, MOTIVO, num, pesos, tituloDoc, varios } from '../../base/formato.js';
import { cabeza, etiquetaLotes, letrero, listaLarga, vacio } from '../../base/partes.js';
import { api } from '../../base/servidor.js';
import { hoy } from '../../local/almacen.js';
import { fichaDeAqui } from '../../local/catalogo.js';
import { conRespaldo } from '../../local/ciclo.js';
import { filaQueSigue, notaGuardado } from '../comun.js';

export async function producto({ arg }) {
  const p = await conRespaldo(() => api('GET', 'productos/' + arg), () => fichaDeAqui(arg));
  const aqui = p.stock.find((s) => s.bodega === estado.bodega.id);
  const otras = p.stock.filter((s) => s !== aqui && (s.tipo === 'NORMAL' || s.fisico > 0));
  const dato = (t, v, malo) => h('div', null, h('dt', null, t), h('dd', { class: malo ? 'rojo' : '' }, v));
  const registra = mueve() && p.activo, varias = estado.bodegas.length > 1, danados = estado.danados;

  return h('div.ficha', null,
    cabeza(p.nombre, {
      volver: '#/productos', bajo: juntar(p.sku, p.categoria),
      acciones: mueve() && h('a.boton', { href: `#/productos/${p.id}/editar` }, 'Editar'),
    }),
    notaGuardado(),
    !p.activo && h('p.cinta', null, 'Producto desactivado. No aparece en entradas ni salidas.'),
    h('div.placa', null,
      h('div', null,
        h('span', null, `Disponible en ${aqui.nombre}`),
        h('strong', { class: aqui.disponible <= 0 ? 'sin' : '' }, num(aqui.disponible)),
        h('span', null, p.unidad === 'UN' ? '' : MEDIDA[p.unidad][1])),
      letrero(aqui.ubicacion)),
    (aqui.minimo > 0 || aqui.maximo > 0) && nivel(aqui),
    registra && h('div.dos', null,
      h('a.boton.entra', { href: '#/entrada?agregar=' + p.id }, icono('entrada'), 'Entrada'),
      h('a.boton.sale', { href: '#/salida?agregar=' + p.id }, icono('salida'), 'Salida')),
    h('dl.datos', null,
      p.precio > 0 && dato('Precio con IVA', pesos(p.precio)),
      esAdmin() && dato('Costo promedio', p.costo ? pesos(p.costo) : 'sin costo'),
      p.margen !== null && p.margen !== undefined && dato('Margen', `${num(p.margen)}%`, p.margen < 0),
      p.dias !== null && dato('Al ritmo actual', p.dias < 1 ? 'dura menos de 1 día' : `dura ${varios(p.dias, 'día', 'días')}`, p.dias < 3),
      esAdmin() && p.valor > 0 && dato('Vale en total', pesos(p.valor)),
      p.proveedor && mueve() && dato('Proveedor', p.proveedor.nombre)),
    (otras.length > 0 || p.lotes.length > 0 || aqui.reservado > 0 || aqui.por_llegar > 0 || aqui.vencido > 0) && h('section', null,
      h('h2', null, 'Dónde está'),
      h('div.lista', null, [aqui, ...otras].map((s) => lugar(p, s, s === aqui)))),
    h('section', null, h('div.lista', null,
      filaQueSigue({ href: `#/productos/${p.id}/historial` }, 'Historial de movimientos'),
      registra && danados && filaQueSigue({ href: `#/traslado?agregar=${p.id}${varias ? '' : `&a=${danados.id}`}` },
        varias ? 'Mover a otra bodega' : `Mover a ${danados.nombre}: ya no se puede vender`),
      estado.empresa.puede_ajustar && filaQueSigue({ href: `#/productos/${p.id}/ajustar` }, 'Ajustar: la cantidad no calza con la real'),
      h('div.fila.arriba', null, h('span.crece', null, 'Códigos de barra'),
        h('span.codigos', null, p.codigos.length
          ? p.codigos.map((c) => h('span', null, c.codigo, c.factor !== 1 && h('small', null, ` trae ${num(c.factor)}`)))
          : h('small', null, 'ninguno'))))));
}

/** O que há em uma bodega, e em que lotes. */
const lugar = (p, s, aqui) => h('div.fila', null,
  h('span.crece', null, h('b', null, s.nombre), ' ', letrero(s.ubicacion),
    h('small', null, juntar(
      aqui && s.fisico !== s.disponible && `${num(s.disponible)} disponibles`, s.reservado > 0 && `${num(s.reservado)} reservadas`,
      s.por_llegar > 0 && `${num(s.por_llegar)} por llegar`, s.vencido > 0 && `${num(s.vencido)} vencidas`, s.tipo === 'DANADOS' && 'no se vende')),
    etiquetaLotes(p.lotes.filter((l) => l.bodega === s.bodega).map((l) => [l.lote, l.vencimiento, l.cantidad]), hoy(), estado.empresa.dias_aviso)),
  h('span.cifra', { class: s.fisico < 0 ? 'rojo' : '' }, num(s.fisico)));

/** Barra de 0 ao máximo, com o risco do mínimo. */
function nivel(s) {
  const tope = Math.max(s.maximo, s.minimo * 2, s.disponible, 1);
  const barra = h('i'), raya = h('b');
  barra.style.width = `${Math.max(0, Math.min(100, (s.disponible / tope) * 100))}%`;
  raya.style.left = `${(s.minimo / tope) * 100}%`;
  const bajo = s.minimo > 0 && s.disponible + s.por_llegar <= s.minimo;
  const falta = s.maximo > 0 ? s.maximo - s.disponible - s.por_llegar : 0;
  return h('div.nivel', { class: bajo ? 'bajo' : '' },
    h('div.barra', { 'aria-hidden': 'true' }, barra, s.minimo > 0 && raya),
    h('p', null, juntar(s.minimo > 0 && `Mínimo ${num(s.minimo)}`, s.maximo > 0 && `Máximo ${num(s.maximo)}`),
      bajo && h('b', null, falta > 0 ? ` · Faltan ${num(falta)} para llenar` : ' · Hay que reponer')));
}

// ------------------------------------------------------------ histórico

export async function historial({ arg }) {
  let ultimo = '';
  const porDia = (m) => {
    const g = dia(m.fecha), f = movimiento(m);
    return g === ultimo ? f : [h('h3', null, ultimo = g), f];
  };
  const [p, lista] = await Promise.all([
    api('GET', 'productos/' + arg),
    listaLarga((pagina) => api('GET', `productos/${arg}/historial?pagina=${pagina}`), porDia,
      () => vacio('Sin movimientos', 'Este producto todavía no entró ni salió.'))]);
  return h('div', null, cabeza('Historial', { volver: '#/productos/' + arg, bajo: p.nombre }), lista);
}
const movimiento = (m) => h(mueve() ? 'a.fila' : 'div.fila', mueve() && { href: '#/documentos/' + m.documento },
  h('span.crece', null,
    h('b', null, m.contacto || MOTIVO[m.motivo]),
    h('small', null, juntar(hora(m.fecha), m.quien, m.bodega, m.lote && `lote ${m.lote}`, tituloDoc(m))),
    m.estado === 'ANULADO' && h('span.marca-gris', null, 'anulado')),
  h('span.derecha', null,
    h('b.cifra', { class: m.cantidad > 0 ? 'verde' : '' }, conSigno(m.cantidad)),
    h('small', null, 'quedan ', num(m.saldo_despues))));
