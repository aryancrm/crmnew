// Orders, acting on an order (approve, send back, cancel…), revising it, saving its details. Re-exported by ./service.ts.
import { extraRolesOf, scopedRolesOf } from "../access/rules";
import { inScope } from "../access/scope";
import { OWN } from "../companies";
import { doctorHqs, orderDoctorHq } from "../customers/doctor-hqs";
import { type Database, rows } from "../db/index";
import { putBack } from "../dispatch/service";
import { cancelInvoiceOf, clearCaseOrder, invoiceOnApproval, refreshInvoice } from "../finance/service";
import { Refusal } from "../http";
import { buyerLabel, todayManila } from "../inventory/rules";
import { clean, day } from "../inventory/service";
import { notify } from "../notify/service";
import { releaseOrderPoints } from "../points/service";
import { releaseReservationOf } from "../points/website";
import { hqOf } from "../team/hq-name";
import type { CustomerKind, HoldRole, Me, OrderAction, OrderDetailsInput, OrderRevision, OrderStatus, OrderType, PaymentTerms } from "../types";
import { approverSql, warehouseFill } from "./board";
import { NO_SUB_DIVISION, REFERRAL_SOURCE, agencyShort, isPatientType, letterWay, termsOfLabel, tidyReason } from "./divisions";
import { logEvent, peso } from "./events";
import { CHECK_LABEL, clearChecks, openChecks } from "./papers";
import { type KeptRelief, NAME_THE_DOCTOR, checkedLines, checkedRelief, divisionPicked, saveVersion } from "./placing";
import { lineAmount } from "./price";
import { routeOrder } from "./reading";
import { FINANCE_STATUSES, ORDER_MANAGE_ROLES, STATUSES, STATUS_LABEL, WHERE_NOW, WITHDRAWN_BY, afterApproval, holder, orderActions, resumeChoices } from "./rules";
import { LINE_STEP, TAKE_BACK_MINUTES, actedSql, inApprovalScopeSql, inTeamSql, paidInSql, restorableSql, seen, takeBackSql, team } from "./scope-sql";
import { shortLines, shortWords } from "./stock-wait";
import { type SQL, sql } from "drizzle-orm";

