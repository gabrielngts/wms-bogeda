// Acha o texto que aparece na tela sem passar por t(). Só serve com o servidor de copia.js,
// que devolve cada texto traduzido entre duas marcas invisíveis: o que está fora delas ninguém traduziu.
const ABRE = '\u2060';
const CIERRA = '\u2061';

const quitarMarcas = (texto) => texto.replaceAll(ABRE, '').replaceAll(CIERRA, '');

/** Roda dentro da página: olha a tela a cada mudança e chama `anotarSobra(texto, tela)`. */
function mirarPantalla([abre, cierra]) {
  const ATRIBUTOS = ['aria-label', 'title', 'placeholder', 'alt'];
  const vistos = new Set();
  let turno = 0;
  let hondo = 0; // um texto traduzido pode ter outro dentro

  function fueraDeMarcas(texto) {
    let resto = '';
    for (const letra of texto) {
      if (letra === abre) hondo++;
      else if (letra === cierra) hondo--;
      else if (hondo <= 0) resto += letra;
    }
    return resto.trim();
  }
  function solo(texto) {
    hondo = 0;
    return fueraDeMarcas(texto);
  }
  function deLosTextos() {
    const restos = [];
    const paseo = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    // As marcas de um texto podem cair em nós diferentes: `hondo` segue de um nó para o outro.
    hondo = 0;
    while (paseo.nextNode()) {
      const nodo = paseo.currentNode;
      if (!/SCRIPT|STYLE/.test(nodo.parentElement?.tagName)) restos.push(fueraDeMarcas(nodo.data));
    }
    return restos;
  }
  function deLosAtributos() {
    const elementos = [...document.querySelectorAll(ATRIBUTOS.map((x) => `[${x}]`).join())];
    return elementos.flatMap((e) => ATRIBUTOS.map((x) => solo(e.getAttribute(x) || '')));
  }
  function mirar() {
    turno = 0;
    if (!document.body) return;
    const titulo = solo(document.title.replace(' · Bodega', ''));
    for (const resto of [...deLosTextos(), ...deLosAtributos(), titulo]) {
      if (!/\p{L}{2}/u.test(resto) || vistos.has(resto)) continue;
      vistos.add(resto);
      window.anotarSobra(resto, location.hash);
    }
  }
  new MutationObserver(() => { turno ||= setTimeout(mirar, 60); })
    .observe(document, { childList: true, subtree: true, characterData: true, attributes: true });
}

// O que a empresa de exemplo escreveu, e os códigos: não se traduz.
const PROPIO = [
  /^(Bodega|Español|Português|English)$/,
  /^(v\d+\.\d+|[0-9a-f]{7,})$/, // versão e hash
  /^(Ferretería Ana|Central|Local|Dañados|Ana|Luis|Distribuidora Sur|Restaurante El Roble)$/,
  /^Llamar antes de ir$/,
  /^[\w-]+@demo\.cl$/,
  /^(Abarrotes|Electricidad|Aseo|Seguridad|Ferretería|Construcción|Pintura)$/,
  /^(Aceite|Cinta|Cloro|Guantes|Ampolleta|Silicona|Candado|Pila|Cemento|Brocha|Pegamento) .*$/,
  /^[A-ZÑ]{3}\d\d$/, // SKU
  /^L-\d+$/, // lote
  /^[A-Z0-9]{4}-[A-Z0-9]{4}$/, // instalação
  /^[A-F0-9]{6}$/, // sessão
  /^\d+ de \w+(, \d\d:\d\d)?$/, // data por extenso
  /^(Esc|(Alt|Ctrl)\+\w+)$/, // tecla
];
const tienePalabras = (texto) => /\p{L}{2}/u.test(texto);
/** Um resto pode juntar vários dados: «Ferretería Ana · 210 · 14:10». */
const esPropio = (texto) => texto.split(/\s*[·→]\s*/)
  .every((x) => !tienePalabras(x) || PROPIO.some((forma) => forma.test(x)));

const sobras = new Map();

async function espiar(contexto) {
  await contexto.exposeBinding('anotarSobra', (_, texto, pantalla) => {
    if (!sobras.has(texto)) sobras.set(texto, pantalla);
  });
  await contexto.addInitScript(mirarPantalla, [ABRE, CIERRA]);
}

/** [tela, texto] do que falta traduzir. */
const faltaTraducir = () =>
  [...sobras].filter(([texto]) => !esPropio(texto)).map(([texto, pantalla]) => [pantalla, texto]);

module.exports = { ABRE, CIERRA, quitarMarcas, espiar, faltaTraducir };
