// Campo de quantidade de uma tela com leitor.
import { numero } from '../base/formularios.js';
import { redondo } from '../base/formato.js';
import { separarCodigo } from '../local/catalogo.js';

/**
 * Escreve em `objeto[clave]`. Se com o foco aqui se lê um código, ele vai para o campo de leitura e a quantidade fica
 * como estava. `lector()` é o buscador da tela. `alPasar()` é o que faz o Enter depois de uma quantidade de verdade.
 */
export function cantidad(objeto, clave, { unidad, lector, alCambiar, alPasar = () => lector().enfocar(), ...props }) {
  let previa = objeto[clave];
  const cambiar = (n) => { objeto[clave] = n; alCambiar(n); };
  const el = numero(objeto[clave], {
    decimales: unidad !== 'UN',
    alCambiar: cambiar,
    onfocus: () => { previa = objeto[clave]; el.select(); },
    onkeydown: (ev) => {
      if (ev.key !== 'Enter') return;
      ev.preventDefault();
      const s = separarCodigo(el.value);
      if (!s) { alPasar(); return; }
      el.fijar(s.cantidad ?? previa);
      lector().enfocar();
      lector().leer(s.codigo);
    },
    ...props,
  });
  el.fijar = (n) => { el.poner(n); cambiar(n); };
  /** Um a mais ou a menos, sem passar dos limites. */
  el.mover = (d, minimo = 0, maximo = Infinity) => el.fijar(Math.min(maximo, Math.max(minimo, redondo((objeto[clave] || 0) + d))));
  return el;
}
