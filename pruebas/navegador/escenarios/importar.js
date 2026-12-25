// Importar de arquivo ou tabela colada: contatos, compras, vendas e produtos. E só comparar. No PC e no celular.
const { abrir, ana, ok, correr } = require('../base');
const { producto, ficha, en } = require('../pasos');

const PASOS = '.importar .pasos';
const IMPORTAR = `${PASOS} button.principal`;
const FECHA = '.importar input[type=date]';

const listo = async (p) => {
  await p.click(IMPORTAR);
  await p.waitForSelector('.importar .hecho');
  return p.texto('.importar .hecho');
};
const elegirTipo = (p, tipo) => p.check(`.importar input[value=${tipo}]`);

async function pegar(p, filas) {
  await p.fill('.importar textarea', filas.map((x) => x.join('\t')).join('\n') + '\n');
  await p.espera(700);
  return p.texto(PASOS);
}
async function subir(p, nombre, contenido) {
  await p.setInputFiles('#archivo', { name: nombre, mimeType: 'text/plain', buffer: Buffer.from(contenido) });
  await p.espera(700);
  return p.texto(PASOS);
}

async function contactos(p, marca) {
  await p.ir('mas/importar');
  await elegirTipo(p, 'contactos');
  const papel = p.locator('.importar .papel select').first();
  ok(`${marca} contatos: sem data, com papel`, await papel.isVisible() && !await p.isVisible(FECHA));
  const sinPapel = await pegar(p, [
    ['Razón social', 'R.U.T.', 'Fono'],
    [`Uno ${marca}`, '', '+56 9'],
    [`Dos ${marca}`, '', ''],
  ]);
  ok(`${marca} sem papel: as duas com problema`, /2 filas con problemas/.test(sinPapel), sinPapel);
  await papel.selectOption('proveedor');
  await p.espera(700);
  const conPapel = await p.texto(PASOS);
  ok(`${marca} papel dito: 2 novos`, /Contactos nuevos\s*2/.test(conPapel), conPapel);
  await p.foto(`contactos-${marca}`);
  const hecho = await listo(p);
  ok(`${marca} importa 2 contatos`, /2 contactos importados/.test(hecho), hecho);
}

async function compras(p, marca) {
  await p.ir('mas/importar');
  await elegirTipo(p, 'compras');
  const factura = (n) => [
    ['codigo', 'cantidad', 'costo', 'Quién', 'externo'],
    ['ACE01', '10', '1.150,5', `Uno ${marca}`, `${marca}-${n}`],
    ['BRO10', '4', '4000', `Uno ${marca}`, `${marca}-${n}`],
    ['NOEXISTE', '4', '4000', '', '9'],
  ];
  const deQuien = p.locator('.importar .columnas select').nth(3);
  const elegida = () => deQuien.evaluate((s) => s.selectedOptions[0].textContent);
  await pegar(p, factura(1));
  ok(`${marca} título desconhecido fica sem ligar`, await deQuien.inputValue() === '', await elegida());
  await deQuien.selectOption({ label: 'Quién' });
  await p.espera(700);
  const resumen = await p.texto(PASOS);
  ok(`${marca} uma compra`, /Compras por registrar\s*1/.test(resumen), resumen);
  ok(`${marca} uma linha com problema`, /1 fila con problemas/.test(resumen), resumen);
  await p.foto(`compras-${marca}`);
  const hecho = await listo(p);
  ok(`${marca} registra as 2 linhas boas`, /2 filas registradas/.test(hecho), hecho);
  ok(`${marca} diz como importar a que faltou`, /otro archivo solo con esas filas/.test(hecho), hecho);
  ok(`${marca} leva ao documento`, await p.locator('.importar .hecho a').count() === 1);
  const [titulos, buena] = factura(3);
  const incompleta = await pegar(p, [titulos, buena, ['NOEXISTE', '4', '4000', ...buena.slice(3)]]);
  const fuera = /otra fila de la misma factura/.test(incompleta);
  ok(`${marca} uma linha ruim deixa a fatura inteira de fora`, fuera, incompleta);
  await pegar(p, factura(2));
  ok(`${marca} lembra a coluna escolhida`, await elegida() === 'Quién', await elegida());
  const repetida = await pegar(p, factura(1));
  ok(`${marca} a mesma fatura não entra de novo`, /1 factura ya se registró/.test(repetida), repetida);
  ok(`${marca} e não há o que importar`, await p.isDisabled(IMPORTAR));
}

async function ventas(p, marca) {
  await p.ir('mas/importar');
  await elegirTipo(p, 'ventas');
  ok(`${marca} vendas pedem data`, await p.isVisible(FECHA));
  await pegar(p, [['sku', 'cantidad'], ['ACE01', marca === 'pc' ? '2' : '3']]);
  const hecho = await listo(p);
  ok(`${marca} desconta a venda`, /1 venta descontada/.test(hecho), hecho);
}

