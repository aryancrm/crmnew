# From the old Getmeds system: forms and process to keep

The old order hub (`getmeds-system`, Express + SQLite/Postgres + Zoho, Aug to Dec 2026) has a few
features this system lacks. When we build them here we keep **its forms and its process** as the team
uses them today (the user's rule, 8 Dec 2026: "keep in mind the forms. and process."). We rebuild them
on this system's own parts (To decide, notify, our books, `files/store.ts`, the seat tree), never
its Zoho parts.

Read from the old code on 8 Dec 2026 (its last marketing change: 7 Dec, commit 6d853c9). Short paths:
**B** = `getmeds-system/getmeds-backend/src/`, **F** = `getmeds-system/getmeds-frontend/src/pages/`,
**MAS** = `B/services/marketingActivityService.js`, **MCT** = `B/services/maClientTargets.js`.

What we already have, what was replaced on purpose and what is not needed: see the comparison at the end.

---

## 1. Marketing activities (MKTG)

### 1.1 The request form (F/marketing/MarketingFormPage.jsx 333–548)

The same form serves a new request, the requester's "edit and resubmit" after a return, and the Head's
review edit. Unfinished entries are kept in the browser (not the files).

**A. Requesting personnel & department**
- **Department**: select, required. The default is the requester's team's department. If the Admin
  tied a department to the team, it shows read-only with a "Locked" tag (except for the Admin), and the
  server checks it too. Error: "Choose a department from the list." (Old list came from Zoho's journal
  field; 20 saved names as fallback, `B/constants/marketingActivities.js` 26.)
- **Area**: text, optional, max 200.
- **Date needed**: date, optional.

**B. Type of activity**: tick boxes, at least one (16 options, constants 49–54). **Other** takes a text,
max 90, stored as "Other: …".

**C. Overview of the marketing activity** (MAS 1155–1173)
- **Marketing activity title**: required, max 150. Hint "Example: Breakfast Activity in Perpetual Succour Cebu".
- **Purpose**: required, max 2000.
- **Description of the marketing activity**: required, max 500, live counter. It becomes the journal's notes.
- **Personnel in-charge**: the requester, read-only (set by the server).
- **Personnel included**: chips from the requester's team, or a typed name + Enter; stored "A, B, C".
- **Target client / client group**: required, max 300.
- **Target location**: required, max 300.
- **Target number of attendees**: required, whole number 0 to 1,000,000.
- **Start date**, **End date**: required; "The end date is before the start date."

**D. Fund requested**
- **Total fund requested (₱)**: required, more than 0 ("The total fund requested must be more than ₱0.").
  While blank, the tagged clients set it: fund = clients' total ÷ 10, rounded up to the centavo.
- The itemised particulars list was removed (older requests still show theirs).

**E. Target clients and commitments** (F/marketing/TargetClients.jsx; MCT 132–173)
- Clients tagged from Customers (the search can add a new customer); max 50, no duplicates.
- Columns: client (Hospital / Doctor / Distributor / Patient / PWD / Client), **Target (₱)**,
  **Commitment date** (read-only) = end date + N months, N per department set by the Admin (1–24,
  default 3), clamped to the month's last day.
- The targets must add up to **fund × 10** (within 10 centavos): "The clients' targets add up to ₱X; the
  expected return is ₱Y (fund × 10). Make them add up to it." Each target more than ₱0.
- Over the total, a dialog offers: "Raise the fund to ₱…", "Keep the fund (this client gets what is
  left)", "I'll change the amounts myself".
- With no amounts typed, the expected return is split evenly by centavos (each floor(total ÷ n), the last
  takes the rest); adding or removing a client re-splits only while it is still the even split.
- A warning (never a block) lists earlier MKTGs for the same client whose targets are not reached yet.

**F. Expected return on investment**
- Product rows (max 20, optional): product (name or SKU), selling price (VAT included, from the list
  price), discount % (0–100), expected qty. On filing, each product's list price, VAT and cost are kept.
- **Goods expected to be returned (%)**: 0–100, default 0.
- Read-only: expected return, amount per doctor (÷ attendees), live ROMI preview.
- **Expected return on investment remarks**: required, max 2000.

**G. Payment** (MAS 1182–1199)
- **What is the fund for?** (required): Cash advance (default) / Reimbursement / Sponsorship.
- **Account name** (max 150), **Bank account number** (6–20 digits, spaces/dashes allowed), **Bank
  name** (typed, 16 suggestions). Reimbursement: all three required. Sponsorship: optional, but all or
  none (filled = Finance pays the sponsored party directly). Cash advance: optional.
