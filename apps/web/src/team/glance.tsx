// The cards a Home shows its data with, open at a glance (the look of My team and Speed): orders
// right now as a donut, medicines and customers as ranked bars, who sold most and which team is
// ahead against their targets, and each desk's speed. Each card opens its full page for detail;
// nothing needs a click to be read.

import type {
  ChannelFigures,
  ChannelReport,
  OwedGlance,
  PaymentList,
  SpeedReport,
  TeamBoard,
} from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { counted, exactPeso, shortPeso } from "../ceo";
import { StepCard, took } from "../desk/speed";
import { span } from "../orders/parts";
import { count, dayLabel } from "../ui";
import { Bars, Donut } from "./charts";
import { EmptyState, NoInvoicesArt } from "../no-results";

const CARD = "rounded-2xl border border-slate-200 bg-white shadow-sm";

/** The days the page shows (its range picker's), for the reads below. */
function useRange() {
  const [params] = useSearchParams();
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  return { from, to, query: from && to ? `from=${from}&to=${to}` : "" };
}

/** The team board (the whole company for the CEO; a lead's own teams) for the days picked. */
export function useBoard(unit?: number | null) {
  const range = useRange();
  return useQuery({
    queryKey: ["team", "board", unit ?? "", range.from, range.to],
    queryFn: () =>
      api<TeamBoard>(
        `/api/team/board?${[unit ? `unit=${unit}` : "", range.query].filter(Boolean).join("&")}`,
      ),
    placeholderData: (previous) => previous,
  });
}

/** How long each desk keeps an order, for the days picked. */
export function useSpeed() {
  const range = useRange();
  return useQuery({
    queryKey: ["speed", range.from, range.to],
    queryFn: () => api<SpeedReport>(`/api/speed${range.query ? `?${range.query}` : ""}`),
    placeholderData: (previous) => previous,
  });
}

/** A card with its title, a note at the right and, when it has one, a way to its full page. */
/** A card's "See all": how many rows are folded away, and whether they are shown. */
export type SeeAll = { hidden: number; open: boolean; toggle: () => void };

/** Rows folded to `limit` until See all opens them, in the card itself. */
export function useSeeAll<T>(rows: T[], limit: number): { shown: T[]; seeAll: SeeAll } {
  const [open, setOpen] = useState(false);
  return {
    shown: open ? rows : rows.slice(0, limit),
    seeAll: {
      hidden: Math.max(0, rows.length - limit),
      open,
      toggle: () => setOpen((now) => !now),
    },
  };
}

export function GlanceCard({
  title,
  note,
  to,
  seeAll,
  head,
  children,
  className = "",
}: {
  title: string;
  note?: ReactNode;
  /** Its own page, for more than the card holds. */
  to?: string;
  seeAll?: SeeAll;
  /** The big figure on top (a Home box's own number), before the breakdown. */
  head?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`${CARD} min-w-0 p-4 sm:p-5 ${className}`}>
      <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        <span className="flex items-center gap-3">
          {note && <span className="text-xs text-slate-500">{note}</span>}
          {seeAll && (seeAll.hidden > 0 || seeAll.open) && (
            <button
              type="button"
              onClick={seeAll.toggle}
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              {seeAll.open ? "Show less" : `See all (${seeAll.hidden} more)`}
            </button>
          )}
          {to && (
            <Link
              to={to}
              className="text-xs font-semibold text-slate-500 hover:text-emerald-700"
              title="Open its page"
            >
              Open ↗
            </Link>
          )}
        </span>
      </header>
      {head && <div className="mb-4">{head}</div>}
      {children}
    </section>
  );
}

const DESK_NAME = {
  management: "Management",
  finance: "Finance",
  dispatch: "Dispatch (packing)",
  road: "On the road",
} as const;

