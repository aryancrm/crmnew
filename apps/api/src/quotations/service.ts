// A business's quotation (docs/PLAN.md 38, Aryan 7 Dec 2026): a hospital, a drugstore or a
// distributor sends what it needs; the seller writes our quotation with a rate for each medicine
// and the last day the rates hold; it is sent or printed; the customer accepts, refuses, or asks
// for another rate; another rate is a new version (every version is kept, a sent one is never
// changed); once accepted, their purchase order's number and file are kept on it and it becomes a
// sales order on the same order line as every other order, with nothing typed again.
//
// The rates follow the order's own price rules (orders/service.ts `quotedLines`): each medicine at
// one of its list prices, or another rate with its reason; a running offer's free pieces come by
// themselves. A quotation holds no stock: the pieces are held when it becomes an order.

import { sql } from "drizzle-orm";
import { customerDetail } from "../customers/service";
import { type Database, rows } from "../db/index";
import { bytesOf, keepFile } from "../files/store";
import { vatSplit } from "../finance/rules";
import { Refusal } from "../http";
import { addDays, todayManila, OWN_SHELF } from "../inventory/rules";
import { clean, day, iso, PROMISED_ORDER, type Runner } from "../inventory/service";
import { orderCan, STATUS_LABEL } from "../orders/rules";
import { PAPER_MAX_BYTES, quotedLines } from "../orders/service";
import { companyInfo } from "../settings/service";
import type {
  CustomerKind,
  Me,
  OrderItemInput,
  OrderStatus,
  QuotationAnswer,
  QuotationDetail,
  QuotationDoc,
  QuotationFile,
  QuotationInput,
  QuotationLine,
  QuotationList,
  QuotationRow,
  QuotationStatus,
  QuotationTab,
  QuotationVersion,
  QuotationVia,
  Vat,
} from "../types";
import { copyFileToOrder, liveStatus, quotationOfOrder, seesQuotation, todoSql, worksQuotation } from "./link";

export const QUOTATION_VIA: readonly QuotationVia[] = ["email", "viber", "whatsapp", "messenger", "sms", "printed", "by_hand"];
const VIA_WORDS: Record<QuotationVia, string> = {
  email: "by email",
  viber: "on Viber",
  whatsapp: "on WhatsApp",
  messenger: "on Messenger",
  sms: "by SMS",
  printed: "printed",
  by_hand: "by hand",
};
const FILE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"];
/** The longest a rate is promised for. */
const MAX_VALID_DAYS = 365;

const STATUS_WORDS: Record<QuotationStatus, string> = {
  draft: "Draft",
  sent: "With the customer",
  revise: "They asked for another rate",
  accepted: "Accepted",
  ordered: "Sales order made",
  refused: "Refused",
  cancelled: "Cancelled",
};

const TABS: { key: QuotationTab; label: string }[] = [
  { key: "todo", label: "To do" },
  { key: "sent", label: "With the customer" },
  { key: "ordered", label: "Sales orders made" },
  { key: "closed", label: "Refused or cancelled" },
  { key: "all", label: "All" },
];