- **Acknowledgement letter**: required for a sponsorship. **Receipt**: required for a reimbursement.
  Checked on the form and again at release.
- **Attachments**: PDF, image, Word, Excel; 15 MB each; at most 40 per MKTG.

**H. Only when editing**: resubmit has "Note for the approvers" (optional, max 1000); the Head's edit
needs a "Reason" and cannot change Department or Payment.

### 1.2 The approver's choices (F/marketing/DecisionControls.jsx)
- **Approve** (note optional) · **Return for revision…** (note required: "Say what needs fixing…") ·
  **Reject…** (note required) · **Approve at another amount…** (Head only: amount above 0 and a reason).

### 1.3 Liquidation form (MAS 1814–1847)
- **Receipts / proof of billing**: at least one ("Upload the receipts / proof of billing first.").
- **Amount actually spent (₱)**: required, 0 or more.
- **Remarks**: optional, max 2000.

### 1.4 Finance's journal (F/marketing/JournalForm.jsx; MAS 1868–1913)
- Fixed: journal number, reference **MKTG-####** (advance) or **LIQ-####** (liquidation), notes = description.
- Date (today, Manila), **Company** (Getmeds / 2MG, required), **Department** (required), PIC (optional).
- 2 to 20 lines: account, description (max 500), debit or credit, amount above 0; debits must equal
  credits ("Debits (₱x) and credits (₱y) must be equal.").
- Pre-filled: the advance from the last advance's accounts. The liquidation: debit expense = spent,
  credit advances = released; spent less → debit bank for the rest; spent more → credit bank for the extra.
- **Here:** posted into our own books (`books/write.ts` journals), not Zoho.

### 1.5 Finance's "Record actual sales" (F/marketing/RoiCheck.jsx; MAS 750–775)
Product rows (max 20): product, qty sold, net revenue, unit cost (defaults to the frozen cost); a note.
Allowed once the liquidation is in, after closing, or while a direct-paid sponsorship waits for its receipt.

### 1.6 Admin settings
- **Approval routes** (MAS 1004–1037): up to 8 steps per route; a step is Team Lead / Head / Division
  approver / a fixed person (name + email); each step may apply only to who files (MedRep / Team Lead / Head / other).
- **Department ↔ team**, **commitment months per department**.

### 1.7 The process
Statuses: `pending_approval` → `for_finance` → `advance_posted` → `liquidation_submitted` → `closed`;
also `returned`, `rejected`, `withdrawn`, `awaiting_receipt`.

1. **File** (MedRep, Team Lead, Management, Admin). Number MKTG-#### from a sequence, never reused; the
   liquidation is LIQ- with the same number. The approvers are worked out now; the requester is told.
2. **Approvers** (MAS 1045–1121; B/services/maApprovalChain.js): route = the requester's team's, else
   division's, else department's, else the default. Team Lead step = the requester's team lead (or the
   one over their territory); Head = their team's head; Division approver = the team's Management
   approver. A step is skipped (with the reason kept) when nobody fits, it is the requester, or it is the
   same person as an earlier step. **No amount limits.** If the team tree or routes change, waiting
   requests are re-routed (approved steps stay).
3. **Each step**: the approver gets an email with a one-time link (valid 7 days; the requester or
   Management can resend, which ends the old link) and, with an account, an in-app notice. The Head's
   assistants are told too; an assistant may decide, recorded "Kate for Javed", and the Head is told.
4. **Approve**: next step; the requester is told "approved by X… Next: Y". After the last step:
   `for_finance`, the requester told "fully approved", Finance told "To release…".
   **Approve at another amount** (only on the Head step, or the last step when there is no Head step):
   the original amount is kept, client targets rescaled in the same shares, the requester told.
   **Head edit**: any field but Department and Payment, with a reason; each change logged; requester emailed.
5. **Return**: `returned` with the note; the rest of the steps cancelled. Resubmitting checks the whole
   form again, adds a round, and starts again from step 1.
   **Reject**: `rejected`, closed for good. **Withdraw**: the requester, while waiting or returned.
   Target clients can change only before the first approval (requester, Admin, Management).
6. **Finance** may return before release (note required). **Release** (one person at a time):
   reimbursement needs the receipt, sponsorship the letter. Then: reimbursement → `closed`; sponsorship
   with bank details → `awaiting_receipt`; otherwise → `advance_posted`. The cost snapshot for ROMI is
   frozen; the requester is told.
7. **Liquidation**: the requester, once, while `advance_posted`; it goes straight to Finance (no
   approvers). Finance returns it (note; back to `advance_posted`) or posts it → `closed`.
   A direct-paid sponsorship closes when its receipt is uploaded.
