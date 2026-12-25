// Entrada e salida: ler produtos, acertar quantidades e registrar.
import {
  api, campo, cuando, dialogo, elegir, esAdmin, estado, Falla, h, icono, leer, letrero, medida, MOTIVO,
  num, numero, pesos, pregunta, red, tituloDoc, uuid, varios,
} from '../piezas.js';
import { ahora, ciclo, deAqui, encolar, local, separarCodigo } from '../local.js';
import { ir } from '../app.js';
import { buscador } from '../buscador.js';
import { elegirContacto } from './mas.js';

const TIPOS = {
  entrada: { motivos: ['COMPRA', 'SALDO_INICIAL'], contacto: 'proveedor', boton: 'Registrar entrada' },
  salida: { motivos: ['VENTA', 'CONSUMO', 'MERMA', 'DEV_PROVEEDOR'], contacto: 'cliente', boton: 'Registrar salida' },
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
/** Devolve à tela um movimento que o servidor recusou. Falso se já há outro a medias. */
export function recuperar(x) {
  const tipo = x.datos.tipo.toLowerCase();
  if (cargar(tipo).lineas.length) return false;
  localStorage.setItem(llave(tipo), JSON.stringify({ ...x.borrador, hecho_en: x.datos.fecha }));
  return true;
}
export const borradores = () => (estado.usuario.rol === 'CONSULTA' ? [] : Object.keys(TIPOS)
  .map((tipo) => ({ tipo, n: cargar(tipo).lineas.length })).filter((b) => b.n));

export async function mover({ arg: tipo, q }) {
  const T = TIPOS[tipo], entra = tipo === 'entrada';
  let b = cargar(tipo);
  const guardar = () => (b.lineas.length ? localStorage.setItem(llave(tipo), JSON.stringify(b)) : localStorage.removeItem(llave(tipo)));
  const nodos = new Map();

  // ---------------------------------------------- cabeçalho do documento
  const motivo = elegir(T.motivos.map((m) => [m, MOTIVO[m]]), b.motivo, {
    'aria-label': 'Motivo', onchange: () => { b.motivo = motivo.value; guardar(); segunMotivo(); },
  });
  const cajaContacto = h('div');
  const externo = h('input', { value: b.externo, maxLength: 40, autocomplete: 'off', inputMode: 'numeric', oninput: () => { b.externo = externo.value; guardar(); } });
  const nota = h('input', { value: b.nota, maxLength: 300, autocomplete: 'off', oninput: () => { b.nota = nota.value; guardar(); } });
  const cajaExterno = h('div.larga'), cajaNota = h('div.larga');

  async function segunMotivo() {
    const m = b.motivo;
    const rol = m === 'COMPRA' || m === 'DEV_PROVEEDOR' ? 'proveedor' : m === 'VENTA' ? 'cliente' : null;
    if (cajaContacto.dataset.rol !== String(rol)) {
      cajaContacto.dataset.rol = String(rol);
      if (rol) {
        const s = await elegirContacto(rol, b.contacto);
        s.addEventListener('change', () => { b.contacto = s.value; guardar(); });
        b.contacto = s.value;
        cajaContacto.replaceChildren(campo(rol === 'cliente' ? 'Cliente (opcional)' : 'Proveedor', s));
      } else {
        b.contacto = '';
        cajaContacto.replaceChildren();
      }
    }
    if (rol) cajaExterno.replaceChildren(campo(m === 'VENTA' ? 'Boleta o factura N°' : m === 'COMPRA' ? 'Factura N°' : 'Guía o nota N°', externo));
    else { cajaExterno.replaceChildren(); b.externo = externo.value = ''; }
    if (m === 'CONSUMO' || m === 'MERMA') cajaNota.replaceChildren(campo(m === 'CONSUMO' ? '¿Para quién o qué?' : '¿Qué pasó?', nota));
    else { cajaNota.replaceChildren(); b.nota = nota.value = ''; }
    lista.classList.toggle('sin-precio', !entra && m !== 'VENTA');
    nodos.forEach((n) => n.pintar());
    sumar();
  }

  // ---------------------------------------------- linhas
  const lista = h('div.lineas');
  const nadie = h('p.guia', null, 'Lee el código de un producto o búscalo por nombre. Si lo lees otra vez, suma uno más.');

  function agregar(p, factor = 1, codigo = '') {
    if (p.activo === false) { mostrarError([`${p.nombre} está desactivado.`]); return; }
    hecho.hidden = true;
    limpiarError();
    let x = b.lineas.find((l) => l.id === p.id);
    if (x) {
      x.cantidad = redondo((x.cantidad || 0) + factor);
      x.disponible = p.disponible;
    } else {
      x = { id: p.id, nombre: p.nombre, sku: p.sku, unidad: p.unidad, ubicacion: p.ubicacion, disponible: p.disponible, cantidad: factor, costo: null, actual: p.costo, precio: p.precio };
      b.lineas.unshift(x);
      lista.prepend(linea(x));
    }
    if (codigo && factor > 1) x.caja = factor;
    guardar();
    const n = nodos.get(x.id);
    n.pintar(true);
    n.scrollIntoView({ block: 'nearest' });
    n.classList.remove('nueva');
    n.getBoundingClientRect();
    n.classList.add('nueva');
    sumar();
    return `${x.nombre}: ${num(x.cantidad)}`;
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
    const total = h('span.total'), queda = h('span.queda'), aviso = h('small.nota-linea');
    const n2 = h('div.linea', null,
      h('div.que', null, h('b', null, x.nombre), h('small', null, x.sku, ' ', letrero(x.ubicacion)), aviso),
      h('div.cuenta', null,
        h('button', { type: 'button', 'aria-label': 'Uno menos', onclick: paso(-1) }, icono('menos')), cantidad,
        h('button', { type: 'button', 'aria-label': 'Uno más', onclick: paso(1) }, icono('mas1'))),
      h('label.dinero', null, h('span', null, entra ? 'Costo sin IVA' : 'Precio'), dinero),
      total, queda,
      h('button.quieto.quitar', { type: 'button', 'aria-label': `Quitar ${x.nombre}`, onclick: () => {
        b.lineas = b.lineas.filter((l) => l !== x);
        nodos.delete(x.id);
        n2.remove();
        guardar();
        sumar();
        lector.enfocar();
      } }, icono('cerrar')));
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
      if (falta && b.motivo !== 'MERMA') notas.push(x.disponible > 0 ? `solo quedan ${num(x.disponible)}` : 'no queda');
      if (entra && esAdmin() && !x.costo && !x.actual) notas.push('sin costo no se puede calcular el margen');
      aviso.textContent = notas.join(' · ');
      aviso.classList.toggle('rojo', falta || (entra && esAdmin() && !x.costo && !x.actual));
    };
    nodos.set(x.id, n2);
    n2.pintar();
    return n2;
  }

  // ---------------------------------------------- rodapé
  const resumen = h('div.resumen'), errores = h('div.errores', { hidden: true, role: 'alert' });
  const hecho = h('div.hecho', { hidden: true, role: 'status' });
  const btn = h('button.principal', { type: 'button', onclick: () => registrar() }, T.boton, h('kbd', null, 'F10'));
  const mostrarError = (textos) => { errores.replaceChildren(...textos.map((t) => h('p', null, t))); errores.hidden = false; };
  const limpiarError = () => { errores.hidden = true; };

  function sumar() {
    const unidades = b.lineas.reduce((s, x) => s + (x.unidad === 'UN' ? x.cantidad || 0 : 0), 0);
    const total = Math.round(b.lineas.reduce((s, x) => s + Math.round((x.cantidad || 0) * (entra ? x.costo ?? x.actual ?? 0 : x.precio || 0)), 0));
    const neto = Math.round(total / (1 + estado.empresa.iva / 100));
    const cuenta = `${varios(b.lineas.length, 'producto', 'productos')}${unidades ? ` · ${medida(unidades, 'UN')}` : ''}`;
    nadie.hidden = b.lineas.length > 0;
    pie.hidden = !b.lineas.length;
    resumen.replaceChildren(h('span', null, cuenta));
    if (entra && (esAdmin() || b.lineas.some((x) => x.costo))) resumen.append(h('span', null, 'Neto ', h('b', null, pesos(total))));
    if (!entra && b.motivo === 'VENTA') {
      resumen.append(h('span.solo-pc', null, `Neto ${pesos(neto)} · IVA ${pesos(total - neto)}`), h('span', null, 'Total ', h('b', null, pesos(total))));
    }
  }

  let enviando = false;
  async function registrar(confirmar = false) {
    if (enviando || !b.lineas.length) return;
    limpiarError();
    const mala = b.lineas.find((x) => !(x.cantidad > 0) || Number.isNaN(entra ? x.costo : x.precio));
    if (mala) { mostrarError([`Revisa los números de ${mala.nombre}.`]); nodos.get(mala.id).querySelector('input').focus(); return; }
    enviando = btn.disabled = zona.inert = true;
    const datos = {
      uid: b.uid, tipo: tipo.toUpperCase(), motivo: b.motivo, bodega: estado.bodega.id,
      contacto: Number(b.contacto) || null, externo: b.externo, nota: b.nota, confirmar,
      ...(b.hecho_en && { sin_senal: true, fecha: b.hecho_en }),
      lineas: b.lineas.map((x) => (entra ? { producto: x.id, cantidad: x.cantidad, costo: x.costo }
        : { producto: x.id, cantidad: x.cantidad, precio: x.precio })),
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
      enviando = btn.disabled = zona.inert = false;
      if (matchMedia('(pointer: fine)').matches) lector.enfocar();
    }
    if (error?.estado === 0 && local.guarda && local.listo) { await sinSenal(datos); return; }
    if (error) { await fallo(error); return; }
    vaciar();
    ciclo();
    hecho.replaceChildren(icono('bien'), h('span', null, h('b', null, `${tituloDoc(d)} registrada`),
      h('small', null, `${varios(d.productos, 'producto', 'productos')}${d.total ? ` · ${pesos(d.total)}` : ''}`)),
    h('a.boton', { href: '#/documentos/' + d.id }, 'Ver'));
    hecho.hidden = false;
    scrollTo(0, 0);
  }
  /** Fica na fila deste aparelho e sobe sozinho. O uid evita que suba duas vezes. */
  async function sinSenal(datos) {
    const faltan = entra || estado.empresa.vende_sin_stock ? [] : b.lineas.filter((x) => x.cantidad > (deAqui(x.id)?.disponible ?? 0));
    if (faltan.length && !b.hecho_en) {
      const t = faltan.slice(0, 4).map((x) => `${x.nombre}: hay ${num(deAqui(x.id)?.disponible ?? 0)}, sacas ${num(x.cantidad)}`).join('. ');
      if (!await pregunta('Parece que no alcanza', `Según el stock de ${cuando(local.hora)}: ${t}. Si de verdad salió, regístralo y quedará por revisar.`, 'Registrar igual')) return;
    }
    const texto = `${MOTIVO[b.motivo]} · ${b.lineas.length === 1 ? b.lineas[0].nombre : varios(b.lineas.length, 'producto', 'productos')}`;
    try {
      await encolar({ ...datos, fecha: b.hecho_en || ahora() }, b, texto);
    } catch (e) {
      if (!(e instanceof Falla)) throw e;
      mostrarError([e.message]);
      return;
    }
    vaciar();
    hecho.replaceChildren(icono('bien'), h('span', null, h('b', null, 'Guardada en este aparato'),
      h('small', null, 'Sube sola cuando vuelva la señal.')), h('a.boton', { href: '#/pendientes' }, 'Ver'));
    hecho.hidden = false;
    scrollTo(0, 0);
  }
  async function fallo(e) {
    if (e.codigo === 'repetida') {
      const si = await pregunta('Factura repetida', e.message, 'Sí, es otra', 'No, cancelar');
      if (si) registrar(true);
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
    for (const x of b.lineas) {
      x.disponible = deAqui(x.id)?.disponible ?? x.disponible;
      nodos.get(x.id)?.pintar();
    }
    guardar();
  }
  function vaciar() {
    b = nuevo(b.motivo);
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
    const que = await dialogo(`¿Qué hacemos con esta ${tipo}?`, (listo) => [
      h('p', null, `Tiene ${varios(b.lineas.length, 'producto', 'productos')} y no está registrada.`),
      h('div.pila', null,
        h('button.principal', { type: 'button', onclick: () => listo('dejar') }, 'Dejarla para después'),
        h('button', { type: 'button', onclick: () => listo('borrar') }, 'Descartarla'))]);
    if (que === 'borrar') vaciar();
    if (que) ir('');
    return undefined;
  }

  // ---------------------------------------------- montagem
  const lector = buscador({
    alElegir: agregar, seguido: true,
    crear: (codigo) => ir(`productos/nuevo?volver=${tipo}&codigo=${encodeURIComponent(codigo)}`),
  });
  const pie = h('div.pie', null, errores, resumen, h('div.botones', null, h('button', { type: 'button', onclick: cancelar }, 'Cancelar', h('kbd', null, 'Esc')), btn));
  const zona = h('div.mover', { class: tipo },
    h('header.cabeza', null,
      h('button.quieto.solo-movil', { type: 'button', 'aria-label': 'Cerrar', onclick: cancelar }, icono('cerrar')),
      h('div', null, h('h1', null, entra ? 'Entrada' : 'Salida'), h('p', null, entra ? `Llega a ${estado.bodega.nombre}` : `Sale de ${estado.bodega.nombre}`))),
    hecho,
    h('div.papel.datos-doc', null, campo('Motivo', motivo), cajaContacto, cajaExterno, cajaNota),
    h('div.lector', null, lector),
    nadie,
    h('div.titulos', { 'aria-hidden': 'true' }, ['Producto', 'Cantidad', entra ? 'Costo' : 'Precio', 'Total', 'Quedan', ''].map((t) => h('span', null, t))),
    lista, pie);

  const tecla = (ev) => {
    if (!zona.isConnected) return removeEventListener('keydown', tecla);
    if (document.querySelector('dialog[open]')) return undefined;
    // preventDefault no Esc: sem ele, a mesma tecla fecharia a pergunta que acabou de abrir.
    if (ev.key === 'F10') { ev.preventDefault(); registrar(); }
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

const redondo = (n) => Math.round(n * 1000) / 1000;