export async function actOnOrder(
  db: Database,
  me: Me,
  id: number,
  action: OrderAction,
  input: {
    reason?: string | null;
    warehouseId?: number | null;
    finance?: boolean;
    /** Holding: wait until what it needs is on the shelf (the reason is worked out). */
    stock?: boolean;
    /** Taking it off hold: the step it goes on from (Management may pick an earlier one). */
    to?: OrderStatus;
    /** Where the page that pressed it showed the order: refused if it has moved on since. */
    seen?: string;
  },
): Promise<OrderStatus> {
  const reason = clean(input.reason);
  let before: OrderStatus = "pending_approval";
  await db.transaction(async (tx) => {
    const [order] = await rows<{
      id: number;
      status: OrderStatus;
      raisedBy: number;
      medrepId: number;
      heldFrom: OrderStatus | null;
      heldRole: HoldRole | null;
      terms: string;
      code: string;
      leadId: number | null;
      financeCheck: boolean;
      takeBack: boolean;
      approvedBy: string | null;
      approverId: number | null;
      approved: boolean;
      restorable: boolean;
      paidIn: boolean;
      team: boolean;
      inScope: boolean;
      acted: boolean;
      letterAgency: string | null;
    }>(
      tx,
      sql`select o.id::int as id, o.status, o.raised_by::int as "raisedBy", o.medrep_id::int as "medrepId", ${approverSql} as "approverId", o.held_from as "heldFrom",
          o.held_role as "heldRole", o.payment_terms as terms, o.code, o.lead_id::int as "leadId", o.finance_check as "financeCheck",
          ${takeBackSql} as "takeBack", (select p.name from person p where p.id = o.approved_by) as "approvedBy",
          o.approved_at is not null as approved, ${restorableSql} as restorable, ${paidInSql} as "paidIn",
          ${inTeamSql(me)} as team, ${inApprovalScopeSql(me)} as "inScope", ${actedSql} as acted,
          -- A guarantee letter's order: the agency that pays it ("" when not named), else null.
          case when o.order_type = 'gl' or exists (select 1 from lead g where g.order_id = o.id and g.road = 'gl')
            then coalesce((select g.agency from lead g where g.order_id = o.id and g.road = 'gl' order by g.id desc limit 1),
              nullif(o.source, ''), '') end as "letterAgency"
        from sales_order o where o.id = ${id} for update of o`,
    );
    if (!order) throw new Refusal(404, "not_found", "That order doesn't exist.");
    before = order.status;
    // The page showed it at another step: it moved since (another person approved it, Finance sent
    // it on), so the press isn't done on top of that (29 Nov, the re-check: a hold pressed seven
    // seconds after another's approval held it at Finance's step, without a word).
    if (input.seen && STATUSES.includes(input.seen as OrderStatus) && input.seen !== order.status)
      throw new Refusal(409, "moved", `${order.code} has moved on: it is now ${WHERE_NOW[order.status]}. Look again.`);
    // Approving is for those whose divisions it is in (Admin → Who approves what).
    if (["approve", "send_back", "reject"].includes(action) && !order.inScope)
      throw new Refusal(
        403,
        "forbidden",
        `${order.code} is in a division you don't approve: it is for the Management of that division.`,
      );
    // A role given on top of a seat opens a desk's pages, never its place on the order line: the
    // steps stay with the people seated there (7 Dec, the review: someone given "Management" was
    // told the order "is Pending Management Approval now, so that can't be done").
    // (Their seat couldn't do it even with the order at that step: it isn't a matter of "not now".)
    const step = LINE_STEP[action];
    if (
      step &&
      !orderActions(me, order)[action] &&
      (extraRolesOf(me.id).size || scopedRolesOf(me.id).size) &&
      !orderActions(me, { ...order, status: step.at })[action]
    )
      throw new Refusal(
        403,
        "forbidden",
        `Only the people seated at ${step.desk} do this step on an order. A role given on top of your seat opens ${step.desk}'s pages to look, not its place on the order line.`,
      );
    if (!orderActions(me, order)[action])
      throw new Refusal(
        409,
        "not_now",
        action === "take_back"
          ? `${order.code}'s approval can't be taken back now: it is past ${TAKE_BACK_MINUTES} minutes, or Finance or Dispatch has already worked on it. Put it on hold instead.`
          : action === "withdraw" && order.status === "pending_approval" && order.acted
            ? `Management is already working on ${order.code}, so it can't be withdrawn now. Ask Management to cancel it.`
            : `${order.code} is ${STATUS_LABEL[order.status]} now, so that can't be done. Reload it.`,
      );
    const needsReason: OrderAction[] = [
      "answer",
      "send_back",
      "reject",
      "hold",
      "exception",
      "cancel",
      "take_back",
      "restore",
      "withdraw",
    ];
    if (needsReason.includes(action) && !reason && !(action === "hold" && input.stock))
      throw new Refusal(400, "invalid", "Say why.", "reason");
    // Management says why a held order can go on (the hub's Resume); Finance and Dispatch lift
    // their own holds with a press.
    const managing = ORDER_MANAGE_ROLES.includes(me.role) || order.approverId === me.id;
    if (action === "resume" && managing && !reason)
      throw new Refusal(400, "invalid", "Say why it can go on.", "reason");
    if (action === "resubmit" && !reason)
      throw new Refusal(
        400,
        "invalid",
        "Tell Management what you fixed, or why it is right as it is.",
        "reason",
      );
    const set = (changes: SQL) =>
      tx.execute(sql`update sales_order set ${changes}, updated_at = now() where id = ${id}`);

    switch (action) {
      case "approve": {
        // Whenever a patient buys, the prescription is on the order before Management approves.
        const [rx] = await rows<{ patient: boolean; onFile: boolean }>(
          tx,
          sql`select (c.kind = 'patient' or o.patient_order) as patient,
              exists (select 1 from order_file f where f.order_id = o.id and f.active and f.kind = 'prescription') as "onFile"
            from sales_order o join customer c on c.id = o.customer_id where o.id = ${id}`,
        );
        if (rx?.patient && !rx.onFile)
          throw new Refusal(
            409,
            "no_prescription",
            "A patient's order is approved only with the prescription: attach it first (under Documents), or send it back for it.",
          );
        // Every check is fine or approved before the order is (Aryan, 22 Nov: "approve is blocked
        // until everything is checked"): Documents by hand always, the others when the system
        // found something on them.
        // What isn't on the shelf isn't approved (Aryan, 23 Nov: "not in stock: it stops right
        // there, on hold"): it went on to Finance and Dispatch with a whole invoice and stopped at
        // the packing table. Management holds it with Wait for stock, or changes its medicines.
        const short = await shortLines(tx, id);
        if (short.length)
          throw new Refusal(
            409,
            "short_stock",
            `Not in stock: ${shortWords(short)}. It can't be approved: press Wait for stock (it is held until the stock is in, and you are told), or change its medicines.`,
          );
        const open = await openChecks(tx, id);
        if (open.length)
          throw new Refusal(
            409,
            "checks_open",
            `Check first: ${[...new Set(open.map((key) => CHECK_LABEL[key]))].join(", ")}. Open the order and approve each.`,
          );
        // A pharmacy's report of what it sold ships from that pharmacy, whatever is picked; every
        // other order from one of our own warehouses, never a pharmacy's or stock not for sale.
        const [pharmacy] = await rows<{ id: number | null }>(
          tx,
          sql`select consignment_warehouse_id::int as id from sales_order where id = ${id}`,
        );
        const [place] = pharmacy?.id
          ? await rows<{ id: number; name: string }>(
              tx,
              sql`select id::int as id, name from warehouse where id = ${pharmacy.id}`,
            )
          : input.warehouseId
          ? await rows<{ id: number; name: string }>(
              tx,
              sql`select id::int as id, name from warehouse where id = ${input.warehouseId} and active and kind = 'own'`,
            )
          : await rows<{ id: number; name: string }>(
              tx,
              sql`select id::int as id, name from warehouse where active and kind = 'own' order by is_default desc, id limit 1`,
            );
        if (!place)
          throw new Refusal(400, "invalid", "Pick the warehouse it ships from.", "warehouseId");
        // Enough in the company but not in the warehouse picked: Dispatch couldn't pack it there.
        const there = (await warehouseFill(tx, id))?.find((one) => one.id === place.id);
        if (there?.short.length)
          throw new Refusal(
            409,
            "short_stock",
            `${place.name} doesn't have enough: ${there.short.map((one) => `${one.medicine} (needs ${one.need.toLocaleString("en-PH")}, ${one.have.toLocaleString("en-PH")} there)`).join("; ")}. Pick another warehouse, or move stock there first.`,
            "warehouseId",
          );
        // Management says on approving whether Finance checks it too.
        const financeCheck = input.finance === undefined ? order.financeCheck : input.finance;
        if (financeCheck !== order.financeCheck)
          await tx.execute(
            sql`update sales_order set finance_check = ${financeCheck} where id = ${id}`,
          );
        // An order whose Finance check Management switched off goes to Dispatch with its invoice once
        // approved. An Online case's order goes to Finance like every other (Aryan, 18 Nov).
        if (!financeCheck) {
          await set(
            sql`warehouse_id = ${place.id}, approved_at = now(), approved_by = ${me.id}, flag_reason = null`,
          );
          await logEvent(
            tx,
            id,
            me,
            "status",
            `Approved. Ships from ${place.name.replace(/\.$/, "")}. It goes to Dispatch with its invoice.`,
            "approved",
          );
          await clearCaseOrder(tx, me, id);
          return;
        }
        const next = afterApproval(order.terms);
        await set(
          sql`status = ${next}, warehouse_id = ${place.id}, approved_at = now(), approved_by = ${me.id}, flag_reason = null`,
        );
        // A guarantee letter's order names its way as any other (29 Nov, the re-check: it said "Credit
        // customer: Finance checks what the customer owes"; Aryan: "it is just one way").
        await logEvent(
          tx,
          id,
          me,
          "status",
          `Approved. Ships from ${place.name.replace(/\.$/, "")}. ${
            next === "ready_for_invoice"
              ? order.letterAgency !== null
                ? `${letterWay(agencyShort(order.letterAgency))}: Finance checks it and lets it go.`
                : `${order.terms === "cod" ? "Cash on delivery" : "Credit customer"}: Finance checks what the customer owes and lets it go.`
              : "It goes to Finance to check the payment."
          }`,
          "approved",
        );
        // The invoice is made as Management approves (Aryan, 17 Nov).
        await invoiceOnApproval(tx, me, id);
        return;
      }
      case "send_back": {
        // The check's name first, never glued after the words (29 Nov, the re-check: 2MG-500074 read
        // "…unchanged.RX & documents:").
        const why = reason ? tidyReason(reason) : reason;
        await clearChecks(tx, id);
        await set(
          sql`status = 'draft', flag_reason = ${why}, sent_back_count = sent_back_count + 1, sent_back_reason = ${why},
            sent_back_at = now(), sent_back_by = ${me.id}, reply = null`,
        );
        return logEvent(
          tx,
          id,
          me,
          "status",
          `Sent back to the MedRep to fix and place again. Reason: ${why}`,
        );
      }
      // No longer offered (Aryan, 23 Nov: "Reject and Put on hold do the same: keep one"); kept
      // for an old page still open, where it does what it always did: a hold with its reason.
      case "reject":
        await set(
          sql`status = 'on_hold', held_from = 'pending_approval', held_role = 'management', flag_reason = ${reason}`,
        );
        return logEvent(tx, id, me, "status", `Rejected and put on hold. Reason: ${reason}`);
      case "hold": {
        const role: HoldRole =
          me.role === "finance" ? "finance" : me.role === "dispatch" ? "dispatch" : "management";
        if (input.stock) {
          const short = await shortLines(tx, id);
          if (!short.length)
            throw new Refusal(
              409,
              "in_stock",
              `Everything on ${order.code} is on the shelf: it doesn't need to wait.`,
            );
          const why = `Waiting for stock: ${shortWords(short)}${reason ? `. ${reason}` : ""}`;
          await set(
            sql`status = 'on_hold', held_from = ${order.status}, held_role = ${role}, flag_reason = ${why},
              waiting_stock_at = now(), waiting_stock_by = ${me.id}`,
          );
          return logEvent(
            tx,
            id,
            me,
            "status",
            `${why}. Held until it comes in; ${me.name} and the MedRep are told when it does.`,
          );
        }
        await set(
          sql`status = 'on_hold', held_from = ${order.status}, held_role = ${role}, flag_reason = ${reason}, reply = null`,
        );
        return logEvent(
          tx,
          id,
          me,
          "status",
          `Put on hold${role === "management" ? "" : ` by ${role === "finance" ? "Finance" : "Dispatch"}`}. Reason: ${reason}`,
        );
      }
      case "exception":
        await set(
          sql`status = 'exception', held_from = ${order.status}, held_role = 'management', flag_reason = ${reason}`,
        );
        return logEvent(tx, id, me, "status", `Marked as an exception. Reason: ${reason}`);
      case "resume": {
        const stopped = order.heldFrom ?? "pending_approval";
        // Where it stopped, or (Management) an earlier desk to look at it again.
        const choices = managing ? resumeChoices(order) : [stopped];
        const back = input.to ?? stopped;
        if (!choices.includes(back))
          throw new Refusal(
            400,
            "invalid",
            `${order.code} can go on only from ${choices.map((one) => STATUS_LABEL[one]).join(" or ")}.`,
            "to",
          );
        if (back !== stopped) {
          // Back before Finance's check: Finance looks again (nothing was paid on it).
          await set(sql`finance_checked_at = null, finance_checked_by = null`);
          await tx.execute(
            sql`update order_event set stage = null where order_id = ${id} and stage in ('finance_verified', 'paid')`,
          );
        }
        if (back === "pending_approval" && order.approved) {
          // Back to Management's approval: as if not yet approved; its invoice is made again
          // (the same number) when it is approved.
          await cancelInvoiceOf(tx, me, id, `Back to Management: ${reason ?? "taken off hold"}`);
          await set(sql`approved_at = null, approved_by = null`);
          // Its checks are looked at afresh, as after a take-back.
          await clearChecks(tx, id);
        }
        await set(
          sql`status = ${back}, held_from = null, held_role = null, flag_reason = null,
            waiting_stock_at = null, waiting_stock_by = null`,
        );
        return logEvent(
          tx,
          id,
          me,
          "status",
          `Taken off hold by ${me.name}: ${back === stopped ? "goes on from" : "back to"} ${STATUS_LABEL[back]}.${reason ? ` Why: ${reason}` : ""}`,
        );
      }
      case "restore": {
        // The hub's Restore: the cancelled order comes back to Management's approval, as it was;
        // the cancel stays on its timeline. Its invoice (if it had one) is made good again when
        // it is approved, and money received on it counts again then.
        await set(
          sql`status = 'pending_approval', approved_at = null, approved_by = null, finance_checked_at = null,
            finance_checked_by = null, held_from = null, held_role = null, flag_reason = null,
            waiting_stock_at = null, waiting_stock_by = null, packed_at = null, packed_by = null`,
        );
        // Its checks are looked at afresh: it is approved again like a new order.
        await clearChecks(tx, id);
        // Packed before the cancel: its pieces went back on the shelf, so it is packed afresh.
        await tx.execute(
          sql`update order_event set stage = null where order_id = ${id} and stage in ('finance_verified', 'paid', 'packed')`,
        );
        return logEvent(
          tx,
          id,
          me,
          "status",
          `Restored by ${me.name}: back with Management for approval. Why: ${reason}`,
        );
      }
      case "answer":
        // The hold stays until its desk takes it off; the answer is kept on the order too, so the
        // desk's card and page show it (it was only a line on the timeline, 23 Nov).
        await set(sql`reply = ${reason}`);
        return logEvent(tx, id, me, "note", `Answer to the hold, from ${me.name}: ${reason}`);
      case "withdraw":
      case "cancel": {
        await set(sql`status = 'cancelled', flag_reason = ${reason ?? "Cancelled by the MedRep"}`);
        await logEvent(
          tx,
          id,
          me,
          "status",
          // A withdrawal is a cancel (29 Nov, decision 13), said as what it was.
          action === "withdraw"
            ? `${WITHDRAWN_BY}${me.name} before Management acted on it: cancelled.${reason ? ` Reason: ${reason}` : ""}`
            : `Cancelled.${reason ? ` Reason: ${reason}` : ""}`,
        );
        // Packed and not gone: the pieces go back on the shelf.
        const pieces = await putBack(
          tx,
          me,
          order,
          `Order cancelled${reason ? `: ${reason}` : ""}`,
        );
        if (pieces > 0)
          await logEvent(
            tx,
            id,
            me,
            "dispatch",
            `${pieces.toLocaleString("en-PH")} packed pieces back on the shelf.`,
          );
        await cancelInvoiceOf(tx, me, id, reason);
        // The points the customer used go back to them.
        const back = (await releaseOrderPoints(tx, me, id)) + (await releaseReservationOf(tx, id));
        if (back)
          await logEvent(
            tx,
            id,
            me,
            "payment",
            `${back.toLocaleString("en-PH")} points given back to the customer.`,
          );
        return;
      }
      case "resubmit":
        // The first placed time stays (29 Nov, the walk: a fix and send-again moved "Placed" to the
        // resend and the order left its day's count); the step's own clock (status_since) restarts.
        await set(
          sql`status = 'pending_approval', flag_reason = null, submitted_at = coalesce(submitted_at, now()), reply = ${reason}`,
        );
        await logEvent(
          tx,
          id,
          me,
          "status",
          `Sent again to Management unchanged. ${me.name}'s answer: ${reason}`,
        );
        await routeOrder(tx, me, id);
        return;
      case "take_back": {
        // Back to Management's queue, as if never approved; an invoice made with the approval goes.
        // Its checks are looked at afresh.
        await clearChecks(tx, id);
        await cancelInvoiceOf(tx, me, id, `Approval taken back: ${reason}`);
        await set(
          sql`status = 'pending_approval', approved_at = null, approved_by = null, held_from = null, held_role = null`,
        );
        return logEvent(
          tx,
          id,
          me,
          "status",
          // One full stop after the reason, whatever it ends with (29 Nov, the re-check: "queue..").
          `Approval taken back by ${me.name}${order.approvedBy && order.approvedBy !== me.name ? ` (approved by ${order.approvedBy})` : ""}. Reason: ${(reason ?? "").replace(/[.\s]+$/, "")}. It waits for Management again; Finance and Dispatch don't see it until it is approved.`,
        );
      }
      case "confirm_payment":
      case "make_invoice":
      case "pack":
      case "unpack":
      case "ship":
      case "deliver":
      case "failed":
        // Finance's and Dispatch's steps carry money or stock: they have their own addresses.
        throw new Refusal(400, "invalid", "That step has its own button.");
    }
  });
  return before;
}

