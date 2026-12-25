# Productos

## Buscar un producto
id: productos-buscar
pantalla: productos
quien: ADMIN, BODEGA, CONSULTA
preguntas: ¿Cómo busco un producto? | ¿Cuánto me queda de algo? | ¿Dónde veo el precio de un producto? | ¿En qué estante está la mercadería? | No encuentro un producto en la lista

Sirve para saber cuánto hay de un producto, cuánto vale y dónde está.

1. Abre **Productos**.
2. Escribe una parte del nombre, el SKU o la categoría. También puedes leer el código de barra.
3. Para acortar la lista, toca **Bajo mínimo** o **Sin stock**.
4. Toca el producto para abrir su ficha. Arriba está lo que puedes vender en tu bodega.
5. Si hay algo reservado, vencido, por llegar o en otra bodega, **Dónde está** lo muestra aparte.

- Si no aparece, toca **Todos**. La app recuerda el último filtro que usaste.
- Si tampoco está ahí, búscalo en **Desactivados**.
- El código de barra se escribe completo. Una parte no lo encuentra.

## Crear un producto
id: productos-crear
pantalla: productos
quien: ADMIN, BODEGA
preguntas: ¿Cómo agrego un producto nuevo? | ¿Cómo creo un artículo? | ¿Qué datos necesito para crear un producto? | Me llegó mercadería que no está en la lista

Sirve para agregar a la lista algo que vendes o usas. Solo el nombre es obligatorio.

1. Abre **Productos** y toca **Nuevo**.
2. Escribe el **Nombre**.
3. Lee el **Código de barra** o escríbelo. Si no tiene, déjalo vacío.
4. Si eres administrador, escribe el **Precio de venta, con IVA**.
5. Escribe cuántos hay ahora en tu bodega. En **Costo sin IVA**, lo que te cuesta cada uno.
6. Abre **Más datos** si quieres poner la categoría, el proveedor o el mínimo.
7. Toca **Guardar**.

- Si aparece **Ya existe**, toca **Ver el que existe** para no tenerlo dos veces.
- Si dice «El código 7800001000019 ya es de Aceite.», ese código está en otro producto. Revísalo ahí.
- Si marcas **Tiene vencimiento**, la app no pregunta cuánto hay. Regístralo después con una entrada, que pide el lote.
- Sin señal no se puede crear un producto. Espera a que vuelva.

## Poner varios códigos de barra o el código de la caja
id: productos-codigos
pantalla: productos
quien: ADMIN, BODEGA
preguntas: ¿Cómo agrego otro código de barra? | ¿Cómo pongo el código de la caja? | La caja tiene un código distinto al de la unidad | El mismo producto viene con dos códigos | Quiero que al leer el pack se sumen 12

Sirve para que el lector reconozca la unidad, la caja y cualquier otro código del mismo producto.

1. Abre **Productos**, toca el producto y toca **Editar**.
2. Toca **Agregar otro código**.
3. Lee el código o escríbelo.
4. En **trae**, escribe `1` si es el producto suelto, o `12` si es una caja de 12.
5. Toca **Guardar**. Desde ahora, al leer la caja se suman todas sus unidades.

- Si lees un código que no está registrado, la app muestra **Código nuevo**. Toca **Agregarlo a uno que ya existe** y elige el producto.
- Si dice «El código 7800001000019 ya es de Aceite.», quítalo primero de ese producto.
- Si dice «Revisa cuántas unidades trae cada código.», escribe un número mayor que cero.

## Imprimir etiquetas con código de barras
id: productos-etiquetas
pantalla: mas/etiquetas
quien: ADMIN, BODEGA
preguntas: ¿Cómo imprimo etiquetas? | ¿Cómo hago el código de barras de un producto que no trae? | ¿Qué impresora de etiquetas sirve? | ¿Puedo poner el precio en la etiqueta? | ¿Cómo etiqueto todo lo que llegó?

Sirve para pegar en cada producto una etiqueta que tu lector entiende, con el nombre y el precio.

1. Abre **Etiquetas**. En el celular, está dentro de **Más**.
2. Lee o busca cada producto. Con los botones de menos y más dices cuántas quieres.
3. En **Tamaño**, elige el rollo de tu impresora o la **Hoja carta con 30 etiquetas de 67 × 25 mm**.
4. Marca **Con el precio** si lo quieres en la etiqueta.
5. Mira **Así salen** y toca **Imprimir**.
6. En la ventana que se abre, elige la impresora, escala 100 % y sin márgenes.

- Si el producto no tiene código de barras, la etiqueta usa su SKU. Tu lector lo entiende igual.
- Para etiquetar lo que llegó, abre esa entrada en **Documentos** y toca **Imprimir etiquetas**.
- Si dice «El código no cabe o lleva letras que un lector no entiende. Sale sin barras.», elige un tamaño mayor o pon un código más corto.

## Poner el mínimo, el máximo y la ubicación
id: productos-minimo
pantalla: productos
quien: ADMIN, BODEGA
preguntas: ¿Cómo hago que me avise cuando queda poco? | ¿Cómo pongo un stock mínimo? | ¿Para qué sirve el máximo? | ¿Cómo anoto en qué pasillo o estante está? | ¿Cómo cambio la ubicación de un producto?

