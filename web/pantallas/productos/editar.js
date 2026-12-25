// Criar e editar um produto.
import { avisar, intentar, pregunta } from '../../base/avisos.js';
import { h, icono } from '../../base/elementos.js';
import { esAdmin, estado } from '../../base/estado.js';
import { MEDIDA } from '../../base/formato.js';
import { campo, elegir, numero, opcion } from '../../base/formularios.js';
import { cabeza } from '../../base/partes.js';
import { api, Falla } from '../../base/servidor.js';
import { escanear, hayCamara } from '../../lector/camara.js';
import { ciclo } from '../../local/ciclo.js';
import { ir } from '../../marco/navegacion.js';
import { elegirContacto } from '../comun.js';

const texto = (valor, maxLength, props) => h('input', { value: valor || '', maxLength, autocomplete: 'off', ...props });

/** `volver`: veio de ler um código que não existia. Ao criar, volta para lá com o produto. */
export async function editarProducto({ arg, q }) {
  const [p, categorias] = await Promise.all([arg ? api('GET', 'productos/' + arg) : null, api('GET', 'categorias')]);
  const aqui = p?.stock.find((s) => s.bodega === estado.bodega.id) || {}, vuelveA = q.get('volver');

  const nombre = texto(p?.nombre, 160, { required: true, data: { foco: '' } });
  const precio = numero(p?.precio || null, { decimales: false, placeholder: '$' });
  const sku = texto(p?.sku, 40, { placeholder: p ? '' : 'se crea solo' });
  const categoria = texto(p?.categoria, 60, { list: 'categorias' });
  const unidad = elegir(Object.entries(MEDIDA).map(([k, [t]]) => [k, t[0].toUpperCase() + t.slice(1)]), p?.unidad || 'UN');
  const proveedor = await elegirContacto('proveedor', p?.proveedor?.id);
  const ubicacion = texto(aqui.ubicacion, 40, { placeholder: 'A-03' });
  const minimo = numero(aqui.minimo || null), maximo = numero(aqui.maximo || null);
  const vence = (estado.empresa.usa_lotes || p?.controla_lote)
    && h('input', { type: 'checkbox', checked: p?.controla_lote || false, onchange: () => { cajaHay.hidden = vence.checked; } });
  // Ao criar, já se diz quanto há: não é preciso ir depois à entrada.
  const hay = numero(null, { placeholder: '0' }), costo = numero(null, { costo: true, placeholder: '$' });
  const cajaHay = h('div.dos', { hidden: Boolean(p || vuelveA) }, campo(`Hay en ${estado.bodega.nombre}`, hay), campo('Costo sin IVA', costo));
  const codigos = listaDeCodigos(p?.codigos.length ? p.codigos : [{ codigo: q.get('codigo') || '', factor: 1 }], !p && esAdmin() ? precio : null);

  const leerlo = () => ({
    nombre: nombre.value, sku: sku.value, categoria: categoria.value, unidad: unidad.value, proveedor: Number(proveedor.value) || null,
    codigos: codigos.leer(), ubicacion: ubicacion.value, minimo: minimo.leer(), maximo: maximo.leer(),
    ...(esAdmin() && { precio: precio.leer() }), ...(vence && { controla_lote: vence.checked }),
  });
  const antes = p && leerlo();

  async function guardar() {
    if (!nombre.value.trim()) { nombre.focus(); throw new Falla('Falta el nombre.'); }
    for (const [n, t] of [[precio, 'el precio'], [minimo, 'el mínimo'], [maximo, 'el máximo'], [hay, 'cuántos hay'], [costo, 'el costo']]) {
      if (Number.isNaN(n.leer())) { n.focus(); throw new Falla(`Revisa ${t}.`); }
    }
    const datos = leerlo(), lista = datos.codigos;
    if (lista.some((c) => !(c.factor > 0))) throw new Falla('Revisa cuántas unidades trae cada código.');
    // Só vai o que mudou: não desfaz o que outra pessoa mudou enquanto esta tela estava aberta.
    for (const k of Object.keys(antes || {})) if (JSON.stringify(datos[k]) === JSON.stringify(antes[k])) delete datos[k];
    if (!cajaHay.hidden && hay.leer()) Object.assign(datos, { stock: hay.leer(), costo: costo.leer() });
    // replace: «volver» não pode cair de novo no formulário.
    const seguir = async (id) => {
      await ciclo();
      location.replace('#/' + (vuelveA ? `${vuelveA}?agregar=${id}&factor=${lista.find((c) => c.codigo === q.get('codigo'))?.factor || 1}` : 'productos/' + id));
    };
    try {
      const r = await api(p ? 'PATCH' : 'POST', 'productos' + (p ? '/' + p.id : ''), { ...datos, bodega: estado.bodega.id });
      avisar(p ? 'Cambios guardados.' : `${r.nombre} creado.`);
      await seguir(r.id);
    } catch (e) {
      if (p || e.codigo !== 'repetido') throw e;
      if (await pregunta('Ya existe', e.message, 'Ver el que existe', 'Cambiar el nombre')) await seguir(e.datos.producto); else nombre.focus();
    }
  }

  const btn = h('button.principal.ancho', { type: 'submit' }, 'Guardar');
  const mas = h('details', { open: Boolean(p) }, h('summary', null, 'Más datos'),
    h('div.rejilla', null,
      campo('SKU', sku, 'Tu código interno.'),
      campo('Categoría', categoria), h('datalist', { id: 'categorias' }, categorias.filas.map((c) => h('option', { value: c }))),
      campo('Se mide en', unidad),
      campo('Proveedor habitual', proveedor)),
    vence && opcion(vence, 'Tiene vencimiento', 'Al entrar pide el lote o la fecha, y sale primero lo que vence antes.'),
    h('fieldset', null, h('legend', null, `En la bodega ${estado.bodega.nombre}`),
      h('div.rejilla.tres', null, campo('Ubicación', ubicacion), campo('Mínimo', minimo, 'Avisa al llegar aquí.'), campo('Máximo', maximo, 'Hasta dónde reponer.'))));

  return h('div', null,
    cabeza(p ? 'Editar producto' : 'Producto nuevo', { volver: '#/' + (p ? 'productos/' + p.id : vuelveA || 'productos'), bajo: p?.nombre }),
    h('form.papel', { noValidate: true, onsubmit: (ev) => { ev.preventDefault(); intentar(btn, guardar, 'Guardando…'); } },
      campo('Nombre', nombre),
      h('div.campo', null, h('span.etiqueta', null, 'Código de barra'), codigos,
        h('button.quieto', { onclick: () => codigos.agregar().focus() }, icono('mas1'), 'Agregar otro código'),
        h('small', null, 'Si la caja tiene su propio código, agrégalo y pon cuántas unidades trae.')),
      esAdmin() && campo('Precio de venta, con IVA', precio),
      cajaHay, mas, btn),
    p && h('button.quieto.ancho', { onclick: (ev) => activar(ev.currentTarget, p) }, p.activo ? 'Desactivar este producto' : 'Volver a activar este producto'));
}

