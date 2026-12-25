// Um pendente aberto: preparar o pedido de um cliente ou receber uma compra. O progresso fica no aparelho.
import { avisar, escoger, intentar, ocupado, pregunta } from '../../base/avisos.js';
import { atajos, h, icono } from '../../base/elementos.js';
import { estado, nombreDanados } from '../../base/estado.js';
import { cuando, diaSolo, juntar, num, redondo, tituloDoc, varios } from '../../base/formato.js';
import { campo, escrito } from '../../base/formularios.js';
import { cabeza, destacar, par, pieConErrores } from '../../base/partes.js';
import { api, esperada, red } from '../../base/servidor.js';
import { buscador } from '../../lector/buscador.js';
import { sonar } from '../../lector/camara.js';
import { ahora } from '../../local/almacen.js';
import { borrarBorrador, recuperar } from '../../local/borrador.js';
import { ciclo, mandar, seGuardaAqui } from '../../local/ciclo.js';
import { encolar, enColaDe } from '../../local/cola.js';
import { enBodegaDe } from '../../marco/moldura.js';
import { ir, irACrear, repintar } from '../../marco/navegacion.js';
import { productoDelCamino } from '../comun.js';
import { esOtraFactura, esVencida, llegaVencida } from './comun.js';
import { lineaPedido } from './lineaPedido.js';
import { Preparacion } from './preparacion.js';

const VOLVER = '#/documentos?filtro=pendientes';

