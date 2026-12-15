// An Rx CHC's doctors (Rx CHC Play Book): their doctor list in three tiers (as long as their work) with the month's
// visits done against due, each doctor's light, and the doctors of the area not on the list yet
// (put one in a tier with a click). The Home shows the PAP applications (PapLine, PapSheet); today's
// route is My day's (sellers/rx-route.tsx).
//
// 29 Nov (the designer's My doctors, Aryan's "count both", the walks): "To chase" at the top, the
// doctors who ordered last month and not yet this month (Javed's Doctors card's list, for his HQ);
// each doctor's referral and dispense money this month, the very figures of My prescriptions'
// lists (joined by the doctor's record); a tier tile opens that tier (?tier=, the Home's tier links
// too); the light says what it is about, orders ("On track" stood beside "never visited" and read
// like visits); a doctor's last order and refill count the patients he sent (/api/rx/day).
//
// 29 Nov, later (Aryan: "My doctors and My prescriptions: why two separate pages?"): one page. An
// Rx CHC switches between Doctors (all of the above) and Prescriptions (what My prescriptions
// showed, the same figures); on each doctor's row his month by way says what is not paid yet, and a
// way pressed opens his orders on it (the patients he sent among them).
//
// 29 Nov, night (the doctor master Aryan saw, built): the Doctors part is one list, a bar a doctor
// (/api/rx/doctors/list): on his list or bought through his HQ in 12 months. Each bar: name, PRC,
// hospital (or "add hospital"), town; visits x of his visits a month, last and next; this month's
// dispense (his clinic) and referral (the patients he sent); the 12 months; how he buys now; the
// flags only when true (refill due, buying dropped, not paid yet, with Finance, PAP patients, New);
// on a computer his last six months in small bars. The whole bar opens the doctor's page; a long
// press on a phone gives Visit, Call and his visits a month. The tier tiles, the two lists, To chase
// and the ways' windows fold into it: the summary on top and the parts (To see, Refill due, Buying
// dropped, Not paid yet, New, Not on my list) each with its count, which is always its list. "Tier"
// is never said: his visits a month (4, 2 or once), kept on the seat's list as before.

import { hasPap } from "../menus";
import type { CustomerDetail, CustomerList, RxBuyWay, RxDay, RxDoctorBar, RxDoctorChip, RxDoctorList, RxField } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, HeartHandshake, Phone, Search, UserPlus } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import { exactPeso, shortPeso } from "../ceo";
import { CustomerDialog } from "../customers/dialog";
import { EmptyState } from "../no-results";
import { History } from "../team/headquarters";
import { CARD, Dialog, dayLabel, PageHead, PageState, Problem, peso, Tabs, useAction, useOpenOnPress } from "../ui";
import { MyPrescriptions } from "./rx-business";
// /api/rx/day's one cache (the Home's PAP line) and the visits a month's words are My day's shared
// file's (one route for My day and the Home, 29 Nov).
import { perMonthWords, useRxDay } from "./rx-route";

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-PH")} ${n === 1 ? one : many}`;

/** The guarantee-letter patients in one line on the Home (29 Nov, the designer's Home; walk-mr2 #13:
 *  "PAP applications · 3 approved" opened nothing): pressed anywhere, the sheet of each case. */
export function PapLine() {
  const query = useRxDay();
  const [open, setOpen] = useState(false);
  const me = useMe().data;
  const pap = query.data?.pap;
  // A company without PAP (our control panel's switch) has no guarantee-letter line here.
  if (!pap || !hasPap(me)) return null;
  const owed = pap.owed ?? 0;
  return (
    <>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the Open button inside is the keyboard's way. */}
      <div onClick={() => setOpen(true)} className="flex cursor-pointer items-start gap-3 px-4 py-3 hover:bg-slate-50">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-rose-50 text-rose-600" aria-hidden="true">
          <HeartHandshake className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-slate-900">PAP applications</span>
          <span className="block text-[13px] text-slate-600">
            <b className="text-slate-900 tabular-nums">{pap.approved}</b> approved this month · <b className="text-slate-900 tabular-nums">{pap.pending}</b>{" "}
            without a letter yet{owed > 0 ? " · agencies owe " : ""}
            {owed > 0 && (
              <b className="text-slate-900 tabular-nums" title={peso(owed)}>
                {peso(owed)}
              </b>
            )}
          </span>
        </span>
        <button type="button" onClick={() => setOpen(true)} className="shrink-0 text-xs font-semibold text-emerald-700 hover:underline">
          Open
        </button>
      </div>
      {open && <PapSheet pap={pap} onClose={() => setOpen(false)} />}
    </>
  );
}

const AGENCY: Record<string, string> = { dswd: "DSWD", pcso: "PCSO", ovp: "OVP", op: "OP" };

/** Each guarantee-letter patient he handed to PAP (29 Nov, the designer's sheet): applied, the
 *  letter, the order and where it is, what is invoiced and paid, what the agency still owes and
 *  by when. A case pressed opens its page (/leads/{id}); all of them on My patients with PAP. */
