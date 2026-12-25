// Um pendente aberto: preparar o pedido de um cliente ou receber uma compra. O progresso fica no aparelho.
import {
  api, avisar, cabeza, campo, corta, cuando, diaSolo, dialogo, estado, Falla, h, icono, intentar, letrero, medida, num, numero,
  ocupado, pregunta, red, tituloDoc, uuid, varios,
} from '../piezas.js';
import { ahora, ciclo, deAqui, encolar, enColaDe, hoy, local, separarCodigo } from '../local.js';
import { enBodegaDe, ir, repintar } from '../app.js';
import { buscador } from '../buscador.js';
import { sonar } from '../camara.js';
import { recuperar } from './mover.js';

const redondo = (n) => Math.round(n * 1000) / 1000;
const llave = (id) => `borrador-${estado.usuario.id}-doc${id}`;
/** Devolve à tela o que o servidor não aceitou. */
export const recuperarPedido = (id, b) => localStorage.setItem(llave(id), JSON.stringify(b));

function cargar(d, entra) {
  try {
    const b = JSON.parse(localStorage.getItem(llave(d.id)));
    if (Array.isArray(b?.lineas)) return b;
  } catch { /* rascunho ilegível: começa de novo */ }
  const lineas = d.lineas.map((x) => ({
    id: x.producto, nombre: x.nombre, sku: x.sku, unidad: x.unidad, controla_lote: x.controla_lote, pedida: x.pedida,
    ubicacion: deAqui(x.producto, d.bodega_id)?.ubicacion || '', hecha: entra ? null : 0, danada: null, lote: '', vencimiento: '',
  }));
  // Pela localização: quem prepara anda uma vez só pela bodega. Sem localização, no fim.
  if (!entra) lineas.sort((x, y) => (!x.ubicacion - !y.ubicacion) || x.ubicacion.localeCompare(y.ubicacion, 'es', { numeric: true }));
  return { externo: d.externo, lineas };
}

