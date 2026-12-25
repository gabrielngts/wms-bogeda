// Excel que entra: produtos com estoque inicial, ou as vendas do dia de outro sistema.
// Nada se grava até a pessoa ver o resumo. Quem lê e confere o arquivo é sempre o servidor.
import { intentar } from '../../base/avisos.js';
import { h, icono } from '../../base/elementos.js';
import { estado } from '../../base/estado.js';
import { claveEn, juntar, num, pesos, tituloDoc, varios } from '../../base/formato.js';
import { campo, elegir, opcion } from '../../base/formularios.js';
import { cabeza, par } from '../../base/partes.js';
import { api, esperada, uuid } from '../../base/servidor.js';
import { ciclo } from '../../local/ciclo.js';

export async function importar() {
  let tipo = 'productos', archivo = null, turno = 0;
  // O que a pessoa corrigiu do que o servidor entendeu do arquivo. `otra`: são outras vendas, com os mesmos números.
  const NADA = { hoja: null, columnas: null, otra: null };
  let dicho = NADA;
  const decir = (cambios) => { dicho = { ...dicho, ...cambios }; leer(); };

  // ------------------------------------------------ escolher o arquivo
  const abajo = h('div.pasos'), nombre = h('span', null, 'Elegir archivo'), ejemplo = h('a', { download: '' }, 'Bajar una planilla de ejemplo');
  const fecha = h('input', { type: 'date', value: claveEn(0), max: claveEn(0), onchange: () => decir({ otra: null }) });
  const cajaFecha = h('div', null, campo('¿De qué día son las ventas?', fecha));
  const input = h('input.oculto', { type: 'file', accept: '.xlsx,.csv,.txt', id: 'archivo', onchange: async () => {
    const [f] = input.files;
    input.value = ''; // escolher o mesmo arquivo de novo também conta
    if (!f) return;
    // Copia para a memória: se a planilha for salva de novo no Excel, o navegador já não consegue ler a antiga.
    try { archivo = new File([await f.arrayBuffer()], f.name); } catch { archivo = null; }
    if (!archivo) { fallo('No se pudo leer el archivo. Ciérralo en Excel y elígelo otra vez.'); return; }
    nombre.textContent = archivo.name;
    decir(NADA);
  } });
  function esDe(t) {
    tipo = t;
    ejemplo.href = `/api/planilla/${tipo}.xlsx`;
    cajaFecha.hidden = tipo !== 'ventas';
    decir(NADA);
  }
  const trae = (t, titulo, ayuda) => opcion({ type: 'radio', name: 'tipo', value: t, checked: t === tipo, onchange: () => esDe(t) }, titulo, ayuda);
  const fallo = (texto) => abajo.replaceChildren(h('p.cinta.roja', { role: 'alert' }, texto));

  // ------------------------------------------------ ler e mostrar
  const pedir = (grabar = false) => {
    const f = new FormData();
    f.append('archivo', archivo);
    f.append('datos', JSON.stringify({ tipo, bodega: estado.bodega.id, ...dicho, fecha: tipo === 'ventas' ? fecha.value : '', importar: grabar }));
    return api('POST', 'importar', f);
  };
  async function leer() {
    if (!archivo) return;
    const mio = ++turno;
    abajo.replaceChildren(h('p.nota', null, 'Leyendo el archivo…'));
    try {
      const r = await pedir();
      if (mio === turno) pintar(r);
    } catch (e) {
      esperada(e);
      if (mio === turno) fallo(e.message);
    }
  }
  function pintar(r) {
    const partes = r.faltan.length ? [h('p.cinta.roja', null, `Falta decir cuál columna es: ${r.faltan.join(', ')}.`)]
      : tipo === 'ventas' ? resumenVentas(r) : resumenProductos(r);
    abajo.replaceChildren(...[
      r.hojas.length > 1 && campo('Hoja', elegir(r.hojas.map((x) => [x, x]), r.hoja, { onchange: (ev) => decir({ hoja: ev.target.value, columnas: null }) })),
      h('section', null, h('h2', null, 'Qué es cada columna'), h('div.papel.columnas', null, r.campos.map((c) => columna(r, c)))),
      ...partes].filter(Boolean));
  }
  function columna(r, c) {
    const s = elegir([['', 'no viene'], ...r.titulos.map((t, i) => [i, t || `Columna ${i + 1}`])], r.columnas[c.k], {
      class: r.faltan.includes(c.nombre) ? 'mal' : '',
      onchange: () => {
        const columnas = { ...r.columnas };
        if (s.value === '') delete columnas[c.k]; else columnas[c.k] = Number(s.value);
        decir({ columnas });
      },
    });
    return campo(c.nombre + (c.obligatorio ? ' *' : ''), s);
  }

  // ------------------------------------------------ resumo antes de gravar
  const seccion = (titulo, ...filas) => h('section', null, h('h2', null, titulo), h('div.papel', null, filas));
  const nota = (n, uno, muchos, resto) => n > 0 && h('p.nota', null, `${varios(n, uno, muchos)} ${resto}`);
  const detalles = (n, titulo, ...filas) => n > 0 && h('details.papel.problemas', { open: n <= 5 }, h('summary', null, titulo), filas);
  const problemas = (r) => detalles(r.total_problemas,
    `${varios(r.total_problemas, 'fila con problemas', 'filas con problemas')}. No se ${r.total_problemas === 1 ? 'importa' : 'importan'}.`,
    r.problemas.map((p) => h('div.par', null, h('span', null, `Fila ${num(p.fila)}`), h('span.rojo', null, p.texto))),
    r.total_problemas > r.problemas.length && h('p.nota', null, `Se muestran las primeras ${num(r.problemas.length)}.`));
  const enlaces = (documentos) => documentos.map((d, i) => [i > 0 && ', ', h('a', { href: '#/documentos/' + d.id }, tituloDoc(d))]);
  const grabar = (texto, n) => h('button.principal.ancho', { disabled: !n, onclick: (ev) => intentar(ev.currentTarget, async () => {
    const r = await pedir(true);
    ciclo();
    if (r.hecho) listo(r); else pintar(r);
  }) }, texto);

  const resumenProductos = (r) => [
    r.muestra.length > 0 && seccion('Así quedan los primeros', r.muestra.map((x) => par(x.nombre,
      juntar(x.precio !== null && `precio ${pesos(x.precio)}`, x.costo !== null && `costo ${pesos(x.costo)}`, x.stock !== null && `hay ${num(x.stock)}`)))),
    seccion('Revisión',
      par('Productos nuevos', num(r.nuevos)),
      r.actualizados > 0 && par('Ya existen: se actualizan', num(r.actualizados)),
      par(`Entran con stock en ${estado.bodega.nombre}`, num(r.con_stock)),
      nota(r.stock_ignorado, 'producto ya tiene', 'productos ya tienen', 'movimientos: su stock no se toca. Para corregirlo, haz un conteo.'),
      nota(r.costo_ignorado, 'producto mantiene', 'productos mantienen', 'su costo: sale de las compras que registraste.')),
    problemas(r), grabar(`Importar ${varios(r.correctos, 'producto', 'productos')}`, r.correctos)];

  const resumenVentas = (r) => [
    r.ya_importados > 0 && h('div.cinta', null,
      h('p', null, h('b', null, 'Estas ventas ya se importaron. '), 'Están en ', enlaces(r.documentos_previos), '. No se descuentan otra vez.'),
      !r.correctos && h('button', { onclick: () => decir({ otra: uuid() }) }, 'Son otras ventas, con los mismos números')),
    seccion('Revisión', par('Ventas por importar', num(r.correctos)), par('Productos distintos', num(r.productos)),
      par('Unidades que salen', num(r.unidades)), par('Total', pesos(r.total))),
    detalles(r.negativos.length, `${varios(r.negativos.length, 'producto queda', 'productos quedan')} bajo cero. Se importan igual y quedan por revisar.`,
      r.negativos.map((t) => h('p', null, t))),
    r.contados > 0 && h('div.cinta', null, h('p', null, `${varios(r.contados, 'producto se contó', 'productos se contaron')} ese mismo día o después. Lo que se vendió antes del conteo ya no estaba cuando se contó: si va en este archivo, se descuenta dos veces.`)),
    problemas(r), grabar(`Descontar ${varios(r.correctos, 'venta', 'ventas')}`, r.correctos)];

  function listo(r) {
    const ventas = tipo === 'ventas';
    archivo = null;
    nombre.textContent = 'Elegir otro archivo';
    abajo.replaceChildren(...[
      h('div.hecho', { role: 'status' }, icono('bien'), h('span', null,
        h('b', null, ventas ? varios(r.correctos, 'venta descontada', 'ventas descontadas') : varios(r.correctos, 'producto importado', 'productos importados')),
        r.total_problemas > 0 && h('small', null, `${varios(r.total_problemas, 'fila quedó', 'filas quedaron')} fuera por tener problemas.`),
        r.documentos.length > 0 && h('small', null, enlaces(r.documentos)))),
      problemas(r),
      h('div.botones', null, h('a.boton', { href: ventas ? '#/documentos' : '#/productos' }, ventas ? 'Ver documentos' : 'Ver productos'))].filter(Boolean));
    scrollTo(0, 0);
  }

  esDe('productos');
  return h('div.importar', null, cabeza('Importar desde Excel', { volver: '#/mas', dibujo: 'importar', bajo: `A la bodega ${estado.bodega.nombre}` }),
    h('div.papel', null,
      h('fieldset', null, h('legend', null, '¿Qué trae el archivo?'),
        trae('productos', 'Productos y stock inicial', 'Crea los que faltan y actualiza los que ya existen.'),
        trae('ventas', 'Ventas del día', 'Lo que vendiste con tu otro sistema se descuenta aquí.')),
      cajaFecha,
      input, h('label.boton.ancho', { htmlFor: 'archivo' }, icono('entrada'), nombre),
      h('p.nota', null, 'Excel (.xlsx) o CSV, hasta 5.000 filas. ', ejemplo)),
    abajo);
}
