# Tote

Sales, purchasing, stock and accounts for a distributor with several branches. Set up for Distribution Nigeria Ltd.

## Run

    npm install
    npm run build
    npm start               # React version: http://127.0.0.1:3401
    npm run start:python    # Python version: http://127.0.0.1:3410
    npm run backup          # a checked copy of the database, in backups/ beside it (or: npm run backup -- <folder>)

Both versions use one database, on this computer only: `~/Library/Application Support/tote/tote.sqlite`.
Set `TOTE_DB` to use another file. One database holds one company.

## Try it with sample data

    npm run trial           # http://127.0.0.1:3402

It makes a trial company the first time, with invented products, customers and a year of sales, in a database and with a sign-in of
its own: `~/Library/Application Support/tote-trial/`. The user names and passwords are in `sign-in.txt` there. Nothing in it touches
the real company. To start the trial again, stop it, move that folder to the Trash and run the command again.

## Start the company

1. Create company opens on the first visit, already filled in from `lib/profile.json`: Distribution Nigeria Ltd, naira, the branches
   Lagos, Abuja and Port Harcourt, and the categories Food and Cosmetics. Add the administrator's name, login and password.
2. The seven accounts (Company profile), tax rates and tax determination, from your accountant. Nothing can be posted without the accounts.
3. Categories (each in Grocery or Non-Grocery), brands and sub brands, products, customers and suppliers.
4. Opening stock: a miscellaneous receipt for each branch, with the batch and expiry date where the product has one.
5. Users and access: a person gets a role and the branches they work in. Roles: Administrator, Branch admin, Sales, Accounts, Warehouse,
   Cashier, Purchasing. Every permission can be ticked one by one. No role includes customer returns.

## How it works

- Sales: quote, order, delivery (validated: the goods leave the stock), invoice, payment. An order can start without a quote.
  What comes back before the invoice is taken off it; what comes back later needs a credit memo.
- Purchasing: request, order, receipt (the goods enter the stock), invoice, payment, and returns the same way.
- Posting makes a journal entry; after that the document cannot be changed or deleted.
- Branches: each has its own stock, document numbers and people. The branch list at the top filters every list, inquiry and report.
- Boxes and units: stock is counted in units. A line is sold by the unit or by the box. A sample is free, and only by the unit.
- Expiry: a receipt asks for the batch and expiry date. What expires first is delivered first; expired goods are not delivered.
  The warning time is on the company profile (90 days).
- Discounts: selling below the list price needs the right to approve discounts. Everyone else asks for a discount on the invoice after it
  is created. It cannot be posted until someone else approves or refuses.
- Conversion rates (Common data): a list of start dates and rates for each currency. A quote or order takes the latest rate that has
  started and keeps it, with everything that follows from it. A new rate never changes earlier documents or reports.
- The bell: new invoices (checked every 20 seconds), samples, discounts, goods that expire, stock below its minimum.

## This app's own choices

- Tax is rounded on each line to 4 decimals. Direct invoicing is only for products not managed in stock.
- The cost of a product is its average purchase cost in each branch; before the first receipt, its purchase price.
- Fast-moving items make the first 80% of the units sold in the period. Dormant items are in stock and none were sold.
- Reports show sales in the company's currency, without tax, less returns.
- Sessions last 12 hours, or 30 days with Remember me. 5 wrong passwords lock a login for 5 minutes.

## Not there yet

- Moving stock from one branch to another in one document: use an issue in one and a receipt in the other.
- Exchange gains and losses when a payment is made at another rate; more than one price list; payment terms and due dates.
- Closing a period or year, bank reconciliation, matching payments, a profit and loss statement and balance sheet, posting the cost of sales.
- Serial numbers, places inside a warehouse, reserved quantities and stock counts.
- Alerts by email or phone; attachments; other devices (it answers only on this computer).
- Backups that run by themselves. A lone administrator who forgets the password has no way back in.
- Whether taxes and invoices meet Nigerian law: ask an accountant before real use.
