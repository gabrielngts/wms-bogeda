// Mandar ao servidor uma entrada, saída ou traslado. Sem sinal, fica na fila deste aparelho.
import { escoger, pregunta } from '../../base/avisos.js';
import { estado } from '../../base/estado.js';
import { cuando, juntar, MOTIVO, num, pesos, tituloDoc, varios } from '../../base/formato.js';
import { formulario } from '../../base/formularios.js';
import { t } from '../../base/idioma.js';
import { esperada, uuid } from '../../base/servidor.js';
import { ahora, local } from '../../local/almacen.js';
import { ciclo, mandar, seGuardaAqui } from '../../local/ciclo.js';
import { encolar } from '../../local/cola.js';
import { ir } from '../../marco/navegacion.js';
import { esOtraFactura, esVencida, llegaVencida } from './comun.js';

/**
 * `m` é o Movimiento. `pantalla` é o que a tela sabe fazer: ocupar(si), decir(texto), callar(), marcar(problema),
 * hecho(titulo, texto, href), vaciar(), refrescar().
 */
export function registro(m, pantalla) {
  let enviando = false;
  const listo = (pendiente) => {
    if (enviando || !m.lineas.length) return false;
    pantalla.callar();
    const mal = m.problema(pendiente);
    if (mal) pantalla.marcar(mal);
    return !mal;
  };

  async function registrar(extra = {}) {
    if (!listo(extra.pendiente)) return;
    const vencida = m.entra && !extra.pendiente && m.lineas.find(llegaVencida);
    if (vencida && !extra.vencido) {
      if (await esVencida(t('Ya está vencido'), vencida, t('Registrarlo ahí'))) registrar({ ...extra, vencido: true });
      return;
    }
    const datos = m.datos(extra);
    enviando = true;
    pantalla.ocupar(true);
    let d, error;
    try {
      d = await mandar('documentos', datos);
    } catch (e) {
      error = esperada(e);
    } finally {
      // Solta a tela antes de qualquer pergunta: o que se digita logo depois não pode se perder.
      enviando = false;
      pantalla.ocupar(false);
    }
    if (seGuardaAqui(error)) await sinSenal(datos);
    else if (error) await fallo(error, extra);
    else {
      pantalla.vaciar();
      ciclo();
      const doc = tituloDoc(d);
      pantalla.hecho(d.pendiente
        ? (m.entra ? t('{documento} queda por llegar', { documento: doc }) : t('{documento} guardado', { documento: doc }))
        : m.traslado ? t('{documento} registrado', { documento: doc }) : t('{documento} registrada', { documento: doc }),
        juntar(varios(d.productos, 'producto', 'productos'), d.total && pesos(d.total)), '#/documentos/' + d.id);
    }
  }
  /** O pedido que se vai entregar depois, ou a compra que ainda não chegou. */
  async function dejarPendiente() {
    if (!m.deja || !listo(true)) return;
    const datos = await formulario(m.deja.titulo, [
      { k: 'entrega', nombre: m.deja.fecha, tipo: 'date', ayuda: t('Si no lo sabes, déjalo vacío.') }, { k: 'nota', nombre: t('Nota'), maximo: 300 },
    ], m.b, async (d) => d);
    if (datos) registrar({ pendiente: true, ...datos });
  }

  /** Sobe sozinho quando voltar o sinal. O uid evita que suba duas vezes. */
  async function sinSenal(datos) {
    const { b, entra, traslado, lineas } = m;
    const faltan = entra || datos.pendiente || b.hecho_en || (estado.empresa.vende_sin_stock && !traslado) ? [] : m.faltan();
    if (faltan.length) {
      const cuales = faltan.slice(0, 4).map(({ x, hay }) => t('{nombre}: hay {hay}, sacas {cantidad}', { nombre: x.nombre, hay: num(hay), cantidad: num(x.cantidad) })).join('. ');
      if (!await pregunta(t('Parece que no alcanza'),
        t('Según el stock de {hora}: {cuales}. Si de verdad salió, regístralo y quedará por revisar.', { hora: cuando(local.hora), cuales }),
        t('Registrar igual'))) return;
    }
    const que = traslado ? `${m.nombreDe(m.origen)} → ${m.nombreDe(m.destino)}` : datos.pendiente ? (entra ? t('por llegar') : t('pedido')) : MOTIVO[b.motivo];
    try {
      await encolar({ ...datos, fecha: b.hecho_en || ahora() }, b, juntar(que, lineas.length === 1 ? lineas[0].nombre : varios(lineas.length, 'producto', 'productos')));
    } catch (e) {
      pantalla.decir(esperada(e).message);
      return;
    }
    pantalla.vaciar();
    pantalla.hecho(t('Guardado en este aparato'), t('Sube solo cuando vuelva la señal.'), '#/pendientes');
  }
  async function fallo(e, extra) {
    if (e.codigo === 'repetida') {
      if (await esOtraFactura(e.message)) registrar({ ...extra, confirmar: true });
    } else if (e.codigo === 'ya_guardado') {
      const que = await escoger(t('Ya estaba guardado'), t('{texto} Pasó porque se cortó la conexión justo al registrar.', { texto: e.message }),
        [['ver', t('Ver lo que se guardó y vaciar esta lista')], ['otra', t('Dejar esta lista como un movimiento aparte')]]);
      if (que === 'ver') { pantalla.vaciar(); ir('documentos/' + e.datos.documento); }
      if (que === 'otra') { m.b.uid = uuid(); m.guardar(); }
    } else {
      if (e.codigo === 'sin_stock') await pantalla.refrescar();
      if (e.estado !== 401) pantalla.decir(e.message);
    }
  }
  return { registrar: () => registrar(), dejarPendiente };
}
