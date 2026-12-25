# Reports

## See and filter a report
id: informes-ver
pantalla: informes
quien: ADMIN, BODEGA, CONSULTA
preguntas: Where are the reports? | How do I see a report for another date? | How do I filter by warehouse or category? | How do I sort from highest to lowest? | Why can I not see the sales?

A report is a ready-made table with your data as it is right now.

1. Open **Reports**. On the phone, it is inside **More**.
2. Tap a report, or type its name in **Search for a report**.
3. Change the filters, such as **Period** or **Category**. On the phone, tap **Filters** first.
4. Tap **Run**.
5. To find a row, type in **Search the result**.
6. On the PC, tap the title of a column to sort. Tap it again to reverse the order. On the phone, tap **Filters** and choose in **Sort by**.

- If it says «Nothing in this report», try another period or other filters.
- If it says «Showing the first 1.000 rows of 3.500. Totals count them all.», export it to Excel to see them all.
- If it says «That is too much for one query. Choose a shorter period or one warehouse.», change those filters.
- If a report is missing, your user has no permission. The ones on sales, purchases and stock value are for the administrator.

## Export, print or send a report
id: informes-exportar
pantalla: informes
quien: ADMIN, BODEGA, CONSULTA
preguntas: How do I get a report into Excel? | How do I save it as PDF? | How do I print the product list? | How do I send a report to my accountant? | How do I download a spreadsheet with my data?

Use it to take a report to Excel, to paper or to another person, with the filters it has now.

1. Open the report in **Reports**, set the filters and tap **Run**.
2. Tap **Export**.
3. To download a spreadsheet, choose **Excel**.
4. For paper or PDF, choose **Print or save as PDF**. In the window that opens, choose the printer or save as PDF.
5. To send it to someone who uses the app, copy the address in the browser. It already carries the filters.

- Whoever opens the address signs in with their own user and needs permission for that report. If they do not use the app, send them the file.
- Only you can see your own report. Its address does not work for another person.
- Printing takes up to 1,000 rows. If there are more, use **Excel**.
- If it says «There are 25.000 rows and a file holds up to 20.000. Choose a shorter period or one warehouse.», change the filters and export it in parts.

## Create my own report and merge rows
id: informes-propio
pantalla: informes
quien: ADMIN, BODEGA
preguntas: How do I make my own report? | How do I add or remove columns? | How do I see sales by category? | How do I add up equal rows? | How do I delete a report I saved?

Use it to start from a ready-made report, choose its columns and save it with another name.

1. In **Reports**, open the one closest to what you want.
2. Tap **Customize**.
3. Tick the columns you want. The arrows change their order.
4. Tick **Merge equal rows** to add them up. To see one row per category, untick the product and the SKU, and leave **Category**.
5. To try it without saving, tap **Just view**.
6. To save it, tap **Customize** again, write a **Name** and tap **Save**.
7. You find it in **Mine**. Only you can see it.

- If it says «You already have a report with that name.», write another one.
- To change one of yours, open it, tap **Customize** and then **Save**. To make a copy, tap **Save as new**.
- To delete it, open it, tap **Customize** and then **Delete this report**. Your data does not change.

## What do I have to buy?
id: informes-que-comprar
pantalla: informes/reponer
quien: ADMIN, BODEGA, CONSULTA
informe: reponer?orden=disponible
preguntas: What do I have to buy? | What am I short of? | What do I order from the supplier? | Which products are running out? | How much do I have to restock?

The **Restock** report shows the products that reached their minimum and how many to order of each.

1. Open **Reports** and tap **Restock**.
2. Look at **To order**: it is what is missing to reach the maximum. Without a maximum, the app uses twice the minimum.
3. Compare it with **Out in 30 days** to see if that quantity is enough.
4. Look at **On the way**: it is what you already bought. **To order** already takes it off.
5. Tap the **Order** button. The app makes one group for each supplier and warehouse.
6. Tap **Create purchase**. Check the quantities and tap **Leave as on the way**.
7. To send the list, tap **Send by WhatsApp**. It uses the phone number of the supplier.

- If a product is missing, it has no minimum or there is still enough. The minimum is set on its page.
- The group uses the **Usual supplier** on the page of each product.
- If **Create purchase** does not appear, your business does not use purchases on the way. Ask support to turn them on.

## What expires this month?
id: informes-que-vence
pantalla: informes/vencimientos
quien: ADMIN, BODEGA, CONSULTA
informe: vencimientos
preguntas: What is about to expire? | What expires this month? | What is about to expire? | Do I have anything expired? | Which goods do I have to sell soon?

The **Expiry dates** report shows, batch by batch, what already expired and what expires soon.

