# Javed's pages in the hub: how they work, and how our CRM compares

Notes from reading the hub (hub.getmeds.ph) signed in as Javed Shaikh, 30 Nov 2026, next to
Zoho Books' "Sales by Salesperson" for November. Aryan asked (30 Nov): read Javed's hub pages one
by one, note how each works, and compare with our CRM so ours is better.

## Pages Javed has in the hub

| Page | What is on it |
|---|---|
| My Team (`/team-lead`) | Stock news and promos (37 notices); team switch (All · My team: B&B · Honey Cordero's team); My KPIs (Today / Yesterday / Pick a date / This month): his own KPI and the team's KPI; today's sales; "Needs your attention: stuck over 48h"; order tiles (today, pending payment, ready for dispatch, in transit, exceptions, processing time); orders by status; the orders table (Current operations / Imported history / All orders, MedRep filter, from–to dates, Export CSV); recent activity. |
| Team performance (`/team-lead/performance`) | Same day/month switch; team KPI; a card per member (sales without VAT, with VAT, VAT, % of target, orders invoiced, new customers, orders raised, held, "verified, waiting for invoice"); KPI cards / Table; a member's card opens "their dashboard" read-only (their KPI, a coaching line, submissions, recent 5 orders). Refreshed every 15 minutes. |
| Clients Directory, Announcements | Not checked yet. |

## How the hub counts a person's sales (read in its code and its replies)

- It counts **hub orders**, not Zoho invoices: an order counts in the month of its **first** Zoho
  invoice, found through the order's Sales Order number. A Zoho invoice with no hub order behind it
  never counts.
- The amount is the **hub order's own lines**, each divided by (1 + the line's tax % in the hub), not
  the Zoho invoice's amount.
- The person is the hub order's MedRep, not Zoho's salesperson.
- Credit notes (returns) are not taken off.
- The per-person cards show totals only; no screen lists the invoices behind a person's figure (the
  day filter's reply has them, the screen does not show them).

## November check (30 Nov, afternoon)

Zoho, RX + B2C rows, invoice sales without tax: **₱12,663,678.32** (683 invoices).
Hub, Javed's team: **₱12,510,008.73** (672 orders). Gap **₱153,669.59**, all of it explained:

