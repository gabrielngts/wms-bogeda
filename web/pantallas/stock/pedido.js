// Um pendente aberto: preparar o pedido de um cliente ou receber uma compra. O progresso fica no aparelho.
import { avisar, escoger, intentar, ocupado, pregunta } from '../../base/avisos.js';
import { atajos, h, icono } from '../../base/elementos.js';
import { estado, nombreDanados } from '../../base/estado.js';
import { cuando, diaSolo, enFrase, juntar, num, redondo, tituloDoc, varios } from '../../base/formato.js';
import { campo, escrito } from '../../base/formularios.js';
import { t } from '../../base/idioma.js';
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
import { porWhatsApp, productoDelCamino, TERMINA } from '../comun.js';
import { esOtraFactura, esVencida, llegaVencida } from './comun.js';
import { lineaPedido } from './lineaPedido.js';
import { Preparacion } from './preparacion.js';

const VOLVER = '#/documentos?filtro=pendientes';

export function preparar(d, q) {
  const p = new Preparacion(d), { entra } = p, quien = d.contacto || (entra ? t('Sin proveedor') : ''), nodos = new Map();
  if (enColaDe(d.id)) {
    return h('div.documento', { class: d.tipo.toLowerCase() }, cabeza(tituloDoc(d), { volver: VOLVER, bajo: quien }),
      h('p.cinta', null, entra ? t('Ya la recibiste en este aparato.') : t('Ya lo entregaste en este aparato.'), ' ',
        t('Sube solo cuando vuelva la señal.'), ' ', h('a', { href: '#/pendientes' }, t('Ver lo pendiente'))));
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
      if (!entra) return alerta(t('{nombre} no es de este pedido.', { nombre: producto.nombre }));
      if (!await pregunta(t('No estaba en la compra'), t('¿Llegó también {nombre}?', { nombre: producto.nombre }), t('Sí, agregarlo'))) return undefined;
      const { id, nombre, sku, unidad, controla_lote, ubicacion } = producto;
      x = abrir({ id, nombre, sku, unidad, controla_lote, ubicacion });
    }
    const van = redondo((x.hecha || 0) + factor);
    if (!entra && van > x.pedida) {
      const resta = redondo(x.pedida - (x.hecha || 0));
      return alerta(resta > 0 ? t('De {nombre} solo faltan {n}.', { nombre: x.nombre, n: num(resta) }) : t('{nombre} ya está completo.', { nombre: x.nombre }));
    }
    nodos.get(x).fijar(van);
    destacar(nodos.get(x));
    const lleva = num(p.hecha(x.id));
    return x.pedida ? t('{nombre}: {lleva} de {pedida}', { nombre: x.nombre, lleva, pedida: num(x.pedida) }) : `${x.nombre}: ${lleva}`;
  }

  // ------------------------------------------------ rodapé
  const resumen = h('div'), btn = h('button.principal', { onclick: () => cerrar() });
  function pintar() {
    nodos.forEach((n) => n.pintar());
    const f = p.faltan();
    if (entra) {
      const danadas = p.total('danada');
      resumen.replaceChildren(h('div.reparto', null, par(t('Entran a {bodega}', { bodega: d.bodega }), num(redondo(p.total('hecha') - danadas))),
        danadas > 0 && par(t('Van a {danados}', { danados: nombreDanados() }), num(danadas)),
          f.length > 0 && par(t('Faltan'), num(redondo(f.reduce((s, x) => s + x.n, 0))), 'rojo')));
    } else {
      resumen.replaceChildren(h('div.resumen', null, h('span', null, f.length ? varios(f.length, 'producto incompleto', 'productos incompletos') : t('Está todo listo'))));
    }
    btn.replaceChildren(entra ? t('Cerrar entrada') : f.length ? t('Entregar incompleto') : t('Entregar'), h('kbd', null, 'Ctrl+Enter'));
  }
  const preguntarResto = (f) => escoger(entra ? t('No llegó todo') : t('Entregar incompleto'), [
    h('div', null, f.slice(0, 8).map(({ x, n }) => par(x.nombre, n === 1 ? t('falta 1') : t('faltan {n}', { n: num(n) }))),
      f.length > 8 && h('p.nota', null, t('y {n} más', { n: num(f.length - 8) }))),
    h('p', null, t('¿Qué hacemos con lo que falta?')),
  ], [['pendiente', entra ? t('Sigue por llegar') : t('Dejarlo pendiente')], ['no', entra ? t('No va a llegar') : t('No se entregará')], ['', t('Volver'), 'quieto']]);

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
      if (await esVencida(t('Llegó vencido'), vencida, t('Recibirlo ahí'))) cerrar({ ...extra, vencido: true });
      return;
    }
    const faltan = p.faltan(), resto = extra.resto || (faltan.length ? await preguntarResto(faltan) : 'no');
    if (!resto) return;
    const datos = p.datos({ ...extra, resto });
    let error;
    ocupar(true);
    try {
      const r = await mandar(`documentos/${d.id}/entregar`, datos);
      await terminar(r.resto
        ? t('{documento} registrada. Lo que faltó quedó en {documento2}.', { documento: tituloDoc(r), documento2: tituloDoc(r.resto) })
        : t('{documento} registrada.', { documento: tituloDoc(r) }));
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
    if (!await pregunta(t('¿Anular {documento}?', { documento: tituloDoc(d) }),
      entra ? t('Deja de contar como por llegar. El stock no cambia.') : t('Lo reservado queda libre en el momento. El stock no cambia.'),
      t('Anular'), t('Volver'))) return;
    intentar(boton, async () => {
      await api('POST', `documentos/${d.id}/anular`);
      await terminar(t('{documento}: anulado.', { documento: tituloDoc(d) }));
    });
  }
  async function cambiar(ev) {
    const boton = ev.currentTarget, tipo = d.tipo.toLowerCase();
    if (!await pregunta(t('Cambiar {documento}', { documento: tituloDoc(d) }), entra ? t('Se anula y la lista vuelve a Entrada para que la corrijas y la guardes otra vez.')
      : t('Se anula y la lista vuelve a Salida para que la corrijas y la guardes otra vez.'), t('Cambiar'))) return;
    if (!recuperar(tipo, p.comoMovimiento())) { avisar(TERMINA[tipo], true); return; }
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
    texto: entra ? t('Escanea lo que llegó') : t('Escanea cada producto'), alElegir: agregar, seguido: true,
    crear: (codigo) => irACrear(codigo, 'documentos/' + d.id),
  });
  const todo = () => {
    for (const x of p.lineas) if (x.pedida && p.falta(x) > 0) nodos.get(x).fijar(redondo((x.hecha || 0) + p.falta(x)));
  };
  const pie = pieConErrores(resumen, btn);
  const zona = h('div.mover', { class: entra ? 'recibo' : 'pedido salida' },
    cabeza(entra ? t('Recibir compra {n}', { n: num(d.numero) }) : t('Preparar pedido {n}', { n: num(d.numero) }), {
      volver: VOLVER, bajo: juntar(quien, d.bodega, d.entrega && (entra ? t('llega {cuando}', { cuando: enFrase(diaSolo(d.entrega)) })
        : t('entrega {cuando}', { cuando: enFrase(diaSolo(d.entrega)) }))),
    }),
    h('div.lector', null, lector),
    d.nota && h('p.cinta', null, d.nota),
    h('div.barra-lista', null, h('small', null, `${d.quien} · ${cuando(d.fecha)}`),
      h('button.quieto', { onclick: todo }, icono('bien'), entra ? t('Llegó todo') : t('Está todo'))),
    lista,
    h('div.papel', null, campo(entra ? t('Factura N°') : t('Boleta o factura N°'), escrito(p.b, 'externo', () => p.guardar(), { maxLength: 40, inputMode: 'numeric' }))),
    entra && h('div.botones', null, porWhatsApp(d.contacto_id, d.lineas.filter((x) => x.pedida > 0).map((x) => [x.producto, x.pedida]))),
    d.se_anula && !red.sinSenal && h('div.acciones', null,
      h('button.quieto', { onclick: cambiar }, entra ? t('Cambiar la compra') : t('Cambiar el pedido')), h('button.quieto.peligro', { onclick: anular }, t('Anular'))),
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
