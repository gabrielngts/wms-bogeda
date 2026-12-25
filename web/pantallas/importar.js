// Excel que entra: produtos com estoque inicial, ou as vendas do dia de outro sistema.
// Nada se grava até a pessoa ver o resumo. Quem lê e confere o arquivo é sempre o servidor.
import { api, cabeza, campo, elegir, estado, Falla, h, icono, intentar, num, pesos, tituloDoc, uuid, varios } from '../piezas.js';
import { ciclo } from '../local.js';

export async function importar() {
  let tipo = 'productos', archivo = null, columnas = null, hoja = null, otra = null;
  const abajo = h('div.pasos');
  const fecha = h('input', { type: 'date', onchange: () => { otra = null; leer(); } });
  const cajaFecha = h('div', { hidden: true }, campo('¿De qué día son las ventas?', fecha));
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());
  fecha.value = fecha.max = hoy;
  const ejemplo = h('a', { download: '' }, 'Bajar una planilla de ejemplo');
  const input = h('input.oculto', { type: 'file', accept: '.xlsx,.csv,.txt', id: 'archivo', onchange: async () => {
    const [f] = input.files;
    input.value = ''; // escolher o mesmo arquivo de novo também conta
    if (!f) return;
    // Copia para a memória: se a planilha for salva de novo no Excel, o navegador já não consegue ler a antiga.
    try { archivo = new File([await f.arrayBuffer()], f.name); } catch { archivo = null; }
    if (!archivo) { abajo.replaceChildren(h('p.cinta.roja', { role: 'alert' }, 'No se pudo leer el archivo. Ciérralo en Excel y elígelo otra vez.')); return; }
    columnas = hoja = otra = null;
    nombre.textContent = archivo.name;
    leer();
  } });
  const nombre = h('span', null, 'Elegir archivo');
  const radio = (v, titulo, texto) => h('label.opcion', null,
    h('input', { type: 'radio', name: 'tipo', value: v, checked: v === tipo, onchange: () => { tipo = v; columnas = hoja = otra = null; segunTipo(); if (archivo) leer(); } }),
    h('span', null, titulo, h('small', null, texto)));
  function segunTipo() {
    ejemplo.href = `/api/planilla/${tipo}.xlsx`;
    cajaFecha.hidden = tipo !== 'ventas';
  }
  segunTipo();

  const pedir = (grabar = false) => {
    const f = new FormData();
    f.append('archivo', archivo);
    f.append('datos', JSON.stringify({ tipo, bodega: estado.bodega.id, hoja, columnas, otra, fecha: tipo === 'ventas' ? fecha.value : '', importar: grabar }));
    return api('POST', 'importar', f);
  };
  let turno = 0;
  async function leer() {
    if (!archivo) return;
    const mio = ++turno;
    abajo.replaceChildren(h('p.nota', null, 'Leyendo el archivo…'));
    try {
      const r = await pedir();
      if (mio === turno) pintar(r);
    } catch (e) {
      if (!(e instanceof Falla)) throw e;
      if (mio === turno) abajo.replaceChildren(h('p.cinta.roja', { role: 'alert' }, e.message));
    }
  }

  function pintar(r) {
    const opciones = [['', 'no viene'], ...r.titulos.map((t, i) => [i, t || `Columna ${i + 1}`])];
    const cols = h('div.papel.columnas', null, r.campos.map((c) => {
      const s = elegir(opciones, r.columnas[c.k] ?? '', { onchange: () => {
        columnas = { ...r.columnas };
        if (s.value === '') delete columnas[c.k]; else columnas[c.k] = Number(s.value);
        leer();
      } });
      const f = campo(c.nombre + (c.obligatorio ? ' *' : ''), s);
      if (r.faltan.includes(c.nombre)) s.classList.add('mal');
      return f;
    }));
    const partes = [
      r.hojas.length > 1 && campo('Hoja', elegir(r.hojas.map((x) => [x, x]), r.hoja, { onchange: (ev) => { hoja = ev.target.value; columnas = null; leer(); } })),
      h('section', null, h('h2', null, 'Qué es cada columna'), cols)];
    if (r.faltan.length) partes.push(h('p.cinta.roja', null, `Falta decir cuál columna es: ${r.faltan.join(', ')}.`));
    else partes.push(...(tipo === 'ventas' ? resumenVentas(r) : resumenProductos(r)));
    abajo.replaceChildren(...partes.filter(Boolean));
  }
  const problemas = (r) => r.total_problemas > 0 && h('details.papel.problemas', { open: r.total_problemas <= 5 },
    h('summary', null, `${varios(r.total_problemas, 'fila con problemas', 'filas con problemas')}. No se ${r.total_problemas === 1 ? 'importa' : 'importan'}.`),
    r.problemas.map((p) => h('div.par', null, h('span', null, `Fila ${num(p.fila)}`), h('span.rojo', null, p.texto))),
    r.total_problemas > r.problemas.length && h('p.nota', null, `Se muestran las primeras ${num(r.problemas.length)}.`));
  const par = (t, v) => h('div.par', null, h('span', null, t), h('b', null, v));
  function boton(texto, n) {
    const b = h('button.principal.ancho', { type: 'button', disabled: !n, onclick: () => intentar(b, async () => {
      const r = await pedir(true);
      ciclo();
      if (r.hecho) listo(r); else pintar(r);
    }) }, texto);
    return b;
  }
  function resumenProductos(r) {
    const detalle = (x) => [x.precio !== null && `precio ${pesos(x.precio)}`, x.costo !== null && `costo ${pesos(x.costo)}`, x.stock !== null && `hay ${num(x.stock)}`].filter(Boolean).join(' · ');
    return [r.muestra.length > 0 && h('section', null, h('h2', null, 'Así quedan los primeros'), h('div.papel', null,
      r.muestra.map((x) => h('div.par', null, h('span', null, x.nombre), h('b', null, detalle(x)))))),
    h('section', null, h('h2', null, 'Revisión'), h('div.papel', null,
      par('Productos nuevos', num(r.nuevos)),
      r.actualizados > 0 && par('Ya existen: se actualizan', num(r.actualizados)),
      par(`Entran con stock en ${estado.bodega.nombre}`, num(r.con_stock)),
      r.stock_ignorado > 0 && h('p.nota', null, `${varios(r.stock_ignorado, 'producto ya tiene', 'productos ya tienen')} movimientos: su stock no se toca. Para corregirlo, haz un conteo.`),
      r.costo_ignorado > 0 && h('p.nota', null, `${varios(r.costo_ignorado, 'producto mantiene', 'productos mantienen')} su costo: sale de las compras que registraste.`))),
    problemas(r), boton(`Importar ${varios(r.correctos, 'producto', 'productos')}`, r.correctos)];
  }
  function resumenVentas(r) {
    const cinta = (...x) => h('div.cinta', null, x);
    const repite = r.ya_importados > 0 && cinta(
      h('p', null, h('b', null, 'Estas ventas ya se importaron. '), 'Están en ', r.documentos_previos.map((d, i) => [i > 0 && ', ', h('a', { href: '#/documentos/' + d.id }, tituloDoc(d))]),
        '. No se descuentan otra vez.'),
      !r.correctos && h('button', { type: 'button', onclick: () => { otra = uuid(); leer(); } }, 'Son otras ventas, con los mismos números'));
    return [repite,
      h('section', null, h('h2', null, 'Revisión'), h('div.papel', null,
        par('Ventas por importar', num(r.correctos)), par('Productos distintos', num(r.productos)), par('Unidades que salen', num(r.unidades)), par('Total', pesos(r.total)))),
      r.negativos.length > 0 && h('details.papel.problemas', { open: r.negativos.length <= 5 },
        h('summary', null, `${varios(r.negativos.length, 'producto queda', 'productos quedan')} bajo cero. Se importan igual y quedan por revisar.`), r.negativos.map((t) => h('p', null, t))),
      r.contados > 0 && cinta(h('p', null, `${varios(r.contados, 'producto se contó', 'productos se contaron')} ese mismo día o después. Lo que se vendió antes del conteo ya no estaba cuando se contó: si va en este archivo, se descuenta dos veces.`)),
      problemas(r), boton(`Descontar ${varios(r.correctos, 'venta', 'ventas')}`, r.correctos)];
  }
  function listo(r) {
    archivo = null;
    nombre.textContent = 'Elegir otro archivo';
    abajo.replaceChildren(h('div.hecho', { role: 'status' }, icono('bien'),
      h('span', null, h('b', null, tipo === 'ventas' ? `${varios(r.correctos, 'venta descontada', 'ventas descontadas')}` : `${varios(r.correctos, 'producto importado', 'productos importados')}`),
        r.total_problemas > 0 && h('small', null, `${varios(r.total_problemas, 'fila quedó', 'filas quedaron')} fuera por tener problemas.`),
        r.documentos.length > 0 && h('small', null, r.documentos.map((d, i) => [i > 0 && ', ', h('a', { href: '#/documentos/' + d.id }, tituloDoc(d))])))),
    r.total_problemas > 0 && problemas(r) || '',
    h('div.botones', null, h('a.boton', { href: tipo === 'ventas' ? '#/documentos' : '#/productos' }, tipo === 'ventas' ? 'Ver documentos' : 'Ver productos')));
    scrollTo(0, 0);
  }

  return h('div.importar', null, cabeza('Importar desde Excel', { volver: '#/mas', bajo: `A la bodega ${estado.bodega.nombre}` }),
    h('div.papel', null,
      h('fieldset', null, h('legend', null, '¿Qué trae el archivo?'),
        radio('productos', 'Productos y stock inicial', 'Crea los que faltan y actualiza los que ya existen.'),
        radio('ventas', 'Ventas del día', 'Lo que vendiste con tu otro sistema se descuenta aquí.')),
      cajaFecha,
      input, h('label.boton.ancho', { htmlFor: 'archivo' }, icono('entrada'), nombre),
      h('p.nota', null, 'Excel (.xlsx) o CSV, hasta 5.000 filas. ', ejemplo)),
    abajo);
}
