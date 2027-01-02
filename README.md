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
2. The accounts (Company profile), tax rates and tax determination, from your accountant. Nothing can be posted without the accounts.
3. Categories (each in Grocery or Non-Grocery), brands and sub brands, products, customers and suppliers.
4. Opening stock: a miscellaneous receipt for each branch, with the batch and expiry date where the product has one.
5. Users and access: a person gets a role and the branches they work in. Roles: Administrator, Branch admin, Sales, Accounts, Warehouse,
   Cashier, Purchasing. Every permission can be ticked one by one. No role includes customer returns. The name at the top opens **Your
   profile**: login, role, branches, the function profile, changing one's own password, and signing out, which is only there. On a phone, **Your profile** is in the menu. Only an administrator changes the rest.
   **View as this user** shows an administrator the app as that person sees it, to look only: nothing can be changed there, and
   nothing of it is kept, not in the user log either. **Stop viewing** at the top goes back.

## How it works

- Posted at once (this app's own choice): a delivery is validated as soon as it is created, so the goods leave the stock, and a sales invoice is posted as
  soon as it is created, paid or not. The delivery note is printed first: until then its invoice stays shut, and whoever leaves its page is asked. The app
  sees that the print window was closed, not what came out of the printer. The warehouse creates and prints the invoice, and sees only the invoices it made
  and no sales figures. The company profile can set both to by hand, where a discount can still be asked for on an invoice before it is posted.
- Order type: Cashier, for a customer who pays before the goods leave, or Branch customer receipt, for a customer with an authorised credit. An
  administrator or branch admin chooses; for everyone else it follows from the customer. The warehouse sees an order under Orders to deliver once its
  goods may leave: on credit at once, at the cashier when all of it is paid and posted. A cashier sees only the orders of the type Cashier.
- Actions, Properties, at the right of every document: who created, changed, validated, posted or deleted it and when, and for a change what each
  field was and became. Nothing in it is replaced by what comes later. What was changed is kept from this version on.
- Sales: quote, order, delivery (validated: the goods leave the stock), invoice, payment. An order can start without a quote.
  What comes back before the invoice is taken off it; what comes back later needs a credit memo.
- Purchasing: request, order, receipt (the goods enter the stock), invoice, payment, and returns the same way.
- Posting makes a journal entry; after that the document cannot be changed or deleted.
- Looking behind a balance: press an account in the balance inquiry, or a customer or supplier in BP balances, for the lines it is made of, in
  the same dates. From a line one goes on to its journal or to the document that made it, and back again. The accounts of the
  income statement and the balance sheet open the same way, an aged balance opens its open items, and the lines of a customer statement and of
  the stock transactions open their documents.
- Branches: each has its own stock, document numbers and people. The branch list at the top filters every list, inquiry and report,
  for who works in more than one branch. An administrator always has all branches, without that list; a page's own criteria still ask for one.
- Boxes and units: stock is counted in units. A line is sold by the unit or by the box. A sample is free, and only by the unit.
- Expiry: a receipt asks for the batch and expiry date. What expires first is delivered first; expired goods are not delivered.
  The warning time is on the company profile (90 days).
- Discounts: selling below the list price needs the right to approve discounts. Everyone else, a sales rep or a cashier, asks for a discount
  on the order after it is created. It cannot be paid, delivered or invoiced until someone else approves or refuses; approved, it comes off every line.
  Where invoices are posted by hand it can also be asked for on the invoice, which then cannot be posted until it is decided.
- Payment terms (Common tables): months, days and end of month. A customer or supplier has one, an order takes it, and the invoice gets its due date.
- Phone numbers, everywhere: 10 digits, or empty. The 0 in front is not kept: 09099000000 is saved as 9099000000. Anything else is refused.
- Pay first: without an authorised credit a customer pays the whole order, and the payments are posted, before a delivery can be made or validated. This
  holds for everyone, the warehouse and the administrator too. The customers with an authorised credit above 0 are those who may pay later.
- Customer credit, for those who have one: Free; Controlled, which stops a delivery while what is delivered and not paid is over the authorised credit; or Blocked.
  Changing terms and credit needs its own permission.
- Price lists: for one customer or for all, from a date, by unit or box, and by quantity. They replace the price of the product.
- Stock transfers: one document takes goods from one branch to another at once, with batch, expiry date and cost.
- The item list also shows the brand and sub brand, with the colours of category and brand.
- Purchase orders show the product group of each line, Grocery or Non-Grocery. Chosen first, it leaves only its products to choose from. A product
  that comes in boxes starts by the box, and can be changed to the unit.
- Head office (company profile): when one is chosen, every other branch places its purchase orders with it, without supplier or prices, and only the
  head office orders from suppliers. It sees them under Purchase orders and sends the goods, whole or in parts, with a stock transfer made from the order.
- Stock counts: list what should be there, enter what was found, and validate. Until then the counted products do not move in that branch.
- Cash customer: for each customer and branch what came in (A/R, below 0 as it is money on their account), all that was ordered with tax (Orders), and
  the two together (Difference), which is 0 when everything ordered is paid, below 0 and red when the customer still has to pay, and above 0 and green when
  more came in than was ordered (this app's own sign; the original shows it the other way round). Each figure opens the transactions behind it, with date, time, way of paying and user. It is also a table on the accounting dashboard.
- What is saved, a document or a record, is changed, closed or deleted only by an administrator or the branch admin of its branch. Everyone else sees it
  as plain text, whatever access they were given before. Three things are part of daily work and stay with the access of a person: entering a stock
  count, closing a cash register, and the conversion rates.
- Delete is off on an order that was delivered, received, invoiced or paid, and on a delivery or receipt that is invoiced. The developer still sees it
  there, and is told what rests on it: it is not deleted for them either.
- Returns are taken in by the warehouse of the branch, and the goods go back into its stock, whatever the reason. Only its branch admin makes and
  posts the credit memo and pays the customer back: both need the access "Credit memos and refunds".
- Accounts and tax reconciliation (Financials, Inquiries; this app's own, the original has none): every income, expense and tax account, with what its
  journals say against the posted documents behind them and the journals by hand, what is not posted yet, and the tax charged against the rate of
  its day (`reconcile` in `lib/reports.ts`). It compares what is in Tote. It is not a tax return, nor a reconciliation with a bank statement.
- Queries and follow-up (the same place, and this app's own): a question about an account, a document or a customer, to a person of that branch, with a
  day to answer by. It comes under their bell, they answer it there, and the list says who answered, who did not, since when, and how often they were
  reminded. Who may see journals asks and sees all queries of their branches; everyone else sees only their own (`lib/queries.ts`, `app/Queries.tsx`).
- The pictures of the functions are drawn for Tote (`app/WorkIcons.tsx`): one for each function, the same on the home page, the pins and the bar:
  a white line in a black disc, and the open page in the colour of the app.
- Aged balances and open items show who owes what and since when. The income statement and the balance sheet come from the posted journals and the
  type of each account.
- Main accounts (this app's own choice): an account can be put under a main account, one level deep. The main account shows the total of its own entries
  and of those under it, in every inquiry, dashboard and statement, and those under it are not added again. A new one gets the next free number
  under its main account and its type, and stays in the ten its main account starts: 1001 to 1009 under 1000. They move with their main account. With banks under the bank account, or machines under the POS account of the company
  profile, a payment asks which one: POS goes to the machines, transfer and cheque to the banks, a card to either. An administrator can change the
  number of an account; it changes everywhere it is written and no amount does.
- Balance by currency inquiry (`app/Balance.tsx`): every account by the currency of its entries, before the dates, in them and after them. Own
  choices: the amounts in the exchange currency are at its rate on the end date, or today's if that is earlier; the divisor divides what is
  shown, and 0 or 1 leaves it; the filter is how the account begins, or any part where a * stands; a control is an account with customers or
  suppliers in it. The ledger type says in which currency the ledger
  amounts are: Legal in US dollars, Analytical in the company's own. Nobody chooses it: it goes with the ledger, and the
  selection currency starts with the same one. All these pages open with Analytical. An account opened from a figure in the company's currency stays in that currency. When an account has
  no entries in the dates but a balance from before, it says so and opens the entries that balance is made of. Each entry is at
  the rate in force on its own date, and a balance is the sum of its entries turned that way, so a new rate changes nothing that is there and the
  sides of a journal can differ by a last decimal. An entry without a rate on its date stops the search and says so. The entries themselves are kept
  in the company's currency, and only that is in the accounts. Account inquiry, Entries and Account Inquiry User View work the same way. Account Inquiry User View asks for the branch as Site code and shows it on each line. Account Inquiry User View opens
  with every transaction, one line for each invoice, payment or journal, with its amount and accounts; with an account or a BP it shows their lines and the balance.
  Match letter: the matching ID. The invoices, credit memos, payments and other journals of one order carry one ID, on every account they went to; every other
  journal has its own, such as the opening deposit of a cash register, in capitals as nothing is left open in it. IDs are counted over the whole company in the order things were posted, so none is given twice; that is this app's own
  choice. They have at least three letters: AAA, AAB and on. An ID is in capitals, with the matching date, once each account of a customer or supplier in it comes to nothing, and in small letters while something is
  open. IDs follow from the entries: nobody enters them, and a new invoice on a settled order opens its ID again. The small letter on all that is open is this app's own choice. Memo keeps criteria under a code, for that person only.
  In every table, the mouse over an account number says the name of the account, for who may see accounts or entries; this is the app's own choice.
  A line opens the account in its own currency, an entry opens its journal, and a line of the journal the account and BP over that year.
  What is chosen on a page (site, ledger type and currency, selection currency, dates) goes along to the pages opened from it, also without a new
  search, and is there again on the way back. A page opened from the menu starts afresh, 12 months back; the lists of
  orders, deliveries, invoices, returns and receipts do too.
  Close goes back one at a time.
- Account inquiry (`app/Account.tsx`): the entries of an account, the oldest first, with the balance after each, its balances by month and its
  totals in the dates that are asked for. A date, branch or ledger that is changed is searched for by itself. A table without lines keeps its headings. It asks for an account, a control or a BP. The BP field takes a code or a whole name when it is left (Tab), and its glass lists those one may see (`app/Find.tsx`); one that is chosen is searched at once. Header and Line narrow it to conditions that must all hold. Own choices: the journal follows from the document (sales, purchases, bank and cash, or general for what was
  entered by hand); Offset names the accounts on the other side of the same journal; the selection currency is at its rate on the end date, or
  today's if that is earlier; what is posted is called Actual and Temporary, and cannot be changed all the same. Tax, Marking, Match letter, Matching date and Mark stay empty, as Tote
  matches payments by order and not by entry. A journal by hand: an account or a BP is typed by its number or name, or chosen with the glass; each line has its own
  description, and one left empty takes the default description. A month under Balances opens the entries of that month, within the dates that were asked for. The Reference is shown only to those who may see its document.
- The forms (`app/Forms.tsx`, `app/Documents.tsx`), the list inquiries (`app/Lists.tsx`) and the journal, bank, cashier, item list and income statement
  pages keep one fixed order of fields, columns and buttons. A field that Tote has nothing for is shown empty: projects, loans, signature, allocation,
  grouping codes, serial numbers, warranty, distribution, cost centre, purchase costs, branch and corporate price, goods on the water or in transit.
  The fields under "more" in `lib/kinds.json` are only written down and passed on to the next document; no rule uses them.
  A button that has no turn yet is shown and off. A receipt is complete when it is made, so Close receipt only says so.
- A purchase request that was not ordered can be closed. No order can be made from it then, and it cannot be changed.
- Purchase Request (New) (`app/Restock.tsx`): every product with what is there, what was sold in 30 days and what is coming, and the quantity to ask
  for beside it. Available stock is that of the head office. It makes an ordinary purchase request.
- Order inquiry, Cashier, Entries, Account Inquiry User View, Sales per Category and Sales reps read the same documents and journals as the other
  reports. Balance on an order is its total less what was returned or closed and what was paid. Sales are the posted invoices less credit memos.
- Period closing: month by month and in order. Nothing can be dated, posted or deleted in a closed period.
- Conversion rates (Common data): a list of start dates and rates for each currency. A quote or order takes the latest rate that has
  started and keeps it, with everything that follows from it. A new rate never changes earlier documents or reports.
- Today: sales of today and of the month, what customers owe and what is owed to suppliers, bank and cash, sales by day, what waits, the best
  products and customers, and the rates of today. Everyone sees only the figures they have access to.
- Rates of today: typed in under Conversion rates or in Today, or looked up with Get today's rate. That asks Frankfurter (https://frankfurter.dev, central bank
  rates) and fills them in; they count only once someone who may change rates has saved them. Only the names of the currencies are sent. The
  currency switch (Today, Customer account inquiry, CEO table, Margins) shows the figures at that
  rate; it never changes a document.
- Cards on Home and the dashboards are packed without empty places (`app/Packed.tsx`), so a card may stand a little earlier or later than its
  place in the order. While someone arranges them they stand in their exact order.
- Help and training (the question mark at the top): short lessons for each role, shown step by step on the real screens, what someone may do on
  the open screen, and a guide to it. A lesson only opens screens: it saves and changes nothing. The lessons are in `lib/lessons.json`, in the
  order of each role; everyone sees only those that their access allows. What is done is kept with the login. Movement can be switched off there.
- Customer account inquiry (called Customer hub before): choose a customer and the dates, see the sales invoices in them with their dates, amounts and what
  is still open, and press Generate statement for the statement in the same dates. Below it, contact, account and credit, open items, sales and the last documents.
- Chains: a customer with several shops has one record per shop, each with its own place, branch and credit. Every shop names the customer that
  stands for all of them (Customers, Chain). The customer account inquiry then shows what each shop owes and bought, with a total, and the statement can be
  made for the whole chain. A chain has one level. It gathers figures only: invoices, payments and the authorised credit stay with the shop.
- Bank receipts and bank payments: one receipt over several orders of a customer, or money paid back for a credit memo; posted or deleted whole.
- Expenses: what is paid without a supplier invoice, to an expense account, by cash, bank transfer, card or cheque. Cash can also go to the bank.
- Cash registers: each cashier opens one at their branch and closes it with the cash that was counted; a difference needs a reason. Payments
  in cash need an open register and post to the cash account. The cashier report shows what each person took, by way of payment.
- Email: when an invoice is posted, one goes to the people named on the company profile and, if ticked, to the customer. It is off until it is
  set up there. The password of the mail user is never kept in Tote: start it with `TOTE_MAIL_PASSWORD` set. Emails sent (Reports) shows
  each one; it is tried three times.
- The bell: new and posted invoices, samples, orders of branches, discounts, goods that expire, stock below its minimum. Each person keeps, snoozes,
  clears or deletes their own, one or all, and chooses how long the rest stays (30 days at first). The activity report is not touched by it.
- Notifications on phones and computers, also when Tote is closed, and by email: each person turns them on under the bell, Settings. An iPhone needs
  Tote on its home screen first, and any phone needs the https address. What leaves only wakes the phone; it then reads the words from Tote itself.
  Email needs the mail server and the tick "Let people get their notifications by email" on the company profile.
- Favorites: the star at the top keeps the open function, the arrow beside it lists them, shows or hides the toolbar, and opens Manage bookmarks (order,
  names, separators, remove, clear all). "Arrange" at the foot of the side bar moves, hides or adds functions there. Both belong to the login.

## On paper

- Print, on the right of a screen, prints a form of its own and not the screen: quote, order acknowledgment, delivery note, return note, invoice, credit memo, payment receipt, the same for purchases, stock receipts and issues, transfer note, and the count list with an empty column to write in.
- A document is a letter on A4: the company and its logo, the address where the window of an envelope is, the facts, the lines, and at the foot the tax, the totals and, on an invoice, what was credited, paid and is still to pay. Prices are not printed on what goes with the goods.
- A list is a report: title, date and user, what was asked for, the names of the columns on every page, and the total in the last line. A list of more than seven columns is printed on its side. Amounts in different currencies are not added up.
- The measures and colours are in `app/print.css`, the forms in `app/Print.tsx`.
- Every document of a sale or a purchase lists its related documents: quote, order, deliveries, returns, invoices, credit memos and payments, of the branches and kinds the user may see.

## This app's own choices

- Tax is rounded on each line to 4 decimals. Direct invoicing is only for products not managed in stock.
- The cost of a product is its average purchase cost in each branch; before the first receipt, its purchase price.
- Fast-moving items make the first 80% of the units sold in the period. Dormant items are in stock and none were sold.
- Reports show sales in the company's currency, without tax, less returns.
- Every line of a table has the menu of the original at its start: Insert, Delete and Popup view, then what the line opens. A number in a line
  opens nothing when it is pressed. The menu ends with Copy the line, and the one in the headings has Popup view, Excel export (CSV) of the lines
  shown and Copy the table; the two copies and that export are this app's own choice.
  Every list also has, as this app's own choice, a funnel on each heading (by a sign, from and to, or by ticking its values), a search over all its
  columns from six lines on, the columns to show, kept in that browser, and the full screen. Pressing a heading puts the list in order.
  Statements, the income statement and the balance sheet keep their order, and so do lines that are being typed. On the Executive pages a press on a row still goes one deeper, as a press on the graph above it does.
- A customer's own price list counts before one for all customers; then the highest quantity reached; then the newest list.
- Orders that are not delivered do not use up credit; they give a warning. Credit counts over all branches.
- A payment goes to the invoices of its order, the first due first. What is left shows as an advance.
- A stock count needs a figure on every line before it can be validated. Everything in a period must be posted or validated before it closes.
- A cash register starts with what was counted when the last one of that person and branch was closed. Its difference is shown, not posted. Money in
  the first one needs a description and where it came from: a bank transfer makes its journal entry, from the bank account to the cash account; what
  is in the cash account already makes none.
- An email that did not leave is tried again when the next invoice is posted, or from Emails sent. It has the invoice as text, no PDF.
- Sessions last 12 hours, or 30 days with Remember me.
- Wrong passwords: after 5 for one login from one place, that place waits 5 minutes. 30 from one place, 50 in an hour for one login, or 200 in
  10 minutes altogether stop new places from trying; where a login was used before, its owner still gets in. The same holds for the
  password asked for inside the app. A changed password ends the other sessions, devices and the temporary link.
- The browser runs only the scripts Tote was built with (`script-src` with their digests). From outside, nobody can create the company or clear
  everything: that is done on the computer Tote runs on. With `TOTE_MAIL_HOST` set (required on the internet), the mail password goes to that server only.
- **No VPNs.** A sign-in from a VPN or datacenter network is turned away, and so is every request of who is signed in already, until the VPN
  is off: nobody works from behind a hidden location. The list of such
  networks is `lib/networks.json`; refresh it now and then with `node scripts/networks.mjs`. This computer and the owner's own marked devices
  are never turned away, and `TOTE_VPN_OFF=1` lifts the block if it ever gets in the way. A VPN that comes out through an ordinary home
  connection is not caught; this stops the common ones, not every one.

## Not there yet

- Exchange gains and losses when a payment is made at another rate. Bank reconciliation, budgets and commissions.
- Posting the cost of sales and the value of the stock, and the closing journal of a year: your accountant enters them with a journal.
- Goods on the way between branches, serial numbers and places inside a warehouse. Reserving goods for an order (what is ordered is only shown).
- Attachments on emails. A payment between branches for what the head office sends.
- Backups that run by themselves. A lone administrator who forgets the password has no way back in.
- Whether taxes and invoices meet Nigerian law: ask an accountant before real use.

## Home, map and the executive screens

- The bar at the left: Home, Executive and each area the person may use. A press opens an area's functions, or pointing at it
  for a second. Arrange changes the order by dragging and switches off what is not wanted, for that person only. The functions of a part
  that is off can then be added one by one; what the bar already has is not offered again. On a phone it lies
  at the bottom with all of it, and slides sideways; All apps stays in sight. The favourites bar and the top bar are there as well, and
  the menu also opens one's own profile.
- Every graph is drawn one way: columns side by side, lighter at the foot, the highest with its figure, the time before in grey or as a black mark,
  what is not over yet striped or dotted, and the names with their figures above. Fewer than four columns: the last 12 months are drawn.
- The window behind a figure opens on the next thing not chosen yet: a brand picked in the filters, or the one brand of a product, is not opened again. Its tab is still there to press. Where everything was sold on one day, it goes straight to the invoices.
- Executive is one place with its tabs: Overview, Today, Map and CEO table. Today is for the administrator, who owns the business. The dashboards of sales, purchasing, stock and accounting are for everyone else, by their access: an administrator has the same figures in Today. Who may see the map and not the overview has Map on the bar. One's own board of cards (My board) is off the menu (`off` in `lib/menu.json`); its address still opens it, and what was made there is kept.
- Home opens on Manager: the everyday work as pictures (accounts, sales, purchasing), each with how much waits there, and the lists and
  reports beside it. At its left are the pages of the home page: Manager, and a list for everything that waits for its next step,
  the oldest first, by the same rules as the dashboards (`waiting` in `lib/reports.ts`). It can be made wider or put away.
- Pinned, at the top of Manager only: the functions of one's role that are not among the pictures under it (`lib/pins.json`), as far as the person may open them.
  Change pins adds, removes and moves them, for that person only; Back to standard returns to those of the role.
- Today, in Executive: Work in progress, the stages of sales, purchasing, stock and money with how much waits at each; a press opens it. Under it are cards (sales of
  30 months, by region, brand and category, best customers and products, what expires, what is under its minimum, customers who owe and bills as tables with numbers to watch, tax, rates).
  Customise moves, removes and adds them, for that person only.
- Customer map: each customer with a location, by city and then one by one, coloured by what it bought. Set the location in the customer's
  profile, or load a list of customer, latitude, longitude, area and sales rep (all of it is kept, or nothing).
  The pictures of the map come from OpenStreetMap and Esri while a map is open: they see which part of the map is looked at and the
  address of the computer, never customers or figures. For many users, their terms ask for a map service of one's own.
- Executive board: cards one makes oneself (figures, columns, bars, line, ring, table, head to head, every comparison), over any period and
  against the day, week, month, quarter, season or year before.
- The colour of the app: one of twelve (Teal to begin with; Classic has the green of the original system). Only the top bar is a full colour. Everyone chooses their own under their profile, and it counts as soon as it is
  pressed. The logo, the side menu, the bars, the buttons and the heads of tables follow it (`app/theme.css`, `tones` in `lib/lists.json`).
  Printed papers keep their own colours, and a phone's own icon stays as it is.
- A list opens under its field, never over it (`app/base.css`). A phone, and a browser that cannot do this, use their own list.
- Colours: every region, category and brand has one of its own, kept with its record and the same on every screen, for everyone. A new one gets
  the next free colour; change it on its screen (Categories, Brands and sub brands, or Branches and warehouses for a region, which is the Region
  field of its branches). No two of a kind share one, and grey is only for "others" and "none". The list is `lib/colors.json`; `lib/colors.ts`
  and `port/colors.py` give them out, `app/colours.tsx` shows them, and `scripts/check-colors.mjs` checks them.
- Executive overview: this year or month against the same days a year before, by region, category, brand and sales rep, brand share, and which
  customers went quiet (45 days), fell (30% or more) or dropped in rank. It says what stands out in a few lines, and where the change came from, step by step.
- Sales here are posted invoices less credit memos, before tax. `lib/figures.ts` and `port/figures.py` work them out.

## Dashboards

Sales, Purchasing, Stock and A/P-A/R accounting each have a dashboard, for everyone but the administrator: the figures of the last 7 days, the month, the quarter or
the year against as many days before, what stands out, each step of the work with what waits, charts and short lists. Every part opens the
function behind it. **Arrange** moves, widens, removes and adds parts, for that person only. Purchases and money count posted documents.
A dashboard shows only what the person has access to.

## Start fresh

Setup, **Clear the data** (administrators). Either the documents and all that follows from them, keeping the company, users, customers,
suppliers, products and prices; or everything, back to Create company. It asks for the company name and the password. A checked copy goes to
`backups/` beside the database first. To go back: stop Tote and put that copy in the place of the database.

## Temporary links

Setup, **Temporary links** (administrators). A link signs one person in without a password for 3 days (1 to 30). It shows once; only its
digest is kept. It ends by itself, with **End now**, with a new link, and when the person is made inactive, gets a new password or becomes
an administrator. Whoever is signed in with it is signed out at the same time.

### On the internet

The trial company is on a server of one's own (below), with its own data; what is entered there does not appear on this computer, or the
other way round. Sign in there and make the links there: they carry that address and work anywhere. The real company is not on the internet.
Its first address, https://tote-trial.vercel.app, only sends people on to the server since 31 December 2026: its front page is a redirect and
nothing else is there. Do not publish Tote to that project again, and do not delete it, or a stranger could take the name. Its old data is
still in Neon (`tote-trial-db`).

- `lib/cloud.ts` keeps the database in Postgres: a request takes the pages that changed, does its work and saves what it changed, one request
  at a time. `TOTE_CLOUD=1` turns it on; without it nothing changes. Only the React version runs there.
- `DATABASE_URL=… npm run cloud:fill -- file.sqlite` puts a company there once (without sessions, links and log) and refuses if one is there.
  `npm run cloud:save -- file.sqlite` brings a copy back. `node scripts/check-cloud.mjs` proves two running copies agree.
- On Vercel, `vercel deploy --prod` publishes an update; people who have Tote open are offered to load it.
- There is no clock there: what waits (a snooze that ends, goods that expired, an email that failed) goes out with the next request of anyone.

#### On a server of one's own

`server/` runs the same thing on a Linux server with Docker and nginx, beside other apps. Tote and its own Postgres 18 run in containers of
their own; Tote answers only on 127.0.0.1:8300, where nginx passes the public address to it, and Postgres is reached by Tote alone.

- GitHub tests every push to `main` and builds Tote from it (`.github/workflows/build.yml`), as the private image `ghcr.io/auditx3fg/tote`. The
  server needs leave to download it: a GitHub token with `read:packages` only, under Docker Manager, Credentials in Hostinger, or with
  `docker login ghcr.io`. When the token expires, updates stop until there is a new one; what runs goes on.
- Copy the files to `/opt/tote`, make `server/.env` from `server/env.example` and `server/.env.db` from `server/env.db.example`. `TOTE_ADDRESS`
  is the address people use; any other is turned away. `server/nginx.conf` is the site, with the address in place of `TOTE_HOST`.
- In `server/`: `docker compose pull`, `docker compose up -d db`, then fill it as the owner, give Tote its account, and open it:

      docker compose run --rm --no-deps -v /root/file.sqlite:/file.sqlite:ro \
        -e DATABASE_URL="postgres://tote:$(sed -n 's/^POSTGRES_PASSWORD=//p' .env.db)@db:5432/tote" app node scripts/cloud.mjs fill /file.sqlite
      ./app-role.sh && docker compose up -d

  An empty one answers with an error, never with a company to set up.
- Tote does not use the owner's account. Its own, `tote_app` (`server/app-role.sql`), reads and changes its pages and puts a copy aside before
  clearing; it cannot delete, make or see anything else. `app-role.sh` again gives it a new password; run it too after putting a copy back.
- `server/backup.sh`, every night from cron: a copy of the database in `/var/backups/tote`, kept for 14 days. They are on the same server, so
  `scripts/server-backups.sh root@<server> --daily`, on a Mac, brings them there every day and keeps them for 90 days in
  `~/Library/Application Support/tote/server-backups`. It checks each one against the server, never writes over one, and says so when none came.
  To put one back: `docker compose stop app`, an empty database `tote`, `pg_restore -U tote -d tote`, `./app-role.sh`, `docker compose up -d`.
- An update: push to `main`, wait for the build, then Update on the project `tote` in Hostinger's Docker Manager, or `docker compose pull app` and
  `docker compose up -d app` in `server/`. Tote is away for some seconds. Nothing changes on the server before that.
- An earlier version: each stays under its commit. Put `ghcr.io/auditx3fg/tote:<the whole commit number>` as the image in `compose.yml`, then
  `docker compose up -d app`.

`npm run share` is the other way: it opens the trial on this computer to other places for 3 days, through a temporary Cloudflare address
(needs `cloudflared`; the computer must stay on, and the address must answer before links are made).

## User log and signs of copying

Setup, **User log** (only the owner): who, from which IP address and device, how long the app was open and in use, and what they did. Kept for
180 days. The bell of the owner warns of signs of copying: copying tools, looking for source files, another site calling the app, reading
faster than a person, many downloads, long copied texts, the page source or developer tools. The owner is the login the company was created
with; no other administrator sees these signs, in the bell, on a phone, by email or in the log. They are signs, not proof. Nobody can be
stopped from photographing a screen, and what a browser shows can be copied; the code that works out the figures is never sent to a browser.

It opens with who uses the app: for each person the time in use and idle, day by day, the screens they open most, and whether they are in
it now, were there some time ago, or never came in. Then the visits, with the steps of each in order. In use counts while the app is open
in front; after 5 minutes without a click or a key it counts as idle, and a closed or hidden page counts as neither.

Visits are sorted by themselves into Users, Me and Claude. The owner is known by their login, and a browser they sign in on with it gets a
mark, so what is done on it under any login is theirs too ("Not mine any more" takes the mark off a borrowed device). Claude is known by the
name its browser gives (`robot` in `lib/watch.json`). "This was me" and "Not me" move one visit. The sorting only decides where a visit is
listed: a device is let in over a VPN and left out of the signs of copying only when the owner marks it by hand (**This device is mine**).

The owner is shown to everyone as **Developer**: the other administrators see that the login exists, and the privacy text says what it sees,
but they cannot open the log, nor change or open that login, its password least of all, nor look at the app as it. In everything else an
administrator is an administrator.

## Updates

Each `npm run build` has its own number. Once the new build runs, every open page says within 20 seconds that the software has been updated, with a
Refresh button. Closed, it comes back after ten minutes.

## Rights

This is not open-source software: being able to read the code here gives no permission to use, copy or change it. To report a security
problem, see `SECURITY.md`.

© 2026 Haitham Hoballah. All rights reserved. See `LICENSE` and `NOTICE`. The works of others are listed in `LICENSES.md`.
