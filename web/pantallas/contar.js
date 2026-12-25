// Contagem cega: a tela não mostra quanto o sistema acha que há. Tudo se grava no aparelho a cada toque.
import {
  api, avisar, cabeza, campo, conSigno, cuando, dialogo, elegir, enBodega, esAdmin, estado, Falla, h, icono, intentar, letrero, medida,
  MOTIVO, nombreLote, num, numero, pesos, pregunta, red, uuid, vacio, varios,
} from '../piezas.js';
import { ir, repintar } from '../app.js';
import { buscador } from '../buscador.js';
import {
  adoptar, ahora, borrarConteo, categoriasDeAqui, ciclo, claveLinea, conRespaldo, conteoDe, deAqui, enMano, guardarConteo, local, lotesDe,
  pasillosDeAqui, porCodigo, separarCodigo, subirConteo,
} from '../local.js';

const queCuenta = (c) => (c.alcance === 'TODO' ? MOTIVO.TODO : `${MOTIVO[c.alcance]} ${c.valor}`);
const sinSubir = (c) => Object.values(c.lineas).filter((l) => !l.subido);
const conLote = (l) => (l.lote ? `${l.nombre} · ${nombreLote(l)}` : l.nombre);
/** A mesma chave das linhas: um produto com lote se conta lote por lote. */
const claveDe = (p) => claveLinea({ producto: p.id, lote: p.lote });
const olvidar = async (c) => {
  estado.conteos = estado.conteos.filter((x) => x.id !== c.id);
  await borrarConteo(c);
};

/** A contagem aberta desta bodega: a deste aparelho, a de outra pessoa, ou nenhuma. */
async function abierto() {
  const c = conteoDe(estado.bodega.id);
  if (c?.cerrado && !sinSubir(c).length) { await olvidar(c); return abierto(); }
  if (red.sinSenal || c?.cerrado) return c;
  try {
    if (c && !c.id) await ciclo();
    const id = c?.id || (await api('GET', 'conteos')).filas.find((x) => x.bodega === estado.bodega.id)?.id;
    if (!id) return c;
    const mio = c || { uid: '', lineas: {}, desconocidos: [] };
    await adoptar(mio, await api('GET', 'conteos/' + id));
    if (!mio.cerrado || sinSubir(mio).length) return mio;
    await olvidar(mio);
    return abierto();
  } catch (e) {
    if (e.estado !== 0) throw e;
    return c;
  }
}

export async function conteo({ q }) {
  const c = await abierto();
  enMano.clave = null;
  if (!c) return empezar();
  return c.cerrado ? yaCerrado(c) : contando(c, q);
}

// ------------------------------------------------------------ começar

async function empezar() {
  const [categorias, pasillos] = await Promise.all([
    conRespaldo(() => api('GET', 'categorias').then((r) => r.filas), categoriasDeAqui),
    conRespaldo(() => api('GET', enBodega('pasillos')).then((r) => r.filas), pasillosDeAqui)]);
  let alcance = 'TODO';
  const cat = elegir(categorias.map((x) => [x, x]), categorias[0], { 'aria-label': 'Categoría', hidden: true });
  const pas = elegir(pasillos.map((x) => [x, x]), pasillos[0], { 'aria-label': 'Pasillo', hidden: true });
  const btn = h('button.principal.ancho', { type: 'submit' }, 'Empezar a contar');
  const radio = (v, titulo, texto) => h('label.opcion', null,
    h('input', { type: 'radio', name: 'alcance', value: v, checked: v === alcance, onchange: () => { alcance = v; cat.hidden = v !== 'CATEGORIA'; pas.hidden = v !== 'PASILLO'; } }),
    h('span', null, titulo, h('small', null, texto)));
  return h('div', null, cabeza('Contar', { bajo: estado.bodega.nombre }),
    h('form.papel', { onsubmit: (ev) => {
      ev.preventDefault();
      intentar(btn, () => abrir({ alcance, valor: alcance === 'CATEGORIA' ? cat.value : alcance === 'PASILLO' ? pas.value : '' }));
    } },
    h('fieldset', null, h('legend', null, '¿Qué vas a contar?'),
      radio('TODO', 'Toda la bodega', 'Pueden contar varias personas a la vez.'),
      categorias.length > 0 && [radio('CATEGORIA', 'Una categoría', 'Al final avisa lo que faltó contar de ella.'), cat],
      pasillos.length > 0 && [radio('PASILLO', 'Un pasillo', 'La primera parte de la ubicación: en A-03 es A.'), pas]),
    h('p.nota', null, 'Puedes seguir vendiendo mientras cuentas. Funciona sin señal.'), btn));
}

