// The CEO Home's practical parts (docs/PLAN.md 40, Aryan, 7 Dec: "my data is scattered; I can't tell
// what matters most; who bought the most is far down and small; who is whose head, whose MedRep
// brought how many orders and from where: the whole chain, there is nothing like it; a proper
// section for the hospitals under us, the doctors, the orders, the stock and where it is"):
//  - TopThree: who bought most, who sold most, what sold most, big, right under the month's figures.
//  - SalesChain: each business with its head, its teams with their team lead, each person, and under a
//    MedRep the customers the orders came from. Every number adds up to the one above it.
//  - CompanySections: hospitals, doctors, orders and stock, each one block with its own doors.
// All of it reads what the other pages read (the team board, the customers report, the report
// maker), for the days picked at the top of Home, so a figure here is the same figure there.

import type { CeoHome, CompanyGlance, Insight, ReportAsk, ReportResult, TeamBoard, TeamSeatCard } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { Boxes, Building2, ChevronDown, ChevronRight, ClipboardList, Stethoscope } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { counted, exactPeso, shortPeso } from "../ceo";
import { reportHref } from "./report-maker";

const CARD = "min-w-0 rounded-2xl border border-slate-200 bg-white";
const num = (n: number) => n.toLocaleString("en-PH");
const KINDS: Record<string, string> = { hospital: "Hospitals", government: "Government accounts", doctor: "Doctors", patient: "Patients", distributor: "Distributors", drugstore: "Drugstores" };
const STEP: Record<string, string> = {
  pending_approval: "At Management",
  finance_check: "At Finance",
  ready_for_invoice: "Credit check",
  ready_for_dispatch: "To pack",
  packing: "Packing",
  shipped: "On the road",
  completed: "Delivered",
  on_hold: "On hold",
  exception: "Exception",
};
/** The orders the teams' pages count as placed: sent in, not cancelled. */
const PLACED = [{ field: "status", op: "not_in", value: ["draft", "cancelled"] }];

/** Where a seat works, in a few words: its place's towns, else the place's own name ("HOS | PASAY"
 *  reads "PASAY"); nothing when the place is only named after the person sitting in it. */
export function placeOf(seat: TeamSeatCard): string | null {
  if (!seat.area) return null;
  if (seat.area.cities?.length) return seat.area.cities.join(", ");
  if (!seat.person) return seat.area.name;
  const place = seat.area.name.split("|").pop()?.trim() ?? "";
  const name = seat.person.name.toLowerCase();
  const words = place.toLowerCase().split(/[^a-zñ]+/).filter((word) => word.length > 1);
  return !words.length || words.some((word) => name.includes(word)) ? null : place;
}

// ---- Who bought most, who sold most, what sold most ----

type TopRow = { key: string | number; name: string; sub: string; value: number; to: string | null };

