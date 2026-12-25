// As regras de fechar um pendente: preparar o pedido de um cliente ou receber uma compra. Aqui não há tela.
import { medida, redondo } from '../../base/formato.js';
import { t } from '../../base/idioma.js';
import { borrarBorrador, guardarBorrador, leerBorrador } from '../../local/borrador.js';
import { deAqui } from '../../local/catalogo.js';
import { sinDecirLote } from './comun.js';

export const cualBorrador = (documento) => 'doc' + documento;

export class Preparacion {
  constructor(d) {
    this.d = d;
    this.entra = d.tipo === 'ENTRADA';
    this.b = leerBorrador(cualBorrador(d.id)) || { externo: d.externo, lineas: this.#deDocumento() };
  }
  #deDocumento() {
    const lineas = this.d.lineas.map((x) => ({
      id: x.producto, nombre: x.nombre, sku: x.sku, unidad: x.unidad, controla_lote: x.controla_lote, pedida: x.pedida,
      ubicacion: deAqui(x.producto, this.d.bodega_id)?.ubicacion || '', hecha: this.entra ? null : 0, danada: null, lote: '', vencimiento: '',
    }));
    // Pela localização: quem prepara anda uma vez só pela bodega. Sem localização, no fim.
    if (!this.entra) lineas.sort((x, y) => (!x.ubicacion - !y.ubicacion) || x.ubicacion.localeCompare(y.ubicacion, 'es', { numeric: true }));
    return lineas;
  }
  get lineas() { return this.b.lineas; }
  guardar() { guardarBorrador(cualBorrador(this.d.id), this.b); }
  olvidar() { borrarBorrador(cualBorrador(this.d.id)); }

  /** Põe uma linha depois de `junto`, ou no começo. */
  abrir(x, junto) {
    this.lineas.splice(junto ? this.lineas.indexOf(junto) + 1 : 0, 0, x);
    this.guardar();
    return x;
  }
  quitar(x) {
    this.b.lineas = this.lineas.filter((y) => y !== x);
    this.guardar();
  }
  /** Soma por produto: ao receber, um produto pode vir em vários lotes. */
  hecha(id) { return redondo(this.lineas.reduce((s, x) => s + (x.id === id ? x.hecha || 0 : 0), 0)); }
  falta(x) { return redondo(x.pedida - this.hecha(x.id)); }
  faltan() { return this.lineas.filter((x) => x.pedida > 0).map((x) => ({ x, n: this.falta(x) })).filter((f) => f.n > 0); }
  total(clave) { return redondo(this.lineas.reduce((s, x) => s + (x[clave] || 0), 0)); }

  /** O que se pode ver errado antes de mandar: { texto, x: a linha, i: qual dos seus campos }. */
  problema() {
    for (const x of this.lineas) {
      if (Number.isNaN(x.hecha) || Number.isNaN(x.danada)) return { texto: t('Revisa los números de {nombre}.', { nombre: x.nombre }), x, i: 0 };
      if (!this.entra && x.hecha > x.pedida) return { texto: t('El pedido es de {pedida} de {nombre}.', { pedida: medida(x.pedida, x.unidad), nombre: x.nombre }), x, i: 0 };
      if ((x.danada || 0) > (x.hecha || 0)) return { texto: t('{nombre}: hay más dañadas que las que llegaron.', { nombre: x.nombre }), x, i: 1 };
      if (this.entra && x.hecha > 0 && sinDecirLote(x)) return { texto: t('Falta el lote o el vencimiento de {nombre}.', { nombre: x.nombre }), x, i: 2 };
    }
    return this.total('hecha') ? null : { texto: this.entra ? t('Escribe cuánto llegó.') : t('Todavía no hay nada preparado.') };
  }
  datos(extra) {
    return {
      ...extra, externo: this.b.externo,
      lineas: this.lineas.filter((x) => x.hecha > 0).map((x) => ({
        producto: x.id, hecha: x.hecha, ...(this.entra && { danada: x.danada || 0, lote: x.lote, vencimiento: x.vencimiento || null }),
      })),
    };
  }
  /** A mesma lista para a tela de entrada ou saída: um pedido não se edita, faz-se de novo. */
  comoMovimiento() {
    const { d } = this;
    return {
      motivo: d.motivo, contacto: d.contacto_id || '', externo: d.externo, nota: d.nota, entrega: d.entrega || '', se_pide: true,
      lineas: d.lineas.map((x) => {
        const p = deAqui(x.producto, d.bodega_id);
        return {
          id: x.producto, nombre: x.nombre, sku: x.sku, unidad: x.unidad, controla_lote: x.controla_lote, cantidad: x.pedida,
          costo: x.costo ?? null, precio: x.precio, actual: p?.costo, disponible: p?.disponible ?? 0, ubicacion: p?.ubicacion ?? '',
        };
      }),
    };
  }
}
