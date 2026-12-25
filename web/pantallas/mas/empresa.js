// Os dados da empresa, e como o app trabalha para ela. Isso último quem muda é o suporte: mas/soporte.js.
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
const siNo = (x) => (x ? t('Sí') : t('No'));
const opciones = (e) => [
  [t('Usar pedidos y compras por llegar'), siNo(e.usa_pedidos)],
  [t('Usar lotes y vencimiento'), siNo(e.usa_lotes)],
  e.usa_lotes && [t('Avisar lo que vence'), t('{cuantos} antes', { cuantos: varios(e.dias_aviso, 'día', 'días') })],
  [t('Vender sin stock'), siNo(e.vende_sin_stock)],
  [t('Bodega puede ajustar'), siNo(e.bodega_ajusta)],
  [t('Volver a contar si la diferencia pasa de'), num(e.tolerancia_conteo)],
  [t('Pedir PIN después de'), e.minutos_bloqueo ? varios(e.minutos_bloqueo, 'minuto', 'minutos') : t('Nunca')],
].filter(Boolean);

export async function empresa() {
  const e = await api('GET', 'empresa');
  const cambiar = async () => {
    if (!await formulario(t('Datos de la empresa'), DATOS, e, (d) => api('PATCH', 'empresa', d))) return;
    avisar(t('Guardado.'));
    recargar();
  };
  return h('div', null, cabeza(t('Empresa y opciones'), { volver: '#/mas', dibujo: 'empresa' }),
    h('section', null, h('h2', null, t('Datos'), h('button.quieto', { onclick: cambiar }, t('Cambiar'))),
      h('div.papel', null, DATOS.map((c) => par(c.nombre, e[c.k] || t('sin completar'))))),
    h('section', null, h('h2', null, t('Opciones')),
      h('div.papel', null, opciones(e).map(([nombre, valor]) => par(nombre, valor))),
      h('p.nota', null, t('Estas las cambia el soporte de Bodega. Escríbele y dile cuál necesitas.'))));
}
