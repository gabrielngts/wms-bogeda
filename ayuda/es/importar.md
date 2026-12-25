# Importar

## Importar productos y stock inicial
id: importar-productos
pantalla: mas/importar
quien: ADMIN
preguntas: ¿Cómo subo mis productos desde Excel? | ¿Cómo cargo mi stock inicial? | Tengo una planilla con mi mercadería | ¿Cómo paso mi inventario a la app? | ¿Cómo cambio muchos precios de una vez?

Sirve para crear o actualizar muchos productos de una vez, con lo que tienes de cada uno.

1. Si tienes varias bodegas, elige arriba la que recibe el stock.
2. Abre **Importar**. En el celular, está dentro de **Más**.
3. Marca **Productos y stock inicial**.
4. Toca **Elegir archivo**. Para ver un modelo, toca **Bajar una planilla de ejemplo**.
5. Revisa **Qué es cada columna**. Solo **Nombre** es obligatorio.
6. En **Revisión**, mira cuántos son nuevos y cuántos se actualizan.
7. Toca **Importar …**.

- Si un producto ya tiene movimientos, su stock no cambia. Para corregirlo, haz un conteo.
- Si dice «el precio dice 1,99. Escríbelo sin puntos, comas ni decimales», escribe `1990` en la planilla.
- Si dice «Aceite tiene vencimiento: registra su stock con una entrada», hazlo así, porque la entrada pide el lote.
- Para cambiar muchos precios, exporta el informe **Lista de productos** a Excel, corrígelo y súbelo aquí.

## Importar proveedores y clientes
id: importar-contactos
pantalla: mas/importar
quien: ADMIN
preguntas: ¿Cómo subo mi lista de clientes? | ¿Cómo cargo mis proveedores desde Excel? | Tengo los contactos en una planilla | ¿Se repiten si los subo de nuevo?

Sirve para crear o actualizar muchos proveedores y clientes de una vez.

1. Abre **Importar** y marca **Proveedores y clientes**.
2. En **¿Quiénes son?**, elige **Proveedores** o **Clientes**. Si la planilla ya lo indica, deja **Lo dice el archivo**.
3. Toca **Elegir archivo**.
4. Revisa **Qué es cada columna**. Solo **Nombre** es obligatorio.
5. Toca **Importar …**.

- Si un contacto ya existe con ese RUT o ese nombre, se actualiza y no se repite. Una celda vacía no borra nada.
- Si dice «no dice si es proveedor o cliente», elígelo en **¿Quiénes son?**.
- Si dice «el RUT es de Distribuidora Sur y el nombre es de Almacén Norte», son dos contactos distintos. Corrige esa fila.

## Importar compras
id: importar-compras
pantalla: mas/importar
quien: ADMIN
preguntas: ¿Cómo subo las facturas de compra? | ¿Cómo registro muchas compras juntas? | ¿Puedo importar la misma factura dos veces? | Subí dos veces la misma planilla de compras

Sirve para registrar compras que ya llegaron. Cada factura queda como una entrada.

1. Abre **Importar** y marca **Compras recibidas**.
2. En **¿De qué día son?**, elige la fecha. Puede ser de los últimos 30 días.
3. Toca **Elegir archivo**.
4. Revisa **Qué es cada columna**. **Código o SKU** y **Cantidad** son obligatorios.
5. Si una fila tiene un problema, su factura completa queda fuera. Corrígela y elige el archivo otra vez.
6. En **Revisión**, mira las compras, las unidades y el **Total sin IVA**.
7. Toca **Registrar …**.

- Una fila sin **Factura N°** va sola. Si queda fuera, importa después otro archivo solo con esas filas.
- Si dice «factura ya se registró.», esa factura del mismo proveedor no entra otra vez. Toca **Son otras compras, con los mismos números** solo si de verdad son otras.
- Si dice «no existe el código ACE01», crea primero el producto.
- Si dice «no hay un proveedor con el RUT 76543210-3. Impórtalo primero», créalo en **Proveedores y clientes**.
- Si dice «Aceite llegó vencido: regístralo con una entrada», hazlo en **Entrada**.

