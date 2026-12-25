// O que este aparelho ainda não conseguiu entregar ao servidor. O que ele recusou fica aqui, com o motivo.
import { avisar, cabeza, cuando, estado, h, icono, intentar, num, pregunta, red, TIPO, tituloDoc, vacio, varios } from '../piezas.js';
import { enBodegaDe, ir } from '../app.js';
import { ciclo, local, quitarDeCola, reintentar } from '../local.js';
import { recuperar } from './mover.js';
import { recuperarPedido } from './pedido.js';

export async function pendientes() {
  const cuerpo = h('div'), zona = h('div', null, cabeza('Por subir', { volver: '#/' }), cuerpo);
  function pintar() {
    const conteos = [...local.conteos.values()].filter((c) => Object.values(c.lineas).some((l) => !l.subido));
    const btn = h('button.principal.ancho', { type: 'button', onclick: () => intentar(btn, async () => {
      await ciclo();
      if (red.sinSenal) avisar('Todavía no hay señal.', true);
      else if (local.cola.some((x) => x.estado === 'espera')) avisar('El servidor todavía no lo recibe. Se intenta solo cada pocos segundos.', true);
    }) }, 'Subir ahora');
    if (!local.cola.length && !conteos.length) {
      cuerpo.replaceChildren(vacio('Nada pendiente', red.sinSenal ? 'No hay señal, pero no falta subir nada.' : 'Todo lo de este aparato ya está en el servidor.'));
      return;
    }
    cuerpo.replaceChildren(
      h('p.nota', null, red.sinSenal ? 'Sin señal. Esto está guardado en este aparato y sube solo cuando vuelva.' : 'Esto está guardado en este aparato y sube solo.'),
      ...local.cola.map(item),
      ...conteos.map((c) => h('div.papel.pendiente', null, h('b', null, 'Conteo'),
        h('p', null, varios(Object.values(c.lineas).filter((l) => !l.subido).length, 'producto contado', 'productos contados')),
        h('div.botones', null, h('a.boton', { href: '#/conteo' }, 'Ver el conteo')))),
      btn);
  }
  const alLocal = () => (zona.isConnected ? pintar() : removeEventListener('local', alLocal));
  addEventListener('local', alLocal);
  pintar();
  return zona;
}

function item(x) {
  const malo = x.estado === 'rechazado', b = (texto, onclick, clase = '') => h('button', { type: 'button', class: clase, onclick }, texto);
  const a = x.abierto, bodega = a?.bodega || [...estado.bodegas, estado.danados].find((y) => y?.id === x.datos.bodega)?.nombre;
  const quitar = async () => {
    if (await pregunta('¿Descartar este movimiento?', 'Se borra de este aparato y nunca llega al servidor.', 'Descartar')) quitarDeCola(x);
  };
  const corregir = async () => {
    if (a) {
      recuperarPedido(a.id, x.borrador);
      await quitarDeCola(x);
      ir('documentos/' + a.id);
      return;
    }
    if (!recuperar(x.datos.tipo.toLowerCase(), { ...x.borrador, hecho_en: x.datos.fecha })) { avisar(`Primero termina la ${x.datos.tipo.toLowerCase()} que tienes a medias.`, true); return; }
    await quitarDeCola(x);
    if (estado.bodegas.some((y) => y.id === x.datos.bodega)) enBodegaDe(x.datos.bodega);
    ir(x.datos.tipo.toLowerCase());
  };
  return h('div.papel.pendiente', { class: malo ? 'malo' : '' },
    h('b', null, a ? `${a.tipo === 'ENTRADA' ? 'Recibir' : 'Entregar'} ${tituloDoc(a).toLowerCase()} · ${x.texto}` : `${TIPO[x.datos.tipo]} · ${x.texto}`),
    h('small', null, [cuando(x.datos.fecha), bodega].filter(Boolean).join(' · ')),
    malo && h('p.error', null, icono('ojo'), h('span', null, x.error)),
    h('details', null, h('summary', null, varios(x.datos.lineas.length, 'producto', 'productos')),
      x.borrador.lineas.filter((l) => l.cantidad || l.hecha).map((l) => h('div.par', null, h('span', null, l.nombre), h('b', null, num(l.cantidad || l.hecha))))),
    malo && h('div.botones', null,
      b('Descartar', quitar),
      x.codigo === 'repetida' ? b('Sí, es otra factura', () => reintentar(x, { confirmar: true }), 'principal')
        : x.codigo === 'ya_guardado' ? h('a.boton.principal', { href: '#/documentos/' + x.documento }, 'Ver lo que se guardó')
          : x.codigo !== 'anulado' && [b('Reintentar', () => reintentar(x)), b('Corregir', corregir, 'principal')]));
}
