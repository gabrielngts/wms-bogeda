// Pergunta quanto existe de verdade, não quanto somar: evita erro de sinal.
import { avisar } from '../../base/avisos.js';
import { h } from '../../base/elementos.js';
import { estado } from '../../base/estado.js';
import { conSigno, corta, juntar, medida, MOTIVO, num, redondo } from '../../base/formato.js';
import { campo, elegir, formar, numero, opcion } from '../../base/formularios.js';
import { t } from '../../base/idioma.js';
import { cabeza, par } from '../../base/partes.js';
import { api, uuid } from '../../base/servidor.js';
import { ciclo } from '../../local/ciclo.js';

export async function ajuste({ arg }) {
  const p = await api('GET', 'productos/' + arg);
  let donde = estado.bodega.id, sistema = 0, uid = uuid(), motivo = '', lote = '';
  const hay = h('span.cifra'), dif = h('span');
  const real = numero(null, { decimales: p.unidad !== 'UN', alCambiar: pintar, data: { foco: '' } });
  const otro = h('input', { maxLength: 300, autocomplete: 'off', 'aria-label': t('Escribe el motivo'), placeholder: t('Escribe el motivo'), hidden: true });
  const btn = h('button.principal.ancho', { type: 'submit' }, t('Ajustar'));
  const bodega = elegir(p.stock.map((s) => [s.bodega, s.nombre]), donde, { onchange: () => { donde = Number(bodega.value); verLotes(); } });

  // Com lotes, ajusta-se um de cada vez: o sistema precisa saber qual sobrou ou faltou.
  const cajaLote = h('div');
  function verLotes() {
    const lotes = p.lotes.filter((l) => l.bodega === donde);
    const tomar = (l) => { lote = l?.lote || ''; sistema = l ? l.cantidad : p.stock.find((s) => s.bodega === donde).fisico; pintar(); };
    const nombre = (l) => juntar(l.lote || t('Sin lote'), l.vencimiento && t('vence {fecha}', { fecha: corta(l.vencimiento) }));
    cajaLote.hidden = !lotes.length;
    cajaLote.replaceChildren(campo(t('Lote'), elegir(lotes.map((l, i) => [i, nombre(l)]), 0, { onchange: (ev) => tomar(lotes[ev.target.value]) })));
    tomar(lotes[0]);
  }
  function pintar() {
    const n = real.leer(), d = n === null || Number.isNaN(n) ? null : redondo(n - sistema);
    hay.textContent = num(sistema);
    dif.textContent = d === null ? '' : d === 0 ? t('calza') : conSigno(d);
    dif.className = d > 0 ? 'cifra verde' : 'cifra';
    btn.disabled = !d || !motivo;
    btn.textContent = d ? t('Dejar en {n}', { n: medida(n, p.unidad) }) : t('Ajustar');
  }
  async function guardar() {
    try {
      await api('POST', 'documentos', {
        uid, tipo: 'AJUSTE', motivo, nota: motivo === 'OTRO' ? otro.value : '', bodega: donde,
        lineas: [{ producto: p.id, hecha: real.leer(), sistema, lote }],
      });
    } catch (e) {
      if (e.codigo === 'cambio') sistema = e.datos.sistema;
      if (e.codigo === 'ya_guardado') uid = uuid();
      setTimeout(pintar); // depois de soltar o botão: pode não haver mais nada a ajustar
      throw e;
    }
    ciclo();
    const queda = medida(real.leer(), p.unidad);
    avisar(lote ? t('{nombre}, lote {lote}, quedó en {queda}.', { nombre: p.nombre, lote, queda }) : t('{nombre} quedó en {queda}.', { nombre: p.nombre, queda }));
    location.replace('#/productos/' + p.id);
  }
  verLotes();

  const porQue = (m) => opcion({ type: 'radio', name: 'motivo', value: m, onchange: () => {
    motivo = m;
    otro.hidden = m !== 'OTRO';
    if (m === 'OTRO') otro.focus();
    pintar();
  } }, MOTIVO[m]);
  return h('div', null,
    cabeza(t('Ajustar'), { volver: '#/productos/' + arg, bajo: p.nombre }),
    formar(btn, guardar, [
      p.stock.length > 1 && campo(t('Bodega'), bodega), cajaLote,
      par(t('Hay en el sistema'), hay),
      campo(t('Hay de verdad'), real),
      par(t('Diferencia'), dif),
      h('fieldset', null, h('legend', null, t('¿Por qué?')), ['ROTO', 'PERDIDA', 'ERROR', 'OTRO'].map(porQue), otro)], btn, { class: 'papel' }));
}
