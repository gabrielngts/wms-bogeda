// O que precisa de ação hoje. Sem gráfico: se não há nada a fazer, diz isso.
import { api, conSigno, cuando, enBodega, esAdmin, estado, h, icono, MOTIVO, mueve, num, tituloDoc, vacio, varios } from '../piezas.js';
import { ir } from '../app.js';
import { buscador } from '../buscador.js';
import { borradores } from './mover.js';

export async function inicio() {
  const r = await api('GET', enBodega('inicio'));
  const busca = h('div.lector.solo-movil', null, buscador({
    alElegir: (p) => ir('productos/' + p.id),
    crear: (codigo) => ir('productos/nuevo?codigo=' + encodeURIComponent(codigo)),
  }));
  if (!r.productos) {
    return h('div', null, h('h1.oculto', null, 'Inicio'), mueve()
      ? vacio('Empieza por tu primer producto',
        'Solo necesitas el nombre. Después registras cuánto tienes con una entrada de «Stock inicial».',
        h('a.boton.principal', { href: '#/productos/nuevo' }, 'Crear producto'))
      : vacio('Todavía no hay productos', 'Pide al administrador que los cree.'));
  }
  const tarea = (clase, texto, href) =>
    h('a.fila', { href, class: clase }, h('span.punto'), h('span.crece', null, texto), icono('sigue'));
  const tareas = [
    ...borradores().map((b) => tarea('medio', `Dejaste una ${b.tipo} sin terminar (${varios(b.n, 'producto', 'productos')})`, '#/' + b.tipo)),
    r.revisar > 0 && mueve() && tarea('alerta', `${varios(r.revisar, 'movimiento', 'movimientos')} por revisar`, '#/documentos?filtro=revisar'),
    r.bajo > 0 && tarea('alerta', `${varios(r.bajo, 'producto', 'productos')} por agotarse`, '#/productos?filtro=bajo'),
    !estado.usuario.tiene_pin && estado.empresa.minutos_bloqueo > 0
      && tarea('leve', 'Crea un PIN para no escribir tu clave cada vez', '#/mas?abrir=pin'),
  ].filter(Boolean);

  return h('div', null,
    h('h1.oculto', null, 'Inicio'),
    busca,
    mueve() && h('div.dos', null,
      h('a.boton.grande.entra', { href: '#/entrada' }, icono('entrada'), 'Entrada'),
      h('a.boton.grande.sale', { href: '#/salida' }, icono('salida'), 'Salida')),
    h('section', null, h('h2', null, 'Para hoy'),
      h('div.lista', null, tareas.length ? tareas : h('p.al-dia', null, icono('bien'), 'Todo al día.'))),
    r.ultimos.length > 0 && h('section', null,
      h('h2', null, 'Últimos movimientos', h('a', { href: '#/documentos' }, 'Ver todos')),
      h('div.lista', null, r.ultimos.map((d) => filaDoc(d)))),
    !r.ultimos.length && mueve() && h('p.nota', null, esAdmin()
      ? 'Aún no hay movimientos. Registra lo que ya tienes con una entrada de «Stock inicial».' : 'Aún no hay movimientos.'));
}

/** `momento` já formatado: na lista agrupada por dia basta a hora. */
export function filaDoc(d, momento = cuando(d.fecha)) {
  const signo = d.cantidad > 0 ? 'verde' : '';
  const que = d.contacto || (d.tipo === 'ENTRADA' || d.tipo === 'SALIDA' ? MOTIVO[d.motivo].toLowerCase() : MOTIVO[d.motivo]);
  const cosas = d.resumen || varios(d.productos, 'producto', 'productos');
  return h('a.fila', { href: '#/documentos/' + d.id, class: d.estado === 'ANULADO' ? 'anulado' : '' },
    h('span.crece', null,
      h('b', null, tituloDoc(d), h('span.suave', null, ' · ', que)),
      h('small', null, `${cosas} · ${momento} · ${d.quien}`),
      d.revisar && h('span.marca-roja', null, 'por revisar'),
      d.estado === 'ANULADO' && h('span.marca-gris', null, 'anulado')),
    d.cantidad !== null && h('span.cifra', { class: d.estado === 'ANULADO' ? '' : signo }, d.cantidad ? conSigno(d.cantidad) : num(0)));
}
