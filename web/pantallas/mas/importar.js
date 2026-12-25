// A planilha que entra: produtos, contatos, compras ou vendas. De um arquivo, ou colada do Excel ou do Google Sheets.
// Também a que só se compara com o estoque.
// Nada se grava até a pessoa ver o resumo. Quem lê e confere é sempre o servidor.
import { intentar } from '../../base/avisos.js';
import { h, icono } from '../../base/elementos.js';
import { estado } from '../../base/estado.js';
import { claveEn, conSigno, juntar, num, pesos, redondo, tituloDoc, varios } from '../../base/formato.js';
import { campo, elegir, opcion } from '../../base/formularios.js';
import { idioma, t, tn } from '../../base/idioma.js';
import { cabeza, par } from '../../base/partes.js';
import { api, bajar, esperada, uuid } from '../../base/servidor.js';
import { ciclo } from '../../local/ciclo.js';

export async function importar() {
  let tipo = 'productos', archivo = null, turno = 0;
  // O que a pessoa corrigiu do que o servidor entendeu do arquivo. `otra`: são outras, com os mesmos números.
  const NADA = { hoja: null, columnas: null, otra: null, confirmar: false };
  let dicho = NADA;
  const decir = (cambios) => { dicho = { ...dicho, ...cambios }; leer(); };

  // ------------------------------------------------ escolher o arquivo
  const abajo = h('div.pasos'), nombre = h('span', null, t('Elegir archivo')), ejemplo = h('a', { download: '' }, t('Bajar una planilla de ejemplo'));
  const fecha = h('input', { type: 'date', value: claveEn(0), min: claveEn(-29), max: claveEn(0), onchange: () => decir({ otra: null, confirmar: false }) });
  const papel = elegir([['', t('Lo dice el archivo')], ['proveedor', t('Proveedores')], ['cliente', t('Clientes')]], '', { onchange: () => decir({}) });
  const cajaFecha = h('div', null, campo(t('¿De qué día son?'), fecha)), cajaPapel = h('div', null, campo(t('¿Quiénes son?'), papel));
  const input = h('input.oculto', { type: 'file', accept: '.xlsx,.csv,.tsv,.txt', id: 'archivo', onchange: async () => {
    const [f] = input.files;
    input.value = ''; // escolher o mesmo arquivo de novo também conta
    if (!f) return;
    // Copia para a memória: se a planilha for salva de novo no Excel, o navegador já não consegue ler a antiga.
    try { archivo = new File([await f.arrayBuffer()], f.name); } catch { archivo = null; }
    if (!archivo) { fallo(t('No se pudo leer el archivo. Ciérralo en Excel y elígelo otra vez.')); return; }
    nombre.textContent = archivo.name;
    pegado.value = '';
    decir(NADA);
  } });
  const pegado = h('textarea', { rows: 2, placeholder: t('O pega aquí la tabla copiada de Excel'), 'aria-label': t('Tabla pegada'), oninput: () => {
    if (!pegado.value.includes('\n')) return; // ainda não é uma tabela
    archivo = new File([pegado.value], 'pegado.txt');
    nombre.textContent = t('Elegir archivo');
    decir(NADA);
  } });
  function esDe(cual) {
    tipo = cual;
    ejemplo.href = `/api/planilla/${tipo}.xlsx?idioma=${idioma}`;
    cajaFecha.hidden = !['ventas', 'compras'].includes(tipo);
    cajaPapel.hidden = tipo !== 'contactos';
    decir(NADA);
  }
  const trae = (cual, titulo, ayuda) => opcion({ type: 'radio', name: 'tipo', value: cual, checked: cual === tipo, onchange: () => esDe(cual) }, titulo, ayuda);
  const fallo = (texto) => abajo.replaceChildren(h('p.cinta.roja', { role: 'alert' }, texto));

  // ------------------------------------------------ ler e mostrar
  const recuerdo = () => 'columnas-' + tipo;
  /** Os títulos que a pessoa escolheu da última vez: o próximo arquivo do mesmo sistema já vem entendido. */
  const recordar = (r) => localStorage.setItem(recuerdo(), JSON.stringify(Object.fromEntries(Object.entries(r.columnas).map(([k, i]) => [k, r.titulos[i]]))));
  const mandar = (mas) => {
    const f = new FormData();
    f.append('archivo', archivo);
    f.append('datos', JSON.stringify({ tipo, bodega: estado.bodega.id, ...dicho, recuerda: JSON.parse(localStorage.getItem(recuerdo()) || '{}'),
      fecha: cajaFecha.hidden ? '' : fecha.value, papel: cajaPapel.hidden ? '' : papel.value, ...mas }));
    return f;
  };
  const pedir = (importar = false) => api('POST', 'importar', mandar({ importar }));
  async function leer() {
    if (!archivo) return;
    const mio = ++turno;
    abajo.replaceChildren(h('p.nota', null, t('Leyendo el archivo…')));
    try {
      const r = await pedir();
      if (mio === turno) pintar(r);
    } catch (e) {
      esperada(e);
      if (mio === turno) fallo(e.message);
    }
  }
  function pintar(r) {
    const partes = r.faltan.length ? [h('p.cinta.roja', null, t('Falta decir cuál columna es: {faltan}.', { faltan: r.faltan.join(', ') }))]
      : tipo === 'comparar' ? comparacion(r) : [...RESUMEN[tipo](r), problemas(r), grabar(IMPORTA[tipo](r.correctos), r.correctos)];
    abajo.replaceChildren(...[
      r.hojas.length > 1 && campo(t('Hoja'), elegir(r.hojas.map((x) => [x, x]), r.hoja, { onchange: (ev) => decir({ hoja: ev.target.value, columnas: null }) })),
      h('section', null, h('h2', null, t('Qué es cada columna')), h('div.papel.columnas', null, r.campos.map((c) => columna(r, c)))),
      ...partes].filter(Boolean));
  }
  function columna(r, c) {
    const s = elegir([['', t('no viene')], ...r.titulos.map((titulo, i) => [i, titulo || t('Columna {n}', { n: i + 1 })])], r.columnas[c.k], {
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
  const nota = (n, texto) => n > 0 && h('p.nota', null, texto);
  const detalles = (n, titulo, ...filas) => n > 0 && h('details.papel.problemas', { open: n <= 5 }, h('summary', null, titulo), filas);
  const problemas = (r) => detalles(r.total_problemas,
    tipo === 'comparar' ? varios(r.total_problemas, 'fila que no se entiende.', 'filas que no se entienden.')
      : varios(r.total_problemas, 'fila con problemas. No se importa.', 'filas con problemas. No se importan.'),
    r.problemas.map((p) => h('div.par', null, h('span', null, t('Fila {n}', { n: num(p.fila) })), h('span.rojo', null, p.texto))),
    r.total_problemas > r.problemas.length && h('p.nota', null, t('Se muestran las primeras {n}.', { n: num(r.problemas.length) })));
  const enlaces = (documentos) => documentos.slice(0, 20).map((d, i) => [i > 0 && ', ', h('a', { href: '#/documentos/' + d.id }, tituloDoc(d))]);
  const grabar = (texto, n) => h('button.principal.ancho', { disabled: !n, onclick: (ev) => intentar(ev.currentTarget, async () => {
    const r = await pedir(true);
    ciclo({ contactos: true });
    if (!r.hecho) { pintar(r); return; }
    recordar(r);
    listo(r);
  }) }, texto);
  const muestra = (r, dato) => r.muestra.length > 0 && seccion(t('Así quedan los primeros'), r.muestra.map((x) => par(x.nombre, dato(x))));
  const repetidas = (r, titulo, otras) => r.ya_importados > 0 && h('div.cinta', null,
    h('p', null, h('b', null, titulo), ' ', tn('Están en {documentos}. No se registran otra vez.', { documentos: enlaces(r.documentos_previos) })),
    !r.correctos && h('button', { onclick: () => decir({ otra: uuid(), confirmar: true }) }, otras));

  /** Não grava nada: diz o que não calza e o leva ao Excel. */
  function comparacion(r) {
    const { cuadran, distintos, solo_planilla: planilla, solo_app: app } = r.grupos;
    const fila = (x) => h(x.id ? 'a.fila' : 'div.fila', x.id && { href: '#/productos/' + x.id },
      h('span.crece', null, h('b', null, x.nombre || x.codigo), h('small', null, juntar(x.nombre && x.codigo,
        x.planilla !== null && t('planilla {n}', { n: num(x.planilla) }), x.app !== null && t('app {n}', { n: num(x.app) })))),
      h('b.cifra', { class: x.id && x.planilla !== null ? 'rojo' : '' }, conSigno(redondo((x.app || 0) - (x.planilla || 0)))));
    const grupo = (titulo, g, ayuda) => g.total > 0 && h('section', null, h('h2', null, `${titulo} · ${num(g.total)}`), h('p.nota', null, ayuda),
      h('div.lista', null, g.filas.map(fila)), g.total > g.filas.length && h('p.nota', null, t('Se muestran las primeras {n}.', { n: num(g.filas.length) })));
    recordar(r);
    return [
      seccion(t('Resultado en {nombre}', { nombre: estado.bodega.nombre }), par(t('Cuadran'), num(cuadran.total)), par(t('No cuadran'), num(distintos.total)),
        par(t('Solo en la planilla'), num(planilla.total)), par(t('Solo en la app'), num(app.total))),
      problemas(r),
      h('button.ancho', { onclick: (ev) => intentar(ev.currentTarget, () => bajar('importar', `${t('Comparación')} ${claveEn(0)}.xlsx`, mandar({ bajar: true }))) },
        icono('importar'), t('Bajar en Excel')),
      grupo(t('No cuadran'), distintos, t('Diferencia: lo que hay en la app menos lo que dice la planilla.')),
      grupo(t('Solo en la planilla'), planilla, t('La app no conoce estos códigos.')),
      grupo(t('Solo en la app'), app, t('Tienen stock aquí y la planilla no los trae.'))];
  }

  const RESUMEN = {
    productos: (r) => [
      muestra(r, (x) => juntar(x.precio !== null && t('precio {precio}', { precio: pesos(x.precio) }),
        x.costo !== null && t('costo {costo}', { costo: pesos(x.costo) }), x.stock !== null && t('hay {n}', { n: num(x.stock) }))),
      seccion(t('Revisión'),
        par(t('Productos nuevos'), num(r.nuevos)),
        r.actualizados > 0 && par(t('Ya existen: se actualizan'), num(r.actualizados)),
        par(t('Entran con stock en {nombre}', { nombre: estado.bodega.nombre }), num(r.con_stock)),
        nota(r.stock_ignorado, t('{cuantos} movimientos: su stock no se toca. Para corregirlo, haz un conteo.',
          { cuantos: varios(r.stock_ignorado, 'producto ya tiene', 'productos ya tienen') })),
        nota(r.costo_ignorado, t('{cuantos} su costo: sale de las compras que registraste.', { cuantos: varios(r.costo_ignorado, 'producto mantiene', 'productos mantienen') })))],
    contactos: (r) => [
      muestra(r, (x) => x.rut),
      seccion(t('Revisión'), par(t('Contactos nuevos'), num(r.nuevos)), r.actualizados > 0 && par(t('Ya existen: se actualizan'), num(r.actualizados)))],
    compras: (r) => [
      repetidas(r, varios(r.ya_importados, 'factura ya se registró.', 'facturas ya se registraron.'), t('Son otras compras, con los mismos números')),
      seccion(t('Revisión'), par(t('Compras por registrar'), num(r.compras)), par(t('Productos distintos'), num(r.productos)),
        par(t('Unidades que entran'), num(r.unidades)), par(t('Total sin IVA'), pesos(r.total)),
        r.proveedores_nuevos.length > 0 && par(t('Proveedores que se crean'), r.proveedores_nuevos.join(', ')))],
    ventas: (r) => [
      repetidas(r, t('Estas ventas ya se importaron.'), t('Son otras ventas, con los mismos números')),
      r.otras_del_dia.length > 0 && h('div.cinta', null, h('p', null,
        tn('Ya importaste ventas de este día: {documentos}. Si este archivo es el mismo corregido, deja solo las filas que faltaban.', { documentos: enlaces(r.otras_del_dia) }))),
      seccion(t('Revisión'), par(t('Ventas por importar'), num(r.correctos)), par(t('Productos distintos'), num(r.productos)),
        par(t('Unidades que salen'), num(r.unidades)), par(t('Total'), pesos(r.total))),
      detalles(r.negativos.length, t('{cuantos} bajo cero. Se importan igual y quedan por revisar.', { cuantos: varios(r.negativos.length, 'producto queda', 'productos quedan') }),
        r.negativos.map((x) => h('p', null, x))),
      r.contados > 0 && h('div.cinta', null, h('p', null,
        t('{cuantos} ese mismo día o después. Lo que se vendió antes del conteo ya no estaba cuando se contó: si va en este archivo, se descuenta dos veces.',
        { cuantos: varios(r.contados, 'producto se contó', 'productos se contaron') })))],
  };
  const IMPORTA = {
    productos: (n) => t('Importar {cuantos}', { cuantos: varios(n, 'producto', 'productos') }),
    contactos: (n) => t('Importar {cuantos}', { cuantos: varios(n, 'contacto', 'contactos') }),
    compras: (n) => t('Registrar {cuantos}', { cuantos: varios(n, 'fila de compra', 'filas de compra') }),
    ventas: (n) => t('Descontar {cuantos}', { cuantos: varios(n, 'venta', 'ventas') }),
  };
  /** [o que se fez, endereço onde se vê, nome do botão]. */
  const HECHO = {
    productos: (n) => [varios(n, 'producto importado', 'productos importados'), 'productos', t('Ver productos')],
    contactos: (n) => [varios(n, 'contacto importado', 'contactos importados'), 'mas/contactos', t('Ver contactos')],
    compras: (n) => [varios(n, 'fila registrada', 'filas registradas'), 'documentos', t('Ver documentos')],
    ventas: (n) => [varios(n, 'venta descontada', 'ventas descontadas'), 'documentos', t('Ver documentos')],
  };

  function listo(r) {
    const [hecho, ruta, ver] = HECHO[tipo](r.correctos);
    archivo = null;
    pegado.value = '';
    nombre.textContent = t('Elegir otro archivo');
    abajo.replaceChildren(...[
      h('div.hecho', { role: 'status' }, icono('bien'), h('span', null, h('b', null, hecho),
        r.total_problemas > 0 && h('small', null, t('{cuantos} fuera por tener problemas.', { cuantos: varios(r.total_problemas, 'fila quedó', 'filas quedaron') })),
        // Corrigir e mandar tudo de novo descontaria duas vezes as que já entraram.
        r.total_problemas > 0 && ['ventas', 'compras'].includes(tipo) && h('small', null, t('Para las que faltan, importa otro archivo solo con esas filas.')),
        r.documentos.length > 0 && h('small', null, enlaces(r.documentos)))),
      problemas(r),
      h('div.botones', null, h('a.boton', { href: '#/' + ruta }, ver))].filter(Boolean));
    scrollTo(0, 0);
  }

  esDe('productos');
  return h('div.importar', null, cabeza(t('Importar'), { volver: '#/mas', dibujo: 'importar', bajo: t('A la bodega {nombre}', { nombre: estado.bodega.nombre }) }),
    h('div.papel', null,
      h('fieldset', null, h('legend', null, t('¿Qué trae el archivo?')),
        trae('productos', t('Productos y stock inicial'), t('Crea los que faltan y actualiza los que ya existen.')),
        trae('contactos', t('Proveedores y clientes'), t('Reconoce por RUT o por nombre a los que ya existen.')),
        trae('compras', t('Compras recibidas'), t('Cada factura queda como una entrada, con su costo y su lote.')),
        trae('ventas', t('Ventas del día'), t('Lo que vendiste con tu otro sistema se descuenta aquí.')),
        trae('comparar', t('Solo comparar'), t('Dice qué cuadra con tu stock y qué no. No cambia nada.'))),
      cajaFecha, cajaPapel,
      input, h('label.boton.ancho', { htmlFor: 'archivo' }, icono('entrada'), nombre), pegado,
      h('p.nota', null, t('Excel (.xlsx), CSV o texto, hasta 5.000 filas.'), ' ', ejemplo)),
    abajo);
}
