// Entrar e criar conta.
import { api, campo, Falla, h } from '../piezas.js';

/** `alta`: «abierta», «codigo» o «cerrada». Una invitación llega como #/invitacion/CODIGO. */
export function entrar(listo, alta = 'cerrada') {
  const invitacion = decodeURIComponent(location.hash.match(/^#\/invitacion\/([\w-]+)$/)?.[1] ?? '');
  const caja = h('div.puerta');
  const formulario = (campos, boton, enviar, pie) => {
    const error = h('p.error', { hidden: true, role: 'alert' });
    const btn = h('button.principal.ancho', { type: 'submit' }, boton);
    caja.replaceChildren(h('div.tarjeta', null,
      h('div.rotulo', null, h('img', { src: 'icono.svg', alt: '', width: 44, height: 44 }), h('h1', null, 'Bodega')),
      h('form', {
        onsubmit: async (ev) => {
          ev.preventDefault();
          if (btn.disabled) return;
          btn.disabled = true;
          error.hidden = true;
          try {
            listo(await enviar());
          } catch (e) {
            if (!(e instanceof Falla)) throw e;
            error.textContent = e.message;
            error.hidden = false;
          } finally {
            btn.disabled = false;
          }
        },
      }, campos, error, btn), pie));
    caja.querySelector('input').focus();
  };
  const texto = (props) => h('input', { required: true, ...props });
  const conVer = (input) => {
    const ver = h('button.quieto', {
      type: 'button',
      onclick: () => {
        const oculto = input.type === 'password';
        input.type = oculto ? 'text' : 'password';
        ver.textContent = oculto ? 'Ocultar' : 'Ver';
      },
    }, 'Ver');
    return ver;
  };
  const correo = () => texto({ type: 'email', autocomplete: 'username', autocapitalize: 'off', maxLength: 254 });

  function ingreso() {
    const email = correo();
    const clave = texto({ type: 'password', autocomplete: 'current-password', maxLength: 200 });
    const c = campo('Clave', clave);
    c.classList.add('con-boton');
    c.append(conVer(clave));
    formulario([campo('Correo', email), c], 'Entrar',
      () => api('POST', 'entrar', { email: email.value, clave: clave.value }),
      [h('p.nota.olvido', null, '¿Olvidaste tu clave? El administrador de tu negocio te da otra en Más, Usuarios.'),
        alta !== 'cerrada' && h('button.quieto.ancho', { type: 'button', onclick: cuenta }, 'Crear una cuenta')]);
  }
  function cuenta() {
    const codigo = alta === 'codigo' && texto({ autocomplete: 'off', autocapitalize: 'off', spellcheck: false, maxLength: 80, value: invitacion });
    const empresa = texto({ autocomplete: 'organization', maxLength: 120 });
    const nombre = texto({ autocomplete: 'name', maxLength: 80 });
    const email = correo();
    const clave = texto({ type: 'password', autocomplete: 'new-password', minLength: 8, maxLength: 200 });
    const c = campo('Clave', clave, 'Al menos 8 letras o números.');
    c.classList.add('con-boton');
    c.append(conVer(clave));
    formulario([codigo && !invitacion && campo('Código de invitación', codigo), campo('Nombre de tu negocio', empresa), campo('Tu nombre', nombre), campo('Correo', email), c], 'Crear cuenta',
      () => api('POST', 'cuenta', { codigo: codigo ? codigo.value.trim() : undefined, empresa: empresa.value, nombre: nombre.value, email: email.value, clave: clave.value }),
      h('button.quieto.ancho', { type: 'button', onclick: ingreso }, 'Ya tengo cuenta'));
  }
  queueMicrotask(invitacion && alta === 'codigo' ? cuenta : ingreso);
  return caja;
}
