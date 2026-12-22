// A doctor's page, the master (Aryan, 29 Nov night: "build it", the designer's doctor master): one
// place for each doctor at the same address as before (/customers/<id>), phone first. Who he is
// and how often to see him on top (Visits a month, kept on the Rx CHC's own list as before); Visit
// · Order ▾ · Log a phone call · More in reach; what waits on his orders; this month in four boxes;
// his buying by month, his clinic's and his patients' apart; one list of his orders with a switch
// for the way; the patients he sent; his visits and phone calls; his refill; then his money,
// medicines, details and papers and what happened, folded. Each figure once, the API's
// (customers/doctor.ts: Headquarters' rows for the HQs the one looking reads). Nothing of the old
// page is lost: what is rarely used sits under More or in a fold.

import { CustomerTimeline } from "./timeline";
import { hasPap } from "../menus";
import type { ClientPage, FieldProfile } from "@2mg/api/mr";
import { DAY_WORDS, DAYS, MEETING_WORDS, OBJECTIVE_WORDS, PHONE_OUTCOME_WORDS } from "@2mg/api/mr";
import type { CustomerDoctor, CustomerPage, DoctorHq, DoctorOrderRow, Me } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ChevronDown,
  ClipboardList,
  ClipboardPlus,
  Ellipsis,
  FileText,
  Gift,
  HeartHandshake,
  Mail,
  MapPin,
  MapPinCheck,
  MessageSquareWarning,
  Phone,
  PhoneCall,
  SlidersHorizontal,
  UserMinus,
} from "lucide-react";
import { type FormEvent, type ReactNode, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useMe, lookingOnly } from "../auth";
import { shortPeso } from "../ceo";
import { Choices, FIELD, Label } from "../mr/parts";
import { Crumbs, StatePill } from "../record";
import { Button, count, Dialog, dayLabel, manilaDay, peso, Problem, useAction, useOpenOnPress } from "../ui";
import { Cases, CreditCard, Details, FilesPanel, Medicines, Money, TermsDialog } from "./customer";
import type { useCustomerWork } from "./customer-work";
import { CustomerDialog } from "./dialog";
import { PricesGiven } from "./prices";
import { RefillCard } from "./refill";
import { RefillFlow, type refillFrom, refillsList } from "./refill-flow";
import { prcLabel } from "../words";

type Work = ReturnType<typeof useCustomerWork>;
type Ways = CustomerDoctor["buys"]["now"];

/** Who hands a patient to PAP (the API's HAND_OVER_ROLES; PAP itself starts its own cases). */
const HAND_OVER = ["medrep", "team_lead", "manager", "online"];

