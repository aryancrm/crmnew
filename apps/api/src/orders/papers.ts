// Orders, an order's papers and the desks' checks. Re-exported by ./service.ts.
import { CUSTOMER_MANAGE_ROLES } from "../customers/service";
import { type Database, rows } from "../db/index";
import { bytesOf, keepFile } from "../files/store";
import { FINANCE_ROLES } from "../finance/rules";
import { Refusal } from "../http";
import { type Runner, clean } from "../inventory/service";
import { PAP_CHANNEL } from "../online/rules";
import type { HoldRole, Me, OrderStatus, PaperKind } from "../types";
import { approverSql } from "./board";
import { logEvent, peso } from "./events";
import { findingsOfOrder } from "./reading";
import { ORDER_MANAGE_ROLES, PAPER_KINDS, PAPER_LABEL, customerPaperOf, mayAddPaper, proofHold } from "./rules";
import { visibleOrder } from "./scope-sql";
import { shortLines, shortWords } from "./stock-wait";
import { sql } from "drizzle-orm";

// ---------------------------------------------------------------- papers

export const PAPER_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "application/pdf",
];
export const PAPER_MAX_BYTES = 10 * 1024 * 1024;

/** The four checks Management approves one by one (Aryan, 19 Nov). */
export const CHECK_KEYS = ["papers", "price", "stock", "customer"] as const;
/** Finance's own, approved the same way when the system found something (19 Nov); its payment
 *  check is Confirm payment or sending the order on, as before. */
export const FINANCE_CHECK_KEYS = ["finance_papers", "finance_dues", "finance_credit"] as const;
export type OrderCheckKey = (typeof CHECK_KEYS)[number] | (typeof FINANCE_CHECK_KEYS)[number];
/** The papers and the customer are one check on the order's page, "Customer & papers" (Aryan, 29 Nov:
 *  "they belong together"; "a customer doesn't have a licence"): either key approves both. */
export const CUSTOMER_AND_PAPERS: readonly OrderCheckKey[] = ["papers", "customer"];
export const CHECK_LABEL: Record<OrderCheckKey, string> = {
  papers: "Customer & papers",
  price: "Medicines & price",
  stock: "Stock & warehouse",
  customer: "Customer & papers",
  finance_papers: "Papers (Finance)",
  finance_dues: "Owed from before",
  finance_credit: "Credit limit",
};

/** Management's checks still to approve on an order: Documents until someone read the papers, and
 *  each of the others the system found something on. The order's page shows the same (checks.tsx). */
export async function openChecks(tx: Runner, orderId: number): Promise<OrderCheckKey[]> {
  const read = await findingsOfOrder(tx, orderId);
  const kinds = new Set((read?.found ?? []).map((finding) => finding.kind));
  const [done] = await rows<{ keys: string[]; papers: boolean }>(
    tx,
    sql`select coalesce((select array_agg(k.check_key) from order_check k where k.order_id = o.id), '{}') as keys,
        o.papers_checked_at is not null as papers from sales_order o where o.id = ${orderId}`,
  );
  const approved = new Set(done?.keys ?? []);
  const open: OrderCheckKey[] = [];
  if (!approved.has("papers") && !done?.papers) open.push("papers");
  if (kinds.has("price") && !approved.has("price")) open.push("price");
  if (kinds.has("stock") && !approved.has("stock")) open.push("stock");
  if ((["customer", "licence", "owes", "credit"] as const).some((kind) => kinds.has(kind)) && !approved.has("customer"))
    open.push("customer");
  return open;
}

/** Marks every Management check approved by this person: for the demo seeds and the tests, which
 *  approve orders without the screen. Never called from an address. */
export async function tickChecks(tx: Runner, orderId: number, personId: number): Promise<void> {
  for (const key of CHECK_KEYS)
    await tx.execute(
      sql`insert into order_check (order_id, check_key, by_person) values (${orderId}, ${key}, ${personId})
        on conflict (order_id, check_key) do nothing`,
    );
}