async function abrir(que, lineas = {}) {
  if (!local.listo && red.sinSenal) throw new Falla('Este aparato todavía no tiene los productos. Necesita señal una vez.', 0);
  const c = { uid: uuid(), id: null, bodega: estado.bodega.id, fecha: ahora(), desconocidos: [], lineas, puede_cerrar: estado.empresa.puede_ajustar, se_descarta: true, ...que };
  await guardarConteo(c);
  try {
    if (!red.sinSenal) await subirConteo(c);
  } catch (e) {
    if (e.estado !== 0 || !local.guarda) { await borrarConteo(c); throw e; }
  }
  navigator.storage?.persist?.();
  repintar();
}

/** Alguém fechou enquanto este aparelho estava sem sinal. O que ficou de fora não some calado. */
function yaCerrado(c) {
  const quedan = sinSubir(c);
  const btn = h('button.principal', { type: 'button', onclick: () => intentar(btn, async () => {
    const lineas = Object.fromEntries(quedan.map((l) => [claveLinea(l), { ...l, base: null, choque: null, error: '' }]));
    await olvidar(c);
    await abrir({ alcance: c.alcance, valor: c.valor }, lineas);
  }) }, 'Usarlos en un conteo nuevo');
  return h('div', null, cabeza('Este conteo ya se cerró', { volver: '#/', bajo: `Conteo ${num(c.numero)}` }),
    h('p.cinta.roja', null, `Lo cerraron antes de que ${varios(quedan.length, 'producto que contaste alcanzara', 'productos que contaste alcanzaran')} a subir. No cambiaron el stock.`),
    h('div.lista', null, quedan.map((l) => h('div.fila', null, h('span.crece', null, conLote(l)), h('span.cifra', null, num(l.cantidad))))),
    h('div.botones', null, h('button', { type: 'button', onclick: async () => { await olvidar(c); repintar(); } }, 'Descartarlos'), btn));
}

// ------------------------------------------------------------ contando