const peso = (centavos: number) =>
  `₱${(centavos / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dayWords = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-PH", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

async function logEvent(tx: Runner, quotationId: number, me: Me, message: string): Promise<void> {
  await tx.execute(sql`insert into quotation_event (quotation_id, by_person, message) values (${quotationId}, ${me.id}, ${message})`);
}

/** The lines priced by the order's own rules, with each medicine's name and VAT as they are today. */
async function linesOf(db: Runner, items: OrderItemInput[], buyer: CustomerKind, today: string): Promise<QuotationLine[]> {
  const priced = await quotedLines(db, items, today, buyer);
  const ids = [...new Set(priced.map((line) => line.medicineId))];
  const medicines = await rows<{ id: number; name: string; vat: Vat }>(
    db,
    sql`select id::int as id, medicine_label(name, strength) as name, vat from medicine
      where id in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})`,
  );
  return priced.map((line) => {
    const medicine = medicines.find((one) => one.id === line.medicineId);
    return {
      medicineId: line.medicineId,
      name: medicine?.name ?? "",
      qty: line.qty,
      priceKind: line.priceKind,
      listPrice: line.listPrice,
      unitPrice: line.unitPrice,
      reason: line.reason ?? null,
      free: Boolean(line.free),
      vat: medicine?.vat ?? "vat12",
    };
  });
}

const totalOf = (lines: QuotationLine[]) => lines.reduce((sum, line) => sum + line.qty * line.unitPrice, 0);
const listTotalOf = (lines: QuotationLine[]) =>
  lines.reduce((sum, line) => sum + (line.free ? 0 : line.qty * line.listPrice), 0);
const belowList = (lines: QuotationLine[]) => lines.some((line) => !line.free && line.unitPrice < line.listPrice);

function checkedDay(validUntil: string, today: string): string {
  if (validUntil < today) throw new Refusal(400, "invalid", "The last day the rates hold has passed: pick a day from today.", "validUntil");
  if (validUntil > addDays(today, MAX_VALID_DAYS))
    throw new Refusal(400, "invalid", "Rates are promised for a year at most: pick a nearer day.", "validUntil");
  return validUntil;
}

type Found = {
  id: number;
  code: string;
  customerId: number;
  customer: string;
  customerKind: CustomerKind;
  status: QuotationStatus;
  version: number;
  validUntil: string;
  sentAt: string | null;
  orderId: number | null;
  orderStatus: OrderStatus | null;
  mine: boolean;
};

/** One quotation this person may open, with whether they may work it; refuses otherwise. */
async function found(db: Runner, me: Me, id: number, toWork: boolean): Promise<Found> {
  const [one] = await rows<Found>(
    db,
    sql`select q.id::int as id, q.code, q.customer_id::int as "customerId", c.name as customer, c.kind as "customerKind", ${liveStatus} as status,
        q.version::int as version, ${day("v.valid_until")} as "validUntil", ${iso("v.sent_at")} as "sentAt",
        q.order_id::int as "orderId", o.status as "orderStatus", (${worksQuotation(me)}) as mine
      from quotation q join customer c on c.id = q.customer_id
        join quotation_version v on v.quotation_id = q.id and v.n = q.version
        left join sales_order o on o.id = q.order_id
      where q.id = ${id} and ${seesQuotation(me)}`,
  );
  if (!one) throw new Refusal(404, "not_found", "No such quotation.");
  if (toWork && !one.mine)
    throw new Refusal(403, "not_allowed", `${one.code} is its seller's to change. You can read it.`);
  return one;
}

// ---------------------------------------------------------------- reading

const nextOf = (row: Pick<QuotationRow, "status" | "expired" | "validUntil" | "orderCode"> & { closedReason: string | null; answerNote: string | null; orderLabel: string | null }) =>
  row.status === "draft"
    ? "Finish it and send it to the customer"
    : row.status === "sent"
      ? row.expired
        ? `No answer, and the rates ran out on ${dayWords(row.validUntil)}: make a new version or cancel it`
        : `Waiting for the customer's answer (rates hold until ${dayWords(row.validUntil)})`
      : row.status === "revise"
        ? `They asked for another rate${row.answerNote ? `: ${row.answerNote.replace(/[.\s]+$/, "")}` : ""}. Make a new version`
        : row.status === "accepted"
          ? row.orderCode
            ? `Accepted, and its sales order ${row.orderCode} was cancelled: make a new one`
            : "Accepted: make the sales order"
          : row.status === "ordered"
            ? `Sales order ${row.orderCode ?? ""}${row.orderLabel ? ` · ${row.orderLabel}` : ""}`
            : row.status === "refused"
              ? `They refused${row.closedReason ? `: ${row.closedReason}` : ""}`
              : `Cancelled${row.closedReason ? `: ${row.closedReason}` : ""}`;

type RawRow = Omit<QuotationRow, "statusLabel" | "expired" | "medicines" | "belowList" | "next"> & {
  lines: QuotationLine[];
  closedReason: string | null;
  answerNote: string | null;
  orderStatus: OrderStatus | null;
};

const rowSql = sql`q.id::int as id, q.code, q.customer_id::int as "customerId", c.name as customer, c.kind as "customerKind",
  q.seller_id::int as "sellerId", p.name as seller, ${liveStatus} as status, q.version::int as version, v.total::float8 as total,
  ${day("v.valid_until")} as "validUntil", v.lines, q.customer_po as "customerPo", q.order_id::int as "orderId", o.code as "orderCode",
  o.status as "orderStatus", ${iso("q.updated_at")} as "updatedAt", q.closed_reason as "closedReason",
  (select pv.answer_note from quotation_version pv where pv.quotation_id = q.id and pv.answer = 'asked' order by pv.n desc limit 1) as "answerNote"`;
