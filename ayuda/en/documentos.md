# Documents

## Find a document
id: documentos-buscar
pantalla: documentos
quien: ADMIN, BODEGA
preguntas: How do I find an invoice? | How do I find a receipt or a sale? | Where do I see what I recorded yesterday? | Where are the goods in and goods out?

Every goods in, goods out, transfer, adjustment and count is saved as a document with a number.

1. Open **Documents**. The newest is at the top.
2. In **Number, contact or invoice**, type the number, the supplier, the customer, or the receipt or invoice.
3. To see one type only, tap **Goods in**, **Goods out**, **Transfers**, **Adjustments** or **Counts**.
4. Tap the document to see its products, the date and who recorded it.

- If it does not appear, tap **All**. The app remembers the last filter you used.
- To search by date, tap **Export**. It opens the document list with the **Period** filter.
- To know which documents a product is in, open its **Movement history**.

## Void a document
id: documentos-anular
pantalla: documentos
quien: ADMIN, BODEGA
preguntas: How do I delete a wrong sale? | I made a mistake in a goods in | How do I correct a document? | How do I undo a goods out? | I recorded the same invoice twice

Use it to undo a document that was recorded wrong. A closed document is not edited: you void it and make another.

1. Open **Documents** and tap the document.
2. Tap **Void**.
3. Read what happens to the stock and confirm with **Void**.
4. If you need to, record the document again.

- If you do not see the button, ask the administrator. A warehouse user only voids what they recorded themselves today.
- If **It was counted afterwards** appears, the count already corrected the stock. Go on only if the goods really moved back.
- If it says «It cannot be voided: 3 of these 10 of Oil already went out.», those goods are no longer there. Correct it with an adjustment.
- A closed count is not voided. If it is wrong, void the adjustment it created.

## See, correct or cancel what is pending
id: documentos-pendientes
pantalla: documentos
quien: ADMIN, BODEGA
preguntas: What do I still have to deliver? | Which purchases have not arrived? | How do I cancel an order? | How do I change an order I already saved? | The customer changed their mind about an order

Use it to see the orders to deliver and the purchases on the way, and to change the ones that no longer apply.

1. Open **Documents** and tap **Pending**.
2. Look at the status: **to prepare** is a customer order, and **on the way** is a purchase. If the date has passed, it says **late**.
3. Tap the document to open it.
4. If it is ready, close it with **Deliver** in an order, or **Close goods in** in a purchase.
5. To correct the list, tap **Change the order** or **Change the purchase**. It is voided, and the list comes back for you to correct it and save it again.
6. If it is no longer needed, tap **Void**. The stock does not change, and what was reserved becomes free.

- If you do not see **Pending**, the administrator turns on **Use orders and purchases on the way** in **Company and options**.
- If you do not see the buttons to change or void, ask the person who created the document or the administrator. You also need signal.
- If it says «First finish the goods out you left halfway.», record or clear that list in **Goods out** and try again.

## Check the documents to review
id: documentos-revisar
pantalla: documentos
quien: ADMIN, BODEGA
preguntas: What does to review mean? | What do I do with a movement to review? | Why is a document marked in red? | A product went negative

A document is marked for review when it was recorded after the fact and the stock may not match. It happens with what was done without signal and with imported sales.

1. Open **Documents** and tap **To review**.
2. Tap the document and look at its products.
3. Count those products in the warehouse.
4. If the quantity does not match, adjust the product.
5. The administrator taps **I reviewed it**, and the document leaves the list.

- If a product went negative because a purchase was not recorded, record that goods in.
- If it says «Nothing to review», there is nothing to do.