export function OrdersNowCard({
  board,
  to = "/orders",
  title = "Orders right now",
  head,
  desks,
}: {
  board: TeamBoard;
  to?: string;
  title?: string;
  head?: ReactNode;
  /** Each desk's count opens its own orders (a head's Home, 28 Nov). */
  desks?: Partial<Record<keyof TeamBoard["stagesNow"], string>>;
}) {
  const now = board.stagesNow;
  return (
    <GlanceCard
      title={title}
      note={head ? undefined : `${board.totals.stopped} stopped`}
      to={to}
      head={head}
    >
      <Donut
        label={head ? "Orders by where they stand" : "open"}
        middle={head ? "" : String(board.totals.waiting + board.totals.stopped)}
        slices={[
          { label: "At Management", value: now.management, color: "#8b5cf6", to: desks?.management },
          { label: "With Finance", value: now.finance, color: "#f59e0b", to: desks?.finance },
          { label: "Packing", value: now.dispatch, color: "#0ea5e9", to: desks?.dispatch },
          { label: "On the road", value: now.road, color: "#14b8a6", to: desks?.road },
          { label: "On hold", value: now.held, color: "#f43f5e", to: desks?.held },
          { label: "Sent back", value: now.sentBack, color: "#fbbf24", to: desks?.sentBack },
        ]}
      />
      {/* The CEO's box: how long each desk takes, under where orders stand (Aryan, 19 Nov: no
          empty space under it; one story with the boxes beside it). */}
      {head && board.stepTimes.length > 0 && (
        <div className="mt-5 border-t border-slate-100 pt-4">
          <div className="mb-2 text-xs font-semibold text-slate-600">Time at each desk · average in office hours, orders that moved on</div>
          <DeskTimes board={board} />
        </div>
      )}
    </GlanceCard>
  );
}

/** How long each desk keeps an order, on average, of the orders that moved on in the days shown. */
function DeskTimes({ board }: { board: TeamBoard }) {
  return (
    <Bars
      rows={(["management", "finance", "dispatch", "road"] as const)
        .map((step) => board.stepTimes.find((one) => one.step === step))
        .filter((one): one is NonNullable<typeof one> => Boolean(one))
        .map((one) => ({
          key: one.step,
          label: DESK_NAME[one.step],
          sub: counted(one.orders, "order"),
          value: Math.round(one.minutes),
        }))}
      format={(minutes) => (minutes < 1 ? "<1m" : span(minutes))}
      color="bg-amber-500"
    />
  );
}

/** Time at each desk in a card of its own: Javed's Home has it in his Sales tab, the orders now in
 *  their box at the top (28 Nov, the design); the CEO's Orders right now keeps it under its ring.
 *  In office hours, each order once, as Speed counts (Aryan, 29 Nov): the road's on the clock. */
export function DeskTimesCard({ board }: { board: TeamBoard }) {
  if (board.stepTimes.length === 0) return null;
  return (
    <GlanceCard title="Time at each desk" note="average in office hours, as Speed · orders that moved on" to={`/speed?from=${board.from}&to=${board.to}`}>
      <DeskTimes board={board} />
    </GlanceCard>
  );
}

export function MedicinesCard({ board }: { board: TeamBoard }) {
  const { shown, seeAll } = useSeeAll(board.topMedicines, 6);
  return (
    <GlanceCard title="Medicines sold" note="Sold, by value without VAT" to="/medicines" seeAll={seeAll}>
      {board.topMedicines.length ? (
        <Bars
          rows={shown.map((one) => ({
            key: one.name,
            label: one.name,
            sub: `${count(one.qty)} pcs`,
            value: one.value,
          }))}
          color="bg-sky-500"
        />
      ) : (
        <EmptyState art={<NoInvoicesArt size={72} />} title="No order in these days.">The medicines sold show here, by value.</EmptyState>
      )}
    </GlanceCard>
  );
}

const KIND_WORD: Record<string, string> = {
  hospital: "Hospitals",
  doctor: "Doctors",
  patient: "Patients",
  drugstore: "Drugstores",
  distributor: "Distributors",
  government: "Government",
};

