// Entrada, saída e traslado: ler produtos, acertar quantidades e registrar. Ou deixar pendente.
import {
  api, campo, corta, cuando, dialogo, elegir, esAdmin, estado, etiquetaLotes, Falla, formulario, h, icono, leer, letrero, medida, MOTIVO,
  num, numero, ocupado, pesos, pregunta, red, tituloDoc, uuid, varios,
} from '../piezas.js';
import { ahora, ciclo, deAqui, encolar, hoy, local, separarCodigo } from '../local.js';
import { ir } from '../app.js';
import { buscador } from '../buscador.js';
import { elegirContacto } from './mas.js';

const TIPOS = {
  entrada: { motivos: ['COMPRA', 'SALDO_INICIAL'], boton: 'Registrar entrada' },
  salida: { motivos: ['VENTA', 'CONSUMO', 'MERMA', 'DEV_PROVEEDOR'], boton: 'Registrar salida' },
  traslado: { motivos: ['TRASLADO'], boton: 'Registrar traslado' },
};
const ROL = { COMPRA: 'proveedor', DEV_PROVEEDOR: 'proveedor', VENTA: 'cliente' };
// O que fica pendente: a venda vira pedido, a compra fica por chegar.
const PENDIENTE = {
  VENTA: { boton: 'Guardar como pedido', titulo: 'Guardar pedido', fecha: '¿Para cuándo es?' },
  COMPRA: { boton: 'Dejar por llegar', titulo: 'Compra por llegar', fecha: '¿Cuándo llega?' },
};
const todas = () => [...estado.bodegas, ...(estado.danados ? [estado.danados] : [])];

// O rascunho fica no aparelho até registrar: fechar o app ou perder o sinal não apaga nada.
const llave = (tipo) => `borrador-${estado.usuario.id}-${tipo}`;
function cargar(tipo) {
  try {
    const b = JSON.parse(localStorage.getItem(llave(tipo)));
    if (b?.uid && Array.isArray(b.lineas)) return b;
  } catch { /* rascunho ilegível: começa outro */ }
  return nuevo(TIPOS[tipo].motivos[0]);
}
const nuevo = (motivo) => ({ uid: uuid(), motivo, contacto: '', externo: '', nota: '', de: '', a: '', lineas: [] });
/** Devolve à tela um movimento que o servidor recusou, ou um pedido que se vai refazer. Falso se já há outro a medias. */
export function recuperar(tipo, borrador) {
  if (cargar(tipo).lineas.length) return false;
  localStorage.setItem(llave(tipo), JSON.stringify({ ...nuevo(borrador.motivo), ...borrador }));
  return true;
}
export const borradores = () => (estado.usuario.rol === 'CONSULTA' ? [] : Object.keys(TIPOS)
  .map((tipo) => ({ tipo, n: cargar(tipo).lineas.length })).filter((b) => b.n));

