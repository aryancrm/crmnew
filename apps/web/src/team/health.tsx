// A head's business at a glance, beyond the month's orders (Aryan, 28 Nov: "see how the data we
// already have can look better, what more we can show, and well: Javed's screen first"). His plan's
// points for Javed's Home:
// 1. one row of five numbers, each opening its page: what a day is needed to reach the target,
//    doctors prescribing, field visits, enquiries, money owed (My KPIs above has sold and orders);
// 6. the last six months by the doctor's two ways and the Online desk;
// 7. the doctors: this month and last, new, came back, and who ordered last month and not yet this;
// 8. the field this month, each person: visits, a day, seen as their class asks, the tour plan;
// 9. the Online desk's month: enquiries, first replies in 15 minutes, orders, lost and why;
// 10. the guarantee letters of the team's patients and what the agencies still owe;
// 11. the patients' refills by HQ: late, at risk, lost.

import type {
  FieldReport,
  Reorders,
  RxBusiness,
  SalesVsTarget,
  TeamBoard,
  TeamDoctorLine,
  TeamDoctorsMonth,
  TeamLetters,
  TeamMonths,
  TeamOnlineCase,
  TeamOnlineMonth,
} from "@2mg/api/types";
import type { TeamToday } from "@2mg/api/mr";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { counted, exactPeso, monthName, monthShort, shortPeso } from "../ceo";
import { CARD, count, dayLabel, PageHead, PageState, Tabs, useOpenOnPress } from "../ui";
import { EmptyState } from "../no-results";
import { hqName, useHqNames } from "./hq-name";

const LINK = "text-[12px] font-semibold text-brand hover:underline";

/** A row inside a card that opens its own page: the card's own press stays out of it (28 Nov: now
 *  that whole cards open, both would open, the card's last). */
const alone =
  (press: (event: React.MouseEvent) => void) =>
  (event: React.MouseEvent): void => {
    event.stopPropagation();
    press(event);
  };

/** "1 became an order", "3 became orders" (28 Nov, the walk: "1 became orders"). */
const becameOrders = (n: number) => `${count(n)} became ${n === 1 ? "an order" : "orders"}`;

/** The Online desk's enquiries this month, the list each of its counts opens (28 Nov, the walk:
 *  they opened Headquarters, where the number showed only HQ by HQ). */
export const ONLINE_DESK_PAGE = "/online-desk";

/** A number in a box that opens its page, as the CEO's Home figures. */
function Tile({ to, label, value, title, children }: { to: string; label: string; value: string; title?: string; children: ReactNode }) {
  return (
    <Link to={to} className={`${CARD} block min-w-0 px-4 py-3 hover:bg-slate-50`}>
      <span className="block text-[12px] font-medium text-slate-500">{label}</span>
      <span className="mt-1 block truncate text-[22px] font-semibold tracking-tight text-slate-900 tabular-nums" title={title}>
        {value}
      </span>
      {/* Its line wraps rather than being cut off (28 Nov, the walk: "1 became orders · 0 waiting
          now" lost its end at 1366 wide). */}
      <span className="mt-0.5 block text-[11.5px] leading-snug text-slate-500">{children}</span>
    </Link>
  );
}

