// Orders, order cards and the order board, each desk's next step. Re-exported by ./service.ts.
import { type Database, rows } from "../db/index";
import { FINANCE_ROLES } from "../finance/rules";
import { advanceToCheck, moneyOf, ownDues } from "../finance/service";
import { Refusal, allow } from "../http";
import { todayManila } from "../inventory/rules";
import { PROMISED_ORDER, type Runner, day, iso } from "../inventory/service";
import { ROLE_LABEL, type Role } from "../people/roles";
import { hqOf } from "../team/hq-name";
import type { BoardRep, BoardTab, CustomerPaperKind, Desk, Me, MyOrderStage, MyOrders, OrderBoard, OrderCard, OrderDetail, OrderFinding, OrderStatus } from "../types";
import { stuckNow } from "./clock";
import { DIVISIONS, divisionOf } from "./divisions";
import { seatDivisionsSql } from "./placing";
import { MONEY_FINDINGS, findingsOf, itemsOf, papersOf } from "./reading";
import { DESK_HOME, DESK_TABS, FINANCE_STATUSES, NEVER_STUCK, NEXT_OF, ORDER_ALL_ROLES, ORDER_MANAGE_ROLES, STATUSES, STATUS_LABEL, STEP_OF, holder, lastingPapersOf, orderCan, paperList } from "./rules";
import { SHOWN_CHANNEL, inApprovalScopeSql, labelled, list, ownOrderSql, returningSql, rowColumns, rowJoins, seen, sentBackColumns, takeBackSql, team } from "./scope-sql";
import { type SQL, sql } from "drizzle-orm";

export type CardRow = Omit<OrderCard, "statusLabel" | "lines" | "items" | "findings" | "step" | "next" | "hq" | "missingPapers"> & {
  /** The territory of the seat it was placed from (none for a lead's seat), for its HQ. */
  seatArea: string | null;
  review: string;
  licenceExpired: boolean;
  creditLimit: number | null;
  leadId: number | null;
  gl: boolean;
  /** Why a prescription Division's order has none (the order form's words). */
  noRxReason: string | null;
  /** The customer's own lasting papers (an ID, a business's permits), as the order's page counts them. */
  customerPapers: CustomerPaperKind[];
  /** A medicine on it needs a prescription. */
  rx: boolean;
  /** The customer bought before: not a new customer. */
  returning: boolean;
};

/** An order's Online case (alias `o`), and whether it rides on a guarantee letter. */
export const caseColumns = sql`o.lead_id::int as "leadId", coalesce((select l.road = 'gl' from lead l where l.id = o.lead_id), false) as gl`;

/** Everything a card shows about an order (alias `o`), with `cardFrom`. */
/** Who decides this order instead of Management: nobody (Aryan, 22 Nov: PAP has no head; the PAP
 *  person gets the papers and the guarantee letter ready on the case, then the order goes to
 *  Management, which reads the prescription, the letter and its amount, then to Finance). It was
 *  a PAP order's channel head until then; kept as one place should a desk ever approve apart. */
export const approverSql = sql`(null::int)`;

export const cardColumns = sql`${rowColumns}, o.medrep_id::int as "medrepId", ${approverSql} as "approverId",
  (select ap.name from person ap where ap.id = ${approverSql}) as "approverName", ${sentBackColumns},
  ${iso("o.approved_at")} as "approvedAt", ${takeBackSql} as "takeBack", ${iso("o.status_since")} as "stepSince",
  ${iso("o.papers_checked_at")} as "papersCheckedAt", (select pc.name from person pc where pc.id = o.papers_checked_by) as "papersCheckedBy",
  o.delivery_address as "deliveryAddress", o.receiver, o.receiver_phone as "receiverPhone", ${day("o.expected_on")} as "expectedOn",
  (select coalesce(sum(i.qty), 0) from order_item i where i.order_id = o.id)::int as pieces,
  (select p.name from person p where p.id = o.dispatch_by) as "dispatchBy", o.dispatch_by::int as "dispatchById",
  -- Who has it in hand at its desk now: Finance's person while it is with Finance, else Management's.
  (select p.name from person p where p.id = case when o.status in ('finance_check', 'ready_for_invoice') then o.finance_by else o.manage_by end) as "handledBy",
  (case when o.status in ('finance_check', 'ready_for_invoice') then o.finance_by else o.manage_by end)::int as "handledById",
  o.came_back_count::int as "cameBackCount", o.came_back_reason as "cameBackReason", c.kind as "customerKind", c.city as "customerCity", ${SHOWN_CHANNEL} as channel, a.name as area,
  o.payment_terms as "paymentTerms", o.payment_days::int as "paymentDays", ${day("o.pay_by")} as "payBy",
  -- What is still owed on its open invoice (less the customer's credit used on it, a part paid):
  -- what a cash-on-delivery card says is collected at the door (6 Dec: it said the whole total).
  (select (iv.total - iv.paid + iv.refunded)::float8 from invoice iv where iv.order_id = o.id and iv.status = 'open' order by iv.id desc limit 1) as "leftOnInvoice",
  ${iso("coalesce(o.submitted_at, o.created_at)")} as "submittedAt", o.held_from as "heldFrom", c.review,
  to_char(coalesce(o.submitted_at, o.created_at) at time zone 'Asia/Manila', 'YYYY-MM-DD') as "placedOn",
  c.phone as "customerPhone", w.name as warehouse, c.credit_limit::bigint::float8 as "creditLimit", o.held_role as "heldRole",
  o.delivery_method as "deliveryMethod", o.courier, o.tracking, o.rider,
  coalesce(c.licence_expires < (now() at time zone 'Asia/Manila')::date, false) as "licenceExpired", ${caseColumns},
  -- The licence "Customer & papers" names, as the order's page does (29 Nov).
  c.licence_no as "licenceNo", ${day("c.licence_expires")} as "licenceExpires",
  (select sa.name from seat ss join area sa on sa.id = ss.area_id where ss.id = o.seat_id and not ss.lead) as "seatArea",
  -- The doctor named on it and where it came from: a referral's card names who sent the patient (29 Nov).
  (select dr.name from customer dr where dr.id = o.doctor_id) as doctor, o.source,
  -- What the order's page reads its papers from (29 Nov, the full check: the cards said "4 of 4 fine"
  -- and "Papers on file" where the page said "No Prescription"): the same paper list, worked out below.
  o.no_rx_reason as "noRxReason",
  (select coalesce(array_agg(distinct f.kind), '{}') from customer_file f where f.customer_id = c.id and f.active) as "customerPapers",
  exists (select 1 from order_item i join medicine m on m.id = i.medicine_id where i.order_id = o.id and m.rx) as rx,
  -- Delivered and paid is complete (the order's page and its road); delivered alone isn't.
  exists (select 1 from invoice i where i.order_id = o.id and i.status = 'paid') as paid,
  ${returningSql} as returning`;