export function PapSheet({ pap, onClose }: { pap: RxDay["pap"]; onClose: () => void }) {
  const open = useOpenOnPress();
  const day = (value: string | null | undefined) => (value ? dayLabel(value) : "not yet");
  return (
    <Dialog title="My guarantee-letter patients" sub={`Handed to PAP, who works each case · ${plural(pap.rows.length, "patient")}`} onClose={onClose}>
      <div className="grid grid-cols-3 gap-2">
        <Fact label="Approved this month" value={String(pap.approved)} />
        <Fact label="No letter yet" value={String(pap.pending)} />
        <Fact label="Agencies owe" value={peso(pap.owed ?? 0)} warn={(pap.owed ?? 0) > 0} />
      </div>
      {pap.rows.length === 0 ? (
        <EmptyState title="No guarantee-letter patient yet.">
          A patient you hand to PAP from New order (Guarantee letter) shows here with their letter and order.
        </EmptyState>
      ) : (
        <ul className="mt-3 space-y-2">
          {pap.rows.map((row) => (
            <li
              key={row.leadId}
              onClick={open(`/leads/${row.leadId}`)}
              className="cursor-pointer rounded-xl border border-slate-200 px-3 py-2.5 hover:bg-slate-50"
            >
              <div className="flex items-start justify-between gap-2">
                <Link to={`/leads/${row.leadId}`} className="min-w-0 text-[14px] font-semibold break-words text-slate-900 hover:underline">
                  {row.patient}
                </Link>
                <span className="flex shrink-0 items-center gap-1">
                  {row.state === "lost" && <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-slate-500">Closed</span>}
                  {row.agency && (
                    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-slate-600">{AGENCY[row.agency] ?? row.agency}</span>
                  )}
                </span>
              </div>
              <dl className="mt-1.5 grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-[12.5px]">
                <dt className="text-slate-500">Applied</dt>
                <dd className="text-slate-800">{day(row.appliedOn)}</dd>
                <dt className="text-slate-500">Letter in</dt>
                <dd className="text-slate-800">
                  {day(row.letterOn)}
                  {row.letterOn && row.letterAmount ? ` · ${peso(row.letterAmount)}` : ""}
                </dd>
                <dt className="text-slate-500">Ordered</dt>
                <dd className="text-slate-800">
                  {row.orderId ? (
                    <>
                      <Link to={`/orders/${row.orderId}`} className="font-medium text-emerald-700 hover:underline">
                        {row.orderCode}
                      </Link>
                      {row.orderTotal !== null && row.orderTotal !== undefined ? ` · ${peso(row.orderTotal)}` : ""}
                      {row.orderStep ? ` · ${row.orderStep}` : ""}
                    </>
                  ) : (
                    "—"
                  )}
                </dd>
                <dt className="text-slate-500">Paid</dt>
                <dd className="text-slate-800">
                  {!row.orderId
                    ? "—"
                    : row.invoiceCode
                      ? `${peso(row.paid ?? 0)} of ${peso(row.invoiced ?? 0)} invoiced (${row.invoiceCode})`
                      : "not invoiced yet (waiting for approval)"}
                </dd>
                {(row.owed ?? 0) > 0 && (
                  <>
                    <dt className="text-slate-500">Agency owes</dt>
                    <dd className="font-semibold text-amber-700">
                      {peso(row.owed ?? 0)}
                      {row.dueOn ? ` · due ${dayLabel(row.dueOn)}` : ""}
                    </dd>
                  </>
                )}
              </dl>
            </li>
          ))}
        </ul>
      )}
      <Link to="/pap" className="mt-3 block text-center text-[13px] font-semibold text-emerald-700 hover:underline">
        All my patients with PAP →
      </Link>
    </Dialog>
  );
}

function Fact({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="rounded-lg border border-slate-200 px-3 py-2">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className={`text-[17px] font-semibold tabular-nums ${warn ? "text-amber-700" : "text-slate-900"}`}>{value}</p>
    </div>
  );
}

type Part = "doctors" | "prescriptions";

/** My doctors, one page (Aryan, 29 Nov: "My doctors and My prescriptions: why two separate
 *  pages?"): an Rx CHC switches between his doctors (to chase, tiers, visits, each doctor's month by
 *  way) and his prescriptions (what My prescriptions showed, the same figures: placed · invoiced,
 *  the two ways, the doctors who wrote, the HQ's doctor lists with "not paid yet"). The
 *  prescriptions part has its own address (?view=prescriptions; /rx/business opens it too). A
 *  lead or head reading his own day has the doctors only, as before. */
export function RxDoctorsPage() {
  const me = useMe().data;
  const [params, setParams] = useSearchParams();
  const rxChc = me?.role === "medrep" && me.channel?.code === "RX";
  const part: Part = rxChc && params.get("view") === "prescriptions" ? "prescriptions" : "doctors";
  const pick = (next: Part) =>
    setParams(
      (now) => {
        const out = new URLSearchParams(now);
        out.delete("tier");
        if (next === "prescriptions") out.set("view", "prescriptions");
        else out.delete("view");
        return out;
      },
      { replace: true },
    );
  const switcher = rxChc ? (
    <Tabs
      tabs={[
        { key: "doctors", label: "Doctors" },
        { key: "prescriptions", label: "Prescriptions" },
      ]}
      value={part}
      onChange={pick}
    />
  ) : null;
  return part === "prescriptions" ? <PrescriptionsPart switcher={switcher} /> : <DoctorsPart switcher={switcher} />;
}

/** The prescriptions part: My prescriptions as it was (sellers/rx-business.tsx, the same figures). */
function PrescriptionsPart({ switcher }: { switcher: ReactNode }) {
  return (
    <div className="mx-auto max-w-5xl">
      <PageHead title="My doctors" sub="This month's sales through your doctors: the patients they sent (referral) and what they bought (dispense).">
        {switcher}
      </PageHead>
      <MyPrescriptions />
    </div>
  );
}

// ---- My doctors, the list (the doctor master, 29 Nov) ----

type Chip = RxDoctorChip;
type Sort = "needs" | "name" | "year" | "visit";
type WayPick = RxBuyWay | "any";

const CHIPS: Chip[] = ["all", "toSee", "refillDue", "dropped", "notPaid", "new", "notListed"];
const CHIP_WORDS: Record<Chip, string> = {
  all: "All",
  toSee: "To see",
  refillDue: "Refill due",
  dropped: "Buying dropped",
  notPaid: "Not paid yet",
  new: "New",
  notListed: "Not on my list",
};
/** A part's own address (?show=to-see): the route's "visits this month" opens To see. */
export const CHIP_ADDRESS: Record<Chip, string> = {
  all: "all",
  toSee: "to-see",
  refillDue: "refill-due",
  dropped: "dropped",
  notPaid: "not-paid",
  new: "new",
  notListed: "not-listed",
};
const CHIP_TONE: Partial<Record<Chip, string>> = { refillDue: "text-rose-700", dropped: "text-amber-700" };
const SORTS: Sort[] = ["needs", "name", "year", "visit"];
const SORT_WORDS: Record<Sort, string> = { needs: "Needs me first", name: "By name", year: "By 12 months", visit: "By last visit" };
const WAYS: RxBuyWay[] = ["dispense", "referral", "both"];
const WAY_WORDS: Record<RxBuyWay, string> = { dispense: "Dispense", referral: "Referral", both: "Both ways" };
const WAY_TONE: Record<RxBuyWay | "shift", string> = {
  dispense: "bg-teal-50 text-teal-800 ring-teal-200",
  referral: "bg-sky-50 text-sky-800 ring-sky-200",
  both: "bg-slate-50 text-slate-700 ring-slate-300",
  shift: "bg-orange-50 text-orange-800 ring-orange-200",
};
/** His clinic's buying (dispense) and his patients' (referral), as the design draws them. */
const DISPENSE_DOT = "bg-teal-600";
const REFERRAL_DOT = "bg-sky-500";
/** Under a peso owed is no debt to show (as the API's part "Not paid yet" counts it). */
const OWED_FROM = 100;

const shortMonth = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-PH", { month: "short", timeZone: "UTC" });
const longMonth = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-PH", { month: "long", timeZone: "UTC" });
const weekday = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
const monthBefore = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7);

