// Entrada, salida e traslado: ler produtos, acertar quantidades e registrar. Também pedido e compra por chegar.
import {
  api, avisar, campo, cuando, deLotes, dialogo, elegir, esAdmin, estado, Falla, fecha, h, hoy, icono, leer, letrero, medida, MOTIVO,
  nombreLote, num, numero, pesos, pregunta, red, tituloDoc, uuid, varios,
} from '../piezas.js';
import { ahora, ciclo, deAqui, encolar, local, lotesDe, repartir, saleVencido, separarCodigo } from '../local.js';
import { ir } from '../app.js';
import { buscador } from '../buscador.js';
import { elegirContacto } from './mas.js';

const TIPOS = {
  entrada: { motivos: ['COMPRA', 'SALDO_INICIAL'], boton: 'Registrar entrada', titulo: 'Entrada', la: 'la', una: 'una', esta: 'esta', hecho: 'registrada' },
  salida: { motivos: ['VENTA', 'CONSUMO', 'MERMA', 'DEV_PROVEEDOR'], boton: 'Registrar salida', titulo: 'Salida', la: 'la', una: 'una', esta: 'esta', hecho: 'registrada' },
  traslado: { motivos: ['TRASLADO'], boton: 'Registrar traslado', titulo: 'Traslado', la: 'el', una: 'un', esta: 'este', hecho: 'registrado' },
};

// O rascunho fica no aparelho até registrar: fechar o app ou perder o sinal não apaga nada.
const llave = (tipo) => `borrador-${estado.usuario.id}-${tipo}`;
function cargar(tipo) {
  try {
    const b = JSON.parse(localStorage.getItem(llave(tipo)));
    if (b?.uid && Array.isArray(b.lineas)) return b;
  } catch { /* rascunho ilegível: começa outro */ }
  return nuevo(TIPOS[tipo].motivos[0]);
}
const nuevo = (motivo) => ({ uid: uuid(), motivo, contacto: '', externo: '', nota: '', lineas: [] });

/** Põe um rascunho na tela de movimento. Falso, com aviso, se já há outro pela metade. */
export function dejarBorrador(tipo, b) {
  if (cargar(tipo).lineas.length) {
    avisar(`Primero termina o descarta ${TIPOS[tipo].la} ${tipo} que tienes a medias.`, true);
    return false;
  }
  localStorage.setItem(llave(tipo), JSON.stringify(b));
  return true;
}
/** Devolve à tela um movimento que o servidor recusou. */
export const recuperar = (x) => dejarBorrador(x.datos.tipo.toLowerCase(), { ...x.borrador, hecho_en: x.datos.fecha });
export const borradores = () => (estado.usuario.rol === 'CONSULTA' ? [] : Object.keys(TIPOS)
  .map((tipo) => ({ tipo, una: `${TIPOS[tipo].una} ${tipo}`, n: cargar(tipo).lineas.length })).filter((b) => b.n));

/** Uma linha de rascunho a partir de um produto. */
export const lineaDe = (p, cantidad, extra = {}) => ({
  id: p.id, nombre: p.nombre, sku: p.sku, unidad: p.unidad, ubicacion: p.ubicacion, disponible: p.disponible, conLote: p.controla_lote,
  cantidad, costo: null, actual: p.costo, precio: p.precio, ...extra,
});

