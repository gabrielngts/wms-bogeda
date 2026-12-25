// O app guardado neste aparelho (sw.js), e quando há uma versão nova dele.
import { guardarIdioma } from '../base/idioma.js';
import { prepararCamara } from '../lector/camara.js';

let nueva = false;
export const hayVersion = () => nueva;

export function guardarApp() {
  const sw = navigator.serviceWorker;
  if (!sw) return;
  // A primeira troca de quem abre pela primeira vez é só a instalação. Daí em diante, é versão nova.
  let habia = Boolean(sw.controller);
  sw.addEventListener('controllerchange', () => {
    if (habia) nueva = true; else { prepararCamara(); guardarIdioma(); }
    habia = true;
  });
  sw.register('/sw.js').catch(() => {});
}