/** Clears an order's check approvals (all, or one): it is looked at afresh. */
export async function clearChecks(tx: Runner, orderId: number, key?: OrderCheckKey): Promise<void> {
  await tx.execute(
    key
      ? sql`delete from order_check where order_id = ${orderId} and check_key = ${key}`
      : sql`delete from order_check where order_id = ${orderId}`,
  );
}

/** Management approves one check of an order that the system found something on (Aryan, 19 Nov:
 *  "each with its own approve; what the system finds fine is ticked by itself"); Customer & papers
 *  also marks its papers read by hand. The order itself is approved with the Approve action, once
 *  every check is fine or approved. */
export async function approveCheck(db: Database, me: Me, orderId: number, key: string): Promise<void> {
  const finance = (FINANCE_CHECK_KEYS as readonly string[]).includes(key);
  if (!finance && !(CHECK_KEYS as readonly string[]).includes(key))
    throw new Refusal(404, "not_found", "No such check.");
  const check = key as OrderCheckKey;
  const order = await visibleOrder(db, me, orderId);
  const [row] = await rows<{ approverId: number | null; status: string }>(
    db,
    sql`select ${approverSql} as "approverId", o.status from sales_order o where o.id = ${orderId}`,
  );
  if (finance) {
    // Finance's own checks, while the order is Finance's to check.
    if (!FINANCE_ROLES.includes(me.role)) throw new Refusal(403, "not_allowed", "Finance approves its own checks.");
    if (row?.status !== "finance_check" && row?.status !== "ready_for_invoice")
      throw new Refusal(409, "not_now", `${order.code} isn't with Finance now. Reload it.`);
  } else {
    const decides = ORDER_MANAGE_ROLES.includes(me.role) || (row?.approverId != null && row.approverId === me.id);
    if (!decides) throw new Refusal(403, "not_allowed", "Management approves an order's checks.");
    if (row?.status !== "pending_approval")
      throw new Refusal(409, "not_now", `${order.code} isn't waiting for approval now. Reload it.`);
    // Short stock isn't approved away (23 Nov): the order waits for the stock, or its medicines change.
    if (check === "stock") {
      const short = await shortLines(db, orderId);
      if (short.length)
        throw new Refusal(409, "short_stock", `Not in stock: ${shortWords(short)}. Press Wait for stock, or change the medicines.`);
    }
  }
  // "Customer & papers" is one press for both (29 Nov): the papers read and the customer checked.
  const keys: readonly OrderCheckKey[] = CUSTOMER_AND_PAPERS.includes(check) ? CUSTOMER_AND_PAPERS : [check];
  await db.transaction(async (tx) => {
    for (const one of keys)
      await tx.execute(
        sql`insert into order_check (order_id, check_key, by_person) values (${orderId}, ${one}, ${me.id})
          on conflict (order_id, check_key) do update set by_person = excluded.by_person, at = now()`,
      );
    if (keys.includes("papers"))
      await tx.execute(
        sql`update sales_order set papers_checked_by = ${me.id}, papers_checked_at = now() where id = ${orderId} and papers_checked_at is null`,
      );
    // Management's "Customer & papers" on a new customer's order checks the customer too, as "Mark
    // checked" on their page does (Aryan, 29 Nov, decision 1): it leaves "New: Management checks it"
    // everywhere, and their other orders no longer ask for it.
    const marked =
      keys.includes("customer") && CUSTOMER_MANAGE_ROLES.includes(me.role)
        ? await rows<{ id: number }>(
            tx,
            sql`update customer set review = 'ok', reviewed_by = ${me.id}, reviewed_at = now()
              where id = ${order.customerId} and active and review = 'to_review' returning id::int as id`,
          )
        : [];
    await logEvent(
      tx,
      orderId,
      me,
      "check",
      `${CHECK_LABEL[check]}: approved by ${me.name}.${marked.length ? " The customer is marked checked." : ""}`,
    );
  });
}

/** Who writes a guarantee letter's number and the amount it grants: PAP, whose work the letter is
 *  (Aryan, 29 Nov, decision 12: "only PAP changes it; a seller sees it, can't change it"); the Admin
 *  only by acting through a PAP account (PLAN 35). The order page shows its Change to them only. */