export function CustomersCard({ board }: { board: TeamBoard }) {
  return (
    <GlanceCard title="Customers" note="By kind, with their orders" to="/customers">
      <Bars
        rows={board.byKind.map((one) => ({
          key: one.kind,
          label: KIND_WORD[one.kind] ?? one.kind,
          sub: `${counted(one.orders, "order")} · ${shortPeso(one.value)}`,
          value: one.customers,
        }))}
        format={(value) => String(value)}
        color="bg-violet-500"
      />
    </GlanceCard>
  );
}

const toneOf = (sold: number, target: number | null, pace: number) =>
  !target
    ? "bg-slate-400"
    : sold / target >= pace
      ? "bg-emerald-500"
      : sold / target >= pace / 2
        ? "bg-amber-400"
        : "bg-rose-500";

/** Who sold most (invoiced), the line marking each one's target: sellers only, leads who sell too. */
export function PeopleCard({
  board,
  title = "Who sold most",
}: {
  board: TeamBoard;
  title?: string;
}) {
  const all = board.seats
    // Sellers only: MedReps, and anyone else (a lead) who sold or placed; desks never.
    .filter(
      (seat) =>
        seat.person && (seat.sold > 0 || seat.placedValue > 0 || /medrep/i.test(seat.moduleLabel)),
    )
    .sort((a, b) => b.sold - a.sold || b.placedValue - a.placedValue)
    .map((seat) => ({
      key: seat.seatId,
      label: seat.person?.name ?? "",
      sub: [seat.area?.name, seat.placedValue ? `placed ${shortPeso(seat.placedValue)}` : null]
        .filter(Boolean)
        .join(" · "),
      value: seat.sold,
      mark: seat.target,
      tone: toneOf(seat.sold, seat.target, board.pace),
    }));
  const { shown: rows, seeAll } = useSeeAll(all, 6);
  return (
    <GlanceCard title={title} note="Sold; the line marks the target" to="/my-team" seeAll={seeAll}>
      {rows.length ? (
        <Bars rows={rows} />
      ) : (
        <EmptyState art={<NoInvoicesArt size={72} />} title="Nobody sold yet in these days.">What each seat sold against its target shows here.</EmptyState>
      )}
    </GlanceCard>
  );
}

/** Which team is ahead: each team right under the one shown, its people's sales against theirs. */
export function TeamsCard({ board }: { board: TeamBoard }) {
  const parentOf = new Map(board.units.map((unit) => [unit.id, unit.parentId]));
  const topOf = (unitId: number, tops: Set<number>): number | null => {
    let at: number | null | undefined = unitId;
    while (at != null) {
      if (tops.has(at)) return at;
      at = parentOf.get(at);
    }
    return null;
  };
  const tops = new Set(
    board.units
      .filter((unit) => unit.parentId != null && board.rootIds.includes(unit.parentId))
      .map((unit) => unit.id),
  );
  const sums = new Map<number, { sold: number; target: number }>();
  for (const seat of board.seats) {
    const top = topOf(seat.unitId, tops);
    if (top == null) continue;
    const now = sums.get(top) ?? { sold: 0, target: 0 };
    sums.set(top, { sold: now.sold + seat.sold, target: now.target + (seat.target ?? 0) });
  }
  const rows = board.units
    .filter((unit) => tops.has(unit.id))
    .map((unit) => ({ unit, ...(sums.get(unit.id) ?? { sold: 0, target: 0 }) }))
    .filter((row) => row.sold > 0 || row.target > 0)
    .sort((a, b) => b.sold - a.sold)
    .map((row) => ({
      key: row.unit.id,
      label: row.unit.name,
      sub: row.target
        ? `${Math.round((row.sold / row.target) * 100)}% of ${shortPeso(row.target)}`
        : "No target",
      value: row.sold,
      mark: row.target || null,
      tone: toneOf(row.sold, row.target || null, board.pace),
    }));
  if (!rows.length) return null;
  return (
    <GlanceCard title="Teams ahead" note="Sold against their targets" to="/my-team">
      <Bars rows={rows} />
    </GlanceCard>
  );
}