const rowFrom = sql`quotation q join customer c on c.id = q.customer_id join person p on p.id = q.seller_id
  join quotation_version v on v.quotation_id = q.id and v.n = q.version left join sales_order o on o.id = q.order_id`;

function shaped(raw: RawRow, today: string): QuotationRow & { closedReason: string | null } {
  const { lines, answerNote, orderStatus, ...row } = raw;
  const expired = row.status === "sent" && row.validUntil < today;
  const paid = lines.filter((line) => !line.free);
  return {
    ...row,
    expired,
    statusLabel: expired ? "No answer · rates ran out" : STATUS_WORDS[row.status],
    medicines: paid.map((line) => `${line.name} × ${line.qty.toLocaleString("en-PH")}`).join(", "),
    belowList: belowList(lines),
    next: nextOf({ ...row, expired, answerNote, orderLabel: orderStatus ? STATUS_LABEL[orderStatus] : null }),
  };
}

const tabSql = (tab: QuotationTab, today: string) =>
  tab === "todo"
    ? todoSql(today)
    : tab === "sent"
      ? sql`(q.status = 'sent' and v.valid_until >= ${today}::date)`
      : tab === "ordered"
        ? sql`${liveStatus} = 'ordered'`
        : tab === "closed"
          ? sql`q.status in ('refused', 'cancelled')`
          : tab === "draft" || tab === "revise" || tab === "accepted"
            ? sql`${liveStatus} = ${tab}`
            : sql`true`;

export async function listQuotations(
  db: Database,
  me: Me,
  filter: { tab?: string; q?: string; customerId?: number },
): Promise<QuotationList> {
  const today = todayManila();
  // A seller's list opens on what waits on them; a reader's (Management, the CEO, the Admin) on all.
  const works = orderCan(me).place;
  const tab =
    (["all", "todo", "draft", "sent", "revise", "accepted", "ordered", "closed"] as QuotationTab[]).find((one) => one === filter.tab) ??
    (works ? "todo" : "all");
  const words = clean(filter.q);
  const scope = sql`${seesQuotation(me)}
    ${filter.customerId ? sql`and q.customer_id = ${filter.customerId}` : sql``}
    ${words ? sql`and (q.code ilike ${`%${words}%`} or c.name ilike ${`%${words}%`} or q.customer_po ilike ${`%${words}%`} or v.lines::text ilike ${`%${words}%`})` : sql``}`;
  const [found, counts] = await Promise.all([
    rows<RawRow>(db, sql`select ${rowSql} from ${rowFrom} where ${scope} and ${tabSql(tab, today)} order by q.updated_at desc, q.id desc limit 300`),
    rows<Record<QuotationTab, number>>(
      db,
      sql`select count(*) filter (where ${tabSql("todo", today)})::int as todo, count(*) filter (where ${tabSql("sent", today)})::int as sent,
          count(*) filter (where ${tabSql("ordered", today)})::int as ordered, count(*) filter (where ${tabSql("closed", today)})::int as closed,
          count(*)::int as "all"
        from ${rowFrom} where ${scope}`,
    ),
  ]);
  return {
    tab,
    tabs: TABS.map((one) => ({
      ...one,
      label: one.key === "todo" && !works ? "Waiting on the seller" : one.label,
      count: counts[0]?.[one.key] ?? 0,
    })),
    rows: found.map((raw) => {
      const { closedReason: _closed, ...row } = shaped(raw, today);
      return row;
    }),
    can: { make: works },
  };
}

const versionSql = sql`v.n::int as n, v.lines, v.total::float8 as total, ${day("v.valid_until")} as "validUntil", v.payment_term as "paymentTerm",
  v.delivery_address as "deliveryAddress", v.note, mp.name as "madeBy", ${iso("v.made_at")} as "madeAt", ${iso("v.sent_at")} as "sentAt",
  v.sent_via as "sentVia", sp.name as "sentBy", v.answer, v.answer_note as "answerNote", ${iso("v.answered_at")} as "answeredAt", ap.name as "answeredBy"`;

async function versionsOf(db: Runner, id: number): Promise<QuotationVersion[]> {
  const found = await rows<Omit<QuotationVersion, "listTotal">>(
    db,
    sql`select ${versionSql} from quotation_version v join person mp on mp.id = v.made_by
        left join person sp on sp.id = v.sent_by left join person ap on ap.id = v.answered_by
      where v.quotation_id = ${id} order by v.n desc`,
  );
  return found.map((version) => ({ ...version, listTotal: listTotalOf(version.lines) }));
}

