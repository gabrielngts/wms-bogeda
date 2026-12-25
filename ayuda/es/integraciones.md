# Integraciones

## Elegir cómo conectar otro sistema
id: integraciones-formas
pantalla: mas/integraciones
quien: ADMIN
preguntas: ¿Se puede conectar con mi sistema de caja? | ¿Cómo conecto Bodega con Excel? | ¿Cómo paso datos a otro programa? | ¿Tiene API?

Hay tres formas de conectar. Elige la más simple que te sirva.

1. A mano: usa **Importar** para subir una planilla y **Exportar**, en cada informe, para bajarla.
2. Para ver un informe siempre al día en Excel, Google Sheets o Power BI, crea un **Enlace vivo** desde ese informe.
3. Para que otro sistema lea o envíe datos solo, crea una llave en **Integraciones** y dásela a su técnico.

- Si no ves **Integraciones**, tu usuario no es administrador.
- La guía para el técnico está en la dirección de tu app, con `/api/v1/` al final.

## Ver un informe siempre al día en Excel o Google Sheets
id: integraciones-enlace
pantalla: informes
quien: ADMIN
preguntas: ¿Cómo tengo mi stock al día en Excel? | ¿Cómo lo conecto con Google Sheets? | Quiero una planilla que se actualice sola | ¿Sirve para Power BI?

Un enlace vivo es una dirección que trae siempre los datos de ahora, con los filtros que elegiste.

1. Abre el informe en **Informes**, pon los filtros y toca **Consultar**.
2. Toca **Exportar** y luego **Enlace vivo, que se actualiza solo**.
3. Escribe un **Nombre**, elige **Cuánto dura** y toca **Crear enlace**.
4. Para Excel, copia el texto de **Excel y Power BI: Datos, Desde la web** y pégalo en esa opción de Excel.
5. Para Google Sheets, copia el texto de **Google Sheets: pega esto en una celda** y pégalo en una celda vacía.
6. Toca **Listo**.

- El enlace se muestra una sola vez. Si lo pierdes, crea otro.
- Quien tiene el enlace ve ese informe sin usar una clave. Si llega a otra persona, revócalo en **Integraciones**.
- Si la planilla deja de actualizarse, mira el estado del enlace en **Integraciones**.

## Crear una llave para otro sistema
id: integraciones-llave
pantalla: mas/integraciones
quien: ADMIN
preguntas: ¿Cómo le doy acceso a otro sistema? | ¿Cómo creo una clave de API? | El técnico me pide una llave | ¿Cómo conecto mi tienda web?

Una llave deja que otro sistema lea o envíe datos sin usar tu clave.

1. Abre **Integraciones** y toca **Nueva**.
2. En **Nombre**, escribe el sistema que la va a usar.
3. En **Qué puede hacer**, la primera opción solo lee. **Leer y enviar** también registra productos, contactos, compras y ventas.
4. Elige **Cuánto dura** y toca **Crear llave**.
5. Junto a **Llave**, toca **Copiar** y dásela al técnico.
6. Dile que la guía está en la dirección de tu app, con `/api/v1/` al final. Toca **Listo**.

- La llave se muestra una sola vez. Si la pierdes, crea otra y revoca la anterior.
- Si dice «Ya tienes 30 llaves. Revoca una que no uses.», mira **Último uso** para saber cuál sobra.

## Revocar o reemplazar una llave
id: integraciones-revocar
pantalla: mas/integraciones
quien: ADMIN
preguntas: ¿Cómo le quito el acceso a otro sistema? | Se filtró mi enlace, ¿qué hago? | ¿Por qué mi Excel dejó de actualizarse? | ¿Qué significa llave detenida? | Mi llave venció

Sirve para cortar el acceso de un sistema o de un enlace vivo.

1. Abre **Integraciones**.
2. Busca la llave por su nombre. **Último uso** dice cuándo entró por última vez.
3. Toca **Revocar**.
4. Confirma con **Revocar**. El sistema deja de entrar al instante, y no se puede deshacer.
5. Si todavía la necesitas, crea otra y ponla en el otro sistema.

- Si dice «vencida», se acabó su plazo. Crea otra: una llave no se alarga.
- Si dice «detenida», quien la creó ya no es administrador o no puede entrar. Crea otra con tu usuario.
- Si dice «vence en 5 días», crea la nueva antes de ese día.