/** His visits, last and next ("last 29 Nov · next Tue 1 Dec", "never visited · none planned",
 *  "visit planned today"). */
function visitWords(doctor: RxDoctorBar, today: string): string {
  const last = doctor.lastVisit ? `last ${dayLabel(doctor.lastVisit, today)}` : doctor.nextVisit ? null : "never visited";
  const next = doctor.nextVisit
    ? doctor.nextVisit === today
      ? "visit planned today"
      : `next ${weekday(doctor.nextVisit)} ${dayLabel(doctor.nextVisit, today)}`
    : doctor.perMonth !== null
      ? "none planned"
      : null;
  return [last, next].filter(Boolean).join(" · ");
}

/** How he buys now, in a word: his way this month; "Dispense → Referral" when it changed from last
 *  month; "Dispense · none in Nov" when he stopped. */
function buyWords(doctor: RxDoctorBar, month: string): { word: string; tone: string; since: string | null } | null {
  const { now, before, last } = doctor.buys;
  if (now === "none") return last ? { word: `${WAY_WORDS[last]} · none in ${shortMonth(month)}`, tone: WAY_TONE[last], since: null } : null;
  if (before !== "none" && before !== now) return { word: `${WAY_WORDS[before]} → ${WAY_WORDS[now]}`, tone: WAY_TONE.shift, since: `since ${shortMonth(month)}` };
  return { word: WAY_WORDS[now], tone: WAY_TONE[now], since: null };
}

/** His refill: due (red, the route's rule: within two days, or late) or the day, and why that day. */
function refillWords(doctor: RxDoctorBar, today: string): { word: string; red: boolean; note: string | null } | null {
  if (!doctor.refillOn) return null;
  const on = doctor.refillOn;
  const red = doctor.light === "red";
  const word = red ? (on < today ? `late since ${dayLabel(on, today)}` : on === today ? "due today" : `due ${dayLabel(on, today)}`) : dayLabel(on, today);
  return { word, red, note: doctor.refillSet ? "set by hand" : doctor.usualGap ? `every ${doctor.usualGap} days` : null };
}

const PILL = "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] font-semibold whitespace-nowrap";

/** The flags on a bar, only those that are true, in the design's order. `short`: the computer's
 *  columns say the refill and the way apart. */
function Flags({ doctor, today, month, short = false }: { doctor: RxDoctorBar; today: string; month: string; short?: boolean }) {
  const refill = refillWords(doctor, today);
  const flags: ReactNode[] = [];
  if (!short && refill?.red)
    flags.push(
      <span key="refill" className={`${PILL} bg-rose-50 text-rose-700`}>
        Refill {refill.word}
        {doctor.refillSet ? " (set by hand)" : ""}
      </span>,
    );
  if (!short && doctor.dropped)
    flags.push(
      <span key="dropped" className={`${PILL} bg-amber-50 text-amber-800`} title={exactPeso(doctor.dropped.value)}>
        No order in {shortMonth(month)} · {shortPeso(doctor.dropped.value)} in {shortMonth(monthBefore(month))}
      </span>,
    );
  if (doctor.notPaid >= OWED_FROM)
    flags.push(
      <span key="owed" className={`${PILL} bg-amber-50 text-amber-800`} title={exactPeso(doctor.notPaid)}>
        {shortPeso(doctor.notPaid)} not paid{short ? "" : " yet"}
      </span>,
    );
  if (doctor.pap > 0)
    flags.push(
      <span key="pap" className={`${PILL} bg-rose-50 text-rose-700`} title="His guarantee-letter patients, with PAP">
        {!short && <HeartHandshake className="size-3" aria-hidden="true" />}
        {short ? `${doctor.pap} PAP` : plural(doctor.pap, "PAP patient")}
      </span>,
    );
  if (doctor.withFinance >= OWED_FROM)
    flags.push(
      <span key="finance" className={`${PILL} bg-violet-50 text-violet-700`} title={`${exactPeso(doctor.withFinance)} paid in advance: Finance is checking it`}>
        {shortPeso(doctor.withFinance)} with Finance
      </span>,
    );
  if (!short && refill && !refill.red)
    flags.push(
      <span key="next" className={`${PILL} bg-slate-100 text-slate-600`}>
        Refill {refill.word}
        {doctor.refillSet ? " (by hand)" : ""}
      </span>,
    );
  if (!short && doctor.isNew)
    flags.push(
      <span key="new" className={`${PILL} bg-sky-50 text-sky-700`}>
        New
      </span>,
    );
  if (!flags.length) return short ? <span className="text-slate-300">—</span> : null;
  return <span className={`flex flex-wrap gap-1 ${short ? "" : "mt-1.5"}`}>{flags}</span>;
}

/** His visits this month against his visits a month, as dots (●●○○). */
function VisitDots({ done, of }: { done: number; of: number }) {
  return (
    <span className="inline-flex shrink-0 gap-0.5" aria-hidden="true">
      {Array.from({ length: of }, (_, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a dot is its place.
        <span key={at} className={`size-2 rounded-full ${at < done ? "bg-sky-500" : "ring-1 ring-sky-500 ring-inset"}`} />
      ))}
    </span>
  );
}