export const cardFrom = sql`from sales_order o ${rowJoins}
  left join channel ch on ch.id = o.channel_id
  left join area a on a.id = c.area_id
  left join warehouse w on w.id = o.warehouse_id`;

/** Who reads a card: Management and Finance decide, a seller waits, anyone else just reads. */
export type Viewer = "management" | "finance" | "dispatch" | "seller" | "other";
export const SELLERS: Role[] = ["medrep", "team_lead", "manager", "online"];
export function viewerOf(me: Me, desk?: Desk): Viewer {
  if ((desk === "finance" && orderCan(me).finance) || me.role === "finance") return "finance";
  if ((desk === "dispatch" && orderCan(me).dispatch) || me.role === "dispatch") return "dispatch";
  if (ORDER_MANAGE_ROLES.includes(me.role)) return "management";
  return SELLERS.includes(me.role) ? "seller" : "other";
}

/** What happens to an order next, worded for who reads it. */
export function nextLine(viewer: Viewer, row: CardRow, findings: OrderFinding[], me: Me, looks: string[] = []): string {
  // Sent back to its seller: "you" only for the seller; anyone else reads whose it is (29 Nov, the
  // re-check: Javed read "Sent back to you … Fix it" on his people's orders).
  if (row.status === "draft" && row.medrepId !== me.id) {
    const why = row.flagReason ? `: ${row.flagReason.replace(/[.\s]+$/, "")}` : "";
    return `Sent back to ${row.medrep}${why}. They fix it and place it again.`;
  }
  // Waiting for Management, read by anyone who doesn't decide it (the CEO, Finance and Dispatch on
  // All orders): what Management looks at, as the order's page says it (29 Nov, the re-check:
  // "Nothing found: approve" under "No Prescription · No payment proof").
  if (row.status === "pending_approval" && (viewer === "other" || viewer === "finance" || viewer === "dispatch"))
    return looks.length
      ? `Management looks at ${looks.join(" · ")}, then approves`
      : "Waiting for Management to read it and approve";
  if (row.status === "on_hold" || row.status === "exception") {
    const by = holder(row);
    const fix =
      viewer === "seller" && by === "finance" && row.heldFrom === "finance_check"
        ? " Add the proof of payment and it goes back to Finance."
        : "";
    const who =
      row.status === "on_hold" && by !== "management"
        ? `On hold by ${by === "finance" ? "Finance" : "Dispatch"}`
        : STATUS_LABEL[row.status];
    return `${who}: ${row.flagReason ?? "no reason given"}${fix}`;
  }
  const road =
    row.deliveryMethod === "rider"
      ? `With our rider ${row.rider}`
      : row.courier
        ? `On the way with ${row.courier}${row.tracking ? ` · ${row.tracking}` : ", tracking to follow"}`
        : "On its way to the customer";
  if (viewer === "dispatch") {
    if (row.status === "ready_for_dispatch")
      return `Pack it from ${row.warehouse ?? "the main warehouse"}`;
    if (row.status === "packing") return "Packed: pick the courier and ship it";
    if (row.status === "shipped") return `${road}: mark it delivered`;
    return NEXT_OF[row.status];
  }
  if (viewer === "finance") {
    if (row.status === "finance_check")
      return findings[0] ? `Decide: ${findings[0].decide}` : "Check the payment and confirm it";
    if (row.status === "ready_for_invoice")
      return findings[0]
        ? `Decide: ${findings[0].decide}`
        : `Check what they owe and send it on (${row.paymentTerms === "days" ? `pays in ${row.paymentDays} days` : "cash on delivery"})`;
    return NEXT_OF[row.status];
  }
  if (viewer === "management")
    return row.status === "pending_approval" && findings[0]
      ? `Decide: ${findings[0].decide}`
      : row.status === "shipped"
        ? road
        : NEXT_OF[row.status];
  if (viewer === "other") return row.status === "shipped" ? road : NEXT_OF[row.status];
  switch (row.status) {
    case "draft":
      // One full stop after Management's words (29 Nov: "…send it again.. Fix it" read twice).
      return `Sent back to you${row.flagReason ? `: ${row.flagReason.replace(/[.\s]+$/, "")}` : ""}. Fix it and place it again.`;
    case "pending_approval": {
      const who = row.approverName ?? "Management";
      // Each finding in small letters, but a name keeps its capitals ("MedRep's note", 29 Nov: it read
      // "medrep's note").
      return findings.length
        ? `${who} is checking it: ${findings.map((finding) => (/^[A-Z][a-z]+[A-Z]|^[A-Z]{2}/.test(finding.short) ? finding.short : finding.short.charAt(0).toLowerCase() + finding.short.slice(1))).join(", ")}`
        : `${who} is checking it`;
    }
    case "finance_check":
      return "Finance is checking the payment";
    case "ready_for_invoice":
      // The invoice is made when Management approves; Finance checks what is owed, then Dispatch (28 Nov).
      return "Finance is checking it, then Dispatch";
    case "ready_for_dispatch":
      return "Dispatch is packing it";
    case "packing":
      return "Packed: Dispatch is sending it";
    case "shipped":
      return road;
    case "cancelled":
      return `Cancelled${row.flagReason ? `: ${row.flagReason}` : ""}`;
    default:
      return NEXT_OF[row.status];
  }
}

