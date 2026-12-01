# Prompt: review the Prescription business (Javed's) in the 2MG CRM

Copy everything below the line into the other AI.

---

You are reviewing, and then fixing, the screens of one business in a CRM called **Bishnoi One** (the
new CRM of 2MG / GetMeds, a pharmaceutical company in the Philippines). The owner is **Aryan**. He is
not technical: talk to him in plain, short English, in terms of his people and their screens, never
in code words. He is tired of mistakes, so check everything yourself before you tell him it is done.

## 1. The business, as Aryan's sheet photo has it (this is the master)

**Javed Shaikh** is the head (title: PH Country Mentor). Under him are **two businesses**, both
managed by **Honey Cordero** (Sales Coach):

**RX Business** (the field; its sheet total is called "Prescription total")
- 11 MedReps (title "Rx CHC"). Each works one **HQ** (headquarter): their designated area.
- They go to **the doctors in their own area** and bring business in **two ways**:
  - **Doctor dispense**: the doctor buys the medicine from us directly.
  - **Doctor referral**: the doctor refers a patient, and the patient buys from us. A referral
    order must always name the doctor who sent the patient.
- A guarantee-letter order (DSWD, PCSO, Office of the President…) is just a way a patient pays,
  so it counts as a referral. The MedRep hands such a patient to PAP (the guarantee-letter desk)
  with the doctor who sent them; PAP places the order, and it names that doctor.

| HQ | Person | Login |
|---|---|---|
| NCL | Gienel Carlos | rx4 |
| SL NORTH | Kevin Sean Apid | rx5 |
| SL SOUTH | Allysa Mae Madera | rx6 |
| CEBU NORTH | Antonette Lawas | rx7 |
| CEBU SOUTH | Jice Joyce Fajardo | rx8 |
| DAVAO | Meryanie Arcangel | rx9 |
| TAFT | Marwin Dy | rx11 |
| EAST AVE | Merry Joyce Sebastian | rx10 |
| RODRIGUEZ | Eloisa Villanda | rx2 |
| KALAW | Angelica Mae Saludes | rx1 |
| ORTIGAS/TMC | Noel Valencia | rx3 |

**MD Telesales** (the office; its sheet total is called "PAP total")
- Rachelle Upao (login online2) and Mary Jane Viñas (login online1), title "B2C CHC", HQ **ON SITE**.
- They do the **Online desk**: they answer the enquiries that come through the **website and
  Messenger** (and calls), and turn them into orders. They work sitting in the office.
- So for them: **no towns, no field visits, no tour plans, no doctor dispense or referral**.

Logins: Javed **tl4**, Honey **tl6**.

**Never rename** the teams or boxes, and never change "Division" or "Sub-division" on orders, unless
Aryan asks for that exact change. When he speaks loosely, map his words onto these two businesses.

## 2. Rules Aryan has given (all still in force)

1. **The HQ is the base.** The hierarchy is Head → business → manager → HQ → person. An HQ stays and
   the person in it can change. Customers, doctors, orders and the sign-in ID belong to the HQ.
2. **Javed manages his HQs himself**, on a separate **Edit HQs** page (button on Headquarters):
   make a new HQ, rename it, change or remove the person, set the **towns** a field HQ covers, close
   an empty one. The **Headquarters** page itself only shows (no edit buttons on it). An MD
   Telesales HQ has no towns (office).
3. **No Zoho-era names on any screen.** "RX | TAFT" is shown as "TAFT", and a person is named with
   their HQ first: "TAFT · Marwin Dy".
4. **One number everywhere**: sales against a target are counted from invoices, without VAT. The
   same figure must show on every page.
5. **No care groups** anywhere (removed; Aryan never wanted them).
6. **Every order is approved by Management.** Whenever a patient buys, the prescription goes with
   the order: there is no "why there is none" for a patient (Aryan, 17 Nov). Only a doctor's own
   order (dispense) may say why it has no prescription.
7. **Screens**: a whole row or card opens when pressed anywhere, not only its name; every page that
   opens has a way back; nothing shows twice (check what repeats before adding anything); remove
   clutter, but never remove something useful.
8. **Work one screen at a time**: fix, check, show Aryan, then the next.
9. **Data**: all the data on the local computer is dummy and has been deleted (people, HQs,
   targets, medicines, prices and stock were kept). On the live server the **Leads & Enquiries data
   is real**: never delete it.
10. Ask Aryan before changing a business rule (prices, approvals, who owns what). Screen layout you
    may decide yourself.

## 3. What each person sees today

**Javed** (workspace "Heads"): Home · Headquarters (+ Edit HQs) · Collections · Business orders ·
Field visits (Team today, Visits report, Samples & gifts) · Team numbers (Whole business, RX
Business, MD Telesales, Sales vs target, Scorecards, Calls) · Attendance (Who's working, Leave &
forms) · Doctors & patients · Medicines & stock · Speed · Me · Messages.
- Home: My KPIs, Orders right now, **Orders by person** (each RX HQ with Referral / Dispense /
  Others; then a separate line "Online desk" with the two ON SITE HQs and where their orders came
  from, e.g. "Messenger 2 · 2MG website 1"), the team tree, The field today, People at risk,
  Money owed.
