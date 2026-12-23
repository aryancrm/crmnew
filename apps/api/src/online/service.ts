// The Online desk: each enquiry is a case. The agent saves the patient and how they pay, the
// quotation, the papers the road asks for (and, on a guarantee letter, the application and the
// letter), then places the order: it joins the same order line as a MedRep's, the agent as the
// Online channel's MedRep. Where a case stands is read from all of that every time, in the old
// CRM's road steps, so it can never disagree with its papers or its order.

import { hasFeature } from "../companies/context";
import { bytesOf, keepFile } from "../files/store";
import { type SQL, sql } from "drizzle-orm";
import { refillOf, setRefill } from "../customers/reorders";
import { areaFor, areaOfCity, phoneKey } from "../customers/service";
import { type Database, rows } from "../db/index";
import { letGoSql } from "../finance/dues";
import { invoiceState } from "../finance/rules";
import { orderMoney } from "../finance/service";
import { allow, may, onlineDesk, Refusal } from "../http";
import { addDays, todayManila } from "../inventory/rules";
import { clean, day, iso, type Runner } from "../inventory/service";
import { logEvent, peso } from "../orders/events";
import { STATUS_LABEL } from "../orders/rules";
import { caseOrderChecks, placeOrder } from "../orders/service";
import { barangayByCode } from "../places/barangays";
import { followMap } from "../places/follow";
import { describePlace, pickedPlace } from "../places/psgc";
import { formatPhone } from "../phone";
import { pointsByPhone, spendOnOrder } from "../points/service";
import { useWebsiteReservation } from "../points/website";
import { pointsProgram } from "../settings/service";
import type {
  BuyerBusiness,
  CanvassQuote,
  CaseOrderTrail,
  DeskStep,
  GlInput,
  InvoiceState,
  LeadCard,
  LeadCase,
  LeadDesk,
  LeadInput,
  LeadPaper,
  LeadPaperKind,
  LeadQueue,
  LeadRoad,
  Me,
  Role,
  OrderStatus,
  PaymentTerms,
  QuoteInput,
  QuoteLine,
  Vat,
} from "../types";
import { caseHistory } from "./case-history";
import { deskAgentSql, deskEnquirySql, deskPersonSql, waitsForAnswerSql } from "./desk";
import {
  type CaseFacts,
  deskStepOf,
  isPapRep,
  PAP_CHANNEL,
  LEAD_DESK_ROLES,
  LEAD_READ_ROLES,
  LEAD_WORK_ROLES,
  nextOf,
  PAPER_KINDS,
  PAPER_LABEL,
  discountRoad,
  papersFor,
  queuesOf,
  quotesNeeded,
  quoteTotals,
  roadStepOf,
  SOURCE_LABEL,
  stepsOf,
} from "./rules";
import { webOrderOfCase, websiteTerms } from "./websites";

const SHOWN = 300;
const FILE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "application/pdf",
];
export const LEAD_FILE_MAX_BYTES = 10 * 1024 * 1024;

type LeadRow = {
  id: number;
  code: string;
  source: LeadCase["lead"]["source"];
  name: string;
  relation: string | null;
  patientName: string | null;
  phone: string | null;
  email: string | null;
  city: string | null;
  townCode: string | null;
  barangayCode: string | null;
  address: string | null;
  customerId: number | null;
  assignedTo: number | null;
  assignedName: string | null;
  road: LeadRoad;
  agency: LeadCase["lead"]["agency"];
  request: string | null;
  /** A business buying through the desk (its kind); null: a patient. */
  buyerKind: BuyerBusiness | null;
  /** The business on file the case is for, once picked, and its payment terms. */
  buyerName: string | null;
  buyerTerms: string | null;
  quoteBuyer: string | null;
  quoteLines: QuoteLine[];
  quoteRoad: string | null;
  quoteAgency: string | null;
  quoteSavedAt: string | null;
  quoteSentVia: string | null;
  quoteSentAt: string | null;
  glAppliedOn: string | null;
  glLetterNo: string | null;
  cashAdded: number | null;
  fulfilment: "pickup" | "deliver" | null;
  glAmount: number | null;
  glLetterOn: string | null;
  glVerifiedAt: string | null;
  glExpiresOn: string | null;
  claimSentOn: string | null;
  claimRef: string | null;
  canvass: { vendor: string; amount: number }[];
  desk: "online" | "pap";
  originPersonId: number | null;
  originName: string | null;
  originChannel: string | null;
  originDesk: boolean;
  fromDesk: boolean;
  doctorId: number | null;
  doctorName: string | null;
  state: "open" | "lost";
  lostReason: string | null;
  orderId: number | null;
  firstContactAt: string;
  firstDay: string;
  unopened: boolean;
  createdBy: string;
  orderCode: string | null;
  orderStatus: OrderStatus | null;
  orderTotal: number | null;
  orderTerms: PaymentTerms | null;
  orderProof: boolean;
  flagReason: string | null;
  courier: string | null;
  tracking: string | null;
  rider: string | null;
  method: string | null;
  invoiceCode: string | null;
  invoiceStatus: "open" | "paid" | "cancelled" | null;
  invoiceTerms: "advance" | "cod" | "days" | null;
  invoiceDue: string | null;
  invoicePaid: number | null;
  invoiceTotal: number | null;
  /** A guarantee letter's rest the company let go on the order's invoice (centavos). */
  invoiceLetGo: number | null;
  kinds: LeadPaperKind[];
  chatChannel: "messenger" | "email" | null;
  chatAccount: string | null;
  awaitingReply: boolean;
  unread: boolean;
  lastMessage: string | null;
  lastMessageAt: string | null;
  lastInboundAt: string | null;
  caseType: "enquiry" | "website_order";
  siteName: string | null;
  phoneKey: string | null;
  pointsToUse: number;
};

const leadColumns = sql`l.id::int as id, l.code, l.source, l.name, l.relation, l.patient_name as "patientName", l.phone, l.email, l.city,
  l.town_code as "townCode", l.barangay_code as "barangayCode", l.address, l.customer_id::int as "customerId", l.assigned_to::int as "assignedTo", who.name as "assignedName", l.road, l.agency, l.request,
  l.buyer_kind as "buyerKind", l.quote_buyer as "quoteBuyer",
  (select bc.name from customer bc where bc.id = l.customer_id and bc.kind <> 'patient') as "buyerName",
  (select case bc.payment_terms when 'days' then coalesce(bc.payment_days, 30) || ' days' when 'cod' then 'on delivery' else 'in advance' end
     from customer bc where bc.id = l.customer_id and bc.kind <> 'patient') as "buyerTerms",
  l.quote_lines as "quoteLines", l.quote_road as "quoteRoad", l.quote_agency as "quoteAgency", ${iso("l.quote_saved_at")} as "quoteSavedAt",
  l.quote_sent_via as "quoteSentVia", ${iso("l.quote_sent_at")} as "quoteSentAt", ${day("l.gl_applied_on")} as "glAppliedOn",
  l.cash_added::bigint::float8 as "cashAdded", l.fulfilment,
  l.gl_letter_no as "glLetterNo", l.gl_amount::bigint::float8 as "glAmount", ${day("l.gl_letter_on")} as "glLetterOn", ${iso("l.gl_verified_at")} as "glVerifiedAt",
  ${day("l.gl_expires_on")} as "glExpiresOn", ${day("l.claim_sent_on")} as "claimSentOn", l.claim_ref as "claimRef", l.canvass, l.desk,
  -- Who the case came to PAP from, and the channel their sale counts in (their main seat's, on the target sheet).
  l.origin_person_id::int as "originPersonId", (select op.name from person op where op.id = l.origin_person_id) as "originName",
  (select seat_division(oh.seat_id) from seat_holder oh join seat os on os.id = oh.seat_id and os.active
    where oh.person_id = l.origin_person_id and oh.starts_on <= (now() at time zone 'Asia/Manila')::date
      and (oh.ends_on is null or oh.ends_on >= (now() at time zone 'Asia/Manila')::date)
    order by (oh.kind = 'holder') desc, os.lead desc, oh.starts_on, oh.id limit 1) as "originChannel",
  -- Whether they are on the Online desk (else a MedRep): the case names them so (29 Nov, R6).
  (l.origin_person_id is not null and ${deskPersonSql(sql`l.origin_person_id`)}) as "originDesk",
  (l.desk = 'pap' and l.from_desk) as "fromDesk",
  -- The doctor who sent the patient (a guarantee letter handed to PAP): their order names them.
  (select d.id from customer d where d.id = l.doctor_id and d.kind = 'doctor' and d.active)::int as "doctorId",
  (select d.name from customer d where d.id = l.doctor_id) as "doctorName",
  l.state, l.lost_reason as "lostReason", l.order_id::int as "orderId", ${iso("l.first_contact_at")} as "firstContactAt",
  to_char(l.first_contact_at at time zone 'Asia/Manila', 'YYYY-MM-DD') as "firstDay", (l.opened_at is null) as unopened,
  coalesce(maker.name, case l.chat_channel when 'messenger' then 'Messenger' when 'email' then 'Email' else 'System' end) as "createdBy",
  l.chat_channel as "chatChannel", ca.name as "chatAccount", (l.awaiting_reply and l.state = 'open') as "awaitingReply",
  (l.awaiting_reply and l.state = 'open' and (l.seen_at is null or l.last_inbound_at > l.seen_at)) as unread, l.last_message as "lastMessage",
  ${iso("l.last_message_at")} as "lastMessageAt", ${iso("l.last_inbound_at")} as "lastInboundAt",
  l.case_type as "caseType", site.name as "siteName", l.phone_key as "phoneKey", l.points_to_use::bigint::float8 as "pointsToUse",
  o.code as "orderCode", o.status as "orderStatus", o.total::bigint::float8 as "orderTotal", o.payment_terms as "orderTerms",
  exists (select 1 from order_file pf where pf.order_id = o.id and pf.kind = 'payment_proof' and pf.active) as "orderProof", o.flag_reason as "flagReason", o.courier, o.tracking, o.rider,
  o.delivery_method as method, i.code as "invoiceCode", i.status as "invoiceStatus", i.terms as "invoiceTerms", ${day("i.due_on")} as "invoiceDue",
  i.paid::bigint::float8 as "invoicePaid", i.total::bigint::float8 as "invoiceTotal", ${letGoSql}::int as "invoiceLetGo",
  (select coalesce(array_agg(distinct f.kind), '{}'::text[]) from lead_file f where f.lead_id = l.id and f.active) as kinds`;
const leadFrom = sql`from lead l left join person maker on maker.id = l.created_by left join person who on who.id = l.assigned_to
  left join channel_account ca on ca.id = l.chat_account_id left join channel_account site on site.id = l.site_account_id
  left join sales_order o on o.id = l.order_id left join invoice i on i.order_id = o.id`;

/** Where a case came in: the website's name, or for a chat the channel and the page or mailbox it
 *  wrote to ("Messenger · Capsandpills"; Aryan, 6 Dec: "it should say which page it came from"). */
const sourceLabelOf = (row: Pick<LeadRow, "siteName" | "source" | "chatAccount">): string =>
  row.siteName ?? (row.chatAccount ? `${SOURCE_LABEL[row.source]} · ${row.chatAccount}` : SOURCE_LABEL[row.source]);

/** A case's quotation is for its road (and agency) as it is now. */
const quotedFor = (row: LeadRow) =>
  row.quoteLines.length > 0 &&
  row.quoteRoad === row.road &&
  (row.quoteBuyer ?? "patient") === (row.buyerKind ?? "patient") &&
  (row.road !== "gl" || row.quoteAgency === row.agency);

/** The kinds of business that may buy through the desk, and the price list each buys from (the
 *  order form's own: a government buyer at the Hospital price, as there is no Bidding list price). */
export const BUYER_BUSINESSES: { key: BuyerBusiness; label: string; price: string }[] = [
  { key: "drugstore", label: "Drugstore / pharmacy", price: "drugstore" },
  { key: "hospital", label: "Hospital", price: "hospital" },
  { key: "doctor", label: "Doctor / clinic", price: "doctor" },
  { key: "distributor", label: "Distributor", price: "distributor" },
  { key: "government", label: "Government", price: "hospital" },
];
/** The price list a case's buyer buys from: the patient price, or the business kind's own. */
const priceListOf = (buyer: BuyerBusiness | null) =>
  buyer ? (BUYER_BUSINESSES.find((one) => one.key === buyer)?.price ?? "patient") : "patient";
const buyerWord = (buyer: BuyerBusiness | null) =>
  buyer ? (BUYER_BUSINESSES.find((one) => one.key === buyer)?.label.toLowerCase() ?? buyer) : "patient";

/** Why a verified letter can't carry the order: it expired, or it grants less than the
 *  quotation comes to. */
function glProblemOf(row: LeadRow): string | null {
  if (row.road !== "gl" || !row.glVerifiedAt) return null;
  if (row.glExpiresOn && row.glExpiresOn < todayManila())
    return `The letter expired on ${row.glExpiresOn}: get a new letter and record it`;
  const total = quoteTotals(row.quoteLines, row.road).total;
  if (row.glAmount !== null && quotedFor(row) && total > row.glAmount)
    return `The quotation (${peso(total)}) is more than the letter (${peso(row.glAmount)}): lower the quotation`;
  return null;
}

function factsOf(row: LeadRow): CaseFacts {
  return {
    road: row.road,
    agency: row.agency,
    lost: row.state === "lost",
    quoted: quotedFor(row),
    // A prescription is asked for whenever a patient buys (Aryan, 17 Nov), over the counter or not:
    // Management approves the order only with it. A business buying (a drugstore through the
    // desk) is not a patient's purchase: the order line checks its licence instead.
    // An order placed on a website is the exception (Aryan, 13 Dec: "see what the website already
    // took; don't check it again"): the website sells a prescription medicine only with its
    // prescription, so an order of over-the-counter medicines alone asks for none here either.
    rxNeeded:
      !row.buyerKind &&
      !(
        row.caseType === "website_order" &&
        row.quoteLines.length > 0 &&
        row.quoteLines.every((line) => !line.rx)
      ),
    website: row.caseType === "website_order" && row.road === "regular",
    files: new Set(row.kinds),
    glApplied: Boolean(row.glAppliedOn),
    glLetter: Boolean(row.glLetterNo) || row.kinds.includes("gl_letter"),
    glVerified: Boolean(row.glVerifiedAt),
    glProblem: glProblemOf(row),
    claimSent: Boolean(row.claimSentOn),
    order: row.orderStatus
      ? {
          status: row.orderStatus,
          flagReason: row.flagReason,
          courier: row.courier,
          tracking: row.tracking,
          rider: row.rider,
          method: row.method,
          paid: row.invoiceStatus === "paid",
          letGo: row.invoiceLetGo ?? 0,
          advance: row.orderTerms === "advance",
          proof: row.orderProof,
        }
      : null,
  };
}