/** Some orders as the boxes the boards show (2 Dec, Aryan: "the Home's day list in our box look, on
 *  every screen"): those of them this person may see, in the order asked. */
export async function cardsOfOrders(db: Database, me: Me, ids: number[]): Promise<OrderCard[]> {
  const wanted = [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))].slice(0, 200);
  if (!wanted.length) return [];
  const found = await rows<CardRow>(
    db,
    sql`${team(me)} select ${cardColumns} ${cardFrom} where o.id in (${sql.join(wanted.map((id) => sql`${id}`), sql`, `)}) and ${seen(me)}`,
  );
  const cards = await toCards(db, me, found);
  return wanted.map((id) => cards.find((card) => card.id === id)).filter((card): card is OrderCard => Boolean(card));
}

/** Orders as cards: their medicines in one line, what the system found, the step, what's next. */
export async function toCards(
  db: Runner,
  me: Me,
  found: CardRow[],
  viewer: Viewer = viewerOf(me),
): Promise<OrderCard[]> {
  const ids = found.map((row) => row.id);
  const [items, papers, money, ownBills] = await Promise.all([
    itemsOf(db, ids),
    papersOf(db, ids),
    moneyOf(
      db,
      found.map((row) => row.customerId),
    ),
    ownDues(db, ids),
  ]);
  // What the customer owed before this order: its own invoice (made when Management approved
  // it) is the order itself, not a debt Finance weighs it against.
  const owedBefore = (row: CardRow) => {
    const all = money.get(row.customerId);
    const own = ownBills.get(row.id);
    return all && own
      ? { ...all, owed: all.owed - own.owed, overdue: all.overdue - own.overdue }
      : all;
  };
  return found.map((row) => {
    const { review, licenceExpired, gl, seatArea, noRxReason, customerPapers, rx, returning, ...shown } = row;
    const { heldFrom, creditLimit } = row;
    const own = items.filter((item) => item.orderId === row.id);
    const onFile = papers.get(row.id) ?? [];
    // What the system found matters while the order waits for Management (or was stopped
    // before its invoice); while it waits for Finance, only the money.
    const atFinance = FINANCE_STATUSES.includes(row.status);
    const before =
      row.status === "pending_approval" ||
      atFinance ||
      (row.status === "on_hold" &&
        (!heldFrom || heldFrom === "pending_approval" || FINANCE_STATUSES.includes(heldFrom)));
    // The papers its page says are missing, by the very list the page reads (paperList): the card
    // says what the page says (29 Nov, the full check), at every step, a delivered order's too (the
    // re-check: delivered patients' orders with no ID read "All fine" on All orders while their pages
    // said "No Patient's ID"). The slip and the delivery receipt are the money's and Dispatch's, said
    // on their own steps; a cancelled order has nothing to send.
    const list = paperList(
      {
        kind: row.customerKind,
        terms: row.paymentTerms,
        days: row.paymentDays,
        patient: row.customerKind === "patient" || row.patientOrder,
        website: row.website && row.orderType === "patient",
        rx,
        source: row.source ?? null,
        type: row.orderType,
        division: row.division,
        noRxReason,
      },
      onFile,
      lastingPapersOf(row.customerKind, customerPapers ?? []),
    );
    const missingPapers = row.status !== "cancelled"
      ? list
          .filter((paper) => paper.needed && !paper.onFile && paper.kind !== "payment_proof" && paper.kind !== "dr")
          .map((paper) => paper.label)
      : [];
    const found = before
      ? findingsOf(
          own,
          {
            review,
            licenceExpired,
            kind: row.customerKind,
            terms: row.paymentTerms,
            papers: onFile,
            patientOrder: row.patientOrder,
            website: row.website && row.orderType === "patient",
            returning,
            samePo: row.samePo,
          },
          { owes: owedBefore(row), creditLimit, total: row.total },
          { used: row.pointsUsed ?? 0, total: row.total },
        )
      : [];
    // An Online case's order is checked as every channel's (Aryan, 19 Nov).
    const all = found;
    const moneyOnly = atFinance || (row.status === "on_hold" && holder(row) === "finance");
    const findings = moneyOnly
      ? all.filter((finding) => MONEY_FINDINGS.includes(finding.kind))
      : all;
    const flagged = row.status === "on_hold" || row.status === "exception";
    // What Management looks at on an order waiting for it, check by check as the order's page says
    // it ("Management looks at no Prescription · below hospital price, then approves"): what the papers
    // lack (or the papers to read), the price, the stock, the customer. The payment proof is Finance's.
    const first = (kinds: OrderFinding["kind"][]) => found.find((finding) => kinds.includes(finding.kind))?.short ?? null;
    const unread = onFile.some((kind) => kind !== "payment_proof" && kind !== "dr") && !row.papersCheckedAt;
    const looks =
      row.status === "pending_approval"
        ? [
            missingPapers.length ? `No ${missingPapers.join(", ")}` : (first(["rx"]) ?? (unread ? "the papers" : null)),
            first(["price"]),
            first(["stock"]),
            first(["customer", "licence", "owes", "credit"]),
          ]
            .filter((note): note is string => Boolean(note))
            .map((note) =>
              /^[A-Z][a-z]+[A-Z]|^[A-Z]{2}/.test(note) ? note : note.charAt(0).toLowerCase() + note.slice(1),
            )
        : [];
    return {
      ...labelled(shown),
      // The HQ it was placed from, before the seller's name on every desk (Aryan's phase 5, PLAN 268).
      hq: seatArea ? hqOf(seatArea, row.medrep) : null,
      lines: own
        .map(
          (item) =>
            `${item.medicine} × ${item.qty.toLocaleString("en-PH")}${item.free ? " (free)" : ""}`,
        )
        .join(", "),
      items: own.map((item) => ({
        medicineId: item.medicineId,
        name: item.medicine,
        qty: item.qty,
        priceLabel: item.priceLabel,
        listPrice: item.listPrice,
        unitPrice: item.unitPrice,
        free: item.free,
        reason: item.reason,
        cold: item.cold,
      })),
      findings,
      papers: onFile,
      missingPapers,
      // What "Customer & papers" names on Management's card, as the order's page names it (29 Nov):
      // the papers it needs, their BIR 2303 on file, what they owed before this order.
      neededPapers: list
        .filter((paper) => paper.needed && paper.kind !== "payment_proof" && paper.kind !== "dr")
        .map((paper) => ({ kind: paper.kind, label: paper.label })),
      birOnFile: list.some((paper) => paper.kind === "bir_2303" && paper.onFile),
      owedBefore: owedBefore(row)?.owed ?? 0,
      step: flagged ? STEP_OF[heldFrom ?? "pending_approval"] : STEP_OF[row.status],
      next: nextLine(viewer, row, findings, me, looks),
    };
  });
}