export const writesGl = (me: Me) => me.channel?.code === PAP_CHANNEL;

/** A guarantee letter's number and the amount the agency approves for our quotation (Aryan, 19 Nov:
 *  "we don't know it before; at the end we write what we got"). Written by PAP once the letter is in
 *  (29 Nov, decision 12: it was the order's MedRep, Management or Finance), on a guarantee letter's
 *  order not cancelled; the seller sees it. */
export async function setOrderGl(
  db: Database,
  me: Me,
  orderId: number,
  input: { number?: string | null; amount?: number | null },
): Promise<void> {
  const order = await visibleOrder(db, me, orderId);
  const [row] = await rows<{ type: string | null; status: string }>(
    db,
    sql`select order_type as type, status from sales_order where id = ${orderId}`,
  );
  if (!writesGl(me)) throw new Refusal(403, "not_allowed", "PAP writes the letter's number and amount: it is their work.");
  if (row?.type !== "gl") throw new Refusal(409, "not_now", `${order.code} isn't a guarantee letter's order.`);
  if (row.status === "cancelled") throw new Refusal(409, "not_now", `${order.code} is cancelled.`);
  const number = clean(input.number);
  const amount = input.amount ?? null;
  if (!number && amount === null) throw new Refusal(400, "invalid", "Type the letter's number or its amount.", "amount");
  await db.transaction(async (tx) => {
    await tx.execute(
      sql`update sales_order set gl_number = ${number}, gl_amount = ${amount}, gl_set_by = ${me.id}, gl_set_at = now() where id = ${orderId}`,
    );
    await logEvent(
      tx,
      orderId,
      me,
      "note",
      `Guarantee letter${number ? ` ${number}` : ""}: ${amount === null ? "amount not in yet" : `${peso(amount)} approved`} (written by ${me.name}).`,
    );
  });
}

/** Keeps a paper (a photo or PDF) on an order and writes it to the order's timeline. */
/** Management says an order's papers are right, having looked at each by hand (Aryan, 19 Nov: a
 *  prescription is read, never ticked by the system); `ok: false` takes it back. While the order is
 *  Management's (or the PAP head's) to decide. */
export async function checkPapers(db: Database, me: Me, orderId: number, ok: boolean): Promise<void> {
  const order = await visibleOrder(db, me, orderId);
  const [row] = await rows<{ approverId: number | null; status: string; checked: boolean }>(
    db,
    sql`select ${approverSql} as "approverId", o.status, o.papers_checked_at is not null as checked from sales_order o where o.id = ${orderId}`,
  );
  const decides = ORDER_MANAGE_ROLES.includes(me.role) || (row?.approverId != null && row.approverId === me.id);
  if (!decides) throw new Refusal(403, "not_allowed", "Management checks an order's papers.");
  if (!row || ["cancelled", "completed"].includes(row.status))
    throw new Refusal(409, "not_now", `${order.code}'s papers can't be checked now.`);
  if (row.checked === ok) return;
  await db.transaction(async (tx) => {
    await tx.execute(
      ok
        ? sql`update sales_order set papers_checked_by = ${me.id}, papers_checked_at = now() where id = ${orderId}`
        : sql`update sales_order set papers_checked_by = null, papers_checked_at = null where id = ${orderId}`,
    );
    if (!ok) await clearChecks(tx, orderId, "papers");
    await logEvent(tx, orderId, me, "paper", ok ? "Papers checked by hand: right." : "Papers check taken back: to look at again.");
  });
}