const interestOf = (row: LeadRow) =>
  row.quoteLines.length
    ? row.quoteLines
        .map((line) => `${line.medicine} × ${line.qty.toLocaleString("en-PH")}`)
        .join(", ")
    : row.request;

function cardOf(row: LeadRow): LeadCard {
  const facts = factsOf(row);
  const step = roadStepOf(facts);
  const { steps, index, words } = stepsOf(row.road, step, facts.order?.letGo ?? 0);
  const needed = papersFor(row.road, facts.rxNeeded, facts.website);
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    patient: row.patientName && row.patientName !== row.name ? row.patientName : null,
    phone: row.phone,
    source: row.source,
    sourceLabel: sourceLabelOf(row),
    caseType: row.caseType,
    road: row.road,
    buyer: row.buyerKind,
    agency: row.agency,
    city: row.city,
    interest: interestOf(row),
    owner: row.assignedName,
    desk: row.desk,
    // Named by what they are, as the case names them (29 Nov, R6): "MedRep Marwin Dy · RX Business".
    cameFrom: row.originName ? [`${row.originDesk ? "Online desk agent" : "MedRep"} ${row.originName}`, row.originChannel].filter(Boolean).join(" · ") : null,
    doctor: row.doctorName,
    step: words,
    stepIndex: index,
    steps,
    deskStep: deskStepOf(step),
    next: nextOf(facts, step),
    lost: step === "lost",
    lostReason: row.lostReason,
    finished: step === "done",
    unopened: row.unopened,
    firstContactAt: row.firstContactAt,
    firstDay: row.firstDay,
    papers: {
      needed: needed.length,
      onFile: needed.filter((kind) => facts.files.has(kind)).length,
    },
    rxOnFile: facts.rxNeeded && facts.files.has("rx"),
    order:
      row.orderId && row.orderCode && row.orderStatus
        ? { id: row.orderId, code: row.orderCode, statusLabel: STATUS_LABEL[row.orderStatus] }
        : null,
    chat: row.chatChannel,
    awaitingReply: row.awaitingReply,
    unread: row.unread,
    lastMessage: row.lastMessage,
    lastMessageAt: row.lastMessageAt,
  };
}

/** Who may own an Online desk enquiry: the desk's people (Aryan, 29 Nov: the Admin is not offered
 *  as an owner). A case the Admin already owns keeps it (`keep`: its owner, listed too). */
const agentsOf = (db: Runner, keep: number | null = null) =>
  rows<{ id: number; name: string }>(
    db,
    sql`select id::int as id, name from person where active and (role = 'online' or (role = 'medrep' and channel_id = (select id from channel where code = 'ONLINE'))
        ${keep ? sql`or id = ${keep}` : sql``}) order by role = 'admin', name`,
  );

// ---------------------------------------------------------------- the desk

const QUEUES: LeadQueue[] = ["all", "active", "attention", "deliver", "payment", "done", "lost"];
const DESK_STEPS: DeskStep[] = [
  "new",
  "rx",
  "quote",
  "papers",
  "ready",
  "ordered",
  "unpaid",
  "done",
  "lost",
];

/** The queues a card is in: by its step, and Attention when it waits on the agent's word (an
 *  unanswered message, an order held or sent back). On the Online desk's list an enquiry it handed
 *  to PAP waits on PAP's word, not the desk's. */
function queuesOfCard(card: LeadCard, view: "online" | "pap"): LeadQueue[] {
  const by = queuesOf(stepValue(card));
  const attention =
    by.includes("active") &&
    !(view === "online" && card.desk === "pap") &&
    (card.awaitingReply ||
      card.next.startsWith("Order on hold") ||
      card.next.startsWith("Order sent back"));
  return attention ? [...by, "attention"] : by;
}

const roadOf = (card: LeadCard) =>
  card.road === "senior" || card.road === "pwd" ? "senior_pwd" : card.road;