1. Open **Reports** and tap **Expiry dates**.
2. In **Expires within (days)**, type how many days to look ahead, such as `30`. Tap **Run**.
3. Look at **Expires**: it is the date of the batch.
4. Look at **Days to expiry**: it is the time left. A negative number says it already expired.
5. Look at **Quantity**: it is what you have of that batch. The administrator also sees **Value at cost**.

- If you do not see the report, ask support to turn on **Use batches and expiry**.
- If a product is missing, check that **Has an expiry date** is ticked and that its batch has a date.
- What is already in **Damaged** appears only if you choose that warehouse in the filter.

## What is not selling?
id: informes-que-no-se-vende
pantalla: informes/quietos
quien: ADMIN, BODEGA
informe: quietos
preguntas: What is not selling? | Which products are sitting still? | Which goods have I had for a long time? | What should I clear out?

The **No movement** report shows the products that have stock and have not gone out for a while.

1. Open **Reports** and tap **No movement**.
2. In **Not out for (days)**, type from how many days you want to look, such as `60`. Tap **Run**.
3. Look at **Days without going out**: at the top is what has been still the longest.
4. Look at **Stock**: it is what you have. The administrator also sees **Value at cost**, the money tied up there.

- If **Last out** is empty, it never went out. The days are counted from when the product was created.
- Only sales and internal use count as going out. Waste or a transfer does not count.

## What sells the most?
id: informes-que-mas-sale
pantalla: informes/ventas_producto
quien: ADMIN
informe: ventas_producto
preguntas: What sells the most? | What do I sell most of? | What is my best product? | What are the best sellers?

The **Sales by product** report shows how much you sold of each product and how much it left you.

1. Open **Reports** and tap **Sales by product**.
2. Choose the **Period** and tap **Run**.
3. Look at **Sales with VAT**: at the top is the product that brought in the most money.
4. Look at **Sold**: it is the quantity. On the PC, tap that title to sort by what goes out the most.
5. Look at **Margin**: it is the sale without VAT minus the cost. **Margin %** says what part of the sale you keep.

- If **Margin %** says 100 %, the product had no cost when it was sold. Enter it in its next purchase.
- Returns are taken off, and voided documents do not count.
- To see the few products that make almost all the sales, open the **ABC** report.

## Which product earns me the most?
id: informes-que-mas-gana
pantalla: informes/ventas_producto
quien: ADMIN
informe: ventas_producto?orden=-margen
preguntas: Which product earns me the most money? | What leaves the most profit? | What is the most profitable product? | What should I sell?

What sells the most is not always what leaves the most. The **Sales by product** report shows both.

1. Open **Reports** and tap **Sales by product**.
2. Choose the **Period** and tap **Run**.
3. On the PC, tap the title **Margin** to sort. On the phone, tap **Filters** and choose in **Sort by**.
4. Look at **Margin %**: it says what part of the sale you keep.

- **Margin** is the sale without VAT minus the cost. It does not take off rent or salaries.
- If **Margin %** says 100 %, the product had no cost when it was sold.

## What is left to deliver?
id: informes-que-falta-entregar
pantalla: informes/pendientes
quien: ADMIN, BODEGA
informe: pendientes?tipo=SALIDA
preguntas: What do I still have to deliver? | Which orders are pending? | What has to be prepared today? | Which orders are late? | How many orders are left?

The **To deliver and on the way** report puts together all the open orders, product by product.

1. Open **Reports** and tap **To deliver and on the way**.
2. In **Type**, choose **Goods out** and tap **Run**.
3. Look at **Delivery**: at the top is what goes out first.
4. To prepare one, tap its **Document**. It opens ready to deliver.

- To take the list to the warehouse, tap **Export** and choose **Print or save as PDF**.
- If this report does not appear, your business does not use orders. Ask support to turn on **Use orders and purchases on the way**.

## What is still to arrive?
id: informes-que-falta-llegar
pantalla: informes/pendientes
quien: ADMIN, BODEGA
informe: pendientes?tipo=ENTRADA
preguntas: What is still to arrive? | Which purchases have not arrived? | What is on the way? | What does the supplier still have to send?

The **To deliver and on the way** report also puts together the purchases you are waiting for.

1. Open **Reports** and tap **To deliver and on the way**.
2. In **Type**, choose **Goods in** and tap **Run**.
3. Look at **Contact** to know who to call, and at **Delivery** to know when it arrives.
4. When it arrives, tap its **Document**. It opens ready to receive.

- A purchase with no date goes at the end.
- If this report does not appear, your business does not use purchases on the way. Ask support to turn on **Use orders and purchases on the way**.

## How much is my stock worth?
id: informes-cuanto-vale
pantalla: informes/valor
quien: ADMIN
informe: valor
preguntas: How much is my stock worth? | How much money do I have in goods? | What is my inventory worth? | How much have I invested in the warehouse?