- Headquarters: each business as a row of HQs with the person under each. Pressing an RX HQ's
  person shows their **Doctor referral** and **Doctor dispense** lists (each doctor's orders this
  month and in 12 months, what is pending; pressing a doctor opens all their orders). Pressing an
  MD Telesales person shows their **Online desk** month: enquiries by where they came from, how many
  became orders, are open, were lost, waiting for a reply, the latest enquiries.

**Honey** (workspace "Team leads"): Home · Headquarters · Refills due · Team visits (Team today,
all visits, approve tour plans, expenses, the team's customers, call reports, visits report, where
the team is) · Team orders · Collections · Team (Whole team, RX Business, MD Telesales, Vacant
seats, Scorecards, Targets, Calls, Sales performance) · Attendance · Patients & doctors · Medicines
& stock · Speed. The field pages' team choice offers RX Business only (MD Telesales has no field).

**An RX Business MedRep** (workspace "MedReps"): Create New Order · Log a call (My day) · Home · My
orders · Doctors (My doctors, My prescriptions, All my customers) · Calls (My day, My doctor calls,
Tour plan, My expenses, My samples & gifts) · My numbers (My score, Sales performance, My phone
calls) · Medicines & stock.
- Home: My day (start working, visits), My KPIs, the score in one line, "My prescriptions this
  month" in one line (referral and dispense), doctor tiers, PAP letters, today's route, My orders
  (one box with the day's orders; it follows the date picked on My KPIs), customers.
- New order: Headquarter is filled by itself with their own HQ ("TAFT · yours"); Source lists
  "Doctor dispense: the doctor buys" and "Doctor referral: a patient the doctor sent" first; a
  referral cannot be placed without the doctor's name.
- My prescriptions: their HQ's two doctor lists, the same as Javed sees for that HQ.
- My day: start working (where they work today, which town, who with), pick whom to visit, a visit
  (objective, I'm here, met or not, outcome, close).

**MD Telesales** (workspace "Online desk"): New lead · Home · Leads & enquiries · Inbox · With PAP ·
Refills due · My orders · Patients (All patients, Points) · My numbers (My score, My calls, Sales
performance) · Medicines & stock.
- Home: enquiries waiting for a reply (answer within 15 minutes), new prospects, refills due, the
  last day's invoice, cancellations without a reason, late replies, orders now, score.
- An enquiry's road: came in (Messenger, website…) → prescription and papers → quote → order →
  delivered → paid.
- Their order: Division MD Telesales, HQ ON SITE.

## 4. How the data flows to Javed

- A MedRep's order is counted for the **HQ** they hold. Its **Source** decides the way: "Doctor
  order" = dispense, "Patient order referred by doctor" or a guarantee letter = referral, anything
  else = others. An MD Telesales HQ's orders always count as **Online desk**, never as a doctor's way.
- It shows at once on Javed's Home (Orders by person, How the orders came) and on Headquarters
  (the HQ's doctor lists). It counts as **sold** only when Finance invoices it.
- A MedRep's "Start working" and visits show on Javed's Home ("The field today") and Field visits.
- A doctor a MedRep adds belongs to their HQ by itself. A customer added by someone without an HQ
  falls in the HQ whose towns name its city.

## 5. Where to look (if you have the code)

- Repository: `crmnew` (pnpm workspace). The plan with every rule and the change log:
  `docs/PLAN.md`, sections **31** (the MedReps' screens) and **32** (this master), change log
  **255–290**.
- Screens: `apps/web/src/menus.ts` (every menu), `team/headquarters.tsx`, `team/hq-edit.tsx`,
  `team/hq-change.tsx`, `team/ways-card.tsx` (Orders by person), `sellers/medrep-home.tsx`,
  `sellers/rx.tsx`, `sellers/rx-business.tsx`, `orders/order-new.tsx`, `online/` (the Online desk),
  `mr/` (My day, visits, tour plan).
- Server: `apps/api/src/team/headquarters.ts`, `team/hq-online.ts`, `team/hq-change.ts`,
  `team/ways.ts`, `orders/divisions.ts`, `orders/service.ts`, `rx/`, `mr/`, `online/`.
- Run on the computer: `pnpm --filter @2mg/api dev` (port 4100) and `pnpm --filter @2mg/web dev`
  (port 5180). On the sign-in page at http://localhost:5180 you can open as anyone without a
  password. Tests: `pnpm --filter @2mg/api test` and `pnpm --filter @2mg/web test` (all must stay
  green).

## 6. Your task

1. Sign in as **Javed (tl4)**, **Honey (tl6)**, **Marwin Dy (rx11)** and **Mary Jane Viñas
   (online1)**, one at a time. Open every menu item and **press every button, tab, tile and form**
   (place a test order, start a day, make a visit, add an enquiry: do this on a copy of the data,
   never on the real data).
2. For each screen, compare what you see with sections 1 and 2. Make a list: the person, the
   screen, what is wrong, what it should be. Mark anything that shows twice.
3. Show Aryan the list in plain words, then fix it **one screen at a time**, checking each fix
   yourself before you tell him.
4. Do not rename anything, do not change Divisions, and do not delete data.