const MONTH_NAME = (key: string) =>
  new Date(`${key}-01T00:00:00Z`).toLocaleDateString("en-PH", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

export async function leadDesk(
  db: Database,
  me: Me,
  filter: {
    queue?: string;
    step?: string;
    q?: string;
    source?: string;
    road?: string;
    who?: string;
    type?: string;
    month?: string;
    shown?: number;
    /** online (the default): the Online desk's cases; pap: the patient-assistance cases. */
    desk?: string;
    /** What a B2C CHC's Home counted, when one of its figures opened the desk (Codex's review,
     *  28 Nov): waiting (for a reply, theirs or nobody's), prospects (of those, not yet a
     *  customer), quoted (theirs, quoted and not ordered). */
    only?: string;
  },
): Promise<LeadDesk> {
  const desk = filter.desk === "pap" ? "pap" : "online";
  // A PAP MedRep reads only their own PAP cases; the CEO and the admin read them all. Management
  // reads a case from its order, never the desks themselves.
  // Anyone who sells reads the cases they handed to PAP (22 Nov), and only those.
  const handedOnly = desk === "pap" && !isPapRep(me) && !["admin", "ceo"].includes(me.role);
  if (desk === "pap") {
    if (handedOnly && !HAND_OVER_ROLES.includes(me.role))
      throw new Refusal(403, "forbidden", "Your role can't see the PAP cases.");
  } else allow(me, LEAD_DESK_ROLES, "see the Online desk");
  const queue: LeadQueue = QUEUES.includes(filter.queue as LeadQueue)
    ? (filter.queue as LeadQueue)
    : "active";
  const step: DeskStep | null = DESK_STEPS.includes(filter.step as DeskStep)
    ? (filter.step as DeskStep)
    : null;
  const road = ["regular", "senior", "pwd", "senior_pwd", "gl"].includes(filter.road ?? "")
    ? (filter.road as string)
    : null;
  const type = filter.type === "enquiry" || filter.type === "website_order" ? filter.type : null;
  const month = /^\d{4}-\d{2}$/.test(filter.month ?? "") ? (filter.month as string) : null;
  // The Online desk's list holds its enquiries handed to PAP too (Aryan, 29 Nov: "PAP is only a way
  // orders come: those enquiries and orders count"), so its counts, and the CEO's "Enquiries this
  // month" that opens it, count them; PAP works them (desk.ts).
  const where: SQL[] = [desk === "online" ? deskEnquirySql("l") : sql`l.desk = 'pap'`];
  if (desk === "pap" && isPapRep(me)) where.push(sql`l.assigned_to = ${me.id}`);
  // A head or a team lead reads their people's guarantee-letter cases too (Aryan, 29 Nov), their
  // own among them; anyone else who sells, the ones they handed.
  if (handedOnly)
    where.push(me.role === "manager" || me.role === "team_lead" ? headsTeamCase(me) : sql`l.origin_person_id = ${me.id}`);
  // PAP's own cases, apart from the enquiries the Online desk handed over (the CEO's "PAP cases
  // apart" beside the desk's enquiries opens these).
  if (desk === "pap" && filter.only === "apart") where.push(sql`not ${deskEnquirySql("l")}`);
  // What a head's Home's "Guarantee letters" card counted (team/health.ts teamLetters), so each of
  // its figures opens the very cases (29 Nov): the letters of the last year and the open ones.
  const letters = sql`l.road = 'gl' and (l.state = 'open' or l.first_contact_at >= ${addDays(todayManila(), -365)}::date)`;
  if (desk === "pap" && filter.only === "gl") where.push(letters);
  if (desk === "pap" && filter.only === "gl_preparing")
    where.push(sql`${letters} and l.state = 'open' and l.gl_applied_on is null and l.gl_letter_on is null and l.order_id is null`);
  if (desk === "pap" && filter.only === "gl_applied")
    where.push(sql`${letters} and l.state = 'open' and l.gl_applied_on is not null and l.gl_letter_on is null`);
  if (desk === "pap" && filter.only === "gl_letter")
    where.push(sql`${letters} and l.state = 'open' and l.gl_letter_on is not null and l.order_id is null`);
  if (desk === "pap" && filter.only === "gl_ordered") where.push(sql`${letters} and l.order_id is not null`);
  if (filter.source && filter.source in SOURCE_LABEL) where.push(sql`l.source = ${filter.source}`);
  // Mine: the cases that count for me (an enquiry I handed to PAP among them).
  if (filter.who === "mine") where.push(desk === "online" ? sql`${deskAgentSql("l")} = ${me.id}` : sql`l.assigned_to = ${me.id}`);
  // The same words as the Home's figures (b2c/service), so the list is what the figure said: on
  // the desk now and waiting for its answer (a case typed by hand and left at New too, 29 Nov).
  const waiting = sql`l.desk = 'online' and ${waitsForAnswerSql("l")} and (l.assigned_to = ${me.id} or l.assigned_to is null)`;
  if (filter.only === "waiting") where.push(waiting);
  if (filter.only === "prospects") where.push(sql`${waiting} and l.customer_id is null`);
  if (filter.only === "quoted")
    where.push(
      sql`l.assigned_to = ${me.id} and l.state = 'open' and l.quote_lines <> '[]'::jsonb
        and not exists (select 1 from sales_order o where o.lead_id = l.id and o.status <> 'cancelled')`,
    );
  for (const word of (filter.q ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5)) {
    const like = `%${word.replace(/[%_\\]/g, "\\$&")}%`;
    const digits = word.replace(/\D/g, "");
    where.push(
      sql`(lower(l.name) like ${like} or lower(coalesce(l.patient_name, '')) like ${like} or lower(l.code) like ${like}
        or lower(coalesce(l.request, '')) like ${like} or lower(l.quote_lines::text) like ${like} or lower(coalesce(l.city, '')) like ${like}
        or lower(coalesce(l.last_message, '')) like ${like} or lower(coalesce(l.email, '')) like ${like}
        or exists (select 1 from web_order w where w.lead_id = l.id and lower(w.ref) like ${like})
        or exists (select 1 from web_request r where r.lead_id = l.id and lower(r.ref) like ${like})
        ${digits.length >= 4 ? sql`or coalesce(l.phone_key, '') like ${`%${digits}%`}` : sql``})`,
    );
  }
  const [found, agents] = await Promise.all([
    rows<LeadRow>(
      db,
      sql`select ${leadColumns} ${leadFrom} where ${where.length ? sql.join(where, sql` and `) : sql`true`} order by l.first_contact_at desc, l.id desc`,
    ),
    agentsOf(db),
  ]);
  const every = found.map(cardOf);
  // The kind and the road narrow everything but their own counts.
  const ofType = (card: LeadCard) => !type || card.caseType === type;
  const ofRoad = (card: LeadCard) =>
    !road || (road === "senior_pwd" ? roadOf(card) === road : card.road === road);
  const inQueueOf = (card: LeadCard) => queuesOfCard(card, desk).includes(queue);
  const all = every.filter((card) => ofType(card) && ofRoad(card));
  const counts = Object.fromEntries(QUEUES.map((key) => [key, 0])) as Record<LeadQueue, number>;
  for (const card of all) for (const key of queuesOfCard(card, desk)) counts[key] += 1;
  const types = { all: 0, enquiry: 0, website_order: 0 };
  for (const card of every.filter((one) => ofRoad(one) && inQueueOf(one))) {
    types.all += 1;
    types[card.caseType] += 1;
  }
  const roads = { all: 0, regular: 0, senior_pwd: 0, gl: 0 };
  for (const card of every.filter((one) => ofType(one) && inQueueOf(one))) {
    roads.all += 1;
    roads[roadOf(card)] += 1;
  }
  const inQueue = all.filter(inQueueOf);
  const byMonth = new Map<string, number>();
  for (const card of inQueue)
    byMonth.set(card.firstDay.slice(0, 7), (byMonth.get(card.firstDay.slice(0, 7)) ?? 0) + 1);
  const months = [...byMonth.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 6)
    .map(([key, n]) => ({ key, label: MONTH_NAME(key), count: n }));
  const inMonth = month ? inQueue.filter((card) => card.firstDay.startsWith(month)) : inQueue;
  const steps = Object.fromEntries(DESK_STEPS.map((key) => [key, 0])) as Record<DeskStep, number>;
  for (const card of inMonth) steps[card.deskStep] += 1;
  const matched = step ? inMonth.filter((card) => card.deskStep === step) : inMonth;
  return {
    queue,
    step,
    counts,
    steps,
    types,
    roads,
    months,
    month,
    cards: matched.slice(0, Math.max(SHOWN, filter.shown ?? 0)),
    total: matched.length,
    agents,
    can: { add: desk === "pap" ? isPapRep(me) : may(me, LEAD_WORK_ROLES) },
  };
}

const stepValue = (card: LeadCard) => (card.lost ? "lost" : card.step.value);

// ---------------------------------------------------------------- one case

async function readLead(db: Runner, id: number): Promise<LeadRow> {
  const [row] = await rows<LeadRow>(db, sql`select ${leadColumns} ${leadFrom} where l.id = ${id}`);
  if (!row) throw new Refusal(404, "not_found", "That enquiry doesn't exist.");
  return row;
}

// Where a case's order stands, in the journey's words (29 Nov, the walk: an order waiting for
// Management drew "Packed" as the case's step). "placed", "held" and "approved" are still in the
// office (Management, a hold, Finance): the journey keeps the case at its Order stop until Dispatch
// has it.
const ORDER_FOR_JOURNEY: Partial<Record<OrderStatus, string>> = {
  draft: "draft",
  pending_approval: "placed",
  on_hold: "held",
  exception: "held",
  finance_check: "approved",
  ready_for_invoice: "approved",
  ready_for_dispatch: "confirmed",
  packing: "confirmed",
  shipped: "shipped",
  completed: "delivered",
  cancelled: "cancelled",
};

/** The journey chart's facts, in the shape the old chart reads. */
function journeyOf(row: LeadRow, facts: CaseFacts, step: string): LeadCase["journey"] {
  const liveOrder = Boolean(row.orderStatus && row.orderStatus !== "cancelled");
  const quoted = quotedFor(row);
  return {
    lead: {
      state: row.state === "lost" ? "lost" : liveOrder ? "ordered" : quoted ? "quoted" : "new",
      assistance: row.road === "regular" ? "none" : row.road,
      agency: row.agency,
      road_step: step,
      quote: quoted ? "saved" : "",
      quote_sent_via: row.quoteSentVia,
      quote_context: row.quoteLines.length
        ? {
            assistance: row.quoteRoad === "regular" ? "none" : row.quoteRoad,
            agency: row.quoteAgency,
          }
        : null,
      case_type: row.caseType,
      rx_needed: facts.rxNeeded,
      source: row.source,
    },
    rx: facts.files.has("rx") ? { state: "approved" } : null,
    gl:
      row.road === "gl" && row.glAppliedOn
        ? {
            state:
              step === "done"
                ? "paid"
                : row.claimSentOn
                  ? "billed"
                  : row.glVerifiedAt
                    ? "verified"
                    : facts.glLetter
                      ? "letter_received"
                      : "applied",
            // The chart's "Photo sent" stop: the pick-up photo on file (or the claim already sent).
            claim_sent_on:
              row.claimSentOn ?? (facts.files.has("pickup_photo") ? todayManila() : null),
            // What the letter approves, for the "Letter approved" stop (29 Nov, the walk: it said ₱0
            // while the order said ₱215.59; the chart read an amount it was never given).
            amount: row.glAmount,
            // The rest the company let go: the last stop reads "Settled", not "Paid" (29 Nov, R5).
            let_go: row.invoiceLetGo ?? 0,
          }
        : null,
    order:
      liveOrder && row.orderStatus
        ? {
            state: ORDER_FOR_JOURNEY[row.orderStatus] ?? "confirmed",
            packed_at: row.orderStatus === "packing" ? row.firstContactAt : null,
            // Its number, for the Order stop's line (29 Nov).
            code: row.orderCode,
          }
        : null,
    approved: row.kinds,
  };
}

/** Where a case stands, for a website's admin reading its order's progress (no person asks). */
export async function caseProgress(db: Database, leadId: number) {
  const row = await readLead(db, leadId);
  const facts = factsOf(row);
  const step = roadStepOf(facts);
  return {
    road: row.road,
    agency: row.agency,
    step: stepsOf(row.road, step, facts.order?.letGo ?? 0).words,
    next: nextOf(facts, step),
    journey: journeyOf(row, facts, step),
  };
}

/** Why the case can't use points (null when it can). Points are a choice instead of any other
 *  discount: never with the senior / PWD discount or a guarantee letter. */
function pointsWhy(row: LeadRow, balance: number): string | null {
  if (row.road !== "regular")
    return "Points don't combine with the senior / PWD discount or a guarantee letter.";
  if (!row.phoneKey) return "Add their phone number: their points are kept by it.";
  if (balance <= 0) return "They have no points yet.";
  return null;
}

/** How many points the case's order will use (0 takes them off). */
export async function setCasePoints(
  db: Database,
  me: Me,
  id: number,
  points: number,
): Promise<void> {
  await leadGate(db, me, id, "work", "use a customer's points");
  if (!Number.isInteger(points) || points < 0)
    throw new Refusal(400, "invalid", "Type a whole number of points.", "points");
  await db.transaction(async (tx) => {
    const lead = await lockLead(tx, id);
    if (lead.ordered)
      throw new Refusal(409, "not_now", "The order is placed: its points are on it now.");
    const row = await readLead(tx, id);
    if (points > 0) {
      const why = pointsWhy(row, (await pointsByPhone(tx, row.phoneKey)).balance);
      if (why) throw new Refusal(409, "not_now", why, "points");
      const { balance } = await pointsByPhone(tx, row.phoneKey);
      if (points > balance)
        throw new Refusal(
          400,
          "invalid",
          `They have ${balance.toLocaleString("en-PH")} points.`,
          "points",
        );
      const goods = quoteTotals(row.quoteLines, row.road).total;
      if (points * 100 > goods)
        throw new Refusal(
          400,
          "invalid",
          `Points pay for the medicines only: at most ${Math.floor(goods / 100).toLocaleString("en-PH")} points here.`,
          "points",
        );
    }
    await tx.execute(sql`update lead set points_to_use = ${points} where id = ${id}`);
    await note(
      tx,
      id,
      me,
      "status",
      points
        ? `${points.toLocaleString("en-PH")} points will be used on the order.`
        : "No points on the order.",
    );
  });
}

/** What happened to a case's order on the order line, for its Order & delivery and Payment steps. */
async function orderTrail(db: Runner, orderId: number): Promise<CaseOrderTrail> {
  const [kind] = await rows<{ gl: boolean }>(db, sql`select coalesce(order_type = 'gl', false) as gl from sales_order where id = ${orderId}`);
  const gl = Boolean(kind?.gl);
  const [order] = await rows<{
    status: OrderStatus;
    approvedAt: string | null;
    approvedBy: string | null;
    flagReason: string | null;
    heldRole: string | null;
    packedAt: string | null;
    packedBy: string | null;
    warehouse: string | null;
    shippedAt: string | null;
    shippedBy: string | null;
    method: string | null;
    courier: string | null;
    tracking: string | null;
    rider: string | null;
    deliveredOn: string | null;
    receivedBy: string | null;
    deliveredBy: string | null;
    receiver: string | null;
    receiverPhone: string | null;
    address: string | null;
    pointsUsed: number;
    heldFrom: string | null;
    financeOn: boolean;
    financeAt: string | null;
    financeBy: string | null;
  }>(
    db,
    sql`select o.status, o.held_from as "heldFrom", o.finance_check as "financeOn", ${iso("o.finance_checked_at")} as "financeAt", checker.name as "financeBy",
        ${iso("o.approved_at")} as "approvedAt", approver.name as "approvedBy", o.flag_reason as "flagReason",
        o.held_role as "heldRole", ${iso("o.packed_at")} as "packedAt", packer.name as "packedBy", w.name as warehouse,
        ${iso("o.shipped_at")} as "shippedAt", shipper.name as "shippedBy", o.delivery_method as method, o.courier, o.tracking, o.rider,
        ${day("o.delivered_on")} as "deliveredOn", o.received_by as "receivedBy", deliverer.name as "deliveredBy",
        o.receiver, o.receiver_phone as "receiverPhone", o.delivery_address as address, o.points_used::bigint::float8 as "pointsUsed"
      from sales_order o
        left join person approver on approver.id = o.approved_by left join person packer on packer.id = o.packed_by
        left join person shipper on shipper.id = o.shipped_by left join person deliverer on deliverer.id = o.delivered_by
        left join person checker on checker.id = o.finance_checked_by
        left join warehouse w on w.id = o.warehouse_id
      where o.id = ${orderId}`,
  );
  if (!order) throw new Refusal(404, "not_found", "That order doesn't exist.");
  const [picks, money, checks] = await Promise.all([
    rows<{ medicine: string; batchNo: string; expiresOn: string; qty: number }>(
      db,
      sql`select medicine_label(m.name, m.strength) as medicine, b.batch_no as "batchNo", ${day("b.expires_on")} as "expiresOn", p.qty::int as qty
        from order_pick p join batch b on b.id = p.batch_id join medicine m on m.id = b.medicine_id where p.order_id = ${orderId} and p.active order by p.id`,
    ),
    orderMoney(db, orderId),
    order.status === "pending_approval" ? caseOrderChecks(db, orderId) : Promise.resolve([]),
  ]);
  const held =
    (order.status === "on_hold" || order.status === "exception") &&
    (order.heldRole ?? "management") === "management";
  // The proof of an advance payment is Finance's check, not Management's (the re-check, 29 Nov: the
  // case put "no proof of payment" under Management check): the case shows it on Finance's line.
  const check: CaseOrderTrail["check"] =
    order.status === "pending_approval"
      ? { state: "waiting", by: null, at: null, reasons: checks.filter((found) => found.kind !== "papers").map((found) => found.text) }
      : held
        ? { state: "held", by: null, at: null, reasons: order.flagReason ? [order.flagReason] : [] }
        : order.status === "draft"
          ? {
              state: "sent_back",
              by: null,
              at: null,
              reasons: order.flagReason ? [order.flagReason] : [],
            }
          : order.approvedBy
            ? { state: "approved", by: order.approvedBy, at: order.approvedAt, reasons: [] }
            : { state: "none", by: null, at: order.approvedAt, reasons: [] };
  const financeHeld =
    (order.status === "on_hold" || order.status === "exception") &&
    (order.heldRole === "finance" || order.heldFrom === "finance_check" || order.heldFrom === "ready_for_invoice");
  const finance: CaseOrderTrail["finance"] = order.financeAt
    ? { state: "done", by: order.financeBy, at: order.financeAt, reason: null }
    : order.status === "finance_check" || order.status === "ready_for_invoice"
      ? { state: "waiting", by: null, at: null, reason: null }
      : financeHeld
        ? { state: "held", by: null, at: null, reason: order.flagReason }
        : ["pending_approval", "draft", "on_hold", "exception"].includes(order.status)
          ? { state: order.financeOn ? "later" : "off", by: null, at: null, reason: null }
          : { state: "off", by: null, at: null, reason: null };
  const month = (iso: string) =>
    new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-PH", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  return {
    check,
    finance,
    packed: order.packedAt
      ? {
          by: order.packedBy,
          at: order.packedAt,
          warehouse: order.warehouse,
          batches: picks.map(
            (pick) => `${pick.medicine} · batch ${pick.batchNo}, exp ${month(pick.expiresOn)}`,
          ),
        }
      : null,
    shipped: order.shippedAt
      ? {
          how:
            order.method === "rider"
              ? `Our rider ${order.rider ?? ""}`.trim()
              : [order.courier, order.tracking].filter(Boolean).join(" · ") || "Courier",
          by: order.shippedBy,
          at: order.shippedAt,
        }
      : null,
    delivered: order.deliveredOn
      ? { on: order.deliveredOn, receivedBy: order.receivedBy, by: order.deliveredBy }
      : null,
    receiver: order.receiver,
    receiverPhone: order.receiverPhone,
    address: order.address,
    pointsUsed: order.pointsUsed,
    invoice: money.invoice
      ? {
          id: money.invoice.id,
          code: money.invoice.code,
          total: money.invoice.total,
          paid: money.invoice.paid,
          balance: money.invoice.balance,
          state: money.invoice.state,
        }
      : null,
    payments: money.payments
      .filter((payment) => payment.active)
      .map((payment) => ({
        id: payment.id,
        amount: payment.amount,
        methodLabel: payment.methodLabel,
        reference: payment.reference,
        paidOn: payment.paidOn,
        by: payment.by,
        // A guarantee letter is often paid short: who paid each part, and what was let go.
        who:
          payment.method === "deduction"
            ? payment.deductionKind === "gl_waived"
              ? "Let go"
              : "Deducted"
            : payment.payer === "agency"
              ? "The agency"
              : gl
                ? "The patient"
                : null,
      })),
  };
}

/**
 * PCSO's quotations 2 and 3 from the medicines' canvass prices (the old CRM's
 * vendorQuoteFromMedicines): each the same vendor on every quoted medicine, every line at its price
 * for one piece. Null when a medicine has none, or they name different vendors: then they are typed.
 */
export async function canvassFromMedicines(db: Runner, lines: QuoteLine[]): Promise<CanvassQuote[] | null> {
  if (!lines.length) return null;
  const ids = [...new Set(lines.map((line) => line.medicineId))];
  const prices = await rows<{ medicineId: number; slot: 2 | 3; vendor: string; amount: number }>(
    db,
    sql`select medicine_id::int as "medicineId", slot::int as slot, vendor, amount::bigint::float8 as amount
      from medicine_canvass where medicine_id in (${sql.join(ids.map((one) => sql`${one}`), sql`, `)})`,
  );
  const quotes: CanvassQuote[] = [];
  for (const slot of [2, 3] as const) {
    const quote: CanvassQuote = { vendor: "", amount: 0, lines: [] };
    for (const line of lines) {
      const price = prices.find((one) => one.medicineId === line.medicineId && one.slot === slot);
      if (!price || !(line.qty > 0)) return null;
      if (quote.vendor && quote.vendor.toLowerCase() !== price.vendor.toLowerCase()) return null;
      quote.vendor ||= price.vendor;
      quote.lines.push({ medicine: line.medicine, qty: line.qty, price: price.amount, total: line.qty * price.amount });
      quote.amount += line.qty * price.amount;
    }
    quotes.push(quote);
  }
  return quotes;
}

