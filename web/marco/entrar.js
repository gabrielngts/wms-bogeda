// Entrar e criar conta.
import { h } from '../base/elementos.js';
import { campo, formar } from '../base/formularios.js';
import { t } from '../base/idioma.js';
import { api } from '../base/servidor.js';
import { contactoDeSoporte, version } from './pie.js';

const texto = (props) => h('input', { required: true, ...props });
const correo = () => texto({ type: 'email', autocomplete: 'username', autocapitalize: 'off', maxLength: 254 });

/** Campo de clave com o botão que a mostra. */
function campoClave(input, ayuda) {
  const c = campo(t('Clave'), input, ayuda);
  const ver = h('button.quieto', { onclick: () => {
    const oculto = input.type === 'password';
    input.type = oculto ? 'text' : 'password';
    ver.textContent = oculto ? t('Ocultar') : t('Ver');
  } }, t('Ver'));
  c.classList.add('con-boton');
  c.append(ver);
  return c;
}

/** `alta`: «abierta», «codigo» o «cerrada». Una invitación llega como #/invitacion/CODIGO. */
export function entrar(listo, alta = 'cerrada') {
  const invitacion = decodeURIComponent(location.hash.match(/^#\/invitacion\/([\w-]+)$/)?.[1] ?? '');
  const caja = h('div.puerta'), contacto = contactoDeSoporte();

  function mostrar(campos, boton, enviar, pie) {
    const btn = h('button.principal.ancho', { type: 'submit' }, boton);
    caja.replaceChildren(h('div.tarjeta', null,
      h('div.rotulo', null, h('img', { src: 'icono.svg', alt: '', width: 44, height: 44 }), h('h1', null, 'Bodega')),
      formar(btn, async () => listo(await enviar()), campos, btn, { noValidate: false }), pie),
    h('p.version', null, version(), contacto && [' · ', contacto]));
    caja.querySelector('input').focus();
  }
  function ingreso() {
    const email = correo(), clave = texto({ type: 'password', autocomplete: 'current-password', maxLength: 200 });
    mostrar([campo(t('Correo'), email), campoClave(clave)], t('Entrar'),
      () => api('POST', 'entrar', { email: email.value, clave: clave.value }),
      [h('p.nota.olvido', null, t('¿Olvidaste tu clave? El administrador de tu negocio te da otra en Usuarios.')),
        alta !== 'cerrada' && h('button.quieto.ancho', { onclick: cuenta }, t('Crear una cuenta'))]);
  }
  function cuenta() {
    const codigo = alta === 'codigo' && texto({ autocomplete: 'off', autocapitalize: 'off', spellcheck: false, maxLength: 80, value: invitacion });
    const empresa = texto({ autocomplete: 'organization', maxLength: 120 }), nombre = texto({ autocomplete: 'name', maxLength: 80 });
    const email = correo(), clave = texto({ type: 'password', autocomplete: 'new-password', minLength: 8, maxLength: 200 });
    mostrar([codigo && !invitacion && campo(t('Código de invitación'), codigo), campo(t('Nombre de tu negocio'), empresa), campo(t('Tu nombre'), nombre),
      campo(t('Correo'), email), campoClave(clave, t('Al menos 8 letras o números.'))], t('Crear cuenta'),
    () => api('POST', 'cuenta', { codigo: codigo ? codigo.value.trim() : undefined, empresa: empresa.value, nombre: nombre.value, email: email.value, clave: clave.value }),
    h('button.quieto.ancho', { onclick: ingreso }, t('Ya tengo cuenta')));
  }
  queueMicrotask(invitacion && alta === 'codigo' ? cuenta : ingreso);
  return caja;
}