export function preparar(d, q) {
  const entra = d.tipo === 'ENTRADA', quien = d.contacto || (entra ? 'Sin proveedor' : '');
  const enCola = enColaDe(d.id);
  if (enCola) {
    return h('div.documento', { class: d.tipo.toLowerCase() }, cabeza(tituloDoc(d), { volver: '#/documentos?filtro=pendientes', bajo: quien }),
      h('p.cinta', null, entra ? 'Ya la recibiste en este aparato.' : 'Ya lo entregaste en este aparato.', ' Sube solo cuando vuelva la señal. ', h('a', { href: '#/pendientes' }, 'Ver lo pendiente')));
  }
  const b = cargar(d, entra), nodos = new Map();
  const guardar = () => localStorage.setItem(llave(d.id), JSON.stringify(b));
  const olvidar = () => localStorage.removeItem(llave(d.id));
  /** Soma por produto: ao receber, um produto pode vir em vários lotes. */
  const suma = (id, k = 'hecha') => redondo(b.lineas.reduce((s, x) => s + (x.id === id ? x[k] || 0 : 0), 0));
  const faltan = () => b.lineas.filter((x) => x.pedida > 0).map((x) => ({ x, n: redondo(x.pedida - suma(x.id)) })).filter((f) => f.n > 0);

  // ------------------------------------------------ linhas
  const lista = h('div.lineas', { class: entra ? 'recibir' : 'preparar' });
  function linea(x) {
    let previa = x.hecha;
    const cambiar = (n) => { x.hecha = n; guardar(); pintar(); };
    const cantidad = numero(x.hecha, {
      decimales: x.unidad !== 'UN', placeholder: '0', 'aria-label': `${entra ? 'Llegaron' : 'Preparadas'} de ${x.nombre}`, alCambiar: cambiar,
      onfocus: () => { previa = x.hecha; cantidad.select(); },
      onkeydown: (ev) => {
        if (ev.key !== 'Enter') return;
        ev.preventDefault();
        const s = separarCodigo(cantidad.value);
        if (s) { cambiar(s.cantidad ?? previa); cantidad.poner(x.hecha); lector.leer(s.codigo); }
        lector.enfocar();
      },
    });
    const avance = h('p.avance'), n2 = h('div.linea', null,
      h('div.que', null, h('b', null, x.nombre), h('small', null, x.sku, ' ', letrero(x.ubicacion)), avance));
    if (entra) {
      const danada = numero(x.danada, { decimales: x.unidad !== 'UN', placeholder: '0', alCambiar: (n) => { x.danada = n; guardar(); pintar(); } });
      n2.append(h('div.numeros', null, campo('Llegaron', cantidad), campo('Dañadas', danada)));
      if (x.controla_lote) {
        const lote = h('input', { value: x.lote, maxLength: 40, autocomplete: 'off', oninput: () => { x.lote = lote.value; guardar(); } });
        const vence = h('input', { type: 'date', value: x.vencimiento, onchange: () => { x.vencimiento = vence.value; guardar(); } });
        n2.append(h('div.lote-linea', null, campo('Lote N°', lote), campo('Vence', vence),
          h('button.quieto', { type: 'button', onclick: () => abrirOtra(x, { pedida: 0, hecha: null, danada: null, lote: '', vencimiento: '' }) }, icono('mas1'), 'Otro lote')));
      }
      if (!x.pedida) {
        n2.append(h('button.quieto.quitar', { type: 'button', 'aria-label': `Quitar ${x.nombre}`, onclick: () => {
          b.lineas = b.lineas.filter((y) => y !== x);
          nodos.delete(x);
          n2.remove();
          guardar();
          pintar();
        } }, icono('cerrar')));
      }
    } else {
      const paso = (n) => () => { cambiar(Math.min(x.pedida, Math.max(0, redondo((x.hecha || 0) + n)))); cantidad.poner(x.hecha); };
      n2.append(h('div.cuenta', null,
        h('button', { type: 'button', 'aria-label': 'Uno menos', onclick: paso(-1) }, icono('menos')), cantidad,
        h('button', { type: 'button', 'aria-label': 'Uno más', onclick: paso(1) }, icono('mas1'))));
    }
    n2.poner = () => cantidad.poner(x.hecha);
    n2.pintar = () => {
      const van = suma(x.id), falta = redondo(x.pedida - van);
      avance.replaceChildren(...(x.pedida
        ? [h('b', null, num(van)), ` de ${medida(x.pedida, x.unidad)}`, falta > 0 && van > 0 ? ` · ${falta === 1 ? 'falta' : 'faltan'} ${num(falta)}` : falta < 0 ? ` · ${num(-falta)} de más` : '']
        : [entra && d.lineas.some((l) => l.producto === x.id) ? 'otro lote' : 'no estaba en la compra']));
      avance.classList.toggle('completo', x.pedida > 0 && falta <= 0);
      avance.classList.toggle('falta', falta > 0 && van > 0);
    };
    nodos.set(x, n2);
    return n2;
  }
  function abrirOtra(junto, cambios) {
    const x = { ...junto, ...cambios }, i = b.lineas.indexOf(junto);
    b.lineas.splice(i < 0 ? 0 : i + 1, 0, x);
    if (i < 0) lista.prepend(linea(x)); else nodos.get(junto).after(linea(x));
    guardar();
    pintar();
    nodos.get(x).querySelector('input').focus();
    return x;
  }

  /** Lê o que se pega da prateleira, ou o que desce do caminhão. */
  async function agregar(p, factor = 1) {
    const alerta = (texto) => { sonar(false); avisar(texto, true); };
    limpiarError();
    let x = b.lineas.findLast((y) => y.id === p.id);
    if (!x) {
      if (!entra) return alerta(`${p.nombre} no es de este pedido.`);
      if (!await pregunta('No estaba en la compra', `¿Llegó también ${p.nombre}?`, 'Sí, agregarlo')) return undefined;
      x = abrirOtra({ id: p.id, nombre: p.nombre, sku: p.sku, unidad: p.unidad, controla_lote: p.controla_lote, ubicacion: p.ubicacion },
        { pedida: 0, hecha: 0, danada: null, lote: '', vencimiento: '' });
    }
    if (!entra && redondo((x.hecha || 0) + factor) > x.pedida) {
      const resta = redondo(x.pedida - (x.hecha || 0));
      return alerta(resta > 0 ? `De ${p.nombre} solo faltan ${num(resta)}.` : `${p.nombre} ya está completo.`);
    }
    x.hecha = redondo((x.hecha || 0) + factor);
    guardar();
    const n = nodos.get(x);
    n.poner();
    n.scrollIntoView({ block: 'nearest' });
    n.classList.remove('nueva');
    n.getBoundingClientRect();
    n.classList.add('nueva');
    pintar();
    return `${x.nombre}: ${num(suma(x.id))}${x.pedida ? ` de ${num(x.pedida)}` : ''}`;
  }

  // ------------------------------------------------ rodapé
  const errores = h('div.errores', { hidden: true, role: 'alert' }), resumen = h('div'), limpiarError = () => { errores.hidden = true; };
  const mostrarError = (t) => { errores.replaceChildren(...t.split('\n').map((x) => h('p', null, x))); errores.hidden = false; };
  const btn = h('button.principal', { type: 'button', onclick: () => cerrar() });
  const externo = h('input', { value: b.externo, maxLength: 40, autocomplete: 'off', inputMode: 'numeric', oninput: () => { b.externo = externo.value; guardar(); } });
  function pintar() {
    nodos.forEach((n) => n.pintar());
    const f = faltan();
    if (entra) {
      const danadas = b.lineas.reduce((s, x) => s + (x.danada || 0), 0), llegaron = b.lineas.reduce((s, x) => s + (x.hecha || 0), 0);
      const par = (t, n, clase = '') => h('div.par', { class: clase }, h('span', null, t), h('b', null, num(redondo(n))));
      resumen.replaceChildren(h('div.reparto', null, par(`Entran a ${d.bodega}`, llegaron - danadas),
        danadas > 0 && par(`Van a ${estado.danados?.nombre || 'Dañados'}`, danadas), f.length > 0 && par('Faltan', f.reduce((s, x) => s + x.n, 0), 'rojo')));
    } else {
      resumen.replaceChildren(h('div.resumen', null, h('span', null, f.length ? `${f.length === 1 ? 'Falta' : 'Faltan'} ${varios(f.length, 'producto', 'productos')}` : 'Está todo listo')));
    }
    btn.replaceChildren(entra ? 'Cerrar entrada' : f.length ? 'Entregar incompleto' : 'Entregar', h('kbd', null, 'F10'));
  }

  const preguntarResto = (f) => dialogo(entra ? 'No llegó todo' : 'Entregar incompleto', (listo) => [
    h('div', null, f.slice(0, 8).map(({ x, n }) => h('div.par', null, h('span', null, x.nombre), h('b', null, `${n === 1 ? 'falta' : 'faltan'} ${num(n)}`))),
      f.length > 8 && h('p.nota', null, `y ${num(f.length - 8)} más`)),
    h('p', null, '¿Qué hacemos con lo que falta?'),
    h('div.pila', null,
      h('button.principal', { type: 'button', onclick: () => listo('pendiente') }, entra ? 'Sigue por llegar' : 'Dejarlo pendiente'),
      h('button', { type: 'button', onclick: () => listo('no') }, entra ? 'No va a llegar' : 'No se entregará'),
      h('button.quieto', { type: 'button', onclick: () => listo() }, 'Volver'))]);

  let enviando = false;
  async function cerrar(extra = {}) {
    if (enviando) return;
    limpiarError();
    const mal = (texto, x, i = 0) => { mostrarError(texto); nodos.get(x)?.querySelectorAll('input')[i]?.focus(); };
    for (const x of b.lineas) {
      if (Number.isNaN(x.hecha) || Number.isNaN(x.danada)) { mal(`Revisa los números de ${x.nombre}.`, x); return; }
      if (!entra && x.hecha > x.pedida) { mal(`El pedido es de ${medida(x.pedida, x.unidad)} de ${x.nombre}.`, x); return; }
      if ((x.danada || 0) > (x.hecha || 0)) { mal(`${x.nombre}: hay más dañadas que las que llegaron.`, x, 1); return; }
      if (entra && x.hecha > 0 && x.controla_lote && !x.lote.trim() && !x.vencimiento) { mal(`Falta el lote o el vencimiento de ${x.nombre}.`, x, 2); return; }
    }
    const van = b.lineas.filter((x) => x.hecha > 0);
    if (!van.length) { mostrarError(entra ? 'Escribe cuánto llegó.' : 'Todavía no hay nada preparado.'); return; }
    const vencida = entra && van.find((x) => x.controla_lote && x.vencimiento && x.vencimiento < hoy());
    if (vencida && !extra.vencido) {
      if (await pregunta('Llegó vencido', `${vencida.nombre} venció el ${corta(vencida.vencimiento)}. Si lo recibes, va a ${estado.danados?.nombre || 'Dañados'} y no se vende.`, 'Recibirlo ahí', 'Corregir')) cerrar({ ...extra, vencido: true });
      return;
    }
    const f = faltan(), resto = extra.resto || (f.length ? await preguntarResto(f) : 'no');
    if (!resto) return;
    const datos = {
      ...extra, resto, externo: b.externo,
      lineas: van.map((x) => ({ producto: x.id, hecha: x.hecha, ...(entra && { danada: x.danada || 0, lote: x.lote, vencimiento: x.vencimiento || null }) })),
    };
    enviando = zona.inert = true;
    ocupado(btn, true);
    let error;
    try {
      if (red.sinSenal || local.cola.some((x) => x.estado === 'espera')) await ciclo();
      if (red.sinSenal && local.listo) throw new Falla('Sin señal.', 0);
      const r = await api('POST', `documentos/${d.id}/entregar`, datos);
      olvidar();
      await ciclo();
      avisar(`${tituloDoc(r)} registrada.${r.resto ? ` Lo que faltó quedó en ${tituloDoc(r.resto)}.` : ''}`);
      repintar();
    } catch (e) {
      if (!(e instanceof Falla)) throw e;
      error = e;
    } finally {
      enviando = zona.inert = false;
      ocupado(btn, false);
    }
    if (error) await fallo(error, datos, { ...extra, resto });
  }
  async function fallo(e, datos, extra) {
    if (e.estado === 0 && local.guarda && local.listo) {
      try {
        await encolar({ ...datos, fecha: ahora() }, b, quien, d);
        olvidar();
        repintar();
      } catch (x) {
        if (!(x instanceof Falla)) throw x;
        mostrarError(x.message);
      }
      return;
    }
    if (e.codigo === 'repetida') {
      if (await pregunta('Factura repetida', e.message, 'Sí, es otra', 'No, cancelar')) cerrar({ ...extra, confirmar: true });
      return;
    }
    if (['ya_guardado', 'anulado'].includes(e.codigo)) { olvidar(); avisar(e.message, true); await ciclo(); repintar(); return; }
    if (e.estado !== 401) mostrarError(e.message);
  }

  // ------------------------------------------------ anular ou refazer
  const anular = (ev) => {
    const boton = ev.currentTarget;
    return pregunta(`¿Anular ${tituloDoc(d)}?`, entra ? 'Deja de contar como por llegar. El stock no cambia.' : 'Lo reservado queda libre en el momento. El stock no cambia.', 'Anular', 'Volver')
      .then((si) => si && intentar(boton, async () => { await api('POST', `documentos/${d.id}/anular`); olvidar(); await ciclo(); avisar(`${tituloDoc(d)}: anulado.`); repintar(); }));
  };
  /** Um pedido não se edita: anula-se e a lista volta para a tela de entrada ou saída, já preenchida. */
  async function cambiar(ev) {
    const boton = ev.currentTarget, tipo = d.tipo.toLowerCase();
    if (!await pregunta(`Cambiar ${tituloDoc(d)}`, `Se anula y la lista vuelve a ${entra ? 'Entrada' : 'Salida'} para que la corrijas y la guardes otra vez.`, 'Cambiar')) return;
    const borrador = {
      uid: uuid(), motivo: d.motivo, contacto: d.contacto_id || '', externo: d.externo, nota: d.nota, entrega: d.entrega || '',
      lineas: d.lineas.map((x) => ({
        id: x.producto, nombre: x.nombre, sku: x.sku, unidad: x.unidad, controla_lote: x.controla_lote, cantidad: x.pedida, disponible: 0,
        ubicacion: '', costo: x.costo ?? null, precio: x.precio, ...(({ ubicacion, disponible, costo }) => ({ ubicacion, disponible, actual: costo }))(deAqui(x.producto, d.bodega_id) || {}),
      })),
    };
    if (!recuperar(tipo, borrador)) { avisar(`Primero termina la ${tipo} que tienes a medias.`, true); return; }
    await intentar(boton, async () => {
      try {
        await api('POST', `documentos/${d.id}/anular`);
      } catch (e) {
        localStorage.removeItem(`borrador-${estado.usuario.id}-${tipo}`);
        throw e;
      }
      olvidar();
      await ciclo();
      if (estado.bodega.id !== d.bodega_id) enBodegaDe(d.bodega_id);
      ir(tipo);
    });
  }

  // ------------------------------------------------ montagem
  const lector = buscador({
    texto: entra ? 'Escanea lo que llegó' : 'Escanea cada producto', alElegir: agregar, seguido: true,
    crear: (codigo) => ir(`productos/nuevo?volver=${encodeURIComponent('documentos/' + d.id)}&codigo=${encodeURIComponent(codigo)}`),
  });
  const btnTodo = h('button.quieto', { type: 'button', onclick: () => {
    for (const x of b.lineas) if (x.pedida && suma(x.id) < x.pedida) { x.hecha = redondo((x.hecha || 0) + x.pedida - suma(x.id)); nodos.get(x).poner(); }
    guardar();
    pintar();
  } }, icono('bien'), entra ? 'Llegó todo' : 'Está todo');
  const pie = h('div.pie', null, errores, resumen, h('div.botones', null, btn));
  const zona = h('div.mover', { class: entra ? 'recibo' : 'pedido salida' },
    cabeza(entra ? `Recibir ${tituloDoc(d).toLowerCase()}` : `Preparar ${tituloDoc(d).toLowerCase()}`, {
      volver: '#/documentos?filtro=pendientes', bajo: [quien, d.bodega, d.entrega && `${entra ? 'llega' : 'entrega'} ${diaSolo(d.entrega).toLowerCase()}`].filter(Boolean).join(' · '),
    }),
    h('div.lector', null, lector),
    d.nota && h('p.cinta', null, d.nota),
    h('div.barra-lista', null, h('small', null, `${d.quien} · ${cuando(d.fecha)}`), btnTodo),
    lista,
    h('div.papel', null, campo(entra ? 'Factura N°' : 'Boleta o factura N°', externo)),
    d.se_anula && !red.sinSenal && h('div.acciones', null,
      h('button.quieto', { type: 'button', onclick: cambiar }, `Cambiar ${entra ? 'la compra' : 'el pedido'}`), h('button.quieto.peligro', { type: 'button', onclick: anular }, 'Anular')),
    pie);
  const tecla = (ev) => {
    if (!zona.isConnected) { removeEventListener('keydown', tecla); return; }
    if (ev.key !== 'F10' || document.querySelector('dialog[open]')) return;
    ev.preventDefault();
    cerrar();
  };
  addEventListener('keydown', tecla);
  b.lineas.forEach((x) => lista.append(linea(x)));
  pintar();
  if (q.get('agregar')) {
    history.replaceState(history.state, '', '#/documentos/' + d.id);
    const p = deAqui(Number(q.get('agregar')));
    if (p) setTimeout(() => agregar(p, Number(q.get('factor')) || 1)); // pergunta algo: só depois de estar na tela
  }
  return zona;
}
