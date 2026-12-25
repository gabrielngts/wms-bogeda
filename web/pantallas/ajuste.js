// Pergunta quanto existe de verdade, não quanto somar: evita erro de sinal.
import { api, avisar, cabeza, campo, conSigno, elegir, estado, Falla, h, medida, MOTIVO, nombreLote, num, numero, uuid } from '../piezas.js';
import { ciclo } from '../local.js';

export async function ajuste({ arg }) {
  const p = await api('GET', 'productos/' + arg);
  let donde = p.stock.find((s) => s.bodega === estado.bodega.id), sistema = 0, lote = null, uid = uuid(), motivo = '';
  const hay = h('b.cifra'), dif = h('b.cifra'), error = h('p.error', { hidden: true, role: 'alert' });
  const real = numero(null, { decimales: p.unidad !== 'UN', alCambiar: pintar, data: { foco: '' } });
  const otro = h('input', { maxLength: 300, autocomplete: 'off', 'aria-label': 'Escribe el motivo', placeholder: 'Escribe el motivo', hidden: true });
  const btn = h('button.principal.ancho', { type: 'submit', disabled: true }, 'Ajustar');
  const lugares = p.stock.length > 1 && elegir(p.stock.map((s) => [s.bodega, s.nombre]), donde.bodega, {
    onchange: () => { donde = p.stock.find((s) => s.bodega === Number(lugares.value)); lotes(); },
  });
  // Com vencimento, ajusta-se um lote de cada vez.
  const cajaLote = h('div.pasos', { hidden: !p.controla_lote });
  const nuevoVence = h('input', { type: 'date' }), nuevoLote = h('input', { maxLength: 40, autocomplete: 'off', autocapitalize: 'characters' });
  function lotes() {
    if (!p.controla_lote) { sistema = donde.fisico; pintar(); return; }
    const suyos = p.lotes.filter((x) => x.bodega === donde.bodega);
    const s = elegir([...suyos.map((x, i) => [i, nombreLote(x)]), ['otro', 'Otro lote que no aparece…']], suyos.length ? 0 : 'otro', { onchange: poner });
    const otro = h('div.columnas', null, campo('Vence', nuevoVence), campo('Lote (opcional)', nuevoLote));
    function poner() {
      lote = suyos[s.value] || null;
      sistema = lote?.cantidad ?? 0;
      otro.hidden = Boolean(lote);
      pintar();
    }
    cajaLote.replaceChildren(campo('¿Qué lote?', s), otro);
    poner();
  }

  function pintar() {
    hay.textContent = num(sistema);
    const n = real.leer(), d = n === null || Number.isNaN(n) ? null : Math.round((n - sistema) * 1000) / 1000;
    dif.textContent = d === null ? '' : d === 0 ? 'calza' : conSigno(d);
    dif.className = 'cifra ' + (d > 0 ? 'verde' : '');
    btn.disabled = !d || !motivo;
    btn.textContent = d ? `Dejar en ${medida(n, p.unidad)}` : 'Ajustar';
  }
  lotes();

  return h('div', null,
    cabeza('Ajustar', { volver: '#/productos/' + arg, bajo: p.nombre }),
    h('form.papel', {
      onsubmit: async (ev) => {
        ev.preventDefault();
        if (btn.disabled) return;
        btn.disabled = true;
        error.hidden = true;
        try {
          if (p.controla_lote && !lote && !nuevoLote.value.trim() && !nuevoVence.value) throw new Falla('Falta cuándo vence ese lote.');
          await api('POST', 'documentos', {
            uid, tipo: 'AJUSTE', motivo, nota: motivo === 'OTRO' ? otro.value : '', bodega: donde.bodega,
            lineas: [{ producto: p.id, hecha: real.leer(), sistema, ...(p.controla_lote && {
              lote: lote ? lote.lote : nuevoLote.value.trim(), vencimiento: (lote ? lote.vencimiento : nuevoVence.value) || null }) }],
          });
          ciclo();
          avisar(`${p.nombre}${p.controla_lote ? ', ese lote,' : ''} quedó en ${medida(real.leer(), p.unidad)}.`);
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
