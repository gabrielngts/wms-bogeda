// Números, datas e nomes. Os números e a moeda são sempre os do Chile: 1.234,5 não pode mudar de sentido com o idioma.
import { region, t } from './idioma.js';

const nf = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 3, useGrouping: 'always' });
const nfCosto = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 4, useGrouping: 'always' });
export const num = (n) => nf.format(n).replace('-', '−');
export const pesos = (n) => (n < 0 ? '−$' : '$') + nf.format(Math.round(Math.abs(n)));
export const conSigno = (n) => (n > 0 ? '+' : '') + num(n);
export const MEDIDA = {
  UN: [t('unidad'), t('unidades')], KG: [t('kilo'), t('kilos')], LT: [t('litro'), t('litros')], MT: [t('metro'), t('metros')],
};
export const medida = (n, u) => `${num(n)} ${MEDIDA[u][n === 1 ? 0 : 1]}`;
/** Recebe as duas palavras em espanhol e as traduz. */
export const varios = (n, uno, muchos) => `${num(n)} ${t(n === 1 ? uno : muchos)}`;
/** Como se escreve dentro de um campo: sem o sinal comprido, com 4 casas se é custo. */
export const paraEscribir = (n, costo) => (n === null || n === undefined ? '' : (costo ? nfCosto : nf).format(n));
/** Três casas, como no servidor: 0,1 + 0,2 é 0,3. */
export const redondo = (n) => Math.round(n * 1000) / 1000;
/** Sem acento nem maiúscula, para comparar o que se escreve. */
export const llano = (texto) => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Só os pedaços que existem: «A-03 · 5 unidades». */
export const juntar = (...partes) => partes.filter(Boolean).join(' · ');

/** Lê número como se escreve no Chile: 1.234,5. Também aceita 2.5. Vazio = null, ruim = NaN. */
export function leer(texto) {
  let n = String(texto).replace(/[\s$]/g, '').replace('−', '-');
  if (!n) return null;
  if (n.includes(',')) n = n.replaceAll('.', '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(n)) n = n.replaceAll('.', '');
  return /^-?\d*\.?\d+$|^\d+\.$/.test(n) ? Number(n) : NaN;
}

const DIA = 864e5, zona = { timeZone: 'America/Santiago' };
const fHora = new Intl.DateTimeFormat('es-CL', { ...zona, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const fDia = new Intl.DateTimeFormat(region, { ...zona, day: 'numeric', month: 'long' });
const fMes = new Intl.DateTimeFormat(region, { timeZone: 'UTC', month: 'long', year: 'numeric' });
const fDiaAno = new Intl.DateTimeFormat(region, { ...zona, day: 'numeric', month: 'long', year: 'numeric' });
const fClave = new Intl.DateTimeFormat('en-CA', zona);
/** 2027-01-31, no fuso de Santiago. Datas assim se comparam como texto. */
export const clave = (d) => fClave.format(d);
/** A de hoje mais tantos dias. `desfase` corrige o relógio do aparelho. */
export const claveEn = (dias, desfase = 0) => clave(new Date(Date.now() + desfase + dias * DIA));
export const hora = (iso) => fHora.format(new Date(iso));
export function dia(iso) {
  const d = new Date(iso), k = clave(d);
  const cerca = { [claveEn(0)]: t('Hoy'), [claveEn(-1)]: t('Ayer'), [claveEn(1)]: t('Mañana') }[k];
  return cerca || (k.slice(0, 4) === claveEn(0).slice(0, 4) ? fDia : fDiaAno).format(d);
}
export const cuando = (iso) => (dia(iso) === t('Hoy') ? hora(iso) : `${dia(iso)}, ${hora(iso)}`);
/** Data sem hora, como a de entrega: meio-dia não muda de dia em nenhum fuso do Chile. */
export const diaSolo = (d) => dia(d + 'T12:00:00-04:00');
/** «Hoy» no meio de uma frase. Um mês em inglês não perde a maiúscula. */
export const enFrase = (texto) => (/\d/.test(texto) ? texto : texto.toLowerCase());
export const corta = (d) => d.split('-').reverse().join('-');
/** 2026-12-01 -> diciembre de 2026 */
export const mes = (d) => fMes.format(new Date(d));

export const ROL = { ADMIN: t('Administrador'), BODEGA: t('Bodega'), CONSULTA: t('Solo consulta') };
export const TIPO = { ENTRADA: t('Entrada'), SALIDA: t('Salida'), TRASLADO: t('Traslado'), AJUSTE: t('Ajuste'), CONTEO: t('Conteo') };
export const MOTIVO = {
  COMPRA: t('Compra'), SALDO_INICIAL: t('Stock inicial'), DEVOLUCION: t('Devolución de cliente'),
  TRASLADO: t('Traslado'), VENTA: t('Venta'), CONSUMO: t('Consumo interno'), MERMA: t('Merma'), DEV_PROVEEDOR: t('Devolución a proveedor'),
  ROTO: t('Se rompió o venció'), PERDIDA: t('Se perdió o robaron'), ERROR: t('Error al registrar'),
  OTRO: t('Otro motivo'), ANULACION: t('Anulación'), CONTEO: t('Diferencia de conteo'),
  TODO: t('Toda la bodega'), CATEGORIA: t('Categoría'), PASILLO: t('Pasillo'),
};
/** Enquanto não fecha, a saída é um pedido e a entrada é uma compra. */
export const tituloDoc = (d) => `${(d.pendiente && { SALIDA: t('Pedido'), ENTRADA: t('Compra') }[d.tipo]) || TIPO[d.tipo]} ${num(d.numero)}`;
