// Contagem cega: a tela não mostra quanto o sistema acha que há. Tudo se grava no aparelho a cada toque.
import { avisar, escoger, intentar, pregunta } from '../../base/avisos.js';
import { conRaton, escuchar, h, icono } from '../../base/elementos.js';
import { estado } from '../../base/estado.js';
import { cuando, juntar, medida, num, redondo, varios } from '../../base/formato.js';
import { conPasos, letrero } from '../../base/partes.js';
import { api, red } from '../../base/servidor.js';
import { buscador } from '../../lector/buscador.js';
import { cantidad } from '../../lector/cantidad.js';
import { ahora } from '../../local/almacen.js';
import { deAqui, porCodigo } from '../../local/catalogo.js';
import { ciclo } from '../../local/ciclo.js';
import { enMano, guardarConteo, sinSubir } from '../../local/conteos.js';
import { ir, irACrear, repintar } from '../../marco/navegacion.js';
import { productoDelCamino } from '../comun.js';
import { olvidar, queCuenta } from './abierto.js';

export async function contar(c, q) {
  let actual = null, espera; // actual: { p, antes, n }. O total da linha é antes + n
  const guardar = () => guardarConteo(c).catch(() => avisar('No se pudo guardar en este aparato. Revisa si le queda espacio.', true));
  const subir = () => { clearTimeout(espera); espera = setTimeout(ciclo, 900); };
  const contadas = () => Object.values(c.lineas).filter((l) => !l.quitar);

  // ------------------------------------------------ o produto na mão
  function enLaMano(nuevo) {
    actual = nuevo;
    enMano.producto = nuevo ? nuevo.p.id : null;
  }
  const mala = () => Number.isNaN(actual?.n);
  function anotar() {
    const { p, antes, n } = actual, l = c.lineas[p.id];
    c.lineas[p.id] = {
      producto: p.id, nombre: p.nombre, unidad: p.unidad, base: l?.base ?? null, segunda: l?.segunda,
      cantidad: redondo(antes + n), contado_en: ahora(), quien: estado.usuario.nombre, subido: false,
    };
    guardar();
  }
  function sacar(id) {
    const l = c.lineas[id];
    // Se já subiu, o servidor também precisa tirar. Tirar não é contar zero.
    if ((l.base ?? null) === null) delete c.lineas[id];
    else Object.assign(l, { quitar: true, subido: false, choque: null, error: '', contado_en: ahora() });
    guardar();
  }
  /** Falso se a quantidade está ruim: não deixa passar ao seguinte com um número pela metade. */
  function soltar() {
    if (!actual) return true;
    if (mala()) { avisar(`Revisa la cantidad de ${actual.p.nombre}.`, true); mano.querySelector('input').focus(); return false; }
    if (actual.n === null) {
      if (actual.antes) { actual.n = 0; anotar(); } else sacar(actual.p.id);
    }
    enLaMano(null);
    pintar();
    subir();
    return true;
  }
  function tomar(p, factor = 1, codigo = '', camara = false) {
    if (p.activo === false) { avisar(`${p.nombre} está desactivado.`, true); return undefined; }
    if (actual?.p.id === p.id) {
      actual.n = redondo((actual.n || 0) + factor);
      anotar();
      pintarMano();
      return p.nombre;
    }
    if (!soltar()) return undefined;
    const l = c.lineas[p.id];
    enLaMano({ p, antes: l && !l.quitar ? l.cantidad : 0, n: factor });
    anotar();
    pintar();
    // Lido com leitor físico, o próximo código pode vir já. Com câmera ou busca, o próximo passo é escrever.
    if (camara || !codigo) mano.querySelector('input').focus();
    return p.nombre;
  }
  function editar(l) {
    if (!soltar()) return;
    enLaMano({ p: deAqui(l.producto) || { id: l.producto, nombre: l.nombre, unidad: l.unidad }, antes: 0, n: l.cantidad });
    pintar();
    scrollTo(0, 0);
    mano.querySelector('input').focus();
  }
  function quitar() {
    const { id } = actual.p;
    enLaMano(null);
    sacar(id);
    pintar();
    subir();
    lector.enfocar();
  }

  // ------------------------------------------------ o que se vê
  const mano = h('div'), lista = h('div.lista'), raros = h('div'), bajo = h('p'), resumen = h('div.resumen');
  function pintarMano() {
    if (!actual) { mano.replaceChildren(); return; }
    const { p } = actual, total = h('span');
    const decir = () => { total.textContent = actual.antes ? `Ya había ${num(actual.antes)}. Con esto van ${medida(actual.antes + (actual.n || 0), p.unidad)}.` : ''; };
    const cuantos = cantidad(actual, 'n', {
      unidad: p.unidad, 'aria-label': `Cantidad de ${p.nombre}`, enterKeyHint: 'next', lector: () => lector,
      alCambiar: (n) => { if (n !== null && !Number.isNaN(n)) anotar(); decir(); },
      alPasar: () => { if (soltar()) lector.enfocar(); },
    });
    decir();
    mano.replaceChildren(h('div.papel.en-mano', null,
      h('div', null, h('b', null, p.nombre), ' ', letrero(p.ubicacion)),
      conPasos(cuantos, (d) => cuantos.mover(d), 'grande'),
      actual.antes > 0 && h('p.nota', null, total, ' ', h('button.quieto', { onclick: () => { actual.antes = 0; anotar(); pintarMano(); } }, 'Empezar de cero')),
      h('div.botones', null, h('button', { onclick: quitar }, 'Quitar'),
        h('button.principal', { onclick: () => { if (soltar() && conRaton()) lector.enfocar(); } }, 'Siguiente'))));
  }
  function filaContada(l) {
    const malo = l.error || (l.choque && `${l.choque.quien} contó ${num(l.choque.cantidad)}. Toca para decidir.`);
    return h('button.fila', { onclick: () => (l.choque ? decidir(l) : l.error ? conError(l) : editar(l)) },
      h('span.crece', null, l.nombre, h('small', { class: malo ? 'rojo' : '' }, malo || juntar(l.quien, cuando(l.contado_en), !l.subido && 'por subir'))),
      h('span.cifra', null, num(l.cantidad)));
  }
  const filaRara = (codigo) => h('div.fila', null, h('span.crece', null, codigo),
    !red.sinSenal && h('button', { onclick: () => irACrear(codigo, 'conteo') }, 'Crear'),
    h('button.quieto', { 'aria-label': `Quitar ${codigo}`, onclick: () => { c.desconocidos = c.desconocidos.filter((y) => y !== codigo); guardar(); pintarLista(); } }, icono('cerrar')));

  function pintarLista() {
    const todas = contadas(), faltan = sinSubir(c).length;
    const filas = todas.filter((l) => l.producto !== actual?.p.id).sort((a, b) => new Date(b.contado_en) - new Date(a.contado_en));
    lista.hidden = !filas.length;
    lista.replaceChildren(...filas.map(filaContada));
    bajo.textContent = juntar(queCuenta(c), c.numero && `Conteo ${num(c.numero)}`);
    guia.hidden = todas.length > 0;
    pie.hidden = !todas.length;
    resumen.replaceChildren(h('b', null, varios(todas.length, 'producto contado', 'productos contados')),
      faltan > 0 ? h('span.suave', null, `${num(faltan)} por subir`) : '');
    raros.replaceChildren(...(c.desconocidos.length
      ? [h('section', null, h('h2', null, 'Códigos sin producto'), h('div.lista', null, c.desconocidos.map(filaRara)))] : []));
  }
  const pintar = () => { pintarMano(); pintarLista(); };

  // ------------------------------------------------ decisões
  /** Duas pessoas contaram o mesmo produto. Só elas sabem se é outro lugar ou o mesmo. */
  async function decidir(l) {
    const { quien, cantidad: suya } = l.choque, suma = redondo(l.cantidad + suya);
    const que = await escoger(l.nombre, `${quien} contó ${medida(suya, l.unidad)} y tú ${medida(l.cantidad, l.unidad)}.`,
      [['suma', `Son de lugares distintos: suman ${num(suma)}`], ['mio', `Es lo mismo: vale el mío, ${num(l.cantidad)}`], ['suyo', `Es lo mismo: vale el de ${quien}, ${num(suya)}`]]);
    if (!que) return;
    Object.assign(l, { base: suya, choque: null, cantidad: { suma, mio: l.cantidad, suyo: suya }[que], subido: que === 'suyo', contado_en: ahora() });
    guardar();
    pintarLista();
    subir();
  }
  async function conError(l) {
    if (!await pregunta(l.nombre, l.error, 'Quitarlo del conteo', 'Dejarlo')) return;
    delete c.lineas[l.producto];
    guardar();
    pintarLista();
  }
  async function terminar(ev) {
    const boton = ev.currentTarget;
    if (!soltar()) return;
    const malas = Object.values(c.lineas).filter((l) => l.choque || l.error);
    if (malas.length) { avisar(`Falta decidir ${varios(malas.length, 'producto marcado', 'productos marcados')} en rojo.`, true); return; }
    await intentar(boton, async () => {
      await ciclo();
      if (c.cerrado) { repintar(); return; }
      if (sinSubir(c).some((l) => l.choque || l.error)) return;
      if (red.sinSenal || !c.id || sinSubir(c).length) {
        await pregunta('Guardado en este aparato', `${red.sinSenal ? 'No hay señal.' : 'El servidor todavía no lo recibió.'} Lo que contaste sube solo, y ahí podrás revisar las diferencias. No cierres tu sesión.`, 'Entendido', null);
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
      enLaMano(null);
      await olvidar(c);
      ir('');
    });
  }

  // ------------------------------------------------ montagem
  const lector = buscador({
    texto: 'Escanea o busca, y cuenta', ciego: true, alElegir: tomar, crear: (codigo) => irACrear(codigo, 'conteo'),
    sinRegistro: (codigo) => { if (!c.desconocidos.includes(codigo)) { c.desconocidos.push(codigo); guardar(); pintarLista(); } },
  });
  const guia = h('p.guia', null, 'Lee un producto y escribe cuántos hay. No importa el orden. Si lo encuentras en otro lugar, léelo otra vez y se suma.');
  const pie = h('div.pie', null, resumen, h('div.botones', null, h('button.principal', { onclick: terminar }, 'Terminar y revisar')));
  const zona = h('div.mover.conteo', null,
    h('header.cabeza', null,
      h('a.quieto', { href: '#/', 'aria-label': 'Salir. El conteo sigue abierto' }, icono('cerrar')),
      h('div', null, h('h1', null, `Conteo · ${estado.bodega.nombre}`), bajo),
      c.se_descarta && h('div.acciones', null, h('button.quieto', { onclick: descartar }, 'Descartar'))),
    h('div.lector', null, lector), mano, guia, lista, raros, pie);

  // Chegou algo do servidor. Se fecharam a contagem em outro aparelho, a tela é outra.
  let yendose = false;
  escuchar(zona, 'local', () => {
    if (!c.cerrado) { pintarLista(); return; }
    if (yendose) return;
    yendose = true;
    enLaMano(null);
    repintar();
  });
  addEventListener('hashchange', () => { if (actual && !mala()) soltar(); enMano.producto = null; }, { once: true });

  c.desconocidos = c.desconocidos.filter((x) => !porCodigo(x));
  pintar();
  const traido = await productoDelCamino(q, 'conteo');
  if (traido) tomar(...traido);
  return zona;
}
