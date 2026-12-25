// As regras da entrada, saída ou traslado que se está escrevendo. Aqui não há tela: só o rascunho e o que ele permite.
import { esAdmin, estado, todasLasBodegas } from '../../base/estado.js';
import { redondo } from '../../base/formato.js';
import { t } from '../../base/idioma.js';
import { hoy } from '../../local/almacen.js';
import { borrarBorrador, guardarBorrador, leerBorrador, nuevo } from '../../local/borrador.js';
import { deAqui } from '../../local/catalogo.js';
import { sinDecirLote } from './comun.js';

/**
 * O que muda com cada motivo: com quem é (`rol`), como se chama o papel dele (`externo`) e o que se anota (`nota`).
 * `mala`: pode levar o vencido, e sai também de Dañados. `deja`: o que fica pendente, se a empresa usa pedidos.
 */
const MOTIVOS = {
  COMPRA: { tipo: 'entrada', rol: 'proveedor', externo: t('Factura N°'), deja: { boton: t('Dejar por llegar'), titulo: t('Compra por llegar'), fecha: t('¿Cuándo llega?') } },
  SALDO_INICIAL: { tipo: 'entrada' },
  VENTA: { tipo: 'salida', rol: 'cliente', externo: t('Boleta o factura N°'),
    deja: { boton: t('Guardar como pedido'), titulo: t('Guardar pedido'), fecha: t('¿Para cuándo es?') } },
  CONSUMO: { tipo: 'salida', nota: t('¿Para quién o qué?') },
  MERMA: { tipo: 'salida', nota: t('¿Qué pasó?'), mala: true },
  DEV_PROVEEDOR: { tipo: 'salida', rol: 'proveedor', externo: t('Guía o nota N°'), mala: true },
  TRASLADO: { tipo: 'traslado', nota: t('Nota o guía N°') },
};
export const motivosDe = (tipo) => Object.keys(MOTIVOS).filter((m) => MOTIVOS[m].tipo === tipo);

export class Movimiento {
  constructor(tipo) {
    this.tipo = tipo;
    this.entra = tipo === 'entrada';
    this.traslado = tipo === 'traslado';
    this.b = leerBorrador(tipo) || nuevo(motivosDe(tipo)[0]);
  }
  get lineas() { return this.b.lineas; }
  get esVenta() { return this.b.motivo === 'VENTA'; }
  get reglas() { return MOTIVOS[this.b.motivo]; }
  get deja() { return estado.empresa.usa_pedidos && this.reglas.deja; }

  guardar() {
    if (this.lineas.length) guardarBorrador(this.tipo, this.b); else borrarBorrador(this.tipo);
  }
  /** Terminou este: o próximo começa com o mesmo motivo e as mesmas bodegas. */
  vaciar() {
    this.b = { ...nuevo(this.b.motivo), de: this.b.de, a: this.b.a };
    borrarBorrador(this.tipo);
  }

  // ---------------------------------------------- de onde sai

  /** O quebrado e o vencido saem também de Dañados. O resto sai sempre da bodega escolhida em cima. */
  get deDanados() { return Boolean(this.reglas.mala && estado.danados); }
  get origen() { return ((this.traslado || this.deDanados) && Number(this.b.de)) || estado.bodega.id; }
  get destino() { return Number(this.b.a); }
  get llevaVencido() { return this.reglas.mala || (this.traslado && this.destino === estado.danados?.id); }
  nombreDe(id) { return todasLasBodegas().find((x) => x.id === id)?.nombre || ''; }

  /** O produto com o que há na origem. Ao dar de baixa, o vencido também conta. */
  producto(id) {
    const p = deAqui(id, this.origen);
    return p && { ...p, disponible: this.llevaVencido ? p.fisico : p.disponible };
  }
  /** Mudou de onde sai, ou outra pessoa mexeu no estoque. */
  refrescar() {
    for (const x of this.lineas) x.disponible = this.producto(x.id)?.disponible ?? x.disponible;
  }
  faltan() { return this.lineas.map((x) => ({ x, hay: this.producto(x.id)?.disponible ?? 0 })).filter(({ x, hay }) => x.cantidad > hay); }
  /** O que sai primeiro: o que vence antes. Devolve os lotes que há e quanto se tira de cada um. */
  lotes(x) {
    const hay = (this.producto(x.id)?.lotes || []).filter(([, vence, n]) => n > 0 && (this.llevaVencido || !vence || vence >= hoy()));
    if (x.lote && !hay.some(([lote]) => lote === x.lote)) x.lote = '';
    let resta = x.cantidad || 0;
    const van = hay.filter(([lote]) => !x.lote || lote === x.lote).map(([lote, vence, n]) => {
      const toma = Math.min(n, resta);
      resta = redondo(resta - toma);
      return [lote, vence, toma];
    }).filter(([, , n]) => n > 0);
    return { hay, van };
  }