The **Stock value** report shows what you have is worth, at cost and at selling price.

1. Open **Reports** and tap **Stock value**.
2. Go down to the last row, **Total**.
3. Look at **Value at cost**: it is what it cost you, without VAT.
4. Look at **Value at sale price**: it is what comes in if you sell it all, with VAT.
5. To see one part, choose **Warehouse** or **Category** and tap **Run**.

- A product without a cost is worth zero. Its cost comes from the purchases you record.
- Negative stock lowers the total. Correct it before you use the number.
- What is in **Damaged** does not count.

## How much did I sell yesterday?
id: informes-cuanto-vendi
pantalla: informes/ventas_periodo
quien: ADMIN
informe: ventas_periodo
preguntas: How much did I sell yesterday? | How much did I sell today? | How much have I sold this month? | How was the week? | How much did I earn this month?

The **Sales by period** report adds up your sales by day, week or month.

1. Open **Reports** and tap **Sales by period**. Each row is a day, and the newest is at the top.
2. Find the row with yesterday's date.
3. Look at **Sales with VAT**: it is the total sold. **Net sales** is the same without VAT.
4. Look at **Sales**: it is how many sales you made. **Sold** is how many units went out.
5. Look at **Margin**: it is the net sales minus the cost.
6. To see weeks or months, change **Group by**. For other dates, change **Period**. Then tap **Run**.

- If a day does not appear, it has no sales recorded.
- It only counts what you record as a sale or what you import from your other system.
- A return is taken off on the day you record it.

## How much did I lose this month?
id: informes-cuanto-perdi
pantalla: informes/merma
quien: ADMIN, BODEGA
informe: merma
preguntas: How much did I lose this month? | How many goods broke? | How much did I throw away because it expired? | How much was stolen from me?

The **Waste** report shows what broke, expired or got lost.

1. Open **Reports** and tap **Waste**.
2. In **Period**, choose **This month** and tap **Run**.
3. Look at **Reason**: it says why it was lost.
4. Look at **Went out**: it is the quantity.
5. The administrator also sees **Cost of what went out**. It is the money lost, and the total is in the last row.

- What was missing in a count is not here. Look for it in **Count differences**.
- What arrived damaged in a purchase is not here either. The administrator sees it in **Purchases by supplier**.

## Who do I buy from?
id: informes-a-quien-compro
pantalla: informes/compras_proveedor
quien: ADMIN
informe: compras_proveedor
preguntas: Who do I buy the most from? | How much have I bought from a supplier? | How much did I spend on goods? | Which supplier sends me damaged things?

The **Purchases by supplier** report adds up what you bought from each one.

1. Open **Reports** and tap **Purchases by supplier**.
2. Choose the **Period** and tap **Run**.
3. Look at **Value at cost**: it is the total bought, without VAT. At the top is who you bought the most from.
4. Look at **Purchases**: it is how many purchases there were. **Arrived** is how many units.
5. Look at **Damaged**: it is how many arrived damaged.

- A row without a name adds up the purchases recorded without a supplier.
- Purchases on the way do not count until you receive them.

## Who moved a product?
id: informes-quien-movio
pantalla: informes/movimientos
quien: ADMIN, BODEGA
informe: movimientos
preguntas: Who moved a product? | Who took goods out of the warehouse? | What did a worker record today? | Where did the missing goods go?

The **Movements** report shows everything that came in and went out, with the time and the person who recorded it.

1. Open **Reports** and tap **Movements**.
2. Choose the **Period** and tap **Run**.
3. In **Search the result**, type the product or the name of the person.
4. Look at **Recorded by**: it says who it was. **Date and time** says when.
5. Look at **Quantity**: with `−`, it went out. **Balance** is what was there afterwards.
6. Tap the document to see the whole movement.

- For one product only, open its page and tap **Movement history**.
- A transfer shows in two rows: one in the warehouse that sends and one in the warehouse that receives.
- A voided document appears together with the one that voids it.

## What differences did the count leave?
id: informes-diferencias-conteo
pantalla: informes/diferencias
quien: ADMIN, BODEGA
informe: diferencias
preguntas: What differences did the count leave? | What was missing in the inventory? | What was left over in the count? | How much money was missing in the count?

The **Count differences** report shows what did not match in the closed counts.

1. Open **Reports** and tap **Count differences**.
2. Choose the **Period** and tap **Run**.
3. Look at **System**: it is what the app said. **Counted** is what was there.
4. Look at **Difference**: with `−`, some were missing. Without a sign, there were too many.
5. The administrator also sees **Difference at cost**, in money.
6. Tap the document to see the whole count.

- If a count does not appear, it is still open, it had no differences or it is from another period.
- If a product is always missing, open its page and tap **Movement history**.