/** Finance's "Send on the N with nothing found" (29 Nov, R5: it took 2MG-500081, whose card said
 *  "3 of 4 fine · Papers: No Prescription", the screen reading only the order's own findings): an
 *  order goes on with the others only when its card has nothing on any of Finance's four checks,
 *  read as the card reads them (the money's findings, and the papers its page says are missing).
 *  One with something found is refused: Finance opens it and sends it on by itself (its card's or
 *  page's "Check & send to Dispatch"). An order no longer at Finance's credit check is left to the
 *  invoice's own refusal. */
export async function refuseIfFoundAtFinance(db: Database, me: Me, orderId: number): Promise<void> {
  allow(me, FINANCE_ROLES, "send orders on together");
  const found = await rows<CardRow>(
    db,
    sql`${team(me)} select ${cardColumns} ${cardFrom} where o.id = ${orderId} and ${seen(me)}`,
  );
  if (!found[0]) throw new Refusal(404, "not_found", "That order doesn't exist.");
  if (found[0].status !== "ready_for_invoice") return;
  const [card] = await toCards(db, me, found, "finance");
  if (!card) return;
  const marks = [
    ...card.findings.map((finding) => finding.short),
    ...(card.missingPapers.length ? [`No ${card.missingPapers.join(", ")}`] : []),
  ];
  if (marks.length)
    throw new Refusal(
      409,
      "not_now",
      `${card.code} has something found (${marks.join(" · ")}): it doesn't go on with the others. Open it, look, and send it on by itself.`,
    );
}