/** Os códigos de um produto, cada um com quantas unidades traz. `despues`: onde vai o foco quando o leitor aperta Enter. */
function listaDeCodigos(codigos, despues) {
  const caja = h('div'), filas = new Map(); // nó -> como se lê
  caja.agregar = (codigo = '', factor = 1) => {
    const c = texto(codigo, 60, {
      'aria-label': 'Código de barra', placeholder: 'Léelo o escríbelo',
      // O leitor aperta Enter: aqui isso não pode enviar o formulário.
      onkeydown: (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); (codigo ? n : despues || n).focus(); } },
    });
    const n = numero(factor, { 'aria-label': 'Unidades que trae' });
    const fila = h('div.fila-codigo', { class: hayCamara() ? 'con-camara' : '' }, c,
      hayCamara() && h('button.quieto', { 'aria-label': 'Leer con la cámara', onclick: () => escanear({ alLeer: (x) => { c.value = x; } }) }, icono('camara')),
      h('label', null, 'trae', n),
      h('button.quieto', { 'aria-label': 'Quitar código', onclick: () => { filas.delete(fila); fila.remove(); } }, icono('cerrar')));
    filas.set(fila, () => ({ codigo: c.value.trim(), factor: n.leer() ?? 1 }));
    caja.append(fila);
    return c;
  };
  caja.leer = () => [...filas.values()].map((f) => f()).filter((c) => c.codigo);
  codigos.forEach((c) => caja.agregar(c.codigo, c.factor));
  return caja;
}

async function activar(btn, p) {
  if (p.activo && !await pregunta(`¿Desactivar ${p.nombre}?`, 'Deja de aparecer en las listas. Su historial se conserva y puedes volver a activarlo.', 'Desactivar')) return;
  intentar(btn, async () => {
    await api('PATCH', 'productos/' + p.id, { activo: !p.activo });
    avisar(p.activo ? 'Producto desactivado.' : 'Producto activado.');
    ir('productos/' + p.id);
  });
}