export async function quotationDetail(db: Database, me: Me, id: number): Promise<QuotationDetail> {
  const one = await found(db, me, id, false);
  const today = todayManila();
  const [raw] = await rows<RawRow & { customerCode: string | null; customerCity: string | null; asked: string | null; theirRef: string | null; createdAt: string }>(
    db,
    sql`select ${rowSql}, c.code as "customerCode", c.city as "customerCity", q.asked, q.their_ref as "theirRef", ${iso("q.created_at")} as "createdAt"
      from ${rowFrom} where q.id = ${id}`,
  );
  if (!raw) throw new Refusal(404, "not_found", "No such quotation.");
  const [versions, files, events] = await Promise.all([
    versionsOf(db, id),
    rows<QuotationFile>(
      db,
      sql`select f.id::int as id, f.kind, f.name, f.mime, f.size::int as size, p.name as by, ${iso("f.at")} as at
        from quotation_file f join person p on p.id = f.by_person where f.quotation_id = ${id} and f.active order by f.id`,
    ),
    rows<QuotationDetail["events"][number]>(
      db,
      sql`select ${iso("e.at")} as at, p.name as by, e.message from quotation_event e left join person p on p.id = e.by_person
        where e.quotation_id = ${id} order by e.id desc`,
    ),
  ]);
  const current = versions[0];
  const ids = [...new Set((current?.lines ?? []).map((line) => line.medicineId))];
  const shelf = ids.length
    ? await rows<{ medicineId: number; free: number }>(
        db,
        sql`select m.id::int as "medicineId", greatest(0,
              coalesce((select sum(s.qty) from stock s join batch b on b.id = s.batch_id
                where b.medicine_id = m.id and s.qty > 0 and b.expires_on >= ${today}::date and ${OWN_SHELF}), 0)
              - coalesce((select sum(i.qty) from order_item i join sales_order o on o.id = i.order_id
                where i.medicine_id = m.id and ${PROMISED_ORDER}), 0))::int as free
          from medicine m where m.id in (${sql.join(ids.map((one) => sql`${one}`), sql`, `)})`,
      )
    : [];
  const needs = new Map<number, number>();
  for (const line of current?.lines ?? []) needs.set(line.medicineId, (needs.get(line.medicineId) ?? 0) + line.qty);
  const { customerCode, customerCity, asked, theirRef, createdAt, ...rest } = raw;
  const row = shaped(rest, today);
  const open = !["ordered", "cancelled"].includes(one.status);
  const link = one.orderId ? await quotationOfOrder(db, one.orderId) : null;
  const [order] = one.orderId
    ? await rows<{ id: number; code: string; status: OrderStatus }>(db, sql`select id::int as id, code, status from sales_order where id = ${one.orderId}`)
    : [];
  return {
    quotation: { ...row, customerCode, customerCity, asked, theirRef, createdAt },
    versions,
    stock: shelf.map((one) => ({ ...one, short: Math.max(0, (needs.get(one.medicineId) ?? 0) - one.free) })),
    files,
    events,
    order: order ? { ...order, statusLabel: STATUS_LABEL[order.status], same: link?.same ?? true } : null,
    can: {
      edit: one.mine && one.status === "draft",
      send: one.mine && (one.status === "draft" || one.status === "sent"),
      answer: one.mine && one.status === "sent",
      revise: one.mine && ["sent", "revise", "accepted", "refused"].includes(one.status),
      cancel: one.mine && open,
      order: one.mine && one.status === "accepted",
      files: one.mine && one.status !== "cancelled",
    },
  };
}

// ---------------------------------------------------------------- writing

type Terms = Pick<QuotationInput, "validUntil" | "paymentTerm" | "deliveryAddress" | "note">;

async function writeVersion(tx: Runner, me: Me, quotationId: number, n: number, lines: QuotationLine[], input: Terms, fresh: boolean): Promise<void> {
  const values = {
    lines: JSON.stringify(lines),
    total: totalOf(lines),
    term: clean(input.paymentTerm),
    address: clean(input.deliveryAddress),
    note: clean(input.note),
  };
  if (fresh)
    await tx.execute(
      sql`insert into quotation_version (quotation_id, n, lines, total, valid_until, payment_term, delivery_address, note, made_by)
        values (${quotationId}, ${n}, ${values.lines}::jsonb, ${values.total}, ${input.validUntil}::date, ${values.term}, ${values.address}, ${values.note}, ${me.id})`,
    );
  else
    await tx.execute(
      sql`update quotation_version set lines = ${values.lines}::jsonb, total = ${values.total}, valid_until = ${input.validUntil}::date,
          payment_term = ${values.term}, delivery_address = ${values.address}, note = ${values.note}
        where quotation_id = ${quotationId} and n = ${n} and sent_at is null`,
    );
}

