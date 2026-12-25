// Informes: filtrar, ordenar, buscar, baixar, imprimir, personalizar, copiar o endereço e o que vê cada perfil.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { abrir, ana, luis, clave, ok, correr } = require('../base');
const { python } = require('../entorno');
const { DIALOGO, fecha, correoNuevo, responder } = require('../pasos');

const TARJETAS = '.informes .lista > *';
const FILAS = '.hoja tbody tr';
const NOMBRE = `${DIALOGO} input[maxlength="60"]`;
const FILAS_DE_PRODUCTOS = 11 + 1; // os da empresa de exemplo e o título
const CONTAR_FILAS = 'import sys, openpyxl; print(openpyxl.load_workbook(sys.argv[1]).active.max_row)';

const accion = (p, nombre) => p.click(`.cabeza .acciones button:has-text("${nombre}")`);
const columnas = (p) => p.locator('.hoja th').evaluateAll((ths) => ths.map((x) => x.textContent));

/** Espera a folha terminar de carregar. */
async function quieto(p) {
  await p.waitForSelector('[aria-busy]', { state: 'detached' });
  await p.espera(150);
}
/** No celular os filtros ficam numa gaveta. */
async function abrirFiltros(p) {
  const gaveta = p.locator('.barra-informe button');
  if (await gaveta.isVisible() && !await p.locator('.lado.abierto').count()) await gaveta.click();
}
async function aplicar(p) {
  await p.click('.lado button[type=submit]');
  await p.espera(300);
  await quieto(p);
}
async function buscarEnLaHoja(p, q) {
  await p.fill('.barra-informe input', q);
  await p.espera(400);
  await quieto(p);
}

async function lista(p, marca) {
  await p.ir('informes');
  const cuantos = () => p.locator(TARJETAS).count();
  ok(`${marca} lista os 15`, await cuantos() === 15, await cuantos());
  await p.fill('.informes input[type=search]', 'merma');
  await p.espera(100);
  ok(`${marca} busca acha 1`, await cuantos() === 1, await cuantos());
  await p.fill('.informes input[type=search]', '');
  await p.click('.lateral button:has-text("Ventas")');
  await p.espera(100);
  ok(`${marca} categoria filtra`, await cuantos() === 3, await cuantos());
  ok(`${marca} categoria no endereço`, p.url().endsWith('?ver=ventas'), p.url());
  await p.click('.lateral button:has-text("Míos")');
  await p.espera(100);
  const vacio = await p.texto('.informes .vacio');
  ok(`${marca} míos vazio explica`, /Personalizar/.test(vacio), vacio);
}

/** No celular a folha não tem títulos para apertar. */
async function ordenar(p) {
  await p.ir('informes/ventas_producto');
  const vendidas = '.hoja th button:has-text("Vendidas")';
  await p.click(vendidas);
  await quieto(p);
  const textos = await p.locator(`${FILAS} td:nth-child(4)`).allInnerTexts();
  const numeros = textos.map((x) => Number(x.replaceAll('.', '').replace(',', '.')));
  ok('ordem de maior a menor', numeros.every((x, i) => !i || numeros[i - 1] >= x), numeros);
  ok('ordem no endereço', /orden=-/.test(p.url()), p.url());
  await p.click(vendidas);
  await quieto(p);
  ok('segundo toque inverte', await p.locator('.hoja th[aria-sort=ascending]').count() === 1);
}

async function filtrar(p, marca) {
  await p.ir('informes/ventas_producto');
  const todas = await p.locator(FILAS).count();
  ok(`${marca} o informe tem linhas`, todas > 3, todas);
  await buscarEnLaHoja(p, 'cemen');
  ok(`${marca} busca no resultado`, await p.locator(FILAS).count() === 1 && /q=cemen/.test(p.url()), p.url());
  await buscarEnLaHoja(p, '');
  await abrirFiltros(p);
  await p.locator('.lado').getByLabel('Categoría').selectOption({ label: 'Electricidad' });
  await aplicar(p);
  const pocas = await p.locator(FILAS).count();
  ok(`${marca} filtro de categoria`, pocas > 0 && pocas < todas, [todas, pocas]);
}

async function elegirFechas(p, marca) {
  const [desde, hasta] = ['.periodo input >> nth=0', '.periodo input >> nth=1'];
  await abrirFiltros(p);
  await p.selectOption('.periodo select', { index: await p.locator('.periodo select option').count() - 1 });
  ok(`${marca} aparecem as duas datas`, await p.isVisible(desde) && await p.isVisible(hasta));
  const buena = p.url();
  await p.fill(desde, fecha(-5));
  await p.fill(hasta, fecha(-24));
  await p.click('.lado button[type=submit]');
  await p.espera(400);
  ok(`${marca} datas trocadas avisam`, /primera fecha/.test(await p.texto('#avisos')), await p.texto('#avisos'));
  ok(`${marca} e o endereço não muda`, p.url() === buena, p.url());
  await abrirFiltros(p);
  await p.fill(desde, fecha(-24));
  await p.fill(hasta, fecha(0));
  await aplicar(p);
  ok(`${marca} período livre no endereço`, p.url().includes(`${fecha(-24)}_${fecha(0)}`), p.url());
  const hoja = await p.texto('.hoja');
  await p.reload();
  await p.waitForSelector('.hoja');
  ok(`${marca} recarregar mostra o mesmo`, await p.texto('.hoja') === hoja);
}

