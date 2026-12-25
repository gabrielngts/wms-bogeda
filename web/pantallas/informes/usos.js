// Quantas vezes e quando se abriu cada relatório neste aparelho: { chave: [vezes, momento] }.
import { estado } from '../../base/estado.js';

const llave = () => 'informes:' + estado.usuario.id;
export const usos = () => JSON.parse(localStorage.getItem(llave()) || '{}');
const guardar = (u) => localStorage.setItem(llave(), JSON.stringify(u));

export function anotarUso(clave) {
  const u = usos();
  u[clave] = [(u[clave]?.[0] || 0) + 1, Date.now()];
  guardar(u);
}
export function olvidarUso(clave) {
  const u = usos();
  delete u[clave];
  guardar(u);
}