function contando(c, q) {
  let actual = null, espera; // actual: { p, antes, n }. O total da linha é antes + n
  const lista = h('div.lista'), mano = h('div'), pie = h('div.pie'), raros = h('div'), bajo = h('p');

  const guardar = () => guardarConteo(c).catch(() => avisar('No se pudo guardar en este aparato. Revisa si le queda espacio.', true));
  const subir = () => { clearTimeout(espera); espera = setTimeout(ciclo, 900); };

  function anotar() {
    const { p, antes, n } = actual, k = claveDe(p), l = c.lineas[k];
    c.lineas[k] = {
      producto: p.id, lote: p.lote || '', vencimiento: p.vencimiento || null, nombre: p.nombre, unidad: p.unidad, base: l?.base ?? null, segunda: l?.segunda,
      cantidad: Math.round((antes + n) * 1000) / 1000, contado_en: ahora(), quien: estado.usuario.nombre, subido: false,
    };
    guardar();
  }
  function sacar(id) {
    const l = c.lineas[id];
    // Se já subiu, o servidor também precisa tirar. Tirar não é contar zero.
    if (l.base === null || l.base === undefined) delete c.lineas[id];
    else Object.assign(l, { quitar: true, subido: false, choque: null, error: '', contado_en: ahora() });
    guardar();
  }

  /** Falso se a quantidade está ruim: não deixa passar ao seguinte com um número pela metade. */
  function soltar() {
    if (!actual) return true;
    if (Number.isNaN(actual.n)) { avisar(`Revisa la cantidad de ${actual.p.nombre}.`, true); mano.querySelector('input').focus(); return false; }
    if (actual.n === null) {
      if (actual.antes) { actual.n = 0; anotar(); } else sacar(claveDe(actual.p));
    }
    actual = null;
    enMano.clave = null;
    pintar();
    subir();
    return true;
  }
  function tomar(p, factor = 1, codigo = '', camara = false) {
    if (p.activo === false) { avisar(`${p.nombre} está desactivado.`, true); return undefined; }
    if (actual?.p.id === p.id) {
      actual.n = Math.round(((actual.n || 0) + factor) * 1000) / 1000;
      anotar();
      pintarMano();
      return p.nombre;
    }
    if (!soltar()) return undefined;
    if (p.controla_lote && p.lote === undefined) return pedirLote(p, factor);
    const l = c.lineas[claveDe(p)];
    actual = { p, antes: l && !l.quitar ? l.cantidad : 0, n: factor };
    enMano.clave = claveDe(p);
    anotar();
    pintar();
    // Lido com leitor físico, o próximo código pode vir já. Com câmera ou busca, o próximo passo é escrever.
    if (camara || !codigo) mano.querySelector('input').focus();
    return p.nombre;
  }
  /** Que lote é o da mão. Mostra os que existem, sem dizer quanto o sistema acha que há. */
  async function pedirLote(p, factor) {
    const x = await dialogo(p.nombre, (listo) => {
      const vence = h('input', { type: 'date' }), lote = h('input', { maxLength: 40, autocomplete: 'off', autocapitalize: 'characters' });
      const ya = lotesDe(p.id, estado.bodega.id).filter((l) => l.lote);
      const otro = h('details', { open: !ya.length }, h('summary', null, 'Otro lote que no aparece'),
        h('form', { noValidate: true, onsubmit: (ev) => {
          ev.preventDefault();
          if (!vence.value && !lote.value.trim()) { avisar('Falta cuándo vence.', true); return; }
          const l = lote.value.trim() || `V${vence.value}`;
          listo({ lote: l, vencimiento: vence.value || ya.find((y) => y.lote === l)?.vencimiento || null });
        } }, campo('Vence', vence), campo('Lote (opcional)', lote), h('button.principal', { type: 'submit' }, 'Contar este lote')));
      return [h('p', null, '¿Qué lote vas a contar?'), h('div.pila', null,
        ya.map((l) => h('button', { type: 'button', onclick: () => listo(l) }, nombreLote(l))),
        h('button.quieto', { type: 'button', onclick: () => listo({ lote: '', vencimiento: null }) }, 'No tiene lote ni fecha')), otro];
    });
    if (x) tomar({ ...p, lote: x.lote, vencimiento: x.vencimiento }, factor);
  }
  function editar(l) {
    if (!soltar()) return;
    const p = { ...(deAqui(l.producto) || { id: l.producto, nombre: l.nombre, unidad: l.unidad }), lote: l.lote || '', vencimiento: l.vencimiento };
    actual = { p, antes: 0, n: l.cantidad };
    enMano.clave = claveDe(p);
    pintar();
    scrollTo(0, 0);
    mano.querySelector('input').focus();
  }

  function pintarMano() {
    if (!actual) { mano.replaceChildren(); return; }
    const { p } = actual;
    let previa = actual.n;
    const total = h('span');
    const decir = () => { total.textContent = actual.antes ? `Ya había ${num(actual.antes)}. Con esto van ${medida(actual.antes + (actual.n || 0), p.unidad)}.` : ''; };
    const cambiar = (n) => { actual.n = n; if (n !== null && !Number.isNaN(n)) anotar(); decir(); };
    const cantidad = numero(actual.n, {
      decimales: p.unidad !== 'UN', 'aria-label': `Cantidad de ${p.nombre}`, enterKeyHint: 'next', alCambiar: cambiar,
      onfocus: () => { previa = actual.n; cantidad.select(); },
      onkeydown: (ev) => {
        if (ev.key !== 'Enter') return;
        ev.preventDefault();
        const s = separarCodigo(cantidad.value);
        if (s) { cambiar(s.cantidad ?? previa); lector.leer(s.codigo); return; }
        if (soltar()) lector.enfocar();
      },
    });
    const paso = (d) => () => { cambiar(Math.max(0, Math.round(((actual.n || 0) + d) * 1000) / 1000)); cantidad.poner(actual.n); };
    decir();
    mano.replaceChildren(h('div.papel.en-mano', null,
      h('div', null, h('b', null, p.nombre), ' ', letrero(p.ubicacion), p.controla_lote && h('small', null, nombreLote(p))),
      h('div.cuenta.grande', null,
        h('button', { type: 'button', 'aria-label': 'Uno menos', onclick: paso(-1) }, icono('menos')), cantidad,
        h('button', { type: 'button', 'aria-label': 'Uno más', onclick: paso(1) }, icono('mas1'))),
      actual.antes > 0 && h('p.nota', null, total, ' ',
        h('button.quieto', { type: 'button', onclick: () => { actual.antes = 0; anotar(); pintarMano(); } }, 'Empezar de cero')),
      h('div.botones', null,
        h('button', { type: 'button', onclick: () => { const k = claveDe(actual.p); actual = null; enMano.clave = null; sacar(k); pintar(); subir(); lector.enfocar(); } }, 'Quitar'),
        h('button.principal', { type: 'button', onclick: () => { if (soltar() && matchMedia('(pointer: fine)').matches) lector.enfocar(); } }, 'Siguiente'))));
  }

  function pintarLista() {
    const filas = Object.values(c.lineas).filter((l) => !l.quitar && !(actual && claveLinea(l) === claveDe(actual.p)))
      .sort((a, b) => (new Date(b.contado_en) - new Date(a.contado_en)));
    lista.hidden = !filas.length;
    lista.replaceChildren(...filas.map((l) => {
      const malo = l.error || (l.choque && `${l.choque.quien} contó ${num(l.choque.cantidad)}. Toca para decidir.`);
      return h('button.fila', { type: 'button', onclick: () => (l.choque ? decidir(l) : l.error ? conError(l) : editar(l)) },
        h('span.crece', null, conLote(l), h('small', { class: malo ? 'rojo' : '' }, malo || [l.quien, cuando(l.contado_en), !l.subido && 'por subir'].filter(Boolean).join(' · '))),
        h('span.cifra', null, num(l.cantidad)));
    }));
    const n = new Set(Object.values(c.lineas).filter((l) => !l.quitar).map((l) => l.producto)).size, faltan = sinSubir(c).length;
    bajo.textContent = [queCuenta(c), c.numero && `Conteo ${num(c.numero)}`].filter(Boolean).join(' · ');
    guia.hidden = n > 0;
    pie.hidden = !n;
    resumen.replaceChildren(h('b', null, varios(n, 'producto contado', 'productos contados')),
      faltan > 0 && h('span.suave', null, `${num(faltan)} por subir`) || '');
    raros.replaceChildren(...(c.desconocidos.length ? [h('section', null, h('h2', null, 'Códigos sin producto'),
      h('div.lista', null, c.desconocidos.map((x) => h('div.fila', null, h('span.crece', null, x),
        !red.sinSenal && h('a.boton', { href: `#/productos/nuevo?volver=conteo&codigo=${encodeURIComponent(x)}` }, 'Crear'),
        h('button.quieto', { type: 'button', 'aria-label': `Quitar ${x}`, onclick: () => { c.desconocidos = c.desconocidos.filter((y) => y !== x); guardar(); pintarLista(); } }, icono('cerrar'))))))] : []));
  }
  const pintar = () => { pintarMano(); pintarLista(); };

  /** Duas pessoas contaram o mesmo produto. Só elas sabem se é outro lugar ou o mesmo. */
  async function decidir(l) {
    const otro = l.choque, suma = Math.round((l.cantidad + otro.cantidad) * 1000) / 1000;
    const que = await dialogo(conLote(l), (listo) => [
      h('p', null, `${otro.quien} contó ${medida(otro.cantidad, l.unidad)} y tú ${medida(l.cantidad, l.unidad)}.`),
      h('div.pila', null,
        h('button.principal', { type: 'button', onclick: () => listo('suma') }, `Son de lugares distintos: suman ${num(suma)}`),
        h('button', { type: 'button', onclick: () => listo('mio') }, `Es lo mismo: vale el mío, ${num(l.cantidad)}`),
        h('button', { type: 'button', onclick: () => listo('suyo') }, `Es lo mismo: vale el de ${otro.quien}, ${num(otro.cantidad)}`))]);
    if (!que) return;
    Object.assign(l, { base: otro.cantidad, choque: null, cantidad: que === 'suma' ? suma : que === 'mio' ? l.cantidad : otro.cantidad, subido: que === 'suyo', contado_en: ahora() });
    guardar();
    pintarLista();
    subir();
  }
  async function conError(l) {
    if (!await pregunta(l.nombre, l.error, 'Quitarlo del conteo', 'Dejarlo')) return;
    delete c.lineas[claveLinea(l)];
    guardar();
    pintarLista();
  }

  async function terminar() {
    if (!soltar()) return;
    const malas = Object.values(c.lineas).filter((l) => l.choque || l.error);
    if (malas.length) { avisar(`Falta decidir ${varios(malas.length, 'producto marcado', 'productos marcados')} en rojo.`, true); return; }
    await intentar(btn, async () => {
      await ciclo();
      if (c.cerrado) { repintar(); return; }
      if (sinSubir(c).some((l) => l.choque || l.error)) return;
      if (red.sinSenal || !c.id || sinSubir(c).length) {
        await dialogo('Guardado en este aparato', (listo) => [
          h('p', null, 'No hay señal. Lo que contaste sube solo cuando vuelva, y ahí podrás revisar las diferencias. No cierres tu sesión.'),
          h('div.botones', null, h('button.principal', { type: 'button', onclick: () => listo() }, 'Entendido'))]);
        return;
      }
      ir('conteo/revisar');
    });
  }
  async function descartar(ev) {
    const boton = ev.currentTarget;
    if (!await pregunta('¿Descartar este conteo?', 'Se pierde lo contado por todos. El stock no cambia.', 'Descartar')) return;
    intentar(boton, async () => {
      if (c.id) await api('POST', `conteos/${c.id}/descartar`);
      actual = null;
      await olvidar(c);
      ir('');
    });
  }

  const lector = buscador({
    texto: 'Escanea o busca, y cuenta', ciego: true, alElegir: tomar,
    crear: (codigo) => ir(`productos/nuevo?volver=conteo&codigo=${encodeURIComponent(codigo)}`),
    sinRegistro: (codigo) => { if (!c.desconocidos.includes(codigo)) { c.desconocidos.push(codigo); guardar(); pintarLista(); } },
  });
  const guia = h('p.guia', null, 'Lee un producto y escribe cuántos hay. No importa el orden. Si lo encuentras en otro lugar, léelo otra vez y se suma.');
  const resumen = h('div.resumen');
  const btn = h('button.principal', { type: 'button', onclick: terminar }, 'Terminar y revisar');
  pie.append(resumen, h('div.botones', null, btn));
  const zona = h('div.mover.conteo', null,
    h('header.cabeza', null,
      h('a.quieto', { href: '#/', 'aria-label': 'Salir. El conteo sigue abierto' }, icono('cerrar')),
      h('div', null, h('h1', null, `Conteo · ${estado.bodega.nombre}`), bajo),
      c.se_descarta && h('div.acciones', null, h('button.quieto', { type: 'button', onclick: descartar }, 'Descartar'))),
    h('div.lector', null, lector), mano, guia, lista, raros, pie);

  const alLocal = () => {
    if (!zona.isConnected) { removeEventListener('local', alLocal); return; }
    if (c.cerrado) { removeEventListener('local', alLocal); actual = null; repintar(); return; }
    pintarLista();
  };
  addEventListener('local', alLocal);
  addEventListener('hashchange', () => { if (actual && !Number.isNaN(actual.n)) soltar(); enMano.clave = null; }, { once: true });

  c.desconocidos = c.desconocidos.filter((x) => !porCodigo(x));
  pintar();
  if (q.get('agregar')) {
    history.replaceState(history.state, '', '#/conteo');
    const p = deAqui(Number(q.get('agregar')));
    if (p) tomar(p, Number(q.get('factor')) || 1);
  }
  return zona;
}