export async function leadCase(db: Database, me: Me, id: number): Promise<LeadCase> {
  await leadGate(db, me, id, "read", "see a case");
  const row = await readLead(db, id);
  const work = mayOnCase(me, row, "work");
  // A guarantee letter's boxes are the PAP person's (Aryan, 6 Dec: "this is not Mary Jane's work;
  // she can see what was filled"): a case on that road still on the desk is handed over first.
  const papName = row.road === "gl" && row.desk !== "pap" ? ((await papPerson(db))?.name ?? null) : null;
  // Opened by the desk when it works the case (it counts for the reply time); not when someone is
  // only looking as them.
  if (work && row.unopened && !me.viewedBy)
    await db.execute(sql`update lead set opened_at = now() where id = ${id} and opened_at is null`);
  const [files, events, agents, web, wallet, program, trail, history, refill] = await Promise.all([
    rows<Omit<LeadPaper, "kindLabel">>(
      db,
      sql`select f.id::int as id, f.kind, f.name, f.mime, f.size::int as size, coalesce(p.name, 'From the chat') as by, ${iso("f.at")} as at
        from lead_file f left join person p on p.id = f.by_person where f.lead_id = ${id} and f.active order by f.at, f.id`,
    ),
    rows<LeadCase["events"][number]>(
      db,
      sql`select e.id::int as id, e.kind, e.message, coalesce(p.name, 'System') as by, ${iso("e.at")} as at
        from lead_event e left join person p on p.id = e.by_person where e.lead_id = ${id} order by e.at desc, e.id desc`,
    ),
    agentsOf(db, row.assignedTo),
    row.caseType === "website_order" || row.siteName
      ? webOrderOfCase(db, id)
      : Promise.resolve(null),
    pointsByPhone(db, row.phoneKey),
    pointsProgram(db),
    row.orderId && row.orderStatus ? orderTrail(db, row.orderId) : Promise.resolve(null),
    // Before the order, the patient the number finds is the case's customer too (the full check,
    // I3 #6); a business buying is picked from the list, never found by number.
    caseHistory(db, {
      id,
      phoneKey: row.phoneKey,
      customerId: row.customerId,
      patientName: row.buyerKind ? null : (row.patientName ?? row.name),
    }, me),
    // When they need their medicines again: kept on the customer once the order is placed.
    row.customerId ? refillOf(db, me, row.customerId) : Promise.resolve(null),
  ]);
  const facts = factsOf(row);
  const step = roadStepOf(facts);
  const { steps, index, words } = stepsOf(row.road, step, facts.order?.letGo ?? 0);
  const needed = papersFor(row.road, facts.rxNeeded, facts.website);
  // Senior / PWD is one road with one ID (18 Nov): its slot holds either card, each file saying
  // which it is; the PWD ID's own slot is left out there.
  const oneId = discountRoad(row.road);
  const papers = PAPER_KINDS.filter(
    (kind) => kind !== "other" && kind !== "unsorted" && !(oneId && kind === "pwd_id"),
  ).map((kind) => ({
    kind,
    label: oneId && kind === "osca_id" ? "Senior citizen or PWD ID" : PAPER_LABEL[kind],
    needed: needed.includes(kind),
    files: files
      .filter((file) => file.kind === kind || (oneId && kind === "osca_id" && file.kind === "pwd_id"))
      .map((file) => ({ ...file, kindLabel: PAPER_LABEL[file.kind] })),
  }));
  const quoted = quotedFor(row);
  const totals = quoteTotals(row.quoteLines, row.road);
  const liveOrder = row.orderStatus && row.orderStatus !== "cancelled";
  const placeWhy = !work
    ? row.desk === "pap"
      ? "Only the PAP MedRep places this order."
      : "Only the Online desk places orders."
    : row.state === "lost"
      ? "The case is closed."
      : liveOrder
        ? "The order is placed."
        : step === "ready"
          ? null
          : nextOf(facts, step);
  const invoice: { code: string; state: InvoiceState; balance: number } | null =
    row.invoiceCode && row.invoiceStatus && row.invoiceTerms && row.invoiceDue
      ? {
          code: row.invoiceCode,
          state: invoiceState(
            {
              status: row.invoiceStatus,
              terms: row.invoiceTerms,
              dueOn: row.invoiceDue,
              paid: row.invoicePaid ?? 0,
              total: row.invoiceTotal ?? 0,
              delivered: row.orderStatus === "completed",
              // Settled, not "Paid", when a letter's rest was let go (29 Nov, R5).
              letGo: row.invoiceLetGo ?? 0,
            },
            todayManila(),
          ),
          balance:
            row.invoiceStatus === "cancelled"
              ? 0
              : (row.invoiceTotal ?? 0) - (row.invoicePaid ?? 0),
        }
      : null;
  return {
    lead: {
      id: row.id,
      code: row.code,
      source: row.source,
      sourceLabel: sourceLabelOf(row),
      caseType: row.caseType,
      name: row.name,
      relation: row.relation,
      patientName: row.patientName,
      phone: row.phone,
      email: row.email,
      city: row.city,
      townCode: row.townCode,
      barangayCode: row.barangayCode,
      barangay: barangayByCode(row.barangayCode)?.name ?? null,
      address: row.address,
      customerId: row.customerId,
      assignedTo: row.assignedTo,
      assignedName: row.assignedName,
      road: row.road,
      agency: row.agency,
      request: row.request,
      buyerKind: row.buyerKind,
      buyerName: row.buyerName,
      buyerTerms: row.buyerTerms,
      quoteSentVia: row.quoteSentVia,
      quoteSentAt: row.quoteSentAt,
      glAppliedOn: row.glAppliedOn,
      glLetterNo: row.glLetterNo,
      cashAdded: row.cashAdded,
      fulfilment: row.fulfilment,
      glAmount: row.glAmount,
      glLetterOn: row.glLetterOn,
      glVerifiedAt: row.glVerifiedAt,
      glExpiresOn: row.glExpiresOn,
      claimSentOn: row.claimSentOn,
      claimRef: row.claimRef,
      canvass: row.canvass,
      desk: row.desk,
      cameFrom: row.originPersonId ? { id: row.originPersonId, name: row.originName ?? "", channel: row.originChannel, desk: Boolean(row.originDesk) } : null,
      fromDesk: Boolean(row.fromDesk),
      doctor: row.doctorName ? row.doctorName : null,
      state: row.state,
      lostReason: row.lostReason,
      firstContactAt: row.firstContactAt,
      createdBy: row.createdBy,
      chatChannel: row.chatChannel,
      chatAccount: row.chatAccount,
      awaitingReply: row.awaitingReply,
      lastInboundAt: row.lastInboundAt,
    },
    step: words,
    steps,
    stepIndex: index,
    next: nextOf(facts, step),
    papers,
    unsorted: files
      .filter((file) => file.kind === "unsorted")
      .map((file) => ({ ...file, kindLabel: PAPER_LABEL.unsorted })),
    web,
    points: {
      program,
      accountId: wallet.accountId,
      balance: wallet.balance,
      toUse: web?.pointsRedeemed ? web.pointsRedeemed : row.pointsToUse,
      why: web?.pointsRedeemed
        ? `The customer used ${web.pointsRedeemed.toLocaleString("en-PH")} points at the website's checkout.`
        : pointsWhy(row, wallet.balance),
    },
    quote: {
      lines: row.quoteLines,
      ...totals,
      stale: row.quoteLines.length > 0 && !quoted,
      savedAt: row.quoteSavedAt,
    },
    quotesNeeded: quotesNeeded(row.road, row.agency),
    canvassAuto: quotesNeeded(row.road, row.agency) > 1 ? await canvassFromMedicines(db, row.quoteLines) : null,
    order:
      row.orderId && row.orderCode && row.orderStatus
        ? {
            id: row.orderId,
            code: row.orderCode,
            status: row.orderStatus,
            statusLabel: STATUS_LABEL[row.orderStatus],
            total: row.orderTotal ?? 0,
            terms: row.orderTerms ?? "advance",
            proof: row.orderProof,
            flagReason: row.flagReason,
            invoice,
            trail: trail as CaseOrderTrail,
          }
        : null,
    journey: journeyOf(row, facts, step),
    events: events.map((one) => (one.kind === "quote" ? { ...one, message: sentLineNow(one.message) } : one.kind === "gl" ? { ...one, message: glLineNow(one.message) } : one)),
    agents,
    history,
    // The day of the next refill is set from the case by whoever works it (caseRefill's gate): a head
    // reading his people's case, or Management, sees it without "Set the day" (29 Nov, R6: Javed and
    // Honey picked a day and Save was refused, "That case isn't one of yours").
    refill: refill ? { ...refill, canSet: refill.canSet && work } : null,
    buyers: BUYER_BUSINESSES,
    can: {
      work: work && row.state === "open",
      gl: work && row.state === "open" && !papName,
      toPap: work && row.state === "open" && !liveOrder ? papName : null,
      placeOrder: placeWhy === null,
      placeWhy,
      // Every case's order goes the way every channel's does (Aryan, 19 Nov: "why are Online
      // orders a system of their own?"): Dispatch hands it over, Finance records the money; the
      // case shows where it stands.
      deliver: false,
      pay: false,
    },
  };
}

// ---------------------------------------------------------------- who

/** Who may read or work one case. The Online desk its own desk's cases, and reads the ones it
 *  handed to PAP (`fromDesk`: still the desk's enquiries, 29 Nov); a PAP MedRep only the
 *  patient-assistance cases they opened; Management and the CEO read every case; the admin works
 *  any. A head's or a team lead's read of their people's cases is `headsTeamCase`. */
export function mayOnCase(
  me: Me,
  lead: { desk: "online" | "pap"; assignedTo: number | null; originPersonId?: number | null; fromDesk?: boolean },
  need: "read" | "work",
): boolean {
  // The Admin reads every case; it works one only by acting through the desk's account (PLAN 35).
  if (me.role === "admin") return need === "read";
  // Whoever the case came to PAP from reads it to the end: the sale is theirs (22 Nov).
  if (need === "read" && lead.originPersonId && lead.originPersonId === me.id) return true;
  if (lead.desk === "pap") {
    if (isPapRep(me)) return lead.assignedTo === me.id;
    // An enquiry the desk handed to PAP is still the desk's (Aryan, 29 Nov: "PAP is only a way
    // orders come"): the desk reads it, PAP works it.
    if (need === "read" && lead.fromDesk && onlineDesk(me)) return true;
    return need === "read" && (me.role === "ceo" || me.role === "management");
  }
  return may(me, need === "read" ? LEAD_READ_ROLES : LEAD_WORK_ROLES);
}

/** A head or a team lead reads every case of the people under them (Aryan, 29 Nov: "Javed reads
 *  his team's Online desk cases, obviously; Honey reads her team's guarantee-letter cases, she is
 *  their head"; a team lead reads cases too): the Online desk's cases one of their people works,
 *  and the PAP cases one of their people (or they) handed to PAP, an enquiry the desk handed over
 *  among them. Read only: the desk and PAP still work them. Their people are everyone who reports
 *  up to them, whatever box their page shows. The cases PAP works for other teams stay PAP's (a
 *  head over the PAP person reads no more). */
export const headsTeamCase = (me: Me, alias = "l"): SQL => {
  if (me.role !== "manager" && me.role !== "team_lead") return sql`false`;
  const people = sql`(with recursive team as (select id from person where id = ${me.id}
      union all select p.id from person p join team t on p.reports_to = t.id) select id from team)`;
  const l = sql.raw(alias);
  return sql`((${l}.desk = 'pap' and ${l}.origin_person_id in ${people}) or (${l}.desk = 'online' and ${l}.assigned_to in ${people}))`;
};

/** Refuses a case the person may not read or work (as "not one of yours"). */
export async function leadGate(
  db: Runner,
  me: Me,
  id: number,
  need: "read" | "work",
  what: string,
): Promise<void> {
  const [lead] = await rows<{ desk: "online" | "pap"; assignedTo: number | null; originPersonId: number | null; fromDesk: boolean; team: boolean }>(
    db,
    sql`select l.desk, l.assigned_to::int as "assignedTo", l.origin_person_id::int as "originPersonId",
        ${deskEnquirySql("l")} as "fromDesk", ${headsTeamCase(me)} as team
      from lead l where l.id = ${id}`,
  );
  const handed = Boolean(lead?.originPersonId && lead.originPersonId === me.id);
  // A head or a team lead reads their people's cases, never works them (29 Nov).
  const team = Boolean(lead?.team) && need === "read";
  if (!(me.role === "admin" || may(me, LEAD_READ_ROLES) || isPapRep(me) || handed || team))
    // Whoever hands patients over reads the cases they handed: another's case isn't theirs, as
    // every other refusal says (the re-check, 29 Nov: a MedRep opening another's guarantee-letter
    // case read "Your role can't see a case").
    throw new Refusal(403, "forbidden", may(me, HAND_OVER_ROLES) ? "That case isn't one of yours." : `Your role can't ${what}.`);
  if (!lead) throw new Refusal(404, "not_found", "That enquiry doesn't exist.");
  if (!team && !mayOnCase(me, lead, "read"))
    throw new Refusal(404, "not_found", "That case isn't one of yours.");
  if (need === "work" && !mayOnCase(me, lead, "work"))
    throw new Refusal(403, "forbidden", `Your role can't ${what}.`);
}

/** The case a paper belongs to. */
async function leadOfFile(db: Runner, fileId: number): Promise<number> {
  const [file] = await rows<{ leadId: number }>(
    db,
    sql`select lead_id::int as "leadId" from lead_file where id = ${fileId}`,
  );
  if (!file) throw new Refusal(404, "not_found", "That paper isn't there any more.");
  return file.leadId;
}

// ---------------------------------------------------------------- writing

async function lockLead(tx: Runner, id: number) {
  const [lead] = await rows<{
    id: number;
    code: string;
    state: string;
    road: LeadRoad;
    orderId: number | null;
    orderStatus: OrderStatus | null;
  }>(
    tx,
    sql`select l.id::int as id, l.code, l.state, l.road, l.order_id::int as "orderId", o.status as "orderStatus"
      from lead l left join sales_order o on o.id = l.order_id where l.id = ${id} for update of l`,
  );
  if (!lead) throw new Refusal(404, "not_found", "That enquiry doesn't exist.");
  return { ...lead, ordered: Boolean(lead.orderStatus && lead.orderStatus !== "cancelled") };
}

/** Who buys on a case: the patient (the patient price), or a business (Aryan, 19 Nov: a
 *  drugstore or a hospital that orders through the Online desk is the desk's entry), priced from
 *  its own list. One on file can be picked; else it is added as a customer with the order, for
 *  Management to check like any new customer. A business pays on the regular road. */
