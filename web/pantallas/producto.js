// Ficha, formulário e histórico de um produto.
import {
  api, avisar, cabeza, campo, conSigno, cuando, dia, elegir, esAdmin, estado, Falla, h, hora, icono,
  intentar, letrero, listaLarga, MEDIDA, MOTIVO, mueve, num, numero, nombreLote, hoy, pesos, pregunta, red, tituloDoc, traslada, vacio, varios,
} from '../piezas.js';
import { ciclo, conRespaldo, fichaDeAqui, local } from '../local.js';
import { escanear, hayCamara } from '../camara.js';
import { ir } from '../app.js';
import { elegirContacto } from './mas.js';

export async function producto({ arg }) {
  const p = await conRespaldo(() => api('GET', 'productos/' + arg), () => fichaDeAqui(arg));
  const aqui = p.stock.find((s) => s.bodega === estado.bodega.id);
  const otras = p.stock.filter((s) => s !== aqui && (s.tipo === 'NORMAL' || s.fisico > 0));
  const dato = (t, v, malo) => h('div', null, h('dt', null, t), h('dd', { class: malo ? 'rojo' : '' }, v));
  const u = MEDIDA[p.unidad][1];

  return h('div.ficha', null,
    cabeza(p.nombre, {
      volver: '#/productos', bajo: [p.sku, p.categoria].filter(Boolean).join(' · '),
      acciones: mueve() && h('a.boton', { href: `#/productos/${p.id}/editar` }, 'Editar'),
    }),
    red.sinSenal && h('p.nota.guardado', { data: { guardado: '' } }, `Sin señal. Stock de ${cuando(local.hora)}.`),
    !p.activo && h('p.cinta', null, 'Producto desactivado. No aparece en entradas ni salidas.'),
    h('div.placa', null,
      h('div', null,
        h('span', null, `Disponible en ${aqui.nombre}`),
        h('strong', { class: aqui.disponible <= 0 ? 'sin' : '' }, num(aqui.disponible)),
        h('span', null, p.unidad === 'UN' ? '' : u)),
      letrero(aqui.ubicacion)),
    (aqui.reservado > 0 || aqui.por_llegar > 0 || aqui.vencido > 0) && h('div.papel.cuentas', null, [
      ['En bodega', aqui.fisico], aqui.reservado > 0 && ['Reservado en pedidos', aqui.reservado],
      aqui.vencido > 0 && ['Vencido', aqui.vencido, 'rojo'], aqui.por_llegar > 0 && ['Por llegar', aqui.por_llegar],
    ].filter(Boolean).map(([t, n, clase]) => h('div.par', { class: clase || '' }, h('span', null, t), h('b.cifra', null, num(n))))),
    (aqui.minimo > 0 || aqui.maximo > 0) && nivel(aqui),
    mueve() && p.activo && h('div.dos', null,
      h('a.boton.entra', { href: '#/entrada?agregar=' + p.id }, icono('entrada'), 'Entrada'),
      h('a.boton.sale', { href: '#/salida?agregar=' + p.id }, icono('salida'), 'Salida'),
      traslada() && h('a.boton', { href: '#/traslado?agregar=' + p.id }, icono('traslado'), 'Trasladar'),
      estado.empresa.puede_ajustar && h('a.boton', { href: `#/productos/${p.id}/ajustar` }, 'Ajustar')),
    h('dl.datos', null,
      p.precio > 0 && dato('Precio con IVA', pesos(p.precio)),
      esAdmin() && dato('Costo promedio', p.costo ? pesos(p.costo) : 'sin costo'),
      p.margen !== null && p.margen !== undefined && dato('Margen', `${num(p.margen)}%`, p.margen < 0),
      p.dias !== null && dato('Al ritmo actual', p.dias < 1 ? 'dura menos de 1 día' : `dura ${varios(p.dias, 'día', 'días')}`, p.dias < 3),
      esAdmin() && p.valor > 0 && dato('Vale en total', pesos(p.valor)),
      p.proveedor && mueve() && dato('Proveedor', p.proveedor.nombre)),
    otras.length > 0 && h('section', null,
      h('h2', null, 'Dónde está'),
      h('div.lista', null, [aqui, ...otras].map((s) => h('div.fila', null,
        h('span.crece', null, h('b', null, s.nombre), ' ', letrero(s.ubicacion),
          h('small', null, [
            s.reservado > 0 && `${num(s.reservado)} en pedidos`, s.por_llegar > 0 && `${num(s.por_llegar)} por llegar`,
            s.vencido > 0 && `${num(s.vencido)} ${s.vencido === 1 ? 'vencida' : 'vencidas'}`, s.tipo === 'DANADOS' && 'no se vende',
          ].filter(Boolean).join(' · '))),
        h('span.cifra', { class: s.fisico < 0 ? 'rojo' : '' }, num(s.fisico)))))),
    p.lotes.length > 0 && h('section', null, h('h2', null, 'Lotes'), h('div.lista', null, p.lotes.map((x) => {
      const vencido = x.vencimiento && x.vencimiento < hoy(), pronto = x.vencimiento && x.vencimiento <= hoy(estado.empresa.dias_aviso), t = nombreLote(x);
      return h('div.fila', { class: vencido ? 'alerta' : pronto ? 'medio' : 'leve' }, h('span.punto'),
        h('span.crece', null, h('b', { class: vencido ? 'rojo' : '' }, t[0].toUpperCase() + t.slice(1)), h('small', null, p.stock.find((s) => s.bodega === x.bodega)?.nombre)),
        h('span.cifra', { class: x.cantidad < 0 ? 'rojo' : '' }, num(x.cantidad)));
    }))),
    h('section', null, h('div.lista', null,
      h('a.fila', { href: `#/productos/${p.id}/historial` }, h('span.crece', null, 'Historial de movimientos'), icono('sigue')),
      h('div.fila.arriba', null, h('span.crece', null, 'Códigos de barra'),
        h('span.codigos', null, p.codigos.length
          ? p.codigos.map((c) => h('span', null, c.codigo, c.factor !== 1 && h('small', null, ` trae ${num(c.factor)}`)))
          : h('small', null, 'ninguno'))))));
}

