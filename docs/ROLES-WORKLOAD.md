# Who does what: each role's workload (5 Dec 2026)

Read from the system itself on the `structure` branch: each role's menu as the code builds it,
what waits in its queues (the menu's counters), and what the server lets it do. Headcount is the
practice copy's (the 2026 chart's people). The practice data has too little activity (19 orders,
no visits) to measure volume; the numbers that size the work (orders a day, visits, leave asked)
have to come from the live system or the old CRM.

## At a glance

| Role | People | Menu links | Main job | Waits for them | Decides |
|---|---:|---:|---|---|---|
| MedRep (field: Hospital, Rx, PAP) | 13 (all MedReps) | 22 | Visits doctors and hospitals, places their own orders, collects | Orders sent back, customers due a refill | Nothing on an order |
| MedRep (office: TeleSales, B2B, Bidding) | (in the 13) | 14 | Calls customers, places their own orders | Orders sent back, customers to call | Nothing on an order |
| Online desk | 2 | 17 | Messenger, website and email leads into orders; PAP patients; refills | Inbox, refills due | Nothing on an order |
| Team lead | 4 | 34 | Sells too, and runs a team: its day, visits, numbers | Team's sent-back orders, refills, team leave and forms | Tour plans, field expenses, team leave and forms |
| Head | 5 | 35 | Runs a division (channel): teams, targets, tenders | As a lead, for the whole division | As a lead, for the division |
| Management | 1 | 23 | Checks and approves every order; returns; new customers | Orders to approve, on hold, sent back, returns to approve and credit, customers to check | Approve, hold, send back an order; returns; new accounts |
| Finance | 1 | 41 | Money in (checks, invoices, collections) and the whole books: purchases, bills, banking, payroll to books, BIR | Orders to check, late payments, refunds | Confirms payment; invoices; credit notes |
| Dispatch | 1 | 15 | Packs, ships and delivers; checks returned goods | To pack and ship, on the road, on hold, returns to check | Courier, packing, delivery |
| Inventory | 1 | 22 | Medicines and prices, stock per warehouse, buying from suppliers, receiving | Medicine requests | What to buy; stock moves and counts |
| HR | 2 | 26 | People, joining (with their login), attendance, leave, payroll, org chart | Leave and forms, sign-ups | Leave and forms when the boss is the CEO, the Admin or nobody, and as everyone's backup; payroll before the CEO |
| In-licensing & Regulatory | 4 | 10 | Product registrations (CPRs), the pipeline, work log | Nothing counted | Registrations' progress |
| Office staff | 4 | 6 | Work log only (IT, design, marketing work happens outside the CRM) | Nothing counted | Nothing |
| CEO | 1 | 140 | Reads everything; approves pay | Pay changes and payrolls to approve, decisions | Salaries, payroll release, business rules |
| Admin | 1 | 14 | Sign-in security, the company's setup, audit | Nothing counted | Logins switched off, passwords reset |

Everyone also has: their portal (profile, leave, payslips, papers), Messages (five boxes: To
decide, Complaints and side-effects, Needs you, Updates, Chats) and the stock look-up.

## The order line: where the load passes

MedRep or Online desk places the order → **Management** approves (or holds, sends back) →
**Finance** checks the money and invoices → **Dispatch** packs, ships, delivers. A return goes
back the other way: Dispatch checks the goods → Management approves → Management credits it.

Every order passes three desks of **one person each**. The shared desk screens (Management,
Finance, Dispatch) let more than one person work a desk, but each desk has one person on the
chart today.

## What stands out

1. **Finance carries the most.** One person, 41 links: the whole order money side and the whole
   books (purchases, bills, payments, banking and reconciliation, payroll into the books, BIR
   returns). It is the widest job in the company and a single point of failure.
2. **Management is the bottleneck of every order.** One person approves every order, every
   return and every new customer. When they are away, orders stop (the "Stuck over 2 days" list
   exists for this).
3. **Team leads and heads do two jobs.** They sell (Create New Order, their own day) and they
   manage (tour plans, expenses, leave and forms, scorecards, targets). Their menus are the
   longest after the CEO's and Finance's.
4. **Purchases sit in two places.** Inventory and Finance both list Purchase orders, Bills,
   Payments made and Vendor credits. Who owns each step (Inventory buys and receives; Finance
   pays) should be written down, or the two will do each other's work.
5. **Leave is decided once, by the person's boss.** Or by a second approver HR names on the record,
   whoever decides first; HR decides when the boss is the CEO, the Admin or nobody, and can
   decide any as the backup. So team leads and heads carry most leave decisions, not HR.
6. **The CEO sees everything (140 links)** but does little in the system: approves pay, reads.
   The menu is a reading room, not a workload.
7. **Regulatory and Office staff are light in the system** (10 and 6 links). Their real work is
   outside it; the work log is all the CRM sees of it.
8. **The Admin is now only security** (since 4 Dec): HR adds people and makes their logins.

## To size the work properly

The menus say what each role does; how much needs the numbers from real use, read from the live
system without changing anything:

- orders a day, and how long each sits at Management, Finance and Dispatch (the Speed page has it);
- visits a day per field MedRep, tour plans and expenses per lead;
- leave and forms a month, and how long they wait;
- purchases and bills a month (Inventory and Finance);
- messages and leads a day at the Online desk.