export async function mover({ arg: tipo, q }) {
  const T = TIPOS[tipo], entra = tipo === 'entrada', viaja = tipo === 'traslado', lo = viaja ? 'lo' : 'la';
  let b = cargar(tipo);
  const guardar = () => (b.lineas.length ? localStorage.setItem(llave(tipo), JSON.stringify(b)) : localStorage.removeItem(llave(tipo)));
  const nodos = new Map(); // linha -> elemento
  const conDanados = [...estado.bodegas, ...(estado.danados ? [estado.danados] : [])];

  // ---------------------------------------------- de onde e para onde
  const desdeDanados = () => tipo === 'salida' && ['MERMA', 'DEV_PROVEEDOR'].includes(b.motivo);
  function origen() {
    const puede = viaja || desdeDanados() ? conDanados : [];
    return puede.find((x) => x.id === b.de) || estado.bodegas.find((x) => x.id === b.bodega) || estado.bodega;
  }
  const destino = () => conDanados.find((x) => x.id === b.a && x.id !== origen().id) || conDanados.find((x) => x.id !== origen().id);
  const sinFreno = () => saleVencido({ motivo: b.motivo, bodega: origen().id, destino: viaja ? destino().id : null });
  /** O que há para tirar. Num pedido que se está mudando, o que ele mesmo reservou também conta. */
  const hay = (x) => {
    const p = deAqui(x.id, origen().id);
    return redondo((p ? (sinFreno() ? p.fisico : p.disponible) : x.disponible) + (x.propia || 0));
  };

  const cajaDe = h('div'), cajaA = h('div');
  function pintarLugares() {
    const de = elegir(conDanados.map((x) => [x.id, x.nombre]), origen().id, {
      onchange: () => { b.de = Number(de.value); if (b.a === b.de) b.a = null; guardar(); pintarLugares(); repasar(); },
    });
    cajaDe.replaceChildren(...(viaja || (desdeDanados() && estado.danados) ? [campo(viaja ? 'De' : 'Sale de', de)] : []));
    if (viaja) {
      const a = elegir(conDanados.filter((x) => x.id !== origen().id).map((x) => [x.id, x.nombre]), destino().id, {
        onchange: () => { b.a = Number(a.value); guardar(); repasar(); },
      });
      cajaA.replaceChildren(campo('A', a));
    }
    bajo.textContent = viaja ? '' : entra ? `Llega a ${origen().nombre}` : `Sale de ${origen().nombre}`;
  }
  const repasar = () => { nodos.forEach((n) => n.pintar()); sumar(); };

  // ---------------------------------------------- cabeçalho do documento
  const bajo = h('p');
  const motivo = elegir(T.motivos.map((m) => [m, MOTIVO[m]]), b.motivo, {
    'aria-label': 'Motivo', onchange: () => { b.motivo = motivo.value; guardar(); segunMotivo(); },
  });
  const cajaContacto = h('div');
  const externo = h('input', { value: b.externo, maxLength: 40, autocomplete: 'off', inputMode: 'numeric', oninput: () => { b.externo = externo.value; guardar(); } });
  const nota = h('input', { value: b.nota, maxLength: 300, autocomplete: 'off', oninput: () => { b.nota = nota.value; guardar(); } });
  const cajaExterno = h('div.larga'), cajaNota = h('div.larga');
  const entrega = h('input', { type: 'date', value: b.entrega || '', onchange: () => { b.entrega = entrega.value; guardar(); } });

  async function segunMotivo() {
    const m = b.motivo;
    const rol = m === 'COMPRA' || m === 'DEV_PROVEEDOR' ? 'proveedor' : m === 'VENTA' ? 'cliente' : null;
    if (cajaContacto.dataset.rol !== String(rol)) {
      cajaContacto.dataset.rol = String(rol);
      if (rol) {
        const s = await elegirContacto(rol, b.contacto);
        s.addEventListener('change', () => { b.contacto = s.value; guardar(); });
        b.contacto = s.value;
        cajaContacto.replaceChildren(campo(rol === 'cliente' ? (b.edita ? 'Cliente' : 'Cliente (opcional)') : 'Proveedor', s));
      } else {
        b.contacto = '';
        cajaContacto.replaceChildren();
      }
    }
    if (rol) cajaExterno.replaceChildren(campo(m === 'VENTA' ? 'Boleta o factura N°' : m === 'COMPRA' ? 'Factura N°' : 'Guía o nota N°', externo));
    else { cajaExterno.replaceChildren(); b.externo = externo.value = ''; }
    if (m === 'CONSUMO' || m === 'MERMA' || b.edita) cajaNota.replaceChildren(campo(b.edita ? 'Nota' : m === 'CONSUMO' ? '¿Para quién o qué?' : '¿Qué pasó?', nota));
    else { cajaNota.replaceChildren(); b.nota = nota.value = ''; }
    lista.classList.toggle('sin-precio', !entra && m !== 'VENTA');
    esperar.hidden = b.edita || !(m === 'COMPRA' || (m === 'VENTA' && estado.empresa.usa_pedidos));
    pintarLugares();
    repasar();
  }

  // ---------------------------------------------- linhas
  const lista = h('div.lineas');
  const nadie = h('p.guia', null, 'Lee el código de un producto o búscalo por nombre. Si lo lees otra vez, suma uno más.');

  function agregar(p, factor = 1, codigo = '') {
    p = deAqui(p.id, origen().id) || p;
    if (p.activo === false) { mostrarError([`${p.nombre} está desactivado.`]); return; }
    hecho.hidden = true;
    limpiarError();
    let x = b.lineas.find((l) => l.id === p.id); // a mais nova: na entrada, o último lote que se abriu
    if (x) {
      x.cantidad = redondo((x.cantidad || 0) + factor);
      x.lotes = null;
    } else {
      x = lineaDe(p, factor, b.edita ? { conLote: false } : {}); // num pedido não se aparta lote
      b.lineas.unshift(x);
      lista.prepend(linea(x));
    }
    if (codigo && factor > 1) x.caja = factor;
    guardar();
    resaltar(x);
    return `${x.nombre}: ${num(x.cantidad)}`;
  }
  function resaltar(x) {
    const n = nodos.get(x);
    n.pintar(true);
    n.scrollIntoView({ block: 'nearest' });
    n.classList.remove('nueva');
    n.getBoundingClientRect();
    n.classList.add('nueva');
    sumar();
  }

  /** Lote e vencimento do que entra. Se o lote já existe, a data vem sozinha. */
  function lotesQueEntran(x) {
    const lote = h('input', { value: x.lote || '', maxLength: 40, autocomplete: 'off', autocapitalize: 'characters', oninput: () => {
      x.lote = lote.value.trim();
      const ya = conDanados.flatMap((d) => lotesDe(x.id, d.id)).find((l) => l.lote === x.lote);
      if (ya?.vencimiento) { x.vencimiento = vence.value = ya.vencimiento; }
      guardar();
      nodos.get(x).pintar();
    } });
    const vence = h('input', { type: 'date', value: x.vencimiento || '', onchange: () => { x.vencimiento = vence.value; guardar(); limpiarError(); nodos.get(x).pintar(); } });
    return h('div.lotes', null, campo('Vence', vence), campo('Lote (opcional)', lote),
      h('button.quieto', { type: 'button', onclick: () => {
        const otra = { ...x, cantidad: 1, lote: '', vencimiento: '', caja: undefined };
        b.lineas.splice(b.lineas.indexOf(x), 0, otra);
        nodos.get(x).before(linea(otra));
        guardar();
        resaltar(otra);
      } }, icono('mas1'), 'Otro vencimiento'));
  }
  /** De que lotes sai. O app escolhe o que vence primeiro, e dá para trocar. */
  function lotesQueSalen(x) {
    const texto = h('span');
    const caja = h('div.lotes', null, texto, h('button.quieto', { type: 'button', onclick: async () => {
      const r = await elegirLotes(x, lotesDe(x.id, origen().id), sinFreno());
      if (!r) return;
      x.lotes = r;
      x.cantidad = redondo(r.reduce((s, l) => s + l.cantidad, 0));
      guardar();
      nodos.get(x).pintar(true);
      sumar();
    } }, 'Cambiar lote'));
    caja.pintar = () => {
      const van = x.lotes || repartir(x.id, origen().id, x.cantidad || 0, sinFreno());
      texto.textContent = van.length ? deLotes(van) : '';
      caja.hidden = !lotesDe(x.id, origen().id).length;
    };
    return caja;
  }

  function linea(x) {
    const poner = (n) => { x.cantidad = n; x.lotes = null; guardar(); limpiarError(); };
    const cantidad = numero(x.cantidad, {
      decimales: x.unidad !== 'UN', 'aria-label': `Cantidad de ${x.nombre}`,
      alCambiar: (n) => { poner(n); n2.pintar(); sumar(); },
      onfocus: () => { previa = x.cantidad; cantidad.select(); },
      onkeydown: (ev) => {
        if (ev.key !== 'Enter') return;
        ev.preventDefault();
        const s = separarCodigo(cantidad.value);
        if (s) { poner(s.cantidad ?? previa); n2.pintar(true); sumar(); lector.leer(s.codigo); }
        lector.enfocar();
      },
    });
    let previa = x.cantidad;
    const paso = (d) => () => { poner(Math.max(1, redondo((x.cantidad || 0) + d))); n2.pintar(true); sumar(); };
    const dinero = entra
      ? numero(x.costo, { costo: true, placeholder: x.actual ? num(Math.round(x.actual)) : '', 'aria-label': `Costo de ${x.nombre}`, alCambiar: (n) => { x.costo = n; guardar(); n2.pintar(); sumar(); } })
      : esAdmin()
        ? numero(x.precio, { decimales: false, 'aria-label': `Precio de ${x.nombre}`, alCambiar: (n) => { x.precio = n; guardar(); n2.pintar(); sumar(); } })
        : h('span', null, pesos(x.precio));
    const total = h('span.total'), queda = h('span.queda'), aviso = h('small.nota-linea');
    const lotes = x.conLote && (entra ? lotesQueEntran(x) : lotesQueSalen(x));
    const n2 = h('div.linea', null,
      h('div.que', null, h('b', null, x.nombre), h('small', null, x.sku, ' ', letrero(x.ubicacion)), aviso),
      h('div.cuenta', null,
        h('button', { type: 'button', 'aria-label': 'Uno menos', onclick: paso(-1) }, icono('menos')), cantidad,
        h('button', { type: 'button', 'aria-label': 'Uno más', onclick: paso(1) }, icono('mas1'))),
      h('label.dinero', null, h('span', null, entra ? 'Costo sin IVA' : 'Precio'), dinero),
      total, queda,
      h('button.quieto.quitar', { type: 'button', 'aria-label': `Quitar ${x.nombre}`, onclick: () => {
        b.lineas = b.lineas.filter((l) => l !== x);
        nodos.delete(x);
        n2.remove();
        guardar();
        sumar();
        lector.enfocar();
      } }, icono('cerrar')), lotes);
    n2.pintar = (tambienCantidad) => {
      if (tambienCantidad) cantidad.poner(x.cantidad);
      const n = x.cantidad || 0, unidad = entra ? x.costo ?? x.actual ?? 0 : x.precio || 0, tengo = hay(x);
      total.textContent = entra && !esAdmin() && x.costo === null ? '' : pesos(n * unidad);
      const resta = redondo(tengo + (entra ? n : -n));
      queda.textContent = num(resta);
      const falta = !entra && resta < 0, vencido = entra && b.motivo === 'COMPRA' && x.vencimiento && x.vencimiento < hoy();
      queda.classList.toggle('rojo', falta);
      const notas = [];
      if (x.caja && n % x.caja === 0 && x.unidad === 'UN') notas.push(`${varios(n / x.caja, 'caja', 'cajas')} de ${num(x.caja)}`);
      if (falta) notas.push(tengo > 0 ? `solo ${tengo === 1 ? 'queda' : 'quedan'} ${num(tengo)}` : 'no queda');
      else if (viaja) notas.push(`quedan ${num(resta)} en ${origen().nombre}`);
      if (vencido) notas.push(`ya venció el ${fecha(x.vencimiento)}: irá a ${estado.danados?.nombre || 'Dañados'}`);
      const sinCosto = entra && esAdmin() && !x.costo && !x.actual;
      if (sinCosto) notas.push('sin costo no se puede calcular el margen');
      aviso.textContent = notas.join(' · ');
      aviso.classList.toggle('rojo', falta || sinCosto || Boolean(vencido));
      if (lotes?.pintar) lotes.pintar();
    };
    nodos.set(x, n2);
    n2.pintar();
    return n2;
  }

  // ---------------------------------------------- rodapé
  const resumen = h('div.resumen'), errores = h('div.errores', { hidden: true, role: 'alert' });
  const hecho = h('div.hecho', { hidden: true, role: 'status' });
  const btn = h('button.principal', { type: 'button', onclick: () => registrar() }, b.edita ? 'Guardar cambios' : T.boton, h('kbd', null, 'F10'));
  const esperar = h('button.quieto.esperar', { type: 'button', hidden: true, onclick: () => dejarEsperando() },
    entra ? 'Dejar por llegar' : 'Guardar como pedido', h('kbd', null, 'F9'));
  const mostrarError = (textos) => { errores.replaceChildren(...textos.map((t) => h('p', null, t))); errores.hidden = false; };
  const limpiarError = () => { errores.hidden = true; };

  function sumar() {
    const unidades = b.lineas.reduce((s, x) => s + (x.unidad === 'UN' ? x.cantidad || 0 : 0), 0);
    const total = Math.round(b.lineas.reduce((s, x) => s + Math.round((x.cantidad || 0) * (entra ? x.costo ?? x.actual ?? 0 : x.precio || 0)), 0));
    const neto = Math.round(total / (1 + estado.empresa.iva / 100));
    const cuenta = `${varios(new Set(b.lineas.map((x) => x.id)).size, 'producto', 'productos')}${unidades ? ` · ${medida(unidades, 'UN')}` : ''}`;
    nadie.hidden = b.lineas.length > 0;
    pie.hidden = !b.lineas.length;
    guia.hidden = !viaja || !b.lineas.length;
    resumen.replaceChildren(h('span', null, cuenta));
    if (entra && (esAdmin() || b.lineas.some((x) => x.costo))) resumen.append(h('span', null, 'Neto ', h('b', null, pesos(total))));
    if (!entra && b.motivo === 'VENTA') {
      resumen.append(h('span.solo-pc', null, `Neto ${pesos(neto)} · IVA ${pesos(total - neto)}`), h('span', null, 'Total ', h('b', null, pesos(total))));
    }
  }

  /** Verdadeiro se os números estão bons. Senão mostra o que falta e leva até lá. */
  function revisar(conLotes = true) {
    limpiarError();
    const parar = (x, texto, campoMalo = 'input') => { mostrarError([texto]); nodos.get(x).querySelector(campoMalo).focus(); return false; };
    const mala = b.lineas.find((x) => !(x.cantidad > 0) || Number.isNaN(entra ? x.costo : x.precio));
    if (mala) return parar(mala, `Revisa los números de ${mala.nombre}.`);
    if (!entra || !conLotes || b.motivo !== 'COMPRA') return true;
    const sinLote = b.lineas.find((x) => x.conLote && !x.lote && !x.vencimiento);
    return sinLote ? parar(sinLote, `Falta cuándo vence ${sinLote.nombre}.`, '[type=date]') : true;
  }

  const lineasDe = (espera) => {
    if (espera) {
      // Um pedido não aparta lotes: quem prepara leva o que vencer primeiro naquele dia.
      const r = new Map();
      for (const x of b.lineas) {
        const y = r.get(x.id) || { producto: x.id, cantidad: 0, ...(entra ? { costo: x.costo } : { precio: x.precio }) };
        r.set(x.id, { ...y, cantidad: redondo(y.cantidad + x.cantidad) });
      }
      return [...r.values()];
    }
    return b.lineas.flatMap((x) => {
      if (entra) return { producto: x.id, cantidad: x.cantidad, costo: x.costo, lote: x.lote || '', vencimiento: x.vencimiento || null };
      return (x.lotes || [{ lote: '', cantidad: x.cantidad }]).map((l) => ({ producto: x.id, cantidad: l.cantidad, precio: x.precio, lote: l.lote }));
    });
  };

  let enviando = false;
  async function registrar(confirmar = [], espera = false) {
    if (enviando || !b.lineas.length || !revisar(!espera && !b.edita)) return;
    const vencidas = entra && !espera && !b.edita && b.motivo === 'COMPRA' ? b.lineas.filter((x) => x.vencimiento && x.vencimiento < hoy()) : [];
    if (vencidas.length && !confirmar.includes('vencido')) {
      if (!await preguntaVencido(vencidas.map((x) => x.nombre))) return;
      confirmar = [...confirmar, 'vencido'];
    }
    enviando = btn.disabled = esperar.disabled = zona.inert = true;
    const datos = {
      uid: b.uid, tipo: tipo.toUpperCase(), motivo: b.motivo, bodega: origen().id, ...(viaja && { destino: destino().id }),
      contacto: Number(b.contacto) || null, externo: b.externo, nota: b.nota, confirmar,
      ...(espera && { pendiente: true, entrega: b.entrega || null }),
      ...(b.hecho_en && { sin_senal: true, fecha: b.hecho_en }),
      lineas: lineasDe(espera || b.edita),
    };
    let d, error;
    try {
      // Se já faltava subir algo, vai primeiro: a ordem importa. Também mostra se o sinal voltou.
      if (red.sinSenal || local.cola.some((x) => x.estado === 'espera')) await ciclo();
      if (red.sinSenal && local.listo) throw new Falla('Sin señal.', 0);
      d = b.edita ? await api('PATCH', 'documentos/' + b.edita.id, { ...datos, entrega: b.entrega || null }) : await api('POST', 'documentos', datos);
    } catch (e) {
      if (!(e instanceof Falla)) throw e;
      error = e;
    } finally {
      // Solta a tela antes de qualquer pergunta: o que se digita logo depois não pode se perder.
      enviando = btn.disabled = esperar.disabled = zona.inert = false;
      if (matchMedia('(pointer: fine)').matches) lector.enfocar();
    }
    if (error?.estado === 0 && b.edita) { mostrarError(['Sin señal no se puede cambiar un pedido. Tus cambios quedan aquí hasta que vuelva.']); return; }
    if (error?.estado === 0 && local.guarda && local.listo) { await sinSenal(datos); return; }
    if (error) { await fallo(error, confirmar, espera); return; }
    const vuelve = b.edita;
    vaciar();
    if (vuelve) {
      await ciclo();
      avisar('Cambios guardados.');
      location.replace('#/pedido/' + vuelve.id);
      return;
    }
    ciclo();
    decirHecho(`${tituloDoc(d)} ${espera ? (entra ? 'queda por llegar' : 'guardado') : T.hecho}`,
      `${varios(d.productos, 'producto', 'productos')}${d.total ? ` · ${pesos(d.total)}` : ''}`, espera ? '#/pedido/' + d.id : '#/documentos/' + d.id);
  }
  function decirHecho(titulo, texto, href) {
    hecho.replaceChildren(icono('bien'), h('span', null, h('b', null, titulo), h('small', null, texto)), h('a.boton', { href }, 'Ver'));
    hecho.hidden = false;
    scrollTo(0, 0);
  }
  /** Pedido de cliente ou compra que ainda não chegou: pergunta só o que falta saber. */
  async function dejarEsperando() {
    if (enviando || esperar.hidden || !b.lineas.length || !revisar(false)) return;
    const rol = entra ? 'proveedor' : 'cliente';
    const quien = await elegirContacto(rol, b.contacto);
    const cuandoEs = h('input', { type: 'date', value: b.entrega || '', min: hoy() }), detalle = h('input', { value: b.nota || '', maxLength: 300, autocomplete: 'off' });
    const si = await dialogo(entra ? 'Dejar por llegar' : 'Guardar como pedido', (listo) => {
      const error = h('p.error', { hidden: true, role: 'alert' });
      return h('form', { noValidate: true, onsubmit: (ev) => {
        ev.preventDefault();
        if (!entra && !quien.value) { error.textContent = 'Elige el cliente del pedido.'; error.hidden = false; quien.focus(); return; }
        listo(true);
      } },
      h('p.nota', null, entra ? 'El stock no cambia hasta que llegue y lo recibas.' : 'Queda reservado: nadie más lo puede vender. El stock baja cuando lo entregues.'),
      campo(entra ? 'Proveedor' : 'Cliente', quien), campo(entra ? '¿Cuándo llega? (opcional)' : '¿Cuándo se entrega? (opcional)', cuandoEs),
      campo('Nota (opcional)', detalle), error,
      h('div.botones', null, h('button', { type: 'button', onclick: () => listo() }, 'Volver'), h('button.principal', { type: 'submit' }, 'Guardar')));
    });
    if (!si) return;
    Object.assign(b, { contacto: quien.value, entrega: cuandoEs.value, nota: detalle.value.trim() });
    guardar();
    await registrar([], true);
  }

  /** Fica na fila deste aparelho e sobe sozinho. O uid evita que suba duas vezes. */
  async function sinSenal(datos) {
    const pide = new Map();
    for (const x of b.lineas) pide.set(x.id, { ...x, cantidad: (pide.get(x.id)?.cantidad || 0) + x.cantidad });
    const faltan = entra || (estado.empresa.vende_sin_stock && !viaja) ? [] : [...pide.values()].filter((x) => x.cantidad > hay(x));
    if (faltan.length && !b.hecho_en) {
      const t = faltan.slice(0, 4).map((x) => `${x.nombre}: hay ${num(hay(x))}, ${datos.pendiente ? 'piden' : 'sacas'} ${num(x.cantidad)}`).join('. ');
      if (!await pregunta('Parece que no alcanza', `Según el stock de ${cuando(local.hora)}: ${t}. ${datos.pendiente ? 'Puedes guardar el pedido igual.' : 'Si de verdad salió, regístralo y quedará por revisar.'}`, datos.pendiente ? 'Guardar igual' : 'Registrar igual')) return;
    }
    const texto = `${datos.pendiente ? (entra ? 'Por llegar' : 'Pedido') : MOTIVO[b.motivo]} · ${pide.size === 1 ? b.lineas[0].nombre : varios(pide.size, 'producto', 'productos')}`;
    try {
      await encolar({ ...datos, fecha: b.hecho_en || ahora() }, b, texto);
    } catch (e) {
      if (!(e instanceof Falla)) throw e;
      mostrarError([e.message]);
      return;
    }
    vaciar();
    const o = viaja || (datos.pendiente && !entra) ? 'o' : 'a';
    decirHecho(`Guardad${o} en este aparato`, `Sube sol${o} cuando vuelva la señal.`, '#/pendientes');
  }
  async function fallo(e, confirmar, espera) {
    const otraVez = () => registrar([...confirmar, e.codigo], espera);
    if (e.codigo === 'repetida') {
      if (await pregunta('Factura repetida', e.message, 'Sí, es otra', 'No, cancelar')) await otraVez();
      return;
    }
    if (e.codigo === 'vencido') { if (await preguntaVencido([e.message])) await otraVez(); return; }
    if (e.codigo === 'no_alcanza') {
      if (await pregunta('No alcanza para todo', `${e.message.replaceAll('\n', ' ')} Puedes guardar el pedido igual, y entregarlo cuando llegue más.`, 'Guardar igual')) await otraVez();
      return;
    }
    if (e.codigo === 'ya_guardado') {
      const que = await dialogo('Ya estaba guardado', (listo) => [
        h('p', null, e.message, ' Pasó porque se cortó la conexión justo al registrar.'),
        h('div.pila', null,
          h('button.principal', { type: 'button', onclick: () => listo('ver') }, 'Ver lo que se guardó y vaciar esta lista'),
          h('button', { type: 'button', onclick: () => listo('otra') }, 'Dejar esta lista como un movimiento aparte'))]);
      if (que === 'ver') { vaciar(); ir('documentos/' + e.datos.documento); }
      if (que === 'otra') { b.uid = uuid(); guardar(); }
      return;
    }
    if (e.codigo === 'sin_stock') await refrescar();
    if (e.estado !== 401) mostrarError(e.message.split('\n'));
  }
  /** Outra pessoa mexeu no estoque: atualiza o que cada linha mostra. */
  async function refrescar() {
    await ciclo();
    repasar();
  }
  function vaciar() {
    b = nuevo(b.motivo);
    localStorage.removeItem(llave(tipo));
    nodos.clear();
    lista.replaceChildren();
    externo.value = nota.value = '';
    const s = cajaContacto.querySelector('select');
    if (s) s.value = '';
    pintarLugares();
    sumar();
  }
  async function cancelar() {
    const vuelve = b.edita ? 'pedido/' + b.edita.id : '';
    if (!b.lineas.length) { vaciar(); return ir(vuelve); }
    const que = await dialogo(b.edita ? '¿Guardaste los cambios?' : `¿Qué hacemos con ${T.esta} ${tipo}?`, (listo) => [
      h('p', null, b.edita ? `Lo que cambiaste en ${b.edita.titulo} todavía no está guardado.`
        : `Tiene ${varios(b.lineas.length, 'producto', 'productos')} y no está ${T.hecho}.`),
      h('div.pila', null,
        h('button.principal', { type: 'button', onclick: () => listo('dejar') }, `Dejar${lo} para después`),
        h('button', { type: 'button', onclick: () => listo('borrar') }, b.edita ? 'Descartar los cambios' : `Descartar${lo}`))]);
    if (que === 'borrar') vaciar();
    if (que) ir(que === 'borrar' ? vuelve : '');
    return undefined;
  }

  // ---------------------------------------------- montagem
  const lector = buscador({
    alElegir: agregar, seguido: true, bodega: () => origen().id,
    crear: (codigo) => ir(`productos/nuevo?volver=${tipo}&codigo=${encodeURIComponent(codigo)}`),
  });
  const guia = h('p.nota.sii', null, 'Si mueves mercadería por la calle, el SII exige guía de despacho.');
  const pie = h('div.pie', null, errores, resumen,
    h('div.botones', null, h('button', { type: 'button', onclick: cancelar }, 'Cancelar', h('kbd', null, 'Esc')), btn), esperar);
  const zona = h('div.mover', { class: tipo },
    h('header.cabeza', null,
      h('button.quieto.solo-movil', { type: 'button', 'aria-label': 'Cerrar', onclick: cancelar }, icono('cerrar')),
      h('div', null, h('h1', null, b.edita ? `Cambiar ${b.edita.titulo}` : T.titulo), bajo)),
    hecho,
    h('div.papel.datos-doc', null, viaja || b.edita ? null : campo('Motivo', motivo), cajaDe, cajaA, cajaContacto,
      b.edita && campo(entra ? 'Llega el' : 'Se entrega el', entrega), cajaExterno, cajaNota),
    h('div.lector', null, lector),
    nadie,
    h('div.titulos', { 'aria-hidden': 'true' }, ['Producto', 'Cantidad', viaja ? '' : entra ? 'Costo' : 'Precio', viaja ? '' : 'Total', 'Quedan', ''].map((t) => h('span', null, t))),
    lista, guia, pie);

  const tecla = (ev) => {
    if (!zona.isConnected) return removeEventListener('keydown', tecla);
    if (document.querySelector('dialog[open]')) return undefined;
    // preventDefault no Esc: sem ele, a mesma tecla fecharia a pergunta que acabou de abrir.
    if (ev.key === 'F10') { ev.preventDefault(); registrar(); }
    if (ev.key === 'F9') { ev.preventDefault(); dejarEsperando(); }
    if (ev.key === 'Escape') { ev.preventDefault(); cancelar(); }
    return undefined;
  };
  addEventListener('keydown', tecla);

  b.lineas.forEach((x) => lista.append(linea(x)));
  await segunMotivo();
  if (b.lineas.length) refrescar();
  if (q.get('agregar')) {
    const id = Number(q.get('agregar'));
    // Tira do endereço: recarregar a página não pode somar de novo.
    history.replaceState(history.state, '', '#/' + tipo);
    if (!deAqui(id)) await ciclo(); // recém-criado: ainda não estava neste aparelho
    const p = deAqui(id);
    if (p) agregar(p, leer(q.get('factor') || '1') || 1);
  }
  return zona;
}

