// O consultor: se pergunta como se fala, e o servidor responde com os dados de agora ou com o passo a passo.
import { intentar } from '../base/avisos.js';
import { h, icono } from '../base/elementos.js';
import { estado } from '../base/estado.js';
import { t } from '../base/idioma.js';
import { cabeza, par } from '../base/partes.js';
import { api } from '../base/servidor.js';

// A conversa segue enquanto a aba não se fecha: ir ver um produto e voltar não a apaga.
let charla = { de: null, dicho: [] };

const trozos = (linea) => linea.split(/(\*\*.+?\*\*|`.+?`)/).map((x) =>
  x.startsWith('**') ? h('b', null, x.slice(2, -2)) : x.startsWith('`') ? h('code', null, x.slice(1, -1)) : x);
/** O texto de ayuda/: parágrafos, passos numerados e listas. */
const pasos = (texto) => texto.split('\n\n').map((parte) => {
  const lista = /^1\. /.test(parte) ? 'ol' : parte.startsWith('- ') ? 'ul' : '';
  return lista ? h(lista, null, parte.split('\n').map((x) => h('li', null, trozos(x.replace(/^(\d+\.|-) /, ''))))) : h('p', null, trozos(parte));
});

export async function consultor({ q }) {
  if (charla.de !== estado.usuario.id) charla = { de: estado.usuario.id, dicho: [] };
  const papel = h('div.charla', { role: 'log', 'aria-live': 'polite' });
  const campo = h('input', { type: 'text', maxLength: 200, placeholder: t('Escribe tu pregunta'), 'aria-label': t('Escribe tu pregunta'), autocomplete: 'off', enterKeyHint: 'send', data: { foco: '' } });
  const btn = h('button.principal', { type: 'submit' }, t('Preguntar'));

  const opciones = (lista) => h('div.opciones', null, lista.map((o) =>
    h('button', { onclick: () => preguntar(o.pregunta, o) }, h('span', null, o.texto), o.detalle && h('b', null, o.detalle))));
  const respuesta = (r) => h('div.papel.respuesta', null,
    h('p.dicho', null, r.texto),
    r.nota && h('p.nota', null, r.nota),
    (r.datos || []).map(([nombre, valor]) => par(nombre, valor)),
    r.pasos && h('div.pasos', null, pasos(r.pasos)),
    r.opciones?.length > 0 && opciones(r.opciones),
    r.enlaces?.length > 0 && h('div.botones', null, r.enlaces.map(([ruta, nombre]) => h('a.boton', { href: '#/' + ruta }, nombre))));
  const decir = ({ pregunta, r }) => {
    const nodo = h('div.turno', null, h('p.pregunta', null, pregunta), respuesta(r));
    papel.append(nodo);
    return nodo;
  };

  /** `opcion`: o que se tocou numa lista. Se é um produto, a pergunta é a mesma e só faltava saber qual. */
  const preguntar = (texto, { texto: nombre, producto } = {}) => intentar(btn, async () => {
    const ultima = charla.dicho.at(-1), p = new URLSearchParams({ q: texto });
    if (ultima) p.set('antes', ultima.texto);
    if (producto || ultima?.r.producto) p.set('producto', producto || ultima.r.producto);
    if (producto) p.set('elegido', '1');
    const r = await api('GET', 'consultor?' + p);
    charla.dicho.push({ texto, pregunta: producto ? nombre : texto, r });
    campo.value = '';
    decir(charla.dicho.at(-1)).scrollIntoView({ block: 'start', behavior: 'smooth' });
  });

  const deAqui = q.get('de') || '';
  if (deAqui || !charla.dicho.length) {
    const { opciones: lista } = await api('GET', 'consultor?' + new URLSearchParams({ pantalla: deAqui }));
    papel.append(h('div.papel.respuesta', null, h('p.dicho', null, t('Pregunta como hablas: por un producto, por tus ventas o cómo se hace algo.')), opciones(lista)));
  }
  charla.dicho.forEach(decir);
  return h('div.consultor', null, cabeza(t('Consultor'), { dibujo: 'consultor' }), papel,
    h('form.pie', { onsubmit: (ev) => { ev.preventDefault(); if (campo.value.trim()) preguntar(campo.value.trim()); } },
      h('div.buscador', null, icono('consultor'), campo), h('div.botones', null, btn)));
}