/** Management's board: the orders of one tab as cards, and how many each tab holds. */
export async function orderBoard(
  db: Database,
  me: Me,
  filter: {
    desk?: string;
    tab?: string;
    channel?: string;
    medrep?: number;
    q?: string;
    status?: string;
    /** How it pays: Finance's Prepaid orders are the board of the ones paid in advance. */
    terms?: string;
    /** Cards already shown: "Load more" asks for the next ones (up to 600 at once). */
    shown?: number;
  },
): Promise<OrderBoard> {
  const asked: Desk | undefined =
    filter.desk === "finance" || filter.desk === "dispatch" || filter.desk === "management"
      ? filter.desk
      : me.role === "finance"
        ? "finance"
        : me.role === "dispatch"
          ? "dispatch"
          : undefined;
  const readers: Record<Desk, Role[]> = {
    management: ORDER_ALL_ROLES as Role[],
    finance: ["finance", "admin", "ceo", "management"],
    dispatch: ["dispatch", "admin", "ceo", "management"],
  };
  const desk: Desk = asked && readers[asked].includes(me.role) ? asked : "management";
  const tabs = DESK_TABS[desk];
  const keys = Object.keys(tabs) as BoardTab[];
  const tab: BoardTab =
    filter.tab && keys.includes(filter.tab as BoardTab)
      ? (filter.tab as BoardTab)
      : DESK_HOME[desk];
  const status = STATUSES.includes(filter.status as OrderStatus)
    ? (filter.status as OrderStatus)
    : null;
  // Management's and Finance's Needs you comes whole (up to 600 at once): the screen counts each of
  // its check filters ("Medicines & price", "Papers"…) from these cards, so a filter's figure is
  // every order's and its list is all of them (29 Nov, R5: "Medicines & price 4" read "4 of 5" with
  // a "Load more · 1 more" that loaded nothing). Every other list comes 60 at a time, Load more
  // asking for the next ones.
  const whole = (desk === "management" || desk === "finance") && tab === "needs" && !status;
  const limit = whole ? 600 : Math.min(600, 60 + Math.max(0, Math.floor(filter.shown ?? 0)));
  const today = sql`(now() at time zone 'Asia/Manila')::date`;
  const narrowed: SQL[] = [seen(me)];
  // The sheet's channel as the board shows it; an old link's first-channel code still works.
  if (filter.channel) narrowed.push(sql`(${SHOWN_CHANNEL} = ${filter.channel} or ch.code = ${filter.channel})`);
  if (filter.terms && ["advance", "cod", "days"].includes(filter.terms))
    narrowed.push(sql`o.payment_terms = ${filter.terms}`);
  for (const word of (filter.q ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5)) {
    const like = `%${word.replace(/[%_\\]/g, "\\$&")}%`;
    narrowed.push(sql`(lower(o.code) like ${like} or lower(c.name) like ${like} or lower(rep.name) like ${like}
      or lower(coalesce(o.delivery_address, '')) like ${like} or lower(coalesce(o.tracking, '')) like ${like}
      or exists (select 1 from order_item i join medicine m on m.id = i.medicine_id where i.order_id = o.id and lower(m.name) like ${like}))`);
  }
  // The MedRep strip counts everyone in the other filters, so a MedRep can be picked from it.
  const everyRep = sql.join(narrowed, sql` and `);
  if (filter.medrep) narrowed.push(sql`o.medrep_id = ${filter.medrep}`);
  const scope = sql.join(narrowed, sql` and `);
  // A PAP order waiting for approval is its head's, not Management's: out of Management's piles
  // (All orders still lists it).
  // Nor an order outside this Management person's divisions (Who approves what).
  const notMine =
    desk === "management"
      ? sql` and not (o.status = 'pending_approval' and ${approverSql} is not null and ${approverSql} <> ${me.id})
          and ${inApprovalScopeSql(me)}`
      : sql``;
  // All orders and Open now are every order of theirs, whoever decides it (not narrowed as a desk's
  // own piles are).
  // Stuck over 2 days too: every order of theirs stuck, as its menu link counts them.
  const inTab = (key: BoardTab): SQL =>
    key === "all" || key === "open" || key === "stuck" ? inTabOf(key) : sql`(${inTabOf(key)})${notMine}`;
  const inTabOf = (key: BoardTab): SQL =>
    // Open now: the very rule of My orders' "Open now" (MY_STAGES.open), so the CEO's "Orders right
    // now" opens what it counts, as Javed's does (29 Nov, the re-check).
    key === "open"
      ? MY_STAGES.open
      : // Dispatch's holds are the warehouse's own: held by Dispatch, or stopped at one of its steps.
    desk === "dispatch" && key === "hold"
      ? sql`o.status in ('on_hold', 'exception') and (o.held_role = 'dispatch' or o.held_from in ('ready_for_dispatch', 'packing', 'shipped'))`
      : // Finance's holds are its own too: held by Finance, or stopped at one of its steps.
        desk === "finance" && key === "hold"
        ? sql`o.status in ('on_hold', 'exception') and (o.held_role = 'finance' or o.held_from in ('finance_check', 'ready_for_invoice'))`
        : key === "passed"
          ? desk === "finance"
            ? sql`exists (select 1 from order_event e where e.order_id = o.id and e.stage = 'finance_verified'
                and (e.at at time zone 'Asia/Manila')::date = ${today})`
            : sql`o.approved_at is not null and (o.approved_at at time zone 'Asia/Manila')::date = ${today}`
          : key === "done"
          ? // All orders' Delivered is every delivered order; a desk's own Delivered is today's (29 Nov).
            desk === "management"
            ? sql`o.status = 'completed'`
            : sql`o.status = 'completed' and o.delivered_on = ${today}::date`
          : key === "stuck"
          ? // The Stuck over 2 days link's rule (the orders list's `stuck`), as a tab of All orders (29 Nov).
            sql`o.status not in (${list(NEVER_STUCK)}) and ${stuckNow()}`
          : key === "sent"
            ? sql`o.status = 'draft' and o.sent_back_at is not null`
            : key === "to_ship"
              ? sql`o.status = 'packing' and o.came_back_at is null`
              : key === "came_back"
                ? sql`o.status = 'packing' and o.came_back_at is not null`
                : sql`o.status in (${list(tabs[key] ?? [])})`;
  const from = sql`from sales_order o ${rowJoins} left join channel ch on ch.id = o.channel_id left join area a on a.id = c.area_id`;

  const picked = status ? sql`o.status = ${status}` : inTab(tab);
  const [counts, statusCounts, found, choices, byRep] = await Promise.all([
    rows<Partial<Record<BoardTab, number>> & { boardPrepaid: number; boardSum: number }>(
      db,
      sql`${team(me)} select ${sql.join(
        keys.map(
          (key) => sql`count(*) filter (where ${inTab(key)})::int as ${sql.raw(`"${key}"`)}`,
        ),
        sql`, `,
      )},
        -- The list shown (the tab or step picked, every filter): how many of it are paid in advance
        -- (Finance's "Paid in advance" chip, once its Prepaid orders page) and its money, for the
        -- queue's one summary line (29 Nov, Finance rebuilt).
        count(*) filter (where ${picked} and o.payment_terms = 'advance')::int as "boardPrepaid",
        coalesce(sum(o.total) filter (where ${picked}), 0)::float8 as "boardSum"
        ${from} where ${scope}`,
    ),
    rows<{ status: OrderStatus; n: number }>(
      db,
      sql`${team(me)} select o.status, count(*)::int as n ${from} where ${scope} group by o.status`,
    ),
    rows<CardRow>(
      db,
      sql`${team(me)} select ${cardColumns} ${cardFrom}
        where ${scope} and ${picked}
        order by ${
          // A desk's own work comes oldest-waiting first (the late ones on top); other lists newest first.
          tab === "needs" || tab === "to_pack" || tab === "to_ship"
            ? sql`o.status_since asc, o.id`
            : sql`coalesce(o.submitted_at, o.created_at) desc, o.id desc`
        } limit ${limit}`,
    ),
    rows<{ channel: string | null; id: number; name: string }>(
      db,
      // The sellers to pick from, the Admin left out (29 Nov, the review), as the orders' list does.
      sql`${team(me)} select distinct ch.code as channel, rep.id::int as id, rep.name
        from sales_order o ${rowJoins} left join channel ch on ch.id = o.channel_id where ${seen(me)} and rep.role <> 'admin'`,
    ),
    rows<BoardRep>(
      db,
      sql`${team(me)} select rep.id::int as id, rep.name,
          (case when rch.code = 'PAP' then rch.code else coalesce((${seatDivisionsSql(sql`rep.id`, todayManila())})[1], rch.code) end) as channel, ra.name as area,
          count(*)::int as orders, coalesce(sum(o.total), 0)::float8 as value,
          ${iso("min(coalesce(o.submitted_at, o.created_at))")} as oldest
        ${from} left join channel rch on rch.id = rep.channel_id left join area ra on ra.id = rep.area_id
        where ${everyRep} and ${picked}
        group by rep.id, rep.name, rch.code, ra.name
        order by count(*) desc, sum(o.total) desc, rep.name`,
    ),
  ]);
  const { boardPrepaid = 0, boardSum = 0, ...tabCounts } = counts[0] ?? { boardPrepaid: 0, boardSum: 0 };
  return {
    desk,
    tab,
    status,
    counts: tabCounts,
    prepaid: boardPrepaid,
    sum: Math.round(boardSum),
    byStatus: Object.fromEntries(statusCounts.map((row) => [row.status, row.n])),
    cards: await toCards(db, me, found, desk === "management" ? viewerOf(me) : desk),
    // Every channel, in the company's order (Aryan, 19 Nov: the list showed only the channels with
    // orders, and looked short).
    // The sheet's channels (the Divisions), and PAP, which is on no row of the sheet.
    channels: [...DIVISIONS, "PAP"],
    medreps: [
      ...new Map(choices.map((row) => [row.id, { id: row.id, name: row.name }])).values(),
    ].sort((x, y) => x.name.localeCompare(y.name)),
    byRep,
    can: orderCan(me),
    // Finance's Home: the advance payments waiting for its money check, each opening its order (29 Nov).
    advance: desk === "finance" ? await advanceToCheck(db) : null,
  };
}