export async function makeQuotation(db: Database, me: Me, input: QuotationInput): Promise<number> {
  if (!orderCan(me).place) throw new Refusal(403, "not_allowed", "Quotations are written by the sellers.");
  const { customer } = await customerDetail(db, me, input.customerId);
  if (customer.kind === "patient")
    throw new Refusal(
      400,
      "invalid",
      "A patient's quotation is written on their enquiry (Leads & enquiries). This one is for a hospital, a drugstore, a distributor, a doctor or a government office.",
      "customerId",
    );
  const today = todayManila();
  const validUntil = checkedDay(input.validUntil, today);
  const lines = await linesOf(db, input.items, customer.kind, today);
  return db.transaction(async (tx) => {
    const [made] = await rows<{ id: number }>(
      tx,
      sql`insert into quotation (customer_id, seller_id, raised_by, asked, their_ref)
        values (${customer.id}, ${me.id}, ${me.id}, ${clean(input.asked)}, ${clean(input.theirRef)}) returning id::int as id`,
    );
    const id = made?.id as number;
    await tx.execute(
      sql`with next as (update counter set value = value + 1 where name = 'quotation' returning value)
        update quotation set code = 'QT-' || lpad(next.value::text, 6, '0') from next where quotation.id = ${id}`,
    );
    await writeVersion(tx, me, id, 1, lines, { ...input, validUntil }, true);
    await logEvent(tx, id, me, `${me.name} started this quotation for ${customer.name}: ${peso(totalOf(lines))}, rates held until ${dayWords(validUntil)}.`);
    return id;
  });
}

/** The draft changed before it is sent: the same version, written again. */
export async function saveQuotation(db: Database, me: Me, id: number, input: Omit<QuotationInput, "customerId">): Promise<void> {
  const one = await found(db, me, id, true);
  if (one.status !== "draft")
    throw new Refusal(409, "conflict", `${one.code} has gone to the customer: what they saw is kept. Make a new version to change the rates.`);
  const today = todayManila();
  const validUntil = checkedDay(input.validUntil, today);
  const lines = await linesOf(db, input.items, one.customerKind, today);
  await db.transaction(async (tx) => {
    await writeVersion(tx, me, id, one.version, lines, { ...input, validUntil }, false);
    await tx.execute(
      sql`update quotation set asked = ${clean(input.asked)}, their_ref = ${clean(input.theirRef)}, updated_at = now() where id = ${id}`,
    );
    // What it says now, so the line it started with is not the last word on its amount.
    await logEvent(tx, id, me, `${me.name} changed version ${one.version} before sending it: ${peso(totalOf(lines))}, rates held until ${dayWords(validUntil)}.`);
  });
}

export async function sendQuotation(db: Database, me: Me, id: number, via: QuotationVia): Promise<void> {
  const one = await found(db, me, id, true);
  if (one.status !== "draft" && one.status !== "sent")
    throw new Refusal(409, "conflict", `${one.code} can't be sent now: it is ${STATUS_WORDS[one.status].toLowerCase()}.`);
  if (one.validUntil < todayManila())
    throw new Refusal(
      400,
      "invalid",
      one.status === "draft"
        ? "The last day the rates hold has passed: change it first."
        : `The rates ran out on ${dayWords(one.validUntil)}: make a new version with a new day.`,
      "validUntil",
    );
  await db.transaction(async (tx) => {
    if (one.status === "draft") {
      await tx.execute(
        sql`update quotation_version set sent_at = now(), sent_via = ${via}, sent_by = ${me.id} where quotation_id = ${id} and n = ${one.version}`,
      );
      await tx.execute(sql`update quotation set status = 'sent', updated_at = now() where id = ${id}`);
      await logEvent(tx, id, me, `Version ${one.version} sent to ${one.customer} ${VIA_WORDS[via]}, by ${me.name}. Its rates hold until ${dayWords(one.validUntil)}.`);
    } else {
      await tx.execute(sql`update quotation set updated_at = now() where id = ${id}`);
      await logEvent(tx, id, me, `Version ${one.version} sent again ${VIA_WORDS[via]}, by ${me.name}.`);
    }
  });
}