  // ---------------------------------------------- linhas

  /** Soma na linha que já existe (com dois lotes, na última que se abriu) ou abre uma. */
  sumar(p, factor) {
    const { nombre, sku, unidad, ubicacion, controla_lote, disponible, costo, precio } = { ...p, ...this.producto(p.id) };
    let x = this.lineas.find((l) => l.id === p.id);
    if (x) Object.assign(x, { cantidad: redondo((x.cantidad || 0) + factor), disponible });
    else x = this.abrir({ id: p.id, nombre, sku, unidad, ubicacion, controla_lote, disponible, cantidad: factor, costo: null, actual: costo, precio });
    return x;
  }
  abrir(x) {
    this.lineas.unshift(x);
    return x;
  }
  quitar(x) {
    this.b.lineas = this.lineas.filter((l) => l !== x);
  }
  /** Quanto vale uma unidade: o que se escreveu ou, na compra, o último custo. */
  valor(x) { return (this.entra ? x.costo ?? x.actual : x.precio) || 0; }
  sinCosto(x) { return this.entra && esAdmin() && !x.costo && !x.actual; }
  totales() {
    const suma = (f) => this.lineas.reduce((s, x) => s + f(x), 0), total = suma((x) => Math.round((x.cantidad || 0) * this.valor(x)));
    return {
      productos: new Set(this.lineas.map((x) => x.id)).size, unidades: suma((x) => (x.unidad === 'UN' ? x.cantidad || 0 : 0)),
      total, neto: Math.round(total / (1 + estado.empresa.iva / 100)),
    };
  }

  // ---------------------------------------------- mandar

  /** O que se pode ver errado antes de mandar: { texto, x: a linha, en: o campo }. Nada se está tudo bem. */
  problema(pendiente) {
    const { b, entra } = this;
    if (this.traslado && !(this.destino && this.origen !== this.destino)) return { texto: t('Elige dos bodegas distintas.'), en: 'ruta' };
    const buscar = (malo, texto, en) => { const x = this.lineas.find(malo); return x && { texto: texto(x.nombre), x, en }; };
    return buscar((x) => !(x.cantidad > 0) || Number.isNaN(entra ? x.costo : x.precio), (n) => t('Revisa los números de {nombre}.', { nombre: n }), 'cantidad')
      || (this.esVenta && buscar((x) => x.precio === null, (n) => t('Falta el precio de {nombre}. Si es un regalo, escribe 0.', { nombre: n }), 'dinero'))
      || (entra && !pendiente && buscar(sinDecirLote, (n) => t('Falta el lote o el vencimiento de {nombre}.', { nombre: n }), 'lote'))
      || (pendiente && this.esVenta && !Number(b.contacto) && { texto: t('Elige el cliente del pedido.'), en: 'contacto' }) || null;
  }
  /** O que o servidor recebe. `extra.pendiente`: fica por entregar ou por chegar, e os lotes se dizem depois. */
  datos(extra) {
    const { b, entra, reglas } = this;
    return {
      uid: b.uid, tipo: this.tipo.toUpperCase(), motivo: b.motivo, bodega: this.origen, ...(this.traslado && { destino: this.destino }),
      contacto: (reglas.rol && Number(b.contacto)) || null, externo: reglas.externo ? b.externo : '', nota: reglas.nota ? b.nota : '', ...extra,
      ...(b.hecho_en && { sin_senal: true, fecha: b.hecho_en }),
      lineas: (extra.pendiente ? this.juntas() : this.lineas).map((x) => ({
        producto: x.id, cantidad: x.cantidad, ...(entra ? { costo: x.costo } : !this.traslado && { precio: x.precio }),
        ...(x.controla_lote && !extra.pendiente && { lote: x.lote || '', ...(entra && { vencimiento: x.vencimiento || null }) }),
      })),
    };
  }
  /** Um produto, uma linha. */
  juntas() {
    const r = new Map();
    for (const x of this.lineas) r.set(x.id, { ...x, ...r.get(x.id), cantidad: redondo((r.get(x.id)?.cantidad || 0) + x.cantidad) });
    return [...r.values()];
  }
}
