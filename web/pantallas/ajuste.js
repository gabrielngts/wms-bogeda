// Pergunta quanto existe de verdade, não quanto somar: evita erro de sinal.
import { api, avisar, cabeza, campo, conSigno, corta, elegir, estado, Falla, h, medida, MOTIVO, num, numero, uuid } from '../piezas.js';
import { ciclo } from '../local.js';

export async function ajuste({ arg }) {
  const p = await api('GET', 'productos/' + arg);
  let donde = p.stock.find((s) => s.bodega === estado.bodega.id), sistema = donde.fisico, uid = uuid(), motivo = '', lote = '';
  const hay = h('b.cifra'), dif = h('b.cifra'), error = h('p.error', { hidden: true, role: 'alert' });
  const real = numero(null, { decimales: p.unidad !== 'UN', alCambiar: pintar, data: { foco: '' } });
  const otro = h('input', { maxLength: 300, autocomplete: 'off', 'aria-label': 'Escribe el motivo', placeholder: 'Escribe el motivo', hidden: true });
  const btn = h('button.principal.ancho', { type: 'submit', disabled: true }, 'Ajustar');
  const lugares = p.stock.length > 1 && elegir(p.stock.map((s) => [s.bodega, s.nombre]), donde.bodega, {
    onchange: () => { donde = p.stock.find((s) => s.bodega === Number(lugares.value)); sistema = donde.fisico; verLotes(); pintar(); },
  });
  // Com lotes, ajusta-se um de cada vez: o sistema precisa saber qual sobrou ou faltou.
  const cajaLote = h('div', { hidden: true });
  function verLotes() {
    const hay = p.lotes.filter((l) => l.bodega === donde.bodega);
    cajaLote.hidden = !hay.length;
    lote = '';
    if (!hay.length) return;
    const s = elegir(hay.map((l) => [l.lote, `${l.lote || 'Sin lote'}${l.vencimiento ? ` · vence ${corta(l.vencimiento)}` : ''}`]), hay[0].lote, { onchange: () => tomar(s.value) });
    const tomar = (v) => { lote = v; sistema = hay.find((l) => l.lote === v).cantidad; pintar(); };
    cajaLote.replaceChildren(campo('Lote', s));
    tomar(hay[0].lote);
  }

  function pintar() {
    hay.textContent = num(sistema);
    const n = real.leer(), d = n === null || Number.isNaN(n) ? null : Math.round((n - sistema) * 1000) / 1000;
    dif.textContent = d === null ? '' : d === 0 ? 'calza' : conSigno(d);
    dif.className = 'cifra ' + (d > 0 ? 'verde' : '');
    btn.disabled = !d || !motivo;
    btn.textContent = d ? `Dejar en ${medida(n, p.unidad)}` : 'Ajustar';
  }
  verLotes();
  pintar();

  return h('div', null,
    cabeza('Ajustar', { volver: '#/productos/' + arg, bajo: p.nombre }),
    h('form.papel', {
      onsubmit: async (ev) => {
        ev.preventDefault();
        if (btn.disabled) return;
        btn.disabled = true;
        error.hidden = true;
        try {
          await api('POST', 'documentos', {
            uid, tipo: 'AJUSTE', motivo, nota: motivo === 'OTRO' ? otro.value : '', bodega: donde.bodega,
            lineas: [{ producto: p.id, hecha: real.leer(), sistema, lote }],
          });
          ciclo();
          avisar(`${p.nombre}${lote ? `, lote ${lote},` : ''} quedó en ${medida(real.leer(), p.unidad)}.`);
          location.replace('#/productos/' + p.id);
        } catch (e) {
          if (!(e instanceof Falla)) throw e;
          if (e.codigo === 'cambio') sistema = e.datos.sistema;
          if (e.codigo === 'ya_guardado') uid = uuid();
          error.textContent = e.message;
          error.hidden = false;
          pintar();
        }
      },
    },
    lugares && campo('Bodega', lugares), cajaLote,
    h('div.par', null, h('span', null, 'Hay en el sistema'), hay),
    campo('Hay de verdad', real),
    h('div.par', null, h('span', null, 'Diferencia'), dif),
    h('fieldset', null, h('legend', null, '¿Por qué?'),
      ['ROTO', 'PERDIDA', 'ERROR', 'OTRO'].map((m) => h('label.opcion', null,
        h('input', { type: 'radio', name: 'motivo', value: m, onchange: () => { motivo = m; otro.hidden = m !== 'OTRO'; if (m === 'OTRO') otro.focus(); pintar(); } }),
        h('span', null, MOTIVO[m]))), otro),
    error, btn));
}
