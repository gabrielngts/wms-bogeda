// As diferenças de uma contagem, e fechá-la.
import { avisar, dialogo, escoger, intentar } from '../../base/avisos.js';
import { h, icono } from '../../base/elementos.js';
import { esAdmin } from '../../base/estado.js';
import { conSigno, num, pesos, varios } from '../../base/formato.js';
import { formar, numero } from '../../base/formularios.js';
import { t, tn } from '../../base/idioma.js';
import { cabeza, par, titulos, vacio } from '../../base/partes.js';
import { api, Falla } from '../../base/servidor.js';
import { ahora } from '../../local/almacen.js';
import { ciclo } from '../../local/ciclo.js';
import { repintar } from '../../marco/navegacion.js';
import { conteoAbierto, olvidar, queCuenta } from './abierto.js';

export async function revisar() {
  const c = await conteoAbierto();
  if (!c || c.cerrado || !c.id) return vacio(t('No hay un conteo para revisar'), '', h('a.boton', { href: '#/conteo' }, t('Ir a contar')));
  const r = await api('GET', `conteos/${c.id}/revision`), falta = r.recontar.length > 0;
  if (!r.puede_cerrar) {
    return h('div.documento', null, cabeza(t('Revisar conteo'), { volver: '#/conteo', bajo: queCuenta(c) }),
      falta ? porRecontar(c, r) : h('p.cinta', null, t('Todo listo de tu parte. El administrador revisa las diferencias y lo cierra.')));
  }
  return h('div.documento', null,
    cabeza(t('Diferencias'), { volver: '#/conteo', bajo: t('Conteo {n} · {cuantos}', { n: num(r.numero), cuantos: varios(r.contados, 'contado', 'contados') }) }),
    r.diferencias.length > 0
      ? h('div.lista.tabla-dif', null, titulos('', t('sistema'), t('contado'), t('dif.')), r.diferencias.map(fila))
      : h('p.al-dia.papel', null, icono('bien'), t('Todo lo contado calza con el sistema.')),
    h('div.totales', null,
      par(t('Cuadran'), varios(r.cuadran, 'producto', 'productos')),
      r.no_contados > 0 && par(t('Con stock y sin contar'), varios(r.no_contados, 'producto', 'productos')),
      esAdmin() && par(t('Diferencia total'), pesos(r.valor), 'fuerte')),
    falta && porRecontar(c, r),
    h('div.botones', null, h('a.boton', { href: '#/conteo' }, t('Seguir contando')),
      h('button.principal', { disabled: falta, onclick: (ev) => cerrar(c, r, ev.currentTarget) }, r.diferencias.length || r.no_contados ? t('Cerrar y ajustar') : t('Cerrar'))));
}

const fila = (x) => h('div.fila', null,
  h('span', null, x.nombre, h('small', null, x.quien)),
  h('span', null, h('span.oculto', null, t('sistema'), ' '), num(x.sistema)), h('span', null, h('span.oculto', null, t('contado'), ' '), num(x.contado)),
  h('b', { class: x.diferencia < 0 ? 'rojo' : 'verde' }, conSigno(x.diferencia)));

// ------------------------------------------------------------ contar de novo

function porRecontar(c, r) {
  const cambiaron = r.recontar.filter((x) => x.motivo === 'cambio').length, pasan = r.recontar.length - cambiaron;
  return h('div.cinta.roja', null,
    pasan > 0 && h('p', null, t('{cuantos} la tolerancia. Hay que contar de nuevo antes de cerrar.', { cuantos: varios(pasan, 'diferencia pasa', 'diferencias pasan') })),
    cambiaron > 0 && h('p', null, t('{cuantos} con un ajuste o una anulación después de contarlo. Hay que contar de nuevo.',
      { cuantos: varios(cambiaron, 'producto se corrigió', 'productos se corrigieron') })),
    r.recontar.map((x) => h('button', { onclick: () => recontar(c, x) }, t('Contar de nuevo {nombre}', { nombre: x.nombre }))));
}
async function recontar(c, x) {
  const hecho = await dialogo(t('Contar de nuevo'), (cerrarlo) => {
    const n = numero(null, { decimales: x.unidad !== 'UN' }), btn = h('button.principal', { type: 'submit' }, t('Guardar'));
    setTimeout(() => n.focus());
    return formar(btn, async () => {
      if (n.leer() === null || Number.isNaN(n.leer())) throw new Falla(t('Escribe cuántos hay.'));
      const [y] = (await api('POST', `conteos/${c.id}/contar`, { lineas: [{ producto: x.producto, cantidad: n.leer(), segunda: true, contado_en: ahora() }] })).lineas;
      if (y.estado === 'error') throw new Falla(y.texto);
      if (y.estado === 'ya_contado') avisar(t('{quien} ya lo contó de nuevo: {cantidad}.', { quien: y.quien, cantidad: num(y.cantidad) }));
      cerrarlo(true);
    }, [h('p', null, tn('Cuenta otra vez {producto} y escribe cuántos hay. Este número vale más que el primero.', { producto: h('b', null, x.nombre) })), n],
    h('div.botones', null, h('button', { onclick: () => cerrarlo() }, t('Cancelar')), btn));
  });
  if (hecho) repintar();
}

// ------------------------------------------------------------ fechar

async function cerrar(c, r, boton) {
  const { no_contados, ejemplos, vistas } = r;
  const algunos = ejemplos.slice(0, 5).join(', ');
  const que = !no_contados ? 'dejar' : await escoger(varios(no_contados, 'producto no se contó', 'productos no se contaron'),
    no_contados > 5 ? t('{algunos} y {n} más. El sistema dice que hay stock.', { algunos, n: num(no_contados - 5) }) : t('{algunos}. El sistema dice que hay stock.', { algunos }),
    [['dejar', t('Dejarlos como están')], ['cero', t('Ponerlos en cero: no hay ninguno'), 'peligro']]);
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
    avisar(t('Conteo {n} cerrado.', { n: num(d.numero) }));
    location.replace('#/documentos/' + d.id);
  });
}
