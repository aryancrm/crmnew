# The Directory: every doctor, hospital and patient who buys from us (plan, 30 Nov 2026)

Aryan, 30 Nov: "Make a master list of doctors: his name, which Headquarter he comes under (that
stays the same), but the people working it can change, because people come and go in an HQ. Make it
on Javed's side, with a Doctors option and the full detail: one horizontal bar a doctor with
everything on it: dispense, how many by referral, how many by dispense, how many patients he
brought, which hospital he works in. I want a full directory of doctors, hospitals and patients who
buy from us. The whole company will use it, so maybe it needs its own app; make the plan first,
because we have other businesses too: Subir's, Vanessa's."

## 1. What is already there (not built again)

| Piece | Where | Who sees it today |
|---|---|---|
| One record per customer: a doctor by his PRC number, anyone else by phone and kind | every list | everyone, by their HQs |
| **My doctors**: one bar a doctor (visits, this month by way, 12 months, how he buys, refill, money, PAP), parts with counts | `/rx/doctors` | the Rx CHCs only |
| **The doctor's page** (the doctor master): who he is, "Sits in" HQs, his buying by way and month, the patients he sent, visits, money | `/customers/<id>` | whoever sees him |
| **Doctors & patients**: every kind in one list, search, owe / past due, sort, cards / table; each patient's doctor and prescription (30 Nov) | `/customers` | each by their team |
| **Headquarters**: each HQ, its person, its doctors prescribing, % of target | `/headquarters` | Javed |
| **My hospitals** board (accreditation, formulary, buying) and the Hospitals list | `/hospital-board`, `/hospitals` | the Hospital Division |
| **The doctor's HQ owns his sales** (31.1): his HQ stays, its person can change; a doctor in two HQs | the order line | everywhere |

So the figures exist; what is missing is **one Directory**, the same for everyone, with a bar for
each doctor, hospital and patient, and the HQ apart from the person working it.

## 2. What the Directory is

**Not a separate app.** One section inside Bishnoi One, **Directory** in every menu's look-up
group, with four tabs: **Doctors · Hospitals · Patients · Businesses**. Same sign-in, same records,
same orders: a separate app would need its own copy of the customers and would drift.

Each person sees the rows of the HQs and teams they read (a MedRep his HQ, Javed his two teams,
Vanessa the Hospital Division, Subir Sales & Marketing; the CEO and Management everything).

**The HQ is the row's home, the person is today's**: every bar says "TAFT · today Marwin Dy". When
Javed moves someone, the bar changes by itself; the doctor stays TAFT's, with his history. On the
doctor's page, "Worked by": who held his HQ and from when to when.

## 3. The bars

**Doctors** (Javed first): name, PRC, specialty · HQ(s) and who works each today · the hospitals he
works in · this month and 12 months: **dispense** (orders, value), **referral** (orders, value,
**patients brought**), guarantee-letter patients · how he buys now (Dispense → Referral, Both ways)
· last order, last visit, visits this month · not paid yet. Filters: HQ, way, hospital, specialty,
buying dropped, quiet 60 days, new this month; search by name or PRC. The bar opens his page.

**Patients**: name · their doctor and the way (Referred by / Dispensed by) · HQ, or the Online desk
· prescription on file · next refill (on time, late, lost) · last order, orders, value · owes ·
guarantee letter and agency. Filters: doctor, HQ, refill state, prescription, agency.

**Hospitals** (Vanessa): name, town · HQ and its CHC today · accreditation, formulary listing ·
the doctors who work there (count, top prescribers) · patients sent from its doctors · its own
buying this month and 12 months · owes, past due. Filters: HQ, accredited or not, buying dropped.

**Businesses** (Subir): drugstores, distributors, chains, clinics, government buyers: kind · HQ /
account and its seller today · this month and 12 months · reorder due · owes · CLIDP or listings.

Every bar's figure opens the list it counts (as every figure in Bishnoi One does).

## 4. Order of work (one tab at a time, each shown to Aryan)

1. **Doctors** for Javed: the bar above, from My doctors' figures opened to any reader's HQs;
   "today · person" on each bar; "Worked by" history on the doctor's page.
2. **Patients**: from Doctors & patients' rows with the doctor line already built.
3. **Hospitals** with Vanessa's team: from the hospital board's figures.
4. **Businesses** with Subir's team.
5. The whole company: the CEO's and Management's view across all, and a download of any tab.

## 5. Decided

- **Each team sees only its own rows** (Aryan, 30 Nov: "Only their own"): a MedRep his HQ, a lead
  or head their teams, the CEO and Management everything. Adding a doctor twice is still stopped by
  his PRC number (one doctor, one entry), whoever has him.

## 6. Built

- **30 Nov, step 1: Doctors for Javed** (and any lead or head): "Doctors" in his menu's Look up
  opens the doctor list as the Directory: every doctor of his teams' HQs (his own HQ or another he
  sits in), ordered or not; each bar adds **"TAFT · today Marwin Dy"** for each of his HQs and the
  **patients he sent in 12 months**, beside what it had (hospital, PRC, this month's dispense and
  referral with patients, 12 months, how he buys, refill, not paid yet, PAP). The MedRep's own parts
  (visits of his list, To see, Not on my list) are left out of a lead's view. The bar opens the
  doctor's page ("Sits in" his HQs). Next: Patients.
- **30 Nov, step 2: Patients** (Javed's menu, Look up → Patients; the same list as Doctors & patients
  on its Patients tab): each patient's row says **Referred by / Dispensed by Dr. X** (the name opens
  him), **prescription on file** or not, **the refill** as Patients' refills reads it (on time, soon,
  due now, late, at risk, lost), **what they bought in 12 months**, and **their letter's agency**
  (DSWD, PCSO…) when they have one; with whom they are under, orders, last order and what they owe.
  Filter: with prescription / without. Next: Hospitals with Vanessa's team.