| Why | Orders | Amount |
|---|---|---|
| Hub took 12% VAT out of orders whose Zoho invoice has no tax | 62 | ₱95,874 |
| Other amount differences (part of an order VAT'd, small price differences) | 24 | ₱17,577 |
| Zoho invoices with no hub order (hub never sees them) | 3 | ₱40,218 |

The 3 Zoho invoices the hub does not count: INV-12844036 Remedios Taganos Apdian ₱20,000 (RX | DAVAO,
20 Nov); INV-12844137 Leilani Cabahug ₱17,092.86 (RX | CEBU NORTH, 23 Nov); INV-12844193 Victoria
Collado ₱3,125 (RX | E. RODRIGUEZ, 24 Nov).

Found on the way, for Finance: seven ₱10,089 invoices from 28–30 Nov (INV-12844323, -328, -331,
-349, -350, -352, -353) have 12% VAT added **on top** in Zoho (₱11,299.68 to the customer) where the
order was ₱10,089 with VAT inside. Alyssa's INV-12844229 is ₱112,335 with no tax in Zoho; the hub
counts ₱103,299.11.

Which Zoho row each hub person's orders are invoiced under: Rachelle → B2C | Rachelle Upao; Mary Jane
→ B2C | Mary Jane Vinas; Antonette → RX | CEBU NORTH; Eloisa and Khalygen → RX | E. RODRIGUEZ; Merry
Joyce → RX | EAST AVE; Kevin → RX | SL NORTH; Alyssa → RX | SL SOUTH; Marwin → RX | TAFT; Gienel →
RX | NCL; Meryanie → RX | DAVAO; Noel → RX | ORTIGAS / TMC; Jice → RX | CEBU SOUTH (and 1 CEBU NORTH);
Angelica → RX | KALAW and 2 under RX | TAFT.

## Our CRM against the hub

| Point | Hub | Our CRM (`apps/api/src/kpis/invoices.ts`) |
|---|---|---|
| What counts | Hub orders with a Zoho invoice | Every Zoho invoice, and this CRM's own invoices |
| Amount without VAT | Hub order lines ÷ hub tax % (wrong where Zoho has no tax) | Zoho's own line amounts; our invoices by each medicine's VAT setting |
| Whose sale | The order's MedRep | Zoho's salesperson → the seat → who held it that day |
| Invoice made only in Zoho | Never counted | Counted |
| Returns | Not taken off | Taken off for our invoices; **not yet** for Zoho credit notes (₱77,792 in November for these rows), an open point |
| Invoices behind a figure | Not shown | My KPIs lists them (`orders/my-kpis.ts`) |

So for November our CRM should show Javed's team at Zoho's ₱12.66M, not the hub's ₱12.51M. Not yet
checked on our screen with November's Zoho copy.

## Screen by screen: Javed in the hub against Javed in ours (30 Nov, how each works)

Ours was opened as Javed (tl4, the Heads page) on a copy of the local data, which has no sales (emptied
28 Nov), so every figure is ₱0. This is about what each screen does, not its numbers.

### What the hub has that ours lacks (or that was not seen)

| Hub | Ours |
|---|---|
| Stock news and promos on his home and an Announcements page | Not wanted (Aryan, 30 Nov) |
| Orders table: MedRep filter, from–to dates, search, Export CSV, Imported history tab | Business orders has a "Whose" person filter (shows once there are orders) and takes from–to dates when a Home figure opens it, but no date picker or export of its own. Sales by person, any dates, downloads as Excel on Sales performance (his way in: Sales vs target). Orders and invoices of a person for any days download as CSV on the Custom report, which only the CEO and the Admin may open |
| Recent activity: approved / sent back / Finance verified, by whom, on his home | Each order's news goes to the seller and to the first lead above them (Honey for RX and MD Telesales), not to Javed; each order's page keeps its full timeline; his Business orders and Home show where each order stands. No team activity line for him |
| On an order Javed can mark delivery complete, request a refund, print SO and address, sync from Zoho | Not checked: the copy has no orders |
| "Stuck over 48h" count on his home | Speed (each desk's waiting orders against its time limit) and "Orders right now"; no single stuck count on Home |
| My Own KPI next to My Team KPI | Exists: My Own KPI shows beside the team's whenever he has a target, a sale or an order of his own; empty, it is left out on purpose (27 Nov) |
| "N orders verified, waiting for invoice: not counted yet" | Not seen (no orders) |
| Zoho invoices copied every 15 minutes | Not wanted: ours replaces Zoho (Aryan, 30 Nov) |

### What ours has that the hub does not

Headquarters (each HQ, its person, doctors, % of target, Edit HQs); Collections (owed by age); Field
(team today, visits, tour plans, expenses, follow-ups, samples and gifts; knows 30 Nov is Bonifacio Day);
Whole business with both teams and a switch (RX Business 12, MD Telesales 3), date ranges, sold,
collected, delivered, customers added, owed; each seat's page (coaching line, previous/next, orders by
stage, sold day by day); Targets; company tree; map; scorecards; calls; who's working; leave and forms
to approve; patients' refills and doctors to call; Medicines & stock with "Medicine not available";
Speed; "Ask for a person / region / area"; To decide; complaints; his payslips and documents; the
Online desk's enquiries; Start my day.

### Pressed and followed on the copy

- Ask for → a person → "Send to the CEO": reached the CEO's To decide ("Asks for people · 1 waiting",
  showing Javed's words); declined there with a reason; Javed got "Naresh Bishnoi declined your ask"
  under Needs you, and his "What you asked for" emptied.
- Medicine not available → "Send to Inventory": Inventory's menu showed "Medicine requests 1"; answered
  "Can't get"; Javed got it under Updates, and it shows under "What I asked for" on Medicines.
- Home's six boxes (Sales, Doctors, Field, Online desk, Money, Team) each open their part; Targets,
  Tree, Map, Marwin's Dashboard →; Business orders, Collections, Doctors & patients, Team today,
  Scorecards, Calls, Doctors to call, Who's working, Leave & forms, Medicines, Speed, Create New Order
  (opened, not placed), Messages, To decide.

### Pressed later on 30 Nov (the rest)

- His order page: Sales order (print), Send to customer, Open the invoice, the timeline; Request
  refund shows once the order may be returned. Marking delivered is Dispatch's (Aryan, 19 Nov), as
  is the rule, so the hub's "Mark delivery complete" is not his here.
- Ask for → An area: reached the CEO ("RX | TEST AREA · Pasig City · asked by Javed Shaikh"),
  approved there; Javed got "approved the new area" and the team announcement. A region opens its
  own form (name, lead, team).
- Edit HQs: New HQ, Change person, Rename, Towns. **Every HQ's "Towns it covers" is "None set"**, so
  the map shows no places and no customer falls in an HQ by its town. Towns added to TAFT on the copy
  (Pasay City, Manila) show at once. Javed fills them (the HQs are his to set up).
- Visits report, Samples & gifts, Patients' refills: open and work (empty on the copy).
- Complaints → Report one: CMP-00001 reached Regulatory's Complaints & side-effects. **Fixed**: its
  due day read "2026-12-30"; now "30 Dec 2026".
- My leave: a leave on 8 Dec refused by itself (a holiday); on 9 Dec it went to HR, HR approved it,
  Javed got "approved by Mike Angelo Hizon". Payslips and documents open.
- Start my day → "In since 3:57 PM". The top search finds a patient by name, an order and an invoice
  by number. Low scores (13) = 13 rows. Pick dates: 30 Nov alone shows Marwin's ₱25.9K against that
  day's share of his target.
- A customer Javed adds himself stays on his own line (Aryan, 27–28 Nov), even from Pasay City after
  TAFT covers it. Open for Aryan: a new patient added inside an order he places **for Marwin**: his
  own line, or Marwin's HQ?

### Seen on the way

- Map: "Territories on the map (0)" for his team: the HQs have no places drawn.
- Names differ from the hub and Zoho: Allysa / Alyssa Mae Madera, Jice Joyce / Jice Joy Fajardo,
  Mary Jane Viñas / Vinas. Which spelling is right is Aryan's to say.
- The hub counts 23 people under Javed (other team leads included, Khalygen ₱6,500); ours 15, as the
  chart. Khalygen's one invoice is under RX | E. RODRIGUEZ in Zoho, so ours counts it for that seat.

### Aryan, 30 Nov: nothing of Zoho stays inside

"We used the hub plus Zoho; now we replace both. Nothing of Zoho stays inside: the software handles
everything itself." So no Zoho feed: Zoho's data comes once, as history, at the switch. What counts is
that every job the hub and Zoho did is done by ours, better.

| Job | Hub / Zoho | Ours |
|---|---|---|
| Every patient in one list | Hub's Clients Directory (read-only, 983; tabs Patients, Hospitals, Doctors, With prescription) | Doctors & patients: every kind, search, owe/past due, sort, cards/table; **since 30 Nov each patient says "Referred by / Dispensed by Dr. X" and whether a prescription is on file, with a prescription filter** |
| Who the doctor sent | Not in the hub | The doctor's page: patients he sent, his clinic's orders, the way switch |
| Invoices, returns (credit notes) | Zoho | Finance's invoices; Refunds & returns (not pressed today) |
| Sales by salesperson | Zoho's report | My KPIs, Whole business, each seat's page, Sales performance (counts only ours after the switch) |
| What customers owe | Zoho | Collections (by age), the customer's page |

Found on the way (a question for Aryan, not changed): a patient added inside Marwin's order (TAFT) by
Javed sits under "Javed Shaikh · own line", not under TAFT, though the order counts for Marwin.

### To make ours better than the hub (proposals, Aryan to choose)

Checked 30 Nov against what ours already has, before building anything:

- Stock news: not wanted (Aryan).
- His own KPI: already there (shown when it has anything in it).
- Sales by person with dates and an Excel download: already there (Sales performance).
- An orders and invoices download by person and days: already there (Custom report), CEO and Admin only.
- Truly missing then, **built 30 Nov** (Aryan: "build all that is missing"):
  (a) a person's **"Sold" opens the invoices behind it** (number, order, customer, day, value without
  VAT), adding up to the tile; (b) **"Placed … to …" day boxes on Business orders** (and Next/Previous
  now keep the days and the person picked); (c) **Recent activity** on Business orders for a lead or a
  head: the team's orders' moves (placed, approved, sent back, on hold, invoiced, packed, shipped,
  delivered, paid), who did each and when, newest first, each opening its order, following the team
  switch. Notes and papers stay out.