export const MY_STAGES: Record<Exclude<MyOrderStage, "all">, SQL> = {
  sent_back: sql`o.status = 'draft'`,
  management: sql`o.status = 'pending_approval'`,
  finance: sql`o.status in ('finance_check', 'ready_for_invoice')`,
  dispatch: sql`o.status in ('ready_for_dispatch', 'packing', 'shipped')`,
  held: sql`o.status in ('on_hold', 'exception')`,
  delivered: sql`o.status = 'completed' and date_trunc('month', o.delivered_on) = date_trunc('month', (now() at time zone 'Asia/Manila')::date)`,
  // The Home's Cancelled tile opens these (28 Nov, PLAN 31; it opened every order).
  cancelled: sql`o.status = 'cancelled'`,
  // Every order still open: not delivered, cancelled or returned (28 Nov, Aryan's "Yes, start": a
  // lead's "Open now" tab). The statuses the Home's "Orders right now" counts open (its desks, on
  // hold, sent back), so the tab's count is the Home's.
  open: sql`(o.status in ('pending_approval', 'finance_check', 'ready_for_invoice', 'ready_for_dispatch', 'packing', 'shipped', 'on_hold', 'exception')
    or (o.status = 'draft' and o.sent_back_at is not null))`,
};

/** A person's own orders (a team lead's: the team's), where they stand, and this month's sales. */
export async function myOrders(
  db: Database,
  me: Me,
  filter: { stage?: string; page?: number; seat?: number; person?: number; division?: string; from?: string; to?: string; statuses?: string; own?: boolean; cod?: boolean },
): Promise<MyOrders> {
  const stage: MyOrderStage =
    filter.stage && filter.stage in MY_STAGES ? (filter.stage as MyOrderStage) : "all";
  const page = Math.max(1, Math.floor(filter.page ?? 1) || 1);
  const pageSize = 20;
  // An Online desk agent's own orders are the ones she sold (credited to her seat), as her Home
  // counts them (29 Nov, the full check: Mary Jane's "All 7" held Rachelle's 500056 and 500070
  // beside her Home's 5). The desk's other orders, every case's, which she may open, are the desk's
  // own tab (the order list, /api/orders), never counted as hers.
  const reader = me.role === "online" && !me.unit ? sql`${seen(me)} and ${ownOrderSql(me)}` : seen(me);
  // One seat of the team (a lead's person page): everything below reads only its orders.
  const seatScope = filter.seat ? sql`${reader} and o.seat_id = ${filter.seat}` : reader;
  // One person of the team (28 Nov, the walk: Team today → Marwin → his orders opened all eight of
  // the business): only the orders they sold, the counts and the Divisions too. Still within what
  // the reader may see.
  const scope = filter.person ? sql`${seatScope} and o.medrep_id = ${filter.person}` : seatScope;
  // One Division picked (the split by Division on top): the list and its counts read only it.
  const division = divisionOf(filter.division);
  // The days the orders were placed, when a Home's figure opens them (28 Nov, review: a tile counted
  // the day's orders and opened every order): the counts and the list read only those days.
  const DAY = /^\d{4}-\d{2}-\d{2}$/;
  const from = DAY.test(filter.from ?? "") ? (filter.from as string) : null;
  const to = DAY.test(filter.to ?? "") ? (filter.to as string) : null;
  const placedOn = sql`(coalesce(o.submitted_at, o.created_at) at time zone 'Asia/Manila')::date`;
  // The statuses a Home's figure counted (Pending validation: Management or Finance), else the tab's.
  const statuses = (filter.statuses ?? "")
    .split(",")
    .map((one) => one.trim())
    .filter((one): one is OrderStatus => one in STATUS_LABEL);
  // The list's own narrowing, on a scope: with the one person picked (the list and its tabs), and
  // without (28 Nov: the "Whose" pick's counts, each what picking that person shows).
  const narrowed = (base: SQL) => {
    // Only the orders they sold or placed themselves, as a B2C CHC's Home counts "My orders now" (the
    // Online desk otherwise works every case's order, 28 Nov, Codex's review).
    const ownScope = filter.own ? sql`${base} and ${ownOrderSql(me)}` : base;
    const byDivisionScope = division ? sql`${ownScope} and o.division = ${division}` : ownScope;
    // Cash on delivery on its way, as Collections' "On delivery" line counts it (28 Nov): an open
    // cash-on-delivery invoice on an order not delivered yet.
    const codScope = filter.cod
      ? sql`${byDivisionScope} and o.status <> 'completed' and exists (select 1 from invoice i where i.order_id = o.id
          and i.status = 'open' and i.total > i.paid and i.terms = 'cod')`
      : byDivisionScope;
    const inDays =
      from || to
        ? sql`${codScope} ${from ? sql`and ${placedOn} >= ${from}::date` : sql``} ${to ? sql`and ${placedOn} <= ${to}::date` : sql``}`
        : codScope;
    const listed = filter.statuses === "placed"
      ? sql`${inDays} and o.status <> 'draft'`
      : statuses.length
      ? sql`${inDays} and o.status in (${sql.join(statuses.map((one) => sql`${one}`), sql`, `)})`
      : stage === "all"
        ? inDays
        : sql`${inDays} and ${MY_STAGES[stage]}`;
    return { scoped: inDays, where: listed };
  };
  const { scoped, where } = narrowed(scope);
  // A lead's or head's whole list (not one seat's): each person's count for the "Whose" pick.
  const leads = (me.role === "team_lead" || me.role === "manager") && !filter.seat;
  const thisMonth = sql`date_trunc('month', o.created_at at time zone 'Asia/Manila') = date_trunc('month', now() at time zone 'Asia/Manila')`;
  const placed = sql`o.status not in ('draft', 'cancelled')`;
  const [counts, held, sales, found, byDivision, listed, byPerson] = await Promise.all([
    rows<Record<MyOrderStage, number>>(
      db,
      sql`${team(me)} select count(*)::int as "all",
          count(*) filter (where ${MY_STAGES.sent_back})::int as sent_back,
          count(*) filter (where ${MY_STAGES.management})::int as management,
          count(*) filter (where ${MY_STAGES.finance})::int as finance,
          count(*) filter (where ${MY_STAGES.dispatch})::int as dispatch,
          count(*) filter (where ${MY_STAGES.held})::int as held,
          count(*) filter (where ${MY_STAGES.delivered})::int as delivered,
          count(*) filter (where ${MY_STAGES.cancelled})::int as cancelled,
          count(*) filter (where ${MY_STAGES.open})::int as open
        from sales_order o where ${scoped}`,
    ),
    rows<MyOrders["held"][number]>(
      db,
      sql`${team(me)} select o.id::int as id, o.code, c.name as customer, o.status, o.flag_reason as reason
        from sales_order o ${rowJoins} where ${scope} and (${MY_STAGES.held} or ${MY_STAGES.sent_back}) order by o.updated_at desc limit 5`,
    ),
    // What was sold is what Finance invoiced (not cancelled): what the target counts.
    rows<MyOrders["sales"]>(
      db,
      sql`${team(me)} select to_char(now() at time zone 'Asia/Manila', 'FMMonth') as month,
          count(*) filter (where ${placed} and ${thisMonth})::int as orders,
          coalesce((select sum(i.total) from invoice i join sales_order o on o.id = i.order_id
            where ${scope} and i.status <> 'cancelled'
              and date_trunc('month', i.issued_on) = date_trunc('month', now() at time zone 'Asia/Manila')), 0)::float8 as value,
          coalesce((select sum(i.total) from invoice i join sales_order o on o.id = i.order_id
            where ${scope} and i.status <> 'cancelled'
              and i.issued_on = (now() at time zone 'Asia/Manila')::date), 0)::float8 as today,
          ((date_trunc('month', now() at time zone 'Asia/Manila') + interval '1 month')::date
            - (now() at time zone 'Asia/Manila')::date - 1)::int as "daysLeft",
          extract(day from now() at time zone 'Asia/Manila')::int as day,
          extract(day from (date_trunc('month', now() at time zone 'Asia/Manila') + interval '1 month' - interval '1 day'))::int as "daysInMonth",
          (select t.amount::float8 from sales_target t where t.person_id = ${me.id}
            and t.month = date_trunc('month', now() at time zone 'Asia/Manila')::date) as target
        from sales_order o where ${scope}`,
    ),
    rows<CardRow>(
      db,
      sql`${team(me)} select ${cardColumns} ${cardFrom} where ${where}
        order by coalesce(o.submitted_at, o.created_at) desc, o.id desc limit ${pageSize} offset ${(page - 1) * pageSize}`,
    ),
    rows<MyOrders["byDivision"][number]>(
      db,
      sql`${team(me)} select coalesce(o.division, 'No Division') as division, count(*)::int as orders, coalesce(sum(o.total), 0)::float8 as value
        from sales_order o where ${scope} and ${placed} and ${thisMonth} group by 1 order by 3 desc, 1`,
    ),
    // What the list itself holds when a Home's statuses opened it (28 Nov, the Home's "Orders right
    // now": Management 3 opened a bar that said the whole tab's 8).
    filter.statuses
      ? rows<{ n: number }>(db, sql`${team(me)} select count(*)::int as n from sales_order o where ${where}`)
      : Promise.resolve(null),
    // Whose orders the list holds (28 Nov, the "Whose" pick beside the Divisions): each seller's count
    // in the list as it stands (its tab, Division, days), not narrowed to the one person, so each
    // count is what picking them shows.
    leads
      ? rows<MyOrders["byPerson"][number]>(
          db,
          sql`${team(me)} select o.medrep_id::int as id, p.name, count(*)::int as orders
            from sales_order o join person p on p.id = o.medrep_id where ${narrowed(seatScope).where}
            group by o.medrep_id, p.name order by count(*) desc, p.name`,
        )
      : Promise.resolve([]),
  ]);
  // The one person picked stays in the pick at 0 (none in this tab), so the pick says whose list it
  // is and can be undone: someone of the reader's team, or whose orders the reader sees.
  const pickedPerson =
    leads && filter.person && !byPerson.some((one) => one.id === filter.person)
      ? await rows<MyOrders["byPerson"][number]>(
          db,
          sql`${team(me)} select p.id::int as id, p.name, 0 as orders from person p where p.id = ${filter.person}
            and (p.id in (select id from team) or exists (select 1 from sales_order o where o.medrep_id = p.id and ${seatScope}))`,
        )
      : [];
  const counted = counts[0] ?? {
    all: 0,
    sent_back: 0,
    management: 0,
    finance: 0,
    dispatch: 0,
    held: 0,
    delivered: 0,
    cancelled: 0,
    open: 0,
  };
  return {
    stage,
    counts: counted,
    held,
    sales: sales[0] ?? {
      month: "",
      orders: 0,
      value: 0,
      today: 0,
      daysLeft: 0,
      target: null,
      day: 1,
      daysInMonth: 30,
    },
    byDivision,
    division,
    byPerson: [...byPerson, ...pickedPerson],
    cards: await toCards(db, me, found),
    total: listed ? (listed[0]?.n ?? 0) : counted[stage],
    page,
    pageSize,
  };
}