/** His last six months, small: teal his clinic's buying, blue his patients'. */
function SixMonths({ months }: { months: RxDoctorBar["months"] }) {
  const top = Math.max(0, ...months.map((one) => one.dispense + one.referral));
  return (
    <span className="mt-1 flex h-4 items-end gap-0.5">
      {months.map((one) => {
        const whole = one.dispense + one.referral;
        const title = `${shortMonth(one.month)}: his clinic ${exactPeso(one.dispense)}, his patients ${exactPeso(one.referral)}`;
        if (!whole || !top) return <span key={one.month} title={title} className="h-0.5 w-1.5 rounded-sm bg-slate-200" />;
        return (
          <span key={one.month} title={title} className="flex w-1.5 flex-col overflow-hidden rounded-sm" style={{ height: Math.max(3, Math.round((whole / top) * 16)) }}>
            <span className={REFERRAL_DOT} style={{ flex: one.referral }} />
            <span className={DISPENSE_DOT} style={{ flex: one.dispense }} />
          </span>
        );
      })}
    </span>
  );
}

function Dot({ tone }: { tone: string }) {
  return <span className={`size-2 shrink-0 rounded-full ${tone}`} aria-hidden="true" />;
}

/** A long press on a phone (or its own context press): the doctor's quick actions. The press that
 *  ends a long press opens nothing more. */
