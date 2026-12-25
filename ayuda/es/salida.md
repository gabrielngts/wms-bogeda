# Salida

## Registrar una venta
id: salida-venta
pantalla: salida
quien: ADMIN, BODEGA
preguntas: ¿Cómo registro una venta? | Vendí algo, ¿dónde lo anoto? | ¿Cómo descuento del stock lo que vendí? | ¿La app hace la boleta? | Me dice que no queda y sí hay | ¿Dónde pongo el número de la boleta?

Sirve para descontar del stock lo que vendiste.

1. Abre **Salida** y deja el motivo en **Venta**.
2. Si quieres, elige el cliente y escribe la **Boleta o factura N°**.
3. Lee el código de cada producto o búscalo por nombre. Si lo lees otra vez, suma uno más.
4. Corrige la cantidad. El precio solo lo cambia el administrador.
5. Revisa el **Total** y toca **Registrar salida**.

- La app no emite boletas ni facturas del SII. Solo guarda el número de la que hiciste.
- Si aparece «Solo quedan 3 de Aceite.», revisa la cantidad. Si la mercadería está ahí, registra primero la entrada que falta.
- Si aparece «De Aceite quedan 2 libres: 5 están en pedidos.», el resto está guardado para otros clientes.
- Si no alcanzas a terminar, toca **Cancelar** y elige **Dejarlo para después**. La lista te espera solo en ese aparato. Para seguir en otro, elige **Guardar como pedido**.

## Sacar algo que no es una venta
id: salida-sin-venta
pantalla: salida
quien: ADMIN, BODEGA
preguntas: Se rompió un producto | ¿Cómo boto lo que venció? | Usé mercadería en el mismo local | ¿Cómo registro una merma? | ¿Cómo devuelvo algo al proveedor? | Se echó a perder mercadería

Sirve para descontar lo que usaste, lo que se rompió o venció, y lo que devuelves al proveedor.

1. Abre **Salida**.
2. En **Motivo**, elige **Consumo interno** si lo usó el negocio, **Merma** si se rompió o venció, o **Devolución a proveedor**.
3. Escribe quién lo usó, qué pasó, o el proveedor y su **Guía o nota N°**.
4. En merma y devolución, elige en **Sale de** si está en tu bodega o en Dañados.
5. Lee o busca los productos y corrige las cantidades.
6. Toca **Registrar salida**.

- Si el proveedor no está en la lista, elige **+ Crear proveedor…**.
- Lo vencido sale con **Merma** o **Devolución a proveedor**. No sale como **Venta** ni como **Consumo interno**.
- Si aparece «No queda Aceite en Central.», revisa **Sale de**: puede estar en Dañados.

## Guardar un pedido para después
id: salida-pedido
pantalla: salida
quien: ADMIN, BODEGA
preguntas: Un cliente me encargó algo | ¿Cómo reservo productos? | ¿Cómo dejo un pedido pendiente? | Me pagaron pero lo retiran mañana | ¿Cómo aparto mercadería para un cliente? | ¿Puedo empezar en el computador y terminar en el celular? | ¿Cómo sigo en otro aparato?

Sirve para guardar lo que te piden. Queda reservado, y el stock baja solo cuando lo entregas.

1. Abre **Salida** y deja el motivo en **Venta**.
2. Elige el **Cliente**. Si no está, elige **+ Crear cliente…**.
3. Agrega los productos y las cantidades.
4. Toca **Guardar como pedido**.
5. En **¿Para cuándo es?**, pon la fecha. Si no la sabes, déjala vacía.
6. Toca **Guardar**. El pedido queda en **Inicio** y en **Documentos**.

- Si no aparece **Guardar como pedido**, pide al soporte que active **Usar pedidos y compras por llegar**.
- Sirve también para empezar en el computador y terminar en el celular. Ábrelo desde **Inicio** en el otro aparato.
- Si aparece «Elige el cliente del pedido.», elige uno. Un pedido siempre lleva cliente.
- Para corregirlo, ábrelo y toca **Cambiar el pedido**. Para soltar lo reservado, toca **Anular**. Solo puede quien lo creó o el administrador.

## Preparar y entregar un pedido
id: salida-entregar
pantalla: documentos
quien: ADMIN, BODEGA
preguntas: ¿Cómo entrego un pedido? | El cliente vino a buscar su pedido | ¿Dónde veo los pedidos por preparar? | Falta un producto del pedido | ¿Cómo armo un pedido? | ¿Puedo entregar solo una parte?

Sirve para juntar lo que pidió el cliente, revisar que esté bien y descontarlo del stock.

1. Abre **Documentos** y toca **Pendientes**. También puedes entrar desde **Inicio**.
2. Toca el pedido. Los productos vienen ordenados por su ubicación.
3. Lee cada producto al tomarlo. Si ya lo juntaste todo, toca **Está todo**.
4. Escribe la **Boleta o factura N°**, si la tienes.
5. Toca **Entregar**. Si falta algo, el botón dice **Entregar incompleto**.
6. Si falta algo, elige **Dejarlo pendiente** o **No se entregará**.

- Si aparece «Arroz no es de este pedido.», devuélvelo al estante. Para agregarlo, usa **Cambiar el pedido**.
- Si aparece «Aceite ya está completo.», ya tienes la cantidad que pidieron.
- Si paras a la mitad, lo que llevas queda guardado en ese aparato.

## Registrar la devolución de un cliente
id: salida-devolucion-cliente
pantalla: documentos
quien: ADMIN, BODEGA
preguntas: Un cliente devolvió un producto | ¿Cómo hago una devolución? | Me trajeron de vuelta algo que vendí | ¿Cómo devuelvo al stock una venta? | ¿La app hace la nota de crédito?

Sirve para devolver al stock algo que vendiste. Se hace desde la venta original y necesitas señal.

1. Abre **Documentos** y toca **Salidas**.
2. Busca la venta por su número, el cliente o la boleta, y tócala.
3. Toca **Registrar devolución**.
4. Escribe cuánto devolvieron de cada producto.
5. Toca **Registrar devolución** otra vez para confirmar.

- La app no emite la nota de crédito ni devuelve el dinero. Eso lo haces aparte.
- Si lo devuelto viene roto, abre después la ficha del producto y muévelo a Dañados.
- Si no aparece el botón, la salida está anulada, ya la devolvieron completa, o no hay señal.
- Si aparece «De esta salida solo se pueden devolver 2 de Aceite.», baja la cantidad.

## Saber qué lote sacar
id: salida-lote
pantalla: salida
quien: ADMIN, BODEGA
preguntas: ¿Qué lote vendo primero? | ¿Cómo saco lo que vence antes? | Quiero elegir el lote | ¿Por qué no me deja vender un producto vencido? | ¿Cómo sé cuál vence primero?

La app elige sola el lote que vence antes. Tú solo tomas ese del estante.

1. Abre **Salida** y agrega el producto.
2. Mira debajo de su nombre qué lote sale y cuántos se sacan de cada uno.
3. Si vas a sacar otro, cámbialo en la lista que dice **Sale primero lo que vence antes**.
4. Toma ese lote del estante.
5. Toca **Registrar salida**.

- La lista para elegir aparece solo si hay más de un lote.
- Un lote vencido no se ofrece para vender. Sácalo con el motivo **Merma**.
- Si no ves lotes, abre la ficha del producto, toca **Editar** y marca **Tiene vencimiento**. Si esa casilla no está, pide al soporte que active **Usar lotes y vencimiento**.