## Importar las ventas del día
id: importar-ventas
pantalla: mas/importar
quien: ADMIN
preguntas: ¿Cómo descuento lo que vendí en la caja? | Vendo con otro sistema, ¿cómo bajo el stock? | ¿Cómo subo las ventas del día? | ¿Puedo cargar las boletas de ayer? | ¿Qué pasa si subo las ventas dos veces?

Sirve para descontar del stock lo que vendiste con otro sistema, como la caja.

1. Abre **Importar** y marca **Ventas del día**.
2. En **¿De qué día son?**, elige la fecha. Puede ser de los últimos 30 días.
3. Toca **Elegir archivo**.
4. Revisa **Qué es cada columna**. **Código o SKU** y **Cantidad vendida** son obligatorios.
5. Si hay filas con problemas, corrígelas en la planilla y elígela otra vez, antes de descontar.
6. En **Revisión**, mira las unidades y el total. Toca **Descontar …**.

- Si dice «Estas ventas ya se importaron.», el mismo archivo no descuenta dos veces. Toca **Son otras ventas, con los mismos números** solo si de verdad son otras.
- Si algunas filas quedaron fuera, importa otro archivo solo con esas filas. El archivo completo, ya corregido, descuenta todo otra vez.
- Si dice «Ya importaste ventas de este día: Salida 5. Si este archivo es el mismo corregido, deja solo las filas que faltaban.», quita del archivo las ventas que ya descontaste.
- Si dice «3 productos quedan bajo cero. Se importan igual y quedan por revisar.», falta registrar una compra o contar esos productos.
- Si avisa que un producto se contó ese día o después, quita del archivo lo que vendiste antes del conteo.

## Comparar una planilla con el stock
id: importar-comparar
pantalla: mas/importar
quien: ADMIN
preguntas: ¿Cómo comparo mi Excel con la app? | ¿Mi planilla calza con el stock? | ¿Qué productos no cuadran con mi inventario? | ¿Cómo reviso sin cambiar nada? | Tengo otro sistema y quiero ver las diferencias

Sirve para saber qué cuadra y qué no entre tu planilla y la app. Solo mira: no cambia nada.

1. Elige arriba la bodega que quieres comparar.
2. Abre **Importar** y marca **Solo comparar**.
3. Toca **Elegir archivo**. La planilla necesita **Código o SKU** y **Cantidad**.
4. Mira cuántos hay en **Cuadran**, **No cuadran**, **Solo en la planilla** y **Solo en la app**.
5. Para guardar la lista completa, toca **Bajar en Excel**.

- La diferencia es lo que hay en la app menos lo que dice la planilla.
- **Solo en la planilla** son códigos que la app no conoce. Revisa si están mal escritos o si falta crear el producto.
- Para corregir el stock, cuenta esos productos en **Contar**.

## Pegar una tabla y revisar las columnas
id: importar-columnas
pantalla: mas/importar
quien: ADMIN
preguntas: ¿Puedo pegar una tabla copiada de Excel? | La app no reconoce mis columnas | ¿Cómo digo qué es cada columna? | ¿Por qué hay filas con problemas? | No se importaron todas las filas de mi planilla

Sirve para que la app entienda tu planilla, con los títulos que tenga. Nada se guarda hasta que tocas el botón final.

1. En Excel o Google Sheets, copia la tabla con sus títulos.
2. En **Importar**, marca qué trae y pégala donde dice **O pega aquí la tabla copiada de Excel**.
3. Si elegiste un archivo con varias hojas, elige una en **Hoja**.
4. En **Qué es cada columna**, corrige lo que esté mal. Si un dato no está, elige **no viene**.
5. Abre la lista de filas con problemas. Cada una dice su número y el motivo.
6. Corrige esas filas en tu planilla y pégala otra vez. Una fila con problemas no se importa.

- Si dice «Falta decir cuál columna es: Cantidad.», elige esa columna en la lista.
- Si dice «No encontré los títulos de las columnas. La primera fila debe decir qué es cada una.», agrega los títulos y copia de nuevo.
- Si dice «Es un Excel antiguo (.xls). Ábrelo y guárdalo como .xlsx.», hazlo en Excel y elige el archivo nuevo.
- Si dice «Son demasiadas filas. Sepáralo en archivos de 5.000 filas.», súbelo por partes.
