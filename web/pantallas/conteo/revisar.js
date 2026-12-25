// As diferenças de uma contagem, e fechá-la.
import { avisar, dialogo, escoger, intentar } from '../../base/avisos.js';
import { h, icono } from '../../base/elementos.js';
import { esAdmin } from '../../base/estado.js';
import { conSigno, num, pesos, varios } from '../../base/formato.js';
import { formar, numero } from '../../base/formularios.js';
import { cabeza, par, titulos, vacio } from '../../base/partes.js';
import { api, Falla } from '../../base/servidor.js';
import { ahora } from '../../local/almacen.js';
import { ciclo } from '../../local/ciclo.js';
import { repintar } from '../../marco/navegacion.js';
import { conteoAbierto, olvidar, queCuenta } from './abierto.js';

export async function revisar() {
  const c = await conteoAbierto();
  if (!c || c.cerrado || !c.id) return vacio('No hay un conteo para revisar', '', h('a.boton', { href: '#/conteo' }, 'Ir a contar'));
  const r = await api('GET', `conteos/${c.id}/revision`), falta = r.recontar.length > 0;
  if (!r.puede_cerrar) {
    return h('div.documento', null, cabeza('Revisar conteo', { volver: '#/conteo', bajo: queCuenta(c) }),
      falta ? porRecontar(c, r) : h('p.cinta', null, 'Todo listo de tu parte. El administrador revisa las diferencias y lo cierra.'));
  }
  return h('div.documento', null,
    cabeza('Diferencias', { volver: '#/conteo', bajo: `Conteo ${num(r.numero)} · ${varios(r.contados, 'contado', 'contados')}` }),
    r.diferencias.length > 0
      ? h('div.lista.tabla-dif', null, titulos('', 'sistema', 'contado', 'dif.'), r.diferencias.map(fila))
      : h('p.al-dia.papel', null, icono('bien'), 'Todo lo contado calza con el sistema.'),
    h('div.totales', null,
      par('Cuadran', varios(r.cuadran, 'producto', 'productos')),
      r.no_contados > 0 && par('Con stock y sin contar', varios(r.no_contados, 'producto', 'productos')),
      esAdmin() && par('Diferencia total', pesos(r.valor), 'fuerte')),
    falta && porRecontar(c, r),
    h('div.botones', null, h('a.boton', { href: '#/conteo' }, 'Seguir contando'),
      h('button.principal', { disabled: falta, onclick: (ev) => cerrar(c, r, ev.currentTarget) }, r.diferencias.length || r.no_contados ? 'Cerrar y ajustar' : 'Cerrar')));
}

const fila = (x) => h('div.fila', null,
  h('span', null, x.nombre, h('small', null, x.quien)),
  h('span', null, h('span.oculto', null, 'sistema '), num(x.sistema)), h('span', null, h('span.oculto', null, 'contado '), num(x.contado)),
  h('b', { class: x.diferencia < 0 ? 'rojo' : 'verde' }, conSigno(x.diferencia)));

// ------------------------------------------------------------ contar de novo

function porRecontar(c, r) {
  const cambiaron = r.recontar.filter((x) => x.motivo === 'cambio').length, pasan = r.recontar.length - cambiaron;
  return h('div.cinta.roja', null,
    pasan > 0 && h('p', null, `${varios(pasan, 'diferencia pasa', 'diferencias pasan')} la tolerancia. Hay que contar de nuevo antes de cerrar.`),
    cambiaron > 0 && h('p', null, `${varios(cambiaron, 'producto se corrigió', 'productos se corrigieron')} con un ajuste o una anulación después de contarlo. Hay que contar de nuevo.`),
    r.recontar.map((x) => h('button', { onclick: () => recontar(c, x) }, `Contar de nuevo ${x.nombre}`)));
}
async function recontar(c, x) {
  const hecho = await dialogo('Contar de nuevo', (cerrarlo) => {
    const n = numero(null, { decimales: x.unidad !== 'UN' }), btn = h('button.principal', { type: 'submit' }, 'Guardar');
    setTimeout(() => n.focus());
    return formar(btn, async () => {
      if (n.leer() === null || Number.isNaN(n.leer())) throw new Falla('Escribe cuántos hay.');
      const [y] = (await api('POST', `conteos/${c.id}/contar`, { lineas: [{ producto: x.producto, cantidad: n.leer(), segunda: true, contado_en: ahora() }] })).lineas;
      if (y.estado === 'error') throw new Falla(y.texto);
      if (y.estado === 'ya_contado') avisar(`${y.quien} ya lo contó de nuevo: ${num(y.cantidad)}.`);
      cerrarlo(true);
    }, [h('p', null, 'Cuenta otra vez ', h('b', null, x.nombre), ' y escribe cuántos hay. Este número vale más que el primero.'), n],
    h('div.botones', null, h('button', { onclick: () => cerrarlo() }, 'Cancelar'), btn));
  });
  if (hecho) repintar();
}

// ------------------------------------------------------------ fechar

async function cerrar(c, r, boton) {
  const { no_contados, ejemplos, vistas } = r;
  const que = !no_contados ? 'dejar' : await escoger(varios(no_contados, 'producto no se contó', 'productos no se contaron'),
    `${ejemplos.slice(0, 5).join(', ')}${no_contados > 5 ? ` y ${num(no_contados - 5)} más` : ''}. El sistema dice que hay stock.`,
    [['dejar', 'Dejarlos como están'], ['cero', 'Ponerlos en cero: no hay ninguno', 'peligro']]);
  if (!que) return;
  await intentar(boton, async () => {
    let d;
    try {
      d = await api('POST', `conteos/${c.id}/cerrar`, { diferencias: vistas, no_contados: que });
    } catch (e) {
      if (e.estado === 409) repintar();
      throw e;
    }
    await olvidar(c);
    ciclo();
    avisar(`Conteo ${num(d.numero)} cerrado.`);
    location.replace('#/documentos/' + d.id);
  });
}