function contarFilas(archivo) {
  if (archivo.endsWith('.xlsx')) return Number(python('-c', CONTAR_FILAS, archivo));
  return fs.readFileSync(archivo, 'utf8').trim().split('\n').length;
}
async function descargar(p, marca) {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'informes-'));
  await p.ir('informes/productos');
  for (const [boton, extension] of [['Excel', 'xlsx'], ['CSV', 'csv'], ['tabulaciones', 'txt']]) {
    await accion(p, 'Exportar');
    const [descarga] = await Promise.all([p.waitForEvent('download'), responder(p, boton)]);
    const nombre = descarga.suggestedFilename();
    const archivo = path.join(carpeta, `baja.${extension}`);
    await descarga.saveAs(archivo);
    const filas = contarFilas(archivo);
    const bien = nombre.endsWith('.' + extension) && filas === FILAS_DE_PRODUCTOS;
    ok(`${marca} baixa ${extension}`, bien, [nombre, filas]);
    await p.espera(200);
  }
  const titulos = fs.readFileSync(path.join(carpeta, 'baja.csv'), 'utf8').split('\n')[0];
  ok(`${marca} csv com acentos`, /Código de barra/.test(titulos), titulos);
  fs.rmSync(carpeta, { recursive: true });
}

async function imprimir(p, marca) {
  await p.evaluate(() => {
    window.impresiones = 0;
    window.print = () => { window.impresiones++; };
  });
  await accion(p, 'Exportar');
  await responder(p, 'PDF');
  await p.espera(200);
  ok(`${marca} imprimir chama a impressora`, await p.evaluate(() => window.impresiones) === 1);
}

/** Tira o código de barra e sobe o SKU: só para ver, e depois salvo com nome. Devolve o endereço do salvo. */
async function personalizar(p, marca) {
  const cambiadas = async () => {
    const nombres = await columnas(p);
    return [nombres[1] === 'SKU' && !nombres.includes('Código de barra'), nombres];
  };
  await p.ir('informes/productos');
  await accion(p, 'Personalizar');
  await p.uncheck('.columnas-informe > div:nth-child(2) input');
  await p.click('.columnas-informe > div:nth-child(3) .sube');
  await responder(p, 'Solo ver');
  await quieto(p);
  ok(`${marca} só ver muda as colunas`, ...await cambiadas());
  ok(`${marca} só ver fica no endereço`, /columnas=/.test(p.url()), p.url());
  await accion(p, 'Personalizar');
  await responder(p, 'Guardar');
  await p.espera(300);
  ok(`${marca} sem nome avisa e não fecha`, /nombre/i.test(await p.texto(DIALOGO)), await p.texto('body'));
  await p.fill(NOMBRE, `Mi lista ${marca}`);
  await responder(p, 'Guardar');
  await p.espera(700);
  const titulo = await p.texto('.cabeza');
  ok(`${marca} salvo abre o novo`, titulo.includes(`Mi lista ${marca}`), titulo);
  ok(`${marca} com as mesmas colunas`, ...await cambiadas());
  return p.url();
}

async function juntarPorCategoria(p, marca) {
  await p.ir('informes/ventas_producto');
  await accion(p, 'Personalizar');
  for (const columna of await p.locator('.columnas-informe > div:visible').all()) {
    const queda = /Categoría|Vendidas|Venta con IVA/.test(await columna.innerText());
    await columna.locator('input').setChecked(queda);
  }
  await p.check(`${DIALOGO} .opcion:has-text("Juntar") input`);
  await p.fill(NOMBRE, `Por categoría ${marca}`);
  await responder(p, 'Guardar');
  await p.espera(700);
  const categorias = await p.locator(`${FILAS} td:first-child`).allInnerTexts();
  const repetidas = new Set(categorias).size !== categorias.length;
  ok(`${marca} uma linha por categoria`, categorias.length > 1 && !repetidas, categorias);
}

