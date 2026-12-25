// O que precisa de ação hoje. Sem gráfico: se não há nada a fazer, diz isso.
import { api, conSigno, cuando, diaSolo, enBodega, esAdmin, estado, h, icono, MOTIVO, mueve, num, red, tituloDoc, vacio, varios } from '../piezas.js';
import { abiertosDeAqui, buscarAqui, conRespaldo, conteoDe, local, porSubir, rechazados } from '../local.js';
import { ir } from '../app.js';
import { buscador } from '../buscador.js';
import { borradores } from './mover.js';

const abiertos = (tipo) => abiertosDeAqui().filter((d) => d.tipo === tipo && d.bodega_id === estado.bodega.id).length;

export async function inicio() {
  const r = await conRespaldo(() => api('GET', enBodega('inicio')), () => ({
    productos: local.productos.size, revisar: 0, ultimos: [], bajo: buscarAqui('', 'bajo', 0, 1e6).filas.length,
    pedidos: abiertos('SALIDA'), compras: abiertos('ENTRADA'), vencen: buscarAqui('', 'vence', 0, 1e6).filas.length, vencidos: 0,
  }));
  if (r.conteos) estado.conteos = r.conteos; // outra pessoa pode ter aberto ou fechado um agora
  const busca = h('div.lector.solo-movil', null, buscador({
    alElegir: (p) => ir('productos/' + p.id),
    crear: (codigo) => ir('productos/nuevo?codigo=' + encodeURIComponent(codigo)),
  }));
  if (!r.productos) {
    return h('div', null, h('h1.oculto', null, 'Inicio'), mueve()
      ? vacio('Empieza por tu primer producto',
        'Solo necesitas el nombre. Después registras cuánto tienes con una entrada de «Stock inicial».',
        h('a.boton.principal', { href: '#/productos/nuevo' }, 'Crear producto'),
        esAdmin() && h('a.boton', { href: '#/mas/importar' }, 'Traerlos desde Excel'))
      : vacio('Todavía no hay productos', 'Pide al administrador que los cree.'));
  }
  const tarea = (clase, texto, href) =>
    h('a.fila', { href, class: clase }, h('span.punto'), h('span.crece', null, texto), icono('sigue'));
  const abierto = estado.conteos.find((c) => c.bodega === estado.bodega.id), mio = conteoDe(estado.bodega.id);
  const contados = Math.max(abierto?.contados || 0, mio ? Object.keys(mio.lineas).length : 0);
  const mal = rechazados().length, faltan = porSubir() - mal;
  const tareas = [
    mal > 0 && tarea('alerta', `${varios(mal, 'movimiento', 'movimientos')} que el servidor no aceptó`, '#/pendientes'),
    faltan > 0 && tarea('medio', `${varios(faltan, 'registro', 'registros')} por subir`, '#/pendientes'),
    mueve() && (abierto || mio) && tarea('medio', `Conteo abierto en ${estado.bodega.nombre} (${varios(contados, 'contado', 'contados')})`, '#/conteo'),
    ...borradores().map((b) => tarea('medio', `Dejaste ${b.tipo === 'traslado' ? 'un' : 'una'} ${b.tipo} sin terminar (${varios(b.n, 'producto', 'productos')})`, '#/' + b.tipo)),
    r.revisar > 0 && mueve() && tarea('alerta', `${varios(r.revisar, 'movimiento', 'movimientos')} por revisar`, '#/documentos?filtro=revisar'),
    r.pedidos > 0 && mueve() && tarea('medio', `${varios(r.pedidos, 'pedido', 'pedidos')} por preparar`, '#/documentos?filtro=pendientes'),
    r.compras > 0 && mueve() && tarea('leve', `${varios(r.compras, 'compra', 'compras')} por llegar`, '#/documentos?filtro=pendientes'),
    r.vencidos > 0 && tarea('alerta', `${varios(r.vencidos, 'lote vencido', 'lotes vencidos')} en ${estado.bodega.nombre}`, '#/productos?filtro=vence'),
    r.vencen > 0 && tarea('alerta', `${varios(r.vencen, 'lote vence', 'lotes vencen')} dentro de ${varios(estado.empresa.dias_aviso, 'día', 'días')}`, '#/productos?filtro=vence'),
    r.bajo > 0 && tarea('alerta', `${varios(r.bajo, 'producto', 'productos')} por agotarse`, '#/productos?filtro=bajo'),
    !estado.usuario.tiene_pin && estado.empresa.minutos_bloqueo > 0
      && tarea('leve', 'Crea un PIN para no escribir tu clave cada vez', '#/mas?abrir=pin'),
  ].filter(Boolean);

  return h('div', null,
    h('h1.oculto', null, 'Inicio'),
    busca,
    red.sinSenal && h('p.nota.guardado', { data: { guardado: '' } }, `Sin señal. Puedes registrar y contar igual. Stock de ${cuando(local.hora)}.`),
    mueve() && h('div.dos.tres-pc', { class: estado.bodegas.length > 1 ? 'cuatro' : '' },
      h('a.boton.grande.entra', { href: '#/entrada' }, icono('entrada'), 'Entrada'),
      h('a.boton.grande.sale', { href: '#/salida' }, icono('salida'), 'Salida'),
      estado.bodegas.length > 1 && h('a.boton.grande.lleva', { href: '#/traslado' }, icono('traslado'), 'Traslado'),
      h('a.boton.grande.cuenta-todo', { href: '#/conteo' }, icono('conteo'), 'Contar')),
    h('section', null, h('h2', null, 'Para hoy'),
      h('div.lista', null, tareas.length ? tareas : h('p.al-dia', null, icono('bien'), 'Todo al día.'))),
    r.ultimos.length > 0 && h('section', null,
      h('h2', null, 'Últimos movimientos', h('a', { href: '#/documentos' }, 'Ver todos')),
      h('div.lista', null, r.ultimos.map((d) => filaDoc(d)))),
    !r.ultimos.length && !red.sinSenal && mueve() && h('p.nota', null, esAdmin()
      ? 'Aún no hay movimientos. Registra lo que ya tienes con una entrada de «Stock inicial».' : 'Aún no hay movimientos.'));
}