/** Point 1: the month at a glance under My KPIs, without what My KPIs says (sold, orders). */
export function HeadGlance({ board }: { board: TeamBoard | undefined }) {
  const target = useQuery({ queryKey: ["team", "sales-vs-target", ""], queryFn: () => api<SalesVsTarget>("/api/team/sales-vs-target") });
  const rx = useQuery({ queryKey: ["rx", "business", ""], queryFn: () => api<RxBusiness>("/api/rx/business") });
  const field = useQuery({ queryKey: ["mr", "team", "today"], queryFn: () => api<TeamToday>("/api/mr/team") });
  const online = useQuery({ queryKey: ["team", "online-month"], queryFn: () => api<TeamOnlineMonth>("/api/team/online-month") });
  const t = target.data;
  const left = t ? Math.max(0, t.daysInMonth - t.daysGone) : 0;
  const toDo = t?.total.target ? Math.max(0, t.total.target - t.total.sold) : null;
  return (
    <section aria-label="The month at a glance" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      <Tile
        to="/sales-vs-target"
        label="To reach the target"
        // While the target is still being read, a dash, not "No target" (28 Nov, the walk).
        value={!t ? "—" : toDo === null ? "No target" : toDo === 0 ? "Reached" : left ? `${shortPeso(toDo / left)} a day` : shortPeso(toDo)}
        title={toDo === null ? undefined : exactPeso(toDo)}
      >
        {t && toDo !== null && toDo > 0 ? (left ? `for ${counted(left, "day")} · ${shortPeso(toDo)} to go` : "to go, the last day") : "Sales vs target"}
      </Tile>
      <Tile to="/headquarters" label="Doctors prescribing" value={rx.data ? count(rx.data.summary.prescribers) : "—"}>
        {rx.data ? `${count(rx.data.summary.newPrescribers)} new this month` : "this month"}
      </Tile>
      <Tile to="/field/report" label="Field visits" value={field.data ? count(field.data.closed.month) : "—"}>
        {field.data ? `this month · ${count(field.data.closed.today)} today` : "this month"}
      </Tile>
      <Tile to={ONLINE_DESK_PAGE} label="Online desk enquiries" value={online.data ? count(online.data.enquiries) : "—"}>
        {online.data ? `${becameOrders(online.data.ordered)} · ${count(online.data.waiting)} waiting now` : "this month"}
      </Tile>
      <Tile
        to="/collections"
        label="Money owed"
        value={board ? shortPeso(board.totals.owed) : "—"}
        title={board ? exactPeso(board.totals.owed) : undefined}
      >
        {board ? (board.totals.overdue ? `${shortPeso(board.totals.overdue)} past due` : "Nothing past due") : "by the team's customers"}
      </Tile>
    </section>
  );
}

const WAYS = [
  { key: "referral", colour: "bg-emerald-600", name: "Doctor referral" },
  { key: "dispense", colour: "bg-teal-600", name: "Doctor dispense" },
  { key: "online", colour: "bg-violet-400", name: "Online desk" },
  { key: "others", colour: "bg-slate-300", name: "Others" },
] as const;

/** Point 6: the last six months, by way (orders placed, as "How the month's orders came"). Each
 *  month opens its own Home, where "How <month>'s orders came" and Orders by person break down the
 *  same orders (28 Nov, the walk: the card opened nothing); the month on screen goes to its card.
 *  `month` is the Home's month ("" for this one). */
export function MonthsCard({ month = "" }: { month?: string }) {
  const query = useQuery({ queryKey: ["team", "months"], queryFn: () => api<TeamMonths>("/api/team/months") });
  const months = query.data?.months ?? [];
  if (!months.some((one) => one.value > 0)) return null;
  const top = Math.max(...months.map((one) => one.value), 1);
  const current = months[months.length - 1]?.month ?? "";
  const shown = month || current;
  return (
    <section aria-labelledby="six-months" className={`${CARD} min-w-0 px-4 py-4 sm:px-5`}>
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 id="six-months" className="text-base font-semibold text-slate-900">
            The last six months
          </h2>
          <p className="text-[12px] text-slate-500">Orders each month by way; this month so far last. Press a month for its orders.</p>
        </div>
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-slate-600">
          {WAYS.map((way) => (
            <li key={way.key} className="inline-flex items-center gap-1.5">
              <span className={`size-2 rounded-full ${way.colour}`} aria-hidden="true" />
              {way.name}
            </li>
          ))}
        </ul>
      </header>
      <div className="mt-4 grid grid-cols-6 items-end gap-2 sm:gap-4">
        {months.map((one) => {
          const body = (
            <>
              <span className="text-[11.5px] font-semibold text-slate-900 tabular-nums" title={exactPeso(one.value)}>
                {one.value ? shortPeso(one.value) : "—"}
              </span>
              <span className="flex h-32 w-full max-w-14 flex-col-reverse overflow-hidden rounded-md bg-slate-50" title={`${counted(one.orders, "order")}`}>
                {WAYS.map((way) => {
                  const value = one[way.key];
                  return value > 0 ? (
                    <span
                      key={way.key}
                      className={`block w-full ${way.colour}`}
                      style={{ height: `${(value / top) * 100}%` }}
                      title={`${way.name}: ${exactPeso(value)}`}
                    />
                  ) : null;
                })}
              </span>
              <span className="text-[11.5px] text-slate-500">{monthShort(one.month)}</span>
            </>
          );
          const column = "flex min-w-0 flex-col items-center gap-1.5 rounded-lg py-1 hover:bg-slate-50";
          // The month on screen: down to its own card ("How <month>'s orders came"); another: its Home.
          return one.month === shown ? (
            <a key={one.month} href="#order-ways" className={column} aria-label={`${monthName(one.month)}: its orders by way`}>
              {body}
            </a>
          ) : (
            <Link
              key={one.month}
              to={one.month === current ? "/" : `/?month=${one.month}`}
              className={column}
              aria-label={`${monthName(one.month)}: its orders by way`}
            >
              {body}
            </Link>
          );
        })}
      </div>
    </section>
  );
}

