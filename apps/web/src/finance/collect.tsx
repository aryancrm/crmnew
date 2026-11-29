// Money to collect (29 Nov, Finance rebuilt, Aryan: "Yes, build it"): every payment still to come,
// A to Z, in one list, whatever the way: cash on delivery, credit of any days, guarantee letters of
// every agency (one way like the others, never late on a fixed day) and Zoho's open invoices from
// before. It replaces Due payments and Customers owe, in the Invoices page's look: tabs with their
// counts and money (All · Late · Due · Not due yet · With the rider · Not delivered yet; 29 Nov,
// R5: a credit order not delivered, or delivered and within its days, isn't "due now"), chips by
// way (and by agency for the letters), one summary line, the search, then the list. Each row is in
// one tab. All's money is what Invoices, Collections and the CEO call still owed (finance/dues.ts:
// advance pay not checked yet and cash on delivery not delivered are not owed till then, said
// apart); credit and a letter not delivered yet are owed (their days start at delivery), so they
// are in All and in Not delivered yet, whose cash on delivery is named as not owed yet.
// - By order: a row an order with one number (the order's; the invoice is on its page), where it
//   stands, a part payment named, and Record payment (the window says a part payment and asks).
// - By customer / seller / team: who owes how much, by age, as Customers owe us did; a row opens
//   its orders. Every figure is the list it opens.

import type { OwedInvoices, PayWay } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import { EmptyState, NoResults } from "../no-results";
import { Button, Card, count, dayLabel, PageHead, PageState, peso, useOpenOnPress } from "../ui";
import { MoneyChip, MoneyTabs, NarrowedTo, ViewSwitch } from "./money-look";
import { RecordPaymentDialog } from "./parts";

type Row = OwedInvoices["rows"][number];
/** Where a payment still to come stands. */
export type Stand = "late" | "due" | "not_due" | "rider" | "waiting";
type Tab = "all" | Stand;
type View = "order" | "customer" | "seller" | "team";

/** Where a row stands, as the server reads it (finance/service.ts owedInvoices, 29 Nov, R5): late
 *  (past its day); due (its day today, or owed now with no day of its own: a guarantee letter's,
 *  cash on delivery delivered); not due yet (credit within its days, "To pay by 29 Dec"); the cash
 *  the rider collected at the door for Finance to record (never late, dues.ts); or not delivered
 *  yet (cash on delivery, not owed till then; credit and a letter, owed, their days starting at
 *  delivery). Each row is in one. */
export const standOf = (row: Row): Stand => (row.stand === "not_delivered" ? "waiting" : row.stand);
/** Owed now: everything but cash on delivery not delivered yet (the API's totals.owed). */
const owed = (row: Row) => row.state !== "on_delivery";

export const TABS: { key: Tab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "late", label: "Late" },
  { key: "due", label: "Due" },
  { key: "not_due", label: "Not due yet" },
  { key: "rider", label: "With the rider" },
  { key: "waiting", label: "Not delivered yet" },
];
/** The tabs' order down the list: late first, the rider's cash and what is not delivered last. */
const STAND_ORDER: Stand[] = ["late", "due", "not_due", "rider", "waiting"];
/** The ways money comes; In advance only when something is still owed that way. */
export const WAYS: { key: PayWay; label: string }[] = [
  { key: "cod", label: "Cash on delivery" },
  { key: "credit", label: "Credit" },
  { key: "gl", label: "Guarantee letter" },
  { key: "before", label: "From before" },
  { key: "advance", label: "In advance" },
];
const VIEWS: { key: View; label: string }[] = [
  { key: "order", label: "By order" },
  { key: "customer", label: "By customer" },
  { key: "seller", label: "By seller" },
  { key: "team", label: "By team" },
];
/** Customers owe us' ages: not late (due, not due yet, the rider's, credit not delivered), then days
 *  late. "Not late", not "Not due yet": that is a tab of its own here (29 Nov, R5). */
