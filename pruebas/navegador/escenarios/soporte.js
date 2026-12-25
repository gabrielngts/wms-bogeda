// Os parâmetros: o cliente só vê, o suporte abre com a chave de hoje e muda copiando e colando um texto.
const { abrir, ana, luis, ok, correr } = require('../base');
const { DIALOGO, claveDeSoporte, confirmar, esperarDialogo } = require('../pasos');

const AREA = '.soporte textarea';

async function elClienteSoloMira(p) {
  await p.ir('mas/empresa');
  const texto = await p.texto('#contenido');
  ok('o cliente vê como o app trabalha', /Usar pedidos y compras por llegar Sí/.test(texto) && /15 minutos/.test(texto), texto);
  ok('e só muda os seus dados', await p.locator('#contenido h2 button').count() === 1);
}

async function abrirConLaClave(p) {
  await p.click('.sello a');
  await p.waitForSelector('.soporte input');
  ok('sem a chave não se vê nada', await p.locator(AREA).count() === 0);
  await p.fill('.soporte input', 'AAAA-BBBB-CCCC');
  await p.click('.soporte [type=submit]');
  await p.espera();
  ok('chave errada avisa', /no sirve/.test(await p.texto('.soporte .error')), await p.texto('.soporte'));
  const { sistema } = await p.api('GET', 'yo');
  await p.fill('.soporte input', claveDeSoporte(sistema.instalacion));
  await p.click('.soporte [type=submit]');
  await p.waitForSelector(AREA);
  await p.foto('parametros');
}

async function cambiarPegando(p) {
  const texto = await p.inputValue(AREA);
  ok('cada parâmetro diz o que faz', /; .+\nusa_pedidos = si/.test(texto), texto);
  await p.fill(AREA, texto.replace('dias_aviso = 30', 'dias_aviso = muchos'));
  await p.click('.soporte [type=submit]');
  await p.espera();
  ok('o erro diz a linha', /Línea \d+: dias_aviso/.test(await p.texto('.soporte .error')), await p.texto('.soporte .error'));
  await p.fill(AREA, texto.replace('usa_lotes = si', 'usa_lotes = si').replace('dias_aviso = 30', 'dias_aviso = 45').replace('minutos_bloqueo = 15', 'minutos_bloqueo = 0'));
  await p.click('.soporte [type=submit]');
  const cambios = await esperarDialogo(p);
  ok('antes de guardar mostra só o que muda', /dias_aviso 30 → 45/.test(cambios) && /minutos_bloqueo 15 → 0/.test(cambios) && !/usa_lotes/.test(cambios), cambios);
  await p.foto('cambios');
  await confirmar(p);
  await p.espera(1500);
  ok('continua aberta, com o texto novo', /dias_aviso = 45/.test(await p.inputValue(AREA)));
  await p.click('.soporte [type=submit]');
  await p.espera();
  ok('sem mudança, avisa', /nada que cambiar/.test(await p.texto('#avisos')) && await p.locator(DIALOGO).count() === 0, await p.texto('#avisos'));
  await p.ir('mas/empresa');
  ok('o cliente vê o valor novo', /45 días antes/.test(await p.texto('#contenido')) && /Nunca/.test(await p.texto('#contenido')), await p.texto('#contenido'));
}

async function quienNoAdministraNoEntra() {
  const p = await abrir(luis, { ancho: 1280 });
  ok('Bodega não tem a porta', await p.locator('.sello a').count() === 0);
  await p.ir('mas/soporte');
  ok('nem pelo endereço', /Aquí no hay nada/.test(await p.texto('#contenido')), await p.texto('#contenido'));
}

correr(async () => {
  const p = await abrir(ana, { ancho: 1280 });
  await elClienteSoloMira(p);
  await abrirConLaClave(p);
  await cambiarPegando(p);
  await quienNoAdministraNoEntra();
  const celular = await abrir(ana);
  await celular.ir('mas/soporte');
  await celular.foto('celular-puerta');
  await celular.ir('mas');
  await celular.foto('celular-mas');
});