8. **Reminders** (hourly check): liquidation, once 3 days before the end date, then daily from the end
   date until filed; sponsorship receipt, weekly; client targets, once per client: "reached" to the
   requester, "missed" to the requester and the approvers.

### 1.8 Calculations (B/services/romi.js)
- Per product: net unit price = price × (100 − discount%) ÷ (100 + VAT%); qty after returns = qty × (1 −
  returns%); revenue = net unit price × qty after returns; COGS = cost ÷ (1 + VAT) × qty after returns
  (cost includes VAT).
- Gross profit = Σ revenue − Σ COGS; net contribution = gross profit − fund; **ROMI %** = net
  contribution ÷ fund × 100; **ROAS** = Σ revenue ÷ fund. Expected return = fund × 10.
- Actual: ROMI % = (Σ(net revenue − unit cost × qty) − spent) ÷ spent × 100 (no liquidation: spent = released).
- Exact sums, rounded half away from zero to 2 places; a missing value is never 0 (shows "incomplete"
  and what is missing); fund 0 → N/A.
- Who sees what: Finance, Management, Admin all; approvers no cost/COGS/gross profit; requester and team
  lead revenue and ROAS only.
- **Client targets vs actual**: from release (Manila) to the earlier of the commitment date and today;
  the client's invoices VAT included (no drafts, voids), any seller; tied to one MKTG each in date order,
  the first released first; credit notes follow their invoice. Achieved = max(0, invoiced − credited);
  counted = min(achieved, target). Statuses: reached, in progress, missed, not released, not linked,
  no commitment, cancelled. **Here:** read from our own invoices.

### 1.9 Lists and pages
- **List**: tabs All / Waiting for my approval (count) / My requests / Finance queue; cards Waiting for
  approval, Returned, With Finance, Liquidation-receipt open ("N past end date"), Closed; columns MKTG #,
  Activity (+department), Requester, Dates, Requested, Status (+ "Waiting on…", "Liquidation due"),
  journal numbers. People see what they filed and what they approve; Finance/Management/Admin all.
- **Detail**: header (number, round, title, department, requester, dates, status, fund with the asked
  amount struck through if changed); actions Edit and resubmit, Print (the 2MG MA Request Form), Resend,
  Withdraw; banners (returned, missing receipt/letter, awaiting receipt, liquidation due); tabs Audit
  timeline, Request details, Finance, Liquidation, Attachments; a side panel with the next step, the
  decide panel and the approvers (link expiry, skip reasons).
- **Client targets page**: tiles Clients tracked / Reached / Return counted / Needs attention; status
  bar, by team, "To watch" (missed or due within 30 days); filters All / In progress / Missed / Reached /
  Not released / Needs fixing, team, search; columns Client, MKTG / MedRep, Team, Target, Sales (% and
  "by other reps"), Commitment (days left), Status.
- **Approval link page**: summary, clients and warnings, ROMI (approver view), approvals so far, the
  choices; states open / decided / expired / closed / invalid.

### 1.10 Settled and still open
- **Approval by emailed link without signing in: keep it** (the user, 8 Dec 2026). One-time link,
  stored only as a hash, valid 7 days, resend ends the old one.
- Open: which accounts the advance and liquidation post to (advances to staff, marketing expense, the
  bank paid from). Proposed: set once in the books' account settings, each journal pre-filled and
  editable before posting, the bank defaulting to the last used.
- Department list: **a setting the Admin keeps** (the user, 9 Dec: "this is the marketing activities
  department from the Zoho, but right now make it configurable because we will be updating things in
  there to whom department it would be applied"). It starts with the old Zoho list (MSA, STC, B&B,
  DSWD/PCSO and the rest, `B/constants/marketingActivities.js` 26) and the org chart's departments;
  the Admin adds, renames or closes one and ties it to the teams it applies to (section 1.6,
  "Department ↔ team"). A closed one stays on the activities that used it.

---

## 2. Delivery receipt (DR) register

Who: Dispatch, Admin, Management (B/routes/dispatch.routes.js 7). Old code: B/services/deliveryReceiptService.js,
F/dispatch/DrLedgerPage.jsx, FE components/dispatch/DrFulfillModal.jsx.

**Numbering.** One series per company: a new DR takes last number + 1; each line takes the next **Item
No.**, which runs across all DRs of that company. The counter is locked while it is taken. A voided number
is never used again. DR number unique per company; **only one active (draft or issued) DR per order** per
company. Open: the old schema starts at 4000 but the migration seeds 0; the real last numbers are on the
live ledger's "Last DR / Item #" chips. We must start from those.