export const AGES = [
  { key: "now", label: "Not late", test: (row: Row) => row.state !== "late" },
  { key: "d30", label: "1–30 days", test: (row: Row) => row.state === "late" && row.daysLate <= 30 },
  { key: "d60", label: "31–60 days", test: (row: Row) => row.state === "late" && row.daysLate > 30 && row.daysLate <= 60 },
  { key: "d90", label: "61–90 days", test: (row: Row) => row.state === "late" && row.daysLate > 60 && row.daysLate <= 90 },
  { key: "older", label: "Over 90 days", test: (row: Row) => row.state === "late" && row.daysLate > 90 },
] as const;

type Sum = { n: number; amount: number };
const sumOf = (rows: Row[]): Sum => ({ n: rows.length, amount: rows.reduce((total, row) => total + row.balance, 0) });
/** A letter's agency as a filter's key ("PCSO"; "-" when the order names none). */
const agencyOf = (row: Row) => row.agency || "-";
const inTab = (tab: Tab) => (row: Row) => (tab === "all" ? owed(row) : standOf(row) === tab);
const ofWay = (way: string | null, agency: string | null) => (row: Row) =>
  (!way || row.way === way) && (!agency || (row.way === "gl" && agencyOf(row) === agency));

/**
 * The page's figures from its rows (already narrowed to a customer, seller or team and the search):
 * each tab's within the way picked, each way's and agency's within the tab picked, and the list
 * itself. Every figure is the list it opens: a tab's = its rows with that chip; a chip's = its rows
 * in that tab. All is what is owed: late, due, not due yet, the rider's and the owed part of not
 * delivered yet (credit and letters) add up to it; that tab's cash on delivery is not owed yet
 * (`notOwed`, said on the tab). The ways add up to the tab.
 */
export function collectFigures(rows: Row[], tab: Tab, way: string | null, agency: string | null) {
  const chip = ofWay(way, agency);
  const tabbed = rows.filter(inTab(tab));
  const ways = WAYS.map((one) => ({ ...one, ...sumOf(tabbed.filter((row) => row.way === one.key)) })).filter(
    (one) => one.key !== "advance" || one.n > 0 || way === "advance",
  );
  const letters = tabbed.filter((row) => row.way === "gl");
  const agencies = [...new Set(letters.map(agencyOf))]
    .map((key) => ({ key, ...sumOf(letters.filter((row) => agencyOf(row) === key)) }))
    .sort((a, b) => b.amount - a.amount || a.key.localeCompare(b.key));
  const list = tabbed.filter(chip);
  return {
    tabs: TABS.map((one) => ({ ...one, ...sumOf(rows.filter(inTab(one.key)).filter(chip)) })),
    ways,
    agencies,
    list,
    late: sumOf(list.filter((row) => standOf(row) === "late")),
    // Not delivered yet within the chip: the cash on delivery in it isn't owed yet.
    notOwed: sumOf(rows.filter(inTab("waiting")).filter(chip).filter((row) => !owed(row))),
  };
}

/** Who owes how much, by age: a line a customer (or seller, or team), the most late first. */
export function owedBy(rows: Row[], view: Exclude<View, "order">) {
  const keyOf = (row: Row) =>
    view === "customer" ? `c${row.customerId}` : view === "seller" ? `s${row.medrepId ?? row.medrep}` : `t${row.team ?? ""}`;
  const groups = new Map<string, Row[]>();
  for (const row of rows) groups.set(keyOf(row), [...(groups.get(keyOf(row)) ?? []), row]);
  return [...groups.values()]
    .map((list) => {
      const first = list[0] as Row;
      return {
        key: keyOf(first),
        name: view === "customer" ? first.customer : view === "seller" ? first.medrep : (first.team ?? "No team"),
        first,
        rows: list,
        ways: [...new Set(list.map((row) => row.wayWords))],
        customers: new Set(list.map((row) => row.customerId)).size,
        sellers: new Set(list.map((row) => row.medrepId ?? row.medrep)).size,
        ages: AGES.map((age) => list.filter(age.test).reduce((total, row) => total + row.balance, 0)),
        total: list.reduce((total, row) => total + row.balance, 0),
        late: list.filter((row) => row.state === "late").reduce((total, row) => total + row.balance, 0),
      };
    })
    .sort((a, b) => b.late - a.late || b.total - a.total || a.name.localeCompare(b.name));
}