const WAY: Record<Exclude<Ways, "none">, string> = { dispense: "Dispense", referral: "Referral", both: "Both ways" };
const monthShort = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-PH", { month: "short", timeZone: "UTC" });
const monthLong = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-PH", { month: "long", timeZone: "UTC" });
const plural = (n: number, one: string, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;
const WEEK_DAY = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
/** A day with its week day, as the design writes it: "Tue 1 Dec". */
const weekDay = (day: string) => WEEK_DAY.format(new Date(`${day}T00:00:00Z`)).replace(",", "");

// The two ways' colours, as the doctors list draws them: teal his clinic, blue his patients.
const DOT = { dispense: "bg-teal-600", referral: "bg-emerald-600", other: "bg-slate-400" } as const;
const WAY_TEXT = { dispense: "text-teal-700", referral: "text-emerald-700", other: "text-slate-500" } as const;
const CHIP = "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-semibold leading-snug ring-1 ring-inset";
const CHIP_TONE = {
  d: "bg-teal-50 text-teal-700 ring-teal-200",
  r: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  b: "bg-[linear-gradient(90deg,var(--color-teal-50)_50%,var(--color-emerald-50)_50%)] text-slate-700 ring-slate-300",
  s: "bg-orange-50 text-orange-800 ring-orange-200",
} as const;
const FLAG = "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-px text-[11px] font-semibold";
const FLAG_TONE = {
  grey: "bg-slate-100 text-slate-600",
  new: "bg-emerald-50 text-emerald-800",
  pap: "bg-pink-50 text-pink-800",
  fin: "bg-violet-50 text-violet-800",
  red: "bg-rose-50 text-rose-700",
} as const;
const CARD = "rounded-2xl border border-slate-200/90 bg-white shadow-2xs";

/** How he buys now, as the head's chip says it: his way this month; a change from last month as
 *  one ("Dispense → Referral"); "none in Nov" when he stopped; nothing when he never bought. */
export function wayChip(buys: CustomerDoctor["buys"], month: string): { label: string; tone: keyof typeof CHIP_TONE } | null {
  const toneOf = (way: Exclude<Ways, "none">) => (way === "dispense" ? "d" : way === "referral" ? "r" : "b");
  if (buys.now === "none") return buys.before === "none" ? null : { label: `${WAY[buys.before]} · none in ${monthShort(month)}`, tone: toneOf(buys.before) };
  if (buys.before !== "none" && buys.before !== buys.now) return { label: `${WAY[buys.before]} → ${WAY[buys.now]}`, tone: "s" };
  return { label: WAY[buys.now], tone: toneOf(buys.now) };
}

/** A month's buying in words: "his clinic bought ₱500", "a patient he sent bought ₱75". */
function monthWords(row: CustomerDoctor["months"][number], dropped: Ways): string {
  const parts = [
    row.dispense > 0 ? `his clinic bought ${peso(row.dispense)}` : null,
    row.referral > 0 ? `${row.referralOrders === 1 ? "a patient he sent" : "patients he sent"} bought ${peso(row.referral)}` : null,
  ].filter(Boolean);
  // The way he left, said as nothing.
  if (row.dispense === 0 && (dropped === "dispense" || dropped === "both")) parts.push("his clinic nothing");
  if (row.referral === 0 && (dropped === "referral" || dropped === "both")) parts.push("no patient sent");
  return parts.join(", ") || "nothing";
}

/** The words under his buying by month: how he buys and since when, or how it changed. */
export function buysWords(master: CustomerDoctor): string {
  const rows = master.months;
  const now = rows[rows.length - 1];
  const before = rows[rows.length - 2];
  if (!now || !before || !rows.some((row) => row.dispenseOrders + row.referralOrders > 0)) return "No order through him in the 12 months.";
  const press = " Press a month for its orders.";
  const { now: wayNow, before: wayBefore } = master.buys;
  if (wayNow === "none")
    return `No order in ${monthLong(now.month)}${wayBefore !== "none" ? `; ${monthLong(before.month)}: ${monthWords(before, "none")}` : ""}.${press}`;
  if (wayBefore !== "none" && wayBefore !== wayNow)
    return `${WAY[wayBefore]} → ${WAY[wayNow]}: ${monthLong(before.month)} ${monthWords(before, "none")}; ${monthLong(now.month)} ${monthWords(now, wayBefore)}.${press}`;
  const how = wayNow === "both" ? "Buys both ways" : wayNow === "dispense" ? "His clinic buys" : "Sends patients";
  if (master.firstOn && master.firstOn >= `${master.month}-01`) return `${how} since his first order, ${dayLabel(master.firstOn, master.month)}.${press}`;
  if (wayBefore === wayNow) return `${how}, as in ${monthLong(before.month)}.${press}`;
  return `${how} again in ${monthLong(now.month)}.${press}`;
}

/** What is not paid yet, by who is to pay it, Finance's part apart (the agencies' named). */
export function notPaidWords(money: CustomerDoctor["money"]): string {
  const whole = (part: number) => part === money.notPaid;
  const parts: string[] = [];
  if (money.agencies > 0)
    parts.push(
      whole(money.agencies) ? `the agencies, ${plural(money.letters, "letter")}` : `the agencies ${peso(money.agencies)} (${plural(money.letters, "letter")})`,
    );
  if (money.patients > 0) parts.push(whole(money.patients) ? "the patients he sent" : `patients ${peso(money.patients)}`);
  // His clinic's orders' part, in those words (20 Dec, the practical walk: "he owes ₱0" stood over
  // "His money · owes ₱4,400", an old order with no source being neither way).
  parts.push(`his clinic ${peso(money.clinic)}`);
  if (money.withFinance > 0) parts.push(`${peso(money.withFinance)} with Finance`);
  return parts.join(" · ");
}

/** Where an order's money stands, in words. */
export function moneyWord(order: DoctorOrderRow): { word: string; tone: string } | null {
  if (order.withFinance) return { word: "paid in advance, being checked", tone: "text-violet-700" };
  if (order.orderId !== null && !order.invoiced) return { word: "not invoiced yet", tone: "text-slate-500" };
  if (order.pending > 0)
    return { word: order.letter ? `agency owes ${peso(order.pending)}` : `${peso(order.pending)} not paid yet`, tone: "font-semibold text-amber-700" };
  if (order.orderId !== null || order.invoiced) return { word: "Paid", tone: "text-emerald-700" };
  return null;
}

/** A step worth a pill (on hold, with Finance, an exception); the rest are plain words. */
const STEP_PILL: Partial<Record<NonNullable<DoctorOrderRow["status"]>, string>> = {
  on_hold: "bg-rose-50 text-rose-700",
  exception: "bg-rose-50 text-rose-700",
  finance_check: "bg-violet-50 text-violet-700",
};

/** Who the order is for: his clinic's medicines, or the patient he sent (and the letter). */
const forWords = (order: DoctorOrderRow) =>
  order.way === "dispense" || (order.way === "other" && !order.patient)
    ? (order.medicines ?? "His clinic")
    : [order.patient ?? "A patient", order.letter ? `${order.agency ?? ""} letter`.trim() : null].filter(Boolean).join(" · ");

export function DoctorMaster({
  data,
  work,
  back,
  fromRefills,
}: {
  data: CustomerPage;
  work: Work;
  /** The way back: where it was opened from. */
  back: { label: string; to: string };
  fromRefills: ReturnType<typeof refillFrom>;
}) {
  const me = useMe().data;
  const queries = useQueryClient();
  const action = useAction();
  const master = data.doctor as CustomerDoctor;
  const { customer, can, totals } = data;
  const looking = lookingOnly(me);
  const [editing, setEditing] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [profile, setProfile] = useState(false);
  const [askingOff, setAskingOff] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  // A month pressed on his buying by month: the orders list shows that month's.
  const [month, setMonth] = useState<string | null>(null);
  const field = work.field;
  const chip = wayChip(master.buys, master.month);

  async function review() {
    const done = await action.run(() => api(`/api/customers/${customer.id}/review`, { method: "POST" }));
    if (done)
      await Promise.all([
        queries.invalidateQueries({ queryKey: ["customers"] }),
        queries.invalidateQueries({ queryKey: ["orders", "dashboard"] }),
      ]);
  }

  const pickMonth = (picked: string) => {
    setMonth((now) => (now === picked ? null : picked));
    document.getElementById("orders")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const actions = (
    <DoctorActions
      work={work}
      onOrder={() => setOrdering(true)}
      more={
        <>
          {master.visits && (
            <a href="#samples" className={MENU_ITEM}>
              <Gift className="size-4 text-slate-400" /> Samples & gifts given
            </a>
          )}
          {work.directionsHref && (
            <a href={work.directionsHref} target="_blank" rel="noreferrer" className={MENU_ITEM}>
              <MapPin className="size-4 text-slate-400" /> Directions
            </a>
          )}
          {can.add && !looking && (
            <button type="button" onClick={() => setEditing(true)} className={MENU_ITEM}>
              <ClipboardList className="size-4 text-slate-400" /> Edit details
            </button>
          )}
          {field?.can.profile && (
            <button type="button" onClick={() => setProfile(true)} className={MENU_ITEM}>
              <SlidersHorizontal className="size-4 text-slate-400" /> Field details (best day, time)
            </button>
          )}
          {/* Dispatch keeps the customer, not their money (the audit of 22 Dec 2026). */}
          {me?.role !== "dispatch" && (
            <Link to={`/customers/${customer.id}/statement`} className={MENU_ITEM}>
              <FileText className="size-4 text-slate-400" /> Statement of account
            </Link>
          )}
          <Link to={`/complaints?report=1&customer=${customer.id}`} className={MENU_ITEM}>
            <MessageSquareWarning className="size-4 text-slate-400" /> Report a complaint or side-effect
          </Link>
          {field?.can.askOff && (
            <button type="button" onClick={() => setAskingOff(true)} className={`${MENU_ITEM} text-rose-700`}>
              <UserMinus className="size-4 text-rose-400" /> Ask to take him off the list
            </button>
          )}
        </>
      }
    />
  );

  return (
    <div className="mx-auto max-w-screen-2xl space-y-3 md:space-y-4">
      {/* The way back and the buttons on one line on a computer; on a phone the buttons come under
          his head, in reach. */}
      <div className="flex flex-col gap-3 md:grid md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-4">
        <Crumbs list={fromRefills ? "Refills due" : back.label} to={fromRefills ? refillsList(fromRefills) : back.to} />
        <div className="order-3 md:order-none md:col-start-2 md:row-start-1">{actions}</div>
        <div className="order-2 md:order-none md:col-span-2">
          <Head data={data} work={work} chip={chip} onEdit={can.add && !looking ? () => setEditing(true) : undefined} onReview={review} busy={action.busy} />
        </div>
      </div>
      <Problem message={action.problem?.message} />

      {fromRefills && <RefillFlow data={data} state={fromRefills} onCall={() => work.run("call")} canOrder={work.can.order} />}
      <Waits data={data} work={work} />
      <MonthBoxes data={data} />

      <div className="flex flex-wrap items-start gap-3 md:gap-4">
        <div className="flex min-w-0 flex-[2_1_34rem] flex-col gap-3 md:gap-4">
          <BuyingByMonth master={master} picked={month} onPick={pickMonth} />
          <Orders data={data} month={month} onClearMonth={() => setMonth(null)} onNew={work.can.order ? () => setOrdering(true) : undefined} />
        </div>
        <div className="flex min-w-0 flex-[1_1_20rem] flex-col gap-3 md:gap-4">
          <PatientsSent data={data} />
          <Timeline data={data} work={work} />
          {(data.refill.lastOn || data.refill.setOn) && !fromRefills && <RefillCard refill={data.refill} post={`/api/customers/${customer.id}/refill`} />}
          <div className={`${CARD} divide-y divide-slate-100`}>
            <Fold
              title="His money"
              summary={[
                `owes ${peso(totals.owed)}`,
                totals.overdue > 0 ? `${peso(totals.overdue)} overdue` : null,
                `paid ${peso(totals.paid)}`,
                customer.letter ?? (customer.paymentTerms === "days" ? `${customer.paymentDays} days` : customer.paymentTerms === "cod" ? "pays on delivery" : "pays in advance"),
                `${plural(data.invoices.length, "invoice")}, ${plural(data.payments.length, "payment")}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            >
              <div className="flex flex-col gap-3">
                {(customer.creditLimit || can.credit) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[13px] text-slate-600">
                    <span>
                      Credit limit <b className="text-slate-900">{customer.creditLimit ? peso(customer.creditLimit) : "none"}</b>
                      {customer.creditLimit ? (
                        <>
                          {" "}
                          · left <b className="text-slate-900">{peso(Math.max(0, customer.creditLimit - totals.owed))}</b>
                        </>
                      ) : null}
                    </span>
                    {can.credit && (
                      <Button small onClick={() => setTermsOpen(true)}>
                        Change terms or credit limit
                      </Button>
                    )}
                  </div>
                )}
                {me && ["finance", "admin", "ceo", "management"].includes(me.role) && <CreditCard customerId={customer.id} />}
                <Money data={data} />
              </div>
            </Fold>
            <Fold
              title={`Medicines his clinic buys · ${count(data.medicines.length)}`}
              summary={[data.medicines.slice(0, 3).map((one) => one.label ?? one.name).join(", "), "prices given"].filter(Boolean).join(" · ")}
            >
              <div className="flex flex-col gap-3">
                <Medicines data={data} />
                <PricesGiven customerId={customer.id} hq={customer.hq} />
              </div>
            </Fold>
            <DetailsFold data={data} field={field} />
            <Fold title="Timeline">
              <CustomerTimeline customerId={customer.id} />
            </Fold>
            {data.cases && data.cases.length > 0 && (
              <Fold title={`Enquiries · ${count(data.cases.length)}`}>
                <Cases data={data} />
              </Fold>
            )}
          </div>
        </div>
      </div>

      {ordering && <OrderSheet data={data} me={me} onClose={() => setOrdering(false)} />}
      {editing && <CustomerDialog can={can} kinds={data.kinds} detail={data} onClose={() => setEditing(false)} />}
      {profile && field && <FieldDetailsDialog data={field} onClose={() => setProfile(false)} />}
      {askingOff && field && <AskOffDialog clientId={customer.id} onClose={() => setAskingOff(false)} />}
      {termsOpen && (
        <TermsDialog
          id={customer.id}
          name={customer.name}
          terms={customer.paymentTerms}
          days={customer.paymentDays}
          limit={customer.creditLimit}
          onClose={() => setTermsOpen(false)}
        />
      )}
      {work.dialogs}
    </div>
  );
}

const MENU_ITEM = "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50";

/** Visit · Order ▾ · Log a phone call · More: four tiles on a phone, a row on a computer; the first
 *  the doctor's page leads with in its colour. Only those the person may use. */
function DoctorActions({ work, onOrder, more }: { work: Work; onOrder: () => void; more: ReactNode }) {
  const buttons = [
    work.can.visit ? { key: "visit", icon: MapPinCheck, label: "Visit", wide: "Visit", onClick: () => work.run("visit") } : null,
    work.can.order ? { key: "order", icon: ClipboardPlus, label: "Order ▾", wide: "New order ▾", onClick: onOrder } : null,
    work.can.call ? { key: "call", icon: PhoneCall, label: "Log a call", wide: "Log a phone call", onClick: () => work.run("call") } : null,
  ].filter((one) => one !== null);
  const tile = (primary: boolean) =>
    `flex flex-col items-center gap-0.5 rounded-xl py-2 text-[11.5px] font-semibold md:h-10 md:flex-row md:gap-1.5 md:rounded-lg md:px-3.5 md:py-0 md:text-sm ${
      primary ? "bg-brand text-white shadow-sm hover:bg-brand-dark" : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
    }`;
  return (
    <div role="toolbar" aria-label="What to do with him" className="grid grid-cols-4 gap-1.5 md:flex md:flex-wrap md:items-center md:justify-end md:gap-2">
      {buttons.map((one, index) => {
        const Icon = one.icon;
        return (
          <button key={one.key} type="button" onClick={one.onClick} className={tile(index === 0)}>
            <Icon className="size-5 md:size-4" aria-hidden="true" />
            <span className="md:hidden">{one.label}</span>
            <span className="hidden md:inline">{one.wide}</span>
          </button>
        );
      })}
      <details className="relative">
        <summary aria-label="More" className={`${tile(false)} w-full cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
          <Ellipsis className="size-5 md:size-4" aria-hidden="true" />
          More
        </summary>
        {/* A press on an item closes the menu behind what it opens. */}
        <div
          onClick={(event) => event.currentTarget.closest("details")?.removeAttribute("open")}
          className="absolute right-0 z-30 mt-1 flex w-64 flex-col rounded-xl border border-slate-200 bg-white p-1 shadow-lg"
        >
          {more}
        </div>
      </details>
    </div>
  );
}

/** His head: who he is (name, PRC, HQ, how he buys, New), where he works, his town and number,
 *  who looks after him, and his visits a month. */
function Head({
  data,
  work,
  chip,
  onEdit,
  onReview,
  busy,
}: {
  data: CustomerPage;
  work: Work;
  chip: ReturnType<typeof wayChip>;
  onEdit?: () => void;
  onReview: () => void;
  busy: boolean;
}) {
  const { customer, can } = data;
  const master = data.doctor as CustomerDoctor;
  const here = `/customers/${customer.id}`;
  // What isn't known yet, a press away for whoever may change his details.
  const add = () =>
    onEdit ? (
      <button type="button" onClick={onEdit} className="font-semibold text-emerald-800 hover:underline">
        add
      </button>
    ) : (
      <span className="text-slate-400">not known</span>
    );
  const sellerAlso = data.sellers.office && !data.line.some((one) => one.name === data.sellers.office) ? data.sellers.office : null;
  return (
    <header className={`${CARD} flex flex-col gap-3 p-3.5 md:flex-row md:items-start md:gap-5 md:p-5`}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h1 className="text-[20px] leading-tight font-semibold tracking-tight text-slate-900 md:text-[24px]">{customer.name}</h1>
          {customer.licenceNo && <span className={`${FLAG} ${FLAG_TONE.grey}`}>{prcLabel(customer.licenceNo)}</span>}
          {(customer.channel || customer.hq) && (
            <span className={`${FLAG} ${FLAG_TONE.grey}`} title="The channel and HQ he belongs to">
              {customer.channel && <span className="hidden md:inline">{customer.channel}</span>}
              {customer.channel && customer.hq && <span className="hidden md:inline">·</span>}
              {customer.hq ?? (customer.channel ? <span className="md:hidden">{customer.channel}</span> : null)}
            </span>
          )}
          {chip && <span className={`${CHIP} ${CHIP_TONE[chip.tone]}`}>{chip.label}</span>}
          {master.isNew && <span className={`${FLAG} ${FLAG_TONE.new}`}>New this month</span>}
          {/* Management checks a new doctor's papers once: said only while it waits. */}
          {customer.review === "to_review" && <StatePill tone="warn">New: Management checks it</StatePill>}
          {customer.review === "to_review" && can.manage && (
            <Button small variant="primary" onClick={onReview} disabled={busy} className="h-6 px-2 text-[11px]">
              <Check className="size-3.5" /> Mark checked
            </Button>
          )}
          {customer.licenceState === "expired" && <StatePill tone="bad">Licence expired</StatePill>}
          {customer.licenceState === "soon" && <StatePill tone="warn">Licence expires soon</StatePill>}
          {work.field?.client.offList && <StatePill tone="plain">Off the field's list</StatePill>}
        </div>
        <div className="mt-2 flex flex-col gap-1 text-[12.5px] text-slate-600 md:mt-1.5 md:flex-row md:flex-wrap md:items-center md:gap-x-4 md:text-[13px]">
          <p className="order-3 flex flex-wrap items-center gap-x-1.5 md:order-none">
            <span className="text-slate-400">Specialty</span> {customer.specialty ? <b className="font-medium text-slate-800">{customer.specialty}</b> : add()}
            <span className="text-slate-300">·</span>
            <span className="text-slate-400">Hospital / clinic</span>
            {customer.worksAt && customer.worksAtId ? (
              <Link to={`/customers/${customer.worksAtId}`} state={{ from: here }} className="font-medium text-emerald-800 hover:underline">
                {customer.worksAt}
              </Link>
            ) : (
              add()
            )}
          </p>
          <p className="order-1 flex min-w-0 items-center gap-1 md:order-none">
            <MapPin className="size-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            <span className="min-w-0 truncate">{[customer.address, customer.city].filter(Boolean).join(", ") || "No address yet"}</span>
            {work.directionsHref && (
              <>
                <span className="text-slate-300">·</span>
                <a href={work.directionsHref} target="_blank" rel="noreferrer" className="shrink-0 font-semibold text-emerald-800 hover:underline">
                  Directions
                </a>
              </>
            )}
          </p>
          <p className="order-2 flex min-w-0 flex-wrap items-center gap-1 md:order-none">
            <Phone className="size-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            {customer.phone ? (
              <a href={`tel:${customer.phone.replace(/[^\d+]/g, "")}`} className="font-semibold text-slate-800 hover:text-emerald-700">
                {customer.phone}
              </a>
            ) : (
              <span className="text-slate-400">No number yet</span>
            )}
            <span className="text-slate-300">·</span>
            {customer.email ? (
              <a href={`mailto:${customer.email}`} className="inline-flex min-w-0 items-center gap-1 truncate hover:text-emerald-700">
                <Mail className="size-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                {customer.email}
              </a>
            ) : onEdit ? (
              <button type="button" onClick={onEdit} className="font-semibold text-emerald-800 hover:underline">
                Add email
              </button>
            ) : (
              <span className="text-slate-400">no email</span>
            )}
          </p>
        </div>
        <p className="mt-1 text-[11.5px] text-slate-500 md:text-[12.5px]">
          Looked after by{" "}
          {data.line.length > 0
            ? data.line.map((person, index) => (
                <span key={person.name}>
                  {index > 0 && <span className="text-slate-300"> › </span>}
                  <span className={index === 0 ? "font-semibold text-slate-700" : ""}>{person.name}</span>
                  {person.title && <span className="hidden text-slate-400 md:inline"> ({person.title})</span>}
                </span>
              ))
            : "nobody yet"}
          {sellerAlso && <span> · calls and orders: {sellerAlso}</span>}
          <span className="hidden md:inline">
            {" "}
            · added {dayLabel(manilaDay(customer.addedAt), master.month)} by {customer.addedBy}
            {customer.reviewedBy ? `, checked by ${customer.reviewedBy}` : ""}
          </span>
        </p>
        <DoctorHqsLine doctorId={customer.id} />
      </div>
      <VisitsAMonth data={data} />
    </header>
  );
}

/** The HQs he sits in (Aryan, 30 Nov: the HQ is the base): every order through him counts for the
 *  person of the HQ he sat in, whoever takes it. Management and the Admin give him another HQ or take
 *  one off. */
function DoctorHqsLine({ doctorId }: { doctorId: number }) {
  const queries = useQueryClient();
  const hqs = useQuery({
    queryKey: ["customers", doctorId, "hqs"],
    queryFn: () => api<{ hqs: DoctorHq[]; choices: { areaId: number; hq: string }[] }>(`/api/customers/${doctorId}/hqs`),
  });
  const action = useAction();
  const [adding, setAdding] = useState("");
  const data = hqs.data;
  if (!data || (data.hqs.length === 0 && data.choices.length === 0)) return null;
  const manage = data.choices.length > 0;
  const set = (areaId: number, on: boolean) =>
    void action.run(async () => {
      await api(`/api/customers/${doctorId}/hqs`, { body: { areaId, on } });
      setAdding("");
      await queries.invalidateQueries({ queryKey: ["customers", doctorId, "hqs"] });
    });
  const taken = new Set(data.hqs.map((one) => one.areaId));
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11.5px] md:text-[12.5px]">
      <span className="text-slate-500">Sits in</span>
      {data.hqs.length === 0 && <span className="text-slate-400">no HQ yet</span>}
      {data.hqs.map((one) => (
        <span key={one.areaId} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-800 ring-1 ring-indigo-200">
          {one.hq} · {one.holder ?? "vacant"}
          {one.own ? <span className="font-normal text-indigo-500">(his own)</span> : null}
          {manage && !one.own && (
            <button type="button" aria-label={`Take ${one.hq} off`} onClick={() => set(one.areaId, false)} className="text-indigo-400 hover:text-rose-600">
              ×
            </button>
          )}
        </span>
      ))}
      <span className="text-slate-400">· his orders count for the HQ he sat in</span>
      {manage && (
        <select
          aria-label="Give him another HQ"
          value={adding}
          disabled={action.busy}
          onChange={(event) => {
            setAdding(event.target.value);
            if (event.target.value) set(Number(event.target.value), true);
          }}
          className="select-arrow h-7 rounded-lg border border-slate-200 bg-white pr-7 pl-2 text-[11.5px] font-semibold text-slate-700"
        >
          <option value="">+ Another HQ</option>
          {data.choices
            .filter((one) => !taken.has(one.areaId))
            .map((one) => (
              <option key={one.areaId} value={one.areaId}>
                {one.hq}
              </option>
            ))}
        </select>
      )}
      <Problem message={action.problem?.message} />
    </div>
  );
}

/** Pips: as many as asked, the done ones filled. */
function Pips({ done, of }: { done: number; of: number }) {
  return (
    <span className="flex gap-0.5" aria-hidden="true">
      {Array.from({ length: Math.min(of, 8) }, (_, at) => (
        <i key={at} className={`inline-block size-[9px] rounded-full border-[1.5px] border-brand ${at < done ? "bg-brand" : ""}`} />
      ))}
    </span>
  );
}

const VISIT_TIERS: [1 | 2 | 3, number][] = [
  [1, 4],
  [2, 2],
  [3, 1],
];

/** Visits a month: 4 · 2 · 1 · Off on the Rx CHC's own list (Tier 1, 2, 3, as kept since), set
 *  here by whoever keeps the list; to anyone else the lists holding him, read only. */
function VisitsAMonth({ data }: { data: CustomerPage }) {
  const queries = useQueryClient();
  const action = useAction();
  const visits = data.doctor?.visits;
  if (!visits) return null;
  const mine = visits.lists.find((one) => one.mine);
  const next = visits.next ? `next ${weekDay(visits.next.day)}` : "none planned";
  async function set(tier: 1 | 2 | 3 | null) {
    const done = await action.run(() => api("/api/rx/doctors", { body: { customerId: data.customer.id, tier } }));
    if (done)
      await Promise.all([
        queries.invalidateQueries({ queryKey: ["customers", "one", data.customer.id] }),
        queries.invalidateQueries({ queryKey: ["rx"] }),
        queries.invalidateQueries({ queryKey: ["mr"] }),
      ]);
  }
  const box = "rounded-xl bg-slate-50 p-2.5 ring-1 ring-slate-200 md:w-72 md:shrink-0 md:p-3";
  if (visits.canSet)
    return (
      <div className={box}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-semibold text-slate-700 md:text-[12.5px]">Visits a month</span>
          <span className="flex gap-1 text-[12px] font-bold" role="group" aria-label="Visits a month">
            {VISIT_TIERS.map(([tier, n]) => (
              <button
                key={tier}
                type="button"
                aria-pressed={mine?.tier === tier}
                disabled={action.busy || mine?.tier === tier}
                onClick={() => void set(tier)}
                className={`grid h-7 w-8 place-items-center rounded-md ${mine?.tier === tier ? "bg-brand text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-brand"}`}
              >
                {n}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={!mine}
              disabled={action.busy || !mine}
              onClick={() => void set(null)}
              className={`grid h-7 place-items-center rounded-md px-1.5 text-[11px] font-semibold ${!mine ? "bg-slate-600 text-white" : "bg-white text-slate-500 ring-1 ring-slate-200 hover:ring-brand"}`}
            >
              Off
            </button>
          </span>
        </div>
        <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[12px] text-slate-600 md:mt-2 md:text-[12.5px]">
          {mine ? (
            <>
              <Pips done={mine.done} of={mine.visits} />
              <b className="text-slate-900">
                {count(mine.done)} of {count(mine.visits)}
              </b>{" "}
              this month
            </>
          ) : (
            <b className="text-slate-700">Not on my list</b>
          )}{" "}
          · {visits.next || mine ? next : visits.last ? `last visit ${dayLabel(visits.last, data.today)}` : "never visited"}
        </p>
        <Problem message={action.problem?.message} />
      </div>
    );
  return (
    <div className={box}>
      <span className="text-[12px] font-semibold text-slate-700 md:text-[12.5px]">Visits a month</span>
      {visits.lists.length === 0 ? (
        <p className="mt-1 text-[12px] text-slate-600">On no doctor list · {next}</p>
      ) : (
        visits.lists.map((one) => (
          <p key={one.seatId} className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px] text-slate-600">
            <Pips done={one.done} of={one.visits} />
            <b className="text-slate-900">
              {count(one.done)} of {count(one.visits)}
            </b>
            <span>{[one.hq, one.person].filter(Boolean).join(" · ") || "a list"}</span>
          </p>
        ))
      )}
      {visits.lists.length > 0 && <p className="mt-0.5 text-[12px] text-slate-500">{next}</p>}
    </div>
  );
}

/** What waits on his orders now (on hold, with Finance, an exception), his money overdue, his
 *  licence, and an ask to take him off the list: each with what to press. */
function Waits({ data, work }: { data: CustomerPage; work: Work }) {
  const queries = useQueryClient();
  const action = useAction();
  const master = data.doctor as CustomerDoctor;
  const here = `/customers/${data.customer.id}`;
  const waiting = master.orders.filter((one) => one.orderId !== null && one.status && one.status in STEP_PILL);
  const asked = work.field?.client.offAsked;
  const lines: ReactNode[] = waiting.map((one) => (
    <li key={one.code} className="flex items-center justify-between gap-3 py-1">
      <span className="min-w-0">
        <b className="text-slate-900">
          {one.code}
          {one.way === "referral" && one.patient ? ` for ${one.patient}` : ""}{" "}
          {one.status === "finance_check" ? "with Finance" : one.status === "on_hold" ? "is on hold" : "has an exception"}
        </b>{" "}
        {/* With Finance: what Finance checks; on hold or an exception: the order's amount. */}
        · {one.status === "finance_check" && one.withFinance ? "paid in advance, being checked" : peso(one.value)}
      </span>
      <Link to={`/orders/${one.orderId}`} state={{ from: here }} className="shrink-0 font-semibold text-emerald-700 hover:underline">
        Open
      </Link>
    </li>
  ));
  if (data.totals.overdue > 0)
    lines.push(
      <li key="overdue" className="flex items-center justify-between gap-3 py-1">
        <span>
          <b className="text-rose-700">Overdue {peso(data.totals.overdue)}</b> · {peso(data.totals.owed)} owed in all
        </span>
        <Link to={`/customers/${data.customer.id}/statement`} className="shrink-0 font-semibold text-emerald-700 hover:underline">
          Statement
        </Link>
      </li>,
    );
  if (data.customer.licenceState === "expired" || data.customer.licenceState === "soon")
    lines.push(
      <li key="licence" className="py-1">
        <b className="text-slate-900">{data.customer.licenceState === "expired" ? "His licence has expired" : "His licence expires soon"}</b>: ask for the new one
      </li>,
    );
  if (asked)
    lines.push(
      <li key="off" className="flex flex-wrap items-center justify-between gap-2 py-1">
        <span>
          <b className="text-slate-900">{asked.by} asked to take him off the list:</b> {asked.why}
        </span>
        {work.field?.can.answerOff && (
          <span className="flex gap-2">
            {[true, false].map((remove) => (
              <Button
                key={String(remove)}
                small
                variant={remove ? "primary" : undefined}
                disabled={action.busy}
                onClick={() =>
                  action.run(async () => {
                    await api(`/api/mr/clients/${data.customer.id}/answer-off`, { body: { remove } });
                    await queries.invalidateQueries({ queryKey: ["mr"] });
                  })
                }
              >
                {remove ? "Take off" : "Keep"}
              </Button>
            ))}
          </span>
        )}
      </li>,
    );
  if (!lines.length) return null;
  return (
    <section aria-label="What waits" className="rounded-2xl border border-amber-200 bg-amber-50/60 px-3 py-1.5 text-[12.5px] md:px-4 md:text-[13px]">
      <ul className="divide-y divide-amber-100">{lines}</ul>
      <Problem message={action.problem?.message} />
    </section>
  );
}

/** This month in four boxes: his visits (and who else came), his clinic's buying, the patients
 *  he sent, and what is not paid yet. Each figure once on the page. */
function MonthBoxes({ data }: { data: CustomerPage }) {
  const master = data.doctor as CustomerDoctor;
  const name = monthShort(master.month);
  const visits = master.visits;
  const list = visits?.lists.find((one) => one.mine) ?? visits?.lists[0];
  // On a list: its visits done of asked, and who else came. On none: the month's visits and who came.
  const others = visits && list ? visits.month.filter((one) => one.personId !== list.personId) : [];
  const came = visits ? [...new Set(visits.month.map((one) => firstName(one.person)))] : [];
  const box = "min-w-0 rounded-xl border border-slate-200 bg-white px-2.5 py-2 md:rounded-2xl md:px-4 md:py-3 md:shadow-2xs";
  const label = "flex items-center gap-1 text-[10.5px] text-slate-500 md:text-[11px] md:font-semibold";
  const value = "text-[16px] font-semibold text-slate-900 tabular-nums md:text-xl md:font-bold";
  const sub = "text-[10.5px] text-slate-500 md:text-[11px]";
  const { dispense, referral } = master.thisMonth;
  return (
    <section aria-label={`${monthLong(master.month)} so far`}>
      <p className="mb-1.5 text-[11px] font-semibold tracking-wide text-slate-500 uppercase md:hidden">{monthLong(master.month)} so far</p>
      <div className={`grid grid-cols-2 gap-1.5 md:gap-3 ${visits ? "md:grid-cols-4" : "md:grid-cols-3"}`}>
        {visits && (
          <div className={box}>
            <p className={label}>
              Visits<span className="hidden md:inline"> · {name}</span>
            </p>
            <p className={value}>{list ? `${count(list.done)} of ${count(list.visits)}` : count(visits.month.length)}</p>
            <p className={sub}>
              {!list
                ? [came.length ? `by ${came.join(", ")}` : null, visits.canSet ? "not on my list" : "on no list"].filter(Boolean).join(" · ")
                : others.length
                  ? `+ ${others
                      .slice(0, 2)
                      .map((one) => `${firstName(one.person)} came ${dayLabel(one.day, master.month)}`)
                      .join(", ")}${others.length > 2 ? ` and ${others.length - 2} more` : ""}`
                  : list.mine
                    ? "on my list"
                    : `${list.person ?? "the list"}'s list`}
            </p>
          </div>
        )}
        <div className={box}>
          <p className={label}>
            <span className={`size-2 rounded-full ${DOT.dispense}`} />
            Dispense<span className="hidden md:inline"> · {name}</span>
          </p>
          <p className={value}>
            <span className="md:hidden">{shortPeso(dispense.value)}</span>
            <span className="hidden md:inline">{peso(dispense.value)}</span>
          </p>
          <p className={sub}>
            {plural(dispense.orders, "order")} his clinic<span className="hidden md:inline"> bought</span>
          </p>
        </div>
        <div className={box}>
          <p className={label}>
            <span className={`size-2 rounded-full ${DOT.referral}`} />
            Referral<span className="hidden md:inline"> · {name}</span>
          </p>
          <p className={value}>
            <span className="md:hidden">{shortPeso(referral.value)}</span>
            <span className="hidden md:inline">{peso(referral.value)}</span>
          </p>
          <p className={sub}>
            {plural(referral.orders, "order")} · {plural(referral.patients, "patient")}
            <span className="hidden md:inline"> he sent</span>
          </p>
        </div>
        <div className={box}>
          <p className={label}>Not paid yet</p>
          <p className={`${value} ${master.money.notPaid > 0 ? "text-amber-700" : ""}`}>
            <span className="md:hidden">{shortPeso(master.money.notPaid)}</span>
            <span className="hidden md:inline">{peso(master.money.notPaid)}</span>
          </p>
          <p className={sub}>{notPaidWords(master.money)}</p>
        </div>
      </div>
    </section>
  );
}

/** His buying by month: 12 bars, his clinic's (teal) under his patients' (blue), this month
 *  marked; a press shows that month's orders. The 12 months' figures once, under the title. */
function BuyingByMonth({ master, picked, onPick }: { master: CustomerDoctor; picked: string | null; onPick: (month: string) => void }) {
  const top = Math.max(1, ...master.months.map((row) => row.dispense + row.referral));
  const { dispense, referral } = master.year;
  const whole = dispense.value + referral.value;
  return (
    <section className={`${CARD} p-3 md:p-4`} aria-labelledby="buying">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="buying" className="text-[14px] font-semibold text-slate-900 md:text-[15px]">
          His buying by month
        </h2>
        <span className="text-[11px] text-slate-500 md:text-[12px]">
          12 months <b className="text-slate-800">{peso(whole)}</b>
          <span className="hidden md:inline">
            {" "}
            · <span className="text-teal-700">●</span> his clinic {peso(dispense.value)} ({plural(dispense.orders, "order")}) ·{" "}
            <span className="text-emerald-700">●</span> patients he sent {peso(referral.value)} ({plural(referral.orders, "order")},{" "}
            {plural(referral.patients, "patient")})
          </span>
        </span>
      </div>
      <div className="mt-2 flex h-24 items-end gap-1 border-b border-slate-200 md:mt-3 md:h-32 md:gap-2">
        {master.months.map((row) => {
          const sum = row.dispense + row.referral;
          const current = row.month === master.month;
          return (
            <button
              key={row.month}
              type="button"
              disabled={sum === 0}
              onClick={() => onPick(row.month)}
              aria-pressed={picked === row.month}
              title={`${monthLong(row.month)}: his clinic ${peso(row.dispense)}, patients he sent ${peso(row.referral)}`}
              className={`flex h-full flex-1 flex-col justify-end ${current ? "ring-2 ring-brand/30" : ""} ${picked === row.month ? "bg-brand-tint" : ""} ${sum ? "cursor-pointer hover:opacity-80" : "cursor-default"}`}
            >
              {sum === 0 ? (
                <span className="h-px bg-slate-200" />
              ) : (
                <>
                  <span className="bg-emerald-600" style={{ height: `${(row.referral / top) * 100}%` }} />
                  <span className="bg-teal-600" style={{ height: `${(row.dispense / top) * 100}%` }} />
                </>
              )}
            </button>
          );
        })}
      </div>
      <div className="mt-1 grid grid-cols-12 gap-1 text-center text-[9px] text-slate-400 md:gap-2 md:text-[11px]">
        {master.months.map((row) => (
          <span key={row.month} className={row.month === master.month ? "font-bold text-slate-700" : ""}>
            <span className="md:hidden">{monthShort(row.month).slice(0, 1)}</span>
            <span className="hidden md:inline">
              {monthShort(row.month)}
              {row.month === master.month ? ` ${shortPeso(row.dispense + row.referral)}` : ""}
            </span>
          </span>
        ))}
      </div>
      <p className="mt-2 text-[12px] text-slate-600 md:hidden">
        <span className="text-teal-700">●</span> His clinic <b>{shortPeso(dispense.value)}</b> · {plural(dispense.orders, "order")} &nbsp;
        <span className="text-emerald-700">●</span> Patients he sent <b>{shortPeso(referral.value)}</b> · {plural(referral.orders, "order")},{" "}
        {plural(referral.patients, "patient")}
      </p>
      <p className="mt-1 text-[11.5px] text-slate-500 md:text-[12px]">{buysWords(master)}</p>
    </section>
  );
}

const SHOWN = 6;

/** His orders in one list, newest first, with a switch for the way: All · His clinic · Patients he
 *  sent (· Another source, when there is one); the cancelled apart, never counted. A row opens its
 *  order. */
function Orders({ data, month, onClearMonth, onNew }: { data: CustomerPage; month: string | null; onClearMonth: () => void; onNew?: () => void }) {
  const master = data.doctor as CustomerDoctor;
  const here = `/customers/${data.customer.id}`;
  const open = useOpenOnPress();
  const [way, setWay] = useState<"all" | DoctorOrderRow["way"]>("all");
  const [all, setAll] = useState(false);
  const [cancelledOpen, setCancelledOpen] = useState(false);
  const inMonth = month ? master.orders.filter((one) => one.day.startsWith(month)) : master.orders;
  const counts = {
    all: inMonth.length,
    dispense: inMonth.filter((one) => one.way === "dispense").length,
    referral: inMonth.filter((one) => one.way === "referral").length,
    other: inMonth.filter((one) => one.way === "other").length,
  };
  const shown = way === "all" ? inMonth : inMonth.filter((one) => one.way === way);
  const rows = all ? shown : shown.slice(0, SHOWN);
  const switches: ["all" | DoctorOrderRow["way"], string, string][] = [
    ["all", "All", "All"],
    ["dispense", "His clinic", "His clinic"],
    ["referral", "Patients", "Patients he sent"],
    ...(counts.other ? ([["other", "Other", "Another source"]] as ["other", string, string][]) : []),
  ];
  const several = master.hqs.length > 1;
  const sub = (one: DoctorOrderRow) => [forWords(one), several ? one.hq : null].filter(Boolean).join(" · ");
  const wayWord = (one: DoctorOrderRow) => (one.way === "dispense" ? "Dispense" : one.way === "referral" ? "Referral" : (one.source ?? "No source"));
  const step = (one: DoctorOrderRow) =>
    one.status && STEP_PILL[one.status] ? (
      <span className={`rounded-full px-1.5 text-[10.5px] font-semibold md:px-2 md:text-[11px] ${STEP_PILL[one.status]}`}>{one.step}</span>
    ) : (
      <span className="text-slate-600">{one.step}</span>
    );
  const money = (one: DoctorOrderRow) => {
    const said = moneyWord(one);
    return said ? <span className={said.tone}>{said.word}</span> : null;
  };
  const opens = (one: DoctorOrderRow) => (one.orderId ? `/orders/${one.orderId}` : null);
  return (
    <section id="orders" className={`${CARD} scroll-mt-24`} aria-labelledby="orders-title">
      <div className="flex items-center justify-between gap-2 px-3 pt-3 md:px-4">
        <h2 id="orders-title" className="text-[14px] font-semibold text-slate-900 md:text-[15px]">
          Orders{month ? ` · ${monthLong(month)}` : ""}
        </h2>
        <div className="flex items-center gap-3">
          {month && (
            <button type="button" onClick={onClearMonth} className="text-[11.5px] font-semibold text-slate-500 hover:text-slate-800">
              All months
            </button>
          )}
          {onNew && (
            <button type="button" onClick={onNew} className="text-[11.5px] font-semibold text-emerald-700 hover:underline md:text-[12px]">
              New order
            </button>
          )}
        </div>
      </div>
      <div role="tablist" aria-label="The way" className="mx-3 mt-2 flex rounded-lg bg-slate-100 p-0.5 text-[11.5px] font-semibold md:mx-4 md:inline-flex md:text-[12px]">
        {switches.map(([key, short, wide]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={way === key}
            aria-label={`${wide} ${counts[key]}`}
            onClick={() => setWay(key)}
            className={`flex-1 rounded-md px-2 py-1 text-center md:flex-none md:px-3 ${way === key ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500 hover:text-slate-800"}`}
          >
            <span className="md:hidden">{short}</span>
            <span className="hidden md:inline">{wide}</span> {count(counts[key])}
          </button>
        ))}
      </div>
      {several && (
        <p className="mx-3 mt-2 text-[11.5px] text-slate-500 md:mx-4">
          Through {master.hqs.map((one) => `${one.hq ?? one.person ?? "no HQ"} ${peso(one.value)} (${plural(one.orders, "order")})`).join(" · ")}
        </p>
      )}
      {rows.length === 0 ? (
        <p className="px-3 py-4 text-[12.5px] text-slate-500 md:px-4">
          {master.orders.length ? "No order of this way here." : "No order through him in the 12 months yet."}
        </p>
      ) : (
        <>
          {/* A phone: two lines an order, the whole line opens it. */}
          <ul className="mt-1 divide-y divide-slate-100 text-[12px] md:hidden">
            {rows.map((one) => {
              const to = opens(one);
              const body = (
                <>
                  <div className="flex justify-between gap-2">
                    <b className="text-slate-900">
                      {one.code} · {dayLabel(one.day, master.month)}
                    </b>
                    <b className="text-slate-900 tabular-nums">{peso(one.value)}</b>
                  </div>
                  <div className="flex justify-between gap-2 text-slate-500">
                    <span className="min-w-0">
                      <span className={WAY_TEXT[one.way]}>●</span> {one.way === "dispense" ? "His clinic · " : ""}
                      {sub(one)}
                    </span>
                    <span className="shrink-0 text-right text-[10.5px] font-semibold">
                      {one.status && STEP_PILL[one.status] ? step(one) : (money(one) ?? step(one))}
                    </span>
                  </div>
                </>
              );
              return (
                <li key={one.code}>
                  {to ? (
                    <Link to={to} state={{ from: here }} className="block px-3 py-2 hover:bg-slate-50">
                      {body}
                    </Link>
                  ) : (
                    <div className="px-3 py-2">{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
          {/* A computer: one row an order, its way, for whom, amount, step and money. */}
          <table className="mt-2 hidden w-full text-[12.5px] md:table">
            <thead>
              <tr className="border-y border-slate-100 bg-slate-50/60 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                <th className="px-4 py-2">Order</th>
                <th className="px-3 py-2">Way</th>
                <th className="px-3 py-2">For</th>
                <th className="px-3 py-2 text-right">Amount</th>
                <th className="px-3 py-2">Step</th>
                <th className="px-4 py-2">Money</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((one) => {
                const to = opens(one);
                return (
                  // The whole row opens the order; the patient's name opens the patient.
                  <tr key={one.code} onClick={to ? open(to) : undefined} className={to ? "cursor-pointer hover:bg-slate-50" : ""}>
                    <td className="px-4 py-2 whitespace-nowrap">
                      {to ? (
                        <Link to={to} state={{ from: here }} className="font-semibold text-slate-900 hover:text-emerald-700">
                          {one.code}
                        </Link>
                      ) : (
                        <b>{one.code}</b>
                      )}{" "}
                      · {dayLabel(one.day, master.month)}
                    </td>
                    <td className={`px-3 py-2 whitespace-nowrap ${WAY_TEXT[one.way]}`}>● {wayWord(one)}</td>
                    <td className="px-3 py-2">
                      {one.patientId && one.patient ? (
                        <Link to={`/customers/${one.patientId}`} state={{ from: here }} className="hover:underline">
                          {sub(one)}
                        </Link>
                      ) : (
                        sub(one)
                      )}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{peso(one.value)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{step(one)}</td>
                    <td className="px-4 py-2">{money(one)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
      <div className="flex flex-wrap items-center justify-center gap-x-2 border-t border-slate-100 px-3 py-2 text-center text-[12px] font-semibold md:px-4">
        {shown.length > SHOWN && (
          <button type="button" onClick={() => setAll(!all)} className="text-emerald-700 hover:underline">
            {all ? "Fewer" : `All ${plural(shown.length, "order")}`}
          </button>
        )}
        {master.cancelled.length > 0 && (
          <button type="button" onClick={() => setCancelledOpen(!cancelledOpen)} className="text-slate-500 hover:text-slate-800">
            {shown.length > SHOWN && "· "}Cancelled {count(master.cancelled.length)}, not counted
          </button>
        )}
        {master.older.orders > 0 && (
          <span className="font-normal text-slate-500">
            · {plural(master.older.orders, "order")} ({peso(master.older.value)}) before {dayLabel(master.since, master.month)}, not counted
          </span>
        )}
      </div>
      {cancelledOpen && (
        <ul className="divide-y divide-slate-100 border-t border-slate-100 text-[12px] opacity-80">
          {master.cancelled.map((one) => (
            <li key={one.code}>
              <Link to={`/orders/${one.orderId}`} state={{ from: here }} className="flex justify-between gap-2 px-3 py-2 hover:bg-slate-50 md:px-4">
                <span>
                  <b className="text-slate-800">{one.code}</b> · {dayLabel(one.day, master.month)} · {one.way === "dispense" ? "his clinic" : (one.patient ?? "another source")}
                </span>
                <span className="text-slate-500 tabular-nums line-through">{peso(one.value)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type SentPatient = {
  key: string;
  patientId: number | null;
  name: string;
  orders: DoctorOrderRow[];
  value: number;
  last: string | null;
  pending: number;
  letter: string | null;
  dueOn: string | null;
  notInvoiced: boolean;
  case: CustomerDoctor["pap"][number] | null;
};

/** The patients he sent, each once (12 months): their orders and what is owed, their letter; a
 *  patient whose guarantee-letter case names him and who has no order yet shows too. */
export function patientsOf(master: CustomerDoctor): SentPatient[] {
  const byKey = new Map<string, SentPatient>();
  const keyOf = (patientId: number | null, name: string | null, fallback: string) =>
    patientId !== null ? `id:${patientId}` : name ? `name:${name.toLowerCase()}` : fallback;
  for (const one of master.orders.filter((order) => order.way === "referral")) {
    const key = keyOf(one.patientId, one.patient, one.code);
    const at = byKey.get(key) ?? {
      key,
      patientId: one.patientId,
      name: one.patient ?? "A patient",
      orders: [],
      value: 0,
      last: null,
      pending: 0,
      letter: null,
      dueOn: null,
      notInvoiced: false,
      case: null,
    };
    at.orders.push(one);
    at.value += one.value;
    if (!at.last || one.day > at.last) at.last = one.day;
    if (!one.withFinance) at.pending += one.pending;
    if (one.letter) at.letter = one.agency ? `${one.agency} letter` : "letter";
    if (one.letter && one.pending > 0 && one.dueOn) at.dueOn = one.dueOn;
    if (one.orderId !== null && !one.invoiced) at.notInvoiced = true;
    byKey.set(key, at);
  }
  for (const one of master.pap) {
    const key = keyOf(one.patientId, one.patient, `case:${one.id}`);
    const at = byKey.get(key);
    if (at) {
      at.case = one;
      at.letter ??= one.agency ? `${one.agency} letter` : "letter";
    } else
      byKey.set(key, {
        key,
        patientId: one.patientId,
        name: one.patient,
        orders: [],
        value: 0,
        last: null,
        pending: 0,
        letter: one.agency ? `${one.agency} letter` : "letter",
        dueOn: null,
        notInvoiced: false,
        case: one,
      });
  }
  return [...byKey.values()].sort((a, b) => b.pending - a.pending || (b.last ?? "").localeCompare(a.last ?? ""));
}

/** The patients he sent: one line each, opening the patient. */
function PatientsSent({ data }: { data: CustomerPage }) {
  const master = data.doctor as CustomerDoctor;
  const here = `/customers/${data.customer.id}`;
  const patients = patientsOf(master);
  const [all, setAll] = useState(false);
  const shown = all ? patients : patients.slice(0, SHOWN);
  const words = (one: SentPatient) => {
    if (!one.orders.length)
      return one.case?.state === "lost"
        ? "letter case closed, no order"
        : one.case?.letterOn
          ? `letter in ${dayLabel(one.case.letterOn, master.month)} · no order yet`
          : one.case?.appliedOn
            ? `letter applied ${dayLabel(one.case.appliedOn, master.month)} · no order yet`
            : "letter asked · no order yet";
    const said = [
      `${plural(one.orders.length, "order")} ${peso(one.value)}`,
      one.last ? (one.orders.length > 1 ? `last ${dayLabel(one.last, master.month)}` : dayLabel(one.last, master.month)) : null,
    ];
    return said.filter(Boolean).join(" · ");
  };
  const owed = (one: SentPatient) =>
    !one.orders.length ? null : one.pending > 0 ? (
      <span className="font-semibold text-amber-700">
        {one.letter ? `agency owes ${peso(one.pending)}` : `${peso(one.pending)} not paid yet`}
        {one.letter && one.dueOn ? ` by ${dayLabel(one.dueOn, master.month)}` : ""}
      </span>
    ) : one.notInvoiced ? (
      <span>not invoiced yet</span>
    ) : one.orders.every((order) => order.orderId !== null || order.invoiced) ? (
      <span>paid</span>
    ) : null;
  return (
    <section className={CARD} aria-labelledby="sent-title">
      <div className="flex items-baseline justify-between px-3 pt-3 md:px-4">
        <h2 id="sent-title" className="text-[14px] font-semibold text-slate-900 md:text-[15px]">
          Patients he sent · {count(patients.length)}
        </h2>
        {/* His PAP patients as My doctors' bar counts them: the letter cases naming him. */}
        <span className="text-[11px] text-slate-500 md:text-[11.5px]">
          12 months{master.pap.length > 0 && <b className="font-semibold text-pink-800"> · {plural(master.pap.length, "PAP patient")}</b>}
        </span>
      </div>
      {patients.length === 0 ? (
        <p className="px-3 py-3 text-[12.5px] text-slate-500 md:px-4">
          No patient sent in the 12 months. An order naming him as the doctor who sent the patient shows here, with its money.
        </p>
      ) : (
        <ul className="mt-1 divide-y divide-slate-100 text-[12px] md:text-[12.5px]">
          {shown.map((one) => {
            const body = (
              <>
                <div className="flex justify-between gap-2">
                  <b className="min-w-0 break-words text-slate-900">{one.name}</b>
                  {one.letter && <span className={`${FLAG} ${FLAG_TONE.pap}`}>{one.letter}</span>}
                </div>
                <p className="text-slate-500">
                  {words(one)}
                  {owed(one) && <> · {owed(one)}</>}
                </p>
              </>
            );
            const to = one.patientId ? `/customers/${one.patientId}` : one.case?.opens ? `/leads/${one.case.id}` : null;
            return (
              <li key={one.key}>
                {to ? (
                  <Link to={to} state={{ from: here }} className="block px-3 py-2 hover:bg-slate-50 md:px-4">
                    {body}
                  </Link>
                ) : (
                  <div className="px-3 py-2 md:px-4">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {patients.length > SHOWN && (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className="block w-full border-t border-slate-100 px-3 py-2 text-center text-[12px] font-semibold text-emerald-700 hover:underline"
        >
          {all ? "Fewer" : `All ${count(patients.length)} patients`}
        </button>
      )}
    </section>
  );
}

const OUTCOME_SHORT: Record<string, string> = { business: "Business", opportunity: "Opportunity", follow_up: "Follow-up", none: "No business" };

type Moment = { key: string; at: string; node: ReactNode };

/** His visits and phone calls in one line of time, the planned ones on top; under it the samples
 *  and gifts given him, his best day and time and his place. */
function Timeline({ data, work }: { data: CustomerPage; work: Work }) {
  const master = data.doctor as CustomerDoctor;
  const visits = master.visits;
  const calls = data.calls?.rows ?? [];
  const [all, setAll] = useState(false);
  if (!visits && !calls.length && !work.can.call) return null;
  const client: ClientPage["client"] | undefined = work.field?.client;
  const moments: Moment[] = [
    ...(visits?.rows ?? []).map((one) => {
      const planned = one.status === "planned";
      const said = [
        one.meeting ? (MEETING_WORDS[one.meeting as keyof typeof MEETING_WORDS] ?? one.meeting) : null,
        one.outcome ? (OUTCOME_SHORT[one.outcome] ?? one.outcome) : null,
      ].filter(Boolean);
      const what = one.objectives.map((key) => OBJECTIVE_WORDS[key as keyof typeof OBJECTIVE_WORDS] ?? key).join(", ");
      return {
        key: `v${one.id}`,
        at: `${one.day} 12:00`,
        node: (
          <Link to={`/visits/${one.id}`} className="block hover:text-sky-800">
            <b className={planned ? "text-brand" : "text-slate-900"}>
              {weekDay(one.day)} · {planned ? (one.day >= data.today ? "planned" : "planned, not done") : one.status === "done" ? "visit" : `visit ${one.status}`}
            </b>{" "}
            {said.length > 0 && <span className={`${FLAG} ${FLAG_TONE.grey}`}>{said.join(" · ")}</span>}
            <span className="block text-slate-500">
              {[one.person, what || null, one.note ? `“${one.note}”` : null, ...one.orders.map((order) => `order ${order.code}`)].filter(Boolean).join(" · ")}
              {planned && <span className="font-semibold text-emerald-700"> · Open</span>}
            </span>
          </Link>
        ),
      };
    }),
    ...calls.map((one) => ({
      key: `c${one.id}`,
      at: one.at,
      node: (
        <div>
          <b className="text-slate-900">{weekDay(one.at.slice(0, 10))} · phone call</b>{" "}
          <span className={`${FLAG} ${FLAG_TONE.grey}`}>{PHONE_OUTCOME_WORDS[one.outcome] ?? one.outcome}</span>
          <span className="block text-slate-500">
            {[one.person, one.note ? `“${one.note}”` : null, one.nextOn ? `call again ${weekDay(one.nextOn)}` : null].filter(Boolean).join(" · ")}
          </span>
        </div>
      ),
    })),
  ].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  const shown = all ? moments : moments.slice(0, SHOWN);
  const best = client ? [client.prefDays.map((key) => DAY_WORDS[key as keyof typeof DAY_WORDS] ?? key).join(", "), client.prefTime].filter(Boolean).join(" · ") : "";
  const samples = visits?.samples ?? [];
  return (
    <section className={CARD} aria-labelledby="timeline-title">
      <div className="flex items-baseline justify-between gap-2 px-3 pt-3 md:px-4">
        <h2 id="timeline-title" className="text-[14px] font-semibold text-slate-900 md:text-[15px]">
          {visits ? "Visits and phone calls" : "Phone calls"}
        </h2>
        <span className="flex gap-3 text-[11.5px] font-semibold md:text-[12px]">
          {work.can.visit && (
            <button type="button" onClick={() => work.run("visit")} className="text-emerald-700 hover:underline">
              Plan a visit
            </button>
          )}
          {!work.can.visit && work.can.call && (
            <button type="button" onClick={() => work.run("call")} className="text-emerald-700 hover:underline">
              Log a phone call
            </button>
          )}
        </span>
      </div>
      {moments.length === 0 ? (
        <p className="px-3 py-3 text-[12.5px] text-slate-500 md:px-4">{visits ? "Never visited or called yet." : "No call logged with him yet."}</p>
      ) : (
        <ol className="mt-1 px-3 pb-3 text-[12px] md:px-4 md:text-[12.5px]">
          {shown.map((one, index) => (
            <li
              key={one.key}
              className={`border-l-2 pl-3 ${index < shown.length - 1 ? "pb-2" : ""} ${one.key.startsWith("v") && one.at.slice(0, 10) >= data.today ? "border-dashed border-brand/40" : "border-slate-200"}`}
            >
              {one.node}
            </li>
          ))}
        </ol>
      )}
      {moments.length > SHOWN && (
        <button type="button" onClick={() => setAll(!all)} className="block w-full border-t border-slate-100 px-3 py-2 text-center text-[12px] font-semibold text-emerald-700 hover:underline">
          {all ? "Fewer" : `All ${count(moments.length)}`}
        </button>
      )}
      {visits && (
        <p id="samples" className="scroll-mt-24 border-t border-slate-100 px-3 py-2 text-[11.5px] text-slate-500 md:px-4 md:text-[12px]">
          <Gift className="mr-1 inline size-3.5 align-[-2px]" aria-hidden="true" />
          Samples & gifts:{" "}
          {samples.length
            ? samples
                .map((one) => `${one.medicine} ×${count(one.qty)}${one.kind === "gifts" ? " (gift)" : ""}, ${dayLabel(one.day, master.month)}, ${one.person}`)
                .join("; ")
            : "none given yet (given at a visit)"}
          {client && (
            <>
              {" "}
              · best day and time: {best || "not set"} · place: {client.pin ? "pinned" : "not pinned"}
            </>
          )}
        </p>
      )}
    </section>
  );
}

/** One folded part: its title and a short summary, the part itself a press away. */
function Fold({ title, summary, children }: { title: string; summary?: string; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5 text-[13px] md:px-4 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <b className="text-slate-900">{title}</b>
          {summary && <span className="text-slate-500"> · {summary}</span>}
        </span>
        <ChevronDown className="size-4 shrink-0 text-slate-400 transition group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="px-2 pb-3 md:px-3">{children}</div>
    </details>
  );
}

/** His details and papers: the CRM's details, the field's (best day and time, his firm, his
 *  qualification…), and every file about him. */
function DetailsFold({ data, field }: { data: CustomerPage; field: ClientPage | undefined }) {
  const me = useMe().data;
  const files = useQuery({
    queryKey: ["customers", "files", data.customer.id],
    queryFn: () => api<{ files: unknown[] }>(`/api/customers/${data.customer.id}/files`),
  });
  const c = field?.client;
  const rows: [string, string | null][] = c
    ? [
        ["Best day and time", [c.prefDays.map((key) => DAY_WORDS[key as keyof typeof DAY_WORDS] ?? key).join(", "), c.prefTime].filter(Boolean).join(" · ") || null],
        ["Place", c.pin ? "Pinned (from a check-in)" : "Not pinned yet"],
        ["Firm (the pharmacy that serves him)", c.firmName],
        ["Qualification", [c.qualification, c.dispensing === null ? null : c.dispensing ? "Dispensing" : "Non-dispensing"].filter(Boolean).join(" · ") || null],
        ["Contact person", c.contactPerson],
        ["Zone", c.zone],
      ]
    : [];
  return (
    <Fold title="Details and papers" summary={[data.customer.code, files.data ? plural(files.data.files.length, "file") : null].filter(Boolean).join(" · ")}>
      <div className="flex flex-col gap-3">
        <Details data={data} />
        {rows.some(([, value]) => value) && (
          <dl className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm shadow-sm">
            {rows
              .filter(([, value]) => value)
              .map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 border-b border-slate-100 py-2 last:border-b-0">
                  <dt className="shrink-0 text-slate-500">{label}</dt>
                  <dd className="min-w-0 text-right font-medium break-words text-slate-900">{value}</dd>
                </div>
              ))}
          </dl>
        )}
        <FilesPanel customerId={data.customer.id} kind={data.customer.kind} canAdd={data.can.add && !lookingOnly(me)} />
      </div>
    </Fold>
  );
}

/** "Order ▾": which way, asked once, each through today's forms with the Source set for you. */
function OrderSheet({ data, me, onClose }: { data: CustomerPage; me: Me | null | undefined; onClose: () => void }) {
  const { customer } = data;
  const here = `/customers/${customer.id}`;
  const source = (name: string) => `&source=${encodeURIComponent(name)}`;
  const handsOver = hasPap(me) && HAND_OVER.includes(me?.role ?? "") && me?.channel?.code !== "PAP";
  const ways: { key: string; dot: ReactNode; title: string; words: string; to: string }[] = [
    {
      key: "clinic",
      dot: <span className={`mt-1 size-2.5 shrink-0 rounded-full ${DOT.dispense}`} />,
      title: "His clinic buys",
      words: "Doctor dispense · he is the customer · starts from his last order",
      to: `/orders/new?customer=${customer.id}${source("Doctor order")}`,
    },
    {
      key: "patient",
      dot: <span className={`mt-1 size-2.5 shrink-0 rounded-full ${DOT.referral}`} />,
      title: "A patient he sent",
      words: `Doctor referral · pick or add the patient; ${customer.name} is named on it`,
      to: `/orders/new?doctor=${customer.id}${source("Patient order referred by doctor")}`,
    },
    ...(handsOver
      ? [
          {
            key: "letter",
            dot: <HeartHandshake className="mt-0.5 size-4 shrink-0 text-rose-600" aria-hidden="true" />,
            title: "A patient with a guarantee letter",
            words: `Hand to PAP, with ${customer.name} as the doctor who sent him`,
            to: `/orders/new?doctor=${customer.id}&pap=1`,
          },
        ]
      : []),
  ];
  return (
    <Dialog title={`New order with ${customer.name}`} sub="The order's Source is set for you" onClose={onClose}>
      <ul className="-mx-1 divide-y divide-slate-100 text-[13px]">
        {ways.map((one) => (
          <li key={one.key}>
            <Link to={one.to} state={{ from: here }} className="flex items-start gap-3 rounded-lg px-2 py-3 hover:bg-slate-50">
              {one.dot}
              <span>
                <b className="text-slate-900">{one.title}</b>
                <span className="block text-[12px] text-slate-500">{one.words}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

/** A doctor's field details (best day and time, his firm, qualification…): his visits a month is
 *  set on his head, and a doctor is asked no visit class (29 Nov, the doctor master). */
function FieldDetailsDialog({ data, onClose }: { data: ClientPage; onClose: () => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const c = data.client;
  const [input, setInput] = useState<Omit<FieldProfile, "category">>({
    dispensing: c.dispensing,
    qualification: c.qualification,
    gender: c.gender,
    hospitalType: null,
    hospitalClass: null,
    firmType: null,
    contactPerson: c.contactPerson,
    zone: c.zone,
    prefDays: c.prefDays,
    prefTime: c.prefTime,
    firmId: c.firmId,
    // Kept as it is: a doctor's visits a month is his list's.
    visitsAMonth: c.visitsAMonth,
  });
  const firms = useQuery({
    queryKey: ["mr", "clients", "firm", "pick"],
    queryFn: () => api<{ id: number; name: string }[]>("/api/mr/clients/pick?kind=firm"),
  });
  const patch = (next: Partial<typeof input>) => setInput((all) => ({ ...all, ...next }));
  const text = (key: "qualification" | "contactPerson" | "zone" | "prefTime", label: string, placeholder?: string) => (
    <Label text={label} error={action.at(key)}>
      <input className={FIELD} value={input[key] ?? ""} placeholder={placeholder} onChange={(event) => patch({ [key]: event.target.value })} />
    </Label>
  );
  async function submit(event: FormEvent) {
    event.preventDefault();
    const done = await action.run(() => api(`/api/mr/clients/${c.id}/profile`, { body: input }));
    if (done) {
      await queries.invalidateQueries({ queryKey: ["mr"] });
      onClose();
    }
  }
  return (
    <Dialog title={`${c.name}: field details`} sub="His name, number, address and papers are under Edit details." onClose={onClose} busy={action.busy} wide>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <Label text="Best days">
          <Choices options={DAYS.map((key) => ({ key, label: DAY_WORDS[key] }))} value={input.prefDays as (typeof DAYS)[number][]} onChange={(next) => patch({ prefDays: next })} many />
        </Label>
        {text("prefTime", "Best time", "9–11 AM")}
        <Label text="Firm (the pharmacy that serves him)" error={action.at("firmId")}>
          <select className={FIELD} value={input.firmId ?? ""} onChange={(event) => patch({ firmId: Number(event.target.value) || null })}>
            <option value="">—</option>
            {(firms.data ?? []).map((one) => (
              <option key={one.id} value={one.id}>
                {one.name}
              </option>
            ))}
          </select>
        </Label>
        {text("qualification", "Qualification")}
        <Label text="Dispensing">
          <Choices
            options={[
              { key: "yes", label: "Dispensing" },
              { key: "no", label: "Non-dispensing" },
            ]}
            value={input.dispensing === null ? [] : [input.dispensing ? "yes" : "no"]}
            onChange={(next) => patch({ dispensing: next[0] ? next[0] === "yes" : null })}
          />
        </Label>
        <Label text="Gender">
          <select className={FIELD} value={input.gender ?? ""} onChange={(event) => patch({ gender: (event.target.value || null) as FieldProfile["gender"] })}>
            <option value="">Select gender</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
            <option value="other">Other</option>
          </select>
        </Label>
        {text("contactPerson", "Contact person")}
        {text("zone", "Zone (region)", "Region III")}
        <div className="sm:col-span-2">
          <Problem message={action.general(["firmId", "qualification", "contactPerson", "zone", "prefDays", "prefTime"])} />
          <Button type="submit" variant="primary" className="mt-2 w-full" disabled={action.busy}>
            {action.busy ? "Saving…" : "Save"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Asking the team lead to take him off the field's lists (nothing is erased). */
function AskOffDialog({ clientId, onClose }: { clientId: number; onClose: () => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const [why, setWhy] = useState("");
  return (
    <Dialog title="Ask to take him off the list" sub="Nothing is erased: he, his orders and visits stay in the CRM." onClose={onClose} busy={action.busy}>
      <div className="flex flex-col gap-3">
        <Label text="Why *" error={action.at("why")}>
          <input className={FIELD} value={why} onChange={(event) => setWhy(event.target.value)} placeholder="Moved away, retired, not our customer…" />
        </Label>
        <Problem message={action.general(["why"])} />
        <Button
          variant="primary"
          disabled={action.busy || !why.trim()}
          onClick={() =>
            action.run(async () => {
              await api(`/api/mr/clients/${clientId}/ask-off`, { body: { why } });
              await queries.invalidateQueries({ queryKey: ["mr"] });
              onClose();
            })
          }
        >
          Send to my team lead
        </Button>
      </div>
    </Dialog>
  );
}