export async function mover({ arg: tipo, q }) {
  const T = TIPOS[tipo], entra = tipo === 'entrada', traslado = tipo === 'traslado', el = traslado ? 'este' : 'esta';
  let b = cargar(tipo);
  const guardar = () => (b.lineas.length ? localStorage.setItem(llave(tipo), JSON.stringify(b)) : localStorage.removeItem(llave(tipo)));
  const nodos = new Map(); // linha -> nó na tela

  // ---------------------------------------------- de onde sai
  if (traslado) {
    const otras = estado.bodegas.filter((x) => x.id !== estado.bodega.id);
    b.de ||= estado.bodega.id;
    b.a = Number(q.get('a')) || b.a || (otras.length === 1 ? otras[0].id : otras.length ? '' : estado.danados?.id || '');
  }
  /** Quebrado e vencido saem também de Dañados. O resto sai sempre da bodega escolhida em cima. */
  const deDanados = () => tipo === 'salida' && ['MERMA', 'DEV_PROVEEDOR'].includes(b.motivo) && estado.danados;
  const origen = () => (traslado || deDanados() ? Number(b.de) || estado.bodega.id : estado.bodega.id);
  const nombreDe = (id) => todas().find((x) => x.id === id)?.nombre || '';
  /** Merma, devolução e o que vai para Dañados podem levar o vencido. */
  const vencidoSale = () => ['MERMA', 'DEV_PROVEEDOR'].includes(b.motivo) || (traslado && Number(b.a) === estado.danados?.id);
  function deLaOrigen(id) {
    const p = deAqui(id, origen());
    return p && { ...p, disponible: vencidoSale() ? p.fisico : p.disponible };
  }

  // ---------------------------------------------- cabeçalho do documento
  const motivo = elegir(T.motivos.map((m) => [m, MOTIVO[m]]), b.motivo, {
    'aria-label': 'Motivo', onchange: () => { b.motivo = motivo.value; guardar(); segunMotivo(); },
  });
  const cajaContacto = h('div'), cajaLugar = h('div');
  const externo = h('input', { value: b.externo, maxLength: 40, autocomplete: 'off', inputMode: 'numeric', oninput: () => { b.externo = externo.value; guardar(); } });
  const nota = h('input', { value: b.nota, maxLength: 300, autocomplete: 'off', oninput: () => { b.nota = nota.value; guardar(); } });
  const cajaExterno = h('div.larga'), cajaNota = h('div.larga');
  const lugar = (k, opciones, props) => elegir(opciones.map((x) => [x.id, x.nombre]), b[k], {
    ...props, onchange: (ev) => { b[k] = Number(ev.target.value); guardar(); alCambiarLugar(); },
  });

  async function segunMotivo() {
    const m = b.motivo, rol = ROL[m];
    if (cajaContacto.dataset.rol !== String(rol)) {
      cajaContacto.dataset.rol = String(rol);
      if (rol) {
        const s = await elegirContacto(rol, b.contacto);
        s.addEventListener('change', () => { b.contacto = s.value; guardar(); });
        b.contacto = s.value;
        cajaContacto.replaceChildren(campo(rol === 'proveedor' ? 'Proveedor' : estado.empresa.usa_pedidos ? 'Cliente' : 'Cliente (opcional)', s));
      } else {
        b.contacto = '';
        cajaContacto.replaceChildren();
      }
    }
    if (rol) cajaExterno.replaceChildren(campo(m === 'VENTA' ? 'Boleta o factura N°' : m === 'COMPRA' ? 'Factura N°' : 'Guía o nota N°', externo));
    else { cajaExterno.replaceChildren(); b.externo = externo.value = ''; }
    if (m === 'CONSUMO' || m === 'MERMA' || traslado) cajaNota.replaceChildren(campo(m === 'CONSUMO' ? '¿Para quién o qué?' : m === 'MERMA' ? '¿Qué pasó?' : 'Nota o guía N°', nota));
    else cajaNota.replaceChildren();
    if (deDanados()) { b.de ||= estado.bodega.id; cajaLugar.replaceChildren(campo('Sale de', lugar('de', [estado.bodega, estado.danados]))); }
    else if (!traslado) { b.de = ''; cajaLugar.replaceChildren(); }
    lista.classList.toggle('sin-precio', !entra && m !== 'VENTA');
    const p = estado.empresa.usa_pedidos && PENDIENTE[m];
    btnPendiente.hidden = !p;
    if (p) btnPendiente.replaceChildren(p.boton, h('kbd', null, 'F9'));
    alCambiarLugar();
  }
  /** Mudou de onde sai: tudo que a linha diz sobre estoque muda. */
  function alCambiarLugar() {
    deDonde.textContent = traslado ? '' : entra ? `Llega a ${estado.bodega.nombre}` : `Sale de ${nombreDe(origen())}`;
    for (const x of b.lineas) {
      x.disponible = deLaOrigen(x.id)?.disponible ?? x.disponible;
      nodos.get(x)?.pintar();
    }
    sumar();
  }

  // ---------------------------------------------- linhas
  const lista = h('div.lineas');
  const nadie = h('p.guia', null, 'Lee el código de un producto o búscalo por nombre. Si lo lees otra vez, suma uno más.');

  function agregar(p, factor = 1, codigo = '') {
    if (p.activo === false) { mostrarError([`${p.nombre} está desactivado.`]); return; }
    hecho.hidden = true;
    limpiarError();
    p = { ...p, ...deLaOrigen(p.id) };
    let x = b.lineas.find((l) => l.id === p.id); // com dois lotes, soma no último que se abriu
    if (x) {
      x.cantidad = redondo((x.cantidad || 0) + factor);
      x.disponible = p.disponible;
    } else x = abrirLinea({ id: p.id, nombre: p.nombre, sku: p.sku, unidad: p.unidad, ubicacion: p.ubicacion, controla_lote: p.controla_lote, disponible: p.disponible, cantidad: factor, costo: null, actual: p.costo, precio: p.precio });
    if (codigo && factor > 1) x.caja = factor;
    guardar();
    const n = nodos.get(x);
    n.pintar(true);
    n.scrollIntoView({ block: 'nearest' });
    n.classList.remove('nueva');
    n.getBoundingClientRect();
    n.classList.add('nueva');
    sumar();
    return `${x.nombre}: ${num(x.cantidad)}`;
  }
  function abrirLinea(x) {
    b.lineas.unshift(x);
    lista.prepend(linea(x));
    return x;
  }

  function linea(x) {
    const cantidad = numero(x.cantidad, {
      decimales: x.unidad !== 'UN', 'aria-label': `Cantidad de ${x.nombre}`,
      alCambiar: (n) => { x.cantidad = n; guardar(); n2.pintar(); sumar(); },
      onfocus: () => { previa = x.cantidad; cantidad.select(); },
      onkeydown: (ev) => {
        if (ev.key !== 'Enter') return;
        ev.preventDefault();
        const s = separarCodigo(cantidad.value);
        if (s) { x.cantidad = s.cantidad ?? previa; guardar(); n2.pintar(true); sumar(); lector.leer(s.codigo); }
        lector.enfocar();
      },
    });
    let previa = x.cantidad;
    const paso = (d) => () => { x.cantidad = Math.max(1, redondo((x.cantidad || 0) + d)); guardar(); n2.pintar(true); sumar(); };
    const dinero = entra
      ? numero(x.costo, { costo: true, placeholder: x.actual ? num(Math.round(x.actual)) : '', 'aria-label': `Costo de ${x.nombre}`, alCambiar: (n) => { x.costo = n; guardar(); n2.pintar(); sumar(); } })
      : esAdmin()
        ? numero(x.precio, { decimales: false, 'aria-label': `Precio de ${x.nombre}`, alCambiar: (n) => { x.precio = n; guardar(); n2.pintar(); sumar(); } })
        : h('span', null, pesos(x.precio));
    const total = h('span.total'), queda = h('span.queda'), aviso = h('small.nota-linea'), lotes = h('div');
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
      } }, icono('cerrar')),
      x.controla_lote && h('div.lote-linea', null, entra ? loteQueEntra(x) : lotes));
    let vistos;
    n2.pintar = (tambienCantidad) => {
      if (tambienCantidad) cantidad.poner(x.cantidad);
      const n = x.cantidad || 0, unidad = entra ? x.costo ?? x.actual ?? 0 : x.precio || 0;
      total.textContent = entra && !esAdmin() && x.costo === null ? '' : pesos(n * unidad);
      const resta = redondo(x.disponible + (entra ? n : -n));
      queda.textContent = num(resta);
      const falta = !entra && resta < 0;
      queda.classList.toggle('rojo', falta);
      const notas = [];
      if (x.caja && n % x.caja === 0 && x.unidad === 'UN') notas.push(`${varios(n / x.caja, 'caja', 'cajas')} de ${num(x.caja)}`);
      if (falta) notas.push(x.disponible > 0 ? `solo quedan ${num(x.disponible)}` : 'no queda');
      else if (traslado && Number(b.de)) notas.push(`quedan ${num(Math.max(0, resta))} en ${nombreDe(origen())}`);
      if (entra && esAdmin() && !x.costo && !x.actual) notas.push('sin costo no se puede calcular el margen');
      if (b.motivo === 'VENTA' && !x.precio) notas.push('sin precio');
      aviso.textContent = notas.join(' · ');
      aviso.classList.toggle('rojo', falta || (entra && esAdmin() && !x.costo && !x.actual));
      if (x.controla_lote && !entra) {
        const marca = JSON.stringify([origen(), vencidoSale(), n, x.lote]);
        if (marca !== vistos) { vistos = marca; lotes.replaceChildren(loteQueSale(x)); }
      }
    };
    nodos.set(x, n2);
    n2.pintar();
    return n2;
  }

  /** Ao entrar, o lote se escreve. Basta o número ou o vencimento. */
  function loteQueEntra(x) {
    const lote = h('input', { value: x.lote || '', maxLength: 40, autocomplete: 'off', oninput: () => { x.lote = lote.value; guardar(); } });
    const vence = h('input', { type: 'date', value: x.vencimiento || '', onchange: () => { x.vencimiento = vence.value; guardar(); } });
    return [campo('Lote N°', lote), campo('Vence', vence),
      h('button.quieto', { type: 'button', onclick: () => {
        const otra = abrirLinea({ ...x, cantidad: 1, lote: '', vencimiento: '' });
        guardar();
        sumar();
        nodos.get(otra).querySelector('.lote-linea input').focus();
      } }, icono('mas1'), 'Otro lote')];
  }
  /** Ao sair, o app escolhe o que vence primeiro. Dá para trocar. */
  function loteQueSale(x) {
    const hay = (deLaOrigen(x.id)?.lotes || []).filter(([, vence, n]) => n > 0 && (vencidoSale() || !vence || vence >= hoy()));
    if (x.lote && !hay.some(([l]) => l === x.lote)) x.lote = '';
    let resta = x.cantidad || 0;
    const van = hay.filter(([l]) => !x.lote || l === x.lote).map(([l, vence, n]) => {
      const toma = Math.min(n, resta);
      resta = redondo(resta - toma);
      return [l, vence, toma];
    }).filter(([, , n]) => n > 0);
    return h('div', null,
      hay.length > 1 && elegir([['', 'Sale primero lo que vence antes'], ...hay.filter(([l]) => l).map(([l, vence, n]) => [l, `Lote ${l}${vence ? ` · vence ${corta(vence)}` : ''} · hay ${num(n)}`])],
        x.lote || '', { 'aria-label': `Lote de ${x.nombre}`, onchange: (ev) => { x.lote = ev.target.value; guardar(); nodos.get(x).pintar(); } }),
      etiquetaLotes(van, hoy(), estado.empresa.dias_aviso));
  }

  // ---------------------------------------------- rodapé
  const resumen = h('div.resumen'), errores = h('div.errores', { hidden: true, role: 'alert' });
  const hecho = h('div.hecho', { hidden: true, role: 'status' }), deDonde = h('p');
  const btn = h('button.principal', { type: 'button', onclick: () => registrar() }, T.boton, h('kbd', null, 'F10'));
  const btnPendiente = h('button.deja', { type: 'button', hidden: true, onclick: () => dejarPendiente() });
  const mostrarError = (textos) => { errores.replaceChildren(...textos.map((t) => h('p', null, t))); errores.hidden = false; };
  const limpiarError = () => { errores.hidden = true; };

  function sumar() {
    const unidades = b.lineas.reduce((s, x) => s + (x.unidad === 'UN' ? x.cantidad || 0 : 0), 0);
    const total = Math.round(b.lineas.reduce((s, x) => s + Math.round((x.cantidad || 0) * (entra ? x.costo ?? x.actual ?? 0 : x.precio || 0)), 0));
    const neto = Math.round(total / (1 + estado.empresa.iva / 100));
    const cuenta = `${varios(new Set(b.lineas.map((x) => x.id)).size, 'producto', 'productos')}${unidades ? ` · ${medida(unidades, 'UN')}` : ''}`;
    nadie.hidden = b.lineas.length > 0;
    pie.hidden = !b.lineas.length;
    resumen.replaceChildren(h('span', null, cuenta));
    if (entra && (esAdmin() || b.lineas.some((x) => x.costo))) resumen.append(h('span', null, 'Neto ', h('b', null, pesos(total))));
    if (b.motivo === 'VENTA') {
      resumen.append(h('span.solo-pc', null, `Neto ${pesos(neto)} · IVA ${pesos(total - neto)}`), h('span', null, 'Total ', h('b', null, pesos(total))));
    }
  }

  /** O que se pode ver errado antes de mandar. Falso se há algo a corrigir. */
  function revisado(pendiente) {
    limpiarError();
    const mal = (texto, control) => { mostrarError([texto]); control?.focus(); return false; };
    if (traslado && !(Number(b.de) && Number(b.a) && Number(b.de) !== Number(b.a))) return mal('Elige dos bodegas distintas.', zona.querySelector('.ruta select'));
    const mala = b.lineas.find((x) => !(x.cantidad > 0) || Number.isNaN(entra ? x.costo : x.precio));
    if (mala) return mal(`Revisa los números de ${mala.nombre}.`, nodos.get(mala).querySelector('input'));
    const sinPrecio = b.motivo === 'VENTA' && b.lineas.find((x) => x.precio === null);
    if (sinPrecio) return mal(`Falta el precio de ${sinPrecio.nombre}. Si es un regalo, escribe 0.`, nodos.get(sinPrecio).querySelector('.dinero input'));
    const sinLote = entra && !pendiente && b.lineas.find((x) => x.controla_lote && !x.lote?.trim() && !x.vencimiento);
    if (sinLote) return mal(`Falta el lote o el vencimiento de ${sinLote.nombre}.`, nodos.get(sinLote).querySelector('.lote-linea input'));
    if (pendiente && b.motivo === 'VENTA' && !Number(b.contacto)) return mal('Elige el cliente del pedido.', cajaContacto.querySelector('select'));
    return true;
  }

  async function dejarPendiente() {
    const p = PENDIENTE[b.motivo];
    if (enviando || !b.lineas.length || btnPendiente.hidden || !revisado(true)) return;
    // A compra parte lotes só ao receber: aqui as linhas do mesmo produto se somam.
    const juntas = new Map();
    for (const x of b.lineas) juntas.set(x.id, juntas.has(x.id) ? { ...juntas.get(x.id), cantidad: redondo(juntas.get(x.id).cantidad + x.cantidad) } : x);
    const datos = await formulario(p.titulo, [
      { k: 'entrega', nombre: p.fecha, tipo: 'date', ayuda: 'Si no lo sabes, déjalo vacío.' }, { k: 'nota', nombre: 'Nota', maximo: 300 },
    ], b, async (d) => d);
    if (datos) registrar({ pendiente: true, ...datos }, [...juntas.values()]);
  }

  let enviando = false;
  async function registrar(extra = {}, lineas = b.lineas) {
    if (enviando || !b.lineas.length || !revisado(extra.pendiente)) return;
    if (entra && !extra.pendiente && !extra.vencido) {
      const v = b.lineas.find((x) => x.controla_lote && x.vencimiento && x.vencimiento < hoy());
      if (v) {
        if (await pregunta('Ya está vencido', `${v.nombre} venció el ${corta(v.vencimiento)}. Si lo registras, va a ${estado.danados?.nombre || 'Dañados'} y no se vende.`, 'Registrarlo ahí', 'Corregir')) registrar({ ...extra, vencido: true });
        return;
      }
    }
    enviando = btnPendiente.disabled = zona.inert = true;
    ocupado(btn, true);
    const datos = {
      uid: b.uid, tipo: tipo.toUpperCase(), motivo: b.motivo, bodega: origen(), ...(traslado && { destino: Number(b.a) }),
      contacto: Number(b.contacto) || null, externo: b.externo, nota: cajaNota.firstChild ? b.nota : '', ...extra,
      ...(b.hecho_en && { sin_senal: true, fecha: b.hecho_en }),
      lineas: lineas.map((x) => ({
        producto: x.id, cantidad: x.cantidad, ...(entra ? { costo: x.costo } : traslado ? {} : { precio: x.precio }),
        ...(x.controla_lote && !extra.pendiente && { lote: x.lote || '', ...(entra && { vencimiento: x.vencimiento || null }) }),
      })),
    };
    let d, error;
    try {
      // Se já faltava subir algo, vai primeiro: a ordem importa. Também mostra se o sinal voltou.
      if (red.sinSenal || local.cola.some((x) => x.estado === 'espera')) await ciclo();
      if (red.sinSenal && local.listo) throw new Falla('Sin señal.', 0);
      d = await api('POST', 'documentos', datos);
    } catch (e) {
      if (!(e instanceof Falla)) throw e;
      error = e;
    } finally {
      // Solta a tela antes de qualquer pergunta: o que se digita logo depois não pode se perder.
      enviando = btnPendiente.disabled = zona.inert = false;
      ocupado(btn, false);
      if (matchMedia('(pointer: fine)').matches) lector.enfocar();
    }
    if (error?.estado === 0 && local.guarda && local.listo) { await sinSenal(datos); return; }
    if (error) { await fallo(error, extra); return; }
    vaciar();
    ciclo();
    avisarHecho(`${tituloDoc(d)} ${d.pendiente ? (d.tipo === 'ENTRADA' ? 'queda por llegar' : 'guardado') : traslado ? 'registrado' : 'registrada'}`,
      `${varios(d.productos, 'producto', 'productos')}${d.total ? ` · ${pesos(d.total)}` : ''}`, '#/documentos/' + d.id);
  }
  function avisarHecho(titulo, texto, href) {
    hecho.replaceChildren(icono('bien'), h('span', null, h('b', null, titulo), h('small', null, texto)), h('a.boton', { href }, 'Ver'));
    hecho.hidden = false;
    scrollTo(0, 0);
  }
  /** Fica na fila deste aparelho e sobe sozinho. O uid evita que suba duas vezes. */
  async function sinSenal(datos) {
    const libre = entra || datos.pendiente || (estado.empresa.vende_sin_stock && !traslado);
    const faltan = libre ? [] : b.lineas.filter((x) => x.cantidad > (deLaOrigen(x.id)?.disponible ?? 0));
    if (faltan.length && !b.hecho_en) {
      const t = faltan.slice(0, 4).map((x) => `${x.nombre}: hay ${num(deLaOrigen(x.id)?.disponible ?? 0)}, sacas ${num(x.cantidad)}`).join('. ');
      if (!await pregunta('Parece que no alcanza', `Según el stock de ${cuando(local.hora)}: ${t}. Si de verdad salió, regístralo y quedará por revisar.`, 'Registrar igual')) return;
    }
    const que = traslado ? `${nombreDe(origen())} → ${nombreDe(Number(b.a))}` : datos.pendiente ? (entra ? 'por llegar' : 'pedido') : MOTIVO[b.motivo];
    const texto = `${que} · ${b.lineas.length === 1 ? b.lineas[0].nombre : varios(b.lineas.length, 'producto', 'productos')}`;
    try {
      await encolar({ ...datos, fecha: b.hecho_en || ahora() }, b, texto);
    } catch (e) {
      if (!(e instanceof Falla)) throw e;
      mostrarError([e.message]);
      return;
    }
    vaciar();
    avisarHecho('Guardado en este aparato', 'Sube solo cuando vuelva la señal.', '#/pendientes');
  }
  async function fallo(e, extra) {
    if (e.codigo === 'repetida') {
      const si = await pregunta('Factura repetida', e.message, 'Sí, es otra', 'No, cancelar');
      if (si) registrar({ ...extra, confirmar: true });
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
    alCambiarLugar();
    guardar();
  }
  function vaciar() {
    b = { ...nuevo(b.motivo), de: b.de, a: b.a };
    localStorage.removeItem(llave(tipo));
    nodos.clear();
    lista.replaceChildren();
    externo.value = nota.value = '';
    const s = cajaContacto.querySelector('select');
    if (s) s.value = '';
    sumar();
  }
  async function cancelar() {
    if (!b.lineas.length) return ir('');
    const que = await dialogo(`¿Qué hacemos con ${el} ${tipo}?`, (listo) => [
      h('p', null, `Tiene ${varios(b.lineas.length, 'producto', 'productos')} y todavía no se registra.`),
      h('div.pila', null,
        h('button.principal', { type: 'button', onclick: () => listo('dejar') }, 'Dejarlo para después'),
        h('button', { type: 'button', onclick: () => listo('borrar') }, 'Descartarlo'))]);
    if (que === 'borrar') vaciar();
    if (que) ir('');
    return undefined;
  }

  // ---------------------------------------------- montagem
  const lector = buscador({
    alElegir: agregar, seguido: true,
    crear: (codigo) => ir(`productos/nuevo?volver=${tipo}&codigo=${encodeURIComponent(codigo)}`),
  });
  const pie = h('div.pie', null, errores, resumen, h('div.botones', null, h('button', { type: 'button', onclick: cancelar }, 'Cancelar', h('kbd', null, 'Esc')), btnPendiente, btn));
  const zona = h('div.mover', { class: tipo },
    h('header.cabeza', null,
      h('button.quieto.solo-movil', { type: 'button', 'aria-label': 'Cerrar', onclick: cancelar }, icono('cerrar')),
      h('div', null, h('h1', null, { entrada: 'Entrada', salida: 'Salida', traslado: 'Traslado' }[tipo]), deDonde)),
    hecho,
    h('div.papel.datos-doc', null,
      traslado ? h('div.ruta.larga', null, campo('De', lugar('de', todas())), campo('A', lugar('a', b.a ? todas() : [{ id: '', nombre: 'Elige la bodega' }, ...todas()])))
        : campo('Motivo', motivo),
      cajaLugar, cajaContacto, cajaExterno, cajaNota),
    h('div.lector', null, lector),
    nadie,
    h('div.titulos', { 'aria-hidden': 'true' }, ['Producto', 'Cantidad', entra ? 'Costo' : traslado ? '' : 'Precio', traslado ? '' : 'Total', 'Quedan', ''].map((t) => h('span', null, t))),
    lista, pie,
    traslado && h('p.nota', null, 'Si mueves mercadería por la calle, el SII exige guía de despacho.'));

  const tecla = (ev) => {
    if (!zona.isConnected) return removeEventListener('keydown', tecla);
    if (document.querySelector('dialog[open]')) return undefined;
    // preventDefault no Esc: sem ele, a mesma tecla fecharia a pergunta que acabou de abrir.
    if (ev.key === 'F10') { ev.preventDefault(); registrar(); }
    if (ev.key === 'F9') { ev.preventDefault(); dejarPendiente(); }
    if (ev.key === 'Escape') { ev.preventDefault(); cancelar(); }
    return undefined;
  };
  addEventListener('keydown', tecla);
  // Outra aba registrou ou descartou a sua lista e limpou o rascunho, que é um só por aparelho.
  const alGuardar = (ev) => {
    if (!zona.isConnected) { removeEventListener('storage', alGuardar); return; }
    if (ev.key !== llave(tipo) || ev.newValue !== null || !b.lineas.length) return;
    if (JSON.parse(ev.oldValue)?.uid === b.uid) vaciar(); else guardar();
  };
  addEventListener('storage', alGuardar);

  b.lineas.forEach((x) => lista.append(linea(x)));
  await segunMotivo();
  if (b.lineas.length) refrescar();
  if (q.get('agregar') || q.get('a')) {
    const id = Number(q.get('agregar'));
    // Tira do endereço: recarregar a página não pode somar de novo.
    history.replaceState(history.state, '', '#/' + tipo);
    if (id && !deAqui(id)) await ciclo(); // recém-criado: ainda não estava neste aparelho
    const p = id && deAqui(id);
    if (p) agregar(p, leer(q.get('factor') || '1') || 1);
  }
  return zona;
}

const redondo = (n) => Math.round(n * 1000) / 1000;