/** Each desk's speed as Speed draws it (average, late share, half took, slowest 10%). */
export function SpeedCards({
  report,
  steps = ["management", "finance", "dispatch", "road"],
}: {
  report: SpeedReport;
  steps?: string[];
}) {
  const shown = report.steps.filter((step) => steps.includes(step.step));
  return (
    <div
      className={`grid gap-3 ${shown.length > 2 ? "sm:grid-cols-2 xl:grid-cols-4" : "sm:grid-cols-2"}`}
    >
      {shown.map((step) => (
        <Link key={step.step} to={`/speed?step=${step.step}`} className="block rounded-2xl">
          <StepCard step={step} />
        </Link>
      ))}
    </div>
  );
}

/** Placed to delivered, and the share of it each desk took. */
export function PlacedToDeliveredCard({ report }: { report: SpeedReport }) {
  const parts = (["management", "finance", "dispatch", "road"] as const)
    .map((key) => report.steps.find((step) => step.step === key))
    .filter((step): step is NonNullable<typeof step> => Boolean(step?.orders));
  const top = Math.max(1, ...parts.map((step) => step.avgMinutes));
  const COLOR: Record<string, string> = {
    management: "bg-violet-500",
    finance: "bg-amber-500",
    dispatch: "bg-sky-500",
    road: "bg-teal-500",
  };
  const NAME: Record<string, string> = {
    management: "Management",
    finance: "Finance",
    dispatch: "Dispatch",
    road: "Courier / rider",
  };
  return (
    <GlanceCard
      title="Placed to delivered"
      note={`${counted(report.endToEnd.orders, "order")} delivered`}
      to="/speed"
    >
      <div className="text-3xl font-semibold tracking-tight text-slate-900 tabular-nums">
        {report.endToEnd.orders ? took(report.endToEnd.avgMinutes) : "—"}
      </div>
      <div className="mb-3 text-xs text-slate-500">on average, from placing to the customer</div>
      <ul className="grid gap-2">
        {parts.map((step) => (
          <li
            key={step.step}
            className="grid grid-cols-[7rem_minmax(0,1fr)_4.5rem] items-center gap-3 text-[13px]"
          >
            <span className="text-slate-600">{NAME[step.step]}</span>
            <span className="h-2 overflow-hidden rounded-full bg-slate-100">
              <span
                className={`block h-full rounded-full ${COLOR[step.step]}`}
                style={{ width: `${(step.avgMinutes / top) * 100}%` }}
              />
            </span>
            <span className="text-right font-semibold tabular-nums">{took(step.avgMinutes)}</span>
          </li>
        ))}
      </ul>
    </GlanceCard>
  );
}

/** A team lead's Home: his team's orders right now, who sells most, the medicines and customers,
 *  and how long the desks take with his team's orders. */
export function LeadGlance() {
  const board = useBoard();
  const speed = useSpeed();
  return (
    <>
      {board.data && (
        <section aria-label="The team at a glance" className="grid gap-3 lg:grid-cols-2">
          <PeopleCard board={board.data} title="Who sold most in the team" />
          <OrdersNowCard board={board.data} />
          <MedicinesCard board={board.data} />
          <CustomersCard board={board.data} />
        </section>
      )}
      {speed.data && (
        <SpeedCards report={speed.data} steps={["management", "finance", "dispatch"]} />
      )}
    </>
  );
}

/** One desk's Home: how fast it is, and each person on it (slowest first). */
export function DeskGlance({ steps, people }: { steps: string[]; people: string }) {
  const speed = useSpeed();
  if (!speed.data) return null;
  const mine = speed.data.people
    .filter((person) => person.step === people)
    .sort((a, b) => b.avgMinutes - a.avgMinutes);
  const limit = speed.data.steps.find((step) => step.step === people)?.lateAfterMinutes ?? 60;
  return (
    <section
      aria-label="This desk at a glance"
      className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"
    >
      <SpeedCards report={speed.data} steps={steps} />
      <GlanceCard
        title="Who takes how long"
        note={`limit ${took(limit)}`}
        to={`/speed?step=${people}`}
      >
        {mine.length ? (
          <Bars
            rows={mine.map((person) => ({
              key: person.personId,
              label: person.name,
              sub: `${counted(person.orders, "order")}${person.late ? ` · ${person.late} late` : ""}`,
              value: Math.round(person.avgMinutes),
              mark: limit,
              tone: person.avgMinutes > limit ? "bg-rose-500" : "bg-emerald-500",
            }))}
            format={(minutes) => took(minutes)}
          />
        ) : (
          <EmptyState art={<NoInvoicesArt size={72} />} title="Nobody moved an order on in these days.">How long each person took to move an order on shows here.</EmptyState>
        )}
      </GlanceCard>
    </section>
  );
}