export async function setBuyer(
  db: Database,
  me: Me,
  id: number,
  input: { kind: "patient" | BuyerBusiness; customerId?: number | null },
): Promise<void> {
  await leadGate(db, me, id, "work", "say who is buying");
  await db.transaction(async (tx) => {
    const lead = await lockLead(tx, id);
    if (lead.state === "lost")
      throw new Refusal(409, "not_now", `${lead.code} is closed. Reopen it first.`);
    if (lead.ordered)
      throw new Refusal(409, "not_now", "Locked: the order is placed for this buyer.");
    const [now] = await rows<{ desk: string; road: LeadRoad; buyer: BuyerBusiness | null; customerKind: string | null }>(
      tx,
      sql`select l.desk, l.road, l.buyer_kind as buyer, c.kind as "customerKind"
        from lead l left join customer c on c.id = l.customer_id where l.id = ${id}`,
    );
    if (now?.desk === "pap") throw new Refusal(400, "invalid", "A PAP case is a patient's.", "kind");
    if (input.kind === "patient") {
      await tx.execute(
        sql`update lead set buyer_kind = null,
            customer_id = case when ${now?.customerKind ?? null}::text = 'patient' then customer_id end where id = ${id}`,
      );
      if (now?.buyer) await note(tx, id, me, "status", "Buyer: the patient, at the patient price.");
      return;
    }
    let kind: BuyerBusiness = input.kind;
    let picked: { id: number; name: string } | null = null;
    if (input.customerId) {
      const [found] = await rows<{ id: number; name: string; kind: BuyerBusiness }>(
        tx,
        sql`select id::int as id, name, kind from customer where id = ${input.customerId} and active and kind <> 'patient'`,
      );
      if (!found) throw new Refusal(400, "invalid", "Pick a business that is on file.", "customerId");
      kind = found.kind;
      picked = found;
    }
    await tx.execute(
      sql`update lead set buyer_kind = ${kind}, road = 'regular', agency = null, points_to_use = 0,
          customer_id = ${picked?.id ?? null} where id = ${id}`,
    );
    const word = buyerWord(kind);
    await note(
      tx,
      id,
      me,
      "status",
      `Buyer: ${picked ? `${picked.name} (${word}, on file)` : `a ${word}, added as a customer with the order`}. Priced from the ${priceListOf(kind)} list${now?.road && now.road !== "regular" ? "; pays by: Regular" : ""}.`,
    );
  });
}

/** The businesses on file a case's buyer can be picked from, by name, code or number. */
export async function findBuyers(
  db: Database,
  me: Me,
  id: number,
  q: string,
): Promise<{ id: number; code: string | null; name: string; kind: BuyerBusiness; city: string | null; terms: string }[]> {
  await leadGate(db, me, id, "work", "say who is buying");
  const text = q.trim();
  if (text.length < 2) return [];
  const key = phoneKey(text);
  const found = await rows<{
    id: number;
    code: string | null;
    name: string;
    kind: BuyerBusiness;
    city: string | null;
    terms: string;
    days: number | null;
  }>(
    db,
    sql`select id::int as id, code, name, kind, city, payment_terms as terms, payment_days::int as days from customer
      where active and kind <> 'patient'
        and (name ilike ${`%${text}%`} or code ilike ${`${text}%`} ${key ? sql`or phone_key = ${key}` : sql``})
      order by (lower(name) like ${`${text.toLowerCase()}%`}) desc, lower(name) limit 12`,
  );
  return found.map(({ days, ...row }) => ({
    ...row,
    terms: row.terms === "days" ? `${days ?? 30} days` : row.terms === "cod" ? "On delivery" : "In advance",
  }));
}

/** The next refill, set from the case (step 4, Payment & follow-up): kept on the case's customer,
 *  where Refills due reads it, with a line on the case. */
export async function caseRefill(
  db: Database,
  me: Me,
  id: number,
  input: { on: string | null; note?: string | null },
): Promise<void> {
  await leadGate(db, me, id, "work", "set the next refill");
  const [lead] = await rows<{ customerId: number | null }>(
    db,
    sql`select customer_id::int as "customerId" from lead where id = ${id}`,
  );
  if (!lead?.customerId)
    throw new Refusal(409, "not_now", "Place the order first: the next refill is kept on the customer.");
  await setRefill(db, me, lead.customerId, input);
  const said = input.note?.trim();
  await note(
    db,
    id,
    me,
    "status",
    input.on
      ? `Next refill set for ${plainDay(input.on)}${said ? ` (${said.slice(0, 200)})` : ""}.`
      : "Next refill taken off: their usual gap counts.",
  );
}

async function note(tx: Runner, leadId: number, me: Me, kind: string, message: string) {
  await tx.execute(
    sql`insert into lead_event (lead_id, kind, message, by_person) values (${leadId}, ${kind}, ${message}, ${me.id})`,
  );
  await tx.execute(sql`update lead set last_activity_at = now() where id = ${leadId}`);
}

/** The owner asked for: one of the desk's people (agentsOf), or the owner the case already has
 *  (`kept`: the Admin keeps a case it owned, 29 Nov). */
async function agentOrNull(tx: Runner, id: number | null | undefined, kept: number | null = null): Promise<number | null> {
  if (!id) return null;
  if (kept && id === kept) return id;
  const [agent] = await rows<{ id: number }>(
    tx,
    sql`select id::int as id from person where id = ${id} and active and (role = 'online' or (role = 'medrep' and channel_id = (select id from channel where code = 'ONLINE')))`,
  );
  if (!agent) throw new Refusal(400, "invalid", "Pick someone on the Online desk.", "assignedTo");
  return agent.id;
}

/** Who may hand a patient to PAP: anyone who sells. */
export const HAND_OVER_ROLES: readonly Role[] = ["medrep", "team_lead", "manager", "online"];

/** The PAP person a guarantee-letter case goes to: the PAP MedRep with the fewest open cases. */
async function papPerson(tx: Runner): Promise<{ id: number; name: string } | null> {
  // A company without PAP (our control panel's switch, 11 Dec 2026) has nobody on it: its
  // guarantee-letter cases stay where they are, as with nobody seated on PAP.
  if (!hasFeature("pap")) return null;
  const [found] = await rows<{ id: number; name: string }>(
    tx,
    sql`select p.id::int as id, p.name from person p
      where p.active and p.role = 'medrep' and p.channel_id = (select id from channel where code = ${PAP_CHANNEL})
      order by (select count(*) from lead l where l.assigned_to = p.id and l.desk = 'pap' and l.state = 'open'), p.id limit 1`,
  );
  return found ?? null;
}

/** PAP is a process, not a channel (Aryan, 22 Nov): a guarantee-letter case from anywhere is the
 *  PAP person's to work, and its sale stays where the patient came from. Moves the case to PAP and
 *  keeps who it came from; with no PAP person set up it stays where it is, and says so. */
async function toPap(tx: Runner, id: number, me: Me, originId: number | null): Promise<boolean> {
  const pap = await papPerson(tx);
  if (!pap) {
    await note(tx, id, me, "status", "Guarantee letter: nobody is on PAP yet, so the case stays here.");
    return false;
  }
  await tx.execute(
    // from_desk: it was the Online desk's when handed over (the right side reads the old desk).
    sql`update lead set from_desk = (from_desk or desk = 'online'), desk = 'pap', assigned_to = ${pap.id},
        origin_person_id = coalesce(origin_person_id, ${originId}) where id = ${id}`,
  );
  const [from] = await rows<{ name: string | null }>(
    tx,
    sql`select (select p.name from person p where p.id = l.origin_person_id) as name from lead l where l.id = ${id}`,
  );
  await note(
    tx,
    id,
    me,
    "status",
    `Guarantee letter: ${pap.name} (PAP) works this case from here.${from?.name ? ` The sale stays with ${from.name}.` : ""}`,
  );
  return true;
}

/** A guarantee letter goes to the PAP person by itself (Aryan, 6 Dec: "why does Mary Jane need to
 *  click? PAP's go to her automatically"): every open guarantee-letter case still on the Online desk
 *  with no order yet goes to the PAP person. Run where such a case can appear without an agent
 *  picking the road (a website order, the old hub's enquiries), on every start and every quarter of
 *  an hour, and once for the 291 old ones ("All 291"). Its agent, where it has one, stays whose sale
 *  it is; the desk still reads and counts every one (from_desk). Their last-activity time is left
 *  alone, so an old enquiry doesn't read as worked today. Answers how many moved. */
export async function deskLettersToPap(tx: Runner, say: (line: string) => void = () => {}): Promise<number> {
  const cases = await rows<{ id: number; agent: number | null }>(
    tx,
    sql`select l.id::int as id, (case when ${deskPersonSql(sql`l.assigned_to`)} then l.assigned_to end)::int as agent
      from lead l where l.road = 'gl' and l.desk = 'online' and l.state = 'open' and l.order_id is null order by l.id`,
  );
  if (!cases.length) {
    say("No open guarantee-letter case on the Online desk: nothing done.");
    return 0;
  }
  const moved = new Map<string, number>();
  let owned = 0;
  for (const one of cases) {
    const pap = await papPerson(tx);
    if (!pap) {
      say(`Nobody is on PAP: ${cases.length} guarantee-letter cases stay on the Online desk.`);
      return 0;
    }
    await tx.execute(
      sql`update lead set from_desk = true, desk = 'pap', assigned_to = ${pap.id}, origin_person_id = coalesce(origin_person_id, ${one.agent}) where id = ${one.id}`,
    );
    await tx.execute(
      sql`insert into lead_event (lead_id, kind, message, by_person)
        values (${one.id}, 'status', ${`Guarantee letter: ${pap.name} (PAP) works this case from here; it went to PAP by itself. The Online desk still reads it.`}, null)`,
    );
    moved.set(pap.name, (moved.get(pap.name) ?? 0) + 1);
    if (one.agent) owned += 1;
  }
  for (const [name, n] of moved)
    say(`${n} guarantee-letter case${n === 1 ? "" : "s"} moved from the Online desk to ${name} (PAP).`);
  say(`${owned} keep their agent as whose sale it is; ${cases.length - owned} had no owner.`);
  return cases.length;
}

/** A seller hands their patient to PAP (Aryan, 22 Nov: "a guarantee-letter case from any channel,
 *  PAP looks after it"): a PAP case in the PAP person's name, kept as come from the seller. */
export async function handToPap(
  db: Database,
  me: Me,
  input: {
    name: string;
    phone?: string | null;
    patientName?: string | null;
    agency: string;
    request?: string | null;
    city?: string | null;
    address?: string | null;
    doctorId?: number | null;
    customerId?: number | null;
    glNumber?: string | null;
    glDate?: string | null;
    glAmount?: number | null;
    cashAdded?: number | null;
    fulfilment?: "pickup" | "deliver" | null;
    items?: { medicineId: number; qty: number }[] | null;
    handoff?: Record<string, unknown> | null;
  },
): Promise<number> {
  allow(me, HAND_OVER_ROLES, "hand a patient to PAP");
  if (!hasFeature("pap")) throw new Refusal(403, "no_pap", "This company has no PAP: place the guarantee-letter order yourself.");
  if (isPapRep(me)) throw new Refusal(400, "invalid", "You are PAP: start the PAP case yourself.");
  const name = input.name.trim();
  if (!name) throw new Refusal(400, "invalid", "Type the patient's name.", "name");
  if (!input.agency) throw new Refusal(400, "invalid", "Pick the agency that gives the letter.", "agency");
  // The doctor who sent the patient goes with the case to its order (Codex's review, 28 Nov): an Rx
  // CHC's guarantee-letter patient is a doctor's referral, and a referral names its doctor (PLAN 31).
  // The Online desk's patients are no doctor's (PLAN 32); anyone else may name one.
  const doctorId = me.role === "online" ? null : (input.doctorId ?? null);
  if (!doctorId && me.role === "medrep" && me.channel?.code === "RX")
    throw new Refusal(400, "invalid", "Name the doctor who sent them: a guarantee letter's patient is a doctor's referral.", "doctorId");
  return db.transaction(async (tx) => {
    const [doctor] = doctorId
      ? await rows<{ name: string }>(tx, sql`select name from customer where id = ${doctorId} and kind = 'doctor' and active`)
      : [];
    if (doctorId && !doctor) throw new Refusal(400, "invalid", "Pick a doctor from your doctors.", "doctorId");
    const pap = await papPerson(tx);
    if (!pap) throw new Refusal(409, "not_now", "Nobody is on PAP yet. Ask the Admin to seat the PAP person.");
    if (input.customerId) {
      const [patient] = await rows(tx, sql`select 1 from customer where id = ${input.customerId} and active`);
      if (!patient) throw new Refusal(400, "invalid", "Pick the patient from your customers.", "customerId");
    }
    // The medicines asked, in words for the case's card, from the form's lines when it sent them.
    const items = input.items ?? [];
    const named = items.length
      ? await rows<{ id: number; name: string }>(
          tx,
          sql`select id::int as id, name || coalesce(' ' || strength, '') as name from medicine where id in ${sql.raw(`(${items.map((one) => Number(one.medicineId)).join(",")})`)}`,
        )
      : [];
    const asked =
      clean(input.request) ??
      (items.length
        ? items.map((one) => `${named.find((row) => row.id === one.medicineId)?.name ?? "A medicine"} × ${one.qty}`).join("\n")
        : null);
    const [made] = await rows<{ id: number }>(
      tx,
      sql`insert into lead (desk, source, name, patient_name, phone, phone_key, city, address, road, agency, request, assigned_to, origin_person_id, created_by, opened_at, doctor_id)
        values ('pap', 'referral', ${name}, ${clean(input.patientName) ?? name}, ${formatPhone(input.phone ?? "")}, ${phoneKey(input.phone ?? "")},
          ${clean(input.city)}, ${clean(input.address)}, 'gl', ${input.agency}, ${asked}, ${pap.id}, ${me.id}, ${me.id}, null, ${doctorId})
        returning id::int as id`,
    );
    const id = made?.id as number;
    if (input.customerId || input.glNumber || input.glDate || input.glAmount != null || input.fulfilment || input.handoff || items.length)
      await tx.execute(
        sql`update lead set customer_id = ${input.customerId ?? null}, gl_letter_no = ${clean(input.glNumber)},
              gl_letter_on = ${clean(input.glDate)}::date, gl_amount = ${input.glAmount ?? null},
              cash_added = ${input.cashAdded ?? null}, fulfilment = ${input.fulfilment ?? null},
              handoff = ${JSON.stringify({ ...(input.handoff ?? {}), items })}::jsonb
            where id = ${id}`,
      );
    await tx.execute(
      sql`with next as (update counter set value = value + 1 where name = 'lead' returning value)
        update lead set code = 'ENQ-' || lpad(next.value::text, 5, '0') from next where lead.id = ${id}`,
    );
    await note(
      tx,
      id,
      me,
      "status",
      `Handed to PAP by ${me.name}${doctor ? `, sent by ${doctor.name}` : ""}: ${pap.name} works it, the sale stays with ${me.name}.`,
    );
    return id;
  });
}

