// Preparar um pedido ou receber uma compra. Tudo o que se marca fica no aparelho até fechar.
import {
  api, avisar, cabeza, campo, deLotes, dialogo, estado, Falla, fecha, h, hoy, icono, leer, letrero, num, numero, plazo, pregunta, red,
  tituloDoc, uuid, vacio, varios,
} from '../piezas.js';
import { ahora, ciclo, deAqui, encolar, local, lotesDe, pendientes, repartir, separarCodigo } from '../local.js';
import { ir } from '../app.js';
import { buscador } from '../buscador.js';
import { sonar } from '../camara.js';
import { dejarBorrador, elegirLotes, lineaDe, preguntaVencido, redondo } from './mover.js';

const llave = (id) => `avance-${estado.usuario.id}-${id}`;
const suma = (partes, k) => redondo(partes.reduce((s, x) => s + (x[k] || 0), 0));
const parte = () => ({ cantidad: 0, danada: 0, lote: '', vencimiento: '', costo: null, lotes: null });

export async function pedido({ arg, q }) {
  const id = Number(arg);
  if (!red.sinSenal) await ciclo();
  const d = pendientes().find((x) => x.id === id);
  if (!d) {
    localStorage.removeItem(llave(id));
    if (local.cola.some((x) => x.cierra === id)) return vacio('Ya está cerrado en este aparato', 'Falta subirlo al servidor.', h('a.boton', { href: '#/pendientes' }, 'Ver lo que falta subir'));
    if (red.sinSenal) return vacio('No está en este aparato', 'Prueba cuando vuelva la señal.');
    location.replace('#/documentos/' + id);
    return h('div');
  }
  const sale = d.tipo === 'SALIDA', titulo = tituloDoc({ ...d, cerrado: null });
  const bodega = estado.bodegas.find((b) => b.id === d.bodega) || estado.bodega;

  // ---------------------------------------------- o que se pediu e o que já se marcou
  let avance = {};
  try { avance = JSON.parse(localStorage.getItem(llave(id))) || {}; } catch { /* ilegível: começa de novo */ }
  const filas = d.lineas.map((l) => filaDe(l.producto, l.pedida, l.costo)).filter(Boolean);
  for (const pid of Object.keys(avance.partes || {})) if (!filas.some((f) => f.id === Number(pid))) agregarFila(Number(pid));
  // Pela ubicación: quem prepara anda menos.
  if (sale) filas.sort((a, b) => (a.ubicacion || '\uffff').localeCompare(b.ubicacion || '\uffff', 'es', { numeric: true }));

  function filaDe(pid, pedida, costo) {
    const p = deAqui(pid, d.bodega);
    return p && { ...p, pedida, costoPedido: costo, partes: avance.partes?.[pid] || [parte()] };
  }
  /** Chegou algo que não estava na compra. */
  function agregarFila(pid) {
    const f = filaDe(pid, 0);
    if (f) filas.push(f);
    return f;
  }
  const van = (f) => suma(f.partes, 'cantidad');
  const guardar = () => localStorage.setItem(llave(id), JSON.stringify({
    externo: externo.value, partes: Object.fromEntries(filas.filter((f) => van(f) || f.partes.length > 1).map((f) => [f.id, f.partes])) }));

  // ---------------------------------------------- linhas
  const nodos = new Map(), lista = h('div.lineas.preparar');
  function pintarTodo() {
    nodos.clear();
    lista.replaceChildren(...filas.map(nodoDe));
    sumar();
  }
  function nodoDe(f) {
    const dice = h('span'), marca = h('span.ya-esta', { 'aria-hidden': 'true' }), avisos = h('small.nota-linea');
    const controles = f.partes.map((x) => controlesDe(f, x));
    const n = h('div.linea', null, marca,
      h('div.que', null, h('b', null, f.nombre), h('small', null, f.sku, ' ', letrero(f.ubicacion)), avisos), dice,
      controles,
      !sale && f.controla_lote && h('button.quieto.mas-lote', { type: 'button', onclick: () => {
        f.partes.push(parte());
        guardar();
        const otro = nodoDe(f);
        n.replaceWith(otro);
        otro.querySelectorAll('.cuenta input')[f.partes.length - 1].focus();
      } }, icono('mas1'), 'Otro vencimiento'));
    n.pintar = () => {
      const hay = van(f), falta = redondo(f.pedida - hay);
      n.classList.toggle('lista-ya', f.pedida > 0 && falta <= 0);
      marca.replaceChildren(...(f.pedida > 0 && falta <= 0 ? [icono('bien')] : []));
      dice.className = 'dice-cuanto';
      dice.textContent = f.pedida ? `${num(hay)} de ${num(f.pedida)}` : 'no estaba pedido';
      const notas = [];
      if (!sale && hay && falta > 0) notas.push(`faltan ${num(falta)}`);
      if (!sale && f.pedida && falta < 0) notas.push(`llegaron ${num(-falta)} de más`);
      const fisico = deAqui(f.id, d.bodega)?.fisico ?? 0;
      if (sale && fisico < f.pedida) notas.push(fisico > 0 ? `en ${bodega.nombre} hay ${num(fisico)}` : `no hay en ${bodega.nombre}`);
      avisos.textContent = notas.join(' · ');
      avisos.classList.toggle('rojo', notas.length > 0);
      controles.forEach((c) => c.pintar());
    };
    nodos.set(f, n);
    n.pintar();
    return n;
  }
  function controlesDe(f, x) {
    const cambio = () => { guardar(); mostrarError([]); nodos.get(f).pintar(); sumar(); };
    const poner = (n) => { x.cantidad = n; x.lotes = null; cambio(); };
    const cantidad = numero(x.cantidad || null, {
      decimales: f.unidad !== 'UN', placeholder: '0', 'aria-label': `${sale ? 'Preparadas' : 'Llegaron'} de ${f.nombre}`,
      onfocus: () => { previa = x.cantidad; cantidad.select(); },
      alCambiar: (n) => poner(n ?? 0),
      onkeydown: (ev) => {
        if (ev.key !== 'Enter') return;
        ev.preventDefault();
        const s = separarCodigo(cantidad.value);
        if (s) { poner(s.cantidad ?? previa); cantidad.poner(x.cantidad || null); lector.leer(s.codigo); }
        lector.enfocar();
      },
    });
    let previa = x.cantidad;
    const paso = (n) => () => { poner(Math.max(0, redondo((x.cantidad || 0) + n))); cantidad.poner(x.cantidad || null); };
    const cuenta = h('div.cuenta', null,
      h('button', { type: 'button', 'aria-label': 'Uno menos', onclick: paso(-1) }, icono('menos')), cantidad,
      h('button', { type: 'button', 'aria-label': 'Uno más', onclick: paso(1) }, icono('mas1')));
    if (sale) {
      const texto = h('span'), lotes = h('div.lotes', null, texto, h('button.quieto', { type: 'button', onclick: async () => {
        const r = await elegirLotes({ ...f, lotes: x.lotes }, lotesDe(f.id, d.bodega), false);
        if (!r) return;
        x.lotes = r;
        x.cantidad = suma(r, 'cantidad');
        cantidad.poner(x.cantidad);
        cambio();
      } }, 'Cambiar lote'));
      const c = h('div.controles', null, cuenta, h('button.quieto', { type: 'button', onclick: () => { poner(f.pedida); cantidad.poner(x.cantidad); } }, 'Todo'), f.controla_lote && lotes);
      c.pintar = () => {
        const n = van(f) || f.pedida;
        texto.textContent = f.controla_lote ? `${van(f) ? '' : 'Saca '}${deLotes(x.lotes || repartir(f.id, d.bodega, n))}` : '';
        lotes.hidden = !lotesDe(f.id, d.bodega).length;
      };
      return c;
    }
    const danada = numero(x.danada || null, { decimales: f.unidad !== 'UN', placeholder: '0', 'aria-label': `Dañadas de ${f.nombre}`, alCambiar: (n) => { x.danada = n ?? 0; cambio(); } });
    const lote = h('input', { value: x.lote, maxLength: 40, autocomplete: 'off', autocapitalize: 'characters', oninput: () => {
      x.lote = lote.value.trim();
      const ya = [...estado.bodegas, estado.danados].filter(Boolean).flatMap((b) => lotesDe(f.id, b.id)).find((l) => l.lote === x.lote);
      if (ya?.vencimiento) x.vencimiento = vence.value = ya.vencimiento;
      cambio();
    } });
    const vence = h('input', { type: 'date', value: x.vencimiento, onchange: () => { x.vencimiento = vence.value; cambio(); } });
    const vencido = h('small.rojo');
    const c = h('div.controles', null,
      h('div.campo', null, h('span.etiqueta', null, 'Llegaron'), cuenta), h('div.campo.corto', null, h('span.etiqueta', null, 'Dañadas'), danada),
      f.controla_lote && h('div.lotes', null, campo('Vence', vence), campo('Lote (opcional)', lote), vencido));
    c.pintar = () => { vencido.textContent = x.vencimiento && x.vencimiento < hoy() ? `Ya venció el ${fecha(x.vencimiento)}: irá a Dañados.` : ''; };
    c.fecha = vence;
    return c;
  }

  // ---------------------------------------------- ler
  function tomar(p, factor = 1, codigo = '', camara = false) {
    const mal = (texto) => { if (!camara) sonar(false); avisar(texto, true); };
    let f = filas.find((x) => x.id === p.id);
    if (!f && sale) return mal(`${p.nombre} no está en este pedido.`);
    if (!f) {
      f = agregarFila(p.id);
      if (!f) return mal(`${p.nombre} todavía no está en este aparato.`);
      lista.append(nodoDe(f));
    }
    const falta = redondo(f.pedida - van(f));
    if (sale && falta <= 0) return mal(`${f.nombre}: ya están ${f.pedida === 1 ? 'la que pidieron' : `las ${num(f.pedida)}`}.`);
    if (sale && factor > falta) return mal(`${f.nombre}: la caja trae ${num(factor)} y faltan ${num(falta)}.`);
    const x = f.partes.at(-1);
    x.cantidad = redondo((x.cantidad || 0) + factor);
    x.lotes = null;
    guardar();
    mostrarError([]);
    const viejo = nodos.get(f), n = nodoDe(f);
    viejo.replaceWith(n);
    n.classList.add('nueva');
    n.scrollIntoView({ block: 'nearest' });
    sumar();
    return `${f.nombre}: ${num(van(f))}${f.pedida ? ` de ${num(f.pedida)}` : ''}`;
  }

  // ---------------------------------------------- rodapé
  const errores = h('div.errores', { hidden: true, role: 'alert' }), resumen = h('div.resumen');
  const mostrarError = (textos) => { errores.replaceChildren(...textos.map((t) => h('p', null, t))); errores.hidden = !textos.length; };
  const btn = h('button.principal', { type: 'button', onclick: () => cerrar() });
  const faltantes = () => filas.map((f) => ({ f, n: redondo(f.pedida - van(f)) })).filter((x) => x.n > 0);
  function sumar() {
    const faltan = faltantes(), total = redondo(filas.reduce((s, f) => s + van(f), 0));
    const malas = redondo(filas.reduce((s, f) => s + f.partes.reduce((t, x) => t + (x.vencimiento && x.vencimiento < hoy() ? x.cantidad || 0 : x.danada || 0), 0), 0));
    const par = (t, n, clase = '') => h('span', { class: clase }, t, ' ', h('b', null, num(n)));
    resumen.replaceChildren(...(sale
      ? [h('span', null, faltan.length ? `${faltan.length === 1 ? 'Falta' : 'Faltan'} ${varios(faltan.length, 'producto', 'productos')}` : 'Está todo listo.')]
      : [par(`Entran a ${bodega.nombre}`, total - malas), malas > 0 && par('Van a Dañados', malas), faltan.length > 0 && par('Faltan', faltan.reduce((s, x) => s + x.n, 0), 'rojo')].filter(Boolean)));
    btn.replaceChildren(sale ? (faltan.length && total ? 'Entregar igual' : 'Entregar') : 'Cerrar entrada', h('kbd', null, 'F10'));
    btn.disabled = !total || enviando;
    todo.hidden = !faltan.length;
  }
  const todo = h('button', { type: 'button', onclick: () => {
    for (const { f, n } of faltantes()) { const x = f.partes.at(-1); x.cantidad = redondo((x.cantidad || 0) + n); x.lotes = null; }
    guardar();
    pintarTodo();
  } }, sale ? 'Marcar todo' : 'Llegó todo');

  function revisar() {
    for (const f of filas) {
      for (const [i, x] of f.partes.entries()) {
        const c = nodos.get(f).querySelectorAll('.controles')[i];
        const mal = Number.isNaN(x.cantidad) || Number.isNaN(x.danada) ? `Revisa los números de ${f.nombre}.`
          : (x.danada || 0) > (x.cantidad || 0) ? `${f.nombre}: no pueden venir más dañadas que las que llegaron.`
            : sale && van(f) > f.pedida ? `Se pidieron ${num(f.pedida)} de ${f.nombre}. Para entregar más, cambia el pedido.` : '';
        if (mal) { mostrarError([mal]); c.querySelector('input').focus(); return false; }
        if (!sale && f.controla_lote && x.cantidad && !x.lote && !x.vencimiento) { mostrarError([`Falta cuándo vence ${f.nombre}.`]); c.fecha.focus(); return false; }
      }
    }
    mostrarError([]);
    return true;
  }

  let enviando = false;
  async function cerrar(confirmar = [], resto) {
    if (enviando || !revisar()) return;
    const vencidas = sale ? [] : filas.filter((f) => f.partes.some((x) => x.cantidad && x.vencimiento && x.vencimiento < hoy()));
    if (vencidas.length && !confirmar.includes('vencido')) {
      if (!await preguntaVencido(vencidas.map((f) => f.nombre))) return;
      confirmar = [...confirmar, 'vencido'];
    }
    const faltan = faltantes();
    if (faltan.length && !resto) {
      resto = await preguntaResto(faltan);
      if (!resto) return;
    }
    const lineas = filas.flatMap((f) => f.partes.filter((x) => x.cantidad).flatMap((x) => (sale
      ? (x.lotes || [{ lote: '', cantidad: x.cantidad }]).map((l) => ({ producto: f.id, cantidad: l.cantidad, lote: l.lote }))
      : { producto: f.id, cantidad: x.cantidad, danada: x.danada || 0, costo: x.costo, lote: x.lote, vencimiento: x.vencimiento || null })));
    const datos = { tipo: d.tipo, motivo: d.motivo, bodega: d.bodega, lineas, resto: resto || 'nada', confirmar, ...(!sale && { externo: externo.value.trim() }) };
    enviando = btn.disabled = zona.inert = true;
    let r, error;
    try {
      if (red.sinSenal || local.cola.some((x) => x.estado === 'espera')) await ciclo();
      if (red.sinSenal) throw new Falla('Sin señal.', 0);
      r = await api('POST', `documentos/${id}/cerrar`, datos);
    } catch (e) {
      if (!(e instanceof Falla)) throw e;
      error = e;
    } finally {
      enviando = zona.inert = false;
      sumar();
    }
    if (error?.estado === 0 && local.guarda) { await sinSenal(datos); return; }
    if (error) { await fallo(error, confirmar, resto); return; }
    localStorage.removeItem(llave(id));
    ciclo();
    const nuevo = r.derivados.find((x) => x.estado === 'PENDIENTE');
    avisar(`${titulo} ${sale ? 'entregado' : 'recibida'}.${nuevo ? ` Lo que faltó quedó en ${sale ? 'el' : 'la'} ${tituloDoc(nuevo)}.` : ''}`);
    location.replace('#/documentos/' + id);
  }
  const preguntaResto = (faltan) => dialogo(sale ? 'Entregar incompleto' : 'Llegó incompleto', (listo) => [
    faltan.map(({ f, n }) => h('div.par', null, h('span', null, f.nombre), h('b', null, `${n === 1 ? 'falta' : 'faltan'} ${num(n)}`))),
    h('p', null, '¿Qué hacemos con lo que falta?'),
    h('div.pila', null,
      h('button.principal', { type: 'button', onclick: () => listo('pendiente') }, sale ? 'Dejarlo pendiente' : 'Sigue por llegar'),
      h('button', { type: 'button', onclick: () => listo('nada') }, sale ? 'No se entregará' : 'No va a llegar'),
      h('button.quieto', { type: 'button', onclick: () => listo() }, 'Volver'))]);

  async function fallo(e, confirmar, resto) {
    if (e.codigo === 'vencido' && await preguntaVencido([e.message])) { await cerrar([...confirmar, 'vencido'], resto); return; }
    if (e.codigo === 'repetida' && await pregunta('Factura repetida', e.message, 'Sí, es otra', 'No, cancelar')) { await cerrar([...confirmar, 'repetida'], resto); return; }
    if (['vencido', 'repetida'].includes(e.codigo)) return;
    if (['ya_guardado', 'anulado'].includes(e.codigo)) {
      await ciclo();
      const que = await dialogo(titulo, (listo) => [h('p', null, e.message), h('div.pila', null,
        h('button.principal', { type: 'button', onclick: () => listo('ver') }, 'Ver el documento'))]);
      if (que) { localStorage.removeItem(llave(id)); location.replace('#/documentos/' + id); }
      return;
    }
    if (e.codigo === 'sin_stock') { await ciclo(); nodos.forEach((n) => n.pintar()); }
    if (e.estado !== 401) mostrarError(e.message.split('\n'));
  }
  /** Como salida ou entrada comum, para corrigir na tela de movimento se o servidor não aceitar. */
  const comoBorrador = () => ({
    uid: uuid(), motivo: d.motivo, contacto: String(d.contacto || ''), externo: externo.value, nota: d.nota,
    lineas: filas.filter(van).flatMap((f) => (sale
      ? lineaDe(f, van(f), { precio: d.lineas.find((l) => l.producto === f.id)?.precio ?? f.precio })
      : f.partes.filter((x) => x.cantidad).map((x) => lineaDe(f, x.cantidad, { costo: x.costo, lote: x.lote, vencimiento: x.vencimiento })))),
  });
  async function sinSenal(datos) {
    try {
      await encolar({ ...datos, fecha: ahora() }, comoBorrador(), `${titulo}${d.nombre ? ` · ${d.nombre}` : ''}`, d);
    } catch (e) {
      if (!(e instanceof Falla)) throw e;
      mostrarError([e.message]);
      return;
    }
    localStorage.removeItem(llave(id));
    avisar('Guardado en este aparato. Sube solo cuando vuelva la señal.');
    ir('');
  }

  // ---------------------------------------------- mudar ou cancelar o pendente
  function cambiar() {
    const lineas = d.lineas.map((l) => {
      const p = deAqui(l.producto, d.bodega);
      return p && lineaDe(p, l.pedida, { propia: sale ? l.pedida : 0, precio: l.precio, costo: l.costo ?? null, conLote: false });
    }).filter(Boolean);
    if (dejarBorrador(sale ? 'salida' : 'entrada', {
      uid: uuid(), motivo: d.motivo, bodega: d.bodega, contacto: String(d.contacto || ''), externo: d.externo, nota: d.nota,
      entrega: d.entrega || '', edita: { id, titulo }, lineas,
    })) ir(sale ? 'salida' : 'entrada');
  }
  async function anular(ev) {
    const boton = ev.currentTarget;
    if (!await pregunta(`¿Anular ${titulo}?`, sale ? 'Lo reservado vuelve a estar disponible.' : 'Deja de aparecer como por llegar. El stock no cambia.', 'Anular', 'No')) return;
    boton.disabled = true;
    try {
      await api('POST', `documentos/${id}/anular`);
      localStorage.removeItem(llave(id));
      await ciclo();
      avisar(`${titulo} ${sale ? 'anulado' : 'anulada'}.`);
      ir('');
    } catch (e) {
      if (!(e instanceof Falla)) throw e;
      avisar(e.message, true);
      boton.disabled = false;
    }
  }

  // ---------------------------------------------- montagem
  const externo = h('input', { value: avance.externo ?? d.externo, maxLength: 40, autocomplete: 'off', inputMode: 'numeric', oninput: () => guardar() });
  const lector = buscador({
    texto: sale ? 'Escanea cada producto' : 'Escanea lo que llegó', alElegir: tomar, seguido: true, ciego: true, bodega: () => d.bodega,
    crear: (codigo) => (sale ? avisar(`${codigo} no está en este pedido.`, true) : ir(`productos/nuevo?volver=pedido/${id}&codigo=${encodeURIComponent(codigo)}`)),
  });
  const tarde = d.entrega && d.entrega < hoy();
  const zona = h('div.mover.trabajo', null,
    cabeza(titulo, { volver: '#/documentos?filtro=pendientes', bajo: d.nombre || (sale ? '' : 'Sin proveedor') }),
    h('p.nota', { class: tarde ? 'rojo' : '' }, [
      d.entrega && `${sale ? 'Entrega' : 'Llega'}: ${tarde ? 'era para el ' : ''}${plazo(d.entrega)}`, estado.bodegas.length > 1 && bodega.nombre, d.nota].filter(Boolean).join(' · ')),
    !sale && h('div.papel.datos-doc', null, campo('Factura N°', externo)),
    h('div.lector', null, lector), h('div.barra-todo', null, todo), lista,
    h('div.pie', null, errores, resumen, h('div.botones', null, btn)),
    h('div.botones.otras', null, h('button.quieto', { type: 'button', onclick: cambiar }, `Cambiar ${sale ? 'el pedido' : 'la compra'}`),
      d.se_anula && h('button.quieto.rojo', { type: 'button', onclick: anular }, 'Anular')));
  const tecla = (ev) => {
    if (!zona.isConnected) return removeEventListener('keydown', tecla);
    if (ev.key === 'F10' && !document.querySelector('dialog[open]')) { ev.preventDefault(); if (!btn.disabled) cerrar(); }
    return undefined;
  };
  addEventListener('keydown', tecla);
  pintarTodo();

  if (q.get('agregar')) {
    history.replaceState(history.state, '', '#/pedido/' + id);
    const p = deAqui(Number(q.get('agregar')));
    if (p) tomar(p, leer(q.get('factor') || '1') || 1);
  }
  return zona;
}
