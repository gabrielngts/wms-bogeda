// Um campo só para leitor e busca. O leitor USB ou Bluetooth digita o código e aperta Enter.
import { avisar, avisarFalla, dialogo, escoger } from '../base/avisos.js';
import { h, icono } from '../base/elementos.js';
import { mueve } from '../base/estado.js';
import { num } from '../base/formato.js';
import { campo, formar, numero } from '../base/formularios.js';
import { t } from '../base/idioma.js';
import { letrero } from '../base/partes.js';
import { api, enBodega, esperada, Falla, red } from '../base/servidor.js';
import { local } from '../local/almacen.js';
import { buscarAqui, porCodigo } from '../local/catalogo.js';
import { ciclo } from '../local/ciclo.js';
import { escanear, hayCamara, sonar } from './camara.js';

/**
 * alElegir(producto, factor, codigo) recebe o produto achado.
 * Se devolver um texto, a câmera mostra: «Aceite 1 L: 3».
 * `crear(codigo)` é o que fazer quando a pessoa quer criar o produto do código lido.
 * `seguido`: a câmera lê um atrás do outro. `ciego`: não mostra saldo, para a contagem.
 * `otros(texto)`: o que mais se acha com esse nome: [{ dibujo, nombre, abrir }].
 * `sinRegistro(codigo)`: código que não existe e não dá para criar agora, por falta de sinal.
 */