/** What the customer said to the version they have: yes, another rate, or no. */
export async function answerQuotation(
  db: Database,
  me: Me,
  id: number,
  input: { answer: QuotationAnswer; note?: string | null; customerPo?: string | null },
): Promise<void> {
  const one = await found(db, me, id, true);
  if (one.status !== "sent")
    throw new Refusal(
      409,
      "conflict",
      one.status === "draft" ? `Send ${one.code} to the customer first.` : `${one.code} already has the customer's answer.`,
    );
  const note = clean(input.note);
  // In a sentence of ours, their words carry no full stop of their own.
  const said = note?.replace(/[.\s]+$/, "") ?? "";
  const po = clean(input.customerPo);
  if (input.answer === "accepted" && one.validUntil < todayManila())
    throw new Refusal(
      409,
      "conflict",
      `The rates ran out on ${dayWords(one.validUntil)}. Make a new version with a new day (the rates stay unless you change them), send it, then record their yes.`,
    );
  if (input.answer === "asked" && !note) throw new Refusal(400, "invalid", "Write what rate they asked for.", "note");
  if (input.answer === "refused" && !note) throw new Refusal(400, "invalid", "Write why they refused, in a few words.", "note");
  await db.transaction(async (tx) => {
    await tx.execute(
      sql`update quotation_version set answer = ${input.answer}, answer_note = ${note}, answered_at = now(), answered_by = ${me.id}
        where quotation_id = ${id} and n = ${one.version}`,
    );
    await tx.execute(
      sql`update quotation set status = ${input.answer === "accepted" ? "accepted" : input.answer === "asked" ? "revise" : "refused"},
          customer_po = ${input.answer === "accepted" ? sql`coalesce(${po}, customer_po)` : sql`customer_po`},
          closed_reason = ${input.answer === "refused" ? note : null}, updated_at = now()
        where id = ${id}`,
    );
    await logEvent(
      tx,
      id,
      me,
      input.answer === "accepted"
        ? `${one.customer} accepted version ${one.version}${po ? `; their PO ${po}` : ""}${note ? ` (${note})` : ""}. Written by ${me.name}.`
        : input.answer === "asked"
          ? `${one.customer} asked for another rate on version ${one.version}: ${said}. Written by ${me.name}.`
          : `${one.customer} refused version ${one.version}: ${said}. Written by ${me.name}.`,
    );
  });
}

/** Another rate, another day or other pieces after the customer saw it: a new version, not sent
 *  yet. The versions before it stay as they were. */
export async function reviseQuotation(db: Database, me: Me, id: number, input: Omit<QuotationInput, "customerId">): Promise<number> {
  const one = await found(db, me, id, true);
  if (!["sent", "revise", "accepted", "refused"].includes(one.status))
    throw new Refusal(
      409,
      "conflict",
      one.status === "draft"
        ? `Version ${one.version} hasn't gone to the customer yet: change it as it is.`
        : `${one.code} is ${STATUS_WORDS[one.status].toLowerCase()}: start a new quotation.`,
    );
  const today = todayManila();
  const validUntil = checkedDay(input.validUntil, today);
  const lines = await linesOf(db, input.items, one.customerKind, today);
  const n = one.version + 1;
  await db.transaction(async (tx) => {
    const [moved] = await rows<{ id: number }>(
      tx,
      sql`update quotation q set status = 'draft', version = ${n}, closed_reason = null, updated_at = now(),
          asked = coalesce(${clean(input.asked)}, q.asked), their_ref = coalesce(${clean(input.theirRef)}, q.their_ref)
        where q.id = ${id} and q.version = ${one.version} and ${liveStatus} in ('sent', 'revise', 'accepted', 'refused') returning q.id::int as id`,
    );
    if (!moved) throw new Refusal(409, "conflict", `${one.code} was changed while you worked: open it again.`);
    await writeVersion(tx, me, id, n, lines, { ...input, validUntil }, true);
    await logEvent(tx, id, me, `${me.name} made version ${n}: ${peso(totalOf(lines))}, rates held until ${dayWords(validUntil)}. Version ${one.version} is kept as it was.`);
  });
  return n;
}

