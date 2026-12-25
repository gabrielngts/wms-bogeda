// Dados da empresa e o que ela usa ou não do sistema.
import { avisar } from '../../base/avisos.js';
import { h } from '../../base/elementos.js';
import { num, varios } from '../../base/formato.js';
import { formulario } from '../../base/formularios.js';
import { cabeza, par } from '../../base/partes.js';
import { api } from '../../base/servidor.js';
import { recargar } from '../../marco/sesion.js';

const DATOS = [
  { k: 'nombre', nombre: 'Nombre', maximo: 120 }, { k: 'rut', nombre: 'RUT', maximo: 20 }, { k: 'giro', nombre: 'Giro' },
  { k: 'direccion', nombre: 'Dirección' }, { k: 'comuna', nombre: 'Comuna' },
];
const MINUTOS = [[0, 'Nunca'], [5, '5 minutos'], [15, '15 minutos'], [30, '30 minutos'], [60, '1 hora'], [240, '4 horas']];
/** `corto`: como se diz na lista, quando a pergunta do formulário é comprida. */
const OPCIONES = [
  { k: 'usa_pedidos', nombre: 'Usar pedidos y compras por llegar', si_no: true, ayuda: 'Guardas lo que te piden y queda reservado hasta entregarlo. También anotas lo que compraste y todavía no llega.' },
  { k: 'usa_lotes', nombre: 'Usar lotes y vencimiento', si_no: true, ayuda: 'Para alimentos, cosméticos o químicos. Después marcas qué productos tienen vencimiento.' },
  { k: 'dias_aviso', nombre: 'Avisar lo que vence con cuántos días', corto: 'Avisar lo que vence', numero: true, si: 'usa_lotes', decir: (n) => `${varios(n, 'día', 'días')} antes` },
  { k: 'vende_sin_stock', nombre: 'Vender sin stock', si_no: true, ayuda: 'La salida pasa aunque no alcance y el stock queda en negativo. Sirve si registras la compra después.' },
  { k: 'bodega_ajusta', nombre: 'Bodega puede ajustar', si_no: true, ayuda: 'Los usuarios de bodega corrigen el stock sin pedir permiso. Cada ajuste queda con su nombre.' },
  { k: 'tolerancia_conteo', nombre: 'Al contar, volver a contar si la diferencia pasa de', corto: 'Volver a contar si la diferencia pasa de', numero: true, ayuda: 'Con 0, toda diferencia se cuenta dos veces antes de cerrar.' },
  { k: 'minutos_bloqueo', nombre: 'Pedir PIN después de', opciones: MINUTOS },
];

export async function empresa() {
  const e = await api('GET', 'empresa');
  // Um valor posto por fora do app também precisa aparecer na lista.
  if (!MINUTOS.some(([m]) => m === e.minutos_bloqueo)) MINUTOS.push([e.minutos_bloqueo, `${e.minutos_bloqueo} minutos`]);
  const valor = ({ k, si_no, opciones, decir = num }) => (si_no ? (e[k] ? 'Sí' : 'No') : opciones ? opciones.find(([v]) => v === e[k])[1] : decir(e[k]));
  const parte = (titulo, enForma, campos, filas) => h('section', null,
    h('h2', null, titulo, h('button.quieto', { onclick: async () => {
      if (!await formulario(enForma, campos, e, (d) => api('PATCH', 'empresa', d))) return;
      avisar('Guardado.');
      recargar();
    } }, 'Cambiar')),
    h('div.papel', null, filas));
  return h('div', null, cabeza('Empresa y opciones', { volver: '#/mas', dibujo: 'empresa' }),
    parte('Datos', 'Datos de la empresa', DATOS, DATOS.map((c) => par(c.nombre, e[c.k] || 'sin completar'))),
    parte('Opciones', 'Opciones', OPCIONES, OPCIONES.filter((c) => !c.si || e[c.si]).map((c) => par(c.corto || c.nombre, valor(c)))));
}
