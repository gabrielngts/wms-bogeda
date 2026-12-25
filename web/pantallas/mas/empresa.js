// Dados da empresa e o que ela usa ou não do sistema.
import { avisar } from '../../base/avisos.js';
import { h } from '../../base/elementos.js';
import { num, varios } from '../../base/formato.js';
import { formulario } from '../../base/formularios.js';
import { t } from '../../base/idioma.js';
import { cabeza, par } from '../../base/partes.js';
import { api } from '../../base/servidor.js';
import { recargar } from '../../marco/sesion.js';

const DATOS = [
  { k: 'nombre', nombre: t('Nombre'), maximo: 120 }, { k: 'rut', nombre: t('RUT'), maximo: 20 }, { k: 'giro', nombre: t('Giro') },
  { k: 'direccion', nombre: t('Dirección') }, { k: 'comuna', nombre: t('Comuna') },
];
const MINUTOS = [[0, t('Nunca')], [5, t('5 minutos')], [15, t('15 minutos')], [30, t('30 minutos')], [60, t('1 hora')], [240, t('4 horas')]];
/** `corto`: como se diz na lista, quando a pergunta do formulário é comprida. */
const OPCIONES = [
  { k: 'usa_pedidos', nombre: t('Usar pedidos y compras por llegar'), si_no: true,
    ayuda: t('Guardas lo que te piden y queda reservado hasta entregarlo. También anotas lo que compraste y todavía no llega.') },
  { k: 'usa_lotes', nombre: t('Usar lotes y vencimiento'), si_no: true, ayuda: t('Para alimentos, cosméticos o químicos. Después marcas qué productos tienen vencimiento.') },
  { k: 'dias_aviso', nombre: t('Avisar lo que vence con cuántos días'), corto: t('Avisar lo que vence'), numero: true, si: 'usa_lotes',
    decir: (n) => t('{cuantos} antes', { cuantos: varios(n, 'día', 'días') }) },
  { k: 'vende_sin_stock', nombre: t('Vender sin stock'), si_no: true,
    ayuda: t('La salida pasa aunque no alcance y el stock queda en negativo. Sirve si registras la compra después.') },
  { k: 'bodega_ajusta', nombre: t('Bodega puede ajustar'), si_no: true, ayuda: t('Los usuarios de bodega corrigen el stock sin pedir permiso. Cada ajuste queda con su nombre.') },
  { k: 'tolerancia_conteo', nombre: t('Al contar, volver a contar si la diferencia pasa de'), corto: t('Volver a contar si la diferencia pasa de'),
    numero: true, ayuda: t('Con 0, toda diferencia se cuenta dos veces antes de cerrar.') },
  { k: 'minutos_bloqueo', nombre: t('Pedir PIN después de'), opciones: MINUTOS },
];

export async function empresa() {
  const e = await api('GET', 'empresa');
  // Um valor posto por fora do app também precisa aparecer na lista.
  if (!MINUTOS.some(([m]) => m === e.minutos_bloqueo)) MINUTOS.push([e.minutos_bloqueo, t('{n} minutos', { n: e.minutos_bloqueo })]);
  const valor = ({ k, si_no, opciones, decir = num }) => (si_no ? (e[k] ? t('Sí') : t('No')) : opciones ? opciones.find(([v]) => v === e[k])[1] : decir(e[k]));
  const parte = (titulo, enForma, campos, filas) => h('section', null,
    h('h2', null, titulo, h('button.quieto', { onclick: async () => {
      if (!await formulario(enForma, campos, e, (d) => api('PATCH', 'empresa', d))) return;
      avisar(t('Guardado.'));
      recargar();
    } }, t('Cambiar'))),
    h('div.papel', null, filas));
  return h('div', null, cabeza(t('Empresa y opciones'), { volver: '#/mas', dibujo: 'empresa' }),
    parte(t('Datos'), t('Datos de la empresa'), DATOS, DATOS.map((c) => par(c.nombre, e[c.k] || t('sin completar')))),
    parte(t('Opciones'), t('Opciones'), OPCIONES, OPCIONES.filter((c) => !c.si || e[c.si]).map((c) => par(c.corto || c.nombre, valor(c)))));
}
