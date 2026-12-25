// Um relatório, qualquer que seja. Esta tela não conhece nenhum: colunas, filtros e nomes vêm do servidor.
// Tudo o que se escolhe fica no endereço, que se pode copiar e mandar.
import { avisarFalla, escoger, intentar } from '../../base/avisos.js';
import { h, icono } from '../../base/elementos.js';
import { estado, mueve } from '../../base/estado.js';
import { hora, num, varios } from '../../base/formato.js';
import { campo } from '../../base/formularios.js';
import { t } from '../../base/idioma.js';
import { cabeza, vacio } from '../../base/partes.js';
import { api, bajar } from '../../base/servidor.js';
import { controlDe, enPalabras } from './filtros.js';
import { hoja } from './hoja.js';
import { personalizar } from './personalizar.js';
import { anotarUso } from './usos.js';

export async function informe({ arg: clave, q: pedido }) {
  const pedir = () => api('GET', `informes/${clave}?${pedido}`);
  let r = await pedir(), espera;
  anotarUso(clave);

  const controles = r.filtros.map((f) => [f.k, controlDe(f), f.nombre]);
  const resultado = h('div.resultado'), datos = h('small'), papel = h('p.solo-papel'), consultar = h('button.principal.ancho', { type: 'submit' }, icono('buscar'), t('Consultar'));
  const busca = h('input', { type: 'search', value: pedido.get('q') || '', placeholder: t('Buscar en el resultado'), 'aria-label': t('Buscar en el resultado'), autocomplete: 'off',
    oninput: () => { clearTimeout(espera); espera = setTimeout(() => poner({ q: busca.value.trim() }).catch(avisarFalla), 250); } });

  /** Muda o que se pede e mostra o que volta. Uma resposta atrasada não apaga a mais nova. */
  async function poner(cambios) {
    const antes = new URLSearchParams(pedido);
    for (const [k, v] of Object.entries(cambios)) pedido.set(k, v);
    if (!pedido.get('q')) pedido.delete('q');
    const mio = String(pedido);
    resultado.setAttribute('aria-busy', 'true');
    try {
      const nuevo = await pedir();
      if (mio !== String(pedido)) return;
      r = nuevo;
      history.replaceState(history.state, '', `#/informes/${clave}${mio && '?' + mio}`);
      pintar();
    } catch (e) {
      if (mio === String(pedido)) pedido = antes;
      throw e;
    } finally {
      resultado.removeAttribute('aria-busy');
    }
  }
  const valores = () => Object.fromEntries(controles.map(([k, c]) => [k, c.valor()]));

  function pintar() {
    datos.textContent = `${varios(r.total, 'fila', 'filas')} · ${hora(r.hora)}`;
    papel.textContent = [estado.empresa.nombre, ...enPalabras(r.filtros), datos.textContent].join(' · ');
    resultado.replaceChildren(papel, ...[
      r.total > r.filas.length && h('p.cinta', null, t('Se ven las primeras {n} filas de {total}. Los totales cuentan todas.', { n: num(r.filas.length), total: num(r.total) })),
      r.filas.length ? hoja(r, (orden) => poner({ orden }).catch(avisarFalla)) : vacio(t('Nada en este informe'), t('Prueba con otro período u otros filtros.')),
    ].filter(Boolean));
  }

  async function exportar() {
    const formato = await escoger(t('Exportar'), varios(r.total, 'fila', 'filas'), [
      ['xlsx', t('Excel')], ['csv', t('CSV, para otro sistema')], ['txt', t('Texto separado por tabulaciones')], ['imprimir', t('Imprimir o guardar en PDF')]]);
    if (formato === 'imprimir') print();
    else if (formato) await bajar(`informes/${clave}.${formato}?${pedido}`, `${r.nombre} ${r.hora.slice(0, 10)}.${formato}`);
  }

  const lado = h('form.papel.lado', { onsubmit: (ev) => {
    ev.preventDefault();
    lado.classList.remove('abierto');
    intentar(consultar, () => poner(valores()));
  } }, h('div', null, controles.map(([, c, nombre]) => campo(nombre, c))), consultar);

  pintar();
  return h('div.informe', null,
    cabeza(r.nombre, { volver: '#/informes', dibujo: 'informes', bajo: r.ayuda, acciones: [
      h('button.principal', { onclick: (ev) => intentar(ev.currentTarget, exportar) }, icono('importar'), t('Exportar')),
      mueve() && h('button', { onclick: () => personalizar(r, valores(), poner) }, icono('columnas'), t('Personalizar'))] }),
    h('div.barra-informe', null, h('div.buscador', null, icono('buscar'), busca), datos,
      controles.length > 0 && h('button.solo-movil', { onclick: () => lado.classList.toggle('abierto') }, icono('filtro'), t('Filtros'))),
    controles.length > 0 && lado, resultado);
}