/** A new enquiry, typed in by the agent (a call, a walk-in, a chat until Messenger connects). */
export async function addLead(db: Database, me: Me, input: LeadInput): Promise<number> {
  // A PAP MedRep opens their own patient-assistance case: a guarantee letter's road, theirs.
  const pap = isPapRep(me);
  if (!pap) allow(me, LEAD_WORK_ROLES, "add an enquiry");
  if (pap && input.road !== "gl")
    throw new Refusal(
      400,
      "invalid",
      "A PAP case is paid by a guarantee letter: pick the agency.",
      "agency",
    );
  const name = input.name.trim();
  if (!name) throw new Refusal(400, "invalid", "Type who is asking.", "name");
  if (input.road === "gl" && !input.agency)
    throw new Refusal(400, "invalid", "Pick the agency that gives the letter.", "agency");
  return db.transaction(async (tx) => {
    const assigned = pap
      ? me.id
      : input.assignedTo === undefined
        ? onlineDesk(me)
          ? me.id
          : null
        : await agentOrNull(tx, input.assignedTo);
    const self = !clean(input.relation) || clean(input.relation)?.toLowerCase() === "self";
    const picked = pickedPlace(input.townCode, input.barangayCode);
    const [made] = await rows<{ id: number }>(
      tx,
      sql`insert into lead (desk, source, name, relation, patient_name, phone, phone_key, email, city, town_code, barangay_code, address, road, agency, request, assigned_to, created_by, opened_at)
        values (${pap ? "pap" : "online"}, ${input.source}, ${name}, ${clean(input.relation)}, ${self ? name : (clean(input.patientName) ?? name)}, ${formatPhone(input.phone)}, ${phoneKey(input.phone)},
          ${clean(input.email)}, ${picked ? describePlace(picked.town) : clean(input.city)}, ${picked?.town.code ?? null}, ${picked?.barangay?.code ?? null}, ${clean(input.address)}, ${input.road ?? "regular"}, ${input.road === "gl" ? (input.agency ?? null) : null},
          ${clean(input.request)}, ${assigned}, ${me.id}, now())
        returning id::int as id`,
    );
    const id = made?.id as number;
    await tx.execute(
      sql`with next as (update counter set value = value + 1 where name = 'lead' returning value)
        update lead set code = 'ENQ-' || lpad(next.value::text, 5, '0') from next where lead.id = ${id}`,
    );
    await note(
      tx,
      id,
      me,
      "status",
      pap
        ? `PAP case opened by ${me.name} (${SOURCE_LABEL[input.source]}).`
        : `Enquiry from ${SOURCE_LABEL[input.source]} added by ${me.name}.`,
    );
    // A guarantee letter is PAP's to work, wherever the enquiry came in (22 Nov).
    if (!pap && input.road === "gl") await toPap(tx, id, me, assigned ?? me.id);
    return id;
  });
}

/** Who they are, how they pay, who works it. The road can't change once the order is placed. */
export async function saveLead(db: Database, me: Me, id: number, input: LeadInput): Promise<void> {
  await leadGate(db, me, id, "work", "change an enquiry");
  const name = input.name.trim();
  if (!name) throw new Refusal(400, "invalid", "Type who is asking.", "name");
  await db.transaction(async (tx) => {
    const lead = await lockLead(tx, id);
    if (lead.state === "lost")
      throw new Refusal(409, "not_now", `${lead.code} is closed. Reopen it first.`);
    const road = input.road ?? lead.road;
    if (road !== lead.road && lead.ordered)
      throw new Refusal(409, "not_now", "Locked: the order is placed with this road.", "road");
    if (road === "gl" && !input.agency)
      throw new Refusal(400, "invalid", "Pick the agency that gives the letter.", "agency");
    const [kept] = await rows<{ desk: string; assignedTo: number | null; fromDesk: boolean }>(
      tx,
      sql`select desk, assigned_to::int as "assignedTo", from_desk as "fromDesk" from lead where id = ${id}`,
    );
    const pap = kept?.desk === "pap";
    // A case that came to PAP from the Online desk goes back to its agent when the patient won't
    // use a guarantee letter after all; any other PAP case is a guarantee letter's.
    const [back] =
      pap && road !== "gl"
        ? await rows<{ id: number; name: string }>(
            tx,
            sql`select p.id::int as id, p.name from lead l join person p on p.id = l.origin_person_id and p.active
              where l.id = ${id} and (p.role in ('online', 'admin') or (p.role = 'medrep' and p.channel_id = (select id from channel where code = 'ONLINE')))`,
          )
        : [];
    // One the desk handed over with no agent of its own (a website order, an old Messenger enquiry)
    // goes back to the desk with no owner (6 Dec).
    const backToDesk = pap && road !== "gl" && !back && Boolean(kept?.fromDesk);
    if (pap && road !== "gl" && !back && !backToDesk)
      throw new Refusal(400, "invalid", "A PAP case is paid by a guarantee letter.", "road");
    const [buyer] = await rows<{ kind: string | null }>(tx, sql`select buyer_kind as kind from lead where id = ${id}`);
    if (buyer?.kind && road !== "regular")
      throw new Refusal(
        400,
        "invalid",
        "A business buys at its own price: senior / PWD and guarantee letters are a patient's.",
        "road",
      );
    const assigned = pap ? (kept?.assignedTo ?? null) : await agentOrNull(tx, input.assignedTo, kept?.assignedTo ?? null);
    const self = !clean(input.relation) || clean(input.relation)?.toLowerCase() === "self";
    const picked = pickedPlace(input.townCode, input.barangayCode);
    await tx.execute(
      sql`update lead set source = ${input.source}, name = ${name}, relation = ${clean(input.relation)},
          patient_name = ${self ? name : (clean(input.patientName) ?? name)}, phone = ${formatPhone(input.phone)}, phone_key = ${phoneKey(input.phone)},
          email = ${clean(input.email)}, city = ${picked ? describePlace(picked.town) : clean(input.city)}, address = ${clean(input.address)}, road = ${road},
          agency = ${road === "gl" ? (input.agency ?? null) : null}, request = ${clean(input.request)}, assigned_to = ${assigned},
          points_to_use = case when ${road} = 'regular' then points_to_use else 0 end
        where id = ${id}`,
    );
    // The town and barangay, when the form sends them (a picked town, or taken off with null).
    if (input.townCode !== undefined)
      await tx.execute(sql`update lead set town_code = ${picked?.town.code ?? null}, barangay_code = ${picked?.barangay?.code ?? null} where id = ${id}`);
    const roadWords = {
      regular: "Regular",
      senior: "Senior citizen / PWD",
      pwd: "Senior citizen / PWD",
      gl: "Guarantee letter",
    };
    await note(
      tx,
      id,
      me,
      "status",
      road !== lead.road
        ? `Details saved. Pays by: ${roadWords[road]} (was ${roadWords[lead.road]}).`
        : "Details saved.",
    );
    // A guarantee letter is PAP's to work (22 Nov): an Online case on that road goes to the PAP
    // person, its agent kept as where the sale counts; off that road it goes back to the agent.
    if (!pap && road === "gl") await toPap(tx, id, me, kept?.assignedTo ?? me.id);
    if (back) {
      await tx.execute(sql`update lead set desk = 'online', assigned_to = ${back.id}, origin_person_id = null, from_desk = false where id = ${id}`);
      await note(tx, id, me, "status", `No guarantee letter after all: the case is back with ${back.name} on the Online desk.`);
    } else if (backToDesk) {
      await tx.execute(sql`update lead set desk = 'online', assigned_to = null, origin_person_id = null, from_desk = false where id = ${id}`);
      await note(tx, id, me, "status", "No guarantee letter after all: the case is back on the Online desk, for an agent to take.");
    }
  });
}

/** The quotation: catalogue medicines at the patient price; a lower price needs its reason. */
export async function saveQuote(
  db: Database,
  me: Me,
  id: number,
  input: QuoteInput,
): Promise<void> {
  await leadGate(db, me, id, "work", "make a quotation");
  if (input.lines.length === 0)
    throw new Refusal(400, "invalid", "Add at least one medicine.", "lines");
  const ids = [...new Set(input.lines.map((line) => line.medicineId))];
  if (ids.length !== input.lines.length)
    throw new Refusal(
      400,
      "invalid",
      "A medicine is on the quotation twice. Put it on one line.",
      "lines",
    );
  // Priced from the buyer's own list: the patient price, or a business's (a drugstore's).
  const [buying] = await rows<{ buyer: BuyerBusiness | null; website: boolean }>(
    db,
    sql`select buyer_kind as buyer, (case_type = 'website_order' and road = 'regular') as website from lead where id = ${id}`,
  );
  const buyer = buying?.buyer ?? null;
  const list = priceListOf(buyer);
  // A plain website order's case is priced from the Website list where the medicine has one (13 Dec).
  const website = Boolean(buying?.website) && !buyer;
  const medicines = await rows<{
    id: number;
    name: string;
    vat: Vat;
    rx: boolean;
    packSize: number;
    price: number | null;
  }>(
    db,
    // The medicine said once (medicine_label, the full check: "AnnaGet 1mg 1mg" on the quotation).
    sql`select m.id::int as id, medicine_label(m.name, m.strength) as name, m.vat, m.rx, m.pack_size::int as "packSize",
        coalesce(${website ? sql`(select amount::bigint::float8 from medicine_price p where p.medicine_id = m.id and p.buyer_type = 'website')` : sql`null::int`},
          (select amount::bigint::float8 from medicine_price p where p.medicine_id = m.id and p.buyer_type = ${list})) as price
      from medicine m where m.active and m.id in (${sql.join(
        ids.map((value) => sql`${value}`),
        sql`, `,
      )})`,
  );
  const lines: QuoteLine[] = input.lines.map((line, index) => {
    const medicine = medicines.find((row) => row.id === line.medicineId);
    if (!medicine)
      throw new Refusal(
        400,
        "invalid",
        "That medicine isn't in the list any more.",
        `lines.${index}.medicineId`,
      );
    if (medicine.price === null)
      throw new Refusal(
        400,
        "invalid",
        `${medicine.name} has no ${buyerWord(buyer).split(" / ")[0]} price yet. Ask Inventory to set one.`,
        `lines.${index}.medicineId`,
      );
    if (!Number.isInteger(line.qty) || line.qty <= 0)
      throw new Refusal(400, "invalid", "Type how many.", `lines.${index}.qty`);
    const unitPrice = line.unitPrice ?? medicine.price;
    const reason = clean(line.reason);
    if (unitPrice < medicine.price && !reason)
      throw new Refusal(
        400,
        "invalid",
        `Say why ${medicine.name} is below the ${buyer ? "list" : "patient"} price.`,
        `lines.${index}.reason`,
      );
    return {
      medicineId: medicine.id,
      medicine: medicine.name,
      qty: line.qty,
      packSize: medicine.packSize,
      listPrice: medicine.price,
      unitPrice,
      reason: unitPrice < medicine.price ? reason : null,
      vat: medicine.vat,
      rx: medicine.rx,
    };
  });
  await db.transaction(async (tx) => {
    const lead = await lockLead(tx, id);
    if (lead.state === "lost")
      throw new Refusal(409, "not_now", `${lead.code} is closed. Reopen it first.`);
    if (lead.ordered)
      throw new Refusal(409, "not_now", "The order is placed: its medicines are on the order now.");
    const [now] = await rows<{ road: LeadRoad; agency: string | null }>(
      tx,
      sql`select road, agency from lead where id = ${id}`,
    );
    const road = now?.road ?? "regular";
    if (road === "gl" && !now?.agency)
      throw new Refusal(
        400,
        "invalid",
        "Pick the agency first: the quotation is made for it.",
        "agency",
      );
    await tx.execute(
      sql`update lead set quote_lines = ${JSON.stringify(lines)}::jsonb, quote_road = ${road}, quote_agency = ${now?.agency ?? null}, quote_saved_at = now(),
          quote_buyer = ${buyer ?? "patient"},
          quote_sent_via = null, quote_sent_at = null where id = ${id}`,
    );
    const totals = quoteTotals(lines, road);
    await note(
      tx,
      id,
      me,
      "quote",
      `Quotation saved: ${lines.map((line) => `${line.medicine} × ${line.qty.toLocaleString("en-PH")}`).join(", ")}. ${peso(totals.subtotal)}${totals.relief ? `; ${peso(totals.total)} after no VAT and 20% off` : ""}.`,
    );
  });
}

/** How a quotation went, in the case's words (the full check, 29 Nov, I1b #12: the activity said
 *  "Quotation sent by messenger."). */
const SENT_VIA_LABEL: Record<string, string> = {
  messenger: "Messenger",
  sms: "SMS",
  viber: "Viber",
  whatsapp: "WhatsApp",
  email: "Email",
  printed: "Printed",
};
const SENT_VIA = Object.keys(SENT_VIA_LABEL);
const sentWords = (via: string) => (via === "printed" ? "Quotation printed." : `Quotation sent by ${SENT_VIA_LABEL[via] ?? via}.`);
/** An activity line written before 29 Nov ("Quotation sent by messenger.") in today's words. */
const sentLineNow = (message: string) =>
  message.replace(/^Quotation sent by (messenger|sms|viber|whatsapp|email|printed)\./, (_, via: string) => sentWords(via));

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** A day in the case's activity as the screens write one: "2026-11-29" → "29 Nov 2026" (29 Nov, R6:
 *  "Guarantee letter: applied on 2026-11-29"). */