/** Barra de 0 ao máximo, com o risco do mínimo. */
function nivel(s) {
  const tope = Math.max(s.maximo, s.minimo * 2, s.disponible, 1);
  const barra = h('i'), raya = h('b');
  barra.style.width = `${Math.max(0, Math.min(100, (s.disponible / tope) * 100))}%`;
  raya.style.left = `${(s.minimo / tope) * 100}%`;
  const bajo = s.minimo > 0 && s.disponible + s.por_llegar <= s.minimo;
  const falta = s.maximo > 0 ? s.maximo - s.disponible - s.por_llegar : 0;
  return h('div.nivel', { class: bajo ? 'bajo' : '' },
    h('div.barra', { 'aria-hidden': 'true' }, barra, s.minimo > 0 && raya),
    h('p', null, [s.minimo > 0 && `Mínimo ${num(s.minimo)}`, s.maximo > 0 && `Máximo ${num(s.maximo)}`].filter(Boolean).join(' · '),
      bajo && h('b', null, falta > 0 ? ` · Faltan ${num(falta)} para llenar` : ' · Hay que reponer')));
}

// ------------------------------------------------------------ histórico

export async function historial({ arg }) {
  const p = await api('GET', 'productos/' + arg);
  let ultimoDia = '';
  const lista = await listaLarga(
    (pagina) => api('GET', `productos/${arg}/historial?pagina=${pagina}`),
    (m) => {
      const d = dia(m.fecha), n = [];
      if (d !== ultimoDia) n.push(h('h3', null, ultimoDia = d));
      const dentro = [
        h('span.crece', null,
          h('b', null, m.contacto || MOTIVO[m.motivo]),
          h('small', null, [hora(m.fecha), m.quien, m.bodega, m.lote && `lote ${m.lote}`, tituloDoc(m)].filter(Boolean).join(' · ')),
          m.estado === 'ANULADO' && h('span.marca-gris', null, 'anulado')),
        h('span.derecha', null,
          h('b.cifra', { class: m.cantidad > 0 ? 'verde' : '' }, conSigno(m.cantidad)),
          h('small', null, 'quedan ', num(m.saldo_despues))),
      ];
      n.push(mueve() ? h('a.fila', { href: '#/documentos/' + m.documento }, dentro) : h('div.fila', null, dentro));
      return n;
    },
    () => vacio('Sin movimientos', 'Este producto todavía no entró ni salió.'));
  return h('div', null, cabeza('Historial', { volver: '#/productos/' + arg, bajo: p.nombre }), lista);
}