/** A small figure in a card's row. With `to` it opens the list it counted; with `onPick` it shows
 *  that list in the card (28 Nov, the walk: each count should open what it counted). */
function Small({
  label,
  value,
  tone = "text-slate-900",
  to,
  onPick,
  picked = false,
}: {
  label: string;
  value: string;
  tone?: string;
  to?: string;
  onPick?: () => void;
  picked?: boolean;
}) {
  const body = (
    <>
      <span className={`block text-lg font-semibold tabular-nums ${tone}`}>{value}</span>
      <span className="block text-[11px] leading-tight text-slate-500">{label}</span>
    </>
  );
  const box = `block min-w-0 rounded-lg px-3 py-2 text-left ${picked ? "bg-slate-100 ring-1 ring-slate-300" : "bg-slate-50"}`;
  if (to)
    return (
      <Link to={to} className={`${box} hover:bg-slate-100`}>
        {body}
      </Link>
    );
  if (onPick)
    return (
      <button type="button" onClick={onPick} aria-pressed={picked} className={`${box} hover:bg-slate-100`}>
        {body}
      </button>
    );
  return <div className={box}>{body}</div>;
}

/** A Home card. With `to` the whole card opens that page when pressed anywhere (28 Nov, the walk:
 *  they opened only from the corner link); a count or a row inside still opens its own. */
