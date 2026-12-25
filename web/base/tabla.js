// Uma lista que no PC é tabela e no celular é ficha. O HTML é o mesmo: quem muda é o CSS.
import { h } from './elementos.js';

/**
 * `columnas`: [título, valor(x), classe, largura]. A primeira é o nome da linha.
 * Largura vazia = a do conteúdo. No celular as de classe «fin» ficam à direita e as outras embaixo do nome. «numero» alinha à direita; «solo-pc» e «solo-movil» se explicam sós.
 * `alAbrir(x)`: os atributos da linha. Com `href` é um enlace, com `onclick` um botão.
 */
export function tabla(columnas, alAbrir = () => ({})) {
  const esFin = ([,, clase = '']) => /\bfin\b/.test(clase);
  const [nombre, ...resto] = columnas, medio = resto.filter((c) => !esFin(c)), fin = resto.filter(esFin);
  const orden = [nombre, ...medio, ...fin].filter(([,, clase = '']) => !/\bsolo-movil\b/.test(clase));
  const nodo = h('div.lista.tabla', null,
    h('div.titulos', { 'aria-hidden': 'true' }, orden.map(([titulo,, clase]) => h('span', { class: clase }, titulo))));
  nodo.style.setProperty('--cols', orden.map(([,,, ancho = 'minmax(0, auto)']) => ancho).join(' '));
  const celda = (x) => ([, valor, clase]) => h('span', { class: clase }, valor(x));
  const fila = (x) => {
    const props = alAbrir(x);
    return h(props.href ? 'a.fila' : props.onclick ? 'button.fila' : 'div.fila', props,
      h('span.crece', null, h('b', null, nombre[1](x)), h('small', null, medio.map(celda(x)))), fin.map(celda(x)));
  };
  return { nodo, fila };
}
