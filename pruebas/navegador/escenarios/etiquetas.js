// Etiquetas: o que se imprime se lê de volta com o leitor de verdade, e cada folha tem as medidas do papel.
const { abrir, ana, ok, correr } = require('../base');
const { CODIGO, producto, documentos } = require('../pasos');

const ETIQUETA = '.vista .etiqueta';
const PT_POR_MM = 72 / 25.4;

/** Lê códigos dentro de uma imagem, com a mesma biblioteca que a câmera do iPhone usa. */
const leerFoto = (p, png) => p.evaluate(async (base64) => {
  const LIB = '/lib/zxing-3.1.9/', z = await import(LIB + 'reader/index.js');
  await z.prepareZXingModule({ overrides: { locateFile: (n) => LIB + n }, fireImmediately: true });
  const crudo = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const r = await z.readBarcodes(new Blob([crudo], { type: 'image/png' }), { maxNumberOfSymbols: 1 });
  return r.filter((x) => x.isValid).map((x) => [x.text, x.format])[0];
}, png.toString('base64'));

/** Desenha cada texto e o lê de volta. */
async function idaYVuelta(p) {
  const pares = Array.from({ length: 50 }, (_, i) => String(i * 2).padStart(2, '0') + String(i * 2 + 1).padStart(2, '0')); // todos os símbolos de números
  const letras = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join(''); // e todas as letras
  const casos = ['4006381333931', '0012345678905', '012345678905', '96385074', 'ACE01', 'P0012', 'AB123456', 'A12345B', '123', '78000010000105',
    pares.slice(0, 25).join(''), pares.slice(25).join(''), letras.slice(1, 40), letras.slice(40, 70), letras.slice(70) + '-'];
  const malos = [];
  for (const texto of casos) {
    const puesto = await p.evaluate(async (x) => {
      const { dibujarBarras } = await import('/base/barras.js');
      document.getElementById('prueba')?.remove();
      const caja = document.createElement('div'), svg = dibujarBarras(x, 900);
      caja.id = 'prueba';
      caja.style.cssText = 'position:fixed;inset:0;z-index:99;background:#fff;padding:40px 0';
      if (!svg) return false;
      svg.style.cssText = 'display:block;height:90px;width:100%;fill:#000';
      caja.append(svg);
      document.body.append(caja);
      return true;
    }, texto);
    const leido = puesto && await leerFoto(p, await p.locator('#prueba').screenshot());
    const vale = [texto, '0' + texto, texto.replace(/^0/, '')].includes(leido?.[0]);
    if (!vale) malos.push([texto, leido]);
  }
  await p.evaluate(() => document.getElementById('prueba')?.remove());
  ok('todo código desenhado se lê igual', !malos.length, malos);
  const nada = await p.evaluate(async () => {
    const { dibujarBarras, anchosDe } = await import('/base/barras.js');
    return [anchosDe('CAÑERÍA'), dibujarBarras('X'.repeat(40), 47)];
  });
  ok('sem jeito de ler, não desenha', nada.every((x) => x === null), nada);
}

/** Páginas do PDF e a sua medida em milímetros. */
async function hojas(p) {
  const pdf = (await p.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
  const [, ancho, alto] = pdf.match(/\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)/);
  return { cuantas: (pdf.match(/\/Type\s*\/Page\b/g) || []).length, medida: [ancho, alto].map((x) => Math.round(x / PT_POR_MM)) };
}