export function preparar(d, q) {
  const p = new Preparacion(d), { entra } = p, quien = d.contacto || (entra ? 'Sin proveedor' : ''), nodos = new Map();
  if (enColaDe(d.id)) {
    return h('div.documento', { class: d.tipo.toLowerCase() }, cabeza(tituloDoc(d), { volver: VOLVER, bajo: quien }),
      h('p.cinta', null, entra ? 'Ya la recibiste en este aparato.' : 'Ya lo entregaste en este aparato.', ' Sube solo cuando vuelva la señal. ', h('a', { href: '#/pendientes' }, 'Ver lo pendiente')));
  }

  // ------------------------------------------------ linhas
  const lista = h('div.lineas', { class: entra ? 'recibir' : 'preparar' });
  const nodoDe = (x) => {
    const n = lineaPedido(p, x, {
      lector: () => lector, alCambiar: pintar,
      quitar: () => { p.quitar(x); n.remove(); nodos.delete(x); pintar(); },
      otroLote: () => abrir(x, x),
    });
    nodos.set(x, n);
    return n;
  };
  /** Mais uma linha: outro lote do mesmo produto, ou algo que não estava na compra. */
  function abrir(de, junto) {
    const x = p.abrir({ ...de, pedida: 0, hecha: null, danada: null, lote: '', vencimiento: '' }, junto);
    if (junto) nodos.get(junto).after(nodoDe(x)); else lista.prepend(nodoDe(x));
    pintar();
    nodos.get(x).querySelector('input').focus();
    return x;
  }
  /** Lê o que se pega da prateleira, ou o que desce do caminhão. */
  async function agregar(producto, factor = 1) {
    const alerta = (texto) => { sonar(false); avisar(texto, true); };
    pie.callar();
    let x = p.lineas.findLast((y) => y.id === producto.id);
    if (!x) {
      if (!entra) return alerta(`${producto.nombre} no es de este pedido.`);
      if (!await pregunta('No estaba en la compra', `¿Llegó también ${producto.nombre}?`, 'Sí, agregarlo')) return undefined;
      const { id, nombre, sku, unidad, controla_lote, ubicacion } = producto;
      x = abrir({ id, nombre, sku, unidad, controla_lote, ubicacion });
    }
    const van = redondo((x.hecha || 0) + factor);
    if (!entra && van > x.pedida) {
      const resta = redondo(x.pedida - (x.hecha || 0));
      return alerta(resta > 0 ? `De ${x.nombre} solo faltan ${num(resta)}.` : `${x.nombre} ya está completo.`);
    }
    nodos.get(x).fijar(van);
    destacar(nodos.get(x));
    return `${x.nombre}: ${num(p.hecha(x.id))}${x.pedida ? ` de ${num(x.pedida)}` : ''}`;
  }

  // ------------------------------------------------ rodapé
  const resumen = h('div'), btn = h('button.principal', { onclick: () => cerrar() });
  function pintar() {
    nodos.forEach((n) => n.pintar());
    const f = p.faltan();
    if (entra) {
      const danadas = p.total('danada');
      resumen.replaceChildren(h('div.reparto', null, par(`Entran a ${d.bodega}`, num(redondo(p.total('hecha') - danadas))),
        danadas > 0 && par(`Van a ${nombreDanados()}`, num(danadas)), f.length > 0 && par('Faltan', num(redondo(f.reduce((s, x) => s + x.n, 0))), 'rojo')));
    } else {
      resumen.replaceChildren(h('div.resumen', null, h('span', null, f.length ? `${f.length === 1 ? 'Falta' : 'Faltan'} ${varios(f.length, 'producto', 'productos')}` : 'Está todo listo')));
    }
    btn.replaceChildren(entra ? 'Cerrar entrada' : f.length ? 'Entregar incompleto' : 'Entregar', h('kbd', null, 'F10'));
  }
  const preguntarResto = (f) => escoger(entra ? 'No llegó todo' : 'Entregar incompleto', [
    h('div', null, f.slice(0, 8).map(({ x, n }) => par(x.nombre, `${n === 1 ? 'falta' : 'faltan'} ${num(n)}`)), f.length > 8 && h('p.nota', null, `y ${num(f.length - 8)} más`)),
    h('p', null, '¿Qué hacemos con lo que falta?'),
  ], [['pendiente', entra ? 'Sigue por llegar' : 'Dejarlo pendiente'], ['no', entra ? 'No va a llegar' : 'No se entregará'], ['', 'Volver', 'quieto']]);

  // ------------------------------------------------ mandar
  let enviando = false;
  const ocupar = (si) => { enviando = zona.inert = si; ocupado(btn, si); };
  async function cerrar(extra = {}) {
    if (enviando) return;
    pie.callar();
    const mal = p.problema();
    if (mal) { pie.decir(mal.texto); nodos.get(mal.x)?.querySelectorAll('input')[mal.i]?.focus(); return; }
    const vencida = entra && p.lineas.find((x) => x.hecha > 0 && llegaVencida(x));
    if (vencida && !extra.vencido) {
      if (await esVencida('Llegó vencido', vencida, 'recibes', 'Recibirlo ahí')) cerrar({ ...extra, vencido: true });
      return;
    }
    const faltan = p.faltan(), resto = extra.resto || (faltan.length ? await preguntarResto(faltan) : 'no');
    if (!resto) return;
    const datos = p.datos({ ...extra, resto });
    let error;
    ocupar(true);
    try {
      const r = await mandar(`documentos/${d.id}/entregar`, datos);
      await terminar(`${tituloDoc(r)} registrada.${r.resto ? ` Lo que faltó quedó en ${tituloDoc(r.resto)}.` : ''}`);
    } catch (e) {
      error = esperada(e);
    } finally {
      ocupar(false);
    }
    if (error) await fallo(error, datos, { ...extra, resto });
  }
  /** Já não está aberto: esquece o rascunho e mostra como ficou. */
  async function terminar(texto, malo) {
    p.olvidar();
    await ciclo();
    avisar(texto, malo);
    repintar();
  }
  async function fallo(e, datos, extra) {
    if (seGuardaAqui(e)) {
      try {
        await encolar({ ...datos, fecha: ahora() }, p.b, quien, d);
      } catch (x) {
        pie.decir(esperada(x).message);
        return;
      }
      p.olvidar();
      repintar();
    } else if (e.codigo === 'repetida') {
      if (await esOtraFactura(e.message)) cerrar({ ...extra, confirmar: true });
    } else if (['ya_guardado', 'anulado'].includes(e.codigo)) await terminar(e.message, true);
    else if (e.estado !== 401) pie.decir(e.message);
  }

  // ------------------------------------------------ anular ou refazer
  async function anular(ev) {
    const boton = ev.currentTarget;
    if (!await pregunta(`¿Anular ${tituloDoc(d)}?`, entra ? 'Deja de contar como por llegar. El stock no cambia.' : 'Lo reservado queda libre en el momento. El stock no cambia.', 'Anular', 'Volver')) return;
    intentar(boton, async () => {
      await api('POST', `documentos/${d.id}/anular`);
      await terminar(`${tituloDoc(d)}: anulado.`);
    });
  }
  async function cambiar(ev) {
    const boton = ev.currentTarget, tipo = d.tipo.toLowerCase();
    if (!await pregunta(`Cambiar ${tituloDoc(d)}`, `Se anula y la lista vuelve a ${entra ? 'Entrada' : 'Salida'} para que la corrijas y la guardes otra vez.`, 'Cambiar')) return;
    if (!recuperar(tipo, p.comoMovimiento())) { avisar(`Primero termina la ${tipo} que tienes a medias.`, true); return; }
    await intentar(boton, async () => {
      try {
        await api('POST', `documentos/${d.id}/anular`);
      } catch (e) {
        borrarBorrador(tipo);
        throw e;
      }
      p.olvidar();
      await ciclo();
      if (estado.bodega.id !== d.bodega_id) enBodegaDe(d.bodega_id);
      ir(tipo);
    });
  }

  // ------------------------------------------------ montagem
  const lector = buscador({
    texto: entra ? 'Escanea lo que llegó' : 'Escanea cada producto', alElegir: agregar, seguido: true,
    crear: (codigo) => irACrear(codigo, 'documentos/' + d.id),
  });
  const todo = () => {
    for (const x of p.lineas) if (x.pedida && p.falta(x) > 0) nodos.get(x).fijar(redondo((x.hecha || 0) + p.falta(x)));
  };
  const pie = pieConErrores(resumen, btn);
  const zona = h('div.mover', { class: entra ? 'recibo' : 'pedido salida' },
    cabeza(`${entra ? 'Recibir' : 'Preparar'} ${tituloDoc(d).toLowerCase()}`, {
      volver: VOLVER, bajo: juntar(quien, d.bodega, d.entrega && `${entra ? 'llega' : 'entrega'} ${diaSolo(d.entrega).toLowerCase()}`),
    }),
    h('div.lector', null, lector),
    d.nota && h('p.cinta', null, d.nota),
    h('div.barra-lista', null, h('small', null, `${d.quien} · ${cuando(d.fecha)}`), h('button.quieto', { onclick: todo }, icono('bien'), entra ? 'Llegó todo' : 'Está todo')),
    lista,
    h('div.papel', null, campo(entra ? 'Factura N°' : 'Boleta o factura N°', escrito(p.b, 'externo', () => p.guardar(), { maxLength: 40, inputMode: 'numeric' }))),
    d.se_anula && !red.sinSenal && h('div.acciones', null,
      h('button.quieto', { onclick: cambiar }, `Cambiar ${entra ? 'la compra' : 'el pedido'}`), h('button.quieto.peligro', { onclick: anular }, 'Anular')),
    pie);
  atajos(zona, { F10: () => cerrar() });
  lista.append(...p.lineas.map(nodoDe));
  pintar();
  // Pode perguntar algo: só depois de estar na tela.
  setTimeout(async () => {
    const traido = await productoDelCamino(q, 'documentos/' + d.id);
    if (traido) agregar(...traido);
  });
  return zona;
}
