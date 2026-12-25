// Do que falta repor à compra: uma lista por bodega e fornecedor, para escrevê-la em Entrada ou mandá-la por mensagem.
import { avisar, dialogo } from '../../base/avisos.js';
import { h, icono } from '../../base/elementos.js';
import { estado, mueve } from '../../base/estado.js';
import { juntar, varios } from '../../base/formato.js';
import { t } from '../../base/idioma.js';
import { local } from '../../local/almacen.js';
import { lineaDe, recuperar } from '../../local/borrador.js';
import { deAqui } from '../../local/catalogo.js';
import { enBodegaDe } from '../../marco/moldura.js';
import { ir } from '../../marco/navegacion.js';
import { porWhatsApp, TERMINA } from '../comun.js';

const lugares = (r) => Object.fromEntries(r.columnas.map((c, i) => [c.k, i]));
const unaSola = () => estado.bodegas.length === 1;

/** Só o relatório que diz quanto pedir, de que produto e para que bodega. */
export function sePide(r) {
  const en = lugares(r);
  return mueve() && 'producto' in en && 'pedir' in en && ('bodega' in en || unaSola());
}

/** [{ bodega, proveedor, lineas: [[produto, quantas]] }]. O que não tem fornecedor vai no fim. */
function porProveedor(r) {
  const en = lugares(r), grupos = new Map();
  for (const f of r.filas) {
    const id = f[en.producto][1], p = local.productos.get(id), n = f[en.pedir];
    const bodega = unaSola() ? estado.bodega : estado.bodegas.find((b) => b.nombre === f[en.bodega]);
    if (!p || !bodega || !(n > 0)) continue;
    const proveedor = local.contactos.find((c) => c.id === p.proveedor), clave = `${bodega.id}-${proveedor?.id}`;
    if (!grupos.has(clave)) grupos.set(clave, { bodega, proveedor, lineas: [] });
    grupos.get(clave).lineas.push([id, p.unidad === 'UN' ? Math.ceil(n) : n]);
  }
  return [...grupos.values()].sort((a, b) => !a.proveedor - !b.proveedor || (a.proveedor?.nombre || '').localeCompare(b.proveedor?.nombre || '', 'es'));
}

/** A compra fica escrita em Entrada: ali se corrige antes de deixá-la por chegar. */
function escribir({ bodega, proveedor, lineas }) {
  const borrador = { motivo: 'COMPRA', contacto: proveedor?.id || '', se_pide: true, lineas: lineas.map(([id, n]) => lineaDe(deAqui(id, bodega.id), n)) };
  if (!recuperar('entrada', borrador)) { avisar(TERMINA.entrada, true); return; }
  if (estado.bodega.id !== bodega.id) enBodegaDe(bodega.id);
  ir('entrada');
}

export function pedirLo(r) {
  const grupos = porProveedor(r);
  if (!grupos.length) { avisar(t('No hay nada que pedir.')); return; }
  dialogo(t('Pedir'), (cerrar) => h('div.pedidos', null, grupos.map((g) => h('section', null,
    h('b', null, g.proveedor?.nombre || t('Sin proveedor')),
    h('small', null, juntar(!unaSola() && g.bodega.nombre, varios(g.lineas.length, 'producto', 'productos'))),
    h('div.botones', null,
      estado.empresa.usa_pedidos && h('button', { onclick: () => { cerrar(); escribir(g); } }, icono('entrada'), t('Crear compra')),
      porWhatsApp(g.proveedor?.id, g.lineas))))));
}