async function tamanos(p) {
  await p.ir('mas/etiquetas');
  await p.leer(CODIGO.aceite);
  await p.leer(CODIGO.aceite);
  await p.leer(CODIGO.cinta);
  ok('cada leitura é uma etiqueta', await p.locator(ETIQUETA).count() === 3 && /3 etiquetas/.test(await p.texto('.pie')), await p.texto('.pie'));
  ok('nome, código e preço', /Aceite 1 L 780000100001 \$1\.990/.test(await p.texto(`${ETIQUETA}:has-text("Aceite") >> nth=0`)), await p.texto(ETIQUETA));
  await p.locator('.fila:has-text("Aceite") .cuenta input').fill('32');
  await p.foto('pantalla');
  for (const [modelo, cuantas, medida] of [['rollo50', 33, [50, 25]], ['rollo100', 33, [100, 50]], ['carta', 2, [216, 279]]]) {
    await p.selectOption('.etiquetas .papel select', modelo);
    const h = await hojas(p);
    ok(`${modelo}: folhas e medida`, h.cuantas === cuantas && String(h.medida) === String(medida), h);
    const una = p.locator(`${ETIQUETA}:has-text("Aceite")`).first();
    const leido = await leerFoto(p, await una.screenshot());
    ok(`${modelo}: a etiqueta se lê`, leido?.[0] === CODIGO.aceite, leido);
    await p.foto(modelo);
  }
  await p.uncheck('.etiquetas .papel input[type=checkbox]');
  ok('sem preço', !/\$/.test(await p.texto(ETIQUETA)));
  await p.reload();
  await p.waitForSelector('.etiquetas');
  ok('lembra o tamanho e o preço', await p.inputValue('.etiquetas .papel select') === 'carta' && !await p.isChecked('.etiquetas .papel input[type=checkbox]'));
}

async function desdeOtrasPantallas(p) {
  const pega = await producto(p, 'pegamento');
  await p.ir('productos/' + pega.id);
  await p.click('a:has-text("Imprimir etiquetas")');
  await p.waitForSelector(ETIQUETA);
  ok('da ficha vem o produto', /Pegamento/.test(await p.texto('.etiquetas .lista')) && !p.url().includes('agregar'), p.url());
  const entrada = (await documentos(p, 'tipo=ENTRADA')).find((d) => d.tipo === 'ENTRADA' && d.productos > 1 && !d.pendiente);
  await p.ir('documentos/' + entrada.id);
  await p.click('a:has-text("Imprimir etiquetas")');
  await p.waitForSelector(ETIQUETA);
  const d = await p.api('GET', 'documentos/' + entrada.id), llegaron = d.lineas.reduce((s, x) => s + x.hecha, 0);
  ok('da entrada vêm tantas quantas chegaram', await p.locator(ETIQUETA).count() === llegaron, [await p.locator(ETIQUETA).count(), llegaron]);
}

async function loQueNoCabe(p) {
  const raro = await p.api('POST', 'productos', { nombre: 'Codo de cañería', sku: 'CAÑERÍA-1', precio: 990 });
  const largo = await p.api('POST', 'productos', { nombre: 'Un nombre larguísimo que no termina nunca y sigue en otra línea más', sku: 'LARGO-' + 'X'.repeat(30), precio: 1234567 });
  await p.reload();
  await p.espera(900);
  await p.selectOption('.etiquetas .papel select', 'rollo50');
  for (const x of [raro, largo]) {
    await p.leer(x.sku);
    ok(`avisa que sai sem barras: ${x.sku.slice(0, 9)}`, /Sale sin barras/.test(await p.texto(`.fila:has-text("${x.nombre}")`)), await p.texto('.etiquetas .lista'));
  }
  await p.foto('sin-barras');
  await p.locator('.etiquetas .lista .cuenta input').first().fill('2000');
  ok('tem um limite', /hasta 1\.000/.test(await p.texto('.errores')) && await p.isDisabled('.pie .principal'), await p.texto('.pie'));
}

correr(async () => {
  const p = await abrir(ana, { ancho: 1280, deviceScaleFactor: 3 }); // quase os pontos de uma impressora de etiquetas
  await idaYVuelta(p);
  await tamanos(p);
  await desdeOtrasPantallas(p);
  await loQueNoCabe(p);
  const cel = await abrir(ana, { ancho: 390 });
  await cel.ir('mas/etiquetas?agregar=' + (await producto(cel, 'aceite')).id);
  await cel.foto('celular');
  ok('no celular não sai da tela', await cel.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});