**Issuing a DR from an order** (3 steps)
1. **Doctor & batches**: company (locked when the order already has one); "Requires SI & DR?" (YES: issue
   DR + sales invoice; NO: no DR, e.g. patient / doctor); attending doctor (an "NNH" button fills "NNH");
   batch per line; customer TIN and LTO licence editable here. Defaults: doctor typed, else the order's,
   else "NNH"; terms from the order, else "COD"; TIN/LTO from the customer, else the order; date today
   (Manila); SI reference: the sales invoice number, else "PENDING SI". Only that company's lines go on it.
2. **Delivery receipt & print**: 11 rows per page; signature block word for word: "Issued by:",
   "Delivered by:", "Received the above goods in good order and condition.", "Customer's Signature over
   Printed Name"; disclaimer "THIS DOCUMENTS IS NOT VALID FOR CLAIM OF INPUT TAX"; each company's
   letterhead, TIN and address.
3. **Sales invoice number** (old: Oojeema SI into Zoho): needs an active DR first ("Generate {company}
   Delivery Receipt before entering the … SI number."); then mode of delivery and tracking number
   (tracking optional for in-house and customer pick-up). **Here:** our own invoice number.
- Switching to "no SI" after a DR exists voids the DR with a fixed reason.

**Void**: "Reason for voiding DR #{n}:", required ("A reason is required to void a Delivery Receipt.");
not twice; written on the order's history.

**Void & re-issue** (one step, one transaction): Void reason * (at least 3 characters; default "Invoice
moved from X to Y"); target company *; new SI # (or TO reference); date issued (today); terms; client /
transfer name *; TIN; delivery address; doctor (sales orders); item grid (use, item name *, batch #,
expiry, qty *, unit). Changing company may not keep the old SI (leave blank for "PENDING SI"); refused when
the target company already has an active DR for that order. The new DR's note: "Re-issued from {company}
DR #{n} ({reason})".

**Transfer order DR**: TO reference *, destination warehouse *, date, delivery address ("editable for
Consignment / Homestocks"), item grid; terms "TO", TIN "—"; one active DR per TO per company.

**Ledger**: search ("DR#, SI#, TO#, customer, item…"), company (All / 2MG / GPI), type (Sales orders /
Transfer orders), status (All / Issued / Void), dates; 50 a page; columns Entity, Date, DR No. (on a DR's
first line), Client / Transfer name, Item No., SI / TO No., Item & batch / expiry, Qty / unit, Status,
actions Print, Re-issue, Void. **Excel** sheet "SUMMARY", file `dr-ledger[-COMPANY].xlsx`, columns:
Month, Date, DR No., Name, Address, TIN No., Terms, Item No., SI No., Item Name, Description ("Batch: x |
Exp. Date: y"), Qty, Unit, Status (upper case).

## 3. Hold checklist

**Finance hold** (only when the order is ready for Finance; FE components/finance/OrderDetailsModal.jsx 876–935)
- **Reason *** ("Why is this order being held? The MedRep sees this."); server: "A reason is required when
  rejecting — it is what the next person acts on."
- **What needs fixing?** (optional chips): Delivery address, Receiver, Contact no., Delivery method,
  Payment terms, Doctor, TIN, GL number, Expected shipment, Delivery notes, Prices / total (fixed by
  Management; the MedRep cannot edit it).
- **Missing document** chips (the MedRep sees "Missing: …"): Proof of Payment, Guarantee Letter (GL),
  Prescription, Valid ID, Purchase Order, Other.
- Optional screenshot (images). Button "Confirm hold" / "Confirm hold (N to fix)". At most 15 items,
  notes up to 200 characters. The MedRep is told.

**Dispatch hold**: reason only, required, max 500 ('Say why, e.g. "PacliGet 260 out of stock — please
update items".'); a flag, the status does not change; MedRep, raiser and Management told; Dispatch lifts it.

**Management hold**: rejecting at approval puts it on hold with a required reason; the MedRep is told.

**The MedRep's fix**: in the order's conversation only the ticked fields can be edited and the ticked
documents uploaded. Any upload or edit on a Finance-held order sends it back to Finance by itself and tells
Finance. An explicit "ready again" needs a reason ("Say why it is ready again…", max 500); the owner
MedRep, a team lead over them, Management or the Admin; it goes back to where it was held and tells the
MedRep, raiser, Management and that desk. Finance may also reopen its hold.
**Here:** we have fixed hold reasons and asks; what is new is the ticked list, editing only those, and
each tick clearing when fixed.

## 4. Cancel requests

**Request form** (FE components/orders/CancelOrderModal.jsx)
- **Reason *** (one of): MedRep: "Customer / patient cancelled the order", "Duplicate order encoded by
  mistake", "Customer requested changes — re-encoding fresh order", "Unable to complete payment /
  prescription", Other. Dispatch: "Order already cancelled … by customer", "Duplicate Sales Order", "Items
  out of stock — customer cancelled", "Customer refused delivery / unreachable", Other. Other: text,
  required, max 300.
- "Additional note (optional)", max 190, joined as "reason — note".
- Tick: "Customer already paid and needs a Finance refund".

**Process**: one open request at a time. A MedRep's request goes to Management (and Admin) before the
order reaches Dispatch, to Dispatch (and Admin) after. The other side, or Management/Admin at any time:
**Confirm cancel** (cancelled, record kept; refund pending if ticked, else none) or **Keep order** (the
MedRep and the requester told). The side that asked sees **Withdraw request**. A banner on the order shows
the open request with its buttons.

**Cancel a held order** (FE components/orders/CancelHeldModal.jsx): only when on hold. Reason *: "Customer
backed out / decided not to proceed", "Unable to secure required payment / terms refusal", "Prescription /
Guarantee Letter cannot be provided", "Item unavailable / out of stock", Other. **Is a refund required?** *
("No refund needed" default / "Yes, refund is required"); yes tells Finance.

## 5. New customer accounts: what is missing

**Blocks saving** (B/services/customerCreateService.js 647–710): type (doctor, hospital, distributor,
patient); display name; first and last name for patients and doctors; hospitals also TIN, licence owner,
LTO number, LTO type, licence issued and expiry dates; phone; address; a different shipping address needs
its address and phone; dates yyyy-mm-dd; email, if given, valid.

**Saved but "missing"** (held for Management): doctor: email. Hospital and distributor: email, TIN,
licence owner, LTO number, LTO type, licence issued, licence expiry. Patient: nothing. "n/a", "none", "-",
"wala" in email count as blank.

**Duplicates**: same name (any case) or same LTO licence; shown side by side.

**Management's page**: each card shows name, type, created, order count, "Missing: …"; Approve as new,
Link to an existing customer (search 3+ letters; may update name *, contact number *, phone, email, TIN,
LTO licence, LTO type, licence owner, licence dates, address, city), Delete; bulk approve only those with
no duplicate and nothing missing.

## 6. Waiting for stock

**Form "Wait for stock?"**: "Item out of stock (optional)", max 200 ("e.g. HYDROXYGET"); Reason *, max 500
("e.g. Out of stock until the next delivery"). Management or Admin; only a draft not already waiting; the
MedRep and raiser told. **"Stock is back"**: the owner MedRep, the team lead who raised it, Management or
Admin; the order goes to Management's approval.
**Reminder** every 3 days, to Management, Admin, the MedRep and the raiser: "…has been waiting for stock
(item) for N days. Check the stock and release it, or cancel it."

## 7. Head's assistant

Set by the Admin per Head ("Add assistant…"; replaces the whole list). A Head heads a team (or a team lead
marked "acts as head"). An assistant is an active Team Lead or Management account, not the Head. Errors:
"That account heads no team in User Management." / "A Head cannot be their own assistant." / "An assistant
must be an active Team Lead or Management account." The assistant sees the Head's team and KPIs, decides
marketing steps waiting on the Head (recorded "X for Head", the Head told) and sends org change requests
for the Head's teams. **No order powers.**

---

## 8. The rest of the comparison (8 Dec 2026)

- **Already here**: MedRep orders and My orders, approvals, clients, Finance queue / payments / refunds,
  Dispatch queue / batch picking / return checks, order history, promos, stock check, KPIs and scorecards,
  sales performance with Excel, users, audit, two-step sign-in, notifications, announcements, profile,
  scheduled jobs.
- **Replaced on purpose**: the exception hub (On hold board), the pharmacy queue (Management checks the
  prescription at approval), split orders across two companies (a database per company), salesperson
  mapping (Zoho import).
- **Not needed**: the Zoho sync (about 25 parts), Zoho sync health, Discord copies, test-mode order IDs.
- **Also worth adding**: a saved error log with an Admin page; cleanup of old notifications; orders in the
  top search; phone push; heads proposing org changes for HR/Admin to approve.
- **Prices keep up to 6 decimals** (158.33333), as in the old system (the user, 8 Dec 2026); totals at 2.
  Ours kept whole centavos until now, so the price columns and the line maths change.
