// As chaves com que outro sistema entra. O texto de cada uma aparece só ao criá-la: o servidor guarda o resumo.
import { avisar, intentar, pregunta } from '../../base/avisos.js';
import { h, icono } from '../../base/elementos.js';
import { corta, cuando, juntar, varios } from '../../base/formato.js';
import { formulario } from '../../base/formularios.js';
import { t } from '../../base/idioma.js';
import { cabeza, vacio } from '../../base/partes.js';
import { api } from '../../base/servidor.js';
import { tabla } from '../../base/tabla.js';
import { repintar } from '../../marco/navegacion.js';
import { duraciones, mostrarUnaVez } from '../comun.js';

const PERMISO = { LEER: t('Leer datos'), ENVIAR: t('Leer y enviar'), ENLACE: t('Un informe') };
const AVISA = 15; // dias

const estadoDe = (x) => ({
  revocada: () => h('span.estado', null, t('revocada')), vencida: () => h('span.estado.malo', null, t('vencida')),
  parada: () => h('span.estado.malo', null, t('detenida')),
  activa: () => x.vence && x.quedan <= AVISA && h('span.estado.medio', null, x.quedan ? t('vence en {cuantos}', { cuantos: varios(x.quedan, 'día', 'días') }) : t('vence hoy')),
})[x.estado]();

async function nueva() {
  const r = await formulario(t('Llave nueva'), [
    { k: 'nombre', nombre: t('Nombre'), maximo: 60, ayuda: t('El del sistema que la va a usar. Queda en los documentos que envíe.') },
    { k: 'permiso', nombre: t('Qué puede hacer'), inicial: 'LEER', opciones: ['LEER', 'ENVIAR'].map((x) => [x, PERMISO[x]]),
      ayuda: t('Enviar registra productos, contactos, compras y ventas.') },
    { k: 'dura', nombre: t('Cuánto dura'), opciones: duraciones(), inicial: '365' },
  ], null, async (d) => ({ ...d, ...await api('POST', 'llaves', d) }), t('Crear llave'));
  if (!r) return;
  const base = location.origin + '/api/v1/', cabecera = `-H "Authorization: Bearer ${r.llave}"`;
  await mostrarUnaVez(t('Llave de {nombre}', { nombre: r.nombre }), [
    [t('Llave'), r.llave],
    [t('Para probarla: la guía con todo lo que se puede pedir'), `curl ${cabecera} ${base}`],
    r.permiso === 'ENVIAR' && [t('Para enviar una venta. Con «probar» no graba nada'),
      `curl ${cabecera} -H "Content-Type: application/json" -d '{"uid": "${crypto.randomUUID()}", "probar": true, "filas": [{"codigo": "ACE01", "cantidad": 2}]}' ${base}ventas`],
  ].filter(Boolean));
  repintar();
}

export async function integraciones() {
  const { filas } = await api('GET', 'llaves');
  const revocar = async (x, ev) => {
    if (!await pregunta(t('¿Revocar {nombre}?', { nombre: x.nombre }), t('El sistema que la usa deja de entrar al instante. No se puede deshacer.'), t('Revocar'))) return;
    await intentar(ev.target, async () => { await api('DELETE', 'llaves/' + x.id); avisar(t('Llave revocada.')); repintar(); });
  };
  const { nodo, fila } = tabla([
    [t('Nombre'), (x) => x.nombre, '', 'minmax(140px, 2fr)'],
    [t('Permiso'), (x) => PERMISO[x.permiso]],
    [t('Llave'), (x) => h('code', null, x.prefijo + '…')],
    [t('Último uso'), (x) => (x.usada ? juntar(cuando(x.usada), x.ip) : t('sin usar')), '', 'minmax(120px, 1fr)'],
    [t('Vence'), (x) => (x.vence ? corta(x.vence) : t('no vence')), 'solo-pc'],
    ['', (x) => (x.vence ? t('vence {fecha}', { fecha: corta(x.vence) }) : t('no vence')), 'solo-movil'],
    [t('Creó'), (x) => x.quien, 'solo-pc'],
    [t('Estado'), estadoDe, 'situacion'],
    ['', (x) => x.estado !== 'revocada' && h('button.quieto.peligro', { onclick: (ev) => revocar(x, ev) }, t('Revocar')), 'fin'],
  ], (x) => ({ class: x.estado === 'activa' ? '' : 'anulado' }));
  nodo.append(...filas.map(fila));
  const uso = (titulo, texto) => h('div.par', null, h('b', null, titulo), h('span', null, texto));
  return h('div', null,
    cabeza(t('Integraciones'), { volver: '#/mas', dibujo: 'integrar', acciones: h('button.principal', { onclick: nueva }, icono('mas1'), t('Nueva')) }),
    filas.length ? nodo : vacio(t('Todavía no hay ninguna'), t('Una llave deja que otro sistema lea o envíe datos sin usar tu clave.')),
    h('section', null, h('h2', null, t('Tres formas de conectar')), h('div.papel.modos', null,
      uso(t('Archivo'), t('Importar y Exportar, con Excel o CSV.')),
      uso(t('Enlace vivo'), t('En cualquier informe: Exportar, Enlace vivo. Excel, Google Sheets o Power BI se actualizan solos.')),
      uso(t('API'), t('Otro sistema lee y envía con una llave. La guía está en {direccion}', { direccion: location.origin + '/api/v1/' })))));
}
