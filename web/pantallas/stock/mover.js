// Entrada, saída e traslado: ler produtos, acertar quantidades e registrar. Ou deixar pendente.
import { escoger, ocupado } from '../../base/avisos.js';
import { atajos, conRaton, escuchar, h, icono } from '../../base/elementos.js';
import { esAdmin, estado, todasLasBodegas } from '../../base/estado.js';
import { juntar, medida, MOTIVO, num, pesos, TIPO, varios } from '../../base/formato.js';
import { campo, elegir, escrito } from '../../base/formularios.js';
import { t } from '../../base/idioma.js';
import { destacar, pieConErrores, titulos } from '../../base/partes.js';
import { buscador } from '../../lector/buscador.js';
import { siSeBorra } from '../../local/borrador.js';
import { ciclo } from '../../local/ciclo.js';
import { ir, irACrear } from '../../marco/navegacion.js';
import { elegirContacto, productoDelCamino } from '../comun.js';
import { linea } from './linea.js';
import { motivosDe, Movimiento } from './movimiento.js';
import { registro } from './registrar.js';

const CAMPOS = { cantidad: 'input', dinero: '.dinero input', lote: '.lote-linea input', contacto: '.contacto select', ruta: '.ruta select' };

const REGISTRAR = { entrada: t('Registrar entrada'), salida: t('Registrar salida'), traslado: t('Registrar traslado') };
const QUE_HACEMOS = { entrada: t('¿Qué hacemos con esta entrada?'), salida: t('¿Qué hacemos con esta salida?'), traslado: t('¿Qué hacemos con este traslado?') };

