# Products

## Find a product
id: productos-buscar
pantalla: productos
quien: ADMIN, BODEGA, CONSULTA
preguntas: How do I find a product? | How many do I have left of something? | Where do I see the price of a product? | Which shelf is it on? | I cannot find a product in the list

Use it to see how many you have of a product, its price and where it is.

1. Open **Products**.
2. Type part of the name, the SKU or the category. You can also scan the barcode.
3. To shorten the list, tap **Below minimum** or **Out of stock**.
4. Tap the product to open its page. At the top is what you can sell in your warehouse.
5. If some of it is reserved, expired, on the way or in another warehouse, **Where it is** shows it separately.

- If it does not appear, tap **All**. The app remembers the last filter you used.
- If it is not there either, look in **Inactive**.
- Type the whole barcode. Part of it does not find the product.

## Create a product
id: productos-crear
pantalla: productos
quien: ADMIN, BODEGA
preguntas: How do I add a new product? | How do I create an item? | What do I need to create a product? | Goods arrived that are not in the list

Use it to add something you sell or use to the list. Only the name is required.

1. Open **Products** and tap **New**.
2. Write the **Name**.
3. Scan the **Barcode** or type it. If there is none, leave it empty.
4. If you are an administrator, write the **Selling price, with VAT**.
5. Write how many there are now in your warehouse. In **Cost without VAT**, what each one costs you.
6. Open **More details** if you want to set the category, the supplier or the minimum.
7. Tap **Save**.

- If **It already exists** appears, tap **View the existing one** so you do not have it twice.
- If it says «The code 7800001000019 already belongs to Oil.», that code is on another product. Check it there.
- If you tick **Has an expiry date**, the app does not ask how many there are. Record them later with a goods-in document, which asks for the batch.
- You cannot create a product without signal. Wait until it is back.

## Add several barcodes or the code on the box
id: productos-codigos
pantalla: productos
quien: ADMIN, BODEGA
preguntas: How do I add another barcode? | How do I add the code on the box? | The box has a different code from the single item | The same product comes with two codes | I want 12 to be added when I scan the pack

Use it so the scanner recognizes the single item, the box and any other code of the same product.

1. Open **Products**, tap the product and tap **Edit**.
2. Tap **Add another code**.
3. Scan the code or type it.
4. In **holds**, type `1` if it is a single item, or `12` if it is a box of 12.
5. Tap **Save**. From now on, scanning the box adds all its units.

- If you scan a code that is not registered, the app shows **New code**. Tap **Add it to an existing one** and choose the product.
- If it says «The code 7800001000019 already belongs to Oil.», remove it from that product first.
- If it says «Check how many units each code holds.», type a number greater than zero.

## Print barcode labels
id: productos-etiquetas
pantalla: mas/etiquetas
quien: ADMIN, BODEGA
preguntas: How do I print labels? | How do I make a barcode for a product that has none? | Which label printer works? | Can I put the price on the label? | How do I label everything that arrived?

Use it to stick on each product a label your scanner can read, with the name and the price.

1. Open **Labels**. On the phone, it is inside **More**.
2. Scan or search for each product. With the minus and plus buttons you say how many you want.
3. In **Size**, choose the roll of your printer or the **Letter sheet with 30 labels, 67 × 25 mm**.
4. Check **With the price** if you want it on the label.
5. Look at **How they look** and tap **Print**.
6. In the window that opens, choose the printer, 100% scale and no margins.

- If the product has no barcode, the label uses its SKU. Your scanner reads it just the same.
- To label what arrived, open that receipt in **Documents** and tap **Print labels**.
- If it says «The code does not fit or has letters a scanner cannot read. It prints without bars.», choose a larger size or set a shorter code.

## Set the minimum, the maximum and the location
id: productos-minimo
pantalla: productos
quien: ADMIN, BODEGA
preguntas: How do I get a warning when stock is low? | How do I set a minimum stock? | What is the maximum for? | How do I note the aisle or shelf? | How do I change the location of a product?