export const preguntaVencido = (nombres) => pregunta('Producto vencido',
  `${nombres.join(', ')}: ya venció. Si igual lo recibes, va a ${estado.danados?.nombre || 'Dañados'} y no se puede vender.`, 'Recibirlo igual');

/** Quanto sai de cada lote. Devolve [{lote, cantidad}] ou nada se cancela. */
export function elegirLotes(x, lotes, conVencidos) {
  return dialogo(`Lotes de ${x.nombre}`, (listo) => {
    const van = new Map((x.lotes || []).map((l) => [l.lote, l.cantidad]));
    const error = h('p.error', { hidden: true, role: 'alert' });
    const filas = lotes.map((l) => ({
      l, n: numero(van.get(l.lote) ?? null, { decimales: x.unidad !== 'UN', placeholder: '0', disabled: !conVencidos && Boolean(l.vencimiento) && l.vencimiento < hoy() }),
    }));
    return h('form', { noValidate: true, onsubmit: (ev) => {
      ev.preventDefault();
      const r = filas.map(({ l, n }) => ({ lote: l.lote, cantidad: n.leer() })).filter((y) => y.cantidad !== 0 && y.cantidad !== null);
      const mal = r.some((y) => Number.isNaN(y.cantidad)) ? 'Revisa las cantidades.' : !r.length ? 'Escribe cuánto sale de cada lote.' : '';
      if (mal) { error.textContent = mal; error.hidden = false; return; }
      listo(r);
    } }, filas.map(({ l, n }) => {
      const t = nombreLote(l);
      return campo(t[0].toUpperCase() + t.slice(1), n, `Hay ${medida(l.cantidad, x.unidad)}.`);
    }), error, h('div.botones', null, h('button', { type: 'button', onclick: () => listo() }, 'Cancelar'), h('button.principal', { type: 'submit' }, 'Usar estos')));
  });
}

export const redondo = (n) => Math.round(n * 1000) / 1000;