export async function addPaper(
  db: Database,
  me: Me,
  orderId: number,
  paper: { kind: string; name: string; mime: string; bytes: Uint8Array },
): Promise<number> {
  const order = await visibleOrder(db, me, orderId);
  if (!PAPER_KINDS.includes(paper.kind as PaperKind))
    throw new Refusal(400, "invalid", "Say what the paper is.", "kind");
  if (!mayAddPaper(me, order, paper.kind as PaperKind))
    throw new Refusal(403, "not_allowed", `Papers can't be added to ${order.code} now.`);
  if (!PAPER_TYPES.includes(paper.mime))
    throw new Refusal(400, "invalid", "Attach a photo or a PDF.", "file");
  if (paper.bytes.byteLength === 0)
    throw new Refusal(400, "invalid", "That file is empty.", "file");
  if (paper.bytes.byteLength > PAPER_MAX_BYTES)
    throw new Refusal(400, "invalid", "That file is over 10 MB. Take the photo again.", "file");
  const kept = await keepFile("orders", {
    name: paper.name.trim().slice(0, 120) || "paper",
    mime: paper.mime,
    bytes: paper.bytes,
  });
  const name = kept.name;
  return db.transaction(async (tx) => {
    const [made] = await rows<{ id: number }>(
      tx,
      sql`insert into order_file (order_id, kind, name, mime, size, data, store_key, by_person)
        values (${orderId}, ${paper.kind}, ${name}, ${kept.mime}, ${kept.size}, ${kept.data}, ${kept.key}, ${me.id})
        returning id::int as id`,
    );
    await logEvent(
      tx,
      orderId,
      me,
      "paper",
      `${PAPER_LABEL[paper.kind as PaperKind]} attached (${name}).`,
    );
    // The customer's own paper (an ID, a business's permit…) goes on their file too, as the same
    // file (27 Nov), so their page has it and the next order finds it.
    const theirs = customerPaperOf(paper.kind as PaperKind, order.customerKind);
    if (theirs)
      await tx.execute(
        sql`insert into customer_file (customer_id, kind, name, mime, size, data, store_key, by_person, order_file_id)
          values (${order.customerId}, ${theirs}, ${name}, ${kept.mime}, ${kept.size}, ${kept.data}, ${kept.key}, ${me.id}, ${made?.id})`,
      );
    // A new paper (not Finance's proof, not Dispatch's receipt) is Management's to look at again.
    if (paper.kind !== "payment_proof" && paper.kind !== "dr") {
      await tx.execute(sql`update sales_order set papers_checked_by = null, papers_checked_at = null where id = ${orderId} and papers_checked_at is not null`);
      await clearChecks(tx, orderId, "papers");
    }
    // Finance held it for want of the proof: the proof sends it back to Finance by itself. Only such
    // a hold (29 Nov, the re-check: a hold for any reason ended when a slip came in, its reason
    // wiped). A hold keeps no reason code, so it is the proof's when the code can tell: placed with
    // no proof on the order (Finance's "no proof" finding stood), and its reason speaks of the proof
    // or the slip (as the one-press "No proof of payment yet" does). Any other hold stays until
    // Finance lifts it; the proof is filed either way.
    if (
      paper.kind === "payment_proof" &&
      order.status === "on_hold" &&
      order.heldFrom === "finance_check" &&
      // Only Finance's own hold: one Management placed at this step stays until Management lifts it.
      order.heldRole !== "management"
    ) {
      const [hold] = await rows<{ reason: string | null; proofBefore: boolean }>(
        tx,
        sql`select o.flag_reason as reason,
            exists (select 1 from order_file f where f.order_id = o.id and f.kind = 'payment_proof' and f.active
              and f.hold_event_id is null and f.id <> ${made?.id ?? 0} and f.at <= o.status_since) as "proofBefore"
          from sales_order o where o.id = ${orderId}`,
      );
      if (proofHold(hold?.reason ?? null, hold?.proofBefore ?? false)) {
        await tx.execute(
          sql`update sales_order set status = 'finance_check', held_from = null, flag_reason = null, updated_at = now() where id = ${orderId}`,
        );
        await logEvent(
          tx,
          orderId,
          me,
          "status",
          "Proof of payment added: back with Finance to check.",
        );
      } else
        await logEvent(
          tx,
          orderId,
          me,
          "note",
          "Proof of payment added. The hold stays until Finance takes it off: it was held for another reason.",
        );
    }
    return made?.id as number;
  });
}

