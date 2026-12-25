// Produtos: criar com estoque, nome repetido, editar ao mesmo tempo que outra pessoa, buscar e voltar.
const { abrir, ana, ok, correr } = require('../base');
const { CODIGO, DIALOGO, producto, confirmar, esperarDialogo } = require('../pasos');

const BUSCA = '#contenido input[type=search]';
const GUARDAR = 'form.papel button[type=submit]';

async function crear(p) {
  await p.ir('productos/nuevo');
  await p.fill('[data-foco]', 'Martillo de goma');
  await p.getByLabel('Hay en Central').fill('12');
  await p.getByLabel('Costo sin IVA').fill('3500');
  await p.getByLabel('Precio de venta').fill('6990');
  await p.foto('nuevo');
  await p.click(GUARDAR);
  await p.waitForSelector('.placa');
  const martillo = await producto(p, 'martillo');
  ok('criado com 12 e custo', martillo.disponible === 12 && martillo.costo === 3500, martillo);
  return martillo;
}

async function crearRepetido(p) {
  await p.ir('productos/nuevo');
  await p.fill('[data-foco]', 'martillo de goma ');
  await p.click(GUARDAR);
  ok('nome repetido pergunta', /Ya existe/.test(await esperarDialogo(p)), await p.texto(DIALOGO));
  await confirmar(p);
  await p.waitForSelector('.placa');
  const abierto = await p.texto('#contenido');
  ok('abre o que já existe', /Martillo/.test(abierto) && /12/.test(await p.texto('.placa')), abierto);
}

/** O formulário aberto tem o preço velho: guardar a ubicación não pode trazê-lo de volta. */
async function editarMientrasOtroCambiaElPrecio(p, { id }) {
  await p.ir(`productos/${id}/editar`);
  await p.api('PATCH', 'productos/' + id, { precio: 7990 });
  await p.getByLabel('Ubicación').fill('C-09');
  await p.click(GUARDAR);
  await p.waitForSelector('.placa');
  const ahora = await producto(p, 'martillo');
  ok('guarda o que mudou', ahora.ubicacion === 'C-09', ahora);
  ok('não desfaz o preço de outra pessoa', ahora.precio === 7990, ahora);
}

async function buscar(p) {
  const aceite = await producto(p, 'aceite');
  await p.ir('productos');
  await p.fill(BUSCA, CODIGO.aceite);
  await p.press(BUSCA, 'Enter');
  await p.espera(600);
  ok('código na lista abre a ficha', p.url().endsWith('productos/' + aceite.id), p.url());
  await p.ir('productos');
  await p.fill(BUSCA, 'aceite');
  await p.espera(700);
  await p.click('#contenido .lista a.fila >> nth=0');
  await p.espera(600);
  await p.goBack();
  await p.espera(700);
  ok('voltar traz a busca', await p.inputValue(BUSCA) === 'aceite', await p.inputValue(BUSCA));
  ok('e a lista já filtrada', await p.locator('#contenido a.fila').count() < 4);
}

async function filtrarPorVencer(p) {
  await p.ir('productos?filtro=vence');
  ok('filtro por vencer', /Pegamento/.test(await p.texto('#contenido')), await p.texto('#contenido'));
}

correr(async () => {
  const p = await abrir(ana);
  const martillo = await crear(p);
  await crearRepetido(p);
  await editarMientrasOtroCambiaElPrecio(p, martillo);
  await buscar(p);
  await filtrarPorVencer(p);
});