export async function mover({ arg: tipo, q }) {
  const m = new Movimiento(tipo), { entra, traslado } = m;
  const nodos = new Map(); // linha -> nó na tela
  const guardar = () => m.guardar();
  if (traslado) {
    const otras = estado.bodegas.filter((x) => x.id !== estado.bodega.id);
    m.b.de ||= estado.bodega.id;
    m.b.a = Number(q.get('a')) || m.b.a || (otras.length === 1 ? otras[0].id : otras.length ? '' : estado.danados?.id || '');
  }

  // ---------------------------------------------- cabeçalho do documento
  const caja = { lugar: h('div'), contacto: h('div.contacto'), externo: h('div.larga'), nota: h('div.larga') };
  const deDonde = h('p'), lista = h('div.lineas');
  const motivo = elegir(motivosDe(tipo).map((x) => [x, MOTIVO[x]]), m.b.motivo, {
    'aria-label': t('Motivo'), onchange: () => { m.b.motivo = motivo.value; guardar(); segunMotivo(); },
  });
  const lugar = (clave, bodegas) => elegir(bodegas.map((x) => [x.id, x.nombre]), m.b[clave], {
    onchange: (ev) => { m.b[clave] = Number(ev.target.value); guardar(); alCambiarLugar(); },
  });
  /** O texto que pede este motivo. Sem nome, não se mostra. */
  const poner = (clave, nombre, props) => caja[clave].replaceChildren(...(nombre ? [campo(nombre, escrito(m.b, clave, guardar, props))] : []));

  async function segunMotivo() {
    const { reglas } = m;
    poner('externo', reglas.externo, { maxLength: 40, inputMode: 'numeric' });
    poner('nota', reglas.nota, { maxLength: 300 });
    // Uma lista a medias pode ter ficado com a bodega que estava escolhida antes.
    if (m.deDanados && ![estado.bodega.id, estado.danados.id].includes(Number(m.b.de))) m.b.de = estado.bodega.id;
    caja.lugar.replaceChildren(...(m.deDanados ? [campo(t('Sale de'), lugar('de', [estado.bodega, estado.danados]))] : []));
    lista.classList.toggle('sin-precio', !entra && !m.esVenta);
    btnPendiente.hidden = !m.deja;
    if (m.deja) btnPendiente.replaceChildren(m.deja.boton, h('kbd', null, 'Alt+Enter'));
    // O que veio de Reponer ou de um pedido ainda não chegou nem saiu: o botão cheio é o de deixá-lo pendente.
    const sePide = Boolean(m.deja && m.b.se_pide);
    btnPendiente.classList.toggle('principal', sePide);
    btn.classList.toggle('principal', !sePide);
    alCambiarLugar();
    await ponerContacto(reglas.rol);
  }
  let rolPuesto;
  async function ponerContacto(rol) {
    if (rol === rolPuesto) return;
    rolPuesto = rol;
    caja.contacto.replaceChildren();
    if (!rol) { m.b.contacto = ''; return; }
    const s = await elegirContacto(rol, m.b.contacto);
    if (rol !== rolPuesto) return; // mudou de motivo enquanto esperava
    s.addEventListener('change', () => { m.b.contacto = s.value; guardar(); });
    m.b.contacto = s.value;
    caja.contacto.replaceChildren(campo(rol === 'proveedor' ? t('Proveedor') : estado.empresa.usa_pedidos ? t('Cliente') : t('Cliente (opcional)'), s));
  }
  /** Mudou de onde sai: tudo que a linha diz sobre estoque muda. */
  function alCambiarLugar() {
    deDonde.textContent = traslado ? '' : entra ? t('Llega a {nombre}', { nombre: estado.bodega.nombre }) : t('Sale de {bodega}', { bodega: m.nombreDe(m.origen) });
    m.refrescar();
    nodos.forEach((n) => n.pintar());
    sumar();
  }

  // ---------------------------------------------- linhas
  const ponerLinea = (x, donde = 'prepend') => {
    nodos.set(x, linea(m, x, {
      lector: () => lector, alCambiar: sumar,
      quitar: () => { m.quitar(x); nodos.get(x).remove(); nodos.delete(x); guardar(); sumar(); lector.enfocar(); },
      otroLote: () => {
        const otra = m.abrir({ ...x, cantidad: 1, lote: '', vencimiento: '' });
        ponerLinea(otra);
        guardar();
        sumar();
        nodos.get(otra).querySelector(CAMPOS.lote).focus();
      },
    }));
    lista[donde](nodos.get(x));
  };
  function agregar(p, factor = 1, codigo = '') {
    if (p.activo === false) { pie.decir(t('{nombre} está desactivado.', { nombre: p.nombre })); return undefined; }
    hecho.hidden = true;
    pie.callar();
    const x = m.sumar(p, factor);
    if (codigo && factor > 1) x.caja = factor;
    if (!nodos.has(x)) ponerLinea(x);
    guardar();
    nodos.get(x).pintar(true);
    destacar(nodos.get(x));
    sumar();
    return `${x.nombre}: ${num(x.cantidad)}`;
  }

  // ---------------------------------------------- rodapé
  const nadie = h('p.guia', null, t('Lee el código de un producto o búscalo por nombre. Si lo lees otra vez, suma uno más.'));
  const resumen = h('div.resumen'), hecho = h('div.hecho', { hidden: true, role: 'status' });
  function sumar() {
    const { productos, unidades, total, neto } = m.totales();
    nadie.hidden = m.lineas.length > 0;
    pie.hidden = !m.lineas.length;
    resumen.replaceChildren(h('span', null, juntar(varios(productos, 'producto', 'productos'), unidades && medida(unidades, 'UN'))));
    if (entra && (esAdmin() || m.lineas.some((x) => x.costo))) resumen.append(h('span', null, t('Neto'), ' ', h('b', null, pesos(total))));
    if (m.esVenta) resumen.append(h('span.solo-pc', null, t('Neto {neto} · IVA {iva}', { neto: pesos(neto), iva: pesos(total - neto) })),
      h('span', null, t('Total'), ' ', h('b', null, pesos(total))));
  }
  function vaciar() {
    m.vaciar();
    nodos.clear();
    lista.replaceChildren();
    const s = caja.contacto.querySelector('select');
    if (s) s.value = '';
    segunMotivo(); // o rascunho é outro: os campos passam a escrever nele
  }
  /** Outra pessoa mexeu no estoque: atualiza o que cada linha mostra. */
  async function refrescar() {
    await ciclo();
    alCambiarLugar();
    guardar();
  }
  async function cancelar() {
    if (!m.lineas.length) { ir(''); return; }
    const que = await escoger(QUE_HACEMOS[tipo],
      [h('p', null, t('Tiene {cuantos} y todavía no se registra. Si lo dejas, te espera solo en este aparato.', { cuantos: varios(m.lineas.length, 'producto', 'productos') })),
        m.deja && h('p', null, t('Para seguir en otro, toca «{boton}».', { boton: m.deja.boton }))],
      [['dejar', t('Dejarlo para después')], ...(m.deja ? [['pendiente', m.deja.boton]] : []), ['borrar', t('Descartarlo')]]);
    if (que === 'pendiente') { dejarPendiente(); return; }
    if (que === 'borrar') vaciar();
    if (que) ir('');
  }
  const { registrar, dejarPendiente } = registro(m, {
    vaciar, refrescar, decir: (texto) => pie.decir(texto), callar: () => pie.callar(),
    ocupar(si) {
      btnPendiente.disabled = zona.inert = si;
      ocupado(btn, si);
      if (!si && conRaton()) lector.enfocar();
    },
    marcar({ texto, x, en }) {
      pie.decir(texto);
      (x ? nodos.get(x) : zona).querySelector(CAMPOS[en])?.focus();
    },
    hecho(titulo, texto, href) {
      hecho.replaceChildren(icono('bien'), h('span', null, h('b', null, titulo), h('small', null, texto)), h('a.boton', { href }, t('Ver')));
      hecho.hidden = false;
      scrollTo(0, 0);
    },
  });

  // ---------------------------------------------- montagem
  const btn = h('button.principal', { onclick: registrar }, REGISTRAR[tipo], h('kbd', null, 'Ctrl+Enter'));
  const btnPendiente = h('button.deja', { hidden: true, onclick: dejarPendiente });
  const pie = pieConErrores(resumen, h('button', { onclick: cancelar }, t('Cancelar'), h('kbd', null, 'Esc')), btnPendiente, btn);
  const lector = buscador({ alElegir: agregar, seguido: true, crear: (codigo) => irACrear(codigo, tipo) });
  const zona = h('div.mover', { class: tipo },
    h('header.cabeza', null,
      h('button.quieto.solo-movil', { 'aria-label': t('Cerrar'), onclick: cancelar }, icono('cerrar')),
      h('div', null, h('h1', null, TIPO[tipo.toUpperCase()]), deDonde)),
    hecho,
    h('div.papel.datos-doc', null,
      traslado ? h('div.ruta.larga', null, campo(t('De'), lugar('de', todasLasBodegas())),
        campo(t('A'), lugar('a', [...(m.b.a ? [] : [{ id: '', nombre: t('Elige la bodega') }]), ...todasLasBodegas()])))
        : campo(t('Motivo'), motivo),
      caja.lugar, caja.contacto, caja.externo, caja.nota),
    h('div.lector', null, lector),
    nadie,
    titulos(t('Producto'), t('Cantidad'), entra ? t('Costo') : traslado ? '' : t('Precio'), traslado ? '' : t('Total'), t('Quedan'), ''),
    lista, pie,
    traslado && h('p.nota', null, t('Si mueves mercadería por la calle, el SII exige guía de despacho.')));

  atajos(zona, { F10: registrar, F9: dejarPendiente, Escape: cancelar });
  escuchar(zona, 'storage', siSeBorra(tipo, (uid) => {
    if (m.lineas.length) { if (uid === m.b.uid) vaciar(); else guardar(); }
  }));
  m.lineas.forEach((x) => ponerLinea(x, 'append'));
  await segunMotivo();
  if (m.lineas.length) refrescar();
  const traido = await productoDelCamino(q, tipo);
  if (traido) agregar(...traido);
  return zona;
}
