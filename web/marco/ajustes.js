// O que se escolhe para este aparelho, sem mexer na conta.
import { campo, elegir } from '../base/formularios.js';

const TEMAS = [['', 'Como el aparato'], ['claro', 'Claro'], ['oscuro', 'Oscuro']];

/** tema.js escuta o evento e pinta. */
const tema = () => elegir(TEMAS, localStorage.getItem('tema'), { onchange: (ev) => {
  if (ev.target.value) localStorage.setItem('tema', ev.target.value); else localStorage.removeItem('tema');
  dispatchEvent(new Event('tema'));
} });

export const ajustesDelAparato = () => [campo('Colores', tema())];