/** Their purchase order's number, typed or corrected after they agreed. */
export async function setQuotationPo(db: Database, me: Me, id: number, customerPo: string | null): Promise<void> {
  const one = await found(db, me, id, true);
  if (one.status !== "accepted")
    throw new Refusal(409, "conflict", one.status === "ordered" ? `${one.code} is a sales order now: its PO number is on the order.` : "Their PO number is typed once they accept.");
  const po = clean(customerPo);
  await db.transaction(async (tx) => {
    await tx.execute(sql`update quotation set customer_po = ${po}, updated_at = now() where id = ${id}`);
    await logEvent(tx, id, me, po ? `Their PO number: ${po}. Typed by ${me.name}.` : `Their PO number taken off by ${me.name}.`);
  });
}

export async function cancelQuotation(db: Database, me: Me, id: number, reason: string): Promise<void> {
  const one = await found(db, me, id, true);
  if (one.status === "ordered") throw new Refusal(409, "conflict", `${one.code} is a sales order now: cancel the order on its own page.`);
  if (one.status === "cancelled") throw new Refusal(409, "conflict", `${one.code} is cancelled already.`);
  const why = clean(reason);
  if (!why) throw new Refusal(400, "invalid", "Say why it is cancelled.", "reason");
  await db.transaction(async (tx) => {
    await tx.execute(sql`update quotation set status = 'cancelled', closed_reason = ${why}, updated_at = now() where id = ${id}`);
    await logEvent(tx, id, me, `Cancelled by ${me.name}: ${why.replace(/[.\s]+$/, "")}. Every version is kept.`);
  });
}

// ---------------------------------------------------------------- the customer's papers

const FILE_WORDS: Record<QuotationFile["kind"], string> = { request: "What they asked for", po: "Their purchase order" };

export async function addQuotationFile(
  db: Database,
  me: Me,
  id: number,
  file: { kind: string; name: string; mime: string; bytes: Uint8Array },
): Promise<number> {
  const one = await found(db, me, id, true);
  if (one.status === "cancelled") throw new Refusal(409, "conflict", `${one.code} is cancelled: nothing more goes on it.`);
  if (file.kind !== "request" && file.kind !== "po") throw new Refusal(400, "invalid", "Say what the paper is.", "kind");
  const kind: QuotationFile["kind"] = file.kind;
  if (kind === "po" && !["accepted", "ordered"].includes(one.status))
    throw new Refusal(409, "conflict", "Their purchase order goes on once they accept: record their answer first.", "kind");
  if (!FILE_TYPES.includes(file.mime)) throw new Refusal(400, "invalid", "Attach a photo or a PDF.", "file");
  if (file.bytes.byteLength === 0) throw new Refusal(400, "invalid", "That file is empty.", "file");
  if (file.bytes.byteLength > PAPER_MAX_BYTES) throw new Refusal(400, "invalid", "That file is over 10 MB. Take the photo again.", "file");
  const kept = await keepFile("quotations", { name: file.name.trim().slice(0, 120) || "paper", mime: file.mime, bytes: file.bytes });
  return db.transaction(async (tx) => {
    const [made] = await rows<{ id: number }>(
      tx,
      sql`insert into quotation_file (quotation_id, kind, name, mime, size, data, store_key, by_person)
        values (${id}, ${kind}, ${kept.name}, ${kept.mime}, ${kept.size}, ${kept.data}, ${kept.key}, ${me.id}) returning id::int as id`,
    );
    await logEvent(tx, id, me, `${FILE_WORDS[kind]} attached (${kept.name}) by ${me.name}.`);
    // Already a sales order: the paper goes onto the order as well, as the same file.
    if (one.status === "ordered" && made) await copyFileToOrder(tx, made.id);
    await tx.execute(sql`update quotation set updated_at = now() where id = ${id}`);
    return made?.id as number;
  });
}

export async function readQuotationFile(db: Database, me: Me, fileId: number): Promise<{ name: string; mime: string; bytes: Uint8Array }> {
  const [file] = await rows<{ name: string; mime: string; data: Uint8Array | null; key: string | null }>(
    db,
    sql`select f.name, f.mime, f.data, f.store_key as key from quotation_file f join quotation q on q.id = f.quotation_id
      where f.id = ${fileId} and ${seesQuotation(me)}`,
  );
  if (!file) throw new Refusal(404, "not_found", "No such paper.");
  return { name: file.name, mime: file.mime, bytes: await bytesOf(file) };
}