Use it so the app tells you when to buy and where each thing is. Each warehouse has its own values.

1. If you have several warehouses, choose one at the top of the screen.
2. Open **Products**, tap the product and tap **Edit**.
3. In **Location**, type the aisle and the shelf, such as `A-03`.
4. In **Minimum**, type the quantity at which you want the warning.
5. In **Maximum**, type how many to restock up to.
6. Tap **Save**.

- If it says «The maximum cannot be lower than the minimum.», correct one of the two.
- If stock is low and there is no warning, check whether a purchase is on its way. What is on the way also counts.
- To stop the warning, clear the minimum.

## See the history of a product
id: productos-historial
pantalla: productos
quien: ADMIN, BODEGA, CONSULTA
preguntas: Why did the stock of a product change? | Where do I see what came in and out of a product? | When did it last arrive? | The stock does not add up and I want to know why

Use it to see everything that came in and out of a product, who recorded it and how many were left.

1. Open **Products** and tap the product.
2. Tap **Movement history**. The newest is at the top.
3. Look at the quantity: with `+` it came in, with `−` it went out.
4. Below it says how many were left in that warehouse after the movement.
5. Tap a line to open its document. With view-only permission, it does not open.

- If it says «No movements», the product has not come in or gone out yet.
- To see several products at once, open the **Movements** report.

## Adjust the quantity of a product
id: productos-ajustar
pantalla: productos
quien: ADMIN, BODEGA
preguntas: How do I correct the stock? | The app says one quantity and the warehouse has another | How do I write off something that broke? | Goods are missing and I want to fix the number | Why can I not see the option to adjust?

Use it to leave in the app the quantity that is really there, with the reason.

1. Count the product in the warehouse.
2. Open **Products**, tap the product and tap **Adjust: the quantity does not match the real one**.
3. If the app asks, choose the **Warehouse** and the **Batch**.
4. In **Really there**, type the total you counted, not the difference.
5. Under **Why?**, tick the reason.
6. Tap **Set to …**.

- If you do not see the option, your user cannot adjust. The option **Warehouse users can adjust** allows it, and support turns it on.
- If it says «Stock of Oil changed from 10 to 8 while you were adjusting. Check it and confirm again.», someone has just recorded something. Check the quantity and confirm.
- To correct many products, do a stock count in **Count**.
- You cannot adjust without signal. Wait until it is back.

## Deactivate or recover a product
id: productos-desactivar
pantalla: productos
quien: ADMIN, BODEGA
preguntas: How do I delete a product? | How do I remove something I no longer sell? | I want to take a product off the list | How do I recover a product I deactivated?

Use it to take what you no longer sell off the lists. A product is not deleted, and its history is kept.

1. Open **Products**, tap the product and tap **Edit**.
2. At the bottom of the screen, tap **Deactivate this product**.
3. Confirm with **Deactivate**.

- If it says «There is still stock. Set it to zero before deactivating it.», record a goods-out document or an adjustment.
- If it says «It is in an order, a purchase or a count that is still open.», close it or void it first.
- To recover it, tap **Inactive** in the list, open it and tap **Edit**. At the bottom is **Activate this product again**.

## Control batches and expiry dates
id: productos-vencimiento
pantalla: productos
quien: ADMIN, BODEGA
preguntas: How do I control the expiry date? | How do I get a warning about what is about to expire? | Where do I enter the batch? | I sell food and need to know when it expires | Why does the expiry option not appear?

Use it to note the date of each batch. When you sell, the app takes first what expires first.

1. Ask support to turn on **Use batches and expiry**. You do this only once.
2. Open **Products**, tap the product and tap **Edit**.
3. Tick **Has an expiry date** and tap **Save**.
4. When you record goods in, type the **Batch No.** or the date in **Expires**. One is enough, but without a date there is no warning.
5. To see what expires soon, open **Products** and tap **Expiring**.

- If it says «Batch L-204 of Oil already exists with another expiry date.», check the date on the package.
- If it says «There are still batches in stock. Set them to zero before removing the expiry.», take out or adjust those batches first.