const orders = (n: number) => `${count(n)} ${n === 1 ? "order" : "orders"}`;
/** A day as the lists say it: "29 Nov" this year, "29 Nov 2025" before. */
const dayOf = (day: string, today: string) => dayLabel(day, today);
const days = (n: number) => `${count(n)} ${n === 1 ? "day" : "days"}`;
/** Where a row opens: its order; an invoice from before, in Books. */
const rowHref = (row: Row) => (row.invoiceId < 0 ? `/books/invoices/${-row.invoiceId}` : row.orderId ? `/orders/${row.orderId}` : null);
/** A row's one number: its order's; an invoice from before, its number in Books. */
const rowId = (row: Row) => (row.invoiceId < 0 || !row.orderCode ? row.invoiceCode : row.orderCode);

/** The day credit is to be paid by: the invoice's (from delivery, or the day agreed); before
 *  delivery, its own days from delivery. Zoho's invoices keep their day. None for the others. */
function toPayBy(row: Row, today: string): string | null {
  if (row.way !== "credit" && row.way !== "before") return null;
  if (row.dueOn) return dayLabel(row.dueOn, today);
  return /^\d+ days?$/.test(row.terms) ? `${row.terms} after delivery` : "After delivery";
}

/** Where it stands, as a pill, in its tab's words; a part payment named beside it: "Part paid" (29 Nov,
 *  R5: here it read "Part paid · ₱3,226 of ₱5,226"). What is left is the row's own amount, with what
 *  was billed under it, so the pill doesn't say it again (elsewhere: "Part paid · ₱3,226 left"). */
