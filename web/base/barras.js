// Código de barras desenhado: EAN e UPC quando o número é um deles, e Code 128 para todo o resto, como um SKU.
// Um código é um texto de larguras, barra e espaço alternados: «3211» é barra de 3, espaço de 2, barra de 1, espaço de 1.

const EAN = '3211 2221 2122 1411 1132 1231 1114 1312 1213 3112'.split(' ');
// Quais dos 6 primeiros vão ao contrário diz qual é o número 13, que não se desenha.
const PARIDAD = ['000000', '001011', '001101', '001110', '010011', '011001', '011100', '010101', '010110', '011010'];
const C128 = (`212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122
  123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321
  112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123
  311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112
  142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143
  111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232`).split(/\s+/);
const EMPIEZA_B = 104, EMPIEZA_C = 105, A_B = 100, A_C = 99, FIN = '2331112';

const alReves = (x) => [...x].reverse().join('');
/** O último número confirma os outros. */
const cuadraEan = (n) => (10 - ([...n.slice(0, -1)].reverse().reduce((s, x, i) => s + x * (i % 2 ? 1 : 3), 0) % 10)) % 10 === Number(n.at(-1));

function ean(n) {
  const mitad = n.length === 8 ? 4 : 6, [primero, izquierda, derecha] = n.length === 8 ? [0, n.slice(0, 4), n.slice(4)] : [n[0], n.slice(1, 7), n.slice(7)];
  const lado = (x, van) => [...x].map((d, i) => (van[i] === '1' ? alReves(EAN[d]) : EAN[d])).join('');
  return '111' + lado(izquierda, PARIDAD[primero].slice(0, mitad)) + '11111' + lado(derecha, '') + '111';
}

/** Os números vão de dois em dois, que ocupa a metade. As letras, uma a uma. */
function code128(texto) {
  const v = [];
  let conPares = false;
  for (let i = 0; i < texto.length;) {
    const seguidos = texto.slice(i).match(/^\d*/)[0].length;
    if (seguidos >= (conPares ? 2 : 4)) {
      if (!conPares) v.push(v.length ? A_C : EMPIEZA_C);
      conPares = true;
      v.push(Number(texto.slice(i, i += 2)));
    } else {
      if (conPares || !v.length) v.push(v.length ? A_B : EMPIEZA_B);
      conPares = false;
      v.push(texto.charCodeAt(i++) - 32);
    }
  }
  const control = v.reduce((s, x, i) => s + x * (i || 1), 0) % 103;
  return [...v, control].map((x) => C128[x]).join('') + FIN;
}

/** As larguras do código, ou nada se leva uma letra que nenhum leitor entende (ñ, tildes). */
export function anchosDe(codigo) {
  const n = /^\d{12}$/.test(codigo) ? '0' + codigo : codigo; // um UPC é um EAN que começa com zero
  if (/^(\d{8}|\d{13})$/.test(n) && cuadraEan(n)) return ean(n);
  return /^[ -~]+$/.test(codigo) ? code128(codigo) : null;
}

const PUNTO = 0.125, MINIMO = 2, MAXIMO = 4; // mm de um ponto da impressora de etiquetas, e quantos leva a barra mais fina
const CLARO = 10; // barras finas de branco de cada lado: sem isso o leitor não sabe onde começa

/** O código em SVG, no maior tamanho que cabe em `ancho` milímetros. Nada se não cabe de um jeito que se leia. */
export function dibujarBarras(codigo, ancho) {
  const anchos = anchosDe(codigo);
  if (!anchos) return null;
  const total = [...anchos].reduce((s, x) => s + Number(x), 0) + 2 * CLARO;
  const puntos = Math.min(MAXIMO, Math.floor(ancho / total / PUNTO));
  if (puntos < MINIMO) return null;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(svg.namespaceURI, 'path');
  let x = CLARO, d = '';
  [...anchos].forEach((w, i) => { if (i % 2 === 0) d += `M${x} 0h${w}v1h-${w}z`; x += Number(w); });
  p.setAttribute('d', d);
  for (const [k, v] of Object.entries({ viewBox: `0 0 ${total} 1`, width: `${total * puntos * PUNTO}mm`, preserveAspectRatio: 'none', 'shape-rendering': 'crispEdges', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  svg.append(p);
  return svg;
}
