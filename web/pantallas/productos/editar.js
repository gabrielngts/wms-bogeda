// Criar e editar um produto.
import { avisar, intentar, pregunta } from '../../base/avisos.js';
import { h, icono } from '../../base/elementos.js';
import { esAdmin, estado } from '../../base/estado.js';
import { MEDIDA } from '../../base/formato.js';
import { campo, elegir, numero, opcion } from '../../base/formularios.js';
import { t } from '../../base/idioma.js';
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
  const sku = texto(p?.sku, 40, { placeholder: p ? '' : t('se crea solo') });
  const categoria = texto(p?.categoria, 60, { list: 'categorias' });
  const unidad = elegir(Object.entries(MEDIDA).map(([k, [una]]) => [k, una[0].toUpperCase() + una.slice(1)]), p?.unidad || 'UN');
  const proveedor = await elegirContacto('proveedor', p?.proveedor?.id);
  const ubicacion = texto(aqui.ubicacion, 40, { placeholder: 'A-03' });
  const minimo = numero(aqui.minimo || null), maximo = numero(aqui.maximo || null);
  const vence = (estado.empresa.usa_lotes || p?.controla_lote)
    && h('input', { type: 'checkbox', checked: p?.controla_lote || false, onchange: () => { cajaHay.hidden = vence.checked; } });
  // Ao criar, já se diz quanto há: não é preciso ir depois à entrada.
  const hay = numero(null, { placeholder: '0' }), costo = numero(null, { costo: true, placeholder: '$' });
  const cajaHay = h('div.dos', { hidden: Boolean(p || vuelveA) }, campo(t('Hay en {nombre}', { nombre: estado.bodega.nombre }), hay), campo(t('Costo sin IVA'), costo));
  const codigos = listaDeCodigos(p?.codigos.length ? p.codigos : [{ codigo: q.get('codigo') || '', factor: 1 }], !p && esAdmin() ? precio : null);

  const leerlo = () => ({
    nombre: nombre.value, sku: sku.value, categoria: categoria.value, unidad: unidad.value, proveedor: Number(proveedor.value) || null,
    codigos: codigos.leer(), ubicacion: ubicacion.value, minimo: minimo.leer(), maximo: maximo.leer(),
    ...(esAdmin() && { precio: precio.leer() }), ...(vence && { controla_lote: vence.checked }),
  });
  const antes = p && leerlo();

  async function guardar() {
    if (!nombre.value.trim()) { nombre.focus(); throw new Falla(t('Falta el nombre.')); }
    for (const [n, mal] of [[precio, t('Revisa el precio.')], [minimo, t('Revisa el mínimo.')], [maximo, t('Revisa el máximo.')],
      [hay, t('Revisa cuántos hay.')], [costo, t('Revisa el costo.')]]) {
      if (Number.isNaN(n.leer())) { n.focus(); throw new Falla(mal); }
    }
    const datos = leerlo(), lista = datos.codigos;
    if (lista.some((c) => !(c.factor > 0))) throw new Falla(t('Revisa cuántas unidades trae cada código.'));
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
      avisar(p ? t('Cambios guardados.') : t('{nombre} creado.', { nombre: r.nombre }));
      await seguir(r.id);
    } catch (e) {
      if (p || e.codigo !== 'repetido') throw e;
      if (await pregunta(t('Ya existe'), e.message, t('Ver el que existe'), t('Cambiar el nombre'))) await seguir(e.datos.producto); else nombre.focus();
    }
  }

  const btn = h('button.principal.ancho', { type: 'submit' }, t('Guardar'));
  const mas = h('details', { open: Boolean(p) }, h('summary', null, t('Más datos')),
    h('div.rejilla', null,
      campo(t('SKU'), sku, t('Tu código interno.')),
      campo(t('Categoría'), categoria), h('datalist', { id: 'categorias' }, categorias.filas.map((c) => h('option', { value: c }))),
      campo(t('Se mide en'), unidad),
      campo(t('Proveedor habitual'), proveedor)),
    vence && opcion(vence, t('Tiene vencimiento'), t('Al entrar pide el lote o la fecha, y sale primero lo que vence antes.')),
    h('fieldset', null, h('legend', null, t('En la bodega {nombre}', { nombre: estado.bodega.nombre })),
      h('div.rejilla.tres', null, campo(t('Ubicación'), ubicacion), campo(t('Mínimo'), minimo, t('Avisa al llegar aquí.')),
        campo(t('Máximo'), maximo, t('Hasta dónde reponer.')))));

  return h('div', null,
    cabeza(p ? t('Editar producto') : t('Producto nuevo'), { volver: '#/' + (p ? 'productos/' + p.id : vuelveA || 'productos'), bajo: p?.nombre }),
    h('form.papel', { noValidate: true, onsubmit: (ev) => { ev.preventDefault(); intentar(btn, guardar, t('Guardando…')); } },
      campo(t('Nombre'), nombre),
      h('div.campo', null, h('span.etiqueta', null, t('Código de barra')), codigos,
        h('button.quieto', { onclick: () => codigos.agregar().focus() }, icono('mas1'), t('Agregar otro código')),
        h('small', null, t('Si la caja tiene su propio código, agrégalo y pon cuántas unidades trae.'))),
      esAdmin() && campo(t('Precio de venta, con IVA'), precio),
      cajaHay, mas, btn),
    p && h('button.quieto.ancho', { onclick: (ev) => activar(ev.currentTarget, p) }, p.activo ? t('Desactivar este producto') : t('Volver a activar este producto')));
}

/** Os códigos de um produto, cada um com quantas unidades traz. `despues`: onde vai o foco quando o leitor aperta Enter. */
function listaDeCodigos(codigos, despues) {
  const caja = h('div'), filas = new Map(); // nó -> como se lê
  caja.agregar = (codigo = '', factor = 1) => {
    const c = texto(codigo, 60, {
      'aria-label': t('Código de barra'), placeholder: t('Léelo o escríbelo'),
      // O leitor aperta Enter: aqui isso não pode enviar o formulário.
      onkeydown: (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); (codigo ? n : despues || n).focus(); } },
    });
    const n = numero(factor, { 'aria-label': t('Unidades que trae') });
    const fila = h('div.fila-codigo', { class: hayCamara() ? 'con-camara' : '' }, c,
      hayCamara() && h('button.quieto', { 'aria-label': t('Leer con la cámara'), onclick: () => escanear({ alLeer: (x) => { c.value = x; } }) }, icono('camara')),
      h('label', null, t('trae'), n),
      h('button.quieto', { 'aria-label': t('Quitar código'), onclick: () => { filas.delete(fila); fila.remove(); } }, icono('cerrar')));
    filas.set(fila, () => ({ codigo: c.value.trim(), factor: n.leer() ?? 1 }));
    caja.append(fila);
    return c;
  };
  caja.leer = () => [...filas.values()].map((f) => f()).filter((c) => c.codigo);
  codigos.forEach((c) => caja.agregar(c.codigo, c.factor));
  return caja;
}

async function activar(btn, p) {
  if (p.activo && !await pregunta(t('¿Desactivar {nombre}?', { nombre: p.nombre }),
    t('Deja de aparecer en las listas. Su historial se conserva y puedes volver a activarlo.'),
    t('Desactivar'))) return;
  intentar(btn, async () => {
    await api('PATCH', 'productos/' + p.id, { activo: !p.activo });
    avisar(p.activo ? t('Producto desactivado.') : t('Producto activado.'));
    ir('productos/' + p.id);
  });
}
