# New CRM: the plan

**Read this first.** It is the one plan for the rebuild Aryan asked for on 14 November 2026.
It is kept current: when Aryan gives a new business rule, change the section it belongs to and
add a line to the change log at the bottom. Nothing here is built yet unless section 12 says so.

Status on 14 November 2026: designs shown and mostly accepted, no code written.
Designs: https://claude.ai/artifact/TrWdUqaHXmxZrKpkmCrAmR (private to Aryan; sample data).

---

## 1. Why a rebuild

The CRM in this repository works (the Online desk runs on it live), but the plan changed many
times and the screens piled up. Aryan's words: "you can't tell what is happening where", "too
many useless things", "the UI is very bad". Five overlapping layers decide who sees what
(roles, departments, workspaces, modules, positions), and whole modules (HR, scorecards,
rebates, field expenses) were built before the basic order line was used by anyone.

The rebuild replaces three tools the company uses today:

| Tool | What it does today | In the new CRM |
|---|---|---|
| GetMeds hub (hub.getmeds.ph) | MedReps place orders; Management approves; Finance verifies; Dispatch ships | The order line (section 4) |
| Zoho Books / Inventory | Sales orders, stock, invoices, payments, reports | Inventory (5), invoices and money (4.6) |
| SEFMED | Field visits, attendance, expenses | Not in version 1 (section 11) |

The rule for every screen: **only what that person needs, shown clearly, and every button
works.** If the hub did not have it and Aryan did not ask for it, it is not in version 1.

## 2. The business in one page

- The company sells medicines (oncology first) through about eight **channels**: HOSP
  (hospitals), RX (doctors: referral and dispensing), B2B (distributors, drugstores), BID
  (government tenders), PAP, TS, MT, and Online (Messenger, Facebook, the two websites).
- **MedReps** work under a channel, in an **area** (territory). They visit hospitals, doctors
  and patients and bring back orders. A MedRep reports to a manager or team lead, who reports to
  the channel head, who reports to the CEO.
- An order goes: **MedRep places it → Management checks it → Finance checks it → Dispatch
  packs and delivers it**. Management and Finance can each put it on hold. The CEO sees the
  totals: sales today, by channel, money collected, money owed.
- **An order's type is picked first** (Aryan, 19 Nov), as the Online case's road: **Patient**
  (prescription and the patient's ID), **Senior / PWD** (the same and their senior or PWD ID:
  20% off, no VAT), **Guarantee letter** (the same and the agency's letter, which pays), **With
  their PO** (the PO's number, on the invoice, and the paper) or **No PO**. The order's papers
  follow it; a patient's type for a hospital or a doctor is an order for one patient. Only the
  prescription stops the form; the rest show as needed on Management's Documents check, which
  decides (`orders/divisions.ts` ORDER_TYPES, `paperList` in `orders/rules.ts`).
- **Stock is the centre of it**: which medicine, how many, which batch, which expiry, which
  warehouse, and what it costs each kind of buyer.

## 3. People and what each one sees

One login per person. A person has one **role**; the role decides the screens. No departments,
workspaces, modules or positions as separate layers in version 1.

| Role | Sees | Does |
|---|---|---|
| MedRep | Home (my area, my sales against target, my orders, stock news), New order, My orders, My area (my hospitals / doctors / patients), Inventory | Places **his own** orders only |
| Team lead / Manager | Their people's orders and sales against target | Watches; decides nothing on an order |
| Management | Orders to check, On hold, All orders, New accounts, Inventory, masters | Approve, hold, wait for stock, send back; picks the warehouse; may edit an order |
| Finance | Payments to confirm, Customers owe, Invoices, All orders, Inventory, masters | Confirms money received; holds; records payments |
| Dispatch | Orders to pack, On the way, Delivered, Inventory | Picks the courier, packs, ships, marks delivered; moves and counts stock; posts stock news |
| Inventory | Inventory, Purchases, Suppliers | Runs the stock: buys from suppliers abroad, records every cost on the way in, receives by batch, adds and edits medicines, moves and counts stock |
| CEO | Home (kept from the old CRM), Sales, Orders, Money, Inventory, Company tree | Reads everything |
| Online desk | Leads & enquiries (kept from the old CRM), Inbox | Works a chat or website order into an order |

Rules Aryan fixed on 14 November:

- **A MedRep only makes the order.** He never chooses the delivery method or courier (Dispatch
  does) and never places an order for another MedRep.
- **A MedRep sees his area**: channel, territory, the cities in it, how many hospitals and
  doctors, who he reports to. Customers in his area are marked when he picks one.
- **Inventory is common**: every role can open it.
- **Management has a small Medicine box** at the top right of its queue: search a medicine, see
  stock per warehouse, batch, expiry and every price.
- The MedRep's own orders show on his Home as the **same cards** Management sees.

## 4. The order line

### 4.1 Stages

`Placed → Management → Finance → Packed → Shipped → Delivered → Paid`

Every order shows this as a strip on its card and as a road on its page, with who did each step
and when. An order can also be **On hold** (by Management, Finance or Dispatch, always with a
reason), **Waiting for stock**, **Sent back** to the MedRep, or **Cancelled**.

### 4.2 The MedRep places it

Customer (from his area, or a new one) → medicines → payment terms → address and receiver →
papers (PO, prescription, proof of payment, guarantee letter) → note → place.

For each medicine he sees the stock (per warehouse, nearest expiry) and **every price Inventory
holds for it** (patient, hospital, doctor, promo, …). He taps the price he is giving. If he
gives **less** than those, he types the price and **why**. The form tells him before he places
it whether Management will have something to decide.

- **Create New Order** (19 Nov, Aryan: "the hub shows Create New Order on top; in ours I can't
  find it"): the same green button at the top of the menu for every seller (every kind of MedRep,
  telesales, CLIDP, Bidding, PAP, Modern Trade, the leads and heads) and on My orders; a seat's own
  action (an Rx CHC's Log a call, Bidding's Record a tender, PAP's New PAP case) sits under it.
  The Online desk's orders start as cases (New lead).
- **The Divisions are the sales tracker's eight channels** (19 Nov, night, Aryan: "we have 7 or 8
  channels; why so many Divisions?"; the tracker is God): RX Business and MD Telesales (Javed),
  B2B, BID and CLIDP (Subir), TeleSales and HOSP (Vanessa), MT (Mhalou). The hub's fourteen are
  gone from every screen; its finer words are read as their channel where the November target sheet
  puts their people (URO, B&B and STC are RX Business; B2C is MD Telesales; HOS is HOSP; TeleSales
  Anesthesia is TeleSales; MSA and PS had nobody). This CRM's orders, channels and approvers moved
  with migration 0124; Zoho's own history keeps Zoho's words. The prescription Divisions are
  Javed's two; a guarantee letter is taken in RX Business, MD Telesales and HOSP (the hub's five).
- **The order's Division: their own first, any other a pick away** (19 Nov, evening, Aryan: "a
  hospital MedRep who gets a prescription order can't change it; make the MedRep's screen
  universal, as the hub's"; it replaces "one seat, one Division" of the morning). The form opens on
  the Division of the person whose order it is (their seat's box on the chart, else their channel's,
  `seat_division`, migrations 0114 and 0124); the eight show as one row, theirs marked, any other
  one press away, and the sub-division, the
  order types, the customer list (the Division's usual buyers first) and the papers follow it.
  Whatever its Division, the order stays its MedRep's: their own lead and head see it, it counts on
  their seat and their target. Their Home and My orders show this month's orders by Division (what
  came from which), each a press away. "Another MedRep" stays out (Aryan, 19 Nov).
- **No "Another MedRep"** (19 Nov, Aryan): a MedRep places orders for themselves only (the hub's
  "covering for a colleague" is not copied). A lead places for one of their people; Management
  for anyone.

### 4.3 Management checks it

The system checks each order first and writes what it found on the card: price below the
list price (by how much, and the MedRep's reason), stock short, the customer owes or is overdue,
a new account without papers, a missing prescription. Management then: **Approve**, **Hold**,
**Wait for stock**, or **Send back**, and picks **which warehouse it ships from**.

### 4.4 Finance checks it

Built 14 Nov (step 5). Every approved order passes Finance once, because Finance makes the
invoice before the goods leave (as in the hub, invoice first, then packing):

- **Pays in advance**: Finance looks at the slip (photo on the order) and its own bank account,
  types what came in (amount, how, reference, day), ticks "I have checked the proof, and this
  money is in our account" and presses **Confirm payment**. In one step the payment is
  recorded, the invoice is made and the order goes to Dispatch. With no slip on the order a
  bank reference must be typed. Less than the total is allowed: the rest stays owed.
- **Credit (so many days) and cash on delivery**: Finance looks at what the customer owes (the
  card says "Overdue 45 days" or "Over credit limit") and presses **Make invoice**; the order
  goes to Dispatch and the money comes later. "Invoice the N with nothing found" does them
  together.
- **Hold** with a reason, only at Finance's own step. A Finance hold for want of the slip ends by
  itself when the MedRep (or anyone) attaches the proof of payment: the order goes back to
  Finance. Finance takes off only its own holds; Management can take off any.
- Management's own order skips the approval queue, ships from the default warehouse and still
  goes to Finance.

### 4.5 Dispatch delivers it

Built 14 Nov (step 6), after the hub's Dispatch steps (ready to pack → ready to ship → awaiting
delivery) and Zoho Inventory's packages and shipments:

- **Pack**: for each line Dispatch picks the batches from the warehouse Management chose; the
  batch that expires first is filled in (never an expired one) and can be changed when a
  customer needs a longer expiry. **The pieces leave the shelf when they go into the box**
  (changed from "at delivery": a packed box can't be sold again, and the stock on the shelf is
  what is really there). Each batch's landed cost is kept on the pick for the margin reports. A
  warehouse without enough says so by name; nothing is half packed. **Unpack** puts the pieces
  back where they came from.
- **Ship**: a courier (LBC, J&T Express, Lalamove, Grab Express, 2GO, AP Cargo, Ninja Van, Flash
  Express or another) with its tracking number (which can follow later), or our own rider by
  name. **Picked up here** hands a packed order over at the warehouse.
- **Delivered**: who received it, the day, and a photo of the signed delivery receipt (a paper
  on the order). A cash-on-delivery invoice falls due that day. **Came back**: the parcel didn't
  reach the customer; it is back with Dispatch, still packed, to ship again or unpack.
- **Delivery receipt** to print: the company, what is in the box batch by batch with expiry,
  how it goes, and lines for the customer to sign.
- **Hold** at Dispatch's own step (a wrong address, say); each desk takes off only its own holds
  (`held_role` on the order), Management any. A parcel on the road can't be cancelled; it must
  come back first. Cancelling a packed order puts its pieces back on the shelf.
- **Completed** on the order's road means delivered *and* paid.

### 4.6 Money

- **One invoice per order**, made by Finance at its step, under the company the order names, in
  that company's own series without gaps: 2MG Incorporated (code `2mg`) `2MG-SI-000001`, Getmeds
  Philippines Incorporated (code `gpi`) `INV-000001`. The companies are one list for the whole
  system, `apps/api/src/companies.ts`: orders, invoices, employees, payslips and printouts all use
  its codes and names (26 Nov, change log 200). Its VAT is split from the VAT-inclusive prices (VATable sales, VAT 12%,
  VAT-exempt, zero-rated). Due: credit, its days after the invoice; cash on delivery, on
  delivery (never late before the goods arrive); advance, at once.
- **Payments**: amount, how (bank transfer, cash, check, GCash / Maya, other), reference, day,
  the slip (an order paper). Never more than is owed. A payment recorded by mistake is taken off
  with why, kept in the history, and the invoice is owed again.
- **Paid is a fact of the invoice**, not a step the goods wait on: a credit order is packed and
  delivered before it is paid. The order's road marks "Paid" only while its invoice is paid.
- **Customers owe**: each customer's unpaid invoices by how late (not due yet, 1–30, 31–60,
  61–90, over 90 days, cash on delivery not delivered yet), with the oldest's days. Management
  sees the same on its cards before approving the next order.
- **Refunds owed**: an order cancelled after the customer paid cancels its invoice and lists the
  money to give back, with how many days it has waited, until Finance records the refund.

### 4.7 Open point

In the hub every MedRep order waited for Management. My proposal is that Management still sees
every MedRep order, with the system's findings on the card and one button to approve all the
orders on which nothing was found. Aryan has not confirmed this yet.

## 5. Inventory (built first)

- One record per medicine: name, strength, pack, prescription or not, VAT.
- **Stock by warehouse and by batch**: quantity, expiry, when and on which purchase it came.
- **Promised to orders** and **free to sell** (on hand less promised).
- **Coming**: quantity and date from open purchase orders.
- **Prices**, one per buyer type (patient, hospital, doctor, distributor, bidding, …) and dated
  promos. Only named people change prices.
- Alerts: out of stock, low, batches expiring in 90 days.
- **One low-stock rule** everywhere (Overview, the medicine list, To reorder, Buy again): low when
  what is free to sell is at or under its level (the level typed, else 45 days of its sales).
- **Medicines & stock** is one menu item with three views: prices & details, by warehouse, by batch.
  Each medicine shows one code, its SKU. Adjustments and Transfers take many medicines in one form,
  saved all or none, the first-expiring batch picked by itself (14 Dec).
- **The website, in real time** (14 Dec): every medicine here is on the company's website under its
  own id. Its price there is its Website price (else the SRP), its stock the pieces on the shelf.
  A save in the CRM sends what changed within seconds (the ten-minute pass stays as a net). The
  fourth view, **On the website**, lists each medicine as the website has it: price, stock it
  shows, up to date or going now, and which have no Website price yet.
- **Prices are Inventory's** (Aryan, 14 Dec: "the Inventory person adds all the prices; Management
  has nothing to do with it"): every buyer's price, the Website price, promos, offers and PCSO's
  other vendors' prices are set by Inventory (and the CEO). Management still checks the price on
  each order when it approves, and types a cold-chain box's price on the order. Finance's
  separate Promos & bundles page is unchanged (Finance, Management, CEO).
- **Buying, start to end**: Vendors → New vendor (name; terms such as Net 30) → on the vendor,
  New purchase order (warehouse, medicine by name or SKU, pieces, price a piece) → Save and send →
  on the order, Receive what came (pieces, batch, expiry) → Put on the shelf (stock and the
  website go up) → Enter the vendor's bill (due date from the terms) → Finance records the
  payment → the order shows Paid. A medicine typed short offers the close ones ("Is it one of
  these?") before it becomes an item with no stock.
- The Inventory person and Dispatch move stock between warehouses and count it, and post
  **stock news** (out, low, back) that MedReps see on Home and in the order form.

### 5.0 The piece is the unit

Aryan, 14 Nov: in the Philippines medicines are sold by the tablet as well as by the box. A
strip holds ten; someone needs four; the strip is cut and four are given. A patient may ask for
a whole box or for so many tablets. **The tablet is the main unit.**

- Every medicine names what **one piece** is (tablet, capsule, vial) and how many pieces a
  **pack** holds (`pack_size`; 1 when it is only sold whole, like a vial).
- **Stock, batch costs and purchases are counted in pieces.** Screens show the packs beside
  them ("1,050 · 35 packs", "34 packs + 12").
- **Every price is for one piece**, per kind of buyer. A pack may carry **its own price** when a
  whole box is cheaper than its tablets one by one; left empty, a pack is its pieces added up.
  A pack price typed alone sets the piece price from it.
- The order form (step 3) will take a quantity in pieces or in packs for each line.
- Zoho Inventory keeps it the same way (seen 14 Nov, read only): unit "pcs", "Unit of
  Measure 120" for a bottle of 120, cost and selling price per piece. It also keeps, per batch,
  the manufacturer's batch number and the manufactured date, and has warehouses for each
  rep's "home stock" and for expired stock. Those are not built yet.
- **The real price list** (the company's sheet) is still to be loaded; Aryan is sending the link.

### 5.1 Buying, and what a batch cost to land

Aryan, 14 Nov: a separate person runs inventory. Medicines are bought from India, China and
other countries and flown to the Philippines; the flight, the packaging, customs and the rest
are part of what a medicine cost. The same medicine can land at ₱100 in one batch and ₱102 in
the next while both sell at the same ₱110.

- **Suppliers**: name, country, the currency they bill in.
- **A purchase** (PO-…): the supplier, the warehouse it comes into, the dates, the currency
  and the peso rate, each medicine with its quantity and price in that currency, and the
  **other costs in pesos** (freight, packaging, customs, insurance, local transport, other).
- **Landed cost**: goods in pesos (pieces × price × rate) plus that line's share of the other
  costs, divided by the pieces. The other costs are shared between the medicines by the value
  of their goods, to the centavo (`new/apps/api/src/purchases/landed.ts`, used by the API and
  shown live in the form).
- **Receiving** a purchase asks, for each medicine, how many arrived, the batch number and the
  expiry. The costs are shared over what actually arrived; each batch keeps its landed cost;
  the shelf grows. More of a batch already on the shelf averages its cost.
- A freight bill that comes later: the costs and the rate of a received purchase can still be
  changed and its batches' costs follow. The medicines and quantities can't.
- **Who sees costs and margins**: Inventory, Management, Finance, the CEO and Admin. MedReps,
  team leads, managers, Dispatch and the Online desk never do. The medicine's page shows each
  batch's cost, the range and the average on the shelf, and the margin beside every price.
- Stock put in without a purchase (opening stock, a correction) is "Add stock", with an
  optional cost.
- **16 Dec, Aryan's Inventory review** (change log 502). A purchase order: the vendor, the
  warehouse, each line's medicine and the tax are picked from our own list, never the
  browser's (tax is No tax, 5% or 12%). The vendor's payment terms fill the order's by
  themselves and stay editable. A vendor or a medicine not on the list is added from the box
  itself and is then on every list. **Excel**: "Download template" and "Fill from Excel" on a
  purchase order, an adjustment (the warehouse's batches come filled in) and a transfer; a
  file's row is matched by SKU, else by the exact name, never a guess; a row it cannot read is
  marked with its row number, and nothing saves until it is put right or taken off. An
  **extra cost** (freight, airfare, customs…) is added in a pop-up on the order and shown only
  on the order's last step, Extra costs. Paying a bill stays Finance's: Inventory sees
  "Waiting for Finance to pay" on the order's Paid step, Finance presses Record payment there.
  "Free to sell" is now **Physically available** on every screen and sheet. The medicine page:
  who added it and when; each batch row shows the SKU, who received it and when, the expiry
  and the cost of one, and opens the batch's full record (where it came from, where it is,
  where it went, and what it cost: the vendor's price, each extra cost's share, a piece and on
  the whole batch). Prices are one form ("Edit prices"); a promo and a Buy X Take Y offer are
  one "Add a promo or offer" with the kind picked on top.
- **Stock at pharmacies (consignment)**, 16 Dec (change log 503). Aryan: our medicine is given to
  many pharmacies and drugstores, they pay when it sells, we take it back when we run short;
  "Bill on their report". Inventory → **Stock at pharmacies**: each pharmacy (a customer) gets a
  warehouse of its own ("Add a pharmacy"); a dropdown picks the pharmacy and shows what it holds
  and its reports. **Send stock** and **Take back** are transfers. **They sold… (their report)**:
  the pieces the pharmacy says it sold (never more than it holds) become its order at its own
  price (a drugstore's); Management approves it as every order, Finance invoices it, it is owed
  and counted as a sale, and Dispatch's packing takes the pieces off that pharmacy's shelf. A
  medicine with no price for that kind of buyer is refused by name (prices are Inventory's). A
  pharmacy's stock is still ours but never **physically available**, never ships a normal
  order, and is not picked for samples or purchases; the medicine page shows it as "At
  pharmacies" with a dropdown by pharmacy. Each warehouse is one of three: ours, a pharmacy's,
  or not for sale (Zoho's "CONSIGNMENT WAREHOUSE" is a pharmacy's, "EXPIRED STOCKS" not for
  sale); the main warehouse is always ours. Zoho's one consignment warehouse is not one pharmacy,
  so its sales can't be billed from it: its stock is moved to each pharmacy first.

## 6. Masters (each exists once)

- **Hospitals, Doctors, Patients** (and other business buyers). Each belongs to an area, and so
  to the MedRep of that area; whoever first brings a customer is recorded.
- Picking a customer by name or number says at once if it is an **old customer**: last order,
  how many orders, what they owe.
- A new customer added by a MedRep can be used at once and is reviewed by Management.

### 6.1 As built (step 2)

One table, `customer`, holds hospitals, doctors, patients, drugstores, distributors and
government buyers (`kind`), each with a code (CUS-00001), phone, city, address, the area it
belongs to, who added it and whether Management has looked it over.

- **Who sees which customers.** A MedRep: the customers of his area and the ones he added. A
  team lead or manager: their team's. Management, Finance, Dispatch, Inventory, Online, CEO,
  Admin: all. The API decides this, never the screen.
- **Area.** A customer added by a MedRep goes into his area. Only Management or Admin moves a
  customer to another area; the MedRep of that area then looks after it.
- **Old customer.** While a name or number is typed in Add customer, the app says who is
  already on file: name, kind, city, the last four digits of the number, who looks after them,
  and "same number" when the phone matched (the last 10 digits are compared, so 0917…, +63917…
  and 917… are one number). The check looks across every customer, so a MedRep learns a
  hospital already belongs to another MedRep without seeing its details. A hospital, doctor or
  business with the same name in the same city is refused, naming who holds it; two patients
  may share a name or a number (a family).
- **Terms.** How a customer pays (in advance, cash on delivery, on credit with days and a
  credit limit) is set only by Management or Admin. A customer starts as "in advance".
- **Review.** A customer added from the field or the Online desk is marked "New, to review";
  Management's **New accounts** lists them and one button marks one reviewed. Nothing is
  blocked meanwhile.
- **Screens.** Hospitals, Doctors, Patients (Management, Dispatch…), Customers (everyone else
  who needs them), **My area** for the MedRep (his area, its cities, counts, his customers) and
  one page per customer (details, who looks after them, how they buy, a hospital's doctors).
  Orders, what they owe and the last order join that page in step 3.
- Not built yet: a customer's papers (licence photo, 2303), visits, a patient's prescriptions,
  loading the real hospitals and doctors, several contact persons per hospital.

## 7. Online leads

Messenger, Facebook and website enquiries and orders stay in **Leads & enquiries**, which Aryan
likes as it is. When the agent turns a case into an order, it joins the **same order line** as a
MedRep's order. The agent is the "MedRep" of the Online channel.

**Where the business came from** (15 Dec, Aryan: "how much came from the website, from which
channel of which Messenger, how much he typed in himself, meaning by a call, from which website"):
Online reports → *Where the business came from* (the agent's menu → Online reports; the CEO,
Admin and Management also from Reports). Every enquiry and order of the desk is under one of
four ways in, each by its exact place: **Website** (each website by its name), **Messenger** (each
page by its name; one the agent typed with Messenger as its source says "page not recorded"),
**Email** (the mailbox), **Typed in by the desk** (what the agent wrote it came by: Call, Walk-in,
Referral…; an order the desk placed with no enquiry, "Order with no enquiry"). Enquiries count by
the day they came, orders and sales by the day placed, drafts and cancelled left out, VAT in.
Each agent's line: enquiries they look after (a website case with nobody on it, under whoever
placed its order), how many they typed in themselves, sales by way in. Every figure opens its
orders, each order and enquiry one press away. Reports → Online Cases and the report maker's
enquiries ("Came in by", "Which website or page", "Typed in by", "Sold") split the same way.

### 7.1 As built (step 8a)

- **Every enquiry is a case** (`lead`): who is writing and the patient when it is someone else,
  phone (its last ten digits find the patient on file: **the number is the customer**, as the old
  CRM decided), email, city, delivery address, where it came in, who works it, and how the
  patient pays: Regular, Senior citizen, PWD or a guarantee letter (DSWD, PCSO, OVP, OP).
- **Where a case stands is worked out on every read**, never typed: the old CRM's road steps
  (`apps/api/src/online/journey.ts` is the old `journey.ts` as it was) from its quotation, its
  papers, its letter and its order. So the desk, the case and the chart can't disagree.
- **Papers** each road asks for before the order: the prescription (until the quotation shows
  every medicine is over the counter), one ID for a senior citizen or a PWD (one road since
  18 Nov: either card, marked which for the books), and for a guarantee letter the patient's valid ID, the medical certificate or abstract and the
  letter itself. Filed means checked (the agent reads a paper before filing it). Photos are made
  smaller before they go; a removed paper is kept, marked inactive.
- **Quotation**: catalogue medicines only, pieces and the price of a piece (the patient price,
  shown with its stock); a lower price needs its reason. Senior / PWD: VAT taken out of a 12%
  medicine, then 20% off, shown as two lines; that relief is the law, so Management isn't asked
  about it. Saved for its road: changing the road asks for it again. "Sent by" Messenger, Viber,
  WhatsApp, SMS, Email or printed is noted.
- **Guarantee letter** (2.1 application, 2.2 letter): the day they applied, the letter's number,
  the amount and its day, its photo, then "Mark the letter verified".
- **The order**: when the case is ready, "Place the order" asks how they pay (cash on delivery,
  or paid in advance: then the agent adds the payment proof on the order and Finance checks it);
  a GL order is billed to the agency, 60 days. The patient is found by number or made; the
  case's papers go onto the order; the order goes to Management like any MedRep's, with the agent
  as the Online channel's MedRep. From there the case shows the order's step in words.
- **Screens**: the Online desk's sidebar is Leads & enquiries, My orders, Customers, Medicines &
  stock, with New lead on top. The desk is the old one (title and count, queues All · Active · To
  deliver · Payment · Completed · Lost, the step line New → Rx → Quote → Papers / GL → Ready →
  Ordered → Delivered, unpaid → Done, search, source / road / mine, cards by the day they came in,
  each the old card). The case page: who is asking with how they pay, the next step in one line,
  the old journey chart, then the steps (Rx & documents, Enquiry & quotation with 2.1 / 2.2 on a
  GL, Order & delivery, Payment & follow-up) with the money and the activity. The CEO and the
  Admin open it from the Online app, read-only.
- Not yet: refills (see 7.4 for points and the quotation PDF).

### 7.2 As built (step 8b: Messenger and email)

- **Channels** (`/channels`, the Admin and the CEO): a Facebook page is connected with its page
  token (checked with Meta, subscribed to the webhook); a mailbox with its app password (Gmail /
  Google Workspace, Zoho, Zoho India, or any IMAP + SMTP host; IMAP and SMTP both checked first,
  only public mail servers). Tokens and passwords are sealed with `SECRETS_KEY` (AES-GCM) and never
  sent back to a screen. Each shows when it was last read, what failed (Retry), Read now and
  Disconnect; a mailbox chooses whether new senders wait for the desk or open a case at once.
- **Who a person is, is their conversation** (their Messenger id on that page, or their email
  address), never their name. Their first message opens a case (source Messenger or Email, named
  from Meta's profile or the conversation, else "Facebook user"); later ones land on their newest
  case; a lost case opens again when they write; the same message from the webhook and from the
  history pull is one line.
- **Messenger**: Meta's webhook (`/webhooks/messenger`, signed with `MESSENGER_APP_SECRET`,
  checked with `MESSENGER_VERIFY_TOKEN`) keeps every event first, then works it; one that fails is
  tried again with a growing wait, never lost; an event for a page nobody connected waits and comes
  in when it is connected. Every two minutes each page's conversations since the last read come in
  the same way, so a missed webhook still lands. Photos and PDFs they send are kept on the case
  ("From the chat, not filed yet", filed as a paper in one click); our replies sent from Facebook's
  own inbox show too; their reactions and "Seen" show on our messages. Meta takes a reply only
  within 24 hours of their last message: past that the reply is refused with what to do instead.
- **Email**: the INBOX is read every two minutes from where it stopped. Lists and automatic mail
  never open a case. A new sender waits in the Inbox's "New email senders" for **Make enquiry**
  (their emails land on a new case) or **Not a customer** (their mail stays out); a sender with a
  case, a customer on that address, or someone answering a thread we wrote in comes straight in.
  What they quoted from earlier mail is left out. The agent's reply goes threaded ("Re: …",
  In-Reply-To) from the mailbox.
- **Inbox** (`/inbox`, the Online desk's first link with the count waiting): like Messenger, the
  chats down the left (needs reply first, then the newest), the conversation in the middle (theirs
  grey, ours blue, the team's notes in amber), and who they are with their case on the right; on a
  phone one pane at a time. The reply box answers on the channel they wrote on, or writes a note
  for the team. The case page has a Messenger / Email button (a red dot while they wait) that opens
  the same conversation down the right; the desk's cards say "Needs reply". A lost case is reopened
  before it is answered.
- On a developer's computer `MESSENGER_SINK=1` and `MAIL_SINK=1` answer Meta and the mail servers
  locally (replies are logged, emails written to `.data/mail-sink`), with `/api/dev/messenger` and
  `/api/dev/email` to send a test message in; both refuse online.
- Not yet: our own photos and files sent in the chat, the Messenger auto-reply, saved replies,
  automatic customer emails, renaming a "Facebook user" later, fetching a photo again when Meta's
  link expired, undoing "Not a customer", several API servers sharing the reading (one runs it
  now). Online needs `SECRETS_KEY`, `MESSENGER_APP_SECRET`, `MESSENGER_VERIFY_TOKEN` set, and a
  host that allows SMTP (the old CRM's Render free plan blocked it).

### 7.3 As built (step 8c: the websites)

- **Any number of websites**, each a channel under Channels (the Admin and the CEO): its name and
  address, and its own secret, shown once with the two settings the website needs
  (`CRM_WEBHOOK_URL` = `/webhooks/store/2mg` on the CRM's address, `CRM_WEBHOOK_SECRET`). The
  website's calls follow the old CRM's contract (the same events, the same `x-crm-signature`), so
  2MG and Caps & Pills switch over by changing those two settings. A new secret stops the old one.
- **A website order opens a case** (a "Website order" card on the desk, named after its website):
  who ordered, their phone and address, how they pay (senior / PWD from the benefit, a guarantee
  letter from the agency), and the medicines matched to the catalogue (by name, name with strength
  or brand, then SKU; the doses must agree; only one match counts) as the case's quotation in
  pieces at the website's price, less its share of a coupon. An item the catalogue doesn't have
  leaves the quotation for the agent to check and save. The documents the customer uploaded come
  onto the case to be filed; a link that fails answers "retry" and the website's retry (with fresh
  links) finishes them, up to six tries, then the case says to open it in the website's admin.
- **The order from that case** carries the website's delivery fee (on the order, its total and its
  invoice) and the way the customer chose to pay (cash on delivery, else paid in advance). The case
  shows "Website order …" folded: what the customer saw, item by item, the website's total, their
  documents, and what the CRM last told the website.
- **The website's own changes** come in forward only (an older snapshot never writes over a newer
  one); a cancel on the website closes a case not ordered yet, or tells the agent to cancel the
  order here. An order that arrives days late, or already moved on, opens no case by itself: it
  waits under Channels for "Open a case".
- **The status goes back**: approved and checked by Finance → "confirmed", shipped → "shipped"
  with the tracking, delivered → "delivered", cancelled (or a case closed before its order) →
  "cancelled", signed with the website's secret to the address the website gave, every 30 seconds
  until it takes it (backing off), stopped when the website refuses it (the case and Channels show
  why, with "Try again").
- **Prescriptions and enquiries** sent through a website land on the person's open case (by their
  number) or open one.
- **The website's admin** reads its order's progress (`/webhooks/store/2mg/order-progress`): the
  road, the step and the next one, the journey's stops, the order's number, delivery and money.
- On a developer's computer `/dev/website-status` stands in for a website taking the status.
- **Made whole from the old CRM's link (19 Nov)**: the progress answer in the website's own shape
  (`{found, progress}`: road, step, next step, stops, delivery, payment, the GL letter); "shipped"
  sent again when the tracking is typed after shipping; "quotation_sent" once a GL customer's
  quotation went out or the application is on record (the order's `letter`); a GL letter sent
  later filed as the letter; the Admin may paste a website's present secret when connecting it (it
  then keeps working unchanged: only its CRM address changes); the website admin's "Open in the
  CRM" link (`/website-order?site=&ref=`) opens the case.
- **The stock link** (`online/catalog.ts`, the old catalogue push, the same call and fields): each
  medicine with its SRP and patient price (per piece and per pack, pesos), the pieces sellable on
  the shelf in every warehouse (expired batches left out; the website divides by its pack and takes
  off its own open orders), only what changed, every ten minutes and with Send updates now; off
  until the website's catalogue address is set on its Channels card. The website knows each
  medicine by the old CRM's id (`medicine.web_id`); the old CRM's medicines with no match go once
  as no longer sold. The GL price sent is the patient price, as this CRM quotes a GL case (a
  separate GL price list waits for Aryan).
- **Points on website orders as the old CRM checked them**: a checkout's hold must be the order's
  (its website, number, points and the customer's own number), else the order is refused; points
  never ride on a business order or with Senior / PWD, a guarantee letter or a coupon: they go back
  to the customer and the case says so.
- **The confirmed message** carries the points the order earns ("about ₱N off your next order, N
  points, added once it is paid") and the customer's points link (the website's sign-in with their
  number filled in), as the old CRM's email did.
- **Bringing the old CRM's website data over** (`scripts/import-old-website.ts`, read-only on the old
  database, dry run by default): the medicines' website ids, every wallet with its whole history
  (a carried entry where it differs from the old balance), the points sign-ins with the same
  passwords and open sessions, website accounts tied to a wallet, checkout holds, and the website
  orders still open. Order at the switch: run it, then set the stock link, then switch points on.
- Not yet: the delivery options sent to the website (this CRM keeps none yet).

### 7.4 As built (step 8d: points and the quotation PDF)

- **Points** (the owner's rules): 1 point = ₱1. A patient earns 10% (Points page: on / off and the
  rate, the Admin and the CEO) of what they actually paid for the medicines, once the order is
  delivered and the money is in; never on the delivery fee, never on what they paid with points; on
  a guarantee letter only the agency's money counts (each receipt says who paid). Business buyers
  never earn. Points never expire. A customer is their phone number: one account per number.
- Every receipt, a receipt taken off, the delivery and a cancel bring the order's points to what its
  money earns now, the difference only, once (`points_settlement`, each entry with its origin); a
  program switched off earns nothing new but corrections can take points back.
- **Using points**: on the case's Order & delivery step (the regular road only: never with the
  senior / PWD discount or a guarantee letter) the agent sets how many; placing the order takes them
  from the balance, the order shows them, its invoice is paid that much "by points" at once, and
  the rest is what the customer pays (COD or in advance). A cancelled order gives them back as
  points, never as money. A payment by points can't be taken off by hand.
- **Points page** (Online desk, CEO, Admin): every customer's balance by name or phone (the phone
  shows its last four digits), one customer's history (earned on which order, used, given back,
  adjusted, by whom), and adjusting by hand with why (the Admin and the CEO; never below zero).
- **Quotation PDF**: the company's letterhead (Company details: name, address, phone, email, TIN,
  VAT, FDA licence, the foot line, who signs), the patient, each medicine (pieces, price, amount),
  the senior / PWD VAT and 20% off, the website's delivery fee, points, the total, 30 days'
  validity. On the case: Open the PDF, Copy its link (frozen as it is, open for 30 days, no sign-in),
  Send on Messenger (the link, within Meta's 24 hours), Email the PDF (attached, threaded; a case
  with an address and no conversation starts one); sending marks the quotation sent.
- Not yet: PCSO's three canvass quotations, refills.

### 7.5 As built (step 8e: points on the 2MG website)

The 2MG website keeps its "My rewards" page, its sign-in and its checkout exactly as they are: the
new CRM answers the old CRM's points calls (`POST /webhooks/store/2mg/points/manage`, signed with the
website's own secret, `site` and `sentAt` within five minutes), so the switch needs no change on the
website. Caps & Pills has no points (removed 6 Nov 2026).

- **The member's own sign-in opens their points** (`auth_member`): when a customer signs in or joins
  on the website, it relays the number and password; the points login is made or checked (wrong
  passwords relayed this way never lock the customer out; five pause the relay a day). With 2MG's
  `claimByNumber` the number's points account is connected to that login the first time (noted on
  the account). A typed number alone never reads or spends anyone's points.
- **A website account proves its points** by a delivered order on its own number that earned
  (bound then, once); before that it reads its points through the points session. "My rewards"
  lists the member's own orders (`member_rewards`, at most 50, an order placed before signing in
  linked by `order_account`) with each order's total, money in, points earned and points used.
- **Points at checkout** (`reserve`, only with the points session): held once per checkout (a retry
  gets the same hold, its id a UUID), never past the balance; the website commits them when the
  order is saved or releases them (`site_reservation_read / settle`). The order comes in with
  `rewards: { reservation, points }`: placing its case's order takes exactly those points (no second
  deduction), cancelling that order gives them back once, and the website cancelling an order the
  CRM hadn't placed gives them back once too.
- **The website's admin** looks a number up and adjusts it with why and who (`admin_lookup`,
  `admin_adjust`, once per request key).
- The points page's own sign-in (`auth_login`, `auth_register`, `auth_logout`) works as before; five
  wrong passwords pause that number 15 minutes. Old private points links aren't used any more.
- Code: `apps/api/src/points/website.ts` (logins, sessions, bindings, holds),
  `points/website-calls.ts` (the calls), migration 0018.

### 7.6 The Online desk takes its order to Paid; every order page looks like the case (15 Nov)

Aryan saw that in the old CRM one Online agent (Mary Jane) worked a case from the enquiry to the
money, while the new line split it between Management, Finance and Dispatch. He asked me to choose;
he wants every department's order page laid out like the Leads & enquiries case.

- **An Online case's order** (`sales_order.lead_id` set): placed by the agent, it goes
  **Management → Finance → Dispatch** like every other order (17 Nov: Management approves every
  order; 18 Nov: "the Online desk's work goes to Management and to Finance"). Management sees what
  `caseChecksOf` (`orders/rules.ts`) finds on it: a price below the list (the agent's discount,
  beyond the senior / PWD relief), or for a business buyer an unchecked account, an expired
  licence, money owed or a sale on credit. The invoice is made at the approval. Finance then checks
  the payment (paid in advance) or what is owed (cash on delivery, an agency's bill) and lets it go
  to Dispatch; Management may still switch Finance off on approving. *(Until 18 Nov a case's order
  skipped Finance.)*
- Dispatch packs and ships as before. **The agent marks it delivered** (the Online desk role, on a
  case's order only) and **records the money** (cash on delivery after the handover; paid in advance
  as soon as the invoice exists, so Finance finds it on the invoice and confirms). The Online desk
  sees every case's order.
- **The case** shows the order's trail in Order & delivery: Management's check (not needed /
  waiting with why / approved by whom), packed (who, warehouse, batch), shipped (courier, tracking),
  delivered, then "Mark as delivered"; Payment & follow-up shows the invoice, the payments and
  "Record payment received" (`LeadCase.order.trail`, `can.deliver`, `can.pay`).
- **The order page** (`/orders/:id`, every department) is laid out like the case: who it is for
  at the top, the order's journey with who and when (Placed → Management check → Finance check →
  Pack & ship → Delivered → Paid; "Not needed" where a step was skipped), the six steps on the left
  with whose step each is ("Your step"), Money and Activity under them, and the open step's work on
  the right (`?step=`; each person opens on their own step). Hold, exception, cancel and place again
  sit under the steps. Since 27 Nov it has the case page's three pieces (change log 244): how a
  patient pays as the case's box (locked), the journey drawn as the case journey, and the
  customer's orders under the head.
- The Leads & enquiries list stays as it was (a redesign was tried and taken back at Aryan's word).
- **A business buying through the Online desk** (19 Nov: "B2B orders that come through Online are
  Online's entries"): the case's quotation step says who is buying, the patient or a business
  (drugstore, hospital, doctor / clinic, distributor, government). A business is picked from the
  file or added with the order as that kind (Management checks a new customer); its quotation is
  priced from its own list (government: the bidding price), no prescription is asked, it pays on
  the regular road (cash on delivery, in advance, or its own terms on file). The order is the
  agent's, on the Online channel: Online's entry.
- **Every desk sees an Online order as one**: "Online · Messenger" (the case's source) on the
  cards, the lists and the order page; Management's price step links to the case's quotation.
- **The next refill** (19 Nov: "who fills it, and where does it show?"): the one who took the order
  sets the day the customer's medicines run out (the case's Payment & follow-up, or the customer's
  page; the system suggests the last order plus their usual gap, 28 days with one order). The day
  counts until the customer's next order; Refills due / Customers to call list them by it, with a
  count beside the link in the menu.

### 7.7 The switch on the order, and the invoice as Zoho prints it (15 Nov)

Aryan wants Management and Finance taken out of the line little by little, decided where the order
is made (not on a settings page nobody opens), and automatic: an order that matches its quotation
and has nothing wrong goes straight on.

- **The switch at the top of every order form** (MedRep's New order, the case's Order & delivery):
  "Send to Management" and (MedRep orders) "Send to Finance", both off by default. Something wrong
  on the order (a price below the list, a new business customer, an expired licence, paid in advance
  without a proof while Finance is off) locks Management on and says why. The server checks again
  (`routeOrder` in `orders/service.ts`; credit over the limit and money overdue too) and sends it to
  Management whatever was picked. Nothing wrong and both off: the invoice is made at once and the
  order goes straight to Dispatch. Finance's choice is kept on the order (`sales_order.finance_check`,
  migration 0019), so Management's approval sends a "no Finance" order straight to Dispatch too.
  An API caller that sends no choice gets the old line (Management, then Finance).
- **The invoice** (`/invoices/:id`) is drawn as Zoho Books prints it: the status ribbon across the
  corner (Paid, Due, Partially Paid, Overdue, Void), the logo, the company (name, address, VAT Reg.
  TIN, phone), "Invoice", its number and Balance Due on the right; Bill To and Ship To with Invoice
  Date, Terms, Due Date, P.O.#, S.O.# and Sales person; the lines under a dark heading; Sub Total,
  Shipping charge, Total, the VAT included, Payment Made (in red), Refunded and the shaded Balance
  Due, amounts with their centavos; the company's foot line as Notes.

### 7.8 Field orders the hub's way, free goods, and the customer told at every step (15 Nov)

Aryan: the MedRep sends a little, Management fills the rest; Mary Jane, in the office, does much of
Management's work herself. Every order, not only Online's, tells the customer each step, as the old
CRM did.

- **Division, sub-division and payment terms on every order** (migration 0020: `sales_order.division`,
  `sub_division`, `payment_term`). The MedRep picks them on New order (the hub's lists, in
  `orders/divisions.ts`: B&B, B2B, B2C, BID, CLIDP, HOS, MSA, STC, TeleSales Anesthesia, URO,
  TeleSales, MD Telesales, PS, MT; HOS's sub-divisions GENSAN … ZAMBOANGA; PDC 15 … Donation/Charity),
  started from their own channel and area (HOSP → HOS, "HOS | Pasay" → PASAY). The term is free text
  with suggestions; the days to pay follow from it (PDC 30 / NET 30 → 30 days, COD → cash on
  delivery, Samples → advance). Management's step has **Complete the order** (division, sub-division,
  terms, expected date, receiver and contact, address, PO, invoicing company, remarks), until the
  order is invoiced or packed; each change is written on the order.
- **Free goods** (`order_item.free`): "+ Free (Buy 1 Take 1)" under a medicine adds the same medicine
  again at ₱0 with the promo named (Buy 1 Take 1, Buy 10 Get 1, Sample…). One paid and one free line
  per medicine, never only free lines. A free line always shows Management ("Free goods"); the total,
  the invoice, the emails and the order page say "Free".
- **The phone's raised +**: a MedRep's tab bar has New order as a round button raised in the middle;
  on the order form itself it lies flat so it never covers Place order.
- **The email is asked every time**: a new enquiry and a new customer both ask for it, with a "No
  email" tick when they truly have none.
- **The customer hears each step by email, on its own, once** (`online/tell.ts`, after the old CRM's
  `customer-mail.ts`): order confirmed (when it reaches Dispatch), on the way (with the courier and
  tracking, and the money to prepare on COD), delivered (with the balance and due date), and each
  payment received (an advance too). A patient is greeted by first name, a hospital or business by
  its name; the medicines, free lines, total, points, address and agreed terms are listed; the
  company's foot line closes it. A case's emails go on its own email conversation; anyone else's from
  the first connected mailbox. Each is written on the order (and the case); a failure is written
  there too and never stops the step.
- **Send to customer** on every order page and on the case's Order & delivery and Payment steps: the
  newest step's words with Email (sends it again), WhatsApp, Viber (copies the words first), SMS
  (mobile numbers only), Messenger (when the case talks there) and Copy. Each send is noted on the
  order ("Sent to the customer by WhatsApp: On the way").

### 7.9 The old case page's look on every page; customers' whole story; the MedRep's Home (15 Nov)

Aryan: the old CRM's lead (case) page is the design: its text sizes, borders, radius, shadows and
form fields go on every page. Design only: no feature is taken away.

- **The look, everywhere** (`ui.tsx`, `styles.css`, `record.tsx`): boxes are
  `rounded-2xl border-slate-200/90 shadow-2xs`, panels have the case's grey head band with an icon
  tile, small grey capital headings ("CASE JOURNEY"), fields 40px with a slate-300 border and a
  green focus ring, dialogs as the old Case details (title, a line, the form, Later / Save under a
  thin line). The top bar shows the company's "2mg Inc." logo and the workspace's name (no icon).
  Black is never used; a picked tab is white on grey.
- **The case page** (`/leads/:id`) is the old one: avatar, ENQ chip, Enquiry and source pills,
  Case details (amber while details are missing), Intake time, Owner select, Add email, Edit
  details, the three-button payment road (Regular / Senior-PWD / GL) on the right, the journey
  inside the head, "Orders on <number>" (every order and enquiry on the same number or customer,
  `online/case-history.ts`), Steps with icons and the GL sub-steps, Case actions, Money, Activity.
  Case details is the old pop-up (relation list, four "How will they pay?" choices, agencies).
- **Hospital, doctor and patient pages** (`/customers/:id`, `customers/page.ts`): the head (CUS
  number, kind, area, checked, licence; "Looked after by Ryan › Daniel › Vanessa"; pays / credit
  limit / credit left, or a patient's points), a glance (orders, bought, paid, owed, overdue,
  medicines), then everything on one page: orders, medicines bought (times, pieces, free, last
  price), invoices, payments, enquiries on their number; money, details, doctors there, activity.
  Lists show who each is under (MedRep › manager, or the desk agent) and their orders; a MedRep
  sees only their own. Migration 0021 adds the indexes these reads use.
- **One customer per phone number**: adding or changing a customer to a number that is already a
  customer of that kind is refused naming them (CUS number), under a lock on the number so two
  people adding it at once make one. Phones are written the Philippine way (`phone.ts`: +63,
  63 and 0 all become "0917 555 1234"; "(02) 8825 5236"); who someone is stays the last ten digits.
- **All orders** (`/orders` for Management, Finance, Dispatch, the CEO) is the Orders to check
  design with an "All orders" tab and Cards / Table / Board (lanes Waiting → Delivered), Load
  more; Medicine check opens as a pop-up there and on On hold. The Leads desk has Cards / Table /
  Board too.
- **Documents as Zoho prints them**: the invoice (no logo for 2MG, Zoho's totals only) and a new
  Sales order page (`/orders/:id/sales-order`) with Strength, Medicine Form, SC/PWD-Discount,
  More Information and Custom Fields.
- **The field only places the order**: the Management / Finance switch shows only to the office;
  Management says on approving whether Finance checks it too ("Finance checks it too").
- **The MedRep**: New order puts New customer first (a small form: kind, phone first, name, city,
  email; the rest under More details; an existing number offers "Use this one"), then Division,
  Sub-division and Payment terms as their own step 2 (dropdowns, the hub's lists). Home shows
  orders today and this month, sales against the target, the scorecard, My orders for Today /
  Yesterday / This month / a picked day (submitted, pending validation, in fulfilment, completed,
  cancelled, new customers), My KPIs (the old CRM's Hospital CHC card: IST 50, DSO 20, HRR 15,
  NZSD 15; no data is left out of the maximum; IST at 60% or less caps at 40; `orders/my-kpis.ts`),
  the period's orders and every hospital, doctor and patient they look after.

### 7.10 Management's Home, its orders told apart by MedRep, and its sidebar (15 Nov)

- **Management's Home** (`pages/management-home.tsx`, `GET /api/orders/company-kpis`): who and
  when; four figures (Waiting for you with the oldest wait, amber past 4 hours; Orders today; Orders
  this month; Sales this month against the targets); the company's orders for Today / Yesterday /
  This month / a picked day (Total submitted, Pending validation, In fulfilment, Completed,
  Cancelled, New customers); pills for on hold, with Dispatch to pack and on the way; then the queue
  to approve ("Waiting for you", the Orders to check board with all its tabs) with MedReps and
  Channels by what they sold beside it. "Waiting for you" and "on hold" open that queue on the Home
  (`/#queue`, `/?tab=hold#queue`), scrolled to.
- **Orders told apart by MedRep.** The board (`GET /api/orders/board`) returns `byRep` (every MedRep
  with orders in the open tab or step: their own channel and area, how many, how much, the oldest),
  counted in every filter but the MedRep, and each card its `medrepId`. Every orders board draws a
  MedRep strip under its search (`rep-strip.tsx`: Every MedRep, then one chip per MedRep with their
  count; a chip shows only theirs, again shows everyone) in place of the MedRep dropdown.
  Management's queue opens **grouped by MedRep** (one section per MedRep: who, channel · area, how
  many, how much, how long the oldest has waited, "Only theirs"); "By day" groups by the day placed,
  as before, and is All orders' default. A card outside a MedRep's section names the MedRep with
  their initials.
- **The customer lists** (Hospitals, Doctors, Patients, New customers; `GET /api/customers`) show
  four figures for the kind (how many, not checked yet, ordered this month, no order yet) and the
  same MedRep strip: whom each customer is under (their area's MedRep, else for a patient with no
  area whoever works their latest enquiry), `?medrep=` to see one person's.
- **Management's sidebar** is Home (the waiting count on it), All orders, New customers, and Look
  up: Medicines & stock, Hospitals, Doctors, Patients. "Orders to check" and "On hold" are gone from
  it: the Home holds that queue and its On hold tab (the pages still open for old links). A page a
  person's own sidebar lists keeps that sidebar (Medicines & stock no longer swaps Management's menu
  for Inventory's); the CEO's and admin's app links still open their apps. Long names have a short
  one for the phone's tab bar (Orders, To check, Stock).
- **Medicines & stock** opens with what is in stock: figures (medicines, low, out, promos running,
  each a filter) and the stock and its state as the table's first columns after the name.
- A local computer's demo also has Mia (HOS | Makati), Carlo (HOS | Davao) and Joy (RX | Cebu) with
  their customers and orders (`orders/seed-team.ts`, once), so Management's queue holds several
  MedReps' orders.

### 7.11 Sent back and fixed, approvals taken back, step times, medicine requests (15 Nov, night)

- **Sent back, fixed, sent again.** Management's Send back keeps its reason on the order
  (`sent_back_reason`, `sent_back_by`, `sent_back_at`, `sent_back_count`; migration 0022). The
  MedRep has **Sent back to me** in the sidebar (count on it) and on My orders; each card has
  **Fix and send again** (`/orders/:id/fix`: the New order form filled from the order, the customer
  locked, Management's reason on top, **Your answer to Management** required). `POST
  /api/orders/:id/revise` (`reviseOrder`) checks the lines with the same rule as a new order
  (`checkedLines`), replaces them, keeps the answer (`reply`) and writes every change on the
  timeline ("Changed: Anastrozole: ₱41.00 → ₱43.50 each"). "It's right as it is" sends it again
  unchanged, but only with an answer. Management sees the reason and the answer on the card and the
  order page, and has **Sent back** in the sidebar (orders waiting for a MedRep's fix).
- **Take back an approval** (`take_back`): Management may take back an approval given by mistake
  for 30 minutes (`TAKE_BACK_MINUTES`), only while the next desk hasn't acted on it (Finance hasn't
  checked the payment or made the invoice itself, no money on it, Dispatch hasn't packed). An invoice
  made with the approval is cancelled; the order is back with Management and leaves Finance's and
  Dispatch's lists. The card shows "Take back approval · N min left"; it needs a reason.
- **The approval card** keeps its one medicine line and adds one price line when the order isn't at
  the list price ("Price: list ₱13,050 → offered ₱12,300 −6%", free goods named), so a card stays
  the same height however many medicines. **History** on the card opens the customer's history
  (bought, owes, overdue with the oldest days late, invoices past due, last orders, what they take)
  with **Put this order on hold**, the amount owed already written as the reason.
- **Each step's own clock** (migration 0023): `sales_order.status_since` is when the order reached
  its current step, and `order_step` keeps every step with when it came and left, both kept by
  database triggers on every change of status. Cards count from the step ("1m", "29m", "1h", "3d",
  `shortSpan`); the order page's journey says how long each step took ("took 23m", "waiting 1h").
  This is the data team leads, managers and the CEO will read where orders wait.
- **Management's sidebar** (Aryan's choice): Home (the queue to approve), Sent back, On hold, All
  orders, Not checked yet (amber, Aryan likes it); Look up: Medicines & stock, Hospitals, Doctors,
  Patients. The MedRep-by-MedRep sections were taken out at his word: the MedRep view belongs on the
  team lead's and manager's pages (to build). The MedRep strip filter stays.
- **Medicines & stock:** adding medicines is Inventory's alone (`CATALOGUE_ROLES`); everyone else
  has **Medicine not available** (name, strength, pieces, for which customer, note). One open request
  per name and strength gathers every ask (`medicine_request`, `medicine_request_ask`); Inventory
  answers it once under **Medicine requests** (Ordered / Added to the list / Can't be had, a reason
  needed for the last), and whoever asked sees the answer under "What I asked for". An **A to Z**
  bar picks medicines by first letter, as the old CRM had.
- **Hospitals, Doctors, Patients** are cards like the Leads desk's (name, number, kind, place,
  under whom, orders, checked or not), Table kept as the other view; no initials tile beside a name,
  on the lists or the customer's page.
- Hub check (read-only, `docs/reviews/HUB-VS-NEW-CRM-2026-11-15.md`): 162 hub features, 59 present,
  43 partial, 43 missing before tonight; the fix of a sent-back order was the first gap and is done.

### 7.12 Dispatch's desk and the bell (15 Nov, night)

- **Dispatch's sidebar:** Home (the warehouse queue; to pack + to ship counted), On the road (count),
  On hold (Dispatch's own holds: held by Dispatch or stopped at one of its steps), All orders; Look
  up: Medicines & stock, Customers. Phone tabs: Home, Road, On hold, Orders, Stock.
- **Dispatch's Home** (`pages/dispatch-home.tsx`, `GET /api/dispatch/kpis`): four figures (To pack,
  Packed · to ship, On the road, Delivered today) with how long the oldest has waited (amber past 4
  hours; on the road past 3 days); pills for "wanted today or late", "came back, to send again" and
  "in your hands"; **Warehouse work** for Today / Yesterday / This month / a day (packed, shipped,
  delivered, came back, pieces out, time to ship = reaching Dispatch to leaving, from `order_step`);
  then the queue with the warehouse's own tabs (To pack, To ship, On the road, Came back, Delivered
  today, On hold, Coming to you) and "Shipped" by courier beside it. Couriers are kept on each step
  (`order_step.how`, migration 0025), so a parcel that came back still counts for its courier.
- **Dispatch's cards** carry the warehouse's facts, not prices: deliver to (receiver and address),
  pieces, the receiver's phone (tap to call), "Wanted today" / "Late · wanted …" from the delivery
  day, and **Take it / You have it · Let go / Marco has it · Take over** (`dispatch_by`, migration
  0024; packing or shipping takes it too), so two people don't pack the same order. A parcel that
  came back shows why (`came_back_reason`, `came_back_count`) and sits in Came back until it goes out
  again. No MedRep strip or step line on Dispatch's board; its search finds an address or tracking.
- **On the road** (`/shipments`): the longest out first, how long each has been out (amber past 3
  days), and Delivered / Came back / Add tracking on the row.
- **The bell** (top bar, every role; `notification`, migration 0024; `GET /api/notifications`,
  read one, read all): an order reaching Finance (payment to check, invoice to make) or Dispatch (new
  order to pack) tells everyone at that desk, written by the database trigger whichever code moved
  it; the MedRep hears when it is approved, sent back (with the reason), held, taken off hold,
  cancelled, taken back, on the way (courier and tracking), delivered, came back; Management hears a
  fixed order sent again (the one who sent it back), a hold by Finance or Dispatch, a parcel that came
  back; Finance or Dispatch hear an approval taken back; Inventory hears each "medicine not available"
  ask, and whoever asked hears the answer. Unread lines are bold with a coloured dot; opening one
  marks it read and goes to the order. Read every 30 seconds while the page is in front; no email or
  SMS. A new order placed by Management itself skips the bell for Finance (it has no number yet when
  it reaches them).

### 7.13 Three looks on every order list, the usual one first (15 Nov, night, Aryan's word)

- Aryan didn't like a new Dispatch Home or a new Finance Home replacing the board: **the board stays
  as it was** (Orders to check, its tabs, step line, MedRep strip, cards, side boxes), and every
  order list (Management's Home queue, Finance, Dispatch, All orders, On hold) has the Leads desk's
  switch at the top: **Cards** (the usual look, the default), **Table**, **Board**. The pick is the
  person's own, kept on their device per desk (`crm:view:<desk>`), and in the address (`?view=`).
- **Board** is each desk's work in columns: Dispatch 1 Pack → 2 Ship → 3 On the road (+ Delivered
  today) from `GET /api/dispatch/board` (`pages/dispatch-lanes.tsx`); Finance 1 Check payment → 2 Make
  invoice → 3 Collect with the money figures above from `GET /api/finance/board`
  (`pages/finance-lanes.tsx`); Management's Board is the orders by status (`OrdersLanes`).
- **Light by design:** the two Board views are their own code chunks (`React.lazy`), downloaded only
  when someone picks Board; while Board is open the cards aren't fetched behind it (the board query is
  switched off), so each look reads only its own data. Table is the cards' data drawn as rows.
- Dispatch's cards keep the warehouse's facts (deliver to, pieces, wanted by, who has it in hand,
  came back with why) instead of prices; Dispatch's tabs are as before (Needs you, Not yet with
  Dispatch, On hold, Delivered today). `GET /api/dispatch/kpis` stays for a later supervisor view.

## 8. Kept from the old CRM exactly as it is

Aryan compared my redesigns with these and prefers the old ones:

- **Company tree and map** (zoom, background, animation): `frontend/lib/company-tree.ts`,
  `frontend/components/company-tree.tsx`, the Philippines map under `/company/map`.
- **CEO Home**: `frontend/components/ceo-home.tsx`.
- **Leads & enquiries desk and the case page** (cards, journey chart).
- Behind the screens: Messenger (two pages), both websites, points, email, the quotation PDFs.

## 9. Look and where each screen lives

**Look (Aryan, 14 Nov night, final):** no look of our own. **The old CRM's look is the look**:
Inter, its quiet green, slate greys, soft white cards with 16px corners, its top bar (2MG logo,
the desk's or app's tile and name, search, the person) and its left menu (a tile and name on
top, 13px links, the open one on pale green with a green bar). **Inventory's screens copy Zoho
Inventory** the way the old CRM did: the menu grouped Items / Inventory / Purchases, tables
with small grey capital headings and blue links, a list's views as tabs with counts. Purple
and the SAP Fiori look were tried on 14 Nov and rejected. The tokens are in
`apps/web/src/styles.css`, lifted from the old `frontend/app/globals.css`; the pieces are in
`apps/web/src/ui.tsx`. Aryan judges by the rendered screen: render and look before showing.

**Desks and apps (Aryan, 14 Nov night).** A person's left menu holds **only their own work**;
nobody's menu is a list of everything.

| Who | Their menu |
|---|---|
| MedRep | New order (button on top), Home, My orders, My area, Medicines & stock |
| Management | As designed on the canvas: **Orders to check** (its Home), On hold, All orders, New customers (to check); under "Look up": Inventory, Hospitals, Doctors, Patients |
| Team lead, Manager | New order, **Home = the team's month** (what the team sold against its target with the pace, today, placed, stopped; each person under them by who reports to whom against their own target; the team's orders on hold or sent back), Team orders, Targets, Customers |
| Finance | **Orders to check** (its Home: Needs you = payments to confirm and orders to invoice; Not yet with Finance; With Dispatch; On hold; Delivered today; on the right what customers owe and what came in this month), Customers owe, Invoices, Payments received, Refunds owed, All orders; under "Look up": Inventory, Customers |
| Online desk | New lead (button on top), **Leads & enquiries** (its Home), My orders, Customers, Medicines & stock |
| Dispatch | **Orders to check** (its Home: Needs you = to pack, packed, on the way; Not yet with Dispatch; On hold; Delivered today; Medicine check and Stock to watch on the right), Shipments, All orders; under "Look up": Inventory, Customers |
| Inventory officer | The Inventory app itself |
| Admin | **Home = the Admin panel's Channels** (`/`, also `/admin/channels`): every sales channel as a card (code, Division, head, teams, team leads and MedReps with the vacant seats, areas and those with no MedRep), Add channel (code, name, Division from the list; its box at the top of the company is made with it), channels out of use folded below. A channel opens its structure (`/admin/channels/:id`): 1 its head, 2 its teams each with the team lead and MedReps (Add team, Add team lead, + MedRep, a vacant seat, close an empty team), 3 its areas with who holds each; Name & Division, Take out of use (only once nobody works in it) / Bring back. The sidebar is the Admin panel: Channels, Teams & people, Areas, Asks for people, Targets, Company details, Online pages & mail, and the apps as folders to look. |
| CEO | **Home = the old CRM's CEO Home**, brought over (greeting and month picker; sales against target with the pace, collected against the same days of the month before, what customers owe, orders waiting; "Your company": Sales, Orders, Money, Dispatch, Stock, Customers, People, Targets, each opening its app; channels against target; Needs you). Company tree. The apps: Orders, Finance, Dispatch, Inventory, Customers, Reports, each with its own menu and "Home" to come back |

- **An app has its own menu**, shown while one of its pages is open. Inventory: Overview;
  Items → All medicines; Inventory → Stock, Adjustments, Transfers; Purchases → Suppliers,
  Purchase orders, Receives. Customers: All, Hospitals, Doctors, Patients. Reports: its reports.
- Every desk has one link, **Medicines & stock**, into the Inventory app (to look; only
  Inventory and Dispatch change stock), with "Back to <desk>" on top. Management, Finance and
  the CEO also see suppliers and purchase orders there; a MedRep does not.
- The code: `apps/web/src/menus.ts` (`spaceFor`, `appsFor`).

**The sales line is the sales tracker's** (Aryan, 19 Nov: "treat the tracker as God"): **Head**
(Javed, Subir, Vanessa, Mhalou) → **Channel** (RX Business, MD Telesales · B2B, BID, CLIDP ·
TeleSales, HOSP · MT) → **Manager** (a team lead: Honey, Jessa, Subir, Reynan, Julius, Daniel,
Claire, Ken, Jim Lord, Mhalou) → **Sales person** (a MedRep, with their Zoho name and HQ). On the
chart: a head leads a business box; a channel is the box right under it; a manager leads a box in
the channel (HOSP holds Julius', Daniel's, Claire's, Ken's and Jim Lord's teams); a box with no
lead of its own belongs to the manager above. Seats with no target and no sales (admins,
coachees) stay on the chart but out of the sales views.

**Channels and their heads.** There are eight channels (HOSP, RX, B2B, BID, PAP, TS, MT,
ONLINE). The old CRM worked a channel's head and team out from several places and got it
wrong (Aryan). Here it is one fact each: **a channel's head is one person named on the
channel** (`channel.head_id`, set by the Admin, never guessed from roles), **a person belongs
to one channel** (`person.channel_id`) and **reports to one person** (`person.reports_to`).
The channel's team is drawn from those: the head, who reports to the head, who reports to
them. A channel with no head named says "No head named".

**Reports** (Admin and CEO). **Sales by channel**: each channel's sales against its people's
targets with the pace, its head, people, MedReps, areas, customers and its team as a tree, by
month. **Sales by person**: every seller against their target. **Company tree**: the old CRM's
tree as it was (Org chart and Tree views, search, zoom, details), on the new data: CEO → heads
→ channels → each area's MedRep under the person he reports to, the month's figures on each.

**What a sale is** (14 Nov, step 7): what Finance invoiced (not cancelled), on the Manila day
it was invoiced, counted for the order's MedRep and channel: what Zoho's "Sales by salesperson"
and the CEO's sheet count. A target counts the same; the MedRep's Home bar, Targets, the team
pages, the channel report, the CEO Home and the tree all read it. Orders placed but not yet
invoiced show beside it as "placed".

## 9.1 What the hub, Zoho Inventory and the old CRM have, and where each lands here

Looked at closely on 14 Nov (hub as Management, Zoho Inventory as the CEO, both read only).
This is the checklist for the steps ahead: nothing here may be forgotten.

**The hub, Management's screens**

| Hub screen | What it holds | Here |
|---|---|---|
| Global Dashboard | Stock news; "Needs your attention" (awaiting approval, on hold / exceptions, stuck over 48h); tiles Orders today (and this week), Pending payment, Ready for dispatch, In transit, Exceptions / on hold, Processing time (median); orders by status as chips that filter the table; the orders table (order, customer, MedRep, status, total, date) with search, MedRep and date filters, total orders and value, CSV | Home has the attention strips, tiles and stock news today; the order tiles, status chips and table join in step 4 |
| Approval Queue | One card per order waiting: number, customer, MedRep, credit or not, amount, how long it has waited; Approve, Send back, Reject | Step 4, with what the system found on each card |
| Exception Hub | Orders on hold, critical exceptions, cancelled; a table with the flagged state and the reason | Step 4 ("On hold") |
| All Orders Log | Every order with filters | Step 4 |
| Refunds owed | Paid orders that were cancelled: amount held, who cancelled and why, days waiting; pending / done / none due | **Built** (step 5): Refunds owed and Given back |
| Refund requests | A MedRep asks a refund on a paid order: needs decision → waiting for returned goods → ready to refund → done | With returns, in step 6 (Dispatch takes the goods back) |
| Pending Customers | New customers with details missing (email, licence number, dates, TIN) | Built in step 2 as **New accounts**; the "what is missing" line is still to add |
| Not yet with Finance | Stage tiles (awaiting you, not yet with Finance, invoicing, in fulfilment, completed, needs attention), the month's forecast, sales and today | **Built** (step 5) as Finance's Orders to check tabs; the month's sales figures join the reports in step 7 |
| Create New Order | Management raises an order itself (it skips the queue) | Step 3 / 4 |
| Announcements & promos | Stock news and promos, posted by Dispatch | Stock news built; promos are on the medicine |

**One order in the hub** (the model for our order page): number, customer and whether it is
on credit, MedRep and who raised it, when; status and amount; delivery address and handling
note; details (division, salesperson, doctor, receiver and contact, source, delivery method,
payment terms, invoicing company, expected shipment, TIN, terms); the buttons for the stage
(Approve, Send back, Reject, Put on hold, Mark exception, Request refund, Edit details); tabs
**Audit timeline** (10 stages: Created → Management approved → Confirmed → Finance verified →
Invoiced → Paid → Packed → Shipped → Delivered → Completed, each with its updates: who did
what and when, a stock warning the MedRep acknowledged and his note, files attached), **Order
items** (medicine, SKU, unit, qty, price, tax, warehouse, amount; Edit items), **Payment**,
**Dispatch**, **Attachments**.

**Zoho Inventory, section by section**

| Zoho section | What it holds | Here |
|---|---|---|
| Home | Top selling, top stocked, sales by channel, sales order summary, top vendors, receive history; Pending actions: to be packed / shipped / delivered / invoiced, to be received, receive in progress, below reorder level, transfer in progress | Home: stock tiles, to be received, top stocked, activity. The sales figures join as orders are built |
| Items · Items | Every medicine: SKU, unit pcs, pack, cost and selling price per piece, batches, warehouses | **All medicines** and the medicine page (built) |
| Items · Price Lists | Named price lists (one exists) | Prices per kind of buyer on the medicine (built) |
| Items · Composite Items, Assemblies | Not used by the company | Not built |
| Inventory · Adjustments | Reason (given as sample, donation, damaged), reference, who, warehouse | **Adjustments** list (built); a reason picked from a list is still to add |
| Inventory · Packages | A board: packages not shipped, shipped, delivered | **Built** (step 6) as Dispatch's Orders to check |
| Inventory · Shipments | Shipment, customer, sales order, package, carrier, tracking, status | **Built** (step 6): Shipments |
| Inventory · Transfer Orders | Number, reason, quantity, from and to warehouse (Main → Davao, Cebu, Consignment) | **Transfers** list (built) |
| Inventory · Move Orders, Putaways | Bins inside a warehouse | Not built |
| Sales · Customers | The customer master | Hospitals, Doctors, Patients (built) |
| Sales · Sales Orders | Date, number, the hub's reference, customer, status, invoiced, payment, packed, shipped, amount, delivery method; one order shows its invoices and packages, salesperson, division, headquarter, source | Steps 3 to 6: the order is ours, not a copy |
| Sales · Invoices, Payments Received, Sales Returns, Credit Notes | The money after an order | **Invoices and Payments received built** (step 5); sales returns and credit notes come with returns in step 6 |
| Purchases · Vendors | Suppliers | **Suppliers** (built) |
| Purchases · Purchase Orders | Date, number, reference, vendor, status, received, billed, amount, delivery date; one order shows Order / Receive / Bill status, "What's next", each line's received and billed | **Purchase orders** (built: list with tabs, status, What's next, landed cost). Billed is step 5 |
| Purchases · Purchase Receives | Date, receive number, purchase order, vendor, quantity | **Receives** list (built) |
| Purchases · Bills, Payments Made, Vendor Credits | Paying suppliers | Later, with Finance |
| Reports; custom: sales target, batch details, salesperson item sale, city sale, CEO dashboard | Reports the CEO uses | Step 7 |

**The old CRM** already drew Zoho Inventory's screens (lists with views, a record as a
document with a status ribbon, a packages board, the item page with Overview / Warehouses /
Batches / Transactions / History). Its code is tied to the old kernel and can't be lifted as
it is; its screens are the reference for the same pages here, on the new API.

## 10. Technology

### 10.1 Decisions

| Question | Answer | Why |
|---|---|---|
| Scope | **Everything is new**: code, database, screens | Aryan's decision, 14 Nov: a complete new project with a free hand on every choice. The old CRM is reference only. |
| Language | **TypeScript**, frontend and backend | The work is database reads and writes, so the language does not set the speed; the database design and the number of queries do. One language means the frontend and backend share the same types and one person or AI can work on all of it. |
| Company | **One company per database** (26 Nov: several companies on one server, section 28) | The old CRM was built to be sold to many businesses, so every table and query carried a company. This one keeps each company in a database of its own: the tables stay as simple and fast as for one company, and no query can mix two companies. Inside a company everything is its own (26 Nov night, change log 212): no choice of company on an order, an invoice or a person. |
| Frontend and backend | **Separate apps, one repository** | The API also serves the two websites, Messenger and later a phone app. Each can be deployed and scaled on its own. Sharing one repository keeps the API contract in one place. |
| Frontend | **React single-page app (Vite)**, installable on a phone | Everyone is signed in, so nothing needs to be rendered on a server. The browser loads the app once from a CDN and then only asks the API for data: moving between screens is instant. This is how the hub is built. The old CRM renders every page on Vercel, which then calls the API, which then calls the database: three hops per page. |
| Backend | **Node.js, Hono, Zod, Drizzle** | Small, fast, well understood. Plain routes: one call per screen. |
| Database | **A new PostgreSQL database**, designed for this business | Plain tables with strict rules in the database itself (foreign keys, checks, unique keys), money in whole centavos (an order line's price alone keeps up to 6 decimals of a peso, its amount rounded to the centavo; change log 386), an index for every list. On a developer's computer and in tests it is an embedded Postgres (PGlite): nothing to install. |
| Schema changes | Hand-written SQL files in `new/apps/api/migrations`, applied in order on start | Every table, index and rule is readable in one place. |
| Sign-in | Our own: one login per person (two-step sign-in with an authenticator app for whoever turns it on, change log 170) with their own password (first a one-time one; change log 164, waiting for Aryan's approval), hashed with scrypt, a session cookie the browser's scripts cannot read, only the token's hash stored, lock after 5 wrong passwords | One query says who is asking. No auth library to work around. |
| Files | `src/files/store.ts`: in the row on a developer's computer (`STORAGE_DRIVER=db`), in a private Supabase Storage bucket online (`STORAGE_DRIVER=s3`, the row keeps only the key) | Photos never sit in the live database. Every photo, whatever sent it (browser, Messenger, email, a website), is made 1600 px WebP 60 on the server too. |
| Live updates | Server-sent events | Added with the order line (step 3). |

### 10.2 The old systems while this is built

- The old CRM (this repository's `backend/` and `frontend/`), the hub and Zoho **keep running**
  as they are. The live Online desk, Messenger, the two websites and points stay on the old CRM
  until step 8 rebuilds them here.
- The new code imports **nothing** from the old code. The old code is read for how a rule works
  (stock by batch, pricing, relief, Messenger, the websites' contract) and the rule is written
  again, cleanly, with its tests.
- **Data comes over by import scripts at the switch**: medicines and prices, stock by batch,
  customers, people and areas, open orders, leads. Each import is a dry run first.

### 10.3 Layout

```
new/                 The new project. Self-contained: it can move to its own repository as it is.
  apps/api           The API. src/ (code), migrations/ (SQL), tests beside the code.
  apps/web           The React app. Screens only.
backend/, frontend/  The old CRM. Reference, and still running live.
```

### 10.4 Deployment

| Piece | Where | Note |
|---|---|---|
| Web app | Static files on a CDN (Cloudflare Pages or Vercel) at `app.<domain>` | No server to keep warm |
| API | Render (or Fly.io), Singapore, always-on paid plan, 2 instances | Nothing is kept in a server's memory that another server needs, so any number of instances can run |
| Database | A new Postgres in Singapore (a new Supabase project, or Neon), paid plan with daily backups | Same region as the API |
| Domain | Web on `app.<domain>`, API on `api.<domain>` | One parent domain keeps the sign-in cookie first-party without a proxy hop |

**Own server (Docker on Coolify, 20 Nov):** for the company's own server (bishnoi-one) each
app has its own image, built from the repository root: `apps/api/Dockerfile` (Node 24 slim, runs
the TypeScript with tsx, port 4100, `/api/health`; production needs a Postgres in `DATABASE_URL`)
and `apps/web/Dockerfile` (Vite build served by nginx on port 80, which passes `/api` and
`/webhooks` to `API_UPSTREAM`, so the cookie stays first-party as with Vercel's rewrites).
Settings: `apps/api/.env.production.example`, `apps/web/.env.production.example`. On Coolify,
three resources: a PostgreSQL, the API with no domain and the container name `crmnew-api`,
the web app on `https://crm.<domain>`. The steps are in docs/DEPLOY-COOLIFY.md.
`docker-compose.yml` does the same without Coolify. Vercel Analytics records nothing off Vercel.

### 10.5 Speed and size

- Size to plan for: 130 people today, 300 later, about 250 requests a minute at the busy hour.
  One Node instance handles that; two give safety and deploys with no downtime.
- **Budget:** a screen's data in under 300 ms, an action (place, approve, deliver) in under
  1 second, measured in Manila.
- **How:** one API call per screen; at most about 15 database queries per call (the old CRM
  uses 100 to 260 for one action); an index for every list filter; lists come in pages.
- Every response reports its time and query count (`Server-Timing`); a screen that goes over
  the budget is fixed before the next one is built.
- To verify before going live: round-trip time between the API and the database in Singapore,
  and a load test against a staging copy.

### 10.6 Safety

- The API checks the role on every call; the screen hiding a button is never the only guard.
- Every change to an order, a price or stock is written to the audit log with who and when.
- Nothing with history is deleted: archive, cancel, or reverse.

## 11. Not in version 1

Decide each one with Aryan when version 1 is in use: field visits, attendance and expenses
(SEFMED); HR, leave, payslips; scorecards and KPIs beyond sales against target; doctor rebates;
samples; tenders as their own module; the accounting ledger and statements. (The Zoho history
import was brought forward: 12.18.)

## 12. Build order

Each step is finished only when it has been walked in the browser as the real role, on real
data, and Aryan has seen it.

| # | Step | Done when |
|---|---|---|
| 0 | New app skeleton: sign-in, role decides the menu, the look | A MedRep, Management, Finance, Dispatch and CEO login each open their own empty home |
| 1 | **Inventory** | Stock by warehouse and batch, prices per buyer type, receive, move, alerts, stock news; all roles can open it |
| 2 | Masters (**built**, 14 Nov) | Hospitals, doctors, patients with area and MedRep; old-customer check by name or number |
| 3 | MedRep: Home and New order (**built**, 14 Nov, as the canvas "Main" and "NewOrder") | A MedRep places an order from his phone with price picking and a reason for a lower price |
| 4 | Management (**built**, 14 Nov: Orders to check, On hold, All orders, New customers, the order page) | Queue with the system's findings, Medicine box, approve / hold / wait for stock / send back, warehouse choice, order page |
| 5 | Finance (**built**, 14 Nov) | Payments to confirm, hold, invoices, payments, customers owe |
| 6 | Dispatch (**built**, 14 Nov) | Pack, courier, ship, deliver; stock leaves by batch |
| 7 | Team lead / Manager, CEO (**built**, 14 Nov; the tree's map not yet) | Team orders and sales; CEO Home and Company tree brought over as they are |
| 8 | Online (8a **built** 14 Nov: Leads & enquiries desk and case; 8b **built** 15 Nov: Messenger, email and the Inbox; 8c **built** 15 Nov: any number of websites; 8d **built** 15 Nov: points and the quotation PDF; 8e **built** 15 Nov: points on the 2MG website) | Leads & enquiries, Messenger, the two websites and points rebuilt here; their orders join the same line |
| 9 | Switch | Data imported, staging load test, then people move channel by channel; hub, Zoho and the old CRM stop being used |

How to run it: [new/README.md](../new/README.md).

Built so far: see the change log.

## 12.1 Next: people, teams, desks and SaaS (plan, 15 Nov)

Before the Team lead page: the job (seat) is kept apart from the person, so people can join,
leave, move and cover without moving any work by hand; Management, Finance, Dispatch and Inventory
are desks (pools of seats) of any size; a team lead's and a head's reach is their unit of the
tree; the tree is also the CEO's report. Then the SaaS layer (company on every record, setup,
sign-in, landing page). The plan, the order of work and the questions:
[architecture/new-crm-people-teams-saas.md](architecture/new-crm-people-teams-saas.md).

### 12.2 As built: teams and seats, and the CEO adds people (15 Nov, Aryan's go)

Aryan's answers: any Management person approves any order; Team lead, Manager and Head are one kind
of work whose reach is their part of the tree; one person may hold two seats; an empty MedRep
seat's customers wait with the team lead; the CEO and the Admin add and remove people.

- **Data** (migration 0026): `org_unit` (the company, businesses, lines, teams, departments; a
  channel on the box that sells), `seat` (a job in a unit: its title, the work it does (one of the
  modules), lead or not, the area it covers, whom it reports to when not the unit's lead) and
  `seat_holder` (who sits in it from a day to a day; `acting` = covering until a day). One holder
  per seat, one seat per area. Orders keep the seat they were sold from (`sales_order.seat_id`: the
  seat of the customer's area, else the MedRep's seat).
- **The tree writes the people** (`projectOrg`): each person's role, title, channel, area and boss
  come from their first seat; a seat's boss is its unit's lead (a lead's: the lead above), a vacant
  boss seat is skipped upwards and a cover counts as its occupant; each channel's head is whoever
  leads its top box. So every screen built before keeps working. It runs after every change and
  every 15 minutes (a cover ends by itself after its last day).
- **What follows the seat:** a MedRep sees the customers of the areas of the seats they sit in or
  cover and every order sold from their seat (the person before them's too); a team lead sees the
  customers of every seat under them, empty ones included.
- **Teams & people** (`/people`, CEO and Admin, in their sidebar): the tree on the left (a list to
  pick from on a phone), the box picked on the right with its lead, its seats by work (MedReps, Team
  leads, …) and its boxes under it. **Add person** (or "+ Add MedRep" on a group) makes the login
  (email as the login ID, a password typed or made and shown once with Copy), the seat, whom they
  report to and their area (an existing free one or a new one with its cities) in one step. A vacant
  seat shows amber with **Fill** (a new person, or someone already here, moving or keeping their
  seat). Per person: **Leaves** (the login stops at once, the seat stays with its customers and open
  orders), cover (until a day), change the seat, a new password. Boxes: add a team under, rename,
  close when empty; a vacant seat to fill later.
- Demo: the tree is shaped like HR's chart (Hospital Division → NCR 1 / Mindanao / Patient
  Assistance; Prescription Business → Doctor dispensing / referral / MD Telesales; Sales &
  Marketing; Modern Trade; Online; Management; Supply Chain, Ops & Finance). The RX head's and
  Mindanao lead's seats are vacant; Daniel covers Mindanao, so Carlo reports to him; one MedRep seat
  in NCR 1 (HOS | Quezon City) is empty and its customer waits with Daniel.
- Not built yet: the Team lead / Head page, the tree as the sales report, HR adding people, a
  later start or last day (both are today or earlier for now), turning an existing company's people
  into seats in one step (the demo builds its tree; the real switch will need that import).

### 12.3 As built: the team lead's and head's My team (15 Nov, night)

`/my-team` (sidebar "My team" for team leads and managers; the CEO and the Admin open any box from
Teams & people → "Its work", `?unit=`). Read from the seats under the person in the tree, so a head
sees every team under them, a cover brings the covered team in, and an empty seat is a card too.

- **Top:** sold this month against the team's targets with the pace, orders moving (and the oldest
  wait at its step), Needs you (sent back, on hold, late, unpaid, empty seats), what customers owe
  (and how much is past due).
- **Needs you:** sent back first, then on hold, then late at a step (Management after 4 hours,
  Finance and packing after a day, the road after 3 days), payments past due, and an empty seat
  whose customers or orders wait with the lead. Each opens its order (or the seat).
- **One card per seat**, grouped by team: the person (or Vacant), the area, sold against target,
  where the open orders stand (Management, Finance, Packing, On the road, On hold, Sent back),
  customers, orders this month, the last order, the oldest wait, owed and late.
- **A seat's page** (`/my-team/seat/:id`): the person, phone and email, in the seat since; the
  month; its orders as the usual cards by stage; its customers. Orders count for the seat they were
  sold from (`?seat=` on the orders and customers lists), so the history stays with the area when
  its MedRep changes; a lead also sees every order sold from a seat under them.
- Home for team leads is still the team's sales month as before; My team is a separate link until
  Aryan picks which is the Home.

### 12.4 As built: Team lead = Mentor + Coach, seat login IDs, My team with pictures, Targets, Messages (15 Nov, late)

- **Team lead** covers the chart's Mentor (head) and Coach (district lead): same work, reach =
  their part of the tree. "Manager" is no longer offered (it reads as Team lead).
- **Login IDs belong to seats** (migration 0027): `hos1`, `rx1`, `tl1`, `fin1`, `ceo`…, typed with
  or without `@2mginc.com`; the seat's current holder signs in with it. A person's email is optional.
- **Desktop sidebar hides and shows** from the menu button; the choice is kept per browser.
- **My team** for any days picked (Today, This week, This month, Last month, Last 30 days, This
  year, or two dates): six figures with icons (sold with a ring against the target, collected,
  placed, delivered, new customers, owed), sales day by day, orders right now as a donut, the team
  as a chart (lead → seats → teams under, each box clickable), a card per team and per person (the
  customer cards' look: ring, sold / orders / collected, a sparkline, where orders stand), who sold
  most against target, Needs you, medicines sold, customers by kind, time at each step. Monthly
  targets are shared out over the days picked.
- **Targets** as cards: the team's target and sold with the pace, sold against target per person,
  each team's people with the target typed in place, "same as last month" per person and for all
  the empty ones (`POST /api/targets/copy`), and what is left a day.
- **Messages** (migration 0028): one person to another, to a team (everyone under it), to a few
  people, and announcements (one way) to a team (its lead) or to everyone (the CEO, the Admin), with
  who has seen them. Announcements and team messages ring the bell; Messages has its own count in
  every sidebar.
- The 8 channels in plain words, BID step by step, and the plan for the SaaS apps page:
  [architecture/new-crm-channels-and-apps.md](architecture/new-crm-channels-and-apps.md).

### 12.5 As built: who does what, areas, asks for people, the CEO looks anywhere (15 Nov, late)

- **Team lead vs Management:** a team lead never approves, sends back, holds or takes back an
  order (only Management does). The team lead's list is "Stuck in your team (you chase, the desk
  decides)" and each line says whose step it is ("Management sent it back to Ryan: …"). A team
  lead places orders for any MedRep of theirs (and an empty seat's customers), and works the
  team's orders as their MedRep would (change log 95).
- **Areas** (Teams & people → Areas): every channel's areas with their cities, the seat holding
  each (or vacant / none) and their customers; the CEO and the Admin add and change them. Customers
  of an area's cities who have no area yet join it.
- **Asks for people** (migration 0029): a team lead asks from My team → "Ask for a new person"
  (their team, MedRep or team lead, a free area or a new one with its cities, a name and phone or
  just an empty seat, why). The CEO and the Admin see "Asks for people" (and the bell): Approve
  makes the area, the seat and, with a name, the login (shown once); Decline needs a reason. The
  team lead hears either way.
- **The CEO's Company view** (`/my-team` in their sidebar): the whole company's figures, charts,
  medicines, customers, who sold most; then its teams as cards and as a boxes-only chart, each
  opening that team (Company › Hospital Division › NCR 1 › a person › their orders and
  customers), with the dates kept. A head drills into the teams under them the same way.
- **See as** (migration 0029): the CEO or the Admin opens anyone's screens exactly as they see them
  (from their page on My team, or the seat's menu in Teams & people), with an amber bar "You are
  looking as Ryan … Back to Naresh". Nothing can be changed while looking (the API refuses every
  write), the session ends after two hours, and the session row keeps who looked.

## 12.6 Sidebar folders, Messages boxes, regions and areas, desk work (15 Nov, late)

- **No sidebar swaps.** A link with pages under it is a folder that opens in place and goes nowhere
  by itself (change log 171; a link to another app carries ↗) (Orders,
  Company, Finance, Dispatch, Inventory, Customers, Reports for the CEO; My orders / Team orders
  by stage for MedReps and leads; My team with its teams). Under Company the divisions are listed,
  and the open division's teams under it (`GET /api/org/menu`). Speed is its own link.
- **One Back button** in the top bar on every page (the page before, else Home); teams keep a
  small "up one level" arrow in their breadcrumb. No other back buttons.
- **No bell.** Messages has three boxes: Needs you (what waits on the person: sent back, to pack,
  to finance, requests, holds, announcements), Updates (the news of what moved) and Chats; the
  sidebar counts each.
- **Regions and areas by request.** A team lead asks (My team → Ask for: Person · Region · Area):
  a region is a new team under theirs, optionally led by one of their people (who keeps their own
  seat); an area is its cities, optionally given to a seat of theirs with no area. The CEO/Admin
  approves under Teams & people → Requests (counted in the sidebar); then it is made and the team
  gets an announcement on Messages ("New region: Visayas, under Hospital Division. Daniel leads
  it."). Hospitals are added by MedReps (they bring them) and checked by Management (Not checked
  yet); no CEO approval.
- **Desk work, not sales, for desks.** A team with no sellers, target or sale (Supply Chain, Ops &
  Finance; Management) shows each person's orders moved on, average time against the step's
  limit and late ones (from Speed), instead of Sold / Collected.
- **Speed:** a step card opens that step's people (who takes how long, average, late); the list of
  slowest orders is gone.
- **CEO Home** takes any days (Today, This week, from–to; targets shared out by days) and shows
  money at a glance: To come in (customers owe, past due, COD with couriers, collected) and To go
  out (refunds owed, supplier orders not received). Supplier bills aren't kept yet.
- **Rule fixes:** COD money is recorded only after delivery; changing payment terms at Finance
  moves the order to that terms' Finance step; credit counts its days from delivery (owed still
  counts it); a MedRep / lead / Online reads the invoice of an order they may read; a lead's order
  in a MedRep's name takes that MedRep's division and area; the CEO doesn't see New order; a lead
  fixes only his own sent-back orders; team threads take in newcomers.
- **Look:** cards like Speed's (ring, bar, small stat tiles), donuts and ranked bars wherever data
  is shown: the owner's direction for the whole product.

## 12.7 Next: HR, the field (SEFMED), the SaaS look (plan, 15 Nov night)

Aryan's order: attendance and a working-hours clock first, then the SaaS look, then SEFMED's work,
then the whole HR portal. What the HR portal and SEFMED do, what we have and where each goes:
[reviews/HR-PORTAL-AND-SEFMED-2026-11-15.md](reviews/HR-PORTAL-AND-SEFMED-2026-11-15.md).

- **HR app** (teal): everyone's *My day* in the top bar and *My attendance*; an HR desk (new role)
  with Who's working, each person's DTR, leave, forms (OB, WFH, overtime), holidays and hours,
  payroll and employees; team leads see and approve their team's; the CEO sees it in the apps and
  *At work today* on the Home. Hours and holidays are HR's setup, not the Admin panel's.
- **Field app** (SEFMED's daily use, not a copy of SEFMED): the MedRep's day with its start (=
  attendance), visits with the call report, the month plan the lead approves, doctors to see by
  class; masters stay in Customers.
- **The system, drafted for Aryan (15 Nov night):** one person = login + employee record + seat;
  HR is an app inside the CRM (everyone's "Me", the team lead's team, an HR desk, the CEO's view),
  not a second website; **joining**: HR adds the joiner into a vacant seat and types the login
  email and password it made for them (Aryan, 15 Nov: no invite link, no email from the system — change log 172 asks to change this: sign-up and an acceptance email, waiting for Aryan's approval;
  HR hands them over); leaving keeps the record. The SaaS look waits until HR and the field are done.
  [architecture/hr-and-field-system.md](architecture/hr-and-field-system.md).

### 12.8 As built: working hours, attendance, and desks timed in working hours (15 Nov, step 1)

- **Hours** (`work_schedule`, migrations 0034–0035): the company's as HR keeps them, Monday to
  Saturday 7:00–16:00, an hour's lunch, no grace; a person may have another (a shift). **Holidays**
  (`holiday`, 0036): the 2026 national ones from Proclamation 1006.
- **Attendance** (`attendance`, one row a person a day): the day starts with the first thing a
  person does in working hours (or *Start my day*, any day), ends with *End my day*, else at the
  last thing they did. Late and undertime in 15-minute blocks rounded up, after hours rounded
  down, lunch off a day over five hours (`src/hr/work-time.ts`, shared with the web). HR (the
  Admin as backup; 12.10) puts a day right with a note; a team lead sees their team; anyone their own.
  Screens: the top bar's *My day*, Who's working (`/hr/attendance`, a day's people, counts that
  filter, their month so far), a person's month (`/hr/attendance/:id`), *At work today* on the CEO
  Home. Demo databases get two weeks of attendance.
- **Desks timed in working hours** (Aryan: people stop at four or five; an order left overnight
  isn't late): Management 4 working hours, Finance, Dispatch and a sent-back fix one working day,
  the road three days on the clock (`orders/late.ts`, `orders/clock.ts`, the database's
  `work_minutes()`); Speed, the team pages, Stuck (two working days), the CEO's counts and every
  desk card use it.

### 12.9 As built: HR's people and joining (15 Nov, step 2)

- **The HR role and desk** (migration 0037): HR's Home is **People** (`/`, also `/hr/people`):
  everyone with their job, company (2MG Inc. or Getmeds Philippines, one roster), first day, the
  login they sign in with, and what is missing on their record; tabs Working · Joining · Details
  missing · Left. Sidebar: People, Joining, Who's working. The CEO sees the same under Apps › HR.
  Demo: Helen, HR officer, in the HR department.
- **The employee record** (`employee`, one per person, kept when they leave): employee ID
  (unique per company), classification, position, department, hire and regular dates, mobile,
  personal email, birthday, address, emergency contact, monthly salary and allowance, bank, SSS,
  PhilHealth, Pag-IBIG, TIN. HR, the CEO and the Admin edit it (`Edit record`); pay, bank and IDs
  are seen only by them and the person; a person opens their own record.
- **New joiner**: name, mobile, a vacant seat (grouped by team), first day (up to three months
  ahead: the seat is kept for them, nobody else can be put in it), company, classification,
  employee ID, position, pay, and the **login email and password HR made** ("Make one" offers a
  readable password). Then HR sees both once more with Copy, and hands them over. The person signs
  in straight into their seat's desk; no forced change. The login email can't be someone else's or
  another seat's login ID.
- **Change login** (HR): a new login email or a new password typed by HR; a new password signs
  them out everywhere. **Last signed in** (`person.last_sign_in_at`, 0038) shows whether the
  handed-over login has been used.
- **Mark as left** (HR): last day and why; the login stops, the seat falls vacant, the record and
  the seats held stay. Never deleted.

### 12.10 Who does what: HR works, the CEO reads (15 Nov, Aryan)

Aryan: the HR work had gone into the CEO's screens; the CEO needs the full report (who worked how
long, who less, who took leave), and HR needs its own work.

| Who | What they do | Screens |
|---|---|---|
| **HR** (desk) | Adds joiners and their logins, keeps records, puts a day's times right (with a note), **records leave** (VL, SL, without pay, other; a half day), marks people as left | People (Home), Joining, Who's working, a person's month (Record leave, put a day right), Attendance report |
| **CEO** | Reads only: no button changes a person or a day | Home's *At work today* (now with *On leave*), Apps › HR › **Attendance report** and People (no New joiner, no edits), Apps › Field › **Visits report** |
| **Team lead** | Sees the team | Team attendance (with its Report), Team visits |
| **Admin** | Setup; HR's backup when there is no HR person | Admin panel |

- **Leave** (`person_leave`, 0039): recorded by HR from the person's form or message, approved as
  recorded; overlapping leave refused; only working days count. A day on leave is never absent; a
  half day isn't counted late or short. Cancelling keeps the row. (People filing their own leave
  and the team lead approving it come with HR's leave step.)
- **Attendance report** (`/hr/report`, any days, This month by default): came in against the
  working days (leave left out), hours worked against what the days ask for, late, absent and
  leave by kind; per person ordered by *Fewest hours* (against their own days, so leave doesn't
  rank someone short), *Most late*, *Most absent*, *Most leave*. A person opens their month.
- Days before someone joined (their hire date, from their first seat) are never absences.

### 12.11 Field app, step 1: visits (15 Nov)

SEFMED's daily use, inside the MedRep's desk (not a copy of SEFMED): `visit` (0039), owned by the
person and their seat.

- **MedRep** (*Visits*, `/visits`): a day's visits (To visit · Done · Skipped). *Plan a visit* to a
  doctor, hospital or drugstore they look after (today to two months ahead; one open visit a
  customer a day), with a call objective. On the day: **Check in** (time and the phone's place;
  none shared is allowed and said), then **Report the call**: medicines detailed with how the
  doctor took each (will prescribe, already prescribes, wants more information, not interested),
  notes, the next visit (planned by itself). No empty call. **Skip** with a reason (doctor not
  available, busy, clinic closed, out of town, moved, other with a word); **Move** one not started.
- **Team lead** (*Team visits*) and the **CEO** (Apps › Field › *Visits report*): any days; done,
  skipped, still planned, customers covered, field days and calls a day per person; *Most* /
  *Fewest visits*, *Most skipped*; a person opens their day to look. Management sees everyone too.
- Next (field step 2): the month's visit plan the lead approves, doctors to see by class (A–D),
  the clinic's pin and the place check at check-in, the SEFMED import of doctors and hospitals.

### 12.12 Field step 2: the month plan, classes, the clinic pin, field expenses (15 Nov)

Aryan: the **team lead runs the team's field** (as in SEFMED) and the **CEO reads all of it**;
expenses (petrol and the rest) go with the visits, each with the photo of its bill.

- **Class** (`customer.visit_class`, 0040): A 4 visits a month, B 2, C 1, D 1, none yet once. Set by
  the team lead (for the customers their team looks after), Management or the Admin.
- **Visit plan** (`visit_plan`, *Visits › Visit plan*): *Make my plan* gives every customer the
  visits its class asks for, less those planned or done, over the working days left (leave and
  holidays off), each on the least busy day near its share of the month, never twice a day;
  nothing planned moves. *Send to my team lead*; the lead approves or sends it back with a word
  (then the MedRep changes and sends again). The plan never stops the day's work. The page shows
  each customer's class, a month's need, planned, done and last visit, and visits by day.
- **Clinic pin** (`customer.pin`): the MedRep pins a clinic from a check-in there when it has none;
  only the team lead (Management, the Admin) moves a pin. Each check-in is compared with it
  (`visit.distance_m`): over 300 m is *Away from the clinic (1.1 km)*, said, never refused.
- **Field expenses** (`field_expense`, *Visits › My expenses*): petrol (with km), fare, parking,
  toll, food, lodging, other (with a word); a day up to 31 back, optionally for a visit that day;
  **the bill's or payment proof's photo is required** (made smaller before it goes; a fare may
  have none). The team lead approves each line or sends it back with a word (*Team visits ›
  Expenses to approve*); a sent-back line is put right and waits again; an approved one is fixed.
  The bill opens for the person, their team lead and those who read everyone's.
- **What the CEO reads** (*Apps › Field › Visits report*, also the team lead's for the team):
  per person done, skipped, planned, covered, field days, calls a day, **customers seen as their
  class asks this month**, **check-ins away from the clinic**, **this month's plan** (no plan, not
  sent, with the team lead, approved, sent back) and **spent** (approved, plus what waits), with
  spent a visit. A person's plan and expenses open from their row.

### 12.13 HR step 3: people ask for their own leave (15 Nov)

- **My leave** (`/me/leave`, every desk's sidebar except the CEO's and the Admin's): vacation and
  sick leave left this year as rings, leave without pay taken, every request with where it stands
  and who decided it. **Ask for leave**: kind, from–to or half a day, reason, an optional paper
  (a medical certificate, photo made smaller). Days from a month back to six months ahead, one
  year at a time; rest days and holidays don't count; overlapping leave is refused.
- **Days a year** by classification: regular 10 VL + 10 SL; probationary, part-time and interns
  none (they ask for leave without pay). Asking past what is left says what is left.
- **Who decides**: whom the person reports to; HR when that is the CEO, the Admin or nobody. HR
  may decide any (backup); the CEO never (reads). Refusing needs a word. The approver is told
  under Messages › *Needs you*; the person under *Updates*. Approved leave counts in attendance
  and the CEO's attendance report; refused or cancelled never does.
- **Cancel**: the person cancels a request, or approved leave not started yet; HR any.
- **Leave** list (`/hr/leave`): *Waiting for you* (a badge on the team lead's *Team leave* and
  HR's *Leave*), Asked, Approved, Not approved, Cancelled; any month or every month; a person
  opens their month. The CEO reads it under Apps › HR › Leave. Migration 0041.
- Not yet: accrual by month, carrying days into next year, HR changing someone's days a year,
  forms (OB, WFH, overtime).

### 12.14 Field: the calendar and where the team is (15 Nov)

- **Calendar** (`/visits/calendar`; MedRep *Visits › Calendar*, team lead *Team visits › Team
  calendar*, CEO *Apps › Field › Calendar*): a month grid. A person's month shows on each day whom
  they visit (green done, blue planned, grey skipped) and their leave; the whole team's (a team
  lead's team, everyone for the CEO, Management and the Admin) shows counts a day and how many are
  out on leave; *Whole team* or one person; a day opens its visits by person.
- **Where the team is** (`/field/live`; team lead, CEO): each field person's last place (*Open on
  the map*, how long ago, how accurate), the visit they are at, working or not. The phone sends
  its place every five minutes (sooner after moving 150 m) only while the person's day is started
  and the app is open; nothing before *Start my day* or after *End my day*; a place older than
  half an hour isn't shown as where they are. Only the latest place is kept (`live_location`,
  0042), no trail. A browser can't share a closed page's place: a phone app would be needed for
  that.

### 12.15 HR step 4: forms (official business, work from home, overtime) (15 Nov)

- **File a form** on *Leave & forms* (`/me/leave`): official business (a day, from–to, where,
  what for), work from home (a day, what for), overtime (a day, from–to, what for). A month back
  to two months ahead; one form of a kind a day. Decided like leave: whom the person reports to
  (HR when that is the CEO), HR may decide any, refusing needs a word, the CEO reads; the
  approver is told under *Needs you*, the person under *Updates* (`hr_form`, 0043).
- **What an approved form does**: an official business or work-from-home day is never absent and
  isn't late or short; it counts its hours as worked (official business its hours, work from
  home a full day) when more than the day's own. Overtime counts as **approved overtime** (apart
  from unapproved time after hours). The DTR shows *Official business*, *Work from home*,
  *Overtime 2h*; the attendance report has an Overtime column.
- **Leave & forms** list (`/hr/leave`, a Leave | Forms switch): waiting for you, asked, approved,
  not approved, cancelled. The sidebar badge counts both. The person cancels before the day; HR any.

### 12.16 HR step 5: payroll and payslips (15 Nov)

Computed in the CRM, **one payroll a month, the 1st to the month's last day** (Aryan, 15 Nov: not
the HR portal's two cut-offs; keep it small). Rates as 2MG's register uses them
(`src/hr/pay-rules.ts`):

- **The month** is paid on its last day (a Saturday, Sunday or holiday moves it to the working day
  before).
- **Pay**: the monthly salary and allowance; a day = monthly × 12 ÷ 313, an hour = a day ÷ 8.
  Absent, leave without pay, late and undertime (15-minute blocks) come off at those rates; days
  before joining or after leaving too. Approved overtime is paid (125% working day, 130% rest day,
  169% special day, 260% regular holiday) and a holiday worked adds 100% (regular) or 30% (special)
  of the day.
- **The law's shares** are dated rows HR reads at *Payroll → Rates* (`pay_rule`, 0044): SSS 2025 on
  what was earned in the month, PhilHealth 5% of the salary (₱10,000–₱100,000) half each, Pag-IBIG
  ₱200, BIR's monthly withholding table. A person not covered by a scheme, or not taxed, is ticked
  on their record. Deductions never take more than was earned; what can't be taken is said.
- **HR works it** (*Payroll*, `/hr/payroll`): each month is a draft from the DTR as it stands; HR
  adds its own lines (cash advance, loan, bonus) and, once the month has ended, **releases** it: the
  payslips freeze (`pay_run`, `payslip`) and each person is told under *Updates*. *Sheet* downloads
  the register.
- **The CEO reads** the same pages; **everyone else** has *My payslips* (`/me/payslips`).
- Parked (Aryan, 15 Nov: "payment baad mein"): 13th month, final pay, bank file, remittances.

### 12.17 Management's page, less clutter (15 Nov, night)

Aryan reviewed Management's page and asked for less clutter and the main checks on top:

- **Sidebars fold** what isn't daily: every desk has *Me* (leave and forms, payslips) and
  *Messages*; Management: Home, All orders, *Stopped orders* (sent back, on hold, stuck over two
  days), Customers to check, and under Look up *Customers* (hospitals, doctors, patients) and
  Speed; Finance: Orders to check, All orders, *Money* (owed, invoices, payments, refunds);
  Dispatch: Home, All orders, On the road, On hold; the team lead's *Team attendance*. A folder
  shows the sum of what waits inside.
- **Checks on every card** (and a Checks column in the table, only what needs a look): price
  against the buyer's list, stock, the buyer's paper, the customer (new, licence, owing), as words
  with a dot (green fine, yellow to look at, grey for information), no boxes.
- **The PO** is the customer's own purchase order (a hospital's paper asking us for the
  medicines). Nobody here makes it: the MedRep attaches a photo when the hospital gave one. It is
  optional (as in the hub), so a missing one is grey information, not a problem.
- **Management's step** shows the buyer's licence (LTO number and expiry, a doctor's PRC) and
  TIN, what is missing with a link to fill it, and the order's papers (PO, payment proof,
  prescription, GL) with Add photo.
- **Ships from** lists every warehouse with "Can fill every line" or what it is short of, as the
  hub's approve-and-check-stock did; the default is picked unless only another can fill it.
- **A medicine opens as a popup** from the order: each buyer's price, stock per warehouse,
  batches with expiry, what is coming in.
- **Change the order** (Management, before approving: same form, a reason, the MedRep told);
  **Wait for stock** (only when short; the holder and the MedRep are told once it comes in);
  **I'll handle it** on a card (everyone sees every order, one person takes it, Take over / Let
  go).
- Payment terms and Sub-division are plain dropdowns; the term says what it means (paid first,
  cash on delivery, credit for N days). Every popup closes on a tap outside.
- Walked as Sarla and Ryan: send back → fixed and sent again, hold → resume, reject → resume,
  approve (ships from Main, Finance invoices).

### 12.18 History from Zoho: customers, past orders and the price given before (16 Nov)

Aryan: Management approving a MedRep's order must see what this customer was given before
(today they open Zoho → Sales orders → search the hospital). Bring Zoho's customers, hospitals
and old sales with their prices now; **the medicine list is not Zoho's 3,588 items and comes
later**.

- **What Zoho holds** (org 714292728, seen 16 Nov, read only): 3,588 items, 50,000+ customers,
  67,361 sales orders from SO-00575 (15 Mar 2021) to SO-70094 (44,256 closed, 18,033 confirmed,
  5,042 void, 30 draft). Zoho says only "business" or "individual" for a customer. A
  buy-one-get-one is two lines of the same item, one paid and one at ₱0. Most orders are typed
  with tax in; Zoho's line total is before tax.
- **Tables** (migration 0054): `past_order` and `past_order_item` hold Zoho's orders as history
  only (no stock move, invoice, points, message or to-do; they are not `sales_order`, so no
  list, KPI, target or check counts them). A line keeps the medicine's **name and Zoho's SKU as
  text** and what one piece cost the customer in centavos, VAT in, after discounts (`free` when
  ₱0). It joins a medicine here **through the SKU**, so the history lights up on a medicine the
  day it is listed with Zoho's SKU; nothing has to be imported again. `zoho_contact` maps every
  Zoho contact to its customer here (`customer.zoho_id` for the one that made it).
- **One buyer, one customer**: a hospital, doctor or business is one customer per name and city
  (the existing rule), and the same name with the same phone number is one customer; a second
  Zoho contact of the same buyer joins the first and its orders land on the same page. The
  same number under another name stays its own customer.
- **Kind** (`kindOf`): an individual is a patient, or a doctor when Zoho's "Is Doctor" is ticked,
  the name starts with Dr./Dra., or their orders were "Doctor order"; a business is government
  when it bought by bidding, else by its name (hospital / medical center / clinic → hospital;
  pharmacy / drug / botica → drugstore; DSWD, PCSO, city of… → government), else what its orders
  say, else distributor. **Terms** (`termsOf`): "Net 30" → 30 days, COD / due on receipt → cash
  on delivery, anything else → advance. Imported customers are `review = ok`, added by the Admin,
  **in no area** (Zoho does not say whose customer it is; a city alone put a hospital under
  the wrong channel when tried), and carry their licence number and expiry and TIN.
- **Import** (`src/zoho/import.ts`): `POST /api/admin/import/zoho-customers` and
  `/zoho-orders`, Admin only, in batches, dry run unless `apply`; every row keeps Zoho's id, so
  sending again adds only what is missing. Drafts are left behind; void orders come as
  cancelled and are left out of the prices. An order whose customer is not here yet is counted
  (`noCustomer`) and skipped: customers first.
- **Where it shows** (`customers/prices.ts`, web `customers/prices.tsx`): this CRM's orders and
  Zoho's are read as one history.
  - Under **each line of an order**: "Last time ₱66.80 · 36 pcs + 36 free · 12 Oct 2026 ·
    SO-67227 · 4 more ▾"; it opens that medicine's every order for this customer (date, order,
    pieces, free, price). **Amber when the price now is below the last one**, with how much
    lower. (`GET /api/orders/:id/prices`: whoever may open the order.)
  - On **Management's Medicines & price step**, a box about the customer: orders before, the last
    one, buying since, the medicines they take most with the last price.
  - On the **customer's page**: Prices given (every medicine, opening its history) and Orders
    before this CRM (Zoho). (`GET /api/customers/:id/prices`: whoever may see the customer.)
- **Getting the data out of Zoho**: the in-app browser does not let a web page hand data to this
  computer, and one call per order would be 62,000 calls on Aryan's sign-in. Zoho's own
  **Settings → Data Backup → Backup Your Data** exports everything as CSV (customers, and sales
  orders one row per line) and emails a download link. Next: Aryan makes the backup and puts
  the zip on this computer; `scripts/import-zoho.ts` (to write once the files' columns are
  seen) reads it, tries it on a local copy, then sends it to the live CRM.
- The demo has a little invented history (`zoho/seed.ts`) for San Juan de Dios, Olivarez and one
  patient. 10 new tests (`zoho/import.test.ts`).

## 15. Build plan: the whole company in the CRM (16 Nov 2026)

The company map (docs/company-map.html) is the target: every seat of the 2026 chart, its screen, its
scorecard, its reports and rhythm. Of its 27 needs, 5 are built, 6 partly, 16 to build. Nothing built
so far is thrown away: the order line, inventory, customers, finance, dispatch, HR and the field app are
what every role stands on. Aryan, 16 Nov: the doctor rebates and Patient Care Groups are cleared with
the lawyer; build them as the playbooks write them.

Each phase ends with tests, the data checks and the 130-person test green, the change log updated, and
a short note for the next session. A phase starts by reading this section, the map and the change log.

| Phase | What | Sessions | Needs from Aryan / heads |
|---|---|---|---|
| 0 | Live: push, import Zoho and the medicine list into the live database | 1 | Supabase address in .env.live |
| 1 | Seats from the chart; Zoho salespeople tied to seats, customers under them; monthly targets per seat (peso and count) | 2–3 | Which RX names are which seat; who takes leavers' customers |
| 2 | Scorecard engine: one engine, a recipe per role (Hospital, Rx, B2C, MD Telesales, DSC, Mentor, Training); computed daily, locked on the 1st, disputes, 12-month average → increment band, PIP flags. Fix NZSD to invoice days without holidays | 3–4 | Weights where playbooks disagree; telesales KPIs; CTAR/TTAR |
| 3 | The coaches' rhythm: morning pulse, 7 PM huddle, Monday sync, Saturday report, 15th rescue, self-assessment, joint-call form, coaching notices and PIP | 2–3 | — |
| 4 | B2B: NBD pipeline with licence papers, hand-over at the 3rd order or day 90, CRR account health (late 1.5×, at risk 2.5× or 90 days, lost 180) | 2 | NBD / CRR targets |
| 5 | Rx field: 80 doctors in tiers, Red / Yellow / Green route, call log with brands, Patient Care Groups with the 15-minute clock, prescriber attribution, formulary tracker, doctor rebates | 3–4 | Focus and reminder brands |
| 6 | Desks and prices: B2C refill list and reply timer, PAP report, tender desk, CLIDP and Modern Trade accounts, special prices (tiers, CLIDP, CSP, bundles), cold-chain charge, pharmacist check, samples and home stock, Zoho's owed money in the order checks | 3–4 | Cold-chain charge; who approves deals |
| 7 | Training calendar and exams, regulatory and in-licensing registers, reports (SEFMED's), incentives | 2–3 | Incentive policy IP-2026-001 |
| 8 | Switch: last Zoho import, SEFMED off, people moved channel by channel | 1–2 | Dates |

About 19–26 sessions. Phases 1 and 2 first: every screen and report after them counts per seat and
per scorecard.

## 16. Each person's screen, one channel at a time (16 Nov 2026)

Aryan, 16 Nov: "pick one channel, build every seat's screen in it, write it here as done, then the
next; don't build for everyone at once." A page made for everyone ends up wrong for someone (it
opened under the Management desk, with Management's menu and "Management" on top).

**How each seat is built and checked** (all of these, for every seat, before it is ticked):
1. Who signs in to it (role, channel, the demo person who checks it).
2. The top bar: the desk's name is the seat's work ("Hospital CHC", "District Sales Coach"), not a role code.
3. The left menu: only that seat's work, in the order of its day; words of that channel
   ("My hospitals", "Hospitals to call"); nothing that leads to a screen not built.
4. Home, top to bottom: the blocks of the company map's screen for the seat, each with its data
   (whose: my area / my team / my division, said on the page) and its buttons.
5. What it sends up, and where that lands on the head's screen.
6. What it must never see; a page that isn't theirs refuses clearly ("Not part of your desk").
7. Tests for who sees what; a look in the browser with the seat's demo person.

**Order of channels** (the biggest and the one with the most data first):
1. Hospital Division: Hospital CHC → District Sales Coach → Business Mentor.
2. Prescription (Rx): Rx CHC → MD Telesales (Oncology) → DSC → Mentor.
3. Online B2C: B2C CHC → coach.
4. B2B: NBD, CRR, B2B telesales → coach.
5. PAP; Government bidding; CLIDP; Modern Trade.
6. The office: Management, Finance, Dispatch / Pharmacy, Inventory, HR, Training.
7. The Founder (CEO) and the Admin last: their screens are the roll-up of all the above.

### 16.0 Audit of 16.1–16.4 against the chart (17 Nov 2026)

Aryan caught the Hospital Division's Government Account box being pulled into Sales and Marketing's
bidding. Every rule that picks a seat's desk, Home, card or list was then read against the chart's
boxes (cropped one business at a time). What was wrong, and what was done:

| What was wrong | Why | Fixed |
|---|---|---|
| The Hospital Division's MD Telesales Anesthesia got the Prescription Business's telesales desk (care groups, patients' refills, "MD Telesales") | Seats were told apart by channel (TS) only, not by the box they sit in | Each person now carries their business box (seat_business_channel, migration 0062, read in the one sign-in query); anesthesia telesales get their own desk "MD Telesales – Anesthesia" (pulse, go here first, customers to call, orders, collections, score), the Hospital CHC card, no care groups; oncology telesales keep theirs |
| The Hospital Mentor's and coaches' District now counted every MedRep seat under them on the Hospital CHC card (it would have counted the PAP officer and the government bidding coachee) | No filter by box | District now: the Hospital Division's sellers to hospitals only (its CHCs and its anesthesia telesales) |
| The Government Account's bidding coachee would get the 7 PM huddle and the Hospital CHC card, and the desk said "Hospital CHC" | Same: by channel (HOSP) | No huddle, no card until the bidding card, desk named "Government Account"; the tender desk comes with 16.5, then back in 16.1 |
| The 7 PM team huddle listed every MedRep under a Hospital lead | No filter | The Hospital Division's CHCs only |
| Care groups' heads: any TS or RX lead | By channel | The Prescription Business's leads only |
| The chart code had MD Telesales Oncology beside the Onco-Hema Division | Read too fast | Inside Onco-Hema, as the chart draws it (the Onco-Hema seats were checked one by one: 1, 2, 1, 2, 2, 1, and Blood & Bone 2) |

Checked and right: Hospital CHC / DSC / Mentor desks (HOSP seats), Rx CHC and Country Mentor (RX),
B2C CHC (online), NBD and CRR (by the chart's titles), B2B coach and Sales & Marketing Mentor (B2B
leads), every refusal for a seat that isn't theirs.

Not built yet, and said so (no screen pretends to be theirs): the Sales Admins (Kate Cagoyong under
the Country Mentor, Sheila Mae Bazar in MD Telesales, Aljean Carno in Bidding: no seat in the CRM's
chart yet; their order work is the order line's Management step); the Patient Assistance Program
department of the Hospital Division (its officer uses the existing PAP desk); CLIDP, Government
Bidding (16.5), Modern Trade, the office departments, the Founder. The demo company still differs
from the chart (PAP as its own business with a head, an "Online" business, "Doctor dispensing /
referral" lines); the screens are checked on demo people placed as the chart places them.

### 16.1 Hospital Division (done 16 Nov; Tenders, the weekly report, Monday sync and route approval come with their phases)

Still to add in 16.1 (after the bidding line is done): the Government Account box on the chart
(Reynan Cuenca, Government Bidding Coachee for government hospitals) and the Hospital CHC's "Tenders
open" block (a government posting quoted within 24 hours), on the tender record 16.5 builds.

Checked up the line: a CHC sees only their hospitals (not another area's, no team views, no costs);
their huddle, score and money reach their coach and the head; a covering coach shows as "(covering)";
the CEO and the Admin reach the same views from Reports (Scorecards, Customers to call, Collections,
Evening huddles). The Founder's own Home is built last, from every channel.

| Seat | Menu | Home | Sends up | State |
|---|---|---|---|---|
| Hospital CHC (MedRep, HOSP) | Home, My hospitals, New order, My orders, Collections, Hospitals to call, Visits, Huddle, My score (Tenders and the weekly report when built) | Today's pulse (sales vs target, DSO, hospitals not reordered, invoice yesterday: green/amber/red); go here first (money first: overdue, due to reorder); to collect (60/75/90 days); tonight's huddle; my scorecard | 7 PM huddle → DSC; orders → Management | Done 16 Nov: desk "Hospital CHC", its menu; Home with the pulse, go here first (Call / Collect / New order), huddle card, KPIs; Collections (60/75/90 days from the oldest unpaid invoice); Hospitals to call; Tonight's huddle (prefilled, blocker required with no invoice, named coach); My hospitals opens on hospitals. Checked in the browser as Ryan. Tenders and the weekly report: later phases |
| District Sales Coach (team lead, HOSP) | Home, My team, Huddle, Hospitals to call, Collections, Approvals, Visits, Scorecards, Targets | District now (each CHC worst first); needs you today (3 evenings without an invoice, DSO over 90, approvals); tonight's huddle (who declared, who is red, blockers); 15th rescue (IST below 40%, DSO over 75, lapsed over 20%, NZSD under 80%) | District roll-up, rescue list → Mentor | Done 16 Nov: desk "District Sales Coach", its menu (Home, My team, Team huddle, Hospitals to call, Collections, Team orders, Team visits, Targets, Team attendance, Hospitals & doctors, My score); Home: the team's totals, Needs you today (one line per CHC: three days without an invoice, DSO over 90, huddle not declared after 7 PM), District now (sales vs target on pace, DSO, lapsed, zero-sales days, tonight; worst first), the huddle in one line with blockers, the 15th rescue, stopped orders. Checked in the browser as Daniel. Monday sync and route approval: later |
| Business Mentor (head, HOSP) | Home, Teams, People, Targets, Scorecards, Collections, Disputes | Division vs target by team, pace; each DSC's district; people at risk (below 60, improvement plan); money owed by age; disputes | Division review → Founder | Done 16 Nov: desk "Business Mentor", its menu (Home, Teams, Scorecards, Targets, Collections, Hospitals to call, Division orders, Visits, Attendance, Hospitals & doctors); Home: the division's totals, Division vs target team by team (coach, sales, on pace, DSO, lapsed, zero-sales days, in rescue; worst pace first), People at risk, Money owed by age with the biggest owers, Score questions, stopped orders. Checked in the browser as Vanessa |

### 16.2 Prescription (Rx) (done 16 Nov)

How the channel works (Rx Team & Training Playbook and the 2026 chart): the Country Mentor heads
the Prescription business. (Zoomed again on 16 Nov: on the chart MD Telesales Oncology sits inside
the Onco-Hema Division, beside Uro & Onco Care and Blood & Bone Care; the Sales Admin, Kate
Cagoyong, reports straight to the Country Mentor.) The Rx CHCs (field) build the doctors and carry no sales target; they
report straight to the Mentor (the chart has no field coach). MD Telesales Oncology, under their
Sales Coach, hold the sales target, answer every Patient Care Group within 15 minutes of the CHC's
enrolment and turn it into orders. The Patient Care Group is the bridge between the two.

| Seat | Menu | Home | Sends up | State |
|---|---|---|---|---|
| Rx CHC (MedRep, RX) | Home, My doctors, Calls (today's calls, route plan, calendar, expenses), My orders, My score; "Log a call" on top (telesales take the orders) | My doctors at a glance (each tier's doctors and visits done of due; PAP approved and waiting), today's route (eight calls: refill due, missing this month, Tier 1 behind), my scorecard (NBD, CRR, PAP, HIT, coverage gate). No sales target (telesales hold them) | Calls → DSC (visits report) | Done 16 Nov, checked as Joy. Patient Care Groups, brands per call and the formulary tracker: Phase 5 |
| MD Telesales (Oncology, TS) | Home, Care groups, Refills due, My orders, My patients, My score; New order on top | Pulse (sales vs target on pace, refills due, groups waiting, invoice on the last working day); new groups waiting with the 15-minute clock and "Contacted"; refills due (today and the next two days) with what they took last, Call and New order; orders; scorecard (the B2C card for now) | Orders and sales → Sales Coach; first contacts → the groups' 15-minute record | Done 16 Nov, checked as Kim |
| Sales Coach, MD Telesales (team lead, TS) | Home, My team, Care groups, Refills due, Team orders, Targets, Collections, Team attendance, Patients & doctors, My score | Team's totals; care groups at a glance (waiting now, 15 minutes kept this month, enrolled, quiet 14+ days); groups waiting; each telesales against their target | → Country Mentor | Done 16 Nov, checked as Lara |
| Country Mentor (head, RX) | Home, Field team, Whole business, Care groups, Scorecards, Targets, Collections, Business orders, Field visits, Attendance, Doctors & patients | Business totals; field team (each Rx CHC: doctors listed, coverage against the 80% gate, visits, new doctors, PAP letters, groups enrolled and quiet; lowest coverage first); care groups; people at risk; money owed; score questions; each seller against their target | → Founder (Reports: Care groups, Rx field team) | Done 16 Nov, checked as Rosa |

### 16.3 Online B2C (B2C Sales Coaching) (done 16 Nov)

Read again from the chart (zoomed, 16 Nov): the B2C Sales Coaching Department hangs under MD
Telesales Oncology, which sits inside the Onco-Hema Division of the Prescription Business. So the
line is: B2C CHC (Mary Jane Viñas, Rachelle Upao) → Sales Coach, MD Telesales (Honey Cordero) →
PX Country Mentor (Javed Shaikh) → Founder. (Also on the chart: Sales Admin Kate Cagoyong straight
under the Country Mentor, and Sales Admin Sheila Mae Bazar in MD Telesales.) The B2C CHC works the
Online desk (enquiries from Messenger, the websites, email, phone), as the B2C CHC Playbook v1.3
runs it: every new enquiry answered within 15 minutes (three late in a day: the coach is told the
same day); the morning pulse at 8:00 (overnight enquiries answered by 8:30, new prospects first,
the refill-due list worked before noon, yesterday zero-sales or not, cancellations coded, care team
groups for yesterday's first orders); at least one invoice by 2:30 PM or tell the coach; day-3
check-in after each delivery; the end-of-day close.

**Javed's two teams (Aryan, 28 Nov):** RX Business goes to the hospitals and doctors (doctor
dispense, doctor referral); **MD Telesales is the Online desk**: Mary Jane Viñas and Rachelle Upao
(ON SITE) sit in the office at the computer and process the orders from Facebook Messenger and the
websites. No doctor dispense or doctor referral for them: their own screen is the Online desk, and
wherever Javed (or Honey) looks at MD Telesales, he sees the Online desk's work (enquiries, where they
came from, the orders made from them), not doctors.

| Seat | Menu | Home | Sends up | State |
|---|---|---|---|---|
| B2C CHC (online, ONLINE) | Home, Leads & enquiries, Inbox, Refills due, My orders, Patients (the shared look-up, to search before adding), Points, My score; New lead on top | Morning pulse (enquiries waiting, new prospects not answered, refills due, invoice on the last working day, uncoded cancellations, late replies today: green / red each, with the playbook's action); waiting for a reply (oldest first, the 15-minute clock, open the case); refills due (by each patient's own rhythm; Call, New order); orders (quoted not ordered, at Finance, to ship, day-3 check-ins due); my scorecard (B2C card) | Late replies and zero-sales days → Sales Coach | Done 16 Nov, checked as Mae: desk "B2C CHC"; Home is the pulse, Reply opens the case, refills are their own patients only (2, not the company's 227) |
| Sales Coach (Onco-Hema): MD Telesales and B2C | desk named "Sales Coach" as the chart has it | B2C desk now: each B2C CHC's enquiries waiting, late replies today (three or more: red), today's invoices, none on the last working day, none by 2:30 PM | → Country Mentor | Done 16 Nov, checked as Lara |
| Country Mentor | — | B2C desk now on the Home too; the B2C CHCs in people at risk and in the business totals; an Rx field CHC shows "no sales target" instead of "set it on Targets" | → Founder | Done 16 Nov, checked as Rosa |

### 16.4 B2B Telesales (done 16 Nov)

Read from the zoomed chart (16 Nov): Sales and Marketing Mentor (Subir Dey) heads CLIDP, Government
Bidding and B2B Telesales. B2B Telesales has the B2B Sales Coach (Jessa Domino) and the B2B
District Sales Coach – Mindanao (Claire Gallana); under them Client Retention & Reorder (CRR:
Fritzie Mier) and New Business Development (NBD: Floremel Medina, Lonie Ann Neri, Winbelle Faith
Gomez, Benjie Dan Lacebal). There is no B2B playbook; the work is the company map's, from Zoho's
B2B orders 2021–26 (840 accounts; 23% never reorder; after the 3rd order 88% keep buying): NBD
hunts drugstores, distributors and clinics, collects their papers (FDA licence, business permit,
BIR), gets the first order and hands the account to CRR at its 3rd order or day 90, whichever
first; an account with no 2nd order by day 45 is flagged. CRR watches every handed-over account
against its own usual gap (due, late past 1.5 times, at risk past 2.5 times or 90 days, lost past
180), and whether it buys less than its 3-month average.
**Which CRR gets an account is the coach's pick** (Aryan, 7 Dec: "the coach keeps picking"): an
account ready for hand-over shows on the coach's Hand-overs and goes to the CRR the coach names,
never by itself.

| Seat | Menu | Home | Sends up | State |
|---|---|---|---|---|
| NBD (MedRep, B2B, seat "NBD") | Home, Prospects, My orders, Handed over, My score; New order on top | Calls today (prospects due a call, by stage); papers missing (licence, permit, BIR, each prospect); first orders this month and conversion; ready to hand over (3rd order or day 90) and flagged (no 2nd order by day 45) | Prospects worked, first orders, hand-overs → B2B Sales Coach | Done 16 Nov, checked as Flor (a call logged in the browser) |
| CRR (MedRep, B2B, seat "CRR") | Home, Accounts, My orders, My score; New order on top | Due to reorder this week; late (call today); down (less than their 3-month average); stopped (90 days: win back); this month (retention %, up / flat / down); each with Call logged and New order | Late, won back, lost → B2B Sales Coach | Done 16 Nov, checked as Fritz; an account shows in one list only |
| B2B Sales Coach / District Coach Mindanao (team lead, B2B) | Home, My team, Hand-overs, Accounts, Team orders, Targets, Collections, Scorecards | Pipeline per NBD (prospects, calls, first orders, ready to hand over), hand-overs waiting (pick the CRR), CRR accounts late / at risk / stopped, retention | → Sales & Marketing Mentor | Done 16 Nov, checked as Jess |
| Sales & Marketing Mentor (head) | Home, B2B, (Bidding and CLIDP in their own sections) | New accounts this month, accounts at risk, retention, each team against target | → Founder (Reports: B2B team) | Done 16 Nov, checked as Sam; adds people at risk, money owed, score questions |

### 16.5 CLIDP (done 17 Nov)

Read from the chart (CLIDP box cropped alone, 17 Nov): two Sales Coaches straight under the Sales
and Marketing Mentor, Ma. Anicia D. Maglatang (Annie) and Nicka Angelene Masusi; nobody under them,
so each is a seller. CLIDP is the FDA's Certificate of Listing of Identical Drug Product: a
distributor lists our product under its own brand (Zoho shows sugammadex sold as Aemadex,
Godagamet, Sugamacen… to one buyer each). From Zoho: 173 CLIDP customers, 83% of orders to
distributors and wholesalers, bulk lines (median 50 units, up to 5,000), mostly Net 30, DSO 153 days
from big open balances; the CLIDP price list has an MOQ on each line. No CLIDP playbook.

| Seat | Menu | Home | Sends up | State |
|---|---|---|---|---|
| CLIDP Sales Coach (MedRep, B2B, seat "CLIDP…") | Home, Accounts, Listings, My orders, Collections; New order on top | Volume against target on pace; money owed (biggest balances first); accounts due to reorder and late (each against its own gap); listings expiring (each account's brand of our medicine with its certificate and validity) | Volume, owed, listings → Sales & Marketing Mentor | Done 17 Nov, checked as Annie |
| Sales & Marketing Mentor | adds CLIDP | Each CLIDP coach: volume against target, owed, accounts late, listings expiring | → Founder (Reports: CLIDP) | Done 17 Nov |

### 16.6 Government Bidding (done 17 Nov)

Read from the zoomed chart (16 Nov): under the Sales and Marketing Mentor, Government Bidding is one
line: Jimmy Boy Saturinas (Government Bidding Admin), Angelica Gollena and Hazel Marie Balano
(Government Bidding Coachees), Arron Tongcua (Customer Happiness Coachee) and Aljean Carno (Sales
Admin). This section is only Subir Dey's line; the Hospital Division's own Government Account box
(Reynan Cuenca) belongs to 16.1 and waits there. The work (company map, Hospital CHC Playbook, the old
CRM's 9 steps, RA 12009 and its 2025 rules from the web research): a tender goes Found on PhilGEPS →
Preparing → Price approved (by the Bidding Admin) → Submitted → Won or Lost (our price against the
winning one, the reason) → Contract / NTP → Delivered → Accepted (IAR: the government pays only after
inspection and acceptance; money owed counts from acceptance) → Billed → Paid. Each tender has its
mode (competitive bidding, small value, direct acquisition, repeat order, negotiated…), ABC, PhilGEPS
reference, deadlines, envelope papers (PhilGEPS Platinum certificate, Omnibus Sworn Statement, bid
security, technical specs and stock availability, FDA LTO, CPR for each medicine, NFCC, SLCC), the
bid security and the bid price per medicine. The company's eligibility papers have expiry dates
watched by the Admin.

| Seat | Menu | Home | Sends up | State |
|---|---|---|---|---|
| Government Bidding Admin (team lead, BID) | Home, Tenders, Documents, Collections, Team orders, My team, Scorecards | Deadlines this week (papers still missing), prices to approve, awaiting award, awarded (to deliver, waiting acceptance, to bill, to collect), this month's results (won, lost, win rate), company papers expiring | Pipeline (bid, won, lost) → Sales & Marketing Mentor | Done 17 Nov, checked as Jimmy (a price approved and a paper ticked in the browser) |
| Government Bidding Coachee / Bidding CHC (MedRep, BID) | Home, Tenders, My orders, Collections, My score | My tenders by step, deadlines this week, papers missing, awarded deliveries and acceptance to follow | → Bidding Admin | Done 17 Nov |
| Sales Admin (Prescription, Bidding) | — | Not a CRM seat yet: their work (order → Finance → dispatch) is the order line's Management step | — | Note |
| Sales & Marketing Mentor | adds Tenders | Bidding pipeline: active, submitted, won / lost this month and win rate, awarded value to deliver, government money owed from acceptance | → Founder (Reports: Tenders) | Done 17 Nov |

Since 23 Nov the seats that record tenders also have the **Tender finder** (section 24): what the
robot found on PhilGEPS, the team's screened list, and *Make it a tender*.

### 16.7 Modern Trade (done 17 Nov, partly: deductions and returns wait for Finance)

Read from the chart (Modern Trade box cropped alone, 17 Nov): one person, Ms. Malou Jagonoy, Chief
Operating Officer (COO), straight under the Founder, nobody under her. (docs/ORG-CHART-2026.md said
"Mohan Jagessy" here: wrong, corrected.) Zoho has one Modern Trade seller ("MT | 1") with two
customers, both buying lately. Modern Trade is the pharmacy chains (web research; the old CRM's MT
road): the chain lists our medicines (which ones, in how many branches), its head office sends the
purchase orders, it pays in about 60 days net of its deductions, near-expiry stock comes back. No
Modern Trade playbook.

| Seat | Menu | Home | Sends up | State |
|---|---|---|---|---|
| Chief Operating Officer – Modern Trade (head, MT) | Home, Chains, Listings, Orders, Collections, Targets | Sales against target on pace; each chain: last order, due to reorder or late against its own gap, money owed and its age; listings (our medicines each chain carries, in how many branches); deductions and near-expiry returns are not in the CRM yet (they need Finance's short-payment record) | → Founder | Done 17 Nov, checked as Malou |

### 16.8 Digital Marketing and IT (done 17 Nov): the work log

Read from the chart (the two boxes cropped alone, 17 Nov): the Digital Marketing Coaching Department
has Ms. Kriscel Calbayar (Digital Marketing Coach) and Mr. Arnel Catome (Multimedia Artist); the IT
Division has five Employee Happiness Coachees (Mr. Jade Atyla Madigal, Mr. Linus Aurin, Mr. Cedric
Angelo Gencianos, Mr. Aaron Manila, Mr. Zildian Bermas). No head is drawn in either box: they report
to the Founder. They sell nothing. Aryan (17 Nov): they may write their day in the CRM, what they did,
what they are doing today and tomorrow; optional, nothing is chased. A "Leads by source" screen for
Digital Marketing was declined.

New work "Office staff" (role `staff`); the chart's two boxes are departments with staff seats.

| Seat | Menu | Home | Sends up | State |
|---|---|---|---|---|
| Digital Marketing Coach, Multimedia Artist, Employee Happiness Coachee (staff) | My work log, Me, Messages (no stock, no customers) | My work log: today's three boxes (what I did, today, tomorrow), saved and changed until midnight; earlier days | → Founder: Reports → Work logs (everyone's day, any day); a head reads the people under them | Done 17 Nov; API checked as Kriscel and the Founder |

## 17. Zoho Inventory moved into the CRM (from 17 Nov 2026, the main work)

Aryan, 17 Nov: the whole of Zoho Inventory comes into this CRM, every section and every row of
data. On the outside it looks like Zoho, screen for screen; inside, the data is shown better; no
data is left behind. Each screen links with the CRM's own orders, stock and customers.

**Where the data comes from.** Zoho's full backup (Settings → Data Backup, 15 Nov 2026, in
`.data/zoho-backup`) holds Items, Vendors, Contacts, Purchase Orders, Purchase Receives, Bills,
Vendor Payments, Sales Orders, Invoices, Customer Payments, Packages, Shipments, Transfer Orders and
Inventory Adjustments, with their lines and batches. It has no Sales Returns, Credit Notes or
Vendor Credits: those are read from Zoho's own API in Aryan's signed-in Zoho tab (the browser
pane) into `.data/zoho-api/*.jsonl`. `scripts/import-zoho-books.ts` brings them in (dry run by
default; never against the live database without Aryan's word). Measured: of the backup's columns,
only the ones always empty are dropped; every other value is kept.

**The books.** One set of tables for every Zoho document (`book_doc`, `book_line`, `book_link`,
migration 0069): the document's own columns (number, date, status, party, money in centavos of its
currency with the rate), every other Zoho field in `fields` under Zoho's own name, lines matched to
a medicine through the SKU, batches with expiry on the line, and the links between documents (a
bill's purchase order and receive, a payment's bills, a vendor credit's bills, a credit note's
invoices, a return's sales order and credit notes). Vendors are the suppliers with Zoho's fields
and contact persons. A document already here is refreshed with Zoho's newer status and balance.

**The screens** (`/books/...`, Zoho's frame: the dark menu, "Search in Bills ( / )"):

| Zoho section | Screen | State |
|---|---|---|
| Purchases → Vendors | list (Active/Inactive/All, NAME, COMPANY NAME, EMAIL, WORK PHONE, PAYABLES), vendor with Overview and Transactions | Read, done 17 Nov |
| Purchase Orders | list (views by status, RECEIVED/BILLED dots), split view: status steps, vendor and delivery address, lines, receives and bills, terms, every other field | Read, done 17 Nov |
| Purchase Receives, Bills (payables band as Zoho's), Payments Made, Vendor Credits | lists and documents as above | Read, done 17 Nov |
| Sales → Sales Returns, Credit Notes | lists and documents (data from Zoho's API) | Read, done 17 Nov |
| Making documents | Zoho's forms: New Purchase Order (draft or issued, next number in Zoho's series), Receive (each medicine onto the shelf in its batch with expiry, the batch costed at the order's rate in pesos, waiting orders told), Convert to Bill (from the order or from a receive), a bill on its own (rent, utilities, freight), Record Payment (on one or more bills; the rest stays unused), Vendor Credit, Apply to Bills (a credit's or a payment's unused amount), Void (a bill nothing was paid on; a payment or credit, its money goes back on the bills), Cancel Order (nothing received or billed), Mark as Issued, New Vendor | Done 17 Nov, checked in the browser as Inventory (Irene) and Finance (Fiona) |
| Sales → Customers | one view per kind (Hospitals, Doctors, Patients, Drugstores, Distributors, Government) and "Customers who owe"; NAME, COMPANY NAME, EMAIL, WORK PHONE, CITY, RECEIVABLES; a customer: what matters for its kind (licence, permit, TIN, terms, credit limit; a doctor's specialty and hospital; a hospital's doctors; a patient's details from their latest order: disease, age, sex, doctor, senior / PWD ID, prescription), Zoho's billing and shipping address, every Zoho field (and the records of Zoho contacts merged into it), people, receivables and unused credits, every document (Zoho's and the CRM's) | Done 17 Nov |
| Sales Orders, Invoices, Payments Received | Zoho's lists with Zoho's columns (a sales order's INVOICED, PAYMENT, PACKED, SHIPPED dots and DELIVERY METHOD as Zoho's list says them), Zoho's 67,371 orders, 69,222 invoices (lines with batch and expiry) and 63,245 payments beside the CRM's own; the CRM's open on the order line ("Open on the order line ↗"); + New sales order is the CRM's order form | Done 17 Nov |
| Record Payment on Zoho's open invoices, Apply credits (a credit note's, a payment's unused amount) to invoices, Void a payment | Finance and the Admin; the CRM's own invoices still take payments on the order line | Done 17 Nov |
| Items | every Zoho item (3,588: the 117 that are this CRM's medicines and the pharmacy's other products) and the medicines Zoho never had; "Active Items ▾" (Inactive, All, Low Stock, Out of Stock, Our Medicines), NAME, SKU, STOCK ON HAND, RATE, REORDER LEVEL; an item: Overview (Zoho's every field, purchase and sales price, the stock: a medicine's is this CRM's own, beside Zoho's figures when read), Warehouses, Batch Details (the CRM's batches and expiry, Zoho's batch records), Transactions (every document with it) | Done 17 Nov |
| Price Lists | Zoho's one list (IMMUNPRO, 10% markup) | Done 17 Nov |
| Inventory Adjustments (12,153), Packages (49,611: Zoho's board of Not Shipped / Shipped / Delivered), Shipments (49,585), Transfer Orders (364) | Zoho's columns (reason, type, created by, warehouses, carrier, tracking, package, shipping rate), each linked to its sales order and package, beside the CRM's own (counts, moves between warehouses, orders packed and shipped by Dispatch) | Done 17 Nov |
| Zoho's Composite Items, Assemblies, Move Orders, Putaways | empty in Zoho: nothing to bring | — |
| Making stock documents here (adjust, transfer, pack, ship) | stays on the CRM's own pages (a medicine's page for counts and moves, Dispatch for packing and shipping), which these lists show | — |

Checked against Zoho on 17 Nov: after bringing each document's state from Zoho's lists (statuses,
balances, payments' unused amounts) and keeping what only Zoho Books explains as each vendor's
opening credits and payables, the Bills band (Total, Due Today, Due Within 30 Days, Overdue) and
every vendor's Payables and Unused Credits match Zoho to the centavo. Sales the same way: what
customers owe (PHP111,293,889.85) and their unused credits (PHP5,744,382.25) match Zoho's totals to the
centavo, once Zoho's contacts merged into one customer here are counted together (zoho_contact).
`scripts/books-check.ts` lays the books' four totals beside Zoho's.

Who makes what (interim, until Aryan says otherwise): purchase orders and receives — Inventory and
the Admin; bills — Inventory, Finance and the Admin; payments made and vendor credits — Finance and
the Admin; Management, the Founder read. The Inventory menu's Purchases now opens these screens; the
CRM's earlier purchase pages (/purchases, /suppliers) stay reachable but are no longer in the menu.
Stock is counted in Zoho's own units (pieces), as the opening stock was.

**One stock, not two (17 Nov).** Only the CRM's shelves move: warehouse → batch → pieces, changed
the moment an order is packed, a purchase received, stock moved or counted, each change in the stock
log. Zoho's copy (the items' stock on hand, Zoho's adjustments, packages and transfers) is history
and the figure to compare with; it never changes the shelves. Zoho's opening stock came in by
warehouse: Getmeds Philippines Inc. (about 3.0 million pieces, the default warehouse since 17 Nov:
Approve picks it first), Consignment, Cebu (Zoho's Cebu warehouse, the Cebu pharmacist's), Davao,
the homestocks, Expired stocks, Gloria Diaz. The demo stock is off the local shelves
(`scripts/go-live-stock.ts --demo-out`: 21,770 pieces taken off by stock counts with their reason,
the demo-only "Main warehouse" closed; backup in .data/pg.before-stock-2026-11-17). Now 207 of the
280 medicines tied to Zoho items hold exactly Zoho's figure; of the 73 that differ, 54 have no batch
in Zoho's backup (packaging, Zoho's test items, a few medicines) and the rest are short by a few
hundred pieces Zoho holds without a batch.

On the switch day: read Zoho's stock once more (the opening stock import refreshes what changed),
count the medicines that still differ, then Zoho's stock stops and only the CRM's moves.
Books the same way: Zoho's documents stay as history beside the CRM's own (the CEO, team,
Collections and We owe read both, nothing counted twice); new sales invoices come only from the order
line, purchases and bills from the Books screens, and Zoho's open invoices are paid here.

**Zoho Books moved in (17 Nov).** Books' own backup (16 Nov 12:51, `.data/zoho-books-backup`,
never committed) brought what Inventory's had not: the chart of accounts (244 accounts, `book_account`;
Zoho's API list adds the system ones), 8,717 expenses (10,399 lines, with Zoho's status, who made them
and the expense report from Zoho's list), 2,493 manual journals (8,869 lines), 106 transfers between
accounts, 22 deposits, 39 credit-note refunds, 390 credit notes put on invoices, 5 recurring bills,
6 recurring expenses, 2 fixed assets and Zoho's activity log (25,000 lines, 29 Oct–16 Nov). The
documents already here got Books' extra columns (each one's accounts, payment numbers, withholding
tax, bank charges, salesperson; Books calls a bill's id "Bill ID"). Zoho's bank accounts gave 15
refunds of customers' payments the backup lacks. `scripts/import-zoho-ledger.ts` brings all of it
(dry run by default), then `import-zoho-books.ts` with `ZOHO_DIR=.data/zoho-books-backup`.

Every document's debits and credits are worked out from the document itself (`book_entry_calc`):
payments into or out of their bank (less or plus the bank's charge, which goes to Bank Fees and
Charges), expenses line by line with their tax, journals line by line, transfers, deposits, refunds,
bills and invoices against payables and receivables. Zoho's documents' are written down once
(`book_ledger`, refreshed by every import; a void here takes a document out) and this CRM's own are
worked out as they are read (`book_entry`): the whole chart adds up in about a second. The whole
ledger balances (debits = credits to 3 centavos of ₱3.85 billion), and every expense, journal,
transfer, deposit and refund balances on its own. A balance counts documents up to today, as Zoho's
(next year's rent journals wait for their day).

Checked against Zoho Books' own Banking on 17 Nov: 35 of the 44 bank, cash and card accounts are the
same to the centavo; each of the other 9 differs only by what was entered in Zoho after its backup
(16 Nov payments, 17 Nov journals), a USD transfer's 12 centavos, and one Zoho deposit dated in the
year 6889 (BDO - Getmeds 6889, ₱7,800: a typo in Zoho, which leaves it out of today's balance).
Tied to Zoho's Balance Sheet as of 15 Nov (the day before its backup): 27 of its 36 other accounts
are the same to the centavo (Advance Tax, Withholding Tax Payable, Accrued Expense, Employee
Reimbursements, Opening Balance Adjustments, the fixed assets and their depreciation, the payroll
payables, the advances…), once a payment's withheld tax was added up from every invoice or bill it
was put on (a customer's on Advance Tax, ours on the account the payment names) and Zoho's opening
balances (2 May 2020, read from Zoho's settings) came in as a journal. Still apart: Accounts
Receivable (₱248,672 lower here) and Unearned Revenue (₱3.21M in Zoho: it keeps some payments not yet
put on an invoice there, this CRM takes them off receivables), Accounts Payable (₱2.87M higher here),
Tax Payable (Zoho's own split of each invoice's and bill's tax, discount, shipping and adjustment),
Prepaid Expenses, and the stock accounts (Zoho never exported its cost of goods sold). Making these
exact needs Zoho's own general ledger (its Account Transactions report, readable only from Zoho
Books' page).

Screens, in Zoho's frame, for Finance, the CEO and the Admin (the API checks it; Inventory and
Management keep the purchases without the accounts): Banking (Overview with Cash In Hand, Bank and
Card balances, each account's transactions; Transfers; Deposits), Accountant (Manual Journals, Chart
of Accounts with every account's balance and transactions, Fixed Assets), Purchases → Expenses,
Recurring Expenses, Recurring Bills, Sales → Credit Note Refunds. Every document shows its
"Journal" (what it put on each account). Making expenses, journals, transfers and deposits here comes
with the switch; until then they come over with each backup.

## 17.1 Where each thing is entered: one road, nothing twice (18 Nov 2026)

Aryan, 18 Nov: "Zoho Inventory is in here and Inventory has its own sections too: where does the
Inventory person enter things, so nothing doubles? Same with the books." The answer is one place
for each piece of work; every other screen only shows it.

| Work | Who | The one place | What it moves by itself |
|---|---|---|---|
| A new medicine, its details | Inventory | All medicines → Add medicine / the medicine → Edit → Details | the order form's list |
| Its prices (patient, hospital, doctor, distributor, drugstore, bidding; piece and pack) | Management, CEO, Admin | the medicine → Edit → Prices | every new order's price |
| A promo (one price for all, dated) or an offer (Buy X Take Y, a buyer's own price) | Inventory, CEO (14 Dec) | the medicine → Edit → Promo / Buy X Take Y | the order form offers it; free pieces added by themselves |
| A vendor | Inventory | Purchases → Vendors → New vendor | — |
| What we buy | Inventory | Purchases → Purchase orders → New (also "Order" on a medicine in To do & buy again, and the Stock page's "New purchase order"); the last price paid fills in | "coming" on Stock, the medicine and Overview |
| Goods arrive | Inventory | the purchase order → step 2 Received → Put on the shelf (batch, expiry, quantity) | the shelf, the batch's cost (order rate × exchange rate) |
| The vendor's invoice | Inventory or Finance | the purchase order → step 3 Billed → Save the bill | Accounts Payable / Inventory Asset |
| Extra costs on those goods: freight, airfare, travel, customs, insurance, packaging | Inventory or Finance | the purchase order → Add extra cost (a bill: Is it an extra cost on goods we ordered? → the order) | shared over the order's goods by value: the part for goods already in goes on their cost now, the part for goods still to come waits and goes on each delivery; kept in Inventory Asset, it reaches Cost of Goods Sold as they sell; void takes it back. Travel or costs not for goods: a bill of its own |
| Paying the vendor | Finance | the order → step 4 Paid → Record payment, or Purchases → Payments made (on one or more bills; the rest stays an advance) | the bank, Accounts Payable |
| Vendor credit | Finance | Purchases → Vendor credits → New, then Use on bills | what we owe the vendor goes down |
| A partly received order whose rest won't come | Inventory | the order → Close the rest (Reopen undoes it) | stops counting as coming |
| A count, damage, expired stock | Inventory | the medicine → Stock count (Adjustments lists them) | the shelf; the difference to Cost of Goods Sold |
| Moving stock between warehouses | Inventory | the medicine → Transfer | the shelves |
| Stock that was not bought (opening stock, found in a count) | Inventory | Stock → Add stock (not bought) | the shelf only; says to use a purchase order for anything bought |
| Selling | MedRep → Management → Finance → Dispatch | the order line | invoice, payment, stock out, Cost of Goods Sold, all posted to the books |

**A vendor credit** (Zoho's, checked 18 Nov): what the vendor owes us back — goods returned to them,
a short or damaged delivery already billed, an overcharge, a discount after the bill. It lowers what
we owe: put on their next bills (Apply to bills) or refunded. A payment made larger than the bills
(an advance) is not a vendor credit: it stays as the payment's unused amount and is applied the same
way.

**Purchases in this CRM's own look** (18 Nov, Aryan: "move Purchases out of Zoho's style into our
Inventory style, better than Zoho; keep the Zoho screens to show both"): Inventory's menu, in the
order the work goes — Vendors, Purchase orders, Receives, Bills, Payments made, Vendor credits, To do
& buy again, Zoho view. Same records as Zoho's screens (`/books/…`, kept as they are, a "Zoho view"
on every page). Better than Zoho: **To do & buy again** (to receive, received and not billed, bills to
pay and overdue, unused credits; medicines under their low-stock level with how many sold in 30 days,
how long they last, what is coming, who sold them last at what price, and an Order button); an
order's page with its **steps and ticks** (Ordered → Received → Billed → Paid) and the step's work
beside them; **what each delivery landed at** (order price and cost now, with the extra costs); a
vendor's page with **what we buy from them and the price last time**; the new order **fills the last
price** and shows each medicine's free stock, low level and what is coming. Inventory's two
medicine screens say what each is: **Medicines & prices** (each medicine, what every buyer pays,
promos and offers) and **Stock by warehouse** (how many sit where, what is coming, what expires).

**Zoho's lists** (Items, Inventory Adjustments, Packages, Shipments, Transfer Orders, Sales) are
Zoho's history beside this CRM's own work, read only: nothing is entered there. The first purchase
pages (`/purchases`, `/suppliers`, 3 demo orders) now open Purchases; their 3 orders stay readable by
number. Tested in `books/one-road.test.ts`.

## 18. One price book, one order line (plan, 17 Nov 2026)

Aryan, 17 Nov: Inventory is where medicines and every price live, and the whole company reads them
from there: change a price once and every screen has it. Prices change often: the selling price,
a discounted price, the SC/PWD price, promo prices, offers (Christmas, Buy 1 Take 1, Buy 2 Take 1).
The MedRep picks a medicine and its price comes by itself; if he changes it or writes a note, it
goes to Management, which sees on that line what the price was and what he put, and approves or
not; Management can add medicines, give free goods and add the cold-packaging fee (an Inventory
item, "Cold Management", its fee as set there, on every cold delivery). The MedRep sees what
Management changed. Finance checks what the hospital or patient already owes (Zoho's too) before
it goes on. Dispatch checks the delivery address and that the invoice is attached, then ships by
Lalamove, LBC… A return is Finance's to decide (refund or replace), and Management is told
(changed by Aryan the same day: returns go the hub's way — Management decides, Dispatch checks
what came back, Finance refunds; change log 90). "No mistakes": every link from the top to the
bottom.

**What the order line has today** (audited 17 Nov, file by file): one price per buyer kind and a
pack price per medicine, dated promos, a price-change log; the order form fills the price and asks
a reason for a lower one (flagged "Below price" for Management); Management's price check (list
against given, what this customer paid before) and its line editor (add, free, price); Finance's
cards with what the customer owes in this CRM and the credit limit; Dispatch packing by batch and
shipping by courier (LBC, Lalamove…) with the signed receipt; returns credited and refunds owed.

**Wrong today (to fix first)**
1. The API lets a MedRep send his order past Management and Finance (the form doesn't, the API
   does; a test even expects it). Only Management may decide that.
2. Management's change deletes the order's lines and writes them again: the MedRep's own lines are
   gone, and an SC/PWD line loses its relief.
3. SC/PWD exists only on Online/PAP cases, and its invoice still splits VAT as if it were charged.
4. What a customer owes in Zoho (and their opening balance) is missing from every check at order
   time: Finance's cards, the credit limit, the customer's page.
5. A price above the list goes through unseen, and the MedRep's note is not on Management's cards.

**The plan, in three steps (each checked end to end, MedRep → Management → Finance → Dispatch →
return, as the people who will do it, before the next)**
1. *Safe line.* The API sends every field order to Management and every approved order to Finance
   (only Management decides otherwise, and it is shown); an order's lines are never deleted: each
   change is a version, the MedRep sees before → after line by line (price kind, list, given,
   free, reason) on the order and a "changed" mark on his list; SC/PWD on any order (ID number and
   name kept, 20% off and no VAT, the higher of SC/PWD or a promo, never both) with the invoice,
   sales order and return credit right; Finance's checks count Zoho's unpaid invoices and opening
   balances; any price changed (up or down) and any note are on Management's card.
2. *Price book.* Inventory holds, per medicine and buyer kind: the list price, the pack price, and
   offers with a name and dates (special price, Buy X Take Y) for the channels they are for; the
   Christmas 2026 list (`GetMeds_Christmas_Offers_Team_Price_List_CORRECTED.xlsx`, 110 medicines ×
   doctor / hospital-drugstore / patient / distributor) comes in as the first offers. The order form
   offers the running offer by itself (Buy 1 Take 1 adds its free piece), Management's editor offers
   the same, and the order keeps which offer it used.
3. *Fees, Dispatch, returns.* "Cold Management" is an Inventory item that is a fee, not stock (no
   batch, no packing), with its price per buyer kind; a medicine's cold-chain mark is kept in
   Inventory, an order with a cold medicine gets the fee line (Management can take it off with a
   reason) and Dispatch sees "cold pack". Dispatch confirms the address against the printed slip
   (the hub's "Confirm for delivery"), sees the invoice on the card, keeps the tracking (the
   courier's cost is not kept: neither the hub nor Aryan asked for it). A return goes the hub's
   way (Aryan, 17 Nov, change log 90): Management decides, Dispatch checks what came back, Finance
   refunds; refunds from returns counted on Finance's badge. Old invoices keep the medicine's name
   and VAT as they were. Dispatch marks an order delivered (with the signed receipt), as now.

**Rules Aryan gave on 17 Nov (answers)**
- *SC/PWD* goes on any order whose buyer shows a senior citizen's or PWD's ID, not only a
  patient's. It is worked from the **patient price**: VAT out, then 20% off, by the system (or the
  promo without VAT when that is lower, never both). The OSCA / PWD ID number and the name on it
  are typed on the order and printed on the invoice; a photo of the ID goes under Papers and
  Management checks it.
- *Prices* Aryan named: patient, hospital, drugstore, and an "Extra" price (some rupees more).
  Inventory has today patient, hospital, doctor, distributor, drugstore, bidding (question 10).
- *VAT* is in Inventory on every medicine (12% or exempt) and shows wherever a medicine is picked
  or checked (MedRep's form, Management's lines), so nobody looks it up by hand.
- *Management sees the customer's past* on its customer check: first order or not, orders here
  and in Zoho, what they take, what they owe now (Zoho's too), and a link to the whole history.
- *Guarantee-letter cases go to PAP* (the PAP person), not the Online desk (question 11: today an
  Online case turned GL stays with the Online agent).
  **Aryan, 22 Nov: PAP is not a department or a channel, it is a process one person looks after.**
  An order from any channel whose patient wants a guarantee letter is PAP's: we send the patient
  three quotations; the patient takes them to the agency (PCSO, DSWD, OVP, OP); the agency gives
  the guarantee letter; the patient gives it to us; then we give the medicine; afterwards it is
  recorded whether the whole payment came. The three roads are the old code's: guarantee letter,
  Senior citizen / PWD, Regular. Not built yet as he says it (see the change log of 22 Nov).
- *Approvals.* Management approves every MedRep order. When something is an exception, the
  approval is taken from the MedRep's Team Lead; when Management itself needs a yes, from its
  Business Mentor. Approval is a button in the CRM (name and time kept on the order), not a
  screenshot or a mail. (The ask-up step for the Team Lead and the Business Mentor is not built
  yet: its shape waits for Aryan's yes, question 9.)

**Step 1 as built (17 Nov, local)**: a MedRep's order always waits for Management and an approved
one goes to Finance unless Management switches it off on approving (the API refuses otherwise);
every version of an order's lines is kept (`order_version`: placed, fixed by the MedRep, changed
by Management, with who, when and why), the order shows Management's last change line by line
(before → after, total before → after) and every version behind a toggle, and the MedRep's list
marks "Changed by Mgmt"; Management must say why it changed an order; the order's "Customer remarks"
show as written on Management's and Finance's cards (29 Nov, 311: no longer a check of its own: needed
on every order, it marked every one); a price above the list needs a reason and shows "Above … price" (below as
before); SC/PWD on the order form (No / Senior citizen / PWD, ID number, name), priced by the API
(a typed price is not taken; a changed order's SC/PWD price is kept, never VAT-stripped twice),
"No SC/PWD ID" until the ID is attached, the invoice VAT-exempt for those lines with "OSCA ID No." /
"PWD ID No." printed, the sales order and a return's credit the same; Finance's cards, the
Customers owe list, the customer list's "owes" and the customer's history count Zoho's unpaid
invoices and opening balance with this CRM's (`src/finance/dues.ts`).

## 19. Simple like the hub: the plan (17 Nov 2026, night)

Aryan, 17 Nov: crmnew got complicated; make it as simple and clean as the old hub, every step in
its own person's login, nothing done from the Admin panel. The hub was run locally and walked role
by role, button by button (docs/HUB-WALKTHROUGH.md, docs/HUB-CHECKLIST.md). This plan copies the
hub's line and look, keeps what crmnew already does better, fixes what the hub got wrong, and
puts in crmnew what people did by hand in Zoho (crmnew replaces Zoho).

**Keep from crmnew (the hub lacks it)**: prices per kind of buyer from Inventory with the list
price beside the given price; SC/PWD from the patient price; VAT per medicine shown; the
customer's dues (Zoho's too) in front of Management and Finance; every version of an order;
returns line by line; invoice, packing, shipping, payments and credit notes inside crmnew (no
Zoho, no webhooks, no manual steps).

**Fix what the hub got wrong**: a price below or above the list is flagged to Management (and
needs a reason); Management's changes (price, quantity, added or free medicines) are written on
the timeline old → new and the MedRep is told; a discount is never lost; Finance's Undo really
undoes; an advance-pay order needs its proof (or Management's word) before Finance confirms; a
partial return refunds only what came back; the Team Lead is told about the team's orders;
"needs approval" goes only to the managers of that division.

**The line, screen by screen (each step checked in that person's own login before the next)**
1. *MedRep's order form* — the hub's five sections: (1) who it is for, division, sub-division,
   salesperson; (2) customer (credit / direct shown), address, receiver, payment terms, source,
   doctor, invoicing from, delivery method, remarks, date wanted; (3) medicines: price comes from
   Inventory by the buyer's kind, VAT shown, discount, Buy 1 Take 1 added by itself, Dispatch's
   stock notes shown, an out-of-stock item asks "why are you proceeding?"; (4) documents: proof of
   payment or "no proof? say why", prescription or "no prescription? say why" (by channel),
   hospital papers; (5) terms. A "Missing: …" list keeps Submit off; a Confirm summary before it
   goes. New customer from the form as in the hub (a hospital needs TIN, LTO details and BIR 2303,
   LTO permit, business permit; a distributor may follow up; Management reviews what is missing).
2. *Order page* (one page for everyone, the buttons by role) — header (number, customer, status,
   total, Order overview, Request refund), details with Edit Details, the step's band (Management
   approval, sent back, on hold, waiting for stock, cancelled), tabs **Timeline · Items · Payment ·
   Dispatch · Documents**.
3. *Management* — Approval Queue rows (Approve / Send back / Reject); the order page; Approve and
   check stock (every warehouse, tick to approve short) — **approving makes the invoice** (Aryan,
   17 Nov: the invoice is made when Management approves, not after Finance); Edit Items with Confirm changes; Hold,
   Exception, Resume ("continue from" + why); drafts: Wait for stock / Stock is back, Cancel draft
   (delete for good, or keep record when paid), Restore; Exception Hub; Refund requests;
   Pending customers.
4. *Finance* — Orders with stage tiles; Details drawer with the customer's dues and history;
   the **proof of payment is an attachment on the order** (Aryan: the MedRep attaches it, or says
   why there is none, as in the hub) and Finance checks it there; Confirm (tick, note, Undo that
   works); Hold with screenshots; Bring back; Refunds (pending → done) and payments recorded in
   crmnew.
5. *Prescriptions* — **Management checks the prescription when it approves** (Aryan, 17 Nov: the
   hub has no Pharmacy login of its own — its Pharmacy page sits in the Operation / Dispatch login
   — so Management does it): Verify / Reject and tell the MedRep / Ask for one / Not needed on the
   approval step; an order with a prescription medicine is not approved without it.
6. *Dispatch* — to pack / to ship / on the road; Cater and Release, Print address, Confirm for
   delivery against the printed slip, courier and tracking (or "not ready yet"), proof photo,
   Hold, Mark delivered; packing and the invoice made in crmnew.
7. *Returns* — Request refund (where the goods are, how much); Management decides; Dispatch checks
   what came back (good / damaged); Finance refunds or credits; only those lines.
8. *Team Lead* — My team (orders and activity of the people who report to them, at any depth),
   team performance, raise an order for a team member; told about the team's orders.
9. *Admin* — one "People & structure" page like the hub's User Management: departments, divisions
   with their head, team leads, seats / territories with targets; Management (Approval): which
   divisions each manager approves; create / edit / move a person. The menu in a few folding
   groups; the rest of today's admin pages folded in or reached from there.
10. *Look* — the hub's calm layout: a title and one line saying what the page is for, white cards
    with room, small windows for actions, a toast when done, folding menu groups.

**Order of work** (Aryan, 17 Nov: start with A — done 17 Nov, change log 82–83): A) the order page and Management (steps 2–3), B) the
MedRep form (1), C) Finance, Pharmacy, Dispatch, Returns (4–7), D) Team Lead and Admin (8–9), the
look (10) going along with each. Each part: built, tested, then walked in every login it touches
on the local copy (database copied first, put back after), with what was seen written here.

## 20. Finish every seat's screens and tie them together, before the money (plan, 17 Nov 2026)

Aryan, 17 Nov: before the real-money work (one ledger, section 17 / change log 96), finish the
seats whose screens are not complete and join them up, the chart's way; look at the live hub as
Subir Dey (Sales and Marketing Mentor), who runs CLIDP, B2B and Bidding, and follow its hierarchy.

**What the live hub shows Subir** (hub.getmeds.ph, looked at only, 17 Nov):
- *One switch at the top of every team page*: **All (13) · My team: CLIDP (2) · Jessa Domino's team ·
  Team Leader (7) · Jimmy Boy Saturinas's team · Leader (3)**. All = everyone under him; "My team" =
  the people straight under him who have no lead of their own (CLIDP: Maria Anicia Maglatang, Nicka
  Masusi); then one tab per lead under him with that lead's whole team (Jessa: Fritzie, Floremel,
  Ma. Lonie, Benjamin Dan Lacebal, Jeremy Regulasyon, Claire Gallana, Jessa; Jimmy: Angelica, Hazel,
  Jimmy). One press turns the whole page to that team: its KPIs, statuses, orders, activity.
- *My Team page*: Today / Yesterday / a day / This month; My own KPI and the team's (invoiced
  without VAT against target, %, orders invoiced, new customers, raised, held, "verified, waiting for
  invoice — not counted yet"); today's sales; Needs your attention (stuck over 48 h: 402); Current
  operations (orders today, pending payment, ready for dispatch, in transit, on hold, processing
  time); Orders by status (press one to filter); the orders table by MedRep and dates, Export CSV;
  recent activity. Stock news and promos on top.
- *Team performance*: the same switch and days; the team KPI with "4 flagged"; today's sales;
  salespeople with sales "2 of 13"; a table per salesperson: today, orders, **month so far, % of the
  month's target**, Dashboard →; a member's own dashboard, read-only, with ‹ Previous / Next ›
  through the team, and **"For the coaching talk"**: needs ₱X more in N days, orders on hold, drafts
  not sent, new customers.
- *Tracking Shared* (Aryan asked): the hub's status when Zoho's shipment with a tracking number came
  in — the parcel left and its tracking went to the MedRep. It stays there until someone presses
  "Mark delivery complete"; nobody does, so Subir's team has **363 orders "Tracking Shared" against
  156 completed**, and 402 "stuck over 48 h". crmnew has no such pile: Dispatch marks it delivered
  with the signed receipt (Aryan, 17 Nov), and "On the road" counts only what is on the road.
- *The CEO's (Admin's) hub pages*, read from its code: **Sales Performance** — the sales team's own
  sheet as a page: one row per territory, grouped **Head › channel › manager**, Target, Achieved,
  Balance to target, today's invoicing and %, a total at every level and a grand total, vacant
  territories in red; **KPI Scorecard** (NZSD and HRR per salesperson); Sales KPIs (targets).
- Targets: the hub has November's targets (Subir's 13: ₱31.5M; 26.2% reached); crmnew has none yet.

**crmnew today for Subir** (local, as Subir): Home with NBD, CRR (hand-overs), CLIDP, Government
Bidding, people at risk, money owed (₱69.1M, biggest owers), your people; My team (15 people in 6
boxes: CLIDP, B2B Telesales — Jessa, CRR, NBD, Government Bidding — Jimmy; drill in by box). Missing
against the hub: the switch at the top (crmnew drills in page by page instead), the month's targets
and % on every person, today's sales per person, the member's read-only dashboard with Previous /
Next and the coaching talk, and the CEO's Head › channel › manager sheet.

**The plan, in this order (each built, tested, walked in the seat's own login, then the next):**
1. *The team switch, everywhere a lead looks* (the hub's hierarchy, read from crmnew's chart: the
   seats under the lead): **All · My team (seats straight under me without a lead of their own) ·
   one tab per lead under me ("Jessa Domino's team · B2B Sales Coach")**, a lead's tab opening that
   lead's own switch one level down. On My team, the lead's Home figures, Scorecards / Team
   performance, Collections, Business orders and Targets; the CEO's company view the same from the
   top (All · each head's division). One press turns the whole page, kept in the address.
2. *Team performance like the hub's*: per person today, orders, month so far, **% of the month's
   target**, flagged; a member's own dashboard read-only with ‹ Previous / Next › and "For the
   coaching talk" (to target in N days, holds, drafts, new customers). crmnew's scorecards stay
   beside it.
3. *The sales sheet for the CEO and the heads*: Head › channel › team lead › seat rows, Target,
   Achieved, Balance, Today, %, totals at each level, vacant seats in red, Export CSV.
4. *Targets in place*: November's targets typed by the heads on Targets (or brought from the hub's
   own if Aryan says so), so every % above means something.
5. *The seats still short*:
   - Hospital Division's **Government Account** (Reynan Cuenca): the tender desk of 16.6 for the
     division's government hospitals, and the Hospital CHC's "Tenders open" block (a government
     posting quoted within 24 hours); the CHC's **weekly report**, the **Monday sync** and **route
     approval** (16.1's phases).
   - **Modern Trade**: the chains' deductions and near-expiry returns (they use the returns of step
     C3 and Finance's short-payment).
   - **Training Coach** (a vacant seat): its seat's screen once someone sits in it.
   - The two people in the hub but not on HR's chart: **Jeremy Regulasyon** (in Jessa's team in the
     hub; not in crmnew) — Aryan / HR to say where he sits (Benjamin Dan Lacebal is in crmnew as
     "Benjie Dan Lacebal", NBD).
6. *Tied together*: NBD → CRR hand-over (built) shown on both and on the lead's switch; CLIDP
   listings and Bidding tenders reaching the orders they make; every lead's "stuck" list the same;
   every page's people from the one chart.

*The old CRM's reports, back* (Aryan's screenshots, change log 98): Company › Sales organisation (the
tree) and Company › Map, live from the chart; Tree and Map on every lead's My team.

Then the money (one ledger): every invoice, payment, 2307, refund, credit and return posted to the
books, with the bank each payment went into.

## 21. crmnew as the company's ERP (plan, 18 Nov 2026)

Aryan asked for crmnew to become a complete ERP (SAP / Odoo / Salesforce class) without breaking
what works. The plan, what exists today, the phases and his questions: [ERP-PLAN.md](ERP-PLAN.md).
Nothing built until he picks a phase.

## 22. SEFMED's work in the MedRep's pages (20 Nov 2026)

Aryan, 20 Nov: SEFMED's app is very good, every step shows (where I will go, where I am, what
happened at the doctor); build all of it into the CRM. He showed its phone screens (Home with the
*Since 10:20 AM · HQ-Manila · Stop Working* circle and tiles; the tour plan calendar with a day's
actions and its cities; Visits in tabs KOLs · Hospitals · KBLs; Add Order; the KOL list and its
actions; Expenses; Leave; Call reports; Attendance; the manager's team list) and opened its web
portal in the browser pane (read only). First as a separate app so every screen got built properly
(commit d848ee39, never pushed); then, the same day: **"now integrate it into our MR pages, as
options of their own.** MRs made orders in the hub and kept records on SEFMED: we join both. Same
hierarchy: the team lead / manager approves, above them the head, above that the CEO."

**As built (20 Nov, local, not pushed).** Every SEFMED screen and rule, and its state:
[FIELD-CHECKLIST.md](FIELD-CHECKLIST.md). Code in `apps/api/src/mr` (addresses `/api/mr/*`) and
`apps/web/src/mr`; migration 0129 (`field_work`). The separate app's own people, clients and order
booking are gone.

- **One record of everything.** A visit is the CRM's own `visit` (12.11), with SEFMED's call on it
  (objectives, I'm here, the call, the business, close; *missed* added for a planned visit the day
  report closes with its reason). Customers are the CRM's own: doctors are the KOLs, hospitals the
  hospitals, drugstores and distributors the KBLs; the field's profile (best days and time, zone,
  contact person, qualification, firm type, the pharmacy that serves a doctor) sits beside the
  customer; the category is the customer's visit class A–D, set by the team lead. New customers come
  through the CRM's own Add customer (one per city, a hospital's papers, as everywhere). Asking to
  take one off the list goes to the team lead; nothing is erased.
- **Add order = the CRM's own order.** On a call, *Add order* keeps the call as typed, opens *Create
  New Order* for that customer and comes back to the call; the order joins the visit (`visit_order`)
  and goes to Management, Finance and Dispatch like every order. The call shows its orders and their
  step; *Business generated* needs one. Samples and gifts go through the samples module (a doctor's
  signed acknowledgement); the tour plan is the CRM's month plan (`visit_plan`) with days, cities,
  revisions and deviations; expenses are the CRM's field expense lines with SEFMED's heads and the
  day's per diem and TA; *Start working* starts the CRM's attendance day and the day report ends it.
- **My day asks in order, in one place (23 Nov).** 1 *Start working*: "Where do you work today?"
  (the work place in plain words, SEFMED's name under it), then "Which town or city?", picked from
  every city and municipality of the Philippines (1,634, with the province; `public/places/ph-towns.json`
  from the PSGC; the towns of the rep's own customers and the tour plan's first; a place not on the
  list is kept as typed), then who works along. Nothing is picked beforehand unless the tour plan
  said it. 2 *Where are you going now?*: today's visits of every kind in one list; a tap opens the
  visit (what is the call for → I'm here → what happened → any order → close), *Someone not on this
  list* adds one and opens it; a closed call comes back to My day, which asks *Where are you going
  next?* and lists what is done. 3 *Stop working* (the day report). Add a visit asks when, whom
  (search by name, the town only narrows the list) and, when the rule asks, why. A tour plan's day
  is one sheet: where, whom, Add visits; three lines over the calendar say how it goes and how many
  working days are filled.
- **The company tree is the hierarchy.** A MedRep works their own day; their team lead (whom they
  report to) sees the team, gets the tour plans, changes, expenses, day reports and *not sure yet*
  calls, and decides them; the head above sees everything under them and may stand in; the CEO reads
  everything and decides nothing; Management and the Admin stand in. Every lead page has the team
  switch. The person's lead is told (plans, changes, expenses, off-list asks); the lead's waiting
  items are on *To decide* too.

**Where it is.** The MedRep's *Visits* folder: My day (the circle, today's numbers, the next visit,
the tiles), Today's visits (tabs, a day or a month, New / At the place / Closed / Skipped / Missed),
Tour plan, KOLs / hospitals / KBLs, the Visit plan by class, Calendar, My calls, My expenses, My
samples & gifts; from My day's tiles: Follow-ups, Day report, Reports, Holidays, Leaves. A lead's
*Team visits* folder: Team today, Team visits, Approve tour plans, Expenses to approve, Team's
customers, Call reports, Visits report, (Team calendar,) Where the team is, Today's places, Team
samples & gifts, My own day. The CEO's and the Admin's *Field* app: the same, read from the top.
The older Visit plan page sends and decides the month through the tour plan's own path.
**One way in, one Start** (Aryan, 20 Nov: "a MedRep comes, clicks here, the day starts, goes to the
hospital; an order, and he is in Create order; don't make two pages"): the Rx CHC's *Log a call*
opens My day itself (no page of its own). For a MedRep whose menu has My day (Hospital, Rx, PAP and
the like; not TeleSales, B2B, Bidding or the Online office), the top bar's *Start my day* is Start
working itself (the same dialog: the field day and attendance together), and its *End my day*
while the field day runs opens the day report (Stop working). A call opened before the day started
shows *Start working* in its step 2, then *I'm here*.

**The MR's call, step by step**: 1 call objective(s) with remark, working with, priority; 2 *I'm
here*: time, place, distance from the pin; 3 the call: met or not, drugs promoted and how they were
taken, samples and gifts, the doctor's prescribing list with top five, a hospital's or a firm's own
answers, competitors, feedback; 4 business: *Add order*, promotional / business / both, the
outcome, a chance in pesos, **productive / not / not sure yet, never worked out**; 5 close:
follow-up, next visit, remarks, photos, the place again; time at the call shown.

**Rules kept** (Aryan's list): a planned visit and the call are two records (the plan as approved is
kept per revision); a call is never productive by itself; a meeting without an order isn't a failed
call; a planned visit not done needs a reason (missed); a closed call keeps its check-in and close;
only the lead reopens it, with why, kept; an order placed at a visit is an order like any other,
not sales until Finance invoices it; worked-out allowances, claims and approvals stay apart, nothing
approved because it was worked out; a change after approval is a deviation with why; the plan never
stops the day's work; nothing is deleted. The older visits report counts *missed* with skipped and
spends the approved amount.

**Interim defaults (to change on Aryan's word):** objectives = GetMeds' two from SEFMED + Aryan's
list; skip reasons = SEFMED's + two of the CRM's; the expense heads = GetMeds' SEFMED list; a bill
photo needed for every head but the day's allowances and the communication / car-plan allowances;
expenses up to 31 days back; per diem and TA rates 0 until Management or the Admin types them (they
are the company's, the same for everyone); *Put employee on hold* and tour-plan blocking not built.

**Later:** SEFMED's data loaded (its clients matched to CRM customers, its visits), e-detailing,
stock tally and secondary sales, payment from a firm, working offline.

## 23. A KPI card for every seat, the field's too, on the CEO's Home (20 Nov 2026)

Aryan, 20 Nov: "make the KPIs of everything, each person's, whoever has one; the MR app's KPIs, the
team lead's and the manager's too; the KPI data must show on the CEO's Home; integrate it well and
deploy live." His answers: **every seller and every lead** gets a card, a lead **their own card**
(not only the team's average); the field's KPIs on **interim weights, marked interim**.

The cards (the scorecard engine of change log 42–44, `apps/api/src/scores`): the playbooks' cards
stay as they are (Hospital CHC, Rx CHC, B2C CHC, TeleSales on the B2C card). New, **interim** until
HR publishes the real ones (each card says so; weights to change on Aryan's or HR's word):

| Card | Who | KPIs (weight) |
|---|---|---|
| Field work | every MedRep who works the field days (Start working) | Calls a field day 30 (8 or more full) · Coverage 25 (classed customers seen this month) · Frequency 20 (seen as often as the class asks: A 4, B 2, C/D 1) · Tour plan kept 15 (planned visits done) · Day reports sent 10 |
| B2B NBD | the NBD seats | IST 40 · New accounts with a first order 30 (count) · NZSD 15 · OCR 15 |
| B2B CRR | the CRR seats | IST 40 · Accounts reordering 30 · DSO 15 · NZSD 15 |
| CLIDP | the CLIDP seats | IST 50 · DSO 20 · Distributors reordering 15 · NZSD 15 |
| Modern Trade | the MT seats | IST 50 · DSO 20 · Chains reordering 15 · NZSD 15 |
| Government Bidding | BID seats and the Hospital Division's bidding coachee | IST 40 · Win rate 30 (won ÷ decided tenders this month) · DSO 15 · NZSD 15 |
| PAP | the PAP seats | Guarantee letters 40 (count) · IST 30 · OCR 15 · NZSD 15 |
| Team lead / manager / head | every lead seat | Team's cards 40 (their average) · Team sales vs target 30 · Day reports seen 15 · Joint field work 15 (days worked with their people) |

**The hub's KPI** (Aryan, 20 Nov, with screenshots of the hub's My Team page and its formula: "a KPI
comes out of a formula in the hub's code"; read from the hub's `services/kpiService.js` and
`controllers/kpi.controller.js`). No points or bands: **My KPIs** shows a person's month as sales
without VAT against target, and counts. Sales without VAT = each invoiced line ÷ 1.12 when it carries
12% VAT (Zoho's history by its line totals), the same lines as Sales performance; with VAT = the
invoices' totals; VAT the difference; % of target = without VAT ÷ target, one decimal. Orders
invoiced; new customers (an invoiced order that is its customer's first ever, Zoho's orders and
invoices counting as earlier; counted on this ERP's orders); orders raised; orders held (put on hold
or flagged in the month). The hub's "verified, waiting for invoice" is here "waiting for approval,
not invoiced yet" (the invoice is made at Management's approval): shown, not counted. A sale counts
for the seat's holder on the invoice's day (the territory's owner); typed for someone else shows as
"entered for others". A lead's **My Team KPI**: their own plus everyone in the seats under them (or
the box on the team switch); team target = everyone's targets + the empty seats' targets. The CEO's
and the Admin's: the company (every sale, every target, as the CEO Home counts them). Today ·
Yesterday · Pick a date · This month: a day adds that day's sales and its invoices. Shown on the
MedRep's, the lead's, the online desk's, the PAP desk's and the CEO's Home (`GET /api/kpis/me`).

A MedRep in the field has two cards: their channel's and Field work. The 12-month average and the
increment band read the channel's card only. Each card is locked on the 1st as before. The CEO's
Home shows the month's KPI picture: the company's average, people below 60, the best and the
lowest, each division's average; Scorecards opens every card.

## 24. The tender finder inside the CRM (23 Nov 2026)

Aryan, 23 Nov: "we keep one CRM, not two; when someone clicks it in our CRM it must open inside our
CRM; the code is here, you only have to integrate it." The friend's app
(`github.com/kenshiiir0/Hospital-Bidding-System`, Next.js + Supabase + a robot browser) was read in
full, not run: it needs its own Supabase and PhilGEPS log-ins, and its robot must never be pointed
at the live PhilGEPS from a developer's computer.

**What it is.** Three things in one: (1) a robot that reads PhilGEPS (the public notices site, the
"Drugs and Medicines" category, every hour) and PS-PhilGEPS (the new logged-in portal) and the
tender papers (PDF, Word, Excel, scans by OCR) into item lines; (2) a matcher that keeps the
tenders asking for our molecules in our strengths; (3) a dashboard where the team screens them,
exports the team's Opportunity sheet, keeps hospitals, products, abstracts of bids and who handles
which hospital.

**The split.** One system for people, two processes behind it:

| Part | Where it lives | Why |
|---|---|---|
| Everything a person sees and presses | The CRM: pages under Tenders, the CRM's sign-in, the company tree's seats | One address, one sign-in |
| Everything kept | The CRM's database (migration 0145: `tender_found`, `tender_found_line`, `tender_found_event`, `tender_find_run`) | One set of data; Supabase goes |
| The robot (Chrome by Puppeteer; later the paper reader and OCR) | A separate worker, `workers/tender-finder`, run **on GitHub's computers** by `.github/workflows/tender-finder.yml`: every hour from 6 am to 5 pm Manila (Aryan, 23 Nov: "whichever is right, put it there") | A browser cannot run inside the web app or its API; on GitHub no office PC has to stay on, no server has to carry Chrome, it costs nothing for this public repository, and each run's log is kept. The same worker runs on the company's server or the office PC with a key, when wanted |
| The robot's way in | `/webhooks/tender-finder`. From GitHub: GitHub signs a short-lived token for that workflow, and the API checks the signature and that it is this repository, its main branch, that workflow (`tenders/robot-caller.ts`); no secret exists. Elsewhere: a key (`TENDER_FINDER_KEY`). It asks which molecules are ours, which notices are known, and hands in what it found and each run's result | The robot holds no database password and no person's login, and nobody types a secret anywhere |

**Each of its screens.**

| Its screen | In the CRM | State |
|---|---|---|
| Bid Match (`/`): both portals' tenders for our products, filters, View details | **Tender finder** (`/tenders/finder`): Opportunities (every tender for our medicines and every PS-PhilGEPS Bid Match tender; a New pill on what was fetched in the last 24 hours) · Screened · Made tenders · Everything found; search, portal, medicine; a notice's page with its lines, budget per piece, dates, contact, the PhilGEPS link | Built |
| Screened Tenders (`/screened`): the team's pick | The **Screened** tab; Add to screened / Take off (kept with who and when) | Built |
| (not in it) | **Make it a tender**: the join, below | Built |
| History, Report log | The finder's **Robot** line and its last runs (`tender_find_run`) | Built (runs); OCR's own report comes with the papers |
| Product List, Add Molecule | Dropped as a double: **our medicines** (Inventory) are the list the robot looks for | Built (the robot asks the CRM) |
| Hospital List, contacts, Message Hospitals | Dropped as a double: **Customers** (government, hospital). A notice's agency is matched to a customer by name; one picked by hand is remembered for that agency | Built (matching); mass e-mail not moved |
| Assigned Persons, the award e-mails | Dropped as a double: the company tree and the customer's owner say who handles a hospital | Not moved; the bell can tell them later |
| Abstract of Bids (Results, Overall Abstract, All Bids) | Mostly a double: a tender's **bids read at the opening** and the **Bid report**. The team's Overall_Abstract workbook import/export is not moved | Question 34 |
| Excel export of the screened list (the team's Opportunity sheet) and the papers' ZIP | Not moved yet | Question 34 |
| Documents viewer, the papers' reading, OCR | A notice's **Its papers**: the files (downloaded from the CRM), what PhilGEPS said, the bid data sheet as written; the lines read are the notice's lines | Built 23 Nov; waits for the PhilGEPS log-in to run for real |
| PS-PhilGEPS My Opportunities, Award Notices, Accept / Refuse | With the robot's second step (it needs the PS-PhilGEPS log-in and a person's captcha) | Next |
| Its log-in (Supabase accounts) | Dropped: the CRM's sign-in | Done |

**Who sees it:** the seats that have Tenders today: the Government Bidding coachees, their Admin,
the mentor above them (B2B, CLIDP and BID), the CEO and the Admin. The API checks it on every call
(`finds` in `tenders/finder.ts`); a Hospital CHC who runs one tender of their own does not get the
finder.

**The join (a found notice becomes a CRM tender in one press).** On a notice's page, *Make it a
tender* opens with: the agency matched to a customer (same name without punctuation, or the name
with the portal's region / DOH suffix dropped; else the person picks, and the pick is remembered),
what it buys, the ABC, the closing date as the bid deadline, the PhilGEPS reference, the mode read
from the notice (Invitation to Bid → competitive bidding, RFQ / small value → small value,
negotiated → negotiated, else other; the person can change it), and each line matched to our
medicine **by molecule** (the medicine's generic name, salts and brackets dropped; when we keep
several strengths, the one whose strength is written on the line; no single fit: the person picks).
Quantity as read; our price starts from the price book's Bidding price (empty when there is none)
and is changed on the tender before the price is approved (a line still at ₱0 stops the
approval). The tender is then the CRM's own:
price approval, envelope, submitted, won, *Place the delivery order*, *Take the bid's medicines and
prices*. A notice makes one tender only; the tender's page shows what the notice asked, line by
line with the budget for one piece.

**Interim choices (mine, until Aryan says):** the robot looks for every active medicine that has a
generic name (question 33); a line whose molecule is ours but whose strength is not is shown as
"pick the medicine", never matched by itself and never hidden; a notice needs no screening first to
become a tender (making it a tender screens it).

**The papers' rules (23 Nov, interim where marked):**

- **Whose papers:** only the notices the team **screened** on PhilGEPS, while they are open (interim,
  question 36). Getting a notice's papers means "ordering" them on PhilGEPS in the company's name,
  so a person's screening decides it, not the robot. The friend's app ordered every open notice.
- **Never pays:** an order goes through only when PhilGEPS's own totals are all 0.00; a notice that
  asks a payment, has only pick-up, or is closed is said so on its page and left alone. One with
  nothing to get is not looked at again for a day (no log-in for nothing).
- **The account:** one log-in a run, always logged out and the log-out confirmed; the friend's guard
  counts log-ins across runs (kept in the CRM: `tender_find_login`; at most 6 an hour, 20 a day, a
  minute apart, half an hour after "account in use"); **a refused password is never sent again**
  until a person, the password put right, presses *let it try again* on the finder's page.
- **Reading:** the friend's reader and its rules as they are, so a line counts when it names our
  molecule **in our strength** (stricter than the notice's own lines, question 33). Where the papers
  give a line for a molecule, it takes the notice's own line's place; the notice's lines stay for
  the rest.
- **What is kept:** the files themselves (bucket online), up to 60 MB each through the robot's door.

**Matching on the real medicines (23 Nov):** live keeps strengths as the concentration and the
vial ("10mg/ml (50 mg/5 ml)"), so a medicine fits a line when an amount of its strength is written
on it; a concentration alone ("10 mg/mL") settles it only when we keep one medicine of that
molecule; two brands of one strength are left to the person.

**The first runs** are in the change log (174 to 176).

**What of the bidding system can still come the same way** (read in the friend's code, 23 Nov;
none of it built): the worker on GitHub can carry all of it, the CRM's door already takes it.

| Piece | How it would come | What it needs first |
|---|---|---|
| The tender papers (PDF, Word, Excel; scans by OCR) read into lines with quantity and budget | **Built 23 Nov** (change log 177): `workers/tender-finder/papers`. The friend's own modules, unchanged (`papers/lib`: `philgepsSync.mjs` logs in, orders, downloads, logs out with PhilGEPS's own forms and no browser; `psDocs.mjs` reads; tesseract reads scans), with their Supabase calls landing in the CRM (`papers/supabase-shim`). The files are kept on the notice (`tender_found_file`, through the file store), the lines read become the notice's lines ("read in the papers"), the bid data sheet's words show on its page | Running it for real needs the company's PhilGEPS log-in as two GitHub secrets (`PHILGEPS_USERNAME`, `PHILGEPS_PASSWORD`), typed there by Aryan or the bidding team. Until then the step logs in nowhere |
| PS-PhilGEPS (the new portal): its Bid Match, My Opportunities, Award Notices | The same worker with the merchant log-in's saved session | The merchant log-in, and a person to tick its captcha when the session ends (his app has a "Connect" step for that) |
| Award notices told to whoever handles the hospital | The CRM's bell and the customer's owner, in place of his e-mails and Assigned Persons list | PS-PhilGEPS above |
| Abstract of bids, the team's Excel sheets | No robot: the CRM's own pages (bids read at the opening, Bid report), with an import / export if the team still wants the sheets | Question 34 |

## 25. The whole bidding system moves into the CRM (23 Nov 2026)

Aryan, 23 Nov: "My friend's one works for our own system. I had told him: build the government
bidding system, later we integrate it into ours. Whatever it does, we need in ours; copy
everything if you must." So the "Government Bidding System" (section 24's source; live at its own
address with its own sign-in and database) is the company's, and its whole work comes into the
CRM. It was opened signed in and read on 23 Nov (nothing pressed that changes anything).

**Where the two stood on 23 Nov (its live against the CRM's live):**

| | The bidding system | The CRM |
|---|---|---|
| Tenders asking for our medicines | 450, on both portals | 21 (of 93 notices), on the old PhilGEPS only |
| PS-PhilGEPS (the new portal, where most new tenders are) | Read every hour | Not read |
| Tender papers | 852 files of 369 tenders, read (scans by OCR), "Check reading" alerts | Built (24), not live, no log-in |
| Screened | 116 (53 + 63), Excel export, the papers as a ZIP | 0; no Excel |
| My Opportunities (bids submitted on PS-PhilGEPS) | 106 | None |
| Award notices | 8, 3 waiting for our answer, told by e-mail, Accept / Refuse | None |
| Hospitals | 40 active with contact persons, WhatsApp, e-mail; messages to all | Customers only |
| Abstract of bids | 13 results (we won none; 59.9% above the winner on average), the Overall Abstract workbook | Bids read at the opening and the Bid report, without its results |
| Products | 76 molecules, 116 products with their strengths | 278 medicines (208 generic names) |
| After a tender is found: price approval, envelope, award, order, delivery, bill, payment | None | All of it |

**How it moves, in this order** (each step leaves both working; nothing is switched off before
its replacement is checked):

| Step | What | Needs first | State |
|---|---|---|---|
| 1. The bridge | Every hour the CRM's workflow reads the bidding system's database (read only) and hands its tenders of both portals, what it read in their papers and what the team screened there to the CRM (`workers/tender-finder/feed`). The CRM is then never behind it, without a second log-in to either portal | A key that may read that database, as two GitHub secrets (`BIDDING_SUPABASE_URL`, `BIDDING_SUPABASE_KEY`), typed there by Aryan or the friend | **Built 23 Nov** (change log 178); waits for the two secrets |
| 2. The team's daily screens | The screened list's Excel sheet (the team's Opportunity sheet) and the papers as a ZIP; the list's own filters (with papers / pick-up only / none yet, type, dates, leave out a medicine); "Check reading"; the papers' files copied into the CRM's file store | The bridge running; room in the file store (the old system holds 852 files) | Next |
| 3. PS-PhilGEPS's own lists | My Opportunities (what we took up, bid submitted or not) and Award Notices (waiting for our answer) as CRM pages, the award told on the bell to whoever handles the hospital | The bridge | After 2 |
| 4. Hospitals | The 40 hospitals' contact persons, WhatsApp numbers, e-mails and websites onto the CRM's customers; a message to several at once; who handles which (Assigned Persons) from the customer's owner | Aryan: are these the CRM's customers' contacts, or a list of the bidding team's own? | After 3 |
| 5. Abstract of bids | Its 13 results and the Overall Abstract workbook (import / export) onto the tenders' bids read and the Bid report | Question 34 | After 4 |
| 6. The robots | Its PS-PhilGEPS Sync, the papers (section 24), the award's Accept / Refuse, the hospitals' own websites check, all run from the CRM's workflow in place of its own | **PS-PhilGEPS Sync built 23 Nov** (change log 179): its own module unchanged (`papers/lib/psSync.mjs`), run by `ps/ps.mjs` every hour, kept alive every 5 minutes (`tender-finder-keepalive.yml`), its records in the CRM (`tender_robot_row`). It runs once a person has connected (captcha): `ps/connect` on a computer with Chrome, with the merchant log-in and the robot's key (`TENDER_FINDER_KEY`, set on the API server too). Accept / Refuse and the hospitals' websites check: not yet. **Fetch now** (the Sync button) built 24 Nov (change log 182) | Brought forward on Aryan's word ("build it fully; you have the code, copy the robot") |
| 7. Switch-off | The bidding system's own Syncs stop, the bridge is removed, its address and database are closed | Every step above checked, and a day chosen with the team | At the end |

**The robots' own records.** Their code was written against tables of its own (the last Sync's
lists and notices, each tender's papers' reading, the Sync's status, the saved session). The CRM
keeps each such row as it is handed in (`tender_robot_row`: the table's name, the row's key, the
row; a log-in session sealed with the server's key), only for those tables; what people see is
copied from them onto the finder (the same mapping as the bridge's). So a newer copy of the
bidding team's modules drops in whole, and nothing of theirs is rewritten.

**One robot for one account.** PS-PhilGEPS allows several sessions for one account, so the CRM's
own PS-PhilGEPS robot and the bidding system's can both run (each with its own session). The old
PhilGEPS does not: it lets an account be logged in once. While the bidding
system still runs its own Sync with the company's account, the CRM's papers step must not be
given that log-in (the two would turn each other away): until step 6 the CRM's own robot reads
only the public notices, and the papers come over the bridge.

**What is one thing, kept once:** the same notice from the bidding system and from the CRM's own
reading is one row (portal + reference). What the team screened there is screened here, by the
name it has there; taking it off there does not take it off here (a person of the CRM does that).
The CRM matches the lines to its own medicines again, by its own rules (24).

**The Bidding app (2 Dec 2026, on `government-bidding-migration`).** Aryan, 28 Nov: Bidding is its
own system ("on the way" on the portal until now). It is now a real tile: **Bidding**, with its own
sign-in, for the Government Bidding team only: its coachees (bid1–3), its Admin (Jimmy, tl9) and its
Sales Admin (Aljean Carno, mgmt4). The role alone isn't enough (any MedRep, lead or Management desk
would fit): the API lets in only a person of the BID channel, one whose title says bidding, or one
holding a seat today that says bidding or sits in a Government Bidding box (`inBiddingTeam`,
`tenders/service.ts`; the same check now also lets the Sales Admin record tenders). It is nobody's
own department: each of them still signs in at their own (MedReps, Team leads, Management) as
before. A session opened at Bidding keeps Bidding's menu on every page: Home (`/bidding`: the
bids due this week, prices to approve, awaiting award, to deliver, accept, bill and be paid, then
how the bids went), Tenders, Tender finder, Bid report, Documents, Messages, and "Record a tender".
**Aljean's own Bidding menu (3 Dec)** is her old system's sidebar, nothing else (no Home, no
Messages, no Record a tender), and she lands on Bid Match: *Tenders*: Bid Match (the finder) ·
*Screening & Matching*: Screened Tenders (`/bidding/screened`, as her old page: every tender screened, a made tender kept and marked; the counts on top (screened by portal, our molecule lines, their ABC), search, portal pills, filters (our product, type, agency, added by, sort, date range), grouped by the day screened, Remove, View details, Export Excel (a CSV, one row per molecule line) and Download documents (the papers kept in the CRM of the tenders listed, all or as filtered, in one ZIP, a "<reference>-<hospital>" folder each; the ones with no papers yet are named)) · *Catalog Management*: Product List
(`/bidding/products`: the medicines the robot looks for, by generic name, brand name and dosage,
with their stock in pieces not expired; read only, the team's word: only those columns), Hospital List (our hospitals), Assigned Persons · *History & Logs*: PhilGEPS History
and PS-PhilGEPS History (the finder's Everything found, one portal each). Her old My Opportunities,
Award Notices (PS-PhilGEPS), Abstract of Bids and Report Log have no page in the CRM yet: they join
her menu when built.
Its portal page counts the tenders found, the bids followed and the bids won in 30 days.
**The team's process (the bidding team, 2 Dec 2026), and how the app follows it.** "Aljean: finding
opportunities. Hazel and Angel: their designated hospitals. Jimmy and Aljean: backup. Jimmy: tracks
the abstract, delivery, receiving, the Lowest Calculated Bid, the NOA" and prepares the abstract and
the finishing papers for Mr. Yash (Yash Parmar, Export Coordinator). So Jimmy's account is **not**
cut back (the earlier "Jimmy reads only the results" plan is dropped). In the app:
- **Designated hospitals** (`/bidding/hospitals`, table `bid_hospital`, a change ends the old row):
  each government hospital or agency has its coordinator. Jimmy and the Sales Admin change it (the
  CEO and the Admin too); the team reads it. Only the bidding team can be picked.
- **Handing out:** a tender recorded or taken from the finder goes by itself to its hospital's
  designated coordinator ("Recorded, handed to Hazel (designated)"); with nobody designated it stays
  with whoever recorded it. Jimmy and the Sales Admin hand any tender to another of the team
  ("Handled by" on the tender, kept on its history): routing, or stepping in as backup.
- **My bids** (the tenders handed to me, not closed) and **Finishing** (after the opening: the
  abstract, the lowest calculated bid, the NOA, the delivery and its receiving, to the bill) are tabs
  of the tender list and links in the Bidding menu. Every one of the team sees every tender.
- Jimmy still approves the bid prices (the team's word: "for the meantime"; the team is asked).
- The team is the BID channel and whoever holds a seat in a Government Bidding box (the Sales
  Admin); not a title that only says bidding (the Hospital Division's Government Account coachees
  run their own tenders). Arron keeps the app.
- **Assigned persons (3 Dec 2026)**, as the team's old system had it: the page is "Assigned persons"
  (`/bidding/hospitals`): Aljean and Jimmy as back-ups on every hospital, each coordinator with her
  count, the hospitals with their other names ("Also:", table `bid_hospital_name`; the finder knows a
  hospital by any of them), Add hospital and Edit for Aljean and Jimmy. A hospital not on the list
  goes to the back-ups. The old list is brought over by a data step (rows 1 to 25 so far; 26 to 47
  still to be pasted), each hospital made a government hospital customer when it is none yet.
- **Only Aljean looks for tenders** (Jimmy as back-up): the finder and "Record a tender" are in their
  Bidding menu only; the coordinators have My bids. Angelica's and Hazel's MedReps menus have no
  Tenders folder ("they are all in bidding").
- **Not built, on the team's word:** sending the abstract to Mr. Yash ("ignore it for the meantime").
- **Open:** the list of which hospitals are Angel's and which Hazel's (the team has it; to be typed
  in on the page); what Arron does in the app.
Steps 2–5 above come into the Bidding app.

## 26. HR: moves and vacant seats (25 Nov 2026, on the `hr` branch)

Asked by the backend department; the full working is [HR-PLAN.md](HR-PLAN.md) step 4b. Built on
`hr`; merged to main on 25 Nov (pull request #6). **Aryan agreed to the covering rule on 25 Nov**
("Yes, keep it"), so it is his rule now, not only the team's.

**The rules.**
- The **employee ID** is the person's own key: it never changes and is never reused (unique per
  company, kept after they leave). The **email ID** belongs to the seat (`hos3@…`) and is handed to
  whoever sits there next; people keep signing in with it.
- Every sale keeps the email ID its seller used that day (`sales_order.sold_as`, shown on the order
  as *Sold as*), so a later cross-check can tell whose sale it was and move the credit.
- A team lead gives a vacant area to one of their own people until a day: **added work, no KPI**.
  The MedRep is credited only for their own main area; the vacant area's quota stays on its seat and
  the team handles it. A sale made covering counts for the vacant seat, per person for the lead
  above it that day (`covered`, `cover_lead_id`; `order_seat` in migration 0156; `soldFor` /
  `creditedTo` in `org/service.ts`), never the covering MedRep's own KPI or score. (Aryan, 25 Nov:
  "Yes, keep it".)
- A seat empty 7 days with nobody covering is flagged to its lead; 14 days, to the head and HR.
- HR moves someone (*Move* on HR's person page): to a vacant seat, as a transfer, promotion,
  demotion or lateral move, from a day up to three months ahead, keeping the old seat or not.
- Every move goes in HR's trail (`hr_event` kind `move`): seat taken, second seat, cover given and
  ended, a seat changed under its holder, leaving (from Teams & people too), with the seat and the
  email ID before and after.

**Where.** `/vacant-seats` (team leads under My team, HR's desk, the Admin panel), `GET
/api/org/vacant`, `POST /api/org/vacant/:seatId/cover`, `POST /api/org/vacant/covers/:id/end`, `POST
/api/hr/people/:id/move`; code in `org/vacancies.ts`, `org/service.ts`, `hr/people.ts`.

**Tests: the scenarios and how each is checked.** Auto = `apps/api/src/org/vacancies.test.ts`
(`pnpm --filter @2mg/api exec vitest run src/org/vacancies.test.ts`). By hand on the local demo:
Daniel leads NCR 1, Ryan is his MedRep, Helen is HR.

| # | Scenario | Expected | Checked |
|---|---|---|---|
| 1 | A lead has 5 areas, 2 vacant: who sees them | The lead their own team's; HR, the CEO, the Admin every one; a MedRep refused | Auto |
| 2 | Empty 7 days, nobody covering | Flagged to the lead; *Needs you*: "Vacant N days… give it to one of your people" | Auto |
| 3 | Empty 14 days, nobody covering | Flagged red for the head and HR | Auto (the flag); the head's view not tested |
| 4 | The lead gives the area to one of their MedReps | Their own people only, until a day; in the MedRep's HR trail | Auto; by hand: *Vacant seats* → *Give to one of my people* |
| 5 | Given to someone outside the team, or a MedRep handing out covers | Refused | Auto |
| 6 | The covering MedRep sells to the vacant area's customer | Counts for the vacant seat and the lead; not the MedRep's KPI or score | Auto; by hand: the order says *Sold as … · covering a vacant area* |
| 7 | The same MedRep sells in their own area | Still their own sale | Auto |
| 8 | Cross-check later | Each order keeps the email ID it was sold as and whether it was covering | Auto |
| 9 | The lead takes the cover back | Ends today; in the trail | Auto |
| 10 | HR moves someone (B2C to B2B) | Reason needed; at most 3 months ahead; HR and the Admin only; trail "Transferred to …, from …" with the seat and email ID before and after | Auto; by hand: HR → person → *Move* |
| 11 | After the move, their old sales | Stay with the old seat, with the email ID each was sold as | Auto |
| 12 | A move planned for a later day | The tree switches that morning | Not tested yet |
| 13 | Marked as left from Teams & people | HR's trail writes it, with the seats now vacant | HR's path in `hr/events.test.ts`; Teams & people's not tested |

Kept green after the change: `org/org.test.ts`, `hr/events.test.ts`, `team/team.test.ts`,
`orders/orders.test.ts`, `sales/sales.test.ts`, `sales/performance.test.ts`, `kpis/kpis.test.ts`,
`scores/scores.test.ts`, `checks/scale.test.ts` (130 people), `db/migrate.test.ts`. The screens are
type-checked, not yet clicked through in a browser.

**Not done.** The employee ID made compulsory (HR's *Missing* view lists who lacks one); a screen to
move past covered sales' credit to someone (the data is kept for it).

## 27. HR: documents, imports and reports (26 Nov 2026, on the `hr` branch)

Asked by the backend department ("we must have proper document exports… be ready to handle forms in
and out, import and export, and the generation of reports"), modelled on the documents part of the
ovio project; the full working is [HR-PLAN.md](HR-PLAN.md) step 4c. Migration 0160.

**What HR has now.**
- **Letterhead and numbers on every HR paper.** Each company's details (address, phone, email, TIN,
  foot line) in Company details, one tab per company; the registered name from `companies.ts`. HR's
  documents are numbered by kind and year (`COE-2026-00001`); leave and form printouts by their row
  (`LV-000123`, `OT-000045`).
- **Documents** (Documents & reports → Documents): certificate of employment (with or without the
  pay), clearance (the lead, Finance, Inventory and the Admin sign their part, HR last), memo, notice
  to explain (acknowledged and answered by the person). Kept as issued; voided with a reason, never
  deleted; every step in HR's trail. Everyone has Me → *My documents*.
- **Import & export**: People (masterlist), Leave balances, Holidays: download as is or a blank
  template; import with a column match, a test run that changes nothing, then save, each row saying
  what changed or why not. The payroll register also as Excel.
- **Reports**: ten (headcount, joiners and leavers, attrition, late/absent/hours, leave balances,
  leave taken, overtime, leave and forms filed, due soon, missing details), each with a company
  filter, Excel, and a print on the letterhead with who prepared it, remarks and signatories.

**Scenarios and how each is checked** ("Auto" names the test; run them with
`pnpm --filter @2mg/api exec vitest run src/hr/documents.test.ts src/hr/sheets.test.ts src/hr/reports.test.ts`):

| # | Scenario | Expected | Auto (test) | By hand |
|---|---|---|---|---|
| 1 | HR issues a certificate of employment for a GPI employee | Numbered `COE-2026-00001`, on Getmeds Philippines Incorporated's letterhead, "has been employed … as … since …", the purpose they gave | `hr/documents.test.ts` "a certificate of employment…" | HR → Documents & reports → Documents → *New document* |
| 2 | A certificate with the pay, then the person gets a raise | The paper keeps the pay of the day it was issued | same | — |
| 3 | A paper was made wrong | *Void* with the reason: it stays listed as Void, its number is never reused, HR's trail writes both | same | Open it → *Void* |
| 4 | A colleague opens someone's certificate; a seller tries to issue one | Refused | same | — |
| 5 | A notice to explain: the person acknowledges, then answers | *Waiting* → *Received* → *Answered*; HR is told; their signature in *Received by* | "a notice to explain…" | Sign in as the person → Me → *My documents* |
| 6 | A clearance: each desk signs its part, HR last | The lead, Finance, Inventory and the Admin each sign only their own part, with a note of what is still owed; HR only once the others signed; a second open clearance for the same person refused | "a clearance…" | Finance, Inventory, Admin, the lead open it from their alert |
| 7 | A leave or form printout | Its number (`LV-000123`, `OT-000045`) and the employer's letterhead with the address and TIN from Company details | "leave and form printouts…" | Approved leave → *Print* |
| 8 | The masterlist downloaded and brought straight back | Every row says *Nothing to change* | `hr/sheets.test.ts` "the exported masterlist…" | Import & export → People → *Download*, then *Import* the same file |
| 9 | An import with mistakes | The test run changes nothing; *Save* keeps the rows that pass; each other row says why, by its line (no such person, "someday" isn't a day, the ID is one person's and the email another's) | "an import: a test run changes nothing…" | Import a file with a wrong date |
| 10 | Opening leave balances from the old system | One adjustment per kind reaches the days left, with the reason; the same file again: nothing to change; 7.3 days refused (half-day steps) | "leave balances…" | Import & export → Leave balances |
| 11 | Holidays from a sheet | Added once; the same day and name again is left as it is | "holidays…" | Import & export → Holidays |
| 12 | The payroll register as Excel | The same headings as the CSV, the people, a total row | `hr/payroll.test.ts` | Payroll → a month → *Excel* |
| 13 | Every report | Runs on the demo company; the total row adds the rows up; a company filter narrows it (and its letterhead); Excel has the title, the period and the same rows | `hr/reports.test.ts` | Documents & reports → Reports → any → *Excel* / *Print* |
| 14 | Due soon | A probationary person's month-3 review and a birthday in the next 30 days are listed | same | Reports → *Due soon* |
| 15 | A seller tries the reports, a download or an import | Refused | `hr/reports.test.ts`, `hr/sheets.test.ts` | — |

Kept green: `hr/print.test.ts`, `hr/payroll.test.ts`, `hr/people.test.ts`, `hr/leave.test.ts`,
`hr/forms.test.ts`, `hr/leave-credits.test.ts`, `hr/holidays.test.ts`, `hr/events.test.ts`,
`hr/attendance.test.ts`, `points/points.test.ts`, `checks/scale.test.ts` (130 people),
`db/migrate.test.ts`. The screens are type-checked, not yet clicked through in a browser.

**Not done.** A person asking for their own certificate on the CRM; the government reports from
payroll (SSS R3, PhilHealth RF-1, Pag-IBIG MCRF, BIR 2316, alphalist); Getmeds Philippines' address
and TIN are for the Admin to type in Company details.

## 28. Several companies on one server: Bishnoi One's control panel (26 Nov 2026)

Aryan, 26 Nov: "we need to make it multi company … each organisation its own ID and password …
GetMeds and 2MG, everything of theirs is separate, people separate, revenue separate, so each its
own cluster." Agreed the same day, with his teammate's points: an Org ID of six digits, the email
domain tied to the company, the company's Admin adding its people, a one-time password; "just keep
the inventory" for GetMeds.

**The rules**

- **Each company's data is in a database of its own**: its people, customers, stock, orders and
  money. Nothing of one company can show in another, by mistake or by a bug: the code under a
  request is given only its own company's database. One website and one server for all, so one
  update reaches every company.
- **The list of companies** is one more small database (`bishnoi_control` on the same Postgres;
  `apps/api/migrations-control`): each company's **Org ID** (six digits, made at random, never
  changed: its account number with us), its name, its **short code** for documents (2MG, GM), the
  **email domain** its people sign in with (2mginc.com, getmeds.ph), and where its data is.
- **The company's login ID**: the one Aryan types for it in the panel (26 Nov: "I give it an ID myself
  and a one-time password they change"), an email on its own domain: **2MG's is `info@2mginc.com`**
  (his word, 26 Nov), set once by the server when the list is first made (`HOME_COMPANY_LOGIN`).
  It is its first System admin's login and opens all its apps; the domain after the @ is the one all
  its people sign in with. Never made up: an ID, email or password is never chosen by the code.
- **Signing in**: a person's own login ID with their company's domain after the @, and their own
  password (`hos1@2mginc.com`, `info@getmeds.ph`). No shared company password. The browser then
  remembers the company, so a login ID typed without the @ is that company's (else the first's):
  2MG's people sign in exactly as before. One company at a time in a browser.
- **The first company is the server's own database**: 2MG Inc., `@2mginc.com`. The tender robot is
  its. **Each company has its own Facebook pages, mailboxes and websites** (Aryan, 26 Nov: "2MG and
  GetMeds each have their own"), connected by its own Admin under Online pages & mail: the server
  reads every company's on its timer (a paused one's wait); Meta's one webhook goes to the company
  that connected the page it is for (a page nobody connected waits at the first company's); a
  website calls `/webhooks/store/<Org ID>` (the first company's keep `/webhooks/store/2mg`), as its
  Channels page shows; every email it sends by itself goes from its own mailbox. Links a customer
  or a new person opens without signing in (a quotation, the welcome link) name their company
  (`?org=`), and a request to join goes by its email's domain.
- **Our control panel** (`one.bishnoi.ai/control`; `/admin` is each company's own Admin pages): only
  for the people who run Bishnoi One, on logins of its own that are no company's: a short login ID
  (no email) and a password of 8 characters or more; **no phone code** (Aryan, 26 Nov: "remove it";
  until then 12 characters and the authenticator app's code every time). Five wrong tries lock it
  for 15 minutes. The first panel login is made with the setup key the server writes in its log
  while there is none (a new key at every start until then); after that the key is gone.
- **Adding a company** (in the panel): its name, short code and login ID (an email on its own domain,
  not Gmail or the like). The panel makes its database, its company tree (one box per sales channel),
  and its first System admin on that login ID with a one-time password, shown once for Aryan to give
  them; they choose their own password at the first sign-in and add their people. It can **start with a copy of another company's medicines,
  prices and stock**: the warehouses, medicines with their SKUs and prices, every batch, and what is
  on each shelf today as opening stock (one receipt per batch and warehouse by its Admin, so each
  shelf equals its log). No orders, invoices, money, customers or people come across. From then on
  each company's stock is its own: a sale in one never takes a piece off the other's.
- **Changing, pausing, a new one-time password**: name, code and login ID can be changed (a login ID
  on another domain changes every person's sign-in domain: tell them first); a company can be paused (nobody of it can sign
  in or work; nothing is deleted) and resumed; its Admin can be given a new one-time password (their
  phone code, if on, stays on). 2MG is a company like the others (it pauses the same way; no
  label of its own: Aryan, 26 Nov). Every change is kept on the
  panel's own list of what was done.
- **What follows the company besides its database**: the domain its login IDs end in, its name
  until its Company details are saved (Admin panel), its code beside "Bishnoi One" in the frame and
  its name on the sign-in page, and the answers kept in memory for a while (each company's own).

**As built** (`apps/api/src/companies/`; `apps/web/src/control/`). On by `COMPANIES=on`; without it
the server runs one company exactly as before (the old site, the tests). Online the database user
must be able to create databases (Coolify's `postgres` can), and `SECRETS_KEY` must be set (it is:
the API needs it to start). Tested: 12 tests (two companies side by side, sign-in by domain, a
session of one company refused in the other, a paused company, the stock copy with every data check
green, the panel's setup, sign-in, lock and actions); the CI's real-Postgres check makes a second
company too. Tried on a copy of the local data: GetMeds added in about ten seconds with 282
medicines and 3,203,465 pieces, its Admin signed in by `@getmeds.ph`, its 19 data checks fine.

**Not yet (each its own step, on Aryan's word)**

- Live on one.bishnoi.ai since 26 Nov (change log 206): 2MG Inc. is the first company, Org ID 237227;
  Aryan set up the panel and added Getmeds Philippines Incorporated (GPI, Org ID 749607, @getmeds.ph)
  the same evening. Its Admin fills its Company details (address, TIN, and the invoice series before
  its first invoice) and connects its own pages, mailboxes and websites in its Online pages & mail.
- The daily backup (Coolify, the database's Backups, 18:00 UTC) copies only the first company's
  database (`postgres`): `bishnoi_control` and each new company's `co_<Org ID>` must be added to
  it (Aryan's yes first: it is a server setting).
- Emptying the dummy data Aryan asked to clear (26 Nov: "empty all the data, just keep the inventory
  … 2MG's too, those were dummy orders … keep the leads and enquiries in 2MG"): what goes is listed
  for his yes first; nothing is deleted before.
- Inside each company everything is its own since 26 Nov night (change log 212, 228): no choice of
  company on an order, an invoice or a person. The tender robot stays with the first company; a
  person in both companies signs in to one at a time. Which
  Facebook pages and mailboxes move from 2MG's to GetMeds's is Aryan's to say (each is connected
  in its company's own Online pages & mail).

## 29. Office or field: each seller's seat is one or the other (26 Nov 2026, built)

Asked by the backend developer: split the sellers into those who stay in the office and work by
phone, and those who go out and visit. Agreed and built the same day (on the `medrep` branch).

**The rule.** Every seller's seat (their login ID) is either **Office** or **Field**, never both.
A person is never both at once: to change, HR moves them to a seat of the other kind (section 26's
move, with its reason and trail), and the new seat brings its own screens. The CEO or the Admin
sets a seat's kind in Teams & people (Change the seat → Works); the holder's HR trail says so.

| | **Office** | **Field** |
|---|---|---|
| Who today | MD Telesales (Oncology), TeleSales Anesthesia, Online (B2C CHC), B2B CRR, the Sales Admins | Rx CHC (visits doctors), Hospital CHC (visits hospitals), B2B NBD if they go out |
| Works by | Phone, Messenger, email: patients, doctors and hospitals | Visits, the visit plan, the calendar |
| Their screens | Calls to make today, refills due, enquiries, orders | Today's route, visits to log, field expenses, orders where the team takes them |
| Not on their screens | Visits, the route plan, field expenses | The call desk |

**Decided (26 Nov):**
1. **Who places the order stays as each team works now.** In Rx the field CHC places none (MD
   Telesales take them); in the Hospital Division the field CHC places their own; Online and B2B
   place their own.
2. **The sale counts for whoever takes and processes the order.** In Rx that is the office
   (MD Telesales), not the field CHC who visited; the field CHC is scored on visits and doctors
   covered, as today.
3. **Both see the customer.** The field seller whose area it is and the office seller who calls
   them each see the customer, its orders and its visits.
4. **One seat, one kind.** No seat is both; the kind belongs to the seat, so whoever sits in it
   gets its screens. A person given another seat of the other kind changes screens with it.

**Built (26 Nov).**
- `seat.works` (migration 0163): office or field, a MedRep seat's only. Every MedRep seat was set
  as its channel works (`works_of_channel`: HOSP, RX, PAP and MT field; ONLINE, TS, B2B, BID and
  CLIDP office); a new seat takes its channel's unless the form picks one. `person_works(id)` reads
  a person's main seat's kind (else their channel's); the sign-in carries it as `me.works`.
- Teams & people: the seat form has **Works** (As the team works / From the office / In the field);
  a change writes "Their seat now works from the office" in the holder's trail.
- Menus (`withWorks` in `menus.ts`): an office seat loses the field folder (My day, visits, tour
  plan, expenses, samples) and "Log a call"; a field seat in a phone channel gets the folder before
  My numbers. A seat as its channel works keeps exactly today's menu.
- The API refuses an office seat its own visits, the field day's work, asking for and giving
  samples (`refuseOffice`, code `office_seat`): "Your seat works from the office: visits, the tour
  plan, field expenses and samples are for field seats."
- Customers: an office seller also sees the customers they took orders for; the customer page's
  head says "Visits: (the area's field seller) · Calls and orders: (the office seller of the
  latest order)".
- Tests: `org/works.test.ts` (4); `menus.test.ts` keeps every MedRep's menu as it was and checks an
  office Hospital, Rx and PAP seat lose the field's pages and a field NBD gains them.

**Not needed (26 Nov, the backend developer):** an account doesn't change kind; it is handed to
another person, who carries on. So no office call desk for a field team's account and no Home
cards by kind: each account keeps its team's screens. The Works box stays for setting an account
up right.

## 30. Finance: BIR & Tax in Books, and the fixes before UAT (26–27 Nov 2026, on the `finance` branch)

Built by the finance developer (zie1203) on top of Aryan's Finance desk and Books; Aryan answered
the questions on 27 Nov. Nothing is live until Aryan merges it; UAT runs on a test copy first.

**What Finance has now.**
- **BIR & Tax** in Books (Finance, the CEO and the Admin): the taxpayer profile (TIN, RDO, branch,
  VAT or Non-VAT), the tax codes (ATC), a **Readiness** check before filing (customers or
  suppliers with no TIN, old purchase pages outside the books, local suppliers with no tax
  withheld), the returns as BIR's own forms filled in (2550Q, 0619-E, 1601-EQ, 1604-E, 1702Q,
  1601-C from released payslips), the RELIEF / alphalist .DAT files, and each supplier's 2307.
  `FINANCE_BIR_ENABLED=false` hides it all. A **Starter chart** button adds any account the forms
  need that is missing (bank and GCash accounts, Advances to GPI, Retention Receivable, Bank Fees
  and Charges); pressed again it adds nothing.
- **A bill or an expense in Books** carries its BIR part: local or foreign supplier, purchase type
  (goods, services, capital goods, importation with its customs fields), VAT kind, the **VAT typed
  by hand** when it isn't a clean 12% (Meralco), and the tax code, which works out the tax to
  withhold on the amount without VAT. The bill prints its 2307.
- **Due payments → Mark paid** takes the customer's tax code (WC158, WC160, WC640, WV010) and the
  2307 number, a retention they keep (1%, to Retention Receivable), a penalty or other deduction
  with its reason, a bank fee the bank took off the deposit (to Bank Fees and Charges), and one
  **shared slip number** when one transfer pays several invoices.
- **Bank matching** finds the book's payment by the bank's reference number, also when the bank
  took a fee off the amount.

**Aryan's answers (27 Nov) and what was done.**
1. Merge for UAT, on a test copy first.
2. The Finance desk's **New bill** opens Books' bill form (the one with the BIR part) for Finance,
   the CEO and the Admin; Inventory keeps its own.
3. The expense's **Cost Centre** and the journal's **Company** offer only this company's own
   (Zoho's GetMeds and Cenevo choices came into every database). Earlier documents keep theirs.
4. **The typed VAT is the VAT in the books too**: the bill keeps its total, the typed VAT is
   spread over its lines and each line's amount takes the rest, so Tax Payable, the bill and the
   2550Q agree to the centavo (before, the journal kept the lines' 12%: ₱1,200 against ₱1,185.42).
   Aryan is confirming this with the accountant (question 42).
5. The old purchase pages (`/purchases/old`): Aryan is checking with Purchasing (question 39).
6. MedReps' expenses: **Visits › My expenses** is the one; approved claims go on to Finance for
   paying back (to build, question 40).
7. The live chart of accounts: Aryan checks live first (question 41).
8. **Accounts only from the chart**: a bill's lines, a supplier payment's Paid Through and a
   receipt's Deposit To must be accounts the chart has (any spelling; the chart's is kept), as
   expenses and journals already were. The forms suggest the chart's accounts, the most used
   first, so a new company's forms are never empty. A landed-cost bill's lines go to Inventory
   Asset as before. **Bigger amounts** (money columns past ₱21.47 million) widened to `bigint` in
   migration `0171_bigint_money.sql` on branch `feat/bigint-money` (with `::float8` casts and
   `100_000_000_000_00` Zod cap).
9. These lines in the plan: written by the finance developer.
10. A **BIR & Tax** shortcut on the Finance desk's menu (after Books), opening Readiness.

**Still found, not changed (the finance developer's check, 26 Nov):** the Finance desk's screens
and Books' Finance group are the same screens twice; two purchase systems (`/purchases/old` posts
nothing to the books); the field expenses' code exists twice (`field/` and `mr/`); Zoho's old
history sits beside the books (BIR never reads it); "sales" and "owed" are counted a little
differently on different pages; payroll's release posts no journal; tender bonds and retentions
are not in the books; Books has no second person approving (held off on purpose).

## 31. The Rx MedReps' screens on the HQ base (plan, 28 Nov 2026)

Aryan, 28 Nov: "align the Prescription business's MedReps' screens: does doctor dispense and
referral come or not; open every option in their sidebar, press every button, then plan what
repeats and what is extra, how the data flows to Javed's screens and the field visits, how a
MedRep's area is decided, which HQ they work in; then work on their screen. The organisation
chart (URO, Bone Care) is gone: the hierarchy is built on the Headquarters."

**Walked** as Marwin Dy (TAFT) on a copy of the local data (nothing pressed reached the real
data): every sidebar item and the buttons in each. Home (about 25 buttons), New order (all five
parts, a test order placed: Doctor order, one medicine, no prescription with the reason, payment
to follow), My orders, My doctors (put a doctor in Tier 1), My prescriptions, Patient care groups
(Enrol a group), All my customers (Add doctor), My day (Start working: where, which town, who
with), Pick whom to visit and the visit (objective, I'm here, met, outcome, close), Tour plan (a
day's window), My expenses, My samples & gifts (Ask for samples), My score, Sales performance, My
phone calls, Medicines & stock, Me (Leave & forms, payslips, documents, To decide, Complaints),
Messages.

**How the data reaches Javed** (seen on the copy): the test order (Source "Doctor order") showed
at once on his Home's Orders by person (TAFT: 1 order, Dispense 1, at Management) and on
Headquarters, TAFT → Doctor dispense (the doctor, 1 order, ₱20,000.40); a "Patient order referred by
doctor" with the doctor named, or a guarantee letter, goes to Referral; anything else to Others.
Marwin's Start working showed on Javed's Home (The field today: 1 started); visits go to Field
visits (Team today, Visits report). What is *sold* counts only from the invoice, after
Management approves.

**How a MedRep's area is decided**: by the HQ Javed puts them in (Headquarters → Change person).
The HQ's territory is their area; a customer they add joins that HQ by itself (the test doctor came
in as TAFT); their orders and visits count for that HQ. Moved to another HQ, they leave its
customers to whoever works it next. Not settable on any screen yet: the towns inside an HQ (empty
for every RX HQ); and the order form's Headquarter list is written in the code, copied from the
old hub (CEBU, COMMONWEALTH … TAFT, TMC ORTIGAS: no SL NORTH, SL SOUTH, CEBU NORTH or CEBU SOUTH).

**The old chart**: its boxes went on 27-28 Nov (PLAN 256); the one trace left, the empty "Uro &
Onco Care" channel row, is removed (migration 0171, only when nothing points at it). No screen of
the MedRep shows URO or Bone Care any more.

**What is wrong or extra** (to fix, one screen at a time, each shown to Aryan):
1. **New order's General part**: Sub-division says "MD Telesales" (MD Telesales is the Online desk
   now) and the Headquarter is picked from the code's old list. → The HQ is the MedRep's own, filled
   by itself (TAFT); no Sub-division for RX Business. Management's edit step reads the same.
2. **Source**: 13 choices, other channels' among them (Hospital PO, Distributor order, Bidding
   Order, B2C Order, Digital Marketing). → For an Rx MedRep: Doctor dispense (the doctor buys),
   Doctor referral (a patient the doctor sent: the doctor named), the guarantee letters, then
   Patient referred by a patient and Emergency purchase. A referral without the doctor named
   reaches no doctor's list on Headquarters (question 53).
3. **My prescriptions = Javed's TAFT**: it shows two totals; Javed, pressing TAFT, sees the two
   lists of doctors (referral, dispense) with each one's orders, value, pending and whole history.
   → The MedRep's page shows the very same lists for their HQ.
4. **Zoho-style names**: "RX | TAFT" on the Home and the order form, "RX | Marwin Dy" on Sales
   performance. → "TAFT", "TAFT · Marwin Dy" (no Zoho name on any screen).
5. **Names without their HQ**: Start working's "anyone working with you" and the visit's "Working
   with". → "NCL · Gienel Carlos".
6. **Small faults**: the Home's "Cancelled" tile opens all orders; My score's head says "Rx CHC ·
   Rx CHC"; My doctors says "No order yet" for a doctor whose order waits at Management; the Home's
   customers "See all" opens a second page also called My doctors, which says "the customers of
   these cities are yours" with no city named.

**What repeats** (proposed cuts; nothing lost, each thing one press away):
- The doctors are listed on three pages (four counted at first; My day's "KOLs" tile opens All my
  customers on its KOLs tab, the same page): My doctors (tiers), the Home's "See all" page (also
  "My doctors") and All my customers. → Keep My doctors and All my customers; "See all" and KOLs
  open My doctors (done 28 Nov, 286).
- The Home has two "My KPIs" (sales against target on top; the scorecard below, the same as My
  score), three order blocks (the day's invoiced orders, "My orders · Today", "Orders · Today") and
  two period pickers. → One KPI block (sales, with "Open my score"), one orders block.
- "Log a call" in the menu opens My day (the visits), while My phone calls has its own "Log a call"
  for phone calls: one name, two things. → The menu's says "My day".
- My day's tiles repeat the menu (Tour plan, My orders, Expenses, My KPIs…): kept, it is the
  phone's home, where the menu is folded away.

**Order of work**, each shown before the next: (1) New order's General part and Source (done 28
Nov, change log 283); (2) My prescriptions as Javed's TAFT (done 28 Nov, 284); (3) the Home's
repeats (done 28 Nov, 285); (4) the doctors' pages (done 28 Nov, 286); (5) names and the small faults (done 28 Nov, 287).

### 31.1 The doctor's HQ owns his sales (Aryan, 30 Nov 2026)

"The area, the Headquarter, is the main thing. Every doctor inside it, even if another MedRep takes
the order, goes to the account of the salesperson assigned to that HQ. A doctor sometimes sits in
two HQs: in one, that HQ's salesperson counts; in the other, the other one counts." The Online desk
keeps its own sales (Aryan's answer, 30 Nov).

- **Every order through a doctor** (his clinic buying, or a patient he sent) is the order of the
  person who holds his HQ's seat: "whose order it is" (`medrep_id`), its seat, its HQ, Division and
  channel; whoever took it stays as who placed it (`raised_by`) and still sees it. Their KPI, Sold,
  the board, Headquarters, Whose and their messages all follow from that.
- **A doctor in two HQs** (`customer_hq`, beside his own): the order names where he saw the patient
  ("Where he saw the patient" on the order form, `doctor_area_id`); left empty, the placer's own HQ
  when it is one of his, else his own. Management and the Admin give a doctor another HQ or take
  one off on his page ("Sits in", "+ Another HQ"), as they move his own HQ.
- **The HQ's seat empty**: the sale stays on that seat and, per person, goes to the lead above it
  (as a vacant area's sale always has), never to whoever took it.
- **Not moved**: orders placed before 30 Nov and Zoho's history keep their credit (nothing with
  history is moved). The Online desk's own sales stay its own.

## 32. Javed's two businesses: the master (Aryan, 28 Nov 2026)

Aryan, 28 Nov (with the sheet photo again, angry that I began renaming boxes and turning MD
Telesales into a sub-division): "**Javed; under him 2 businesses, RX Business and MD Telesales.**
RX Business: doctor dispense and doctor referral, the 2 ways they go to the doctors **in their own
area** and bring the business. **MD Telesales handle the Online desk's work, through our website
and Messenger.** Why are you changing names? What difference does the name make? What are you doing
with Division and Sub-division?" Nothing is renamed and no Division changes: the photo is the
structure (Javed → RX BUSINESS · Honey: the 11 HQs, "Prescription total"; MD TELESALES · Honey:
Rachelle Upao and Mary Jane Viñas, ON SITE, "PAP total").

This is the master for every screen of Javed, Honey, MD Telesales (Mary Jane, Rachelle) and the RX
Business MedReps; press every button and make each screen follow it.

| | RX Business | MD Telesales |
|---|---|---|
| Who | the HQs' MedReps (NCL, SL NORTH … ORTIGAS/TMC) | Mary Jane Viñas, Rachelle Upao (ON SITE) |
| Where | in their own area (their HQ and its towns) | the office |
| Work | go to the doctors and bring the business | the Online desk: the website's and Messenger's enquiries and the orders from them |
| How the business comes | the doctor buys from us (Doctor dispense) or the doctor refers the patient (Doctor referral) | from an online enquiry |
| Not theirs | the online enquiries | towns, field visits, tour plans, doctors' ways |

## 33. The order walk and the desks' audit (1 Dec 2026, night, Aryan asleep)

**Live first.** The map work (sections 9–12 of PLACES-PLAN.md) went live at 3976daa2: backup first (Coolify, 20:11 UTC,
43 MB), then the API (migrations 0180–0186 on both companies; data step "places-given": 2MG's 18 regions to the
Hospital Division and its 12 places to the Prescription Business, as on the local CRM; GetMeds untouched), then the
screens.

**One order, MedRep to delivered, on the copy, every desk pressed.** Gienel placed a patient's referral order (doctor
Test Dr. Tarlac Uno); Management checked the papers and approved (price and stock checked by themselves, invoice made
on approval, the new customer checked with it); Finance confirmed the bank transfer; Dispatch packed (the batch that
expires first, picked by itself), shipped with LBC and marked it delivered with the signed receipt; then a return
(10 expired tablets): approved as Management asked it, goods checked by Dispatch, credited by Management, money given
back by Finance. **The figures go up right at every step**: Gienel's own figures, Honey's and Javed's boards, the
Territory Map's sales of the City of Tarlac and the doctor's master all read ₱25,870.80, then ₱23,714.90 after the
credit.

**Found and fixed:**
1. A delivery address that is only the customer's town ("City of Tarlac, Tarlac") went to Dispatch: the new order
   now asks for the house, street and barangay.
2. The Ship window asked to match the phone and showed none: it shows the receiver's phone, else the customer's,
   and says when there is none.
3. "Customer & papers · Not checked yet" read as if the papers were waiting after Management checked them: it says
   "Customer not checked" (the customer's details are the part left).
4. A return for expired or damaged goods opened Dispatch's check on "Good: back on the shelf": it opens on "Damaged:
   write off" (Dispatch still picks).
5. Management's own return said "Ask Management" though it is approved as made: it says "Approve the return".
6. Dispatch's menu had Shipments beside the Home's On the road and Delivered (the same lists): the link left that
   menu; the page stays (the CEO's look at Dispatch opens it).
7. **Stock, automated** (Aryan's example): only 4 of 248 medicines had a low-stock level typed, so "Low on stock" and
   the purchase board's "to reorder" never spoke. Now a medicine with none typed reorders at 45 days of what was
   delivered over the last 90 (one rule, inventory/rules.ts `levelSql`, used by the inventory list, the medicine's
   page, stock news, the purchase board and the CEO Home). A level typed still wins. Zoho's past sales are not
   counted (their units may be packs or pieces): the level grows as the CRM delivers.

**Checked and right as it is:** price and stock checks are automatic; the invoice is made on approval; the money
account is remembered per way of paying; Management approving the papers checks a new customer too; a desk's
screen signs out after 15 minutes idle (the sign-in resets it).

**Decided on 2 Dec (Aryan: "you do all of it"):**
- Payment terms: "30 days", "45 Day" and "60 Day" left the list (the same as NET 30, 45, 60); an order that says
  them keeps its words and its days.
- The medicine picker shows only the offers this buyer can get: their own kind's and everyone's.
- The order journey draws only the order's own lane (letter, Senior / PWD, or regular), its name on top.

## 34. Admin, HR and the CEO: who does what, acting through an account, the log, one org chart (plan, 29 Nov 2026, on the `hr` branch)

The backend developer, 29 Nov: "Admin with the authentication, security, and the system's technical processes; HR holds people
and employee IDs and things inside the system because they are the one handling it"; the CEO sees things inside the business.

**Who does what**
- **Admin**: sign-in, security and the system's technical side. Makes each **account as an empty shell** (a login, its password,
  two-step sign-in), blocks and unlocks accounts, ends sessions, sees who signed in from where; the company's details, online
  pages and mail, the desks' shared password, data checks, slow screens, the companies on the server; reads the whole log.
  Does no people work as itself.
- **HR**: the people and everything about them inside the system. Adds the person with their **employee ID**, **pairs** them
  with an account shell (and hands an account from one person to another), gives the **position and the place in the
  hierarchy** by the org chart, and is the **only one who builds teams and seats**; moves, leavers, coming back, records,
  attendance, leave, payroll, documents.
- **CEO**: sees the business (reports, figures, the company tree, the log), look only; targets, prices, yes or no on asks
  for people.

**Acting through an account (the borrowed power)**: "like using the power of HR, borrowed, but still with your identity in it".
1. The Admin signs in to its own account; on the org tree it opens any account's screen (HR's, Finance's, a MedRep's).
2. It looks only, as today; a bar says "Admin (name) looking as (account)".
3. To change something: **Act as (account)** and the Admin's **own password again** (and its two-step code when it has one
   on). The account's password is never asked.
4. The acting session ends at the first of: a day; **15 minutes idle** (no press, typing or scroll; the page loading or
   refreshing itself doesn't count); going back to the Admin's side; signing out or closing the browser. Then it is look only
   again; acting again asks the password again.
5. Everything done in it is written with **both names**: done by the Admin, through the account.

**The activity log**: every change and every security event, in one list nobody can change or delete (the Admin neither):
when (to the second, Manila), who really did it, through which account (or their own), what, on which record (a link),
before and after, from where (device, IP), and the session it was in. Sign-ins and sign-outs, wrong passwords, two-step on or
off, every look and every acting session (its start, its end and why). The orders', money's and stock's own logs stay and
show in the same list. The Admin and the CEO read all of it; HR the lines about people. Filter by person, account, day,
kind, session; export.

**Two-step sign-in is not required** (29 Nov): it stays each person's own choice, with a reminder that stays (a note on Home
and in the account menu, a button to turn it on) until they do.

**One org chart**: today the same chart is shown and changed in six places (the Company tree, Teams & people, the old Company
chart, Vacant seats, HR's Positions, HR's People moves). One **Org chart** page becomes the only place it is changed (HR's,
or the Admin acting through HR); every other place reads the same chart and only shows it. Dragging works (today it is built
but switched off, and people and seats can't be dragged): a person onto a vacant seat, a seat to another team (with its
customers and sales), a team under another, an account onto a person (pairing). Each drop asks its day and reason
(transfer, promotion, handover) in a short box, is written in the log, and can be undone for a few seconds. Search the whole
chart; "no seat yet" and new joiners in a side list to drag from; on a phone, a "Move to…" button.

**Order of work**: (1) the activity log, with who and through whom; (2) acting through an account: password again, 15
minutes idle, a day at most; (3) the split: the Admin's account shells and security, HR's people, employee IDs and the org
chart, the CEO looking; (4) one org chart with dragging; (5) the two-step reminder; (6) the tests (the 130-person one and
the acting ones) and this plan kept current.

## 35. Who reaches what, the whole company: the access audit and the fixes (plan, 1 Dec 2026, on the `hr` branch)

A read-only audit of every role, on 1 Dec, covered what the server lets each role do, what each menu shows and what each
person can do for themselves. It found the split of section 34 only half done in the server: the menus hide things, but
the server still lets some roles do them. A hidden button is never the guard. This section is the fix, in order.

**Decided (the backend developer, 1 Dec)**
1. **HR is never Admin or CEO.** Only the Admin starts the HR and CEO accounts (its Create account's starting role, change
   log 350). HR can't give a seat the role of Admin or CEO, can't change a seat to one, and can't move anyone into one;
   HR doesn't make logins or passwords at all (the older "add a person with a login" way closes; HR pairs a person with an
   account the Admin made).
2. **The Admin does it all, but only through an account.** As itself the Admin keeps sign-in, security and the technical
   side (section 34). Every business or people change (an order, a payment, a bill, a price, stock, a return, a bid, a
   person) it makes by viewing as the account whose work it is and acting through it with its own password again, logged
   with both names. This already works for every account, not only HR's. So the Admin comes off every business "who may
   change" list in the server: orders (place, approve, decide), Finance (invoice, payments, refunds), Books (purchase
   orders, bills, supplier payments, journals, locking, bank), Inventory (stock, medicines, prices, requests), Dispatch,
   customers (add, check, credit), returns, tenders' bid prices, chains' listings, points, the field's rates and plans,
   samples, desk shifts, the scores' month, and accepting sign-ups (that one becomes HR's: the joiner is a person).
3. **The CEO looks and makes reports.** The CEO keeps its own few decisions (targets, prices, yes or no on asks for people)
   and loses every other change: Books (journals, expenses, refunds, locking, the bank), complaints,
   samples, medicine requests, the area naming, giving places and who approves what. The CEO's app folders show approval
   lists read only.
4. **No more desks' shared password: each person opens the desk with their own sign-in.** Today the common password opens
   Management's, Finance's or Dispatch's screen as the desk's lead, so everything done there is written under the lead,
   whoever sits there. Instead: the person signs in once with their own login ID; the browser keeps that sign-in (the same
   kept sign-in as every other app, never read or copied by the screens); the desks they may work at show in their app
   switcher and open with one press, no second password. The server checks on every call that this person may work at that
   desk, and writes everything under their own name. Who may work at which desk is HR's to set (their seat, or a desk added
   to the person). On a shared computer the next person uses the account switcher at the top right; a desk sign-in still
   ends with the working day. The common password, its Admin panel setting and its sign-in box go once every desk person
   has their own login. (This replaces Aryan's 27 Nov rule bringing the common password back: Aryan to be told.)
5. **The Admin is not on the payroll**: a system login. It gets "Me" for leave and forms, no payslip.
6. **Who approves what is HR's** (it decides who signs off which Division's work, a people setting), on HR's menu; the CEO
   reads it.

**Private things (recommended, 1 Dec)**
- **Photos stay open to everyone signed in to the company** (decided 1 Dec): a photo is not private like pay, and the
  company directory in "Me" shows each person's photo to every employee. Signed-out visitors never see one.
- **Leave papers**: Management may open any leave's paper (a medical certificate) because of one extra line that lets the
  Management role through. Management keeps seeing who is on leave and when (it plans the desks) but not the paper; the
  paper is the person's, their lead's and HR's.
- **Pay and personal records**: looking as someone never opens pay or personal records, **except for the Admin**, who
  sees everything it views (changed 1 Dec by the backend developer: "I'm admin, I'm able to see it all"); a change still
  asks for the Admin's own password first (logged).

**People who leave (recommended)**
- **The Admin gets Block and Unblock** on Accounts: stops the login at once and ends every open session, the person's own
  and any where they were viewing as someone. A blocked login can be closed for good (kept, never deleted).
- **HR's "Leaving" can be set ahead**: HR enters the last day; that night the login is blocked and every session ended by
  itself, the seats end and the record says left. HR can still do it today for someone who has gone.
- **Every session goes**, the "viewing as" ones too (today only the person's own go).
- **The CEO can leave**: the Admin starts the new CEO account; HR marks the old one left. **The last Admin can't be marked
  left or blocked** while it is the only one.

**Joiners (recommended)**
- Today an account the Admin made disappears from HR's joiner form once HR opens People: opening People (or anyone opening
  their profile) gives every account an employee record, and an account with a record no longer counts as empty. Only a
  person paired by HR gets an employee record; an empty account never does. Accounts that already lost their place get it
  back. A test opens People between making the account and pairing it.
- The HR and CEO accounts the Admin starts get their seat from HR's Org chart (fill the seat with that account).

**"Me": every employee's own corner (the employee portal)**
- Keep: My day (clock in and out), Leave, Forms, Payslips, Documents, Profile, Password, Two-step sign-in.
- Add: **My attendance** (my month), **My schedule**, the **Holiday calendar**, **Ask HR for a paper** (certificate of
  employment and the like; HR makes it, it lands in My documents), a **Company directory** (name, position, team, work
  phone, photo; nothing private) and **Announcements** from HR.
- The CEO and the Admin get "Me" too (leave, forms, attendance fixes); payslips for the CEO when on the payroll, never for
  the Admin.

**The menus, one place for each thing**
- **Admin panel**: Overview, Accounts (with Block), Sign-in history and open sessions, Data checks, Slow screens, the
  activity log, Online pages & mail, Me. Off it: Calls, the Territory Map, Messages' To decide and Complaints.
- **HR**: about six folders instead of 18 links: People (joiners, moves, leavers, sign-ups, desks each person works at),
  Org chart (with Who approves what), Time (attendance, schedules, holidays, fixes), Leave, Pay (payroll, register, rates),
  Documents & reports.
- **CEO**: about eight top lines instead of about 24: Home, Reports, Company tree, Targets, Prices, Asks for people, Apps
  (read only).
- **Finance** splits in two: Finance (the day's money) and Books (accounting). **Inventory** gets a Home. **Regulatory**
  gets Complaints in its own menu.
- **Repeats go**: "Visit reports" and "Visits report" become one; Company → Map goes (the Territory Map stays); Medicines
  has one name; Samples & gifts one link; the Head of Rx's three customer lists and two refill links become one each; the
  Books pages that copy Finance's go; old purchases and old suppliers stay only as history, not in a menu.

**Order of work**: (1) the holes: HR never Admin or CEO, the Admin and the CEO off the business change lists, photos, leave
papers, looking never opens pay; (2) leaving and blocking; (3) the joiner fix; (4) desks opened with one's own sign-in, HR
setting who works at which desk, then the common password gone; (5) "Me" for everyone, the CEO and the Admin too; (6) the
menus, Who approves what on HR's; (7) the 130-person test checks every role's changes against this section, and this plan
kept current.

## 36. Accounts, users and roles (plan, 1 Dec 2026, on the `hr` branch)

The backend developer, 1 Dec: "the accounts must be one only… we could just add roles right?" The full design, with
the tables in SQL, the keys and rules the database enforces, where each column moves, the fill from today's data and
the way back at each step, is **[docs/ACCOUNTS-DESIGN.md](ACCOUNTS-DESIGN.md)**. In short:

- **`person` stays the users table** (who the person is, and their job from the seat and HR).
- **`account`, new**: the login, at most one per person (unique `person_id`): own login ID that stays when the person
  changes seat, password, lock-out, status active, blocked or closed.
- **`role`, new**: the list of roles kept once (it replaces four copies of a check constraint); `seat.module` points at it.
- **`account_role`, new**: the roles an account holds, granted by a seat or by the Admin, ended rather than deleted; the
  database refuses a seat granting CEO or Admin.
- **`session.role`**: each sign-in works as one of the account's roles, so the server's role checks stay as they are.
- Nothing built yet; four decisions are open (section 9 of the design).

## 38. A business's quotation, then its sales order (7 Dec 2026, built)

Aryan, 7 Dec: "for a B2B bulk order (say a big hospital) the customer first sends what they need; we write back our
quotation with our rates; they approve it or ask for the rate to go up or down; then it becomes an order (sales order or
purchase order, I don't know which) and its work goes forward; I think through Inventory. Check whether the system has it.
Build it well; it connects in many places." (Sections 36 and 37 are the team's, on their branch.)

**What was there.** Only the Online desk's case had a quotation (one version, for a patient's enquiry; no answer from the
customer kept, no PO). The old hub had none for businesses, and nobody used Zoho's estimates. A field or B2B seller went
straight to the order form.

**The words.** What we send is our **quotation** (QT-000001…). When the customer agrees it becomes our **sales order**
(the order line's own order, 2MG-…). The customer's own paper is **their purchase order**: its number and its file are
kept on our sales order. (A purchase order of ours is what we send to a vendor: Inventory's purchases, section 17.)

**The road.**
1. *They ask.* The seller opens **Quotations → New quotation** (or the customer's page → New quotation): the customer
   (a business: hospital, clinic, drugstore, distributor, government, a doctor's clinic; never a patient, whose quotation
   is written on their enquiry), what they asked for in their words and their reference. Their file (a photo or PDF of
   their list) is attached on the quotation's own page, under "Their papers".
2. *Our rates.* A line per medicine: pieces, the buyer's list price filled by itself, our rate beside it. The order
   form's own price rules (section 18): a rate that isn't the list's needs its reason; a free line says why; an offer's
   free pieces come by themselves. Each line shows what is free to sell today and "short by N" when the shelf can't
   cover it. The last day the rates hold (15 days unless changed), payment terms, where it is delivered, a note.
3. *Sent.* Print / PDF (the sales order's own paper, headed Quotation, with "Rates valid until"; pieces an offer gives
   free are named on it, "(Free: Christmas offer · Buy 1 Take 1)"), then **Mark as sent**
   with how it went (email, Viber, WhatsApp, Messenger, SMS, printed, told). A sent version is never changed again.
4. *Their answer*, written by the seller: **accepted** (their PO number, typed then or later), **asked for another
   rate** (what they asked, in words), or **refused** (why). No answer by the last day: it shows as "No answer · rates
   ran out" and comes back to the seller's To do.
5. *Another rate.* **Make a new version**: the same form, filled; version 2 (3, 4…) is a new draft. Every earlier version
   stays as the customer saw it, with when it was sent and what they answered, and prints as it was ("Replaced").
6. *Accepted.* Their purchase order's number and file go on the quotation. **Make the sales order** opens the order form
   filled from the quotation: customer, medicines, pieces, rates and their reasons, PO number, payment terms, address,
   note. Nothing is typed again; the seller adds only what an order needs (date needed, source, remarks). On placing,
   the quotation's files go onto the order by themselves (their PO as the order's PO paper), the order says "Made from
   quotation QT-… (version n)", and the quotation says "Sales order made" with the order's number. One quotation makes
   one order. **If that order is cancelled or taken back**, the quotation reads "Accepted" again (never "Sales order
   made · Cancelled"): it is back on the seller's To do and menu count, its pieces count as quoted again on the
   medicine's page, and it can get a new order, a new version, or be cancelled. The order form does not ask for the PO
   paper again when it is on the quotation ("On the quotation: it comes onto the order by itself").
7. *From there it is an order like any other*: Management approves (its price check says "Priced as the customer
   accepted on quotation QT-…", or plainly that the lines are no longer the same), stock is held, Finance invoices,
   Dispatch ships, the money is collected. The sale counts for the seller when it becomes an order, as today; a
   quotation counts for nothing in sales or KPIs.

**Rules kept, none new.** A rate under the list follows section 18 as it is: the seller writes the reason, and
Management decides when the order comes, approving or sending back the price as on every order. Aryan, 7 Dec: no step
of its own for a quotation ("put it in the process already built"; question 78, change log 378).
Payment terms are the customer's and the order form's own. VAT is inside the rates as on an order; a senior's or PWD's
price is a patient's matter and is not on a quotation. **A quotation holds no stock**: pieces are held when the order is
placed (the medicine's page says how many pieces sit on open quotations, "not held", so Inventory can buy ahead).

**Who.** Writes and works one: whoever places orders (the sellers; a lead or head for their team, as the seller would).
Reads: the seller their own, a lead or head their team's (the team switch), Management, the CEO and the Admin all.
Finance, Dispatch and Inventory have no quotations page: they meet the quotation as a line on the order, and Inventory
as pieces on the medicine's page. The server checks each of these on every call.

**Where it shows.** *Quotations* in the menu right under the orders link, for those who sell to businesses and their
leads and heads, with the count of what waits on them (drafts, another rate asked, accepted with no order yet, rates run
out); it equals the page's To do tab. Management and the CEO's Orders app have Quotations to read (it opens on All).
The page's tabs: To do · With the customer · Sales orders made · Refused or cancelled · All, each count the rows it
opens. The customer's page has a Quotations block above its orders. The order's page names its quotation. Data checks
(Admin panel): a quotation's versions run 1..n with none missing, an answered version was sent, an ordered quotation
points at one order of the same customer.

**Built as** its own tables (`quotation`, `quotation_version`, `quotation_file`, `quotation_event`; migration 0202)
beside the order line, not inside it: the order only gets a `quotationId` when placed (`quotations/link.ts`), so it fits
the team's version of the order code too. Nothing is deleted: a quotation is cancelled with its reason, a file taken off
is kept.

## 39. Reports: one place, every row opens, the report maker (7 Dec 2026, built)

Aryan, 7 Dec: "work on the CEO's screens, specially Reports. They are not easy to understand, not easy to reach, I
can't tell what is where. 'Top customers this month': I open it and it starts in the middle, I have to scroll up; I click
the first customer and learn nothing, his whole record should open. Many like it. Did you remove any reports? Things feel
missing. The CEO's left menu is odd and messy. Open Zoho's reports (Create New Report; Sales by Customer, More Filters),
understand it fully, and build it better than Zoho in ours."

**What was wrong (walked as the CEO, every link pressed).**
- A page opened where the page before had been scrolled to, not at its top.
- Rows, names and numbers on most reports opened nothing: Top customers, the Home's bars (medicines, sellers,
  customers, orders by step, customers by kind), the Target sheet, the huddle, the B2B and CLIDP team cards, the money
  reports' tables.
- Reports sat in four places (the Reports group, a "More" page, the Reports app, Finance's Financial reports), under
  different names for one thing ("Customers report" in the menu, "Customers" on the page, "Top customers" on Home).
- **Nothing was deleted, but much was hidden.** On 1 Dec the team's rebuild of the Finance menu put Finance's pages in
  five folders (Sales & Collections … Accounting & BIR). The CEO's menu showed a folder inside a folder as one dead
  link, so Financial reports, Invoices, Money received, Chart of accounts, Journals and the rest could not be reached
  from the CEO's menu. That is why reports felt missing.
- The CEO's menu repeated itself: a second Customers folder with the same four links, a History folder for one page.
- No way to make a report of one's own: only the fixed ones.

**Built.**
1. **All reports** (`/reports`, first under Reports in the CEO's menu): every report the person opens, in one list,
   in groups (Sales, Customers, Money, Stock & buying, Field & people, Tenders, Taxes & accounts, Office, Before this
   CRM), with a search that goes by the words that matter ("top customers this month" finds Top customers), a tab per
   group, a star to keep a report at the top, and the reports kept from the report maker. A report that was listed
   twice is listed once. The old CRM's reports are one line at the foot.
2. **Every page opens at its top.** Back still returns to where the person was.
3. **Every row opens what is behind it**, the whole row and not only the name, and each opened page has its Back:
   a customer opens the customer's page (who they are, who looks after them, every order, medicine, invoice, payment,
   visit and file); an order, an invoice, a medicine, a visit, an enquiry, a purchase order, a supplier each open their
   own page; a seller opens the Person report (CEO and Admin); a channel opens its team; a number that counts a list
   (Home's "Orders this month, by step", "Customers by kind", a group in the report maker, a city, a branch, an online
   source) opens that list, and the list's count and total equal the number pressed.
4. **The report maker** (`/reports/new`, "Create a report"): ours, from our own data, nothing from Zoho.
   - Report on: orders, medicines sold, invoices, payments received, customers, medicines & stock, field visits, leads
     & enquiries, purchase orders.
   - The days: today to all time, or picked days; which date counts (ordered, approved, delivered…); compare with the
     days before or the same days last year (each tile and each group says its "before" and the change).
   - Group by one thing, then by a second (customer, seller, kind, city, Division, channel, headquarter, medicine,
     category, step… or a date by day, week, month, year), with a bar chart of the first twelve.
   - Columns: tick any field, put them in order. Filters: any field, the comparison that fits it (is any of with the
     values that are in the data and how many rows each has, contains, more than, between, before, is empty…), all of
     them or any of them.
   - Sort by any column; totals under the table; a grouped row opens the list behind its number.
   - Save under a name: for me only, for the desks ticked, or for everyone who can make reports. The maker changes or
     removes it; the others open it and may save their own copy. A removed report is taken off the lists, not deleted.
   - CSV, Excel (every row, not only the ones shown) and Print.
   - The choices are in the page's address, so Back from an opened record brings the report back as it was.
   - 25 ready-made reports made with it are on All reports ("Can be changed").
5. **The CEO's menu.** Reports: All reports, Create a report, Top customers, Sales by channel, Sales performance, Calls,
   Person report, Speed. A folder inside an app's folder is shown as a folder (Finance's five, with Financial reports
   inside Accounting & BIR). The repeated Customers folder and the one-page History folder are gone from the menu;
   every page they held is still reached (a test checks that every page of every app is in the CEO's menu).
6. One name for one thing: "Top customers", "Sales by channel", "Channels against their targets", "Person report" say
   the same in the menu, on All reports, on Home and on the page.
7. Management and Finance have an **All reports** link too (Look up; Accounting & BIR).

**Interim defaults (mine, change on Aryan's word).** Who makes reports: CEO, Admin, Management, Finance; a seller and
the other desks are refused by the server on every address. Field visits and enquiries: CEO and Admin only. Purchase
orders: CEO, Admin, Finance. A report can never be shared with a desk that may not report on its source. The Person
report and a channel's team stay the CEO's and the Admin's.

**Not built, waiting for Aryan (question 79):** Zoho can email a kept report on a schedule. Ours does not send any.

**Where.** `apps/api/src/reports/` (`ask.ts` what can be asked, `builder.ts` the nine sources and the run, `routes.ts`;
migration 0203 `saved_report`, `report_star`), `apps/web/src/company/` (`reports-centre.tsx`, `report-list.ts`,
`report-maker.tsx`, `open-person.ts`), links added in `books/insights.ts`, `overview/company.ts`, `sales/`.

**Pressed (on a test copy with test visits and enquiries added), as the CEO:** all 81 reports on All reports, each from
the list, each at its top; the search, every tab, a star on and off; in the report maker every choice (each of the nine
sources and a row of each, the days and picked days, count by, both compares, group by and then by, the Columns window
with search, tick, up, down, off, the usual ones, cancel; the Filters window with each kind of comparison, all and any,
the missing-value message, off in the window and off on the page; sort; a grouped row to its list to an order and back
twice); save for me, for a desk, for everyone, the empty-desk message, save the changes, save as a new one, remove with
its yes and no, the removed report's old address; CSV, Excel, Print; Home's five cards and each number against its list
(orders by step 27+19+11+11+10+9+4 = 91, customers by kind 181); the Target sheet, Sales by channel, Channels against
their targets (a channel opened, a person, a customer, a medicine, the month before), the huddle, B2B team, CLIDP,
Sales performance; all 28 pages in Finance's five folders. **As Management:** its menu link, its 33 reports each
opened, the report the CEO shared (opened, its list, an order, save as its own only). **As a seller:** refused on the
report maker, a kept report, Top customers and the Person report. **As Finance:** its menu link in Accounting & BIR, its 51
reports each opened, the report maker with its seven sources and purchase orders; it does not see the report shared
with Management only.

## 40. The CEO's Home: the useful first, the sales chain, clear sections; All reports by business (7 Dec 2026, built)

Aryan, 7 Dec, on section 39 as delivered: "it still isn't good; you didn't put life into it. Look at Home: it is as it
was, on top this big 'who is where'. My data is scattered, it doesn't show properly, I can't tell what the most useful
things are; who bought the most is far down in a small box. Think practically. Who is whose head, whose MedRep brought
how many orders, from where: a whole chain is formed, none of that is there. We can't make out proper sections: how many
hospitals are under us, how many doctors, how many orders, which stock is where. On Reports too it isn't clear: on top
you wrote All, Starred, Kept reports, what is that? The business under Javed, under Vanessa, isn't clear. CRR, NBD, all
of it should be in one chain. Now everything is scattered." My miss: section 39 fixed Reports and left Home as it was.

**Home, top to bottom** (`apps/web/src/company/ceo-home.tsx`, the new parts in `company/chain.tsx`). It was 13 parts
with the 900-pixel "People today" map first and Top customers 4,900 pixels down, the top sellers, customers and medicines
each shown twice, stock twice, the people three times.

1. The greeting, the days, and a row of jumps, one to each part below.
2. Four figures, small, each opening its page: sold against the target with the pace, collected, what customers owe,
   the open orders.
3. **Who bought most, who sold most, what sold most**, three lists side by side, eight rows each, for the days picked.
   Bought: the Top customers report's own figure (invoiced, without VAT), with the kind, the town and who looks after
   them; a row opens the customer. Sold: the seats, with their towns, who they are under and their orders; a row opens
   the Person report. What sold: the medicines by value with their pieces; a row opens the medicine. What the customers
   bought, what the seats sold and Sales above are one figure.
4. **The sales chain.** Each selling business of the company tree with its head; under it its teams with their team
   lead ("under Jessa Domino" where a team has no lead of its own); under a team its people; under a person **the
   customers the orders came from**, each with its town, its orders and their value, the count opening those orders and
   the name the customer. Columns: orders placed and their value (with VAT) in the days, sold (invoiced, without VAT),
   the share of the target against the month's pace, customers, owed. Rules:
   - The tree is read as the Admin drew it: nothing renamed, nothing re-divided (section 32).
   - **Every line is the sum of the lines under it**, and the businesses add up to the company's orders placed. A head or
     team lead who took orders themself is a line ("their own orders") so this holds.
   - A box with no lead and no seat of its own (a line that only groups teams: Hospital Division's HOSP) **is a level
     of its own**, saying its teams by name and whose it is ("HOSP · 5 teams: North & Central Luzon, NCR 1, Mindanao,
     South Luzon, NCR 2 · under Vanessa Escalderon"); so is a team with teams under it (B2B Telesales: Client Retention
     & Reorder, New Business Development). (Second pass, 381; it was left out and its teams moved up a step, which hid
     what Hospital Division is made of.)
   - A box the company tree's own pages leave out (the Patient Assistance Program's: PAP is no team, 30 Nov) is no line:
     its person stays in the business's whole and is named in the quiet line.
   - A person with no target and no order in the days is named in their team's quiet line, with their job, not shown
     as a row of zeros; an empty seat with a target stays a row.
   - A box with no target, no order and no sale in the days is not a row of zeros: it is named in one quiet line at the
     foot of its business ("Also here…"), each name opening its page.
   - A seat's orders are the orders that count for the seat (the order's seat: its HQ's holder, whoever took it, as
     the team pages count, section 32). The count on a line **is** the list it opens: the report maker's orders, by
     the day placed, for that seat.
   - Press a line to open what is under it; "Open" beside a name goes to its page; Open all, Close all. What is open
     is kept in the address, so Back from a page returns to the chain as it was.
5. **Hospitals, doctors, orders, stock**, one block each. Hospitals: how many are ours (opens the list), their orders
   in the days, the government accounts, every hospital in the country. Doctors: how many, their orders, their
   patients, the Territory Map. Orders: placed in the days and from which kind of customer (the kinds add up to the
   total, each opening its orders); where the orders stand now is the ring of part 6, once. Stock: its value at cost,
   the medicines we keep, out of stock, running low, expiring; under the four cards one strip of the customers by kind
   and **every warehouse with its pieces and value, each opening that warehouse's stock** (it was the six biggest, by
   name).
6. Money and orders: sales by channel (a channel's bar opens its team page) beside what was collected and what we
   owe; what customers owe beside **Orders right now**, whose ring's counts each open the orders they count.
7. KPIs and profit; the desks with delivery; the month day by day and the Online desk's enquiries.
8. **Needs you**, three tiles a row, each opening what it counts (see the second pass).
9. The people, together at the foot: where the field people are today (the map), who is at work.

**Second pass, the same day** (change log 381). Aryan: "why is the middle of the cards so empty; throw Needs you down;
check what repeats; Activity on their orders becomes a very big block, make it show more; check the order flow, I
don't think it is wired all the way; Hospital Division: which departments are inside isn't clear; in the sales chain
you didn't open things and look: click Hospital Division, then TeleSales, see what comes inside, then inside that,
where the orders came from; the same for every section, however long it takes; and on the screen you have open 'Change
its people' is written, it should not be there, and see the clutter: at HOSP so many rows on top, another under it,
only then the data." My miss: I had pressed links and not opened each line and looked. What changed:

- **Repeats cut from Home** (each figure once; nothing lost, each still on its own page): the channels against target
  stood three times, the customers by kind twice, the orders by step beside Orders right now, a second "At work today",
  "People by department", a second "KPIs and profit" title. The four cards are filled (no empty middle), with one strip
  of the customers by kind and the warehouses as tiles under them.
- **A count is the list it opens**, checked for every count on Home (18 in the four cards, 6 kinds, 10 warehouses, 6 on
  the ring, 10 "Needs you" tiles, 53 seats' order lists). Put right: the ring's counts opened the whole order list;
  "30 orders have waited over 2 days" opened the 64 stuck at any desk (now its own 30: the report maker's new field
  "Not moved for over 2 days", the orders list's own rule); "customers over 60 days late" opened everyone who owes (now
  the late ones); the five "Division far behind" tiles all opened one page (now each its own team page); a warehouse
  tile counted expired pieces and its page did not (**both count what can be sold; expired pieces are said beside**,
  and a warehouse picked on Stock by warehouse shows the medicines it holds only expired too).
- **One word for a step everywhere**: the report maker and the Person report say the order pages' own words (To pack,
  On the way, Delivered…), and "Sent back" for an order sent back to its seller.
- **The Person report counts orders as the chain does**: Orders and Total are the placed ones; an order sent back or
  still a draft, and a cancelled one, are in the list and said apart (a seller's line said 1 order, her report 2).
- **The team page** (`team/my-team.tsx`, `team/switch.tsx`): "Change its people" is off it (that is the Company
  tree's work). **The team switch is one row, always**: the teams of the box picked, and a first button back up to the
  box above ("‹ Hospital Division"); it was a row for every level on the way down. On a phone the row slides sideways.
  The performance table shows the first 10 people, Who sold most 10, the cards 12, each with "Show all". A box with no
  lead seat says whom it is under ("Under Vanessa Escalderon"), not "Led by nobody yet". Sales performance says the
  team picked, not "the whole company".
- **A customer's page**: Activity shows the first 6, then "Show more".
- **People today** (a head's Home and the CEO's): the people with nothing to say yet today (not started, no visit
  planned) fold into one line that opens them; it was thirty "Not started" cards before a head's first figure.
- Under a person in the chain: the customers, and under each customer **every order** with its number, day, step and
  amount, each opening the order; "All N orders of X, as a list" at the foot.
- On a phone the chain's page link sits under the name.

Left as it is, for Aryan (questions 80 to 82): what an office seller's "place" should be; the people on the photo who
are not on the tree; a head's Home in Hospital Division and Sales & Marketing.

Nothing the old Home held is gone; a figure shows once. Off Home because the same figure is now higher up: the second
lists of top sellers, top customers and top medicines, "Orders by step" and "Stock by warehouse" of the glance, the
Stock card, and the My team cards "who sells / which team is ahead / medicines" (all still on My team).

**All reports** (`company/reports-centre.tsx`, `company/reports-by-business.tsx`). The row of twelve tabs ("All,
Starred, Kept reports, Sales…") is four choices, each with a line saying what it is:

- **By business** (the CEO's, where he starts): on the left the same chain as Home's, business by business with its
  head and its teams (Sales & Marketing › B2B Telesales › Client Retention & Reorder, New Business Development), each
  with the month's sales and orders; press one and its reports list on the right, each opening for that business or
  team alone (Team page, Sales performance, Scorecards, Targets, Collections, Calls, Visits report for a field team,
  Who's working). Under them the pages its Division has of its own (Rx field team, B2B team, CLIDP, CLIDP pharmacies,
  Tenders, Bid report, Tender finder), said to show the Division whole.
- **By subject**: the list there was, with its subjects (Sales, Customers, Money…).
- **My favourites**: the starred ones. **Reports I made**: made with Create a report, one's own or shared.

The search looks through every report whichever choice is open. Management and Finance have the last three.

Small things with it: in the report maker a seat is said with who holds it ("Hospital CHC · Ryan Aninon"), orders can
be read by the day they were placed and for one seat, and the board's top medicines carry the medicine they open.

Tests: `apps/api/src/reports/builder.test.ts` (each seat's orders and value equal the list its line opens and the
seats add up to the company; the kinds add up; a seat names its holder; the warehouses and top medicines carry what
they open; **one order followed from its seller to the company's total and back when it is sent back**, with the
ring's and the Person report's counts; the "waited over 2 days" tile against its list; each warehouse's pieces against
the stock page) and `apps/web/src/company/chain.test.ts` (the chain adds up, the grouping line a level of its own
naming its teams, the quiet lines for a box and for a person, the box the tree leaves out, the head's own orders, the
same chain on All reports, a seat's towns in words).

## 41. The place is the big thing, the person is who sits there now (7 Dec 2026, built)

Aryan, 7 Dec: "people can leave the company, so we take the place as the big thing: the place is where he works,
that desk, that screen, not the people's names. I go to one place from where I can see it, where the business or the
place is big, not their name. Someone leaves, I simply take him out there and bring a new person. If it is not built,
build it well; see whether it goes in HR or in Admin."

**What was already there** (12.2, 26, 34): every job is a seat in a team; its customers, open orders, target and login
ID stay with the seat; "No longer with us" empties it, "Fill" puts a new joiner (on an account the Admin made) or
someone already here into it; an empty seat waits with its lead and is flagged after 7 and 14 days.

**Whose work it is** (34, 35, unchanged; **Aryan confirmed it, 7 Dec: "HR only"**, asked whether the CEO should also
take people out and put them in): **HR** takes a person out of a seat and puts one in (the Admin by acting
through HR's account; the Admin itself only makes the login and its one-time password). **The CEO sees it** and is
refused by the server; the CEO's page showed "Add person", "Fill" and the rest, which only refused when pressed: those
buttons are gone for whoever only looks.

**What was wrong, and is built**
- **A place was named after the person in it.** An office seat's area was typed after whoever sat there
  ("B2B | LONIE", "TeleSales | Aila Jane Zaragosa", "BID | JIMMY"), so pages read "LONIE · Lonie Ann Neri", and the
  seat stayed "LONIE" after she left. **An office seat's place is now its desk: "Desk b2b5", the seat's own login ID**,
  which stays when the person changes. One rule on both sides (`places/area-names.ts` reads the desks once for every
  screen, `team/hq-name.ts` on the server and the web name with it), so every page that says a place says the desk:
  Home's chain, the team pages, a seat's page, orders, visits, Vacant seats, the new joiner's seat list. **No name is
  matched by guess** (27 Nov): such an area carries a mark (`area.person_named`, migration 0204), put once on every
  server by a one-time step ("2026-12-07 office-desks": every office seat's area with no towns and no places on the
  map, as they stood that day: 21 on the copy of the real company, each a person's name or nickname). A name given
  after that is a name of its own: an office HQ the head names on Headquarters ("Oncology") or HR renames on Areas
  shows as named, and loses the mark. A field seat keeps its HQ or its towns; a lead's seat and a seat with no place
  of its own is said by its job. The area's own name is not renamed.
- **The person was big and the place small.** On Teams & people every seat's row now leads with the place (its desk,
  HQ or job, with its login ID), and under it who sits there now and since when, or "Empty: nobody sits here; its work
  waits with (its lead)".
- **No one list of every place.** Teams & people has a new tab, **All seats** (`/people?tab=seats`; the CEO's menu:
  Company → "Seats & who sits there"; HR's menu: the same name): every seat of the company, team by team, with All,
  Someone sits and Empty (the Empty seats figure opens it), and the page's search. A team's name opens it on Teams.
- **Taking a person out was hidden** in the "…" menu as "No longer with us…". HR has it on the row, "Has left" (the
  same box: why, and what stays with the seat), and "Put a person in" on an empty one (was "Fill"). Not on the CEO's
  or the Admin's own seat.
- Small things found on the walk: after a new joiner was added the seat still said empty until a reload; the leaving
  box said "1 customers and 1 open orders".

**Modern Trade's two empty field seats** were called after people too ("ARLENE", "JASPER"). Aryan, 7 Dec: "you name
it accordingly". They carry the same mark (one-time step "2026-12-07 modern-trade-seats", by their exact names) and
are said by their seat, **"Seat mt1" and "Seat mt2"**: a marked field seat with no HQ and no towns reads "Seat" and its
login ID, an office one "Desk". Given towns on the map or an HQ's name, they read that.

**Tests**: the server's (`org/vacancies.test.ts`): a name HR types is its own until the one-time step marks it; then
an office seat is its desk with her in it, with nobody and with the next person, a field seat is no desk, a seat
turned field is a desk no more, and the CEO is refused taking out and putting in. The head's Headquarters tests
(`team/headquarters.test.ts`) keep a named office HQ's name. The web's (`company/chain.test.ts`): the same name before and after the person changes.

**Pressed on a copy** as HR and as the CEO: a test seller marked as left (the seat empty, its customer and open order
kept), the Admin's open account, a new joiner put into the same desk; then the seat list, the team page, the seat's
page, Home and Vacant seats read against each other (8 empty everywhere, 118 + 8 = 126 seats), and a phone's width.

## 42. The company flow: the whole company on one live chart (8 Dec 2026, built)

Aryan, 8 Dec, with a picture of an n8n workflow: "our whole company in this look, as our work goes: orders coming in,
leads from Messenger and the websites, PAP, Management, Finance, Dispatch, the order reaching the customer, returns,
inventory and stock coming in, HR, the heads, team leads, MedReps, the Online desk; fully working, in one place."
Then: "RX Business: Javed works in it, but Javed does not come, only RX Business, and all the MedReps behind it. It
covers the full screen. And not one thing of the whole company is missed."

**Where**: the CEO's menu, Company → **Company flow** (`/company/flow`), and the Admin panel's menu. The server
(`/api/company/flow`, `overview/flow.ts`) answers the CEO and the Admin only ("See the company's flow" in the access
list); a box the person may not see says so (the Admin does not see HR's people, as on HR's own pages).

**What it shows**, on the whole window (dark, as in the picture; drag or scroll to move, pinch or the buttons to zoom,
"fit" shows all; Full screen fills the screen):
- **The work, left to right, with lines and moving dots where work is waiting**: where enquiries come from
  (Messenger, Facebook and Instagram; the three websites; phone, email, walk-in, referral) → the Online desk → PAP
  (a guarantee-letter order is handed there by itself) → an order placed (the field's and the desk's) → Management →
  Finance → Dispatch: to pack, packed, on the way → delivered → money owed to us. Held, sent back, stuck and cancelled
  orders in their own box with a line back. Purchases (stock coming in) → stock on the shelf → to pack; a delivered
  order coming back → Returns → back to stock, money given back.
- **Every place of the company, by its place, never by a person's name** (Aryan's rule): each business and department
  of the company tree is a box named as the tree names it, its teams inside it, each with its seats: how many, how many
  someone sits in, how many empty, and how many are heads, team leads, MedReps and Online desk seats. Every unit under
  the company is drawn; a test checks none is left out. The CEO's box leads to HR's (people, joining, left, in today,
  on leave, vacant seats) and to every seat.
- **Every figure opens the list it counts**: press a box and a side panel (a sheet from the bottom on a phone) lists
  its figures; each line opens its own list (orders by step, the enquiry desk by source or queue, PAP, returns, money
  owed, purchases, stock, HR's people, and a place's seats on Teams & people → All seats, which now takes a place, a
  job, field or office, and someone sits or empty). A department's box also shows **its work now** (Finance: payments
  to check and money owed; Dispatch: to pack, packed, on the way; Supply Chain: those and stock).
- Figures read from the same counts as the lists they open (the order board, the desk, the returns, the purchases
  board, the stock page, HR's people, the seats), so they cannot drift apart. "Late" purchase orders are said beside
  the count, as on the Purchases board, since no list opens only the late ones.

**Tests** (`overview/flow.test.ts`): the CEO and the Admin see it, a team lead, a desk seller and Management are
refused; enquiries by source counted right; every place of the tree drawn; every figure equal to the list it opens
(over 40 lines checked).

**Pressed on a copy with test data** as the CEO, on a desktop and a phone's width: every box and place opened, and
every line's list counted against its figure (orders by step, the desk by source and queue, PAP, seats by place and
job, returns, money owed, late money, customers who owe, purchases, stock out, low and expiring, HR's attendance,
vacant seats, the CEO's tree, target sheet and approvers); Back; Full screen (the test browser itself holds the
request: to see on a real browser).

## 43. Accounts follow their company; supervisors in both; roles cleaned up (9 Dec 2026)

> The roles part below (cutting the permission system down) is replaced by section 45 (the user, 9 Dec): the roles, groups, scopes and policies stay, Zoho's way.

**Accounts (built, the user, 9 Dec: "we fix all accounts; follow our algo").**
- A sign-in email is on its own company's domain: 2MG @2mginc.com, GPI @getmeds.ph. sales4@getmeds.ph in
  2MG becomes sales4@2mginc.com. Crossed desk mailboxes swap (Javed sales1@2mginc.com, Fritzie
  sales1@getmeds.ph); an address that is someone else's or a seat's login ID is made from the name
  (kindred.malauan@getmeds.ph). Gmail and other domains, the CEO's and the Admin's stay as they are.
- Each team lead and manager also has an account in the other company, leading the team of the same name
  there (its empty lead seat, else a new one; a team not there is made at the top for HR to move).
- **Where emails go** (`person.mailbox`): the new addresses have no mailbox yet, so each account keeps
  the work email the person reads now, and its emails go there. A bar asks them to add their personal
  or other emails on their profile ("Other emails", up to 5; removed ones kept, marked).
- The tool: `apps/api/scripts/supervisor-accounts.ts` (check first, `--apply` writes; run again, it
  finds nothing left). The Admin then gives the new accounts their first passwords.

**Roles and permissions: the clean-up (plan, the user, 9 Dec: "we need to plan this, clean this first").**
Keep: the list of actions, one page of roles × tick-boxes, extra roles given to a person, and "Why can
or can't they?". Take out: permission sets as their own screen (the ticks become role → action
directly), presets, scoped roles, groups, access policies (deny rules), role pairs (except "a seat never
gives CEO or Admin", kept), access reviews, and the recycle bin's parts for those; and the unused
`authz.outbox`. Then the 448 checks written as `me.role === …` in the code move to the action list in
steps, module by module, so a tick on the page really decides. Steps:
1. Read the live companies: anything an Admin made by hand in what goes (sets, groups, policies, role
   pairs, reviews, scoped grants) is listed and folded into roles' ticks or extra roles first.
2. Flatten the ticks to role → action, keep "Why?" working on the new shape; the screens shrink to Roles
   and People's extra roles.
3. Take out the rest (tables kept, marked unused, until a release has run on them; nothing with history
   is deleted).
4. Move the hard-coded role checks to actions, a module at a time, the ratchet test counting down to 0.

## 44. One document reader for every app (9 Dec 2026, built)

The user, 9 Dec: "MedReps don't need to type much: the fields fill themselves from the paper, and they
can still change them." Bishnoi One reads the text of any paper, photo, screenshot or scanned PDF, on
our own servers, free, with no internet once built and no graphics card:

- **The reader** (`workers/ocr`): TrulyFreeOCR (Apache-2.0, a fixed commit) with Tesseract, English and
  Filipino, behind a small door the API alone may knock on (`OCR_TOKEN`). It gives the text, every word
  with its box and confidence, and a searchable PDF. One file at a time, eight waiting at most, five
  minutes each at most; nothing kept.
- **The one way to read** (`apps/api/src/ocr/engine.ts`): a PDF with its own text is read at once (it is
  already searchable); a scan or a photo goes to the reader; without the reader a photo is read on the
  API's computer (text only) and a scan says it needs the reader. The words are put back into lines, so
  the fields are found line by line. The finance and books scan-and-fill reads through it too (scanned
  PDFs work there now).
- **Read in the background** (`ocr/jobs.ts`, `/api/ocr/jobs`): any module hands a file in (kept through
  the file store like every file) and asks until it is done; status queued, running, done or failed with
  why; a busy reader is tried again (three times), a read cut short by a restart is picked up by the
  company's timer. Each company's in its own database; only the person who handed it in sees it, its
  text, its words' boxes, its searchable PDF or the file (`/original`, `/pdf`, `/text`, `/json`), and
  can search their read papers by words.
- **On the screens** (`apps/web/src/ocr/read.ts`): `useReadFile()` for any form. First on the order
  form: "Read it from their PO" by the PO number, or the PO attached under Documents, fills the PO
  number when the field is empty, says "Check it against the paper", and offers, never puts, a number
  different from what the MedRep typed.
- A patient's order (Patient, Senior / PWD, Guarantee letter) shows "Fill it from their papers" at the top
  instead: one tile for each paper its type asks for. A paper added there or under Documents is attached
  and read (`ocr/patient-papers.ts`): the prescription gives the patient's name and the doctor to look
  for, the patient's ID their name, the senior citizen's or PWD's ID its number and the name on it (and
  turns the 20% off on), the guarantee letter its programme, number and amount. Only empty fields are
  filled; each tile says what it filled.
- Next forms to fill from papers: the PO's medicines and quantities, a customer's IDs and permits, the
  field expenses' receipts.

## 45. Admins configure, the system enforces, users follow: Zoho One's admin (9 Dec 2026)

The user, 9 Dec: a configurable administration on Zoho One's model, two levels: the **One Admin
Panel** (companies, users and teams, which apps each opens, roles and permissions, security policy,
company settings, the audit log) and each **app's own Settings** (preferences, fields and layouts,
dropdown lists, layout and validation rules, the guided process, workflow, approval and assignment
rules, notifications, the app's own permissions). Configuration, not code; each company its own;
the form and the server enforce the same.

What was there (9 Dec review): the permission system in the database (roles, permission sets,
scopes, groups, policies) with about 450 role checks in the code still beside it; which apps a
person opens fixed in code; security rules (password, lockout, session) fixed in code; a small
`setting` table; Books' own dropdown table; the Orders lists, papers, required fields, steps and
desks all in code, and some form checks (address, Source, remarks, date) on the form only.

Decided (the user, 9 Dec):
- **Roles the Zoho way**: keep and finish the permission system (roles, groups, scopes, policies);
  this replaces section 43's plan to cut it down. The code's role checks move onto it app by app.
- **A rule builder in the database**: "when these fields are … then show, hide or ask these fields"
  (layout) and "then refuse, saying …" (validation); one reading (`app-settings/model.ts`,
  `readRules`) for the form and the server. No custom fields yet.
- **First the foundation and the Orders settings**; the One Admin Panel's pieces after.
- **Who**: the company's Admin, and whom the Admin gives an app's "Change the … settings"
  permission (an app admin, e.g. the head of Management for Orders).

Built (phase 1):
- One home for each kind of setting, in each company's own database: field settings in `setting`
  (`orders.fields`); every app's dropdown lists in `app_option` (Books' `book_option` became it, so
  there is one); rules in `app_rule` (retired, never deleted); each change with before and after in
  `setup_change`, on the Audit page as "Setup".
- Admin → Company → **Orders settings** (`/settings/apps/orders`): Fields (asked or not, shown or
  not; the system's own fields locked), Dropdown lists (Source, Payment terms, guarantee letter
  programmes: add, rename on screen, order, put out of use; the values the code relies on marked),
  Rules (layout and validation, on and off, retire).
- The order form reads the lists, hides and asks fields as set, says what a rule refuses at
  Review and place, and keeps the button off until it is all done. The server refuses a Source out
  of the list, a field the Admin asked, a rule's required field and a validation rule's refusal.
  Papers are checked on the form (they are attached after the order is sent) and by Management.
- A field asked only by the system's default (address, Source, remarks, date) stays the form's own
  check until the Admin saves it as Asked; from then the server asks it too.

Built (phase 2, the One Admin Panel's first pieces):
- **Security policy** (Admin panel → Who can do what → Security policy, `security/`): the shortest
  password and whether it mixes letters and numbers, wrong tries before a lock and for how long, how
  many days a sign-in lasts, which roles are on shared computers (their sign-in ends with the working
  day, and they are signed out when idle so many minutes), and which roles must use two-step sign-in
  (nothing else opens until it is on: the server refuses the rest, the screen asks them to set it up).
  Its first values are what the code always did. Each change, before and after, on the Activity log.
- **Activity log**: role and permission changes, each person's account changes (password, two-step,
  emails) and the setup changes are now in the one list.

Built (phase 3, app access; decided 9 Dec: extra apps only, Bidding keeps its team rule, the door only):
- **App access** (Admin panel → Who can do what → App access, `auth/app-access.ts`, table
  `app_grant`): each role keeps its own department; the Admin gives an app on top (Management,
  Finance, Dispatch, Inventory, Online, HR, Books, Bidding) to a role, a group or one person, and
  takes it back with a reason (ended, never deleted). A given app lets them sign in on its page and
  shows its tile on their portal and its menu under "Given to you"; what they can do inside still
  comes from their roles and permissions, checked on every call. A role's own department can't be
  given to it. Bidding still opens for the Government Bidding team; a grant adds people on top.
  Every change on the Activity log.
- **A role brings the app of its own name, and no other** (the user, 9 Dec: "the name of the app it
  is"; "it's set as Dispatch app here"): a Dispatch role given on top (to a person or a group) brings
  the Dispatch app, Finance the Finance app; never apps of other names its permissions touch (Orders,
  Inventory). Any other app is given on App access. Seat desks too (the user, 9 Dec, "isn't it we
  need to fix?"): Head given on top brings Heads, Team lead brings Team leads. Opening an app that came
  with a role moves the sign-in there (`/open/<app>`, POST `/api/auth/workspace`) and the session
  works in that role (a MedRep given Head is a Head in Heads: its menu, its pages, every check);
  their own app's tile brings them back to their seat's role. Each move is on the Activity log. The
  Groups page shows each group's "Apps they can open" by name (with its role, or given), with Give
  an app and take back.

Next, in order: the Orders steps (blueprint), approval and assignment
rules; then the same settings for the other apps, and the code's role checks onto the permissions.

## 46. Each app's own reports, and Look it up (9 Dec 2026, built)

Aryan, 9 Dec: "every app, HR, Inventory and the rest, gets its reports at its side, about the work it does. And for
the CEO many kinds of report: I type a medicine's name and see who sold it (many), to whom, its expiry; or a person's
name; I tick what I want and the report is made. I can't tell you each report: you think of everything, every
combination. Then deploy it."

**Built.**
1. **Look it up** (`/reports/find`; CEO's Reports, the Reports app, Management's and Finance's menus, All reports):
   one box finds a medicine (by name, generic, brand, code), a batch no., a customer, a person or a supplier, each by
   its own number. Several can be picked together, one of each kind ("this medicine, sold by this person, to this
   hospital"). Then tick what to see, up to four, in the order ticked: who sold it, to whom, which medicine, which
   batch, its expiry date, kind of customer, city, doctor, Division, channel, warehouse, month by month, day by day,
   year by year. Nothing ticked: every line. The days: this month to all time. The answer is one table with pieces and
   amount; each row opens the orders behind its number. Under it, more about what was picked: a medicine's or a
   batch's stock on the shelf batch by batch, its moves in and out, its suppliers, its returns; a customer's invoices,
   money received and returns; a person's visits, enquiries, attendance, HR record and orders packed; a supplier's
   medicines and purchase orders. Every table: "Change or keep it" (opens Create a report) and Excel.
   - Sales without a batch read every medicine on every order sent in (not drafts, not cancelled), by the day
     ordered. A batch and its expiry are known once Dispatch packs the order, so ticking Which batch, Its expiry or
     From which warehouse (or picking a batch) reads the packed batches, by the day packed. Each table says which.
2. **Create a report groups by up to four** (it was two): "Then by" appears under each one picked.
3. **Eight new things to report on**, from our own tables: medicines sold by batch & expiry (`order_pick`), stock on
   the shelf by batch (with days left, expired, within 90 days), stock in and out (every move, who did it), orders
   packed, sent and delivered (how it went, courier, rider, who packed, working hours to pack, days to deliver),
   returns (why, what was found, batch), medicines bought by supplier (pieces, received, landed cost, batch),
   people (HR's record with seat and team now), attendance (time in and out, hours). Medicines sold (order lines)
   gained the doctor on the order and the channel.
4. **Each app's own Reports page** (`/reports/app/<app>`), linked in the app's own menu: Inventory (15), Dispatch
   (10), HR (10), Finance (8), Orders (9), Customers (8), Online (6), PAP (4), Field (8). Each page: Look it up,
   Create a report, then its ready reports (each opens in Create a report, can be changed and kept) and the app's own
   report pages. Inventory's, Dispatch's and HR's own desks have the link in their menus too. The new ready reports are
   on All reports as well.

**Interim defaults (mine, change on Aryan's word).** Who reads what: the stock reports (sold by batch, shelf,
moves, deliveries, returns) the CEO, Admin, Management, Finance, Inventory and Dispatch; medicines bought the CEO,
Admin, Finance and Inventory; people and attendance the CEO, Admin and HR. Inventory, Dispatch and HR open only their
own work (a permission of their own, "Open their desk's own reports", on Admin > Roles & permissions); a desk's kept
report is for itself only. Look it up never lists a medicine or customer to HR, nor a person to Inventory or Dispatch.

**Doctor, town and one press (9 Dec, later, Aryan: "do more").** Look it up also finds a doctor, by name or
PRC number (the orders the doctor is on, and apart what the doctor bought as a customer), and a town as the
customers' addresses write it (everything sold there, money still owed there, returns from there). Above the ticks,
"Ask in one press" sets the ticks for the questions asked most, by what is picked: for a medicine, who sold it to
whom, which batch went to whom with its expiry, month by month by seller, in which towns, which doctors wrote it;
for a customer, a doctor, a town or a person their own; with nothing picked, who sold the most, which medicines and
customers, by Division, by channel. A report's line under its title says which date it counts ("Ordered on: 1 Dec
to 10 Dec"), and one row reads "1 line", never "1 lines".

**Where.** `apps/api/src/reports/builder.ts` (the new sources, `reportFind`, four groupings), `access/catalogue.ts`
(nine new permissions), `apps/web/src/company/look-up.tsx`, `app-reports.tsx`, `report-list.ts`, `menus.ts`.

## 47. Sales Hub in place of the three seller doors (10 Dec 2026; one app since 11 Dec)

The team's proposal, 10 Dec: "merge the MedReps, Team Lead and Heads into one, something like an Ordering Hub, then
a CRM beside it: two apps added, three removed; first we sell and manage customers, then heads and team leads see
their teams with role-based access in the app they open." Decided by the developer the same day, and built the same
day (steps 1 to 7; step 8 waits for 45).

**Today.** Sellers sign in at three doors (`apps/api/src/auth/workspaces.ts`: `sales` MedReps, `leads` Team leads,
`heads` Heads). Behind them are the same screens with about a dozen hand-made menus by role and channel
(`apps/web/src/menus.ts`, `ownDesk`). The server already decides on every call who sees what (own, team, channel), so
the door only changes the menu. The CEO and the Admin already see the system as apps (`appsFor`).

**Decided.**
- **Two apps replace the three doors: Sales Hub and CRM.** Everyone who sells (MedReps, team leads, heads) opens the
  same two apps; what they see inside follows their role and the server's own scope rules, which do not change.
  - **Sales Hub:** create order, my orders, quotations, refills, my numbers, "My patients with PAP" (read only), the
    order form's "Hand to PAP". **Every order lives here**, whichever app it starts from.
  - **CRM:** customers, doctors, hospitals, visits, the territory map, leads and enquiries, calls.
- **Team views (as Odoo, Zoho One and SAP do it):** a **My team** menu inside each app, shown only to team leads and
  heads. Sales Hub: the team's orders, sales vs target, targets, team scores. CRM: the team's visits, coverage, the
  map, the team's customers, the field report. The **employee portal stays personal** (my leave, payslips,
  documents); the one team piece there is a lead's **approval of the team's leave and attendance**. The **Reports
  app stays for the CEO and Management**: company-wide figures across apps.
- **Bidding stays its own app.** A won tender that becomes a sale hands its order to Sales Hub; Bidding keeps a link.
- **The Online desk stays its own app.** Its orders show in Sales Hub.
- **PAP keeps its own app** (option A of three; B was PAP inside Sales Hub, C inside CRM): cases, guarantee letters,
  PAP reports. When a case reaches the order step, the order is made in Sales Hub. Same pattern as Bidding and Online:
  a special desk with its own app that hands its orders to Sales Hub.

**Steps (when the build is approved).**
1. Map every page of the three seller menus, every channel: Sales Hub, CRM, PAP, Portal or Reports; Own, Team or
   Channel. A sheet to sign off, like the access matrix.
2. Server: Sales Hub and CRM on the sign-in list for `medrep`, `team_lead`, `manager`; the old door keys kept working
   for a while; who sees what unchanged.
3. Sales Hub's menu, with My team; Bidding's, Online's and PAP's orders landing there.
4. CRM's menu, with My team.
5. PAP as its own app for PAP people; the portal's team leave and attendance approvals for leads.
6. The doors: three tiles off the front page, two on, old links sent to the new apps.
7. Checks: `menus.test.ts`, the 130-person test (`src/checks/scale.test.ts`), a walk of every role and channel.
8. Later, with 45: the Admin assigns apps to roles in the Admin panel, so another company sets this up itself.

**Changed on 11 Dec: one app, not two (option A of three, the developer's pick).** Built as two apps on
10 Dec, the split showed CRM thin for most sellers (Bidding 1 page, B2B NBD and CRR and MD Telesales 3,
CLIDP 5; only the field sellers, leads and heads had 8 to 16) and PAP's app 2 pages. Two half-empty
apps meant switching all day (visit or call, then order, then the customer), so Customers and PAP
became **sections of Sales Hub**. The other options were CRM only for the field, leads and heads (the
same page in a different app by person) and PAP inside CRM (CRM still thin for 5 of 9 channels).
Bidding and the Online desk stay their own apps. Kept from 10 Dec: one door by the work, not by rank;
the highest seller role held; My team; the team's leave in the portal; old links working.

**Built.**
- **Sign-in** (`apps/api/src/auth/workspaces.ts`): one seller door, `saleshub` (Sales Hub), for `medrep`,
  `team_lead` and `manager`. The old keys `sales`, `leads`, `heads`, and `crm` and `pap` (10 Dec), still
  sign in, on the server and at `/login/<key>`, and open Sales Hub. In Sales Hub a person works in the
  highest seller role they hold (their seat's, or one given on top: a MedRep covering for a head works
  as the head). Who sees what on the server is unchanged; the PAP pages keep their own guard.
- **The menu** (`apps/web/src/menus.ts`, `salesHub`): each seller's own role's and channel's menu, nothing
  lost, its work in sections by page (`sellerSectionOf`, step 1's map kept as a rule, so a new page falls
  in its place on its own):
  - **Sell** first: Home, create order, orders, quotations, collections, tenders, samples, the numbers
    and scores, "My patients with PAP" for sellers outside PAP.
  - **Customers:** customers (`/customers`, `/my/area`, `/field/clients`), hospitals, doctors, the
    visits and the field (tour plan, expenses, reports, tonight's huddle), the territory map,
    headquarters, prospects and accounts (B2B, CLIDP, MT), leads and enquiries, calls and the call lists
    and refills (`/to-call`).
  - **PAP**, for PAP's people: the cases (`/pap`) and the guarantee letters (`/finance/gl`); their top
    button is New PAP case.
  - **My team** (leads and heads, the old "Team"), **Look up** and the messages as they were.
  - A lead's or head's team attendance and leave (`/hr/attendance`, `/hr/leave`) are in the Employee
    portal, under My team.
- **The tiles**: a seller's portal lists Sales Hub. Sign-up still asks MedRep, team lead or head (the
  job), all landing in Sales Hub. Logo: the old MedReps logo until Sales Hub's own is made.
- **Checks**: `menus.test.ts` checks that no page of any seller's whole menu (`wholeSellerMenu`) is lost,
  that every page shows Sales Hub whatever an old sign-in named, the sections' order, PAP's section, and
  keeps each MedRep's menu as a snapshot; the sign-in tests cover the new door and the old ones.

**Risks.** The channel menus (MT, B2B, TeleSales RX and HOSP, Bidding, RX, HOSP) each have their own items: step 1 is
there so none is lost. Office MedReps (the Online channel) and PAP people need their landing app named in step 1.
People used to their own door need a short note on the day of the switch.

## 48. Marketing activities (MKTG), from the old Getmeds system (11 Dec 2026, built)

The old system's Marketing Activity form and process (docs/FROM-GETMEDS-SYSTEM.md 1), rebuilt on our
own parts: a seller asks for a fund for a breakfast, a dine out or a sponsorship; it is approved up the
line; Finance releases it with a journal in our books; the seller liquidates it with the receipts.

- **Who**: MedReps, team leads and heads file (and Management and the Admin); Finance, Management, the
  CEO and the Admin see every request. The link is in Sales Hub's Sell section after Quotations, in
  Finance's Expenses & Payroll folder, and in Management's and the Admin's menus; its count is what
  waits on the person (their approvals, Finance's queue, their own returned or overdue requests).
- **The form** (`/marketing/new`): the department (filled in from the team when the Admin tied one),
  the types of activity (the old 16, and Other), the title, purpose, description, target client and
  place, attendees, the dates, the fund; the clients tagged with their sales targets, which must add up
  to the fund × 10 (Split evenly), each with its commitment date (the end date + the department's
  months); the products expected to sell (the expected sales and ROMI); what the fund is for (cash
  advance, reimbursement with the receipt and the bank details, sponsorship with the organiser's
  acknowledgement letter); the papers.
- **The approval line**: the requester's Team Lead, then their Head (a step is skipped when nobody fits
  or it is the requester), each told in the app and by an emailed one-time link (7 days, no sign-in,
  `/approve/mktg/<link>`). Approve, return for revision (resubmitted, it starts again from step 1) or
  reject. Only the Head's step (or the last one, with no Head step) approves another amount, with a
  reason; the clients' targets follow. The Admin changes the line for everyone or a team's own, and
  the departments (`/marketing/settings`).
- **Finance**: returns it, or releases it with a journal (the debits equal the approved amount,
  reference MKTG-0001). A reimbursement closes there; a sponsorship paid to the organiser waits for the
  official receipt; a cash advance waits for the liquidation (LIQ-0001), which Finance returns or posts
  with its own journal, then it closes.
- **Not built yet**: the Head editing the request while reviewing, the clients' targets page with the
  sales against them, the hourly reminders, Finance's "Record actual sales", the Head's assistants, the
  printed form, and journal accounts filled in for Finance (which accounts: to ask).

## 49. The CRM, its own app again (14 Dec 2026, plan)

The developer, 14 Dec: the CRM is **its own app again**, beside Sales Hub. This replaces 11 Dec's "one
app" (47) for the customer side. The worry then was a thin CRM (1 to 5 pages for most teams). Four parts
from ovio now fill it, so every seller has a real reason to open it.

**What goes where.**
- **Sales Hub keeps the selling:** Home with the numbers, Create order, orders, quotations, collections,
  tenders, Marketing activities, scores and targets, and PAP's section for PAP's people.
- **The CRM gets the people we sell to and the work around them:**
  - customers, doctors and hospitals
  - prospects and accounts (B2B, CLIDP, MT)
  - leads and enquiries
  - calls, call lists and refills
  - visits, the tour plan and its calendar, the field map, samples, field reports and tonight's huddle
  - My team for leads and heads (their team's visits, calls and customers)
- **The two link to each other:** a customer's page has New order, which opens Sales Hub's order form with
  the customer picked. An order's customer opens their page in the CRM. One sign-in covers both, and the
  app switcher moves between them.

**The four new parts, from ovio** (`../ovio/frontend/src/modules/crm`):
1. **Attention and win-back** (ovio: attention, retention, win-back): one list of who needs action today.
   It covers customers who stopped ordering (past their usual gap; the gaps set by the Admin per Customer
   Type), refills late, follow-ups overdue and quotations with no answer. A "win them back" step logs
   the call or visit and its outcome. It is the CRM's home for a seller.
2. **One timeline per customer** (ovio: activities, calendar): every visit, call, order, quotation,
   payment, sample, note and paper on the customer's page in one feed, newest first, plus a calendar of
   the seller's visits, calls and follow-ups.
3. **Deals pipeline** (ovio: deals, deal stages, deal targets): big sales (a hospital's listing, a
   distributor, a tender we follow) tracked through stages to won or lost, with the expected amount and
   date. Stages are set by the Admin. Targets are per seller and per month, and a won deal links to its
   orders.
4. **Clean-up tools** (ovio: duplicates, transfer, sharing, list views, bulk):
   - find and merge duplicate customers (the history moves to the one kept; nothing is deleted)
   - hand a customer to another seller, or share one, with Management's OK where the rule asks
   - saved list filters, and bulk changes such as owner, tag or area

**Steps (to build one at a time, each shown before the next).**
1. The CRM app on the sign-in list and the app switcher. Its menu takes the Customers pages out of Sales
   Hub; old links still open the right page. `menus.test.ts` keeps checking that no page is lost.
2. The timeline on the customer's page (it reads what we already keep; no new data).
3. Attention and win-back, as the CRM's home.
4. Clean-up tools.
5. Deals pipeline.

**Load** (scale-safe): the attention list and the timeline read each customer's own rows through
indexes and come a page at a time. The attention counts are worked out once a night (and when an order
is placed), not on every page open. Merging and bulk changes run as one transaction each, and are
capped per press.

**Built (14 Dec 2026, all five steps, on this computer only).**
1. **The CRM app:** on the sign-in list and the app switcher beside Sales Hub. Sales Hub keeps the
   selling; the CRM's menu has Today first, the customers' pages, Deals, Clean-up and My team. A page
   opens in the app whose menu lists it (`sellerSpaceAt`, menus.ts).
2. **Timeline** (`customers/timeline.ts`): orders' events, payments, quotations, calls, visits, samples
   given, follow-ups and papers in one feed on the customer's and the doctor's page, 30 at a time
   ("Show older"), with chips to show one kind.
3. **Today** (`crm/today.ts`, the CRM's home for a seller): four counts, then Win them back (Due now,
   Late, At risk, Lost: the "customers to call" list, each with Call and "Log the call"), the
   follow-ups due, the calls promised back and the quotations sent 3+ days ago with no answer. *Changed
   from the plan:* the counts are read when the page opens (each from the seller's own rows by their
   indexes, a few rows shown), not once a night; this stays quick and is always current.
4. **Clean-up** (`crm/cleanup.ts`, `/crm/clean-up`):
   - *Look like one:* up to 30 sets of customers with the same phone, or the same name, Customer Type
     and town. A head, Management or the Admin picks the one kept and merges: everything pointing at
     the others moves to it (each table found from the database itself, so a new table moves too), the
     others are switched off and point at it (`customer.merged_into`), and each merge is written as a
     move (`customer_move`, why 'merge'). At most 5 at a time; nothing is deleted.
   - *Hand over:* leads, heads, Management and the Admin tick up to 200 customers and pick the HQ; each
     move is written down (why 'hand').
   - *Saved lists:* on every customer list, "Save these filters" keeps the list's filters by name on the
     person's own device (12 at most), opened in one press. No load on the server.
   - *Not built:* sharing one customer with another seller (we have no shared-customer rule yet; a
     customer is seen by its area's sellers and the office seller of its latest order already).
5. **Deals** (`crm/deals.ts`, `/crm/deals`, migration 0216): a board with one column per stage (New,
   Talking, Proposal sent, Agreeing terms, each with its chance), each column's count and amount, its
   first 50 deals; a deal past its expected day shows "Was due" in red. A deal is added for a customer
   the seller sees, moved along, then marked Won or Lost (with why); a closed deal can be opened again.
   Four figures on top: open deals, likely to come in (each amount × its stage's chance), won this
   month and the month's target. Leads, heads, Management and the Admin set each seller's target a
   month. A seller sees their own deals, a lead or head their team's, Management everyone's.
   *Still to do:* the Admin's page to rename the stages and their chances (the four are set in the
   database for now); linking the winning order from the board (the server takes it already).

## 50. Field, an app of its own for the people in the field (14 Dec 2026, plan)

The developer, 14 Dec: the people in the field have **different KPIs** from the office, and their work
(the day, the route, visits, samples, expenses) is not selling at a desk. Weighed: the CRM with a field
version (as ovio does), Sales Hub, or an app of its own. Chosen: **an app of its own, Field**, beside
Sales Hub and the CRM.

**Who opens it.** Every seat whose `works` is **field** (29), whatever the Division: Rx CHC, Hospital
CHC, B2B and PAP field MedReps, CLIDP and MT field. Their leads and heads open it for their team's
field work. Management and the CEO see the field reports there too. An office seat never sees it.

**What each person's sign-in list shows.**
| Seat | Apps |
|---|---|
| Field MedRep who places no orders (Rx CHC: MD Telesales take them) | **Field** only |
| Field MedRep who places orders (Hospital CHC, B2B field) | **Field** and **Sales Hub** |
| Office MedRep | **CRM** and **Sales Hub** (as now) |
| Lead or head with field people | **Field**, **CRM** and **Sales Hub** |

**What moves into Field** (out of the CRM's menu; old links still open, in the app whose menu lists
the page):
- My day (Start working, today's route, visits to log), Tour plan, Visits and the calendar
- My samples & gifts, My expenses
- Their own customers to visit: My doctors / My hospitals / My accounts, each customer's page opening
  inside Field (the same page and timeline as the CRM's, so nothing is kept twice)
- For leads: Team today, People today (the map), Team visits, Approve tour plans, Expenses to approve,
  Team samples & gifts, Visit reports, Evening huddles
- My score (the Field work card)

The CRM keeps the office work: the customer lists for calling, Today, Win them back, refills, calls,
Deals and Clean-up.

**Field's Dashboard: the field KPIs** (the developer's four, 14 Dec):
1. **Calls a field day:** visits done ÷ days in the field (8 or more is full).
2. **Coverage and frequency:** classed customers seen this month ÷ all of them; seen as often as the
   class asks (A 4, B 2, C and D once; a listed doctor by tier).
3. **Tour plan kept:** planned visits up to today that were done ÷ planned.
4. **Sales from their area:** orders from the customers they visit, against their target, **even when
   the office places the order** (an Rx CHC's doctors' orders taken by MD Telesales count here for the
   field person too). This is the field's view; the sale still counts for whoever takes the order on
   the office's card (29, decision 2).
Beside them: today's route and visits left, the doctors not seen this month, samples in hand.

**The Field work card** (`scores/recipes.ts`, interim weights, 23) changes to the four: Calls a field
day 25 · Coverage 20 · Frequency 15 · Tour plan kept 15 · Sales from their area 25. Day reports sent
stays shown, no longer weighed. The developer took these weights on 14 Dec ("complete it").

**Steps (one at a time, each shown before the next).**
1. The Field app on the sign-in list and the switcher for field seats and their leads; its menu takes
   the field pages out of the CRM; `menus.test.ts` keeps checking no page is lost.
2. Field's Dashboard with the four KPIs.
3. "Sales from their area" on the Field work card, and the new weights.
4. The lead's field view: each person's four KPIs side by side, who is behind on coverage.

**Load** (scale-safe): the KPIs read the month's own visits, plans and orders through their indexes,
per person; a lead's view is one row per person, capped.

**Built (14 Dec 2026, change log 474-477).**
- **Who opens Field:** `in_field_team` (migration 0217): a MedRep whose seat works in the field, or a
  lead or head with field people up to four levels under them. Read with who is asking (`me.field`)
  and checked on every sign-in and app switch (`opensApp`); an office MedRep is refused.
- **Apps:** a field MedRep has Field and Sales Hub (no CRM: their customers are in Field) and a plain
  sign-in opens Field; a lead or head with field people has Sales Hub, the CRM and Field; everyone else
  as before. Sales Hub is kept for every field MedRep: no rule yet says an Rx field MedRep places no
  orders, so it isn't taken away (to decide).
- **Menu:** the field pages (My day, visits, tour plan, expenses, samples, the evening huddle; a lead's
  Team today, approvals, Visit reports, People today, team samples) leave Sales Hub and the CRM for
  whoever opens Field; the Visit button is Field's. `menus.test.ts` checks no page is lost.
- **Dashboard** (`GET /api/field/dashboard`): the four KPIs as the Field work card reads them, the
  card's score, today's route, who on their list isn't seen yet (8 shown, most asked first), samples in
  hand; for a lead or head, each field person's KPIs side by side (40 shown, then "and N more").
- **Field work card:** the new weights; "Sales from their area" = this month's orders from the
  customers they visited in the last 90 days, whoever placed them, ÷ their sales target.
- **Sample data:** `scripts/sample-crm.ts` adds field days, visits, today's route, visit classes, a
  target and samples for each field sample seller.

## 51. Each app on its own: a company has only the apps it pays for; Finance in four steps (22 Dec 2026, plan; step 1 built)

The developer, 22 Dec: "sige simulan na". A company on Bishnoi One may take only some apps (Sales Hub
and Finance without Books, or Books alone). Pharma only for now (the developer, 22 Dec: "focus muna
sa pharma"): no work to make the screens fit other kinds of business.

**Money in four steps, each able to stand alone:**
1. **Money in:** invoices and customer payments (Finance).
2. **Its record:** the ledger entries for them (Books).
3. **Money out:** supplier bills and payments, expenses, staff reimbursements, payroll (Books, Finance).
4. **Its record:** the ledger entries for them (Books).

**What ties them today (15 Dec read of the code):**
- An invoice is made only when Management approves a Sales Hub order; Finance can't make one alone.
- An invoice comes due only when Dispatch marks the order completed; without Dispatch none comes due.
- Books' medicine bills and receiving need Inventory's medicines, batches and warehouses; Books'
  customers are the CRM's customer list.
- Reimbursements read Field's claims; the payroll journal reads HR.
- Finance and Books check only the role, never whether the company has the app.

**Steps:**
1. **The company's apps switch (built, 22 Dec).** In our control panel each company has its apps on
   or off; every company starts with all of them, so nothing changes for the ones on the list. An app
   switched off: nobody of that company signs in to it, switches to it, or sees its tile; the Admin
   can't give it. Administration, CEO and Office staff are always on. Nothing of its data is touched;
   switched on again, all is as it was. Each switch is on the panel's activity.
2. Each app's calls refuse when the company hasn't it (the door is step 1; the calls are this one).
3. Finance alone: an invoice made in Finance without a Sales Hub order; due by its own date when the
   company has no Dispatch.
4. Books alone: its own customers and items when the company has no CRM or Inventory.
5. The record steps (2 and 4) post only when the company has Books; without it, Finance keeps its
   own lists.

## 52. One look for every app, starting with HR and the Admin Console (23 Dec 2026, agreed; not built)

The developer, 22-23 Dec, after a clickable mock: "nagustuhan ko pati workflow mismong eksaktong nitong admin at hr";
the look is taken from the shadcn admin templates (shadcnadmin.com), and it is logged so the teams can follow it when
they next update a page. The whole of it is [UI-GUIDE.md](UI-GUIDE.md); the mock is
[mocks/hr-admin-people.html](mocks/hr-admin-people.html).

- **Fewer menus:** HR from 30 links to 8, the Admin Console from 24 to 7. A subset of a list is a filter (New hires,
  Vacant, Separated), pages about one thing are tabs, self-service goes to the account menu, Order Approvers to the
  Admin's Settings → Sales.
- **Corporate words:** Designation (with its territory), Reassign designation, Separate employee / Separated,
  Non-employee account, User account, Work email, Pending actions, Accounts requiring attention.
- **The accounts workflow:** the Employee ID is the switch (employee, or non-employee account); the work email belongs
  to the designation and moves with it; HR reassigns, the Administrator transfers the mailbox (a Pending action).
  Admin and HR both see the whole record; the server decides who changes what.
- **Look (decided 23 Dec):** the new patterns in Bishnoi One's blue (#1d9fda) and Poppins, one look across the app while pages move over.
- **Order:** the shared parts first (sidebar, page head, data table, record page), then HR's Employees and the
  employee record, then the Admin's Users and Dashboard, then the rest of the two menus.

## 13. Questions waiting for Aryan

1. Does Management check **every** MedRep order (as in the hub), or only the ones on which the
   system found something? (4.7)
2. Does Finance check only advance payments, or every order? (Built for now: every order passes
   Finance once, because Finance makes the invoice; only advance orders need the money first.)
3. How do a Team lead and a Manager differ in what they see?
4. Do field visits (SEFMED) wait for version 2?
5. Which domain will the new app use?
6. Order numbers that say what they are (`HOSP-2611-0042`, `ONL-2611-0007`, per channel per
   month; website orders keep their own)? Today `2MG-500001…`. Waiting for Aryan's yes.
7. The medicine list: which list is the real one (Zoho has 3,588 items; Aryan: ours is
   different), and should Zoho's SKU stay the medicine's SKU so old prices join by themselves?
8. Zoho's customers come over as they are (50,000+, patients included). Kinds are read from
   names and orders (12.18): look over the hospitals / drugstores / distributors after the import.
9. ~~Asking up for an exception~~ Answered 17 Nov: **both** — the automatic price check on every
   line, and Management's "Ask Team Lead" (the MedRep's) / "Ask Business Mentor" on the order with
   what it is asking; that person answers Yes / No with a word on their screen; it comes back to
   Management, which approves. Management decides when to ask. Built with step D (the Team Lead's
   screen).
10. Price kinds (18): keep doctor, distributor and bidding beside patient, hospital and drugstore?
    And "Extra": one more price per medicine set in Inventory (higher), that the MedRep can pick?
11. ~~A guarantee-letter case (18): when an Online case becomes GL, does it move to the PAP head (who
    gives it to a PAP MedRep) or straight to one PAP person?~~ Answered 22 Nov: PAP is a process one
    person looks after; a guarantee-letter case from anywhere is theirs.
12. ~~Pharmacy~~ Answered 17 Nov: Management checks prescriptions on approving (no separate
    Pharmacy login); a prescription is required whenever a patient buys (a patient customer, or
    an order for one patient), whatever the channel.
13. ~~Advance-pay proof~~ Answered 17 Nov: the proof is an attachment on the order (or the
    MedRep's reason), and Finance checks it there.
14. ~~Approvals~~ Answered 17 Nov: Management approves every order that comes in, of every
    channel (B2B, B2C, Government, hospitals…); nothing skips it.
15. ~~The invoice~~ Answered 17 Nov: made when Management approves.
16. ~~Look~~ Answered 17 Nov: the hub's look — its text style, sizes, colours and background.
17. **Medicines with no price** (17 Nov check): 22 of 280 have no price for any buyer, 15 of them
    in stock (FinaGet 5 mg, SevelaMed, Cizigla, TemoGet-20…; list in `.data/lists/medicines-without-price.csv`).
    Who sets them, and from which list?
18. **One price for everyone**: on 151 medicines the hospital, doctor, distributor and drugstore
    prices equal the patient price (as the 2026 price list gave them). Right, or do they need their own?
19. **VAT, crmnew vs Zoho**: crmnew takes VAT from the 2026 price list's Tax column (VAT / VE); on
    33 medicines Zoho says otherwise (AmloGet, Anastrozole, Letrozole, OndaGet: VE in the list, 12%
    in Zoho; AmioGet, CefazoGet…: 12% in the list, no tax in Zoho). List in
    `.data/lists/vat-crm-vs-zoho.csv`. Zoho's own taxes: 12% or none on 143,158 invoice lines; no 15%.
20. **Demo prices left on real medicines**: HydroxyGet has a bidding (Government) price of ₱9,200 a
    piece from the demo (its patient price is ₱31.25; it is the only bidding price there is), and
    Anastrozole / Letrozole carry demo prices and a demo "November promo". Clear them? And where do
    Government (bidding) prices come from?
21. **Billing company changed after the invoice**: the invoice keeps its row and takes a number in
    the other company's series (the old number stays only on the timeline). Allow that, or refuse
    changing the company once the invoice is made?
22. ~~Withholding tax~~ Built 17 Nov (step C1, as Zoho kept it): Finance types the tax withheld and
    its Form 2307 number with the money; it settles the invoice, is no cash in, never given back.
23. **Businesses filed as patients**: 93 customers named like businesses (pharma, trading,
    medical…) are kind "patient" from the Zoho import; with the Rx rule their orders would wait
    for a prescription. List in `.data/lists/patients-that-look-like-businesses.csv` for the heads.
24. **Delivery method on the order form**: the hub's MedRep picks it (Lalamove, pick-up…); crmnew
    keeps your 14 Nov rule that the MedRep doesn't choose delivery and Dispatch picks it when it
    ships. Keep it with Dispatch? (Likewise the hub let a MedRep raise an order for another MedRep;
    crmnew keeps "a MedRep places only his own".)
25. **Price check made automatic**: each line now shows how far it is from the list ("−5.9% vs
    list") and Management sees the order's own % and the customer's past prices. To let the system
    say "fine to approve" by itself, what counts as fine? (e.g. up to N% below the list, or not below
    the price this customer paid last time.)
26. **Christmas offers, the patient ones** (Aryan, 17 Nov: "Christmas offer" is only a name, no
    days — loaded, running until ended). The file says a patient promo on a
    prescription medicine needs Regulatory clearance: 92 such are held back — load them once
    cleared? 11 SKUs in the file aren't in our list (GM-4313, GM-4640, GM-4340, GM-4539, GM-4316,
    GM-3185, GM-4283, GM-3398, GM-3690, GM-1752, GM-3545): add them, or leave them out?
27. ~~Cold packaging~~ Answered 17 Nov (Aryan): the styro box is an item in stock like a medicine,
    any price on it in Inventory, and **Management types what the cold chain costs on the order**.
    Built (change log 92). **Still open: the shipping charge** below.
    The question as asked: **The cold-packaging fee and the shipping charge** (plan 18 step 3; neither is in the hub,
    both were typed in Zoho). Cold: Zoho's 2026 invoices carry "Packaging : Cake Roll with
    Cover-Styro" or "Split Box Styro" on 607 of 11,552 invoices, at a price typed each time (Cake
    Roll ₱89 most often, ₱0 on 104, also ₱54, ₱44, ₱154…; Split Box mostly ₱0), and the old price
    list said Docetaxel's price "incl. of cold chain pack". You said "Cold Management" is an
    Inventory item with its fee set there, on every cold delivery. How much is it (one fee, or by
    box size), is it charged on top of the price or already in it, and is the styro box kept as
    stock (Zoho counted 441 Cake Roll, 462 Split Box) or only a fee? Shipping: Zoho put a shipping
    charge on 120 of this year's invoices (₱150–₱300): does Management add it when approving?
    Until then the cold medicines are marked and packed cold, and the fee is not added.
28. **A credit memo for each credited return**: Zoho made a credit note with its own number
    (CN-00893…) for every return; crmnew takes the credit off the invoice and keeps the return's
    RET- number, with no printable credit memo. Does the BIR need one (a "credit memo" with its own
    series per company, like the invoices: GetMeds going on from Zoho's CN-00893, 2MG its own)?
29. **Field expenses** (22): the per diem and TA a day for Head quarter / Ex-station /
    Out-station (or the fare chart by km), and the fixed allowances (communication, car plan): who
    gives the numbers? Who approves after the team lead, above what amount, and does Finance pay
    them with payroll or apart? Until then: rates 0 (Management or the Admin type them), the team
    lead approves each line.
30. **The phone's place in the field** (22): keep a trail every few minutes while the day runs
    (SEFMED's track report), or only at start, I'm here, close and stop, as built?
31. ~~The app's name and its people~~ Answered 20 Nov: no separate app; it lives in the MedRep's
    pages, with the company tree's people.

32. **The real KPI cards** (23): the field's, B2B's, CLIDP's, MT's, Bidding's, PAP's and the leads'
    KPIs and weights are interim (section 23). HR or Aryan to give the real ones; they change in
    `scores/recipes.ts` without touching the data.
33. ~~Which medicines~~ Answered 25 Nov by the bidding system's developer: Inventory's medicines (generic, strength, form, brand) are the official list; a tender for our molecule in a strength we do not keep is NOT shown in New, only in Everything found. Asked before: **Which medicines the tender finder looks for** (24): every active medicine with a generic
    name (as built), or only a bidding list (the friend's app used the B2B price list and the
    team's PRODUCT LIST)? And when a tender asks for our molecule in a strength we do not keep:
    show it to the team (as built: "pick the medicine") or hide it (the friend's app hid it)?
34. **The bidding team's Excel sheets** (24): the Opportunity sheet exported from the screened
    list, and the Overall_Abstract workbook (import / export): still needed once the tenders, the
    bids read and the Bid report are in the CRM, or do the CRM's pages replace them?
35. ~~Where the robot runs~~ Answered 23 Nov ("whichever is right"): on GitHub's computers
    (section 24). **Still open: whose PhilGEPS log-in** it uses for the tender papers and the
    awards (PhilGEPS and PS-PhilGEPS accounts; PS-PhilGEPS needs a person to tick its captcha now
    and then). Until then it reads the public notices only.

36. **Whose tender papers the robot gets** (24): only the notices the team screened (as built: a
    person decides what is ordered in the company's name), or every open notice that asks for our
    medicines, as the friend's app did (more is read, more is ordered)?

37. **A key to read the bidding system's database** (25, step 1): its address and a key that
    may read (the friend has both), put as two GitHub secrets. Without them the bridge does nothing.
38. **The hospitals' contacts** (25, step 4): the 40 hospitals' contact persons, numbers and
    e-mails in the bidding system: are they the CRM customers' own contacts (kept on the customer,
    seen by whoever sees the customer), or the bidding team's own list?

39. **The old purchase pages** (30, answer 5): is anyone in Purchasing still using `/purchases/old`?
    If not, retire them; if so, their purchases must reach the books, or BIR's purchase list
    (SLP / SLI) misses them. Aryan is asking Purchasing.
40. **MedReps' expenses to Finance** (30, answer 6): once the team lead approves a claim in Visits ›
    My expenses, how does Finance pay it back: one payout per claim, or one per MedRep per month?
    And which account does each expense head go to (ER Fuel, ER Meals, Mktg Activities…)? For the
    accountant.
41. **The chart of accounts on live** (30, answer 7): does live have Zoho's whole chart? Since 27
    Nov the forms take only the chart's accounts, so every account Finance uses must be in it (the
    Starter chart button adds the ones the BIR part needs).
42. **The typed VAT** (30, answer 4): the accountant's yes that the books take the typed VAT.

43. **Zoho's payments as "collected"** (Collections, My KPIs): should the money Zoho recorded as paid
    count as collected, or only what is taken in this CRM?
44. **Honey Cordero's territory** (Headquarters, 28 Nov): 366 customers sit in the territory named
    after her, not under an HQ. Which HQ (or HQs) do they belong to?
45. **"Present" for a field CHC** (Who's working): pressing Start working, or any use of the app?
46. **A target after a move mid-month** (Sales vs target): a target follows the person, sales stay
    with the HQ. So after a move the old HQ keeps its sales with no target, and the new HQ gets the
    whole month's target against only the sales after the move. Is that right?
47. **A head placing orders**: Javed has New order in his menu. Should a head place orders
    himself, or only see his team's?
48. **Reorder levels** (Medicines & stock): who sets each medicine's reorder level?
49. **Speed for a head**: should a head's Speed page keep the other desks' staff ranking?
50. **The 31 test medicines**: hide them from the lists?
51. **Doctors on Headquarters**: the counts read the names typed on Zoho's orders, so one doctor
    typed two or three ways counts two or three times (EAST AVE: at least 33 such). Keep counting
    as Zoho typed them (27 Nov: leave Zoho's typed names), or count only doctor records with a PRC
    number?
52. ~~**Care groups**~~ answered 28 Nov: "I never understood care groups; not needed, remove it" (change
    log 288).
53. ~~**A referral's doctor**~~ answered 28 Nov: "on a referral order the doctor's name must be put"
    (change log 288).
54. ~~**The towns inside an HQ**~~ answered 28 Nov: yes, Javed sets them, on a page apart from
    Headquarters (change log 288).
55. **Days left in the month** (Sales vs target, Targets, a seat's page): count working days, as
    the scorecards do, or calendar days? On Sun 29 Nov they said "1 day left" while Mon 30 Nov is a
    holiday (change log 305).
56. **The Online desk's refills**: one list for the whole desk, or each agent her own patients (as
    today)? The heading says the desk's.
57. **Cash paid at the door**: it reads "Overdue 1 day" (Management's check, the CEO's Home) until
    Finance records the rider's cash in the bank. Right?
58. **NBD**: an enquiry from someone who already ordered (any order not cancelled, even not invoiced
    yet) is not new business. Right?
59. **Team today**: someone on approved official business or working from home who hasn't started a
    field day reads "Absent" (Who's working says "Not in yet"). Change it?
60. **A guarantee-letter patient's own file** says "60 days after delivery", like his letter's order;
    his own later orders start so unless the seller picks others. Or cash on delivery?
61. **"New order" from the Online desk's refill rows** opens the order form with no case, so Javed's
    Online desk counts miss it. Should it open a case?
62. **A case typed by hand and left at "New"** isn't counted on the desk's waiting tiles (Messenger
    chats only). Count it?
63. **Customers to check**: Management's menu says "Customers to check", the page "New customers to
    check" (decision 7 keeps "New customers" for a first invoiced order). Same words?
64. **Our rider and the address**: a courier is refused without a delivery address; should our own
    rider be too?
65. **An invoiced order's address** can't be changed (only Dispatch's hold and Management taking it
    back). Or should Dispatch type the address when shipping?
66. **Javed reading the Online desk's cases** (read only), as decision 5 lets him read guarantee-letter
    cases? His Online desk rows open nothing until then.
67. **Advance pay waiting for Finance's check**: shown apart, not owed; should someone be told?
68. **Honey reading her team's guarantee-letter cases** (Javed can, decision 5)?
69. **Fhaye's score card** counts "days with an invoice": her orders are credited to the MedRep or the
    desk, so it can never count her work. Another measure for PAP?
70. **An enquiry the desk hands to PAP** leaves Javed's Online desk count (it shows on the Guarantee
    letters card). Keep it there too?
71. **"Admin" as an owner** of Online desk enquiries: take it off the list?
72. **Fhaye's "Create New Order"** for a MedRep's patient (not a letter) would be her own sale (MD
    Telesales · ON SITE). Whose should it be?
73. **Mary Jane's attendance on 17–18 Nov** (Metro Manila special non-working days) reads absent:
    is her place of work Metro Manila?
74. **Still open from 301**: a day never stopped (tell him and Honey the next morning?); an order from
    a doctor's visit starting on "No PO · Doctor dispense"; about 28 more test-looking items; whether
    a team lead reads the cases.
75. **A Finance hold and a new proof**: the hold ends by itself when the seller adds a payment proof
    only if it was for the missing proof (no proof on the order when held, and its reason says proof
    or slip; Finance's one-press "No proof of payment yet"); every other hold stays, its reason kept
    (change log 305). Right?
76. **A guarantee-letter patient's own page** says "Owed now ₱0" while Collections and the CEO's
    card list the agency's money under his name ("The agency pays"). Keep it so?
77. ~~Questions 55–76~~ answered by Aryan on 29 Nov afternoon (change log 306): each built or decided as he said; what he left to me ("see it your way") decided by the rule nearest to it.
78. ~~A quotation with a rate under the list: should it wait for Management before it goes to the customer?~~ Answered
    by Aryan, 7 Dec (change log 378): no step of its own. It becomes a normal order and Management approves or sends
    back its price there, as on every order.
79. Should a kept report be **emailed on a schedule** (Zoho does this), and to whom? Example: "Sales by seller" to the
    CEO every Monday at 8. Not built: nothing is sent until Aryan says who gets what. (39)
80. ~~An office seller's "place"~~ **closed 7 Dec** (Aryan: "see it your own way; the place is the big thing, not
    the people's names"): an office seat's place is its desk, "Desk b2b5", the seat's own login ID (41). Still open
    from it: the five Hospital TeleSales seats carry the job title "MD Telesales", the name of Javed's team; what
    should it say? (40)
81. **The photo against the Company tree** (nobody invented, so left as it is): the photo has Arlene and Jasper
    selling in Modern Trade (the tree: two empty seats); Pillow, Khayzee and Joana in B2B (the tree: empty seats DHON,
    PILLOW, CHARLE, and Winbelle Faith Gomez and Benjie Dan Lacebal with no target); RX | ILOILO (not on the tree);
    Zamboanga vacant (the tree: Maycarl Degamo). On the tree and not on the photo: Saurav Kumar (District Sales Coach,
    Mindanao) and Claire Gallana's second seat "CRR – Mindanao". Who sits where? (40)
82. **A head's Home in Hospital Division and Sales & Marketing** is the Prescription business's, as built with Aryan
    for Javed: "How the month's orders came" (doctor referral, doctor dispense) is all zeros for hospitals ("Others:
    not said 47"), and "Orders by person" is 35 rows before the KPIs. Proposed, not built: for those heads, orders by
    kind of customer (hospital, government account, doctor, patient) in its place, and the chain of their own business
    (team, lead, person, customer) as on the CEO's Home. (40)
83. ~~Two field seats still named after people~~ **closed 7 Dec** (Aryan: "you name it accordingly"): Modern
    Trade's two empty seats are said by their seat, "Seat mt1" and "Seat mt2", until they get towns on the map or an
    HQ's name (41).

## 14. Change log

- **14 Nov 2026** Plan written. Decided by Aryan: rebuild with an all-new UI; follow the hub's
  flow; MedRep only places his own orders and does not choose delivery; Inventory first, by
  batch and warehouse, with all prices; MedRep taps a price and gives a reason for a lower one;
  Management sees list price against given price; Medicine box on Management's screen; MedRep
  sees his area and his orders as cards; purple look with Leads-style cards; Company tree and
  CEO Home kept from the old CRM as they are.
- **14 Nov 2026 (later)** Aryan: everything is new, the database too; Claude has a free hand on
  the technology; build it in phases. Section 10 rewritten: nothing is imported from the old
  code, one company, a new database, our own sign-in.
- **14 Nov 2026 (evening)** **Step 0 built** in `new/`: the API (Hono, Drizzle, embedded
  Postgres locally) with tables `channel`, `area`, `person`, `session`; sign-in, sign-out, change
  password, lock after 5 wrong passwords; the web app (React, Vite, Tailwind) with the sign-in
  page, the frame and each role's menu, a Home showing the person's area, channel and who they
  report to, and an honest "not built yet, comes in step N" page behind every menu link not yet
  made. Checked: 8 API tests, typecheck, a production build; walked in the browser as the MedRep
  and Management on a desk and a phone; all nine demo roles sign in; "who is asking" is one
  query, about 2 ms on this computer. Not done: nothing is deployed and nothing is committed.
  **Next: step 1, Inventory.**
- **14 Nov 2026 (night)** **Step 1, Inventory, built.** Tables (migration `0002_inventory.sql`):
  `warehouse`, `medicine`, `medicine_price` (one per buyer type: patient, hospital, doctor,
  distributor, drugstore, bidding), `promo` (dated), `price_change` (history), `batch`, `stock`
  (what is on the shelf per batch per warehouse; can never go below zero), `stock_move` (every
  change, kept for good), `incoming` (expected deliveries), `stock_news`. Screens: **Inventory**
  (every medicine with stock per warehouse, free to sell, coming, nearest expiry, status; tiles
  for out / low / expiring that filter; search), **the medicine's page** (batches by warehouse
  with expiry, all prices and promos, what is coming, what moved, price history), **Stock coming
  in** (expected deliveries, received with one button), stock news on everyone's Home. Who may:
  everyone reads; Dispatch, Management and Admin receive, move, count and post news; Management
  and Admin add or edit a medicine; Inventory and the CEO change prices and promos (14 Dec; before, Management).
  Rules: receiving asks the batch and expiry and refuses an expired batch or a batch number
  already on file with another expiry; a stock count that differs needs its reason; a move
  can't take more than is there; the same medicine (name + strength) is never listed twice;
  one open stock notice per medicine. Checked: 20 API tests, typecheck, production build; in
  the browser as Dispatch (received stock: 35 → 135), Management (changed a price, history
  kept) and the MedRep on a phone (reads only). The list is 7 queries, a medicine's page 10.
  **Not in this step, on purpose:** "promised to orders" (comes with orders, step 3), and the
  real medicines, prices and stock (imported from Zoho at the switch; what is there now is six
  demo medicines). Not tested against a real Postgres server yet (only the embedded one).
  **Next: step 2, hospitals, doctors and patients.**
- **14 Nov 2026 (late night)** Aryan: a separate person runs inventory, and imports have costs
  on the way in (section 5.1). Built: the **Inventory role** (demo login irene); migration
  `0003_purchasing.sql` (`supplier`, `purchase`, `purchase_line`, `purchase_cost`, the batch's
  `unit_cost`; the first "expected delivery" list is gone, purchases replace it); screens
  **Purchases** (list, new / edit, the purchase page, Receive, Change costs) and **Suppliers**;
  each batch's cost and the margin on the medicine's page for those who may see them.
  Management no longer receives or counts stock (Inventory and Dispatch do); it still adds
  medicines and sets prices. Checked: 25 API tests (the landed-cost sums were worked out by
  hand first), typecheck, production build; in the browser as Inventory: received 180 of 200
  boxes on PO-00002, the batch landed at ₱915.11 beside the older batch at ₱905, same selling
  prices, margin shown. Not done: partial receipts in several deliveries (one receipt per
  purchase for now), paying suppliers, and the real suppliers and purchases.
- **14 Nov 2026 (later still)** Aryan: Inventory needs an **All medicines** list, in the left
  menu (not a tab on top), with everything about each medicine. Looked at the company's Zoho
  Inventory item page (read only) for what an item carries: SKU, unit, manufacturer, brand,
  strength, product type, molecule, packing, category, form. Built: migration
  `0004_medicine_details.sql` (the medicine's `sku`, `unit`, `manufacturer`, `brand`,
  `category`; a SKU names one medicine only); the **All medicines** screen in every role's left
  menu: name, SKU, molecule, form and pack, category, maker, Rx / VAT, every price, the running
  promo, stock, and the average landed cost for those who may see costs; search by name,
  molecule, SKU or maker; a category filter; a Details card on the medicine's page. The stock
  list's menu link is now "Stock". 27 API tests. Zoho also keeps front / rear photos of a
  medicine, a product status and the senior / PWD discount flag: not built yet.
- **14 Nov 2026 (night, last)** Aryan: sold by the tablet, so the tablet is the main unit and
  every buyer's price is per tablet (section 5.0). Built: migration `0005_pieces.sql`
  (`medicine.pack_size`, `medicine_price.pack_amount`); prices per piece and per pack in the
  Prices form; packs shown beside pieces on Stock, All medicines and the medicine's page; the
  purchase form counts pieces and shows the packs. The demo data is now by the tablet (the
  tests keep their own fixed stock in `fixture.ts`). 28 API tests.
- **14 Nov 2026 (step 2)** Built the masters (section 6.1): migration `0006_customers.sql`, the
  customers API (`apps/api/src/customers`), the screens Hospitals, Doctors, Patients,
  Customers, My area, the customer page, Add / Edit customer with the old-customer check, and
  Management's New accounts. The MedRep's Home shows how many hospitals, doctors and patients
  his area has. 37 API tests, typecheck, production build. Walked in the browser: as the MedRep
  (sees only his area; "Chong Hua" typed in Add shows it is already on file elsewhere; a
  patient typed with a number on file shows the old patient; added a patient), as Management
  (New accounts, Mark reviewed, payment terms refused without days, then saved), and at phone
  width. Still awaited from Aryan: the price list link. Next: step 3, the MedRep's Home and
  New order.
- **14 Nov 2026 (late night)** Aryan: the screens looked poor and the hub and Zoho had not been
  studied properly. Studied the hub as Management (every menu, one order with its tabs and
  timeline), every section of Zoho Inventory, SAP Fiori's real theme and the old CRM's Zoho
  screens; the findings are section 9.1. Rebuilt the look on SAP Fiori Horizon with our purple
  (section 9): new frame with a working search and a grouped menu, Home as a dashboard
  (`/api/overview`), the stock ledger as **Adjustments**, **Transfers** and **Receives**
  (`/api/moves`), Purchase orders as a table with tabs and a "What's next" strip, tables on
  Customers, page heads with facts on the medicine, purchase and customer pages. 41 API tests,
  typecheck, build; every screen opened in the browser at desk and phone width. Not done yet:
  the medicine page as tabs (Overview / Batches / Prices / History), adjustment reasons, and the
  order screens themselves (steps 3 to 6), which follow section 9.1.
- **14 Nov 2026 (night, after Aryan's review)** Aryan: the new look was worse than the old
  CRM's; purple rejected; Management's menu was full of things that are not its work; an Admin
  page of apps was missing; channels and their reports had no place. Changed: the look is now
  the old CRM's (section 9), Inventory copies Zoho the way the old CRM did; menus are desks
  and apps (section 9); the Admin and CEO start on a page of apps; Management's menu is Home
  and New accounts; migration `0007_channel_head.sql` names each channel's head on the channel;
  Reports → Sales channels (`/api/reports/channels`). 42 API tests, typecheck, build; opened as
  Admin and Management, desk and phone width. Aryan also said the old CRM's channel head and
  team logic had errors: it is not copied (section 9).
- **14 Nov 2026 (night, Management)** Aryan: Management's screen must be the hub's work
  (approve what the MedRep placed, see everything about it), as designed on the canvas
  (artboard "Checks"). Built: migration `0008_orders.sql` (`sales_order`, `order_item` with the
  price picked, the list price and the reason, `order_event` = the timeline); `apps/api/src/orders`
  (placing, the board, the dashboard, the list, the order page, Approve / Send back / Reject /
  Hold / Exception / Take off hold / Cancel / Place again, each written to the timeline under
  a row lock). Statuses and tile groups after the hub's state machine; "stuck" = no move in 48
  hours. Screens: **Orders to check** (cards: avatar, customer, code and amount, New and the
  wait, channel, kind, terms, city, medicines, MedRep and area, what the system found as pills,
  Next action, the six-step strip, Approve / Hold / Send back; tabs Needs you, With Finance,
  With Dispatch, On hold, Delivered today; channel and MedRep filters; "Approve the N with
  nothing found"; Medicine check and Stock to watch on the right), **On hold** (the hub's
  Exception Hub), **All orders** (the hub's log with search, status, MedRep and dates),
  **Dashboard** (the hub's Global Dashboard), the **order page** (header, details, findings,
  the stage's buttons, tabs Audit timeline / Order items / Payment / Dispatch) and **New order**
  (customer, medicines with the price tapped, a reason below the price, delivery). An order by
  Management skips the queue, as in the hub. Credit customers go from approval to invoicing,
  others to Finance. 53 API tests; walked as Management (hold with a reason, approve the clean
  ones, place an order below price: refused without a reason, then placed). Not walked yet as
  the MedRep in the browser (covered by the tests). Not built: Finance's and Dispatch's steps
  (the orders stop at "With Finance"), the MedRep's own Home, refunds, attachments on an order.
- **14 Nov 2026 (night, Aryan's review of Management)** The order cards weren't premium:
  **Orders to check is now drawn exactly like the old CRM's Leads & enquiries desk**
  (`frontend/components/lead-desk.tsx`, its classes lifted as they are): title with a count
  pill, one toolbar card (work tabs with counts, the step line Waiting > Payment check > To
  invoice > Awaiting payment > To pack > Packing > On the way > Delivered | On hold, Cancelled,
  search, channel and MedRep), cards grouped by the day placed, each card the Leads card
  (avatar, name, order number and amount, type pill, channel, terms, city, medicine, MedRep,
  what the system found, Next action, the strip: done green, current blue with a ring, held
  red). The hub-copied **Dashboard and Exception Hub pages are removed**; On hold is the same
  board on its hold tab. **Order numbers are 2MG-500001…** (the company's style, migration
  0009) instead of GM-YYYYMMDD-NNNN. **"New accounts" is now "New customers (to check)"**: the
  hospitals, doctors and patients a MedRep added that Management hasn't checked; their orders
  still go through. When the old CRM's orders are imported, their numbers are kept and the
  series continues after the highest.
- **14 Nov 2026 (night, MedRep from the start)** Aryan: start the line from its start, the
  MedRep. Built as the canvas artboards "Main" and "NewOrder", in the old CRM's look:
  **MedRep Home**: my area (channel, cities, hospitals, doctors, customers not ordered in 60
  days, who I report to up the line), one big New order button, my sales this month (orders
  placed, value, today, days left; the target shows once Management sets one: not built),
  where my orders stand (with Management / Finance / packing or on the way / delivered this
  month, each opening My orders), each order sent back or on hold with its reason, stock news,
  my latest orders as the same cards Management sees, worded for the MedRep ("Management is
  checking it: below hospital price", "Sent back to you: … Fix it and place it again").
  **My orders**: those cards with tabs, grouped by day. **New order**: the MedRep's band (his
  order, his area), the customer as a card (kind, city, last order, in / not in his area, terms,
  licence, new and not checked), "New customer"; medicines added by search, each with its stock
  by warehouse, what is coming or the nearest expiry, the prices to tap (the customer's own kind
  first, then the promo), a quantity stepper (starts at one pack), "Give a lower price" (the
  price given, why, how far below: Management decides); payment terms as set by Management,
  needed-by day, deliver to, receiver and number, the customer's PO number (migration 0010);
  a note; subtotal, lower price given, total; what Management will see; a bar with the total
  and Place order. API: `/api/orders/mine`, `/api/my/area` (quiet customers, reporting line),
  the customer's last order day. 55 API tests; walked as Ryan (desk and phone width): placed
  300 Anastrozole at ₱41 with a reason, and it showed at the top of Sarla's Orders to check
  with "Below hospital price". Not built from the design yet: papers (PO photo, payment proof),
  "Invoice from" (2MG / GetMeds), a doctor on the order, saving a draft, the monthly target.
- **14 Nov 2026 (night, the rest of the MedRep design)** Built what the canvas "NewOrder" and
  "Main" still had: **Papers** on an order (purchase order, proof of payment, prescription,
  guarantee letter; photos made smaller to WebP on the phone, PDFs as they are, 10 MB at most;
  migration 0011 `order_file`, kept in the database for now; removing one keeps it, marked
  removed; the timeline says who attached or removed what). A customer who pays in advance with
  no proof of payment is a finding Management sees ("No payment proof"); the proof is "Not
  needed" for credit and COD customers. The order page has a **Papers** tab (view, add, remove)
  and the card shows the papers on file. **Invoice from** 2MG Inc. or GetMeds Philippines Inc.
  **Doctor (if any)** on the order (a hospital's own doctors offered first). **Save draft**
  keeps the form on that device (not the photos) and brings it back when New order is opened
  again; placing the order clears it. **Monthly targets** (`sales_target`): the Admin and the
  CEO set anyone's, a head or team lead their own team's, on **Targets** (in the head's and
  team lead's menu, and in Reports); the MedRep's Home shows the bar with a mark where the month
  is ("44% · should be 47% today"); a target counts the orders the person placed in the month.
  **Order numbers no longer skip**: they come from a counter inside the order's own
  transaction. 58 API tests; walked as Ryan (draft saved and brought back, an order with a PO
  photo, GetMeds and a doctor), Vanessa (set Ryan's target) and Sarla (the card shows "PO").
- **14 Nov 2026 (late night, step 5: Finance)** Built Finance's desk after the hub's Finance
  screens, on the Leads-style board Management has: **Orders to check** with Needs you
  (payments to confirm and orders to invoice), Not yet with Finance, With Dispatch, On hold and
  Delivered today, the step line, and on the right what customers owe (overdue first) and what
  came in this month. **Confirm payment** (advance: look at the slip, type what came in, tick,
  confirm: payment, invoice and the move to Dispatch in one transaction), **Make invoice**
  (credit and COD; several at once when nothing was found), **Hold** at Finance's step (the slip
  attached sends it back by itself). **Invoices** (Zoho Books' list and document: company, bill
  to, terms, due date, VAT split, payments, balance, print), **Payments received** (by month and
  way), **Customers owe** (by age), **Refunds owed** (cancelled after paying, until given back).
  The order page shows the invoice's state beside the order's, and its Payment tab the invoice,
  payments and Record payment. Management's cards now say when a customer is overdue or over
  the credit limit. The `invoiced` order status is gone (migration 0012 moved such orders to
  Ready for Dispatch): paid is a fact of the invoice. Admin and CEO have a **Finance** app. 71
  API tests; walked as Fiona: made an invoice, held an advance order for want of the slip, the
  slip attached by Sarla sent it back, confirmed the ₱1,500 with the slip in the dialog (invoice
  2MG-SI-000007, paid), recorded the rest of a partly paid invoice by GCash, gave back the money
  of an order Sarla then cancelled; Customers owe, Payments, the phone width and the Admin's
  Finance app checked. Not built: refund requests with returned goods and credit notes (step 6),
  paying suppliers (bills), BIR forms (2307), the month's sales figures (step 7).
- **14 Nov 2026 (late night, step 6: Dispatch)** Built Dispatch's desk on the same board:
  **Pack** (each line's batches from the order's warehouse, the first to expire filled in and
  changeable, never an expired one; the pieces leave the shelf into the box, logged as "Packed
  for an order" with the order number; migration 0013 `order_pick` keeps the batches and their
  landed cost), **Unpack**, **Ship** (courier with tracking now or later, our rider, or picked
  up at the warehouse), **Delivered** (who received it, the day, the signed receipt's photo;
  a COD invoice falls due that day), **Came back** (back with Dispatch, still packed), **Hold**
  at Dispatch's step, a printable **Delivery receipt**, and **Shipments** (on the way,
  delivered). The order page shows what is in the box, how it went and the tracking; MedReps'
  cards say "On the way with J&T Express · JT0045…". Each desk takes off only its own holds; a
  parcel on the road can't be cancelled; cancelling a packed order puts its pieces back.
  "Completed" now means delivered and paid. Fixed on the way: a cash-on-delivery order went to
  "Confirm payment" instead of "Make invoice"; Management's own orders had no warehouse. 79 API
  tests; walked as Marco: packed Olivarez's 150 Letrozole from batch LT2407 (Main 3,100 → 2,950),
  shipped with J&T and its tracking, printed the delivery receipt, marked it delivered, and
  brought back a parcel the hospital didn't receive. Not built: sales returns and credit notes
  (goods coming back after delivery), refund requests, the hub's pharmacy check before packing.
- **14 Nov 2026 (late night, step 7: team leads, managers and the CEO)** One sales rule for every
  page: a sale is what Finance invoiced, counted for the order's MedRep and channel
  (`apps/api/src/sales`). **Team lead and manager Home**: the team's month (sold against the
  team's targets with the pace marked, today, placed, stopped), each person under them by who
  reports to whom against their own target, and the team's orders on hold or sent back; a head
  sees the whole branch. **CEO Home** brought over from the old CRM in its approved shape and
  look (the four figures, "Your company" as the eight apps with their figures, channels against
  target, Needs you), for the CEO and the Admin; the separate page of apps is gone into it.
  **Company tree** brought over unchanged (`apps/web/src/company/tree.ts` is the old
  `frontend/lib/company-tree.ts` as it was), fed by `/api/company/tree`. **Reports**: Sales by
  channel now with sold, target and the pace bar by month; Sales by person. The MedRep's Home
  bar and Targets now count sold (invoiced), with placed shown beside it. 86 API tests; walked as
  Naresh (Home, tree, channel report), Daniel and Vanessa (their teams, phone width). Not built:
  the tree's map (it needs each area's places), a channel head seeing only their channel's
  report, the Online desk (step 8).
- **15 Nov 2026 (step 8a: the Online desk)** Leads & enquiries and the case page rebuilt on the
  new order line (`apps/api/src/online`, `apps/web/src/pages/leads.tsx`, `lead.tsx`,
  `apps/web/src/online/`): the old desk's cards, queues and step line; the old journey chart;
  papers per road; the quotation with the senior / PWD relief; the GL application and letter;
  "Place the order" asking cash on delivery or paid in advance, then the order goes to
  Management with the agent as the Online channel's MedRep. Seven demo cases at every step.
  93 API tests; walked as Jane (filed an OSCA ID, placed a senior order at ₱6,960 after the
  relief and a COD order, added an enquiry on a number already on file, quoted below the patient
  price with its reason, marked it sent by Viber), as Sarla (the orders in her queue as ONLINE)
  and as Naresh (read-only), and at phone width. Fixed on the way: the next step said "osca id";
  a new case showed the prescription as not needed before its quotation; the new-customer finding
  said "a MedRep added it" for the Online desk too. Next: 8b Messenger and email.
- **15 Nov 2026 (step 8b: Messenger, email and the Inbox)** Facebook pages and mailboxes are
  connected under Channels (tokens and passwords sealed); Meta's webhook and a two-minute pull
  bring each person's messages and photos onto their case; email is read from the INBOX with new
  senders held for "Make enquiry"; the agent answers from the new Inbox or the case's chat panel,
  on Messenger within Meta's 24 hours or by threaded email (`apps/api/src/online/messenger.ts`,
  `email.ts`, `conversation.ts`, `inbox.ts`; `apps/web/src/pages/inbox.tsx`, `channels.tsx`,
  `online/chat.tsx`; migration 0015). 103 API tests (10 new: the signature, a page connected
  late, photos, echoes, reads, reactions, the 24 hours, a lost case reopening, the history pull,
  holding and letting in senders, threading, setting a sender aside). Walked locally with Meta and
  mail answered on this computer: Naresh connected a page and a mailbox; Jane answered Rosa on
  Messenger, made Liza's email an enquiry and answered it, opened Ben's chat from his case and
  filed his chat photo as the prescription; the Inbox at phone width. Fixed on the way: the
  Inbox's column grew wider than a phone; the lost dialog said its reason was optional. Next: 8c,
  the two websites.
- **15 Nov 2026 (step 8c: the websites)** Websites are channels, as many as the company has, each
  with its own secret, on the old CRM's contract. A website order opens a "Website order" case with
  its road, its medicines matched as the quotation and its documents to file; the order carries the
  website's delivery fee and payment; its status goes back to the website, signed, until taken;
  prescriptions and enquiries land on the person's case; the website's admin reads the progress
  (`apps/api/src/online/websites.ts`, migration 0016; `apps/web/src/online/website.tsx`, Channels).
  Orders now carry a delivery fee (in the total and on the invoice, VAT-able). 111 API tests (8 new).
  Walked locally: Naresh connected "2MG website" and got its secret; a signed senior order with a
  coupon and ₱150 delivery came in, the case quoted Imatinib at the website's price less 20% and
  matched the website's ₱2,670 to the centavo; Jane filed the Rx and OSCA ID and placed it (COD);
  Sarla approved, Fiona invoiced, and the stand-in website was told "confirmed". Fixed on the way:
  a case's money hid the delivery fee once the order was placed. Next: 8d, points and the
  quotation PDF.
- **15 Nov 2026 (step 8d: points and the quotation PDF)** Points on the owner's rules: 10% of what a
  patient actually paid for the medicines once delivered (never the delivery fee or points; the
  agency's money on a GL), by phone, never expiring, business buyers never; reconciled on every
  receipt, removal, delivery and cancel, the difference only; used on the case's order (regular
  road) and paid on its invoice by points, given back on a cancel. Points page and Company details
  (`apps/api/src/points`, `settings`; migration 0017; receipts now say who paid). The quotation as a
  PDF on the letterhead (pdf-lib), a 30-day link, sent on Messenger or emailed attached
  (`apps/api/src/online/quotation.ts`). 116 API tests (5 new). Walked locally: Naresh switched the
  program on; Teresa's website order was packed, shipped, delivered and paid in cash, and she
  earned 252 points (10% of ₱2,520, not the ₱150 delivery); Jane used 100 of them on her next
  order (₱1,500 → ₱1,400 to pay, 152 left); Ben's quotation went out on Messenger as a link that
  opens without signing in. Fixed on the way: a zero VAT line on the PDF. Next: 8e, points on the
  websites, then the switch.
- **15 Nov 2026 (step 8e: points on the 2MG website)** Aryan: 2MG only. The new CRM answers the old
  CRM's points calls unchanged (`/webhooks/store/2mg/points/manage`): the member's own sign-in opens
  their points (claim by number), My rewards with their orders, points held at checkout and taken by
  the case's order exactly once, given back on a cancel (the CRM's or the website's), the website
  admin's lookup and adjustment (`apps/api/src/points/website.ts`, `website-calls.ts`; migration
  0018). 125 API tests (9 new, each call sent as the website sends it). Fixed on the way: a website
  cancel before the CRM's order kept the checkout's points. Not walked against the real website
  (it would need the live secret). Next: the switch.
- **15 Nov 2026 (the Online desk's order, and every order page like the case)** Aryan noticed the
  old CRM's agent worked a case to the money while the new line split it, and asked me to choose:
  an Online case's order goes straight to Dispatch with its invoice unless it carries a discount, or
  a business buyer's credit / unchecked account (then Management checks it first); Finance is no
  step for it; the agent marks it delivered and records the money. MedReps' orders keep the full
  line. The order page for Management, Finance and Dispatch is now laid out like the case (journey,
  steps on the left with Money and Activity, the step's work on the right). A Leads list redesign
  was tried and put back at his word. 127 API tests (2 new). Walked locally: Sarla approved
  2MG-500074, Marco packed (batch AN2291) and shipped it (LBC), Jane marked it delivered and
  recorded ₱1,400 cash: the case is Done; Fiona opened Ryan's hospital order on Finance check.
- **15 Nov 2026 (the switch on the order; the invoice as Zoho prints it)** Aryan: no settings page
  for who checks orders; put the switch on the order form and make it automatic. Every order form
  now starts with "Send to Management" / "Send to Finance", off unless something is wrong on the
  order (then Management is locked on with the reason); the server checks again. Migration 0019
  keeps Finance's choice on the order. The invoice page is drawn as Zoho Books' invoice (looked at in
  Zoho, read only). 132 API tests (5 new). Walked locally: Ryan's New order showed "Goes straight to
  Dispatch", and picking a new drugstore that pays in advance locked Management on; Fiona opened
  2MG-SI-000009 as the Zoho-style invoice.
- 15 Nov: Field orders as the hub takes them: the MedRep picks division, sub-division and payment
  terms (migration 0020), Management completes the rest on the order; free goods as a ₱0 line of the
  same medicine; the MedRep's phone has a raised + for New order; the email is asked on every new
  enquiry and customer. Every order (hospital, doctor, B2B, BID, Online) emails the customer when it
  is confirmed, on the way, delivered and paid, once each, and "Send to customer" sends the newest
  step by email, WhatsApp, Viber, SMS, Messenger or copied text. 141 API tests (14 new). Walked
  locally: Ryan placed a HOS / PASAY / PDC 30 order with a Buy 1 Take 1 line from the phone; Sarla
  saw his details, approved it, and the hospital got "Your order 2MG-500075 is confirmed"; Marco
  shipped it and "is on the way" went with the LBC tracking; Jane re-sent Teresa's payment email
  from her case.
- 15 Nov (later): the old case page's look on every page (boxes, fields, dialogs, the top bar's
  2mg Inc. logo, no workspace icons, no black); the case page rebuilt as the old one (road picker,
  Intake, Owner, Add email, Orders on the number, Steps); hospital / doctor / patient pages with
  their whole story and who they are under; one customer per phone number (locked) and the
  Philippine phone format; All orders and the Leads desk with Cards / Table / Board; the invoice
  and a Sales order page as Zoho prints them; the Management / Finance switch for the office only
  (Management decides Finance on approving); the MedRep's New order (New customer first, Division
  and payment terms step) and Home (figures by period, the Hospital CHC scorecard, customers).
  Migration 0021 (indexes). 141 API tests pass. Medicine page kept as before at Aryan's word, with
  Prices & promos moved up and the case page's boxes.
- 15 Nov (night): Management's Home (figures by period, the queue to approve on it, sales by MedRep
  and channel); every orders board and customer list tells the MedReps apart (a strip with each
  one's count, Management's queue grouped by MedRep); Management's sidebar trimmed to Home, All
  orders, New customers and Look up (Orders to check and On hold live on the Home); a desk keeps its
  own sidebar on pages it lists; Medicines & stock shows the stock first. Three more demo MedReps on
  a local computer. 144 API tests pass.
- 15 Nov (late night): sent-back orders fixed by the MedRep with an answer (Sent back tabs for the
  MedRep and Management), Management takes back an approval within 30 minutes while the next desk
  hasn't acted, a price line and History on the approval card, each step's own clock and time
  record (migrations 0022, 0023), Medicine not available requests to Inventory, the A to Z bar,
  customer lists as cards with no initials tile; the MedRep sections on Management's queue removed.
  148 API tests pass.
- 15 Nov (night, later): Dispatch's desk (sidebar, Home with figures and the warehouse's work, the
  warehouse's own tabs, cards with where it goes, pieces, wanted-by and who has it in hand, came back
  with why, On the road with time out and row actions) and the bell for every role (migrations 0024,
  0025). 149 API tests pass.
- 15 Nov (night, last): Dispatch's and Finance's Homes back to the usual board at Aryan's word; every
  order list gets Cards / Table / Board (picked per person, remembered), with Dispatch's and
  Finance's work columns as their Board, loaded only when picked. 149 API tests pass.
- 15 Nov (night): plan for people, teams, desks and the SaaS shape written
  (`docs/architecture/new-crm-people-teams-saas.md`); nothing built yet, waiting for Aryan's answers.
- 15 Nov (night, after the plan): teams and seats built at Aryan's go (migration 0026): units, seats
  and who sits in them write each person's role, boss, channel and area; the CEO's Teams & people
  page adds a person with their login and place in one step, fills empty seats, covers, marks
  someone as left with their seat kept. 157 API tests pass.
- 15 Nov (night, last): My team for team leads and heads (seats under them, Needs you, a card per
  seat, a seat's own page); orders and customers filter by seat; a lead sees orders sold from any
  seat under them. 161 API tests pass.
- 15 Nov (late): Team lead covers Mentor and Coach; login IDs belong to seats (0027); My team with
  dates, charts, team chart and cards; Targets as cards; Messages and announcements (0028);
  sidebar hide on desktop; channels explained and the SaaS apps page planned.
- 15 Nov (late, after): stuck orders say whose step it is; Areas tab; team leads ask for people
  and the CEO approves (0029); the CEO's Company view drills company → team → person; See as
  (read only, 0029). 169 API tests pass.
- 15 Nov (late): sidebar folders and division list; one Back; Messages boxes replace the bell; region/area requests with team announcements; desk work for non-selling teams; Speed by person; CEO Home date range and money in/out; audit fixes T3 T5 T6 T20 T34 R2 M11 O33.
- 15 Nov (night): audit batch — cheaper buyer price flagged (M1); MedRep answers a hold or cancels a held order before Finance (R1); nothing ships unpicked (D33); stock shows On the shelf · Promised · Free and the order form and "Stock short" count earlier orders first (D1, M12); customers show owed, past due, credit used and days quiet, with sort and filter (C30, R21, T14) and a New order button (R22); the order form warns of past-due money and the credit limit (R8); the Online desk sees only its own customers (O30); search finds orders and people (T35); one late-limit table for Speed and the cards (F23, T31); DR paper named, Board "more" opens cards (D18, D21). 177 API tests.
- 15 Nov (night, 2): MedRep home "To collect" with ageing (`GET /api/my/collect`, R11); Who sold most counts selling leads and shows placed (T28); order form asks Inventory for a medicine we don't list (R9); Dispatch board titled "Warehouse: to pack and ship" with To pack / To ship / Came back / On the road tabs (D16, D17). 178 API tests.
- 15 Nov (night, 3): stuck counts time at the step (status_since), on lists, the dashboard and the CEO Home; a MedRep's sent-back order opens in its fix form; "haven't ordered in 60 days" opens those customers; the medicine page's margin takes VAT out of a VAT-inclusive price; the stock list has an Expired filter and the overview's tile opens it. Marked done what earlier batches had fixed (F17, F24, M2, R7, D15, D19). 178 API tests.
- 15 Nov (night, 4): a city belongs to one area of a channel (refused by name otherwise, T19); a courier parcel without tracking can still be marked came back (D22). 179 API tests.
- 15 Nov (night, 5): Stuck over 2 days (`/orders?stuck=1`, any desk) for the CEO's link and Management's sidebar (T30, M9); Finance and Management set a customer's terms and credit limit from its page (`POST /api/customers/:id/credit`, C31); a packed order handed over reads "Picked up by the customer" (D27); Finance's holds and delivered-today confirmed its own (F21). Whole-flow test kept passing; 183 API tests.
- 15 Nov (night, 6): cancelling a supplier order asks why and keeps it on the PO's note (D12, part); the stock list filters by warehouse (D20); Reject and Exception say what they do (M7). Whole-flow test and 183 API tests pass.
- 15 Nov (night, 7): Customers owe shows the MedReps and terms of the open invoices themselves ("Mixed" when they differ), not the customer's area MedRep or today's terms (F26, part); each order line shows what this customer paid last time when the price moved (M13, part). Whole-flow test and 183 API tests pass.
- 15 Nov (night, 8): Inventory overview has To reorder: medicines whose free stock plus what is coming falls short of the reorder level, the furthest short first, with New purchase order; it says so when nothing is short (D4, part). 183 API tests, whole flow passing.
- 15 Nov (night, 9): statement of account per customer (`GET /api/finance/statement/:id?from&to`, `/customers/:id/statement`, printable): brought forward, every invoice, payment and refund with the running balance, balance due and what is open by how late; linked from the customer's Money card; the whole-flow test checks it adds up (F26, part). 183 API tests.
- 15 Nov (night, 10), Aryan's direction: every role's Home shows its own work's data open, in the My team / Speed card look (`team/glance.tsx`): CEO — desk speed cards, orders right now, placed to delivered, who sold most, teams ahead, medicines, customers, then money and channels; team lead — his team's sellers, orders, medicines, customers and desk speed; Management, Finance, Dispatch — their own step card and who takes how long; MedRep — his orders right now. Setup (Teams & people, Areas, Requests) moved to a separate Admin panel; the CEO's sidebar keeps the figures. The way back is in the page (a small round ‹ and where you are), never in the top bar.
- 15 Nov (night, 11): CEO Home opens what its figures led to: Sales by channel (each channel against its target with head, people, customers, today) right under the figures; Customers owe us big (by how late, who owes most); Collected (by method, day by day, the latest payments). Every card has See all, opening its rows in place, and Open ↗ for its page. Payments received has the month at a glance on top. "Has left" moved off every seat row into its menu. The Admin panel link is the Admin login's only; the CEO's sidebar has none (the Admin panel will be designed apart). Channels stay fixed; their data (heads, people) will be edited in that Admin panel.
- 15 Nov (night, 12), Aryan's correction: the CEO Home's own four boxes open big and hold what their click leads to (Sales this month with its channels; Collected by method and day; Customers owe us by how late and who, cash on delivery apart; Orders right now with where they stand), no separate repeat cards, no number twice (the "To come in" side, the company tiles and the donut's middle went). Then desk speed; delivery time, what we owe, stock; who sells, teams, medicines, customers; Needs you. Customers owe is a full report (`GET /api/finance/owed/invoices`): every unpaid invoice with customer, MedRep, team, made and pay-by dates, days late, by customer / MedRep / team, cash on delivery apart. Sales by channel has no company tree: a channel opens its sellers, customers and medicines (`GET /api/channel-sales/:code`). Finance's and Dispatch's homes are their boards again.
- 15 Nov (night, 13): the Admin panel, the Admin login's own desk, apart from the CEO: Channels as Home (each channel's head, teams, team leads, MedReps, areas, vacancies at a glance), Add channel in one step (`POST /api/org/channels`: code, name, Division; its top box comes with it), each channel's structure page with the same seat dialogs as Teams & people, rename / Division / out of use (`PATCH /api/org/channels/:id`, refused while people work in it). Migration 0032 gives channels `division` and `active`; an order without a Division takes its channel's own, on the server and in the order form (`Me.channel.division`, the order-for list's `division`; the hard-coded code→Division map is no longer read), a new channel's MedReps, customers, orders and figures work like every other's; a channel out of use leaves the CEO's channels, the team menu and the company counts (its past sales still show in a period that has them). The CEO's sidebar has no setup. 186 API tests (new: `org/channels.test.ts`), whole flow passing.
- 15 Nov (night, 14), Aryan: the Patient Assistance Program stays a channel of its own, never inside Hospitals. The demo company puts it straight under the company; a box moved straight under the company becomes a business; the Admin panel never counts another channel's box as a channel's team, and flags a channel sitting inside another ("inside Hospital Division") with "Make it a channel of its own". MD Telesales (TS) still sits inside Prescription Business, waiting for Aryan's word. 187 API tests.
- 15 Nov (night, 15), the audit's open bugs: D11 a batch's cost when two purchases land in it (each received line keeps the pieces on the shelf and the cost it landed on, migration 0033; a later freight bill on either purchase works the batch out again, never wiping the other's share); D24 delivery needs the photo of the signed receipt (the API refuses without one on the order, field `proof`; the dialogs upload it first, so a failed upload is tried again and nothing is marked delivered without it); T1 one rule for whose a sale is (`creditedTo`: its seat's holder today, the newcomer on a handover day, else its MedRep) on team sales, targets, a channel's people and the KPIs, as My team counts by seat; R19 demo invoices are never dated before their orders (a completed order's story moves back with its overdue invoice; an open order's invoice is dated when Finance made it; old demo databases are put right on start); O27 the Leads desk has "Waiting on you" (unanswered messages, orders held or sent back). 189 API tests.
- 15 Nov (night, 16): HR step 1 (12.8): working hours (Mon–Sat 7:00–16:00, as HR keeps them), 2026 holidays, attendance from the first activity or Start / End my day with HR's 15-minute rules, Who's working, a person's month, the CEO's *At work today*; every desk's clock counts working hours only. The HR portal and SEFMED studied and placed (12.7). 197 API tests.
- 15 Nov (night, 17), Aryan: the SaaS look later; first the system for HR and SEFMED's work. Drafted `architecture/hr-and-field-system.md` (one person = login + employee record + seat; HR inside the CRM; joining with an invite; SEFMED's daily use → the Field app; build order; five questions).
- 15 Nov (night, 18), Aryan: "build it", then: no invite or email system, HR makes the login email and password and gives them. Built HR step 2 (12.9): the HR role and desk, the employee record, New joiner with the login HR typed, Change login, Last signed in, Mark as left keeping the record. 203 API tests.
- 15 Nov (night, 19), Aryan: HR's work out of the CEO's screens; the CEO gets the full report. HR does the work (joiners, records, putting days right, leave), the CEO reads (Attendance report, People, At work today), the Admin is HR's backup (12.10). Field app step 1: visits with check in, call report, skip and move; the visits report for team leads and the CEO (12.11).
- 15 Nov (night, 20), Aryan: the team lead runs the field (approves the month plan), the CEO reads all of it; visit expenses with the bill's photo. Field step 2 (12.12): classes A–D, the month plan made by class and approved by the team lead, the clinic pin and the away-from-clinic check, field expenses approved by the team lead; the CEO's visits report gains coverage, away, plan and spent.
- 15 Nov (night, 21), Aryan: leave filing. People ask for their own leave (10 VL + 10 SL a year for regular staff, leave without pay on probation), whom they report to decides (HR when that is the CEO), the CEO reads (12.13).
- 15 Nov (night, 22), Aryan: a calendar of who went where, for the MedRep, team lead and CEO, and live location if light. Built both (12.14). Then the remaining HR work: forms for official business, work from home and overtime (12.15).
- 15 Nov (night, 23), Aryan: payroll first (before the SEFMED import). Built HR step 5 (12.16): cut-offs and payslips computed from the DTR on 2MG's register rules and the law's dated rates, HR's own lines, release (frozen, each person told), the CEO reads the register, everyone reads their own payslips. 250 API tests.
- 15 Nov (night, 24), Aryan: payroll is one a month, the 1st to the 30th, not two cut-offs; keep it small; the rest of payment later. Payroll switched to monthly (12.16). 248 API tests.
- 15 Nov (night, 25), Aryan: order gaps first, then less clutter on Management's page. Built 12.17: Change the order, Wait for stock, checks on cards and the table, licence and papers on Management's step, ships-from with each warehouse's stock, the medicine popup, I'll handle it, folded sidebars for every desk, popups that close on a tap outside. 251 API tests.
- 16 Nov (26), Aryan: order cards like the old CRM's Leads card, Management's checks as clickable steps (card and order page); then Finance's hub pieces in the Finance section: the MedRep's reason when an advance order has no slip, Undo within 90 s of confirming (same invoice kept), Finance's hold screenshots shown to the MedRep, My confirmations (/finance/mine) with a date range. Migration 0047. 254 API tests.
- 16 Nov (27), Aryan: PAP like the old CRM's GL case. A PAP MedRep (role medrep, channel PAP) opens and works their own patient-assistance cases on the Online desk's case (`lead.desk` = pap): only theirs, Management and the CEO read them, the Online desk doesn't see them. The case keeps the old GL road: quotation (PCSO: two other vendors' totals, printed one page each after ours), 2.1 application, 2.2 letter with its expiry (an expired letter, or one for less than the quotation, holds the order), then the order goes the MedRep's way (Management → Finance → Dispatch, channel PAP), then 4.1 pick-up photo, 4.2 claim sent (day, reference), 4.3 the agency's money, recorded by Finance. The order form sends a PAP MedRep's patient to "Start a PAP case". Migration 0048; demo PAP MedRep Paula. 256 API tests.
- 16 Nov (28), Aryan: each desk's own steps on the order page (Management: RX & documents / Documents, Medicines & price, Stock & warehouse, Customer & licence, Approve; Finance: Payment proof, Finance check, Paid; Dispatch: Pack & ship, Delivered). Documents by buyer: a patient's order (or a hospital order for one patient, a new "Is this order for one patient?" option) carries the prescription and the patient's ID, which Management checks (finding kind rx), with senior/PWD ID, GL and medical certificate; a hospital its PO and its own papers; the next paper is suggested. Management edits medicines on the order (quick search & add, a line given free at ₱0 with its remark, price, quantity, take off). Approving opens one window: pick the warehouse (each says can fill every line / short on N), each medicine ordered against what is free there, Finance too or not. PAP orders are approved by the PAP head (the channel's head), not Management. Migration 0049; demo PAP head Pia. 256 API tests.
- 16 Nov (29), Aryan: "sab bigad raha hai" after the audit. Walked every role and fixed what got worse: a MedRep's card no longer shows Management's checks; the order page's side shows only a desk's own steps (no second journey for a MedRep or the CEO); the order lists have two filter rows instead of five (no duplicate step line or chips; MedRep as a dropdown); Management's card leaves out the proof of payment; Finance's cards use the whole width; Dispatch's table drops the checks; Dispatch's order page has no money box and numbers its own steps; the MedRep's Home notices are calm; a PAP order names the PAP head and Pia has "PAP orders to approve"; Management approves one by one through the warehouse window (no bulk approve); a hospital order's form lists the PO first.
- 16 Nov (30), Aryan: returns and refunds before the checks. Built returns (migration 0050): who sold it (or Management) asks on a delivered order (medicines, how many, why: expired, damaged, wrong item, not needed, other); Management approves or says why not (its own request is approved as made); Dispatch checks what came back line by line (good back on the shelf into the batch it left from, damaged written off, not received not credited); the bill is credited by what came back (the invoice's total comes down, so owed, sales, targets and points follow); money paid beyond the new bill shows in Finance's Refunds owed and is given back there. /returns for every desk (Management: Returns to approve; Dispatch: Returns to check; Finance: Returns; MedRep: Returns), and the order shows its returns and "Returned" in its money. 260 API tests.
- 16 Nov (31), Aryan: "ensure everything and all the data is right, 130 people". Added the data checked against itself (`checks/integrity.ts`, GET /api/admin/data-checks for the CEO and the Admin): 17 checks (order total = lines + fee; bill = order less returns; paid = payments; refunded = refunds; paid status; nothing paid beyond the bill; no shelf below zero; shelf = sum of its moves; every placed order has its MedRep and channel; every delivered order billed; packed goods picked; returns credit what came back and never more than delivered; points balance = entries; no reporting loops; every MedRep reports to someone; nobody reports to someone who left). On the local copy 16 of 17 were clean; two demo orders (500006, 500007) were seeded as packed/shipped without picks (a seed shortcut, not something the app allows). And a 130-person company test (`checks/scale.test.ts`: two channels of four teams, team leads, 13 MedReps each, four HR, more Management, Finance and Dispatch): a MedRep sees only their own orders and customers, a team lead their team and not the next, a channel head their channel and not the other, Management/Finance/CEO/Admin everything, only Management approves, HR every person and no order; the CEO's, channel head's, team lead's and MedRep's sales all equal the bills; the data checks come out clean. 269 API tests.
- 16 Nov (32), Aryan: before going live, photos as in the old CRM. `src/files/store.ts` keeps every photo and paper (case files, order papers and Finance's hold screenshots, field expense bills, leave papers, Messenger / email / website files) through one door: made smaller on the server with sharp (1600 px, WebP 60, also in the browser: a 1.4 MB prescription photo is kept as about 70 KB, still readable; PDFs and small photos as they are), then into a Supabase Storage bucket by its content hash (the same photo once) with only the key in the row, or into the row when no bucket is set. Files already in rows keep opening. Migration 0051 (store_key / receipt_key / file_key; data may be empty when the key is set). 274 API tests.
- 16 Nov (33), Aryan: bring Zoho's customers, hospitals and old sales with their prices now, medicines later; Management must see what a customer was given before without opening Zoho. Built 12.18: `past_order` / `past_order_item` / `zoho_contact` (migration 0054), Admin-only batch imports (`/api/admin/import/zoho-customers`, `/zoho-orders`, rerun-safe by Zoho's id, history only), one price history across this CRM's orders and Zoho's joined by SKU, shown under every order line (amber when lower than last time), in a customer box on Management's price step, and on the customer's page. Nothing imported into the live CRM yet: the data comes out of Zoho through its own Data Backup (CSV), which Aryan has to make. 290 API tests (10 new).
- 16 Nov (34), Aryan: the screen first, the data later; and keep every look with a switch, to pick the best one afterwards. The price strip under an order line shows the trend and how much lower (amber) or higher (green) the price is now; the customer box on Management's price step has orders, bought, last order, buying since and what they take most. Prices given on the customer's page has three looks (Table, Cards, Steps: the last prices side by side with which way each moved), remembered on the computer (`crm:prices-look`). Aryan to say which stays, or all three.
- 16 Nov (35), Aryan: the same switch on the order page. Above an order's lines, "What they paid before" has three looks, remembered on the computer (`crm:order-prices-look`): Strip (last price, trend, how much lower or higher), Steps (the price now, then the last prices side by side with which way each moved), Open (every earlier order shown without a click). Aryan to say which stays.
- 16 Nov (36), Aryan: Management's order page feels complicated; keep it, and beside it a simpler look with a switch on top, the useful things first, and the steps done for them where they can be. A switch on the order's first line (Steps / One page, remembered on the computer, `crm:order-look`) for whoever approves it. **One page**: right under the customer, how many things need a look ("2 things to look at: price 3% below list · overdue 46 days. The rest is fine.") with Approve, Send back and Reject, which stay in sight while the page is read; then each check as a chip and the rarer actions (hold, exception, cancel); then one part per check, where **the parts the system found fine stay folded to a line and only the ones that need a look are open** (Medicines & price with the customer's earlier prices, Stock & warehouse, Customer & licence, Documents); money and activity at the side; the order's road last. Steps stays as it was. The look switch lives in the shared kit (`ui.tsx` LookSwitch, useLook). Aryan to say which stays.
- 16 Nov (37): Zoho's backup arrived (unpacked in `.data/zoho-backup/`, never committed) and SEFMED was looked at in the browser (read only). **Zoho**: 93,929 customers (57,942 individual, 35,987 "business", most of those really people; 736 ticked Is Doctor; 752 with an LTO number; only 23,609 with a city), of whom **27,908 ever ordered**; 67,366 sales orders (62,206 invoiced, 5,042 void, 77 confirmed, 30 draft) as 130,408 line rows, 3,661 of them free, every line's SKU in the item list; invoices (143,158 rows), customer payments (64,720), 202 salespeople; 3,588 items, of which 2,302 ever sold, 260 sold in the last 12 months and **272 in stock now**. The CSVs carry what the import needs: Contact ID, sub type, Is Doctor, LTO number / type / expiry, TIN, credit limit, payment terms, billing city; per order line Item Price, Item Total, Item Tax %, Is Inclusive Tax, Entity Discount Percent, Sales Person, CF.Division, CF.Source, CF.Invoicing From. **SEFMED** (cuztomiseapp.com/safmed) is the field side, not sales: 63 field employees, 5,731 doctors (code, hospital, MedRep, speciality, division, class, zone), 2,176 hospitals (category, class, contact person, city, MedRep, beds), 315 firms (type, customer code, drug licence, MedRep), visits, expenses; each list has its own Export. The two overlap only in who the hospitals, doctors and firms are, and are written differently (of ten SEFMED hospitals tried, two were found in Zoho; SEFMED itself lists one hospital three ways). Aryan: "medicines" means what we have in stock; his own list comes later.
- 16 Nov (38), Aryan: Zoho's data is the main one; SEFMED is only read for the plan (who is under whom, how a visit goes), not imported. `scripts/import-zoho.ts` reads the unpacked backup (its own CSV reader) and brings **the customers who ever ordered and all their orders** (`--all` for every Zoho customer), dry run unless `--apply`, counting only when no database is given, `--memory` to try the whole of it in a throwaway database. What the real data taught: 28,060 of Zoho's "businesses" are people (no company name, no licence), so a business is read from its licence type first (hospital / drugstore / wholesaler, importer, distributor), then its name, then what its orders say (Source, else the salesperson's channel), and with none of those it is a patient or doctor; payment terms come from how they paid on their last order (Zoho's own "60 days" on 13,563 contacts is a default, not a term); the city and address fall back to the last order's; lines of packing material, giveaways and services (599) are left out of the history; no area is given. Tried in memory and then **applied to the local demo copy only** (`.data/pg`, the copy before it kept as `.data/pg.before-zoho-2026-11-16`): 25,452 customers made (22,916 patients, 1,004 doctors, 930 distributors, 291 hospitals, 267 drugstores, 44 government), 303 twins joined, 64,380 orders with 123,036 lines (3,497 free), in 5 seconds. Tondo Medical Center shows 94 orders and 27 medicines with their prices. Prices are VAT in (a line typed before tax is shown with its 12%). Nothing is in the live CRM yet. 290 API tests.
- 16 Nov (39), Aryan: all of Zoho's customers, not only those who ordered; a customer is known by the phone number; whose customer it is (MedRep, team, division) must come too; the medicines from Finance's price list now, with the inventory, prices and batches live in the warehouses, cold chain marked. Built (migration 0055, `zoho/medicines.ts`, `scripts/import-medicines.ts`, `scripts/import-zoho.ts`, 295 API tests) and **applied to the local demo copy only**:
  - **Customers**: 93,929 Zoho contacts → 91,576 customers (82,400 patients, 3,831 drugstores, 3,636 distributors, 1,075 doctors, 589 hospitals, 45 government); 2,353 twins joined. 86,797 have a phone number. **The same number and kind is one customer** (the CRM's own rule); a number three or more different names share (415 contacts: 0000000000, an office line) or a placeholder says nothing about who they are.
  - **Whose customer**: Zoho names the salesperson on each order, not on the customer. Each Zoho contact keeps the salesperson of its latest order, its day, and that order's Division, Sub-division and Headquarter (`zoho_contact`); 8,452 customers have one (all but one of the 5,889 who ordered since 2025). `zoho_seller` is where the Admin ties each Zoho salesperson to a seat (screen not built yet). The 2026 chart and each seat's Zoho name are in [ORG-CHART-2026.md](ORG-CHART-2026.md): the Hospital Division's 24 seats match Zoho's names one to one.
  - **Money**: Zoho's invoices (69,219) and payments (64,714 rows) as history (`past_invoice`, `past_payment`); ₱111.6M still owed on 1,971 invoices. Shown on the customer's page (who sold to them in Zoho, what Zoho says they owe). Not yet counted in an order's "customer owes" finding or Finance's owed report: Zoho is still where these are paid until the switch, and a rerun with a newer backup brings the balances up to date.
  - **Medicines**: Finance's price list (sheet Pricelist02.2026) has **107 medicines**, each tied to its Zoho item (26 by hand where a name alone did not settle it, e.g. SuperFlora's two rows, DoseGet with solvent and RTU): SKU, the other SKUs it went by (`medicine_sku`: 25, so old orders under an old SKU find it), prices for doctor, patient, distributor, drugstore and hospital (the list's one Drugstore/Hospital column), SRP, pack prices, VAT or exempt, shelf life, who sells it (2MG / GETMEDS), **cold chain** (7). One has no price yet (MidaGet).
  - **The shelf**: Zoho's batches as of 16 Nov, fetched from Zoho per item: 370 batch lines, 2,889,700 pieces, in 10 warehouses (Getmeds Philippines Inc. 2.71M, Consignment 115k, Cebu 45k, Davao 15k, the home stocks, Expired stocks), each batch with its expiry and what a piece cost. Put on the shelf once; from then on the shelf is this CRM's.
  - Old prices now join the list: Tondo Medical Center's 23 medicines, 20 of them medicines in the list with today's prices beside what they paid.
  - Open: the cold-chain charge (how much, per order or per medicine); building the chart's teams and seats here and tying Zoho's salespeople to them; Zoho's owed money in the order's checks; SEFMED read for the field side.
- 16 Nov (40), Aryan: the whole company as a system: every seat of the 2026 chart, each role's work, reports, scorecard and screen. Built docs/company-map.html (published as an artifact) from the five playbooks, SEFMED, Zoho CRM, Zoho's numbers, the price workbook, the old systems and web research (notes in .data/research/). Key findings: NBD/CRR thresholds from data (usual reorder gap 28 days; late at 1.5x, at risk at 2.5x or 90 days, lost at 180; hand-over to CRR at the 3rd order or day 90); DSO by channel (PAP 254 days, CLIDP 153, bidding 115, hospital 96, B2B 67, Rx 58); the price ladder (SRP anchor, patient SRP -20% for oncology, distributor floor ~0.47 SRP); legal points the CRM must enforce (senior/PWD price / 1.12 x 0.8, pharmacist release, LTO/CPR, 72-hour breach, 15-day adverse events, RA 12009 tenders). Flagged for a lawyer before building: the Rx playbook's doctor rebates (prescription-linked rebates are barred by DOH AO 2015-0053 / PHAP Code) and reps inside patient groups.
- 16 Nov (41), Phase 1 (section 15) built locally: the chart's selling side as units and empty seats (org/chart-2026.ts, importChart, Admin → Zoho salespeople → "Set them up"), each selling seat with its own area; Zoho's salespeople tied to seats with their customers moved under the seat's area (suggested for the Hospital names; re-tie moves them, hand-placed customers stay); a new area claims only its channel's kinds of customer; targets on seats (migration 0056 seat_target, copied from today's holders): setting a person's target sets their seat's, an empty seat's target is set on the Targets page and counts in the company target, and whoever takes the seat carries it. 299 API tests. Left for Aryan: which RX Zoho names are which seats, who takes the customers of people who left; live needs .env.live.
- 16 Nov (42), Phase 2 (section 15), first part, built locally. Aryan: Zoho is not integrated; its seller names are read once, from the old orders, to put old customers under seats (the Admin page is now "Old customers to seats"). The scorecard engine (src/scores/): the Hospital CHC (IST 50, DSO 20, HRR 15, NZSD 15) and B2C CHC (IST 45, CRR 15, NBD 15, NZSD 15, OCR 10) cards with the playbooks' bands; IST at 0 points caps the total at 40; a KPI with nothing to measure is left out of the maximum. Figures from invoices (issued, not cancelled), payments, orders and enquiries; NZSD is working days with an invoice over working days (Monday to Saturday, less holidays); DSO is credit owed over the last 90 days' credit sales; the running month's IST is on the working-day pace. Months are locked on the 1st (migration 0057 score_month, run at start and every 15 minutes; a month with no target, sale, order or enquiry is not locked); nobody edits a locked card, the Admin can lock a month again after a figure is put right at its source. The 12-month average of locked cards gives the increment band (0/3/6/10/20/35%); below 60 two locked months running flags the improvement plan. A locked figure can be questioned; the lead answers (score_dispute). Screens: My score (MedRep, online desk) and Scorecards (leads' My team, Reports, CEO, Admin). 305 API tests. Next in Phase 2: Rx, MD Telesales, DSC, Mentor and Training cards (weights where playbooks disagree, telesales KPIs and CTAR/TTAR from Aryan), and the Home scorecard to read this engine instead of the old card.
- 16 Nov (43), Phase 2, second part. The Rx CHC card (Rx CHC Play Book p. 32-33): NBD 30 (doctors invoiced for the first time, by count: 1-2 → 12 … 9+ → 30), CRR 30 (last month's doctors invoiced again: 50% → 12 … 90% → 30), PAP 25 (guarantee letters received on the person's PAP cases: 1-2 → 10 … 11+ → 25), HIT 15 (left out until the formulary tracker, Phase 5), CCF gate (doctors visited ÷ the 80 on the list; below 80% the total is capped at 70; the lowest cap governs). The Home's scorecard now reads the engine (the old weekday-delivery NZSD is gone) and links to My score. Not built, waiting for Aryan: the Rx Team & Training Playbook moves NBD and CRR to MD Telesales with no new weights; the MD Telesales KPI framework, the DSC and Mentor cards and CTAR/TTAR are not published in any playbook; the Training Coach card (SEI, CAP, TCA, VAC, GOV) needs the training calendar and exams (Phase 7). 307 API tests.
- 16 Nov (44), Aryan: "every person in the company has their own screen with the data relevant to them, and their head gets the relevant data"; he does not have the missing scorecard definitions, so interim rules (to change when HR publishes the cards): MD Telesales (seats in the TS channel) are scored on the B2C card; a lead (DSC, Mentor, head, any lead seat) on their team's average (the month's score of each scored person under them, leads not counted twice), locked after their people. A month with nothing to score (no target, sale, order, enquiry; for a lead, no one carded) has no card, running or locked. A lead's "needs you now" on My team adds the scorecards: below 60 with a week of the month gone, a coverage gate failing from the 15th, an improvement plan due (below 60 two locked months running). Leads have My score in their My team folder.
- 16 Nov (45), Customers to call (/to-call; the CRR account health and the refill-due list of the company map): each customer's usual gap is the median of their last six gaps between orders, this CRM's and the old system's together (28 days with one order, at least 7); due once it has passed, late past 1.5 times, at risk past 2.5 times or 90 days and late, lost past 180 days (last two years only). A seller sees their own customers (the online desk its patients, everyone else the buying businesses and doctors), biggest last order first, with the phone to call; a lead, the CEO and the Admin also see per area whose customers are slipping, and open one area. Links: MedRep and online desks, leads' My team, Reports. Most old customers still have no area, so they show under "No area" until the old sellers are placed on seats.
- 16 Nov (46), Aryan: "Customers to call" opened under the Management desk with Management's menu: build screens one channel at a time, every seat of it, and tick them in the plan (new section 16 with the method, the order of channels and the Hospital checklist). Fixed at once: the list says whose customers it is (my area, my team, the company) and is the sellers' and their heads' only; a refusal shows at once as "Not part of your desk" with a way home (no retries); the logo no longer runs under the desk name.
- 16 Nov (47), Section 16.1, the Hospital CHC seat done: the desk says "Hospital CHC" (seat-words.ts: a seat's own words by channel), its own menu in the order of its day (Home, My hospitals, My orders, Collections, Hospitals to call, Visits, Tonight's huddle, My score); Home starts with Today's pulse (sales vs target on the working-day pace, days to collect, hospitals not reordered, an invoice on the last working day; each green/amber/red and a link), then Go here first (owed 60 days and more, then hospitals due or late to reorder; Call, Collect, New order), and a huddle card; the old figures row and the second target card (which disagreed with the pace) are gone from this Home. New: Collections (/collections: each customer's owed money, oldest unpaid invoice and its age, flagged 60/75/90), the 7 PM huddle (migration 0058 huddle; /huddle: prefilled from the day's invoices, payments and visits, a blocker required when there was no invoice, tomorrow's first stop, declared to the named coach; a lead sees the team's evening: who declared, who is red, three working days without an invoice). 312 API tests.
- 16 Nov (48), Section 16.1, the District Sales Coach seat done: its own desk and menu; Home with Needs you today, District now (/api/team/district), tonight's huddle and the 15th rescue; Team huddle (who declared, who is red, three working days without an invoice); Collections and Hospitals to call show the team's, with each line's seller.
- 16 Nov (49), Section 16.1, the Business Mentor seat done (desk, menu, Home with the division team by team, people at risk, money by age, score questions). Tested up the line: a CHC's huddle reaches their coach and the head, each CHC row carries its coach.
- 16 Nov (50), Section 16.1 Hospital Division done and checked up the line (CHC → DSC → Mentor → Reports for the CEO and Admin). Next: 16.2 Prescription (Rx).
- 16 Nov (51), Section 16.2 Rx CHC done: desk "Rx CHC", its own menu (no New order: "Log a call"); My 80 doctors (migration 0059 doctor_list, the seat's list in tiers 20/40/20 with visits 4/2/1 a month; moving or taking a doctor off keeps the history; a full tier refuses); Home with the tiers, PAP applications and today's route of eight (red: refill due within 48 hours by the doctor's usual gap; yellow: bought last month, not this; then Tier 1 behind on visits); no sales target on this Home; Doctors to call lists doctors. Found while clicking through: the web's api() already turns the body into JSON, and five screens sent it turned twice (huddle Declare, score questions and answers, Old customers to seats, the doctor tiers): fixed, and the huddle declared in the browser.
- 16 Nov (52), Aryan: "why 80 doctors? doctors can be more or fewer; think it through". The doctor list has no fixed size and no tier limits (the playbook's 80 and 20/40/20 are a guide only); the coverage gate counts the doctors on the CHC's own list (no list: not measured). The Rx CHC's menu loses "Doctors to call" (today's route already has the refills due). Taking a doctor off the list is its own "Remove" button (clicking the tier again no longer removes). The 7 PM huddle is the Hospital CHCs' only (an Rx CHC opening it is told so).
- 16 Nov (53), Section 16.2 Prescription done, bottom to top. New: Patient Care Groups (migration 0060 care_group; the Rx CHC enrols a doctor's group with the patients' consent, one open group a doctor; MD Telesales see the groups waiting with the 15-minute clock, the first to press Contacted takes the group; the CHC or the group's telesales logs activity; quiet 14 days goes back to the CHC; closed with a reason, never deleted; the Sales Coach, the Country Mentor, the CEO and the Admin see every group and the share answered within 15 minutes). Customers to call gains "In 2 days" (a refill falling in the next two days) and what each customer took last time; MD Telesales' list is their patients and doctors and opens on the refills coming due. MD Telesales' pulse: sales vs target, refills due, groups waiting, the last working day's invoice. The Country Mentor's field team (/rx/field). Demo people for the channel (rx/seed.ts): Rosa (Country Mentor), Lara (Sales Coach), Kim (MD Telesales) with patients whose refills come due and two of Joy's groups. The desk name in the top bar no longer gets cut ("MD T…"). 317 API tests.
- 16 Nov (54), Checked up the line for 16.2: a care group belongs to the business of the CHC who enrolled it, so the Hospital Division's anesthesia telesales (also TS) never see the oncology groups; the Sales Coach and the Country Mentor see their business's groups, the CEO and the Admin all. Reports (CEO, Admin) gain Care groups and Rx field team.
- 16 Nov (55), Section 16.3 Online B2C done. Read again from the zoomed chart first (B2C Sales Coaching under MD Telesales Oncology inside Onco-Hema; the Sales Admin under the Country Mentor). The B2C CHC's Home (/ for the Online desk, instead of jumping to the leads): the playbook's 8:00 pulse (enquiries waiting, new prospects not answered, the refill-due list, the last working day's invoice, cancellations without a reason, replies past 15 minutes today, each green or red with the playbook's action), waiting for a reply oldest first with the clock and Reply, refills due by each patient's own rhythm, orders by where they stand with the day-3 check-ins due (a check-in is kept on the order). A late reply: a turn's first inbound message in working hours answered after 15 minutes (or still waiting). A B2C CHC's refill list is their own patients (added, ordered for, or their enquiry), as the playbook's ownership rule says. The coach's and the Country Mentor's Homes show the B2C desk now (/api/b2c/team). Demo: the B2C Sales Coaching team under MD Telesales with Mae, an inactive demo Messenger page, three enquiries and two patients. 319 API tests.
- 16 Nov (56), Section 16.4 B2B Telesales done, read first from the zoomed chart. New: migration 0061 (the business permit beside the FDA licence and the BIR TIN; b2b_account: the NBD who brought an account in, the CRR it is handed to, the next call, dropped; account_call: each call's outcome and next call). NBD (seat "NBD"): calls today, papers missing, first orders this month and conversion, ready to hand to CRR (3rd order or day 90) and flagged (no 2nd order by day 45); Prospects (working / handed over), Add a prospect (a drugstore, distributor or clinic; duplicates refused), Call (outcome, note, next call), Papers. CRR (seat "CRR"): retention this month, buying more / steady / less; late (call today), due this week, buying less than their 3-month average (still on time), stopped 90 days (win back); Accounts with tabs. An NBD hands an account over once ready; the coach any time, to a CRR. The B2B Sales Coach and the Sales & Marketing Mentor: new business per NBD, accounts per CRR, hand-overs waiting (the Mentor also people at risk, money, score questions). Reports: B2B team. The NBD or CRR sees the accounts they work. Demo (b2b/seed.ts): Sam, Jess, Fritz, Flor with prospects and accounts. 322 API tests.
- 17 Nov (57), Aryan: "you pulled the Hospital Division's Government Account into Subir Dey's bidding; how do I know there is nothing else". Audit of everything built in 16.1–16.4 against the chart (section 16.0): seats are now told apart by their business box as well as their channel (migration 0062 seat_business_channel; Me.business, read in the one sign-in query); MD Telesales Anesthesia get the Hospital Division's own telesales desk (not the Prescription telesales' care groups and refills); District now and the team huddle count only the Hospital Division's sellers to hospitals / CHCs; the Government Account's bidding coachee gets no CHC card or huddle and his desk says "Government Account"; care groups' heads are the Prescription Business's only; MD Telesales Oncology moved inside Onco-Hema in the chart code. Demo: Ana (anesthesia telesales) and Rey (Government Account) in the Hospital Division. 323 API tests, the one-query sign-in kept.
- 17 Nov (58), Aryan: build the company chart in the Admin panel as each business is done, so he can match it with his chart and write the functions; re-check the Hospital Division and the Prescription Business; then Subir Dey's three lines one by one. Admin panel → Company chart (as built): every box from the Founder down, who heads it, the people in each seat, their work, their desk in the CRM, built / partly / not yet, and when each box was checked against the chart. Re-check found and fixed: NCR 2's fourth seat (Jomari Esguerra, Customer Happiness Coachee without a territory) was missing from the chart code; the Prescription head's title is "PX Country Mentor". The Prescription Business's seats matched seat by seat. 16.5 CLIDP built (migration 0063 clidp_listing: a distributor's own brand of our medicine, its certificate and validity; renewals are new lines): the CLIDP Sales Coach's desk and Home (volume on pace, money owed biggest first, accounts due / late / stopped with Order, listings ending), Listings page, the Mentor's CLIDP card, Reports: CLIDP. Demo: the CLIDP line with Annie and three distributors.
- 17 Nov (59), Section 16.6 Government Bidding done (Subir Dey's three lines now all built: CLIDP, Government Bidding, B2B Telesales). Migrations 0064 (tender, tender_line, tender_event, company_paper) and 0065 (a bid line changed while preparing is kept, marked replaced). The tender's steps with what each needs: the Admin alone approves the bid price, never above the ABC; a tender is submitted only with every envelope paper ticked; lost needs the winning bid or the reason; dropped needs the reason; every move kept. The bidding desk's Home (Admin and coachees): deadlines this week, prices to approve (Admin), awaiting award, awards to deliver / waiting for acceptance (IAR) / to bill / to collect (days since acceptance), won this month and win rate, company papers ending. Tenders (bidding / awarded / closed), a tender's page (details, envelope checklist, bid lines, step buttons, history), Documents (company papers with expiry). The Mentor's Government Bidding card; Reports: Tenders. Demo: Jimmy, Hazel, Arron, two agencies, five tenders at different steps, four company papers. The bidding CHC's chart title. Admin chart: Subir Dey's part filled. 328 API tests.
- 17 Nov (60), Section 16.7 Modern Trade, read from the chart box alone: one person, Ms. Malou Jagonoy, Chief Operating Officer (docs/ORG-CHART-2026.md said Mohan Jagessy: corrected). Migration 0066 mt_listing (which of our medicines a chain carries and in how many branches; changes are new lines). Her desk "Modern Trade · COO": Home with the chains against their own reorder gap (Order), money owed by chain, the listings; Listings page; her seat has the chains' area so Zoho's "MT | 1" customers can be placed under it. Not built and said on the page: the chains' deductions and near-expiry returns (they need Finance's short-payment record). Admin chart filled. Demo: Malou, two chains. 329 API tests.
- 17 Nov (61), 16.1's waiting item done: the Government Account's bidding coachee (Rey in the demo) has Tenders and Documents on his desk and the bidding desk on his Home (his own tenders only); the Hospital Division's Business Mentor sees the tenders run from her division (Government tenders in her menu, a Government Account card on her Home).
- 17 Nov (62), 16.8: Digital Marketing and IT get the work "Office staff" and a work log (what I did, today, tomorrow; optional, one entry a day, changed during the day). Their Home is the log; the Founder and the Admin read everyone's under Reports → Work logs, a head the people under them, nobody else. The chart's two boxes are added as departments under the Founder (no head drawn); demo: Kriscel, Arnel, Jade, Linus. The Admin panel's company chart has both boxes.
- 17 Nov (63), 16.9 In-licensing & Regulatory built (the pipeline, the FDA registrations with renewal flags from 180/90 days, the CPRs on the bidding desk's Documents, heads read their people's work logs). Aryan, 17 Nov: the main work now is moving the whole of Zoho Inventory into this CRM, every section and every row of data, looking like Zoho on the outside with the data shown better inside (section 17).
- 17 Nov (64), section 17: the books. Zoho's Purchases (1,716 vendors, 4,208 purchase orders, 4,704 receives, 8,878 bills, 7,420 payments made, 46 vendor credits) and its Sales Returns and Credit Notes in, every field kept, linked to each other; Zoho's own screens for them under /books, checked side by side with Zoho.
- 17 Nov (65), section 17: Purchases are made in the books now, as in Zoho: purchase orders, receives into stock by batch and expiry, bills, payments made, vendor credits, void and cancel; payables and credits match Zoho to the centavo. The Inventory menu's Purchases opens them.
- 17 Nov (66), section 17: Sales in the books — Zoho's sales orders, invoices, payments received, returns and credit notes in whole beside the CRM's own; customers by kind with every Zoho field; payments taken on Zoho's open invoices; customers' and vendors' money matches Zoho to the centavo.
- 17 Nov (67), section 17: Items and Inventory in the books — every Zoho item with its fields and Zoho's stock figures, the CRM's stock for its medicines, Zoho's adjustments, packages (as Zoho's board), shipments and transfer orders, linked to their orders, beside the CRM's own; price lists.
- 17 Nov (68), Aryan: less clutter. The orders link in every seller's and lead's menu is one link to all their orders (sent-back count on it); the stages and Returns are tabs on the page. The order line walked in the browser (Ryan placed, Sarla approved, Fiona invoiced, Marco packed, shipped, delivered): a delivered order now says "Delivered" (complete only once paid); Approve shows only the warehouses that can fill the order (the short ones behind "more"); Dispatch's order page drops the earlier prices; the CEO's "We owe" counts the suppliers' unpaid bills (PHP 331M, as Zoho). Zoho's salespeople wait to be tied until the real people's seats are in (the demo has 16 seats).
- 17 Nov (69), Aryan: an order placed in every channel and taken to the end (HOSP, RX, TS, B2B, BID, PAP, MT, Online: approve, invoice or payment, pack, ship, deliver; two credit orders paid). Fixed: the medicine search finds "letrozole 2.5" (the strength is kept apart from the name); a PAP patient's button says "Start a PAP case" (a guarantee-letter patient never was a plain order); a delivered order reads Completed only once paid. Rule from Aryan: less clutter never removes anything useful. The leads' and heads' long menus now sit under three headings (the day's work, Team, Look up), every link kept, the phone's tab bar as it was.
- 17 Nov (70), Aryan: onboard the chart's people with one common password. `scripts/onboard-company.ts` puts every person of HR's 2026 chart (docs/company-map.units.js) into the CRM: 9 boxes added (NCR 2, North & Central Luzon, South Luzon, Visayas, Onco-Hema Division, Executive and Admin, Supply Chain, Pharmacy Operations, Finance Department), 117 people in their seats with the seat's login ID, 2 vacant seats, the demo company's people left (local database; backup in .data/pg.before-onboard-2026-11-17). Zoho's salespeople tied to the seats that are the same person (2,963 customers now under them); 102 Zoho names wait for the heads (Rx districts, Blood & Bone, MD Telesales regions, people who left): docs/PEOPLE-2026.md. The password is the server's JOIN_PASSWORD (never in code), the same for everyone, never forced to change; HR's New joiner and Admin's Add person ask only the login and the employee ID. No employee IDs exist yet (not on the chart, not in the old CRM). SEFMED was not imported (Aryan, 16 Nov: read for the plan only). Phase 1 of section 15 done locally, monthly targets per seat still to type.
- 17 Nov (71), Aryan: one stock before going live. `scripts/go-live-stock.ts` makes Getmeds Philippines Inc. the default warehouse (Approve picks it first) and, with --demo-out, takes the demo people's stock off the shelves by stock counts with their reason (19,710 pieces from the demo "Main warehouse", now closed; 2,060 from Cebu, whose 47,815 pieces from Zoho stay). Local database; backup in .data/pg.before-stock-2026-11-17. Data checks: shelves equal their moves, none below zero; the one failing check (two demo orders packed without picks) was there before. Section 17 says how the stock and the books run as one.
- 17 Nov (72), Aryan: the demo company's leftovers closed in the local database, nothing deleted (`scripts/close-demo.ts`; backup in .data/pg.before-demo-close-2026-11-17). The demo people's 29 orders cancelled with their 16 invoices (the 8 payments recorded on them taken off first, so Finance owes no refund for money that never came; the 18 not yet gone through the desk's own Cancel); their 38 customers archived (none was a Zoho customer); the 2 medicines Zoho never had (Imatinib 400 mg, Capecitabine 500 mg, no stock) archived; 11 enquiries closed as lost, 5 tenders dropped, 2 purchase orders cancelled, 4 pipeline products dropped, 5 registrations withdrawn, 2 care groups closed, 7 B2B accounts dropped, 2 stock notices closed, 1 promo ended, 4 targets cleared from seats the real people hold now. Kept for Bidding to replace: 4 company papers the demo added (PhilGEPS, Mayor's permit, BIR clearance, FDA LTO). Every desk's queue is empty now for the real people; the 17 data checks pass.
- 17 Nov (73), Aryan: Zoho Books' backup moved in (section 17): the chart of accounts, expenses, manual journals, transfers, deposits, refunds, recurring bills and expenses, fixed assets and the activity log; the documents already here got Books' columns; Banking and the Chart of Accounts read each account's balance from the documents' debits and credits (migrations 0077–0081). Checked against Zoho Books' Banking: 35 of 44 accounts to the centavo, the rest only by what Zoho got after its backup. The demo people's four Books test documents (a purchase order, its receive, a bill and a payment) voided by `scripts/close-demo.ts`. Local database; backup in .data/pg.before-books-2026-11-17.
- 17 Nov (74), Aryan: the books tied to Zoho's Balance Sheet (section 17): a payment's withheld tax (Advance Tax, Withholding Tax Payable), Zoho's opening balances as a journal, balances as of a day (`?asOf=`); 27 of 36 balance-sheet accounts and 35 of 44 banks to the centavo; what is still apart and why is in section 17 (migration 0082).
- 17 Nov (75), Aryan: people are added, moved and taken off on a chart before the company tests the CRM. Admin panel → Teams & people opens on a Chart: every seat a box under the seat it reports to (the CEO on top, branches folded until opened, a search that opens the way to whoever it finds, zoom). Each box: + adds someone under that person (their boss already picked, their work guessed from the boss's other people), ✎ changes the job, the team (moving across), the boss (moving up or down) and the area, ⋯ shows their login, their screens, a cover, or "no longer with us"; an empty seat says Fill. Adding a person takes their employee ID (refused if someone else has it). The Teams list, Areas and Asks for people stay as tabs. Code pushed to GitHub main (Vercel and Render redeploy); Zoho's data stays local until Aryan says.
- 17 Nov (76), Aryan: the company on the live CRM for testing, no Zoho data. `onboard-company.ts --live --no-zoho --apply`: the fresh CRM's boxes taken over as the chart's (Hospitals → Hospital Division, Doctors → Prescription Business, Telesales → MD Telesales, Government tenders → Government Bidding, Distributors and drugstores → B2B Telesales), every box with its channel, a CEO's seat at the top; 117 people and 2 vacant seats, the early accounts Mary Jane and Saroj taken as Mary Jane Viñas and Saroj Kumar (their seats moved to their chart places, their logins kept), Aryan & Saurav and Veronica left as they were. Checked on live: 120 of 121 sign in with the common password (Aryan & Saurav keep their own), JOIN_PASSWORD is set on Render, and every person's role, channel, business and boss is the local one's. Login IDs are numbered afresh on live: docs/LOGINS-LIVE.md (`scripts/list-logins.ts --live`).
- 17 Nov (77), Aryan ("check the chart, you often get things wrong"): the CRM's tree read box by box against HR's 2026 chart PDF. Three places differed and are put right on live and locally (`scripts/fix-chart-17nov.ts`): the Patient Assistance Program sits in the Hospital Division (Fhaye Norella now reports to Vanessa Escalderon, not the CEO); MD Telesales Oncology sits inside the Onco-Hema Division, beside its two lines Uro & Onco Care (9 Rx CHCs) and Blood & Bone Care (2), which were missing; Claire Gallana sits beside Jessa Domino under B2B Telesales (reports to Subir Dey). Nobody's work, channel or desk changed, only those bosses and boxes. Everything else (Hospital's six regions, Government Account, MD Telesales Anesthesia, Sales & Marketing, Modern Trade, Executive and Admin, Digital Marketing, IT, In-licensing & Regulatory, HR, Supply Chain, Pharmacy, Finance) matches the PDF name by name. The chart file and onboarding now put a box found elsewhere where the chart has it.
- 17 Nov (78), Aryan (plan 18, step 1 "safe line", and his answers: SC/PWD on any order with the ID, 20% off and no VAT; Management approves, an exception goes to the Team Lead, Management's own to the Business Mentor, all by a CRM button): a MedRep can't skip Management or Finance through the API; every version of an order is kept and the MedRep sees Management's change before → after with its reason ("Changed by Mgmt" on his list); the MedRep's note and any price above the list are on Management's card; SC/PWD on any order, from the patient price (VAT out, 20% off), priced by the API, VAT-exempt on the invoice with the ID number printed; VAT and "Prescription" shown on every line of the MedRep's form and Management's order; Management's customer check shows first order or not, orders here and in Zoho, what they owe now (Zoho's too) and a link to the whole history; Finance's checks, Customers owe, the customer list and history count Zoho's unpaid invoices and opening balances (`src/finance/dues.ts`). Tests: `src/orders/safe-line.test.ts`. The ask-up step for exceptions waits for Aryan (question 9).
- 17 Nov (79), Aryan ("crmnew is too complicated; make it simple like the hub, see every screen in each login"): the hub was run locally and walked role by role, button by button, with its Zoho link read from the code (docs/HUB-WALKTHROUGH.md, docs/HUB-CHECKLIST.md); section 19 is the plan: the hub's line and look, crmnew's prices, dues, versions and line returns kept, the hub's gaps fixed (unflagged prices, silent changes, lost discounts, dead Undo, advance orders without proof, whole-order refunds, silent Team Leads, approval alerts to every manager), Zoho's manual steps inside crmnew; questions 12–16 wait for Aryan.
- 17 Nov (80), Aryan's answers to 19: start with the order page and Management; prescriptions checked by Management on approving (the hub has no Pharmacy login of its own); the proof of payment is an attachment on the order and Finance checks it there; the invoice is made when Management approves.
- 17 Nov (81), Aryan: a prescription is required whenever a patient buys; Management approves every order of every channel; the hub's look (text, sizes, colours, background); crmnew itself is reshaped to the plan (no new project), the hub and Zoho brought together, nothing extra.
- 17 Nov (82), plan 19 step A begun: the hub's look in crmnew (Poppins, the GetMeds blue for what you press, the pharmacy green for what is fine, the pale blue-grey ground; the old green accents follow the blue); every order of every channel now waits for Management (Online and PAP case orders too; only Management's own goes on); the order page in the hub's shape (Order ID, customer, MedRep, status and total; delivery address, invoice, order details; this person's step under it — Management's approval with Approve / Send back / Reject; then the tabs Timeline · Items · Payment · Dispatch · Documents); **the invoice is made when Management approves** (Finance's step is now "Check what they owe and send it on", status "Finance Check"; details changed before Finance's check update the unpaid invoice's terms, due day and company); **a patient's order is approved only with its prescription**; Management's cards Approve / Send back / Reject. Sold figures count from the invoice, so from approval. All 354 tests green; walked as MedRep (via API), Management and Finance on a copy of the local database (put back after).
- 17 Nov (83), plan 19 step A finished (Management's tools from the hub): **Take off hold** asks Management "Why can it go on?" and **Continue from** — where it stopped, or back to an earlier desk (Finance's check, or Management's approval to change it and approve afresh); never further than it was, and once money is on its invoice or it was packed it goes on only from where it stopped; Finance and Dispatch still lift their own holds with one press; the MedRep and the desk it goes to are told. **Restore**: Management brings a cancelled order back to its approval with a reason (not when money was given back, points were used, or it is an Online case's); the cancel stays on the timeline. **An order keeps one invoice**: approved again after a take-back, a move back to approval or a restore, its cancelled invoice is made good again with the same number and the order's lines as they stand (fixes a bug from (82): approving again after taking an approval back failed); a restored order's money is off Finance's "Refunds owed" until then. **Waiting for stock** shows since when and who held it, and "Stock is back… take it off hold" once the shelf covers it (crmnew watches the shelf and tells the holder and the MedRep). **Edit medicines** now shows **Confirm changes** (each line old → new, total old → new, "the MedRep is told") before saving. Management's board gets a **Cancelled** tab (the hub's Exception Hub lists cancelled with held). Management's hold no longer offers Finance's screenshots. 355 tests green; walked as Kate (Management): approve → hold → back to approval → approve (same invoice) → cancel → restore → edit 100 → 120 at ₱8 with Confirm changes → approve (invoice ₱960) and wait for stock → Dispatch receives → "Stock is back", with Ryan's notices checked; on a copy of the local database (put back after).
- 17 Nov (84), step A checked again (Aryan: check it all before going on), by an independent review
  of the two commits and a walk of the whole line in each login (MedRep places, Management approves,
  Finance checks, Dispatch packs / ships / delivers with the signed receipt, Finance records the
  money, a return of 50 credited ₱425 with VAT worked again and refunded, a paid order cancelled →
  Refunds owed → restored → approved again with the same invoice, paid). Fixed: **an advance-pay
  invoice is not owed or late until Finance checks the money** (it no longer shows on Collect, and
  recording a payment on it is refused: the money is taken in once, with the payment check);
  **Confirm payment asks only what the invoice still lacks** (an order brought back already paid is
  confirmed with ₱0); **Finance and Management weigh an order against what the customer owed
  before it** (its own invoice no longer counted twice into "over credit limit"), and the order
  page shows the money checks until the order is past Finance; any invoice paid beyond its bill is
  listed in Refunds owed; the refunds badge counts only cancelled orders' money; **Management's own
  order for a patient waits for its prescription**, and Management's own order gets its invoice as
  it goes on; Online cases always ask for the prescription and their cards show it missing;
  Restore skips Online and PAP case orders; points paid on an invoice don't block taking an approval
  back; Admin's Take off hold asks why on every board; a customer's page counts their Zoho orders
  in its tiles. Checked and fine: prices come from the 2026 price list (cost hidden from MedRep and
  Dispatch, the same prices for every other role), the history of a hospital from Zoho (orders,
  prices given, dues). Questions 17–23 written for Aryan. 359 tests green.
- 17 Nov (85), plan 19 step B, part 1 (Aryan: start B): **the order form in the hub's five parts**,
  each a white card with its icon — 1 General (order date, MedRep, Division, Sub-division),
  2 Customer details (customer, delivery address, receiver, payment terms, **Source** from the
  hub's list of 13, invoicing from, PO, date needed, doctor, **Customer remarks**), 3 Medicines
  (price by the buyer's kind, VAT and Rx shown, SC/PWD, Dispatch's stock notes on each line),
  4 Documents (a patient's **prescription marked Needed**; **no proof of payment → say why** on
  every order the field places, a credit or COD customer starting as "Customer is on payment
  terms"), 5 Review and place (**"Missing: …"** keeps Place order off: customer, Division, address,
  Source, remarks, date, a medicine, a different price's reason, the patient's name, the SC/PWD ID,
  the prescription, the proof or why; then the hub's **Confirm window** with everything that goes,
  and "**Why are you proceeding?**" when a medicine is short). The order keeps its Source and the
  short-stock answer (migration 0084); the order page shows Source, Customer remarks and "Goes on
  though short". Walked as Ryan (DE OCAMPO, AmiGet 3,500 with 552 short → Confirm → placed, the order
  page showing it all; a patient order missing its prescription) on a copy of the local database.
  Next (B part 2): Buy 1 Take 1 added by itself (with the price book's promos) and the new-customer
  form with a hospital's TIN, LTO and BIR 2303 / LTO / business permit papers. Question 24 written.
- 17 Nov (86), Aryan: work with the hub, crmnew and Zoho side by side and make crmnew better than
  both, checks automatic (memory). Step B part 2 begun: the sent-back Fix form checked as Ryan (the
  form fills from the order; only "your answer" missing; sent again, versions kept); every line
  shows **"−x% vs list"** for Management (question 25 asks what counts as fine to approve). **The
  hub's new-customer form**: a hospital, distributor or drugstore gets a "Licence and papers" part —
  TIN, licence owner, LTO number, LTO type (Zoho's kinds offered), issued, valid until, and the
  **BIR 2303, LTO permit and business permit** (customer_file, migration 0085, kept by the file
  store); from the field **a hospital is added only with its licence whole** (the hub's "Hospital
  Creation Restricted"; the API refuses it too) and its papers attached on the same screen; a
  distributor or drugstore may follow up ("I'll follow up… Management reviews it"); Management may
  add one and complete it later; a B2B Telesales prospect (a clinic or hospital it starts to work)
  is not held by it either, since B2B's papers make the account's stage as it grows. The customer page shows the licence and a **Licence and papers**
  card (open a paper, add a newer one, what is missing); Management's order check shows the whole
  missing list. Zoho kept the licence owner, LTO type and issue day (CF.License Owner / LTO Type /
  Issuance Date): the importer keeps them now, and `scripts/backfill-licence.ts` filled 768 local
  customers from the Zoho backup (local only; a safety copy at .data/pg.before-licence-2026-11-17).
  Walked as Ryan and Kate on a copy of the local database.
- 17 Nov (87), plan 19 step B part 2b (and plan 18 step 2's offers): **offers on a medicine** — the
  hub's Buy 1 Take 1 grown into what Aryan's Christmas offers file needs: for a kind of buyer or
  every buyer, **Buy X Take Y** and / or **a price per piece bought** ("Special price"), between two
  days (table offer, migration 0086; one running per medicine and buyer at a time). Set in Inventory
  on the medicine's page ("Offers": add, end; Inventory and the CEO since 14 Dec, as prices) and written
  in its price history. **An order takes them by itself**: the offer's price is offered first, and
  **the free pieces are worked out by the server** (Y for every X bought, the hub's rule: a free line
  typed by hand for that medicine is replaced), following the order when it is fixed or changed; not
  with an SC/PWD price (the law: never both); an ended offer is not taken. The order form shows
  "Christmas: Buy 1 Take 1 · +N free, added by itself" (and in the Confirm window); the order page
  marks such lines "Offer", and Management isn't asked about an offer's free pieces or price.
  `scripts/import-offers.ts` loads the file (dry run: 410 offers; patient offers on prescription
  medicines held back as the file says; needs the promo's days to apply) — waiting for question 26.
  Walked on a copy (offers loaded there only): Kate saw AbiraGet's four offers; Ryan's order of 120
  got 120 free by itself; Kate saw the free line marked Offer, not as a question.
- 17 Nov (88), Aryan: "Christmas offer" is only a name — an offer has no days unless one is set; it
  runs until someone ends it (migration 0087). The aim restated: the hub and Zoho did the work, the
  trouble was going to Zoho and to the price sheet again and again — so the MedRep sees every price
  where he orders, Management sees whether a price is right there (prices and offers in Inventory,
  checked by the system), Finance sees the customer's old dues there (Zoho's history in the CRM),
  and the orders, invoices and the rest are made in crmnew: no Zoho. **The Christmas offers sheet is
  loaded on the local database** (410 offers from today, until ended; 92 patient offers on
  prescription medicines held back as the sheet says; 11 SKUs not in the list left out; a safety
  copy at .data/pg.before-offers-2026-11-17). Not on live yet.
- 17 Nov (89), plan 19 step C part 1 (Finance), Aryan: Finance used to look in Zoho for what a
  hospital or patient still owed — now the order shows it, worked out: Finance's check on the order
  page has a box **"what they owed before this order"** (this CRM's invoices, Zoho's and its opening
  balance; the order's own invoice left out) with its verdict — green "Nothing owed from before:
  clear to send on", amber "owes ₱X, nothing late", red "₱X overdue, the oldest N days late (₱Y of it
  from Zoho): collect it first, or ask Management", and over the credit limit — and a link to the
  whole history; the same lines are no longer repeated below it. **Tax withheld (EWT, Form 2307)**
  on a payment, as Zoho kept it: Finance types it and the 2307's number with the money (refused
  without the number); it is a payment of its own ("Tax withheld (2307)", migration 0088) that
  settles the invoice, is not counted as money in, and is never given back as cash. Walked on a
  copy as Sarla: DE OCAMPO's order showed "₱4,800 overdue, the oldest 11 days late, all from Zoho";
  ₱833 by bank and ₱17 withheld paid the ₱850 invoice; money in today ₱833; data checks clean.
- 17 Nov (90), Aryan: the earlier pending steps checked against the new aim (the hub's way, no
  trips to Zoho or the price sheet, nothing extra); three clashes put to him and answered:
  **returns go the hub's way** (Management decides, Dispatch checks, Finance refunds — not
  "Finance decides" as plan 18 said); **Dispatch marks an order delivered** (with the signed
  receipt, as crmnew does; not the MedRep as in the hub); **asking up (question 9): both** the
  automatic price check and Management's Ask Team Lead / Ask Business Mentor, built with step D.
  Dropped as extra: the courier's cost (plan 18 step 3). Plan 18 step 3's "address checked" is the
  hub's Confirm for delivery against the printed slip (one, not two). Order of work kept: C2
  Dispatch (with plan 18 step 3's cold fee), C3 Returns, D Team Lead + ask-up + Admin; then the
  Zoho ledger import, targets, going live on Aryan's word.
- 17 Nov (91), plan 19 step C part 2 (Dispatch), the hub, crmnew and Zoho side by side: crmnew
  already packed by batch, shipped, tracked and delivered inside itself (the hub sent Dispatch to
  Zoho to make the package and shipment), and had Take / Let go (the hub's Cater / Release), the
  delivery receipt, Came back and Hold. Added from the hub: **Print address** (a slip for the
  parcel: receiver, customer, address, phone, order and invoice number, KEEP COLD) from Ready for
  dispatch on; **Confirm against the printed slip** — the Ship window shows Deliver to and asks a
  tick "I checked the address slip on the parcel against this", refused without it (who and when
  kept, the address written on the timeline); **Not ready yet** — a courier parcel shipped without
  its tracking number says why (waiting for the waybill / the courier to pick it up / courier not
  assigned / other), shown on the order and On the road, cleared when the number is added;
  **Dispatch's hold reasons** as one-press choices (out of stock, not enough stock, wrong item or
  quantity, address or receiver problem). **Cold chain** (plan 18 step 3): Inventory's cold mark
  (from the price list's "[COLD CHAIN]") shown and set in Inventory (Storage), "Cold chain" on the
  order's lines, "Keep cold" on Dispatch's cards, the order's Pack & ship step, the Pack window and
  the slip. Migration 0089. The fee itself waits for question 27. Walked as Glyssa on a copy: Ryan's
  order for De Ocampo (GetFil with the Christmas Buy 1 Take 1, RocuGet) approved by Kate, passed by
  Sarla; card "Keep cold"; slip printed; packed; Ship refused without the tick, then shipped with
  LBC "waiting for the waybill"; tracking added, the wait gone; hold choices fill the reason; data
  checks clean; the copy put back.
- 17 Nov (92), Aryan on question 27 (cold packaging): the styro box is an item in stock like a
  medicine, with any price in Inventory, and Management types what the cold chain costs on the
  order. Built: Inventory's Storage has a third choice, **"A cold-chain box (styro): Management
  types its price on each order"** (migration 0090; the three Zoho styro items marked on the local
  database); a box line takes whatever price Management types, with no "below/above the list"
  finding; an order with a cold medicine and no box tells Management **"No cold box"** (the check
  done by hand before); the box is packed from the shelf by batch like any item (its stock comes
  with the switch-day count: Zoho held 441 Cake Roll and 462 Split Box). Inventory's SKU limit
  raised to 80 (5 imported Zoho SKUs were too long to save). Shipping charge still open (27).
- 17 Nov (93), plan 19 step C part 3 (returns and refunds), the hub's refund requests, crmnew's
  returns and Zoho's sales returns, credit notes and refunds side by side, then built the hub's way
  (Aryan: "hub wale jaise h waisa kro"). **Where the goods are** decides the road (migration 0091):
  coming back (Management approves, Dispatch checks good / damaged / not received, then
  **Management presses Credit ₱X or Don't credit with why** — the hub's Refund after the goods
  check); the customer keeps them (credited on approval); **not shipped yet** (the MedRep asks,
  Management approving cancels the order; what was paid goes on Refunds owed). "Request refund"
  in the order's header (the hub's place), the Returns & refunds page with a "Checked: to credit"
  tab. Kept from crmnew: line by line, a partial return credits only those lines. **The customer's
  credit** (migration 0092): Zoho left 508 credit notes open (₱2.54M over 443 customers, e.g. East
  Avenue Medical Center ₱96,655 on CN-00724) that Finance applied in Zoho; now Finance sees the
  credit on the order's money check and the customer's page and **uses it on an invoice** (a
  payment "Customer's credit · CN-…", no cash in, back with the customer if the invoice is
  cancelled), and money owed back can be **kept as their credit** for the next invoice instead of
  given back (as Zoho's open credit notes were). Walked on a copy: Ryan asked "the customer keeps
  them" on De Ocampo's RocuGet, Kate approved → ₱680 credited; "coming back" × 3 → Glyssa checked
  → Kate credited ₱1,020 (bill ₱3,400 → ₱1,700); "not shipped yet" → order cancelled; Sarla saw East
  Avenue's ₱5.37M Zoho dues and ₱96,655 credit, used ₱6,800 of CN-00724 → paid in full, money in
  ₱0, credit left ₱89,855; data checks clean; the copy put back. Still to come with step D: a Team
  Lead asking on the team's orders (the hub lets them). Not built: a credit memo document of its
  own (Zoho numbered CN-…; question 28).
- 17 Nov (94), question 28 added: the credit memo.
- 17 Nov (95), plan 19 step D (Aryan: "Haan, D kar"), the hub's Team Lead and Admin against
  crmnew's. crmnew already had My team, Targets, Messages, asks for people and orders for any of
  the lead's own MedReps (the "empty seats only" line in 12.5 was out of date). Added from the hub:
  **the Team Lead works the team's orders as their MedRep would** — fixes and sends again a
  sent-back order, answers a hold, cancels a draft, adds papers, asks a refund ("Request refund",
  any road) — and still approves nothing; and, fixing the hub's gap, **the Team Lead hears about
  the team's orders**: a stop (sent back, on hold, rejected, cancelled, came back) under Needs you,
  the rest (approved, taken off hold, restored, approval taken back) under Updates, "Ryan Aninon's
  order sent back: …". **Asking up (question 9, "dono chahiye")** (migration 0093): on the order
  Management presses "Ask Daniel Cruz (Team Lead)" — the MedRep's first lead up the line — or "Ask
  Vanessa Escalderon (Business Mentor)" — the top lead of the division — with what it asks; the
  one asked sees it under Needs you and on the order, answers Yes or No (a No says why); it comes
  back to Management under Needs you and stays on the order and its timeline; one open question to
  a person at a time; it doesn't stop the approval (Management decides). **Who approves what**
  (the hub's Management (Approval) access, migration 0094): Admin → Teams & people → Who approves
  what: each Management person approves every division (as now) or only the ones ticked; their
  piles and queue hold only those, approving another division's order is refused; an order with no
  division is for "every division". Left at "every division" for all three (Aljean, Kate, Sheila):
  which division each approves is the heads' call. Walked on a copy: Kate asked Daniel on Ryan's
  12%-below order, Daniel answered Yes from Needs you, Kate saw it and approved; Kate sent back
  another, Daniel heard and sent it again; Kate set to BID lost Ryan's HOS order from her pile and
  approving it was refused; data checks clean; the copy put back.
- 17 Nov (97), plan 20 step 1 for Subir Dey's branch (Aryan sent the chart: Subir › CLIDP (2),
  Government Bidding (5), B2B Telesales › Jessa Domino › CRR (1), NBD (4); "Claire Gallana ko hata
  de, wo nahi hai"). The code's chart matched it but for Claire: marked left and her seat closed on
  the local database (her record stays; her 5 Zoho customers wait for a seat), and taken out of
  the chart's sources (company-map.units.js, chart-2026.ts) so onboarding never brings her back;
  live waits for Aryan's word. Every seat of the branch walked in its own login (Subir, Jessa,
  Fritzie CRR, Floremel NBD, Ma. Anicia CLIDP, Jimmy, Angelica, Arron, Aljean): each already has its
  own desk. Built: **the hub's team switch** on My team for every lead and the CEO, read from the
  chart (`/api/org/menu` now gives every level, the box above and its lead): Subir "All · Sales &
  Marketing (14) · CLIDP (2) · B2B Telesales · Jessa Domino (6) · Government Bidding · Jimmy Boy
  Saturinas (5)", B2B Telesales opening "All of B2B Telesales · CRR (1) · NBD (4)"; Jessa "All ·
  CRR · NBD"; the CEO every division by its head; one press turns the whole page. **Team
  performance** on My team (the hub's table): person, team, today, sold, target, % of target,
  orders, stopped, owed, Dashboard →. A member's page: **‹ Previous / Next ›** through the team and
  **For the coaching talk** (to target in N days, stopped orders, new customers, owed and past due).
  Targets are still empty (step 4).
- 17 Nov (96), Aryan: "sab kaam ho gaya? kuch bacha dekh le" before pushing. Plan 19 parts 1–10,
  plan 18 step 3 and the hub's gaps checked again; four left over, built: **Finance's Refunds
  badge** now counts money paid beyond a bill a return lowered, as its Refunds list does (plan 18
  step 3; it counted only cancelled orders); **an invoice keeps its lines as billed** — the
  medicine's name, strength, form and VAT kept on the lines when the invoice is made (migration
  0095; lines already billed keep what they show today), so the invoice, the sales order and a
  return's credit never change when Inventory renames a medicine or changes its VAT (plan 18 step
  3); **the hub's toast** — a short word at the bottom when something is done ("Approved", "Payment
  recorded", "Shipped", "Saved"…, plan 19 part 10); **Back at work** on HR's person page for
  someone marked as left (a mistake, or rehired: the login works again, a seat from Teams & people;
  the hub couldn't reactivate anyone). Checked and already so: the prescription is checked by
  Management's approval (a patient's order isn't approved without it; Send back is the hub's
  "reject and tell the MedRep" / "ask for one").
- 17 Nov (98), Aryan sent seven screenshots of the old CRM's reports ("pehle kitne acche tarah se
  report banti thi… functional honi chahiye", and "kuch bigaad mat diyo existing… modular… koi
  channel juda to uska data apne aap aa jaye… bande aate jaate rahenge"). Brought back, live and
  built only from the chart, the seats, Targets and the invoices (nothing typed for them, so a new
  channel or team, a person joining, leaving or moving shows by itself and rolls up):
  **Company › Sales organisation** (`/company/sales`) — the old company tree: the company, each
  head's division, its teams by their lead, the people, every box with achieved, % of the month's
  target and the pace mark (day N of the month), On pace / Behind / Far behind / No target /
  VACANT, Open all, Heads only, Every team (the non-selling teams too), search, zoom and Fit; a box
  opens its details: Target, Achieved, Balance to do, Today, People under, Territories, "Under X ·
  best first", and the seat's page. **Company › Map** (`/company/map`) — the old territory map:
  every province and city an area's cities name (read as PSGC codes by the API, `GET
  /api/team/territories`, scoped like My team; aliases for Zoho's "Gen San", "Davao North/South",
  "Cebu North/South"), coloured by how its seat is doing, a Metro Manila inset, a hover with the
  place, who covers it, under whom and sold of target, a channel filter, and the areas whose cities
  aren't read listed apart; a click opens the seat. Both have the team switch and the days, and
  every lead's My team has **Tree** and **Map** beside Targets (a head sees only their own
  division). Checked as the CEO and as Vanessa Escalderon. Customers owe us (By customer / MedRep /
  team, the aging), Sales by channel and the CEO's Home were already there; **Customers owe us took
  over two minutes on the real data** (the embedded database had never analysed its tables, so its
  planner guessed: 209 s for Zoho's unpaid invoices) — the API now analyses the tables at start
  and every 15 minutes when one has grown (`freshenPlanner`; Postgres online does it itself):
  0.9 s. Open: no November targets are typed yet (the 10 Nov sheet's first names match only 27 of
  57 people, so they weren't loaded), so the boxes show what was sold until the heads type the
  month on Targets; and ₱5.4M of November is Zoho's ten "RX | …" salespeople (RX | TAFT, CEBU NORTH,
  SL NORTH, EAST AVE…) not yet tied to a seat (Admin panel → Zoho's salespeople), which the
  Home's total counts but no channel, team or person does.
- 18 Nov (99), Aryan: the ERP plan written (docs/ERP-PLAN.md, section 21): crmnew today area by area, one-system shape, navigation, dashboards, flows, enterprise features, architecture, six phases and seven questions. Live the same day: 278 medicines with prices and stock, 410 offers, styro cold boxes; customers wait for his word.
- 18 Nov (100), ERP phase 1, money core (Aryan: "Phase 1: money core"): the CRM's invoices, payments, refunds, return credits and stock costs post to the books by themselves on Zoho's accounts (migration 0096); the bank picked on every payment and refund; Books → Reports with Profit and Loss, Balance Sheet, Cash Flow, Gross Profit, Payables Aging, VAT Summary and Trial Balance (Print, Export CSV); gross profit, margin and DSO on the CEO's Home. Details in ERP-PLAN.md 7.1.
- 18 Nov (101), ERP phases 2–4 (Aryan: "complete all phases first, then push to live"): To decide, Audit, eight more reports with CSV, Batch trace, samples and gifts (old CRM's rules, migration 0097), customer import from a sheet, a customer's files in one place. All local; the questions that block the rest are in ERP-PLAN.md 7.2.
- 18 Nov (102), Aryan: "what you think is most accurate, valuable, correct to the business, do that yourself" for the open ERP questions. Decided and built (ERP-PLAN.md 7.3): samples and gifts posted to Zoho's own expense accounts (0098); branch = warehouse with sales and profit by branch; automations that only tell (stuck orders, expiring licences and stock, late customers, sample counts, the CEO's 8 AM summary); chain deductions on payments (0099); a complaints and side-effects desk (0100). Not built: bag selling (Dispatch delivers), outside email/SMS, rebates (lawyer), manufacturing/projects.
- 18 Nov (103), Aryan: explore all of Zoho Books (read only) and rebuild it in crmnew, logic not only screens. Walkthrough and plan in docs/BOOKS-PLAN.md. Built (local, not pushed): expenses, manual journals (draft, publish, reverse), transfers, deposits, credit notes and refunds, customer advances as credit, new / inactive accounts, transaction locking, recurring expenses and bills (taken over from a day), bank statements (import, match, categorize, exclude) and reconciliation, Zoho's 193 uncategorized statement lines, twelve more Zoho reports, and the history tied to Zoho's month-end trial balances (every account to 3 centavos). Migrations 0101–0102.
- 18 Nov (104), Aryan: a separate Books app like Zoho Books, reusing Finance, removing nothing (docs/BOOKS-PLAN.md 7): Books frame and menu for Finance, the CEO and the Admin, Books Home dashboard, Finance's own pages inside Books, a quick-create "+", a Books tile on the portal; checked role by role on a demo copy.
- 18 Nov (105), the B2B team's end-of-day report (Zoho export + Google Form + Excel pivots), now from the ERP itself (Aryan: "everyone logs their calls on their own screen and it shows up the team; no emails; fixed 7-day weeks; load November's targets under the right people"): **Calls** (`/calls`, migration 0103: a call to a CRM customer or a typed name, in the caller's seat; seen by the person, up their reporting line, by Management, the CEO and the Admin) and **Sales performance** (`/sales-performance`, `src/sales/performance.ts`): revenue before VAT against target, 110% and BTD; TLB (different SKUs) and billing efficiency (different customers), counted once for the team too; calls by day; channels ranked with their share; daily by salesperson and channel; W1 = 1st–7th …; Excel download (`/api/sales-performance/xlsx`, own .xlsx writer). Targets got TLB and billing counts. A team can carry its own report channel (CLIDP inside B2B). Checked on the real local data for 1–14 Nov against the team's sheets: equal to the peso except two invoices Zoho holds that their export missed (2MG-SI000004962 ₱60,000 Lonie, INV-12843903 ₱14,910.71 Fritzie). November targets loaded locally for Fritzie, Faith, Lonie and Floremel (`scripts/load-b2b-targets-nov-2026.ts`); Khayzee and Darsh are not in the ERP yet. Found: some CRM customers join two different Zoho contacts (e.g. Los Medicinas and Lucky 8), so the report counts Zoho's customers by Zoho's own name.
- 18 Nov (106), Aryan: "in the Admin panel drag a person under any team; their modules follow the channel": Teams & people → Teams: drag a seat (its person, customers and orders go with it) or a whole team onto another team in the tree; a bar asks before moving. Each team can carry a report channel ("Reports as", e.g. CLIDP inside B2B) for Sales performance.
- 18 Nov (107), Aryan: "the Online desk's work must go to Management and to Finance; the medicine select isn't proper; mind every section's small details": an Online case's order now goes **Management → Finance → Dispatch** like every other (`routeOrder`, the approval, Finance's "awaiting payment" list; migration 0104 puts the case orders not yet approved on that road). The case shows a **Finance check** row in its order trail (later / waiting / done by whom / held), "With Finance" in its heading, and the next step says what the agent does meanwhile ("record the advance payment received"). The old "Goes straight to Dispatch / Send to Management" switch on the case's order step (it did nothing: Management approves every order) is now one line: *Once placed, it goes 1 Management approves › 2 Finance checks the payment (or what they owe, or the agency's bill) › 3 Dispatch packs and ships*, with what Management will see. **Select medicine** on the quotation: a labelled box whose list opens on a click (it was clipped by the step's card before), narrows by name, generic, strength, brand or code, moves with ↑ ↓ and Enter, shows price a piece, stock, Rx and Promo, puts the medicine the patient asked for first ("Asked for"), and says why one can't be added. Below 1280 px the step being worked on now comes right after the steps (Money and Activity under it). Finance's confirm dialog names who adds the proof and the invoice the money goes on. Walked on the demo copy: Jane quotes and places → Sarla approves → Fiona confirms the payment → the case shows both checks done and Packing next.
- 18 Nov (108), Aryan: "why are senior citizen and PWD separate when the work is the same; keep three roads; the medicine select still isn't good (pack, every price, no stock numbers for sellers); the quotation line looks bad; who marks the payments that come later; what comes where in the steps; the customer's messages at the right steps": **Three roads** — Regular, Senior citizen / PWD, Guarantee letter (new enquiry, case head, filters); one ID paper for both (either card, a small "Senior citizen | PWD" chip on the file says which, for the books' SC/PWD discount; the PWD booklet is no longer asked); old "pwd" cases read as the same road. **Select medicine** is one finder for the Online quotation and a MedRep's order (`orders/medicine-finder.tsx`): the list opens on a click, each row its pack ("box of 30") and the buyer's price per piece and per box (the hospital's for a hospital, the patient's for a case), the row in focus shows every buyer's price, VAT, Rx, promo and offers; sellers see "Out of stock" only, never the shelf's numbers (the order lines too). Orders charge by the piece, so a box shows its pieces added up; Inventory's own box price (from Zoho) is shown apart — *whether orders should use box prices is Aryan's call*. **Quotation lines**: a table (Medicine · Quantity with − / + a box and "2 boxes" · Price each ₱ / tablet · Amount). **Payments to collect** (Finance, `/collect`): every cash-on-delivery and credit order still owing — Late, Due now, Not delivered yet — with Mark paid on the row; paid in full it moves to Collected (who marked it, 30 days); Zoho's open invoices apart (recorded in Books). **Case steps** in the journey's order with who does each: 1 Enquiry & quotation (you) → 1.1/1.2 the agency's on a GL → 2 Rx & documents (you) → 3 Order & delivery (Management approves · Finance checks · Dispatch ships) → 4 Payment & follow-up; the case opens on the step its next action is in. **Order cards** name the steps under their strip (Placed · Mgmt · Finance · Packed · On way · Delivered), so a MedRep follows every order from My orders. **The customer hears**: *Order confirmed* when Management approves (with how to pay: the advance and its proof, on delivery, or the credit terms), *Payment received* whenever money is recorded (Finance's check of an advance, or a later payment), *On the way* when Dispatch ships (with tracking), *Delivered* at the hand-over; the websites hear "confirmed" at the approval too.
- 18 Nov (109), Aryan (with a mock-up): "a click on a department's tile shows that department first, the same ID and password box with it; content all round, only the good news, and the team's structure": the portal's tiles open `/login?dept=<key>`: the department (its mark, what it is for), four **highlights** of its last 30 days, counted from Bishnoi One and the Zoho history in the books (Finance: invoices made, payments received, suppliers paid; Dispatch: packed, shipped, order to shipment; Sales: orders taken, customers served, sellers…; plus team members), **Key functions** (its menu) on the left, the **sign-in** in the middle (the same box for every department, login unchanged), the **team structure** on the right (the head's seat, the seats and teams under it, how many people, what each kind of seat does; "See the whole team" opens it as a proper top-down tree in a pop-up on the same page: the head on top, the teams under them side by side, and so on down; many teams with nobody under them stack in one column) and the **workflow** along the bottom. Only good news there (nothing late or short); before signing in only counts and seat titles go out (`GET /api/portal/departments/:key`, no money, no names, worked out at most every 5 minutes). The sign-in is raised above the page (deeper shadow, a soft glow of the department's colour) so the eye lands there; a click into the ID or password brings it forward where it stands (a little bigger, a deeper shadow) with the page blurred behind (a click outside or Esc puts it back); the whole page fits one screen; "Back to departments" (a plain link) or Esc goes back.
- 18 Nov (110), Aryan: "Management's page is one common screen for all its people (one seat); on the right each Management person from the admin panel, a small Start; orders then go to them automatically; what's done on an order goes in that person's name; only Management's own data on it" (and the same for Finance): Management's and Finance's Home is now a **common desk screen** ("Management desk", no personal greeting): Management's own figures (waiting for approval, on hold, customers to check, orders today), the same order cards, and on the right **the desk's people** (everyone with that role on the chart), each with **Start / Stop**, since when, open now and done today; a name shows just their orders. The waiting orders are shared out only among the people started (fewest open first, oldest order first, a Management person's divisions respected, a PAP order left with its PAP head), whenever an order moves and when the screen opens; Stop puts that person's open orders back to be shared. Each card names its person ("Sarla · Let go", or "<name> · Take over"; Finance has it too: `finance_by`). Anything done on an order from the common screen (approve, send back, hold, Finance's confirm…) is written in the name of the person it was given to, if they are started; taking over and letting go stay the account's own. Each start is kept (`desk_shift`: who, desk, from–to, who pressed). The people with their Start / Stop sit in the **left menu** under the desk's work (not beside the cards, which keep the full width); the top bar shows the desk, not the initial of whoever signed in. The menu: Orders to approve (Finance: Orders to check), **Team figures**, Stopped orders, Customers to check (Finance: Payments to collect, Money, Books), then Look up (All orders, stock, customers). **Team figures** (`/desk/team`, today / this week / this month): each person's hours started, orders given, taken over, approved (Finance: let go to Dispatch), sent back, held, rejected, time per order from when it was theirs (working time), late (over the desk's limit) and open now; from the order steps and a log of every give / take / let go (`order_assignment`). Migrations 0105–0107.
- 18 Nov (111), Aryan: "the order page's top is too big; keep only what's useful on top; below, make it like the Leads case (steps at the side with what to check, a tick as each is fine, the picked one opens beside), for Management and Finance": for Management and Finance the order page now has a **short top** (code, customer, status, amount, one line: address, ships from, invoice, division, PO, doctor; customer remarks if any; **More details** opens the rest) and, below, **the desk's steps on the left** as on the Leads case — Management: RX & documents (or Documents), Medicines & price, Stock & warehouse, Customer & licence, Approve, each ticked green when fine or amber with what to look at; Finance: Payment proof, Finance check, Paid — with hold / cancel under them, then Money and Activity; **the picked step opens on the right** (Approve has the findings, the warehouse and Approve / Send back / Reject), the tabs (Items, Timeline, Payment, Dispatch, Documents) under it. Everyone else keeps the page as it was.
- 18 Nov (112), Aryan: "Finance's main bars: Orders to check; the prepaid orders in a tab of their own; the payments that come later each by their terms (30 days, 45 days, cash on delivery) in a bar of their own": Finance's menu now starts with **Orders to check**, **Prepaid orders** (`/finance/prepaid`: Finance's board of the orders paid in advance only — to check, not yet with Finance, with Dispatch, on hold, delivered; the board takes `terms`) and **Due payments** (`/collect`, renamed from Payments to collect: one tab per terms — Cash on delivery, 30 days, 45 days… — then From Zoho and Collected; each row says late / due / not delivered yet, late first, with Mark paid). Aryan's check of Management's cards: the "Last time" price is that customer's own last order; the green / blue / amber on the checks follows whether each is fine.
- 18 Nov (113), Aryan: "test it properly with 2–3 people each; terms can be any length (60 days, 3 months, a date); does what the MedRep enters reach every desk; what else belongs in Finance's menu; where does each Management / Finance person see their own orders": **Terms of any length**: the order form keeps the hub's list and adds **Other: number of days…** (any number, "75 days") and **By a date…** ("Pays by 2027-01-15", due on that day: `pay_by`, migration 0108); "3 months" reads as 90 days. The days are counted from delivery (as the due date always was), so the screens now say "after delivery", not "after the invoice". The terms reach the card ("75 days", "by 7 Jan"), the invoice's due day, Finance's next action, Due payments (a tab per terms, "By a date" apart) and the customer's email. **Even sharing**: someone pressing Start later gets a fair share of what is already waiting (the newest of the busiest's, never one taken by hand); "Given" counts what stayed with them. **Each person's page** (`/desk/person/:id`, from a name in the left menu's People or in Team figures): their figures, what they have now, and every order they approved (Finance: let go), sent back, held or rejected, with the time each took and late marked. **Finance's menu**: Orders to check, Prepaid orders, Due payments, Refunds owed, Supplier bills to pay, Team figures, then Money and Books. Tested end to end with three at Management and three at Finance (`desks/flow.test.ts`): six orders on six different terms shared two each, approved and checked from one account each in its person's name, the by-date invoice due on its date, Due payments grouped by terms, each person's figures and page, and Stop.
- 18 Nov (114), Aryan: "the medicine list is stretched (AbiraGet, then a big gap); Edit has no doctor, hospital, patient, distributor, drugstore price and nowhere to run a promo; the MedRep's form doesn't look premium; Zoho Inventory and Inventory's own sections: where does he enter things, so nothing doubles?": **All medicines**: one long molecule or maker made the table 3,642px wide; each text column now has a set width and wraps (2,347px, the name no longer floats far from its stock). **One Edit** on a medicine with tabs: Details · Prices (one table: each buyer, a piece and the whole pack) · Promo · Buy X Take Y; the Inventory person sees the price tabs greyed with who sets them (Management, the CEO, the Admin: rule unchanged). **One road for buying** (section 17.1): Purchases (Zoho's road, with Zoho's history) is the only place to buy; the Stock page's "New purchase order", Overview's "to be received" and a medicine's "Coming" now open and count Purchases' open orders; **landed cost** came over from the first purchase pages onto Bills (freight, customs… shared over the order's goods by value, kept in Inventory Asset, void takes it back); "Add stock" says "not bought"; Vendor credits in the Inventory menu; the Purchases frame links Medicines & Prices and Stock on the Shelf. **The MedRep's order form**: steps across the top with a tick per part done and what is left, each part a card with what it is for and "N to fill", taller fields, the bottom bar shows "N to fill" (a press goes to it) or "Ready". 418 API tests.
- 18 Nov (115), Aryan: "move Purchases out of Zoho's style into our Inventory style, every feature, better than Zoho; keep the Zoho screens to show my boss both", then "vendors first, then in order; where do extra costs go (travel, airfare, anything); check what is received reaches stock; what is the difference between Stock and All medicines": **Purchases in our own look** (section 17.1): To do & buy again, Vendors (list, a vendor's page with what we buy from them and the last price, their orders, bills, payments, credits; new and edit), Purchase orders (by where they stand: to receive, received and not billed, drafts, closed, cancelled; an order's page with steps and ticks; Receive, Bill, Pay from the step; Close the rest / Reopen; new order with last price, free stock, low level, coming), Receives, Bills, Payments made, Vendor credits (lists by state, each one's page, Use on bills, Void); "Zoho view" on every page; the menu in the order the work goes. **Extra costs** on an order's goods (freight, airfare, travel, customs…) can be added before the goods come: shared by value, the part for goods still to come waits and goes on each delivery as it is received; the form warns when a cost is more than the goods. Checked on the real data copy: an order of 300 Letrozole received on the shelf (batch, expiry, ₱283 a piece, "PR-04874 · PO-04370" in its history, Stock by warehouse 300), ₱3,000 airfare made each piece ₱293, void put it back. Late counts only an expected day passed. 419 API tests.
- 18 Nov (116), Aryan: "what do Zoho Books and Inventory have that our ERP doesn't — are they important" → "yes": **Papers on purchase documents**: Attach (a photo or PDF, 10 MB, photos made smaller) on every purchase order, receive, bill, payment and vendor credit; the vendor's invoice kept with its bill; never removed. **Print / PDF** on a purchase order: the company, PO number and date, vendor, deliver to, lines, total, payment terms, notes, terms, Prepared by / Approved by. **Website stock** (read in Zoho, nothing changed there): 12 of Zoho's 26 workflow rules run a function that sends each item's stock (name, SKU, stock, purchase price, strength, molecule, category, maker) to getmeds.ph's `.../zoho-inventory/insert-or-update-product-in-db`; the new getmeds.ph answers every call "Page Not Found", so the site gets no stock from Zoho today and switching Zoho off breaks nothing. A stock feed from this ERP waits on getmeds.ph's side (who builds it, what address). The 2MG website keeps its own stock (not from Zoho). Not built (never used in Zoho): approvals (no order or bill ever waited for one), quotes, recurring invoices, projects, budgets, bank feeds, barcodes, serials, bins, kits.

- 18 Nov (117), Aryan: "my boss is a fan of the Zoho CRM reports; can we make them; put them on the CEO page in a left section" → "no heavy work for now, just their names, no not-built label": the CEO's sidebar has **Zoho CRM reports** (Leads, Customers, Orders & deals, Products, Calls & tasks, Meetings & check-ins, Emails, Sales metrics, Website campaigns & cases, Vendors & purchases), each listing Zoho CRM's reports by name (115, read in Zoho CRM, nothing changed there), the company's own first. Building them needs Zoho CRM's data (128,635 leads, 210,924 customer-product rows, deals, calls) brought in first.
- 18 Nov (118), Aryan: "keep the 115 names as they are; are the apps under the CEO the desks' full screens (Orders: to check, on hold…; Online; Finance); the most important report is customers, all kinds; the second is every channel; first tell me how many channels there are": **Key reports** on the CEO's menu: **Customers** (everyone who ever bought, every kind, tabs by kind: channel, who looks after them, bought in the days, this year, all time, owes now, last bought; 25,624 buyers, 65,952 more on file never bought) and **Channels** (9: Hospitals, Doctors (RX), Distributors and drugstores (B2B), Government tenders, Patient assistance, Telesales, Modern trade, Online, Uro & Onco Care; people, customers, buyers, invoices, sales in the days and this year, owed; Zoho's sales by salespeople not tied to a seat apart: PHP 160M this year), Print and CSV. **The CEO's apps now hold each desk's full screens**: Orders (Management: to check, on hold, all, sent back, stuck, returns to approve, customers to check, team figures), Finance (adds supplier bills, team figures), Dispatch (on hold, returns to check), Online (refills due, patients); team figures and a person's page take ?desk=finance for the CEO.
- 18 Nov (119), Aryan: "the key reports look like Zoho; Sales performance has no work in the Admin panel; Uro & Onco Care is under Javed (Rx), there are 8 channels; in the Admin panel each of the 8: who heads it, who are team leads, how many teams under whom, modular": **Key reports in our own look** (`pages/key-report.tsx`: days, kinds, search, sort any column, totals, Print, CSV; customers show 300 at a time). **Channels: 8** (the old Uro & Onco Care channel was already out of use; it is a team inside Rx's Onco-Hema Division) with head, team leads, teams and MedReps read from the org tree. **Admin panel**: Sales performance taken off; a channel's page reads Head → team leads → teams → MedReps in one line and draws its teams as a tree (a team's teams inside it, any depth), each with its lead and MedReps; a team's menu adds "Move under…" (with everything under it; never into itself). Org chart against Zoho and the hub: Rx's 9 RX | names, STC and B&B, TeleSales Anesthesia and MD Telesales by region, B2B | RENROSE and B2C | JM BULAN are not tied to seats (PHP 160M this year untied); Onco-Hema and Uro & Onco Care have no team lead; Telesales has no teams; PAP and Online have no head; Reynan Cuenca (BID) sits in Hospitals' Government Account; Modern trade has no MedRep.
- 18 Nov (120), Aryan: "a team may have more than one team lead"; "do not tie the Zoho salespeople yourself: first show me who was under whom in the salespeople and in the org; I decide": **More than one team lead** in a team (a team's menu: Add another team lead, reporting to the lead above; each MedRep shown under the lead they report to, "MedRep under them"). **Admin → Old customers to seats → Who was under whom**: every Zoho salesperson name grouped as the old hub's Sep 2026 target sheet grouped it (channel, head, manager, person, place; `zoho/hub-sheet.ts`), with this year's Zoho sales, beside where that person sits in this CRM's org today (tied, or by name, not tied) and "same lead / different lead". Nothing tied: Aryan decides.
- 18 Nov (121), Aryan: "this is the latest target sheet (Nov 2026); can it come out of the software in one click" → "yes, build it": **Target sheet** (CEO → Key reports, `/key-reports/target-sheet`): the sheet row for row (Head · Channel · Manager · Sales Person · Zoho name · HQ · target · achieved · BTD · the day's invoicing · 
- 18 Nov (121), Aryan: "this is the latest target sheet (Nov 2026); can it come out of the software in one click" -> "yes, build it": **Target sheet** (CEO -> Key reports, `/key-reports/target-sheet`): the sheet row for row (Head, Channel, Manager, Sales Person, Zoho name, HQ, target, achieved, BTD, the day's invoicing, percentage; a total under each manager, channel and head; the grand total; the sheet's colours; Print; CSV). Achieved is read from the invoices as Sales performance reads them (VAT out): a Zoho invoice by its Zoho name, this ERP's by the seat; sales under no row are shown apart. Table `target_sheet_row` (migration 0109); the November rows in `sales/target-sheet-2026-11.ts` (57 rows, PHP 57,642,166 as the sheet), loaded by `scripts/load-target-sheet.ts` (dry run first) on the local database (backup .data/pg.before-target-sheet-2026-11-18): the rows; each row's Zoho names tied to its person's seat (the 10 Rx names, Khayzee to Faith: 1,092 customers moved); November targets on the seats (a 0 on the sheet keeps a target already set: Faith's PHP 2,350,771 from the B2B team); reporting as the sheet's managers say (Rx MedReps -> Honey, Telesales -> Reynan, Kris and Andy -> Daniel, Jessa -> Jim Lord, BID Hazel and Angel -> Subir). Left as they are: Mindanao (the sheet says Claire; Claire Gallana left 17 Nov), Rx Yza, B2B Dhon, Pillow, Charle, Mani Mishra, Claire, MT Arlene and Jasper (not in the ERP). Checked against the sheet: every row with no invoice after 16 Nov (Zoho's copy) is the same to the peso. Live: not loaded (on Aryan's word).
- 19 Nov (122), Aryan: "what is in the sheet is right": **Claire Gallana back** (`scripts/claire-back-19nov.ts`, undoing claire-left-17nov.ts): active, District Sales Coach in Hospitals' Mindanao team beside Saurav Kumar (a team may have two leads), reporting to Vanessa; Mindanao's MedReps (Mel, Ruby, Welmar, Queen, the Zamboanga seat) report to her as the sheet says. **Faith's November target 0**, as the sheet (the loader now writes the sheet's targets as they are). A manager's own sales row (B2B | CLAIRE) doesn't move whom the manager reports to. Local database only (backup .data/pg.before-claire-2026-11-19); live on Aryan's word. Still to settle: the sheet calls Zamboanga vacant, the ERP has Maycarl Degamo in it; Yza, Dhon, Pillow, Charle, Mani Mishra, Arlene and Jasper are not in the ERP (their full names are needed to add them).
- 19 Nov (123), Aryan: "align our ERP completely to this sheet, every person, in the Admin panel where teams are decided": **the teams are the November target sheet** (`scripts/align-org-to-sheet.ts`, safe to run again). The sheet's columns on the tree: Head = the business's lead seat, Channel = a team box, Manager = that box's lead seat (a manager is a team lead), Sales Person = a seat in it, Zoho name = the name the seat's sales are invoiced under. **One person leading two teams holds two lead seats** (their first seat keeps deciding their screens): Honey leads RX Business (was Onco-Hema Division, with Uro & Onco Care and Blood & Bone Care) and MD Telesales (was MD Telesales Oncology, now straight under Javed beside RX Business); Subir leads Sales & Marketing and Government Bidding (Jimmy keeps his Bidding Admin seat and tenders desk, no longer its lead); Reynan leads TeleSales (was MD Telesales Anesthesia) beside his Government Account seat. Hospitals: Kris and Andy in Daniel's NCR 1, Jessa (Iloilo) in Jim Lord's NCR 2, Visayas closed; Mindanao led by Claire, Saurav Kumar another team lead in it under Vanessa. Claire also has her B2B seat (B2B | CLAIRE) under Jessa. Vacant seats with their areas for the sheet's people not yet in the ERP: B2B Dhon, Pillow (127 customers), Charle, Mani Mishra; MT Arlene (MT | 1), Jasper (MT | 2); their targets on the seats. MedReps follow their box's lead, none named by hand. Admin -> Channels: a channel with boxes in two businesses (Telesales: Vanessa's TeleSales, Javed's MD Telesales) shows both, the other one said where it sits. The loader matches Zoho's spelling ("B2B | Pillow") and puts a manager's reports under their lead seat. Local database only (backup .data/pg.before-sheet-align-2026-11-19); live on Aryan's word. Still to settle: Yza (Eloisa Villanda?), Zamboanga (the sheet says vacant, the ERP has Maycarl Degamo), Saurav Kumar's work (on no row of the sheet).
- 19 Nov (124), Aryan: "Subir looks after CLIDP and BID: how does he see each one's data? Many lead in two places, one may look after two channels; the Admin panel's tree decides it; Javed has two under him": **every lead page follows the tree** (`org/scope.ts`). The team switch (All · each box under the person, by its lead; a box with boxes under it opens the next row) is now on My team, Scorecards, Targets, Sales performance, Collections, Team orders, Calls, the Visits report and Who's working; the box picked rides as `?unit=`, checked once when the request signs in (the CEO and the Admin any box; a lead one they lead or under it; else refused), and every page then counts the seats in that box and under it: orders and sales by the seat they were sold from, customers by its areas, people by who sits there today. "All" is everything the person leads: Honey "All · my 2 teams · RX Business · MD Telesales"; Javed "All · Prescription Business · RX Business · Honey · MD Telesales · Honey"; Subir "All · Sales & Marketing · CLIDP · B2B Telesales · Jessa · Government Bidding · Subir" (BID PHP 1,519,700 of the month on its own). **A lead seat decides the screens** of someone holding two seats (else the first given): Reynan works as TeleSales's lead (his Government Account seat stays his); the sign-in reads the person's business from that same seat (it read the newest one).
- 19 Nov (125), Aryan: "Management, Finance and Dispatch have one screen and sign in beside it: no password, or one password everyone uses"; "why order moves in the IT Division? IT does IT's work and a little co-selling"; "put the real people, and data (dummy or a little) for tomorrow's demo; all of Zoho's once the server is set up; push to live": **the desk's sign-in** (Management, Finance, Dispatch on the portal): the company's password alone, no ID, opens the desk's common screen as its first seat; "Sign in with my own ID instead" stays (one password, not none: the live site is on the internet). **An office team** (IT, HR, Digital Marketing, Regulatory, Executive office) in the Company view shows its people's work logs for the day, not order speed; what they co-sell shows as sales like any team's. **Live**: pushed; Claire back, the teams as the November sheet and its targets (`claire-back-19nov.ts`, `align-org-to-sheet.ts`, `load-target-sheet.ts`, each --live); **demo data** (`scripts/demo-live.ts --live`): two real customers per area (their names from Zoho's, no patients) in 13 areas across Hospitals, Rx, B2B, BID, CLIDP and TeleSales, and 29 orders made by the real people through every desk (waiting at Management, at Finance, invoiced, packing, on the road, delivered, part and fully paid, one sent back, one on hold), each customer and order noted "Demo · 20 Nov walkthrough" to be closed (cancelled, archived) before the real go-live. Zoho's history (2 GB here) waits for the server: the free database holds 500 MB.
- 19 Nov (126), Aryan, walking the live demo: "the demo data is all blue: put some wrong"; "the timeline is at the foot, and Timeline · Items · Payment · Dispatch · Documents repeat what Management's checks cover"; "Customers to check shows nothing"; "a Me section and My payslip on Management's common screen are wrong"; "the People list looks odd: up top"; "did you take away their own logins? each keeps their own ID for their own things"; "make Dispatch's like Management's"; "Finance's cards need the same bars: papers, payment proof, Finance's check, the oldest the customer owes us, on the strip"; "show the money properly"; "the Rx CHC's My orders right under Log a call"; "don't write Zoho, just whole history". Built: **a desk's common screen is a session of its own** (migration 0110, `session.desk`): opened at its tile with the company's password it has no "Me", no payslips, no one person's messages; **"Desk screen | My own login"** on the tile's sign-in, and each person's own login keeps their own things. **"On the desk today"** at the top of the menu (those started; the rest one press away). **Dispatch is a desk like Management and Finance**: its people press Start, the orders to pack are shared out among them (`dispatch_by`), what is done is written in its person's name; its Home is a "Dispatch desk" with four figures (to pack, to ship, on the road, on hold) over the queue; its menu: Orders to pack & ship, Team figures, All orders, On the road, On hold, Returns to check. **The order page at Management and Finance**: the timeline up beside the checks; the tabs only once the order has left that desk. **Finance's cards**: a "Finance check" strip (Payment proof, Papers, Dues: the customer's oldest overdue, Credit) in place of the road strip, amber what needs a look. **Money** on the order: each medicine whole (pieces × price, free goods, below-list marked), the total, the invoice with its due day, received, still owed. **Customers to check** says what it is when empty. **Rx CHC menu**: Home, My orders, My doctors, Calls, Patient care groups, My score. "Zoho" taken off the screens' words (whole history, earlier orders, credit notes, from before). **Demo data**: the order notes no longer carry the demo mark (the customers do); added a price 15% below list, an order beyond the shelf, an expired licence, a customer over the credit limit (one at Management, one at Finance), advance pay with no proof at Finance, a MedRep's note, and three new customers a MedRep added for Management to check. Not built: the hub's GL tracker view on PAP (agency chips, the nine papers in a row, claims ageing); PAP cases walk the GL road (application, letter, claim, paid) today.
- 19 Nov (127), Aryan: "the apps on the front page in the line's order: Sales and field, Management, Finance, then Dispatch"; done. "How long to make the whole blue green?": one file (the theme's brand, blue, sky and emerald scales); a preview was made (.data/previews/green-management-desk.jpg) and put back to blue: "show me the design first; not that important".
- 19 Nov (128), Aryan: "the shared Management screen says Signed in as Veronica"; "Sign out takes time"; "give the IDs of the people added"; "the CEO Home shows so little: it was colourful, put everything about the company on it"; "nobody in Customers owe owes much that is long overdue". Built: the desk's shared screen says "Management desk · Shared desk screen", no person; signing out goes to the sign-in at once (the old screen's boxes no longer read again first; the server took 0.35 s); docs/LOGINS-LIVE.md read again from live (133 seats: Claire tl13 and b2b8, Honey tl15, Reynan tl16, Subir tl17, the empty B2B and MT seats); the CEO Home opens with "The company at a glance" (`/api/ceo/company`): six coloured figures, sales day by day, people by department, each channel against its target, orders by step, top sellers, customers and medicines, Online enquiries by source, stock by warehouse, customers by kind. Live demo data: the delivered orders spread over November, and four delivered and unpaid, billed 45, 70, 95 and 125 days ago. The CEO Home had lost nothing: live has no history yet (Zoho's waits for the server).
- 19 Nov (129), Aryan: "papers turn green by themselves: a prescription is read by a person, don't do it automatically"; "the customer's last price (we gave it at 400 last time) must show"; "test everything A to Z: the MedRep's form, Management (each person's own screen, I'll handle it, sent back and fixed), Finance, Dispatch (every way, the warehouse it picks from), the inventory, the team lead, the CEO, the Admin; no error anywhere"; "each seat's screen and menu by its own work (hospital, patient, NBD, CRR, BID)". Built: **papers checked by hand** (migration 0111, `papers_checked_by/at`; "Papers are right" in Management's Documents step, kept with who and when, Take back; a new paper asks again; the card's Papers bar and the step stay amber until then). **Fixed: Dispatch couldn't pack an order with a promo's free line** when the batch that expires first held less than both lines (each line picked as if the other weren't there; the box was refused as short, and the Pack screen's plan asked a batch for more than it held): each line now picks from what the lines before it left. **`scripts/a-to-z.ts`**: the whole line on a copy of the real company, 41 steps, all passing (Ryan's order at St. Clare's, its last price ₱3,500 of 13 Nov against ₱3,900, papers by hand, the two Management people, I'll handle it, sent back, fixed, held, answered, approved; Finance invoices, holds for proof, the proof sends it back, payment; Dispatch packs first-expiry from the warehouse it ships from, courier, failed delivery, rider, signed receipt; a return back on the shelf and credited; a cancellation; the team lead, the head, the CEO and the target sheet count it, another head doesn't; data checks 17/17). Every menu page of 33 logins (CEO, Admin, the three desks' shared screens and their people's own logins, Inventory, HR, Regulatory, IT, the Executive office, the Online desk, the ten kinds of MedRep, the team leads and the heads) opened in the browser: no failed read, no page error, no blank page. Each seat by its work: MD Telesales and the PAP officer open on their patients; the PAP officer's Home is their cases, their desk named "Patient Assistance (PAP)", "My patients", "Patients to call"; the Rx CHC's phone log is "My phone calls" (their "Calls" are doctor visits); under a seller's or lead's name their own job (PH Country Mentor, Business Mentor, Hospital CHC), not the role's word. 428 API tests pass.
- 19 Nov (130), Aryan: "you found not one shortcoming"; "the follow-up reminder: who fills it, and where does it show?"; "Online desk orders: will they say they came through Online?"; "B2B orders that come through Online should be Online's entries"; "Mary Jane's Online desk says B2C CHC at the top: she works in Online"; "what does Management see on an Online order: papers, the price we gave, its quotation?"; "Finance's 30, 45, x-day orders in the sidebar, measured right; the strip's data relevant". Built: **the next refill** (migration 0112, `customer.next_refill_on`, note, who, when; set on the case's step 4 or the customer's page, quick 15/30/60/90 days; Refills due reads it until the next order, "Set by …" on each row, a count beside the menu link). **"Online · Messenger"** on every desk's cards, lists and the order page; Management's price step opens the case's quotation. **A business buying through Online** (migration 0113, `lead.buyer_kind`, `quote_buyer`): picked from the file or added as its kind, priced from its own list, no prescription, its own terms; the agent's order on the Online channel. The Online desk's header and Home say "Online desk". Finance's strip says what each check means for the money (how it pays, the PO, what is overdue, the credit limit, grey "no limit set" for a credit sale); a count of late payments beside Due payments (credit's days count from delivery, cash on delivery falls due on delivery: checked). Found: Management's check wants the patient's ID on a patient's order (16 Nov) but the case never asked for it: the case now lists it as needed (not blocking yet: Aryan to say). A promo's free line is added on top of a price given below the list: Aryan to say whether both may stand.
- 19 Nov (131), Aryan, with the hub's MedRep open beside ours: "the hub shows Create New Order on top, then For myself, then the Division; in ours I can't find it"; "don't put Another MedRep"; "a MedRep comes under one Division: why so many? A Hospital MedRep brings a CLIDP order: under which head does it go?"; "the data must go to the right team lead, everyone's screen relevant". Found: the Rx CHC's top button was Log a call (the IDs he opened were right); Bidding's was Record a tender, PAP's New PAP case, and six leads' and heads' menus had none; the Rx channel had no Division (13 Rx CHCs opened on "Not set"), CLIDP opened as B2B, B2B's sub-division filled with the person's name. Built: Create New Order on top for every seller (their own action under it) and on My orders; `seat_division` (migration 0114) and `Me.divisions`; the form shows the person's own Division (two seats: those two; Management: any), refuses another in the API, the B2B sub-division from the seat (CRR / NBD), the customer list opening on the Division's buyers, a new customer starting as that kind. Test `orders/division.test.ts`; the A-to-Z checks another Division is refused and the B2B coach doesn't see a Hospital MedRep's order.
- 19 Nov (132), Aryan: "the CRR can change every Division: why?"; "what is the CRR's work: their delivered orders, whether each ordered again, and a call to those who didn't; its menu isn't by that"; "the Hospital CHC has so many Divisions?"; "My hospitals says Checked: who checks, why?"; "Hospitals to call: where does it show which hospitals he visited?"; "the side menu is cluttered: bundle what belongs together"; then "not only the CHC's and the CRR's: everyone's menu A to Z, each one's own things on top, with their data". What the CRR saw was the step before (every Division as a button); the form now shows only their own (B2B, CRR). Built: **every menu by its person's work** (each login's menu printed and reviewed): a seller's day first (their list to call, their orders, their customers), what belongs together in one folder (Hospitals: My hospitals, Hospitals to call, Collections; Visits or Calls: the day's visits, the plan, the calendar, the phone log, expenses, samples; My numbers: the huddle, the score, sales performance; an Rx CHC's Doctors with the care groups; the NBD's Prospects with Handed over; Tenders with the company's documents; the Oncology telesales' Patients with the care groups); the stock under Look up; Me and Messages at the foot under a line, for everyone but the CEO and the Admin. The **CRR**: Accounts to call first (their accounts due to reorder), My accounts, My orders with Delivered, My calls, Collections. **CLIDP** and **Bidding** got their call list and phone log; the **TeleSales coach** is named "Sales Coach – TeleSales" (it said "Team lead"); a generic lead's call list and team orders come first. The **CEO**: Home, the Target sheet, Company, Messages; Reports (customers, channels, calls, sales performance, speed); the old system's ten reports in one folder, "Before this CRM" (no "Zoho"); the apps. The Admin's calls under Company; Inventory's "Zoho view" is "Books view". **My hospitals**: a new customer says "New: Management checks it" (their papers, once) until Management has; nothing after. **Hospitals to call** (and every call list) shows the last visit done there, by whom, and the next one planned. Every link of 12 logins opened in the browser (the CEO, the Admin, Inventory, a Hospital CHC, an Rx CHC, CLIDP, CRR, NBD, Bidding, Oncology telesales, PAP, the TeleSales coach): 330 pages, no failed read, no page error, no blank page.
- 19 Nov (133), Aryan: "Messages is cut off at the top on every screen: what checking did you do?"; "Go here first: why do the ones who owe money come first?"; "the demo data: some people in, some not, someone in Management late, someone early: a colourful CEO Home"; "a user book (a playbook) as a PDF, with each person's login by the hierarchy at the end; then make it live". Found: the Messages page (and the company tree) pulled itself up over the "‹ Messages › Needs you" trail the shell draws above every page; the walk had looked for errors and blank pages, not for one thing covering another. Fixed (those two pages draw their own heading, no trail), and the page walk now measures each page too (covering what is above it, under the top bar, wider than the screen, a button cut off), at the desktop and the phone's width (a Hospital CHC, an Rx CHC, CLIDP, CRR at the phone's width: no problem). Go here first: the hospitals due to reorder first, the biggest buyers first; then at most two whose money is 60 days and more overdue ("they owe us: collect on the visit"). The phone's bottom bar says "New order" under the + (it said "Create Ne…"); Go here first's buttons go under the name on a phone. The CEO's company at a glance: **Who's in today** (on time, late, not in, on leave, each its colour, as HR reads the day: start, grace, leave, rest days), each department as one coloured bar, the first in, the late ones with their minutes, Management's, Finance's and Dispatch's people started at their desks, and this week day by day. `scripts/demo-attendance.ts`: this week (16 to 20 Nov) for every active person but the CEO and the Admin, most in on time, some late, some not in, the same each run; a day the person signed in themselves is kept; every row marked "Demo · 20 Nov walkthrough"; `--remove` takes them off before going live.
- 19 Nov (134), Aryan: "tidy the code's folders; if there's even a 0.1% chance something breaks, don't": the web app's screens moved from one `pages/` folder into their area's folder (orders/, sellers/, hr/…), only paths changed; three files nothing used removed. Checked byte for byte (the same JavaScript built), 457 pages on 20 logins before and after, API 433/433, A-to-Z 43/43.
- 19 Nov (135), Aryan, after signing out of someone's screens: "Management shows Leads & enquiries, the Online desk's whole screen; Management sees only what comes to it"; "why would Management create an order? Veronica places no orders"; "the menu's scroll runs on into the page"; "Dispatch: what to pack, what to ship isn't clear; who marks delivered, who marks the COD money; at the top the orders come for dispatch, then what was packed and sent, then delivered, with filters for COD, prepaid, 30/45 days; and what does Finance do then"; "for speed, never make a report wrong: slow is fine, wrong is not". Done: **Leads & enquiries and the Inbox are the Online desk's** (with the CEO and the Admin): Management reads the case of an order that came to it, not the desk; **Management places no orders** (the API refuses; no New order anywhere for it); a sign-in after someone else's lands on the new person's Home, not on the page the last one had open; the menu keeps its scroll to itself. **Dispatch**: three stages, 1 To pack & ship, 2 On the road, 3 Delivered (30 days), each order with how it is paid (cash on delivery, prepaid, on terms) and filters by it; Dispatch marks an order delivered only with the photo of the signed receipt; on a cash-on-delivery order it notes how much the rider or courier collected and who has it (on delivering, or later from Delivered); **Finance** sees that note on its due payments and records the payment once the money is in the bank, and collects the orders on terms when they fall due. Migration 0115 (the cash note on the order).
- 19 Nov (136), Aryan: "the order page is 3,000 lines: make it so a change doesn't break it": split into the page and one file per desk's step (orders/steps/), code moved word for word; the built app's 2,356 pieces the same before and after. Then: "Approve beside each check, inside the column, not on another page"; "each of the four its own approve: Documents, Medicines & price, Stock & warehouse, Customer & licence"; "what the system finds fine is ticked by itself"; "Undo for about 60 seconds"; "send back per check: a price problem goes back as a price problem"; "Finance's checks with short details, like Management's"; "Dispatch's old design was fine"; "why are Online orders a system of their own? make them like every channel"; "Takes most is clutter". Done: **Management's column**: a check the system finds fine is ticked by itself; one it found something on has its own **Approve** and **Send back** in its row (the send back starts with the check's name and what was found); approving the last one approves the order (each approval kept with who and when, migration 0116; cleared when the order is sent back, taken back or changed); with nothing found, the last row is the one **Approve order**; **Undo** for 60 seconds after (the existing take-back: only while Finance hasn't checked, nothing is packed and no money is on it). **Finance's column**: its four checks (payment, papers, dues, credit) with a few words each, Hold on one with a problem, and its button. Dispatch's order page as it was. **Online orders like every channel's**: Management sees all the checks (a case's label isn't read as a MedRep's note), Finance checks them and records their money, Dispatch marks them delivered (and notes cash on delivery); the Online desk keeps the case, the quotation, the papers, placing the order and the follow-up.
- 19 Nov (137), Aryan: "on Finance's page, on top only what is Finance's: papers not complete, payment not right; Not yet with Finance, With Dispatch are All orders' in Look up; same for Management and Dispatch; keep the old look (the dot, the tick)"; "All channels shows only six: why?". Done: each desk's top row is its own: **Management** Needs you · Documents · Medicines & price · Stock · Customer & licence · Sent back · On hold · ✓ Approved today; **Finance** Needs you · Payment · Papers · Dues · Credit · On hold · ✓ Sent on today; **Dispatch** its piles · ✓ Delivered today. A check's tab shows the orders waiting on the desk with something on that check. All orders keeps every stage. The channel list now has every channel (it showed only those with orders).
- 19 Nov (138), Aryan, on the order page: "Medicines & price has a free-stock column: it is the stock check's"; "why an Approve row at the end?"; "Finance: Payment, Papers, Dues, Credit, I don't understand; no Approve here like Management's? Where do I click Payment? Payment proof, Finance check, Paid listed again, too big"; "under each of Management's checks, the main facts, as Finance has"; "does an Online customer give a PO?"; then "the MedRep knows whose order it is: pick it first, as the Online case's GL, PWD and Regular, and the whole order follows it". Done: **Management's column** is its four checks only (no fifth Approve row): each says what it found ("2 medicines at list price · ₱12,400", "In stock · ships from Main", "Licence till 3 Mar · owes nothing"); what the system finds fine ticks itself, Documents always waits for Management's own look; Approve and Send back sit in the row; the last Approve approves the order; Undo for a minute above the checks. Free stock moved from Medicines & price to Stock & warehouse. **Finance's column** is one list like Management's: Payment (its button in the row: Confirm payment when paid first, Approve for cash on delivery or credit, which makes the invoice and sends it to Dispatch), Papers, Owed before, Credit limit, then Paid after delivery; each row opens its part on the right; what the system found gets Approve or Hold in its row (kept with who approved, migration 0117), and Payment's button works once the rest is fine. The separate box and the second list are gone; the board says the same words. **Order type, picked first** (migration 0118): Patient · Senior / PWD · Guarantee letter · With their PO · No PO, offered in the Division's order (a hospital Division's business types first, a patients' Division's patient types first). It decides the papers: a patient's type asks the prescription and the patient's ID (for a hospital or a doctor it is an order for one patient, so the old "for one patient?" question is gone); Senior / PWD asks Senior or PWD with their ID number and gives the law's price (no other type has it); Guarantee letter asks the letter; With their PO asks the PO number (it goes on the invoice) and the PO paper; No PO asks nothing more. Only the prescription stops the form (as before); the type's other papers show as needed on Management's Documents check, which decides. A patient never orders as a business; a patient's own order never shows a PO (so no PO for Online customers). The Online desk's orders take their case's road as their type. Orders placed before types keep the old rules (a PO needed only when Zoho says it came as a Hospital PO or a bidding order).
- 19 Nov (139), Aryan: "the old CRM's link to the 2MG website: stock, points; study it and make whole what is missing"; "does the website's stock come from our Inventory, and its price: a separate field?"; "an Add points option: we type the points and they are theirs". Done (section 7.3): the website's progress answer in its own shape (it showed "Progress unavailable"); the stock link (the old catalogue push: SRP, patient price, pieces sellable on the shelf, only what changed, every ten minutes; the website's old medicine ids kept); points on website orders checked as the old CRM checked them; the confirmed message with the points earned and the points link; "quotation_sent" for GL customers; "shipped" again with a late tracking number; a website's present secret kept when connecting; "Open in the CRM"; a script to bring the old wallets, histories, sign-ins (same passwords), holds and open website orders over (read-only on the old database; to run at the switch on Aryan's word). **Add points** (Points page, the Admin and the CEO): a mobile number and the points; a number with no points yet gets its account. Stock comes from this Inventory, prices from Finance's list (SRP, patient); no new field, except a GL price if the agencies pay another price (asked).
- 19 Nov (140), Aryan, with the hub's MedRep screen: "a hospital MedRep who gets a prescription order can't change the Division; make it universal as the hub's, then better"; "a B2B order: the hospital gives a PO, we map its prices against ours, keep it as proof, then deliver; the MedRep should make the PO on the phone, print it there, the hospital signs, he takes its photo into the order"; "every MedRep's screen: what came from which channel"; "the right data to the head and manager"; "the CEO's Sales this month: no 3 more, all of them; Orders right now has empty space". Done: the Division opens on their own and any other is a pick away (the API no longer refuses it; the order stays theirs); the order types and the customer list follow it; **Purchase order** on a business's order: printed from the order (buyer, supplier, their PO number, the lines and prices, the total, signature over printed name, position, date, the buyer's stamp), its photo added on the order as their PO; on an order With their PO and no PO yet, the order says so with Print and Add photo; a line's other price reads "Their PO price" against ours, Management decides. The hub's own rule for what a Division brings (run locally from Aryan's copy, 19 Nov; its OrderForm divisionRule): HOS Hospital / N/A; B2C MD Telesales / B2C; CLIDP CLIDP / ON SITE; B2B CRR or NBD / ON SITE; B&B, URO, STC MD Telesales with their location as the Headquarter; a guarantee letter's order in those five is Telesales / Telesales, asks its programme (DSWD, PCSO, Office of the President, Other: the Source) and the letter itself; the prescription Divisions (B2C, STC, URO, B&B) carry the prescription or say why (Management reads it in Documents). A Headquarter on every order (migration 0122), on the order and its Sales Order. Their Home and My orders: this month's orders by Division. The A-to-Z walks an order With their PO to its invoice (the PO's number on it) and checks an order under another Division stays the MedRep's (his lead and head see it). CEO Home: every channel and the whole Collected list, open; "Orders right now" adds how long each desk takes, under the donut.
- 19 Nov (141), Aryan: "the GL price isn't known before: the agency writes on the letter how much it pays for our quotation; at the end we write that we got this much"; "a MedRep picks CLIDP: does Management see CLIDP and the papers that go with it, and Finance?"; "is the data reaching every team lead, head and manager from the people under them?"; "the company tree: make it as the photo I sent (the old one: its colours, its size, zoom, hover shows its data) and open it full screen". Done: **a guarantee letter's order** keeps the quotation's prices, and the letter's number and the amount it approves are written on the order when the letter is in (the MedRep, Management or Finance; migration 0123); the order and Finance's Payment show what the letter pays against the order; there is no GL price list (the website's GL price is the patient price, the quotation's). **The Division** shows as a chip on Management's and Finance's cards and on the order, and the papers it asks for follow it (a CLIDP order from a Hospital MedRep checked on Management's page: CLIDP, CLIDP / ON SITE, its papers). **Who sees what**: a new data check, "Everyone reports to the lead the chart gives them" (every lead's and head's screens read that line), 0 problems on the real data, with the other 17. **The sales organisation** opens full screen (Esc or × to leave, ⛶ for the browser's whole screen): the old tree's look (the CEO dark green, the heads, the channels in mint, each coach, the people; % of the month's target in green, amber or red, the pace mark), Open all, Heads only, Every team, drag to move, the wheel or − / + to zoom, Fit, a hover card with the figures, a press opens the side panel (target, achieved, balance, today, people, territories, best first); and an **Org chart** look, top down, each head's channels as coloured rings, each coach's ring, their people listed with their territory and %.
- 19 Nov (142), Aryan, with the sales tracker: "treat it as God: the company is exactly as it is written"; "put the Admin panel's Channels in the CEO's"; "the sign-in page: where do team leads sign in, where do heads?"; "an app per division: Hospital, RX, every channel, a press opens all of its data"; the stock report made in Zoho today: "ours should have this and more, downloaded in one click". Done: **HOSP** as a channel box under Vanessa over the five hospital teams, in the tracker's order (scripts/align-org-to-sheet.ts; applied on the local data, and on live on Aryan's word the same night); the **sales organisation** reads in the tracker's levels (Head → Channel → Manager → Sales person; boxes without a lead fold into their manager; CLIDP shows Subir, MT Mhalou; only seats with a target or a sale); **Channels** in the CEO's Company folder; the **sign-in page** has MedReps, Team leads and Heads as their own doors; **Divisions** (CEO): each head's channels as tiles with manager, people, sold of target, a press opens the channel's page; the **stock report** (Inventory): every batch with the Zoho report's columns and more, downloadable as Excel in one click.
- 19 Nov (143), Aryan, with the order form's Division list: "I thought we had 7 or 8 channels; how did so many Divisions come? why did you make so many?"; "in Heads put the heads, in Team leads the team leads, by name: one password, then all the heads come, press one and their page opens with their team's data"; "wasn't the data under each head already built?" (yes: each head's and lead's own login shows their people, the Admin tree decides; only the door was new). Done: the **Divisions are the tracker's eight channels** everywhere (order form as one row, Management, Admin's Channels, who approves what); older orders, channels and approvers moved to their channel (migration 0124); each seat's own Division read from its box (Honey's MD Telesales people now MD Telesales, not TeleSales). The **Heads** and **Team leads** doors: the company's password once, then the names (team leads under their head, in the chart's order); a press signs that person in with their own login, so they see what their own sign-in shows; someone with a password of their own isn't listed and uses My own login; five wrong passwords close the door for 15 minutes. Their portal pages show their seats and counts (titles only before sign-in). Checked: 458 API tests, A-to-Z 43/43 on the real data's copy, data checks 18/18.
- 19 Nov (144), Aryan: "Team leads: Under Vanessa, under Javed, under Subir; there was no Under Mhalou"; "when the head signs in they see it right there, big: hover on RX and its details show, press it and Honey shows, her team, what it does and where; Subir: B2B and Domino's team, BID (which hospitals they bid at, the next target), CLIDP (which pharmacies we went to, who agreed); Vanessa: HOSP and its five team leads; Mhalou: MT and her two"; "B2B is CRR and NBD: put one or two in CRR, the rest in NBD, we decide later"; "no icons (the B2B chip, JD before Domino), for everyone"; "only numbers show: the CLIDP page with the pharmacies, who approved us and the rate; the bid report: where they bid, what the others quoted, ours approved or not, why, how low it went"; "do it with full research and a fitting left menu for each". Done: the **Team leads door** lists the tracker's managers under their head, a head who leads sellers with a target first under their own name (Under Malou: Malou, Modern Trade; Subir for CLIDP and BID). The **heads' and team leads' Home**: each channel a big tile in the tracker's order (sold against target on pace, manager, people, orders, owed), hover for the details, a press opens its managers (a press narrows to one team), each person's month and the channel's own work for that box; under it the **team's customers** (where it sells, due, late, stopped against each account's own gap, owed, the last call); "Whole tree" shows every level. The channel cards (B2B, CLIDP, Rx field, district, B2C, tenders) narrow to the box picked. Heads are named "Head". **B2B sides**: Claire's B2B seat into CRR ("CRR – Mindanao"), the four new seats into NBD (scripts/align-org-to-sheet.ts; local; live on Aryan's word). No chips or initials on these screens. The research is in docs/CHANNEL-WORK.md. Next: the CLIDP page (approached → agreed → listed, the rate, the certificate), the bid report (every bidder's price, the reason, the lowest), then each team lead's and MedRep's screen and left menu, channel by channel.
- 19 Nov (145), Aryan: "the not-done list was the main thing; the hospital one too, RX Business too; the MedRep's screen: as he selects, the relevant things come; build it, researched, nothing wrong or missing." Done, channel by channel (docs/CHANNEL-WORK.md): **a press on a person** on a lead's Home opens what that person sees (read only, back to the lead; a lead only over their own people). **BID**: the bid report (/tenders/report): every bidder's price read at the opening (a total or per medicine), the lowest, our place and gap, won/lost/failed with the reason in fixed words, by agency, why we lost, securities still out (bid, performance, 1% retention), late deliveries with the 0.1% a day penalty, bids coming up; on the tender, the bids read and the securities; this month's losses counted right (migration 0126). **CLIDP**: the road with each pharmacy or distributor (approached → interested → agreed with the rate per medicine and the agreement → listing filed → listed → ordering, or declined with why), the price each really pays, listings, reorder state and money owed (migration 0127); the coach's volume on pace and the team card's owed now count Zoho's invoices too (they showed ₱39 and ₱0). **HOSP**: the hospitals board (/hospital-board): 2MG's accreditation at each hospital and its end, our medicines on its formulary (asked by a doctor, decided by the P&T committee), buying against its own gap, open orders, money owed, visits and calls (migration 0128). **RX**: prescriptions and letters (/rx/business): each person's day and month (prescriptions, doctors, first-time ones, value; this CRM's orders and Zoho's history), the doctors prescribing most, guarantee letters by agency from received to paid. Each on the seller's Home, the lead's and head's channel panel, and the menus. Checked: 465 API tests, A-to-Z 43/43, data checks 18/18. Next: MD Telesales, TeleSales, B2B, MT; each Division's own fields on the order form; each seat's left menu.

- 19 Nov (146), the rest of 145's list. Done: **TeleSales and MD Telesales** (Reynan's and Honey's panels): each seller's calls today and this month, those that reached someone and ended in an order, callbacks due (folded into one note until anyone logs calls), orders this month from this CRM and Zoho, new customers against repeat ones. **B2B**: each NBD and CRR seat's real accounts from the invoices (this CRM's and Zoho's), vacant seats with customers too (Pillow's still has 41 buying): buying in 90 days, opened (first order this month), activated (second order this month), one order only, no FDA licence on file; CRR against NBD sold; what the accounts owe by days past due (the part on vacant seats said); the pipeline's columns only once it is used. **MT**: the chains are Modern Trade's areas' customers and every customer its seats invoiced (Arlene's Mercury branches); each chain's money with MT (this month, 12 months, owed and how old), what it deducted from its payments by why (Finance records it with the payment since 18 Nov; the old note said it wasn't in the CRM) and sent back; Malou's "Chains" opens them (it opened her own area's two). **A lead's or head's four figures** (sold, today, orders placed, stopped) are now their boxes' as the target sheet counts (vacant seats and their own included), so they add up to the channels under them (Malou ₱0 against ₱9,100; Vanessa ₱5.29M against ₱5.80M; Jessa's and Subir's targets ₱0.5M short before). **The order form** shows, once the customer is picked, what its channel keeps on it: no FDA licence on file, a hospital's accreditation and our medicines on its formulary, a chain's listings, a pharmacy's agreed CLIDP prices; for an agency or hospital with a tender won and no order yet, which award the order delivers (the tender keeps the order). Facts only, nothing stops an order. **Menus**: Reynan (TeleSales by phone, beside his Government Bidding Coachee seat): no field visits, Tenders, Bid report, Documents, and he may record tenders (anyone holding a bidding seat may); Honey (leads RX Business's field CHCs too): the Rx field team and its visits. The account cities read as one however typed. Checked: 470 API tests, web build, A-to-Z 43/43 and data checks 18/18 on a fresh copy of the real data. Local only; live on Aryan's word.
- 20 Nov (147), Aryan: "push live", then "run it on live". Live = 0bec0255 (migrations to 0128 ran on deploy). The **B2B sides** on live (scripts/align-org-to-sheet.ts --live --apply, after a dry run that showed only them): Claire's B2B seat into Client Retention & Reorder as "CRR – Mindanao"; the Dhon, Pillow, Charle and Mani Mishra seats into New Business Development as "NBD". The dry run after says nothing to change; live data checks 18/18.
- 20 Nov (148), Aryan, with the CEO's Divisions and the sales tree on live: "where is Mhalou's department; she is missing in many places"; "one place where I finalise who is under whom and who reports to whom, where I remove someone or put them under another, and the whole software uses it; make the tree with the zoom the main one"; "Jimmy shows under Subir but you say he approves: your own words contradict". Done: the **Company tree** (was Sales organisation, `/company/sales`; first in the CEO's and the Admin's menu) is the one place: press a box and its panel says the seat, whom it reports to, the team it leads or sits in and the screens its login gets, and the CEO and the Admin change it there (move or change the job, add someone under, fill or close a seat, no longer with us, see their screens; a team's name and place, a team under it) with Teams & people's own windows; saved, the tree writes each person's boss, role and channel as before (org/service.ts projectOrg), which every screen reads. **Every selling seat shows** (a MedRep's, the Online desk's, a lead's, a head's), an empty one as VACANT, with or without a target or a sale: Mhalou's Modern Trade and her two empty seats are on the tree, Divisions and the heads' Homes (they were hidden: no target, no sale on live). A seat with a team lead's or head's screens that leads no team says so on its panel (Jimmy's Government Bidding Admin, Saurav's second coach seat in Mindanao). The CEO's Reports "Channels" is named Sales by channel (Company → Channels is the Admin's page). Open: who approves a bid price (Jimmy by his seat's work today; Subir leads BID on the tree). Local only.
- 20 Nov (149), Aryan, with the November target sheet again: "forget the organisational chart: this sheet is the master of the company, who is under whom and what work they do"; "one Edit button on top of the tree, the panel shows the normal data otherwise"; "one place must decide who gets which module: I change a person's place, the module follows"; "the Jimmy question: the sheet answers it". Rules: **the target sheet is the master** (Head → Channel → Manager → Sales person); **the screens follow the place on the Company tree**: a team lead's or head's work goes only with the seat that leads its team, and a seat that leads a team is never a MedRep's (org/service.ts checkLeadWork, on adding a seat and when a seat's work or lead changes). **A bid price is approved by whoever leads a Government Bidding box on the tree** (the sheet's BID manager, Subir) and the Admin, no longer by a seat's work and channel; the bidding team keeps the company's papers. **Jimmy** is a sales person of BID as the sheet's row (scripts/align-org-to-sheet.ts, a new step; local; live on Aryan's word): a seller's screens, his tenders as before. The Company tree has **Edit positions** on top: off, a box's panel is its figures; on, the changes. Open: the sellers on the tree who are on no row of the sheet (Benjie, Arron, Jomari, Saurav, Fhaye, Eloisa/Yza, Reynan's Government Account seat, MD Telesales' Ailyn, Emmanuel, Khalygen, Mitzi); a B2B seller's NBD / CRR / CLIDP desk and a bidding coachee's still read the seat's title, to be read from the box next.
- 20 Nov (150), an outside review Aryan asked for (ChatGPT) found three bugs; each checked in the code, fixed and kept by a test (`src/checks/review-fixes.test.ts`, each fails without its fix): **money totals** over ₱21.47M stopped the company dashboard (sums of centavos cast to a 32-bit number): every total over many orders, invoices or payments is now read as a wide number (company and team KPIs, a customer's lifetime, Finance's aging buckets, today's collections). **Manila's date** for "who holds which seat today" everywhere (the session, a lead's team, look-as, tenders, attendance, the portal, the company overview): the database's own date (UTC) is Manila's yesterday from midnight to 8 AM. **Look as is strictly read only**: opening a desk's team no longer gives its waiting orders out in the looked-at person's name, and opening an Online case no longer marks it opened (it counts for reply time); a scan of every GET found no other write. Also true from the review, not changed (a proposal each, on Aryan's word): one 2.5 MB web bundle (600 KB compressed) loaded whole on the first visit; three files of 2,800 to 3,200 lines; no web tests and no CI; the books' reconciliation with Zoho waiting on its Account Transactions report. Found beside it: a single order, invoice or payment is stored as a 32-bit number, so one can't pass ₱21,474,836.47 (Zoho's biggest ever: ₱12.5M). Checked: 473 API tests, both apps type-check, A-to-Z 43/43 and data checks 18/18 on a fresh copy of the real data. Local only.
- 20 Nov (151), Aryan: "slow load is no problem; nothing you change may go wrong in reports or data, many things are interconnected." So no page-by-page loading. Checked instead: every report screen (179 with the 8 biggest customers' pages and statements) for 24 people, old code (d36b2a76) against new (f717157e) on two copies of the same real data: 739,323 numbers, every one the same; the only line that moved is the CEO's attendance glance counting Malou (two lead seats given the same day) under Modern Trade instead of Finance: the pick had no tie-breaker and could come out either way. Every "which seat" lookup now breaks a tie by the seat given first (the seat that decides their screens). 473 tests.
- 20 Nov (152), Aryan: Vercel Analytics, and "put dummy data on live too, in all of them; the real data when we properly go live". **Vercel Web Analytics** on the web app (`@vercel/analytics`, the SPA rewrite leaves `/_vercel/` alone); live. **Demo data on live for every channel**: `scripts/demo-live.ts` now also gives TeleSales (Aila, Sheena), B2B (Floremel, Faith), BID (Angel), CLIDP (Nicka), RX (Antonette, Kevin), MD Telesales (Ailyn, Mitzi: demo doctor names) and Modern Trade (Arlene's empty seat, placed by Malou) their orders through every desk; `scripts/demo-channels.ts` (new) adds each channel's own records: calls with callbacks due, four BID tenders with the other bids read (lost, won, opened, coming up), CLIDP's road with rates (approached, interested, agreed, declined, ordering), hospital accreditation and formulary, MT listings and a listing fee deducted from a payment, prescriptions. Tried first on a local copy made to look like live; on live: 70 demo orders, 53 demo customers, data checks 18/18. All of it is marked ("Demo · 20 Nov walkthrough" on the customers, "Demo · " on the tenders, "Demo" on calls) and must be closed (cancelled, dropped, archived; nothing deleted) before the real go-live; the closing script is still to write. RX NCR 1 has no area on live (skipped).
- 20 Nov (153), Aryan: "setup its Dockerfile to live into our bishnoi-one-server; api and web their own Dockerfile". `apps/api/Dockerfile`, `apps/web/Dockerfile` (+ `apps/web/docker/nginx.conf.template`), `docker-compose.yml`, `.dockerignore` (section 10.4). Not built here yet (no Docker on this computer); Render and Vercel unchanged.
- 20 Nov (154), Aryan: "production-ready .env of both, their ports, and the setup for the Coolify server". `apps/api/.env.production.example` (every setting the API reads, what it is, which are required), `apps/web/.env.production.example` (`API_UPSTREAM`), docs/DEPLOY-COOLIFY.md: Postgres, the API (port 4100, no domain, container name `crmnew-api`), the web app (port 80, the domain). nginx now finds the API through Docker's DNS each 30 s (starts while the API is down) and sends the upstream's own Host. Production refuses the embedded database, so the compose file gets its own Postgres. `SECRETS_KEY` must stay Render's if the live data moves. One API container only (channel reading isn't shared).
- 20 Nov (155), Aryan: "SEFMED's app is very good; make our own as a separate app for now, every screen working the same way, two sides (the MR's, the team lead's), one team lead who sees everything; keep it simple, tie it to the CRM later." **The MR App** (section 22, docs/FIELD-CHECKLIST.md): its own people, clients, days, visits with the five steps, orders booked, follow-ups, tour plan with revisions and deviations, expenses with SEFMED's heads, day report, the lead's team, approvals, call reports, attendance, map; migration 0129, `apps/api/src/mr`, `apps/web/src/mr`. Nothing else in the CRM changed. Checked: 12 new API tests (485 in all pass), the web build, and the whole day in the browser on a demo copy (start working, add visits, I'm here, Add order, close the call, day report with a missed reason, the lead's team and Mark seen). Questions 29–31.
- 20 Nov (156), Aryan, the same day: "build MR properly first, then integrate it into our existing MR pages as options of their own. MRs made orders in the hub and kept records on SEFMED: we join both. Same hierarchy: their team lead / manager approves, above that the head, above that the CEO." **SEFMED's work in the MedRep's pages** (section 22, docs/FIELD-CHECKLIST.md): the separate app's own people, clients and order booking are gone (migration 0129_mr_app replaced by 0129_field_work, never applied outside demo copies). Visits are the CRM's `visit` (+ *missed*), customers the CRM's (doctors = KOLs, hospitals, drugstores and distributors = KBLs) with a field profile beside them, *Add order* opens the CRM's Create New Order and the order joins the visit (`visit_order`, in the same step as the order), samples through the samples module, the tour plan is the CRM's `visit_plan`, expenses the CRM's field expense lines with SEFMED's heads. The company tree is the hierarchy: the person's team lead decides, the head may stand in, the CEO reads only; the lead's waiting items are on *To decide* too. Pages in the MedRep's *Visits* folder, the leads' *Team visits* folder and the CEO's and the Admin's *Field* app. The older visits report counts *missed* with skipped and spends the approved amount. Checked: 487 API tests, the web build, the A-to-Z walk on a fresh copy of the real data, and every field page in the browser as the MedRep, team lead, head, CEO and Admin on a demo copy (no errors; the CEO sees no decide buttons). Local, not pushed. Questions 29–30; 31 answered.
- 20 Nov (157), Aryan: "a MedRep comes, clicks here, the day starts; an order and he is in Create order; the Start up top must be the Start below; don't make two separate pages, Log a call just opens that one." **One way in, one Start** (section 22): *Log a call* opens My day; for a MedRep with My day in their menu the top bar's Start is Start working (field day + attendance in one) and End my day opens the day report while the field day runs; a call opened before the day started offers Start working in step 2. TeleSales, B2B, Bidding and the Online office keep the plain attendance Start. A bigger rework (everything on one Log a call page) was started from a side chat and dropped on Aryan's word: the pages stay as he liked them. Checked: web typecheck; in the browser on a demo copy as Joy (Rx CHC: Log a call → My day, top-bar Start → Start working → "In since" and the circle together, End my day → day report), Carlo (Hospital: a call before the day → Start working in step 2 → I'M HERE) and Ana (TeleSales: Start stays attendance only). Local, not pushed.
- 20 Nov (158), Aryan: "make KPIs of everything, each person's; the MR app's, the team lead's, the manager's; the KPI data on the CEO's Home; integrate, check, deploy live" (answers: every seller and lead, a lead their own card, the field on interim weights marked). **A KPI card for every seat** (section 23, question 32): new interim cards for B2B NBD and CRR, CLIDP, Modern Trade, Government Bidding (now also the Hospital Division's bidding coachee) and PAP; a lead's own card (team's cards 40, team sales vs target 30, day reports seen 15, joint field days 15) instead of only the team's average; **Field work** (calls a field day 30, coverage 25, frequency by class 20, tour plan kept 15, day reports sent 10) for every MedRep beside their channel's card, from the field's own records (Start working, visits, classes, the tour plan, day reports). Migration 0130 keeps a locked month per card; the 12-month average and the increment read the channel's card only; questions work on either card. Screens: My score shows both cards (interim marked), Scorecards lists each card's kind, its KPI points and the Field score; the CEO's Home has the month's **KPIs** card (sellers' average, below 60, each card kind's average, the field, the leads, best and lowest; Scorecards opens all); My day has a My KPIs tile. The playbook cards are unchanged. Checked: score tests (12), the whole API suite, both type-checks, the web build, and in the browser on a demo copy as the CEO, a MedRep and a team lead.
- 20 Nov (159), Aryan, with the hub's My Team screenshots and its formula: "what is a KPI? it comes out of some formula in the hub's code". **My KPIs, the hub's way** (section 23): My Own KPI and My Team KPI (sales without VAT line by line against target with the bar, with VAT and VAT, orders invoiced, new customers, orders raised, orders held, waiting for approval not counted, entered for others), Today · Yesterday · Pick a date · This month with the day's sales and invoices; on the MedRep's, lead's, online desk's, PAP desk's and CEO's (company) Home. `apps/api/src/kpis`, `apps/web/src/kpis/my-kpis.tsx`. Checked: 4 new tests (494 in all), the web build, the browser as a MedRep, a lead and the CEO; on a copy of the real data the company's November without VAT equals Sales performance's lines to the centavo (₱20,230,156.48), with VAT equals the CEO Home's sold (₱20,667,621.21) and the target the CEO Home's (₱57,269,136; 35.3%). The scorecards (158) stay beside it.
- **22 Nov 2026** Audit fixes (problems found reading the code, `docs/system/README.md`): a
  payment proof lifts only Finance's own hold, not one Management placed at that step; an order
  packed, unpacked and then changed no longer fails (migration 0131: an unpacked pick lets go of
  its line); pieces checked back onto the shelf by Dispatch and then not credited can't be returned
  a second time; a return goes back to the batch still picked; unpack and a restocked return tell
  orders waiting for stock; a website prescription or enquiry joins an Online desk case only (never
  a PAP case); the Online channel's MedRep can own a case; "seen" marks Online desk chats only;
  batch trace shows cost to the cost roles only; Finance's board no longer fails above ₱21.47M in a
  month; a sample acknowledgement must be a photo or a PDF. No business rule changed.
- **22 Nov 2026 (Aryan's rules)** Approve is blocked until every check is done: Documents read by
  hand always, and Medicines & price, Stock, Customer & licence whenever the system found something
  on them (the API refuses with "Check first: …"; what the system finds fine still ticks itself).
  Nothing skips Management: the Admin's own order waits for approval like every other. Over the
  credit limit stays a flag, never a block. A stock count needs no approval. An order stopped as an
  exception after it shipped can't be cancelled (the parcel is on the road: it comes back through
  Dispatch or as a return). The desk report's "Rejected" column is named "Cancelled", which is what
  it counts.
- **22 Nov 2026 (Books, Aryan's go)** A bill's line for a medicine with no account typed posts to
  Inventory Asset, not Cost of Goods Sold (migration 0132): the cost is counted once, when the
  pieces are delivered. Only bills made in the CRM change; Zoho's own bills keep Zoho's lines. Still
  open in the Books: past cost follows the batch's cost today; period locks don't cover the CRM's
  own invoices and payments.
- **22 Nov 2026 (Books, Aryan's go)** What stock cost is kept as it was on the day it moved
  (migration 0133: `stock_move.unit_cost`, set by the database on every move). When a batch's cost
  changes later (a landed-cost bill, more received at another cost), the difference on the pieces
  already gone is posted on the day of the change (`batch_cost_change`), so closed months stay as
  they were; the ledger and Gross Profit read the kept cost. No figure changed on the day of the
  migration. Transaction locking now covers the CRM's own money too: a payment or refund dated in a
  locked period is refused, and a payment of a locked period can't be taken off.
- **22 Nov 2026 (audit, second pass)** Checks are cleared when an order comes back to Management
  (resume, restore); Finance's undo takes off only that check's money and sends a credit or COD
  order back to its own step; the PAP head is told of each new PAP order; a customer's credit
  already used on a CRM invoice can't be put on a Zoho invoice again; a payment in a finished bank
  reconciliation can't be taken off or moved; the stock desk no longer reads customers' invoices and
  payments through the Books lists; an amount beyond what the database holds is refused plainly.
  Every finding and what became of it: `docs/system/README.md`.
- **22 Nov 2026 (Aryan: "a custom report on the CEO's page: anything about any person, the old
  history too")** Custom report, at `/custom-report` (the CEO's sidebar under Reports, and the
  Reports app): pick a person (those who left are in the list), any days, and tick the parts: orders
  placed, invoices, money received on their orders, visits, attendance, leave, the old system's
  invoices on the seats they held, and everything they did (the audit's list). Each part shows its
  totals and downloads as CSV; "Download all" gives one file. CEO and Admin only
  (`/api/reports/person`, `reports/person.ts`). Interim choices of mine: sales are the invoices of
  orders where they are the MedRep, with VAT; a part shows the newest 500 rows.
- **22 Nov 2026 (the order line run by hand on a demo copy)** One order from the MedRep to delivered
  and paid; holds by Management, Finance and Dispatch; send-back and fix; unpack; a shipped parcel's
  exception; cancel after approval; two returns (restocked, damaged on a paid bill) and the refund;
  the MedRep's day start, a doctor visit and an order from it; what the team lead and the head see.
  All behaved as the plan says. Two figures were wrong after a return and are put right: My KPIs and
  Sales performance now leave out pieces that came back and were credited (they showed sales
  without VAT above sales with VAT, and above By person, the CEO's Home and Finance's board); the
  Invoices page's balance no longer counts a refunded overpayment as owed to the customer. Known
  and left: the demo seed's two shipped orders have no picks (Data checks names them; demo only).
- **22 Nov 2026 (second hand run on the demo copy)** A patient's prepaid order (prescription rule,
  Finance's hold for proof, the proof bringing it back, confirm, undo, a failed delivery), cash on
  delivery, an Online desk case to a delivered order, a PAP case, one order from CLIDP, B2B, Rx,
  MD Telesales, Bidding, Modern Trade and Mindanao, leave and overtime, who sees payroll, and stock
  received, transferred and counted: all as the plan says. One gap put right: an order priced as
  another kind of buyer because Inventory has no price for the customer's own kind (a drugstore
  given the hospital price) is now a price finding for Management ("No drugstore price set"); a
  government buyer at the bidding price is not. Left for Aryan: Finance can confirm a prepaid
  order with less than its total (it goes to Dispatch with the rest "still to pay").
- **22 Nov 2026 (Aryan: "this sheet is the hierarchy; leave the organisational chart; build by
  the seat, not by the name; no confusion left")** Checked the Company tree against the November
  target sheet with a new read-only script, `scripts/sheet-check.ts` (the tree as Head → Channel →
  Manager → Sales person, each seat with its holder and its row; rows with no seat; selling seats
  on no row). The local data was 17 steps behind the sheet (the HOSP box over the five hospital
  teams, B2B's sellers in CRR or NBD, Jimmy as a seller of BID): applied with
  `scripts/align-org-to-sheet.ts` after a backup (`.data/pg.before-sheet-hierarchy-2026-11-22`).
  The one row with no seat, **RX | YZA** (E. Rodriguez, ₱823,030), is now the Rx seat of NCR 2
  (held by Eloisa Villanda; the holder is changed on the Company tree if Yza is someone else), so
  all 57 rows have a seat and the targets add to the sheet's ₱57,642,166. `scripts/a-to-z.ts`
  approves as the screen does since today (each check, then the order): 43 of 43 and data checks
  18 of 18 on a copy of the real data. Local only; live on Aryan's word. Open, for Aryan: the
  sellers on the tree who are on no row (Fhaye, Reynan's Government Account seat, Saurav, Jomari,
  Mitzi, Emmanuel, Ailyn, Khalygen, Benjie, Arron) keep their seats under their manager with no
  target; six seats the sheet names are vacant here (Dhon, Pillow, Charle, Mani Mishra, Arlene,
  Jasper); the sheet's Zamboanga row says VACANT while Maycarl Degamo holds the seat.
- **22 Nov 2026 (Aryan: "the business's name big, its head or manager smaller; the same thing is
  repeated in many places, it must be in one")** On the **Company tree** each box is named by what
  it is: the company, a business (Hospital Division), a channel (RX Business) or a team (NCR 1)
  big, with who heads or manages it small under it (`face()` in sales-tree.tsx: only how it is
  written; the tree's data, and the heads' Homes that share it, are as they were). **Divisions**
  names each business first the same way. The CEO's Company folder no longer lists the Admin
  panel's Channels or the second Company chart (the tree has "Org chart" and "Every team"; both
  pages stay at their addresses, Channels in the Admin panel); the Reports app's "By channel"
  opens the same page as the CEO's "Sales by channel". Found and left for Aryan's word, because
  it changes figures: the CEO's Home, Sales by channel and the Admin's Channels still count by the
  first eight channels (HOSP, RX, B2B, BID, PAP, TS, MT, ONLINE: CLIDP inside B2B, both telesales
  as one), not by the sheet's (RX Business, MD Telesales, B2B, BID, CLIDP, TeleSales, HOSP, MT),
  which the tree, Divisions and the Target sheet use.
- **22 Nov 2026 (Aryan: "move them": one list of channels, the sheet's)** The CEO's Home ("Sales
  this month") and the **Sales by channel** report now count by the target sheet's channels: the
  box straight under a business on the Company tree (HOSP, TeleSales, RX Business, MD Telesales,
  CLIDP, B2B Telesales, Government Bidding, Modern Trade's own), each with its manager and its
  business (`sheetChannelSales` and `SHEET_PLACE` in sales/service.ts; the report in
  books/insights.ts with Business, Head, Channel, Manager, people, vacant seats, customers, sales
  and what is owed). They counted by the first eight channels (CLIDP inside B2B, both telesales as
  one, PAP and ONLINE of their own). Sales by a seller tied to no seat are a last row, so the rows
  add up to the company's figure: checked on a copy of the real data against the invoices
  themselves (November ₱20,667,621.21, the year, what is owed and 619 invoices: the same to the
  centavo). Targets are the seats' (the sheet's, vacant seats too): each channel's equals the
  sheet's and the Home's headline is their sum, ₱57,642,166 (it read ₱52.8M: its people's targets,
  without the vacant seats'). The loader takes a target off a seat that is on no row of the sheet
  (Claire's ₱500,000 sat on her Mindanao coach seat as well as on her B2B seat and made HOSP's
  target too high). The first eight channels still decide each seat's screens and an order's
  channel; only these two lists changed. Local only.
- **22 Nov 2026 (Aryan: "align it, not one thing here and another there"; "did the CEO Home lose
  data?")** One target everywhere: the Company tree, Divisions and every lead's board now read each
  seat's own target (the sheet's; a vacant seat's too, and someone on two seats is counted once),
  so the tree's total is the CEO Home's, ₱57,642,166 (it read ₱53.3M). A month from before seats
  had targets still reads its holder's. The CEO Home's channel rows had lost "N people · N
  customers" when they moved to the sheet's channels; they show it again. Local only.
- **22 Nov 2026 (the first eight channels against the sheet, step 1: a list only)**
  `apps/api/scripts/box-channels.ts` (reads only) lists every box of the tree with the old channel
  code it carries beside the sheet's channel of its seats. On the local data: CLIDP carries B2B's
  code; the Hospital's TeleSales and the Rx side's MD Telesales both carry TS, and MD Telesales'
  two sheet seats (B2C Sales Coaching) carry ONLINE; URO is on no box and no person; five people
  with two seats carry the channel of one seat only (Claire, Honey, Malou, Reynan, Subir); no open
  order's channel differs from its seat's. Nothing changed.
- **22 Nov 2026 (the first eight channels against the sheet, step 2: the names people see)** An
  order and a seat already carry the sheet's channel as their Division (19 Nov, migration 0124), so
  the screens now print that word where they printed the first channel's code: a person's Home
  ("Channel"), the MedRep Home's chip and the new order's MedRep line (`shownChannel`, each seat's
  Division, the main seat's first); the order page, the order cards, the board's Channel filter
  (the sheet's eight and PAP; an old link's code still works) and its MedRep strip; a customer's
  page and the customer list's MedRep strip; HR's person page. CLIDP's people and orders say CLIDP
  (not B2B), the Online desk's MD Telesales, both telesales their own. PAP stays PAP (the sheet has
  no PAP row; its orders' Division says MD Telesales while its box is under the Hospital Division:
  asked Aryan). An order with no Division (four closed Rx demo orders) keeps its code. Which
  screens a seat gets is untouched. The five people with two seats carry their leading seat's
  channel, as `projectOrg` means them to; the other seat is reached by the team switch. Still on
  the first channels: Sales performance ("HOSP | name", the hub's format), the map, Targets, the
  Company KPIs' and the sales trend's grouping, the Admin's Channels page. Local only.
- **22 Nov 2026 (the first eight channels against the sheet, step 3: what the reports group by)**
  The CEO Home's second list ("Channels: sold against the month's target") reads the same sheet
  channels as "Sales this month" above it (it still listed the first eight). Sales trend groups the
  invoices by the seller's seat's box, as Sales by channel does; gross profit by channel and the
  Company KPIs' by-channel group the orders by their Division (PAP as PAP); the customer list
  report and the map name the sheet's channel of the seat that has the area. No total moved: on
  the local data the trend's six months equal the invoices (₱241,139,697.66), the Home's list adds
  to ₱20,667,621.21 against ₱57,642,166; on the demo copy gross profit by channel equals by
  medicine. Left as they are: Sales performance (the hub's own words, TELESALES and B2C, from
  `seat_report_channel`), Targets (no channel on the screen), the Admin's Channels page (step 4).
  Two words for three channels remain: sales reports name the tree's box (B2B Telesales, Government
  Bidding, Modern Trade), orders the sheet's Division (B2B, BID, MT): asked Aryan. Local only.
- **22 Nov 2026 (the first eight channels against the sheet, step 4: the Admin's Channels page)**
  A channel's page (Admin panel → Channels → a channel) shows its head, teams, team leads and
  MedReps and no longer changes them: no add, move, rename, close, fill or drag there; one line
  on top opens the Company tree, where places are changed (Edit positions). The head it names was
  already the tree's (`projectOrg` writes `channel.head_id` from the lead of the channel's top
  box, so the PAP approver follows the tree too). What only a channel has stays on the page: Add
  channel, Name & Division, take out of use, its areas; "Open in Teams & people" stays in its
  menu. Teams & people itself still changes seats (not touched). Web only; local only.
- **22 Nov 2026 (Aryan: "the sheet's names" for B2B, BID and MT)** One word for a channel
  everywhere, the target sheet's: the CEO Home's two lists, Sales by channel, Sales trend, Divisions
  and the Company tree now write B2B, BID and MT (they wrote the box's name: B2B Telesales,
  Government Bidding, Modern Trade), as the orders already did. The word is read from the latest
  sheet's rows on the box's seats (`sheetNameOfBox`; `sheetName` on the board's units); a box on no
  row (PAP, Government Account) keeps its own name, and the Modern Trade business keeps its name
  as a business. The boxes themselves are not renamed: `unit_division`, the seeds and the align
  scripts find them by name. No figure moved (₱20,667,621.21 of ₱57,642,166; trend
  ₱241,139,697.66). Local only.
- **22 Nov 2026 (Aryan: what PAP is)** PAP is a process, not a channel: a guarantee-letter case
  from any channel is the PAP person's (three quotations, the agency's letter from PCSO, DSWD, OVP
  or OP, then the medicine, then whether the whole payment came). Written into the rules above;
  question 11 answered. Nothing built on it yet. Where the CRM differs today: (1) an Online case
  whose road is changed to guarantee letter stays with the Online agent; (2) a MedRep's own
  guarantee-letter order (RX Business, MD Telesales, HOSP) goes straight to Management, the PAP
  person never sees it; (3) a PAP case's order is stamped channel PAP and Division MD Telesales,
  whatever channel the patient came from, and PAP shows as a channel on the CEO Home and Divisions;
  (4) only PCSO's quotation carries the two other vendors' totals; (5) the order form's agencies
  are DSWD, PCSO, Office of the President, Other (no OVP), the case's are DSWD, PCSO, OVP, OP.
  Told Aryan, waiting for his word before changing who works a case.
- **22 Nov 2026 (Aryan: "the sale counts where it came from; make an app for PAP, or a better
  plan")** PAP built as a process. (1) A guarantee-letter case goes to the PAP person wherever it
  starts: an Online case whose road becomes guarantee letter (on adding or on saving) moves to PAP
  (`lead.desk` pap, the PAP MedRep with the fewest open cases), and goes back to its agent if the
  road is changed away again; a seller's guarantee-letter patient is handed over from the order
  form ("Hand to PAP": patient, phone, agency, medicines; `POST /api/leads/hand-to-pap`, the order
  form no longer places a guarantee-letter order for a MedRep, a lead, a head or the Online desk).
  (2) The case keeps who it came from (`lead.origin_person_id`, migration 0134): that person reads
  it to the end ("My patients with PAP" at `/pap`, "With PAP" in the Online desk's menu) and can't
  work it. (3) The order the PAP person places from such a case is the origin's sale: their name
  as its MedRep, their channel, seat, Division and target (`creditTo`); the PAP person is who
  raised it; Management approves it like any order. A case the PAP person opened themselves stays
  as it was (channel PAP). (4) PAP is off the channel lists (CEO Home, Sales by channel) unless
  old sales sit on its box; its seat stays on the tree. (5) The PAP app for the CEO and the Admin
  (Apps → PAP): every guarantee-letter case with its step, agency and "From Ryan · HOSP".
  (6) Three quotations for every agency, not PCSO only. Hand-run on the demo copy: Ryan hands a
  patient over from the order form, sees it under My patients with PAP, Paula and the CEO see it
  with where it came from; in the tests the Online case's order comes out as Jane's, approved by
  Management. 500 API tests. Open: a case the PAP person opens themselves is still approved by the
  PAP channel's head, not Management (asked Aryan). Local only.
- **22 Nov 2026 (Aryan, thinking aloud on PAP; not decided, nothing built)** "Is there a PAP head?
  I don't know how many work in PAP. Management will get confused, PAP has so much in it: better a
  separate team handles it. The government's payment comes later: better the PAP person keeps
  that record." On the local data PAP is one person (Fhaye Norella, Patient Assistance Program
  Officer, reports to Vanessa Escalderon); its box has no lead, so the PAP channel has no head and
  a PAP order falls to Management (yet is left out of Management's shared queue). Proposed to him:
  a guarantee-letter order is checked by whoever leads PAP's box on the tree, else the head above
  it (Vanessa), not by Management; Finance still bills the agency; the PAP person records the
  agency's payment with its proof and Finance confirms it against the bank. Waiting for his yes.
- **22 Nov 2026 (Aryan decides PAP's check)** "Don't read the organisation chart, only the sheet.
  Vanessa doesn't check PAP's orders, she only sees its sales. PAP has no head for now: the PAP
  person gets the documents ready herself; when they are in and the guarantee letter has come, the
  order goes to Management, which reads the prescription, the guarantee letter and every relevant
  paper, the amount written on the letter against what the medicines cost; then to Finance."
  Done: a PAP order is no longer its channel head's to approve (`approverSql` is nobody); it waits
  for Management like every order and is in Management's shared queue; the screens say "Waiting
  for Management". Already so, checked: a case can't place its order until the papers are filed
  and the letter is verified, not expired and not less than the quotation; the order page shows
  the letter's number and amount against the order's total; the customer is emailed at each step
  of the order (confirmed, on the way, delivered, payment received) when an email is on file, a
  PAP case's too. Not built: the PAP person recording the agency's payment (Finance records it
  today); his earlier wish, not repeated here. Proposal of the Hospital head approving: dropped.
- **22 Nov 2026 (Aryan: "PAP puts the guarantee letter in and leaves it; then it only sees the
  rest. Finance fills the claim and the payment: how much the letter said, how much came. The
  agency pays later and often less: the patient pays the rest, or we let it go. Then PAP sees the
  order complete")** Built. (1) The claim is Finance's: `POST /api/finance/orders/:id/gl-claim`
  (the day it went and its reference, after the delivery; no pick-up photo needed first); the PAP
  person is refused and sees the step read-only ("Finance sends the claim"). (2) On a
  guarantee-letter order Finance says who paid each payment, the agency or the patient
  (`payment.payer`; it was always the agency, and never on a PAP case's order, whose `lead_id` is
  empty: the order's own type decides now), and may let the rest go: a deduction of kind
  `gl_waived` (migration 0135), recordable with nothing in cash. (3) The order's Paid step shows a
  guarantee letter's money in one box: on the letter, agency paid, patient paid, let go, still
  owed, with the claim's day and reference; the payment window says the letter's amount and asks
  who paid. (4) The case shows each payment with who paid it and reads Done when nothing is owed.
  Hand-run on the demo copy: Ryan's patient handed to PAP, quotation and three quotations, papers,
  the letter (one for less than the quotation is refused), order as Ryan's sale in HOSP, in
  Management's queue, approved, invoiced, delivered, claim by Finance (refused before delivery and
  to PAP), the agency ₱1,500 short, the patient ₱1,000, ₱500 let go: invoice paid, order
  completed, PAP's case Done. 500 API tests. Local only.
- **22 Nov 2026 (Aryan: "Finance alone")** Letting go the unpaid rest of a guarantee letter is
  Finance's own call: no one else's yes is asked. As built; nothing changed.
- **22 Nov 2026 (Aryan: "every page of every person is slow; the CEO Home shows its data late;
  don't remove anything for speed, the data must not change")** Speed only, each change checked by
  saving every screen's answer before and after for nine kinds of seat and comparing them byte for
  byte. What was slow and why: Zoho's 69,000 invoices find their seat through the salesperson's
  name, and "this seat's invoices" read all of them each time; "what is owed" read every document
  to find the few with a balance; one person's scorecard was worked out several times in one
  request. Done: (1) indexes only (migrations 0136, 0137, 0139): Zoho invoices and old orders by
  salesperson, documents with a balance, customers with a visit class; (2) Telesales team: the
  "new customer" test asks the sales view's two halves directly, 30 s → 0.2 s; (3) the customer
  list: each area's MedRep and each customer's enquiry owner worked out once, not per customer
  (proved the same for all 91,614 customers), its heaviest question 576 → 69 ms; (4) the team
  board: Zoho's unpaid invoices per seat asked directly (the same figures for all 56 seats),
  1.3 s → 0.05 s; (5) scorecards: a person's card is worked out once per reading request
  (`requestMemo`), the company's page 1,562 → 690 questions and 2.0 → 0.6 s, the team board
  392 → 334 and 1.6 → 0.5 s; (6) the CEO Home's "Customers owe us" card gets a summary
  (`/api/finance/owed/glance`, 16 KB) instead of every invoice (800 KB), from the same list; (7)
  Finance's board 300 → 96 ms, Customers owe 250 → 74 ms. One thing differs, on purpose: on
  Collections, a customer with two unpaid invoices of the same day showed either as "the oldest",
  as the database happened to read them; it is now always the lower number (no amount, total or
  order changed). New: **Admin panel → Slow screens** (migration 0138): the server notes every
  answer that takes it over 0.8 s, with its address, time, number of questions and seat, so what
  is slow online can be seen (online the database and server are smaller than here, and only local
  times could be measured). The CEO Home lost nothing (33 cards); its late cards were these calls.
  500 API tests, data checks 18/18. Not done yet: his ask to walk every seat's left menu and each
  page under it (MedRep to CEO); the scorecards still ask about six questions a person.
- **22 Nov 2026 (speed, the Books home)** Found by opening every link of the CEO's menu (all 125
  open, no call fails): Open Books took 23 to 37 seconds. Its bank and cash balances read the whole
  ledger again for each of the 44 money accounts; now the ledger is read once, added up by account
  and matched (the same answer, byte for byte): 37 s → 3.8 s. Banking and the chart of accounts
  are a second each (one pass over the ledger, as they must).
- **22 Nov 2026 (Aryan: "every seat's left menu, from MedRep to CEO: open each link and see")**
  First pass, by machine, on a copy of the local data: thirteen kinds of seat (CEO; Hospital, Rx,
  CLIDP and Telesales MedReps; Online desk; team lead; head; Management; Finance; Dispatch;
  Inventory; HR), every link of each one's menu opened (about 400 in all, the CEO's 125): every
  page opens, no call is refused or fails. Slow ones met on the way: the Books home (fixed above).
  One wording fixed: the Calls page said "My calls" to a lead, Management and the CEO on a day
  with no call; it says "Calls" to anyone who doesn't log calls themselves. Still to do by eye, one
  seat at a time: whether each menu holds what that seat's work needs and nothing else (noted for
  Aryan: Dispatch has both "On the road" and "Shipments", which open the same list; the Hospital
  MedRep has "My hospitals" and "Hospital list", both titled My hospitals; Management's menu has
  Calls and Sales performance; the Hospital head's has Government tenders and Bid report).
- **22 Nov 2026 (Aryan: "each seat's side menu: take out what is extra, group what can be
  grouped")** Each seat's menu read as the code builds it for a real person of that seat, and the
  loose links grouped; no link was taken off (each menu has the same number of links as before,
  all opened again). Sellers: the score, calls and sales figures sit together in "My numbers"
  (CLIDP's and the Online desk's were loose; made where there was none). CLIDP: Collections with
  its Accounts. Online desk: twelve links in a row are now the day's work, a Patients folder
  (Patients, Points), My numbers, and Medicines & stock under Look up. Team leads and heads: the
  loose team links (Targets, Scorecards, Calls, Sales performance) in one "Team numbers" folder;
  the Hospital head's two tender links in one folder. Management: Calls and Sales performance
  moved under Look up (its work is the orders). HR: Medicines & stock under Look up. Left for
  Aryan to say: a field MedRep has two plans in the menu, "Tour plan" (the month's calendar, sent
  to the team lead to approve) and "Visit plan" / "Route plan" (visits by each customer's class,
  also "send to my team lead"), and both "My day" and "Today's visits"; Dispatch has "On the road"
  and "Shipments"; the Hospital MedRep's "Hospital list" lists doctors and patients too. Each
  seat's Home was opened, not yet read card by card against its work.
- **22 Nov 2026 (Aryan: "merge what is one thing; no feature may go; then every seat's Home, card
  by card, against its work")** Merged or renamed: (1) the field MedRep's two plans are one plan
  (one `visit_plan` a month, sent to the team lead once) seen two ways, so the menu has one "Tour
  plan"; its calendar has a "By customer" link (the visits each class asks for, Make my plan) and
  that page a "Calendar" link, titled "My tour plan · by customer". (2) "My day" and "Today's
  visits" are two things (the day's start, stop and tiles; the list of visits): both stay.
  (3) Dispatch: "Shipments" is the register of every parcel with its receipt and address slip to
  print, not the desk's work list, so the page is titled "Shipments" (it said "On the road" like
  the desk's tab). (4) The Hospital MedRep's "Hospital list" is "All my customers" (doctors and
  patients are on it), page title too. Homes read so far (the four kinds of MedRep, the Online
  desk, the Hospital coach): one figure for one thing. A seller's Home said ₱192,272 under My KPIs
  and ₱0 under "Sales vs target", and a lead was told "three working days without an invoice" of
  people whose invoices are in Zoho: the scorecard, the pulse and the huddle counted only this
  CRM's invoices. Now the month's sales, the days with an invoice and the day's sales come from
  the invoices My KPIs counts (`kpis/invoices.ts`: this CRM's and Zoho's, by the seat's holder,
  without VAT against the target), counted once per reading request (and once when a month is
  locked); the tile is named "Sales pace vs target" (it is the month's pace, My KPIs the plain
  share). The company's scorecards went from all near zero to an average of 17 with a best of 77.
  The Online desk's Home starts with the greeting, then My KPIs (they were the other way round).
  Not changed, for Aryan to say: the boards, the tree and the CEO Home count sales with VAT
  against the target, My KPIs without; and the scorecard's days-to-collect and repeat-customer
  measures still count only this CRM's invoices. Homes not yet read card by card: the head's,
  Management's, Finance's, Dispatch's, Inventory's, HR's, the CEO's. 500 API tests. Local only.
- **23 Nov 2026 (Aryan: "Management: the side menu, every card, every step and its box, every
  button; take Exception out of Management")** Management walked on the demo copy by its own
  login. Removed: **Mark exception** (it was a second "Put on hold" under another name; `can.exception`
  is false for everyone, the button is gone; an order already marked is still taken off hold).
  Found and fixed: (1) a card with nothing flagged said "Everything checks out: approve it" and its
  Approve opened a window that could only refuse ("Check first: Documents"): the card now says
  "Nothing flagged: read the documents, then approve" and Approve opens the order on its Documents
  until they are read; (2) the customer check of a new customer said only "New customer": it shows
  who it is (name, phone, city, who added it and when) with a link to the customer. Read and found
  right: the four checks with their own Approve and Send back, the last approval approving the
  order with a minute to undo, the warehouse picked on the stock check, the documents listed for a
  patient (prescription, ID, senior/PWD ID, guarantee letter, medical certificate, other) with
  "Papers are right" after reading each, Send back / Reject / Put on hold / Cancel each asking a
  reason, Stopped orders, Returns to approve, Customers to check, Team figures. For Aryan to say:
  Reject and Put on hold both leave the order on hold. Next: Finance, Dispatch, Inventory.
- **23 Nov 2026 (Aryan: "every possibility: several medicines on one order, how the stock is
  decided, how the price list comes, a medicine not there, a price above or below")** Hand-run on
  the demo copy as a Hospital MedRep, then Management, Finance and Dispatch. Right as it is: a
  price below or above the list without a reason is refused; the same medicine on two paid lines is
  refused (a second line only as free goods); a buyer with no price of its kind for a medicine is
  refused ("pick another price"); one order of six medicines shows Management every thing at once
  (the MedRep's note, each short medicine with ordered against free, below list, above list, free
  goods, over the credit limit), and each warehouse's own count per medicine. Found and fixed:
  (1) a hospital charged from the patient list (dearer than its own) had nothing flagged, the
  price being "at list" of the list picked: Management now sees "Patient price to a hospital" with
  both prices and the difference; (2) Dispatch's refusal to pack said "only 0 in Main warehouse" of
  a medicine with 160 there (it had counted the line's own picks away): it says 160. For Aryan to
  say (no rule yet): an order with a medicine that is not there (or not enough of it) can be
  approved and is then invoiced whole, and stops at Dispatch, which can't pack it; nothing ships
  in part. And the server takes an order with short stock without the MedRep's "why are you
  proceeding" (only the screen asks). 500 API tests. Local only.
- **23 Nov 2026 (Aryan: "not in stock: it stops right there, on hold; Reject and Hold do the same,
  keep one; what does the same work, take out; check where a held or sent-back order shows for the
  MedRep and where it comes back, and that it is marked")** (1) **What isn't in stock isn't
  approved.** Approve, and the stock check's own Approve, are refused while a medicine on the order
  is short ("Not in stock: … needs 5, 0 free"), and also when the warehouse picked hasn't enough
  though another has ("pick another warehouse, or move stock there"); the stock check shows "Wait
  for stock" in place of Approve, which holds the order until the stock is in (Management and the
  MedRep are told then, as built before). Before, such an order was approved, invoiced whole and
  stopped at the packing table. (2) **Reject is gone** (`can.reject` false, button off the order
  page; on the cards it is "Hold"): it left the order on hold exactly as Put on hold does. The
  demo seed holds where it rejected. (3) Walked by hand, MedRep to Management and back. The MedRep's
  side was right: My orders has a badge, a "Sent back to me" tab, the reason on the card with "Fix
  and send again", and an "On hold" tab with the question. Management's side lacked the mark:
  an order sent again now says "Sent again: <the MedRep's answer>" on its card (the order page
  already said it), and an answer to a hold is kept on the order (`reply`) and shown on the held
  card ("Answered: …") and on the order page (it was only a line on the timeline). Tests: the
  approve helper stocks the shelf with exactly what an order is short of (`testing/approve.ts`,
  `shelfUp` / `shelfBack`). 500 API tests. Not re-run: `scripts/a-to-z.ts`. Local only.
- **23 Nov 2026 (Aryan: "Finance too: every option opened, every button pressed, every case;
  refund orders come there, and PAP's")** Finance walked by its own login on the demo copy: Home
  (Cards, Table, Board, every tab, I'll handle it, Hold with its screenshots, Take off hold), an
  order's four checks and Paid, Prepaid orders, Due payments, Refunds owed, Invoices and one
  invoice, Payments received, Customers owe, the statement, Returns, My confirmations, Team figures.
  Hand-run: a paid-first order (no tick, no slip, too much, part payment, undo, held and answered),
  credit and cash on delivery, money on an invoice (tax withheld, deducted, taken off), a paid
  order cancelled (refund in money, and kept as credit), that credit used on the next order, a
  return after delivery through Management, Dispatch and Finance, and a guarantee letter's order
  (the agency short, the patient's part, the rest let go) through the screen. **Put right:**
  (1) *Money lost on a return.* A bill paid partly from the customer's credit and then lowered by
  a return gave back only the money part; the part paid from credit vanished. It is the customer's
  credit again (`creditBack`, finance/credit.ts; test in returns.test.ts). (2) *Refunds owed badge*
  counted only cancelled orders; a return's refund showed no count. One count now for the menu and
  the board (`refundsOwedCountSql`). (3) *An invoice paid beyond its bill* had no "Give money back"
  on its own page and printed "Balance Due -1,300" with no line for the return: it has the button,
  a "Returned goods credited" line, "Given back" and "To give back". (4) *Customer's page:* Paid
  was the listed payments added up (a cancelled order's money and a used credit counted twice, a
  refund never taken off) and Bought ignored returns; both now come from the bills (billed less
  returns; settled less given back), as the statement of account has them. (5) *Payments received:*
  "Collected" counted credit, deductions and tax withheld as money; it is money only, as Finance's
  Home counts it, the rest said beside it. (6) *A paid-first invoice waiting for Finance's check*
  read "Overdue by 1 day" the next morning: it reads "Payment to check". (7) *The customer's
  credit* was told only under Owed before and Paid: the Payment check now says it with "Use their
  credit". (8) *Sending a credit order on* from a card or the order page had no Undo (the API
  allowed it for 90 seconds): the same Undo bar as a confirmed payment; "Send on the N with nothing
  found" asks once before sending several. (9) *A database with no bank account in Books* (a new
  one) could record no payment: the form no longer stops there, and never asks for an account when
  no money moves (a shortfall let go). (10) Words: the invoice is made at Management's approval,
  so "make the invoice / To invoice / Invoice the N" are "send to Dispatch / Credit check / Send
  on the N"; Refunds owed says refunds, not cancelled orders; a letter's shortfall reads "let go by
  the company", not "deducted by the customer"; Due payments opens on the terms that have a late
  payment; a card names its channel once. **Asked of Aryan, not decided:** a refund by bank, GCash
  or check is saved without a reference number; a paid-first order confirmed with less than the
  bill still goes to Dispatch (the rest lands in Due payments).
- **23 Nov 2026 (Aryan: "yes, do Dispatch")** Dispatch walked by its own login on the demo copy:
  Home (To pack & ship, On the road, Delivered, the paid-by filters), the Pack, Ship, Delivered,
  Came back, Hold and Note-the-cash boxes, On hold, Returns to check, Shipments, Team figures and
  an order's two steps. Hand-run: picks (too few, too many, another medicine's batch, another
  order's line), unpack, a six-medicine order the shelf can't fill, courier with and without
  tracking, rider, pick-up at the warehouse, the address slip not ticked, delivery with no receipt
  photo, a failed delivery shipped again, cash on delivery (short, noted later, after Finance
  recorded it), Dispatch's hold answered by the MedRep, Management cancelling a packed order (its
  pieces back on the shelf) and returned goods checked. **Put right:** (1) *A delivery day before
  the parcel left* was taken ("delivered 1 Jan" on a November order made its invoice "overdue by
  296 days" and would stop the customer's next order): the day can't be earlier than the day it
  left the warehouse. (2) *Delivered showed the day before* on Home for anything marked between
  midnight and 8 in the morning (the UTC day of the moment it was marked): it shows the delivery
  day Dispatch said (`deliveredOn` on the card). The same cut was on the customer's page, the
  customer list, a seller's Home, My team, a case's head and a visit's changes: one `manilaDay`
  now. (3) *The Pack box was a dead end* when the shelf was short (only Close): "Hold it: not
  enough stock" holds it there, as Wait for stock when the whole company is short (told when it
  comes in), else as an ordinary hold naming what is missing in that warehouse. (4) *Returned
  goods were all-or-nothing per line* (ten crushed tablets wrote off the twenty good ones, or put
  the crushed back on the shelf): a line can be counted in parts, good, damaged and not received,
  each a line of its own afterwards (`receiveReturn`; test in returns.test.ts). (5) *On hold* for
  Dispatch opened the old board with To pack, To ship, On the road and Delivered a second time:
  it is only its holds. (6) Words: a parcel that can't be shipped for unpicked pieces says "Unpack
  it and pack it again"; "add the photo first" goes once a photo is picked.
- **23 Nov 2026 (Aryan: "the work left over from the last sessions, do that too, and Inventory")**
  **Inventory walked** by its own login on the demo copy: Overview, Medicines & prices and a
  medicine's page, Medicine requests, Stock by warehouse, Stock report, Adjustments, Transfers,
  Batch trace, Samples to reps and Purchases (vendors, orders, receives, bills, payments, credits,
  To do & buy again). Hand-run: stock put in (expired, a batch on file with another expiry, no
  batch number), moved between warehouses, counted up and down with and without a reason, and an
  order waiting for stock followed from the hold to "stock is in" (Dispatch and the MedRep told),
  off hold and packed. **Put right:** (1) *To reorder read "40 short"* for a medicine its orders
  needed 390 more of than the shelf had ("free" stops at zero): it counts what is left after every
  order, and a new panel, **Orders waiting on stock**, says per medicine how many orders need how
  many, what is on the shelf and what is coming. (2) *A medicine's page said "Free to sell 375"*
  with 310 of them promised to orders: On the shelf and Free to sell are two figures there now, as
  on the stock list (`promised`, `free` on the medicine's detail). (3) The Overview's "to be
  received" counted orders made on the first purchase pages that the Purchase orders list didn't
  show: the list links to them. (4) Samples says the month in words.
  **Left over, done:** Books' own pages pressed (a bank and a cash account made, the expense and
  journal forms, locking) and the new-bill form; "Send on the N" pressed (asks once, then sends);
  Dispatch's address slip and delivery receipt opened; `scripts/a-to-z.ts` run on a fresh copy of
  the real data after the short-stock rule: 43 of 43; **the server refuses a seller's direct
  guarantee-letter order** (403: hand the patient to PAP), as the form did. The head's, HR's and
  the CEO's Homes opened card by card: **the CEO's Collected counted credit, deductions and tax
  withheld as money** (Finance's Home did not): money only now, on both and on the Collected card.
  **Not done, and why:** the server asking a reason for a short-stock order (Management's stock
  check stops such an order anyway; the form still asks); the Admin's Teams & people still moves
  seats (it is the only place for the seats outside sales: asked of Aryan). **Asked of Aryan:**
  when stock is short for several orders, which is served first (today each order counts every
  other order's promise, so 20 pieces wait until all 210 are in)?
- **23 Nov 2026 (Aryan's answers to the four questions, then "check every page's side menu once
  more, then push")** (1) **Stock short for several orders: the first placed is served first.**
  An order is short only when the shelf, less what the orders ahead of it are promised (placed
  before it, or approved already), doesn't cover it (`aheadOf`, orders/stock-wait.ts; the order's
  own stock finding and the approval's check now count the same way). Before, the approval counted
  every other order's promise, so 20 pieces with six orders wanting 210 served nobody. The rest are
  held (Wait for stock) or sent back by Management, as before. (2) **A refund sent through a bank,
  GCash or a check needs its reference number**; cash by hand and money kept as credit don't.
  (3) **Paid first means paid whole:** a part payment is put on the invoice and the order stays
  with Finance ("Record this part"); only the whole amount sends it to Dispatch. It went to
  Dispatch with the rest left in Due payments. (4) **One place for who is under whom, the Company
  tree, non-sales seats too:** its "Every team" switch is "Non-sales seats too" and comes on with
  Edit positions; the Admin's Teams & people no longer drags seats or teams and points there.
  **Checked again:** every menu link of the 13 seats opened on a copy of the real data (412
  links): no call failed. 503 tests pass.
- **23 Nov 2026 (Aryan: "did you look at Inventory? it is joined to everything; make it live")**
  The part of Inventory left unrun was run by hand on the demo copy: a MedRep's order short of a
  medicine (held, Wait for stock) → a purchase order (the medicine's "coming" and its day follow)
  → refused receives (no batch number, expired, more than ordered, by a MedRep) → half received
  (the order still short, nobody told) → the rest received (Management and the MedRep told) →
  the goods' bill, billed twice refused, Finance pays part (Inventory can't, more than the bill
  refused), the vendor's balance → off hold, approved, packed first-expiry-first across the old
  batch and the new one → delivered → the batch's trace names the customer, and its cost is in
  the gross profit. Samples: a MedRep asks, the lead approves, Inventory issues (off the shelf by
  batch), the MedRep receives; on the samples page, the stock report and the trace. **Put right:**
  (1) *Buy again before it runs out* counted the whole shelf as free, so a medicine its orders had
  already taken (or wanted more of than there was) never came up to buy: free is the shelf less
  what placed orders are promised, with "orders need N more" when they need beyond it.
  (2) *Batch trace* showed each move's time in the database's own clock: Manila time now.
- **23 Nov 2026 (Aryan: "see that two or three hierarchies aren't being made; by the sheet; the
  seat is fixed, the person changes; check the Admin, the CEO and the Company tree, on a real
  case")** Checked on a copy of the real data (35 boxes, 131 seats, 8 vacant, 118 people): nobody
  without a seat, no seat with two holders, no box with two leads; each person's own record (role,
  title, channel, area, boss) is exactly what the seat tree gives (`projectOrg`: 0 differences); the
  November sheet's 57 rows are each tied to a seat and the seats' targets add up to the sheet's
  ₱57,642,166. Five people hold two seats (Subir, Reynan, Malou, Honey, Claire), as the sheet has
  them. **Real case run on the copy:** a Hospital CHC leaves (his login stops, his seat shows
  vacant on his lead's board with its target and sales), another person is put in the seat: he gets
  the seat's title, area, lead, its 102 customers and its ₱600,000 target, his old seat is vacant,
  the first person's history is kept; data checks 18 of 18. **Put right:** (1) the Admin's menu
  listed a second chart, typed by hand from the paper chart on 17 Nov ("Company chart (as built)"):
  it is off the menu and says on itself that the Company tree is the one place. (2) The Company
  tree gave a box on no sheet row (Patient Assistance, Government Account) the head above as its
  "Manager": it now says "no head · not on the target sheet" (PAP is a process with no head).
  Noted for Aryan: one seat names its own boss (a District Sales Coach seat in Mindanao → the
  Business Mentor) and nine selling seats are on no sheet row. Zoho Books and Inventory could not
  be opened this turn (the Chrome extension was not connected; the app's own browser is not signed
  in to Zoho): the 18 Nov side-by-side in docs/BOOKS-PLAN.md stands.
- **23 Nov 2026 (Aryan: "build the reports; go through all of Zoho, how its workflow runs; the
  office opens Zoho's Sales to see a hospital's name, what it was given last, at what price, and
  whether anything is pending: one place for that here")** Zoho Books and Zoho Inventory were opened
  in his Chrome, read only. Every section Zoho uses is here; Estimates, Recurring invoices,
  Projects, Timesheets, Budgets, Composite items, Assemblies, Move orders and Putaways are empty in
  Zoho itself; its custom module "Sales Person Target Report" holds two test rows from 2023. Zoho
  Inventory has 13 users, 2 active (the orders reach it from the hub, reference GM-…). A customer's
  Transactions tab there (invoices with balance, payments, sales orders) is the record the office
  reads. **Built:** (1) *The customer's page is that one place*: beside Prices given (each
  medicine's last price and every earlier one) and Earlier orders it now lists the old system's
  **invoices** with what each still owes and its **payments** (`/api/customers/:id/prices`);
  checked against Zoho for ACE Medical Center Palawan: the same four invoices (₱372,000; ₱9,000;
  ₱12,540; ₱39,000) and three payments to the centavo. A customer with no order here yet shows
  that old record first, not two empty panels. (2) Report **Sales by Salesperson and Medicine**
  (Zoho's "Sales Person item Sale") and (3) **Sales by City** (Zoho's "City Sale"), both in
  Reports → Sales, on the same lines as Top Medicines; June 2026 on the real copy: ₱31,840,850.67
  (Zoho's own dashboard says ₱31,695,681.78 by invoice day; here an order counts on its order day).
  Most customers have no city written, as in Zoho, where the blank city is the largest row too.
  (4) The stock report says who each batch was **bought from** (on screen and in the Excel file):
  362 of 521 batch rows on the real copy. (5) A medicine's page lists the **orders holding** its
  promised pieces (Zoho's Committed Stock Details), for the desks that see every order.
- 23 Nov, Aryan: "the MedRep's Log a call → Start working isn't made well; it should go in order in one place: the day starts, then where are you visiting, what did you do; the location comes ready-made and typed, put the Philippines' places; in Today's calls → Add visit I don't know what to do; the Tour plan isn't understandable." **My day asks in order** (section 22). The pages stay (My day, the visit, the tour plan); what changed is how they ask. *Start working* asks the work place in plain words, then the town from the country's own list (1,634 cities and municipalities with their province, read from the PSGC through psgc.gitlab.io; "Makati", "Makati City" and "City of Makati" are one town when customers are matched to it), then who works along; nothing is pre-picked unless the tour plan said it. Once started, My day shows the three steps (Started · Visits n/m · Report) and one card: *Where are you going now?* with today's visits of every kind, *Someone not on this list* (added and opened straight away), the call being worked (*You are here since… Say what happened and close the call*), *Done today*, and *Stop working*. Closing a call returns to My day. The circle, once started, opens three choices (working somewhere else now, take a break, stop for today). *Add a visit* asks When (Today, Tomorrow, another day), Whom (it opens on the kind the rep has most of) and Why with one-tap reasons, only when the rule asks. The tour plan's day opens one sheet (where, whom, Add visits) instead of seven choices, with three lines over the calendar and "n of m working days filled"; the button reads *Send the month to my team lead*. No rule changed: the same starts, visits, reasons and approvals in the API (the home also returns today's visits). Checked: field tests (28), the whole API suite, both type-checks, and by hand on a demo copy as a Hospital MedRep on a phone-sized screen (start → pick a hospital → I'm here → close → next → tour plan day). Local, not pushed.
- 23 Nov, Aryan: "don't talk in the air: run it for real, be the MedRep, start, see how the order is made, how it goes to Management, then Finance; from the bottom to the top; after signing in I couldn't tell where to click or where the day starts." **Walked by hand on a demo copy, on a phone-sized screen for the MedRep and a desk screen for the desks**: Ryan (Hospital MedRep) signs in → My day → Start working (base town, Pasay) → picks Las Piñas Doctors Hospital → call objective → I'm here → Add order (No PO, Imatinib 400 mg × 30, ₱3,900) → the order comes back onto the visit as 2MG-500020 → closes the call → My day asks the next one; Sarla (Management) approves its two checks → invoice 2MG-SI-000008; Fiona (Finance) Check & send to Dispatch; Marco (Dispatch) Pack → Ship (LBC, tracking) → Delivered with the signed receipt; Ryan's order page shows every step and who did it. The road works end to end. **What the walk found and what changed:** (1) the seller's Home said nothing about the day, and signing in marks attendance by itself, so the top bar already read "In since" before any work: a field rep's Home now opens with a **My day** card (the three steps and the one next thing: Start working, Pick whom to visit, You are at…, Stop working), and the top bar's button stays **Start** (the same Start working) until the field day is started, then shows the field day's own start time; (2) Management's order page stayed on the check just approved: it now opens the next check still waiting; (3) Management's "Customer & licence" read "Licence on file" for a customer with none: it says "No licence on file" (wording only, no new stop); (4) an order placed at a visit now answers "What came of it?" (Business generated, Business) by itself, the MedRep can change it. Seen and left for Aryan: the customer remark is needed on every order and each one is flagged "MedRep's note" for Management, so no new order is ever "nothing flagged" (question for him); the other sellers (TeleSales, Bidding, NBD, CRR, CLIDP) have no field day, their Start stays attendance by sign-in; their own screens were opened but not worked through an order in this walk. Checked: both type-checks, the web build, and the walk above re-run on a fresh login (Mia) for the Home card and the Start. Local, not pushed.
- 23 Nov, Aryan: "run the rest too, and as one whole: he starts the day, goes to a hospital, records the visit with every detail from the SEFMED screenshots, and makes the order right there, not by going back; start from the MedRep, Log a call, how the day starts." **The other sellers walked by hand on the demo copy (phone-sized screen), each as one road.** *Rx (Joy):* Home's My day card → Log a call → Start working → Dr. Paolo Lim → what is the call for → I'm here → Met → drugs promoted, samples and gifts, the doctor's prescribing list, competitors, feedback all on the call → **Add order on the call** → Create New Order with the doctor and the visit (Letrozole × 30, paid first, the transfer slip and the prescription attached) → back on the call as 2MG-500021 → close → My day; Management's three checks one after another → invoice; Finance **Confirm payment** (the slip shown, the bank reference) → Dispatch shows it *Prepaid · Paid ✓*. *CRR (Fritz):* Home's accounts to call → Order on Rose Pharmacy → placed paid-first with no slip ("payment to follow") → Management → Finance holds it as *No payment proof* (Confirm payment or Hold, no way to Dispatch unpaid). *PAP (Paula):* Start working, New PAP case opened (its own steps: quotation, agency, letter, papers, order, claim); not taken to the order in this walk. *TeleSales, Bidding, NBD, CLIDP:* Home and its own list opened (customers to call, tenders, prospects, the listing road), the order form's Division checked; the demo has no TeleSales customer to call, so no call-to-order there. **What the walks found and what changed:** (1) an order opened from a visit to a doctor now names that doctor in *Doctor (if any)*, so a patient picked as the buyer keeps the referral; (2) an Rx seller whose box has no Division written got no Division on the form: the doctors' channel (RX) reads as RX Business (`CHANNEL_DIVISION`); (3) the PAP MedRep's Home had no My day card: it has it; (4) Start working offers the rep's own area towns first (the company tree's), then their customers'; (5) the order form said "no order yet" for a customer whose orders are the old Zoho invoices, and "Not in your area" on an account given to the seller by name (B2B's NBD/CRR, a PAP case): the last order counts the old invoices too, and the seller's own accounts read as theirs. Still open for Aryan: the "MedRep's note" flag on every order. Checked: the whole API suite (503), both type-checks, the web build. Local, not pushed.
- 23 Nov, Aryan: "the hub's code is local: run it and look; Create New Order → for myself; pick every Division and see what changes in the Sub-division, the Headquarter and what it asks below; its system is good, take it; and our order form must not be this big: he went to take an order, not to sit an exam." **The hub run again on localhost (mock Zoho) and its form walked Division by Division** (the table is in docs/HUB-WALKTHROUGH.md, "The order form by Division"): every rule was already in `divisionRule` except the hub's B2C, so **MD Telesales now fills Sub-division MD Telesales and Headquarter B2C**. **The order form made short, the same questions:** *General* is one row of three small lists (Division with the seller's own marked, Sub-division, Headquarter) with the day and the MedRep on the part's header, where it was eight Division buttons, two boxed fields and three grey lines; *Customer details* is two columns on a phone too and lost its grey lines; *Documents* lists only the papers the order asks for (the proof of payment or why there is none, the prescription on a prescription order, their PO on a PO order), the others under "+ Another paper"; *Review* shows only what is still missing or what Management will question (the total is on the bar, the summary in the Confirm window). No field and no rule removed. On a phone the form went from about 3,000 px to 2,400 px tall; with the customer already picked a hospital order is five entries (order type, source, date needed, remarks, the medicine). Checked: order tests (59), both type-checks, and by hand on the demo copy as a Hospital MedRep on a phone-sized screen (2MG-500023 placed through the short form, every Division picked in turn on our form and read against the hub's). Local, not pushed.
- 23 Nov, Aryan: "improve the whole software like this; now go into Inventory: what can be better, what is extra, how the flow can be better, is the system in it or not." **Inventory walked by hand as its officer on the demo copy** (Home, the menu's 24 links, To do & buy again, the purchase orders of both kinds, a receive done through the screen, Stock by warehouse, Adjustments, Transfers, Receives, Medicine requests). The road works: PO-00002 received through its dialog (pieces, batch, expiry) put 6,000 on the shelf, closed the order and moved every count. **What the walk found and what changed:** (1) the Overview said "2 to be received, 24,000 pieces" and the Purchases board "0": the board counted only the purchase orders in Purchases, not the few still open on the first purchase pages; it now counts both (to receive, their worth, and *Coming* per medicine), and both tiles open where those orders are; (2) after the delivery the stock news still read "only 35 boxes left": an *Out of stock* or *Low stock* line now steps aside by itself once the shelf says otherwise (nothing erased, *Take down* stays for the rest); (3) *To do & buy again* is first in the menu's Purchases group, the day's work before the lists; (4) the empty Adjustments and Transfers lists say where to begin and have the button (a count or a move starts on the medicine in Stock by warehouse); (5) Receives (the receive papers) links the shelf's own list of every batch that came in, which also has what came without a paper. Seen, not changed: purchase orders still have two kinds (the first pages' and Purchases'), each received on its own page; folding the old ones into Purchases is a data move for Aryan to decide. Checked: the whole API suite (503), both type-checks, the web build, and the screens again after the changes. Local, not pushed.
- 23 Nov, Aryan: "look at the team lead's pages and the head's: how does what the MedReps do reach them, properly or not; the leads and heads differ, Subir has B2B, CLIDP and BID." **Walked on the demo copy after the day's own work** (three hospital MedReps and an Rx MedRep started, two visits closed, orders placed, a day report sent, a tour plan sent): Daniel (hospital team lead), Vanessa (hospital head), Sam (the mentor over B2B, CLIDP and BID), Jess (B2B coach), Jimmy (bidding admin), Rosa (Rx head). **What reaches them, as it happened:** the money does (My Team KPI, the team's sales today with each order, the channel boxes and each person's line, B2B's CRR and NBD tables, what accounts owe); the field does on *Team today* (who started where and when, visits closed, what was ordered, the activity list, *Waiting for you*). **What was missing and is added:** (1) a lead's or head's **Home said nothing of the field**: it now opens with **The field today** (how many started, visits closed, ordered at visits, what waits for them: day reports to see, calls to judge, tour plans, plan changes, expenses, each a press away; who is at a customer now; who has visits today and hasn't started), only for a seat whose menu has the team's field day, so a B2B, bidding or TeleSales lead doesn't get an empty one; (2) the activity list said only "closed the visit": it now says **what came of it** (Met / Not met, and what was ordered there). Seen, not changed: a head's *Team today* counts every seller under them, so a TeleSales seat reads as not at work (the new card names only those with visits today); a tour plan sent to the lead makes no message in their *Needs you*, it shows as a count. Checked: the whole API suite (503), both type-checks, the web build, and each Home again. Local, not pushed.
- 23 Nov, Aryan: "you keep saying 'not done this time': do it; check the wiring and the flow again; in the side menu one thing shows twice, on many pages; and one job should lead to the next by itself, not send me to another section." **The side menu of every seat read by machine** (the menu each of 24 demo logins really gets, from `spaceFor`): the doubles were a link named like its own folder (Tenders under Tenders, Patients under Patients, Team visits under Team visits) and, in the CEO's menu, pages listed in a group above and again inside an Apps folder (Custom report, Sales by channel) or in two apps' folders (Customers to call, Patients, Samples). Now a link carrying its folder's name reads "All tenders", "All patients" (`folder()`), and the CEO's Apps folders don't repeat a page already listed (`withoutRepeats`); the same read finds no double for any seat. A folder still opens on its first page, as before. **One job leads to the next:** Dispatch's *Packed* opens the same order's *Ship* dialog; Management's approved order shows *Next order to approve →*; a team lead who marks a day report seen goes back to *Team today* (where what else waits is listed), and after approving or sending back a tour plan to the team's plans. **Done by hand this time (it was left before):** the lead's *Mark seen* on a day report and *Approve* on a tour plan, both through the screen. **Still not walked by hand:** an order from TeleSales, Bidding, NBD and CLIDP, a PAP case through to its order, and Books' bill and payment pages. Checked: both type-checks, the web build, and each change pressed on the demo copy (Sarla, Marco, Daniel). Local, not pushed.
- 23 Nov, Aryan: "yes, run the left-over ones now." **The remaining sellers' orders placed by hand through the short form on the demo copy:** CLIDP (Annie → Bansan Pharma, 2MG-500024), NBD (Flor → Medcare Distributors, 2MG-500025), TeleSales (Ana → a new doctor added from the form, 2MG-500026); each landed on Management with its own Division. **Found and fixed:** (1) **a new customer could not be added from the order form**: the Add customer window sat inside the order's own form, so *Add doctor* sent the page away and nothing was saved; it now sits outside the form (added and picked in one go, checked by hand); (2) a tender marked Won or Contract had no way on to its order: its page now has **Place the delivery order**, opening the order form on the agency. Confirmed as right: TeleSales opening another seller's hospital is refused ("not one of yours"). **Not finished:** the Bidding order itself (the demo's government buyer has no price on any medicine and the demo tender has no bid lines, so no line can be added: needs Aryan's word on where a tender order's price comes from), and a PAP case taken through quotation, agency and letter to its order. Checked: both type-checks and the web build. Local, not pushed.
- 23 Nov, Aryan: a bidding order's price comes **from the tender's bid**. An agency's award (a tender Won or at Contract, with no order yet) now carries its bid lines to the order form; once the award is picked, **Take the bid's medicines and prices** fills the order with the bid's medicines, pieces and one-piece prices, each line marked "Bid price of TND-…" so Management sees why it differs from the list. Walked by hand on the demo copy: TND-DEMO-1 given two bid lines, its price approved by the bidding admin, the envelope completed, Submitted, Won, then *Place the delivery order* → the award picked → the bid taken → 2MG-500027 placed at ₱62,100 (Letrozole 600 × ₱41, Imatinib 300 × ₱125), waiting for Management. The rules held on the way: bid lines can't be set after the price is approved, and a tender can't be submitted with papers missing. Checked: customers, tenders and order tests, both type-checks, the web build. Local, not pushed. Still not walked: a PAP case through to its order.
- 23 Nov, Aryan: "what is left, do it." **A PAP case walked by hand to its order and through the desks** (demo copy, the PAP MedRep's login): the case opened from a call → quotation (Imatinib 400 mg × 30, ₱4,350) → DSWD application recorded → the guarantee letter (photo, number, amount, dates) saved and marked verified → prescription, valid ID and medical certificate attached → *Place the order* (refused, rightly, until the ID and the certificate were in) → 2MG-500028 → Management's checks → Finance *Check & send to Dispatch* (on credit, 60 days, the agency billed) → Dispatch. Each step opened the next by itself. **Found:** the case was for one patient and its phone number was already another patient's in the CRM, so the case and the order went under that other name without a word (the match is by phone, the same name first, else whoever has the number). **Changed, wording only:** the case now says so in its activity when the number is another name's ("under that name, not …; if it is another person, tell Management"). **Question for Aryan (a rule, not decided here):** when a new patient shares a phone number with an existing patient (a family, a caregiver's phone), should the new patient become a customer of their own, or should the order be stopped until someone confirms who it is? Checked: Online and PAP tests (49), the API type-check. Local, not pushed.
- 23 Nov, Aryan: "yes, run it" (Books' purchase papers). **The purchase road in Purchases walked by hand on the demo copy:** the Inventory officer made PO-00001 to a vendor billed in USD (the form turned to USD and asked the rate; the line showed what is free, the low level and what is already coming) → its own page is the whole road (Ordered → Received → Billed → Paid): *Receive what came* (batch, expiry) put 2,400 on the shelf and opened *Enter the vendor's bill* → the bill saved (NAT-INV-7781) → it showed in Finance's *Supplier bills to pay* → Finance recorded the payment → the bill is paid and the order's road complete. Each step opened the next by itself. **Found and fixed (money):** a payment to a vendor billed in another currency was kept at a rate of 1 and its form read "Amount paid (₱)": a USD 2,520 payment would have counted as ₱2,520, not ₱147,168. It now keeps the rate of the bill it pays (else the vendor's latest) and the form says the vendor's currency. Payments made here to a foreign-currency vendor before today would carry the rate 1: none on the demo copy; the real data has to be looked at once before go-live. Checked: Books and purchases tests, both type-checks, the web build, and the payment made by hand (USD 2,520 at ₱58.4). Local, not pushed.
- 21 Nov (155), Aryan: "redesign the department sign-in with Impeccable, just the form hierarchy, by the UX laws" (Jakob, Hick, Fitts, Miller, Proximity, Doherty). The sign-in box on every department page (`account/login.tsx`): left-aligned, "Sign in" with one line under it, visible labels above the fields (Login ID with "e.g. hos1", Password or Company password), no icons inside the fields, the method switch (Shared desk / Select name / Personal login) before the fields it changes, each error under its own field, a Caps Lock notice, one full-width "Sign in" (or "Continue" on the heads' and leads' doors) right under the last field, help below a line. Sign-in logic, the raised box and the rest of the page unchanged.
- 21 Nov (156), Aryan: "hierarchy and orientation are too clogged and tightly coupled" (the department page). `portal/department-page.tsx`: the department's header across the whole width (where you are), then two parts that don't touch: its information on the left (figures two by two with their labels whole, Key functions beside Team structure at the same height, Workflow), the sign-in alone on the right, kept in view while the left scrolls; on phones the sign-in comes right after the header. The header's floating card (it repeated the first figure) and its drawing are gone; more room between groups. Nothing else changed.
- 21 Nov (157), Aryan: "the login with those things beside it bombards people with setup; remove the login with password; make the token proper, the source of truth for access"; then picked: sign-in only, and refuse a login on a department it doesn't belong to. **The sign-in page** (`/login?dept=…`) is now only where you are (the department's mark, name and one line) and the sign-in; the figures, Key functions, Team structure and Workflow are gone from it (`portal/department-page.tsx`, `portal/departments.ts` removed; `/api/portal/departments` is no longer read). **The old "Log in with ID and password" page is removed** (`account/login-classic.tsx`, its links on the launcher and in About). **Department-scoped sessions:** `src/auth/workspaces.ts` is the one list of departments and the roles each takes (the web tiles read it as `@2mg/api/workspaces`); `/api/auth/login` takes `workspace`, and after the password is right refuses a login whose role doesn't belong there (403 `wrong_department`: "This login has no access to Finance. Sign in on the MedReps page."; a wrong password still says only wrong, so a page never tells a stranger whose login it is); the session keeps its department (migration 0140 `session.workspace`, `Me.workspace`); the desks' sign-in records its desk; a call without `workspace` (scripts, tests) opens the login's own department. What each call may do is still the role, checked by the API every time. Test: `src/auth/workspace.test.ts`.
- 21 Nov (160), Aryan: "the login form on the right, and on the other side the icon and the information it had". **The sign-in page** (`/login?dept=…`): the sign-in alone on the right; on the left the department's icon (large, as its tile), name and line, then its last 30 days (four figures), Key functions and How work moves as numbered steps, one calm column without cards (`portal/department-side.tsx`; `portal/departments.ts` back; `/api/portal/departments` read again). The team chart stays off the page. Phones: the department and the sign-in first, the rest below.
- 21 Nov (161), Aryan, with a split sign-in screen he liked: "we can do this". **The sign-in page** is now a split screen: on the left a panel the whole height, tinted in the department's colour, with the Bishnoi One mark, the department's icon large on a soft floor with squares around it as its picture, its name and line, the last 30 days as one row of four figures and its Key functions; on the right, on white, "Wrong department? All departments" at the top and the form with no card around it ("Sign in to Finance", the method switch, the fields, one Sign in). How work moves is off the page now. The box's lift-and-blur on typing is gone (nothing behind it to blur). Phones: the form first, the panel below. `account/login.tsx`, `portal/department-side.tsx`.
- 21 Nov (162), Aryan: "the auth is confusing" (three ways in: personal login, the desks' shared screen signing in as the lead, the doors' "press a name"; and one secret for everyone, the company's password). Picked my recommendation. **Each person's own PIN** (4 to 6 digits, not all the same or in a row; only a salted hash kept; migration 0141 `person.pin_hash`…): created on their first sign-in, asked after the password on a personal login and after a name is pressed at the Heads' and Team leads' doors (`/api/auth/login` takes `pin` / `newPin`; codes `pin_setup`, `pin_needed`, `wrong_pin`). Five wrong PINs lock the PIN for 15 minutes, never the login. The Admin (org chart, Teams) can **Clear their PIN**; they create a new one at their next sign-in (`POST /api/org/people/:id/pin`). **A desk's shared screen** (Management, Finance, Dispatch) opens with the company's password, lasts to 11 pm Manila and is never kept alive past it; it only reads: anything that changes something asks "Who is doing this?" (name and PIN, kept two idle minutes, "Acting as … Done" at the bottom) and is done in that person's name (`x-desk-person`, `x-desk-pin`; replaces giving an order's action to its person). Each person **starts themselves** with their own PIN; anyone at the desk may stop someone. Wrong passwords lock that desk's screen for 15 minutes, never the lead's own login; a desk with nobody on its lead seat says so. Marking updates read and chats seen need no PIN. On in the server (`PINS=off` turns it off); tests that don't sign in with a PIN leave it off. Test: `src/auth/pins.test.ts`.
- 21 Nov (163), Aryan: "list the automated checks before pushing to main… add pen tests, rate limiting, SQL injection checks… detect the files first to align which tests to run… do it on the branches, not only main". **CI on every branch** (`.github/workflows/ci.yml`, `docs/CI.md`): on each push to any branch, each pull request, nightly (everything) and by hand. **What changed** first (`scripts/ci/detect.ts`, 13 tests in `scripts/ci/detect.test.ts`): path rules and what the change adds switch on only the groups needed: web (types, build, bundle size), API (types; the related tests, or every test for shared code), database (every migration on a real Postgres 17, twice, demo company, data checks: `apps/api/scripts/ci-database.ts`), dependencies (lockfile, audit), Docker (both images, the stack, smoke test, image scan), security (Semgrep with our rules in `.semgrep/rules.yml`; only what the change adds blocks), scripts; always the secrets scan (gitleaks, `.gitleaks.toml`) and the migrations' rules (`scripts/ci/migrations.ts`). One **CI passed** check for main's protection. Next: the security test suite, API-wide rate limits, headers, ZAP and sqlmap, the scheduled pentest.
- 22 Nov (164), asked by the backend developer, **approved by Aryan and merged to main on 23 Nov (181)** (it reverses 17 Nov (70)'s one password for all and 19 Nov (125)'s one screen, one password, and replaces 21 Nov (162)'s PIN): **own login ID, own password, one token.** Removed: the company's password as a way in, the desks' shared sign-in, the Heads' and Team leads' doors, the PIN. Migration 0142 `person.password_pending`: whoever was there before has no way in until given a one-time password (`scripts/give-passwords.ts`, or Give a new password); a one-time password opens only choosing one's own, checked by the API. The desks keep their shared queue, each person starts and acts on their own login; Management, Finance and Dispatch are signed out after 15 idle minutes and at the working day's end. Guessing: each try is counted before it is checked, five then 15 minutes, a known browser counts apart (`auth/guard.ts`). A new password ends the other sessions. Request size limits and security headers on the API. `PEOPLE-2026.md` and `LOGINS-LIVE.md` updated on 23 Nov (173); the user book (`docs/user-book`) still describes the common password and the desks' shared screen.
- 22 Nov (165), asked by the backend developer: **the sign-in pages have paths**: `/login/<key>` (`/login/management`, `/login/finance`…) in place of `/login?dept=<key>`. Old links still open and are rewritten to the path; an unknown key goes to `/login`. Filters and tabs inside the app keep their `?` parameters, and signing in now returns to them too (`/orders?stage=delivered` used to come back as `/orders`).
- 22 Nov (166), asked by the backend developer: the Bishnoi One logo on a department's sign-in page is a link to all departments (`/login`), on computers and phones; on the portal itself it clears the search and goes back to the top.
- 22 Nov (167), asked by the backend developer: **a demo-user picker on the sign-in, for development only** (`account/dev-user-picker.tsx`): a small icon by "Sign in to …" lists the demo company's people and fills the form; Sign in still checks the password. It shows only under Vite's dev server on this computer with `VITE_DEV_LOGIN` (the demo password) in the git-ignored `apps/web/.env.development.local`; no build contains it.
- 22 Nov (168), asked by the backend developer: **the order page's hierarchy**. The top, still short (change log 111), reads: the order with its status, the customer, the amount; then what stops it (sent back, on hold, a PO or letter awaited, remarks; for whoever only follows it, what Management's check found and that it waits); then the facts in a line with More details, and the papers' buttons as the quiet answers. Division is said once, chips are kept for what is exceptional (Online, Senior / PWD, New customer), the "Order ID" label is gone. On phones the open step comes before the timeline and the money. Every action and role rule as before.
- 22 Nov (169), asked by the backend developer, on 168: **the order page's text levels and content positions**. Five sizes, one job each: 24 the order and its total, 18 the customer, 16 the open step's title, 14 what is read and pressed, 12 a label or note. The order, state and customer at the top left, the total at the top right; Sales order, Purchase order and Send to customer over the card at the right (under it on phones); the two run-on lines are now labelled facts (Payment terms, Deliver to, Invoice, Division, MedRep, Placed, and the rarer ones when there are); the checks in two columns, what is checked and what was found. The price-history strip keeps its own sizes: the order form shares it.
- 22 Nov (170), asked by the backend developer ("a manageable profile for each, and 2FA as in Bishnoi One"): **My profile** (`/profile`, `/profile/security`, from the account menu): picture (a 320 px square, its file's hidden data dropped; a replaced one archived), first, middle (optional), last name and suffix (optional), which make the shown name ("Juan S. Dela Cruz Jr."), birth date, contact and emergency contact on the employee record's own fields (HR sees the same); work details only read. A name is Latin letters, never an active colleague's, and HR and the Admin are told of a change. **Two-step sign-in**, optional (`auth/two-step.ts`, migration 0143): password, then the authenticator's code or one of ten recovery codes; the key sealed with `SECRETS_KEY` (the server needs it); five wrong codes wait 15 minutes, doubling; a given password doesn't turn it off; the Admin resets it with their own password, and code if theirs is on (from the server: `pnpm --filter @2mg/api two-step-off --only=<login> --apply`). HR records, payslips, payroll and leave papers stay private while looking as someone, except for the CEO and the Admin.
- 23 Nov (171), asked by the backend developer ("it looks like a dropdown but it redirects to another app"): **⌄ opens, ↗ leaves.** A sidebar folder only opens and closes its list (it used to jump to its first page). Finance's *Books* is one link with ↗ in place of a folder (its pages are Books' own menu). Every menu link that leaves the app open has ↗, worked out from the address (`app-switch.tsx`), in the CRM and in Books. Changing app, by a link or Back / Forward, shows "Opening Books…" until the first figures are in (at least 0.45 s, at most 8).
- 23 Nov (172), asked by the backend developer ("make the accounts by sign up; the Administration confirms who gets in; email them that they're accepted"), **merged to main by Aryan on 23 Nov (181)** (it reverses 15 Nov (18)'s "no invite or email system"): **Sign up** (`/signup`, from the sign-in pages): name in parts, email, mobile, department; no password, no account, no email, and the same answer whether the email is known or not (40 an hour, 500 waiting at most, over the whole form). **Admin panel > Sign-ups** (`/admin/sign-ups`, count on the menu, the Admin told once an hour): warns of a known email or a colleague's name; Review and accept needs the confirmation tick and a seat (it decides the role; never CEO or Admin), else Decline (kept). Accepting makes the account with no way in, and emails from the first connected mailbox ("accepted and can be used") a link (`/welcome#…`, once, three days) to set the password; when no email goes, the Admin is told and gets the link to pass on. Migration 0144. Add person and HR's New joiner stay. Teams & people's work list now offers Regulatory and Office staff too.
- 23 Nov, Aryan: "we keep one CRM, not two things; integrate the bidding system my friend built (github kenshiiir0/Hospital-Bidding-System); a button that opens it, by the hierarchy (Government Bidding under Subir)." **Read, not run** (it needs its own Supabase and PhilGEPS login): a Next.js + Supabase app with a robot browser that reads PhilGEPS and PS-PhilGEPS on a schedule, reads the tender papers (PDF, Word, Excel, scans by OCR) into lots and items, matches them to our molecules, screens them, tracks abstracts of bids and award notices. It finds and reads tenders; the CRM's Tenders does what comes after (price approval, envelope, award, order at the bid's prices, delivery, bill, payment). **First join:** the Tenders page has **Find tenders on PhilGEPS ↗** for every seat that has Tenders (the bidding coachees, their admin, the mentor above them, the CEO, the Admin), opening the finder in its own tab; its address is the web deployment's `VITE_TENDER_FINDER_URL` (not set yet: the button says so). **Not built yet:** a screened tender coming into the CRM's Tenders by itself (agency, title, ABC, deadline, PhilGEPS reference, the lines by molecule), and one sign-in for both. Checked: web type-check and build. Local, not pushed.
- 23 Nov (173), Aryan: "we keep one CRM, not two; when someone clicks it in our CRM it must open inside our CRM; the code is here, you only have to integrate it; make a plan first; build the real integration too." **The tender finder lives inside the CRM** (section 24; the friend's app read in full, not run). **Kept in the CRM** (migration 0145: `tender_found`, `tender_found_line`, `tender_found_event`, `tender_find_run`): each notice the robot finds on PhilGEPS and PS-PhilGEPS with its agency, budget, dates and item lines. **Pages** (`sellers/tender-finder.tsx`): *Tender finder* (`/tenders/finder`: New, Screened, Made tenders, Everything found; search, portal, our medicine; the robot's last run) and a notice's page (what it asks line by line with the budget for one piece, dates, contact, bid bulletins, history); in the menu of the six seats that record tenders and behind the Tenders page's button, which replaces **Find tenders on PhilGEPS ↗** (the `VITE_TENDER_FINDER_URL` setting is gone). **The join:** *Make it a tender* turns a notice into a CRM tender in one press: agency matched to a customer by name (one picked by hand is remembered for that agency), title, ABC, PhilGEPS reference, closing as the deadline, pre-bid and opening days, mode read from the notice, each line matched to our medicine by molecule then strength (no single fit: the person picks), our price starting from the price book's Bidding price; one notice, one tender; the tender's page shows what the notice asked. Then the tender's own road, with one guard added: a bid line still at ₱0 (the price book had no Bidding price) stops the price approval, named ("Imatinib 400 mg has no price yet"), as a missing bid price always did for the whole tender. **Who:** the seats that record tenders (`recordsTenders`: bidding line, the mentor above it, CEO, Admin, a government bidding coachee), checked on every call. **The robot** is a separate worker (`workers/tender-finder`: the friend's PhilGEPS reader, Supabase replaced by the CRM) that comes in through `/webhooks/tender-finder` with its own key (`TENDER_FINDER_KEY`; no key, no door); our medicines are its product list, our customers its hospital list, our sign-in its log-in. **Checked:** 15 API tests (`tenders/finder.test.ts`) in the whole suite (104 files, 670 tests, all passing), both type-checks, the web build, 4 worker tests; walked by hand on a demo copy as Hazel and Jimmy: finder → notice → Make it a tender → preparing → envelope → price approved → submitted → won → Place the delivery order → Take the bid's 3 medicines and prices (₱2,368,000 on the order form); the worker handed a saved list to a local CRM over HTTP. **Not checked:** the robot's browser run against PhilGEPS (never from a developer's computer; no log-in); the order itself was not placed in this walk. **Not moved yet:** the papers' reading and OCR, PS-PhilGEPS's own lists and award answers, the team's Excel sheets (questions 33 to 35). Committed locally, not pushed.
- 23 Nov (174), Aryan: "whichever is right, the company's server or the office PC, I don't know: put it there, push, make it live." **The robot runs on GitHub's computers**, neither of the two: `.github/workflows/tender-finder.yml` runs `workers/tender-finder` every hour from 6 am to 5 pm Manila (and once when the robot's folder changes: first page only with nothing sent, then the real run). Why: no office PC has to stay on, no server has to carry Chrome, it is free for this public repository, each run's log is kept under Actions; the same worker still runs anywhere else with a key. **No secret anywhere:** GitHub signs a short-lived token for that workflow and the API's door checks the signature against GitHub's published keys and that it is this repository, its main branch and that workflow file (`tenders/robot-caller.ts`; RS256 only, made for this door, not expired; a fork, another branch, another workflow, a pull request, a token signed by anyone else are refused: 1 test, 14 cases). `TENDER_FINDER_KEY` stays as the second way in; `TENDER_FINDER_GITHUB=off` shuts the first. The worker asks GitHub for a fresh token on each call and tries three times when the server is waking up or restarting. **Matching on live's real medicines** (read-only look: 278 medicines, all with a generic name, strengths kept as "10mg/ml (50 mg/5 ml)"): a medicine fits when an amount of its strength is on the line; a concentration alone settles it only with one medicine of that molecule; two brands of one strength are left to the person. The finder page says when the robot has been quiet for 26 hours. **Before the push:** migration 0145 and every finder query were run on live's own Postgres inside one transaction that was rolled back (nothing kept): all passed, a Rocuronium 50mg/5ml line matched RocuGet, a Sugammadex 200mg/2ml line offered its three brands. Seen there: live has test medicines with made-up generic names ("673sdsd", "Adasd"…), which the robot would also look for; they are for whoever keeps the medicines to archive. Live has 15 government and hospital customers, so most agencies will read "not a customer yet" until they are added.
- 23 Nov (175), **live, and the robot's first real run.** Pushed to main (33e100f7 → 31e6ca03; Vercel and Render carried it, migration 0145 ran on live, the door answers). The first workflow run failed in 9 seconds before reading anything (Node's set-up looked for pnpm's cache; switched off for the robot's folder). The second ran whole in 80 seconds: the first page only with nothing sent, then the real run, let in by GitHub's signature with no secret set anywhere: **93 open "Drugs and Medicines" tenders read from PhilGEPS and kept on live, 21 asking for our medicines, 224 lines of ours, 72 of them matched to one medicine; 27 notices matched to a customer** (East Avenue Medical Center 25, Philippine Children's Medical Center 1, Gov. Celestino Gallares Memorial Medical Center 1). **What the real data showed, fixed the same hour:** a generic written "Salbutamol (as sulfate)", "Clopidogrel (as bisulfate)", "Dapagliflozin (as propanediol monohydrate)" was read as the molecule "Sulfate" / "Bisulfate" / "Propanediol" (now the salt in brackets always goes; only "Iodine (as Iohexol)" is its compound); an item kept under the generic name "Syringe" claimed every "pre-filled syringe" (a generic that is only a form word, or of two or three letters, is not looked for). The run after the fix (b53a4949 live, 91 tenders still open, none new): "Sulfate" and "Syringe" are gone, Salbutamol and Clopidogrel are found, 201 lines of ours, 77 matched to one medicine. **For whoever keeps the medicines on live:** about 25 test medicines have made-up generic names ("673sdsd", "adasd", "test", "hb"…); "test" would still match a tender that says "test". They are to be archived in Inventory; the robot then stops looking for them. **Not checked:** the finder's pages signed in on live (no live login here; the same code was walked on the demo copy); what live holds was read from its database.
- 23 Nov (176), Aryan: "push everything; I'll test on live; check its integration, that the rest runs right; and see whether the bidding system can be built this way too." Pushed (live = 9a214cd9 before this entry's change). **Checked on live** (read-only, with live's own code against live's data): the finder's list in its four views, all 21 new notices' pages (201 lines) and the Tenders pages answer with no error; the API, the web and the robot's door answer; GitHub's checks on the pushed code all passed (code scan, secrets scan, every migration on a real Postgres, API tests, web build, Docker). **Found there and fixed:** PhilGEPS's notice page now has its own line table (Item No. | Product/Service Name | Description | Quantity | UOM | Budget (PHP)), which the robot's older line reader does not know: of 201 lines only 10 had a quantity and none a budget. The CRM now reads that table itself (`tableLines` in `tenders/finder.ts`): quantity, unit, the line's budget and from it the budget for one piece; the notice's own words above the table are no longer taken as lines. Tried on live's own 93 notices inside a rolled-back transaction before the push: 147 of 187 lines get a quantity and a budget (25 notices carry that table); a table an agency typed its own way into the description ("… 11,100.00 TABLET 600.00") stays as written, for the papers' reading to settle. Live after the push (81a2ca70, the robot's run at 5:48 pm): 187 lines of ours, 149 with a quantity, 147 with a budget. **So that a fix reaches what is already kept:** the API's health answer names the commit it runs (Render's and Coolify's own setting), and the robot's workflow, when set off by a change to the robot or to `tenders/finder.ts`, waits until the CRM runs that change (ten minutes at most) and then reads again. **The rest of the bidding system the same way:** yes; the table is in section 24. It waits for the PhilGEPS log-ins and Aryan's yes to ordering papers in the company's name.
- 23 Nov (177), Aryan: "yes, build it" (the tender papers, the same way). **The robot gets and reads the papers of screened tenders** (section 24, "The papers' rules"). **Robot** (`workers/tender-finder/papers`): the friend's own modules unchanged in `papers/lib` (log-in, free order, download, log-out by PhilGEPS's own forms; the reader for PDF, Word, Excel; OCR for scans), a stand-in for Supabase that sends their table and storage calls to the CRM (`papers/supabase-shim`, installed as the `@supabase/supabase-js` they import), and `papers.mjs`, which decides one run: read what is kept and unread, then one log-in for what is still to fetch, each file handed to the CRM and read, the log-out confirmed whatever happened. **CRM** (migration 0146: `tender_found_file`, `tender_find_login`; `tenders/papers.ts`): the door gives our medicines as the reader's product list and the screened notices, takes a paper (up to 60 MB on that address only) and gives it back, keeps the robot's log-ins; the notice's page has **Its papers** (files to download, what PhilGEPS said, the bid data sheet as written) and its lines say "read in the papers"; the finder's page says when PhilGEPS refused the log-in and has *let it try again*. The notice's own lines are now kept with it (`matched_items`), so handing in the papers does not lose them. **The workflow** runs the papers after the public reading; the log-in is two GitHub secrets, and with none set it logs in nowhere. **Checked:** the friend's own three checks on the copied code (97 matching, 275 line, 7 log-in safety checks); a real PDF price schedule and its scanned copy (OCR) read to the same lines; the whole run against a stand-in PhilGEPS and a stand-in CRM (orders only what is free, one log-in, logged out; a refused password recorded and not sent again; no log-in set: PhilGEPS never asked); 4 API tests; by hand on the demo copy with the stand-in PhilGEPS over real HTTP: three screened notices' papers ordered, kept, read, shown and downloaded in the browser, the refused-log-in notice and its button. **Not checked:** the real PhilGEPS (no log-in here, and its real pages may differ from the stand-in's in ways only a real run shows); Word and Excel files (the friend's line checks cover their reading, no file of ours was tried); a bid bulletin's download.
- 23 Nov (178), Aryan: "the friend's one works for our own system; I told him to build the government bidding system and that we would integrate it later. Whatever it does, we need in ours; copy everything if you must." **The whole bidding system moves into the CRM** (section 25: where the two stand, the seven steps, one robot for one account). It was opened signed in on Aryan's browser and read only: 450 tenders for our medicines on both portals against the CRM's 21, 852 papers read, 116 screened, 106 opportunities, 8 awards (3 waiting for our answer), 40 hospitals with contacts, 13 abstract results. **Step 1, the bridge, built** (`workers/tender-finder/feed/feed.mjs`; migration 0147 `tender_found.screened_as`): every hour the workflow reads that system's database (read only) and hands the CRM its PhilGEPS tenders as they are, its PS-PhilGEPS tenders (Bid Match row, the notice's lines and dates, the papers' reading, as a notice of the other portal), and what the team screened there (screened here once, by the name it has there); after the first hand-over only what changed since. The door has `feed-state` and `screened`; a paper can be kept for either portal; the CRM's own papers step reads again only papers the CRM itself keeps. With the two secrets not set it does nothing, and a problem in it never stops the CRM's own reading. **Checked:** the bridge against a stand-in for that database and a stand-in CRM (2 tests: only reads there, both portals, screened marks, nothing twice), 1 API test (a PS-PhilGEPS tender with its lines and papers' reading, screened once, since-when). **Not checked:** the real database (no key here): its PS-PhilGEPS lists are read as its own code writes them, and the first real hand-over is to be looked at in the workflow's log and on the finder's page.
- 23 Nov (179), Aryan: "why are you not building it; build it fully. You have its whole code: can you not copy the robot out of it?" Yes. **The CRM's own PS-PhilGEPS robot, copied** (section 25, step 6, brought forward). The bidding team's module is in the worker unchanged (`papers/lib/psSync.mjs`, with `awardNotify`, `awardRouting`, `psAward`): with the session a person made it reads Bid Match, My Opportunities and Award Notices, adds the open medicine notices Bid Match leaves out, reads each notice (lines, dates, papers), then the papers for our medicines; it only reads. `ps/ps.mjs` runs one Sync, gives the papers more reading time than the old host allowed, and puts the tenders on the finder (the bridge's mapping, shared). **Its records live in the CRM** (migration 0148 `tender_robot_row`, `tenders/robot-store.ts`; the door's `store`, `screened`, `papers/list`): the stand-in for its old database (`papers/supabase-shim`) is now a real store: our medicines are its product list, the CRM's screened list its screened list, its runs the CRM's run log, each of its own rows kept as written, a session's cookies sealed, a paper of the new portal kept in the file store at once and not downloaded twice. **Kept alive** every 5 minutes by its own workflow (PS-PhilGEPS ends an idle session in under an hour). **Connect** (`ps/connect`): the team's own tool with one path changed; a person ticks the captcha once on a computer with Chrome and the CRM keeps the session. The finder's page says whether PS-PhilGEPS is connected and how the last Sync went. **Checked:** the whole run against a stand-in PS-PhilGEPS and a stand-in CRM inside one process (3 tests: not connected asks nothing; a Sync reads the lists, the notice and its paper, keeps its records, the paper whole, reads our two medicines and puts the tender on the finder; the keep-alive; an ended session is forgotten and said), 1 API test of the store (rows as handed in, sealed session, other tables refused), the earlier papers and bridge tests on the new stand-in. **By hand** on the demo copy: the robot run against the local CRM over real HTTP (only philgeps.gov.ph a stand-in inside the process): the notice, its two lines read in the papers with quantity and the budget for one piece, and its paper reached the finder's page. That run found a fault the tests had not: a paper was handed to the CRM before its tender was there and was refused; now a paper downloaded in a run is held on disk until its tender is on the finder, and one the reader finds is not ours is let go of first. **Not checked:** the real PS-PhilGEPS (no log-in and no captcha here: its real pages are read as the team's code reads them today on its own host); Connect itself (it needs a person, Chrome and the account); award e-mails stay off (no mail settings are given to the robot).
- 23 Nov (180), Aryan: "Tender finder, Tenders and Bid report: aren't they three sides of one thing? Then group them." Yes: the tenders found, the tenders we bid, how the bids went. **One "Tenders" folder in the side menu** (All tenders, Tender finder, Bid report) for the Sales and Marketing Mentor (Subir) and the Government Bidding Admin (with Documents, the company's papers, as the coachees already had it); on phones one "Tenders" tab. The pages stay three (each does a different job) and nothing is taken away. The CEO's and the Admin's: the three stay side by side inside their "Reports" folder (a folder inside a folder would show as one link there). Checked in the browser on the demo copy as Sam (Subir's seat), Jimmy and the CEO, on a computer and as a phone.
- 23 Nov (181), recorded by the backend developer: Aryan merged the backend branch to main ("each person has their own password; it replaces the one company password"): 164's own login ID and password is approved, and 172's sign-up, the profile and two-step sign-in (170) went in with it. On live, whoever was there before 0142 signs in only after a one-time password (`pnpm --filter @2mg/api passwords` on the live database, or the Admin's Give a new password); sign-up emails need a connected mailbox and `WEB_URL`. `LOGINS-LIVE.md`, `PEOPLE-2026.md` and `CLAUDE.md` no longer speak of the common password; the user book still does.
- 24 Nov, Aryan: "I don't know what a pull or a branch is; my team members change the code; pull their changes and push to main what you think is done right." **The team's pull requests, read and landed here.** #1 and #2 were already merged (#2: the API image carries `docs/company-map.units.js` so the accounts can be made on the company's own server). **#3 merged** (jeydweirdough): one-time passwords are 12 characters with no look-alikes (no 0/O, 1/I/l, 5/S, 2/Z, 8/B, U/V), about 65 bits; checked: the API type-check, the org and sign-in tests, the whole API suite (679). **#4 held** (kenshiiir0): it points the tender robot at the company's own server (one.bishnoi.ai, Coolify) instead of Render. That server keeps its own database, separate from the one behind crmnew-psi.vercel.app, so merging it decides which site gets the new tenders: Aryan's to say (the PR itself asks the same).
- 24 Nov, Aryan, asked which link his people use from now: **"one.bishnoi.ai".** The company's own server (Coolify: web one.bishnoi.ai, API api-one.bishnoi.ai, its own PostgreSQL) is the CRM from now; crmnew-psi.vercel.app (Vercel → Render → Supabase) is the old site, still running, still deployed from main, with its own separate data (the demo company and what the robot found until today). **#4 merged**: the tender robot's two workflows hand in to one.bishnoi.ai; the door checks GitHub's signature for this repository on both servers, so no new secret. What the robot found before stays on the old site; tenders still open are found again on the next runs. `list-logins.ts`, `LOGINS-LIVE.md` and `PEOPLE-2026.md` name the new site (the new server's login IDs were made afresh and can differ from the old list). **Still the team's:** one.bishnoi.ai does not deploy on a push: its API and web are redeployed by hand in Coolify (#3's new one-time passwords reach it only after that; #4 changes only the robot's GitHub workflows, nothing to redeploy), its database has no backups scheduled (20 Nov), and the Messenger and Zoho webhooks, if set, still point at the old site.
- 24 Nov (182), recorded by the bidding-side developer: **Fetch now** on the Tender finder, the bidding system's Sync button in the CRM (its hourly fetch was already the robot's schedule). A person of the bidding team presses it and the robot runs at once: on the server GitHub is asked to run the robot's workflow now (`TENDER_FINDER_DISPATCH_TOKEN`, a fine-grained GitHub token with Actions read and write on this repository only); on a developer's computer or an office server with Chrome, `TENDER_FINDER_FETCH=local` runs it there with `TENDER_FINDER_KEY` (public PhilGEPS only). With neither set the button says the robot cannot be started from here. One press at a time: refused while a press waits for its run (45 minutes at most) and for 10 minutes after the last; the page looks again every 15 seconds while it waits; a press that could not start says why. Every press kept (`tender_find_ask`, migration 0149, renumbered 0157 when merged after hr: who, when, how, started or not). Checked: 6 new tests, the whole API suite (105 files, 684 tests), typecheck. Not checked: GitHub's real answer (no token here). Same branch also points the robot's two workflows at one.bishnoi.ai (Coolify) instead of Render, for Aryan to confirm.
- 25 Nov (183), recorded by the bidding-side developer (the Government Bidding System's own developer), on the move of that system into the CRM (25): (1) **Inventory is the official list** the finder looks for (generic name, strength, form, brand; question 33); (2) a tender for our molecule in a **strength we do not keep is not shown** in New (nor Screened), only in **Everything found**; (3) **both portals** stay for now (old PhilGEPS until it closes after 2 Dec; the one-log-in rule of 25 still holds: the CRM's robot does not log in to the old PhilGEPS while the bidding system's own Sync does); (4) **the CRM's own design**: the bidding system's functions move, not its look. Not built yet.
- 25 Nov (184), recorded by the bidding-side developer: **the bridge reads less** (step 1 of 25). Its first hand-over still reads everything once; after that it reads only the papers' readings done since the last hand-over (`analyzed_at`), plus, by their numbers, the readings of notices the Sync read again (so such a notice never arrives without its papers' lines), and of the snapshot only the Bid Match list and the notices (not My Opportunities or the awards). Before, every hour read all 1,367 readings again, on a database whose free plan already ran over its monthly download allowance twice. Also fixed: a notice seen for the first time counted as changed only by its read time (`first_seen` is text and was compared with a number). Checked: the bridge's tests against a stand-in database (now also the second and third hour), the robot's whole `npm test`. Not checked: the real database (no key here).
- 25 Nov (185), recorded by the bidding-side developer: **Connect PS-PhilGEPS from any team laptop** (step 6 of 25), the bidding system's own pop-up log-in (the developer: "usually accessed only on laptops, copy that one"). PS-PhilGEPS's Google captcha only works on philgeps.gov.ph, so no page can show it: on the Tender finder, when PS-PhilGEPS is not connected, anyone of the bidding team presses **Connect PS-PhilGEPS**; Chrome opens on their own laptop with the log-in filled in, they tick "I'm not a robot", and the session serves **everyone** (sealed with the robot's own, `tender_robot_row`; the robot keeps it alive) until PS-PhilGEPS ends it; then anyone connects again. A laptop is set up once (**Set up this laptop**: a setup file made by the CRM installs the log-in files and teaches Windows the link). No always-on computer. The laptop runs the bidding system's log-in module unchanged (`ps-philgeps-session.js connectLaptop`), asks the CRM for the account with a one-time code (15 minutes; the setup code 60) and keeps no key, password or session. Its **own link `bishnoi-ps-connect:` and folder**, so a laptop set up for both systems keeps both working. The bidding system's log-in rules on the CRM's records (three refusals in an hour pause it an hour; 6 log-ins that sent the password an hour, 20 a day; a minute apart). Needs on the server: `PS_PHILGEPS_USERNAME`, `PS_PHILGEPS_PASSWORD` (and `SECRETS_KEY`, already there). Laptop files: `workers/tender-finder/ps/laptop`, built into the API by `node ps/laptop/build-kit.mjs` (a test fails when out of date). Checked: 7 new tests (codes, who may press, each step, the rules, the sealed session read back by the robot, the kit up to date), the whole API suite, typecheck. Not checked: a real laptop and the real PS-PhilGEPS (needs the account on the server and a person to tick).
- 25 Nov (186), recorded by the bidding-side developer ("a separate connection of PhilGEPS and PS-PhilGEPS"): the Tender finder's Robot box is **two cards, one per portal**. **PhilGEPS** (the old site): its own last read and earlier runs, a pill (Reading / Last read failed / Log-in refused / Waiting), and the papers' log-in (refused: let it try again; in use elsewhere; not logged in yet; last logged in and out). **PS-PhilGEPS**: Connected / Not connected, its own last read and runs, the last Sync's stage or error, and Connect PS-PhilGEPS. Fetch now stays one button above them (it reads both portals in one run); the bridge's hand-overs from the bidding system are a line of their own. The API gives the last six runs of each portal and of the bridge (before: the last six of all together, so one portal could hide the other). Checked: a test of the runs per portal, the tender tests, typecheck.
- 25 Nov (187), recorded by the bidding-side developer ("the fetch button should be on both cards"): **Fetch now on each portal's card**, as the bidding system had a Sync button for each. **PhilGEPS's** reads its public list and the screened tenders' papers; **PS-PhilGEPS's** runs its Sync and stays grey until a person has connected it. Each waits only for its own portal's run (one a person started, not the hourly one nor the bridge's) and shows its own "Fetching…"; one running never blocks the other; the hourly run still reads both. The robot's workflow takes a portal when started (input `portal`: both, philgeps, ps; the schedule and a change read both, and only "both" hands over from the bidding system); a PS-PhilGEPS Sync started this way is logged as a person's (`ps/ps.mjs --trigger=manual`; the bidding system's module unchanged). Each press keeps its portal (migration 0150, renumbered 0158 when merged after hr). Checked: the Fetch now tests rewritten for the two portals, the tender tests (44), typecheck. Not checked: GitHub running the workflow with a portal (it only can once this is on main).
- 25 Nov (188), recorded by the bidding-side developer ("remove the Connect PS-PhilGEPS button and put the connect into fetching: you cannot fetch if you do not connect"): PS-PhilGEPS's card has **one button, Fetch PS-PhilGEPS now**, as the bidding system's Sync button. Not connected: the press opens the log-in on this laptop (the one-time code and link of 185); once the person ticks the captcha and the session is saved, the fetch starts by itself (or, where Fetch now is not set up on the server, it says the robot reads it at its next hourly run). Connected: the press fetches. "Set up this laptop" stays in the log-in notice. Checked: typecheck.
- 25 Nov (189), recorded by the bidding-side developer ("after the laptop's log-in failed and its message was closed, the page stayed on Waiting for the log-in and never said what happened; put a status at the bottom right like the bidding system's"): **a status box at the bottom right** of the Tender finder follows each Fetch now press to its end. PS-PhilGEPS: opening the log-in on this laptop (after 20 seconds with no word, how to set up the laptop), Chrome open (tick the captcha), password sent, refused (with what PS-PhilGEPS said), logged in, then fetching (with the robot's stage) and fetched (the run's found, matched, new) or failed. A step that ends the log-in (the account not set on the server, log-ins paused, an error, the window closed) stops the waiting at once and says why; nothing heard in 3 minutes says so. PhilGEPS's Fetch now shows fetching and fetched the same way. The laptop's first step refused by the server (no account, paused) is now kept in the log-in records too (before, only later steps were), and the page reads the last PS-PhilGEPS log-in step (`robot.ps.login`) from the server's time of its press. The laptop's message now points to the Tender finder for the reason. Found on a real laptop: the local API had no `PS_PHILGEPS_USERNAME` / `PS_PHILGEPS_PASSWORD`. Checked: the log-in tests (the refusal kept and shown), the tender tests, the whole API suite, both typechecks, the laptop kit rebuilt.
- 25 Nov (190), recorded by the bidding-side developer ("why does it keep reading; I cannot fetch manually"): with the robot on this computer (`TENDER_FINDER_FETCH=local`), a PS-PhilGEPS fetch refused PhilGEPS's Fetch now ("already running"), against 187's "one running never blocks the other": now **one robot per portal** on this computer. A press whose robot ran here is **closed when the API starts** (the robot ends with the API that started it), so its button no longer stays on Fetching… for up to 45 minutes; the person is told to press again; PS-PhilGEPS's own Sync status, left on running (which would make the robot skip the next press for 6 minutes and show the cut-off stage as if still reading), is marked stopped too. A failed press now says the fetch "did not finish" (it may have started). PhilGEPS's pill **Reading** (it only meant the last read went well) now says **Last read OK**. The local API reads **`apps/api/.env`** on start (`tsx watch --env-file-if-exists=.env`; git ignores it), for this computer's own settings such as the PS-PhilGEPS account; before, only the terminal's own settings reached it. First real PS-PhilGEPS log-in from a laptop through the CRM went through (25 Nov, 2:24 PM); its fetch was cut by an API restart and is to be run again. Checked: a new Fetch now test (the restart closes only this computer's presses), the tender tests (45), both typechecks.
- 25 Nov (191), recorded by the bidding-side developer ("in the government bidding system we can log in to both PhilGEPS and PS-PhilGEPS at the same time"): on this computer (`TENDER_FINDER_FETCH=local`), Fetch PhilGEPS now ran only the public list, so the PhilGEPS log-in for the screened tenders' papers never happened here ("not logged in yet"). Now it runs the workflow's two steps one after the other: the public list, then the papers with the company's PhilGEPS account (`PHILGEPS_USERNAME`, `PHILGEPS_PASSWORD`, in `apps/api/.env` locally; GitHub's secrets online); a step that fails stops the rest. PhilGEPS and PS-PhilGEPS are separate sites and accounts: each portal has its own robot (190), so both are logged in at once, as in the bidding system. Checked: the tender tests (45), typecheck. Not checked: the papers step against the real PhilGEPS from this computer.
- 25 Nov (192), recorded by the bidding-side developer ("why are there fewer tenders here? Change New to Opportunities and show all the fetched tenders that are ours; keep the New icon to know which are new"): the Tender finder's first tab **New** (open, ours, nobody screened it: 6 of 646 on the local copy) is now **Opportunities**: every tender found on either portal that asks for one of our medicines, whatever its state (open or closed, screened, made a tender), newest fetched first. **Everything found** stays: those plus the ones that are not ours. The green **New** pill now marks a tender the robot first fetched in the last 24 hours (any tab, beside its state pill: Tender, Screened, Closed, Not ours), and the Tenders page's "N new" on the finder's button counts our-medicine tenders first fetched in the last 24 hours. The old address (`?view=new`) opens Opportunities. Then ("the opportunities tab still shows only some"): on the local copy 607 of the 646 were PS-PhilGEPS tenders, of which our matcher knew 2 (604 had their papers not read yet, and their titles are generic), so **every PS-PhilGEPS tender is an opportunity too**: the robot reads PS-PhilGEPS's Bid Match, which the portal itself matched to the company's registered products, as the bidding system's Bid Match page shows them (pill **Bid Match** until its papers name our medicines); 613 of 646 on the local copy; Everything found adds PhilGEPS's notices for medicines we don't carry. The list is **pages of 50 by number** ("a pagination of numbers, not a long list"): Previous, the page numbers (first, last and two either side) and Next under the list, with which tenders the page holds; another tab, search or filter starts again at page 1; only the page shown is read (was: the first 300 at once). Checked: the finder tests rewritten for the new rule (a closed one and a made tender are opportunities; one not ours only under Everything found), the tender tests (45), both typechecks.
- 25 Nov (193), recorded by the bidding-side developer ("remove the earlier runs"): each portal's card on the Tender finder shows only its last read; the folded **Earlier runs** list is gone (the API still gives the last six of each, unused by the page). Checked: web typecheck.
- 25 Nov (194), recorded by the bidding-side developer ("copy how the government bidding system was built, without changing the design of Bishnoi One"): its Bid Match list (read from its own code, `frontend/src/app/page.js` and its filters, not run), in the CRM's own cards, pills and colours. **Summary cards** over what is listed: Total opportunities (of how many ask for our products), Product matches (of our products requested, of how many in all), Total ABC value, Documents fetched (files, of how many tenders). **Document chips**: All, With documents, Pick-up only, No documents yet, each with its count. **Filters**: search (every word must be found), Portal, Our product (most asked for first, with counts), **Type** (ITB, RFQ, Negotiated, … read as the bidding system does), **Exclude products** (checked medicines hide every tender asking for them; kept in the browser, as there), **Sort** (latest published, oldest, closing soonest, highest budget; the New ones first), **Date range** (published or closing day, from and to, last 7 or 30 days, this month), Clear filters. **A table**: #, Ref No. & Type (portal, type, state, files), procuring agency, approved budget, published (and closing), matched molecules, View details and Add to screened. **Rows per page** 25 (default), 50 or 100, with the page numbers. Not copied: its "General" chip (every tender from the hospitals on its Hospital List). Checked: a new finder test (cards, chips, type, products left out, every-word search, budget sort, dates), the tender tests (46), both typechecks.
- 25 Nov (195), the same request, the notice's page: the bidding system's View details (`TenderDetails`, `FetchedSection`, `lib/bidDates.js`), in the CRM's own page and cards. **Tender details** (procuring entity, ABC, published, bids close, notice type, mode, solicitation no., classification, area of delivery, status on the portal, customer, screened by). **Our products** (n). **Bidding dates**: pre-bid conference, bid opening, submission deadline, closing, delivery period, bid validity, bid security, last updated; each from the notice, else what the bid data sheet says, marked **from documents**, cut down to the date or the days as the team writes them (its date and delivery reading ported unchanged to `sellers/bid-dates.ts`); empty: "Not in the notice or its documents" (papers kept) or "Not on the notice page". **Fetched**: first fetched, last fetched (`seen_at`), documents checked. Under the papers, the **Bid data sheet** checklist: the six items, each Found or Not found with what it says. The notice now gives `seenAt`, `details.lastUpdated`, and each sheet item's key. Not copied: the hospital's website links (no Hospital List in the CRM yet), the request for clarification (PS-PhilGEPS's notice schedule is not handed in), the molecule tracker's lot groups and its computed (green) ABC amounts. Checked: the date reading on 7 cases against the bidding system's examples, the tender tests (46), both typechecks.
- 25 Nov (196), recorded by the bidding-side developer ("why are there blank data in each tender?"): the second PS-PhilGEPS fetch (2:36 PM) listed 606 Bid Match tenders (219 added from Open Opportunities) but read **none** of their notice pages ("out of time; the next Sync reads it"), so none had lines, our medicines, dates or papers ("0 with our products"). The bidding system's Sync reads notices only until 210 s from its start (its old host cut a request at 300 s), and at 606 rows the list alone took that; it would have been the same every hour. In the robot's copy those two limits are now settings (`PS_NOTICES_MINUTES`, `PS_STALE_MINUTES`; the module's own 3.5 and 6 when unset; the only change to the bidding team's module, noted in the worker's README), and `ps/ps.mjs` gives 25 minutes to the notices and takes a Sync as cut off only after 40 (the workflow allows 45). The budget of the 219 from Open Opportunities stays empty: PS-PhilGEPS's list gives none, as in the bidding system ("—"). And ("make the Add to screened button inside View details"): the list's rows have only View details (as the bidding system's table), and the notice's page has **+ Add to Screened** / **✓ Screened · Remove**. Checked: web typecheck. Not checked: a full PS-PhilGEPS fetch with the longer time (to be pressed again); the robot's own PS test ("connected: one Sync …") fails at its paper hand-over, the same with and without this change, so it was failing before; to look into.
- 25 Nov (197), recorded by the backend developer (on the `hr` branch, not merged): **HR: moves and vacant seats** (section 26; HR-PLAN step 4b). The employee ID is the person's key, the email ID the seat's; every order keeps the email ID it was sold as (`sold_as`); a lead gives a vacant area to one of their people as added work with no KPI (the sale is the seat's and the team's); vacant 7 days → the lead, 14 → the head and HR; HR's *Move* (transfer, promotion, demotion, lateral); every move in HR's trail. Migration 0156; 13 scenarios and how each is tested in section 26.
- 25 Nov, Aryan: "my team made changes: pull, review, and if they are correct push to main." **Two pull requests landed.** **#6 (hr, backend developer):** HR's desk (the trail of every change to a person's record, papers, job history, positions, attendance corrections, work schedules, the biometric workbook import, leave and forms rules, signatures and printouts, holidays by town, overtime by type, HR's register compared with the CRM's) and moves and vacant seats (section 26). Reviewed: migrations 0149-0156 only add; 0156 fills *Sold as* on existing orders and marks none of them covered, so past figures stay as they were; `order_seat` keeps main's three steps after the new covering one; `sale_invoice` keeps main's definition plus two columns. Its one CI failure (the code scan) was two `sql.raw` uses reading `RECORD_COLUMNS`, a fixed list: said so in a comment, as the rule asks. **The covering rule is the team's, not yet Aryan's word:** a sale a MedRep makes while covering a vacant area counts for that seat and its lead, never for the MedRep's own KPI or score (HR-PLAN 4b, "asked by the backend department"). **#5 (ai5-migration, the bidding-side developer):** the Tender finder's two portal cards, Fetch now, PS-PhilGEPS log-in from a team laptop, Opportunities, the Bid Match list and the notice's page. Reviewed: the new routes check the bidding team; the laptop codes are signed with the server's key and expire; the laptop's link carries only the code, its characters checked; the robot is started with a token from the server's settings. **Both had used migrations 0149-0150:** hr's came first, so the tender finder's became 0157 and 0158 (`RENAMED` in `db/migrate.ts`, so a database that ran them under the old names does not run them twice); the change log keeps both sides (hr's line is 197). Not merged: the `backend` branch's new home page (frontend department, about 30,000 lines, no pull request yet).
- 25 Nov, Aryan, asked whether a MedRep who covers an empty area should get no target credit for the sales made there: **"Yes, keep it."** Section 26's covering rule (the sale counts for the empty seat and its lead, never the covering MedRep's own KPI or score) is his rule now. From now on Aryan is spoken to in plain English only, without git or code words (his word the same day; CLAUDE.md says so).
- 24 Nov (198), asked by the backend developer: **blue for what you press, again; the app's frame and the public pages redone.** The accent goes from the GetMeds green (19 Nov) back to blue `#2563eb` (`--color-brand` and the emerald, blue and sky scales in `styles.css`): buttons, links, the selected menu item, counts, the focus ring. What is fine, done or paid keeps the pharmacy green (`--color-good`). The frame (`shell.tsx`): white sidebar and page; the sidebar runs the full height with the person's workspace logo and "Bishnoi One / MedReps" at its top, folds to an icon rail with a sliding width, and the desk's name and the top bar's desk label are gone from the top bar; page titles match the home's greeting (28px semibold). Public pages (local only, not yet on main): the home page's hero and navbar, the About page (`/about`), Sign in and Sign up as split screens with card collages. Waits for Aryan's approval before main or deploy.
- 25 Nov (199), Aryan, after seeing the sign-in pages side by side: "if it doesn't clash and there is no risk, push it"; asked which colour, since (198) undoes his 19 Nov green: **blue (his)**, green only for what is fine, done or paid. The frontend developer's work (198) joined to main. Checked: it joined with no clash but this change log; the web type-check and build pass; no API, database or sign-in change (the sign-in form sends the same login ID and password); the side menu of 12 demo logins (MedRep, team lead, head, CEO, Admin, Management, Finance, Dispatch, Inventory, HR and others) lists exactly the same pages as before, plus the desk's name at its top; all 166 of their menu pages opened with no error; the phone drawer and bottom bar work; the home page's styles and animations stay inside its own pages. Its used pictures were re-encoded at the same pixel size (29 MB to 7.6 MB: the welcome page and the sign-in pages open faster on a phone); a local AI tool's empty database (`.claude/data`) that came with it was left out and is now ignored.
- 26 Nov (200), recorded by the backend developer: **one code per company everywhere.** `2mg` = 2MG Incorporated, `gpi` = Getmeds Philippines Incorporated. Orders and invoices called Getmeds Philippines `getmeds` while HR and payroll called it `gpi`, and the names were written five ways (2MG Inc., 2MG Incorporated, GetMeds Philippines Inc., Getmeds Philippines…). Now one list, `apps/api/src/companies.ts` (code, registered name, short name, invoice series), used by orders, invoices, HR, payroll, printouts and the books' headings. Migration 0159 moves the orders and invoices already made from `getmeds` to `gpi` and renames the invoice counter with it, so every invoice keeps its number and the `INV-` series goes on from the last one (tested on a copy made the old way: `companies.test.ts`). The group's own name (the company tree's top box, the settings) is unchanged.
- 26 Nov (201), asked by the backend developer: **HR has no business in the stock.** HR's work is people, leave and pay, so HR's menu loses "Medicines & stock" (it sat under Look up), the API refuses HR on everything under `/api/inventory` (the medicines, prices, stock report, medicine requests: `NO_STOCK_ROLES` in `inventory/rules.ts`), and HR's top search finds no medicines. Everyone else is unchanged. Test: `hr/people.test.ts` "HR and the stock".
- 26 Nov (202), asked by the backend developer after (201): **HR's search bar searches people.** HR's top search finds people only: anyone with an HR record, those who left too (marked "Left"), by name, login ID, email or employee ID, and opens their HR record (`/hr/people/:id`); no medicines, customers or orders. Its hint says so. Other roles' search is unchanged. Test: `hr/people.test.ts` "HR's search".
- 26 Nov (203), asked by the backend developer: **HR's documents, imports and reports** (section 27, HR-PLAN 4c). Papers on each company's letterhead with numbers (certificates of employment, clearance signed desk by desk, memos and notices to explain acknowledged and answered by the person; leave and form printouts numbered too); the masterlist, leave balances and holidays downloaded and imported back with a test run first; ten HR reports on screen, in Excel and printed with who prepared them. Migration 0160. Tests: `hr/documents.test.ts`, `hr/sheets.test.ts`, `hr/reports.test.ts`.
- 26 Nov (204), Aryan: **several companies on one server, each in its own database** (section 28).
  Asked first, then "Yes, start": an Org ID of six digits (his teammate's point), people sign in with
  their company's email domain (`@2mginc.com`, `@getmeds.ph`, his), no shared company password, our
  own control panel with a short ID, a password and the phone's code. Then, mid-way: "don't stress,
  empty all the data, just keep the inventory" for GetMeds. Built: the list of companies, each
  request answered on its own company's database, the control panel (`/control`), adding a company
  with a copy of another's medicines, prices and stock, pausing, a new Admin password; the company's
  code in the frame and its name on the sign-in page. All 817 API tests green (12 new); tried on a
  copy of the local data. Not live yet; emptying the dummy data waits for his yes on the list.
- 26 Nov (205), Aryan, after the panel's picture: "who told you to do 'you'?" (its "you@2mginc.com"
  was only a label, but read as a made-up ID), and "I give it an ID myself and a one-time password
  they change, that's all". The panel now takes the **login ID he types** (an email on the company's
  own domain): adding a company asks only its name, short code, login ID and what it starts with;
  each company shows its Login ID; "New one-time password". **2MG's login ID is `info@2mginc.com`**
  (his word), set once by the server when the list is first made (`HOME_COMPANY_LOGIN`); its Admin's
  seat login (`admin`), where it has one, keeps working too. 14 tests for several companies (2 new); tried on a fresh copy
  of the local data. To go live with the team's evening work, after their pull requests are merged.
- 26 Nov (206), Aryan: "if multicompany architecture is ready and you integrate the other team
  members work pls deploy". **Joined to main and put live on one.bishnoi.ai** (API and web, commit
  `40cce8a`): the backend developer's company codes and plain-English CI report (pull request 7, already
  on main), HR's documents, imports and reports (`hr` branch), the MedRep pages (`medrep` branch: one
  customer list for field sellers, the customer page, the menus written once) and several companies
  (204-205). No other branch has work main lacks. Clashes only in this plan's numbers (HR keeps
  section 27 and 201-203; several companies is section 28 and 204-205) and in the settings code (both
  kept: the company's name from Bishnoi One's list and HR's letterhead per company). The MedRep menus'
  test picture gains HR's "My documents" under Me (on purpose, for everyone); nothing else in the 13
  menus changed. The control panel's setup screen no longer shows example login IDs. Checked: 839 API
  tests, 35 web tests, the builds, GitHub's checks (a second company on a real Postgres, the Docker
  smoke test, the security scan); a trial start on a copy of the local data with several companies on
  (migrations 0145-0160 applied, the Admin's login became info@2mginc.com, the old one kept in the
  panel's log). Online: a database backup just before (43 MB); `COMPANIES=on` and
  `HOME_COMPANY_LOGIN=info@2mginc.com` added to the API in Coolify; the live API applied 0160 and made
  the list: 2MG Inc., Org ID 237227, `@2mginc.com`. Signed-in people stayed signed in.
- 26 Nov (207), Aryan, evening: "the old repository handled the leads, enquiries and GL cases, all
  automated: check it; 2MG and GetMeds are two companies, each with its own Facebook pages and its
  own emails, on which the automatic emails go: is it built? If not, build it; any GL case from
  anywhere, PAP's GL person handles it, the orders go to her; PCSO gets three quotations
  automatically, the others one." Read the old CRM (`~/Projects/crm`: `frontend/lib/agency-quotes.ts`,
  `backend/server/src/quotation.ts`, `apps/crm/src/customer-mail.ts`, the GL tracker). **Already so
  (22 Nov):** a guarantee-letter case from any channel is the PAP person's (Fhaye Norella, Patient
  Assistance Program Officer, on the local data), a seller's "Hand to PAP", the sale counted where
  it came from, Management approving, Finance recording the agency's payment, the PAP app as the
  GL tracker. **Built:** (1) each company's own Facebook pages, mailboxes, websites and links
  (section 28); one Messenger drain per company. (2) PCSO three quotations, every other agency one
  (on 22 Nov it was three for every agency): each medicine keeps the two other vendors' price for
  one piece (the medicine page: PCSO's quotations 2 and 3; migration 0161), a PCSO case's
  quotations 2 and 3 fill themselves from them (typed ones win, as before), and a vendor that is
  one of the group's companies gets its whole quotation on its own letterhead; the 2MG logo only
  on the first company's quotations. (3) Automatic emails on a case, as the old CRM: thank you for
  contacting us (a new enquiry, an email one too; never one from a mailbox's past), the quotation
  with its PDF (PCSO's once all three are there; a guarantee letter's says to apply with it), the
  guarantee letter received, verified; once each, from the case's mailbox. Off until the Admin
  switches them on (Company details → Automatic emails on a case), as the old CRM's owner decided;
  the order's own emails unchanged. Not carried: "prescription checked" and "senior / PWD ID
  checked" (no such step: Management reads them on approving, 19 Nov). **Found, not changed (asked
  Aryan):** the PAP person can't answer her patients on Messenger or by email; only the Online desk
  and the Admin can. Also: the two-step sign-in test waits out a code's last seconds (it failed
  once on GitHub on a busy machine). Live on one.bishnoi.ai the same night, with (208).
- 26 Nov (208), Aryan, night: "put it all live; Fhaye should reply too; after the letter it is the
  same process, Management, Finance, Dispatch, but write everywhere that it is PAP's; the agency
  doesn't pay the whole, so who records how much came, Fhaye or Finance? You decide; the patient
  often pays the rest" and then "the agency's money comes very late, months sometimes; Fhaye marks
  it when it comes and then Finance approves? But we give the medicine first, we don't make the
  patient wait: build it that way." Decided and built: (1) **the PAP person reads and answers her
  own cases on Messenger and by email** (only the Online desk and the Admin could). (2) **"PAP ·
  GL" on every guarantee letter's order**: the order lists, the Management, Finance and Dispatch
  boards, the order page (its case and the PAP person on hover); the sale still counts where the
  patient came from. (3) **A guarantee letter's money**: the order goes Management, Finance,
  Dispatch on credit to the agency, nothing paid first, so the medicine goes out (as before);
  after the delivery the PAP person or Finance marks the claim sent; when money comes, often
  months later, the PAP person marks it (the agency's, or the patient's rest) with its proof, and
  **Finance confirms it against the bank: only then is it a payment**, or refuses it saying why;
  Finance may still record a payment itself and alone lets the rest go (22 Nov). While the agency
  hasn't paid anything, its money is not the patient's debt: the order checks, the customer lists
  and the late-payment reminders leave it out; the company's totals and the books keep it.
  **Guarantee letters** (Finance; the PAP person's "GL money"; the CEO's and the Admin's PAP app):
  every letter by where its money stands, with how many days it has waited for the agency.
  Migration 0162. (4) Confirmed: each company is its own (people, stock, orders, money, enquiries,
  its own pages, mailboxes, websites and automatic emails); 2MG today, GetMeds and any other
  added in the control panel the same way (section 28). **Live on one.bishnoi.ai** (API and web,
  commit `21f843c`), a database backup just before; the live API applied 0161 and 0162. The full
  test run had caught one mistake before it went out: the agency-waiting check came out unknown
  for orders with no type and hid their debts from Management's check (fixed: 851 tests green).
- 26 Nov (209), Aryan, making his control panel login: "make the password the normal 6 or 8, not
  12; what is this phone code, is it needed?" Told him what the code protects (the panel gives
  any company's Admin a new password) and that it isn't needed to work; he said **"Remove it"**.
  The control panel now signs in with its login ID and a password of 8 characters or more; setup
  is one form (the setup key, the login ID, the name, the password twice) and signs in at once;
  five wrong tries still lock a login for 15 minutes. Control migration 0002 drops the kept
  authenticator keys. A company's own people's two-step sign-in is unchanged.
- 26 Nov (210), Aryan, in an incognito window: "Sign in opens the systems straight away, nothing
  about the company; I want Sign in to open a popup for the company's ID and password, then that
  company's apps; /control is the super admin's". Asked which way; he chose **one sign-in, then the
  company's apps**. The navbar's Sign in (`/signin`) now shows "Sign in to your company" (the
  company's ID, like info@2mginc.com, or a person's own login ID, and the password; the phone code
  for whoever uses two-step sign-in); after it, the company's name and the systems this login may
  open: the company's ID (its Admin) and the CEO every app of the company, Finance its desk and
  Books, anyone with one system straight into it, a one-time password changed first. A
  department's own page (`/login/<department>`) still signs in there directly. Checked: the form answers on a demo copy, the server opens the person's own department
  with none picked, and which systems each login gets (a web test); the page after signing in was
  not clicked through (the demo's password isn't mine to type).
- 26 Nov (211), Aryan: "why Main company on 2MG? 2MG is normal like the other companies, don't treat
  it differently" and "my team signed in to the Admin panel and Company details lets them change
  both, 2MG's and GetMeds's". (1) The control panel shows 2MG like any company: no label of its
  own, and it pauses and resumes the same way. (2) Company details shows the signed-in company's
  own details alone (they were two tabs, 2MG Incorporated and Getmeds Philippines Incorporated,
  from the backend developer's one list of the group's companies, 200); on the local copy of 2MG's
  data no order is billed and nobody employed under Getmeds Philippines. **Still to decide with
  Aryan:** the same list still offers "Invoice from 2MG / GetMeds" on an order and "employer 2MG /
  GPI" in HR inside each company; with each company separate, each should bill and employ in its
  own name only (GetMeds's when it is added in the panel).
- 26 Nov (212), Aryan: "yes, separate 2MG and GetMeds: no 'employee of 2MG or GPI', no 'invoice from
  2MG or GetMeds', everything separate; test well that nothing like the Admin panel's is left
  anywhere; 2MG is a normal company like GetMeds; each its own mail IDs with the automatic mails, its
  own Messenger pages, its own websites; then put it live." **One company per database**: inside a
  company everything is its own. (1) An order bills as the company itself (no "Invoicing from" on
  the order form or Management's edit; an old screen's choice is ignored); an invoice is numbered in
  the company's own series, kept in Company details ("Invoice series"): 2MG keeps 2MG-SI- and its
  counter; another company bills nothing until it sets its own, so none goes out under 2MG's
  numbers. (2) HR employs in the company's own name (no Employer choice on joining or the person's
  page; the masterlist import can't move anyone to another company; the reports have no company
  filter); payslips, leave and form printouts, certificates (the words "employed by …") and the
  reports print the company's own Company details. (3) The books, the invoice list and HR's pages
  show the company's own name (they said "2MG Incorporated and Getmeds Philippines Incorporated").
  (4) A PCSO quotation's other vendors are printed by their name; another company's details are
  never read. (5) **Found by the new side-by-side test**: migration 0017 writes 2MG's own details
  (address, phone, info@2mginc.com, FDA licence, foot line) into every new database: a company
  added in the panel now starts with its own blank details under its own name. Checked as well:
  the server's memory is kept per company, files are named by their content (one company can't
  overwrite or open another's), signing out clears what the screen kept, each company's pages,
  mailboxes, websites and automatic emails are its own (207). The rows made before (orders and
  invoices billed under `gpi`, people marked GPI) keep their code and print as the company's own.
  Tests: two companies side by side (names, letterhead, billing name, invoice series, Company
  details each its own).
- 26 Nov (213), asked by the backend developer: **office or field.** Every seller's seat is either Office (works by phone) or Field (visits doctors or hospitals), never both; HR moves a person to a seat of the other kind to change. Who places the order stays as each team works now; the sale counts for whoever takes and processes the order; the field and the office seller both see the customer (section 29). Plan only, nothing built yet.
- 26 Nov (214), asked by the backend developer: "proceed". **Office or field built** (section 29): each MedRep seat carries its kind, set as its channel works; the CEO or the Admin changes it in Teams & people; the menu, the field's pages and the customer page follow it.
- 26 Nov (215), the backend developer: an account isn't switched between office and field; it is handed to the next person, who carries on, and no data is lost. The two "not done" items of section 29 are dropped.
- 26 Nov (216), asked by the backend developer (Kim's Refills due → a patient's page led nowhere): **a refill call from start to end.** Opened from Refills due, the customer's page says "Refills due › Details" and leads with the refill call: when they need their medicines and what they took last, (1) call them, (2) what they said: ordering now (the order form, then back to the list with "Order placed"), not yet (set the day they run out), no answer or call back (log the call), (3) the next one on the same list (`customers/refill-flow.tsx`).
- 26 Nov (217), asked by the backend developer (a patient's page read as a new customer): **the customer page counts the old system too, and every customer has its number.** Their buying's Orders and Bought add the old system's ("3 · all in the old system", not "0 · + 3 earlier"); Paid says "in this system"; Medicines points to Prices given. Migration 0164 numbers every customer left without one (`CUS-00017`: only Add customer gave one, so seeds and imports showed a blank chip and an empty "Customer no.") and numbers any added later on the way in.
- 26 Nov (218), asked by the backend developer: **Earlier orders by month.** The customer page's Earlier orders has a month picker: All months, This month, and every month they ordered in with its orders and total ("Oct 2026 · 1 order · ₱18,500"); a month with none says so (`/api/customers/:id/prices?month=2026-10`, `months`).
- 26 Nov (219), asked by the backend developer ("walang upload files dito?"): **upload on a customer's Files.** Whoever keeps the customer's details (the sellers, Management, the Admin) uploads a photo or PDF there: a patient's prescription or valid ID, a business's BIR 2303, LTO permit or business permit, or any other file (migration 0165). Only the three papers count toward a business's missing list.
- 26 Nov (220), the backend developer: **B2B like RX Business, office and field.** NBD and CRR work from the office (calls, referrals) for now; an NBD or CRR account set to In the field visits its accounts like an Rx CHC: its drugstores and distributors can be planned and visited (distributors joined the visit lists), and the customer page names the B2B account's owner (its NBD until handed over, then its CRR) as who visits or who calls. Whether any of them go out is still Aryan's to say (19 Nov: "decide later").
- 26 Nov (221), the backend developer: **the order's General part is the account's.** A seller (or a lead for one of their people) orders in their account's Division only: the form shows it as it is ("B2B · yours"), the API refuses another ("This account's orders count for HOSP. For CLIDP, switch to an account of that Division."). Management, the Admin and the CEO still pick any; an order being fixed keeps its Division. **This replaces Aryan's 19 Nov rule** ("any other Division a pick away", section 4.2): to be told to him with pull request 8.
- 26 Nov (222), the backend developer: **more than one account on one browser, like Google.** The avatar menu has *Add another account*: the sign-in page (`?add=1`) asks that account's own login ID and password (and code), and the account in use stays signed in beside it. The other accounts are listed in the menu with *Switch* (no password again; the app opens afresh as that account). Each account is only what its own login opened: the orders, sales and screens are that account's. At most five on one browser; a plain sign-in starts the browser afresh; *Sign out* signs every account out, on the server too (a shared computer keeps nobody's). Kept in an httpOnly cookie read only under `/api/auth` (`sid_more`); not while looking as someone else.
- 27 Nov (223), the backend developer (the demo's Carlo reported to Daniel, who covered Mindanao's vacant lead seat): **a vacant lead seat goes to the lead above, never to a cover.** "When the team lead is vacant, supervision goes straight to the one above; don't anchor it on someone else, it isn't their task." A team lead's or head's seat can't be covered (the API refuses; Teams & people and Vacant seats offer no cover for it, and say "Its team reports to … meanwhile"); a cover already on one leads nobody (the tree and the teams a lead sees count holders only). Covering a vacant MedRep's area (section 26) is unchanged. The demo no longer has Daniel covering Mindanao: Carlo reports to the Hospital head.
- 27 Nov (224), the backend developer (Fritz's order form asked for a Sub-division: "he is a CRR already, it should be recorded"): **the Sub-division is the account's too.** A seller's order carries the Division's fixed one (HOSP's "Hospital", the hub's rule) or else the account's own team or place (a CRR's "CRR", an NBD's "NBD"), shown as it is on the form; the API keeps it whatever is sent. An account with none still picks; Management, the Admin and the CEO as before.
- 27 Nov (225), the backend developer: **remove an account from the browser.** In the avatar menu each other account has an × (signed out of this browser and on the server), and *Sign out of (name) only* signs out the one in use and opens the next one kept here (none left: the sign-in page). *Sign out of all accounts* stays.
- 27 Nov (226), the backend developer: **the account menu as Google's switcher.** The account in use on top (picture, name, email, role) with its own *Sign out* in the same row (this account only when others are here; alone, signing out); its profile, security and password under it; then *Other accounts* (press a row to switch, x to remove), *Add another account*, and *Sign out of all accounts* at the foot.
- 27 Nov (227), the backend developer: **the General part offers what the account holds on the tree.** "Each account has its assigned Division and Sub-division from the tree in the Admin; one may handle several Sub-divisions, Divisions or areas: put them in a search dropdown." `GET /api/orders/assignments` (a lead's `?medrep=` for one of their people) lists one per seat held today (a vacant MedRep seat's cover too, never a lead seat's): its Division with the Division's fixed Sub-division, else the seat's team or place, its area and team. One shows as it is; several are a searchable list (`orders/assignment-picker.tsx`: Division, Sub-division, area or team), the Sub-division following the pick. The API takes the Sub-division sent only when it is one of the account's for that Division, else its first.
- 27 Nov (228), the separation finished before it goes live: (1) **GetMeds repaired**: it was added
  in the panel before (212)'s fix, so it held 2MG's details from migration 0017 (address, phone,
  info@2mginc.com, licence, foot line). On start the server gives any company whose details are
  still exactly those, never saved by anyone, its own blank ones under its own name; a company that
  saved its details is never touched (tested). (2) A row from before the separation billed under
  GetMeds inside 2MG (`gpi`) keeps GetMeds's name, as it was issued (the invoice, its sales order,
  HR's history line), instead of printing as 2MG's; "2mg" on a row means the company itself in each
  database. (3) HR's masterlist sheet: the Company column is shown only (the company's own code); an
  import neither reads nor changes it, and finds a person by employee ID or login email alone. (4)
  The purchase form's sample bank account no longer names GetMeds. Checked again: no screen or paper
  offers or shows the other company (the old 2026 chart page, out of every menu, keeps its title).
  **Live the same night** (server and screens at 30667b6, with pull request 8): the server's log
  said "[GPI] company details: 2MG's from the old migration replaced by its own", and both
  companies' databases took the team's 0163-0165. All 863 server and 41 screen tests passed.
- 27 Nov (229), Aryan (the screen after the company's sign-in listed Administration, Books, Orders,
  Online, PAP…: "why did you make it like this, make it as it was"): **after the company's
  sign-in, the old systems grid** under the company's name: Selling (MedReps, Team leads, Heads,
  Online desk), Operations (Management, Finance, Dispatch, Inventory), Office (HR, Regulatory,
  Office staff, CEO, Administration, Books), each with its logo. A system the login holds opens at
  once (the company's ID: Administration and Books); any other opens its own sign-in, where the
  person working there signs in with their own login ID, the company's staying signed in beside it
  (Add another account). Someone with one system still goes straight in.
- 27 Nov (230), Aryan ("why do Administration and Books open straight away; what is 'Adding another
  account'; why these extra words, and Sign up? the Admin adds people"): after the company's
  sign-in the grid is the company's ID's (its Admin's) alone, anyone else goes to their own desk;
  **every system, Administration and Books too, opens its own sign-in**: pressing it signs the
  company's ID out first (the browser keeps the company, so a plain "fin1" is this company's). The
  sign-in pages say only "Sign in to …", Login ID, Password: no "This signs in to …, another
  company?" line, **no Sign up** there, in the home page's top bar, its menu or its footer (the
  /signup page stays, unlinked; the About page says the Admin adds people). Aryan also asked for
  Management, Finance and Dispatch's common password back, as the shared desk screen of 19 Nov
  (125, 126; removed by 164): being rebuilt, the password typed by the company's Admin in the
  Admin panel, never in the code.
- 27 Nov (231), Aryan (asked: "own ID + the common password, or password only on a shared desk
  screen?" He chose **the shared desk screen**, as 19 Nov (125, 126)): **the desks' common password
  is back**, reversing 164's "no desk sign-in" for these three desks only. The company's Admin (or
  the CEO) types it in the Admin panel (Company details → "Desk password: Management, Finance,
  Dispatch"; typed twice, kept only as a scrypt hash in the company's own database, never shown
  again, never in the code; "Take it off" closes the desk screens). While it is set, Management's,
  Finance's and Dispatch's sign-in pages open with **the desk password alone** ("Sign in with my own
  ID instead" under it): the desk's shared screen, as its lead seat (else whoever works there),
  named "Finance desk" and so on, until the working day ends. On it: the desk's work only; nobody's
  own leave, forms, payslips, documents, day, messages, profile, password, two-step or accounts
  (refused by the API, not only hidden), nobody marked present, nobody started (each starts on their
  own login); what is done on an order is written in the name of the person it was given to when
  they started today (18 Nov's rule), else in the desk's. Five wrong passwords close that desk's
  screen for 15 minutes, never anyone's own login. A new password, or none, signs out every desk
  screen open. Migration 0166 clears any desk session left from before 23 Nov. No PINs (21 Nov's
  were not asked for again). Tests: `auth/desk.test.ts` (5), `account/desk-sign-in.test.tsx` (3).
  **Live on 27 Nov** (server and screens at 5839743; both companies' databases took 0166): off
  until each company's Admin types its desks' password.
- 27 Nov (232), Aryan (desk password set by him: "fine now; but signing out of Management takes me out
  of the company: it should leave that app, not the company"): **a browser stays inside its
  company.** Once it has signed in to a company, signing out of a system (its Sign out, the
  15-minute sign-out, the end of the day, a one-time password's Sign out, the last account taken
  off) goes back to the company's systems grid (/signin, the company's name over Selling,
  Operations, Office), not to the home page or the company's sign-in; each system still asks its
  own sign-in. **"Sign out of the company"** at the grid's foot signs out every account on the
  browser and forgets the company (`POST /api/auth/leave-company`), so the next person starts at
  "Sign in to your company". `/api/company` says `inside` (the browser's remembered company is
  this one); a new browser still lands on the home page. A desk's sign-in now also makes the browser
  remember its company.
- 27 Nov (233), the backend developer: **sign-in finds the company that has the email, whatever its domain.** People keep the work email HR has for them until it is changed (a 2MG employee's @getmeds.ph or Gmail): signing in asks each company's database for that email, the domain's own company first; nobody has it, the domain's company answers as before (`byLoginEmail`, companies/registry.ts). Tested with a 2MG person on GetMeds' domain and on Gmail. **Trial on a computer** (`scripts/trial-companies.ts`, never live): HR's master data (121 people) by Employee ID, 2MG-… in 2MG and GPI-… in Getmeds; a GPI employee on 2MG's chart gets the same team and seat in Getmeds (its boxes made there) and leaves 2MG's seat vacant; each signs in with their work email; 2MG's System admin `info@2mginc.com`, Getmeds' `naresh@getmeds.ph`. For Aryan before live: the split by Employee ID moves Vanessa (Hospital head), Saurav, Kindred, Jessa, Fritzie, Honey and the Rx CHCs into Getmeds.
- 27 Nov (234), the backend developer: "the same password for all for now; we change them later", and "ready for production: check the database, then update it so the accounts are aligned, no manual adding". **`scripts/align-companies.ts`** (HR's master data .xlsx): checks first and only says what it would do (people, seats, vacant, without a password, the 19 data checks of each company); `--apply` writes: the company by Employee ID (Getmeds made on the list when missing, its login `naresh@getmeds.ph`), who is who by Employee ID else name, Employee ID and employer on each HR record, the work email as login, GPI people's team and seat copied into Getmeds and their 2MG seat left vacant, the sheet's people in no company added "To be placed (HR)", with `ALL_PASSWORD` the same password for every active person (not asked to change it), the tree recomputed, the data checks again. Safe to run again (a second check found only the passwords to set again). Tried on a trial shaped as live's 2MG: 2MG 93 people, Getmeds 34; 2MG's data checks all fine; Getmeds' one: 10 MedReps report to no one (their heads are 2MG's: Subir, Javed…), for HR or Aryan to place. **Live only on Aryan's word, after a database backup** (`--live`, the API's DATABASE_URL).
- 27 Nov (235), the backend developer: "keep both companies connected for now; only what is written is tagged to the right company", and Ma'am Veron on the Management desk. `align-companies.ts --together`: everyone stays in 2MG's database (teams whole: Vanessa with her Hospital team), each one's employer (2MG or GPI, from the Employee ID) on their HR record, each order saying which company invoices it; Getmeds is made with its System admin, its own database empty of people for now. `--management=2MG-207`: Maria Veronica Fijo also leads a "Management" box (her Finance seat stays; the lead seat decides her screens). HR's sheet may be the .xlsx or a .csv. Tried on a trial shaped as live: 126 people in 2MG, every data check fine in both companies; Vanessa signs in as Head, Ma'am Veron as Management, with their work emails. **This keeps Aryan's "everything separate" for later (his word before live).**
- 27 Nov (236), the backend developer: "use their Zoho emails, not the company email". `align-companies.ts` signs each person in with their **Zoho email** as HR lists it (of two, the one on their company's domain); the company email only when there is no Zoho one. On the trial 33 logins changed (Gabrielle Agripa baguio@getmeds.ph, Ryan Aninon pgh@getmeds.ph…); every data check still fine.
- 27 Nov (237), the backend developer, after the first check on live (2MG: 120 people, every data check fine; Getmeds: its System admin only): **the one password is for HR's sheet's people only** (and Getmeds' System admin); an Admin login and Aryan's own ("Aryan & Saurav") keep theirs. HR's sheet is in the image (`scripts/data/hr-master-data-2026-11-27.csv`): pasted into the server's terminal it came out broken at its end.
- 27 Nov (238), live: `align-companies --live --together --apply` ran (225 changes, both companies' 19 data checks fine). Then the backend developer: "changing accounts with another company's email: make that possible". **Add another account works across companies**: each account kept on a browser says whose it is (`<Org ID>~<token>`); the account menu lists them with their company's code, switching to another company's account makes the browser that company's, removing or signing out ends it in its own company's database (`setOtherCompanies`, companies/context.ts). Test: a 2MG person and Getmeds' Admin on one browser, switched, removed.
- 27 Nov (239), Aryan: "please do not remove lead and enquiry data, every other data can be deleted" (the teams saw the 20 Nov walkthrough's orders on their Home). **`scripts/clear-test-data.ts`**: checks first; `--apply` cancels every order not made from a lead (payments taken off, invoices cancelled; a shipped or delivered one puts its pieces back on their shelf with a return move), voids the Books documents made in the CRM, archives the walkthrough's customers ("Demo · 20 Nov walkthrough") not tied to a lead with their calls, drops its tenders ("Demo · …"), closes its care groups, removes its attendance rows; then the data checks. Kept: leads, enquiries and the orders made from them, people, medicines, prices and stock, targets, Zoho's history. Tried on a copy of the demo database: 17 orders cancelled, the lead's order kept, every data check fine after.
- 27 Nov (240), the backend developer: `care19@getmeds.ph` is Emmanuel Greg Escalona's (2MG-242); Benjie Dan Lacebal (2MG-216) is `sale17@getmeds.ph`. HR's sheet in the image corrected; live changed by a one-off command in the API's terminal (by Employee ID).
- 26 Nov (241), the finance developer (zie1203), on the `finance` branch: **BIR & Tax in Books** (section 30): taxpayer profile and tax codes, Readiness, the returns on BIR's own forms (2550Q, 0619-E, 1601-EQ, 1604-E, 1702Q, 1601-C), the .DAT files, 2307 certificates; `FINANCE_BIR_ENABLED=false` hides it. Migration 0167 (new tables; optional company and tax columns on accounts, Books documents and payments; old Zoho documents tagged from Zoho's own Company field). A pull-request checklist (`.github/pull_request_template.md`).
- 27 Nov (242), the finance developer, for the Finance UAT: the BIR part on Books' bill and expense (origin, purchase type, VAT kind, typed VAT, tax code, customs fields, the bill's 2307); Mark paid with the customer's tax code and 2307 number, retention, penalty, bank fee and shared slip number; bank matching by reference and net of the bank's fee; the Starter chart button. Migration 0168. Moved onto Aryan's 27 Nov main: the BIR migration renumbered 0160 → 0167 (after his 0166), and the BIR pages' own 2MG/GPI switch taken out for one company per database (`ownCompanyName`).
- 27 Nov (243), Aryan's answers to the finance developer's ten questions (section 30): merge for UAT on a test copy first; New bill opens Books' form; only this company's Cost Centre and Company; the books take the typed VAT (the accountant to confirm); Visits › My expenses goes on to Finance; accounts only from the chart, and bigger amounts; a BIR & Tax shortcut. Built the same day: **New bill** on the Finance desk opens `/books/bills/new` for Finance, the CEO and the Admin (`buying/docs.tsx`); **Cost Centre / Company** show only this company's own (`ownCompanysOnly`, books/write.ts; earlier documents keep theirs); **the typed VAT** spread over the bill's or expense's lines so Tax Payable equals it (`spread`, bir/doc-tax.ts; a ₱11,200 bill at 12% with ₱1,185.42 typed: Tax Payable ₱1,185.42, the expense ₱10,014.58); **accounts only from the chart** on bills, supplier payments' Paid Through and receipts' Deposit To (`accountNamed`, now in books/accounts.ts for every form; the forms' lists are the chart's, most used first; a landed-cost bill's lines still go to Inventory Asset); **BIR & Tax** on the Finance desk's menu and in the Finance app's Books group. Tests: books/actions.test.ts (a typo'd account and a non-money Paid Through refused), books/write.test.ts (only 2MG's own choices; GetMeds' database keeps its own), bir/uat-sprint.test.ts (the typed VAT on a two-line bill and an inclusive expense). Questions 39–42 open.
- 27 Nov (244), Aryan (the Online desk's case page with its payment box, Case journey and "Orders on <number>" circled: "online desk screen is mature, can we add these in all orders section … on other screens"): **every order's page (`/orders/:id`, every desk and channel) has the case page's three pieces** (`orders/order-head.tsx`). How a patient pays (Regular, Senior / PWD, GL with its agency) is the case's box at the head's right, greyed with a lock as the case shows it once its order is placed; a business's order has none. The order's journey is drawn as the case journey: a patient's road forks by how they pay (the letter above, the senior / PWD ID & Rx below, the prescription straight on), a paper the order needs and doesn't have yet is flagged "!" on that stop with what is missing, then Management, Finance, Pack & ship, Delivered, the letter's claim (GL) and Paid, each with who, when and how long it waited; a stop opens its step (each desk only its own). A business's order walks one road. It replaces the row of dots under Management's and Finance's Timeline tab. Under the head, the customer's orders: "Orders on <number>" for a patient (the same number, as on the case page), "Orders of <customer>" for a business, newest first, only the orders the reader may open (`GET /api/orders/:id/history`; `orders/order-history.test.ts`), the first ten listed and the rest on the customer page.
- 27 Nov (245), Aryan: "persons we know by their number; give the hospitals, drugstores and pharmacies a unique number too: you make one, or what is right?" Chosen (asked for a recommendation): **the customer's own number** that every customer has had since 26 Nov (`CUS-00012`, made by the system when the customer is added, never repeated, never changed, so never missing or mistyped as an LTO or a TIN can be); the LTO, the TIN and the business papers stay what Management checks. Shown wherever a business must be told apart: beside its name on the order's page, "Orders on CUS-00012 · <name>" under it (a patient stays "Orders on <mobile>"), and in the new order's customer list and the picked customer (`OrderDetail.order.customerCode`, `OrderHistory.code`).
- 27 Nov (246), Aryan: "on the Online enquiry Rx & documents comes later, but the documents are checked first of all; the flow must not be wrong; check the others too": **the papers first**. The case's steps are 1 Rx & documents ("you collect the papers first"), 2 Enquiry & quotation (2.1 / 2.2 the agency's on a guarantee letter), 3 Order & delivery, 4 Payment & follow-up, each Next going on in that order; a new case opens on Rx & documents and on the quotation once the prescription is approved (the case's own road steps already went new → Rx → quotation). The **case journey** draws the prescription right after the enquiry (Rx verification on the regular and letter roads, Senior / PWD ID & Rx below), then the conversation and the quotation, then a letter's application and letter, then the order; a case quoted with its papers still missing stands at the papers (`online/journey.ts`, `journey.test.ts`); the websites' progress shows the same order. A quotation can still be saved before the papers are in, as before. Checked the others: Management's checks already start with RX & documents, and the order's journey (244) puts the papers right after placing.
- 27 Nov (247), Aryan: "Lead & enquiry had Money at the bottom: what it was, what we gave it at, what it came to, how much discount: is it still there? If not, add it, and everywhere": **the Money card as the old CRM's** (`orders/money.tsx`): each medicine at its price with the list price beside it when given lower, then what it comes to at the list price, what came off (given below the list price, the senior / PWD's no VAT and 20% off, free goods; the total discount when more than one), the delivery fee and the total, worked from the same lines so the rows always add up; then each card's own (points, the letter's amount, the bill, received, still owed). On every order's page (every desk) and on the case: the quotation's money before the order, the order's own card after it (its lines as placed or changed). Patient-facing amounts only, as the old card: no cost, no profit.
- 27 Nov (248), the backend developer: "when MedReps create a new order directly, the documents they attach go on the customer's information". **An order's papers that are the customer's own go on their file too**, as the same file (migration 0169): a business's **BIR 2303, LTO permit and business permit**, now picked one by one on the order instead of one "Their papers (LTO, accreditation…)" (so they count off the hub's Missing list), and a patient's prescription, ID and senior / PWD ID when the customer is the patient (one bought through a hospital stays off the hospital). The PO, the guarantee letter, the proof of payment and the receipt stay with the order. The customer's Files show it once, as theirs, with its order; taken off the order as the wrong file, it comes off their file too. On the next order an ID and a business's papers on their file count ("On their file"); a prescription is for one order's medicines, so it is asked each time. The order form offers a business's papers still missing from their file.
- 27 Nov (249), Aryan: "on localhost I go into MedRep, Head, Online desk, Finance again and again; let me straight in, no ID and password". **On a developer's own computer only**, each sign-in page lists the company's people (this department's on its page; search by name, seat or login ID) and one click opens as that person, no password, no forced password change (`auth/local-open.ts`, `account/local-open-list.tsx`). On only with no DATABASE_URL, the web app at http://localhost, NODE_ENV not production and LOCAL_OPEN not "off"; each call refused unless it came to localhost; the list shows only under Vite's dev server. The live server never has it (a test checks the guards).
- 27 Nov (250), Aryan, for Javed (Country Mentor): "Prescriptions and letters: the name is wrong, nobody understands what it is; make it look clear, so one sees what is going on". **Prescription sales** (the head's and the Sales Coach's menu; the CHC's stays "My prescriptions"): a line under the title says what it is, and "Orders counted up to <date>"; four tiles (prescription sales with its orders, doctors prescribing, new doctors, guarantee letters this month and what agencies still owe), each with a line saying what it counts; each person this month with a bar, highest first, those with none at the bottom ("No prescription this month"), the area no longer repeating the person's name; today's visits only when someone has any (Field visits has them: the "Visits today 0 of 0" tile is gone); Top doctors (through whom, first and last order); Guarantee letters with one line saying what they are, letters, value, still to be paid and where each stands. The business's totals count each doctor once (they were added up person by person); an empty seat with prescriptions shows, so the rows add up. Then Aryan: "no rule that two names are one doctor; one doctor one entry, give a unique number; leave Zoho": **one doctor, one entry**. Every doctor already has the CRM's own number (CUS-00123), now also beside the name in the order form's doctor search. A doctor is known by their **PRC licence number** (on every prescription): adding a doctor asks for it beside the name, the form shows the doctor already on file as soon as the number is typed, and the CRM refuses a second doctor with the same number (with or without zeros in front or "PRC"), when adding and when changing one; "Dr."/"Dra." in front is not part of the name when the same name in the same city is checked. Doctors on file from before keep working without a number. Javed's 335 doctors: none twice. Zoho's old orders keep the names typed on them, as they are.
- 27 Nov (251), Aryan, on Javed's Team numbers: "Field team: what data is it showing? things repeat". **Field team is off the menus** of the Country Mentor and of the Sales Coach who leads the Rx CHCs: each of its columns is another page's (visits and coverage: Field visits → Visits report; new doctors and PAP letters: Prescription sales and Scorecards; care groups: Care groups), and it counted the CHCs' own Tier 1/2/3 lists, which nobody keeps (the Visits report counts the doctor's A/B/C class instead), so every row read 0 and "No list". The page stays at its address (/rx/field) and in the CEO's and the Admin's reports; nothing is deleted. Still to settle: the CHC's tiers and the doctor's class are one idea kept twice (both 4/2/1 visits a month).
- 27 Nov (252), Aryan: "doctors are of two kinds, Doctor dispense and Doctor referral. In referral a doctor tells the patient: take the medicine from them. In dispense the doctor first buys some medicine from us, and may pay then or later. This is the main thing: build everything on it"; "what does CHC mean?" (Customer Happiness Coach: the company's word for a salesperson, as the 2026 chart's titles say: Hospital CHC, Rx CHC, B2C CHC); "start with the Home: build the team's whole tree right here, who is in which area, who the MedReps are, zooming in and out as the CEO's company chart" (photo). The two ways are each order's own **Source**, asked on every order from the hub's list as Zoho had it: "Doctor order" is **Doctor dispense**, "Patient order referred by doctor" is **Doctor referral**. **Home** of a lead or a head: **How <month>'s orders came** after the month's figures (`/api/team/ways`, `team/ways.ts`, this CRM's orders and Zoho's history by the seats in view): one bar with each way's share, the doctor's two first, each saying what it means (Javed's November up to 16 Nov: referral ₱3.45M, 239 orders, 220 patients sent by 111 doctors, 58%; dispense ₱2.05M, 73 orders, 57 doctors bought, 34%), then the rest (DSWD, PCSO and the Office of the President's letters, a distributor, a hospital PO). **Your team** opens on the **Team tree**: the CEO's company tree in its Org chart look, inside the Home and with the person's own boxes only (head → channels → managers → each person with their area and % of target), with zoom (− / + / Fit, Ctrl + scroll or a pinch; the wheel alone scrolls the page), drag, find, Open all, Heads only; a press opens the box's figures at the side; the full-screen button opens the same tree on its own page. "Channels" (the tiles and each channel's work) is the second view; the old list-like "Whole tree" is gone (the chart shows all of it). A person's area on the tree is their territory's last part that isn't their own name ("RX | Blood & Bone Care | Marwin Dy" → Blood & Bone Care), "On site" when nothing else is left. Next: Prescription sales on the two ways.
- 27 Nov (253), Aryan: "the rest of the Home". A lead's or head's Home, top to bottom: the field today; **My KPIs** (an empty "My Own KPI" and "My sales today" left out for someone with a team and nothing of their own that month: no target, sales, order or entry, as Javed); How the month's orders came; Your team (tree, Channels); People at risk and Money owed; Stopped now. **The four figures** (Sold this month, Today, Orders placed, Stopped now) **show on the company's view only**: on a lead's Home My Team KPI says the same. The RX channel's work under Channels no longer has the all-zero Field team table. **People at risk** never lists the person looking (Javed was on his own), and says each person's area as the tree does, once ("NCR 1 · Uro & Onco Care", not "RX | NCR 1 · …"). Still to put right: the Scorecards count only this CRM's own invoices (none yet this month: November's sales are Zoho's), so nearly every card reads 0 and People at risk lists nearly everyone.
- 27 Nov (254), Aryan: "Scorecards" (Javed's Team numbers: nearly every card read 0, so People at risk listed nearly everyone). The Rx CHC's own figures and the lead's team sales read only this CRM's own invoices, and November's sales are still Zoho's. Now, from the orders, this CRM's and Zoho's, by both of a doctor's ways (`rx/doctors.ts`, one list with Prescription sales, whose "New doctors" is now the card's figure person by person): **NBD · new prescribing doctors** = doctors whose first order with us anywhere in the company came this month through the person, one who bought (dispense) or one named on a patient's order (referral); **CRR · doctors prescribing again** = last month's such doctors with an order again this month; **PAP** adds their orders paid by an agency's letter (DSWD, PCSO, the Office of the President, IAPF, Malasakit) to their PAP cases' letters. A lead's **Team sales vs target** = the team's sales as My KPIs counts them (this CRM's invoices and Zoho's, without VAT). Javed's November (orders up to 16 Nov): Marwin 50/85 (15 new doctors, 7 letters), Eloisa 40, Allysa 34, Kevin 30, Gienel 28, Antonette and Meryanie 24, Merry Joyce 18, Jice and Noel 12, Angelica 0; team average 22. The Scorecards page says each person's area as the Home does. **November's cards lock by themselves on 1 December** with the figures of the code live then; a month already locked is locked again only by the Admin (`POST /api/scores/lock`, no button yet).
- 27 Nov (255), Aryan (sent the November sheet photo: Head · Channel · Manager · Sales Person · Zoho name · HQ · target · achieved · balance to do · today's invoicing · %): "things are still not aligned; the main thing is the **Headquarter**; the hierarchy is built only on HQs; remove Uro & Onco Care and Blood & Bone Care; MD Telesales is only Rachelle and Jane; an HQ stays and the people in it can change (keep it dynamic); Javed opens his screen and sees HQ NCL, who works it and its data, in this hierarchy; don't look at the old hub, the photo is right; do it in phases, plan first". Answers: the four other MD Telesales (Mitzi, Emmanuel, Ailyn, Khalygen) are still here, other work (out of MD Telesales and the sales tree, their place to be given); the photo's names go as the photo says (JOYCE = Merry Joyce Sebastian, YZA = Eloisa Villanda by their targets; any match changes in one step); an HQ's hospitals and doctors are those who bought under its Zoho name, set once from the history, new ones the HQ of whoever adds them, the Admin moves any; dispense and referral counted by doctor. **The plan, phase by phase (each local first, live on his word):** (1) Headquarters as the base: each HQ its channel, name, Zoho name ("RX | NCL"), monthly target and the person working it now (history kept); Javed's part as the photo (RX Business · Honey: NCL Gienel, SL NORTH Sean, SL SOUTH Alyssa, CEBU NORTH Antonette, CEBU SOUTH Jice, DAVAO Meryanie, TAFT Marwin, EAST AVE Joyce, RODRIGUEZ Yza, KALAW Angelica, ORTIGAS/TMC Noel; MD Telesales · Honey: ON SITE Rachelle, ON SITE Jane), the photo's November targets, the three sub-boxes closed, sales counted by HQ. (2) Javed's screen by HQ: the Home tree with each HQ big and who works it small; a Headquarters page laid out as the photo with the channel totals and his; press an HQ for its figures, people then and now, hospitals. (3) Each HQ's hospitals and doctors, and its doctors who dispense and who refer, with this month's sales of each. (4) Admin panel → Headquarters: add, rename or close an HQ, put a person in or move them, its Zoho name and target. (5) The HQ on every screen (Prescription sales, Scorecards, Targets, Collections, orders). (6) The other heads' channels the same way from their part of the sheet.
- 27-28 Nov (256), Aryan, Phase 1 of Headquarters: "don't look at sales targets, they will be decided elsewhere"; "Blood & Bone Care and the like: no history either, remove them completely"; "those who didn't get a seat, delete them"; "all the data is dummy, don't worry about it, only Lead & Enquiry data is of use"; "delete Uro & Onco Care, Onco-Hema Division, Blood & Bone Care, MD Telesales Oncology: we work on Headquarters, not on these"; "forget the organisation chart completely; Sales Admin you made yourself"; "decide who makes the HQs and who puts people in them". **Done on the local copy** (`apps/api/scripts/hq-phase1.ts`, safe to run again, through the tree's own change step; backups `.data/pg.before-hq-2026-11-28` and `.data/pg.before-hq-2-2026-11-28`): every salesperson's seat straight under its channel with its HQ as its territory (RX Business · Honey: KALAW Angelica, RODRIGUEZ Eloisa, ORTIGAS/TMC Noel, NCL Gienel, SL NORTH Kevin Sean, SL SOUTH Allysa, CEBU NORTH Antonette, CEBU SOUTH Jice, DAVAO Meryanie, EAST AVE Merry Joyce, TAFT Marwin; MD Telesales · Honey: Rachelle and Jane ON SITE), each HQ's Zoho name tied to its seat ("RX | RODRIGUEZ" added; the others were already); the boxes Uro & Onco Care (two), its closed NCR box, Blood & Bone Care and B2C Sales Coaching deleted (a closed B2C seat with one order moved up into MD Telesales); Mitzi, Emmanuel, Ailyn, Khalygen and the Sales Admins Kate Cagoyong and Sheila Mae Bazar deleted with their seats, territories, attendance, HR records and notifications. Targets untouched. **The organisation chart is gone from the screens**: the Admin's Company chart page (`/admin/company-chart`) and the Zoho salespeople page's "set up the 2026 chart's teams and seats" button with its route (it would bring the boxes back); `org/chart-2026.ts` stays only as the Zoho salespeople test's data. **Decided**: the Admin makes, renames and closes HQs and ties their Zoho names; the head (Javed for his) puts people in his HQs, moves them, leaves one empty, and the Admin can too; the Admin panel and Channels follow HQs (Phase 4). Live only on Aryan's word.
- 28 Nov (257), Aryan: "start Phase 2" (Javed's screen by HQ). **The tree** (the Home's, the CEO's, the side panel): a selling seat is its HQ, **the HQ big and who works it small** (NCL · Gienel Carlos; ON SITE · Rachelle Upao; an empty one "Vacant"); office seats keep the person's name. **Headquarters** (`/headquarters`, `/api/headquarters`, `team/headquarters.ts`; first in the menu after Home for the Country Mentor and for the Sales Coach who runs his two channels): laid out as the sheet photo, each channel with its manager (RX Business · Honey Cordero; MD Telesales · Honey Cordero), then each HQ in the sheet's order with who works it, its Zoho name, what it sold this month and today (this CRM's invoices from the seat and Zoho's under its name, without VAT, as My KPIs counts them: the total is My Team KPI's), and its customers; the channel's total and the whole; a month picker. A press on an HQ opens who works it now (since when, their scorecard), who worked it before, and its month. **No target, balance or % columns** until it is decided where targets come from. Next: Phase 3 (each HQ's hospitals and doctors, dispense and referral).
- 28 Nov (258), Aryan: "start Phase 3" (each HQ's hospitals and doctors). As he chose: an HQ's hospitals and doctors are those who bought under its name (each customer's territory was already set from Zoho's history: the HQ that last sold to them; NCL 113, TAFT 284), a new one joins the HQ of whoever adds it (a MedRep's and now the online desk's: Rachelle's and Jane's new patients join their ON SITE HQ), the Admin and Management move any (the customer's area); dispense and referral counted by doctor, from the order's own Source as How the orders came counts it. **Headquarters** gains, per HQ: **Hospitals** (in its territory, or where its doctors work), **Dispense** (doctors who bought from us in the last 12 months, and how many this month) and **Referral** (doctors who sent patients, the same); a press on an HQ adds its hospitals and doctors, and each way's month (TAFT: 9 doctors bought ₱76.1K; 24 doctors sent 28 patients, ₱511K) with the five doctors bringing the most over 12 months. The customers column went into the press. `rx/doctors.ts` carries each order's buyer. Hospitals read low on the copy: few doctors have the hospital they work at filled in. Next: Phase 4 (Admin panel → Headquarters, Channels on HQs; the head puts people in his HQs).
- 28 Nov (259), Aryan, angry: "we are ending Zoho: why give it a Zoho name? Do you think the Admin should make the HQs and not Javed? You didn't work the way I said; much is pending. Start again from the Home, then Headquarters, then Prescription Sales, fix each one again, one screen at a time: when you do things together you spoil them." He sent the plan again ("How we are building the RX Business"): HQs as the base, not divisions; Head → Channel → Manager → HQ → person (the photo's table); an HQ stays, its person changes, the CRM remembers who worked it before; sales, customers, hospitals and doctors belong to the HQ; **the Head (Javed) decides who works in each HQ** and, as he now says, **makes the HQs too**; two kinds of doctor business (dispense, referral) recorded on every order, all reports count from it; **Home**: how the month's orders came (doctor referral, doctor dispense, guarantee letters and others) and a zoomable tree of each HQ and who works it; **Headquarters page** as the target sheet (each channel with its manager; each HQ with who works it, its name, sold this month and today, channel totals; a press: who works it now, before, its hospitals, its doctors who dispense and who refer, with this month's sales of each); **Prescription Sales and Scorecards** count both doctor ways, from this CRM and Zoho's history; customers belong to the HQ they bought under, a new one to the HQ of whoever adds it; one doctor one record with its PRC number; phases 1-6; targets not part of this yet. **No "Zoho name" on any screen.** Working now screen by screen, each shown to him before the next.
- 28 Nov (260), Aryan, on the Home (one screen at a time): "a guarantee letter is only a process of an order, for a patient who can't buy straight: don't treat it apart"; "where is it whether the patient paid COD, prepaid, on how many days' terms? In referral the patients buy (some through a GL, some as seniors), in dispense the doctor"; "the orders each person places must show on Javed's screen: how many orders which person placed, like the Orders tab"; for later: "align the screens of the MedReps under Javed to this too". **Home**, first under the greeting: **How <month>'s orders came**: **Doctor referral** (the patient buys: "Patient order referred by doctor" and a guarantee letter's orders), with **how they bought** (regular, Senior / PWD, guarantee letter: the order's type; Zoho's older orders only say a letter's agency) and **how they paid** (prepaid, COD, on terms with the days: the order's own terms; for Zoho's older orders the buyer's terms); **Doctor dispense** (the doctor buys) with how they paid; **Others** in one line. Then **Orders by person**: each HQ and its person, the month's orders and value, by way, and where their open orders stand now (with Management, Finance, Dispatch, on the road, held, sent back), "All orders" to the Orders tab. Then the team tree ("each HQ and who works it"). No "Zoho" on the Home (the letters' "from Zoho" went too). Javed's November on the copy: referral ₱3.9M (65%: 253 orders, 234 patients, 113 doctors; ₱3.5M regular, ₱414K letters; ₱3.3M prepaid, ₱127K COD, ₱406K on terms), dispense ₱2.1M (34%: 73 orders, 57 doctors; ₱823K prepaid, ₱1.2M on terms). Next, on his word: Headquarters (no "Zoho name"; Javed makes his HQs), then Prescription Sales; later the MedReps' screens under Javed.
- 28 Nov (261), Aryan, in simple words, on the Headquarters screen: "RX Business, inside it the main thing, the HQs: write them across (NCL, SL NORTH, SL SOUTH, CEBU NORTH, CEBU SOUTH, DAVAO, TAFT, EAST AVE, RODRIGUEZ, KALAW, ORTIGAS/TMC), a line under each to the person (Gienel, Sean, Alyssa, Antonette, Jice, Meryanie, Marwin, Joyce, Yza, Angelica, Noel). Press the person: the doctor referral's and doctor dispense's data; some doctors work in hospitals: the doctor's name on top, the hospital a little under it. Press the doctor: all their past data, how many orders came from them, what happened, how much they took, how much money is pending." **Headquarters**, rebuilt: each channel (RX Business, MD Telesales, with their manager) its HQs across in one row joined by a line, each HQ with what it sold this month, a line down to the person working it (an empty HQ says "Empty"). **Press the person**: their HQ's line (since when, who before, sold this month, hospitals) and two lists over the last 12 months: **Doctor referral** (doctors who sent patients) and **Doctor dispense** (doctors who bought), each doctor with the hospital they work at under the name when the CRM knows it, this month's orders and value, the year's, and what is still pending (`/api/headquarters/:seat/doctors`). **Press a doctor**: a window with orders from them, taken and pending, by way, and every order (date, number with its way, bought by, HQ, value, what happened, pending), newest first; this CRM's open to their page (`/api/headquarters/doctor?key=`). Pending: this CRM's invoices less what was paid; a Zoho order's invoices in the books, tied by its number. The table with the Zoho name column is gone. Hospitals show for few doctors: the copy rarely knows where a doctor works.
- 28 Nov (262), Aryan: "go on" to **Prescription Sales** (his plan: it counts both doctor ways; a guarantee letter is a referral's; no Zoho on a screen; the HQ the main thing). Four tiles: **Doctor referral** (the patients doctors sent, a guarantee letter's among them, with how much came by letter), **Doctor dispense** (what doctors bought, how many doctors), **Doctors prescribing** and **New doctors** (as the scorecards count them). **Each HQ this month**, highest first: the HQ big and who works it small, a bar of referral then dispense, each way's value and orders, its doctors and new doctors. **Top doctors** (90 days): the HQ and person they came through, the value by referral and by dispense, the last order; a press (a lead's) opens the doctor's whole history, the same window as Headquarters. The separate guarantee letters part is gone. The count by way is one with the Home's (`team/ways.ts` `waysOf`): the same totals on both (November on the copy: referral ₱3.87M with ₱414K by letter, dispense ₱2.05M).
- 28 Nov (263), Aryan: "what is the difference between the Home's data and Prescription Sales'? Don't they look repeated?", then "Yes, merge". **Prescription sales is merged into Headquarters**: it is off the menus of Javed (Country Mentor) and Honey (the Sales Coach leading the Rx CHCs). Headquarters gains, for this month, **Doctors prescribing** and **New doctors** (as the scorecards count them); each person's panel adds how many doctors wrote this month and how many were new; at the bottom, **Top doctors · all HQs** (90 days, by referral and by dispense, through which HQ; a press opens the doctor's whole history). The Home's Channels view no longer repeats the RX card: the Home's "How the orders came" and "Orders by person" already show the two ways and each HQ. An Rx CHC keeps **My prescriptions** (their own) and its card on their Home. Checked on the copy as Javed: 167 doctors wrote in November, 63 for the first time; TAFT (Marwin Dy) 34, 15 new.
- 28 Nov (264), Aryan: "work on the next": phase 4 of his plan, as he corrected it on 28 Nov ("do you think the Admin should make the HQs, not Javed?"). **Javed makes and changes his HQs on the Headquarters page.** Each channel has **New HQ**: its name, and who works it (or nobody yet); it is made like the channel's other HQs (the same job, its own sign-in ID). Pressing an HQ shows **Change person** (**Put someone in** when it is empty), **Rename**, and **Close HQ** when nobody works it. He can put in the people working his HQs (moving one leaves their old HQ empty) and sellers with no HQ now; someone from another head's team is moved by HR or the Admin first. Before saving, the form says what will happen: who steps out with no HQ, which HQ is left empty, and that the person signs in with the HQ's own ID from today (for example rx11) with their own password, because the sign-in ID goes with the HQ. Customers, doctors, orders and sales stay with the HQ, and the CRM keeps who worked it before. A closed HQ's customers and history stay under its name, and a new HQ of that name opens it again. Only the head of the box changes HQs (and the CEO and the Admin); Honey, the team lead, sees them but can't change them. The moves are the company tree's own, so the tree, the Home and the reports show the same. MD Telesales' two HQs stay ON SITE whoever works them. A renamed HQ keeps its place in the row; a new one comes last. Tried on a copy of the local data: MAKATI made with Marwin (TAFT left empty), Marwin back to TAFT, MAKATI renamed MAKATI CITY and closed; Rachelle and Jane swapped and back, both ON SITE throughout.
- 28 Nov (265), Aryan: "Start phase 5" (the HQ on every screen), one screen at a time. Javed's screens were opened as he sees them: the HQ was missing on Whole business, Collections, Doctors & patients, the Field visits pages and Attendance; Scorecards already show it, and Care groups and Business orders showed no seller. First, **Whole business** (My team): Who sold most, Stuck in your team, Team performance, the people's cards and a person's own page now show the HQ first (TAFT) with the person under it (Marwin Dy · rx11 · Rx CHC); a lead shows as before. The territory's Zoho-era name ("RX | TAFT", "B2C | Rachelle Upao") is gone from the page, and an empty seat in the stuck list reads "Rx CHC · TAFT". The same page serves every head, so the Hospital's leads see their sellers' HQs too (HOS | Makati → Makati). One rule names an HQ everywhere (`team/hq-name.ts`, server and web). Next, each on his word: Collections, Business orders, Field visits, Attendance, Doctors & patients.
- 28 Nov (266), Aryan: "Yes, Collections" (phase 5, the second screen). **Collections** shows under each customer the HQ it was sold from, then who sold it ("DAVAO · Meryanie Arcangel", "ON SITE · Mary Jane Viñas"). An order's HQ is its seat's; a Zoho invoice's is its customer's. A lead's own sale shows only the lead's name (Honey Cordero). Found while checking it, not changed: the list stops at the 300 oldest customers, and the total and the age boxes count only those. On Javed's "All" it says ₱10.7M, though RX Business alone owes ₱10.3M (219 customers) and MD Telesales ₱1.5M (126): about ₱1.1M of the newest unpaid invoices is left out. It also says "owed by 300 doctors", though 196 of them are patients. Put to Aryan before changing.
- 28 Nov (267), Aryan: "Yes, fix it" (the Collections total of 266). **Collections counts every customer who owes**: the total, the age boxes and the count in the header are every owing customer's, not only the 300 oldest. The list still opens with the 300 oldest (the most urgent), and "Show all" lists every one. The header says "customers" with the true count (it said "300 doctors", though most were patients). The CLIDP coach's biggest owers are picked from all of them too. On the copy, Javed's All: ₱11.8M owed by 345 customers (it said ₱10.7M by 300); Under 60 days ₱4.1M (it said ₱3.1M).
- 28 Nov (268), Aryan: "Yes, Business orders" (phase 5, the third screen). **Every order card shows the HQ it was placed from before the seller's name** ("TAFT · Marwin Dy", "ON SITE · Flor"): on Business orders, and on the same card in Management's, Finance's and Dispatch's queues (their table's column is "HQ · MedRep"). The HQ is the order's seat's; a lead's own order shows only the name. Javed's team has no order placed in this CRM on the copy yet (their history is Zoho's), so his page is empty; checked on a copy of the local data in Management's All orders.
- 28 Nov (269), Aryan: "Yes, Field visits" (phase 5, the fourth screen). **Every Field visits page names each person after their HQ** ("TAFT · Marwin Dy"): Team today (the list, the call champions, the calls to judge), Team visits (the person picker and each visit's "Emp name"), Approve tour plans (each MedRep and the plan's own page), Expenses to approve (the picker and each line), the team's customers (whose customer), the Visits report (and its search), Where the team is (and its search), and Today's places. A lead shows by name. One small list of each person's HQ in the team in view (`/api/team/hqs`) serves them all, so each page didn't need its own change on the server.
- 28 Nov (270), Aryan, angry, after the HQs went onto all eleven Field visits pages: "how many subsections are made in Field visits? Are this many needed? In how many is the data repeated, have you looked?" Seven repeated: Today's places and Where the team is showed the same thing; Approve tour plans and Expenses to approve were in Team today's "Waiting for you"; My own day was Team today's button; Team visits opened from Team today and the Visits report; Team's customers was Doctors & patients again; Call reports was a page of seven links, five of them other pages again (Team orders = Business orders; Calls to judge and Day reports = Team today; Call reports and Missed calls = Team visits). On "Yes, cut to 4", **Javed's Field visits is four pages**: Team today, Visits report, Where the team is (now with each person's places today under them: start, I'm here, close, stop, and the day's route) and Samples & gifts. Team today has one row of links to the rest (All visits, Tour plans, Expenses, Follow-ups, Call reports, Customers), and its "View all on map" now opens Where the team is. Nothing is lost; the pages stay at their addresses. The other heads' and Honey's menus keep their folders until he says.
- 28 Nov (271), Aryan, angry: "Honey's screen later: you can't get Javed's right"; "what is the difference between Team today and Where the team is?"; "on Where the team is only pressing the name opens it; once it opens there is no back button; pressing anywhere else on it doesn't open; it's like this in many places: the whole block should open its things". **Where the team is folded into Team today**: a person's row says when they are live, and pressing it offers "Where they are now" (their phone's place, the customer they are at) and "Their places today"; "Everyone on the map" in the Today panel opens the old page for all at once. **Javed's Field visits is three pages**: Team today, Visits report, Samples & gifts. **The back button** shows again on a person's visits and expenses (they were left out to draw their own, and never did). **A press anywhere on a block opens it**, not only its name: Everyone on the map's cards, the Visits report's rows, Samples & gifts' reps and doctors, Whole business's Team performance rows, Collections' customers; the rest as each screen comes.
- 28 Nov (272), Aryan: "go back to my plan in the memory and work by it. Go to Team numbers, look at all its sections, what repeats; look at the ones above too; what could come in, what could be better"; then "Yes, do it" to three pages with one number everywhere. Found: November's sales were ₱6M on Whole business, ₱5.9M on Sales performance and My KPIs, ₱0 on Targets; money owed ₱10.2M on Whole business, ₱11.8M on the Home and Collections; orders 0 on Whole business, 328 on the Home; the scores three times; the tree twice; Zoho-style names on Targets and Sales performance. **One number everywhere**: sales against a target are counted without VAT everywhere, as My KPIs, Sales performance and the hub do (this CRM's invoices and Zoho's): Whole business, the company tree on the Homes, the CEO's Home and overview, the channels' figures, and Targets (it counted only this CRM's invoices, with VAT, and said ₱0). What customers owe stays with VAT, and Whole business now counts Zoho's unpaid invoices by the customer's HQ, as Collections does; its orders placed count Zoho's orders too, as the Home does. On the copy every page says ₱5,918,979 sold of ₱12,650,527 (46.8%), ₱11.8M owed, 328 orders; TAFT ₱824K on Sales vs target, Headquarters and the tree. **Javed's Team numbers is three pages**: **Sales vs target** (new, laid out as the November sheet: each channel with its manager, each HQ with who works it, its target, sold, balance to do, today, %, the channel's and the team's totals; the team's figures on top; day by day; the medicines sold, Zoho's too; pressing an HQ opens its person's page, whose "‹ Sales vs target" goes back; "Set targets" opens Targets, "By week, by day, SKUs and customers billed" opens Sales performance), **Scorecards** and **Calls**. Whole business, Targets and Sales performance leave his menu and stay at their addresses.
- 28 Nov (273), Aryan: "Team numbers used to show so much data visually, it looked very good: why did you remove it? Bring it back." **Whole business is back, first in Javed's Team numbers** (with RX Business and MD Telesales under it), with all its pictures as he liked them: the team's tiles, day by day, orders right now, the tree, the teams, who sold most, team performance, everyone's cards, medicines sold, customers, time at each step. Then Sales vs target, Scorecards and Calls. It shows the same numbers as every other page now: ₱5.9M sold, 328 orders, ₱11.8M owed, and for this month the month's whole target against how much of the month is gone (47% of ₱12.7M, as My KPIs and Sales vs target; it showed the target shared out to the day, ₱11.8M); other days picked still share the target out over those days.
- 28 Nov (274), Aryan: "the CEO's Home shows the orders, which is at Management, which at Finance: you should have thought of showing it on Javed's Home"; "put My KPIs at the very top of the Home this time"; "put all the agents on all of Javed's screens; let them work in the background, watch them well; then make the plan yourself and put it in". **Javed's Home** now opens with **My KPIs**, then How the orders came, then **Orders right now** (the CEO's card, for his team: how many are open, at Management, with Finance, with Dispatch or on the road, on hold or sent back, the ring of where they stand and the time at each desk; it opens Business orders), then Orders by person and the rest. Six reviewers went over every screen in his menu (each looking only), for the plan that follows.
- 28 Nov (275), Aryan: "Yes, fix them" (what checking Javed's Home found). **My KPIs counts Zoho's orders and customers too**, as the rest of the Home does: **Orders raised** counts the month's Zoho orders (not void) with this CRM's, credited like Zoho's invoices (the seat's holder on the order's day); it said 0 beside the 328 of "How the orders came" and Whole business, and now says 328. **New customers** counts a Zoho invoice that is its customer's first invoice ever (with no order here before it); it said 0, now 88 (88 of the 293 customers who bought in November bought for the first time). Orders invoiced stays 329: invoices dated in November, one of them for an order placed before November. Orders held stays 0: Zoho has no hold, and no order here is held. Marwin Dy's own: 46 invoiced, 46 raised, 9 new. **People at risk** lists a person once with every team they coach (Honey: "Sales Coach · MD Telesales · RX Business"; she was there twice, once as "Sales Coach – RX Business"). Left as they are: "orders counted up to Nov 16" is true on this copy (its Zoho history ends on 16 Nov); the team tree names Honey on each channel's box and again as its manager, as asked on 22 Nov (the channel's manager on its box) and the tracker's levels.
- 28 Nov (276): **Doctors' accounts on Javed's Home** name each customer's HQ before the seller, as the rest of his Home does.
- 28 Nov (277), Aryan: "Business orders' tiles looked very ugly; like the premium tiles in Leads & Enquiries, the orders' tiles should be the same everywhere". **Every order tile now looks like a Leads & Enquiries tile**: the coloured initials square, the same finer text, the same lighter chips and the softer lift on hover; the lane cards too. Nothing on them was taken off. Checked side by side on the trial copy.
- 28 Nov (278), Aryan: "put all the agents on all of Javed's screens; then make the plan yourself and put it in" (274). **What the six reviewers found, put in**, one builder an area:
  - **Headquarters and Sales vs target**: an earlier month says its name ("sold in October"); the doctor window adds up (Other shown), says it covers every order since the first, opens a row pressed anywhere; an HQ with no doctor's order says so; the person's name opens their page with the way back; the open HQ stays open on coming back; the HQs keep the latest sheet's order.
  - **Field visits**: Team today's links open the right lists (Call reports, the team's Follow-ups, the month of the oldest tour plan waiting); a Visits report row opens that person's visits for the range shown; one way back on Visit plan by customer; the HQ before every person's name on the field pages; Team today leaves the one looking out of its counts; rows open when pressed anywhere.
  - **Whole business, Scorecards and Calls**: the tree's boxes HQ first; the people cards show everyone when a box holds only its lead; Who sold most and Scorecards rows open when pressed anywhere; a stuck person's score opens their own card and says the percent; each person once; Medicines sold counts invoices without VAT, Zoho's too, as Sales vs target; "New customers" there is now "Customers added", so it is not taken for My KPIs' new customers.
  - **Collections, Business orders, an order and Care groups**: the exact pesos on hover; past due in Collections' header; Show all kept on coming back; a plain word when no team order is in this CRM yet; paging keeps the Division; the HQ before the MedRep on an order; Care groups' names HQ first, whole rows open.
  - **Javed's Home**: the biggest owers are the real biggest (every customer who owes, not the oldest 300), each by its HQ; People at risk once a person, HQ first; rows open when pressed anywhere and their pages come back to the Home; Orders right now says how many wait for a decision, the oldest and how many are late; My KPIs moves with the Home's month.
  - **Attendance, leave, Speed, customers, doctors, medicines**: each person after their HQ; "1 day", "1 person"; a customer shows its HQ and is under whoever holds that HQ's seat today; doctors are found by their PRC number, shown on their cards; the Money card keeps Statement and Change terms without repeating Their buying's figures; Promos running counts the medicines with a running offer.
  Checked: all 916 API tests and 51 web tests pass; every page in Javed's menu and the pages they lead to (18) open on the local copy with no error and no failed call. The questions the reviewers found are 43–51 in section 13.
- 28 Nov (279): **A head's page titles say what his menu says**: Javed's Whole business (it said "My team") and Doctors & patients (it said "Customers"), as Business orders already did; each other head's the same way (B2B's Accounts, Hospital's Whole division and Division orders).
- 28 Nov (280), Aryan: "how many times have I told you: delete all the data there is; we will put the data in properly later" (as on 26 and 27 Nov). **On this computer the data is emptied** (`apps/api/scripts/empty-data.ts`: every table named as staying or going, the going ones emptied in one step; checks first, `--apply` writes; the copy before is `.data/pg.before-empty-2026-11-28`): 2.1 million rows gone, among them every order, bill, payment and return, every customer and doctor, Zoho's history (sales and Books), visits, calls, care groups, tenders, attendance, leave, scores, notifications, chats, and the 12 leads (the demo's, made by the demo people on 15-16 Nov, all lost). **Kept**: the people and their sign-ins, seats, HQs and teams, HR's records, the targets, the medicines with prices, offers and the stock on the shelves (with its log, batches, suppliers, warehouses, purchases), Books' accounts and tax setup, holidays, settings, the number series, the connected pages and mail. All 19 data checks fine before and after. The local server no longer makes demo data when it starts (SEED_DEMO off for `crmnew-api` in `.claude/launch.json`: with the tables empty it would have made them again). The live server is untouched: its real Leads & Enquiries stay, the rest on Aryan's word after a backup.
- 28 Nov (281), Aryan: "Javed has two teams: one goes to the hospitals, the other sits in the office at the computer and processes the orders from Facebook Messenger and the website. MD Telesales' Mary Jane and Rachelle do the Online desk's work; doctor dispense and doctor referral are not theirs" (16.3). Their own screen was already the Online desk (Leads & enquiries, Inbox, With PAP, Refills due, My orders, Patients, My numbers; New lead). **On Javed's Headquarters an ON SITE HQ shows the Online desk, not doctors**: pressing Rachelle or Mary Jane shows the month's enquiries and website orders they took (each counted for whoever worked the HQ on the day it came in), how many became orders, are open or were lost, how many wait for a reply now, where they came from (Messenger, the websites, calls…) and the latest, an ordered one opening its order (`/api/headquarters/:seat/online`, a test beside the HQ's). The page and the channel's line say so ("Press a person to see their enquiries"). Still showing doctors' ways for them, next on his word: the Home's Orders by person (Referral, Dispense columns on their rows).
- 28 Nov (282), Aryan: "align the Prescription business's MedReps' screens; press every button first, then plan"; "by URO I meant the organisation chart (URO, Bone Care), which I removed: the hierarchy is on the Headquarters now"; "the towns inside TAFT: hard-coded, or can I set them?". **Walked** every page and button of an Rx MedRep (Marwin Dy, TAFT) on a copy of the local data, a test doctor, order, field day and visit included; **the plan is section 31** (how the data reaches Javed, how a MedRep's area follows the HQ, six things to fix, four repeats, the order of work) with questions 52-54. **The old chart's last trace removed**: the empty "Uro & Onco Care" channel row (migration 0171, only when nothing points at it). Answer on the towns: the HQs are Javed's to make on Headquarters; the order form's Headquarter list and the towns inside an HQ are not on any screen yet (section 31, 1 and question 54).
- 28 Nov (283), Aryan: "Yes, start" (section 31, step 1). **An RX Business order takes its MedRep's own HQ**: the New order form's General part shows "Headquarter: TAFT · yours" (a lead ordering for a MedRep: theirs), no Sub-division (it said "MD Telesales", now the Online desk) and no pick list (the old hub's places, written in the code, are gone); the server writes the MedRep's HQ whatever an older page sends, and no Sub-division; an order the Admin books across Divisions keeps the HQ typed. Management's step shows no Sub-division for RX Business. The form's top line says "TAFT · Marwin Dy", not "Marwin Dy · RX | TAFT". **Source**: for RX Business the doctor's two ways come first, in the words of Javed's screens ("Doctor dispense: the doctor buys", "Doctor referral: a patient the doctor sent"), every other source still in the list; a referral with no doctor named says it shows on no doctor's list (not required: question 53). The server reads the doctors' channel (RX) as RX Business, as the sign-in does, so an Rx MedRep's order counts for their own Division. Checked on the copy as Marwin: the order reads "RX Business · HQ TAFT"; tests: a MedRep's order is TAFT's whatever the form sends.
- 28 Nov (284), Aryan: "Yes, step 2" (section 31). **An Rx MedRep's My prescriptions shows their HQ's two doctor lists, the very ones their head sees when he presses the HQ on Headquarters**: "TAFT · my doctors", Doctor referral (the doctors who sent patients) and Doctor dispense (those who bought), each doctor with the month's and the last 12 months' orders and value and what is still pending, the orders with no doctor named at the foot; a doctor pressed opens all their orders through the HQ (date, order, way, who bought, value, what happened, pending), each order opening. It takes the place of the page's "Top doctors" for a MedRep (every doctor it named is in the two lists); a lead's Prescription sales keeps the top doctors of all HQs. A MedRep reads only their own HQ's doctors and orders (`/api/headquarters/mine/doctors`; another HQ is "not found"). Checked on the copy as Marwin: Dr. Walk Test under Doctor dispense, 2 orders, ₱40K, the same as Javed's TAFT.
- 28 Nov (285), Aryan: "Yes, step 3" (section 31). **An Rx CHC's Home without its repeats**: the second "My KPIs" card (the playbook scorecard) is one line under My KPIs, "My score · November 12/55 · Watch · Open", the whole line opening My score; "My orders" and the separate "Orders · Today" card are one box, the period's orders listed inside it; and the Home has **one period**: the orders follow what My KPIs shows (today, yesterday, a picked day, this month or a month gone by: "My orders · October 2026", its new customers too), so the orders box has no picker of its own. The top line says "TAFT", not "RX | TAFT". Only the Rx CHCs' Home changed (one team at a time): a Hospital CHC's is as it was. The orders' figures read a month gone by when asked (`/api/orders/kpis?month=`). Checked on the copy as Marwin (today, this month, October) and as a Hospital CHC (unchanged). Seen with orders in, for the next step: the Home's prescriptions card (referral and dispense, top doctors) repeats My prescriptions; "My orders right now" repeats the orders box's waiting counts; "November by Division" always says only RX Business for an Rx CHC.
- 28 Nov (286), Aryan: "Yes, step 4" (section 31). **An Rx CHC's doctors are on one page**: the Home's "See all" (My customers, Doctors) and My day's "KOLs" tile open My doctors (the tiers, visits, last order and refill, the area's doctors not listed yet); the Home's "See all" on Hospitals or Patients opens All my customers on that tab. The third list ("My doctors · your area", /my/area) is no longer on an Rx CHC's way; All my customers keeps everyone (hospitals, KOLs, KBLs, patients) with their orders, what they owe and the best time to go, and each doctor's page keeps all of it. Correction: there were three doctor pages, not four (My day's KOLs tile is All my customers' KOLs tab). Only the Rx CHCs changed: a Hospital CHC's KOLs tile opens as before. Checked on the copy as Marwin and as a Hospital CHC.
- 28 Nov (287), Aryan: "Yes, step 5" (section 31, the last step). **Names by their HQ**: Sales performance names each seller "TAFT · Marwin Dy" (it said the hub's "RX | Marwin Dy"; one tied to no HQ keeps the hub's words), for everyone who opens it; the "working with" lists of Start working, a visit and the tour plan say "NCL · Gienel Carlos" (a lead, Honey, by name alone). **The small faults**: the Home's Cancelled tile opens My orders' new Cancelled tab (it opened every order); My score says "TAFT · Rx CHC · Rx CHC Play Book" (Rx CHC once); My doctors counts a doctor's order from the moment it is placed, by its day, not only once invoiced ("No order yet" beside an order waiting at Management), as Zoho's history already counted. Checked on the copy as Marwin; tests: My doctors and the Cancelled tab. Section 31's five steps are done; questions 52-54 still wait.
- 28 Nov (288), Aryan: "I never understood care groups; not needed, remove it"; "on a referral order the doctor's name must be put"; yes to Javed setting the towns inside each HQ; "the edit options on Javed's screen, the HQs' names and so on: keep all of that apart"; "yes, clear" the Rx Home's three leftovers (questions 52-54 answered). **Care groups are off every screen**: the Rx CHC's "Patient care groups", MD Telesales', the Sales Coach's and the Country Mentor's menus, the CEO's list, the Homes' cards (the Rx CHC's, the MD Telesales' and the coach's waiting groups, the Country Mentor's glance), the page itself; what was kept on them stays in the database, nothing deleted. **A referral names its doctor**: on the order form the field says "Doctor who sent them *" and the order waits for it ("Missing: The doctor who sent them"); the server refuses a referral with no doctor when it is placed and when its MedRep fixes it (Management's change of the lines keeps the order's doctor as it is). **Edit HQs, apart from Headquarters**: Headquarters only shows (pressing a person shows their doctors or enquiries, no buttons); an "Edit HQs" button opens its own page, each channel's HQs in a table (who works it and since when, the towns it covers, the sign-in ID) with New HQ, Change person, Rename, **Towns** and Close HQ; the head of the channel, the CEO and the Admin change them, a team lead doesn't see the button. **An HQ's towns** (`/api/headquarters/:id/towns`, each once, forty at most): a customer added from one of them by someone with no HQ (the Admin, Management) falls in that HQ when no other HQ names the town (the window says when a town is in another HQ too); the HQ's MedRep gets them first when they start the day. **The Rx Home's leftovers**: the prescriptions card is one line, "My prescriptions · this month: Doctor referral ₱0 · Doctor dispense ₱40K · Open", the whole line opening My prescriptions; "My orders right now" and "November by Division" are off an Rx CHC's Home (their orders waiting are in My orders and its tabs; all their orders are RX Business). Checked on the copy as Marwin and as Javed (TAFT's towns Manila, Malate, Ermita).
- 28 Nov (289), Aryan: "Yes, fix it" (Javed's Home, Orders by person, PLAN 281's last open point). **The Online desk's HQs have no doctor's way on Javed's Home**: in Orders by person the field HQs come first with Referral, Dispense and Others; then a line "Online desk · orders from Messenger and the websites" and the ON SITE HQs (Mary Jane, Rachelle) under it, their orders and value and, in place of the three doctor columns, where their orders came from (Messenger 2 · 2MG website 1, from the enquiry each order was made from; an order with no enquiry by its Source). In the month's ways (How the orders came) an Online desk HQ's order counts among the rest as "Online desk", never as a referral or a dispense, whatever its Source said. Checked on the copy as Javed; a test: an ON SITE HQ's order from a Messenger enquiry is the Online desk's, by Messenger.
- 28 Nov (290), Aryan, angry: "you are not aligned at all; check it yourself: MD Telesales has Towns; they work in the office"; then, as I began renaming the boxes and making MD Telesales a sub-division: "is your brain thick? I sent you the photo: Javed, under him 2 businesses, RX Business and MD Telesales; why are you changing names? what are you doing with Division and Sub-division?". **The renames and the Division change were undone** (they were only on the test copy and in unsaved code; localhost's names never changed). **The master is section 32, as the photo**. Every page and button of Mary Jane (MD Telesales), Honey and Javed pressed again on the copy, an enquiry included, against it; fixed: **no towns for an MD Telesales HQ** (Edit HQs says "The office (Online desk)", no Towns button; the server refuses); **the field pages' team switch leaves MD Telesales out** (Team today, Visits report, tour plans, expenses, the team's customers, call reports, where the team is: it has no field); **Honey's Home** says "Sales Coach · RX Business and MD Telesales" (it said "MD Telesales and B2C"); **Targets** names each HQ in a word ("rx11 · TAFT", "online1 · ON SITE", not "RX | TAFT", "B2C | Mary Jane Vinas"); **the Online desk's Refills due** has no Visits column; **an MD Telesales order's HQ is its person's own, ON SITE** as the photo (it said the hub's "B2C"). Found aligned: Mary Jane's Home (enquiries waiting, replies in 15 minutes, refills, orders), Leads & enquiries and an enquiry's road (Messenger → papers → quote → order → delivery → payment), her score (B2C CHC card), Honey's and Javed's Team today (11 field people, the Online desk not among them), Sales vs target, Scorecards, Attendance, Headquarters (MD Telesales' HQs show the Online desk).
- 28 Nov (291), Aryan, with another AI's (Codex's) review of Javed's business: "continue the work it found". Each finding checked in the code and fixed, then pressed on the copy: **Headquarters**: the Online desk HQ's enquiries shown once (twice before); a guarantee letter's order counts on its referring doctor's figures (as a referral's); an Online desk order never enters the field doctors' rankings (Prescription sales counts the field HQs' doctors only). **Edit HQs**: making an HQ with a closed HQ's name opens **the same HQ** again (its orders, targets, doctors' list and sign-in ID come back with its customers; a new one was made before); its sign-in ID is its own again unless another HQ took it meanwhile. **Business orders / Team orders**: the empty screen no longer names the old system. **Marwin (Rx CHC)**: New order has one Back (it had two); **Hand to PAP asks "Doctor who sent them"** (filled with the doctor picked on the order; needed for an Rx CHC, as a guarantee letter's patient is a doctor's referral; not asked of the Online desk); the PAP case shows "Sent by Dr. …" and the order PAP places from it names that doctor (migration 0172), so it counts on the HQ's referral list; a guarantee letter's order counts as a referral on every doctor list (Headquarters, Prescription sales) as on Orders by person, whatever its Source says. A patient's order still needs the prescription with no "why there is none" (Aryan's rule, 17 Nov: the review's point was from my prompt's wording, now corrected). **My doctors**: the whole row opens the doctor. **Home**: each order figure opens exactly the orders it counted (the day or month, the statuses), with "Show all my orders". **Mary Jane (Online desk)**: each figure on her Home opens what it counted: enquiries waiting for a reply (hers or nobody's), new prospects, quoted not ordered, refills (due now first), cancelled orders, With Management or Finance and Packing or on the way (her own orders, those statuses), each list saying so with "Show all"; her case page has one "Case details" (an "Edit details" opened the same box); **a patient made from an enquiry joins the seller's HQ** (hers: ON SITE; a patient handed to PAP by Marwin: TAFT), as a customer added by hand does (it had no HQ). Checked: all API and web tests; on the copy as Mary Jane (enquiry → order → patient in her ON SITE HQ; every Home figure pressed), Marwin (Guarantee letter → Hand to PAP with the doctor → the case says who sent them) and Javed (new HQ rx12 closed and made again: the same HQ, rx12). Local, not pushed.
- 28 Nov (292), Aryan: "don't put it on me; I told you many times: go to a screen and press each thing, and see the whole too, as much is linked; now check everything again as I told you". **Every screen of Marwin (Rx CHC), Mary Jane (Online desk), Honey and Javed pressed on the copy with test work in every stage**: Marwin's visit closed with an order placed from it, a dispense order and a referral order (a new patient, Dr. Walk Test named), a guarantee-letter patient handed to PAP and ordered by PAP; Management, Finance and Dispatch moved them on (one delivered); Mary Jane's enquiry ordered and approved. **Each number followed across the linked screens and found the same**: TAFT ₱310.69 sold (3 invoices) on Marwin's Home, My prescriptions, Honey's and Javed's Home, Headquarters, Sales vs target, Targets; ON SITE ₱215.59; the team ₱526.28; referral ₱276 (2 orders, the letter's among them) and dispense ₱40K (3) on every doctor list; the open orders by desk; Collections ₱276; one visit; the scores. **Fixed:** an Rx CHC's **guarantee letters counted** on their Home (PAP applications) and score (PAP) from the patients they handed to PAP (they read 0: only cases assigned to them counted, and every one is PAP's since 22 Nov; Marwin's card went 12 → 22 of 55); **Log the call** on the Home's route opens today's visit to that doctor on My day, the doctor ticked (it opened the list of past calls), or the visit already made today; a visit's **Close the call** says what is still to answer when it stays grey; the order's **confirm window** names the doctor ("Sent by") and the reason for no prescription; a seller's order card says **"Finance is checking it, then Dispatch"** (it said Finance makes the invoice, made when Management approves); All my customers: a patient's card says **Patient once**, and the list's heading names the tab picked ("Patients (2)", it said "All"); **With PAP**, empty, tells a seller how to hand a patient over (it pointed to a New PAP case button only PAP has); **Refills due** names each HQ in a word ("TAFT", it said "RX | TAFT"). **For Aryan:** a guarantee letter's order shows HQ "Telesales" (the hub's rule for a letter's order) where his HQ model would show the seller's HQ (TAFT); and a doctor's own page shows only what the doctor bought, not the patients the doctor sent (Headquarters and My prescriptions show both). Checked: all API and web tests; each fix on the copy. Local, not pushed.
- 28 Nov (293), Aryan: "Yes, show TAFT" (asked: a guarantee letter's order showed the hub's HQ "Telesales"). **A guarantee letter's order in RX Business and MD Telesales has its seller's own HQ**: an Rx CHC's patient that PAP orders shows TAFT, an Online desk agent's ON SITE, on the order and on the order form (it said Telesales). The Sub-division stays the hub's (Telesales; RX Business has none), and the hospital team's letters keep the hub's Telesales / Telesales (their orders have no HQ of their own yet). Orders placed before keep what they show. Checked: the Division test; on the copy, Marwin's patient handed to PAP and ordered by PAP (2MG-500036: TAFT, Marwin, Dr. Walk Test) and Marwin's order form with Guarantee letter picked (TAFT · yours). Local, not pushed.
- 28 Nov (294), Aryan: "Check on phone size". **Marwin's, Mary Jane's, Javed's and Honey's screens opened at a phone's size (375 wide) on the copy**, each page checked for anything pushed off the screen. Fixed: **the Home's orders list** keeps the customer's name in sight (the order number goes under it on a phone; the step's name wraps under the amount; the name had no room, one row showed none); **the day's invoices** (My KPIs) are one line each on a phone with the amount in sight (the table pushed it off the screen); **My doctors** is one card a doctor on a phone, its Tier buttons in reach (the table broke the names over three lines and hid the buttons); **Orders by person** (Javed's and Honey's Home) is one block an HQ on a phone, the ways and the open orders in sight (the table hid them to the side); the phone's bottom bar names **Leads**, **Business** and **Team** in a word (they were cut: "Leads & e…", "Whole bu…"; the menus keep their names). Found fine: the order form (its two-column parts, as Aryan asked on 23 Nov, cut a long pick's words in the box), My day, a visit, All my customers, a customer's page, My orders, the PAP case and the enquiry's page, Mary Jane's Home, My score, Sales performance (a report table that slides), Headquarters (its HQs a chart that slides, as the photo). Checked: the screen tests (the Online desk's menu snapshot has the short name). Local, not pushed.
- 28 Nov (295), Aryan, on Javed's screens: "are you visiting screens blindly? Ask for Person / Region / Area: did you test where it goes?"; "the Country Mentor can also go to the field himself and bring an order, a hospital, anything: where will you add it, how will you count it?"; then "His own line"; and "work on the 11 points too". **Ask for** pressed and followed on the copy: a person, a region and an area each go to the CEO (To decide: "Asks for people, regions, areas"; Teams & people → Asks for people: Approve or Decline with why), and Javed sees each answer in the Ask box ("What you asked before"). Fixed: his To decide line "Your asks for people" opened the company's teams page, which a lead may not open; it opens the Ask box. Noted for Aryan: "An area" asks the CEO for what Edit HQs lets Javed make himself. **A head's own work is his own line** (Aryan: "His own line"): a customer a lead or head adds stays theirs (no HQ; Javed's hospital fell in the Hospital team's HQ by its town); a lead's own orders are a line "Own work · Javed Shaikh" on Orders by person, Sales vs target and Headquarters, in their totals, so every screen's sold is the Home's; his own field day and visits show on Team today, the Visits report and the field figures (they left the one looking out). Targets lists the people whose targets he sets, so not his own line. **Javed's Home, his plan's 11 points:** under My KPIs a row of five numbers, each opening its page (what a day is needed to reach the target, doctors prescribing, field visits, Online desk enquiries, money owed); Orders by person has each HQ's sold against target (a bar in the pace's colour); the team chart opens readable (as wide as the space, from the top; Fit shows all; it opened at a third); People at risk shows the five lowest, the rest on Scorecards; Headquarters' HQ boxes show the share of target and the doctors who wrote this month; new cards: the last six months by way (referral, dispense, Online desk, others), the doctors (prescribing this month and last, new, came back, and who ordered last month and not yet this month), the field this month (each person's visits, a day, seen as their class asks, the tour plan), the Online desk's month (enquiries, first replies within 15 minutes, orders, open, lost and why, waiting now), the guarantee letters of the team's patients (readying, waiting for the letter, letter in, ordered, billed and still due from the agencies), and the patients' refills by HQ (late, at risk, lost). Checked on the copy as Javed; the tests. Local, not pushed.
- 28 Nov (296), Aryan: "run the agents so the work comes out good". **Tests written for the new numbers on Javed's Home** (the six months, the doctors, the Online desk's month, the guarantee letters, each HQ's target and doctors, and a head's own line on every page), and three gaps they found fixed: **a head's own line counts Zoho's orders on their seat too** (Orders by person left them out, so its lines did not add up to the month); **a team with no HQ of its own still shows its head's own sales** on Sales vs target and Headquarters (both pages showed nothing); **a patient a team lead or a head hands to PAP or the Online desk stays in their own line** (it fell in whichever HQ's towns name the patient's city, as their own customers did before 295). **Working with** (a day's and a visit's): a head is offered everyone under him (Javed had the other heads and none of his MedReps, who report to Honey) and a MedRep the leads above them (Marwin: Honey, then Javed), so a ride-along is said from either side; and **a head's own visit with one of his people on it counts a day "worked beside their people"** on his card (Javed rode with Marwin: his card said 0 days, it says 1). **Score cards** say "Interim, until HR publishes this card" and "Not counted yet: the CRM has no formulary tracker" (they showed the plan's numbers: "(PLAN 23)", "Phase 5"). Checked: all API and web tests; on the copy as Javed: own work ₱166.60 and the same ₱692.88 on Headquarters and Sales vs target; a visit to Dr. Walk Test with Marwin closed, his card's day beside his people 0 → 1. Local, not pushed.
- 28 Nov (297), Aryan: "check everything properly; this is exactly where things went wrong before". **A second fresh-eyes walk of every screen of Javed's** (about 480 presses at 1366 wide, every number followed to the list it opens) found 47 points; four helpers fixed them, each pressing its fixes on the copy, and I pressed each group's main fixes again. **One number everywhere:** Targets counts Javed's own ₱167 (₱693 sold, ₱40.9K placed, ₱12.6M to go, as on the Home, Sales vs target and Whole business); the team charts count each person once (15: Honey's two seats once, the head every month); Sales performance's balance to do is Sales vs target's (₱12,649,834); Whole business's customers by kind add up to the orders placed (patients 4, doctors 3, hospitals 1); a customer's own page counts what they owe as the list, Collections and the Home do (cash on delivery once delivered, 15 Nov; a guarantee letter's money is the agency's, 26 Nov); Team today's attendance counts as Who's working does (Marwin 8 absent, not the days before he joined or the holidays); Low on stock lists what its tile counts; order 2MG-500032 shows it waiting at Finance (an Online desk order goes to Finance since 18 Nov); the field's lists leave out the Online desk's customers; Where the team is lists whom Team today lists; Javed's own page counts his own customers; the refills page names the box he leads (it said "3 teams"). **Each press goes where it should:** the Home's cards open wherever pressed and each count opens what it counted (a desk's count its orders; Online desk enquiries a new list of those enquiries, with its tabs and a way back; a person in Field this month their visits; a month of the last six its Home; People at risk the 14 on Scorecards); Team today → a person → View orders opens only theirs; New order on a person's page starts as theirs (TAFT · Marwin Dy · theirs); the Company tree's own box opens Whole business; a person's page goes back to where it was opened from, and its Previous / Next walk that page's list (from Orders by person: 1 of 14); Business orders forgets the Division when the team changes; the top bar's "Heads" asks before signing out. **Words:** a lead has no HQ on Targets (Honey: Sales Coach, not ON SITE); HQs, not territories, and no Zoho note on the tree; "Low scores" (it said "Stuck in your team"); "15 people in 2 teams"; a box with only a lead's own work has no total of its own; the PAP desk is named PAP on an order's timeline; Calls names who called; page titles say what their tiles say ("Doctors (KOLs)", "Drugstores, distributors (KBLs)", "Patients' refills"); each "none" said once; plural words ("1 order", "1 person"); October's Home speaks of October. **For Aryan** (asked, not changed): whether Management's approval of "Customer & licence" on an order marks the new customer checked; the Home's five numbers repeating its cards; Whole business's people in four lists; the team chart readable or all of it; Speed's office hours against the Home's clock; whether a head opens his people's guarantee-letter cases; whether customers a head added before 295 move to his own line; how "New customers" counts (added this month, or a first order invoiced); "2 teams" or "2 businesses". The helpers' ideas for the flow and the buttons' places are the next step, before and after on the copy. Checked: all API and screen tests; each fix pressed on the copy. Local, not pushed.
- 28 Nov (298), Aryan: "why didn't you change the buttons' places or the flow? … you could have improved the flow more", then "Yes, start", and "the helpers must know what the others change: an earlier round broke things". **The flow and the buttons' places on Javed's screens**, by three helpers, each told where its screens meet the others' (the links and parameters that must keep working), each change pressed on the copy with a picture before and after, then the data followed end to end. Nothing removed, no number changed. **Home:** "Orders right now" right under the five numbers (its "open" opens Business orders' new "Open now", the same 7); the visits list opens on all kinds (a hospital visit was hidden behind the doctors' tab); "Refills due" (patients) in his menu; Score questions' Answer lands on the questions. **Team today:** each row shows the month's absences (as Who's working counts them); a person's details have "New order for them". **A person's page:** the orders and customers tabs right under the six tiles, and each tile opens what it counts (They owe: the customers who owe, the same ₱). **Whole business:** the team table under the six figures; Customers by kind opens Doctors & patients on that kind. **Headquarters:** "Who wrote this month", the prescribing doctors by name (it took pressing up to 11 HQs); a "Page →" under each person. **Sales vs target / Targets:** "Set targets" at the top; a way back to Sales vs target; one Save for a person's target and counts. **Order form (leads and heads):** "Whose order is it?" first (a MedRep's form unchanged). **Business orders:** an "Open now" tab and a pick of whose orders. **Collections:** a line for cash on delivery on its way, apart from what is owed (no rule changed). **Doctors & patients:** the kinds as tabs; the month's tiles open their customers. **Calls (a lead's):** the team's calls first, Log a call behind a button; a day's count opens that day's calls. **Sales performance:** a row opens the person's page; Sales calls' row opens their calls. **Followed end to end on the copy:** an order placed for Marwin from Team today moved every count by one (the Home's open and At Management, Open now, Orders by person, his page, the whose pick) and cancelling it put them back (it stays under Cancelled); his target is one figure on Targets, Sales vs target and his page; the kinds on Whole business equal Doctors & patients' tabs. Checked: all API and screen tests. Local, not pushed.
- 28–29 Nov (299), Aryan, after the flow pass: "you did only this much? shame", then "use as many helpers and tokens as you need; I want visible results, no compromise", and, shown the design, "Needs you today" first. **Javed's Home is a dashboard** (team/head-home.tsx): on top "Needs you today", four boxes each opening its list (orders stuck now, with each desk's count; HQs far behind on target, with the three with most to go; the field today; enquiries waiting), then "Stopped now" when an order is on hold or sent back; under it six tabs, the five numbers plus Team (Sales: My KPIs first, how the month's orders came, six months, time at each desk; Doctors; Field; Online desk; Money: owed by age, biggest owers, guarantee letters; Team: people at risk, score questions, Orders by person, the team chart as before). The tab rides in the address and Back returns to it; no card repeats its tab's number; nothing removed. From 6.5 screens to about 3 for the Sales tab. Every number equal to the old Home's and to the list it opens (103 presses). Other heads' and leads' Homes unchanged. Local, not pushed.
- 29 Nov (300), Aryan: "Yes, start" (the MedReps' screens), "Yes, count both". **Marwin's screens (an Rx CHC's), walked, designed and rebuilt.** Three fresh walks pressed every screen at phone and computer size and followed each number into Honey's and Javed's (about 67 faults); a designer drew the new screens with the copy's real numbers; four builders, each told where its screens meet the others', built them and fixed the faults; then followed end to end (a day, orders placed and cancelled, a guarantee-letter case). **Rules:** a doctor is one record (his PRC; two doctors of one name are two everywhere: his lists, Headquarters, Javed's Doctors card, the score); **"count both"** (Aryan): the patients a doctor sends count with what he buys for his last order, refill and the "no order this month" light (who is on the route); a refill day set by hand wins. **My day:** today's route first (each doctor with why: refill due, no order this month, behind on visits), the day, small tiles with their pages' numbers and words, KBLs and Hospitals behind More (5 phone screens → 1.6); the visit picker shows tier, visits and refill; a closed day offers tomorrow; an order from a visit answers its outcome. **Home:** the route, the ₱ a day to reach the target, the best next step for the score, his guarantee-letter patients with what the agencies owe, every My KPIs figure opening its list, To collect in Collections' boxes. **My doctors:** To chase, each doctor's month by way, the PRC, tiers by address. **My prescriptions:** placed · invoiced, doctors named and whole on a phone, "not paid yet", "Ordered", a doctor's window by the way pressed. **Orders:** the form starts from the customer's last order, the patient's ID has its place, cash on delivery needs no proof, one guarantee-letter hand-over, ± by a box; an order's page shows its steps and money once; cancelled orders say why, counted apart; the first placed day kept. **Customers:** a page shows each thing once, its Back goes where it came from, a doctor's hospital, a patient's guarantee-letter case and the doctor who sent him, phone calls counted; the search keeps every letter and finds people, invoices and PRCs; Collections one split; Sales performance for one MedRep shows his medicines and customers. **Field:** the week Monday–Sunday, own holidays, rejected expenses apart, tour plans ask before going half empty, Honey's approvals open on the month that waits; Messages answerable on a phone. "Head quarter" kept as the field's word. **For Aryan:** a doctor's page with the patients he sent; who calls patients for refills; tiers in the score; how "New customers" counts; a patient order at the Distributor price with no reason; a seller changing a letter's number on PAP's order; a MedRep withdrawing his waiting order; a day never stopped; an order from a visit starting on No PO / Doctor dispense; "Country Mentor" as an expense head; test items in samples and stock (afdsfsdftest and others); Sales performance's W1–W5 weeks. Checked: all API and screen tests. Local, not pushed.
- 29 Nov (301), Aryan, on the open questions: "you marked them right", with three changes (the team chart: "all 11 should show, or a See all option"; refills: "the Online desk's orders' refills go to the Online desk, the MedRep's to the MedRep"; a patient's price: "why the distributor price separately? any other price goes in Other price, and only there a reason must be written"), a new one ("did you put the refill option when creating an order?"; then "keep it manual, as the Online desk asks it, no rhythm; and a Next refill tab, as the Online desk has") and "we can change these as we go". **Built:** Management's approval of "Customer & licence" marks the new customer checked; Whole business folds the low scores into Team performance (Everyone / Low scores), every picture kept; "See all 13 HQs" on the team charts (11 RX and the 2 ON SITE), pressed again back to readable; how long orders wait counts office hours everywhere (Javed's Home, Honey's, Management's Home, the CEO's, as Speed: one rule); a head reads his people's guarantee-letter cases; a lead's or head's old own customers moved into his own line (migration 0174, a narrow rule: never a customer anyone else worked with), and a town change no longer pulls them into an HQ; "New customers" is a first invoiced order everywhere, "Customers added" where it counts added; a doctor's page shows the patients he sent (the same money as My prescriptions and Headquarters); refills on the list of whoever sold the last order (the Online desk's on theirs, a MedRep's on his); a doctor's tier decides his visits everywhere, the score's Field work too; a patient's order: the patient's price, or "Other price" with its reason (refused without, in the API too); only PAP changes a guarantee letter's number and amount; a MedRep withdraws his order while it waits for Management, with a reason (cancelled, nothing deleted); the order form asks "Follow-up · next refill" by hand in the Online desk's own words, and a "Next refills" tab lists whose refill is coming; Country Mentor off the MedReps' expense heads (leads and heads keep it); the test items archived and the non-medicines never a sample (migration 0175; archived items refused in any request). **Waiting for Aryan:** a day never stopped (tell him and Honey the next morning?); an order from a doctor's visit starting on "No PO · Doctor dispense"; about 28 more test-looking items; whether a team lead also reads the cases. Checked: all API (1,000) and screen tests; each pressed on the copy. Local, not pushed.
- 28 Nov (302), recorded by the bidding-side developer ("free the button as soon as the fetch finishes"): a portal's **Fetch now can be pressed again as soon as its fetch has finished**; before, it rested 10 minutes after every press (182). Only a press still waiting for its run holds the button (45 minutes at most); the status box still shows how the last fetch ended. Found on a laptop the same day: right after a fresh PS-PhilGEPS log-in (1:25 PM) the Sync said the session had ended, yet the card still says Connected; to look into. Checked: the tender tests (46), both typechecks.
- 28 Nov (303), recorded by the bidding-side developer ("the process box at the bottom right went away when I signed out; it should open again after I log in"): **the status box follows a running Fetch now on any page**, not only on the page that pressed it: after signing in again, or opened on another laptop, it shows the fetch running (and how it ended, for 10 minutes after the press) until a person closes it. The robot run on this computer also writes what it prints to `.data/robot.log`, to look at a failed Sync without the terminal. Checked: web typecheck.
- 28 Nov (304), recorded by the bidding-side developer ("most of these tenders say none of ours, which is impossible: we only fetch the tenders that have a molecule we offer"; "after fetching, the screen must reload by itself"): **Opportunities lists only the tenders asking for one of our medicines** (on the notice page or in its papers). PS-PhilGEPS's Bid Match holds everything the portal matched to the company's registered categories (vaccines, dialysis, antibiotics…): those now stay under Everything found. A PS-PhilGEPS tender whose page the robot has not read yet says **not read yet** instead of "none of ours" (the robot now hands in when it read each page, `page_read_at`). **The Tender finder refreshes itself**: every 15 seconds while a fetch runs (a person's or the hourly one) and for 3 minutes after, otherwise every minute; a notice's page every minute. Every fetch still reads all of Bid Match (765 tenders on 28 Nov). The local medicine list is 6 oncology molecules; whether the real list is longer is the bidding team's to say. Checked: tender tests (47, one new), hand-over tests, both typechecks.
- 29 Nov (305), Aryan, going to sleep: "run the full check across screens together, with more than one MedRep, because 11 MedReps will work together; check the whole Prescription business well; my team member also changed some things, they must not clash; then put it live". **The full check:** five checkers worked the practice copy at the same time: three MedReps (a day each: visits, an order from a visit, patients' orders with the refill set by hand, a patient handed to PAP, a withdrawn order), Mary Jane and Rachelle on the Online desk (enquiries to orders, cash on delivery and paid in advance, a lost one, a returning patient), PAP (papers, letter, order, claim, paid), the office road (27 orders taken from Management to delivered, 24 paid, with send-backs, holds, a cancel and its restore) and Javed, Honey and the CEO watching every figure; 13 sellers' morning pages were also opened all at once (each under a second). They pressed every button and followed each figure to every screen: about 75 faults. Five fixers, each with its own screens and a map of where their screens meet, fixed them; three re-checkers then pressed every fix again on the copy. **Fixed:** refills sit with whoever sold the last order and every list names that seller (Honey gets her teams' patients' refills); a phone typed with spaces is found; an Online desk agent's My orders are her own (the desk's on their own tab) and her Home's figures open their lists, with a box for an order on hold or sent back and "Needs you" clearing once a hold ends; a case shows the number's earlier orders; a patient is filed as he pays (cash on delivery, a letter's 60 days; migration 0176 re-files those a case filed "in advance" wrongly); money owed by one rule on every screen (advance pay not yet checked by Finance apart, the agencies' money named "The agency pays", a letter order not billed yet owing nothing); the cards say which papers are missing; waits in office hours on the order page too, written one way everywhere; no courier without a delivery address; "Delivered" where an order is delivered but not paid, "Completed" once paid; "Not checked yet" for a customer Management hasn't checked; Speed's slowest tenth never below the average; a patient's payment without the business fields; one company target (the target sheet's: two old demo MedReps' ₱450,000 left it); people counted once (Honey's two seats are one person); the head's own line inside his total and the grand total of the target sheet; the CEO's figures equal what they open (orders right now, enquiries with PAP's cases apart, supplier bills with the openings apart, channel rows adding up); the field today counts every visit of the day; a rest day, a holiday or leave isn't an absence; "seen enough" by one rule (the doctor's tier, else the visit class); a head opens his own day; NBD counts each customer once; a medicine named once everywhere ("AnnaGet 1mg"; Books and BIR keep their printed words); words ("1 day", "1 piece", "just now", Messenger, page titles as the menus say). **Brought in:** IT3's tender finder work (302–304). **Held for Aryan:** the finance branch (Finance in one workspace, payroll to the books, bank rules, money columns made wider; its migrations clash with ours and it changes the books). **The second round** (three re-checkers on the copy, then the fixers again): All orders has "Open now" (the CEO's "Orders right now" opens it); a desk's wait is the current stay on the order page too, and the CEO's oldest says "<1m in office hours" on evenings and weekends; a Finance hold stays unless it was for the missing proof (one-press reasons in Finance's hold window); a page that is out of date can't move an order ("has moved on: it is now with Finance. Look again."); heads read "Sent back to <seller>"; the All orders board says what the order page says; the medicine picker names a medicine once; the refills By seller has every column, so each line adds up to the seller's own list; Javed's menu has "Doctors to call"; the back label names the page by the link that fits; NBD finds a case's patient by the number; the company chart and "Working today" count the 110 people; the field box counts those due at work ("3 of 3 started · 8 on a rest day"); advance money waiting for Finance's check and the agencies' part named on the heads' money and a seat's page; the case's journey says Dispatch delivers and Finance records the money; the Leads chips count their tab. Questions 55–76. Checked: all API (1,046) and screen (98) tests, alone, both type checks and the web build; three rounds on the practice copy (the full check, the re-check, the last check), each fix pressed and its figures followed to every screen they reach. Left small: the head's "Own line" row on the refills page opens no list; one sent-back order's page runs two lines together.
- 29 Nov (306), Aryan's answers to questions 55–76 ("why ask questions that have logical answers?"): **days left** stay calendar days; **a head or team lead reads every case of his people** (Online desk and guarantee letters, read only: Javed, Honey), Javed's Online desk rows open the case; **work from home or official business isn't absent** (attendance is the punching machine's; Who's working, Team today and the CEO's "At work today" leave them out); **an enquiry the desk hands to PAP stays the desk's** (counted on Javed's Online desk tab and the CEO's enquiries; the agent's score keeps it); **refills**: each seller her own list ("My patients · Online desk"), Javed all of them with names; a refill order counts under the same customer; **holidays**: the CEO and the Admin mark them on the Holidays calendar (attendance, scores and the office-hours clock skip them); **a guarantee letter is one payment way** ("Guarantee letter · PCSO" where a way shows; no "the agency pays" lines; never late on a fixed day; the money comes when the agency pays); **Fhaye places no plain order** (PAP brings letter orders only; her score counts her own work: cases, letters, letter orders, claims sent and paid); **Finance's morning reminder** of advance money waiting for its check; **our own rider needs the address too**, and the Ship window fills the address and Dispatch may change it (written on the order); **"Customers to check"** one name everywhere; **a day left open ends by itself at midnight** (field days and desk starts; nobody told); **cash collected at the door** is "Cash with the rider: Finance records it", not the customer's overdue; a hand-typed case left at "New" counts as waiting; "Admin" no owner of enquiries; the **32 test items deleted** (migration 0177; one something real points at stays archived). Kept as built ("see it your way"): the Finance hold rule (only a hold for the missing proof ends on a new slip), NBD, the visit order's type.
- 29 Nov (307), Aryan, on the order page: "Timeline · Items · Payment · Dispatch · Documents repeat what is on the side; why?"; "Customer & licence at the bottom, Documents at the top: they go together; a customer has no licence"; "put the timeline at the bottom". **One place for each thing, for every viewer** (three rounds): no tabs box; the journey at the top is the one road (its stops open the parts); a desk's side holds only its own checks (Management: **Customer & papers** (one check for both: a patient "Prescription · ID", a doctor "PRC licence", a hospital "Licence · BIR papers"), Medicines & price, Stock; Finance its four; Dispatch and the seller none); the money, the medicines, the hold's reason and the customer's history each once; "Orders on this number" only the customer's other orders; **the timeline a closed bar at the bottom**; **the invoice opens right on the order** (as it prints, with its payments and PDF/Print; its number only there and on Finance's Invoices); Management's queue "x of 3"; "To pack" and "On the way" one name each; **a page opened before the order moved can't move it** ("has moved on: it is now with Finance. Look again."). Order and invoice numbers stay two (BIR's invoice series runs without gaps; some orders never get an invoice; a taken-back approval makes a new one), but the screens show the order's.
- 29 Nov (308), Aryan: "the whole Finance page is messed up, completely revamp it"; "the Due screen has big boxes above the data"; "I recorded less than the invoice and it asked nothing: the main thing of the business"; "Orders to approve, returns, refunds are all interlinked". **Record payment**: a smaller amount is named a part payment and confirmed ("the rest stays owed", or on a letter "the agency paid less: let the rest go"), more than owed refused (screen and server), "Paid" only when paid in full ("Part paid · ₱X left"; a let-go letter "Settled · ₱X let go"). **Finance rebuilt in the Invoices page's look** (approved shape): Orders to check (Prepaid a chip), **Money to collect** (every payment to come A to Z: tabs Late · Due now · With the rider · Not delivered yet, chips by way and agency, by order / customer / seller / team; replaces Due payments and Customers owe), **Money received** (every payment in by month; replaces Payments received), Invoices, Guarantee letters (the letters' own work, "Claim sent"), **Refunds & returns** one page (tabs in a return's order; each desk opens on its work), Bills to pay, Team figures; every old address lands on its new page; one owed figure everywhere (Invoices' still owed too).
- 29 Nov (309), the office pages' structure (a reviewer went through every Management, Finance and Dispatch page for things shown twice): Dispatch's Home without repeating boxes, a Guarantee letter chip, Packed and Shipped apart, its stock view without prices; Management's Home the queue itself; "Take orders / Stop taking orders" (not the top bar's Start my day); the way back without a repeated title; "Every seller" (the Admin no seller); every kind of customer counted; "All customers"; plain dates; Messages' Needs you only what still waits, one line per order; Speed's "placed to delivered" a real figure. **The MedRep's screens** (Aryan: "a new doctor must be addable when picking whom to visit; My doctors and My prescriptions, why two?; PAP patients in Doctors?; calls vs visits confuse"): **Add new doctor right in the visit picker** (PRC asked; Management checks him; ticked for today's visit), **My doctors one page** (Doctors | Prescriptions), "My patients with PAP" its own menu line, **visits are visits** (Visits, My visits, Visit a doctor, Visit reports, Visits to judge; a phone call is "Log a phone call" and never counts as a visit).
- 29 Nov (310), Aryan, seeing "Uro & Onco Care" on live: "if you removed it on local, why not on live? whatever changes on local must be done on live." HQ Phase 1 (256) and the data emptying (280) ran only on the local database. **One-time data steps** (`db/data-steps.ts`, migration 0179 `data_step`): a change to the data runs by itself once on every server when the update goes out (outcome kept; a failed one tried again; never stops the server). The first: **HQ Phase 1 on every server** (the old chart's boxes and the six people with no seat deleted, each Rx seat under RX Business with its HQ), tried on a copy of the data from before the local run: 4 boxes and 6 people gone, Angelica "RX Business · RX | KALAW". The data emptying on live waits for Aryan's yes. Checked: all API (1,098) and screen (200) tests, alone, both type checks, the web build; the order line A to Z on a copy; a last checker on the practice copy.
- 29 Nov (311), the last checker before live pressed today's work on the practice copy (Aryan's rules: "Paid" only when paid in full; one word for one thing; each figure = the list it opens). **Fixed:** a guarantee letter whose rest was let go reads **"Settled · ₱X let go"**, never "Paid", everywhere: the order (its Money box, the road's last stop, the timeline "Completed: delivered, settled: ₱X let go"), the customer's page (Paid apart from what was let go; its orders and invoices "Settled"), the PAP case, Money received, Guarantee letters, the printed invoice, Javed's Online desk tab, the customer's other orders. **A part payment one way: "Part paid · ₱X left"** (Money to collect, Money received, Invoices, the order's header, the customer's page, the case); an advance part "Part paid · ₱X left · Payment to check", its window saying what came and what is still to come. **Confirm payment** (paid in advance) warns of more than owed while typing, as Record payment. **Money to collect's tabs** Late · Due · Not due yet · With the rider · Not delivered yet, each order in one (a credit order not delivered is not "Due"); money not late is **"Not late"** where it is aged (By customer, the CEO's card, the statement, the B2B page). Finance's order page opens the invoice once. **Finance's "Send on the N with nothing found" takes only orders with nothing on any check, papers too**, and the server refuses one with something found (Finance opens it and sends it by itself). Management's and Finance's Needs you comes whole, so **a check's count is its list** (no Load more that loaded nothing). **"Customer remarks"** (needed on every order) is no longer a "MedRep's note" finding, which had marked every MedRep order on Medicines & price (left for Aryan on 23 Nov; logic answers it): the remarks show as written on Management's and Finance's cards. **Refunds & returns: each return on one tab** (a credited one with money to give back only on To give back; a Cancelled tab; All = the tabs added up). Dispatch's **Returns to check** and Management's **Returns to approve** counted on the menus. Dispatch names **free pieces** ("× 130 + 130 free"), the Pack window too; a delivery reads the order's live invoice only. The desks' Team figures take the step an order went to, never the step itself (two moves in one clock tick counted the wrong step). On a row whose own figure is what is left (Money to collect, Invoices, the customer's invoices) a part payment reads "Part paid", the amount not said twice. Checked: all 1,102 API tests (the files that ran out of time on a loaded machine run again alone), 214 screen tests, both type checks, the web build; the order line A to Z on a copy of the live-like data, 42 of 42; each fix pressed again on the practice copy.
- 29 Nov (312), a second checker pressed what the first hadn't reached (Money received, Guarantee letters, Bills, Team figures, a return kept as credit and one given back, Marwin's doctors and order page, Javed and Honey reading cases, the CEO's holidays): the letter's claim, the credit used and the money given back moved together on every page. **Fixed:** **money collected is money that came in**: the CEO's Collected card and the board (the CEO's and a lead's), the huddle and a person's report count what Money received calls "Money in" (they counted a customer's credit used and a letter's rest let go); the card's days rule the whole card, See all opens every payment of them and Open opens Money received on those days. **Credit kept is never "given back"**: Refunds & returns "Given back or kept as credit", each row as it is, the summary apart; the statement and the invoice say each line as it is. The order's Money box says where money beyond a return-lowered bill went (kept as credit, given back, still to give back); the customer's payments list it. **Bills to pay lists only bills still to pay** (a paid one showed when none was open), = the CEO's "Supplier bills unpaid", which now opens it. The next refill's "Set the day" only for whoever can set it (Javed and Honey saw it on PAP cases). The order page names the free pieces in the box; the stock column is off "The order as placed" (Management's stock check has it); Management's menu counts returns to credit. A PAP case names each person by what they are ("With PAP", "From MedRep …") with plain dates. Speed counts each person's own moves (Sarla 44 → 45, as her Team figures). Each amount said once on the Paid part. **Live:** the update went live (backup first); the one-time step removing the old teams stopped itself there, nothing written: 50 customers on live name one of the six people as who added them. Nothing with history is deleted, so **a person with history is archived, not deleted** (off every team, list and sign-in; the record kept, so the customers still say who added them); the rest go as before; a seat request in an old box goes up with its seats. Tried on the data from before the local run with that made true: done, 4 boxes gone, 5 people deleted, Kate Cagoyong archived with her 50 customers, Angelica "RX Business · RX | KALAW". It runs again by itself with the next update. Checked: all 1,115 API tests and the files changed after, 248 screen tests, both type checks, the web build, the order line A to Z (42 of 42).
- 29 Nov (313), Aryan: "a separate section for doctors, all of them, the relevant things on each one's bar; pressed, the MedRep sees everything about him: total bought, last visit, a new visit and orders from there, the patients he referred; some shift from referral to dispense and back, some do both: make it the master" (the design drawn with the copy's data, then "build it"). **My doctors is the list** (/rx/doctors): one bar a doctor (on his list, added by him, of his area, or bought through his HQ in 12 months): name, PRC, hospital (or "add hospital"), town; visits this month "2 of 4", last and next; this month's dispense and referral (patients sent); 12 months; how he buys now ("Both ways", "Dispense → Referral" when it changed from last month, "none in Nov"); flags only when true (refill due or late, buying dropped, not paid yet, with Finance, PAP patients, New); parts with counts (All · To see · Refill due · Buying dropped · Not paid yet · New · Not on my list), Way, search by name or PRC, Add new doctor; the whole bar opens him; a hold on the phone gives Visit, Call, Visits a month. It takes in the tier tiles, the two lists, To chase and the way windows; Prescriptions keeps its month report. **The doctor's page is the master** (/customers/<id> for a doctor): who he is, "Visits a month 4 · 2 · 1 · Off" (the seat's list as before: Tier 1/2/3 by its plain name; the score's rule unchanged) with "2 of 4 this month · next …"; Visit · Order (his clinic buys / a patient he sent / a letter patient handed to PAP: today's forms with the Source and the doctor set) · Log a phone call · More; what waits (on hold, with Finance); this month in four boxes; his buying by month, his clinic's and his patients' apart (a month opens its orders); one orders list with a way switch; the patients he sent; visits and calls in one timeline, samples; refill; money; medicines; papers. Each figure once and **Headquarters' own** (the same orders, by the doctor's record, over the HQs the viewer reads): Marwin's list = TAFT's dispense ₱45,681.66 and referral ₱55,650.68; Dr. Walk Test's page = his bar. "Tier" is gone from the route, the visit picker and the tour plan ("visits a month"). Decided by the rules, not asked: the score keeps tier-else-class; the Online desk's sales to his patients count where Headquarters counts them; "how he buys" is this month against last. Checked: the list's and the page's tests (each part's count = its list, figures = Headquarters'), all 1,122 API and 261 screen tests, both type checks, the web build, the order line A to Z; pressed as Marwin on the copy (the list, a part, a bar, back to My doctors, Order's three ways: the referral form opens with the doctor named).
- 29 Nov (314), on branch `feat/bigint-money`: **Bigger amounts (item 8b).** Migration `0189_bigint_money.sql` (renumbered after `main` 0180–0188) drops and recreates `book_entry`, `crm_entry`, and `sale_invoice` (preserving `net` from `0170`) around altering 34 `integer` centavo money columns to `bigint` (past ₱21.47M); `apps/api/src/finance/` & `points/service.ts` money `::int` casts updated to `::float8` and Zod caps widened to `100_000_000_000_00` (₱100B). Test: `bir/uat-sprint.test.ts` (₱30,000,000 invoice + payment + ₱22,000,000 bank_charges round-trips without overflow).
- 29 Nov (315), on branch `feat/finance-unify`: **Unified Finance workspace + Phase 2 automations (approved by Aryan, 28 Nov).** Redirected the 6 pure `/books/finance/*` duplicates to the CRM Finance screens; added the `Books` folder (`Books Home`, `Banking`, `Expenses`, `Manual journals`, `Chart of accounts`, `Reports`, `Transaction locking`) to the Finance desk sidebar; added `Attach file` upload to Books `DocView` (`books/doc.tsx`) and inline `CRM | Historical (Zoho)` tabs + `Record receipt / advance` on CRM Invoices & Payments. Added migration `0190_finance_automations.sql` (renumbered after `main` 0180–0188): (1) approved `field_expense` → Finance 1-click **MedRep reimbursements** payout (`finance/automations.ts`, `/finance/reimbursements`), (2) released HR `pay_run` → balanced **Payroll to Books GL** journal (`/finance/payroll`), and (3) **Bank rules** (`bank_rule`, `/api/books-bank/rules`) + `books/bank.tsx` UI flagging matching uncategorized statement lines. Tests: `finance/automations.test.ts` (3).
- 30 Nov (314), Aryan: "we used the hub plus Zoho; now we replace both, so nothing of Zoho stays inside: the software handles everything itself. The hub's Clients Directory had every patient in one place; ours keeps them under the doctor (dispensed, referred, in the history): make ours better." **Doctors & patients names each patient's doctor**: on the card and the table, "Referred by Dr. X" or "Dispensed by Dr. X" (the doctor of their latest order through a doctor here, else of Zoho's history as Zoho kept the name), the name opening the doctor's page; "No doctor yet" when none. **"Prescription on file" or "No prescription yet"** on each patient (their papers or any order's), and the hub's "With prescription" as a filter: Any prescription · Patients with prescription · Patients without one yet. Javed's hub and ours compared screen by screen in docs/HUB-JAVED-PAGES-NOTES.md (what the hub had and ours lacks, what ours adds). Checked: a new API test (latest doctor wins, a cancelled order counts for nobody, Zoho's name, a prescription on the patient or on an order, the filter both ways), the customers, doctors, team and 130-person tests, the screen tests, both type checks; pressed as Javed on a copy: a test doctor added, "A patient he sent" from his page, the order placed with prescription and ID (2MG-500030, to Management), the list showed "Referred by Dr. Test Referrer · Prescription on file", the filter both ways, the name opened the doctor, whose page lists the patient under Patients he sent.
- 30 Nov (315), Aryan: "build all that is missing" (after checking first what ours already had: his own KPI and Sales performance's Excel by person and days were there; the Custom report's orders CSV is the CEO's and the Admin's). **A person's "Sold" opens the invoices behind it**: on their page (/my-team/seat/<id>) the Sold tile lists, for the days shown, each invoice (number, order, customer, day, value without VAT; Zoho's history marked), from the same rows the board adds up, so the list's total is the tile (`GET /api/team/seat/:id/sold`, a seat outside the viewer's team refused). **Business orders: "Placed … to …" day boxes** beside Whose (the same ?from= ?to= a Home's figure opens it with; the banner says them, Show all clears); **Previous / Next keep everything picked** (they dropped the days, the statuses and the person). **Recent activity for a lead or a head** under Business orders: the team's orders' moves from each order's own timeline (placed, approved, sent back, on hold, invoiced, packed, shipped, delivered, paid), who and when, newest first, 30 lines, each opening its order, following the team switch; notes and papers left out (`GET /api/team/activity`, the board's seats; a seller refused). Checked: new API tests (Sold's list = the board's Sold for every seat; the activity's lines, order and who may read it), all 1,125 API tests, the screen tests, both type checks; pressed as Javed on a copy: the day boxes (29 Nov → 0, 30 Nov → 1, Show all), the test order approved as Management (invoice 2MG-SI-000017), Marwin's Sold ₱25.9K opened its one invoice, the row opened the order, Show all their orders back; Recent activity read placed → approved → invoice made, by whom.
- 30 Nov (316), Aryan: "keep working": the rest of Javed's screens pressed on a copy and followed to whoever they reach. His order page (print, send, invoice, timeline, Request refund when allowed; delivery stays Dispatch's, 19 Nov). Ask for an area → the CEO approved it → Javed got the approval and the team announcement. Edit HQs works, but **every HQ's towns are "None set"** (why the map shows no places and no customer falls in an HQ by town): Javed's to fill. Complaints → Report one reached Regulatory; **fixed** its due day in words ("due 30 Dec 2026", was "2026-12-30"). Leave: a holiday refused by itself; 9 Dec went to HR, approved, Javed told. Start my day, the top search (patient, order, invoice), Low scores, Pick dates. Open for Aryan: a patient added inside an order a head places for a MedRep: the head's own line (as now) or the MedRep's HQ? Checked: both type checks, all screen tests.
- 30 Nov (317), Aryan: **the HQ is the main thing: a doctor's orders count for his HQ's salesperson, whoever takes them; a doctor in two HQs counts for the HQ he sat in** (section 31.1); asked one thing: the Online desk keeps its own sales. Migrations 0180 (`customer_hq`, `sales_order.doctor_area_id`, the order's seat from the doctor's HQ first) and 0181 (that HQ's seat empty: the lead above it). An order through a doctor becomes the HQ person's order (whose order, seat, HQ, Division, channel), the taker stays as who placed it; a fixed and resent order follows its doctor too. The doctor's page says "Sits in TAFT · Marwin Dy …" and Management/Admin add or take off another HQ; the order form says "Counts for the doctor's HQ: …" and, for a doctor in two, asks "Where he saw the patient". Checked: a new API test (another HQ's MedRep takes the order: the doctor's HQ's; his clinic buying; a second HQ: the placer's own when his, the one named, one not his refused; taken off; the seat empty: the lead; the Online desk keeps its own; only Management/Admin change HQs), all 1,126 API and 262 screen tests, both type checks; pressed on the copy: Management gave the test doctor TAFT and EAST AVE, Javed placed a referral as Marwin's and picked EAST AVE: the order became "EAST AVE · Merry Joyce Sebastian", Whose lists her.
- 30 Nov (318), Aryan: "a master list of doctors: his name, his HQ (that stays), the people working it change; on Javed's side, one horizontal bar a doctor with everything; a directory of doctors, hospitals and patients; plan first" (docs/DIRECTORY-PLAN.md: one Directory inside Bishnoi One, tabs Doctors · Hospitals · Patients · Businesses, Javed's, then Vanessa's and Subir's). Aryan: **each team sees only its own rows**. **Step 1 built: Doctors** for a lead or a head (Javed's menu, Look up → Doctors): My doctors' list opened to them, every doctor of their teams' HQs (own or another HQ he sits in), each bar with his HQs and who works each today and the patients he sent in 12 months; the MedRep's own parts left out. Checked: a new API test (a lead's list holds a doctor of his HQ with no order, with "Ryan" working it; another team's doctor not; a Hospital MedRep refused), the Rx and doctor tests, all screen tests, both type checks; pressed as Javed on the copy (the test doctor's bar: TAFT · today Marwin Dy, EAST AVE · today Merry Joyce Sebastian, ₱77.6K referral, 2 patients sent; the row opened his page).
- 30 Nov (319), the Directory **step 2: Patients** (Aryan: "Yes, Patients next"): Javed's menu, Look up → Patients (/customers?kind=patient). Each patient adds to the doctor line and prescription (314): **the refill** by Patients' refills' own rule (customers/reorders.ts refillCtes: on time, soon, due now, late, at risk, lost), **12 months' buying** (their own orders here and in Zoho, cancelled ones not), **the letter's agency** (their latest guarantee-letter order, here or in Zoho). Checked: the patients test (12 months = 10,000 with a cancelled order left out, the refill state, PCSO from a letter order, none for the others), the customers tests, all screen tests, both type checks; pressed as Javed on the copy (Test Patient Pasay: Referred by Dr. Test Referrer · Prescription on file · Refill on time · ₱51.7K in 12 months).
- 30 Nov (320), Aryan: "for Wednesday, but plan it first: the doctors in a hospital are converting to Rx too; make one master with all the data and divide from it which goes to Prescription, Javed, which team, which MedRep, Vanessa." The plan: docs/MASTER-PLAN.md (one master; each customer covered line by line: Rx, Online, Hospital, Business, Letters, Government; each line an HQ, the HQ its person today). Its three questions (a hospital doctor's referral, a doctor in a town no Rx HQ covers, a walk-in patient): Aryan wants to discuss first, the plan will change. Nothing built for it.
- 30 Nov (321), Aryan: "keep the old HQs only as a template; one man covers all of UP but the HQ is named Lucknow; I don't like their classification; India has states, districts, cities, each city has doctors and hospitals: make that hierarchy for the Philippines." Checked first: in the CRM Javed's HQs and Vanessa's overlap on the ground (Cebu, Davao, Metro Manila: TAFT/KALAW with PASAY, ORTIGAS/TMC with MARIKINA, SL SOUTH with LAS PIÑAS, the QC ones with COMMONWEALTH); Javed's HQs are hospitals with no towns, Vanessa's are towns. The plan: docs/PLACES-PLAN.md (Region → Province → City from the government list already in the CRM; every customer one exact place; territories made of whole places with a base city, no overlap inside a team, overlap across teams as the master's lines; the old HQs moved over as the template). Two questions for Aryan (doctors by hospital or by town; whether a city needs splitting). Nothing built.
- 30 Nov (322), Aryan: "everywhere the main hierarchy, the division, stays on geography: the Philippines, 18 regions, provinces, cities and towns; give Javed a region and its provinces come by themselves, or 5 provinces Javed's and 5 Vanessa's, every hospital and doctor of a province under whoever has it; a hospital placed properly (city, town, province, region); read the latest geography and how hospitals are, then plan." Read: PSA's PSGC (latest 3Q 2025: 18 regions, 82 provinces, 149 cities, 1,493 municipalities, 42,011 barangays); NCR has no provinces (16 cities and Pateros, 4 districts "not a province"); the recent changes (NIR 2024, Sulu back to IX 2025, Maguindanao split, BARMM SGA); DOH's hospital levels (AO 2012-0012) and its National Health Facility Registry (a unique code per facility). The CRM's place list matches the PSA's latest; barangays not in it yet. docs/PLACES-PLAN.md rewritten: the tree for everything, division by places (narrowest wins), territories of whole places, NHFR codes for hospitals, two points to confirm. Nothing built.
- 30 Nov (323), Aryan: "the map is the base of the whole business: a map everywhere, each head's areas, dots for hospitals, doctor referrals, patients; geocode everything; provinces divided between Javed and Vanessa; onco to Javed, hematology/anesthesia to Vanessa, not a hard wall; step one: the whole Philippines with the regions marked, give it everything." **Built, phase 1: the Philippines map** (/places, Javed's Look up → Philippines map; docs/PLACES-PLAN.md section 9): MapLibre with OpenFreeMap's street map underneath, the PSA's borders on top (faeldon/philippines-json-maps, PSGC 3Q 2026, built into public/maps/geo by apps/web/scripts/build-ph-geo.mjs: 18 regions, 88 provinces and NCR districts, 149 cities, 1,493 municipalities, exactly the PSA's counts); regions coloured and named once each; region → provinces → towns on a press, on the map or the list; search; the trail; the address keeps the place. Pressed as Javed on the copy: the country, Central Visayas (2 provinces), Cebu (53), the City of Cebu on its streets, Taguig by the search (NCR Fourth District), Back, Metro Manila's 4 districts, the Second District pressed on the map (Quezon City, Pasig, Marikina, Mandaluyong, San Juan). Checked: both type checks, the screen tests.
- 30 Nov (324), Aryan: "how would you give places to Javed and Vanessa yourself? you don't know which place is under whom; giving places must be in someone's control" → asked: **CEO only**. **Built, phase 2: who holds each place** (PLACES-PLAN.md section 9): migration 0182 (`place_grant`: a PSGC place given to a business by the CEO; `place_seat`: a business's place split to one of its seats by its head; nothing deleted, each change ends the row it replaces), `/api/places/holders|give|split|history` (places/holders.ts), the map coloured by business with its legend, the opened place's panel (business, through which place, territory, history) with "Give to" for the CEO and "Split to" for the head of that business only. Checked: a new API test (only the CEO gives, the narrowest wins, a head splits only his own and only to his own seats, a seller reads nothing, history keeps both rows); pressed on the copy: the CEO gave Central Visayas to the Prescription Business and Bohol to the Hospital Division (Bohol read "through Central Visayas", then Vanessa's), the map coloured Cebu pink and Bohol blue; Javed had no Give, split Cebu to CEBU NORTH · Antonette Lawas, and had no Split on Bohol.
- 30 Nov (325), Aryan (angry, said many times): **the Patient Assistance Program is not a business; it is how a guarantee-letter order is processed.** The places' "Give to" had offered it beside the businesses (the company tree keeps it as a unit with the PAP channel): it is now left out of the places' businesses and refused if sent (places/holders.ts NOT_PAP; the test checks both); the master and places plans no longer list it as a line or a business. Saved in memory.
- 30 Nov (326), Aryan: "the ministry's data won't have every hospital, and our old Zoho data has them; see what is best, plan it, tell me first" → plan: the Department of Health's registry is the base, our own hospitals (field app, Zoho) joined to it one by one by a person on the switch day, new ones picked or added; "Yes, go ahead". **Built, phase 3 step 1: every hospital on the map** (PLACES-PLAN.md section 9): the registry's 1,363 hospitals (read through Aryan's Philippine connection; the site blocks other countries) in `apps/api/src/places/hospitals-nhfr.json` by `scripts/build-hospitals.mjs`, `GET /api/places/hospitals` for everyone signed in; on `/places` a circle per province (per town inside an open province) with its number, the place's hospitals beside the map (levels, owners, a row opens its details), the search finds a hospital by name, old name or code. The registry has no exact spot, so a hospital sits in its town, never as a guessed pin.
- 30 Nov (327), Aryan: "next: press a hospital and see whether it is ours, whose it is, where all that is; and zoomed in, eight stay one circle, not marked on their own streets." **Built, phase 3 step 2** (PLACES-PLAN.md section 9): each hospital its own dot at its barangay's middle (the PSA's barangay borders; a small ring when several share one), counted per province only over the country and a region; a dot or row pressed opens the hospital: ours or not (our customer, HQ and holder, 12 months' sales without VAT, invoices, not paid yet, doctors), the business and territory its town falls under, the registry's facts. Our hospital customer is joined to the registry hospital by the CEO, Management, the Admin or the head of the business holding its town (migration 0183 `hospital_join`, one each way, every change kept). The hospital list is no longer kept by the browser, so a rebuilt list reaches everyone at once.
- 30 Nov (328), Aryan: "the map looks small; the data beside it should show properly without scrolling far; open it for the CEO and the MedReps, how their areas show; use these places everywhere since people type them; and who decides each MedRep's area, from where: a good system, in phases." **Built, phase A** (PLACES-PLAN.md section 9): the map and its column fill the screen, the trail and key on the map, one view at a time beside it; the map in the CEO's Company folder, Management's and the leads' Look up, and every field MedRep's ("My area on the map"); a MedRep sees his own territory's places in blue, lands on his province, reads ours-or-not for hospitals inside his area only (`/api/places/mine`). Planned: phase B (places picked from the PSA's list wherever they are typed: customers, enquiries, day plans, holidays, employees) and phase C (each HQ's typed towns offered to its head as the split; screens read territories from the map). To ask Aryan: the old CEO Map folded into this one; whether a customer belongs to the territory its town is in; whether leads may split their team's places.
- 30 Nov (329), Aryan: "Yes, phase B." Checked first: the MedRep's town picker (23 Nov) already picks the day plan's, a field doctor's, an HQ's, the holidays' and HR's towns from the PSA's list. **Built:** the two places still typed are picked now, a customer's town and barangay (add and edit) and an Online desk enquiry's (new and edit), kept as PSGC codes (migrations 0184, 0185) with the town's name as its city; all 42,006 barangays; a town typed before stays and is offered as "is it …? Yes, this one" for a person to confirm; an enquiry's place goes on to its customer; a desk's new customer finds its HQ from the picked town (PLACES-PLAN.md section 9, phase B).
- 30 Nov (330), Aryan: "only the head decides (leads don't split); take the old map off the CEO's page and put the new one; and full screen: the side pane goes, only the map." **Done:** the CEO's old Company → Map is off (the Company folder and the team page's "Map" open the Philippines map; `/company/map` forwards to it); the map's "Full screen" covers the whole window (the browser's own full screen where it allows), a hospital pressed floats its card, Esc comes back; a dot takes a press a few pixels around it. Asked again, with an example: whether a customer belongs to the territory its town is in (PLACES-PLAN.md section 9).
- 30 Nov (331), Aryan: "yes, follow the map; we bring the data in fresh, don't worry." **Built, phase C step 1** (PLACES-PLAN.md section 9): a doctor's or hospital's town in a territory puts it in that seat's HQ (migration 0186: `customer.map_seat_id`, `customer_move` history; `places/follow.ts`), on add, town change, a head's split or move, the CEO giving a place to another business (old territories end); a hospital's orders now count for its territory's seat whoever takes them (empty seat: the lead above), as a doctor's already did; old orders keep their seat; patients, drugstores, distributors don't move; the map's HQ stands over a hand-picked one; one-time data step "2026-11-30 follow-the-map". Found, not mine: two leave checks fail from 1 December (they ask January's leave and read this year's balance).
- 30 Nov (332), Aryan: "name it better, right after Home; press each side-panel item for repeats; the map is master: check divisions and rules; give Javed and Vanessa areas; match Zoho's hospitals and mark Javed's and the MedReps'; end HQs, but save first or a switch." **Done:** Territory Map right after Home; places given on this computer and the copy (regions to the Hospital Division, the Rx HQs' cities and Tarlac to the Prescription Business; no HQ splits); 169 Zoho hospitals marked with who sold them (45 unmatched listed); the leave checks fixed for December. **Found:** four repeats of the map in the side panel and PAP shown as a division/team (PLACES-PLAN.md section 10). **Planned, to approve:** the HQ end behind a CEO switch "Areas by: HQs / Map territories", saved first, nothing deleted.
- 30 Nov (333), Aryan: "remove what you found; People today on the map and on its own page; then the next work in phases." **Done:** People today (renamed from Where the team is) with a real map of each person's place and day, and as a layer on the Territory Map; Today's places, Team's customers and KOLs/hospitals/KBLs off the menus (pages stay, opened from Team today); PAP off Divisions and the team lists. The HQ switch planned in four phases (PLACES-PLAN.md section 10).
- 30 Nov (334), Aryan: "the switch and old HQs aren't needed that much; do what's right; start phase 2; and People today on the Home page (where each will visit, what, how much done, Vanessa's, Subir's, Javed's); then Management, Finance, Dispatch screens." **Built, HQ switch phases 2-3:** in map mode every area is named by its map places on every screen (one helper on each side, kept per company in memory), Headquarters becomes Territories with a link to the map, Edit HQs and Ask for → Area give way; HQ mode unchanged (pressed both ways on the copy). **Next** (PLACES-PLAN.md section 11): People today on the heads' and the CEO's Home; then the Management, Finance and Dispatch screens.
- 30 Nov (335), Aryan: "yes, start it" (People today on the Home); "horizontal, as People today, the data a little below." **Built:** the Home's People today card (PLACES-PLAN.md section 11): the team on a full-width map (each one now, their day's places, the day's visits at their customers' pins by state), a card per person below (started, visits done, missed, orders, towns, next visits), the lead's waiting items; on the CEO's Home with a tab per business, on the heads' and leads' Home in place of "The field today", on Javed's Home. Next: the Management, Finance and Dispatch screens.
- 30 Nov (336), Aryan: "you forgot phases 2, 3, 4?" **Done, HQ switch phase 4:** every screen that names an HQ opened in map and HQ mode on the copy (as Javed, the CEO and a MedRep); fixed By person's whole area name and pages drawn before the area names were read (the CRM reads them first; the switch reloads it). To ask: the Target sheet keeps its HQ column. Still to do from the map's phases: doctors and patients on the map, sales on the map (PLACES-PLAN.md section 9-11).
- 30 Nov (337), Aryan: "yes, doctors and patients." **Built** (PLACES-PLAN.md section 11): doctors on the Territory Map where each is (his pin, his hospital's registry place or town, his town), a card when pressed (whose he is, his HQs); patients only counted per town or province, never where they live; each person sees what their customer lists show. Next: sales on the map; then the Management, Finance and Dispatch screens.
- 30 Nov (338), Aryan: "yes, sales." **Built** (PLACES-PLAN.md section 11): the Territory Map coloured by sales (without VAT) for a period (this month, last month, last 30 days, this year); the key shows the total and sales with no town yet; a place's card shows its sales, invoices, customers and best customers, patients only summed. Next: the Management, Finance and Dispatch screens.
- 1 Dec (339), Aryan: "you didn't build it the way I was thinking … the map is the main thing." **Revamp phase 1, in progress** (PLACES-PLAN.md section 12): the Territory Map is the page, as the Company tree (a white bar on top, the map to the page's end, the panel sliding in at the right with Hide, full screen keeps it); it opens on the area alone (a head's business, a seller's places) with one blue outline round it, each person's part in their colour, places nobody works yet in amber, the rest lightly veiled; "Your area" in the panel: people, hospitals, doctors, patients, sales, who works where (a press shows their part), what nobody works yet; the CEO picks a business or the whole country; hospitals, doctors, patients and people today are turned on from one small bar (off at first); the zoom buttons are gone (scroll or pinch).
- 1 Dec (340), Aryan: "the same map for everyone, only the person changes; the CEO has a switcher, everyone else sees their own work lit apart; press hospitals, doctors, patients and they come up as pins; press one, its history; press a municipality, who gets it, its sales, its doctors; town names as I zoom; the colours must make the map stand out." **Built** (PLACES-PLAN.md section 12, second round): whose map by role and the CEO's "See the map as"; who gave each area; giving places from the map with Undo; the narrowest place wins on the map; a card for any place pressed; provinces and towns drawn as one zooms; lollipop pins growing in; histories in the panel; brighter colours.
- 1 Dec (341), Aryan: "put a switch so I show the boss both designs, today's and the new one from my photo; the one he likes becomes final." **Built**: "Design: Today's / Classic" on the Territory Map (PLACES-PLAN.md section 12); Classic colours each place by its person against target, as the old CEO map did, with streets on zoom, a border on hover and the old hover card; no separate Metro Manila box. Also the four colour changes: a lighter wash outside the area, a closer opening, a thin navy outline, two-column figures.
- 1 Dec (342), night, Aryan going to sleep: "finish it yourself and put it live carefully; answer the questions yourself; Management, Finance, Dispatch, the whole order flow; what is extra, what repeats, what can be automated (e.g. medicine stock); make the flow easy and fast." **Done** (section 33).
- 1 Dec (343), Aryan, before the boss's demo: "the map isn't showing; fill dummy data so it looks full: orders at Management and Finance, some approved and some not; Naresh's Home is empty: sales this month, collected, owed; MedReps here and there, make it colourful; then put it live fast." **Done**: one-time step "2026-12-01 demo-for-the-ceo" (`apps/api/src/demo/ceo-demo.ts`), 2MG only and only while it has no orders: every field seat gets its HQ's places on the map (split by the Admin; the heads move them as they like), December's targets are November's where none was set (seat and person targets, set by the Admin), and 111 orders for 166 demo customers (note "Demo · 1 Dec, for the CEO's walkthrough") are made through the app as the real people, left at every step (Management, on hold, sent back, Finance, packing, on the road, delivered, paid, part paid), some paid in November and four unpaid 40–125 days back for Owed's ageing. Nobody is marked in today by it; no customer has an email or phone, so nobody outside is told. The map: it was there but slow and pale (the whole country "nobody's area" with nobody's places split); unworked land is darker now. Live's refresh of the map page gave a 403 (nginx took /places for a folder): fixed. Found on the way: My KPIs read people's targets, the board reads seats' (both copied); a few medicines are listed twice under one name (the demo takes one).
- 29 Nov (344), the backend developer: Admin for sign-in, security and the system's technical side; HR for the people, their employee IDs and the org chart (HR only builds teams and seats); the CEO sees the business. The Admin acts through any account with its own password again (15 minutes idle, a day at most), everything logged with both names; two-step sign-in not required, with reminders; one org chart with dragging. Plan in section 33.
- 29 Nov (345), plan 34 steps 1 and 2 built: **the activity log** (migration 0187; every change, sign-in, refused sign-in, look and acting session, with when, who really did it, through which account, the IP and the browser, the session; never changed or removed; on the Audit as "Sign-ins and acting through accounts") and **acting through an account**: the Admin, looking as any account, presses "Act as …" and types its own password (and its two-step code when on); the bar turns red; 15 minutes without a press, a key or a scroll, a day, Stop acting, going back or signing out end it. The CEO and the leads look only. Every page's look-only check is now one (`lookingOnly`), so acting works on each; a person's own profile, messages, day and location stay theirs.
- 29 Nov (346), plan 34 steps 3 to 5 built. **The split**: the Admin's new **Accounts** page (Admin panel) makes each account an empty shell (a login and a one-time password, shown once), changes a login, gives a new password, signs an account out everywhere, resets two-step, and opens its screen; HR's **joiner** now picks one of those accounts ("Account the Admin made") and gives it the person, the employee ID and the seat, and types no login or password. **The org chart is HR's alone** (teams, seats, areas, channels, moves, cover, leavers); the CEO says yes or no to asks for people (its yes builds as HR would, with the CEO's name); the CEO and the Admin read the chart. People's records, attendance, leave and pay are HR's and the CEO's to read, HR's to change; the Admin reaches them only by acting through HR's account. Company details, points, online pages and mail are the Admin's alone. Seeds, scripts and an accepted sign-up build the chart as HR would, keeping their own name. **One org chart with dragging** (HR's Org chart, Teams tab): a team onto a team, a seat onto a team, a person (by the name, or from "Signed in, no seat") onto a vacant seat; each drop asks first (a person's move: from which day, why, keep the old seat too) and a team's or seat's move can be undone for 10 seconds. The Company tree is read only for the CEO and the Admin. **The two-step reminder**: a note over every page with "Turn it on" until it is on ("Later" hides it for the day) and a dot on the account button; never required.
- 30 Nov (347), after the first try of plan 34: the Company tree has the side bar again (its own page, not over the whole screen). The Admin's **Accounts** table has plain column names (User, Role and position, Status, Two-step sign-in, Last sign-in, Created), each row's actions in one "⋯" menu, and pages (10, 25, 50 or 100 rows). **Channels moved to HR's desk** (`/hr/channels`; the old address leads there): adding and changing channels is HR's since the split, so the Admin's page only refused. The Admin's Home is now Accounts.
- 1 Dec (348), **the Admin's Home is an Overview** (Admin panel → Overview): online now (a session used in the last 15 minutes; a session's last use is now noted at most once a minute), active users today, this week and in 30 days, active accounts, the share with two-step sign-in; sign-ins and refused sign-ins by day and changes saved and people active by day (30 days, from the activity log, so from migration 0187 on); users by role, account status and account security as rings; the most active accounts of the week; the last security events; and the system's health (refused sign-ins today, locked accounts, temporary passwords, never signed in, open sessions and acting, sign-ups waiting, slow answers). Each figure opens its page. The Admin's alone.
- 1 Dec (349), **one place for each thing**: an account (login, password, two-step, sessions, viewing as the user) is the Admin's, on Accounts only; a person (name, employee ID, position, team, moves, leaving) is HR's, on the Org chart and People; the Company tree is everyone's to read and HR's to change. So the Admin panel no longer lists the Company tree, Who approves what or Targets. **Who approves what** (which Management person approves which Division's orders) and **Targets** are the CEO's business rules: the CEO's alone now (the Admin is refused; it can still act through the CEO's account, logged). Who approves what is its own page (`/approvers`, the CEO's Company folder), no longer a tab of the people page (its old address leads there).
- 1 Dec (350), **Old customers to seats is gone** from the Admin panel (the page tying each Zoho salesperson name to a seat): customers come in by import. The tie itself stays only inside the setup scripts that use it (loading the target sheet, onboarding a company).
- 1 Dec (351), **a fresh company's first HR**: a new company has only the Admin, and only HR gives roles and seats, so the Admin's Create account has a **starting role**: none (the usual empty shell HR gives to a person), **HR** or **CEO**. An HR or CEO account works from its first sign-in (after choosing its password), is never an empty shell (not offered to HR's joiners), shows "Not on the org chart yet" until HR seats it (HR drags themselves from "Signed in, no seat" into their seat), and is written on the account's Security list and in the Audit with the Admin's name. No other role can be given by the Admin. Fresh setup: Admin signs in → Create account as HR → HR signs in, places themselves, builds the teams and seats → the Admin makes empty accounts, HR gives them to people.
- 1 Dec (352), **HR's Org chart is the Company tree**: the Chart tab of HR's Org chart page shows the Company tree's design (tree or org chart, zoom, fit, find, every seat shown) and HR changes it there with "Edit positions"; the older box chart is gone. HR reads the whole company's tree for it (the team board, with its sales figures, as the CEO and the Admin do). The Teams tab (dragging), Areas and Asks for people stay.
- 1 Dec (353), main brought into the `hr` branch (the Territory Map, the doctor list, the order walk and the rest). Decided: **holidays stay HR's only** (Aryan's 29 Nov rule let the Admin and the CEO mark them too; since the split the Admin marks one by acting through HR's account with its own password, logged), so Holidays is not on the Admin panel or the CEO's Company folder. The split's database step is renumbered 0177 → 0187 (main had its own 0177), kept as run where it already ran. This plan's split section is 34, its change-log lines 343–351, after Aryan's.
- 1 Dec (354), **HR and the CEO, close but not the same job** (the backend developer: "HR manages all of their data; the CEO approves things and sees the overview"). Decided, option 1: **Asks for people is gone** (a lead asks aloud, the CEO says yes aloud, HR builds it; the activity log keeps who did what; nothing made a login by itself any more). **The CEO approves only where money moves**: a **salary or allowance change** (a new hire's first salary, a record edit and a sheet import too) waits on the record until the CEO's yes; a **month's payroll** is sent by HR ("Send to the CEO to release") and the CEO's yes releases it as it stands then. The CEO approves or sends back with a reason on **Approvals** (Company folder, with a count; To decide lists them too); HR sees each one's answer and can take one back before it. Everything else about people stays HR's alone. **The CEO's People overview** (Company → People): headcount, in today, on leave, vacant seats, joined and left this month, overtime, the last payroll against the one before, what waits for the yes, people by business. **The CEO is outside HR's day**: no time in or out, not in attendance, leave credits, timekeeping or payroll. Migration 0188.
- 1 Dec (355), **who reaches what, the whole company** (section 35): an audit of every role found the Admin and the CEO still able to change business work in the server, HR able to make a seat Admin or CEO, photos and leave papers too open, leaving not closing every session, and the Admin's new accounts lost from HR's joiner form. Decided: HR is never Admin or CEO (only the Admin starts those accounts); the Admin changes business and people work only by acting through the account, logged; the CEO looks and makes reports; the desks' password is the Admin's. The fixes, "Me" for every employee and the menus' clean-up are planned there, in order.
- 1 Dec (356), section 35 answered: **the Admin is not on the payroll** ("Me" for leave and forms, no payslip); **who approves what is HR's** (the CEO reads it); **no more desks' shared password**: each person opens Management's, Finance's or Dispatch's desk with their own sign-in, kept by the browser, one press from the app switcher, no second password, everything written under their own name; HR sets who works at which desk. This replaces Aryan's 27 Nov rule bringing the common password back (Aryan to be told).
- 1 Dec (357), section 35 step 1 built (the holes): **HR never makes anyone the CEO or an Admin** (a seat gives or takes neither role; only an account the Admin started as one sits in such a seat; a filled seat can't turn into one) and **makes no logins** (the Teams page makes the seat and opens HR's New joiner form with an account the Admin made). **The Admin and the CEO are off every business change** in the server and on the screens: only Finance writes the books (and BIR's settings), Inventory buys and answers medicine requests, Management approves orders, returns, customers and doctors' HQs, Dispatch packs, PAP writes guarantee letters, the Online desk works cases; the Admin does any of it by acting through the account, logged. **Sign-ups are HR's** (the alert too), **Who approves what is HR's** (the CEO reads it), **the desks' password is the Admin's alone**. **Looking never opens pay or personal records** (only the Admin acting does); **Management no longer opens leave papers**. Chosen while building (say if wrong): a customer's points are added and adjusted by the Online desk (was the Admin); Management decides samples when the rep's lead can't (was the CEO and the Admin); re-locking a past scores month stays the Admin's (a data lock). Not changed yet, waiting for a word: the CEO still gives places to the businesses on the Territory Map (Aryan's 30 Nov rule). Also: **Add another account** opens the departments first and an added account opens in its own department (the CEO adding HR's login was refused as "no access to CEO"); the developer's one-press list keeps the account in use when adding, so switching works.
- 1 Dec (358), **no more opening without a password on a developer's computer** (the backend developer, 1 Dec: "this button is for autofill, not auto login... remove it completely"; it reverses change log 249, Aryan's 27 Nov "let me straight in"). The sign-in page's developer list only fills the login ID; the password is typed and Sign in signs in (or adds the account). The account menu: **Switch** on top (the other accounts to open; none yet: Add another account), **Sign out** under Add another account (one account), or **Sign out of all accounts** (several), asked first in a box with a tick box for each account.
- 1 Dec (359), **the Admin sees everything it views** (the backend developer, 1 Dec: "I'm admin, so why? I'm able to see it all"): viewing as HR (or anyone), the Admin opens People, pay, payroll and HR records read-only, without typing its password; any change still asks for the password first. Everyone else only looking (the CEO, team heads) still doesn't open pay or personal records. This reverses the section 35 line "looking never opens pay or personal records, for anyone".
- 1 Dec (360), **accounts and users, planned** (section 36, design in docs/ACCOUNTS-DESIGN.md; the backend developer: "the accounts must be one only… we could just add roles right?"): users stay the `person` table; a new `account` table holds the one login per person (own fixed login ID, password, lock-out, active or blocked); a new `account_role` table holds several roles per account (a seat gives its own, the Admin the rest, never the CEO or Admin from a seat); each sign-in works as one of them (`session.role`), so the server's role checks stay as they are. Five decisions open; nothing built.

- 28 Nov (233), Aryan: **Bidding among the company's systems.** Its logo (`public/system-logos/bidding.png`,
  a small copy in `system-logos/web/bidding.webp`) shows with the others on the systems grid, the
  departments menu and the home page, under Selling, as "on the way" like Digital Marketing and
  WorkDrive: no sign-in of its own yet, so bidding sellers keep signing in at MedReps.
- 2 Dec (344), Aryan: "who will do all the rest? you will." **Done**, section 33's three points as decided there (payment terms without repeats, the picker's offers for this buyer only, the journey's own lane only).
- 2 Dec (345), Aryan (photo of the Home's "Order · Invoice · Customer" table and of the case boxes): "show the orders here as our boxes, on every Home". **Done**: My KPIs' day list (every Home that has it: MedRep, lead, head, Online desk, PAP, CEO) shows each invoiced order as the boards' box (`OrderCardItem`, `GET /api/orders/cards?ids=`), its invoice and amount without VAT under it; six first, See more twelve at a time; an invoice with no order of ours keeps a small box.
- 2 Dec (346), the map revamp's phases 3–5 (PLACES-PLAN 12): areas by the map always (the HQ switch gone, the old HQ name kept where a seat has no places), People today at the top of the Homes, the masters (Every hospital, the CEO's Customers folder).
- 2 Dec (347), the bidding team: "build the Bidding app; add a log-in, put all of government bidding inside, then we clean". **Done** (section 25, "The Bidding app"): the portal's Bidding tile signs in the Government Bidding team only (coachees, Admin, Sales Admin) and opens its own menu (Home, Tenders, Tender finder, Bid report, Documents, Messages); its portal page has its counts; the demo picker lists only the bidding people there. Nobody's menus changed yet: the cleaning comes next.
- 2 Dec (348), the bidding team (its hierarchy and process, pasted): "don't use Jimmy's account" (not cut back), designated hospitals, backup, Jimmy finishes the bids; Mr. Yash's part left for now; Jimmy approves prices for now. **Done** (section 25, "The team's process"): Designated hospitals page and table, a tender going by itself to its hospital's coordinator, "Handled by" for Jimmy and the Sales Admin, My bids and Finishing; the team rule narrowed to the BID channel and its boxes (the Hospital Division's Government Account seats are not on it).
- 3 Dec (349), the bidding team: "open Aljean's account here". **Done** for the demo only: demo Aljean (Sales Admin, aljean@2mg.test) and Angel (coordinator, angel@2mg.test) in the demo Government Bidding box (`seedBiddingTeam`, only with SEED_DEMO=1 and only where the demo Jimmy exists). The real people are the real accounts on the live database; nothing of this touches them.
- 3 Dec (350), the bidding team: "revert what Jimmy can see in Team leads to the original view", picked "no bidding at all". **Done**: Jimmy's Team leads menu is Home, Team orders, Collections, My team, Agencies & hospitals (no Tenders folder); his Team leads Home no longer shows the bidding desk and bid report (a head above the line still does). All his bidding work (approving prices, the finder, the bid report, the papers, Finishing) is in the Bidding app.
- 3 Dec (351), the bidding team: "too much: Jimmy should see the final results of the bids and process the documents (for Mr. Yash, not now), like an admin side of what happened after Angel's and Hazel's bids". **Done**: Jimmy's Team leads menu gets a Bids folder (Bid results: won, lost, awaiting, above the winner, value won; After the bid: the bids after their opening, where he records the abstract, NOA, delivery and receiving; Documents) and his Team leads Home shows the bid results. Finding, recording and preparing bids and the finder stay in the Bidding app only.
- 3 Dec (352), the bidding team: "they are all in bidding; Aljean is the only one looking for the tenders; there is a list of personnel assigned to each hospital" (their old Assigned Persons page pasted). **Done** (section 25): Assigned persons page as the old one (back-ups, counts, other names, Add hospital, Edit), the old list's first 25 hospitals loaded by a data step, the finder matching the other names, the Tenders folder out of the coordinators' MedReps menus, the finder and Record a tender for Aljean and Jimmy only. Open: rows 26 to 47 of the list.
- 3 Dec (361), the bidding team, on Aljean's account: "the messages side is not relevant to her; that is not even in the government bidding vault". Then, with her old sidebar's picture: "this is what she should look like only". **Done** (section 25): Aljean's Bidding menu is her old system's groups and names, each on the CRM page that does it, no Messages (it had been added on 2 Dec to match the other desks, not from the old system), no Home, no Record a tender; she lands on Bid Match. The rest of the team keeps their Bidding menu for now ("polish Aljean's side first"). Not in her menu yet, no page: My Opportunities, Award Notices, Abstract of Bids, Report Log. The MedRep menus' saved picture brought up to 352 (no Tenders folder).
- 3 Dec (362), the bidding team, on Aljean's Product List (it opened the company's Medicines & prices page, every buyer's price and the cost): "just build it with generic name, brand name, and dosage", then "add stock". **Done** (section 25): her own Product List page, those four columns only, the same medicines the robot screens tenders against; the team reads it, nobody else.
- 3 Dec (363), the bidding team, on Aljean's Product List: "the KPI are gone", and her Screened Tenders with her old page's picture. **Done** (section 25): the Product List's count boxes (molecules, active products, in stock, archived); her own Screened Tenders page as the old one. "1 to check" there is the lines for our molecules whose medicine is not settled yet. Then "where is the download button?": **Done**, Download documents beside Export Excel, for the tenders listed. A PS-PhilGEPS log-in asked again is the robot's session on PS-PhilGEPS ending (captcha), not the CRM's sign-in.
- 3 Dec (364), the bidding team, with the old Bid Match's picture: "is there anything you forgot to add?", then "add all of them, including General". **Done** (section 24): the Tender finder is now headed **Bid Match** as the old page: its two status chips (PhilGEPS updated, PS-PhilGEPS connected and its last Sync; pressed, they open the robot's cards), "N new today", **Reload**, **Screen All (n)** (every tender listed now, all pages, with the tab, search and filters, not screened yet and not one lot, after a confirmation; each kept with who and when), **Sync PhilGEPS** and **Sync PS-PhilGEPS** (the Fetch now buttons). Tabs as the old page: **Filtered** (ours, not a tender bought as one lot) and **General** (every tender from a hospital on Assigned Persons whatever it asks for, and ours bought as one lot, with a **LOT** label); Screened, Made tenders and Everything found stay beside them, smaller. Rows: **N to check** as the old toCheck.mjs (once the papers are read, our molecules with no complete line: no ABC, no Qty, named by the notice only), the same on Screened Tenders. One lot as the old packageTender.js (the papers' word, a "1 Lot" or "number of lots: one" line, a line of 1 Lot). Not moved: the papers' text mentions outside a table (the CRM keeps no such lines), the website's Lot Type field (not kept).
- 2 Dec (360), recorded by the MedRep-side developer ("the user cannot push through because the doctor is needed, but how about the new doctors? they must be able to add them"): **a new doctor is added right on the order form**. Under "Doctor who sent them", **Add a new doctor** opens the add-a-customer window set to Doctor, with the name already typed; when the search finds no one it says so and the button reads *Add "<name>" as a new doctor*. Saved, the doctor is named on the order at once. If the number or PRC number is already on file, *Use this one* names that doctor instead, whoever looks after him (the order only says who sent the patient). Before, a referral to a doctor not yet in the CRM could not be placed.
- 4 Dec (365), the team's feedback group (an RX and MD Telesales coach testing the order form). **Done**: (1) "Headquarter should be exclusive to the MedRep's area": a MedRep's HQ is already their own seat's, fixed (since 28 Nov); now the box also shows **the doctor's HQ** once a doctor is named (the order counts for its person, 30 Nov), and an RX Business or MD Telesales order never takes a typed HQ: a lead picks *Whose order is it?* (only their own people, each with their HQ as the map names it) and the HQ follows. (2) "Adding ID so that we won't ask an existing client their ID every time": a Senior / PWD order fills the OSCA / PWD number and name from the patient's last such order (shown as from that order, changeable); their ID's photo was already kept on their file (27 Nov). (3) A doctor's name typed but not pressed says *Press the doctor in the list, or add a new doctor* (one doctor, one entry by PRC, 27 Nov; no free-typed doctors). **Already there**: the sales performance by area: a lead's Sales performance lists each MedRep by HQ with their target (Cebu North 1.3M, Cebu South 500K, Davao 800K on the copy). **Not done, by the rules**: MD Telesales given RX areas: the Online desk keeps its own sales and holds no towns (30 Nov); an MD Telesales order through a doctor already counts for that doctor's HQ.
- 4 Dec (366): Government Bidding's positions from HR's sheet (Aryan: "Ms. Aljean is not Sales Admin. She is Sales Admin Assistant"): Aljean Carno Sales Admin Assistant (2MG-186), Jimmy Boy Saturinas Government Bidding Admin Assistant (2MG-065), Angelica Gollena and Hazel Marie Balano Government Bidding Associate (2MG-131, 2MG-192), department Government Bidding; data step 2026-12-04 bidding-positions (titles and HR records only, nobody's work changes). Then, Aryan: Management is a team of its own (added on live): Aljean's seat leaves the Management desk and works as the team's office seats do (data step 2026-12-04 bidding-off-management); the Bidding app's admins are read from their seats (an Admin seat of the team: Aljean, and Jimmy, who now hands out tenders and finds them too); Associates work the bids handed to them. Aljean approves no orders. Local only: a "Test Management" person (Supply Chain, Ops & Finance) so the Management desk has someone. Before it goes live: the real Management team must be in live's CRM, else the Management desk screen has nobody; held back until Jade's people/seat rework lands.
- 5 Dec (367), a pass over the whole project for errors (asked: "find errors and fix things that seem off"). Checked: both type checks, all tests (1,185 API, 275 screen), the web build, the data checks on a copy of local, and every page a seat can reach opened as 20 seats on that copy (Admin, CEO, Management, Finance, Dispatch, Inventory, HR, Regulatory, Office staff, Online desk, two heads, three team leads, seven MedRep seats: about 1,000 pages), noting every page that broke and every refused call. **Fixed**: (1) **a books report could blank the whole app**: going from one financial report straight to another drew the new one with the last one's figures (Profit and Loss, Balance Sheet); each report now opens fresh. (2) **A page that breaks no longer takes the app with it**: only that page says "This page could not open" with "Load again"; the menu stays (`page-problem.tsx`). (3) The Admin's Overview tile "Sign-ups waiting" opened a page only HR may use: it is now the count, with "HR confirms them". (4) The CEO's Online app listed Channels and Company details, which only the Admin may open: not listed for the CEO. (5) HR's Sign-ups page linked "Connect a mailbox" to the Admin's page: now a sentence saying the Admin does it. (6) The leave test broke every December (a week three weeks ahead crossed into the new year, which the leave rule rightly refuses): the test picks a week in one year. **Found, not changed (rules)**: the two data checks already known (Claire Gallana left in HR but can sign in; Malou Jagonoy in two desks' seats); HR reaches the sales team page from the Org chart and its Targets, Map, team switch and orders refuse HR; a seller sees any customer's page with its orders listed, but another seller's order or bill refuses to open. **Not covered**: buttons that save (the walk was read-only, looking as each person), forms, the Bidding app, /control, the phone layout, live.
- 6 Dec (368), Aryan: "Facebook Messenger is not working from 24 Nov, leads come on Messenger but don't show in the CRM (Online desk, 2MG Incorporated)". **Cause**: on the new live server (Coolify) the automatic reader of pages and mailboxes was left off (`CHANNEL_JOBS=off`, set for the move so two servers would not both read) and never put back on; the saved page logins were fine. **Done on live**: Read now pressed on both Facebook pages and the mailbox (enquiries of 25 Nov to 5 Dec came into Leads & enquiries and the Inbox; reading sends nothing to customers); then, on Aryan's yes, `CHANNEL_JOBS=on` in Coolify and the API and web redeployed from main (3d5fb2c3, which also put the Finance team's reports work and migration 0193 live). After the restart all three channels showed a fresh "Last read" by themselves. **Not checked**: where Meta's webhook points (not needed with the reader on; changing it needs the verify token typed by Aryan), leads that may have landed on the old server after 24 Nov, GetMeds' channels.
- 6 Dec (369), Aryan, after the reader came back on: "leads of 6 Dec are on Messenger but the CRM shows only up to 4 Dec; the card should say which page; the Inbox's pages were pills in a row, not a drop-down; why two 2MG Inc., one empty?". **Checked on live**: Facebook's own inbox for the 2MG Inc. page and the CRM Inbox have the same newest chats (JC Ballo, Jan Pio, Jecelie Mauricio, Saturday 5 Dec): nothing is missing. Leads & enquiries dates a card by the day the enquiry first opened, so a person who wrote again keeps the old card and shows newest in the Inbox. **Changed (local, not live)**: (1) a chat enquiry's source says its page or mailbox, "Messenger · Capsandpills" (cards, table, board, the case), from `sourceLabelOf` in `online/service.ts`. (2) The Inbox's page filter is a row of pills again: All, each Facebook page, then each mailbox. (3) The two "2MG Inc." were the Facebook page and the mailbox with the same name; the mailbox pill now reads "2MG Inc. mail" with a letter icon (it is empty until an email sender is made an enquiry: they wait under "New email senders"). Tried on a fresh test copy with two test pages, a same-named mailbox and three chats: each pill pressed (2, 1, 0, 3 chats), cards, table and board read. **Not covered**: the phone layout; the wider "small things" pass he also asked for.
- 6 Dec (370), Aryan: "only the online enquiry cards show a clock time, the rest say how many minutes; and check the whole flow: MedRep, Online desk, Heads, Team lead, CEO, Books; the order line (Management, Finance, Dispatch) is the same for both, check it well". **Walked on a fresh test copy with test data, every step pressed**: Online desk: New lead, prescription, quotation, Cash on delivery, Place the order → Management "Papers are right" + Approve → Finance "Check & send to Dispatch" → Dispatch Pack, Ship, Delivered with the receipt photo → Finance Record payment → the case reads Done with the refill, the seller's figure moved. MedRep: Create New Order → Management Approve → Finance check (same line; not taken on to Dispatch a second time). Homes of the Team lead, Head and CEO opened, their figures matched the orders. Books: every menu page opened; the paid order shows in Invoices (Paid), Money received and Sales by Customer (December total = the invoices list less one September invoice). **Changed (local, not live)**: (1) an enquiry card says how long ago ("12m ago", "3h ago", "2d ago"), the exact times stay on hover. (2) On a case, a grey "Place the order" now says why: "Pick how they pay first." (3) The case journey said "Order: ready to place" as soon as a prescription was filed; now only once there is a quotation. (4) On a day nobody is out and no visit is planned, the People today map folds to one line with "Show the map" (Head, Team lead, CEO homes); the map itself is untouched. **Not changed, for Aryan**: "How the month's orders came" shows Doctor referral / Doctor dispense at 0% for the Hospital division with everything under Others; Record payment starts on "Bank transfer" even for a cash-on-delivery order. **Not covered**: the test copy has no chart of accounts, so Profit and Loss, Balance Sheet and the ledger could not be judged there; the Books' own forms (new bill, expense, journal, bank) were opened, not filled; guarantee-letter and Senior/PWD roads; the phone layout.
- 6 Dec (371), Aryan: "cover more, then put it live: open every step of a case (Rx & documents, Enquiry & quotation, Order & delivery, Claim / Payment) for the Online desk, the MedReps, Management, Finance, Dispatch; returns, cancels, send-backs need work; in Money what is deducted reads a little red, what is added green; look at the guarantee-letter cases well: on ENQ-01011 Mary Jane can fill the agency application and the letter's number, amount and dates, that is not her work, the PAP person fills them and she sees what was filled, the same for MedReps". **The rule (his words): any guarantee-letter patient, whatever guarantee-letter work there is, the PAP person handles it; the order line is the same wherever the order came from (website, MedRep, Messenger): enquiry, quotation, the patient takes it to the agency (DSWD, PCSO, OVP, OP), the letter comes, its amount is typed in, the order is placed.** **Cause on live** (read only, as Mary Jane): a website order with an agency picked, and the old imported Messenger enquiries, sit on the guarantee-letter road but on the Online desk, never handed to PAP (292 such cases on live: 283 old Messenger enquiries with no owner, 4 website orders, 7 of Mary Jane's, 1 rightly with Fhaye). **Done**: (1) a guarantee letter's boxes (the application, the letter's number, amount, dates, its photo) are the PAP person's alone: the desk and the seller see them greyed with "{name} (PAP) fills this", and while the case is still on the desk one button, "Hand to {name}", moves it to PAP keeping whose sale it is (`POST /api/leads/:id/to-pap`; the server refuses the desk's fill, a company with nobody on PAP works as before); (2) on every money box (order Money, quotation, order step, points, website order, the order form) what comes off reads red and what is added reads green; (3) a letter paid short says what is left of the bill, not of the letter; Finance's row gets "Record the rest", and Record payment opens on "The patient" once the agency has paid; (4) the journey no longer says "ready to place" before the quotation, the prescription and (Senior/PWD) the ID are in; a reader of a case sees whose next step it is; (5) Cancel, Take off hold and Restore offer the usual reasons with one press, any other is typed; (6) an order with a return or refund under way says so on its top ("Refund RET-… Waiting for Management · ₱…", pressed: opens it), where before nothing showed unless the Delivered stop was opened; Dispatch's "count each" starts from what was picked (a damaged return opened as all good); Finance's refund row reads "Return credited: RET-…" (it said "Goods returned" also when the customer kept them); (7) a MedRep fixing a sent-back order short on the shelf is asked why once, not twice. (8) before 366's step goes live: taking Aljean's seat off the Management desk now refuses while nobody else holds a Management seat (the step stays undone and is tried again on each start), so the desk is never left empty; on live Veronica holds a Management seat (read 6 Dec). **Pressed on the test copy**: a PCSO case from the desk (boxes greyed, Hand to Paula) through Paula's letter, quotation over the letter refused, order, Management, Finance, Dispatch (picked up, signed receipt), claim, Money received short, Finance Confirm, Record the rest; a Senior case's Money; a MedRep's read of a handed case; Send back and Ryan's fix-and-send-again; Cancel and Restore; Hold's Take off hold; a return of 10 (6 good, 3 damaged, 1 not received: ₱1,170 credited, the bill and Still owed follow); a refund on a paid patient order (Jane asks, Sarla approves, Fiona gives ₱725 back). **Pressed later the same day** (it was left "not pressed" here; Aryan: "press all of them, do everything"): the MedRep form's "Guarantee letter" hand-over window, Don't approve / Don't credit / Cancel return, Keep as their credit, Customers to check (see 374). **Open, for Aryan**: live's 291 guarantee-letter cases still on the desk (all to Fhaye at once, or one by one with Hand to PAP); a new website order with an agency still waits for the desk's one press.
- 6 Dec (372), Aryan, asked whether live's old guarantee-letter cases on the Online desk move to Fhaye ("only the active ones" or all): **"All 291"**. Live then (read as Mary Jane): 292 open guarantee-letter cases, 291 on the Online desk (284 with no owner, 7 Mary Jane's; 284 from Messenger, 4 website orders), none with an order. **Found before moving**: a case handed to PAP stayed the desk's enquiry only through its agent, so the 284 with no owner would have left the desk's list, its counts and Mary Jane's reading, against "she can see what was filled" and "those enquiries and orders count" (29 Nov). **Done**: (1) the case itself keeps that it came from the desk (`lead.from_desk`, migration 0194, set by every hand-over from the desk; the desk's rule `deskEnquirySql` reads it), so the desk lists, counts and reads every case it handed over, owned or not; (2) one-time step `2026-12-06 desk-letters-to-pap`: every open guarantee-letter case on the Online desk with no order goes to the PAP person (the one with the fewest open cases), its agent kept as whose sale it is where it has one, a line on its timeline, its last-activity time left alone so an old enquiry doesn't read as worked today; (3) such a case that is not a guarantee letter after all: the PAP person now has Regular / Senior-PWD on it (they were hidden on every PAP case); pressed, it goes back to its agent, or with no agent to the desk unowned "for an agent to take", and the PAP person's screen says "Not a guarantee letter: back on the Online desk" and returns to the list (it stayed on a case no longer theirs). **Tried on the test copy** as live will run it: 4 cases put on the desk (3 unowned old Messenger, 1 of Jane's) moved at start ("4 … moved from the Online desk to Paula (PAP). 1 keep their agent …; 3 had no owner."); Jane still lists all and reads an unowned one greyed ("Paula's next: …"); Paula works it; Paula pressed Regular on one: back on the desk, unowned, Jane works it. **Still as before**: the desk's "waiting for your answer" count is of cases on the desk, so these chats leave it (the Inbox still shows and counts every chat, and the desk still answers them).
- 6 Dec (373), Aryan, seeing "Hand to Fhaye" on a live guarantee-letter case: **"why have you put this button? PAP's go to her automatically, why does Mary Jane need to click?"** My mistake: he had said the PAP person handles every guarantee letter, and I made it a press. Where it stood: a case went to PAP by itself only when an agent picked the road (since 22 Nov); a website order with an agency picked and the old hub's enquiries (the 291) landed on the desk and waited for the press. **Now nobody hands over**: the button and its call (`POST /api/leads/:id/to-pap`) are gone; `deskLettersToPap` (the 291's move, made general) runs right after a website order with a guarantee letter is made, after the old hub's import, on every start and every quarter of an hour (`companies/start.ts`: also the day a PAP person is seated after the cases came). A case in the few minutes before that reads "this case goes to <name> by itself". Same night: the order's Money box read "added" amounts in the app's blue (the emerald scale is the hub's blue): now a true green, and Given back / Tax withheld / Deducted / Let go read red with a minus; a return Dispatch checked that Management did not credit read "Not approved": now "Goods checked: not credited". **Pressed on the test copy** (the list 371 left unpressed): Cancel return (asker), Don't approve (a reason is asked, the asker is told with the reason), two asks open on one order at once, Dispatch's check with the reason's own default (Expired → written off), Don't credit (reason asked; bill unchanged), Finance's Keep as their credit (₱145: shows on the order, the returns page and the customer as "Credit · ₱145", "not used yet").
- 6–7 Dec (374), Aryan: "you are not checking inventory: inventory is the main thing, stock comes from there and goes from there, check that too"; "make the Enquiry & quotation page detailed"; "press all of them, time is not short, do everything". **Done**: (1) Enquiry & quotation shows each medicine in full (name on its own row with generic, pack, VAT and stock; quantity, list price, our price with the discount in red, amount, the amount after a senior's / PWD's relief; totals from the list price down to what is paid), readers see the same as text. (2) **Inventory walked end to end on the test copy with test data, every button pressed, each number read against its list**: medicine requests (Ordered / Added / Can't get with its reason; the seller sees the answer; a customer typed and not picked is kept in the note), stock notice, stock count (reason required), edit and add a medicine (it shows in the sellers' lists at once), stock by warehouse, the stock report and its Excel, transfers ("Why" asked), batch trace (a customer nothing reached is not listed), a damaged return keeps its batch. (3) **Samples**: a rep asks, the lead approves or refuses (the refusal's "say why" shows inside the box), the stock desk issues (stock leaves as "Samples to a rep", named so on every stock page where a code word showed), the rep marks received, gives at a doctor's visit with the signed paper, the month's count; **a sample request the lead approved shows by itself as a count on Inventory's "Samples to reps"** (it reached nobody's screen before). (4) **Purchases**: order (pesos and USD) → receive in part and in full → bills → extra cost shared over the goods (each piece costs more, on the batch too) → payment, void with its reason now shown ("Why: … · who, day"), an advance, a vendor credit used on a bill, Close the rest / Reopen, Cancel order, a bill of its own. Fixed on the way: "Bills to pay" opened the empty overdue list; the vendor page counted an order's goods twice (order and its bills); the "Vendor credits & advances" tile opened the empty credits page when the money was an advance; "Latest in Purchases" said "Issued" / "Paid" where the page it opens says "Part received" / "Advance left"; "All" on Use on bills put the whole bill on a smaller credit and was refused; a bill, credit or payment from a vendor not in the list had no way to add them (the same "New vendor" as on the order, the typed name carried over); Finance, whom the server lets add and change a vendor, saw neither button; small words ("1 bill", "1 line", "1 rep", the Rate line on a receive, "Free to sell · all warehouses"). (5) Home and customer pages refresh the menu's counts after a customer is checked; Finance's "at the door" row and the board's "left on invoice" follow the invoice. **Goes by itself** (the rule from 373, looked for on every step): a guarantee-letter case to the PAP person; a receive to "Received, not billed"; a lead-approved sample request to Inventory's menu; a new medicine to the sellers' lists. What this walk noted and left is built in 375; the B2B hand-over question is answered there.
- 7 Dec (375), Aryan, on the list 374 ended with ("not built yet, found on the way"): "why are you writing it to me". **What is found is built and pressed, never handed to him as a list.** Built, then pressed on the test copy with test data as Irene (Inventory), Marco (Dispatch), Ryan and Mia (MedReps), Daniel (lead), Sarla (Management), Fiona (Finance), Jane (Online desk) and Paula (PAP): (1) **Send to a rep** on Samples & gifts, for the stock desk and Dispatch: samples or gifts to a MedRep or a lead with no request behind it, out of the warehouse picked, with why; it leaves the shelf and is "On the way" in one step (a refused send leaves no request behind; a seat that works from the office is not offered); each medicine shows what is free to give. **A sample or a gift never takes pieces that placed orders hold** (the stock pages' own "free to sell"; on an approved request's Issue too): 1,000 Anastrozole went out to a rep where 305 were free. (2) Dispatch's menu has **Samples to reps**, with the count of requests approved and waiting to go. (3) A request waiting for the lead counts on the lead's menu (Team samples & gifts, and its folder) and is said on the lead's Home, a press away; Management, who decides when the lead is away, has **Samples & gifts** on its menu with the same count (it had the right and no door). (4) A **draft purchase order** is changed (Edit: the same form, filled; its number stays; Save the draft, or Save and send) or cancelled; one already sent is not changed. (5) A purchase order received and billed in full says **Billed · to pay**, **Billed · part paid**, then **Paid**, the same on its page, the list, the vendor's page and Latest in Purchases; such orders have their own tab, **All in and billed** (they were in no tab but All). (6) The first purchase pages mark their orders "first": their numbers can repeat the new ones. (7) The stock report says "+N came back" where a batch took in returned goods (it read as a minus under Went out). (8) Adjustments and Transfers start a count or a move from their own page: pick the medicine, its page opens with the box. (9) The menu counts **Stuck over 2 days** and Dispatch's **On hold**, each equal to its list. (10) Medicines & stock shows **free to sell** under the shelf figure wherever placed orders hold some, for sellers too. (11) The new-enquiry box says a guarantee-letter case goes to the PAP person by itself (pressed: one the Online desk saved was Paula's at once, and stayed on the desk's "My patients with PAP"). **Aryan's rule, 7 Dec, "the coach keeps picking"**: a B2B account ready for a CRR goes to the CRR its coach names, not by itself (16.4); it is no longer an open question. Seen and left as it is: the Online desk's and a seller's "Hand to PAP" on a new order stays, since that is how a seller starts a guarantee-letter case (it then goes to the PAP person by itself). Tests added: a draft changed, sent and cancelled, the order's paid word and the done tab; the one-step send and the pieces orders hold; the lead's and Management's count; the order's stage words. Checked: API 1,192 tests (1,191 in the full run; the one that ran out of time, an old migration test, passes by itself), web 277 tests, both type-checks. Live 7 Dec (2bd8f298).
- 7 Dec (376), Aryan, on 375's point 2 (Dispatch's "Samples to reps"): "why add useless things to Dispatch; Inventory is there, that is enough; remove it from Dispatch completely". **Samples and gifts are Inventory's alone; Dispatch has no part in them.** Dispatch's menu link is gone; Dispatch can no longer issue an approved request, send to a rep, or open the samples page (the server refuses each; the page says "Not part of your desk"); its menu counts none; an approved request tells Inventory only. This also ends the older right (ERP phase 3) by which Dispatch could issue. Inventory keeps "Samples to reps", Issue and "Send to a rep" as before. Pressed on the test copy as Marco (Dispatch) and Irene (Inventory); tests: the samples tests now send as Inventory, and a new one checks every refusal for Dispatch.
- 2 Dec (361), **accounts and users, phase 2 built and rehearsed** (section 36; the backend developer approved the plan with six revisions): a job copies every company's people into the new central sign-in tables as **staged** accounts that nobody can use yet. It keeps every person's id, password, lock-out and role, gives each e-mail to whoever signs in with it today (fin1@2mginc.com stays the Finance seat's), never joins two companies' people, and blocks unclear cases from ever being switched on until someone decides. Sign-in is unchanged everywhere (still the old way), and nothing is live: tested on copies only (`apps/api/src/iam/`, `docs/architecture-v2/execution/14-BACKFILL-GUIDE.md`, results in `15-BACKFILL-RESULTS.md`).
- 4 Dec (structure branch), "a lot going on just to add account and people": **adding a person is one step, HR's.** Add employee takes the email they sign in with (any address, Gmail too) and makes their login with a one-time password, shown once to hand over; the People import adds a row nobody has the same way (name, login email, position, hire date; the empty seat of that position, the Team column picking among several) and lists the new logins once after saving. Admin › Accounts is sign-in security (passwords, two-step, devices, switching off); the Admin starts only a company's first HR or CEO, or a spare login HR can still give. Replaces section 34's "the Admin makes every account, HR pairs it".
- 4 Dec (structure branch), the developer's decision (they own the structure work), replacing the 26-27 Nov "systems grid, every system its own sign-in": **one sign-in, then each employee's portal.** Everyone signs in at /signin (a control panel login too) and lands in **My portal** (/me): Home (today's time in, leave left, last payslip, papers to sign), My profile, Leave & forms, Payslips, My documents, and under **Workspace** the apps they may open (their own desk; Books for Finance, the CEO, the Admin, Inventory and Management). An app's menu has "← My portal" on top and no longer a "Me" folder. A department's sign-in page now opens /signin, except the shared desk screens' (Management, Finance, Dispatch), which keep their desk password and open the desk directly, with no portal. The CEO's and the Admin's portal has no leave or pay (HR keeps theirs).
- 4 Dec (403), Aryan (two reference pictures: a two-column contact form and a black slider of case studies): **a Contact Us page.** `/contact` (`apps/web/src/portal/contact.tsx`): his form design as it is, in our orange gradient, with rounded boxes in place of underlined fields; the form runs edge to edge straight under the navbar (the left card redone from his third reference, 4 Dec: white with blurred orange blocks rising from the bottom under frosted stripes, the title in black and orange the title "Every project starts with a plan." with a level glass "Send a message" pill lined up under its end, "Have a question? Talk to our team about a demo, pricing or getting started." under it, "Get in touch" small at its top, and "Trusted by these companies" with the Bishnoi Omniverse, 2MG Inc. and GetMeds logos in white at its foot (small white copies in public/companies/web); no logo at its top; the form's side white, its boxes white with the hint inside: first and last name, work email, the phone for any country (the react-phone-number-input library: the Philippines first, our own list of 245 countries under the box, with a search bar (name, code or "+63") and each one's flag, name and code, formatted as typed, digits only, kept with its country code), company name and company size, the message), which stays solid white on this page (also in dark mode); under it, "Articles about technology" on a smaller slider in the home page's blue (the "Approve from one dashboard" section's, arrows only, no dots or counter); each article opens at `/articles/<slug>`. Contact Us is in the navbar, the phone menu and the footer. For now, by his choice: the form is the look only (Submit opens a "Message sent" window with an animated check over the dimmed page, `contact.css`, and clears the form; nothing is sent or kept yet); nothing on the page is a placeholder now except the form's sending; the seven articles are samples written from the system's own rules (`articles-data.ts`), to be replaced with real ones.
- 4 Dec (404), Aryan: **the public footer's last line** (every public page: home, About, Solutions, Contact): the company's email bishnoione@one.com beside the copyright, and round social icons on the right in their own colours (Facebook, Instagram, LinkedIn, X, YouTube, TikTok), shown without links until he gives each page's address (`SOCIALS` in `site-nav.tsx`).
- 4 Dec (405), Aryan: **Poppins on every public page**, as the Contact page: home, About, Solutions, Contact, articles, Sign in, Sign up and the login pages, the navbar and the footer (in place of Inter for text and Figtree for headings; the export's tokens are overridden in `site-nav.css`, not in the script-made `HomePage.css`; the home page no longer fetches Figtree and Inter from Google). Titles, at his word later the same day: every hero and section title on these pages is medium (500), and every title on the home page (its hanging posters too) and Sign up's picture cards; the smaller titles elsewhere (Solutions' cards and steps, About's questions) are semibold (600). Checked heading by heading in a browser. The home page's scrolling sentence ("Bishnoi One keeps every department on one record …") is medium too, and its four circles show our workspaces' logos (MedReps, Management, Finance, Inventory) in place of the export's. All large section text is medium too: the quote's highlighted words and the figures band on the home page, About's step and values titles, and the Contact slider's card titles and numbers (a browser scan finds nothing 20px or larger at semibold on these pages except the Bishnoi One logo and the sample screens). Then, at his word ("make it same size only before we transfer to poppins"), Poppins is drawn at the size the old fonts had (`src/site-fonts.css`): "Poppins Text" at 95.8% where Inter was, "Poppins Display" at 89.9% where Figtree was (the home page's headings, the navbar's links), measured on the same sentence in a browser, and bold "Poppins Display" at 88.3%; then checked on every text of seven public pages (1,044 texts) against its old font: every weight within 1.6% on average (single words differ more, the fonts' letters being shaped differently); sizes, line heights and layouts unchanged. Text in capitals that used Figtree ("Where workflows shape growth", its labels, the small eyebrows) keeps full-size Poppins: in capitals the two fonts are the same size, so the 89.9% shrink made them about 12% small. The Contact page, made in Poppins, keeps plain Poppins.
- 4 Dec (406), Aryan: **a small icon before each solution** in the navbar's Solutions menu and the phone menu (pill, hospital, stethoscope, boxes; handshake, wallet, truck, people; person, rising chart, buildings), near black with no background, full black when pointed at (`SOLUTION_ICON` in `site-nav.tsx`).
- 5 Dec (structure branch), the developer's decision: **signing in starts the working day.** The sign-in shows a ring that fills, then a green check, "Your day has started · In at 8:02 AM" (in working hours: three hours before the schedule opens until it closes, not on a holiday; another time, "You're signed in", no day started). Activity alone no longer starts a day: a session still open on a new working day opens on **Start my day** first (with Not now), and pressing it plays the same ring. The CEO, a desk's shared screen and someone looked at have no day. The top bar's Start my day stays.
- 5 Dec (structure branch), the developer's decision, "like Google": **accounts stay listed after signing out.** The account menu lists the accounts signed in on this browser (switch to one, or sign it out with ×), then the ones signed out or whose session ran out, marked **Signed out** or **Session expired**, each with **Sign in** and **Remove**. Signed out, /signin opens on **Choose an account** (pick one: its login filled in, then the password; or Use another account). The list is kept in the browser only (name, email, title, company; never a password or session); Remove forgets it there. Not kept for a desk's shared screen or someone looked at.
- 5 Dec (structure branch), the developer's decision: **Roles & permissions, one system.** Every action the server checks (256, in 19 modules, each a View, Create, Edit, Delete or Approve) is in one catalogue (`apps/api/src/access/catalogue.ts`), its default the roles the code gives it. A company changes who may do what on **Admin > Roles & permissions**: a module per row with its five icons (switch a kind for the whole module) and ✎ to set each action; a review says what the role gains and loses before saving. `allow()` reads the company's rule first (table `access_rule`), so every check follows the page. Guardrails: the Admin keeps sign-in security; no action is left to nobody; only the Admin changes it (the CEO reads); every change is logged in words. Actions whose roles the code decides as it runs (per report, per team) are shown as the system's rules. In the tests, an action missing from the catalogue or with other roles there fails at once. Still to do: the menus and the remaining role checks follow the page too (stage 3).
- 5 Dec (structure branch), the developer's decisions on the authorization plan (`docs/architecture-v2/17`): (1) several roles per person **combine** (their permissions add up), with **presets**, ready-made roles a partner clicks; (2) GPI **moved to its own database** in the practice copy first (`scripts/simulate-company.ts`: added as the control panel adds a company, filled with the demo company, its 40 people on @gpi.test, its own GPI-SI- invoices, no login shared with 2MG) to try the multi-company setup before the live one; (3) roles say **what** a person may do, the org says **whose** records (scope: my reports, my unit and below, my area) and **who is asked** (approval routes); an approval needs the permission and the route, or a logged "on behalf" scope; (4) today's Roles & permissions page folds into phase A; (5) phases A–D approved.
- 5 Dec (structure branch), **authorization phase A built** (`docs/architecture-v2/17` §9): every company database gets the schema `authz` on start (migration 0192); the 256 checked actions are permissions named `application.resource.action`; each of the 13 roles holds its permissions through its own permission set, made from the code's defaults (parity proven for every permission × role); roles given on top of a person's seat role add up; the engine reads each company's own rules (tenant isolation tested across two databases) and reads again when another server changed them; every change is logged in an append-only record. Nothing changes for anyone: the page edits the role's own set now.
- 5 Dec (structure branch), **authorization phase B built**: the Admin panel's **Access** section: **Roles** (a searchable directory, System and Custom; a new role starts from one of 10 **presets**, a copy of a role, or empty), a role's page (its permission sets), **Permission sets** (roles' own, presets read-only, custom; the module × View/Create/Edit/Delete/Approve grid is the set editor, with a review of gains and losses), **Access assignments** (each person's seat role and roles given on top with a reason; **Why?** says which role and set allow a permission, or why not), Audit logs. Guardrails: nobody changes their own access; no change leaves a permission to nobody or takes the Admin's sign-in security; presets and roles' own sets stay; separation of duties checked against the seat role too; the CEO reads, the Admin changes. "Accounts" is now "Users"; "Organization" reads the org chart.
- 5 Dec (structure branch), **authorization phase C built (data scopes)**: a role given on top can be **over part of the company**: a channel, an area, or a unit and everything under it (Give a role → Over). Such a role reaches only that part where the code filters by scope: **orders** (by the order's channel, or its seat's area or unit) and **HR's people records** (by the person's channel, area or seat unit; read only). Everywhere else a scoped role opens nothing (default deny: `allow(…, { scoped: true })` is the opt-in). "Why?" names the scope; **Admin > Data access** lists who holds which part and which areas respect scopes. More areas join one by one.
- 5 Dec (structure branch), **authorization phase D built (governance)**: **Groups** (a role given to a group reaches its members while they're in it; nobody adds themselves), **Access policies** (a refusal of one permission or a whole module, to a role, a group or everyone, always, outside working hours or on weekends; it wins over every grant; sign-in administration can't be refused) with **separation of duties** (role pairs one person may not hold, checked when a role is given to a person or a group and when someone joins a group; who holds both today is listed), **Access reviews** (each role given on top kept or removed; removed ends it; nobody reviews their own; closes when all are decided). Menus follow permissions where a link names one (`/api/me/permissions`); a test stops any new hard-coded role check (433 today, only down from here).
- 5 Dec (structure branch), **authorization phase E built (central sign-in)**: each company signs people in one of three ways, chosen on the control list: **legacy** (its own sign-in, as today, every company unless switched), **shadow** (the same, and the central account's answer is worked out beside it and recorded, ids only, never deciding), **central** (the central account decides, by email or seat login; any doubt, such as an account not yet active, two-step sign-in on, or a password not yet copied, goes the old way for that one sign-in). The person's record stays the one place a password is written; a sync copies it to the central account, and a new password ends the old central sessions. Signing out ends both sessions. Five wrong tries lock the account 15 minutes. `IAM_FORCE_LEGACY=1` and "back to legacy" always work, no authorisation asked; activation and the switch to central need a clean shadow window and the backfill's authorisation, so nothing runs on the live server until that is decided. Practice rehearsal on this PC: both companies' central accounts filled (40 each); GPI went shadow (8 sign-ins compared, 0 differences), 39 accounts activated (1 held: admin@gpi.test, whose email name equals the seat login `admin`), central (email and seat login decided centrally, sessions linked); 2MG stays legacy. `11-BACKFILL-TENANT.sql` now accepts authz made by migration 0192.
- 5 Dec (structure branch), **access setup can be taken back safely** (for companies trying the system out): before a custom role, a set or a group goes, a dialog shows who depends on it. A role's holders (people and groups) are **moved to another role** over the same part of the company (the default) or their grants end (they keep their seat's role); policies refusing it are switched off; it is retired, not deleted, and **Restore** (Roles → Retired) brings it back with its sets. A set used by roles is taken off them, then deleted (the change log keeps what it held). A group is retired (its roles stop reaching its members) and restored with everything. A policy can be removed (switching it off keeps it). Delete and retire are icons on each row; system roles, presets and a role's own set stay.
- 5 Dec (structure branch), **the Admin's recycle bin** (Admin panel > Access > Recycle bin; the Admin only, signed in as themselves, permission `iam.recycle_bin.delete`): every custom role, permission set, group, policy and pair of roles kept apart that the Admin removes waits there (the Retired lists on Roles and Groups are gone: one place). **Restore** one or many: it comes back as it was (a set back on the roles it was taken off; the people moved off a role stay moved). **Delete for good**, one or many, asks the Admin's **password again** and a typed confirmation: the **exact name** for one, the **number** for several; a wrong password is recorded. Something past records point to (a role someone once held, a group that gave roles) stays in the history, retired for good, and can't be restored; what nothing points to is deleted. Not in the bin: access reviews (the audit record) and online pages & mail (Disconnect keeps their messages).
- 5 Dec (structure branch), **built-in roles can be retired too**: any built-in role except the Admin's (sign-in security) and the CEO's (the top) goes to the recycle bin once **no seat does its work** (filled or empty: HR changes or closes those seats in Teams & people first); people given it on top are moved or ended as with a custom role. In the bin it can only be restored, never deleted for good (a company may need that work again), and while it is there HR can't make a seat for that work. Each role row shows a bin icon, or a lock on Admin and CEO.
- 6 Dec (structure branch, the live copy on this computer only), **live's data in the new structure**: `npm run live-copy -- --container <live database> --replace --split` reads one.bishnoi.ai's databases (read only), restores them here apart from the practice copy, makes the copy safe (channels off, nobody signed in), then **splits the companies**: GPI's employees (by Employee ID) leave 2MG's database for Getmeds' own, each with the same team box, seat and seat login (Saroj keeps fin1; the 2MG seat they left gets the next number), their password, PIN and HR record as they are; their 2MG record is closed with its history (orders, visits, attendance stay 2MG's: 2MG invoiced them) and gives its sign-in email to the person's GPI record (one sign-in per human; the email is written in the leave note). Someone already in both (Gilbert) gets their 2MG seat on their GPI record. Nobody is added from HR's 27 Nov sheet (older than the data). `npm run practice:live` then fills the central sign-in: every account made, none held back, and every one of 4,724 sign-in names reaches the same person as today. Still to decide: GPI's 9 Rx MedReps and Nicka Masusi have no boss in GPI (theirs were Javed Shaikh and Subir Dey, 2MG); 21 2MG people whose boss moved to GPI report to the next boss up for now; 9 active 2MG people have no email (they keep the old sign-in until HR gives one). A seat that is the person's own login (Gilbert's hr2 and hr2@getmeds.ph) no longer holds their account back.
- 7 Dec (structure branch), the developer: **the split goes by Employee ID**, not HR's sheet: 2MG-… stays in 2MG, GPI-… goes to Getmeds (`align-companies.ts --by-id`, used by `live-copy --split`); emails stay as they are, nobody is added, and someone with no ID stays where they are (listed). Someone in Getmeds without an ID (Gilbert) is found by name, not made twice. Bosses left as they are for now. On a scratch copy of the last live copy: 84 2MG and 32 GPI people each in their own company, 162 accounts, none held back, 4,732 of 4,732 sign-in names the same.
- 7 Dec (structure branch), the developer: **the desks' common password is taken off** (reverses 231). One account per person: one password opened all three desks, and what was done on the screen was written in someone else's name. Management, Finance and Dispatch sign in with their own login like everyone (it already lasts their working day, and a shared computer keeps up to five accounts to switch between). Gone: the desk screen's sign-in, the Admin panel's "Desk password" box, and their API (`/api/auth/desk`, `/api/settings/desk-password`, now 404). Migration 0201 removes the stored password and ends any desk screen still open.
- 7 Dec (review of the structure branch, for Aryan): **eight errors found in the new access pages are fixed.** (1) The login of the Admin, the CEO or HR is changed or moved by the Admin alone; HR no longer can, and sees no login button on their pages. (2) Nobody adds to their own access: the Admin cannot tick a permission into, or link a set to, a role it holds itself. (3) The CEO and Admin roles are never given on top of a seat, to a person or a group, and never copied; the CEO is told of every role given. (4) A role given on top now shows its pages under "Given to you" in the menu and the company's orders in full; an order's own steps (approve, confirm payment, invoice, pack, ship) stay with the people seated at Management, Finance and Dispatch, and the refusal says so. (5) The ready-made set "Order approver" is named for what it does: "Returns and customers approver". (6) A refusing policy asks first, saying how many people and which things it stops; switching one on asks too. (7) "Why remove it?" in an access review and "End role" on a group are the page's own box: Cancel keeps the role. A review no longer lists a retired group's roles. (8) HR's dashboard says "not in yet" out of the people who clock in (the CEO does not), as Attendance does.
- 7 Dec (377), Aryan: "for a B2B bulk order (say a big hospital) the customer first sends what they need; we write back our quotation with our rates; they approve it or ask for the rate to go up or down; then it becomes an order (sales order or purchase order, I don't know which) … check whether the system has it; build it well; it connects in many places". **It was missing for businesses** (only the Online desk's patient enquiry had a one-version quotation; a seller went straight to the order form). **Built: section 38.** The words: what we send is our **quotation** (QT-…); when they agree it is our **sales order**; the customer's own paper is **their purchase order**, its number and file kept on our sales order. A seller writes a quotation for a business (Quotations → New quotation, or the customer's page), a rate per medicine beside the list price, the last day the rates hold, terms; prints it or marks it sent; writes the customer's answer (accepted, another rate asked, refused); another rate is a new version and every earlier version stays as the customer saw it; once accepted, with their PO number and file, **Make the sales order** opens the order form filled, nothing typed again, and from there it is an order like any other (Management, stock held, Finance's invoice with the PO number, Dispatch, collection). A quotation holds no stock and counts for no sale; the medicine's page tells Inventory how many pieces sit on open quotations. An order cancelled or taken back puts its quotation back to Accepted, on the seller's To do. Connected: the customer's page (its quotations and New quotation), the menu link with its count (equal to the To do tab) for those who sell to businesses and their leads and heads, Management's and the CEO's read-only list, the order's page and Management's price check ("Priced as the customer accepted on quotation QT-…"), the medicine's page, three data checks (a quotation and its order agree; one order per quotation; every sent version kept). No new business rule: a rate under the list follows section 18 (the seller's reason, Management decides on the order); **question 78** asks whether such a quotation should wait for Management before it goes out. Pressed on a test copy with test data: as Ryan (hospital seller) every button of the list, the form (new, change, new version), the quotation's page, each box (sent, sent again, the three answers, PO number, cancel), papers (attach, take off, open), the print page of the current and a replaced version, Make the sales order and Place order; as Management the read-only list, the order's price check and both approvals; as Inventory no menu link, "No such page", and the medicine page's quoted pieces opened; as the team lead Daniel the menu count and the team's quotations; the list, the page and the form at phone size. Two orders were followed to the end. The first (short stock held by Management, received by Inventory, approved, invoiced, packed, delivered with the DR photo, paid in two payments) through the server as each seat; the second on Finance's and Dispatch's own screens: Finance (Sarla) saw the quotation's number as plain words and the hospital's PO paper under Papers, come from the quotation by itself, the PO number on the invoice, and approved; Dispatch (Tiara) packed, shipped, opened the delivery receipt (the PO number on it), attached the signed receipt and marked it delivered; Finance recorded the payment and the order read Completed, the quotation "Sales order made". The printer's own box was not opened. Counts equal their lists for the seller, the lead, Management and the CEO. Tests: 21 new for quotations, and the menu, render and medicine tests extended. Checked: API 1,214 tests in the full run (the 130-person test among them), web 297 tests, both type-checks. Not live.
- 7 Dec (378), Aryan, on question 78 (he first pressed "Management first", then, once told it meant an Approve button on the quotation itself): "why make it so complicated; a quotation is also a kind of order the MedRep makes; Management already checks an order's price: a low one it rejects, a right one it approves; the same here; why take it as a separate order; put it in the process already built". **A quotation has no approval step of its own.** The seller writes it and gives it to the customer; on their yes it becomes the normal order, and Management approves or sends back its price there as on every order (section 18). Nothing was built for an approval on the quotation; section 38 stays as built in 377, and question 78 is closed.
- 7 Dec (379), Aryan: "work on the CEO's screens, specially Reports: not easy to understand, not easy to reach, I can't tell what is where; Top customers opens in the middle and its first customer opens nothing; did you remove any reports?; the left menu is messy; see how Zoho makes a custom report and build it better in ours". **Nothing had been deleted; the CEO's menu was hiding Finance's pages** (since the 1 Dec Finance menu rebuild a folder inside a folder showed as one dead link: Financial reports, Invoices, Chart of accounts and more). Built: **All reports** (one list of every report, search, groups, stars, kept reports), every page opens at its top, **every row opens the record or the list behind it** with a Back, and the **report maker** (nine things to report on, days and compare, group by two, any columns, any filters, sort, save and share, CSV, Excel, Print; 25 ready-made ones). The CEO's menu: one short Reports group, Finance's folders back, the repeated Customers folder and the History folder gone with every page still reached. One name for one thing ("Top customers", "Person report"). Management and Finance get an All reports link. Interim defaults: CEO, Admin, Management and Finance make reports, a seller is refused. Question 79: emailed on a schedule? (PLAN 39)
- 7 Dec (380), Aryan, on 379 as delivered: "it still isn't good, you didn't put life into it; Home is as it was, on top this big 'who is where'; my data is scattered, I can't tell what the most useful things are, who bought the most is far down in a small box; think practically; who is whose head, whose MedRep brought how many orders, from where: the whole chain, none of it is there; proper sections: the hospitals under us, the doctors, the orders, which stock is where; on Reports: All, Starred, Kept reports, what is written there? Javed's business, Vanessa's, isn't clear; CRR, NBD, all in one chain; everything is scattered." **My miss: 379 fixed Reports and left Home as it was.** Built (section 40): the CEO's Home in a new order: four small figures; who bought most, who sold most, what sold most; **the sales chain** (business and head, team and team lead, each person, and under a person the customers the orders came from, every line the sum of the lines under it and equal to the list it opens); one block each for hospitals, doctors, orders (by kind of customer, by step) and stock (every warehouse, each opening its own stock); Needs you; then the detail, the KPIs, the desks; the people (the "who is where" map) at the foot. Each figure once, nothing removed. All reports: four plain choices in place of twelve tabs (By business, By subject, My favourites, Reports I made); By business shows the same chain and, for the business or team pressed, its reports, each opened for it alone. Pressed on a copy of the local data as the CEO: every link on Home (the four figures, the 27 rows of the three lists, all 291 links of the chain with every line open, the 37 of the sections, the 93 of the lower parts, every button), with Today and Last month; every seat's count against its list (53 seats this month, 11 last month, none differing; 91 orders = the businesses = the kinds); on All reports each of the 17 businesses and teams with every one of its reports, the nine subjects, a favourite put and taken, a report made and found by the search; Management, Finance and the Admin each have the three choices (By business is the CEO's) and Management and Finance are refused the CEO's figures; Home and All reports at a phone's width (the by-business list ran off the side and was fixed; names in the chain wrap). Seen, not changed: a team's Division pages (B2B team, CLIDP…) show the Division whole, so they are listed apart and said so.
- 7 Dec (381), Aryan, on 380 as delivered (three messages): "why is the middle of the cards so empty; throw Needs you down; check repetition; Activity on their orders becomes a very big block, make it show more; check the order flow, I don't think it is wired all the way; Hospital Division, which departments are inside isn't clear, it is still not built properly; this photo you must treat as God; in the sales chain you didn't open things and look: click Hospital Division, then TeleSales, see what comes inside, then inside that; the same in every section, however long it takes; 'Change its people' should not be here, and see the clutter at HOSP, so many rows on top". **Second pass on the CEO's Home, the chain and the pages behind it** (section 40). Home: repeats cut (channels three times, customers by kind twice, orders by step, a second At work today, People by department), the four cards filled, Needs you below the money, the KPIs and the desks. The chain: HOSP is a level of its own naming its five teams and whose it is, so is B2B Telesales with CRR and NBD; a person with no target and no order goes in the quiet line; the PAP box is no line; under a person every customer and under each every order with its step. A count is the list it opens, put right where it was not: the ring's six counts, "waited over 2 days" (said 30, opened 64), "over 60 days late", the Division tiles, the warehouses (expired pieces counted on Home and not on the stock page). One word for a step in the report maker and the Person report; the Person report counts orders as the chain does. Team page: "Change its people" off, the team switch one row with a button up (a sliding row on a phone), first 10 rows and 12 cards with Show all, "Under Vanessa Escalderon" for HOSP. Customer's page: Activity 6 rows, then Show more. People today folds the not-started. Pressed on a test copy as the CEO and, read-only, as Vanessa, at desktop and phone width: every count on Home against its list (18 in the cards, 6 kinds, 10 warehouses, 6 ring, 10 tiles, 53 seats' order lists, 91 orders in all), the nine jumps, the top-three rows, each business of the chain to its people and their orders, the team page of TeleSales, HOSP, Mindanao, RX Business and B2B Telesales, the switch on the seven other lead pages, All reports by business for HOSP, a seat's page, the Person report, the stock page by warehouse. Not changed, for Aryan: questions 80 (an office seller's place and the "MD Telesales" title in Hospital TeleSales), 81 (the photo against the tree) and 82 (a head's Home in Hospital Division and Sales & Marketing). Tests: the API's and the web's whole suites.
- 7 Dec (382), Aryan: "people can leave, so the place is the big thing, not the people's names: that desk, that screen; one place where I see it, take a person out and bring a new one; see whether it is HR's or the Admin's; build it well". Found: it was there but hidden and person-first (12.2, 26, 34). Built (41): an office seat's place is its desk ("Desk b2b5", its own login ID) on every screen, never the name of whoever sat there ("LONIE · Lonie Ann Neri"); Teams & people leads every row with the place and says who sits there now; a new tab All seats lists every seat with Empty alone; HR has "Has left" and "Put a person in" on the row; the CEO, who is refused by the server, sees no change buttons (HR's work by 34; the Admin through HR). Question 80 closed, 83 added (Modern Trade's two seats named after people).
- 7 Dec (383), Aryan, asked whether the CEO should also take people out of a seat and put new ones in: "HR only". As built (41): HR does it, the Admin through HR's account, the CEO sees it.
- 7 Dec (384), Aryan, on Modern Trade's two empty seats called "ARLENE" and "JASPER" (question 83): "you name it accordingly". They are said by their seat, "Seat mt1" and "Seat mt2", on every screen, until given towns or an HQ's name (41; a one-time step marks the two by their exact names). Question 83 closed.
- 8 Dec (385), Aryan, with a picture of an n8n workflow: "our whole company in this look, fully working, in one place", then "RX Business, not Javed, and all the MedReps behind it; full screen; not one thing of the company missed". Built: Company flow (42) in the CEO's and the Admin's menus: the work from enquiry to money and back, stock and buying, returns, HR, and every business, department and team by its place with its seats; every figure opens its list. All seats takes a place and a job.
- 8 Dec (386), the user, on the old Getmeds hub's prices (`docs/FROM-GETMEDS-SYSTEM.md`): "keep that". An order line's price keeps up to 6 decimals of a peso, as the hub since 4 Dec (240 × ₱158.33333 = ₱38,000.00, where ₱158.33 gave ₱37,999.20; Zoho SO-70707 keeps the rate as typed and rounds only the line). The price is centavos with up to 4 decimals (`order_item.unit_price`, `sales_return_line.unit_price`, numeric); each line's amount is rounded to a whole centavo once (`amount`, kept by the database), and the order total, invoices, returns, reports and the books add those amounts. The order form and Edit items take up to 6 decimals; a price shows all its decimals, totals 2. Discounts, quotations and tenders stay at whole centavos (`orders/price.ts`, migration 0205).
- 9 Dec (387), the user, on the companies' accounts: "we fix all accounts; follow our algo", the second accounts made "anyway", each person asked to add another email they read, "directed to the main work email they have right now"; the marketing activities' departments "configurable"; roles and permissions "plan this, clean this first". Section 43; `person.mailbox` and `person_email` (migration 0206), "Other emails" on the profile and its reminder bar, `scripts/supervisor-accounts.ts`.
- 9 Dec (388), the user: "we have there the add for another medrep; we need those things, fix this form" (the old Getmeds hub's order form). A MedRep raises an order for a colleague, a MedRep or a team lead (covering one on leave, out on call, sharing a territory): "Whose order is it?" on their form starts as "Mine"; the order is the colleague's (their sales and target), it keeps who raised it, and both see and follow it. A team lead or head picks among the MedReps and team leads under them, Management and the Admin anyone; the Online desk raises its own only. The customer's MedRep is never put in for a MedRep's own order (`orders/service.ts` forWhom, orderForList, pickedMedrep).
- 9 Dec (389), the user: "integrate TrulyFreeOCR so MedReps don't need to type much; the fields fill from the paper and stay editable", for every app. One document reader (section 44): TrulyFreeOCR with Tesseract in its own container (`workers/ocr`), the API's one way to read (`ocr/engine.ts`), files read in the background per company and seen only by who handed them in (`ocr/jobs.ts`, migration 0207), and the order form's PO number filled from their PO.
- 9 Dec (390), the user, on the new order form: "where's the OCR? This form isn't a proper professional setup: tight, odd gaps, word chips instead of icons, no colour or hierarchy." "Fill it from their PO" now opens the form (a photo, a dropped file or a pasted screenshot fills the PO number, attaches the PO and makes the order "With their PO"); the order types and programmes are tiles, each with its icon, colour and what it asks for; whose order, the Division, Sub-division and HQ share one row; Customer details is grouped under Delivery, Payment and timing, Doctor and remarks; a missing order type or PO number now counts on its own part.
- 9 Dec (391), the user, on Admin → Users: "can you tag accounts that are in field and office?" Each account has a Field or Office tag beside its position, and the page filters Everyone · Field · Office with counts. A MedRep as their seat says; a team lead or manager in the field when a field MedRep seat is in the unit they lead or below it, else as their team's line says (Hospital in the field, Telesales in the office); everyone else in the office. Each company's own chart decides: a second account's team placed at the top of the other company's chart (GPI's NCR 1 and NCR 2) reads Office until HR puts it under its line.
- 9 Dec (392), the user, "continue" (reading a patient's papers): a patient's order fills from its papers. "Fill it from their papers" at the top of a Patient, Senior / PWD or Guarantee letter order: the prescription fills the patient's name and the doctor to look for, the senior citizen's or PWD's ID its number and name, the guarantee letter its programme, number and amount; the papers are attached under Documents. Never over what was typed (PLAN 44).
- 9 Dec (393), the user: a configurable administration on Zoho One's model ("Admins configure, the system enforces, users follow"). Decided: roles the Zoho way (section 43's cut is replaced), a rule builder in the database, Orders settings first, the Admin and app admins. Built: Admin → Orders settings (fields asked or hidden, dropdown lists, layout and validation rules), followed by the order form and refused by the server; one dropdown table for every app (Books' became it); setup changes on the Audit page (section 45).
- 9 Dec (394), the user, "continue": the company's security policy (passwords, locks, how long a sign-in lasts, shared computers, two-step by role), followed at sign-in and refused by the server; role, permission, account and setup changes on the one Activity log (section 45).
- 9 Dec (395), the user, answering: "Add extra apps only", "Keep the team rule", "Door only": App access in the Admin panel, apps given on top of a person's own department to a role, a group or one person, opening sign-in, the tile and the menu; taken back with a reason; on the Activity log (section 45).
- 9 Dec (396), the user: "Apps should be given to them", then "it's set as Dispatch app here": a role given on top brings the app of its own name only (Dispatch → Dispatch), never others; Groups show their apps by name (section 45).
- 9 Dec (397), the user, Allysa given Head and Team lead: "isn't it we need to fix?": a seat role given on top brings its desk, and the session works in that role there; back to the seat's role in their own app (section 45).
- 9 Dec (398), the user, on Finance's desk: "remove this things also in the system about the on the desk setups": **"On the desk today" is gone** at Management, Finance and Dispatch: no list of the desk's people in the menu, no Take orders / Stop taking orders, and no orders shared out or evened out to those taking them (this undoes the sharing of 18 Nov (110) and 19 Nov (126)). Each desk is one queue: an order waits for anyone at the desk, who acts on it, or takes it (Management's "I'll handle it", Finance's Take). What is done stays in the name of whoever did it; Team figures and each person's page stay, without the hours taking orders; the CEO's "At the desks now" card went with it. The old starts (`desk_shift`) and gives (`order_assignment`) stay as history.
- 10 Dec (399), the user: "remember the apps in here? Bring it back when signing in"; not sure where to go, a link to sign in plainly; no app picked, the Employee portal; an app picked, only if they may open it, else an alert: **/signin shows the apps again** (Selling, Operations, Office), each opening its own sign-in (`/login/<key>`), with "Not sure where to go? Sign in to your Employee portal" on top (`/signin?portal=1`: the remembered accounts, then the login ID and password, landing in the portal). An app's sign-in lets in only a login that may open it (its own department, a role given on top or an app given by name, PLAN 45); otherwise "You can't sign in to <app>: this login has no access to it." in an alert over the form, with "Sign in to your Employee portal instead". "My portal" is now called **Employee portal** (the menus' way back, the apps menu, the top bar).
- 10 Dec (400), the user: "complete the apps" (the top bar's apps menu showed only the Employee portal and MedReps), choosing "All apps, open the sign-in": the apps menu lists the person's own apps first, then every other app; one they don't have opens that app's sign-in (`/login/<key>?switch=1`, "You're signed in as …" with Cancel), which lets in only a login with access to it, else the alert; the one signed in stays until then.
- 9 Dec (401), Aryan: "every app its own reports beside it; for the CEO many kinds: type a medicine or a person, tick who sold it, to whom, its expiry, every combination; then deploy". Built (46): Look it up, eight new things to report on (sold by batch & expiry, shelf by batch, moves, deliveries, returns, bought, people, attendance), groups of up to four, a Reports page in each app's menu.
- 9 Dec (402), Aryan: "do more improvisation and deploy from chrome". Look it up finds a doctor (by PRC no.) and a town; "Ask in one press" ready questions for each kind picked; the date line and one-row wording (46).
- 10 Dec (407), the team's proposal, decided by the developer: **Sales Hub and CRM replace the MedReps, Team leads and Heads doors**; My team inside each app for leads and heads, team leave approvals in the portal, the Reports app for the top; Bidding, the Online desk and PAP keep their own apps and hand their orders to Sales Hub. Plan only (47).
- 10 Dec (408), **Sales Hub and CRM built** (47, steps 1 to 7): the sellers' three doors become Sales Hub, CRM and PAP (PAP's people only); old links open Sales Hub; each seller's own menu shared out by page, nothing lost; My team in each app, team leave and attendance in the portal.
- 10 Dec (409), the user: **an app picked at sign-in opens that app** when the login may open it (else the alert that it can't, as before); "Not sure where to go" opens the Employee portal. Already signed in, an app's sign-in page opens that app.
- 10 Dec (410), the developer: **sample accounts for every app** in 2MG and Getmeds on this computer's practice copy (`apps/api/scripts/sample-accounts.ts`, practice only): 19 each, `sample.<job>@2mginc.com` / `@getmeds.ph`, made as HR makes people, shaped like the 2026 chart (Sample Hospitals: Business Mentor > District Sales Coach > CHC; one MedRep per other channel, Bidding, PAP, the Online desk, and one per office desk). Their password is `SAMPLE_PASSWORD` in `apps/api/.env`, never in code. Checked: each opens its own apps only.
- 11 Dec (411), the developer: **Sales Hub is one app** (47): CRM and PAP, their own apps for a day, are sections of it (Sell, Customers, PAP for PAP's people), since CRM was 1 to 5 pages for most sellers and PAP 2; old CRM and PAP links open Sales Hub.
- 11 Dec (412), the developer: **the home address `/` is the company's home page for everyone, signed in or not** ("we just want to see the home; don't enforce too much"). A person's own Home (their dashboard) moved to `/home`: every menu's Home, the sign-in's landing, the app switch, the logo inside the app, the Home's month and tab addresses, and old updates that linked `/` go there.
- 11 Dec (413), the developer: on this computer's practice copy only, **everyone's sign-in says their job and place** (`apps/api/scripts/practice-logins.ts`): `medrep.hosp-pasay@2mginc.com`, `teamlead.hosp-ncr-1@…`, `head.rx-prescription-business@…`, `finance.finance-coachee@…`, `office.it-division@getmeds.ph` and so on, two alike numbered, and their names say the same ("MedRep HOSP Pasay", "Finance Coachee 2"); the System admins and the samples keep theirs; all with the practice password from `apps/api/.env`. 138 people, each checked to sign in.
- 11 Dec (414), the developer: **B2B and RX have MedReps in the office and in the field** (and PAP too), with different screens, so on the practice copy their sign-in and name say which (`medrep.b2b-office-new-business-development@…`, `medrep.rx-field-taft@getmeds.ph`, "MedRep RX Field Taft"; a word is no longer said twice). Today's data has B2B all office and RX all field, so two more samples show the other kind in each company: `sample.b2b-field@…` and `sample.rx-office@…` (21 each). 180 accounts, each checked to sign in.
- 11 Dec (415), the developer: **PAP is ours, not every company's**: a switch per company on our control panel (`/control`, a company's ⋯ → Switch PAP on/off; `company.features` in `bishnoi_control`, `migrations-control/0006`). Every company on the list keeps PAP; a company added from now starts without it. Without PAP: nobody is the PAP person, so guarantee-letter cases stay on the Online desk and sellers place the letter's order themselves; Hand to PAP is refused and hidden; the PAP pages, the PAP section of Sales Hub and the Admin's PAP app are gone from the menus; nothing is deleted. `/api/me` carries the company's extras (`features`).
- 11 Dec (416), the developer ("finish both"): **Marketing activities (MKTG)** from the old Getmeds system (48): the form, the approval line with the emailed one-time link, another amount at the Head's step, Finance's release and the liquidation as journals in our books, the Admin's departments and lines; in Sales Hub, Finance, Management and the Admin's menus, with a count of what waits on the person.
- 11 Dec (417), the developer: **the Create New Order form without the photo reading, in low fidelity**: the "Fill it from their PO" panel, the patient papers' panel and "Read it from their PO" are gone (papers are still attached under Documents); the form is black and white with no icons (`.lofi` in `styles.css`, the form only; the rest of the app keeps its look).
- 11 Dec (418), the developer: **the Create New Order form without the five steps across its top** (General, Customer, Medicines, Documents, Review and place): each part's own heading still says what is left to fill.
- 11 Dec (419), the developer: **Create New Order's Place order button alone at the bottom right, a normal size**: the bar with the total and the "8 to fill" count is gone (the total is in the confirm window; each part's heading says what is left).
- 12 Dec (420), Create New Order: each part's heading shows its name only (General, Customer details…), no number before it.
- 12 Dec (421), Create New Order: each part's heading is its name alone; no description under it, no "to fill" count, no date or seller beside General, no price note beside Medicines.
- 12 Dec (422), Create New Order: one whole form in one card, not sectioned; the five parts have no card or heading of their own, and Place order sits at the card's bottom right.
- 12 Dec (423), Create New Order: the medicines come first, then whose order and the customer, then the papers. A medicine added before the customer is picked takes that customer's own kind of price once they are, unless a price was typed for it.
- 12 Dec (424), the developer: no Bidding list price. A bid's price is set for each tender by the bidding team, approved, and the lowest wins; it is the tender's own (its lines), and an order for an award takes the bid's prices. The old sheet's Bidding prices stay stored as history and are offered nowhere (Inventory's prices, the order form, the Online desk). A government buyer with no award starts from the Hospital price, and the tender finder's starting price is the Hospital price. The medicine panel on the order form shows, under each price, the Divisions that sell at it (Patient: RX Business, MD Telesales; Hospital: TeleSales, HOSP; Doctor: RX Business, MD Telesales, TeleSales, HOSP; Distributor and Drugstore: B2B, CLIDP, MT), and the SRP for every Division.
- 12 Dec (425), the developer: sample accounts for each Division's office and field people, in 2MG and Getmeds (practice copy only, `scripts/sample-accounts.ts`): HOSP office (field: the Sample Hospitals CHC), MD Telesales field (office: sample.telesales), TeleSales office and field, CLIDP office and field, MT office and field, PAP field (office: sample.pap); RX Business and B2B had both already. BID works in the office only. All 18 sign in with the practice password and come in as their Division, office or field. The list of every sign-in is in `~/v2-data/practice-logins.txt`.
- 12 Dec (426), the developer ("I should see the prices assigned to this Division"): on the order form the medicine panel and each line's price choices show only the picked Division's prices (RX Business: Patient and Doctor; HOSP: Hospital and Doctor; B2B, CLIDP, MT: Drugstore and Distributor; MD Telesales: Patient and Doctor; TeleSales: Hospital and Doctor), plus the customer's own kind when they are another kind, plus the SRP. Changing the Division moves a line to that Division's price. Divisions without a list (PAP) show every price.
- 12 Dec (427), the developer: each medicine on the order form is one line: its name with an "i" (hover or focus: pack, VAT, prescription or not, price each and packs, the SC/PWD price, stock coming, Dispatch's news), the price as one list (the Division's prices, then Other price… or Their PO's price…), − how many +, the amount, + Free and ×. Out of stock shows beside the name; Other price opens its box under the line.
- 12 Dec (428), the developer ("follow how ovio does it"): the order form's medicines set out as ovio's quotation lines, like an invoice: the columns named once (Medicine · Price · Qty · Total), one ruled row per medicine with its generic name under it and the "i" for the details, + Free and × at the end; a free line and Other price's box sit under their row; the medicine search under the list.
- 12 Dec (429), the developer: on the order form, Select medicine is back at the top, above the medicine lines.
- 12 Dec (430), the developer ("in finance we should have promos and bundles, assigned to each Division, like ovio"): Finance's Promos & bundles page (Sales & Collections). A promo is % off, ₱ off each piece, a special price or Buy X Take Y, for the Divisions ticked (none: every Division) and optionally one kind of customer; a bundle is two or more medicines at one set price, for its Divisions. Finance, Management and the CEO set and end them; nothing is deleted. The order form offers only the picked Division's promos and bundles; a bundle is added whole, its price shared over its medicines, and changed by whole sets. The order form's "+ Free" is gone: free goods come only from a Buy X Take Y promo. Inventory's existing offers are these promos.
- 12 Dec (431), the developer: on the order form the customer comes right after the medicines, then Whose order / Division / HQ. The order type follows the customer: a patient's order is Patient or Senior / PWD, with Guarantee letter a tick of its own (its fields show only when ticked); a business's order is With their PO or No PO. Nothing to pick before the customer; the customer list is no longer narrowed by the order type.
- 12 Dec (432), the developer ("merge it in one, a search box combo box with a dropdown… + add customer when the name isn't showing… a duplicate warning, maybe it's just a typo"): the order form's customer is one box: typing drops the list under it (the latest ones before anything is typed; arrows, Enter, Esc), and its last line adds what was typed as a new customer, the window opening with that name. The new-customer window's "Already on file?" now also finds names spelled a little differently (a few letters added, dropped or changed, or the start of a longer name), so a typo isn't added as someone new.
- 12 Dec (433), the developer ("cluster the fields that pop up with the things that trigger them… the GL isn't just for patients, Senior and PWD could have those too"): on the order form each field that appears sits under the choice that brings it: Senior / PWD's ID (OSCA or PWD number, name on the ID) under the order type, Their PO number under With their PO, the letter's programme, number and amount under the Guarantee letter tick. The Guarantee letter tick now goes with Patient or Senior / PWD: a senior's or PWD's letter order keeps their 20% off and no VAT (the order stays a guarantee-letter order, carrying their ID).
- 12 Dec (434), the developer ("put the customer at the very top; the price defaults to the customer's type, a doctor must be the doctor price, still open to pick"): on the order form the customer (and its order type) comes first, then the medicines, then delivery, payment, Whose order / Division / HQ and the documents. Each medicine starts at the customer's own kind of price (a running promo for them still comes first); picking or changing the customer moves every line to theirs, unless a price was picked or typed by hand. The price list stays open to pick another. An order being fixed or approved keeps its prices.
- 12 Dec (435), the developer ("adding a customer is based also on the user's Division"): the Add a customer window offers only the kinds the Division sells to: RX Business and MD Telesales patients and doctors, HOSP and TeleSales hospitals and doctors, B2B, CLIDP and MT drugstores and distributors, BID government buyers and hospitals. From the order form it follows the Division picked there; elsewhere the seller's own Division(s). Management, the CEO and the Admin still add any kind; Add a new doctor stays a doctor.
- 12 Dec (436), the developer (Brave's saved address "Lasam, Cagayan" covered the City or town list): the place picker's box is marked as our own search list, so browsers and password keepers don't offer saved addresses over it; and "Town, Province" typed (or filled in) puts that province's town first.
- 12 Dec (437), the developer: the Add a customer window's "Kind" reads "Customer Type".
- 12 Dec (438), the developer ("Yes do it, finish it": the customer form from getmeds-system and ovio together): Add a customer asks a patient's or doctor's title, first and last name (the name is made of them); every new customer's street address (Dispatch delivers to it); a delivery address of its own when it isn't the address ("Deliver to this address" unticked; the order form fills it in); a business's person to call, their position and phone (the order form's receiver). Under "More about them", each Customer Type's own questions, from ovio's forms: a finer type (Oncologist, Fellow, Resident; Cancer center, Dialysis center; Drugstore chain, Wholesaler; DOH office, LGU), category A/B/C, business potential and landline for doctors and businesses; a doctor's department, patients a day, products of interest, top three molecules with patients a week, birthday, marital status, anniversary, interests; a patient's gender and birthday; a hospital's cancer patients a month, cancer types and formulary; a drugstore's or distributor's monthly volume and products carried; a government buyer's procurement office and PhilGEPS reference. A doctor's qualification and gender stay the field-work profile's. The customer's page shows the answers. Admin panel → Customer form (the Admin and the CEO): rename a question, change its choices, ask it of other Customer Types or only some Divisions, make it needed, hide it, or add a new one; answers stay kept when hidden. Also: Finance's Promos & bundles page sent its forms wrongly (the save was refused); fixed.
- 12 Dec (439), Add a customer: the "already on file" notice waits for the whole name (a person's first and last name, a business's name of 5 letters or more), or a phone or PRC number; it leaves out the title ("Dr."), counts only the same name or one a few letters off, and shows the one customer it found, with up to two more named on one line, not a list.
- 12 Dec (440), Add a customer: the name comes first (a person's title, first and last name on one line; a business's name), then the phone.
- 12 Dec (441), Add a customer: a patient has no title, just first and last name; a doctor's title is Dr. or Dra.
- 12 Dec (442), Order form: picking the customer fills the delivery address, the receiver's name and number (a business's person to call, else the customer); a new customer replaces what the last one filled, what someone typed stays. The doctor is one box like the customer's: the matches (or the hospital's doctors) drop down, the last line adds the typed name as a new doctor; the separate "Add a new doctor" button is gone.
- 12 Dec (443), Order form: under Payment terms, what the term means for this order: each payment, how much and by when, counted from the day needed (PDC and NET days, month ends, down payment splits, cash on delivery, agency-paid). Empty terms preview the customer's file terms.
- 12 Dec (444), Every phone box (customers, their person to call, the order's receiver, PAP, Online, points, HR, sign-up, profile) has a country picker: Philippines first, about 25 others. A Philippine number is kept as before (0917 123 4567), so numbers on file still find their person; another country's as +65 8123 4567.
- 12 Dec (445), A customer is one record with two ways to fill it: its own form and its order. Adding a customer needs only its Customer Type, name and phone (and a doctor's PRC number); email, address, a business's licence and papers are optional there (the licence and papers folded). The order form asks for what the customer's file still lacks (a hospital's, drugstore's or distributor's TIN, licence and three papers) and keeps the order from going until they are filled; on placing, they are saved onto the customer's file (new /api/customers/:id/complete fills only what is missing, never wipes), and a customer with no street address takes the order's delivery address. The server keeps Management's papers check as before; it doesn't refuse the order itself.
- 12 Dec (446), Sample customers for the practice copy (apps/api/scripts/sample-customers.ts): each sample seller adds 1 to 3 of their Division's kinds in 2MG and in Getmeds (60 in all: patients, doctors with PRC, hospitals, drugstores, distributors, a government buyer), some whole with their licence and three papers, some with only a name and phone, so the order form's "The customer's licence and papers" shows. On the order form, a business's papers missing from its file are asked only there, no longer again in the order's own papers list.
- 12 Dec (447), Order form: the medicine search sits under the lines, so each medicine found is added at the foot of the list. Picking a customer opens one short window: what they still owe (unpaid, and how much is past due) before going on, and for someone who ordered before, "Same as their last order?" with Repeat last order (its medicines and quantities, delivery address, receiver, remarks, order type and terms filled in), New order, or Pick another customer. The confirm window says what they owe too. The phone box's number part no longer gets squeezed out by a full-width field.
- 12 Dec (448), Hand to PAP: the seller fills the whole order form first (customer, medicines, papers as the customer type needs), plus the letter's agency, GL #, GL date, GL amount, the cash the patient adds and pick up or deliver; the hand-over carries all of it onto the PAP case (lead.cash_added, lead.fulfilment, lead.handoff; migration 0213) and the case shows the cash and pick up or deliver.
- 12 Dec (449), Order form: clicking into the empty Customer box lists the seller's customers of the Division's types straight away (ordered for lately first, then by name, 12 shown); typing narrows them. The old "Fill the five parts" line under the title is gone.
- 12 Dec (450), Every form keeps a draft on this device by itself (apps/web/src/drafts.ts): one watcher for the whole app saves what is typed in any form or pop-up a moment after typing stops, and puts it back when the same form opens again with those boxes empty (a note says so, with "Clear them"). Per person and company, 7 days, at most 40 forms; never passwords, files, one-time codes or search boxes; dropped once the server takes the form's change. Nothing is sent to the server, so it costs the API and the database nothing. The order form keeps its own fuller draft (medicine lines, the guarantee letter's details), now saved by itself instead of by the Save draft button.
- 11 Dec (451, numbered 409 on main), Aryan, with two pictures: "take off the small-box chart, put the CEO's there, this design everywhere the small boxes were, and deploy". The Admin's Organization (Company chart, /company) and the team page's The team (/my-team, for the CEO, heads and leads, with its ?unit= team switch) now draw the CEO's Org chart, the circles: heads, their teams, managers and each person with how far they are against the month's target; find, open all, heads only, zoom, the whole screen; a circle opens its side panel and its page. Change teams stays on the Company chart. The old small-box chart is drawn nowhere now.
- 13 Dec (452), Aryan, after one website order was run from the website to Paid: "fix everything you found; every price, setting and offer is the CRM's, the website only brings the orders in; give the website its own price list here; an offer reaches a website order only when it is made for the website". (1) A **Website price list** (migration 0214): a medicine's Website price sits with its other prices in Inventory (a piece and a pack), offered on no order form; a website order's case is priced from it (the patient's where a medicine has none), so the website's own price is no longer "above the patient price" for Management, and the stock link sends it to the website as its price (a medicine not on the list goes as before: the SRP, the patient's price below it). A data step ("2026-12-13 website-prices") fills the list once with what 2mginc.com sold at on 13 Dec, so nothing changes for a customer. (2) **Offers for website orders**: an offer or promo may be for "Website orders"; an order that came from a website (sales_order.website) takes only those, never a patient's or every buyer's offer, and no other order takes them. A Buy X Take Y for the website goes to the website with the medicine (it is shown there); a price offer goes as the website's sale price. (3) A website order's **documents are filed as their paper** when they arrive (prescription, senior citizen's or PWD's ID, the patient's ID, the letter): nothing left "to sort". (4) A website order of **over-the-counter medicines alone asks for no prescription**, on the case and on Management's check (the website sells a prescription medicine only with its prescription). (5) A plain website order is **asked for no patient ID** (the website asks for none): not on the case, not by Management, not on Finance's paper list; a discount's or a letter's ID stays needed. (6) Record payment opens on **Cash** for a cash-on-delivery order. (7) The delivery status the website's admin reads says "Not approved yet" / "Being prepared" instead of "Draft" / "Confirmed".
- 13 Dec (453), Aryan: "all the control is the CRM's; switch on what has to be on". The 2MG website's **stock link is on** (Channels), and the website's medicines are joined to this CRM's by the id it sends them under. A second data step ("2026-12-13 website-prices-joined", apps/api/src/online/website-prices.ts) gives the Website price to the joined medicines the first fill missed because their name is spaced differently here ("AnnaGet 1mg"): the website's own price of 13 Dec, so none shows a sale it never had. A medicine whose pack holds a different count here is left for Inventory to set. Website prices stay Inventory's to set, with every other price list (Aryan: one person sets every price).
- 13 Dec (454), The last thirteen website medicines (CarboGet, DoseGet, EpriGet, PacliGet, MethoGet, Ondenget, the infusion set), whose names here differ too much from the website's to pair by rule, are paired by hand and given the website's own price of 13 Dec on the Website list (data step "2026-12-13 website-prices-paired"). Aryan also had every priced medicine here put on the website that day, pharmacy items included.
- 13 Dec (455), Aryan (two cards side by side): "no solid colours, keep it as in the second photo, everywhere", then: only the tags. A card's tags (customer type, Online · website, payment terms like COD, PAP · GL, B2B) are soft outlined pills as on the Leads card, not bold blocks; the card's background, its avatar and its status pill (Delivered) stay as they were.
- 13 Dec (456), Hand to PAP picked up: only the delivery part (address, receiver) is hidden and not asked; payment, date needed, the doctor and the customer's remarks stay on the form (the remarks were hidden with the delivery yet still asked).
- 13 Dec (457), the developer: the order form has no "Missing" list any more. The Place order (or Hand to PAP) button always works; with something left, it marks each of those fields red with "· needed" and scrolls up to the first one, and the marks clear as each is filled. Only what has no field to mark (a rule) is said in words by the button. The form's black and white is now grey colours instead of a grey filter, so the red marks show. Device-side only: nothing more is sent to the server.
- 14 Dec (458), the developer ("wrong ui red line, is this how professional do it?"): the marks on what is left are now the usual form-error look. Only the box's border turns red, with one short line under it saying what to do ("Pick a customer, or add a new one.", "Add at least one medicine.", "Fill this in to place the order."); the label stays as it was. A paper row gets a thin red bar at its left and "Add a photo of it before placing the order." under its name, no box around it. By the button, one calm line: "4 fields still need filling. They're marked in red above." The order type is no longer named before a customer is picked. No server cost: all in the browser.
- 14 Dec (459), the developer ("fix ui first"): the "Same as their last order?" window is tidied. Its medicines sit in a small list, the name on the left and how many on the right. Under it, New order and Repeat last order sit side by side at the same size, and "Pick another customer" is a plain link under them, so nothing wraps or gets cut off in the small window. No server cost.
- 14 Dec (460), the developer ("this too"): the order form's next refill box is tidied. Its title is "Next refill (optional)" with the question under it. The 15, 30, 60 and 90 days sit as one joined set of buttons, with "Or on a day" beside it at the same height and Clear at its corner. The Note has its own label and is the same size as the other fields. No server cost.
- 14 Dec (461), the developer ("the GL and the sources are redundant, put it in the Sources, one setup"): the "Guarantee letter: an agency pays for it" tick and the Programme tiles are gone. For a patient in a PAP Division, the Source list starts with a group "Guarantee letter: an agency pays" (PCSO, IAPF, DSWD, Office of the President). Picking one makes it a guarantee letter's order: its programme and agency follow the Source, and the letter's details open right under the Source. Patient or Senior / PWD stays picked as before. Picking any other source makes it a plain order again. The agency is still asked only for IAPF, which names none. No server change.
- 14 Dec (462), Aryan: "look at Inventory properly, what is extra, what is clutter, what could be easier; open Zoho too", then "Yes, do all". One low-stock rule (free to sell at or under its level) on Overview, the medicine list, To reorder and Buy again (they said 0, 3 and 4); vendors' old Zoho balances shown as "owed from before" on Purchases and the vendor (₱1.28M owed with ₱0 in bills); one code per medicine (the SKU); Batch trace says the city once; a request's answer opens the medicine. Menu 19 → 13: Medicines, Stock by warehouse and Stock report are one item with three views; the count tiles are filter buttons; Batch trace and the stock report sit in Inventory reports; the Books view buttons are gone (kept on records that came from the old system). Adjustments and Transfers: "New adjustment" / "New transfer" take many medicines in one form, all saved or none, a refused line named. The medicine page shows only warehouses holding it; the purchase order's medicine box is wide and takes the SKU too. The practice data's two vendors (Natco Pharma, Beta Drugs Ltd.) put under Inactive by a one-time data step. The old demo stock lines ("taken off before going live") stay: they are the record of that stock leaving.
- 14 Dec (463), Aryan, from his boss: "do encoding under 2MG products and map with our 2MG website and keep it real time sync". A medicine is encoded once here (Inventory → Medicines & stock → Add medicine; Inventory gives it a Website price, see 481); it is on the website under its own id from then on. The stock link now sends a change within seconds of any save (a price, an offer, a medicine's details, stock in or out), no longer only every ten minutes; the ten-minute pass stays. New view Medicines & stock → **On the website** (Inventory, Management, CEO, Admin): the website's price a piece and a pack (and the sale price when a website offer runs), the stock it shows, Up to date / Changed: going now / New: going now, and filters On sale there, No website price, Shows out of stock, Waiting to send, Not sold.
- 14 Dec (464), the developer: plan for **the CRM as its own app again** (49), beside Sales Hub. Sales Hub keeps the selling; the CRM takes customers, doctors, hospitals, prospects and accounts, leads, calls and refills, visits and the field. Four parts from ovio fill it: Attention and win-back (its home), one timeline per customer, a Deals pipeline, and clean-up tools (merge duplicates, hand over or share a customer, saved filters, bulk changes). Plan only; built in five steps.
- 14 Dec (465), the developer: **the CRM is its own app** (49, step 1) beside Sales Hub, with Today first in its menu; Sales Hub keeps the selling.
- 14 Dec (466), the developer: **one timeline per customer** (49, step 2) on the customer's and the doctor's page: orders, payments, quotations, calls, visits, samples, follow-ups and papers, 30 at a time.
- 14 Dec (467), the developer: **the CRM's Today** (49, step 3), a seller's home in the CRM: customers who stopped ordering (win them back, with the call logged there), follow-ups due, calls promised back, quotations with no answer.
- 14 Dec (468), the developer: **Clean-up** (49, step 4): customers that look like one, merged into the one kept (nothing deleted); customers handed to another HQ in bulk, each move written down; saved list filters on the device. Sharing a customer is not built.
- 14 Dec (469), the developer: **Deals** (49, step 5): a board by stage to won or lost, with each seller's target a month. The Admin's page for the stages is still to come.
- 14 Dec (470), the developer: **Proof of payment sits under Payment terms**, asked only when the terms pay before delivery (advance, cash, due on receipt, a down payment). Cash on delivery and credit terms ask for no proof; the order goes "on payment terms" by itself. It is no longer in Documents.
- 14 Dec (471), the developer: **sample CRM and Sales Hub work** on the practice copy (`scripts/sample-crm.ts`): for every sample seller in 2MG and Getmeds, past orders with gaps, three customers who stopped ordering (due, late, lost), follow-ups, a call to make back, a quotation with no answer, deals at each stage (one won, one lost) with a target, a look-alike customer, and new orders placed through the app. Runs again without doubling.
- 14 Dec (472), the developer: **the CRM's Dashboard** is its first page (from ovio's seller home); Today moves under it (`/crm/today`). Four figures (won this month against the target, open deals, quoted this month, customers kept), the orders of the last 12 months (the old system's included), To do (due now, next 2 weeks), My customers (kept, due or late, at risk, lost), deals by stage, deals closing soon, and the latest quotations. A seller sees their own, a lead or head their team's. Each part is a few capped rows or twelve month sums.
- 14 Dec (473), the developer: plan for **Field, an app of its own** (50) for the seats that work in the field and their leads: My day, tour plan, visits, samples, expenses and their own customers move there from the CRM; its Dashboard shows the field KPIs (calls a field day, coverage and frequency, tour plan kept, sales from their area). Plan only.
- 14 Dec (474), the developer ("complete it"): **Field is its own app** (50): field MedReps and the leads and heads with field people open it (checked on every sign-in); a field MedRep's apps are Field and Sales Hub, and a plain sign-in opens Field; the field pages leave Sales Hub and the CRM for them. Office MedReps are unchanged.
- 14 Dec (475): **Field's Dashboard**: calls a field day, coverage and frequency, tour plan kept, sales from their area, the field score, today's route, who isn't seen yet this month, samples in hand.
- 14 Dec (476): **the Field work card's new weights**: calls 25, coverage 20, frequency 15, tour plan kept 15, sales from their area 25 (new: this month's orders from the customers they visited in the last 90 days, against their target); day reports sent shown, not weighed.
- 14 Dec (477): **the lead's field view** on Field's Dashboard: each field person's four KPIs and score side by side (40 shown). Sample field work for the practice copy.
- 14 Dec (478), the developer ("This page could not open" on Field's All my customers): the customers list asked who is signed in after it had already shown its loading state, so React refused it the moment the list arrived. It now asks first; the page opens. Field's other pages checked in a browser as the Rx and Hospital field samples.
- 14 Dec (479), the developer ("they must put a list of what they need to visit in there, otherwise their leader can, like a pin on the map"): **Places to visit** on Field's Dashboard: the planned visits two weeks ahead on a map at the customers' pins (orange), the ones on their list not seen yet this month (red), the list by day, and **Add a place to visit** (whom, which day). A lead adds one for any of their field people (checked on the server: only the people they lead); the person sees it with "added by" the lead. Sample pins and the next days' visits for the field samples.
- 14 Dec (480), the developer ("it doesn't look like a real map like Google Maps"): Field's maps (Places to visit, People today) use OpenFreeMap's full-colour street style (Liberty: roads in colour, parks, water, buildings, shop and clinic names) instead of the grey Positron; the visits still to do are blue and bigger so they stand out from the roads. The Territory Map keeps the grey one under its coloured regions. Still free and open (OpenStreetMap).
- 14 Dec (481), Aryan: "'Management gives it a Website price': don't. The Inventory person adds all the prices; Management has nothing to do with it. Explain start to end: vendor, then purchase order, then receive; which section, what to fill, what happens; simplify if it can be." **Prices, promos, offers and PCSO's vendor prices are Inventory's and the CEO's** (were Management's and the CEO's); each company's own who-may-do-what is moved by the one-time step 2026-12-14 prices-are-inventorys; the medicine page and the order form say Inventory. Management keeps the price check at approval and the cold-chain box price. Walked on a copy, Inventory then Finance: new vendor (Net 30) → its New purchase order → Save and send → Receive 300 with batch and expiry → bill → Finance's Record payment (the bill filled in) → Paid; vendor page, Bills and Payments made agree. Simpler now: a medicine typed short ("imatinib") offers the medicines it may be, one press each, before it is bought as an item with no stock; the order's Payment terms box shows the vendor's usual terms (kept when left empty); the bill's Due date fills from Net N days (a Net 30 bill was due the day it came).
- 15 Dec (482), Aryan: "is the Online person's report made properly? How much business came from the website, how much from which channel of which Messenger, how much he typed into a lead himself (that came by a call), how much from which website: build it properly and push it." Found: the Online agent's Online reports page listed nothing for them (its reports were the CEO's and Admin's only), and enquiries were grouped by a raw source only (no website or page by name, cancelled and draft orders counted). Built **Online reports → Where the business came from** (section 7): tiles for the whole desk, Website, Messenger, Typed in by the desk (Email when anything came by it); a line per website, per Messenger page and per what was typed in (enquiries, became orders, orders, sales); a line per agent (typed in themselves, sales by way in); the orders behind any line, each opening its order and its enquiry; Today, Last 7 days, This month, Last month, This year or any days. In the agent's menu (Online reports) and in Reports for the CEO, Admin and Management. Reports → Online Cases now splits by the same way in and place, the desk's cases only, drafts and cancelled left out. The report maker's enquiries gained Came in by, Which website or page, Typed in by and Sold; the desk opens its own reports and reports on its enquiries, Management reads enquiries too (one-time step 2026-12-15 online-reads-its-reports gives each company's sets). Walked on a copy with 13 enquiries (two websites, two pages, calls, a walk-in, a referral) and 9 orders, one cancelled: the page, the two ready reports and Online Cases all come to the same ₱3,098.80; each agent's split checked by hand.
- 15 Dec (483), the developer ("do DRY, KISS and SOLID, 1 to 4"): the list of data shapes the API sends and takes (apps/api/src/types.ts, 10,048 lines) is now 35 files by area in apps/api/src/api-types/ (orders, customers, field, crm, payroll…), each importing only what it uses; types.ts re-exports them all, so every screen and route imports from the same place as before. Nothing changes for people.
- 15 Dec (484), the same: the order rules on the server (apps/api/src/orders/service.ts, 4,313 lines) are seven files by step: scope-sql (who sees which orders, the shared columns), reading, board, detail, placing, acting, papers. service.ts re-exports them, so every route imports as before. The shared columns live in scope-sql, which imports none of the others, so loading order can't break. Nothing changes for people.
- 15 Dec (485), the same: the label around a form field (its name above, its problem below) was copied into eight pages; it is now one Label in the shared screen kit (apps/web/src/ui.tsx), used by Field's visits and expenses, HR's holidays, leave and schedules, the org dialogs and the access pages. Looks the same.
- 15 Dec (486), the same: the Create order form (apps/web/src/orders/order-new.tsx, 4,478 lines) is now a page of about 110 lines and 13 files in apps/web/src/orders/order-form/: state.tsx keeps the form (useOrderForm, what it keeps; orderView, what it works out once the medicines are in), and one file per part: top, customer, medicines, delivery, general, documents, review, dialogs, plus the pieces it shares (kit, customer-pick, pap, terms). Each part reads the whole form from one object, so the code inside each part is the same as before. The red marks after Place order reach the checker through a ref, because the checker is worked out after the medicines load. Looks and works the same; checked in the browser (the red marks, Repeat last order).
- 15 Dec (487), the developer ("make them color both"): the Territory Map uses the same full-colour street map as Field's maps (OpenFreeMap Liberty: blue sea, roads, parks, towns); its Classic look no longer paints the sea and the page beige, and its areas lie lighter over the map so the roads and towns show through.
- 15 Dec (488), the field rep's day rebuilt from the approved mock (Desktop/field-mock): a field MedRep's Home in Field is **Today** (`field/today.tsx`): the route on the street map in order, Start my day (with the tour plan's work and towns; asked only when the plan names none), a dark bar with the time worked and progress, the next stop only (Directions, I'm here: starts the day if needed, checks in, opens the visit), the route list, a stop that can't happen gets a reason or another day, Add a stop, End my day (the day report). The KPIs moved to **My numbers** (`/field/numbers`); My day is no longer listed for them. One's own open visit opens the short **visit screen** (`field/visit-now.tsx`): purpose, each medicine with the doctor's answer, samples, next visit, photos taken in the app or uploaded, a note, Take an order, Finish visit, Couldn't see them; the full report stays one tap away (`?full=1`). What the short report doesn't ask is worked out: met, promotional (both with an order), business when an order was placed else none, productive when the doctor will or already prescribes (else the lead decides). Typed answers stay on the device until finished. I'm here no longer waits for the purpose (it is still needed to finish the visit). Server cost: none new, the same day and visit calls.
- 15 Dec (489), Today fixed after the developer's look on a phone ("too many navigations, top and bottom; nothing can be moved; no location of the field rep"): the dark Working bar on top is gone (the status, time worked and progress sit at the top of the card); the map fills the screen and moves and zooms, with a find-me button (the rep's own place, a blue dot that follows them); with no stop pinned it opens on where the day started, then on the rep; the card slides down (the map takes the screen) or up (the whole route), by dragging or tapping its handle; on a wide screen the route sits beside the map. A day with no stops says "No stops yet today" with Add a stop (it said Route done, 0 of 0 done).
- 15 Dec (490), Field "Whom are you going to see?" window: the kind, town and reason are dropdowns instead of rows of chips; the list shows the first 30 matches with "Type a name to find the rest", and the server returns at most 31 rows a search (was 300), so it stays quick however many customers there are. A doctor not on the rep's list shows their specialty and town instead of "Not on my list".
- 15 Dec (491), Field "Whom are you going to see?": the search and the list are one search box with its list dropping under it; tick as many as needed, each picked one shows as a tag under the box (with x to remove), a tap outside closes the list, arrow keys and Enter work too.
- 15 Dec (492), Field visit picker moves smoothly: the list slides open and closed (200 ms) instead of jumping, a picked name's tag fades in, and the tick and row colour change softly; all of it is off for people who ask their phone for less motion.
- 15 Dec (493), Field visit photos and files show how they are going: "Uploading…" with a spinner while sending, then a green "Uploaded" tick with the photo's small picture once the visit has it, or "didn't go through" with Try again; the card says "N of 6 · saved to this visit".
- 15 Dec (494), Field visit page: I'm here starts the day too when it hasn't started (it said "Start working first"): with the tour plan's work and towns, or the Start working questions when the plan names none, and the check-in follows by itself.
- 15 Dec (495), Tour plan with the map, "like Today": tapping a day shows it beside the street map (place, the stops in order, numbered pins and the route line; tapping a stop flies the map to it); a stop not pinned yet says "Pin it" and opens the pin picker "like Lalamove" (the map moves under a fixed pin, Where I am, Use this place once zoomed in close). A hand pin is the first one by anyone in the field who sees the customer; moving a pin already there is the team lead's (POST /api/mr/clients/:id/pin, places inside the Philippines only). The place and its questions still open in the day's window (Change / Set the place).
- 15 Dec (496), One search-and-pick box for the app (combo-pick.tsx): type, the list slides open under the box, tap to pick, picked ones stay as tags with x. The visit picker, the town picker (every place that asks a town) and "working with" all use it. One "where do you work" form (mr/day-place.tsx: the kind of day as a dropdown, the towns, working with) for both Start working and the Tour plan's day; the Tour plan's day window only asks the place now, its stops are beside the map.
- 15 Dec (497), one address box everywhere: every address in the system (order delivery, a customer's Deliver to, quotation, dispatch, Books billing and shipping, BIR registered address, a person's home address) now uses the same address box: street, then the city or town found from our place list, then its barangay; it keeps the address as one line "street, Brgy. X, Town, Province". The work-town pickers in HR use the same search-and-pick box. No server change: the town and barangay lists are files read once on the device.
- 15 Dec (498), Field Today: tapping a stop in the route (or its pin) no longer opens the visit; the map shows the road from the rep to that stop, as Google Maps does: a blue road line, the rep's own dot, and "14 min · 9.4 km from you by road", with Directions, I'm here or Open the visit, and Back to your route. The road comes from an open road router (OSRM, OpenStreetMap's roads) asked by the phone itself, so our server does no work; with no road found it draws a straight line and says so. The router's public server is for light use; we can host our own later (one line, field/road.ts).
- 15 Dec (499), a switched-off customer no longer reads "Couldn't load this customer": the CRM's Today and Dashboard skip follow-ups, calls back and quotations of customers switched off or merged; opening one that Clean-up merged goes straight to the one kept, and one switched off says "This customer is switched off. Their orders and history are kept." with Go back.
- 15 Dec (500), a switched-off customer's page opens to read only (Aryan's rule, nothing with history is deleted): a note "Switched off" on top, their orders, timeline, files and prices as before, and no buttons or next steps; editing, ordering, quoting and deals on them are still refused by the server. A merged one still opens the one kept.
- 10 Dec (501), the user: HR's menu in the names of the HR Portal HR already knows (HR-PLAN step 7.9): **HR Dashboard, Employees, Attendance Today, Leave Requests, Form Requests** (one page, two links, each with its own count), **DTR**, **HR Documents**; groups **Leave & Attendance** and **Payroll**; page titles to match; the CEO's view of HR says Employees. Only HR's menu: the employee portal keeps its names.
- 16 Dec (502), Aryan, after testing Inventory ("इन सबको ठीक कर दे"): our own pickers on the purchase order, the bill and the payment (vendor, warehouse, medicine, account, tax No tax / 5% / 12%); vendor's payment terms fill the order; a new vendor or medicine added from the box; Excel template and fill on purchase orders, adjustments and transfers; extra cost as a pop-up and only on the last step; Paid step says Finance pays; "Free to sell" → "Physically available" everywhere; the medicine page's added-by, batch rows (SKU, received by, cost of one) and the batch's full record with its cost breakdown; one prices form and one promo-or-offer form (5.1). Consignment at pharmacies waits for Aryan's answer on how a pharmacy is billed.
- 16 Dec (503), Aryan ("Bill on their report"): stock at pharmacies (consignment). Each warehouse is ours, a pharmacy's or not for sale; a pharmacy's stock is out of physically available, normal orders, samples and default picks; Inventory → Stock at pharmacies adds a pharmacy, sends and takes back stock by transfer, and turns the pharmacy's report of what sold into its order (Management approves, Finance invoices, packed from the pharmacy's shelf); the medicine page's "At pharmacies" with a dropdown (5.1).
- 15 Dec (504), the developer ("the quotation form: easier, direct, fewer clicks"): the New quotation form is one form, no numbered parts, the order form's way. The customer first in the order form's search box (their customers show before typing; + Add a new one); the medicine search on top with Enter to add (adding one again adds a piece); one line each: price from the lists the seller's Division quotes plus "Our own rate…" (opens the rate and its reason), pieces with − and +, the amount, x; the code, VAT and stock behind an "i". Rates hold for 7, 15 or 30 days in one tap (or a day); payment terms a dropdown starting on the customer's own; Deliver to filled from the customer. What they asked for, their reference and our printed note under More details. Total and Save at the bottom right; Save with something left marks it in red. No + Free (promos give free pieces). No server change.
- 15 Dec (505), the developer ("make it like the create new order, even the UX"): the quotation form is laid out and works like Create New Order: the same title and one white card, the customer's search box and picked card, the medicine lines with the same columns, the i for details, − and +, and the search under the list; Our own rate opens the order form's amber box; rates hold for, payment terms with what they mean, deliver to; the sums at the foot and Save alone at the bottom right; what is left is marked in red on the field, as the order form does. Screen only.
- 15 Dec (506), the developer ("practice:live eats too much RAM"): the practice app on a computer runs the API and the web app as one plain process each (no pnpm or shell in between), each with a memory ceiling, and a database pool of 3 per company; Postgres starts in its own process group so Ctrl+C no longer leaves it stuck holding its port, and a database that holds the port but doesn't answer is restarted by itself. Development only.
- 15 Dec (507), the developer: (1) Add Customer asks the Customer Type first, on its own: Individual (Patient, Doctor) and Business (Distributor, Hospital, Drugstore, Government); Individual or Business is a tag that follows the type, never picked. (2) No Order Type to pick on Create New Order: it follows the customer, what we receive from them: a hospital or a government buyer is With their PO (its PO number asked), a distributor, a drugstore or a doctor is No PO, a patient's is the patient's with Senior / PWD a choice in their card (a guarantee letter still picked in the Source). (3) Both forms in five headed parts, no numbers: Customer Details, Delivery Address, Attachments, Order Details, Terms and Conditions. On the order: the medicines, Whose order / Division and the source, date needed, doctor and remarks under Order Details; the payment terms and placing under Terms and Conditions. On the customer form: how they order (price and PO) and the More about them questions under Order Details; how they pay and the credit limit under Terms and Conditions (set by Management).
- 17 Dec (508), the developer: (1) Sales Hub's menu has the seller's customers again (Look up, the CRM's same page and name). (2) A customer served by two or more teams: each team sees only its own dealings on the customer's page and timeline (orders, invoices, payments, refunds, quotations, calls, visits, samples, follow-ups). A MedRep sees their whole team's (their team lead and the MedReps under them), a team lead their team, a head every team under them; Management, Finance, the Admin, the CEO and the desks see all, with a new card "Who has dealt with them" (each seller, their team lead, orders, when last). Which customers each sees is as before. (3) Overdue: the customer's whole past-due amount shows as a warning on their page and the order form, never a stop (Finance has the final say); a seller is told how much is on their own team's orders, another team's is never named.
- 22 Dec (509), the developer: (1) A Doctor may send a PO or not ("baka may time na hingin or minsan hindi"): on Create New Order a Doctor's order is No PO by itself, with a tick "They sent a PO" that asks for their PO number and the PO, as a hospital's. (2) Pharma only for now ("focus muna sa pharma"): no work to fit the screens to other kinds of business. (3) Fixed: a team lead's or a head's customer page failed to read its orders (the team circle of 508 sent their own ID untyped).
- 22 Dec (510), the developer ("sige simulan na"): PLAN 51, each app on its own, step 1: in our control panel each company's apps are switched on or off (a company's row ⋯ → Apps). An app switched off: nobody of the company signs in or switches to it, its tile goes, the Admin can't give it; nothing of its data is touched. Administration, CEO and Office staff are always on; every company starts with all apps on. Each switch is on the panel's activity.
- 22 Dec (511), the developer ("sige"): a visit's Productive, worked out when a field MedRep taps Finish visit: **Yes** when an order was placed at the visit or the doctor already prescribes; **Pending** when the doctor only says they will prescribe (the team lead decides), or met with no order; **No** when the doctor wasn't seen. Before, "will prescribe" counted as Yes (`apps/web/src/field/visit-now.tsx`).
- 23 Dec (512), the developer ("need malog din para sa ui/ux… meron silang choice sundan din to"): PLAN 52 and [UI-GUIDE.md](UI-GUIDE.md): one look for every app in the shadcn admin style, HR (8 menus) and the Admin Console (7) first, corporate words, the accounts workflow (Employee ID as the switch, the work email moving with the designation, the Administrator's Pending actions). The mock is docs/mocks/hr-admin-people.html. A page moves over when it is next worked on; nothing built yet; the colour and font question is open.
- 23 Dec (513), the developer ("proceed"; look: "Bagong pattern, asul at Poppins natin"): PLAN 52 step 1 built. HR's sidebar is eight links (Dashboard, Employees, Requests, Time & Attendance, Payroll, Organization, Documents, Reports) and the Admin Console seven (Dashboard, Users, Access Control, Security, Audit, Settings, System Health); pages about one thing are tabs over each of them (`tabbed` in apps/web/src/menus.ts, drawn by section-tabs.tsx), so every old page is still one press away. HR's My Workspace left its sidebar: My payslips, My leave, Request a form and My documents are in everyone's account menu, and HR's own pages open in the Employee portal as everyone's (reverses 12 Dec). Order approvers stays HR's (PLAN 35), a tab of Organization. Organization and Company flow left the Admin's menu. Tests: hr-sidebar.test.ts rewritten (every old page still reached).
- 23 Dec (514), the developer ("tapusin mo na"): PLAN 52 step 2. **Reassign designation** (HR, on the employee record): outgoing employee (reason, last day: today or earlier), successor (an employee with an Employee ID, or keep it vacant), review; the outgoing employee is separated and the successor sits in the designation from the next day (`POST /api/hr/people/:id/reassign`, `hr/reassign.ts`). The work email goes to the Administrator as a **Pending action** (migration 0221 `pending_action`): on the Admin Console's Dashboard, Transfer asks that the mailbox password was changed in Zoho Mail, then moves the email to the successor with a temporary password shown once. The Dashboard also lists **Accounts requiring attention** (no Employee ID, no user account, the same email twice). The **Employee ID is required** on Add employee. Employees' views are a Status filter; Users has a Type filter (Employees / Non-employee accounts); the employee record has a left sub-menu; Add employee takes the name in parts; corporate words throughout (Designation, Work email, Separate employee, User account). Four new actions in the access catalogue (reassign a designation; see pending actions; transfer a work email; see accounts requiring attention). Tests: hr/reassign.test.ts.
- 23 Dec (515), the developer ("yung 1st image sana aim ko pati sa admin"): the employee record drawn as the mock: a plain head (picture, name, status, designation · department · Employee ID) with one button, Separate employee; a left sub-menu that switches the part shown (Overview, Employment details, Contact, Personal, Compensation and IDs, User account, Documents, Leave, History); each part's fields in boxes, two to a row, with its own buttons (Reassign designation, Move, Schedule and Edit on Employment details; Change or transfer on User account). Nothing the record showed before is gone. The Administrator reads every employee record and the Employees list (`RECORD_READERS`, "see people's records": HR, the CEO, the Administrator), and adds or changes none; Users' first column is the name, opening the same record.
- 23 Dec (516), the developer ("yung library ready made… color maintain… just the ui/ux need ko yung mismong nasa html"; scope: the whole shell and HR and Admin): **shadcn/ui** in the web app (Radix UI, cmdk; components in apps/web/src/components/ui; their colour names set to ours in styles.css, the brand blue primary, dark theme too). The shell as the mock: the sidebar's top block (logo, Bishnoi One and the company code, the app's name), small group titles, 32px items, the signed-in person at its foot opening the account menu; the fold button in the top bar; the top bar's search is a ⌘K / Ctrl+K command menu (the app's pages and tabs, and the same people and records search; command-menu.tsx). HR's Employees as shadcn's data table (text filter, dashed Status and Department filters with counts, checkboxes, status badges, ••• menu, pages); Add employee a page of its own (/hr/people/new) with a summary that follows what is typed and the required fields counted (a dialog still from the Org chart); the employee record's buttons and badge; the Admin's Users as the same data table (Status, Type and Works filters, ••• menu with View employee record) and the Dashboard's Pending actions and Accounts requiring attention as cards. Midnight keeps its dark sidebar. Not yet seen in a browser on this machine.
- 23 Dec (517), the developer ("masyadong siksik… kung anong feels sa HR dapat sa admin din… same sila ng nakikita"; then "di mo man ako pinag decide"): more room (table cells 16px across and 14px down, sidebar items 36px with wider groups, wider page margins). **One people table** for HR's Employees and the Admin Console's Users (apps/web/src/people/people-table.tsx): the same people, columns, filters and menu; Users reads HR's employee list and adds the non-employee accounts, with Two-step and Last sign-in columns and a Type filter. Designation, territory and who they report to are HR's to set; the Admin reads them. **One account menu**, at the sidebar's foot (the top bar's avatar only on phones), drawn over the page so it stays light in Midnight; apps are switched with the top bar's launcher (the sidebar's top block is the home link, no switcher chevrons). Bug: the Admin opening an employee record was refused by the record's own role list (now the same readers as the list: HR, the CEO, the Administrator).
- 23 Dec (518), the developer ("mas okay na ui/ux dito kung anong meron sa shadcnui talaga… sabog sabog ui natin"): the app's shared parts take shadcn/ui's look, so every page follows at once and no page needs its own: fields 36px with 6px corners and the brand focus ring; cards with 12px corners, the border colour and a soft shadow; panel heads taller with a semibold title; buttons 36px, medium weight, the secondary button outlined; page titles bold 24px with a muted line; tabs as shadcn's; figure tiles with more room; labels above their fields in 14px; dialogs with 8px corners and a dark backdrop; status pills as shadcn's badges; check boxes and radios in the brand blue. The account menu is compact, as GitHub's.
- 23 Dec (519), the developer ("ito talaga gawin mong pinaka basis… shade text… position, component, placement"; Poppins and the slate and light-blue colours kept): every table's heading as shadcn's (plain words, 13px, medium, the muted grey, no band behind it; Zoho's small capitals gone), a row lights faintly under the pointer, tables' boxes 8px corners; box headings (Eyebrow) as shadcn's card title instead of small grey capitals.
- 23 Dec (520), the developer ("yung libre, sige inter mo"): the free **shadcn-admin** (github.com/satnaing/shadcn-admin, MIT; the same stack: React, Vite, Tailwind, shadcn/ui) is the reference, as shadcnadmin.com's look without its paid templates. The app is in **Inter** (the public site keeps its Poppins); corners as shadcn-admin's (10px boxes, 8px fields and buttons); the current menu item and hovers on a neutral slate, not light blue (buttons, links, focus and the status badges stay in our colours); the top bar 64px; the page's content 24px down and no wider than 80rem, centred; the people table's toolbar, filters and pages 32px high as the template's, its cells a little closer.