Sirve para que la app avise cuándo comprar y diga dónde está cada cosa. Cada bodega tiene sus propios datos.

1. Si tienes varias bodegas, elige una arriba de la pantalla.
2. Abre **Productos**, toca el producto y toca **Editar**.
3. En **Ubicación**, escribe el pasillo y el estante, como `A-03`.
4. En **Mínimo**, escribe con cuántos quieres el aviso.
5. En **Máximo**, escribe hasta cuántos reponer.
6. Toca **Guardar**.

- Si dice «El máximo no puede ser menor que el mínimo.», corrige uno de los dos.
- Si queda poco y no hay aviso, revisa si viene una compra en camino. Lo que está por llegar también cuenta.
- Para no recibir más el aviso, borra el mínimo.

## Ver el historial de un producto
id: productos-historial
pantalla: productos
quien: ADMIN, BODEGA, CONSULTA
preguntas: ¿Por qué cambió el stock de un producto? | ¿Dónde veo las entradas y salidas de un producto? | ¿Cuándo llegó por última vez? | El stock no me cuadra y quiero saber por qué

Sirve para ver todo lo que entró y salió de un producto, quién lo registró y cuánto quedó.

1. Abre **Productos** y toca el producto.
2. Toca **Historial de movimientos**. Lo más nuevo está arriba.
3. Mira la cantidad: con `+` entró, con `−` salió.
4. Debajo dice cuántas quedaron en esa bodega después del movimiento.
5. Toca una línea para abrir su documento. Con permiso de solo consulta, no se abre.

- Si dice «Sin movimientos», el producto todavía no entró ni salió.
- Para ver varios productos a la vez, abre el informe **Movimientos**.

## Ajustar la cantidad de un producto
id: productos-ajustar
pantalla: productos
quien: ADMIN, BODEGA
preguntas: ¿Cómo corrijo el stock? | La app dice una cantidad y en la bodega hay otra | ¿Cómo doy de baja algo que se rompió? | Me falta mercadería y quiero arreglar el número | ¿Por qué no veo la opción de ajustar?

Sirve para dejar en la app la cantidad que hay de verdad, con el motivo.

1. Cuenta el producto en la bodega.
2. Abre **Productos**, toca el producto y toca **Ajustar: la cantidad no calza con la real**.
3. Si la app lo pide, elige la **Bodega** y el **Lote**.
4. En **Hay de verdad**, escribe el total que contaste, no la diferencia.
5. En **¿Por qué?**, marca el motivo.
6. Toca **Dejar en …**.

- Si no ves la opción, tu usuario no puede ajustar. Lo permite la opción **Bodega puede ajustar**, que activa el soporte.
- Si dice «El stock de Aceite cambió de 10 a 8 mientras ajustabas. Revísalo y confirma de nuevo.», alguien registró algo recién. Revisa la cantidad y confirma.
- Para corregir muchos productos, haz un conteo en **Contar**.
- Sin señal no se puede ajustar. Espera a que vuelva.

## Desactivar o recuperar un producto
id: productos-desactivar
pantalla: productos
quien: ADMIN, BODEGA
preguntas: ¿Cómo borro un producto? | ¿Cómo elimino algo que ya no vendo? | Quiero sacar un producto de la lista | ¿Cómo recupero un producto que desactivé?

Sirve para sacar de las listas lo que ya no vendes. Un producto no se borra, y su historial se conserva.

1. Abre **Productos**, toca el producto y toca **Editar**.
2. Al final de la pantalla, toca **Desactivar este producto**.
3. Confirma con **Desactivar**.

- Si dice «Todavía hay stock. Déjalo en cero antes de desactivarlo.», registra una salida o un ajuste.
- Si dice «Está en un pedido, una compra o un conteo que sigue abierto.», ciérralo o anúlalo primero.
- Para recuperarlo, toca **Desactivados** en la lista, ábrelo y toca **Editar**. Al final está **Volver a activar este producto**.

## Controlar lote y vencimiento
id: productos-vencimiento
pantalla: productos
quien: ADMIN, BODEGA
preguntas: ¿Cómo controlo la fecha de vencimiento? | ¿Cómo hago que me avise lo que está por vencer? | ¿Dónde pongo el lote? | Vendo alimentos y necesito saber cuándo vencen | ¿Por qué no aparece la opción de vencimiento?

Sirve para anotar la fecha de cada lote. Al vender, la app saca primero lo que vence antes.

1. Pide al soporte que active **Usar lotes y vencimiento**. Se hace una sola vez.
2. Abre **Productos**, toca el producto y toca **Editar**.
3. Marca **Tiene vencimiento** y toca **Guardar**.
4. Al registrar una entrada, escribe el **Lote N°** o la fecha en **Vence**. Basta uno, pero sin fecha no hay aviso.
5. Para ver lo que vence pronto, abre **Productos** y toca **Por vencer**.

- Si dice «El lote L-204 de Aceite ya existe con otro vencimiento.», revisa la fecha en el envase.
- Si dice «Todavía hay lotes con stock. Déjalos en cero antes de quitar el vencimiento.», saca o ajusta esos lotes primero.