function Card({
  id,
  title,
  link,
  to,
  children,
}: {
  id: string;
  title: string;
  link?: { to: string; label: string };
  to?: string;
  children: ReactNode;
}) {
  const open = useOpenOnPress();
  return (
    <section
      aria-labelledby={id}
      onClick={to ? open(to) : undefined}
      className={`${CARD} min-w-0 p-4 ${to ? "cursor-pointer transition-colors hover:border-slate-300" : ""}`}
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 id={id} className="text-sm font-semibold text-slate-900">
          {title}
        </h2>
        {link && (
          <Link to={link.to} className={LINK}>
            {link.label}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

/** A doctor behind a count: the whole line opens their page when they are a customer. */
function DoctorLine({ one, last }: { one: TeamDoctorLine; last: string }) {
  const open = useOpenOnPress();
  const to = one.customerId ? `/customers/${one.customerId}` : null;
  return (
    <li
      onClick={to ? alone(open(to)) : undefined}
      className={`flex items-center justify-between gap-2 py-1.5 text-[13px] ${to ? "cursor-pointer hover:bg-slate-50" : ""}`}
    >
      <span className="min-w-0 truncate">
        {to ? (
          <Link to={to} className="font-semibold text-slate-900 hover:underline">
            {one.name}
          </Link>
        ) : (
          <span className="font-semibold text-slate-900">{one.name}</span>
        )}
        <span className="text-[11.5px] text-slate-500">
          {one.hq ? ` · ${one.hq}` : ""} · {last} {dayLabel(one.lastOn)}
        </span>
      </span>
      <span className="shrink-0 text-slate-600 tabular-nums" title={exactPeso(one.value)}>
        {shortPeso(one.value)}
      </span>
    </li>
  );
}

/** Point 7: the doctors this month and last, and who ordered last month and not yet this month.
 *  Prescribing and new are Headquarters' two figures (the same count); who came back and who has
 *  not ordered yet show by name in the card (28 Nov: each count opens what it counted). */
export function DoctorsCard() {
  const query = useQuery({ queryKey: ["team", "doctors-month"], queryFn: () => api<TeamDoctorsMonth>("/api/team/doctors-month") });
  const [list, setList] = useState<"stopped" | "back">("stopped");
  const data = query.data;
  if (!data) return null;
  const shown = list === "back" ? data.back : data.stopped;
  // Not yet this month: last month's doctors less those who came back (the list holds the biggest
  // ten, so its length is no count).
  const notYet = Math.max(0, data.lastMonth - data.cameBack);
  const of = list === "back" ? data.cameBack : notYet;
  return (
    <Card id="doctors-month" title="Doctors" link={{ to: "/headquarters", label: "Headquarters" }} to="/headquarters">
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Small label={`prescribing (last month ${count(data.lastMonth)})`} value={count(data.thisMonth)} to="/headquarters" />
        <Small label="new this month" value={count(data.newDoctors)} to="/headquarters" />
        <Small label="came back" value={count(data.cameBack)} onPick={() => setList("back")} picked={list === "back"} />
        <Small
          label="not yet this month"
          value={count(notYet)}
          tone={notYet ? "text-amber-700" : "text-slate-900"}
          onPick={() => setList("stopped")}
          picked={list === "stopped"}
        />
      </div>
      {shown.length > 0 ? (
        <>
          <p className="mt-3 text-[11.5px] font-semibold tracking-wide text-slate-400 uppercase">
            {list === "back" ? "Ordered last month and again this month" : "Ordered last month, not yet this month"}
            {of > shown.length ? ` · the biggest ${shown.length} of ${count(of)}` : ""}
          </p>
          <ul className="mt-1 divide-y divide-slate-100">
            {shown.map((one) => (
              <DoctorLine key={`${one.name}-${one.lastOn}`} one={one} last={list === "back" ? "latest" : "last"} />
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-3 text-[12px] text-slate-500">
          {/* Said only when some doctor did order last month (28 Nov, the walk: it said every doctor
              had ordered again when none had ordered last month). */}
          {data.lastMonth === 0
            ? "No doctor ordered last month."
            : list === "back"
              ? "No doctor who ordered last month has ordered again yet."
              : "Every doctor who ordered last month has ordered again this month."}
        </p>
      )}
    </Card>
  );
}

const PLAN_WORD: Record<string, string> = { draft: "Draft", sent: "Sent", approved: "Approved", returned: "Sent back" };

/** Point 8: the field this month, each person (the Visits report's month, in short). */
export function FieldMonthCard() {
  const query = useQuery({ queryKey: ["field", "report", "month"], queryFn: () => api<FieldReport>("/api/field/report") });
  const { named } = useHqNames();
  const open = useOpenOnPress();
  const data = query.data;
  if (!data || data.people.length === 0) return null;
  const people = [...data.people].sort((a, b) => b.done - a.done || a.name.localeCompare(b.name));
  // A person's visits for the days shown, as the Visits report's rows open them (28 Nov, the walk:
  // a row opened the whole report): the month when the days are one month's, else the first day.
  const oneMonth = data.from !== data.to && data.from.slice(0, 7) === data.to.slice(0, 7);
  const visitsOf = (personId: number) => `/visits?person=${personId}&${oneMonth ? `month=${data.from.slice(0, 7)}` : `day=${data.from}`}`;
  return (
    <Card id="field-month" title="Field this month" link={{ to: "/field/report", label: "Visits report" }} to="/field/report">
      <p className="mt-0.5 text-[11.5px] text-slate-500">
        {counted(data.totals.done, "visit")} done · {count(data.totals.seenEnough)} of {counted(data.totals.customers, "customer")} seen as their class asks
      </p>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[420px] text-[12.5px]">
          <thead>
            <tr className="text-left text-[10.5px] font-semibold tracking-wide text-slate-400 uppercase">
              <th className="py-1.5 pr-2">Person</th>
              <th className="px-2 py-1.5 text-right">Visits</th>
              <th className="px-2 py-1.5 text-right">A day</th>
              <th className="px-2 py-1.5 text-right">Seen enough</th>
              <th className="py-1.5 pl-2">Tour plan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {people.slice(0, 12).map((one) => (
              <tr key={one.personId} onClick={alone(open(visitsOf(one.personId)))} className="cursor-pointer hover:bg-slate-50">
                {/* The whole name, wrapping if it must (28 Nov, the walk: two were cut off). */}
                <td className="py-1.5 pr-2 font-semibold break-words text-slate-900">
                  <Link to={visitsOf(one.personId)} className="hover:underline">
                    {named(one.personId, one.name)}
                  </Link>
                </td>
                <td className="px-2 py-1.5 text-right tabular-nums">{count(one.done)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{one.perDay || "—"}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">
                  {one.customers ? `${count(one.seenEnough)}/${count(one.customers)}` : "—"}
                </td>
                <td className={`py-1.5 pl-2 ${one.plan === "approved" ? "text-emerald-700" : one.plan ? "text-slate-700" : "text-rose-600"}`}>
                  {one.plan ? (PLAN_WORD[one.plan] ?? one.plan) : "Not made"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/** Point 9: the Online desk's month. */
export function OnlineMonthCard() {
  const query = useQuery({ queryKey: ["team", "online-month"], queryFn: () => api<TeamOnlineMonth>("/api/team/online-month") });
  const data = query.data;
  if (!data || data.enquiries === 0) return null;
  const inTime = data.firstReplies ? Math.round((data.inTime / data.firstReplies) * 100) : null;
  const list = (show: OnlineShow) => (show === "all" ? ONLINE_DESK_PAGE : `${ONLINE_DESK_PAGE}?show=${show}`);
  return (
    <Card id="online-month" title="Online desk this month" link={{ to: ONLINE_DESK_PAGE, label: "Enquiries" }} to={ONLINE_DESK_PAGE}>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Small label={data.enquiries === 1 ? "enquiry" : "enquiries"} value={count(data.enquiries)} to={list("all")} />
        <Small
          label="first replies in 15 min"
          value={inTime === null ? "—" : `${inTime}%`}
          tone={inTime !== null && inTime < 80 ? "text-amber-700" : "text-slate-900"}
          to={list("replied")}
        />
        <Small label={data.ordered === 1 ? "became an order" : "became orders"} value={count(data.ordered)} to={list("ordered")} />
        <Small label="waiting for a reply" value={count(data.waiting)} tone={data.waiting ? "text-rose-700" : "text-slate-900"} to={list("waiting")} />
      </div>
      <p className="mt-2 text-[12px] text-slate-600">
        <Link to={list("open")} className="hover:underline">
          {count(data.open)} still open
        </Link>{" "}
        ·{" "}
        <Link to={list("lost")} className="hover:underline">
          {count(data.lost)} lost
        </Link>
        {data.lostWhy.length > 0 && <> · {data.lostWhy.map((one) => `${one.reason} ${one.count}`).join(" · ")}</>}
      </p>
    </Card>
  );
}

type OnlineShow = "all" | "ordered" | "open" | "lost" | "replied" | "waiting";
const ONLINE_TABS: { key: OnlineShow; label: string }[] = [
  { key: "all", label: "All" },
  { key: "ordered", label: "Became orders" },
  { key: "open", label: "Still open" },
  { key: "lost", label: "Lost" },
  { key: "replied", label: "First replies" },
  { key: "waiting", label: "Waiting for a reply now" },
];
const STANDS: Record<TeamOnlineCase["stands"], { word: string; tone: string }> = {
  ordered: { word: "Ordered", tone: "bg-emerald-50 text-emerald-800" },
  open: { word: "Open", tone: "bg-sky-50 text-sky-800" },
  lost: { word: "Lost", tone: "bg-slate-100 text-slate-600" },
};

/** The Online desk's enquiries this month, every Online desk HQ's together: the very cases its
 *  counts on the Home count, each where it stands, an ordered one opening its order (28 Nov, the
 *  walk: "Online desk enquiries 3" opened Headquarters, where the 3 showed only HQ by HQ). A lead
 *  reads the cases here; the case itself is the Online desk's. */
export function OnlineDeskPage() {
  const [params, setParams] = useSearchParams();
  // Its one way back (28 Nov): where it was opened from, else the Home whose tile and card open it.
  const from = (useLocation().state as { from?: string } | null)?.from ?? "/";
  const query = useQuery({ queryKey: ["team", "online-month"], queryFn: () => api<TeamOnlineMonth>("/api/team/online-month") });
  const open = useOpenOnPress();
  const data = query.data;
  if (!data) return <PageState query={query} what="the Online desk's enquiries" />;
  const asked = params.get("show") as OnlineShow | null;
  const show: OnlineShow = ONLINE_TABS.some((one) => one.key === asked) ? (asked as OnlineShow) : "all";
  const rowsOf = (key: OnlineShow): TeamOnlineCase[] =>
    key === "waiting"
      ? data.waitingCases
      : key === "replied"
        ? data.cases.filter((one) => one.replyMinutes !== null)
        : key === "all"
          ? data.cases
          : data.cases.filter((one) => one.stands === key);
  const rows = rowsOf(show);
  const inTime = data.firstReplies ? Math.round((data.inTime / data.firstReplies) * 100) : null;
  return (
    <div className="mx-auto max-w-4xl">
      <Link to={from} className="mb-2 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ChevronLeft className="size-4" /> {from === "/" || from.startsWith("/?") ? "Home" : "Back"}
      </Link>
      <PageHead
        title="Online desk enquiries"
        sub={`${monthName(data.month).split(" ")[0]} so far · the enquiries and website orders of the Online desk's HQs`}
      />
      <p className="mb-3 text-[13px] text-slate-600">
        {counted(data.enquiries, "enquiry", "enquiries")} · {becameOrders(data.ordered)} · {count(data.open)} still open · {count(data.lost)} lost ·{" "}
        {inTime === null ? "no first reply yet" : `${inTime}% of first replies within 15 minutes`} · {count(data.waiting)} waiting for a reply now
      </p>
      <Tabs
        tabs={ONLINE_TABS.map((one) => ({ key: one.key, label: one.label, count: rowsOf(one.key).length }))}
        value={show}
        onChange={(key) =>
          setParams(
            (now) => {
              const next = new URLSearchParams(now);
              if (key === "all") next.delete("show");
              else next.set("show", key);
              return next;
            },
            { replace: true },
          )
        }
      />
      {show === "waiting" && (
        <p className="mt-2 text-[12px] text-slate-500">Waiting for a reply now, whichever month it came in, with whoever works the HQ today.</p>
      )}
      {rows.length === 0 ? (
        <div className={`${CARD} mt-3`}>
          <EmptyState title="None here.">The Online desk's enquiries show here as they come in.</EmptyState>
        </div>
      ) : (
        <ul className={`${CARD} mt-3 divide-y divide-slate-100`}>
          {rows.map((one) => {
            const to = one.orderId ? `/orders/${one.orderId}` : null;
            return (
              <li
                key={one.id}
                onClick={to ? open(to) : undefined}
                className={`flex items-start gap-3 px-4 py-3 ${to ? "cursor-pointer hover:bg-slate-50" : ""}`}
              >
                <span className="min-w-0 flex-1">
                  {to ? (
                    <Link to={to} className="block truncate text-[14px] font-semibold text-slate-900 hover:underline">
                      {one.name}
                    </Link>
                  ) : (
                    <span className="block truncate text-[14px] font-semibold text-slate-900">{one.name}</span>
                  )}
                  <span className="block text-[12px] text-slate-500">
                    {one.hq}
                    {one.person ? ` · ${one.person}` : ""} · {one.label}
                    {one.websiteOrder ? " · website order" : ""} · {dayLabel(one.on)}
                  </span>
                  {(one.replyMinutes !== null || one.why || one.waiting) && (
                    <span className={`block text-[12px] ${one.waiting ? "text-rose-700" : "text-slate-500"}`}>
                      {[
                        one.replyMinutes === null
                          ? null
                          : `First reply in ${counted(one.replyMinutes, "minute")}${one.replyMinutes <= 15 ? "" : ", past 15 minutes"}`,
                        one.why ? `Lost: ${one.why}` : null,
                        one.waiting ? "Waiting for a reply" : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-right text-[12px]">
                  <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${STANDS[one.stands].tone}`}>
                    {STANDS[one.stands].word}
                  </span>
                  {to && (
                    <span className="mt-0.5 block text-slate-500 tabular-nums" title={one.value !== null ? exactPeso(one.value) : undefined}>
                      {one.orderCode ?? "Order"}
                      {one.value !== null ? ` · ${shortPeso(one.value)}` : ""}
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Point 10: the team's guarantee-letter patients and the agencies' money. */
export function LettersCard() {
  const query = useQuery({ queryKey: ["team", "letters"], queryFn: () => api<TeamLetters>("/api/team/letters") });
  const data = query.data;
  if (!data || data.preparing + data.applied + data.letterIn + data.ordered === 0) return null;
  return (
    <Card id="letters" title="Guarantee letters">
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Small label="papers being readied" value={count(data.preparing)} />
        <Small label="waiting for the letter" value={count(data.applied)} />
        <Small label="letter in, to order" value={count(data.letterIn)} tone={data.letterIn ? "text-amber-700" : "text-slate-900"} />
        <Small label="ordered" value={count(data.ordered)} />
      </div>
      <p className="mt-2 text-[12px] text-slate-600">
        {counted(data.orders, "letter order")} billed {shortPeso(data.billed)} ·{" "}
        {/* What the agencies still owe is on Collections, under the patient's name (28 Nov). */}
        <Link to="/collections" className={`hover:underline ${data.due ? "font-semibold text-amber-800" : ""}`}>
          {shortPeso(data.due)} still due from the agencies
        </Link>
        {data.claimed ? ` · ${counted(data.claimed, "claim")} sent` : ""}
      </p>
    </Card>
  );
}

/** Point 11: the patients' refills by HQ: late, at risk, lost (the Refills due page's areas). The
 *  patients only (28 Nov, the walk: it counted a hospital and a doctor, a head's list being the
 *  doctors and businesses); each count opens those patients on the refills page. */
const REFILLS = "/to-call?kind=patient";
export function RefillsCard() {
  const query = useQuery({
    queryKey: ["reorders", "late", "patient", "home"],
    queryFn: () => api<Reorders>("/api/my/reorders?state=late&kind=patient"),
  });
  const open = useOpenOnPress();
  const data = query.data;
  if (!data) return null;
  const of = (state: string) => data.counts.find((one) => one.state === state)?.customers ?? 0;
  const areas = data.areas.filter((one) => one.late + one.atRisk + one.lost > 0).sort((a, b) => b.late + b.atRisk + b.lost - (a.late + a.atRisk + a.lost));
  return (
    // The card is the late ones by HQ: it opens on the Late tab, not on "Due now", a count it doesn't show.
    <Card id="refills" title="Patients' refills" link={{ to: `${REFILLS}&state=late`, label: "Refills due" }} to={`${REFILLS}&state=late`}>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {/* On time is the page's own count ("ordering on time"), above its tabs. */}
        <Small label="on time" value={count(of("ok"))} to={REFILLS} />
        <Small label="late" value={count(of("late"))} tone={of("late") ? "text-amber-700" : "text-slate-900"} to={`${REFILLS}&state=late`} />
        <Small label="at risk" value={count(of("at_risk"))} tone={of("at_risk") ? "text-orange-700" : "text-slate-900"} to={`${REFILLS}&state=at_risk`} />
        <Small label="lost" value={count(of("lost"))} tone={of("lost") ? "text-rose-700" : "text-slate-900"} to={`${REFILLS}&state=lost`} />
      </div>
      {areas.length > 0 ? (
        <ul className="mt-2 divide-y divide-slate-100">
          {areas.slice(0, 6).map((one) => {
            // An HQ's late patients on the refills page; patients in no HQ have no page of their own.
            const to = one.areaId ? `${REFILLS}&state=late&area=${one.areaId}` : null;
            return (
              <li
                key={one.areaId ?? one.area}
                onClick={to ? alone(open(to)) : undefined}
                className={`flex items-center justify-between gap-2 py-1.5 text-[13px] ${to ? "cursor-pointer hover:bg-slate-50" : ""}`}
              >
                <span className="min-w-0 truncate">
                  {to ? (
                    <Link to={to} className="font-semibold text-slate-900 hover:underline">
                      {one.area.includes("|") ? hqName(one.area, one.seller) : one.area}
                    </Link>
                  ) : (
                    <span className="font-semibold text-slate-900">No HQ</span>
                  )}
                  {one.seller && <span className="text-[11.5px] text-slate-500"> · {one.seller}</span>}
                </span>
                <span className="shrink-0 text-[12px] text-slate-600 tabular-nums">
                  {one.late} late · {one.atRisk} at risk · {one.lost} lost
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-2 text-[12px] text-slate-500">No patient is late for a refill.</p>
      )}
    </Card>
  );
}
