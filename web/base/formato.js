// Números, datas e nomes como se escrevem no Chile.

const nf = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 3, useGrouping: 'always' });
const nfCosto = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 4, useGrouping: 'always' });
export const num = (n) => nf.format(n).replace('-', '−');
export const pesos = (n) => (n < 0 ? '−$' : '$') + nf.format(Math.round(Math.abs(n)));
export const conSigno = (n) => (n > 0 ? '+' : '') + num(n);
export const MEDIDA = { UN: ['unidad', 'unidades'], KG: ['kilo', 'kilos'], LT: ['litro', 'litros'], MT: ['metro', 'metros'] };
export const medida = (n, u) => `${num(n)} ${MEDIDA[u][n === 1 ? 0 : 1]}`;
export const varios = (n, uno, muchos) => `${num(n)} ${n === 1 ? uno : muchos}`;
/** Como se escreve dentro de um campo: sem o sinal comprido, com 4 casas se é custo. */
export const paraEscribir = (n, costo) => (n === null || n === undefined ? '' : (costo ? nfCosto : nf).format(n));
/** Três casas, como no servidor: 0,1 + 0,2 é 0,3. */
export const redondo = (n) => Math.round(n * 1000) / 1000;
/** Sem acento nem maiúscula, para comparar o que se escreve. */
export const llano = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Só os pedaços que existem: «A-03 · 5 unidades». */
export const juntar = (...partes) => partes.filter(Boolean).join(' · ');

/** Lê número como se escreve no Chile: 1.234,5. Também aceita 2.5. Vazio = null, ruim = NaN. */
export function leer(texto) {
  let t = String(texto).replace(/[\s$]/g, '').replace('−', '-');
  if (!t) return null;
  if (t.includes(',')) t = t.replaceAll('.', '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replaceAll('.', '');
  return /^-?\d*\.?\d+$|^\d+\.$/.test(t) ? Number(t) : NaN;
}

const DIA = 864e5, zona = { timeZone: 'America/Santiago' };
const fHora = new Intl.DateTimeFormat('es-CL', { ...zona, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const fDia = new Intl.DateTimeFormat('es-CL', { ...zona, day: 'numeric', month: 'long' });
const fDiaAno = new Intl.DateTimeFormat('es-CL', { ...zona, day: 'numeric', month: 'long', year: 'numeric' });
const fClave = new Intl.DateTimeFormat('en-CA', zona);
/** 2027-01-31, no fuso de Santiago. Datas assim se comparam como texto. */
export const clave = (d) => fClave.format(d);
/** A de hoje mais tantos dias. `desfase` corrige o relógio do aparelho. */
export const claveEn = (dias, desfase = 0) => clave(new Date(Date.now() + desfase + dias * DIA));
export const hora = (iso) => fHora.format(new Date(iso));
export function dia(iso) {
  const d = new Date(iso), k = clave(d);
  const cerca = { [claveEn(0)]: 'Hoy', [claveEn(-1)]: 'Ayer', [claveEn(1)]: 'Mañana' }[k];
  return cerca || (k.slice(0, 4) === claveEn(0).slice(0, 4) ? fDia : fDiaAno).format(d);
}
export const cuando = (iso) => (dia(iso) === 'Hoy' ? hora(iso) : `${dia(iso)}, ${hora(iso)}`);
/** Data sem hora, como a de entrega: meio-dia não muda de dia em nenhum fuso do Chile. */
export const diaSolo = (d) => dia(d + 'T12:00:00-04:00');
export const corta = (d) => d.split('-').reverse().join('-');

export const ROL = { ADMIN: 'Administrador', BODEGA: 'Bodega', CONSULTA: 'Solo consulta' };
export const TIPO = { ENTRADA: 'Entrada', SALIDA: 'Salida', TRASLADO: 'Traslado', AJUSTE: 'Ajuste', CONTEO: 'Conteo' };
export const MOTIVO = {
  COMPRA: 'Compra', SALDO_INICIAL: 'Stock inicial', DEVOLUCION: 'Devolución de cliente',
  TRASLADO: 'Traslado', VENTA: 'Venta', CONSUMO: 'Consumo interno', MERMA: 'Merma', DEV_PROVEEDOR: 'Devolución a proveedor',
  ROTO: 'Se rompió o venció', PERDIDA: 'Se perdió o robaron', ERROR: 'Error al registrar',
  OTRO: 'Otro motivo', ANULACION: 'Anulación', CONTEO: 'Diferencia de conteo',
  TODO: 'Toda la bodega', CATEGORIA: 'Categoría', PASILLO: 'Pasillo',
};
/** Enquanto não fecha, a saída é um pedido e a entrada é uma compra. */
export const tituloDoc = (d) => `${(d.pendiente && { SALIDA: 'Pedido', ENTRADA: 'Compra' }[d.tipo]) || TIPO[d.tipo]} ${num(d.numero)}`;