// ------------------------------------------------------------ criar e editar

export async function editarProducto({ arg, q }) {
  const [p, categorias] = await Promise.all([arg ? api('GET', 'productos/' + arg) : null, api('GET', 'categorias')]);
  const aqui = p?.stock.find((s) => s.bodega === estado.bodega.id) || {};
  const vuelveA = q.get('volver');
  const salida = p ? 'productos/' + p.id : vuelveA || 'productos';

  const nombre = h('input', { value: p?.nombre || '', required: true, maxLength: 160, autocomplete: 'off', data: { foco: '' } });
  const precio = numero(p?.precio || null, { decimales: false, placeholder: '$' });
  const sku = h('input', { value: p?.sku || '', maxLength: 40, autocomplete: 'off', placeholder: p ? '' : 'se crea solo' });
  const categoria = h('input', { value: p?.categoria || '', maxLength: 60, autocomplete: 'off', list: 'categorias' });
  const unidad = elegir(Object.entries(MEDIDA).map(([k, [t]]) => [k, t[0].toUpperCase() + t.slice(1)]), p?.unidad || 'UN');
  const proveedor = await elegirContacto('proveedor', p?.proveedor?.id);
  const ubicacion = h('input', { value: aqui.ubicacion || '', maxLength: 40, autocomplete: 'off', placeholder: 'A-03' });
  const minimo = numero(aqui.minimo || null), maximo = numero(aqui.maximo || null);

  const conLote = h('input', { type: 'checkbox', checked: Boolean(p?.controla_lote) });

  const codigos = h('div.codigos-form');
  function filaCodigo(codigo = '', factor = 1) {
    const c = h('input', {
      value: codigo, maxLength: 60, autocomplete: 'off', 'aria-label': 'Código de barra', placeholder: 'Léelo o escríbelo',
      // O leitor aperta Enter: aqui isso não pode enviar o formulário.
      onkeydown: (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); (codigo || p ? n : precio).focus(); } },
    });
    const n = numero(factor, { 'aria-label': 'Unidades que trae' });
    const fila = h('div.fila-codigo', { class: hayCamara() ? 'con-camara' : '' }, c,
      hayCamara() && h('button.quieto', { type: 'button', 'aria-label': 'Leer con la cámara', onclick: () => escanear({ alLeer: (x) => { c.value = x; } }) }, icono('camara')),
      h('label', null, 'trae', n),
      h('button.quieto', { type: 'button', 'aria-label': 'Quitar código', onclick: () => fila.remove() }, icono('cerrar')));
    fila.leer = () => ({ codigo: c.value.trim(), factor: n.leer() ?? 1 });
    codigos.append(fila);
    return c;
  }
  (p?.codigos.length ? p.codigos : [{ codigo: q.get('codigo') || '', factor: 1 }]).forEach((c) => filaCodigo(c.codigo, c.factor));

  const btn = h('button.principal.ancho', { type: 'submit' }, 'Guardar');
  const mas = h('details', { open: Boolean(p) }, h('summary', null, 'Más datos'),
    h('div.rejilla', null,
      campo('SKU', sku, 'Tu código interno.'),
      campo('Categoría', categoria), h('datalist', { id: 'categorias' }, categorias.filas.map((c) => h('option', { value: c }))),
      campo('Se mide en', unidad),
      campo('Proveedor habitual', proveedor)),
    h('fieldset', null, h('legend', null, `En la bodega ${estado.bodega.nombre}`),
      h('div.rejilla.tres', null, campo('Ubicación', ubicacion), campo('Mínimo', minimo, 'Avisa al llegar aquí.'), campo('Máximo', maximo, 'Hasta dónde reponer.'))));

  const f = h('form.papel', {
    noValidate: true,
    onsubmit: (ev) => {
      ev.preventDefault();
      intentar(btn, async () => {
        if (!nombre.value.trim()) { nombre.focus(); throw new Falla('Falta el nombre.'); }
        for (const [n, t] of [[precio, 'el precio'], [minimo, 'el mínimo'], [maximo, 'el máximo']]) {
          if (Number.isNaN(n.leer())) { n.focus(); throw new Falla(`Revisa ${t}.`); }
        }
        const lista = [...codigos.children].map((x) => x.leer()).filter((c) => c.codigo);
        if (lista.some((c) => !(c.factor > 0))) throw new Falla('Revisa cuántas unidades trae cada código.');
        const datos = {
          nombre: nombre.value, sku: sku.value, categoria: categoria.value, unidad: unidad.value,
          proveedor: Number(proveedor.value) || null, codigos: lista,
          ubicacion: ubicacion.value, minimo: minimo.leer(), maximo: maximo.leer(), bodega: estado.bodega.id,
        };
        if (conLote.isConnected) datos.controla_lote = conLote.checked;
        if (esAdmin()) datos.precio = precio.leer();
        const r = await api(p ? 'PATCH' : 'POST', 'productos' + (p ? '/' + p.id : ''), datos);
        await ciclo();
        avisar(p ? 'Cambios guardados.' : `${r.nombre} creado.`);
        // replace: «volver» não pode cair de novo no formulário.
        location.replace('#/' + (vuelveA ? `${vuelveA}?agregar=${r.id}&factor=${lista.find((c) => c.codigo === q.get('codigo'))?.factor || 1}` : 'productos/' + r.id));
      });
    },
  },
  campo('Nombre', nombre),
  h('div.campo', null, h('span.etiqueta', null, 'Código de barra'), codigos,
    h('button.quieto', { type: 'button', onclick: () => filaCodigo().focus() }, icono('mas1'), 'Agregar otro código'),
    h('small', null, 'Si la caja tiene su propio código, agrégalo y pon cuántas unidades trae.')),
  esAdmin() && campo('Precio de venta, con IVA', precio),
  (estado.empresa.usa_lotes || p?.controla_lote) && h('label.opcion', null, conLote, h('span', null, 'Tiene vencimiento',
    h('small', null, 'Al entrar se anota cuándo vence, y sale primero lo que vence primero.'))),
  mas, btn);

  return h('div', null,
    cabeza(p ? 'Editar producto' : 'Producto nuevo', { volver: '#/' + salida, bajo: p?.nombre }), f,
    p && h('button.quieto.ancho', { type: 'button', onclick: (ev) => activar(ev.currentTarget, p) },
      p.activo ? 'Desactivar este producto' : 'Volver a activar este producto'));
}

async function activar(btn, p) {
  if (p.activo && !await pregunta(`¿Desactivar ${p.nombre}?`, 'Deja de aparecer en las listas. Su historial se conserva y puedes volver a activarlo.', 'Desactivar')) return;
  intentar(btn, async () => {
    await api('PATCH', 'productos/' + p.id, { activo: !p.activo });
    avisar(p.activo ? 'Producto desactivado.' : 'Producto activado.');
    ir('productos/' + p.id);
  });
}
