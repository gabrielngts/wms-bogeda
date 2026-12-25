// Os parâmetros da instalação, num texto que se copia e cola. Só abre com a chave que o suporte dá.
import { avisar, copiar, pregunta } from '../../base/avisos.js';
import { h } from '../../base/elementos.js';
import { estado } from '../../base/estado.js';
import { campo, formar } from '../../base/formularios.js';
import { t, tn } from '../../base/idioma.js';
import { cabeza, par } from '../../base/partes.js';
import { api } from '../../base/servidor.js';
import { recargar } from '../../marco/sesion.js';

export async function soporte() {
  const caja = h('div.soporte', null, cabeza(t('Parámetros'), { volver: '#/mas', dibujo: 'empresa' }));
  const mostrar = (nodo) => { caja.lastChild.replaceWith(nodo); nodo.querySelector('input, textarea').focus(); };
  const abierta = await api('GET', 'parametros').catch((e) => {
    if (e.codigo !== 'soporte') throw e;
  });
  caja.append(abierta ? editor(abierta.texto) : puerta((r) => mostrar(editor(r.texto))));
  return caja;
}

function puerta(listo) {
  const clave = h('input', { autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, maxLength: 30, data: { foco: '' } });
  const btn = h('button.principal', { type: 'submit' }, t('Abrir'));
  return formar(btn, async () => listo(await api('POST', 'soporte', { clave: clave.value })), [
    h('p.nota', null, tn('Esta pantalla es del soporte de Bodega. La clave vale solo por hoy y solo para la instalación {codigo}.', { codigo: h('b.entero', null, estado.sistema.instalacion) })),
    campo(t('Clave del soporte'), clave)], h('div.botones', null, btn), { class: 'papel' });
}

function editor(texto) {
  const area = h('textarea', { value: texto, rows: texto.split('\n').length, spellcheck: false, autocapitalize: 'off', 'aria-label': t('Parámetros') });
  const enviar = (probar) => api('PATCH', 'parametros', { texto: area.value, probar });
  const btn = h('button.principal', { type: 'submit' }, t('Guardar'));
  return formar(btn, async () => {
    const { cambios } = await enviar(true);
    if (!cambios.length) { avisar(t('No hay nada que cambiar.')); return; }
    const filas = cambios.map((c) => par(c.nombre, `${c.antes} → ${c.despues}`));
    if (!await pregunta(t('Esto va a cambiar'), h('div', null, filas), t('Guardar'))) return;
    await enviar(false);
    avisar(t('Guardado.'));
    recargar();
  }, area, h('div.botones', null, h('button', { onclick: () => copiar(area.value) }, t('Copiar')), btn));
}