/**
 * A MedRep fixes an order Management sent back and sends it to Management again: its medicines,
 * quantities and prices, the payment terms, the delivery and the note, with their answer to
 * Management's reason. The customer stays (another customer is a new order). Every change is
 * written on the order's timeline, so Management sees what was fixed beside the answer.
 */
export async function reviseOrder(
  db: Database,
  me: Me,
  id: number,
  input: OrderRevision,
  /** management: Management changes a placed order before approving it (it stays with them, the
   *  MedRep is told what changed and why). */
  by: "medrep" | "management" = "medrep",
): Promise<void> {
  const answer = clean(input.answer);
  if (!answer)
    throw new Refusal(
      400,
      "invalid",
      by === "management"
        ? "Say why you changed it: the MedRep is told."
        : "Tell Management what you fixed, or why it is right as it is.",
      "answer",
    );
  const today = todayManila();
  if (input.expectedOn && input.expectedOn < today)
    throw new Refusal(400, "invalid", "The delivery date has passed.", "expectedOn");
  const division = divisionPicked(input.division);
  // SC/PWD stays as the order has it unless the MedRep's fix says otherwise: a change never loses it.
  const [stored] = await rows<{
    kind: "senior" | "pwd" | null;
    idNo: string | null;
    name: string | null;
    lead: number | null;
    buyer: CustomerKind | null;
    type: OrderType | null;
    division: string | null;
    website: boolean;
  }>(
    db,
    sql`select relief_kind as kind, relief_id_no as "idNo", relief_name as name, lead_id::int as lead,
        website,
        (select c.kind from customer c where c.id = sales_order.customer_id) as buyer, order_type as type, division
      from sales_order where id = ${id}`,
  );
  const relief =
    by === "medrep" && input.relief !== undefined
      ? await checkedRelief(input, !stored?.lead)
      : stored?.kind
        ? { kind: stored.kind, idNo: stored.idNo, name: stored.name }
        : null;
  // Its SC/PWD lines as they stand (a case's quote among them): sent back unchanged, they keep
  // their price rather than lose their VAT a second time or a lower quote.
  const kept = await rows<KeptRelief & { medicineId: number }>(
    db,
    sql`select medicine_id::int as "medicineId", unit_price::float8 as "unitPrice", price_kind as "priceKind",
        list_price::bigint::float8 as "listPrice", price_reason as reason
      from order_item where order_id = ${id} and relief and not free`,
  );
  // A patient's order keeps to the patient's price, or another with its reason (29 Nov, decision 11).
  const typeNow = input.type ?? stored?.type ?? null;
  const patientPrices = stored?.buyer === "patient" || (typeNow ? isPatientType(typeNow) : Boolean(input.patientOrder));
  const lines = await checkedLines(
    db,
    input,
    today,
    relief,
    false,
    new Map(kept.map(({ medicineId, ...line }) => [medicineId, line])),
    patientPrices ? "patient" : (stored?.buyer ?? null),
    patientPrices,
    division ?? stored?.division ?? null,
    Boolean(stored?.website),
  );
  await db.transaction(async (tx) => {
    // Changed: its checks are looked at afresh (19 Nov).
    await clearChecks(tx, id);
    const [order] = await rows<{
      status: OrderStatus;
      raisedBy: number;
      medrepId: number;
      customerId: number;
      code: string;
      deliveryFee: number;
      paymentTerm: string | null;
      paymentTerms: PaymentTerms;
      paymentDays: number | null;
      expectedOn: string | null;
      deliveryAddress: string | null;
      receiver: string | null;
      receiverPhone: string | null;
      customerPo: string | null;
      note: string | null;
      division: string | null;
      subDivision: string | null;
      source: string | null;
      team: boolean;
    }>(
      tx,
      sql`select o.status, o.raised_by::int as "raisedBy", o.medrep_id::int as "medrepId", o.customer_id::int as "customerId", o.source,
          o.code, o.delivery_fee::bigint::float8 as "deliveryFee", o.payment_term as "paymentTerm", o.payment_terms as "paymentTerms",
          o.payment_days::int as "paymentDays", ${day("o.expected_on")} as "expectedOn", o.delivery_address as "deliveryAddress",
          o.receiver, o.receiver_phone as "receiverPhone", o.customer_po as "customerPo", o.note, o.division, o.sub_division as "subDivision",
          ${inTeamSql(me)} as team
        from sales_order o where o.id = ${id} for update of o`,
    );
    if (!order) throw new Refusal(404, "not_found", "That order doesn't exist.");
    // A referral names its doctor when its MedRep fixes it too (28 Nov, PLAN 31); Management's change of
    // the lines keeps the order's doctor as it is (an older referral may have none).
    if (by !== "management" && (input.source ?? order.source) === REFERRAL_SOURCE && !input.doctorId)
      throw new Refusal(400, "invalid", NAME_THE_DOCTOR, "doctorId");
    if (by === "management" ? !orderActions(me, order).approve : !orderActions(me, order).resubmit)
      throw new Refusal(
        409,
        "not_now",
        by === "management"
          ? `${order.code} isn't waiting for Management now, so it can't be changed. Reload it.`
          : `${order.code} isn't waiting for you to fix it now. Reload it.`,
      );
    if (input.customerId !== order.customerId)
      throw new Refusal(
        400,
        "invalid",
        "The customer can't change on a placed order. Cancel it and place a new one.",
        "customerId",
      );

    const before = await rows<{
      medicineId: number;
      name: string;
      qty: number;
      unitPrice: number;
      priceKind: string;
      free: boolean;
    }>(
      tx,
      sql`select i.medicine_id::int as "medicineId", medicine_label(m.name, m.strength) as name, i.qty::int as qty,
          i.unit_price::float8 as "unitPrice", i.price_kind as "priceKind", i.free
        from order_item i join medicine m on m.id = i.medicine_id where i.order_id = ${id} order by i.id`,
    );
    const names = new Map(before.map((line) => [line.medicineId, line.name]));
    const missing = lines
      .filter((line) => !names.has(line.medicineId))
      .map((line) => line.medicineId);
    if (missing.length)
      for (const row of await rows<{ id: number; name: string }>(
        tx,
        sql`select id::int as id, name || coalesce(' ' || strength, '') as name from medicine where id in (${sql.join(
          missing.map((one) => sql`${one}`),
          sql`, `,
        )})`,
      ))
        names.set(row.id, row.name);
    const label = (line: { medicineId: number; free: boolean }) =>
      `${names.get(line.medicineId) ?? "A medicine"}${line.free ? " (free)" : ""}`;
    const same = (
      x: { medicineId: number; free: boolean },
      y: { medicineId: number; free: boolean },
    ) => x.medicineId === y.medicineId && x.free === y.free;
    const changes: string[] = [];
    for (const line of lines) {
      const was = before.find((old) => same(old, line));
      if (!was)
        changes.push(
          `added ${label(line)} × ${line.qty.toLocaleString("en-PH")}${line.free ? "" : ` at ${peso(line.unitPrice)}`}`,
        );
      else {
        if (was.qty !== line.qty)
          changes.push(
            `${label(line)}: ${was.qty.toLocaleString("en-PH")} → ${line.qty.toLocaleString("en-PH")}`,
          );
        if (!line.free && was.unitPrice !== line.unitPrice)
          changes.push(`${label(line)}: ${peso(was.unitPrice)} → ${peso(line.unitPrice)} each`);
        else if (!line.free && was.priceKind !== line.priceKind)
          changes.push(`${label(line)}: ${buyerLabel(was.priceKind)} price → ${buyerLabel(line.priceKind)} price`);
      }
    }
    if ((stored?.kind ?? null) !== (relief?.kind ?? null))
      changes.push(relief ? `${relief.kind === "senior" ? "senior citizen" : "PWD"} discount on` : "SC/PWD discount off");
    for (const old of before)
      if (!lines.some((line) => same(old, line))) changes.push(`took off ${label(old)}`);

    const paymentTerm = clean(input.paymentTerm) ?? order.paymentTerm;
    const terms = paymentTerm
      ? termsOfLabel(paymentTerm)
      : { terms: order.paymentTerms, days: order.paymentDays };
    const next = {
      paymentTerm,
      expectedOn: input.expectedOn || null,
      deliveryAddress: clean(input.deliveryAddress) ?? order.deliveryAddress,
      receiver: clean(input.receiver),
      receiverPhone: clean(input.receiverPhone),
      customerPo: clean(input.customerPo),
      note: clean(input.note),
      division: division ?? order.division,
      subDivision: NO_SUB_DIVISION.includes(division ?? order.division ?? "") ? null : (clean(input.subDivision) ?? order.subDivision),
    };
    const WORDS: Record<keyof typeof next, string> = {
      paymentTerm: "payment terms",
      expectedOn: "delivery date",
      deliveryAddress: "delivery address",
      receiver: "receiver",
      receiverPhone: "receiver's phone",
      customerPo: "customer's PO",
      note: "note",
      division: "Division",
      subDivision: "Sub-division",
    };
    for (const key of Object.keys(next) as (keyof typeof next)[])
      if ((order[key] ?? null) !== (next[key] ?? null))
        changes.push(`${WORDS[key]}: ${order[key] ?? "—"} → ${next[key] ?? "—"}`);

    // The lines now are the newest version; every earlier one stays in order_version.
    await tx.execute(sql`delete from order_item where order_id = ${id}`);
    for (const line of lines)
      await tx.execute(
        sql`insert into order_item (order_id, medicine_id, qty, price_kind, list_price, unit_price, price_reason, relief, free, offer_id, bundle_id)
          values (${id}, ${line.medicineId}, ${line.qty}, ${line.priceKind}, ${line.listPrice}, ${line.unitPrice}, ${line.reason}, ${line.relief}, ${line.free}, ${line.offerId ?? null}, ${line.bundleId ?? null})`,
      );
    await tx.execute(
      sql`update sales_order set relief_kind = ${relief?.kind ?? null}, relief_id_no = ${relief?.idNo ?? null}, relief_name = ${relief?.name ?? null} where id = ${id}`,
    );
    const total =
      lines.reduce((sum, line) => sum + lineAmount(line.qty, line.unitPrice), 0) + order.deliveryFee;
    await tx.execute(
      sql`update sales_order set total = ${total}, payment_term = ${next.paymentTerm}, payment_terms = ${terms.terms},
          payment_days = ${terms.days}, pay_by = ${("payBy" in terms ? terms.payBy : null) ?? null},
          expected_on = ${next.expectedOn}, delivery_address = ${next.deliveryAddress},
          receiver = ${next.receiver}, receiver_phone = ${next.receiverPhone}, customer_po = ${next.customerPo}, note = ${next.note},
          invoice_from = ${OWN}, doctor_id = ${input.doctorId ?? null},
          division = ${next.division}, sub_division = ${next.subDivision},
          ${
            by === "management"
              ? sql``
              : // The first placed time stays (29 Nov): the order keeps its day on every count.
                sql`status = 'pending_approval', flag_reason = null, submitted_at = coalesce(submitted_at, now()), reply = ${answer},
            no_proof_reason = ${input.noProofReason ?? null}, no_proof_note = ${clean(input.noProofNote)},
            source = coalesce(${input.source ?? null}, source), stock_reason = ${clean(input.stockReason)},
            patient_order = ${Boolean(input.patientOrder)}, patient_name = ${input.patientOrder ? clean(input.patientName) : null},
            order_type = coalesce(${input.type ?? null}, order_type),
            headquarter = coalesce(${clean(input.headquarter)}, headquarter), no_rx_reason = ${clean(input.noRxReason)},`
          }
          updated_at = now()
        where id = ${id}`,
    );
    // Fixed and placed again with its doctor (or where he sat) changed: it counts for the HQ he sat
    // in, as a new order does (30 Nov, the HQ is the base); the Online desk keeps its own sales.
    if (by === "medrep") {
      const [placed] = await rows<{ doctor: number | null; role: string; areaId: number | null }>(
        tx,
        sql`select coalesce(o.doctor_id, case when c.kind = 'doctor' then c.id end)::int as doctor, p.role, p.area_id::int as "areaId"
          from sales_order o join customer c on c.id = o.customer_id join person p on p.id = o.medrep_id where o.id = ${id}`,
      );
      const area =
        placed?.doctor && placed.role !== "online" ? await orderDoctorHq(tx, placed.doctor, input.doctorAreaId, placed.areaId) : null;
      if (area && placed?.doctor) {
        const hq = (await doctorHqs(tx, placed.doctor)).find((one) => one.areaId === area);
        await tx.execute(
          sql`update sales_order set doctor_area_id = ${area},
              seat_id = coalesce((select s.id from seat s where s.area_id = ${area} and s.active order by s.id limit 1), seat_id),
              medrep_id = coalesce(${hq?.holderId ?? null}::bigint, medrep_id),
              channel_id = coalesce((select p.channel_id from person p where p.id = ${hq?.holderId ?? null}::bigint), channel_id),
              covered = ${!hq?.holderId},
              cover_lead_id = case when ${!hq?.holderId} then (select s.boss_id from seat s where s.area_id = ${area} and s.active order by s.id limit 1) end,
              headquarter = coalesce(${hq ? hqOf(hq.area, hq.holder) : null}, headquarter)
            where id = ${id}`,
        );
      }
    }
    if (by === "management") {
      if (!changes.length) throw new Refusal(400, "invalid", "Nothing was changed.", "answer");
      await saveVersion(tx, id, "changed", me, answer);
      await logEvent(
        tx,
        id,
        me,
        "status",
        `${me.name} changed the order before approving it: ${changes.join("; ")}. Why: ${answer}`,
      );
      await notify(tx, {
        to: [order.medrepId, order.raisedBy].filter((who) => who !== me.id),
        kind: "order_changed",
        title: `${me.name} changed your order ${order.code}`,
        body: `${changes.join("; ")}. Why: ${answer}`,
        link: `/orders/${id}`,
        orderId: id,
        key: `order:${id}:changed:${Date.now()}`,
      });
      return;
    }
    await saveVersion(tx, id, "fixed", me, answer);
    await logEvent(
      tx,
      id,
      me,
      "status",
      `${me.name} fixed it and sent it again to Management. Answer: ${answer}`,
    );
    if (changes.length) await logEvent(tx, id, me, "status", `Changed: ${changes.join("; ")}.`);
    await routeOrder(tx, me, id);
  });
}