/** Each active warehouse and what it can't fill of an order: its unexpired stock less what other
 *  approved, unpacked orders shipping from it hold (Management picks where it ships from). */
export async function warehouseFill(db: Runner, orderId: number): Promise<OrderDetail["warehouseFill"]> {
  const today = todayManila();
  const found = await rows<{
    id: number;
    name: string;
    isDefault: boolean;
    medicine: string;
    need: number;
    have: number;
  }>(
    db,
    sql`with need as (
          select medicine_id, sum(qty)::int as qty from order_item where order_id = ${orderId} group by 1
        )
        select w.id::int as id, w.name, w.is_default as "isDefault",
          medicine_label(m.name, m.strength) as medicine, n.qty as need,
          greatest(0,
            coalesce((select sum(s.qty) from stock s join batch b on b.id = s.batch_id
              where s.warehouse_id = w.id and b.medicine_id = n.medicine_id and s.qty > 0
                and b.expires_on >= ${today}::date), 0)
            - coalesce((select sum(i.qty) from order_item i join sales_order o on o.id = i.order_id
              where o.warehouse_id = w.id and o.id <> ${orderId} and i.medicine_id = n.medicine_id
                and ${PROMISED_ORDER}), 0)
          )::int as have
        from warehouse w cross join need n join medicine m on m.id = n.medicine_id
        where w.active and (w.kind = 'own' or w.id = (select consignment_warehouse_id from sales_order where id = ${orderId}))
        order by w.is_default desc, w.name, m.name`,
  );
  const out = new Map<number, NonNullable<OrderDetail["warehouseFill"]>[number]>();
  for (const row of found) {
    const place = out.get(row.id) ?? {
      id: row.id,
      name: row.name,
      isDefault: row.isDefault,
      short: [],
      lines: [],
    };
    place.lines.push({ medicine: row.medicine, need: row.need, have: row.have });
    if (row.have < row.need)
      place.short.push({ medicine: row.medicine, need: row.need, have: row.have });
    out.set(row.id, place);
  }
  return [...out.values()];
}

/** Who did a step of an order, as its timeline names them: the guarantee-letter desk is PAP, not a
 *  MedRep (28 Nov, the walk: a letter's order read "Fhaye Norella (MedRep)"), as the seat words
 *  name the PAP officer's desk. */
export const roleWord = (role: Role, channel: string | null): string =>
  role === "medrep" && channel === "PAP" ? "PAP" : ROLE_LABEL[role];