async function ventasDeArchivo(p) {
  await p.ir('mas/importar');
  await elegirTipo(p, 'ventas');
  const csv = (...filas) => ['codigo;cantidad;precio;boleta', ...filas].join('\n') + '\n';
  const conError = await subir(p, 'v.csv', csv('ACE01;1;1990;B1', 'NADA;1;10;B2'));
  ok('vendas de arquivo: resumo', /Ventas por importar/.test(conError), conError);
  ok('vendas de arquivo: avisa que esse dia já tem vendas', /Ya importaste ventas de este día/.test(conError), conError);
  ok('vendas de arquivo: aponta a linha ruim', /1 fila con problemas/.test(conError), conError);
  await subir(p, 'v.csv', csv('ACE01;1;1990;B1'));
  const hecho = await listo(p);
  ok('vendas de arquivo: descontadas', /descontada/.test(hecho), hecho);
}

async function productosConStock(p) {
  await p.ir('mas/importar');
  await elegirTipo(p, 'productos');
  const csv = 'SKU;Nombre;Precio;Stock;Costo\nIMP1;Tornillo 2 pulgadas;50;200;20\nIMP2;Tuerca;30;abc;10\n';
  const pasos = await subir(p, 'p.csv', csv);
  ok('produtos: aponta o número que não se lê', /1 fila con problemas/.test(pasos), pasos);
  await p.foto('productos');
  await listo(p);
  const tornillo = await producto(p, 'tornillo');
  ok('produtos: importado com estoque', tornillo.disponible === 200, tornillo);
}

/** O Excel guarda «Texto Unicode» em UTF-16, com marca no começo. */
async function productosEnUtf16(p) {
  await p.ir('mas/importar');
  await elegirTipo(p, 'productos');
  const MARCA_UTF16 = Buffer.from([0xff, 0xfe]);
  const texto = Buffer.from('nombre\tsku\tprecio\nÑandú de adorno\t0077\t1.990\n', 'utf16le');
  const pasos = await subir(p, 'unicode.txt', Buffer.concat([MARCA_UTF16, texto]));
  ok('UTF-16 lido com ñ', /Ñandú/.test(pasos), pasos);
  await listo(p);
  const nandu = await producto(p, 'ñandú');
  ok('SKU com zeros à esquerda', nandu?.sku === '0077', nandu);
}

/** Uma planilha ao lado do estoque: nada muda, e o que não calza leva à ficha. */
async function comparar(p, marca) {
  const aceite = await ficha(p, 'aceite'), candado = await ficha(p, 'candado');
  const hay = en(aceite, 'Central').fisico;
  await p.ir('mas/importar');
  await elegirTipo(p, 'comparar');
  const resumen = await pegar(p, [['codigo', 'stock', 'nombre'], [aceite.sku, String(hay + 4), ''], [candado.sku, String(en(candado, 'Central').fisico), ''], ['X-99', '3', 'Martillo']]);
  ok(`${marca} conta cada grupo`, /Cuadran 1 No cuadran 1 Solo en la planilla 1 Solo en la app \d+/.test(resumen), resumen);
  ok(`${marca} diz o que há de cada lado`, resumen.includes(`planilla ${hay + 4} · app ${hay} −4`), resumen);
  ok(`${marca} o que o app não conhece`, /Martillo X-99 · planilla 3 −3/.test(resumen), resumen);
  ok(`${marca} não oferece importar`, await p.locator(IMPORTAR).count() === 0);
  await p.foto(`comparar-${marca}`);
  const [descarga] = await Promise.all([p.waitForEvent('download'), p.click(`${PASOS} button:has-text("Bajar en Excel")`)]);
  ok(`${marca} se baixa em Excel`, /^Comparación .*\.xlsx$/.test(descarga.suggestedFilename()), descarga.suggestedFilename());
  await p.click(`${PASOS} a.fila >> nth=0`);
  await p.waitForSelector('.ficha');
  ok(`${marca} leva à ficha`, p.url().endsWith('/productos/' + aceite.id), p.url());
  ok(`${marca} o estoque não mudou`, en(await ficha(p, 'aceite'), 'Central').fisico === hay);
}

correr(async () => {
  for (const [marca, ancho] of [['pc', 1280], ['celular', 390]]) {
    const p = await abrir(ana, { ancho });
    await contactos(p, marca);
    await compras(p, marca);
    await ventas(p, marca);
    await comparar(p, marca);
    if (marca === 'pc') {
      await ventasDeArchivo(p);
      await productosConStock(p);
      await productosEnUtf16(p);
    }
    await p.fin();
  }
});