/** One paper's bytes, for someone who may see its order. */
export async function readPaper(
  db: Database,
  me: Me,
  paperId: number,
): Promise<{ name: string; mime: string; bytes: Uint8Array }> {
  const [paper] = await rows<{
    orderId: number;
    name: string;
    mime: string;
    data: Uint8Array | null;
    key: string | null;
  }>(
    db,
    sql`select order_id::int as "orderId", name, mime, data, store_key as key from order_file where id = ${paperId} and active`,
  );
  if (!paper) throw new Refusal(404, "not_found", "That paper isn't there any more.");
  await visibleOrder(db, me, paper.orderId);
  return { name: paper.name, mime: paper.mime, bytes: await bytesOf(paper) };
}

/** Takes a paper off an order. It is kept, marked removed, and the timeline says so. */
export async function removePaper(db: Database, me: Me, paperId: number): Promise<void> {
  const [paper] = await rows<{ orderId: number; kind: PaperKind; name: string }>(
    db,
    sql`select order_id::int as "orderId", kind, name from order_file where id = ${paperId} and active`,
  );
  if (!paper) throw new Refusal(404, "not_found", "That paper isn't there any more.");
  const order = await visibleOrder(db, me, paper.orderId);
  if (!mayAddPaper(me, order, paper.kind))
    throw new Refusal(403, "not_allowed", `Papers on ${order.code} can't be changed now.`);
  await db.transaction(async (tx) => {
    await tx.execute(sql`update order_file set active = false where id = ${paperId}`);
    // Taken off as the wrong file: off the customer's file too, where it went with it.
    await tx.execute(sql`update customer_file set active = false where order_file_id = ${paperId}`);
    await logEvent(
      tx,
      paper.orderId,
      me,
      "paper",
      `${PAPER_LABEL[paper.kind]} removed (${paper.name}).`,
    );
  });
}

/** Who in Management is handling an order: everyone sees every order; one says "I'll handle it"
 *  and the others see who. Taking one someone else has says so on the timeline. */
export async function handleOrder(
  db: Database,
  me: Me,
  orderId: number,
  release: boolean,
): Promise<void> {
  if (!ORDER_MANAGE_ROLES.includes(me.role))
    throw new Refusal(403, "not_allowed", "Only Management handles an order here.");
  await db.transaction(async (tx) => {
    const [order] = await rows<{
      code: string;
      status: OrderStatus;
      heldRole: HoldRole | null;
      by: number | null;
      name: string | null;
    }>(
      tx,
      sql`select o.code, o.status, o.held_role as "heldRole", o.manage_by::int as by, p.name
        from sales_order o left join person p on p.id = o.manage_by where o.id = ${orderId} for update of o`,
    );
    if (!order) throw new Refusal(404, "not_found", "That order doesn't exist.");
    const managements =
      order.status === "pending_approval" ||
      ((order.status === "on_hold" || order.status === "exception") &&
        (order.heldRole ?? "management") === "management");
    if (!managements)
      throw new Refusal(409, "not_now", `${order.code} isn't with Management now. Reload it.`);
    if (release) {
      if (order.by !== me.id) return;
      await tx.execute(
        sql`update sales_order set manage_by = null, manage_by_at = null where id = ${orderId}`,
      );
      await tx.execute(
        sql`insert into order_assignment (order_id, desk, person_id, how, by_person) values (${orderId}, 'management', ${me.id}, 'released', ${me.id})`,
      );
      await logEvent(
        tx,
        orderId,
        me,
        "note",
        `${me.name} let it go: anyone in Management can take it.`,
      );
      return;
    }
    if (order.by === me.id) return;
    await tx.execute(
      sql`update sales_order set manage_by = ${me.id}, manage_by_at = now() where id = ${orderId}`,
    );
    await tx.execute(
      sql`insert into order_assignment (order_id, desk, person_id, how, by_person) values (${orderId}, 'management', ${me.id}, 'took', ${me.id})`,
    );
    await logEvent(
      tx,
      orderId,
      me,
      "note",
      order.by ? `${me.name} took it over from ${order.name}.` : `${me.name} is handling it.`,
    );
  });
}