function useLongPress(onLong: (doctor: RxDoctorBar) => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fired = useRef(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const bind = (doctor: RxDoctorBar) => ({
    onTouchStart: (event: React.TouchEvent) => {
      fired.current = false;
      const touch = event.touches[0];
      start.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
      stop();
      timer.current = setTimeout(() => {
        fired.current = true;
        onLong(doctor);
      }, 550);
    },
    onTouchMove: (event: React.TouchEvent) => {
      const touch = event.touches[0];
      if (!touch || !start.current || Math.abs(touch.clientX - start.current.x) + Math.abs(touch.clientY - start.current.y) > 10) stop();
    },
    // The finger lifted after a long press makes no click: it would press what the menu put under it.
    onTouchEnd: (event: React.TouchEvent) => {
      if (fired.current) event.preventDefault();
      stop();
    },
    onTouchCancel: stop,
    onContextMenu: (event: React.MouseEvent) => {
      event.preventDefault();
      stop();
      fired.current = true;
      onLong(doctor);
    },
  });
  return { fired, bind };
}

/** The bars shown for a part of the list, a way, an order and what is typed (his name or his PRC
 *  number: two doctors of one name are told apart by it), and each part's and way's count with the
 *  rest as they stand, so a count is always the list it opens. */
export function listDoctors(
  doctors: RxDoctorBar[],
  asked: { chip: Chip; way: WayPick; sort: Sort; typed: string },
): { shown: RxDoctorBar[]; chipCount: (chip: Chip) => number; wayCount: (way: RxBuyWay) => number } {
  const needle = asked.typed.trim().toLowerCase();
  const prcTyped = /^\d[\d\s-]*$/.test(needle) ? needle.replace(/\D/g, "") : "";
  const found = doctors.filter((one) => !needle || one.name.toLowerCase().includes(needle) || (prcTyped !== "" && (one.prc ?? "").includes(prcTyped)));
  const inWay = (one: RxDoctorBar) => asked.way === "any" || one.ways === asked.way;
  const order = new Map(doctors.map((one, at) => [one.key, at]));
  const shown = found
    .filter((one) => inWay(one) && one.in.includes(asked.chip))
    .sort((a, b) =>
      asked.sort === "name"
        ? a.name.localeCompare(b.name) || (a.prc ?? "").localeCompare(b.prc ?? "")
        : asked.sort === "year"
          ? b.year - a.year
          : asked.sort === "visit"
            ? (b.lastVisit ?? "").localeCompare(a.lastVisit ?? "")
            : (order.get(a.key) ?? 0) - (order.get(b.key) ?? 0),
    );
  return {
    shown,
    chipCount: (chip) => found.filter((doctor) => inWay(doctor) && doctor.in.includes(chip)).length,
    wayCount: (way) => found.filter((doctor) => doctor.in.includes(asked.chip) && doctor.ways === way).length,
  };
}

function DoctorsPart({ switcher }: { switcher: ReactNode }) {
  const query = useQuery({ queryKey: ["rx", "doctors", "list"], queryFn: () => api<RxDoctorList>("/api/rx/doctors/list") });
  const openRow = useOpenOnPress();
  const { pathname, search } = useLocation();
  const [params, setParams] = useSearchParams();
  const [typed, setTyped] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [menu, setMenu] = useState<RxDoctorBar | null>(null);
  // A doctor known only by a name typed on an older order has no page: his orders open instead.
  const [orders, setOrders] = useState<RxDoctorBar | null>(null);
  const longPress = useLongPress((doctor) => doctor.customerId !== null && setMenu(doctor));
  const data = query.data;
  if (!data) return <PageState query={query} what="your doctors" />;
  const chip = CHIPS.find((one) => CHIP_ADDRESS[one] === params.get("show")) ?? "all";
  const way: WayPick = WAYS.find((one) => one === params.get("way")) ?? "any";
  const sort: Sort = SORTS.find((one) => one === params.get("sort")) ?? "needs";
  const pick = (key: string, value: string | null) =>
    setParams(
      (now) => {
        const out = new URLSearchParams(now);
        if (value === null) out.delete(key);
        else out.set(key, value);
        return out;
      },
      { replace: true },
    );
  const from = `${pathname}${search}`;
  const today = data.today;
  const month = data.month;
  const s = data.summary;
  const needle = typed.trim();
  const { shown, chipCount, wayCount } = listDoctors(data.doctors, { chip, way, sort, typed });
  // The whole bar opens his page (a typed name, his orders); a long press doesn't open it too.
  const press = (doctor: RxDoctorBar) => (event: React.MouseEvent) => {
    if (longPress.fired.current) {
      longPress.fired.current = false;
      return;
    }
    if (doctor.customerId !== null) openRow(`/customers/${doctor.customerId}`)(event);
    else if (!(event.target as HTMLElement).closest("a, button")) setOrders(doctor);
  };
  const name = (doctor: RxDoctorBar, className: string) =>
    doctor.customerId !== null ? (
      <Link to={`/customers/${doctor.customerId}`} state={{ from }} className={`${className} hover:underline`}>
        {doctor.name}
      </Link>
    ) : (
      <button type="button" onClick={() => setOrders(doctor)} className={`${className} text-left hover:underline`}>
        {doctor.name}
      </button>
    );
  // His HQs and who works each today (the Directory, Aryan 30 Nov: the HQ stays, its people change).
  const hqLine = (doctor: RxDoctorBar) =>
    doctor.hqs.length > 0 && (
      <span className="mr-1.5 inline-flex flex-wrap gap-1 align-middle">
        {doctor.hqs.map((one) => (
          <span key={one.hq} className="rounded-full bg-indigo-50 px-1.5 py-px text-[11px] font-semibold text-indigo-800 ring-1 ring-indigo-200">
            {one.hq} · {one.holder ? `today ${one.holder}` : "vacant"}
          </span>
        ))}
      </span>
    );
  // PRC, hospital, town; "add hospital" where it is missing, a press away.
  const place = (doctor: RxDoctorBar) => (
    <>
      {!data.keepsList && hqLine(doctor)}
      {[doctor.prc ? `PRC ${doctor.prc}` : null, doctor.hospital, doctor.city].filter(Boolean).join(" · ")}
      {doctor.customerId !== null && !doctor.hospital && (
        <>
          {doctor.prc || doctor.city ? " · " : ""}
          <button type="button" onClick={() => setEditing(doctor.customerId)} className="font-medium text-sky-700 hover:underline">
            add hospital
          </button>
        </>
      )}
    </>
  );
  const visits = (doctor: RxDoctorBar) =>
    doctor.perMonth !== null ? (
      <>
        <VisitDots done={Math.min(doctor.visits, doctor.perMonth)} of={doctor.perMonth} />
        <b className="font-semibold text-slate-900 tabular-nums">
          {doctor.visits} of {doctor.perMonth}
        </b>
      </>
    ) : data.keepsList ? (
      <span>Not on my list</span>
    ) : (
      <span>{doctor.lastVisit ? `last visit ${dayLabel(doctor.lastVisit, today)}` : "not visited yet"}</span>
    );
  const monthShort = shortMonth(month);
  const money = (part: { value: number }, words: string) => (
    <span title={exactPeso(part.value)}>
      <b className="font-semibold text-slate-900 tabular-nums">{shortPeso(part.value)}</b>
      {words && <span className="text-slate-500"> · {words}</span>}
    </span>
  );
  const dispenseWords = (doctor: RxDoctorBar, always: boolean) =>
    always || doctor.month.referral.orders === 0 ? plural(doctor.month.dispense.orders, "order") : "";
  const empty = (
    <EmptyState title={needle ? `No doctor named or numbered "${typed.trim()}" here.` : "No doctor in this part of the list."}>
      {needle ? "Search by his name or his PRC number; a new doctor is added with Add new doctor." : "Pick All to see every doctor."}
    </EmptyState>
  );
  return (
    <div className="mx-auto max-w-6xl">
      <PageHead
        title={data.keepsList ? "My doctors" : "Doctors"}
        sub={
          <>
            {plural(s.doctors, "doctor")}
            {data.keepsList ? ` · ${s.listed} on my list` : " in your teams' HQs"} · {longMonth(month)} so far
            {data.keepsList && <span className="hidden sm:inline"> · the list stays with the seat</span>}
          </>
        }
        actions={
          data.keepsList ? (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-[13px] font-semibold text-white hover:bg-brand-dark"
            >
              <UserPlus className="size-4" aria-hidden="true" />
              <span>
                Add <span className="hidden sm:inline">new </span>doctor
              </span>
            </button>
          ) : undefined
        }
      >
        {switcher}
      </PageHead>

      {/* The month at a glance (the tier tiles' place): visits of his visits a month, the two ways,
          and on a computer what is not paid yet. */}
      <section aria-label={`${longMonth(month)} so far`} className="mb-3 grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3">
        {/* A seat's own visits; a lead's or head's Directory has no list of its own (30 Nov). */}
        {data.keepsList && (
        <div className={`${CARD} min-w-0 px-3 py-2.5 sm:px-4 sm:py-3`}>
          <p className="text-[11.5px] text-slate-500">
            Visits <span className="hidden sm:inline">this month</span>
          </p>
          <p className="text-lg font-bold text-slate-900 tabular-nums sm:text-xl">
            {s.visits.done} <span className="text-[13px] font-medium text-slate-500">of {s.visits.due}</span>
          </p>
          <p className="hidden text-[11.5px] text-slate-500 sm:block">
            4 a month {s.visits.four} · 2 a month {s.visits.two} · once {s.visits.one}
          </p>
        </div>
        )}
        <div className={`${CARD} min-w-0 px-3 py-2.5 sm:px-4 sm:py-3`}>
          <p className="flex items-center gap-1 text-[11.5px] text-slate-500">
            <Dot tone={DISPENSE_DOT} /> Dispense <span className="hidden sm:inline">· {monthShort}</span>
          </p>
          <p className="text-lg font-bold text-slate-900 tabular-nums sm:text-xl" title={exactPeso(s.dispense.value)}>
            {shortPeso(s.dispense.value)}
          </p>
          <p className="text-[11.5px] leading-snug text-slate-500">
            <span className="hidden sm:inline">{plural(s.dispense.orders, "order")} · </span>
            {plural(s.dispense.doctors, "doctor")} bought
          </p>
        </div>
        <div className={`${CARD} min-w-0 px-3 py-2.5 sm:px-4 sm:py-3`}>
          <p className="flex items-center gap-1 text-[11.5px] text-slate-500">
            <Dot tone={REFERRAL_DOT} /> Referral <span className="hidden sm:inline">· {monthShort}</span>
          </p>
          <p className="text-lg font-bold text-slate-900 tabular-nums sm:text-xl" title={exactPeso(s.referral.value)}>
            {shortPeso(s.referral.value)}
          </p>
          <p className="text-[11.5px] leading-snug text-slate-500">
            <span className="hidden sm:inline">{plural(s.referral.orders, "order")} · </span>
            {plural(s.referral.patients, "patient")}
            <span className="sm:hidden"> sent</span>
            {s.referral.byLetter > 0 && <span className="hidden sm:inline"> · {shortPeso(s.referral.byLetter)} by letter</span>}
          </p>
        </div>
        <div className={`${CARD} hidden min-w-0 px-4 py-3 sm:block`}>
          <p className="text-[11.5px] text-slate-500">Not paid yet</p>
          <p className={`text-xl font-bold tabular-nums ${s.notPaid.value >= OWED_FROM ? "text-amber-700" : "text-slate-900"}`} title={exactPeso(s.notPaid.value)}>
            {shortPeso(s.notPaid.value)}
          </p>
          <p className="text-[11.5px] text-slate-500">
            {plural(s.notPaid.doctors, "doctor")}
            {s.notPaid.agencies > 0 ? ` · agencies owe ${shortPeso(s.notPaid.agencies)}` : ""}
          </p>
        </div>
      </section>

      {/* Find a doctor, the parts of the list, the way, the order. */}
      <div className="mb-2 flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="relative block sm:w-72 sm:shrink-0">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder="Name or PRC number"
            aria-label="Find a doctor by his name or PRC number"
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-[14px] outline-none focus:border-sky-400"
          />
        </label>
        <div role="tablist" aria-label="Parts of the list" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
          {CHIPS.filter((one) => data.keepsList || (one !== "toSee" && one !== "notListed")).map((one) => {
            const on = chip === one;
            return (
              <button
                key={one}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => pick("show", one === "all" ? null : CHIP_ADDRESS[one])}
                className={`shrink-0 rounded-lg px-3 py-1.5 text-[13px] font-semibold whitespace-nowrap ring-1 ${on ? "bg-brand text-white ring-brand" : `bg-white ring-slate-200 hover:bg-slate-50 ${CHIP_TONE[one] ?? "text-slate-700"}`}`}
              >
                {CHIP_WORDS[one]} {chipCount(one)}
              </button>
            );
          })}
        </div>
      </div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[12.5px] text-slate-500 sm:justify-end">
        <span className="flex flex-wrap items-center gap-x-1">
          Way:
          {(["any", ...WAYS] as WayPick[]).map((one, at) => (
            <span key={one}>
              {at > 0 && <span aria-hidden="true">· </span>}
              <button
                type="button"
                aria-pressed={way === one}
                onClick={() => pick("way", one === "any" ? null : one)}
                className={way === one ? "font-bold text-slate-900" : "hover:text-slate-800 hover:underline"}
              >
                {one === "any" ? "Any" : `${one === "both" ? "Both" : WAY_WORDS[one]} ${wayCount(one)}`}
              </button>
            </span>
          ))}
        </span>
        <label className="flex items-center gap-1">
          <span className="sr-only">Order</span>
          <select
            value={sort}
            onChange={(event) => pick("sort", event.target.value === "needs" ? null : event.target.value)}
            className="cursor-pointer bg-transparent pr-1 text-[12.5px] font-bold text-slate-900 outline-none"
          >
            {SORTS.map((one) => (
              <option key={one} value={one}>
                {SORT_WORDS[one]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* On a phone, a bar a doctor; the whole bar opens him, a long press gives Visit, Call and his
          visits a month. */}
      <ul className={`${CARD} divide-y divide-slate-100 sm:hidden`}>
        {shown.length === 0 && <li>{empty}</li>}
        {shown.map((doctor) => {
          const buy = buyWords(doctor, month);
          const d = doctor.month.dispense;
          const r = doctor.month.referral;
          return (
            // biome-ignore lint/a11y/useKeyWithClickEvents: the name inside is the keyboard's way.
            <li
              key={doctor.key}
              data-doctor={doctor.key}
              onClick={press(doctor)}
              {...longPress.bind(doctor)}
              className="cursor-pointer px-4 py-3 select-none [-webkit-touch-callout:none] hover:bg-slate-50/60"
            >
              <div className="flex items-start justify-between gap-2">
                {name(doctor, "min-w-0 text-[15px] leading-snug font-bold break-words text-slate-900")}
                {buy && <span className={`${PILL} shrink-0 ring-1 ${buy.tone}`}>{buy.word}</span>}
              </div>
              <p className="text-[12.5px] text-slate-500">{place(doctor)}</p>
              <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[13px] text-slate-600">
                {visits(doctor)}
                {visitWords(doctor, today) && <span>· {visitWords(doctor, today)}</span>}
              </p>
              <p className="mt-0.5 flex items-baseline justify-between gap-2 text-[13px] text-slate-600">
                <span className="flex min-w-0 flex-wrap items-center gap-x-2.5">
                  <span className="inline-flex items-center gap-1">
                    <Dot tone={DISPENSE_DOT} />
                    <span className={d.orders ? "" : "text-slate-400"}>{monthShort}</span>
                    {d.orders ? money(d, dispenseWords(doctor, false)) : <span className="text-slate-400">—</span>}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Dot tone={REFERRAL_DOT} />
                    {r.orders ? money(r, plural(r.patients, "patient")) : <span className="text-slate-400">—</span>}
                  </span>
                </span>
                <span className="shrink-0 text-[12px] text-slate-500" title={exactPeso(doctor.year)}>
                  12 mo {doctor.year ? shortPeso(doctor.year) : "—"}
                  {doctor.yearPatients ? ` · ${plural(doctor.yearPatients, "patient")} sent` : ""}
                </span>
              </p>
              <Flags doctor={doctor} today={today} month={month} />
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-center text-[11.5px] text-slate-400 sm:hidden">The whole bar opens the doctor · hold it for Visit, Call, Visits a month</p>

      {/* On a computer the same bars as rows, with his last six months in small bars. */}
      <div className={`${CARD} hidden overflow-x-auto sm:block`}>
        <table className="w-full min-w-[60rem] text-[13px]">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50/60 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              <th className="min-w-[14rem] px-4 py-2.5">Doctor</th>
              <th className="min-w-[10rem] px-3 py-2.5">Visits a month</th>
              <th className="min-w-[10rem] px-3 py-2.5">{longMonth(month)}</th>
              <th className="px-3 py-2.5">12 months</th>
              <th className="px-3 py-2.5">How he buys</th>
              <th className="px-3 py-2.5">Refill</th>
              <th className="px-3 py-2.5">Money · PAP</th>
              <th className="w-8 px-2 py-2.5" aria-label="Open" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shown.length === 0 && (
              <tr>
                <td colSpan={8}>{empty}</td>
              </tr>
            )}
            {shown.map((doctor) => {
              const buy = buyWords(doctor, month);
              const refill = refillWords(doctor, today);
              const d = doctor.month.dispense;
              const r = doctor.month.referral;
              return (
                <tr key={doctor.key} data-doctor={doctor.key} onClick={press(doctor)} className="cursor-pointer align-top hover:bg-slate-50/60">
                  <td className="px-4 py-2.5">
                    <span className="flex flex-wrap items-center gap-1.5">
                      {name(doctor, "font-bold text-slate-900")}
                      {doctor.isNew && <span className={`${PILL} bg-sky-50 text-sky-700`}>New</span>}
                    </span>
                    <span className="block text-[12px] text-slate-500">{place(doctor)}</span>
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="flex items-center gap-1.5">{visits(doctor)}</span>
                    {visitWords(doctor, today) && <span className="block text-[12px] text-slate-400">{visitWords(doctor, today)}</span>}
                  </td>
                  <td className="px-3 py-2.5 text-[12.5px] whitespace-nowrap text-slate-600">
                    <span className="flex items-center gap-1.5">
                      <Dot tone={DISPENSE_DOT} />
                      {d.orders ? money(d, dispenseWords(doctor, true)) : <span className="text-slate-300">—</span>}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Dot tone={REFERRAL_DOT} />
                      {r.orders ? money(r, plural(r.patients, "patient")) : <span className="text-slate-300">—</span>}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <b className="font-semibold text-slate-900 tabular-nums" title={exactPeso(doctor.year)}>
                      {doctor.year ? shortPeso(doctor.year) : "—"}
                    </b>
                    {doctor.yearPatients ? (
                      <span className="block text-[11px] text-slate-500">{plural(doctor.yearPatients, "patient")} sent</span>
                    ) : null}
                    <SixMonths months={doctor.months} />
                  </td>
                  <td className="px-3 py-2.5">
                    {buy ? <span className={`${PILL} ring-1 ${buy.tone}`}>{buy.word}</span> : <span className="text-slate-300">—</span>}
                    {buy?.since && <span className="block text-[11.5px] text-slate-400">{buy.since}</span>}
                    {doctor.dropped && (
                      <span className={`${PILL} mt-1 bg-amber-50 text-amber-800`} title={`${exactPeso(doctor.dropped.value)} in ${shortMonth(monthBefore(month))}, no order yet in ${monthShort}`}>
                        Buying dropped
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    {refill ? (
                      <>
                        {refill.red ? (
                          <span className={`${PILL} bg-rose-50 text-rose-700`}>{refill.word.charAt(0).toUpperCase() + refill.word.slice(1)}</span>
                        ) : (
                          <span className="text-slate-700">{refill.word}</span>
                        )}
                        {refill.note && <span className="block text-[11.5px] text-slate-400">{refill.note}</span>}
                      </>
                    ) : (
                      <span className="text-slate-300">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <Flags doctor={doctor} today={today} month={month} short />
                  </td>
                  <td className="px-2 py-2.5 text-slate-300">
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 hidden text-[11.5px] text-slate-400 sm:block">
        The whole row opens the doctor. The small bars are his last six months ({shortMonth(data.doctors[0]?.months[0]?.month ?? month)}–{monthShort}), teal his clinic's
        buying, blue his patients'.
      </p>

      {adding && <AddDoctor onClose={() => setAdding(false)} />}
      {editing !== null && <EditDoctor id={editing} onClose={() => setEditing(null)} />}
      {menu && <QuickActions doctor={menu} keepsList={data.keepsList} onClose={() => setMenu(null)} />}
      {orders && <History doctor={{ key: orders.key, name: orders.name, hospital: null }} onClose={() => setOrders(null)} mine={data.keepsList} />}
    </div>
  );
}

/** Add new doctor: the CRM's own Add customer as All my customers has it (its checks: one doctor one
 *  entry by his PRC); saved, his page opens, where his visits a month are set. */
function AddDoctor({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const queries = useQueryClient();
  const crm = useQuery({ queryKey: ["customers", "field-add", "doctor"], queryFn: () => api<CustomerList>("/api/customers?kind=doctor") });
  if (!crm.data)
    return (
      <Dialog title="Add doctor" onClose={onClose}>
        <PageState query={crm} what="the form" />
      </Dialog>
    );
  const open = (id: number) => {
    void queries.invalidateQueries({ queryKey: ["rx"] });
    navigate(`/customers/${id}`);
  };
  return <CustomerDialog can={crm.data.can} kinds={crm.data.kinds} kind="doctor" onClose={onClose} onSaved={open} onPick={open} />;
}

/** "add hospital": the doctor's own details, the CRM's edit window (where he works, picked from the
 *  hospitals on file). */
function EditDoctor({ id, onClose }: { id: number; onClose: () => void }) {
  const queries = useQueryClient();
  const query = useQuery({ queryKey: ["customers", "detail", id], queryFn: () => api<CustomerDetail>(`/api/customers/${id}`) });
  const close = () => {
    void queries.invalidateQueries({ queryKey: ["rx"] });
    onClose();
  };
  if (!query.data)
    return (
      <Dialog title="The doctor's details" onClose={onClose}>
        <PageState query={query} what="the doctor's details" />
      </Dialog>
    );
  return <CustomerDialog can={query.data.can} kinds={query.data.kinds} detail={query.data} onClose={close} />;
}

/** A long press on a doctor's bar: Visit (today's visit to him on My day, as the route's), Call,
 *  and his visits a month on the seat's list (4, 2, once, or off it; only who keeps the list). */
function QuickActions({ doctor, keepsList, onClose }: { doctor: RxDoctorBar; keepsList: boolean; onClose: () => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const phone = doctor.phone && doctor.phone.replace(/\D/g, "").length >= 7 ? doctor.phone.replace(/\s/g, "") : null;
  const set = (tier: 1 | 2 | 3 | null) =>
    void action.run(async () => {
      await api("/api/rx/doctors", { method: "POST", body: { customerId: doctor.customerId, tier } });
      await queries.invalidateQueries({ queryKey: ["rx"] });
      onClose();
    });
  const BUTTON = "flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-[14px] font-semibold";
  return (
    <Dialog title={doctor.name} sub={[doctor.prc ? `PRC ${doctor.prc}` : null, doctor.city].filter(Boolean).join(" · ")} onClose={onClose} busy={action.busy}>
      <div className="grid grid-cols-2 gap-2">
        <Link to={`/field?call=${doctor.customerId}`} className={`${BUTTON} bg-brand text-white hover:bg-brand-dark`}>
          Visit
        </Link>
        {phone ? (
          <a href={`tel:${phone}`} className={`${BUTTON} text-slate-800 ring-1 ring-slate-200 hover:bg-slate-50`}>
            <Phone className="size-4" aria-hidden="true" /> Call
          </a>
        ) : (
          <span className={`${BUTTON} text-slate-400 ring-1 ring-slate-100`}>No phone on file</span>
        )}
      </div>
      {keepsList && (
        <div className="mt-4">
          <p className="text-[12.5px] font-semibold text-slate-600">Visits a month</p>
          <div className="mt-1.5 grid grid-cols-4 gap-1.5">
            {(
              [
                [1, "4"],
                [2, "2"],
                [3, "1"],
                [null, "Off"],
              ] as const
            ).map(([tier, label]) => {
              const on = doctor.tier === tier;
              return (
                <button
                  key={label}
                  type="button"
                  disabled={action.busy || on}
                  aria-pressed={on}
                  onClick={() => set(tier)}
                  title={tier ? `${perMonthWords(tier === 1 ? 4 : tier === 2 ? 2 : 1)} on my list` : "Take him off my list"}
                  className={`rounded-lg py-2 text-[14px] font-bold ring-1 ${on ? "bg-brand text-white ring-brand" : "text-slate-700 ring-slate-200 hover:bg-slate-50"}`}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-[11.5px] text-slate-500">Kept on your seat's list: Today's route and My score read it.</p>
        </div>
      )}
      <div className="mt-3">
        <Problem message={action.problem?.message} />
      </div>
      <Link to={`/customers/${doctor.customerId}`} className="mt-2 block text-center text-[13px] font-semibold text-sky-700 hover:underline">
        Open his page
      </Link>
    </Dialog>
  );
}

/** The Country Mentor's field team: each Rx CHC's month so far, lowest coverage first. */
export function RxFieldTable({ data }: { data: RxField }) {
  return (
    <section className={`${CARD} min-w-0 overflow-x-auto`}>
      <header className="flex items-baseline justify-between gap-3 px-4 pt-4 pb-2 sm:px-5">
        <h2 className="text-sm font-semibold text-slate-900">Field team (Rx CHCs)</h2>
        <span className="text-xs text-slate-500">This month so far, lowest coverage first · no sales target in the field</span>
      </header>
      <table className="w-full text-[13px]">
        <thead>
          <tr className="border-y border-slate-100 bg-slate-50/60 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
            <th className="px-4 py-2 sm:px-5">Rx CHC</th>
            <th className="px-3 py-2 text-right">Doctors listed</th>
            <th className="px-3 py-2 text-right">Coverage</th>
            <th className="px-3 py-2 text-right">Visits</th>
            <th className="px-3 py-2 text-right">New doctors</th>
            <th className="px-3 py-2 text-right">PAP letters</th>
            <th className="px-4 py-2 text-right">Groups</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {data.rows.length === 0 && (
            <tr>
              <td colSpan={7}>
                <EmptyState title="No Rx CHC under you yet.">Each Rx CHC under you shows here with their doctors, visits and groups.</EmptyState>
              </td>
            </tr>
          )}
          {data.rows.map((row) => (
            <tr key={row.personId} className="hover:bg-slate-50/60">
              <td className="px-4 py-2.5 sm:px-5">
                <Link to={`/my/score?person=${row.personId}`} className="font-semibold text-slate-900 hover:underline">
                  {row.name}
                </Link>
                <div className="text-[11.5px] text-slate-500">{row.area ?? row.seat}</div>
              </td>
              <td className="px-3 py-2.5 text-right tabular-nums">{row.listed}</td>
              <td
                className={`px-3 py-2.5 text-right font-semibold tabular-nums ${row.coverage === null ? "text-slate-400" : row.coverage >= 80 ? "text-emerald-700" : "text-rose-700"}`}
              >
                {row.coverage === null ? "No list" : `${row.coverage}%`}
              </td>
              <td className="px-3 py-2.5 text-right tabular-nums">
                {row.visitsDone}/{row.visitsDue}
              </td>
              <td className="px-3 py-2.5 text-right tabular-nums">{row.newDoctors}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{row.papApproved}</td>
              <td className="px-4 py-2.5 text-right tabular-nums">
                {row.groupsEnrolled}
                {row.groupsQuiet > 0 && <div className="text-[11px] text-amber-700">{row.groupsQuiet} quiet</div>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function RxFieldPage() {
  const query = useQuery({ queryKey: ["rx", "field"], queryFn: () => api<RxField>("/api/rx/field") });
  if (!query.data) return <PageState query={query} what="the field team" />;
  return (
    <div className="mx-auto max-w-screen-2xl">
      <PageHead title="Field team" sub="The Rx CHCs: doctors on their lists, coverage against the 80% gate, visits, new prescribing doctors, PAP letters, care groups" />
      <RxFieldTable data={query.data} />
    </div>
  );
}