const TONE_BAR: Record<string, string> = {
  on: "bg-emerald-500",
  behind: "bg-amber-400",
  far: "bg-rose-500",
  none: "bg-slate-400",
};

/** What "Sales this month" opens, on the Home: every channel against its target, with its head,
 *  people and customers, and what it sold today. */
export function ChannelSalesCard({
  channels,
  label,
  title = "Sales by channel",
  head,
  all = false,
}: {
  channels: ChannelFigures[];
  label: string;
  title?: string;
  head?: ReactNode;
  /** Every channel, none folded (the CEO's Home, Aryan 19 Nov: "don't write 3 more, show all"). */
  all?: boolean;
}) {
  const report = useQuery({
    queryKey: ["reports", "channels"],
    queryFn: () => api<ChannelReport>("/api/reports/channels"),
  });
  const extra = new Map((report.data?.channels ?? []).map((row) => [row.code, row]));
  const sorted = [...channels].sort((a, b) => b.sold - a.sold);
  const { shown, seeAll } = useSeeAll(sorted, all ? sorted.length : 5);
  const sold = channels.reduce((sum, row) => sum + row.sold, 0);
  return (
    <GlanceCard
      title={title}
      note={head ? undefined : `${shortPeso(sold)} sold · ${label}`}
      to="/divisions"
      seeAll={seeAll}
      head={head}
    >
      <Bars
        rows={shown.map((row) => {
          const more = row.people != null ? { people: row.people, customers: row.customers ?? 0 } : extra.get(row.code);
          return {
            // The sheet's channels are named by their box on the Company tree (no code).
            key: row.code || `box-${row.id}`,
            label: row.code ? `${row.code} · ${row.name}` : row.name,
            sub: [
              row.head ?? "No head named",
              // "1 person" (29 Nov: Javed's own line said "1 people").
              more ? `${counted(more.people, "person", "people")} · ${counted(more.customers, "customer")}` : null,
              row.today ? `today ${shortPeso(row.today)}` : null,
              row.pct != null ? `${row.pct}% of ${shortPeso(row.target ?? 0)}` : "No target",
            ]
              .filter(Boolean)
              .join(" · "),
            value: row.sold,
            mark: row.target,
            tone: TONE_BAR[row.tone] ?? "bg-slate-400",
          };
        })}
      />
    </GlanceCard>
  );
}

const _AGE: {
  key: "current" | "d30" | "d60" | "d90" | "older" | "onDelivery";
  label: string;
  color: string;
}[] = [
  { key: "current", label: "Not due yet", color: "bg-emerald-500" },
  { key: "d30", label: "1–30 days late", color: "bg-amber-400" },
  { key: "d60", label: "31–60 days", color: "bg-orange-500" },
  { key: "d90", label: "61–90 days", color: "bg-rose-500" },
  { key: "older", label: "Over 90 days", color: "bg-rose-700" },
  { key: "onDelivery", label: "Due on delivery", color: "bg-sky-400" },
];

/** Whose a guarantee letter's money is, in Collections' words ("The agency pays: PCSO's guarantee
 *  letter"; part of it: "₱216 of it the agency pays: …"). */
export function agencyWords(part: { amount: number; agency: string | null }, owed: number): string {
  const whose = part.agency ? `${part.agency}'s guarantee letter` : "a guarantee letter";
  return part.amount >= owed ? `The agency pays: ${whose}` : `${shortPeso(part.amount)} of it the agency pays: ${whose}`;
}