export const plainDay = (day: string) => {
  const [year, month, date] = day.split("-");
  return `${Number(date)} ${MONTHS[Number(month) - 1]} ${year}`;
};
/** A guarantee letter's or a claim's line written before 29 Nov ("applied on 2026-11-29") with its
 *  days in today's words. */
const glLineNow = (message: string) =>
  message.replace(/\b(applied on|valid until|sent to the agency on) (\d{4}-\d{2}-\d{2})\b/g, (_, words: string, day: string) => `${words} ${plainDay(day)}`);

export async function quoteSent(db: Database, me: Me, id: number, via: string): Promise<void> {
  await leadGate(db, me, id, "work", "send a quotation");
  if (!SENT_VIA.includes(via)) throw new Refusal(400, "invalid", "Say how it was sent.", "via");
  await db.transaction(async (tx) => {
    const lead = await lockLead(tx, id);
    const [saved] = await rows<{ n: number }>(
      tx,
      sql`select jsonb_array_length(quote_lines)::int as n from lead where id = ${id}`,
    );
    if (!saved?.n) throw new Refusal(409, "not_now", "Save the quotation first.");
    await tx.execute(
      sql`update lead set quote_sent_via = ${via}, quote_sent_at = now() where id = ${id}`,
    );
    await note(tx, id, me, "quote", `${sentWords(via)} (${lead.code})`);
  });
}

/** The guarantee letter is the PAP person's to fill (Aryan, 6 Dec): a case on that road still on
 *  the desk goes to her by itself (deskLettersToPap). A company with nobody on PAP keeps it where it is. */
async function letterIsPaps(tx: Runner, id: number): Promise<void> {
  const [lead] = await rows<{ desk: string }>(tx, sql`select desk from lead where id = ${id}`);
  if (lead?.desk === "pap") return;
  const pap = await papPerson(tx);
  if (pap)
    throw new Refusal(403, "forbidden", `The guarantee letter is PAP's to fill: the case goes to ${pap.name} by itself.`);
}

/** The guarantee letter's road: the application, the letter, its check. */
export async function saveGl(db: Database, me: Me, id: number, input: GlInput): Promise<void> {
  await leadGate(db, me, id, "work", "record a guarantee letter");
  const today = todayManila();
  for (const [field, value] of [
    ["appliedOn", input.appliedOn],
    ["letterOn", input.letterOn],
  ] as const)
    if (value && value > today)
      throw new Refusal(400, "invalid", "That day hasn't come yet.", field);
  await db.transaction(async (tx) => {
    const lead = await lockLead(tx, id);
    if (lead.road !== "gl")
      throw new Refusal(409, "not_now", "This case doesn't pay by a guarantee letter.");
    if (lead.ordered) throw new Refusal(409, "not_now", "The order is placed with this letter.");
    await letterIsPaps(tx, id);
    const [before] = await rows<{ letters: number; verified: boolean }>(
      tx,
      sql`select (select count(*) from lead_file where lead_id = ${id} and kind = 'gl_letter' and active)::int as letters, gl_verified_at is not null as verified from lead where id = ${id}`,
    );
    if (input.verify) {
      if (!clean(input.letterNo))
        throw new Refusal(
          400,
          "invalid",
          "Type the letter's number before marking it verified.",
          "letterNo",
        );
      if (!before?.letters)
        throw new Refusal(
          400,
          "invalid",
          "File the photo of the letter before marking it verified.",
          "verify",
        );
      if (!input.amount)
        throw new Refusal(400, "invalid", "Type the amount the letter grants.", "amount");
      if (input.expiresOn && input.expiresOn < today)
        throw new Refusal(400, "invalid", "That letter has expired: get a new one.", "expiresOn");
    }
    await tx.execute(
      sql`update lead set gl_applied_on = ${input.appliedOn ?? null}::date, gl_letter_no = ${clean(input.letterNo)}, gl_amount = ${input.amount ?? null},
          gl_letter_on = ${input.letterOn ?? null}::date, gl_expires_on = ${input.expiresOn ?? null}::date,
          gl_verified_at = ${input.verify ? sql`coalesce(gl_verified_at, now())` : null}, gl_verified_by = ${input.verify ? me.id : null}
        where id = ${id}`,
    );
    const said = [
      input.appliedOn ? `applied on ${plainDay(input.appliedOn)}` : null,
      clean(input.letterNo) ? `letter ${clean(input.letterNo)}` : null,
      input.amount ? `for ${peso(input.amount)}` : null,
      input.expiresOn ? `valid until ${plainDay(input.expiresOn)}` : null,
      input.verify ? "verified" : before?.verified ? "no longer verified" : null,
    ].filter(Boolean);
    await note(tx, id, me, "gl", `Guarantee letter: ${said.join(", ") || "cleared"}.`);
  });
}

/** The claim after delivery (guarantee letter): the pick-up photo on file, the day it went to
 *  the agency and its reference. The agency's money is recorded by Finance on the invoice. */
export async function saveClaim(
  db: Database,
  me: Me,
  id: number,
  input: { sentOn?: string | null; ref?: string | null },
): Promise<void> {
  // Finance's (22 Nov), or the PAP person's on her own case: she follows the money up after the
  // delivery (Aryan, 26 Nov). What the agency pays Finance still confirms (finance/gl.ts).
  if (!may(me, ["finance"])) {
    const [own] = await rows<{ one: number }>(
      db,
      sql`select 1 as one from lead where id = ${id} and desk = 'pap' and assigned_to = ${me.id}`,
    );
    if (!isPapRep(me) || !own) allow(me, ["finance"], "record the claim");
  }
  if (input.sentOn && input.sentOn > todayManila())
    throw new Refusal(400, "invalid", "That day hasn't come yet.", "sentOn");
  await db.transaction(async (tx) => {
    const lead = await lockLead(tx, id);
    if (lead.road !== "gl")
      throw new Refusal(409, "not_now", "This case doesn't pay by a guarantee letter.");
    if (lead.orderStatus !== "completed")
      throw new Refusal(409, "not_now", "The claim goes after the delivery.");
    await tx.execute(
      sql`update lead set claim_sent_on = ${input.sentOn ?? null}::date, claim_ref = ${clean(input.ref)} where id = ${id}`,
    );
    await note(
      tx,
      id,
      me,
      "gl",
      input.sentOn
        ? `Claim sent to the agency on ${plainDay(input.sentOn)}${clean(input.ref) ? ` (ref. ${clean(input.ref)})` : ""}.`
        : "Claim not sent yet.",
    );
  });
}

/** PCSO's price canvass: the two other vendors' quotations, each from their written quote. */
export async function saveCanvass(
  db: Database,
  me: Me,
  id: number,
  lines: { vendor: string; amount: number }[],
): Promise<void> {
  await leadGate(db, me, id, "work", "record the price canvass");
  const clean2 = lines
    .map((line) => ({ vendor: line.vendor.trim().slice(0, 120), amount: Math.round(line.amount) }))
    .filter((line) => line.vendor || line.amount);
  if (clean2.length > 2) throw new Refusal(400, "invalid", "Two other vendors at most.", "lines");
  clean2.forEach((line, index) => {
    if (!line.vendor)
      throw new Refusal(400, "invalid", "Type the vendor's name.", `lines.${index}.vendor`);
    if (!(line.amount > 0))
      throw new Refusal(400, "invalid", "Type the vendor's total.", `lines.${index}.amount`);
  });
  await db.transaction(async (tx) => {
    const lead = await lockLead(tx, id);
    if (lead.road !== "gl")
      throw new Refusal(409, "not_now", "This case doesn't pay by a guarantee letter.");
    if (lead.ordered)
      throw new Refusal(409, "not_now", "The order is placed with these quotations.");
    // PCSO alone asks for the other vendors' quotations (Aryan, 26 Nov, as the old CRM).
    const [agency] = await rows<{ agency: string | null }>(tx, sql`select agency from lead where id = ${id}`);
    if (clean2.length && quotesNeeded("gl", agency?.agency) < 2)
      throw new Refusal(409, "not_now", `${(agency?.agency ?? "This agency").toUpperCase()} asks for one quotation: ours. Only PCSO asks for three.`, "lines");
    await tx.execute(
      sql`update lead set canvass = ${JSON.stringify(clean2)}::jsonb where id = ${id}`,
    );
    await note(
      tx,
      id,
      me,
      "quote",
      clean2.length
        ? `Price canvass: ${clean2.map((line) => `${line.vendor} ${peso(line.amount)}`).join(", ")}.`
        : "Price canvass cleared.",
    );
  });
}

// ---------------------------------------------------------------- papers

export async function addLeadFile(
  db: Database,
  me: Me,
  leadId: number,
  file: { kind: string; name: string; mime: string; bytes: Uint8Array },
): Promise<number> {
  await leadGate(db, me, leadId, "work", "file a paper");
  if (!PAPER_KINDS.includes(file.kind as LeadPaperKind) || file.kind === "unsorted")
    throw new Refusal(400, "invalid", "Say what the paper is.", "kind");
  if (!FILE_TYPES.includes(file.mime))
    throw new Refusal(400, "invalid", "Attach a photo or a PDF.", "file");
  if (file.bytes.byteLength === 0) throw new Refusal(400, "invalid", "That file is empty.", "file");
  if (file.bytes.byteLength > LEAD_FILE_MAX_BYTES)
    throw new Refusal(400, "invalid", "That file is over 10 MB. Take the photo again.", "file");
  const kept = await keepFile("cases", {
    name: file.name.trim().slice(0, 120) || "paper",
    mime: file.mime,
    bytes: file.bytes,
  });
  const name = kept.name;
  return db.transaction(async (tx) => {
    const lead = await lockLead(tx, leadId);
    if (lead.state === "lost")
      throw new Refusal(409, "not_now", `${lead.code} is closed. Reopen it first.`);
    if (file.kind === "pickup_photo" && lead.orderStatus !== "completed")
      throw new Refusal(409, "not_now", "The pick-up photo comes after the delivery.", "kind");
    // The letter's photo is filed by whoever fills the letter.
    if (file.kind === "gl_letter") await letterIsPaps(tx, leadId);
    const [made] = await rows<{ id: number }>(
      tx,
      sql`insert into lead_file (lead_id, kind, name, mime, size, data, store_key, by_person)
        values (${leadId}, ${file.kind}, ${name}, ${kept.mime}, ${kept.size}, ${kept.data}, ${kept.key}, ${me.id}) returning id::int as id`,
    );
    await note(
      tx,
      leadId,
      me,
      "paper",
      `${PAPER_LABEL[file.kind as LeadPaperKind]} filed (${name}).`,
    );
    return made?.id as number;
  });
}

export async function readLeadFile(
  db: Database,
  me: Me,
  fileId: number,
): Promise<{ name: string; mime: string; bytes: Uint8Array }> {
  await leadGate(db, me, await leadOfFile(db, fileId), "read", "see a case's papers");
  const [file] = await rows<{ name: string; mime: string; data: Uint8Array | null; key: string | null }>(
    db,
    sql`select name, mime, data, store_key as key from lead_file where id = ${fileId} and active`,
  );
  if (!file) throw new Refusal(404, "not_found", "That paper isn't there any more.");
  return { name: file.name, mime: file.mime, bytes: await bytesOf(file) };
}

export async function removeLeadFile(db: Database, me: Me, fileId: number): Promise<void> {
  await leadGate(db, me, await leadOfFile(db, fileId), "work", "take a paper off");
  await db.transaction(async (tx) => {
    const [file] = await rows<{ leadId: number; kind: LeadPaperKind; name: string }>(
      tx,
      sql`select lead_id::int as "leadId", kind, name from lead_file where id = ${fileId} and active for update`,
    );
    if (!file) throw new Refusal(404, "not_found", "That paper isn't there any more.");
    const lead = await lockLead(tx, file.leadId);
    if (lead.ordered)
      throw new Refusal(409, "not_now", "The order is placed with these papers: they stay.");
    await tx.execute(sql`update lead_file set active = false where id = ${fileId}`);
    await note(tx, file.leadId, me, "paper", `${PAPER_LABEL[file.kind]} taken off (${file.name}).`);
  });
}

// ---------------------------------------------------------------- notes, closing

export async function addLeadNote(
  db: Database,
  me: Me,
  id: number,
  message: string,
): Promise<void> {
  await leadGate(db, me, id, "work", "write on a case");
  const text = message.trim();
  if (!text) throw new Refusal(400, "invalid", "Type the note.", "message");
  await db.transaction(async (tx) => {
    await lockLead(tx, id);
    await note(tx, id, me, "note", text);
  });
}

export async function closeLead(
  db: Database,
  me: Me,
  id: number,
  reason: string | null,
): Promise<void> {
  await leadGate(db, me, id, "work", "close a case");
  const why = clean(reason);
  if (!why) throw new Refusal(400, "invalid", "Say why it is lost.", "reason");
  await db.transaction(async (tx) => {
    const lead = await lockLead(tx, id);
    if (lead.state === "lost") return;
    if (lead.ordered)
      throw new Refusal(
        409,
        "not_now",
        "The order is placed. Cancel the order first if it isn't going ahead.",
      );
    await tx.execute(sql`update lead set state = 'lost', lost_reason = ${why} where id = ${id}`);
    await note(tx, id, me, "status", `Closed as lost: ${why}.`);
  });
}

export async function reopenLead(db: Database, me: Me, id: number): Promise<void> {
  await leadGate(db, me, id, "work", "reopen a case");
  await db.transaction(async (tx) => {
    const lead = await lockLead(tx, id);
    if (lead.state !== "lost") return;
    await tx.execute(sql`update lead set state = 'open', lost_reason = null where id = ${id}`);
    await note(tx, id, me, "status", "Reopened.");
  });
}

// ---------------------------------------------------------------- the order

const ORDER_PAPER: Record<LeadPaperKind, string> = {
  rx: "prescription",
  gl_letter: "gl",
  osca_id: "senior_id",
  pwd_id: "senior_id",
  pwd_booklet: "senior_id",
  valid_id: "valid_id",
  med_cert: "med_cert",
  pickup_photo: "other",
  other: "other",
  unsorted: "other",
};

