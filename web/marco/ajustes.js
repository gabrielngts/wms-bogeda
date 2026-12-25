// O idioma e as cores de quem usa.
import { campo, elegir } from '../base/formularios.js';
import { idioma, IDIOMAS, t, usarIdioma } from '../base/idioma.js';
import { avisarCambio } from './recuerdo.js';

const TEMAS = [['', t('Como el aparato')], ['claro', t('Claro')], ['oscuro', t('Oscuro')]];

/** tema.js escuta o evento e pinta. */
const tema = () => elegir(TEMAS, localStorage.getItem('tema'), { onchange: (ev) => {
  if (ev.target.value) localStorage.setItem('tema', ev.target.value); else localStorage.removeItem('tema');
  dispatchEvent(new Event('tema'));
  avisarCambio();
} });

/** «idioma-nuevo»: escolhido aqui, e a conta ainda não sabe. */
const lengua = () => elegir(Object.entries(IDIOMAS), idioma, { onchange: (ev) => {
  localStorage.setItem('idioma-nuevo', '1');
  usarIdioma(ev.target.value);
} });

export const ajustesDelAparato = () => [campo(t('Idioma'), lengua()), campo(t('Colores'), tema())];