/**
 * Management completes a field order before approving it (the MedRep sends a little; the rest is
 * Management's): its Division and Sub-division, the Payment Terms (which set how it is paid),
 * the receiver, the address, the day wanted, the customer's PO, the company that bills it and
 * the note. Until its invoice is made; each change is written on the order's timeline.
 */
export async function saveOrderDetails(
  db: Database,
  me: Me,
  id: number,
  input: OrderDetailsInput,
): Promise<void> {
  if (!ORDER_MANAGE_ROLES.includes(me.role))
    throw new Refusal(403, "not_allowed", "Only Management completes an order's details.");
  const division = divisionPicked(input.division);
  if (input.expectedOn && input.expectedOn < todayManila())
    throw new Refusal(400, "invalid", "The delivery date has passed.", "expectedOn");
  await db.transaction(async (tx) => {
    const [order] = await rows<{
      status: OrderStatus;
      code: string;
      division: string | null;
      subDivision: string | null;
      paymentTerm: string | null;
      receiver: string | null;
      receiverPhone: string | null;
      deliveryAddress: string | null;
      expectedOn: string | null;
      customerPo: string | null;
      invoiceFrom: string;
      note: string | null;
    }>(
      tx,
      sql`select status, code, division, sub_division as "subDivision", payment_term as "paymentTerm", receiver, receiver_phone as "receiverPhone",
          delivery_address as "deliveryAddress", ${day("expected_on")} as "expectedOn", customer_po as "customerPo", invoice_from as "invoiceFrom", note
        from sales_order where id = ${id} for update`,
    );
    if (!order) throw new Refusal(404, "not_found", "That order doesn't exist.");
    // The invoice is made as Management approves. Until money is on it and while the order is
    // still with Finance, a change of details updates it, as the hub's edit updated its Sales
    // Order; after that the details stay as invoiced.
    const [invoiced] = await rows<{ id: number; code: string; paid: number }>(
      tx,
      sql`select id::int as id, code, paid::bigint::float8 as paid from invoice where order_id = ${id} and status <> 'cancelled'`,
    );
    const replaceable =
      invoiced && invoiced.paid === 0 && FINANCE_STATUSES.includes(order.status);
    if (
      (invoiced && !replaceable) ||
      ["packing", "shipped", "completed", "cancelled"].includes(order.status)
    )
      throw new Refusal(
        409,
        "not_now",
        `${order.code} has its invoice already, so its details can't be changed now.`,
      );
    const next = {
      division,
      subDivision: NO_SUB_DIVISION.includes(division ?? "") ? null : clean(input.subDivision),
      paymentTerm: clean(input.paymentTerm),
      receiver: clean(input.receiver),
      receiverPhone: clean(input.receiverPhone),
      deliveryAddress: clean(input.deliveryAddress),
      expectedOn: input.expectedOn || null,
      customerPo: clean(input.customerPo),
      // One company per database (26 Nov night): it bills in its own name, never another's.
      invoiceFrom: OWN as string,
      note: clean(input.note),
    };
    const LABEL: Record<keyof typeof next, string> = {
      division: "Division",
      subDivision: "Sub-division",
      paymentTerm: "Payment Terms",
      receiver: "Receiver",
      receiverPhone: "Receiver's contact",
      deliveryAddress: "Delivery address",
      expectedOn: "Expected shipment",
      customerPo: "Customer's PO",
      invoiceFrom: "Invoicing from",
      note: "Remarks",
    };
    const changed = (Object.keys(next) as (keyof typeof next)[]).filter(
      (key) => (order[key] ?? null) !== (next[key] ?? null),
    );
    if (changed.length === 0) return;
    const terms = next.paymentTerm ? termsOfLabel(next.paymentTerm) : null;
    await tx.execute(
      sql`update sales_order set division = ${next.division}, sub_division = ${next.subDivision}, payment_term = ${next.paymentTerm},
          receiver = ${next.receiver}, receiver_phone = ${next.receiverPhone}, delivery_address = ${next.deliveryAddress},
          expected_on = ${next.expectedOn}, customer_po = ${next.customerPo}, invoice_from = ${next.invoiceFrom}, note = ${next.note},
          ${terms ? sql`payment_terms = ${terms.terms}, payment_days = ${terms.days}, pay_by = ${terms.payBy ?? null},` : sql``} updated_at = now()
        where id = ${id}`,
    );
    // New terms at Finance move the order to the Finance step those terms take: advance has its
    // money checked, credit and cash on delivery go straight to their invoice.
    const step = terms ? afterApproval(terms.terms) : null;
    if (step && FINANCE_STATUSES.includes(order.status) && step !== order.status) {
      // (The order_step_moved trigger closes the old step's clock and opens the new one.)
      await tx.execute(
        sql`update sales_order set status = ${step}, status_since = now() where id = ${id}`,
      );
    }
    await logEvent(
      tx,
      id,
      me,
      "status",
      `${step && FINANCE_STATUSES.includes(order.status) && step !== order.status ? (step === "finance_check" ? "Now paid in advance: Finance checks the money first. " : "No advance payment now: Finance checks what the customer owes. ") : ""}Details completed: ${changed.map((key) => `${LABEL[key]} ${order[key] ?? "—"} → ${next[key] ?? "—"}`).join("; ")}.`,
    );
    // An unpaid invoice made on approval follows the new details (terms, due day, company).
    if (invoiced && replaceable) await refreshInvoice(tx, me, id);
  });
}