/** A guarantee letter's order: billed to the agency, paid on its claim, 60 days (PLAN 7.1). */
const GL_TERMS = { terms: "days", days: 60 } as const;

/** The customer on file for a case: linked, else (a patient) found by the number, else added now.
 *  A business buyer not picked from the file is added as that kind, for Management to check. */
async function patientOf(
  db: Database,
  me: Me,
  id: number,
  pays: "cod" | "advance" | "terms" | null = null,
): Promise<number> {
  return db.transaction(async (tx) => {
    const [lead] = await rows<{
      customerId: number | null;
      name: string;
      patient: string | null;
      phone: string | null;
      key: string | null;
      email: string | null;
      city: string | null;
      address: string | null;
      buyer: BuyerBusiness | null;
      originArea: number | null;
      originRole: string | null;
      origin: number | null;
      road: LeadRoad;
      townCode: string | null;
      barangayCode: string | null;
    }>(
      tx,
      sql`select customer_id::int as "customerId", name, patient_name as patient, phone, phone_key as key, email, city, address,
          town_code as "townCode", barangay_code as "barangayCode",
          buyer_kind as buyer, origin_person_id::int as origin, road,
          (select p.area_id from person p where p.id = lead.origin_person_id)::int as "originArea",
          (select p.role from person p where p.id = lead.origin_person_id) as "originRole"
        from lead where id = ${id} for update`,
    );
    if (!lead) throw new Refusal(404, "not_found", "That enquiry doesn't exist.");
    if (lead.customerId) return lead.customerId;
    // A new customer joins its seller's HQ, as one added by hand does (PLAN 258; Codex's review,
    // 28 Nov: a patient made from an enquiry had no HQ): whoever handed the case to PAP (their sale),
    // else the agent working it (the Online desk's ON SITE), else the one HQ naming its city. A case a
    // team lead or a head handed over is their own line, in no town's HQ ("His own line", 28 Nov).
    const ownLine = lead.originRole === "team_lead" || lead.originRole === "manager";
    const areaId = lead.origin
      ? (lead.originArea ?? (ownLine ? null : await areaOfCity(tx, lead.city)))
      : await areaFor(tx, me, lead.city);
    if (lead.buyer) {
      const [made] = await rows<{ id: number }>(
        tx,
        sql`insert into customer (kind, name, phone, phone_key, email, address, city, town_code, barangay_code, area_id, payment_terms, review, added_by)
          values (${lead.buyer}, ${lead.name}, ${lead.phone}, ${lead.key}, ${lead.email}, ${lead.address}, ${lead.city}, ${lead.townCode}, ${lead.barangayCode}, ${areaId},
            ${pays === "advance" ? "advance" : "cod"}, 'to_review', ${me.id})
          returning id::int as id`,
      );
      // A hospital buyer whose town lies in a territory is that territory's (30 Nov, the map).
      if (made) await followMap(tx, me.id, { customerId: made.id, why: "town", added: true });
      const business = made?.id as number;
      await tx.execute(sql`update customer set code = 'CUS-' || lpad(id::text, 5, '0') where id = ${business}`);
      await tx.execute(sql`update lead set customer_id = ${business} where id = ${id}`);
      await note(tx, id, me, "status", `${lead.name} added as a ${buyerWord(lead.buyer)} customer: Management checks a new customer.`);
      return business;
    }
    const patient = lead.patient ?? lead.name;
    const [found] = lead.key
      ? await rows<{ id: number; name: string }>(
          tx,
          sql`select id::int as id, name from customer where active and kind = 'patient' and phone_key = ${lead.key}
            order by (lower(name) = ${patient.toLowerCase()}) desc, id limit 1`,
        )
      : [];
    let customerId = found?.id;
    // The number is another name's in the CRM (a family sharing one phone, or a typo): the case is
    // tied to that customer as before, but it is said on the case, so nobody finds an order under
    // another patient's name without having been told (found walking a PAP case, 23 Nov; whether
    // such a patient should be a customer of their own is Aryan's to say).
    if (found && found.name.trim().toLowerCase() !== patient.trim().toLowerCase())
      await note(
        tx,
        id,
        me,
        "status",
        `This number is ${found.name}'s in the CRM: the case and its order are under that name, not ${patient}. If it is another person, tell Management before the order goes on.`,
      );
    if (!customerId) {
      // Filed with how the order is paid (the full check, 29 Nov, I1b #11, I3 #12: every new patient
      // was filed "Pays in advance", so his page, his statement and the order form's "As on their
      // file" said so though he paid cash on delivery): cash on delivery as cash on delivery; a
      // guarantee letter's as its order is filed (billed to the agency, 60 days); in advance only
      // when paid in advance.
      const terms = lead.road === "gl" ? GL_TERMS : pays === "cod" ? { terms: "cod", days: null } : { terms: "advance", days: null };
      const [made] = await rows<{ id: number }>(
        tx,
        sql`insert into customer (kind, name, phone, phone_key, email, address, city, town_code, barangay_code, area_id, payment_terms, payment_days, review, added_by)
          values ('patient', ${patient}, ${lead.phone}, ${lead.key}, ${lead.email}, ${lead.address}, ${lead.city}, ${lead.townCode}, ${lead.barangayCode}, ${areaId},
            ${terms.terms}, ${terms.days}, 'to_review', ${me.id})
          returning id::int as id`,
      );
      customerId = made?.id as number;
      await tx.execute(
        sql`update customer set code = 'CUS-' || lpad(id::text, 5, '0') where id = ${customerId}`,
      );
    }
    await tx.execute(sql`update lead set customer_id = ${customerId} where id = ${id}`);
    await note(
      tx,
      id,
      me,
      "status",
      found ? `${patient} is already a customer: linked.` : `${patient} added as a customer.`,
    );
    return customerId;
  });
}

/** Places the case's order on the same line as a MedRep's. A patient pays cash on delivery or in advance (Finance then checks the
 *  proof); a guarantee letter's order is billed to the agency. */
export async function orderFromLead(
  db: Database,
  me: Me,
  id: number,
  pay?: "cod" | "advance" | "terms" | null,
  toManagement = false,
): Promise<number> {
  await leadGate(db, me, id, "work", "place an order");
  const row = await readLead(db, id);
  const facts = factsOf(row);
  const step = roadStepOf(facts);
  if (row.state === "lost")
    throw new Refusal(409, "not_now", `${row.code} is closed. Reopen it first.`);
  if (row.orderStatus && row.orderStatus !== "cancelled")
    throw new Refusal(409, "not_now", `The order ${row.orderCode} is already placed.`);
  if (step !== "ready")
    throw new Refusal(
      409,
      "not_ready",
      `Not ready to order: ${nextOf(facts, step).toLowerCase()}.`,
    );
  // A website order comes with how the customer chose to pay, and its delivery fee.
  const website = await websiteTerms(db, id);
  const paying = pay ?? website?.pay ?? null;
  // A business on file may pay on its own terms (30 days); a patient pays on delivery or before.
  if (paying === "terms" && !(row.buyerKind && row.customerId))
    throw new Refusal(400, "invalid", "Only a business on file pays on its own terms.", "pay");
  if (row.road !== "gl" && paying !== "cod" && paying !== "advance" && paying !== "terms")
    throw new Refusal(
      400,
      "invalid",
      "Say how they pay: cash on delivery or paid in advance.",
      "pay",
    );
  // Every case's order goes Management → Finance → Dispatch, like any MedRep order (Aryan, 18 Nov:
  // the Online desk's work goes to Management and to Finance too; its agent keeps the money's proof).
  const pap = row.desk === "pap";
  // Where the order came from, in a line: "PAP case ENQ-00023 (Phone) · GL PCSO-0001 (PCSO)".
  const caseLine = `${pap ? "PAP case" : "Online enquiry"} ${row.code} (${SOURCE_LABEL[row.source]})${row.buyerKind ? ` · B2B ${buyerWord(row.buyerKind)}` : ""}${row.road === "gl" && row.glLetterNo ? ` · GL ${row.glLetterNo}${row.agency ? ` (${row.agency.toUpperCase()})` : ""}` : ""}`;
  const customerId = await patientOf(db, me, id, paying);
  // A senior's or PWD's case: the order works the relief out on every line (the law's 20% and no
  // VAT, or a lower quoted price or promo without VAT, never both); their ID is on the case's papers.
  // Which discount it is comes from the ID on file (one road since 18 Nov): a PWD ID → PWD.
  const ids = discountRoad(row.road)
    ? await rows<{ kind: string }>(
        db,
        sql`select distinct kind from lead_file where lead_id = ${id} and active and kind in ('osca_id', 'pwd_id')`,
      )
    : [];
  const reliefKind =
    ids.some((file) => file.kind === "pwd_id") && !ids.some((file) => file.kind === "osca_id")
      ? "pwd"
      : ids.length
        ? "senior"
        : row.road;
  const relief = discountRoad(row.road) ? { kind: reliefKind as "senior" | "pwd" } : null;
  // A website order's lines are read against the Website list where the medicine has a price on
  // it (Aryan, 13 Dec: the website's price is the CRM's own, so it is no price above the list).
  const siteOrder = row.caseType === "website_order" && !row.buyerKind;
  const onWebsiteList = new Set(
    siteOrder && row.road === "regular" && row.quoteLines.length
      ? (
          await rows<{ id: number }>(
            db,
            sql`select medicine_id::int as id from medicine_price where buyer_type = 'website' and medicine_id in (${sql.join(
              row.quoteLines.map((line) => sql`${line.medicineId}`),
              sql`, `,
            )})`,
          )
        ).map((one) => one.id)
      : [],
  );
  return placeOrder(
    db,
    me,
    {
      customerId,
      relief,
      // The case's road is the order's type (19 Nov); a business buying through the desk has none.
      type: row.buyerKind ? null : row.road === "gl" ? "gl" : relief ? "senior_pwd" : "patient",
      // A guarantee letter's number and amount, as the case has them.
      ...(row.road === "gl" ? { glNumber: row.glLetterNo ?? null, glAmount: row.glAmount ?? null } : {}),
      // The doctor who sent the patient, when the case was handed over with one (Codex's review, 28 Nov).
      ...(row.doctorId ? { doctorId: row.doctorId } : {}),
      items: row.quoteLines.map((line) => ({
        medicineId: line.medicineId,
        qty: line.qty,
        priceKind: onWebsiteList.has(line.medicineId) ? "website" : priceListOf(row.buyerKind),
        unitPrice: line.unitPrice,
        reason: line.reason ?? (line.unitPrice !== line.listPrice ? `As quoted on ${row.code}` : null),
      })),
      deliveryAddress: [row.address, row.city].filter(Boolean).join(", ") || null,
      receiver: row.buyerKind ? row.name : (row.patientName ?? row.name),
      receiverPhone: row.phone,
      // A PAP order's note is left empty: an order's note is what its seller wrote, and Management
      // reads it as "The MedRep wrote: …" (the full check, 29 Nov, I3 #16: "The MedRep wrote: PAP
      // case ENQ-00023…" though Marwin wrote nothing). Where it came from goes on the order's
      // timeline below instead. The Online desk's orders keep theirs (read as the case's, not the
      // seller's words, since they carry their case).
      note: pap ? null : caseLine,
    },
    {
      // A guarantee letter's order is paid by the agency on its claim: billed, not paid first.
      terms:
        row.road === "gl"
          ? { ...GL_TERMS }
          : paying === "terms"
            ? undefined
            : { terms: paying === "cod" ? "cod" : "advance", days: null },
      deliveryFee: website?.deliveryFee ?? 0,
      reliefFromCase: true,
      website: siteOrder,
      leadId: pap ? undefined : id,
      // A case that came to PAP from someone: the sale is theirs (their channel, seat and target).
      creditTo: pap ? (row.originPersonId ?? undefined) : undefined,
      toManagement,
      inside: async (tx, orderId) => {
        // The points the agent chose come off the medicines (checked again against the balance now).
        // Points the customer used at the website's checkout were taken then; else the agent's choice.
        const fromWebsite = await useWebsiteReservation(tx, id, orderId);
        if (!fromWebsite && row.road === "regular" && row.pointsToUse > 0)
          await spendOnOrder(tx, me, orderId, row.pointsToUse);
        await tx.execute(
          sql`insert into order_file (order_id, kind, name, mime, size, data, store_key, by_person)
            select ${orderId}, case f.kind ${sql.raw(
              Object.entries(ORDER_PAPER)
                .map(([kind, as]) => `when '${kind}' then '${as}'`)
                .join(" "),
            )} end, f.name, f.mime, f.size, f.data, f.store_key, ${me.id}
            from lead_file f where f.lead_id = ${id} and f.active and f.kind <> 'unsorted'`,
        );
        const [code] = await rows<{ code: string }>(
          tx,
          sql`select code from sales_order where id = ${orderId}`,
        );
        await tx.execute(
          sql`update lead set order_id = ${orderId}, last_activity_at = now() where id = ${id}`,
        );
        await logEvent(
          tx,
          orderId,
          me,
          "paper",
          pap ? `From the ${caseLine}: its papers came with it.` : `From the Online enquiry ${row.code}: its papers came with it.`,
        );
        if (pap) {
          await tx.execute(
            sql`insert into lead_event (lead_id, kind, message, by_person) values (${id}, 'status', ${`Order ${code?.code} placed: Management checks it, then Finance, then Dispatch.`}, ${me.id})`,
          );
          return;
        }
        // Management approves every order (Aryan, 17 Nov); the case's own note says what it will look at.
        const checks = await caseOrderChecks(tx, orderId);
        const where =
          checks.length > 0
            ? `Management checks it first (${checks.map((check) => check.short.toLowerCase()).join(", ")}), then Finance, then Dispatch`
            : "it waits for Management's approval, then Finance's check, then Dispatch";
        await tx.execute(
          sql`insert into lead_event (lead_id, kind, message, by_person) values (${id}, 'status', ${`Order ${code?.code} placed: ${where}.`}, ${me.id})`,
        );
      },
    },
  );
}
