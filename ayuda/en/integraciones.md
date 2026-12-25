# Integrations

## Choose how to connect another system
id: integraciones-formas
pantalla: mas/integraciones
quien: ADMIN
preguntas: Can it connect to my till system? | How do I connect Bodega to Excel? | How do I send data to another program? | Does it have an API?

There are three ways to connect. Choose the simplest one that works for you.

1. By hand: use **Import** to upload a spreadsheet and **Export**, in each report, to download it.
2. To see a report always up to date in Excel, Google Sheets or Power BI, create an **Live link** from that report.
3. For another system to read or send data by itself, create a key in **Integrations** and give it to its technician.

- If you do not see **Integrations**, your user is not an administrator.
- The guide for the technician is at the address of your app, with `/api/v1/` at the end.

## See a report always up to date in Excel or Google Sheets
id: integraciones-enlace
pantalla: informes
quien: ADMIN
preguntas: How do I keep my stock up to date in Excel? | How do I connect it to Google Sheets? | I want a spreadsheet that updates on its own | Does it work with Power BI?

A live link is an address that always brings the data as it is now, with the filters you chose.

1. Open the report in **Reports**, set the filters and tap **Run**.
2. Tap **Export** and then **Live link that updates on its own**.
3. Write a **Name**, choose **How long it lasts** and tap **Create link**.
4. For Excel, copy the text under **Excel and Power BI: Data, From Web** and paste it in that option of Excel.
5. For Google Sheets, copy the text under **Google Sheets: paste this into a cell** and paste it in an empty cell.
6. Tap **Done**.

- The link is shown only once. If you lose it, create another.
- Whoever has the link sees that report without a password. If it reaches someone else, revoke it in **Integrations**.
- If the spreadsheet stops updating, look at the status of the link in **Integrations**.

## Create a key for another system
id: integraciones-llave
pantalla: mas/integraciones
quien: ADMIN
preguntas: How do I give access to another system? | How do I create an API key? | The technician asks me for a key | How do I connect my online shop?

A key lets another system read or send data without using your password.

1. Open **Integrations** and tap **New**.
2. In **Name**, write the system that will use it.
3. In **What they can do**, the first option only reads. **Read and send** also records products, contacts, purchases and sales.
4. Choose **How long it lasts** and tap **Create key**.
5. Next to **Key**, tap **Copy** and give it to the technician.
6. Tell them that the guide is at the address of your app, with `/api/v1/` at the end. Tap **Done**.

- The key is shown only once. If you lose it, create another and revoke the old one.
- If it says «You already have 30 keys. Revoke one you do not use.», look at **Last used** to see which one you do not need.

## Revoke or replace a key
id: integraciones-revocar
pantalla: mas/integraciones
quien: ADMIN
preguntas: How do I take away access from another system? | My link leaked, what do I do? | Why did my Excel stop updating? | What does a stopped key mean? | My key expired

Use it to cut the access of a system or of a live link.

1. Open **Integrations**.
2. Find the key by its name. **Last used** says when it last came in.
3. Tap **Revoke**.
4. Confirm with **Revoke**. The system loses access at once, and it cannot be undone.
5. If you still need it, create another and put it in the other system.

- If it says «expired», its time is over. Create another: a key cannot be extended.
- If it says «stopped», the person who created it is no longer an administrator or cannot sign in. Create another with your user.
- If it says «expires in 5 days», create the new one before that day.
