// O que precisa de ação hoje. Sem gráfico: se não há nada a fazer, diz isso.
import { h, icono } from '../base/elementos.js';
import { esAdmin, estado, mueve } from '../base/estado.js';
import { varios } from '../base/formato.js';
import { t } from '../base/idioma.js';
import { vacio } from '../base/partes.js';
import { api, enBodega, red } from '../base/servidor.js';
import { local } from '../local/almacen.js';
import { aMedias } from '../local/borrador.js';
import { buscarAqui } from '../local/catalogo.js';
import { conRespaldo } from '../local/ciclo.js';
import { abiertosDeAqui, rechazados } from '../local/cola.js';
import { conteoDe, porSubir } from '../local/conteos.js';
import { buscadorDeFichas } from '../marco/moldura.js';
import { historial } from '../marco/recuerdo.js';
import { notaGuardado, tablaDocs } from './comun.js';

const VISTOS = 6;

/** O mesmo resumo que daria o servidor, com o que há neste aparelho. */
function deAqui() {
  const abiertos = (tipo) => abiertosDeAqui().filter((d) => d.tipo === tipo && d.bodega_id === estado.bodega.id).length;
  return {
    productos: local.productos.size, revisar: 0, ultimos: [], bajo: buscarAqui('', 'bajo').total, vencen: buscarAqui('', 'vence').total,
    vencidos: 0, pedidos: abiertos('SALIDA'), compras: abiertos('ENTRADA'),
  };
}

export async function inicio() {
  const r = await conRespaldo(() => api('GET', enBodega('inicio')), deAqui);
  if (r.conteos) estado.conteos = r.conteos; // outra pessoa pode ter aberto ou fechado um agora
  if (!r.productos) return primerDia();
  const pendientes = tareas(r), varias = estado.bodegas.length > 1;
  const grande = (ruta, texto, clase) => h('a.boton.grande', { href: '#/' + ruta, class: clase }, icono(ruta), texto);
  const ultimos = tablaDocs({ corta: true }), vistos = historial().slice(0, VISTOS);
  ultimos.nodo.append(...r.ultimos.map(ultimos.fila));
  return h('div.inicio', null,
    h('h1.oculto', null, t('Inicio')),
    h('div.lector.solo-movil', null, buscadorDeFichas()),
    notaGuardado(t('Puedes registrar y contar igual.')),
    mueve() && h('div.dos.tres-pc', { class: varias ? 'cuatro' : '' },
      grande('entrada', t('Entrada'), 'entra'), grande('salida', t('Salida'), 'sale'), varias && grande('traslado', t('Traslado'), 'lleva'),
      grande('conteo', t('Contar'), 'cuenta-todo')),
    h('section', null, h('h2', null, t('Para hoy')),
      h('div.lista', null, pendientes.length ? pendientes : h('p.al-dia', null, icono('bien'), t('Todo al día.')))),
    vistos.length > 0 && h('section', null, h('h2', null, t('Seguir donde quedaste')),
      h('div.vistos', null, vistos.map(([ruta, nombre, seccion]) => h('a.boton', { href: '#/' + ruta, title: nombre }, icono(seccion), h('span', null, nombre))))),
    r.ultimos.length > 0 && h('section.ultimos', null,
      h('h2', null, t('Últimos movimientos'), h('a', { href: '#/documentos' }, t('Ver todos'))),
      ultimos.nodo),
    !r.ultimos.length && !red.sinSenal && mueve() && h('p.nota', null, esAdmin()
      ? t('Aún no hay movimientos. Registra lo que ya tienes con una entrada de «Stock inicial».') : t('Aún no hay movimientos.')));
}

const primerDia = () => h('div', null, h('h1.oculto', null, t('Inicio')), mueve()
  ? vacio(t('Empieza por tu primer producto'),
    t('Solo necesitas el nombre. Después registras cuánto tienes con una entrada de «Stock inicial».'),
    h('a.boton.principal', { href: '#/productos/nuevo' }, t('Crear producto')),
    esAdmin() && h('a.boton', { href: '#/mas/importar' }, t('Traerlos desde Excel')))
  : vacio(t('Todavía no hay productos'), t('Pide al administrador que los cree.')));

const A_MEDIAS = { entrada: t('Dejaste una entrada sin terminar'), salida: t('Dejaste una salida sin terminar'), traslado: t('Dejaste un traslado sin terminar') };

function tareas(r) {
  const aqui = estado.bodega.nombre, { dias_aviso, minutos_bloqueo } = estado.empresa;
  const tarea = (clase, texto, href) =>
    h('a.fila', { href, class: clase }, h('span.punto'), h('span.crece', null, texto), icono('sigue'));
  /** Com zero, não há tarefa. */
  const siHay = (n, clase, texto, href) => n > 0 && tarea(clase, texto, href);
  const conteo = estado.conteos.find((c) => c.bodega === estado.bodega.id), mio = conteoDe(estado.bodega.id);
  const contados = Math.max(conteo?.contados || 0, mio ? Object.keys(mio.lineas).length : 0), mal = rechazados().length, sube = porSubir() - mal;
  return [
    siHay(mal, 'alerta', varios(mal, 'movimiento que el servidor no aceptó', 'movimientos que el servidor no aceptó'), '#/pendientes'),
    siHay(sube, 'medio', varios(sube, 'registro por subir', 'registros por subir'), '#/pendientes'),
    mueve() && (conteo || mio) && tarea('medio', t('Conteo abierto en {bodega} ({cuantos})', { bodega: aqui, cuantos: varios(contados, 'contado', 'contados') }), '#/conteo'),
    aMedias().map((b) => tarea('medio', `${A_MEDIAS[b.tipo]} (${varios(b.n, 'producto', 'productos')})`, '#/' + b.tipo)),
    mueve() && [
      siHay(r.revisar, 'alerta', varios(r.revisar, 'movimiento por revisar', 'movimientos por revisar'), '#/documentos?filtro=revisar'),
      siHay(r.pedidos, 'medio', varios(r.pedidos, 'pedido por preparar', 'pedidos por preparar'), '#/documentos?filtro=pendientes'),
      siHay(r.compras, 'leve', varios(r.compras, 'compra por llegar', 'compras por llegar'), '#/documentos?filtro=pendientes')],
    siHay(r.vencidos, 'alerta', t('{cuantos} en {bodega}', { cuantos: varios(r.vencidos, 'lote vencido', 'lotes vencidos'), bodega: aqui }), '#/productos?filtro=vence'),
    siHay(r.vencen, 'alerta', t('{cuantos} dentro de {dias}',
      { cuantos: varios(r.vencen, 'lote vence', 'lotes vencen'), dias: varios(dias_aviso, 'día', 'días') }), '#/productos?filtro=vence'),
    siHay(r.bajo, 'alerta', varios(r.bajo, 'producto por agotarse', 'productos por agotarse'), '#/productos?filtro=bajo'),
    !estado.usuario.tiene_pin && minutos_bloqueo > 0 && tarea('leve', t('Crea un PIN para no escribir tu clave cada vez'), '#/mas?abrir=pin'),
  ].flat().filter(Boolean);
}