/** What customers owe, big: how late it is and who owes most, from the same report as its page;
 *  cash on delivery not delivered yet is said apart, not in the total. `apart` (the CEO's Home, 29
 *  Nov): what else waits, named, by the one rule (finance/dues.ts): paid in advance and not checked
 *  by Finance yet (not owed till then), and of the total the guarantee letters' money the agencies
 *  pay, patient by patient (not the patients' own debt). */
export function OwedCard({
  apart,
}: {
  apart?: {
    awaitingCheck?: { amount: number; orders: number };
    agency?: { amount: number; customers: { customerId: number; amount: number; agency: string | null }[] };
  };
} = {}) {
  // Added up on the server from the same invoices as the page (22 Nov: the card downloaded every
  // invoice, 800 KB, to show five names).
  const query = useQuery({
    queryKey: ["finance", "owed", "glance"],
    queryFn: () => api<OwedGlance>("/api/finance/owed/glance"),
  });
  const data = query.data;
  const customers = data?.customers ?? [];
  const { shown, seeAll } = useSeeAll(customers, 5);
  if (!data) return null;
  const total = data.totals.owed;
  const agency = apart?.agency;
  const agencyOf = new Map((agency?.customers ?? []).map((one) => [one.customerId, one]));
  const awaiting = apart?.awaitingCheck;
  const ages = [
    { label: "Not due yet", color: "bg-emerald-500", amount: data.ages.notDue },
    { label: "1–30 days late", color: "bg-amber-400", amount: data.ages.d30 },
    { label: "31–60 days", color: "bg-orange-500", amount: data.ages.d60 },
    { label: "Over 60 days", color: "bg-rose-600", amount: data.ages.older },
  ];
  return (
    <GlanceCard
      title="Customers owe us"
      note={counted(data.totals.customers, "customer")}
      to="/owed"
      seeAll={seeAll}
      head={
        <>
          <div className="text-3xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {shortPeso(total)}
          </div>
          <div
            className={`text-xs ${data.totals.overdue ? "font-semibold text-rose-600" : "text-slate-500"}`}
          >
            {data.totals.overdue
              ? `${shortPeso(data.totals.overdue)} past due`
              : "Nothing past due"}
            {data.totals.onDelivery > 0 && (
              <span className="font-normal text-sky-700">
                {" "}
                · cash on delivery to come {shortPeso(data.totals.onDelivery)}, apart
              </span>
            )}
            {awaiting && awaiting.orders > 0 && (
              <span className="font-normal text-sky-700" title={exactPeso(awaiting.amount)}>
                {" "}
                · paid in advance {shortPeso(awaiting.amount)}, Finance checking it, apart
              </span>
            )}
          </div>
          {agency && agency.amount > 0 && (
            <div className="mt-0.5 text-xs text-violet-800" title={exactPeso(agency.amount)}>
              Of it {shortPeso(agency.amount)} the agencies pay: guarantee letters of {counted(agency.customers.length, "patient")}
            </div>
          )}
        </>
      }
    >
      <div className="flex h-3 overflow-hidden rounded-full bg-slate-100">
        {ages
          .filter((age) => age.amount > 0)
          .map((age) => (
            <span
              key={age.label}
              className={age.color}
              style={{ width: `${(age.amount / Math.max(1, total)) * 100}%` }}
              title={`${age.label}: ${shortPeso(age.amount)}`}
            />
          ))}
      </div>
      <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
        {ages.map((age) => (
          <li key={age.label} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-slate-500">
              <span className={`size-2 rounded-full ${age.color}`} /> {age.label}
            </span>
            <span
              className={`font-semibold tabular-nums ${age.amount ? "text-slate-800" : "text-slate-300"}`}
            >
              {shortPeso(age.amount)}
            </span>
          </li>
        ))}
      </ul>
      <ul className="mt-4 divide-y divide-slate-100 border-t border-slate-100">
        {shown.map((row) => (
          <li key={row.id}>
            <Link
              to={`/customers/${row.id}`}
              className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-2 hover:bg-slate-50"
            >
              <span className="min-w-0">
                <span className="block truncate text-[13px] font-semibold text-slate-800">
                  {row.name}
                </span>
                <span className="block truncate text-[11px] text-slate-500">
                  {[row.medrep, row.team, counted(row.invoices, "invoice")]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                {/* A guarantee letter's money is the agency's to pay, as Collections says it. */}
                {agencyOf.has(row.id) && (
                  <span className="block truncate text-[11px] font-medium text-violet-800">
                    {agencyWords(agencyOf.get(row.id) as { amount: number; agency: string | null }, row.total)}
                  </span>
                )}
              </span>
              <span className="shrink-0 text-right">
                <span className="block text-[13px] font-semibold tabular-nums text-slate-900">
                  {shortPeso(row.total)}
                </span>
                <span
                  className={`block text-[11px] ${row.late ? "font-semibold text-rose-600" : "text-slate-400"}`}
                >
                  {row.late ? `${shortPeso(row.late)} · ${row.oldest}d late` : "not late"}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </GlanceCard>
  );
}

/** The month's money in: how it came (bank, cash, check…) and day by day. */
export function CollectedCard({ head, all = false }: { head?: ReactNode; all?: boolean }) {
  const query = useQuery({
    queryKey: ["payments", "glance"],
    queryFn: () => api<PaymentList>("/api/payments"),
  });
  const data = query.data;
  // Five payments, then See more: on the CEO's Home it stays as tall as Sales this month beside it
  // (Aryan, 20 Nov: "it runs far down the page"); the whole list opens in place or on Payments.
  const { shown, seeAll } = useSeeAll(data?.rows ?? [], 5);
  if (!data) return null;
  const top = Math.max(1, ...data.byDay.map((one) => one.amount));
  // Money only, as Finance's Home and Payments received count it.
  const notMoney = data.byMethod
    .filter((one) => ["points", "withholding", "credit", "deduction"].includes(one.method))
    .reduce((sum, one) => sum + one.amount, 0);
  return (
    <GlanceCard title="Collected" note={data.monthLabel} to="/payments" seeAll={seeAll} head={head}>
      {!head && (
        <>
          <div className="text-3xl font-semibold tracking-tight text-emerald-700 tabular-nums">
            {shortPeso(data.sum - notMoney)}
          </div>
          <div className="mb-3 text-xs text-slate-500">
            {counted(data.total, "payment")} received
          </div>
        </>
      )}
      {data.byDay.length > 0 && (
        <div
          className="mb-4 flex h-16 items-end gap-1"
          role="img"
          aria-label="Collected day by day"
        >
          {data.byDay.map((one) => (
            <span
              key={one.day}
              className="min-w-1 max-w-6 flex-1 rounded-t bg-emerald-400/80"
              style={{ height: `${Math.max(6, (one.amount / top) * 100)}%` }}
              title={`${one.day}: ${shortPeso(one.amount)}`}
            />
          ))}
        </div>
      )}
      <Bars
        rows={data.byMethod.map((one) => ({
          key: one.method,
          label: one.label,
          sub: counted(one.count, "payment"),
          value: one.amount,
        }))}
        color="bg-emerald-500"
      />
      {shown.length > 0 && (
        <ul className="mt-4 divide-y divide-slate-100 border-t border-slate-100">
          {shown.map((row) => (
            <li key={row.id} className="flex items-center justify-between gap-3 py-2 text-[13px]">
              <span className="min-w-0">
                <span className="block truncate font-medium text-slate-800">{row.customer}</span>
                <span className="block text-[11px] text-slate-500">
                  {dayLabel(row.paidOn)} · {row.methodLabel}
                  {row.reference ? ` · ${row.reference}` : ""}
                </span>
              </span>
              <span className="shrink-0 font-semibold tabular-nums text-emerald-700">
                {shortPeso(row.amount)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </GlanceCard>
  );
}
