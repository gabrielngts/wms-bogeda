// O rodapé: que versão roda, em que instalação e em que sessão. É o que o suporte pede, e nada disso dá acesso.
import { copiar } from '../base/avisos.js';
import { h, icono } from '../base/elementos.js';
import { esAdmin, estado } from '../base/estado.js';
import { corta, cuando, juntar } from '../base/formato.js';
import { t } from '../base/idioma.js';
import { local } from '../local/almacen.js';

/** v1.5 · 98ca209 · 25-12-2026 */
export function version() {
  const s = estado.sistema;
  return s ? juntar(`v${s.version}`, s.hash, s.fecha && corta(s.fecha)) : '';
}

/** Como falar com o suporte, se quem instalou o disse: telefone (abre WhatsApp), correio ou endereço. */
export function contactoDeSoporte() {
  const c = estado.sistema?.soporte;
  if (!c) return null;
  const href = c.includes('@') ? 'mailto:' + c : /^https?:/.test(c) ? c : 'https://wa.me/' + c.replace(/\D/g, '');
  return h('a', { href, target: '_blank', rel: 'noopener' }, c);
}

/** A versão, que para o administrador também é a porta dos parâmetros. */
export const versionConPuerta = () => (esAdmin() ? h('a', { href: '#/mas/soporte' }, version()) : version());

/** [nome, valor] do que identifica esta instalação. */
export const datosDeSoporte = () => [[t('Versión'), version()], [t('Instalación'), estado.sistema?.instalacion], [t('Sesión'), estado.sistema?.sesion]]
  .filter(([, v]) => v);

/** Um bloco de texto para mandar ao suporte. */
export async function copiarDatos() {
  const cajas = await globalThis.caches?.keys().catch(() => []) || [];
  const texto = [...datosDeSoporte(),
    [t('Pantallas'), cajas.find((n) => n.startsWith('bodega-'))?.slice(7)], // se difere do servidor, este aparelho está atrasado
    [t('Empresa'), estado.empresa.nombre], [t('Usuario'), `${estado.usuario.nombre} (${estado.usuario.rol})`], [t('Bodega'), estado.bodega.nombre],
    [t('Último dato'), local.hora ? cuando(local.hora) : t('ninguno')], [t('Por subir'), String(local.cola.length)],
    [t('Pantalla'), `${innerWidth} x ${innerHeight}`], [t('Navegador'), navigator.userAgent],
  ].filter(([, v]) => v).map(([n, v]) => `${n}: ${v}`).join('\n');
  await copiar(texto, t('Datos copiados. Pégalos en el mensaje al soporte.'));
}

export const pie = () => h('footer.sello', null,
  datosDeSoporte().map(([n, v], i) => h('span', null, i > 0 ? [`${n} `, h('b', null, v)] : versionConPuerta())),
  h('button', { onclick: copiarDatos, title: t('Copiar los datos para el soporte') }, icono('copiar'), t('copiar')));
