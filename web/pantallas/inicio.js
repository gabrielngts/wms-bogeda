// O que precisa de ação hoje. Sem gráfico: se não há nada a fazer, diz isso.
import { h, icono } from '../base/elementos.js';
import { esAdmin, estado, mueve } from '../base/estado.js';
import { varios } from '../base/formato.js';
import { vacio } from '../base/partes.js';
import { api, enBodega, red } from '../base/servidor.js';
import { local } from '../local/almacen.js';
import { aMedias } from '../local/borrador.js';
import { buscarAqui } from '../local/catalogo.js';
import { conRespaldo } from '../local/ciclo.js';
import { abiertosDeAqui, rechazados } from '../local/cola.js';
import { conteoDe, porSubir } from '../local/conteos.js';
import { buscadorDeFichas } from '../marco/moldura.js';
import { notaGuardado, tablaDocs } from './comun.js';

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
  const ultimos = tablaDocs({ corta: true });
  ultimos.nodo.append(...r.ultimos.map(ultimos.fila));
  return h('div.inicio', null,
    h('h1.oculto', null, 'Inicio'),
    h('div.lector.solo-movil', null, buscadorDeFichas()),
    notaGuardado('Puedes registrar y contar igual. '),
    mueve() && h('div.dos.tres-pc', { class: varias ? 'cuatro' : '' },
      grande('entrada', 'Entrada', 'entra'), grande('salida', 'Salida', 'sale'), varias && grande('traslado', 'Traslado', 'lleva'),
      grande('conteo', 'Contar', 'cuenta-todo')),
    h('section', null, h('h2', null, 'Para hoy'),
      h('div.lista', null, pendientes.length ? pendientes : h('p.al-dia', null, icono('bien'), 'Todo al día.'))),
    r.ultimos.length > 0 && h('section', null,
      h('h2', null, 'Últimos movimientos', h('a', { href: '#/documentos' }, 'Ver todos')),
      ultimos.nodo),
    !r.ultimos.length && !red.sinSenal && mueve() && h('p.nota', null, esAdmin()
      ? 'Aún no hay movimientos. Registra lo que ya tienes con una entrada de «Stock inicial».' : 'Aún no hay movimientos.'));
}

const primerDia = () => h('div', null, h('h1.oculto', null, 'Inicio'), mueve()
  ? vacio('Empieza por tu primer producto',
    'Solo necesitas el nombre. Después registras cuánto tienes con una entrada de «Stock inicial».',
    h('a.boton.principal', { href: '#/productos/nuevo' }, 'Crear producto'),
    esAdmin() && h('a.boton', { href: '#/mas/importar' }, 'Traerlos desde Excel'))
  : vacio('Todavía no hay productos', 'Pide al administrador que los cree.'));

function tareas(r) {
  const aqui = estado.bodega.nombre, { dias_aviso, minutos_bloqueo } = estado.empresa;
  const tarea = (clase, texto, href) =>
    h('a.fila', { href, class: clase }, h('span.punto'), h('span.crece', null, texto), icono('sigue'));
  /** «3 pedidos por preparar». Com zero, não há tarefa. */
  const cuantos = (n, clase, uno, muchos, resto, href) => n > 0 && tarea(clase, `${varios(n, uno, muchos)} ${resto}`, href);
  const conteo = estado.conteos.find((c) => c.bodega === estado.bodega.id), mio = conteoDe(estado.bodega.id);
  const contados = Math.max(conteo?.contados || 0, mio ? Object.keys(mio.lineas).length : 0), mal = rechazados().length;
  return [
    cuantos(mal, 'alerta', 'movimiento', 'movimientos', 'que el servidor no aceptó', '#/pendientes'),
    cuantos(porSubir() - mal, 'medio', 'registro', 'registros', 'por subir', '#/pendientes'),
    mueve() && (conteo || mio) && tarea('medio', `Conteo abierto en ${aqui} (${varios(contados, 'contado', 'contados')})`, '#/conteo'),
    aMedias().map((b) => tarea('medio', `Dejaste ${b.tipo === 'traslado' ? 'un' : 'una'} ${b.tipo} sin terminar (${varios(b.n, 'producto', 'productos')})`, '#/' + b.tipo)),
    mueve() && [
      cuantos(r.revisar, 'alerta', 'movimiento', 'movimientos', 'por revisar', '#/documentos?filtro=revisar'),
      cuantos(r.pedidos, 'medio', 'pedido', 'pedidos', 'por preparar', '#/documentos?filtro=pendientes'),
      cuantos(r.compras, 'leve', 'compra', 'compras', 'por llegar', '#/documentos?filtro=pendientes')],
    cuantos(r.vencidos, 'alerta', 'lote vencido', 'lotes vencidos', `en ${aqui}`, '#/productos?filtro=vence'),
    cuantos(r.vencen, 'alerta', 'lote vence', 'lotes vencen', `dentro de ${varios(dias_aviso, 'día', 'días')}`, '#/productos?filtro=vence'),
    cuantos(r.bajo, 'alerta', 'producto', 'productos', 'por agotarse', '#/productos?filtro=bajo'),
    !estado.usuario.tiene_pin && minutos_bloqueo > 0 && tarea('leve', 'Crea un PIN para no escribir tu clave cada vez', '#/mas?abrir=pin'),
  ].flat().filter(Boolean);
}