// ------------------------------------------------------------ revisar e fechar

export async function revisar() {
  const c = await abierto();
  if (!c || c.cerrado || !c.id) return vacio('No hay un conteo para revisar', '', h('a.boton', { href: '#/conteo' }, 'Ir a contar'));
  const r = await api('GET', `conteos/${c.id}/revision`);

  const recontar = (x) => h('button', { type: 'button', onclick: async () => {
    const listo = await dialogo(`Contar de nuevo`, (cerrar) => {
      const n = numero(null, { decimales: x.unidad !== 'UN' }), btn = h('button.principal', { type: 'submit' }, 'Guardar');
      setTimeout(() => n.focus());
      return h('form', { noValidate: true, onsubmit: (ev) => {
        ev.preventDefault();
        intentar(btn, async () => {
          if (n.leer() === null || Number.isNaN(n.leer())) throw new Falla('Escribe cuántos hay.');
          const [y] = (await api('POST', `conteos/${c.id}/contar`, { lineas: [{ producto: x.producto, lote: x.lote, vencimiento: x.vencimiento, cantidad: n.leer(), segunda: true, contado_en: ahora() }] })).lineas;
          if (y.estado === 'error') throw new Falla(y.texto);
          if (y.estado === 'ya_contado') avisar(`${y.quien} ya lo contó de nuevo: ${num(y.cantidad)}.`);
          cerrar(true);
        });
      } }, h('p', null, 'Cuenta otra vez ', h('b', null, conLote(x)), ' y escribe cuántos hay. Este número vale más que el primero.'), n,
      h('div.botones', null, h('button', { type: 'button', onclick: () => cerrar() }, 'Cancelar'), btn));
    });
    if (listo) repintar();
  } }, `Contar de nuevo ${conLote(x)}`);

  async function cerrar() {
    let que = 'dejar';
    if (r.no_contados) {
      que = await dialogo(`${varios(r.no_contados, 'producto no se contó', 'productos no se contaron')}`, (listo) => [
        h('p', null, `${r.ejemplos.slice(0, 5).join(', ')}${r.no_contados > 5 ? ` y ${num(r.no_contados - 5)} más` : ''}. El sistema dice que hay stock.`),
        h('div.pila', null,
          h('button.principal', { type: 'button', onclick: () => listo('dejar') }, 'Dejarlos como están'),
          h('button.peligro', { type: 'button', onclick: () => listo('cero') }, 'Ponerlos en cero: no hay ninguno'))]);
      if (!que) return;
    }
    await intentar(btn, async () => {
      try {
        const d = await api('POST', `conteos/${c.id}/cerrar`, { diferencias: r.vistas, no_contados: que });
        await olvidar(c);
        ciclo();
        avisar(`Conteo ${num(d.numero)} cerrado.`);
        location.replace('#/documentos/' + d.id);
      } catch (e) {
        if (e.estado === 409) repintar();
        throw e;
      }
    });
  }
  const btn = h('button.principal', { type: 'button', disabled: r.recontar.length > 0, onclick: cerrar }, r.diferencias?.length || r.no_contados ? 'Cerrar y ajustar' : 'Cerrar');
  const falta = r.recontar.length > 0 && h('div.cinta.roja', null,
    h('p', null, `${varios(r.recontar.length, 'diferencia pasa', 'diferencias pasan')} la tolerancia. Hay que contar de nuevo antes de cerrar.`),
    r.recontar.map(recontar));

  if (!r.puede_cerrar) {
    return h('div.documento', null, cabeza('Revisar conteo', { volver: '#/conteo', bajo: queCuenta(c) }),
      falta || h('p.cinta', null, 'Todo listo de tu parte. El administrador revisa las diferencias y lo cierra.'));
  }
  return h('div.documento', null,
    cabeza('Diferencias', { volver: '#/conteo', bajo: `Conteo ${num(r.numero)} · ${varios(r.contados, 'contado', 'contados')}` }),
    r.diferencias.length > 0 ? h('div.lista.tabla-dif', null,
      h('div.titulos', { 'aria-hidden': 'true' }, ['', 'sistema', 'contado', 'dif.'].map((t) => h('span', null, t))),
      r.diferencias.map((x) => h('div.fila', null,
        h('span', null, conLote(x), h('small', null, x.quien)),
        h('span', null, h('span.oculto', null, 'sistema '), num(x.sistema)), h('span', null, h('span.oculto', null, 'contado '), num(x.contado)),
        h('b', { class: x.diferencia < 0 ? 'rojo' : 'verde' }, conSigno(x.diferencia)))))
      : h('p.al-dia.papel', null, icono('bien'), 'Todo lo contado calza con el sistema.'),
    h('div.totales', null,
      h('div.par', null, h('span', null, 'Cuadran'), h('b', null, varios(r.cuadran, 'producto', 'productos'))),
      r.no_contados > 0 && h('div.par', null, h('span', null, 'Con stock y sin contar'), h('b', null, varios(r.no_contados, 'producto', 'productos'))),
      esAdmin() && h('div.par.fuerte', null, h('span', null, 'Diferencia total'), h('b', null, pesos(r.valor)))),
    falta,
    h('div.botones', null, h('a.boton', { href: '#/conteo' }, 'Seguir contando'), btn));
}