function TopList({ title, note, all, rows, empty }: { title: string; note: string; all: { to: string; label: string }; rows: TopRow[]; empty: string }) {
  const top = Math.max(1, ...rows.map((row) => row.value));
  return (
    <div className={`${CARD} p-4 sm:p-5`}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-[15px] font-semibold tracking-tight text-slate-900">{title}</h3>
        <Link to={all.to} className="shrink-0 text-xs font-semibold text-brand-dark hover:underline">
          {all.label} →
        </Link>
      </div>
      <p className="mb-3 text-[11.5px] text-slate-500">{note}</p>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 px-3 py-6 text-center text-[13px] text-slate-500">{empty}</p>
      ) : (
        <ol className="flex flex-col">
          {rows.map((row, at) => {
            const inside = (
              <>
                <span className={`grid size-6 shrink-0 place-items-center rounded-full text-[11.5px] font-bold ${at === 0 ? "bg-amber-400 text-white" : "bg-slate-100 text-slate-600"}`}>{at + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[13.5px] font-semibold text-slate-900">{row.name}</span>
                    <span className="shrink-0 text-[13.5px] font-bold text-slate-900 tabular-nums" title={exactPeso(row.value)}>
                      {shortPeso(row.value)}
                    </span>
                  </span>
                  <span className="block truncate text-[11.5px] text-slate-500">{row.sub}</span>
                  <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <span className="block h-full rounded-full bg-emerald-500" style={{ width: `${Math.max(2, (row.value / top) * 100)}%` }} />
                  </span>
                </span>
              </>
            );
            return (
              <li key={row.key}>
                {row.to ? (
                  <Link to={row.to} className="-mx-2 flex items-start gap-2.5 rounded-xl px-2 py-2 hover:bg-slate-50">
                    {inside}
                  </Link>
                ) : (
                  <div className="-mx-2 flex items-start gap-2.5 px-2 py-2">{inside}</div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

export function TopThree({ board, people }: { board: TeamBoard; people: boolean }) {
  // The Top customers report, for the same days: what each bought (invoiced, without VAT).
  const customers = useQuery({
    queryKey: ["ceo", "top-customers", board.from, board.to],
    queryFn: () => api<Insight>(`/api/books/insights/customers?from=${board.from}&to=${board.to}`),
    staleTime: 60_000,
  });
  const leadOf = leadNames(board);
  const bought = (customers.data?.rows ?? [])
    .filter((row) => Number(row.net ?? 0) > 0)
    .sort((a, b) => Number(b.net) - Number(a.net));
  const sellers = board.seats.filter((seat) => seat.person && seat.sold > 0).sort((a, b) => b.sold - a.sold);
  return (
    <section aria-labelledby="top-three" className="scroll-mt-28 space-y-3" id="top">
      <SectionTitle id="top-three" title="Who bought most, who sold most, what sold most" sub="Sold is what was invoiced, without VAT: the same figure as Sales above." />
      <div className="grid gap-3 lg:grid-cols-3">
        <TopList
          title="Who bought most"
          note="Customers, biggest first"
          all={{ to: "/key-reports/customers", label: bought.length ? `All ${num(bought.length)}` : "Top customers" }}
          empty={customers.isLoading ? "Reading…" : "Nobody was invoiced in these days."}
          rows={bought.slice(0, 8).map((row, at) => ({
            key: `${row._link ?? at}`,
            name: String(row.customer ?? ""),
            sub: [row.kind, row.city, row.lookedAfter && row.lookedAfter !== "—" ? `with ${row.lookedAfter}` : null].filter(Boolean).join(" · "),
            value: Number(row.net ?? 0),
            to: typeof row._link === "string" ? row._link : null,
          }))}
        />
        <TopList
          title="Who sold most"
          note="Our people, biggest first"
          all={{ to: "/sales-performance", label: sellers.length ? `All ${num(sellers.length)}` : "Sales performance" }}
          empty="Nobody sold yet in these days."
          rows={sellers.slice(0, 8).map((seat) => ({
            key: seat.seatId,
            name: seat.person?.name ?? "",
            sub: [placeOf(seat) ?? seat.title, leadOf(seat) ? `under ${leadOf(seat)}` : null, seat.placed ? counted(seat.placed, "order") : null].filter(Boolean).join(" · "),
            value: seat.sold,
            to: people && seat.person ? `/custom-report?person=${seat.person.id}` : `/my-team/seat/${seat.seatId}`,
          }))}
        />
        <TopList
          title="What sold most"
          note="Medicines, by value"
          all={{ to: "/books/reports/top-medicines", label: "All medicines sold" }}
          empty="No medicine was invoiced in these days."
          rows={board.topMedicines.slice(0, 8).map((one) => ({
            key: one.name,
            name: one.name,
            sub: `${num(one.qty)} pcs`,
            value: one.value,
            to: one.id ? `/medicines/${one.id}` : null,
          }))}
        />
      </div>
    </section>
  );
}

export function SectionTitle({ id, title, sub, right }: { id: string; title: string; sub?: string; right?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
      <div className="min-w-0">
        <h2 id={id} className="text-[17px] font-semibold tracking-tight text-slate-900">
          {title}
        </h2>
        {sub && <p className="text-[12.5px] text-slate-500">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

// ---- The chain: business and its head, team and its team lead, each person, the customers ----

type Sum = { placed: number; placedValue: number; sold: number; target: number; customers: number; owed: number; who: Set<number>; vacant: number };
type ChainRow = {
  key: string;
  depth: number;
  name: string;
  sub: string;
  to: string;
  seat: TeamSeatCard | null;
  sum: Sum;
  children: ChainRow[];
  /** Boxes under this one with no target, no order and no sale in the days: one quiet line at the
   *  foot (the people of a desk that doesn't sell, such as the guarantee letters' desk), not a row
   *  of zeros each. */
  quiet: { name: string; to: string; people: number }[];
};

const sumOf = (seats: TeamSeatCard[]): Sum => ({
  placed: seats.reduce((all, seat) => all + seat.placed, 0),
  placedValue: seats.reduce((all, seat) => all + seat.placedValue, 0),
  sold: seats.reduce((all, seat) => all + seat.sold, 0),
  target: seats.reduce((all, seat) => all + (seat.target ?? 0), 0),
  customers: seats.reduce((all, seat) => all + seat.customers, 0),
  owed: seats.reduce((all, seat) => all + seat.owed, 0),
  who: new Set(seats.flatMap((seat) => (seat.person ? [seat.person.id] : []))),
  vacant: seats.filter((seat) => !seat.person).length,
});

/** Who a seat answers to: the lead of its box, else of the nearest box above that has one. */
function leadNames(board: TeamBoard): (seat: TeamSeatCard) => string | null {
  const unitOf = new Map(board.units.map((unit) => [unit.id, unit]));
  const seatOf = new Map(board.seats.map((seat) => [seat.seatId, seat]));
  return (seat) => {
    let unit = unitOf.get(seat.unitId);
    while (unit) {
      const lead = unit.leadSeatId ? seatOf.get(unit.leadSeatId) : undefined;
      if (lead?.person && lead.seatId !== seat.seatId) return lead.person.name;
      unit = unit.parentId ? unitOf.get(unit.parentId) : undefined;
    }
    return null;
  };
}

/** The selling businesses as the company tree has them, each with every seat under it. A box
 *  with no lead and no seat of its own (a line that only groups teams) is left out and its teams
 *  move up one step, so the chain reads head, team lead, person with nothing empty in between. */
export function chainOf(board: TeamBoard): ChainRow[] {
  const seatsIn = new Map<number, TeamSeatCard[]>();
  for (const seat of board.seats) seatsIn.set(seat.unitId, [...(seatsIn.get(seat.unitId) ?? []), seat]);
  const kids = (id: number) => board.units.filter((unit) => unit.parentId === id);
  const under = (id: number): TeamSeatCard[] => [...(seatsIn.get(id) ?? []), ...kids(id).flatMap((unit) => under(unit.id))];
  const seatRow = (seat: TeamSeatCard, depth: number, own = false): ChainRow => ({
    key: `s${seat.seatId}`,
    depth,
    name: seat.person?.name ?? "Vacant",
    sub: [own ? "their own orders" : null, seat.title, placeOf(seat)].filter((part, at, all) => part && all.indexOf(part) === at).join(" · "),
    to: `/my-team/seat/${seat.seatId}`,
    seat,
    sum: sumOf([seat]),
    children: [],
    quiet: [],
  });
  const leadOf = leadNames(board);
  const idle = (sum: Sum) => !sum.target && !sum.placed && !sum.sold;
  const unitRows = (id: number, depth: number, top = false): ChainRow[] =>
    kids(id).flatMap((unit) => {
      const own = seatsIn.get(unit.id) ?? [];
      const lead = own.find((seat) => seat.seatId === unit.leadSeatId) ?? null;
      const sellers = own.filter((seat) => seat !== lead);
      if (!lead && !sellers.length) return unitRows(unit.id, depth);
      const all = under(unit.id);
      const sum = sumOf(all);
      const below = unitRows(unit.id, depth + 1);
      const leadName = lead?.person?.name ?? (lead?.acting ? `${lead.acting.name} (covering)` : null);
      const above = all[0] ? leadOf(all[0]) : null;
      const people = [
        // A head or team lead who took orders themself is a line too, so the lines add up to the box.
        ...(lead && (lead.placed > 0 || lead.sold > 0) ? [seatRow(lead, depth + 1, true)] : []),
        ...sellers.sort((a, b) => b.placedValue - a.placedValue || b.sold - a.sold || (a.person ? 0 : 1) - (b.person ? 0 : 1)).map((seat) => seatRow(seat, depth + 1)),
      ];
      return [
        {
          key: `u${unit.id}`,
          depth,
          name: unit.name,
          sub: [
            leadName ? `${top ? "Head" : "Team lead"}: ${leadName}` : lead ? "Lead's seat vacant" : above ? `under ${above}` : "No lead named",
            counted(sum.who.size, "person", "people"),
            sum.vacant ? `${sum.vacant} vacant` : null,
          ]
            .filter(Boolean)
            .join(" · "),
          to: `/my-team?unit=${unit.id}`,
          seat: null,
          sum,
          children: [...below.filter((row) => !idle(row.sum)), ...people],
          quiet: below.filter((row) => idle(row.sum)).map((row) => ({ name: row.name, to: row.to, people: row.sum.who.size })),
        },
      ];
    });
  return board.rootIds.flatMap((root) => unitRows(root, 0, true)).filter((row) => board.units.find((unit) => `u${unit.id}` === row.key)?.kind === "business");
}

const GRID = "grid grid-cols-[minmax(0,1fr)_3.5rem_5rem] items-center gap-x-3 md:grid-cols-[minmax(0,1fr)_4rem_5.5rem_5.5rem_7.5rem_4.5rem_5.5rem]";

export function SalesChain({ board }: { board: TeamBoard }) {
  const [params, setParams] = useSearchParams();
  const rows = chainOf(board);
  // The teams' lines, without the people: what "all" opens (each MedRep's customers open on a press).
  const boxes = (list: ChainRow[]): string[] => list.flatMap((row) => (row.seat ? [] : [row.key, ...boxes(row.children)]));
  // Nothing picked yet: each business shows its teams. "all": every team shows its people.
  const openOf = (asked: string | null) => new Set(asked === null ? rows.map((row) => row.key) : asked === "all" ? boxes(rows) : asked.split(",").filter(Boolean));
  const open = openOf(params.get("chain"));
  const write = (change: (list: Set<string>) => string) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        next.set("chain", change(openOf(now.get("chain"))));
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  const toggle = (key: string) =>
    write((list) => {
      if (list.has(key)) list.delete(key);
      else list.add(key);
      return [...list].join(",");
    });
  const total = rows.reduce(
    (all, row) => ({ placed: all.placed + row.sum.placed, placedValue: all.placedValue + row.sum.placedValue, sold: all.sold + row.sum.sold, target: all.target + row.sum.target }),
    { placed: 0, placedValue: 0, sold: 0, target: 0 },
  );
  const flat: (ChainRow | { key: string; depth: number; also: ChainRow["quiet"] })[] = [];
  const walk = (list: ChainRow[]) => {
    for (const row of list) {
      flat.push(row);
      if (!open.has(row.key)) continue;
      walk(row.children);
      if (row.quiet.length) flat.push({ key: `${row.key}-also`, depth: row.depth + 1, also: row.quiet });
    }
  };
  walk(rows);
  return (
    <section aria-labelledby="chain-title" id="chain" className="scroll-mt-28 space-y-3">
      <SectionTitle
        id="chain-title"
        title="The sales chain"
        sub="Each business and its head, its teams and their team lead, each person, and the customers the orders came from. Press a line to open what is under it."
        right={
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => write(() => "all")} className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-emerald-300 hover:text-emerald-800">
              Open all
            </button>
            <button type="button" onClick={() => write(() => "")} className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-emerald-300 hover:text-emerald-800">
              Close all
            </button>
            <Link to="/company/sales" className="ml-1 text-xs font-semibold text-brand-dark hover:underline">
              Company tree →
            </Link>
          </div>
        }
      />
      <div className={`${CARD} overflow-hidden`}>
        <div className={`${GRID} border-b border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-semibold tracking-wide text-slate-500 uppercase sm:px-4`}>
          <span>Business · head · team · MedRep</span>
          <span className="text-right">Orders</span>
          <span className="text-right">Ordered</span>
          <span className="hidden text-right md:block">Sold</span>
          <span className="hidden md:block">Of target</span>
          <span className="hidden text-right md:block">Customers</span>
          <span className="hidden text-right md:block">Owed</span>
        </div>
        {flat.length === 0 && <p className="px-4 py-8 text-center text-[13px] text-slate-500">No selling business is on the company tree yet.</p>}
        <ul>
          {flat.map((row) => {
            if ("also" in row)
              return (
                <li key={row.key} className="border-t border-slate-100 px-3 py-2 text-[12.5px] text-slate-500 sm:px-4">
                  <span style={{ paddingLeft: `${row.depth * 1.25 + 1.5}rem` }} className="block">
                    Also here, with no target and no order in these days:{" "}
                    {row.also.map((one, at) => (
                      <span key={one.to}>
                        {at > 0 && ", "}
                        <Link to={one.to} className="font-semibold text-brand-dark hover:underline">
                          {one.name}
                        </Link>{" "}
                        ({counted(one.people, "person", "people")})
                      </span>
                    ))}
                  </span>
                </li>
              );
            const isOpen = open.has(row.key);
            const pct = row.sum.target > 0 ? (row.sum.sold / row.sum.target) * 100 : null;
            const top = row.depth === 0;
            return (
              <li key={row.key} className={top ? "border-t border-slate-200 first:border-t-0" : "border-t border-slate-100"}>
                <div
                  role="button"
                  tabIndex={0}
                  aria-expanded={isOpen}
                  onClick={(event) => {
                    if (!(event.target as HTMLElement).closest("a")) toggle(row.key);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      toggle(row.key);
                    }
                  }}
                  className={`${GRID} cursor-pointer px-3 py-2.5 hover:bg-emerald-50/50 sm:px-4 ${top ? "bg-slate-50/60" : ""}`}
                >
                  <span className="flex min-w-0 items-center gap-2" style={{ paddingLeft: `${row.depth * 1.25}rem` }}>
                    {isOpen ? <ChevronDown className="size-4 shrink-0 text-slate-500" /> : <ChevronRight className="size-4 shrink-0 text-slate-400" />}
                    <span className="min-w-0">
                      <span className="flex items-baseline gap-2">
                        <span className={`min-w-0 md:truncate ${top ? "text-[15px] font-bold" : row.seat ? "text-[13.5px] font-medium" : "text-[14px] font-semibold"} ${row.seat && !row.seat.person ? "text-rose-600" : "text-slate-900"}`}>{row.name}</span>
                        <Link to={row.to} className="shrink-0 text-[11.5px] font-semibold text-brand-dark hover:underline" title={row.seat ? "Open this seat's page" : "Open this team's page"}>
                          Open
                        </Link>
                      </span>
                      <span className="block text-[12px] text-slate-500 md:truncate">{row.sub}</span>
                    </span>
                  </span>
                  <span className={`text-right tabular-nums ${row.sum.placed ? "font-semibold text-slate-900" : "text-slate-300"} text-[13.5px]`}>{num(row.sum.placed)}</span>
                  <span className={`text-right text-[13.5px] tabular-nums ${row.sum.placedValue ? "text-slate-900" : "text-slate-300"}`} title={exactPeso(row.sum.placedValue)}>
                    {shortPeso(row.sum.placedValue)}
                  </span>
                  <span className={`hidden text-right text-[13.5px] tabular-nums md:block ${row.sum.sold ? "font-semibold text-slate-900" : "text-slate-300"}`} title={exactPeso(row.sum.sold)}>
                    {shortPeso(row.sum.sold)}
                  </span>
                  <span className="hidden md:block">
                    {pct === null ? (
                      <span className="text-[12px] text-slate-300">No target</span>
                    ) : (
                      <span className="flex items-center gap-1.5">
                        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                          <span className={`block h-full rounded-full ${pct >= board.pace * 100 ? "bg-emerald-500" : pct >= board.pace * 60 ? "bg-amber-500" : "bg-rose-500"}`} style={{ width: `${Math.min(100, Math.max(pct, row.sum.sold ? 3 : 0))}%` }} />
                        </span>
                        <span className="w-9 shrink-0 text-right text-[12px] text-slate-600 tabular-nums" title={`of ${exactPeso(row.sum.target)}`}>
                          {Math.round(pct)}%
                        </span>
                      </span>
                    )}
                  </span>
                  <span className="hidden text-right text-[13.5px] text-slate-700 tabular-nums md:block">{num(row.sum.customers)}</span>
                  <span className={`hidden text-right text-[13.5px] tabular-nums md:block ${row.sum.owed ? "text-slate-700" : "text-slate-300"}`} title={exactPeso(row.sum.owed)}>
                    {shortPeso(row.sum.owed)}
                  </span>
                </div>
                {row.seat && isOpen && <SeatOrders seat={row.seat} depth={row.depth} from={board.from} to={board.to} />}
              </li>
            );
          })}
        </ul>
        {flat.length > 0 && (
          <div className={`${GRID} border-t border-slate-200 bg-slate-50 px-3 py-2.5 text-[13.5px] font-semibold text-slate-900 sm:px-4`}>
            <span>All selling businesses</span>
            <span className="text-right tabular-nums">{num(total.placed)}</span>
            <span className="text-right tabular-nums" title={exactPeso(total.placedValue)}>
              {shortPeso(total.placedValue)}
            </span>
            <span className="hidden text-right tabular-nums md:block" title={exactPeso(total.sold)}>
              {shortPeso(total.sold)}
            </span>
            <span className="hidden text-[12px] font-normal text-slate-500 md:block">{total.target ? `${Math.round((total.sold / total.target) * 100)}% of ${shortPeso(total.target)}` : ""}</span>
            <span className="hidden md:block" />
            <span className="hidden md:block" />
          </div>
        )}
      </div>
      <p className="text-[12px] text-slate-500">Orders and Ordered: what was placed in the days picked, with VAT. Sold: what was invoiced, without VAT. Customers and Owed: as they stand today.</p>
    </section>
  );
}

/** Where a seat's orders came from: each customer with their town, how many orders and how much. */
function SeatOrders({ seat, depth, from, to }: { seat: TeamSeatCard; depth: number; from: string; to: string }) {
  const base: ReportAsk = { source: "orders", range: "custom", from, to, dateField: "placed", filters: [...PLACED, { field: "seat", op: "id", value: String(seat.seatId) }] };
  const query = useQuery({
    queryKey: ["ceo", "chain", "seat", seat.seatId, from, to],
    queryFn: () => api<ReportResult>("/api/report-maker/run", { body: { ...base, groupBy: ["customer", "city"], columns: ["total"] } }),
    staleTime: 60_000,
  });
  const who = seat.person?.name ?? seat.title;
  const data = query.data;
  return (
    <div className="border-t border-slate-100 bg-white py-2 pr-3 sm:pr-4" style={{ paddingLeft: `${depth * 1.25 + 2.5}rem` }}>
      {!data ? (
        <p className="py-2 text-[12.5px] text-slate-500">{query.isError ? "Couldn't read the orders." : "Reading the orders…"}</p>
      ) : data.rows.length === 0 ? (
        <p className="py-2 text-[12.5px] text-slate-500">
          No order placed in these days.{" "}
          <Link to={`/my-team/seat/${seat.seatId}`} className="font-semibold text-brand-dark hover:underline">
            Open {who}'s page
          </Link>
        </p>
      ) : (
        <>
          <div className="mb-1 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Where the orders came from</div>
          <ul className="divide-y divide-slate-100">
            {data.rows.map((row, at) => (
              <li key={`${row._links?.g0 ?? at}`} className={`${GRID} py-1.5 text-[13px]`}>
                <span className="min-w-0">
                  {row._links?.g0 ? (
                    <Link to={row._links.g0} className="font-medium text-emerald-800 hover:underline">
                      {String(row.g0)}
                    </Link>
                  ) : (
                    <span className="font-medium text-slate-900">{String(row.g0)}</span>
                  )}
                  <span className="ml-2 text-[12px] text-slate-500">{String(row.g1 ?? "")}</span>
                </span>
                {row._drill ? (
                  <Link to={reportHref(row._drill, `${who}: ${String(row.g0)}`)} className="text-right font-semibold text-brand-dark tabular-nums hover:underline" title="Open these orders">
                    {num(Number(row.n ?? 0))}
                  </Link>
                ) : (
                  <span className="text-right tabular-nums">{num(Number(row.n ?? 0))}</span>
                )}
                <span className="text-right text-slate-900 tabular-nums" title={exactPeso(Number(row.s0 ?? 0))}>
                  {shortPeso(Number(row.s0 ?? 0))}
                </span>
                {/* Under the chain's own Orders and Ordered columns; the four after them stay empty. */}
                <span className="hidden md:col-span-4 md:block" />
              </li>
            ))}
          </ul>
          <Link to={reportHref(base, `${who}: orders placed`)} className="mt-1.5 inline-block text-[12.5px] font-semibold text-brand-dark hover:underline">
            All {counted(data.totals.n ?? 0, "order")} of {who}, {shortPeso(data.totals.s0 ?? 0)} →
          </Link>
        </>
      )}
    </div>
  );
}

// ---- Hospitals, doctors, orders, stock: one block each ----

function Block({ icon, title, to, big, sub, children }: { icon: ReactNode; title: string; to: string; big: string; sub: string; children: ReactNode }) {
  return (
    <div className={`${CARD} flex flex-col p-4 sm:p-5`}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight text-slate-900">
          <span className="grid size-8 place-items-center rounded-xl bg-emerald-50 text-emerald-700">{icon}</span>
          {title}
        </h3>
        <Link to={to} className="text-xs font-semibold text-brand-dark hover:underline">
          Open →
        </Link>
      </div>
      <div className="mt-3 text-[26px] leading-none font-bold tracking-tight text-slate-900 tabular-nums">{big}</div>
      <div className="mt-1 mb-3 text-[12px] text-slate-500">{sub}</div>
      <ul className="mt-auto divide-y divide-slate-100 text-[13px]">{children}</ul>
    </div>
  );
}

function Line({ label, value, to, tone }: { label: string; value: string; to?: string | null; tone?: string }) {
  const inside = (
    <>
      <span className="min-w-0 truncate text-slate-600">{label}</span>
      <span className={`shrink-0 font-semibold tabular-nums ${tone ?? "text-slate-900"}`}>{value}</span>
    </>
  );
  return (
    <li>
      {to ? (
        <Link to={to} className="-mx-2 flex justify-between gap-3 rounded-lg px-2 py-1.5 hover:bg-slate-50">
          {inside}
        </Link>
      ) : (
        <div className="flex justify-between gap-3 py-1.5">{inside}</div>
      )}
    </li>
  );
}

export function CompanySections({ board, stock, maker }: { board: TeamBoard; stock: CeoHome["stock"]; maker: boolean }) {
  const company = useQuery({ queryKey: ["ceo", "company"], queryFn: () => api<CompanyGlance>("/api/ceo/company"), staleTime: 60_000 });
  const onFile = (kind: string) => company.data?.kinds.find((one) => one.kind === kind)?.count ?? 0;
  const inDays = (kind: string) => board.byKind.find((one) => one.kind === kind) ?? { customers: 0, orders: 0, value: 0 };
  const days = { range: "custom", from: board.from, to: board.to, dateField: "placed" };
  const ordersOf = (kind: string, title: string) => (maker ? reportHref({ source: "orders", ...days, filters: [...PLACED, { field: "kind", op: "in", value: [kind] }] }, title) : null);
  const listOf = (kind: string, title: string) => (maker ? reportHref({ source: "customers", range: "all", filters: [{ field: "active", op: "yes" }, { field: "kind", op: "in", value: [kind] }] }, title) : null);
  const hospital = inDays("hospital");
  const doctor = inDays("doctor");
  const warehouses = company.data?.stock ?? [];
  return (
    <section aria-labelledby="sections-title" id="sections" className="scroll-mt-28 space-y-3">
      <SectionTitle id="sections-title" title="Hospitals, doctors, orders and stock" sub="How many are ours, what they ordered in the days picked, and where the stock is." />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Block icon={<Building2 className="size-4" />} title="Hospitals" to="/hospitals" big={num(onFile("hospital"))} sub={`hospitals with us${onFile("government") ? ` · ${num(onFile("government"))} government accounts` : ""}`}>
          <Line label="All our hospitals" value={num(onFile("hospital"))} to={listOf("hospital", "Customers: Hospitals") ?? "/hospitals"} />
          <Line label="Their orders in the days" value={`${num(hospital.orders)} · ${shortPeso(hospital.value)}`} to={ordersOf("hospital", "Hospitals: orders placed")} />
          <Line label="Government accounts" value={num(onFile("government"))} to={listOf("government", "Customers: Government accounts")} />
          <Line label="Every hospital in the country" value="Open" to="/hospitals/country" />
        </Block>
        <Block icon={<Stethoscope className="size-4" />} title="Doctors" to="/doctors" big={num(onFile("doctor"))} sub={`doctors with us${onFile("patient") ? ` · ${num(onFile("patient"))} patients` : ""}`}>
          <Line label="All our doctors" value={num(onFile("doctor"))} to={listOf("doctor", "Customers: Doctors") ?? "/doctors"} />
          <Line label="Their orders in the days" value={`${num(doctor.orders)} · ${shortPeso(doctor.value)}`} to={ordersOf("doctor", "Doctors: orders placed")} />
          <Line label="Their patients" value={num(onFile("patient"))} to="/patients" />
          <Line label="Doctors and hospitals on the Territory Map" value="Open" to="/places" />
        </Block>
        <Block icon={<ClipboardList className="size-4" />} title="Orders" to="/orders" big={num(board.totals.placed)} sub={`placed in the days · ${shortPeso(board.totals.placedValue)} with VAT`}>
          {[...board.byKind]
            .filter((one) => one.orders > 0)
            .sort((a, b) => b.orders - a.orders)
            .map((one) => (
              <Line key={one.kind} label={`From ${(KINDS[one.kind] ?? one.kind).toLowerCase()}`} value={`${num(one.orders)} · ${shortPeso(one.value)}`} to={ordersOf(one.kind, `${KINDS[one.kind] ?? one.kind}: orders placed`)} />
            ))}
          <li className="pt-2 pb-1 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Where this month's orders stand</li>
          {(company.data?.orders ?? []).map((one) => (
            <Line
              key={one.status}
              label={STEP[one.status] ?? one.status}
              value={num(one.count)}
              tone={one.status === "on_hold" || one.status === "exception" ? "text-rose-600" : undefined}
              to={maker ? reportHref({ source: "orders", range: "month", dateField: "ordered", filters: [{ field: "status", op: "in", value: [one.status] }] }, `Orders this month: ${STEP[one.status] ?? one.status}`) : null}
            />
          ))}
        </Block>
        <Block icon={<Boxes className="size-4" />} title="Stock and where it is" to="/inventory/overview" big={stock.value != null ? shortPeso(stock.value) : counted(stock.medicines, "medicine")} sub={stock.value != null ? `at cost · ${counted(stock.medicines, "medicine")}` : "on the shelf"}>
          {warehouses.map((one) => (
            <Line key={one.id ?? one.name} label={one.name} value={`${num(one.pieces)} pcs · ${shortPeso(one.value)}`} to={one.id ? `/inventory?wh=${one.id}` : "/inventory/overview"} />
          ))}
          <Line label="Out of stock" value={num(stock.out)} to="/inventory?show=out" tone={stock.out ? "text-rose-600" : "text-slate-300"} />
          <Line label="Running low" value={num(stock.low)} to="/inventory?show=low" tone={stock.low ? "text-amber-700" : "text-slate-300"} />
          <Line label="Expiring in 90 days" value={num(stock.expiring)} to="/inventory?show=expiring" tone={stock.expiring ? "text-amber-700" : "text-slate-300"} />
        </Block>
      </div>
    </section>
  );
}
