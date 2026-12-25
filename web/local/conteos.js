// Contagens deste aparelho: cada número fica aqui até o servidor confirmar.
import { avisar } from '../base/avisos.js';
import { estado } from '../base/estado.js';
import { t } from '../base/idioma.js';
import { api, Falla } from '../base/servidor.js';
import { escribir, local } from './almacen.js';
import { seReintenta } from './cola.js';

export const guardarConteo = (c) => {
  local.conteos.set(c.uid, c);
  return escribir(['conteos'], (s) => s.put(c));
};
export async function borrarConteo(c) {
  local.conteos.delete(c.uid);
  await escribir(['conteos'], (s) => s.delete(c.uid));
  local.alCambiar();
}
export const conteoDe = (bodega) => [...local.conteos.values()].find((c) => c.bodega === bodega);
export const sinSubir = (c) => Object.values(c.lineas).filter((l) => !l.subido);
/** Documentos e linhas contadas que o servidor ainda não tem. */
export const porSubir = () => local.cola.length + [...local.conteos.values()].reduce((s, c) => s + sinSubir(c).length, 0);
/** Já chegou ao servidor alguma vez, ainda que depois tenha mudado aqui. */
const conocida = (l) => (l.base ?? null) !== null;

/** Junta o que o servidor sabe com o que só este aparelho contou. O que não subiu nunca se pisa. */
export async function adoptar(c, r) {
  const antes = c.uid;
  Object.assign(c, {
    uid: r.uid, id: r.id, numero: r.numero, alcance: r.alcance, valor: r.valor, bodega: r.bodega,
    puede_cerrar: r.puede_cerrar, se_descarta: r.se_descarta,
  });
  const suyas = new Set(r.lineas.map((x) => x.producto));
  for (const [k, l] of Object.entries(c.lineas)) if (l.subido && !suyas.has(l.producto)) delete c.lineas[k];
  for (const x of r.lineas) {
    if (!c.lineas[x.producto] || c.lineas[x.producto].subido) {
      c.lineas[x.producto] = { ...x, base: x.cantidad, subido: true };
    }
  }
  if (r.estado !== 'PENDIENTE') c.cerrado = true;
  if (antes !== c.uid) await borrarConteo({ uid: antes });
  await guardarConteo(c);
}

/** Produto na mão de quem está contando agora: só sobe quando passar ao seguinte. */
export const enMano = { producto: null };

export async function subirConteo(c) {
  if (c.cerrado) return;
  try {
    if (!c.id) await abrirAlla(c);
    for (;;) {
      const van = Object.values(c.lineas).filter((l) => !l.subido && !l.choque && !l.error && l.producto !== enMano.producto).slice(0, 200)
        .map((l) => ({ producto: l.producto, cantidad: l.cantidad, contado_en: l.contado_en, previa: l.base ?? null, quitar: l.quitar }));
      if (!van.length) return;
      const r = await api('POST', `conteos/${c.id}/contar`, { lineas: van }, { callado: true });
      r.lineas.forEach((x, i) => respuesta(c, van[i], x));
      await guardarConteo(c);
      local.alCambiar();
    }
  } catch (e) {
    if (e.codigo !== 'conteo_cerrado') {
      if (e instanceof Falla && !seReintenta(e)) avisar(e.message, true);
      throw e;
    }
    await terminado(c);
  }
}
async function abrirAlla(c) {
  const d = { uid: c.uid, bodega: c.bodega, alcance: c.alcance, valor: c.valor, fecha: c.fecha };
  try {
    await adoptar(c, await api('POST', 'conteos', d, { callado: true }));
  } catch (e) {
    if (e.codigo !== 'conteo_abierto') throw e;
    // Outra pessoa abriu antes: as duas contagens viram uma.
    await adoptar(c, await api('GET', 'conteos/' + e.datos.conteo, null, { callado: true }));
    avisar(t('Ya había un conteo abierto. Lo tuyo se sumó al Conteo {n}.', { n: c.numero }));
  }
}
function respuesta(c, mandado, x) {
  const l = c.lineas[mandado.producto];
  if (!l) return;
  const igual = l.contado_en === mandado.contado_en && l.cantidad === mandado.cantidad;
  if (x.estado === 'error') { if (igual) l.error = x.texto; return; }
  if (x.estado === 'ya_contado' && x.cantidad !== mandado.cantidad) { l.choque = { cantidad: x.cantidad, quien: x.quien }; return; }
  l.base = x.cantidad;
  if (!igual) return; // mudou enquanto subia: vai na próxima
  if (l.quitar) delete c.lineas[mandado.producto];
  else l.subido = true;
}

/** Fechada em outro aparelho. Se aqui não falta nada, some. Se falta, a tela mostra o que ficou de fora. */
async function terminado(c) {
  c.cerrado = true;
  if (sinSubir(c).length) { await guardarConteo(c); return; }
  avisar(t('El Conteo {n} ya se cerró.', { n: c.numero }));
  await borrarConteo(c);
}
/** O que os outros contaram. Só pede se a quantidade mudou, ou se a contagem já não está aberta. */
export async function verOtros(c) {
  if (!c.id || c.cerrado) return;
  const suyo = estado.conteos.find((x) => x.id === c.id);
  if (suyo?.contados === Object.values(c.lineas).filter(conocida).length) return;
  await adoptar(c, await api('GET', 'conteos/' + c.id, null, { callado: true }));
  if (c.cerrado) await terminado(c);
}