export function buscador({ alElegir, crear, texto = t('Busca un producto o lee su código'), soloLista = false, seguido = false, ciego = false, otros = () => [], sinRegistro }) {
  const cola = [];
  let trabajando = false, espera, turno = 0, filas = [], marcada = -1;
  const lista = h('ul.sugerencias', { hidden: true, role: 'listbox', 'aria-label': t('Productos encontrados') });
  const input = h('input', {
    type: 'search', placeholder: texto, 'aria-label': texto, autocomplete: 'off', enterKeyHint: 'search',
    data: { lector: '' }, autocapitalize: 'off', spellcheck: false,
    oninput: () => {
      clearTimeout(espera);
      const q = input.value.trim();
      if (!q) return cerrar();
      espera = setTimeout(() => sugerir(q), 180);
      return undefined;
    },
    onkeydown: (ev) => {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        if (!filas.length) return;
        ev.preventDefault();
        marcar((marcada + (ev.key === 'ArrowDown' ? 1 : -1) + filas.length) % filas.length);
      } else if (ev.key === 'Escape' && !lista.hidden) {
        ev.stopPropagation();
        cerrar();
      } else if (ev.key === 'Enter') {
        ev.preventDefault();
        clearTimeout(espera);
        if (marcada >= 0) return elegido(filas[marcada]);
        if (filas[0]?.abrir && filas.every((x) => x.abrir)) return elegido(filas[0]);
        const q = input.value.trim();
        input.value = '';
        cerrar();
        if (q) { cola.push(q); trabajar(); }
      }
      return undefined;
    },
    onblur: () => setTimeout(() => { if (!caja.contains(document.activeElement)) cerrar(); }, 150),
  });
  const caja = h('div.buscador', null, icono('codigo'), input,
    !soloLista && hayCamara() && h('button.quieto.ojo-camara', {
      'aria-label': t('Leer con la cámara'),
      onclick: () => { cerrar(); escanear({ seguido, alLeer: (c) => resolver(c, true).catch(avisarFalla) }); },
    }, icono('camara')), lista);

  function cerrar() {
    turno++;
    filas = [];
    marcada = -1;
    lista.hidden = true;
    lista.replaceChildren();
  }
  function marcar(i) {
    marcada = i;
    [...lista.children].forEach((li, j) => li.setAttribute('aria-selected', j === i));
    lista.children[i]?.scrollIntoView({ block: 'nearest' });
  }
  const pedir = async (q) => (local.listo ? buscarAqui(q) : await api('GET', enBodega('productos?q=' + encodeURIComponent(q)))).filas;

  function elegido(p) {
    input.value = '';
    cerrar();
    if (p.abrir) p.abrir(); else alElegir(p, 1, '');
  }
  async function sugerir(q) {
    const mio = ++turno;
    try {
      const r = await pedir(q);
      if (mio !== turno) return;
      mostrar([...otros(q), ...r.slice(0, 8)]);
    } catch (e) {
      esperada(e); // sem resposta não há sugestões, e o Enter avisa
    }
  }
  function mostrar(r) {
    filas = r;
    marcada = -1;
    lista.hidden = false;
    lista.replaceChildren(...(r.length ? r.map((p) => h('li', {
      role: 'option', class: p.abrir ? 'ir' : '', onpointerdown: (ev) => ev.preventDefault(), onclick: () => elegido(p),
    }, p.abrir ? [icono(p.dibujo), h('b', null, p.nombre)] : [h('span', null, h('b', null, p.nombre), h('small', null, p.sku, ' ', letrero(p.ubicacion))),
    !ciego && h('span.cifra', { class: p.disponible <= 0 ? 'rojo' : '' }, num(p.disponible))]))
      : [h('li.nada', null, t('Ningún producto con ese nombre.'))]));
  }

  async function trabajar() {
    if (trabajando) return;
    trabajando = true;
    try {
      while (cola.length) await resolver(cola.shift()).catch(avisarFalla);
    } finally {
      trabajando = false;
    }
  }
  /** Primeiro o que está no aparelho: responde na hora. O servidor só entra se aqui não existe. */
  async function resolver(q, camara = false) {
    if (!soloLista) {
      const p = porCodigo(q);
      if (p) return alElegir(p, p.factor, q, camara);
      try {
        if (red.sinSenal && local.listo) throw new Falla('', 0);
        const s = await api('GET', enBodega('codigo/' + encodeURIComponent(q)));
        ciclo(); // é novo: outro aparelho acabou de criar
        return alElegir(s, s.factor, q, camara);
      } catch (e) {
        if (e.estado === 0 && local.listo) {
          const r = camara ? [] : buscarAqui(q).filas;
          if (!r.length) {
            avisar(t('Sin señal, y «{q}» no está en este aparato.', { q }), true);
            return sinRegistro?.(q);
          }
        } else if (e.codigo !== 'codigo_nuevo') throw e;
      }
    }
    if (camara) return codigoNuevo(q);
    const r = await pedir(q);
    if (r.length === 1) return alElegir(r[0], 1, '');
    if (r.length) {
      if (!input.value && !cola.length) { input.value = q; mostrar(r.slice(0, 8)); }
      return undefined;
    }
    if (soloLista) return avisar(t('No encontré «{q}».', { q }), true);
    return codigoNuevo(q);
  }

  async function codigoNuevo(q) {
    if (!mueve()) return avisar(t('No encontré «{q}».', { q }), true);
    sonar(false);
    const otros = h('p.nota', { hidden: true });
    // Quem escaneia não olhou a tela e já leu o seguinte: entra na fila, não se perde.
    const alLeer = (codigo) => {
      cola.push(codigo);
      otros.textContent = cola.length === 1 ? t('Leíste otro producto: se agrega al cerrar esto.') : t('Leíste {n} más: se agregan al cerrar esto.', { n: num(cola.length) });
      otros.hidden = false;
    };
    const que = await escoger(t('Código nuevo'), [h('p', null, t('«{q}» no está registrado.', { q })), otros],
      [['crear', t('Crear producto')], ['sumar', t('Agregarlo a uno que ya existe')]], alLeer);
    if (cola.length) setTimeout(trabajar); // pela câmera a fila não está andando
    if (que === 'crear') return crear(q);
    if (que !== 'sumar') return undefined;
    const r = await agregarCodigo(q);
    return r && alElegir(r.producto, r.factor, q);
  }
  caja.enfocar = () => input.focus();
  caja.leer = (codigo) => resolver(codigo, true).catch(avisarFalla);
  return caja;
}

/** Liga um código a um produto que já existe. */
function agregarCodigo(codigo) {
  return dialogo(t('Agregar {codigo}', { codigo }), (listo) => {
    const paso = h('div');
    const elegirProducto = () => paso.replaceChildren(
      h('p', null, t('¿De qué producto es este código?')),
      buscador({ texto: t('Nombre o SKU'), soloLista: true, alElegir: pedirFactor }));
    function pedirFactor(p) {
      const n = numero(1);
      const btn = h('button.principal', { type: 'submit' }, t('Agregar código'));
      const guardar = async () => {
        const factor = n.leer();
        if (!(factor > 0)) throw new Falla(t('Escribe cuántas unidades trae.'));
        const ficha = await api('GET', `productos/${p.id}`);
        await api('PATCH', `productos/${p.id}`, { codigos: [...ficha.codigos, { codigo, factor }] });
        ciclo();
        listo({ producto: p, factor });
      };
      paso.replaceChildren(formar(btn, guardar,
        [h('p', null, h('b', null, p.nombre)),
          campo(t('¿Cuántas unidades trae?'), n, t('Pon 1 si es el producto suelto, o 12 si es una caja de 12.'))],
        h('div.botones', null, h('button', { onclick: elegirProducto }, t('Elegir otro')), btn)));
      n.focus();
    }
    elegirProducto();
    return paso;
  });
}
