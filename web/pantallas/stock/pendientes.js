// O que este aparelho ainda não conseguiu entregar ao servidor. O que ele recusou fica aqui, com o motivo.
import { avisar, intentar, pregunta } from '../../base/avisos.js';
import { escuchar, h, icono } from '../../base/elementos.js';
import { estado, todasLasBodegas } from '../../base/estado.js';
import { cuando, juntar, num, TIPO, varios } from '../../base/formato.js';
import { t } from '../../base/idioma.js';
import { cabeza, par, vacio } from '../../base/partes.js';
import { red } from '../../base/servidor.js';
import { local } from '../../local/almacen.js';
import { guardarBorrador, recuperar } from '../../local/borrador.js';
import { ciclo } from '../../local/ciclo.js';
import { enEspera, quitarDeCola, reintentar } from '../../local/cola.js';
import { sinSubir } from '../../local/conteos.js';
import { enBodegaDe } from '../../marco/moldura.js';
import { ir } from '../../marco/navegacion.js';
import { TERMINA } from '../comun.js';
import { cualBorrador } from './preparacion.js';

export async function pendientes() {
  const cuerpo = h('div'), zona = h('div', null, cabeza(t('Por subir'), { volver: '#/' }), cuerpo);
  const subir = (ev) => intentar(ev.currentTarget, async () => {
    await ciclo();
    if (red.sinSenal) avisar(t('Todavía no hay señal.'), true);
    else if (enEspera()) avisar(t('El servidor todavía no lo recibe. Se intenta solo cada pocos segundos.'), true);
  });
  function pintar() {
    const conteos = [...local.conteos.values()].map((c) => [c.bodega, sinSubir(c).length]).filter(([, n]) => n);
    cuerpo.replaceChildren(...(!local.cola.length && !conteos.length
      ? [vacio(t('Nada pendiente'), red.sinSenal ? t('No hay señal, pero no falta subir nada.') : t('Todo lo de este aparato ya está en el servidor.'))]
      : [
        h('p.nota', null, red.sinSenal ? t('Sin señal. Esto está guardado en este aparato y sube solo cuando vuelva.') : t('Esto está guardado en este aparato y sube solo.')),
        ...local.cola.map(item),
        ...conteos.map(([bodega, n]) => h('div.papel.pendiente', null, h('b', null, t('Conteo')), h('p', null, varios(n, 'producto contado', 'productos contados')),
          h('div.botones', null, h('a.boton', { href: '#/conteo?bodega=' + bodega }, t('Ver el conteo'))))),
        h('button.principal.ancho', { onclick: subir }, t('Subir ahora'))]));
  }
  escuchar(zona, 'local', pintar);
  pintar();
  return zona;
}

function item(x) {
  const malo = x.estado === 'rechazado', a = x.abierto, d = x.datos;
  return h('div.papel.pendiente', { class: malo ? 'malo' : '' },
    h('b', null, juntar(!a ? TIPO[d.tipo] : a.tipo === 'ENTRADA' ? t('Recibir compra {n}', { n: num(a.numero) }) : t('Entregar pedido {n}', { n: num(a.numero) }), x.texto)),
    h('small', null, juntar(cuando(d.fecha), a?.bodega || todasLasBodegas().find((b) => b.id === d.bodega)?.nombre)),
    malo && h('p.error', null, icono('ojo'), h('span', null, x.error)),
    h('details', null, h('summary', null, varios(d.lineas.length, 'producto', 'productos')),
      x.borrador.lineas.filter((l) => l.cantidad || l.hecha).map((l) => par(l.nombre, num(l.cantidad || l.hecha)))),
    malo && h('div.botones', null, h('button', { onclick: () => descartar(x) }, t('Descartar')), salidas(x)));
}
/** O que se pode fazer com o que o servidor recusou depende de por que recusou. */
function salidas(x) {
  const otraVez = async (cambios) => { await reintentar(x, cambios); ciclo(); };
  if (x.codigo === 'repetida') return h('button.principal', { onclick: () => otraVez({ confirmar: true }) }, t('Sí, es otra factura'));
  if (x.codigo === 'ya_guardado') return h('a.boton.principal', { href: '#/documentos/' + x.documento }, t('Ver lo que se guardó'));
  if (x.codigo === 'anulado') return null;
  return [h('button', { onclick: () => otraVez() }, t('Reintentar')), h('button.principal', { onclick: () => corregir(x) }, t('Corregir'))];
}
async function descartar(x) {
  if (await pregunta(t('¿Descartar este movimiento?'), t('Se borra de este aparato y nunca llega al servidor.'), t('Descartar'))) quitarDeCola(x);
}
/** A lista volta para a tela onde se escreveu, com a data em que aconteceu. */
async function corregir(x) {
  if (x.abierto) {
    guardarBorrador(cualBorrador(x.abierto.id), x.borrador);
    await quitarDeCola(x);
    ir('documentos/' + x.abierto.id);
    return;
  }
  const { bodega, fecha } = x.datos, tipo = x.datos.tipo.toLowerCase();
  if (!recuperar(tipo, { ...x.borrador, hecho_en: fecha })) { avisar(TERMINA[tipo], true); return; }
  await quitarDeCola(x);
  if (estado.bodegas.some((b) => b.id === bodega)) enBodegaDe(bodega);
  ir(tipo);
}