function Standing({ row }: { row: Row }) {
  const stand = standOf(row);
  const [tone, words] =
    stand === "late"
      ? ["bg-rose-100 text-rose-700", `Late ${days(row.daysLate)}`]
      : stand === "due"
        ? ["bg-amber-100 text-amber-800", "Due"]
        : stand === "not_due"
          ? ["bg-emerald-50 text-emerald-800", "Not due yet"]
          : stand === "rider"
            ? ["bg-sky-100 text-sky-800", "With the rider"]
            : ["bg-slate-100 text-slate-600", "Not delivered yet"];
  return (
    <span className="flex flex-wrap items-center gap-1">
      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${tone}`}>{words}</span>
      {row.paid > 0 && (
        <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-violet-800 ring-1 ring-violet-200">
          Part paid
        </span>
      )}
    </span>
  );
}

/** What Dispatch noted of the cash at the door (19 Nov): who has it; Finance records it once it is
 *  in the bank. A delivered cash-on-delivery order with nothing noted says so. */
function CashNote({ row }: { row: Row }) {
  if (row.codCash)
    return (
      <span className="mt-1 block text-[11px] leading-snug text-sky-800">
        {peso(row.codCash.amount)} with {row.codCash.by}, {dayLabel(row.codCash.on)}: record it once it is in the bank
      </span>
    );
  if (row.way === "cod" && row.deliveredOn && standOf(row) !== "waiting")
    return <span className="mt-1 block text-[11px] leading-snug text-slate-500">Dispatch hasn't noted the cash yet</span>;
  return null;
}

/** "?by=medrep" and "?only=late" of Customers owe, "?stand=" of Due payments: their old addresses
 *  land here with the same filter. */
function viewOf(params: URLSearchParams): View {
  const asked = params.get("view") ?? "";
  if (VIEWS.some((one) => one.key === asked)) return asked as View;
  const by = params.get("by");
  return by === "medrep" ? "seller" : by === "team" ? "team" : by === "customer" ? "customer" : "order";
}
function tabOf(params: URLSearchParams): Tab {
  const asked = params.get("tab") ?? params.get("stand") ?? params.get("only") ?? "";
  return TABS.some((one) => one.key === asked) ? (asked as Tab) : "all";
}

export function MoneyToCollectPage() {
  const me = useMe();
  const location = useLocation();
  const open = useOpenOnPress();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState("");
  const [paying, setPaying] = useState<Row | null>(null);
  const query = useQuery({
    queryKey: ["finance", "collect", "owed"],
    queryFn: () => api<OwedInvoices>("/api/finance/owed/invoices"),
  });
  const view = viewOf(params);
  const tab = tabOf(params);
  const way = params.get("way");
  const agency = params.get("agency");
  const customer = Number(params.get("customer")) || null;
  const seller = params.get("seller");
  const team = params.get("team");
  const canRecord = ["finance", "admin"].includes(me.data?.role ?? "");
  const from = { from: `${location.pathname}${location.search}` };
  const change = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const old of ["stand", "only", "by"]) next.delete(old);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  };

  const data = query.data;
  if (!data) return <PageState query={query} what="the money to collect" />;

  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const narrowed = data.rows.filter(
    (row) =>
      (!customer || row.customerId === customer) &&
      (!seller || String(row.medrepId ?? row.medrep) === seller) &&
      (!team || (row.team ?? "-") === team) &&
      words.every((word) =>
        [row.orderCode, row.invoiceCode, row.customer, row.medrep, row.team, row.city]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(word),
      ),
  );
  const figures = collectFigures(narrowed, tab, way, agency);
  const list = [...figures.list].sort(
    (a, b) =>
      STAND_ORDER.indexOf(standOf(a)) - STAND_ORDER.indexOf(standOf(b)) ||
      b.daysLate - a.daysLate ||
      (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999") ||
      b.balance - a.balance,
  );
  const listed = { n: list.length, amount: list.reduce((total, row) => total + row.balance, 0) };
  const narrowedName = customer
    ? (data.rows.find((row) => row.customerId === customer)?.customer ?? "This customer")
    : seller
      ? (data.rows.find((row) => String(row.medrepId ?? row.medrep) === seller)?.medrep ?? "This seller")
      : team === "-"
        ? "No team"
        : team;
  const groups = view === "order" ? [] : owedBy(list, view);
  const anyFilter = Boolean(way || agency || q.trim());

  // The list's one line, as Invoices says it: how many, how much, and what it is (each tab's words).
  const notDelivered = () => {
    const cod = list.filter((row) => !owed(row)).reduce((total, row) => total + row.balance, 0);
    const parts = [
      listed.amount - cod > 0 ? `${peso(listed.amount - cod)} owed, its days counted from delivery` : null,
      cod > 0 ? `${peso(cod)} cash on delivery, owed once delivered` : null,
    ].filter(Boolean);
    return `${orders(listed.n)} · ${peso(listed.amount)} not delivered yet${parts.length ? `: ${parts.join(" · ")}` : ""}`;
  };
  const summary =
    tab === "waiting"
      ? notDelivered()
      : tab === "rider"
        ? `${orders(listed.n)} · ${peso(listed.amount)} with the rider: record it once it is in the bank`
        : tab === "late"
          ? `${orders(listed.n)} · ${peso(listed.amount)} late`
          : tab === "due"
            ? `${orders(listed.n)} · ${peso(listed.amount)} due`
            : tab === "not_due"
              ? `${orders(listed.n)} · ${peso(listed.amount)} not due yet: within its days`
              : `${orders(listed.n)} · ${peso(listed.amount)} still owed · ${peso(figures.late.amount)} late`;

  const action = (row: Row) =>
    !canRecord ? null : row.invoiceId < 0 ? (
      <Link to={`/books/invoices/${-row.invoiceId}`} state={from} className="text-[12px] font-semibold text-slate-500 hover:underline">
        Record in Books
      </Link>
    ) : !row.orderId ? null : !owed(row) ? (
      <span className="text-[11px] text-slate-400">After delivery</span>
    ) : (
      <Button small variant="primary" onClick={() => setPaying(row)}>
        Record payment
      </Button>
    );
  const idLink = (row: Row) => {
    const href = rowHref(row);
    return href ? (
      <Link to={href} state={from} className="font-semibold whitespace-nowrap hover:underline">
        {rowId(row)}
      </Link>
    ) : (
      <span className="font-semibold">{rowId(row)}</span>
    );
  };
  const delivered = (row: Row) => (row.deliveredOn ? dayOf(row.deliveredOn, data.today) : row.way === "before" ? "—" : "Not yet");
  const payBy = (row: Row) => toPayBy(row, data.today);

  return (
    <div className="mx-auto max-w-[88rem]">
      <PageHead
        title="Money to collect"
        sub="Every payment still to come, whatever the way: cash on delivery, credit, guarantee letters and invoices from before."
        tags={narrowedName ? <NarrowedTo onClear={() => change({ customer: null, seller: null, team: null })}>{narrowedName}</NarrowedTo> : null}
        actions={<ViewSwitch label="Group the list" views={VIEWS} value={view} onChange={(key) => change({ view: key === "order" ? null : key })} />}
      >
        <MoneyTabs
          label="Where it stands"
          value={tab}
          onChange={(key) => change({ tab: key === "all" ? null : key })}
          tabs={figures.tabs.map((one) => ({
            key: one.key,
            label: one.label,
            count: one.n,
            amount: one.amount,
            // Its cash on delivery isn't owed till delivered (credit and letters in it are).
            note: one.key === "waiting" && figures.notOwed.amount > 0 ? `${peso(figures.notOwed.amount)} not owed yet` : undefined,
          }))}
        />
      </PageHead>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-2.5 border-b border-line-soft px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full max-w-sm">
              <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-slate-400" />
              <input
                type="search"
                aria-label="Search the money to collect"
                value={q}
                onChange={(event) => setQ(event.target.value)}
                placeholder="Order, customer or seller"
                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/70 pr-3 pl-9 text-sm focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/10 focus:outline-none"
              />
            </div>
            <div className="text-[13px] text-ink-2">
              <span className="font-semibold text-ink">{summary}</span>
              {/* Paid in advance, the money not checked yet: not owed till Finance checks it
                  (dues.ts), said apart; Finance checks it on Orders to check. */}
              {tab === "all" && !anyFilter && !narrowedName && data.checking.length > 0 && (
                <>
                  {" · "}
                  <Link to="/finance/prepaid" className="text-emerald-700 hover:underline">
                    {peso(data.totals.checking)} paid in advance waits for the check
                  </Link>
                </>
              )}
            </div>
          </div>
          {/* By way of paying (a letter's agencies once Guarantee letter is picked): each chip the
              list it opens, within the tab picked. */}
          <div className="flex flex-wrap items-center gap-1.5">
            {figures.ways.map((one) => (
              <MoneyChip
                key={one.key}
                label={one.label}
                n={one.n}
                amount={one.amount}
                on={way === one.key && !agency}
                onPress={() => change({ way: way === one.key && !agency ? null : one.key, agency: null })}
              />
            ))}
            {way === "gl" &&
              figures.agencies.map((one) => (
                <MoneyChip
                  key={one.key}
                  label={one.key === "-" ? "Agency not named" : one.key}
                  n={one.n}
                  amount={one.amount}
                  on={agency === one.key}
                  onPress={() => change({ way: "gl", agency: agency === one.key ? null : one.key })}
                />
              ))}
          </div>
        </div>

        {list.length === 0 ? (
          q.trim() ? (
            <NoResults title="Nothing matches the search.">Check the spelling, or clear the search.</NoResults>
          ) : (
            <EmptyState title="Nothing here now.">Payments still to come show here, whatever the way. Try another tab or chip.</EmptyState>
          )
        ) : view === "order" ? (
          <>
            {/* On a phone a card an order, everything in sight; the table from a laptop up. */}
            <ul className="divide-y divide-slate-100 lg:hidden">
              {list.map((row) => {
                const href = rowHref(row);
                return (
                  <li key={row.invoiceId} onClick={href ? open(href) : undefined} className="cursor-pointer px-4 py-3 hover:bg-slate-50/60">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        {idLink(row)}
                        <div className="text-[13px] text-slate-800">
                          <Link to={`/customers/${row.customerId}`} state={from} className="hover:underline">
                            {row.customer}
                          </Link>
                          {row.city && <span className="text-slate-500"> · {row.city}</span>}
                        </div>
                        <div className="text-[12px] text-slate-500">
                          {row.medrep}
                          {row.team && ` · ${row.team}`}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="font-semibold tabular-nums">{peso(row.balance)}</div>
                        {row.paid > 0 && <div className="text-[11px] text-slate-500">billed {peso(row.total)}</div>}
                      </div>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-slate-700">
                      <Standing row={row} />
                      <span>{row.wayWords}</span>
                    </div>
                    <div className="mt-1 flex items-end justify-between gap-3">
                      <div className="min-w-0 text-[12px] text-slate-500">
                        Delivered {delivered(row)}
                        {payBy(row) && ` · To pay by ${payBy(row)}`}
                        <CashNote row={row} />
                      </div>
                      {action(row) && <div className="shrink-0">{action(row)}</div>}
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="hidden overflow-x-auto lg:block">
              {/* Each thing once, so it fits a laptop: the day to pay by under where it stands, the
                  amount billed under what is still owed when part of it is paid. */}
              <table className="t [&_td]:px-2.5 [&_th]:px-2.5">
                <thead>
                  <tr>
                    <th>Delivered</th>
                    <th>Order</th>
                    <th>Customer</th>
                    <th>Seller</th>
                    <th>How it is paid</th>
                    <th>Where it stands</th>
                    <th className="num">Still owed</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {list.map((row) => {
                    const href = rowHref(row);
                    return (
                      <tr key={row.invoiceId} onClick={href ? open(href) : undefined} className="cursor-pointer">
                        <td className="whitespace-nowrap">{delivered(row)}</td>
                        <td>{idLink(row)}</td>
                        <td>
                          <Link to={`/customers/${row.customerId}`} state={from} className="font-semibold hover:underline">
                            {row.customer}
                          </Link>
                          {row.city && <div className="text-xs text-ink-2">{row.city}</div>}
                        </td>
                        <td>
                          {row.medrep}
                          {row.team && <div className="text-xs text-ink-2">{row.team}</div>}
                        </td>
                        <td>{row.wayWords}</td>
                        <td>
                          <Standing row={row} />
                          {payBy(row) && <span className="mt-1 block text-[11px] whitespace-nowrap text-ink-2">To pay by {payBy(row)}</span>}
                          <CashNote row={row} />
                        </td>
                        <td className="num whitespace-nowrap">
                          <span className="font-semibold">{peso(row.balance)}</span>
                          {row.paid > 0 && <span className="block text-[11px] text-ink-2">billed {peso(row.total)}</span>}
                        </td>
                        <td className="text-right">{action(row)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <OwedByTable
            view={view}
            groups={groups}
            onOpen={(group) =>
              change({
                view: null,
                customer: view === "customer" ? String(group.first.customerId) : null,
                seller: view === "seller" ? String(group.first.medrepId ?? group.first.medrep) : null,
                team: view === "team" ? (group.first.team ?? "-") : null,
              })
            }
          />
        )}
      </Card>

      {paying && paying.orderId && (
        <RecordPaymentDialog
          invoiceId={paying.invoiceId}
          code={paying.invoiceCode}
          balance={paying.balance}
          orderId={paying.orderId}
          proofs={[]}
          onClose={() => setPaying(null)}
        />
      )}
    </div>
  );
}

/** Who owes how much, by age (Customers owe us' table): a line a customer, seller or team, its
 *  money by how late, and the total; pressed, its orders. The last line adds them up. */
function OwedByTable({
  view,
  groups,
  onOpen,
}: {
  view: Exclude<View, "order">;
  groups: ReturnType<typeof owedBy>;
  onOpen: (group: ReturnType<typeof owedBy>[number]) => void;
}) {
  const totals = AGES.map((_, index) => groups.reduce((total, group) => total + (group.ages[index] ?? 0), 0));
  const all = groups.reduce((total, group) => total + group.total, 0);
  const who = view === "customer" ? "Customer" : view === "seller" ? "Seller" : "Team";
  const sub = (group: ReturnType<typeof owedBy>[number]) =>
    view === "customer"
      ? [group.first.city, group.first.medrep].filter(Boolean).join(" · ")
      : view === "seller"
        ? [group.first.team, `${count(group.customers)} ${group.customers === 1 ? "customer" : "customers"}`].filter(Boolean).join(" · ")
        : `${count(group.sellers)} ${group.sellers === 1 ? "seller" : "sellers"} · ${count(group.customers)} ${group.customers === 1 ? "customer" : "customers"}`;
  return (
    <>
      <ul className="divide-y divide-slate-100 lg:hidden">
        {groups.map((group) => (
          <li key={group.key}>
            <button type="button" onClick={() => onOpen(group)} className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50/60">
              <span className="min-w-0">
                <span className="block font-semibold text-slate-900">{group.name}</span>
                <span className="block text-[12px] text-slate-500">{sub(group)}</span>
                {view === "customer" && <span className="block text-[12px] text-slate-600">{group.ways.join(" · ")}</span>}
              </span>
              <span className="shrink-0 text-right">
                <span className="block font-semibold tabular-nums">{peso(group.total)}</span>
                <span className={`block text-[11px] ${group.late ? "font-semibold text-rose-700" : "text-slate-400"}`}>
                  {group.late ? `${peso(group.late)} late` : "nothing late"}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto lg:block">
        <table className="t [&_td]:px-2.5 [&_th]:px-2.5">
          <thead>
            <tr>
              <th>{who}</th>
              {view === "customer" && <th>How it is paid</th>}
              <th className="num">Orders</th>
              {AGES.map((age) => (
                <th key={age.key} className="num">
                  {age.label}
                </th>
              ))}
              <th className="num">Still owed</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((group) => (
              <tr key={group.key} onClick={() => onOpen(group)} className="cursor-pointer">
                <td>
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onOpen(group);
                    }}
                    className="text-left font-semibold hover:underline"
                  >
                    {group.name}
                  </button>
                  <div className="text-xs text-ink-2">{sub(group)}</div>
                </td>
                {view === "customer" && <td className="whitespace-nowrap">{group.ways.join(" · ")}</td>}
                <td className="num">{count(group.rows.length)}</td>
                {group.ages.map((amount, index) => (
                  <td key={AGES[index]?.key} className={`num whitespace-nowrap ${amount === 0 ? "text-slate-300" : index > 0 ? "font-semibold text-rose-700" : ""}`}>
                    {amount === 0 ? "—" : peso(amount)}
                  </td>
                ))}
                <td className="num font-semibold whitespace-nowrap">{peso(group.total)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-slate-200 font-semibold">
              <td>Every {who.toLowerCase()}</td>
              {view === "customer" && <td />}
              <td className="num">{count(groups.reduce((total, group) => total + group.rows.length, 0))}</td>
              {totals.map((amount, index) => (
                <td key={AGES[index]?.key} className="num whitespace-nowrap">
                  {amount === 0 ? "—" : peso(amount)}
                </td>
              ))}
              <td className="num whitespace-nowrap">{peso(all)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}
