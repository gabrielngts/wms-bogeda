// Campos e formulários.
import { dialogo, intentar } from './avisos.js';
import { h } from './elementos.js';
import { leer, paraEscribir } from './formato.js';
import { t } from './idioma.js';
import { esperada, Falla } from './servidor.js';

let _n = 0;
export function campo(nombre, control, ayuda) {
  const id = control.id || (control.id = 'c' + ++_n);
  const nota = ayuda && h('small', { id: id + 'n' }, ayuda);
  if (nota) control.setAttribute('aria-describedby', nota.id);
  return h('div.campo', null, h('label', { htmlFor: id }, nombre), control, nota);
}

/** Campo que escreve em `objeto[clave]` a cada letra. */
export const escrito = (objeto, clave, alCambiar, props) => {
  const el = h('input', { value: objeto[clave] || '', autocomplete: 'off', oninput: () => { objeto[clave] = el.value; alCambiar(); }, ...props });
  return el;
};

/** Campo de número. `alCambiar(n)` recebe null se vazio e NaN se inválido. */
export function numero(valor, { alCambiar, decimales = true, costo = false, ...props } = {}) {
  const el = h('input.numero', {
    type: 'text', inputMode: decimales ? 'decimal' : 'numeric', autocomplete: 'off', value: paraEscribir(valor, costo),
    onfocus: () => el.select(),
    oninput: () => { el.classList.toggle('mal', Number.isNaN(el.leer())); alCambiar?.(el.leer()); },
    onblur: () => { if (!Number.isNaN(el.leer())) el.value = paraEscribir(el.leer(), costo); },
    ...props,
  });
  el.leer = () => {
    const n = leer(el.value);
    return n !== null && (n < 0 || (!decimales && n % 1)) ? NaN : n;
  };
  el.poner = (n) => { el.value = paraEscribir(n, costo); el.classList.remove('mal'); };
  return el;
}

export function elegir(opciones, valor, props) {
  const s = h('select', props, opciones.map(([v, nombre]) => h('option', { value: v }, nombre)));
  s.value = valor ?? '';
  return s;
}

/** Caixa ou bolinha de marcar, com o texto que a explica. */
export const opcion = (props, titulo, ayuda) =>
  h('label.opcion', null, props instanceof Node ? props : h('input', props), h('span', null, titulo, ayuda && h('small', null, ayuda)));

/** Formulário que trava o botão, envia e escreve entre os campos e o pé o que falhou. */
export function formar(boton, enviar, campos, pie = boton, props = {}) {
  const error = h('p.error', { hidden: true, role: 'alert' });
  return h('form', {
    noValidate: true,
    ...props,
    onsubmit: (ev) => {
      ev.preventDefault();
      return intentar(boton, () => { error.hidden = true; return enviar(); }, t('Un momento…'), (e) => {
        error.textContent = esperada(e).message;
        error.hidden = false;
      });
    },
  }, campos, error, pie);
}

/** Formulário em diálogo. Só fecha quando o servidor aceita. */
export function formulario(titulo, campos, valores, guardar, boton = t('Guardar')) {
  return dialogo(titulo, (cerrar) => {
    const controles = {}, btn = h('button.principal', { type: 'submit' }, boton);
    const enviar = async () => {
      const datos = {};
      for (const [k, c] of Object.entries(controles)) {
        datos[k] = c.leer ? c.leer() : c.type === 'checkbox' ? c.checked : c.value;
        if (Number.isNaN(datos[k])) { c.focus(); throw new Falla(t('Revisa el número.')); }
      }
      cerrar(await guardar(datos));
    };
    return formar(btn, enviar, campos.map((c) => {
      const v = valores?.[c.k] ?? c.inicial;
      if (c.si_no) {
        controles[c.k] = h('input', { type: 'checkbox', checked: v ?? false });
        return opcion(controles[c.k], c.nombre, c.ayuda);
      }
      controles[c.k] = c.numero ? numero(v) : c.opciones ? elegir(c.opciones, v)
        : h('input', { type: c.tipo || 'text', value: v ?? '', autocomplete: c.auto || 'off', inputMode: c.teclado || '', maxLength: c.maximo || 160 });
      return campo(c.nombre, controles[c.k], c.ayuda);
    }), h('div.botones', null, h('button', { onclick: () => cerrar() }, t('Cancelar')), btn));
  });
}