async function volverAlMio(p, mio) {
  await p.goto(mio);
  await p.waitForSelector('.hoja');
  await p.espera(400);
  await accion(p, 'Personalizar');
}
async function cambiarElMio(p, marca, mio) {
  await volverAlMio(p, mio);
  await p.fill(NOMBRE, `Otra ${marca}`);
  await p.click(`${DIALOGO} .botones button.principal`);
  await p.espera(700);
  ok(`${marca} guardar por cima troca o nome`, (await p.texto('.cabeza')).includes(`Otra ${marca}`));
  await p.ir('informes?ver=mios');
  ok(`${marca} aparecem 2 meus`, await p.locator(TARJETAS).count() === 2, await p.texto('.informes'));
}
async function borrarElMio(p, marca, mio) {
  await volverAlMio(p, mio);
  await responder(p, 'Borrar este informe');
  await p.espera(300);
  ok(`${marca} pergunta antes de apagar`, /¿Borrar/.test(await p.texto(DIALOGO)), await p.texto(DIALOGO));
  await p.locator(`${DIALOGO} button:has-text("Borrar")`).last().click();
  await p.espera(700);
  ok(`${marca} apagado some da lista`, await p.locator(TARJETAS).count() === 1, await p.texto('.informes'));
  await p.goto(mio);
  await p.espera(600);
  const explica = await p.texto('#contenido');
  ok(`${marca} endereço apagado explica`, /no existe/.test(explica), explica);
}

async function exportarDesdeLasListas(p, marca) {
  await p.ir('productos?filtro=bajo');
  await p.click('a:has-text("Exportar")');
  await p.waitForSelector('.hoja, .informe .vacio');
  const bajos = (await p.api('GET', 'productos?filtro=bajo')).filas.length;
  const filas = await p.locator(FILAS).count();
  const enProductos = /#\/informes\/productos\?/.test(p.url());
  ok(`${marca} a lista de produtos leva o filtro`, enProductos && filas === bajos, [p.url(), filas, bajos]);
  await p.ir('documentos');
  await p.click('a:has-text("Exportar")');
  await p.waitForSelector('.hoja');
  ok(`${marca} a lista de documentos abre o informe`, await p.locator(FILAS).count() > 5);
  await p.click('.hoja tbody a >> nth=0');
  await p.espera(500);
  ok(`${marca} a linha leva à ficha`, /#\/(documentos|productos)\/\d+/.test(p.url()), p.url());
}

async function direccionesRaras(p, marca) {
  const raras = [
    'nada', 'ventas_producto?columnas=clave', 'ventas_producto?orden=1;drop', "ventas_producto?categoria=1' or 1=1",
  ];
  for (const rara of raras) {
    await p.ir('');
    await p.ir('informes/' + rara);
    const texto = await p.texto('#contenido');
    const roto = texto.length < 5 || /undefined|Traceback|SELECT/.test(texto);
    ok(`${marca} endereço errado não quebra: ${rara}`, !roto, texto);
  }
}

/** Deixa a conta como estava: a volta seguinte conta os informes próprios. */
async function borrarLosPropios(p) {
  const { filas } = await p.api('GET', 'informes');
  for (const { clave: cual } of filas.filter((x) => x.mio)) await p.api('DELETE', 'informes/' + cual);
}

async function loQueVeBodega() {
  const p = await abrir(luis, { ancho: 1280 });
  await p.ir('informes');
  const suyos = await p.texto('.informes .lista');
  ok('Bodega vê Merma', /Merma/.test(suyos), suyos);
  ok('Bodega não vê valor nem vendas', !/Valor del stock|Ventas por|ABC/.test(suyos), suyos);
  const valor = await p.api('GET', 'informes/valor');
  ok('Bodega: informe com custo negado', [403, 404].includes(valor.estado), valor);
  const productos = JSON.stringify(await p.api('GET', 'informes/productos'));
  ok('Bodega: lista sem custo', !productos.toLowerCase().includes('costo'), productos.slice(0, 300));
}
async function loQueVeConsulta(correo) {
  const p = await abrir(correo, { ancho: 1280 });
  await p.ir('informes');
  ok('Consulta vê só 2', await p.locator(TARJETAS).count() === 2, await p.texto('.informes'));
  await p.ir('informes/reponer');
  ok('Consulta exporta', await p.locator('button:has-text("Exportar")').count() === 1);
  ok('Consulta não personaliza', await p.locator('button:has-text("Personalizar")').count() === 0);
  const r = await p.api('POST', 'informes', { de: 'reponer', nombre: 'x', columnas: ['producto'] });
  ok('Consulta não salva', r.estado === 403, r);
}

correr(async () => {
  const consulta = correoNuevo('vera');
  for (const [marca, ancho] of [['pc', 1280], ['celular', 390]]) {
    const p = await abrir(ana, { ancho });
    await lista(p, marca);
    if (marca === 'pc') await ordenar(p);
    await filtrar(p, marca);
    await elegirFechas(p, marca);
    await descargar(p, marca);
    await imprimir(p, marca);
    const mio = await personalizar(p, marca);
    await juntarPorCategoria(p, marca);
    await cambiarElMio(p, marca, mio);
    await borrarElMio(p, marca, mio);
    await exportarDesdeLasListas(p, marca);
    await direccionesRaras(p, marca);
    await borrarLosPropios(p);
    if (marca === 'pc') await p.api('POST', 'usuarios', { nombre: 'Vera', email: consulta, rol: 'CONSULTA', clave });
    await p.fin();
  }
  await loQueVeBodega();
  await loQueVeConsulta(consulta);
});