/** A paper attached by mistake is taken off; it is kept, marked not in use. */
export async function removeQuotationFile(db: Database, me: Me, fileId: number): Promise<void> {
  const [file] = await rows<{ id: number; quotationId: number; kind: QuotationFile["kind"]; name: string }>(
    db,
    sql`select f.id::int as id, f.quotation_id::int as "quotationId", f.kind, f.name from quotation_file f where f.id = ${fileId} and f.active`,
  );
  if (!file) throw new Refusal(404, "not_found", "No such paper.");
  const one = await found(db, me, file.quotationId, true);
  if (one.status === "ordered")
    throw new Refusal(409, "conflict", `${one.code} is a sales order now: its papers are on the order.`);
  await db.transaction(async (tx) => {
    await tx.execute(sql`update quotation_file set active = false where id = ${fileId}`);
    await logEvent(tx, file.quotationId, me, `${FILE_WORDS[file.kind]} (${file.name}) taken off by ${me.name}.`);
  });
}

// ---------------------------------------------------------------- printed

/** A version as it is printed for the customer; the newest unless another is asked for. */
export async function quotationDoc(db: Database, me: Me, id: number, n?: number): Promise<QuotationDoc> {
  const one = await found(db, me, id, false);
  const [head] = await rows<{
    code: string;
    theirRef: string | null;
    customer: string;
    address: string | null;
    city: string | null;
    tin: string | null;
    seller: string;
    channel: string | null;
    status: QuotationStatus;
    version: number;
  }>(
    db,
    sql`select q.code, q.their_ref as "theirRef", c.name as customer, c.address, c.city, c.tin, p.name as seller, ch.code as channel,
        ${liveStatus} as status, q.version::int as version
      from quotation q join customer c on c.id = q.customer_id join person p on p.id = q.seller_id
        left join channel ch on ch.id = p.channel_id where q.id = ${id}`,
  );
  const versions = await versionsOf(db, id);
  const version = versions.find((each) => each.n === (n ?? one.version));
  if (!head || !version) throw new Refusal(404, "not_found", "No such version.");
  const medicines = await rows<{ id: number; strength: string | null; form: string | null }>(
    db,
    sql`select id::int as id, strength, form from medicine
      where id in (${sql.join([...new Set(version.lines.map((line) => line.medicineId)), 0].map((each) => sql`${each}`), sql`, `)})`,
  );
  const split = vatSplit(version.lines.map((line) => ({ amount: line.qty * line.unitPrice, vat: line.vat })));
  const today = todayManila();
  const newest = version.n === head.version;
  const ribbon = !newest
    ? "Replaced"
    : head.status === "draft"
      ? "Draft"
      : head.status === "cancelled"
        ? "Void"
        : head.status === "refused"
          ? "Declined"
          : head.status === "accepted" || head.status === "ordered"
            ? "Accepted"
            : version.validUntil < today
              ? "Expired"
              : "Sent";
  return {
    quotation: {
      id,
      code: head.code,
      version: version.n,
      ribbon,
      date: (version.sentAt ?? version.madeAt).slice(0, 10),
      validUntil: version.validUntil,
      customer: head.customer,
      billTo: [
        ...([version.deliveryAddress ?? [head.address, head.city].filter(Boolean).join(", ")].filter(Boolean) as string[]),
        ...(head.tin ? [`TIN ${head.tin}`] : []),
      ],
      terms: version.paymentTerm,
      theirRef: head.theirRef,
      // The seller by name on the customer's paper, never the Zoho-era "RX | Marwin Dy" (20 Dec, the
      // practical walk).
      salesperson: head.seller,
      notes: version.note ? [version.note] : [],
      total: version.total,
      listTotal: version.listTotal,
    },
    company: await companyInfo(db),
    items: version.lines.map((line, index) => {
      const medicine = medicines.find((each) => each.id === line.medicineId);
      return {
        id: index + 1,
        // The customer reads which pieces cost nothing, and by which offer.
        item: line.free ? `${line.name} (Free${line.reason ? `: ${line.reason}` : ""})` : line.name,
        strength: medicine?.strength ?? null,
        form: medicine?.form ?? null,
        discount: null,
        qty: line.qty,
        unitPrice: line.unitPrice,
        amount: line.qty * line.unitPrice,
        vat: line.vat,
        free: line.free,
      };
    }),
    tax: { vat: split.vat, vatLines: split.vatable + split.vat > 0, exempt: split.exempt > 0, zeroRated: split.zeroRated > 0 },
  };
}