/** `momento` já formatado: na lista agrupada por dia basta a hora. */
export function filaDoc(d, momento = cuando(d.fecha)) {
  const entraOSale = d.tipo !== 'TRASLADO' && !d.pendiente, signo = entraOSale && d.cantidad > 0 ? 'verde' : '';
  const que = d.contacto || (d.tipo === 'TRASLADO' ? `${d.bodega} → ${d.destino}` : d.tipo === 'ENTRADA' || d.tipo === 'SALIDA' ? MOTIVO[d.motivo].toLowerCase() : MOTIVO[d.motivo]);
  if (d.tipo === 'CONTEO') return filaConteo(d, momento);
  const cosas = d.resumen || varios(d.productos, 'producto', 'productos'), abierto = d.estado === 'PENDIENTE';
  if (d.pendiente) {
    const para = d.entrega && `${d.tipo === 'ENTRADA' ? 'llega' : 'para'} ${diaSolo(d.entrega).toLowerCase()}`;
    momento = [abierto && para, !abierto && momento, estado.bodegas.length > 1 && d.bodega].filter(Boolean).join(' · ');
  }
  return h('a.fila', { href: '#/documentos/' + d.id, class: d.estado === 'ANULADO' ? 'anulado' : '' },
    h('span.crece', null,
      h('b', null, tituloDoc(d), h('span.suave', null, ' · ', que)),
      h('small', null, [cosas, momento, !d.pendiente && d.quien].filter(Boolean).join(' · ')),
      abierto && h('span.estado.pendiente', null, d.tipo === 'ENTRADA' ? 'por llegar' : 'por preparar'),
      d.revisar && h('span.marca-roja', null, 'por revisar'),
      d.estado === 'ANULADO' && h('span.marca-gris', null, 'anulado')),
    d.cantidad !== null && h('span.cifra', { class: d.estado === 'ANULADO' ? '' : signo }, d.cantidad && entraOSale ? conSigno(d.cantidad) : num(d.cantidad)));
}

function filaConteo(d, momento) {
  const abierto = d.estado === 'PENDIENTE';
  return h('a.fila', { href: abierto ? '#/conteo' : '#/documentos/' + d.id, class: d.estado === 'ANULADO' ? 'anulado' : '' },
    h('span.crece', null,
      h('b', null, tituloDoc(d), h('span.suave', null, ' · ', MOTIVO[d.motivo].toLowerCase())),
      h('small', null, `${varios(d.productos, 'producto', 'productos')} · ${momento} · ${d.quien}`),
      abierto && h('span.marca-gris', null, 'abierto'), d.estado === 'ANULADO' && h('span.marca-gris', null, 'descartado')),
    d.diferencias !== null && h('small', null, d.diferencias ? varios(d.diferencias, 'diferencia', 'diferencias') : 'todo calzó'));
}
