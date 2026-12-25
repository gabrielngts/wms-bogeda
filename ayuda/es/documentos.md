# Documentos

## Encontrar un documento
id: documentos-buscar
pantalla: documentos
quien: ADMIN, BODEGA
preguntas: ¿Cómo busco una factura? | ¿Cómo encuentro una boleta o una venta? | ¿Dónde veo lo que registré ayer? | ¿Dónde están las entradas y salidas?

Cada entrada, salida, traslado, ajuste y conteo queda guardado como un documento con número.

1. Abre **Documentos**. Lo más nuevo está arriba.
2. En **Número, contacto o factura**, escribe el número, el proveedor, el cliente, o la boleta o factura.
3. Para ver un solo tipo, toca **Entradas**, **Salidas**, **Traslados**, **Ajustes** o **Conteos**.
4. Toca el documento para ver sus productos, la fecha y quién lo registró.

- Si no aparece, toca **Todos**. La app recuerda el último filtro que usaste.
- Para buscar por fecha, toca **Exportar**. Se abre la lista de documentos con el filtro **Período**.
- Para saber en qué documentos está un producto, abre su **Historial de movimientos**.

## Anular un documento
id: documentos-anular
pantalla: documentos
quien: ADMIN, BODEGA
preguntas: ¿Cómo borro una venta mal hecha? | Me equivoqué en una entrada | ¿Cómo corrijo un documento? | ¿Cómo deshago una salida? | Registré dos veces la misma factura

Sirve para deshacer un documento mal registrado. Un documento cerrado no se edita: se anula y se hace otro.

1. Abre **Documentos** y toca el documento.
2. Toca **Anular**.
3. Lee qué pasa con el stock y confirma con **Anular**.
4. Si hace falta, registra el documento de nuevo.

- Si no ves el botón, pídeselo al administrador. Un usuario de bodega solo anula lo que él mismo registró hoy.
- Si aparece **Ya se contó después**, el conteo ya corrigió el stock. Sigue solo si la mercadería de verdad se movió de vuelta.
- Si dice «No se puede anular: ya salieron 3 de estas 10 de Aceite.», esa mercadería ya no está. Corrige con un ajuste.
- Un conteo cerrado no se anula. Si quedó mal, anula el ajuste que creó.

## Ver, corregir o cancelar lo pendiente
id: documentos-pendientes
pantalla: documentos
quien: ADMIN, BODEGA
preguntas: ¿Qué me falta entregar? | ¿Qué compras no han llegado? | ¿Cómo cancelo un pedido? | ¿Cómo cambio un pedido que ya guardé? | El cliente se arrepintió de su pedido

Sirve para ver los pedidos por entregar y las compras por llegar, y para cambiar los que ya no van.

1. Abre **Documentos** y toca **Pendientes**.
2. Mira el estado: **por preparar** es el pedido de un cliente, y **por llegar** es una compra. Si ya pasó la fecha, dice **atrasado** o **atrasada**.
3. Toca el documento para abrirlo.
4. Si ya está listo, ciérralo con **Entregar** en un pedido, o **Cerrar entrada** en una compra.
5. Para corregir la lista, toca **Cambiar el pedido** o **Cambiar la compra**. Se anula, y la lista vuelve para que la corrijas y la guardes otra vez.
6. Si ya no va, toca **Anular**. El stock no cambia, y lo reservado queda libre.

- Si no ves **Pendientes**, el administrador activa **Usar pedidos y compras por llegar** en **Empresa y opciones**.
- Si no ves los botones para cambiar o anular, pídeselo a quien creó el documento o al administrador. También hace falta señal.
- Si dice «Primero termina la salida que tienes a medias.», registra o borra esa lista en **Salida** y prueba de nuevo.

## Revisar los documentos por revisar
id: documentos-revisar
pantalla: documentos
quien: ADMIN, BODEGA
preguntas: ¿Qué significa por revisar? | ¿Qué hago con un movimiento por revisar? | ¿Por qué un documento sale marcado en rojo? | Un producto quedó en negativo

Un documento queda por revisar cuando se registró después de los hechos y el stock puede no calzar. Pasa con lo hecho sin señal y con las ventas importadas.

1. Abre **Documentos** y toca **Por revisar**.
2. Toca el documento y mira sus productos.
3. Cuenta esos productos en la bodega.
4. Si la cantidad no calza, ajusta el producto.
5. El administrador toca **Ya lo revisé**, y el documento sale de la lista.

- Si un producto quedó en negativo porque falta anotar una compra, registra esa entrada.
- Si dice «Nada por revisar», no hay nada que hacer.
