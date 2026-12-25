# Import

## Import products and opening stock
id: importar-productos
pantalla: mas/importar
quien: ADMIN
preguntas: How do I upload my products from Excel? | How do I load my opening stock? | I have a spreadsheet with my goods | How do I move my inventory to the app? | How do I change many prices at once?

Use it to create or update many products at once, with how many you have of each.

1. If you have several warehouses, choose at the top the one that receives the stock.
2. Open **Import**. On the phone, it is inside **More**.
3. Tick **Products and opening stock**.
4. Tap **Choose file**. To see a model, tap **Download a sample spreadsheet**.
5. Check **What each column is**. Only **Name** is required.
6. Under **Review**, see how many are new and how many are updated.
7. Tap **Import …**.

- If a product already has movements, its stock does not change. To correct it, do a stock count.
- If it says «the price says 1,99. Write it without dots, commas or decimals», type `1990` in the spreadsheet.
- If it says «Oil has an expiry date: record its stock with a goods in», do it that way, because the goods in asks for the batch.
- To change many prices, export the **Product list** report to Excel, correct it and upload it here.

## Import suppliers and customers
id: importar-contactos
pantalla: mas/importar
quien: ADMIN
preguntas: How do I upload my customer list? | How do I load my suppliers from Excel? | I have my contacts in a spreadsheet | Are they repeated if I upload them again?

Use it to create or update many suppliers and customers at once.

1. Open **Import** and tick **Suppliers and customers**.
2. In **Who are they?**, choose **Suppliers** or **Customers**. If the spreadsheet already says it, leave **The file says**.
3. Tap **Choose file**.
4. Check **What each column is**. Only **Name** is required.
5. Tap **Import …**.

- If a contact with that RUT or that name already exists, it is updated and not repeated. An empty cell does not erase anything.
- If it says «it does not say if it is a supplier or a customer», choose it in **Who are they?**.
- If it says «the RUT belongs to Distribuidora Sur and the name to Almacén Norte», they are two different contacts. Correct that row.

## Import purchases
id: importar-compras
pantalla: mas/importar
quien: ADMIN
preguntas: How do I upload purchase invoices? | How do I record many purchases together? | Can I import the same invoice twice? | I uploaded the same purchase spreadsheet twice

Use it to record purchases that already arrived. Each invoice becomes a goods-in document.

1. Open **Import** and tick **Purchases received**.
2. In **What day are they from?**, choose the date. It can be within the last 30 days.
3. Tap **Choose file**.
4. Check **What each column is**. **Code or SKU** and **Quantity** are required.
5. If a row has a problem, its whole invoice is left out. Correct it and choose the file again.
6. Under **Review**, look at the purchases, the units and the **Total before VAT**.
7. Tap **Record …**.

- A row without **Invoice No.** goes on its own. If it was left out, import another file later with only those rows.
- If it says «invoice was already recorded.», that invoice from the same supplier does not go in again. Tap **These are other purchases, with the same numbers** only if they really are others.
- If it says «the code ACE01 does not exist», create the product first.
- If it says «there is no supplier with RUT 76543210-3. Import it first», create it in **Suppliers and customers**.
- If it says «Oil arrived expired: record it with a goods-in document», do it in **Goods in**.

## Import the day's sales
id: importar-ventas
pantalla: mas/importar
quien: ADMIN
preguntas: How do I deduct what I sold at the till? | I sell with another system, how do I lower the stock? | How do I upload the day's sales? | Can I load yesterday's receipts? | What happens if I upload the sales twice?

Use it to deduct from the stock what you sold with another system, such as the till.

1. Open **Import** and tick **Day's sales**.
2. In **What day are they from?**, choose the date. It can be within the last 30 days.
3. Tap **Choose file**.
4. Check **What each column is**. **Code or SKU** and **Quantity sold** are required.
5. If there are rows with problems, correct them in the spreadsheet and choose the file again.
6. Under **Review**, look at the units and the total. Tap **Deduct …**.

- If it says «These sales were already imported.», the same file does not deduct twice. Tap **They are other sales, with the same numbers** only if they really are others.
- If some rows were left out, import another file with only those rows. The whole file, once corrected, deducts everything again.
- If it says «You already imported sales for this day: Goods out 5. If this is the same file corrected, keep only the rows that were missing.», remove from the file the sales you already deducted.
- If it says «3 products go below zero. The import goes on and they are marked for review.», record the missing purchase or count those products.
- If it warns that a product was counted that day or later, take out of the file what you sold before the count.

## Compare a spreadsheet with the stock
id: importar-comparar
pantalla: mas/importar
quien: ADMIN
preguntas: How do I compare my Excel with the app? | Does my spreadsheet match the stock? | Which products do not match my inventory? | How do I check without changing anything? | I have another system and want to see the differences

Use it to know what matches and what does not between your spreadsheet and the app. It only looks: it changes nothing.

1. Choose at the top the warehouse you want to compare.
2. Open **Import** and check **Compare only**.
3. Tap **Choose file**. The spreadsheet needs **Code or SKU** and **Quantity**.
4. See how many there are in **Match**, **Do not match**, **Only in the spreadsheet** and **Only in the app**.
5. To keep the full list, tap **Download as Excel**.

- The difference is what the app has minus what the spreadsheet says.
- **Only in the spreadsheet** are codes the app does not know. Check if they are misspelled or if the product is missing.
- To correct the stock, count those products in **Count**.

## Paste a table and check the columns
id: importar-columnas
pantalla: mas/importar
quien: ADMIN
preguntas: Can I paste a table copied from Excel? | The app does not recognize my columns | How do I say what each column is? | Why are there rows with problems? | Not all the rows of my spreadsheet were imported

Use it so the app understands your spreadsheet, whatever titles it has. Nothing is saved until you tap the last button.

1. In Excel or Google Sheets, copy the table with its titles.
2. In **Import**, tick what it brings and paste it where it says **Or paste the table copied from Excel**.
3. If you chose a file with several sheets, choose one in **Sheet**.
4. Under **What each column is**, correct what is wrong. If something is not there, choose **not included**.
5. Open the list of rows with problems. Each one says its number and the reason.
6. Correct those rows in your spreadsheet and paste it again. A row with problems is not imported.

- If it says «Say which column is: Quantity.», choose that column in the list.
- If it says «The column titles were not found. The first row must say what each one is.», add the titles and copy again.
- If it says «It is an old Excel file (.xls). Open it and save it as .xlsx.», do it in Excel and choose the new file.
- If it says «There are too many rows. Split it into files of 5.000 rows.», upload it in parts.
