# The Master: one list of every customer, divided to each team by rule (plan, 30 Nov 2026, for Wednesday 2 Dec)

Aryan, 30 Nov: "Build it for Wednesday, but first make a proper plan: the doctors in a hospital are
converting to Rx too. In my view you have to make one master with all the data, and from it divide
which goes to Prescription, which to Javed, which to which team, which to which MedRep, which to
Vanessa." This plan takes in the Directory plan (docs/DIRECTORY-PLAN.md: its Doctors and Patients
tabs are built and stay as each team's view of the master).

## 1. How it is today (read in the code, 30 Nov)

- **One record per real customer** already: a doctor by his PRC number, anyone else by phone and kind.
- **Each customer sits in one HQ** (`customer.area_id`), and **each HQ belongs to one team**
  (`area.channel_id`: RX, HOS, CLIDP…). So a doctor who works in Vanessa's hospital and prescribes
  for Javed can be in only one of the two. The 30 Nov rule (31.1) added a doctor's second HQ for
  the sales credit only.
- **A doctor knows his hospital** (`works_at`); the hospital page lists its doctors.
- **The towns of every HQ are empty**, so nothing is placed by town yet; customers sit where Zoho's
  salesperson or whoever added them put them.
- **Who works an HQ is its seat's holder today**; people move, the HQ stays (built).

## 2. The master

One list, **Master**, of every customer: doctors, hospitals, patients, drugstores, distributors,
chains, clinics, government. Each row says **who covers it, line by line**:

| Line | Team (head) | Covers |
|---|---|---|
| Prescription (Rx) | RX Business (Javed) | doctors, by the Rx HQ of their clinic's town |
| Online | MD Telesales (Javed) | patients who came by an enquiry (website, Messenger) |
| Hospital | Hospital Division (Vanessa) | hospitals, by the Hospital HQ of their town; and the doctors working in them, for her CHC's visits |
| Business | Sales & Marketing (Subir) | drugstores, distributors, chains, clinics: by account |
| Government | Bidding | government buyers, by tender |

A customer can be covered by **more than one line** at once (a hospital doctor: Rx for his
prescriptions, Hospital for the hospital's visits). Each line names an **HQ**, and the HQ names
**who works it today**. That is the whole division: **customer → line → HQ → today's person → their
team → their head**. Nothing else decides it.

## 3. The rules that divide (written once, used by every screen and every sale)

**Who covers each kind**
1. **Hospital** → the Hospital HQ whose towns hold its town (Vanessa's CHC there).
2. **Doctor** → the Rx HQ whose towns hold his clinic's town (Javed's MedRep there); a second Rx HQ
   when he sits in two (31.1). **If he works in a hospital**, Vanessa's CHC of that hospital covers
   him too (sees him under the hospital, visits him), without his Rx sales.
3. **Patient** → the doctor's Rx HQ when a doctor sent or dispensed to them; the Online desk when
   they came by an enquiry; otherwise see question 3. A guarantee letter changes how the order is
   paid and processed, never whose customer or sale it is (Aryan, 30 Nov: PAP is not a business).
4. **Drugstore, distributor, chain, clinic** → Subir's team: the account's seller.
5. **Government buyer** → Bidding.

**Whose sale an order is** (already true unless said)
| Order | Counts for |
|---|---|
| The hospital buys (hospital PO) | the hospital's Hospital HQ (Vanessa's) |
| A doctor's clinic buys (dispense) | the doctor's Rx HQ (31.1) |
| A patient a doctor sent (referral) | the doctor's Rx HQ, the HQ he sat in (31.1); see question 1 |
| A sale the Online desk makes | the Online desk (Aryan, 30 Nov) |
| A guarantee letter's order | whoever it came through (the letter is how it is paid and processed) |
| A business buys | the account's seller |

**Converting a hospital's doctors to Rx** (Aryan's point): Vanessa's CHC meets the doctors on her
hospital visits. When one starts prescribing, his record (PRC) is already in the master: his Rx HQ
is set by his clinic's town, Javed's MedRep there gets him on his Doctors list, and Vanessa sees
on her hospital's page **"Doctors here prescribing for Rx: N, ₱ this month"** (read only). A doctor
in a town no Rx HQ covers waits in **"Nobody covers"** (see question 2).

## 4. Screens

- **Master** (CEO, Management, Admin): every customer, with a column per line ("Rx: TAFT · Marwin
  Dy", "Hospital: HOS | PASAY · Ryan"), filters by kind, line, team, HQ, and **"Nobody covers"**
  (no line, or a line with no HQ) for Management to place. Each row opens the customer.
- **Each team's Directory** = the master filtered to what its lines cover ("only their own"):
  Javed's Doctors and Patients (built), Vanessa's Hospitals (with each hospital's doctors and how
  many prescribe for Rx), Subir's Businesses, a MedRep's own HQ. Same rows, same figures.
- **The customer's page**: "Covered by" line by line, and who worked each HQ when.

## 5. Data to set before it is right (each a one-time data step, so local and live are the same)

1. **Towns of every HQ**: Javed for the Rx HQs, Vanessa for the Hospital HQs (Edit HQs → Towns,
   built). Without towns nothing is placed by town.
2. **Every existing customer into its lines** by the rules above (a hospital's doctors through
   `works_at`); whatever no rule places goes to "Nobody covers", never guessed by name.
3. **Doctors' hospitals** filled where missing (the doctor bar's "add hospital", built).

## 6. For Wednesday (on hold until the discussion)

- **Tuesday**: the lines in the database (a customer's lines, each with its HQ), the rules in one
  place, the one-time data step for existing customers, tests.
- **Wednesday**: the Master screen and "Nobody covers"; Vanessa's Hospitals with their doctors
  (and who prescribes for Rx); each Directory reading the lines; pressed on a copy with test data,
  every button, before showing.
- After: Subir's Businesses; the "Covered by" history on the customer's page.

## 7. Open: to discuss with Aryan before building (30 Nov: "let's discuss; I don't know myself yet, I've learned many things, the plan will change")

1. **A hospital doctor's patient buys (referral)**: Javed's Rx HQ gets the sale (as now), even when
   Vanessa's CHC brought the doctor in? Or does Vanessa's hospital HQ get it?
2. **A hospital's doctor in a town no Rx HQ covers**: his Rx sales go to Vanessa's hospital HQ, or
   wait in "Nobody covers" for Javed to give the town to an Rx HQ?
3. **A patient with no doctor, no enquiry, no letter** (a walk-in): the Rx HQ of their town, or the
   Online desk?
