// A B2C CHC's Home (B2C CHC Playbook v1.3), in the order of their morning: the 8:00 pulse (six
// questions, green or red, each with what to do), the enquiries waiting for a reply (oldest first,
// the 15-minute clock, open the case), the refills due (Call, New order), and the orders by where
// they stand with the day-3 check-ins due. The coach's B2C desk card is here too.
//
// 29 Nov (the full check, I1b #6, I3 #3): each tile opens what it counts: the last working day's
// invoice its order (several: the day's invoices, each opening its order), the late replies today
// those replies (each opening its case); and "On hold or sent back" counts and opens her stopped
// orders, as Javed's "Stopped now" does the team's.

import type { B2cDay, B2cTeam } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, CircleAlert, Clock, Inbox, MessageCircle, Phone, Pill, ShoppingCart } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import { shortPeso } from "../ceo";
import { Button, CARD, dayLabel, Dialog, Problem, peso, useAction, useOpenOnPress } from "../ui";
import { greeting, todayWords } from "../home/home";
import { withUnit } from "../team/switch";
import { EmptyState } from "../no-results";

const SOURCE: Record<string, string> = {
  messenger: "Messenger",
  facebook: "Facebook",
  instagram: "Instagram",
  website_2mg: "2MG website",
  website_capsandpills: "Caps & Pills",
  phone: "Phone",
  walk_in: "Walk-in",
  referral: "Referral",
  email: "Email",
  other: "Other",
};

const waited = (minutes: number) => (minutes < 60 ? `${minutes} min` : minutes < 1440 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${Math.floor(minutes / 1440)} days`);

/** "9:02 AM", Manila time. */
const clockOf = (iso: string) =>
  new Intl.DateTimeFormat("en-PH", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" }).format(new Date(iso));

export function B2cHome({ top }: { /** Shown right under the greeting (My KPIs), above the day's pulse. */ top?: ReactNode } = {}) {
  const me = useMe().data;
  const query = useQuery({ queryKey: ["b2c", "day"], queryFn: () => api<B2cDay>("/api/b2c/day"), refetchInterval: 60_000 });
  const [checking, setChecking] = useState<B2cDay["day3"][number] | null>(null);
  // A tile whose rows open here (the day's invoices, today's late replies).
  const [listed, setListed] = useState<"invoices" | "late" | null>(null);
  const data = query.data;
  if (!me) return null;
  return (
    <div className="mx-auto max-w-screen-2xl space-y-4">
      <div>
        <div className="text-xs text-slate-500">{todayWords()}</div>
        <h1 className="text-[22px] sm:text-[24px] font-semibold tracking-tight text-slate-900">
          {greeting()}, {me.name.split(" ")[0]}
        </h1>
        <div className="mt-0.5 text-xs text-slate-500">Online desk · every new enquiry answered within {data?.replyMinutes ?? 15} minutes</div>
      </div>
      {top}
      {!data ? (
        <div className="p-8 text-center text-slate-500">Loading your day…</div>
      ) : (
        <>
          <section aria-label="Morning pulse" className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            {data.pulse.map((one) => {
              const tile = `block w-full rounded-2xl bg-white px-4 py-3 text-left shadow-2xs ring-1 hover:bg-slate-50 ${one.green ? "ring-emerald-200" : "ring-rose-200"}`;
              const body = (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-slate-600">{one.question}</span>
                    {one.green ? <CheckCircle2 className="size-4 text-emerald-600" /> : <CircleAlert className="size-4 text-rose-600" />}
                  </div>
                  <div className={`text-xl font-bold tabular-nums ${one.green ? "text-slate-900" : "text-rose-700"}`}>{one.value}</div>
                  <div className="text-[11.5px] text-slate-500">{one.action}</div>
                </>
              );
              // The rows it counts open here, on the Home (each opens its order or its case).
              const list = one.list;
              return list ? (
                <button key={one.key} type="button" onClick={() => setListed(list)} className={tile}>
                  {body}
                </button>
              ) : (
                <Link key={one.key} to={one.to} className={tile}>
                  {body}
                </Link>
              );
            })}
          </section>

          <section className={`${CARD} min-w-0`}>
            <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 px-4 py-3">
              <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <Inbox className="size-4 text-slate-500" /> Waiting for a reply
              </h3>
              <span className="text-[11px] text-slate-500">Oldest first · new prospects are marked · reply within {data.replyMinutes} minutes</span>
            </header>
            {data.waiting.length === 0 ? (
              <EmptyState title="Every enquiry is answered.">Enquiries waiting for a reply show here, the oldest first.</EmptyState>
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.waiting.map((row) => (
                  <li key={row.leadId} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-[13px] font-semibold text-slate-900">{row.name}</span>
                        {row.prospect && <span className="rounded-md bg-sky-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-sky-800">New prospect</span>}
                        {row.unassigned && <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-slate-600">Nobody's yet</span>}
                      </span>
                      <span className="block truncate text-[11.5px] text-slate-500">
                        {SOURCE[row.source] ?? row.source} · {row.lastMessage ?? "—"}
                      </span>
                    </span>
                    <span className={`inline-flex items-center gap-1 text-[12px] font-semibold tabular-nums ${row.minutes > data.replyMinutes ? "text-rose-700" : "text-amber-700"}`}>
                      <Clock className="size-3" /> {waited(row.minutes)}
                    </span>
                    <Link to={`/leads/${row.leadId}`} className="inline-flex items-center gap-1 rounded-lg bg-brand px-2 py-1 text-[12px] font-semibold text-white">
                      <MessageCircle className="size-3" /> Reply
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <section className={`${CARD} min-w-0`}>
              <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 px-4 py-3">
                <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <Pill className="size-4 text-slate-500" /> Refills due
                </h3>
                <span className="text-[11px] text-slate-500">Call or message every one before 12:00 noon</span>
              </header>
              {data.refills.length === 0 ? (
                <EmptyState title="No refill due today or in the next two days.">Customers whose refill is due soon show here to call or message.</EmptyState>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {data.refills.map((row) => (
                    <li key={row.customerId} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                      <span className="min-w-0 flex-1">
                        <Link to={`/customers/${row.customerId}`} className="block truncate text-[13px] font-semibold text-slate-900 hover:underline">
                          {row.name}
                        </Link>
                        <span className="block truncate text-[11.5px] text-slate-500">
                          {row.expectedOn <= data.today ? "Due now" : `Due ${dayLabel(row.expectedOn)}`} · every {row.usual} days ·{" "}
                          {row.lastItems ?? `last order ${shortPeso(row.lastTotal)}`}
                        </span>
                      </span>
                      <span className="flex shrink-0 gap-1.5">
                        {row.phone && row.phone.replace(/\D/g, "").length >= 7 && (
                          <a
                            href={`tel:${row.phone.replace(/\s/g, "")}`}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
                          >
                            <Phone className="size-3" /> Call
                          </a>
                        )}
                        <Link
                          to={`/orders/new?customer=${row.customerId}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-brand px-2 py-1 text-[12px] font-semibold text-white"
                        >
                          <ShoppingCart className="size-3" /> New order
                        </Link>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={`${CARD} min-w-0 p-4`}>
              <h3 className="text-sm font-bold text-slate-900">My orders now</h3>
              {/* Her orders stopped now, as Javed's "Stopped now" (the full check, I3 #3: an order
                  of hers on hold left every count here). The same list My orders shows for them. */}
              <Link
                to="/orders?statuses=on_hold,exception,draft&own=1&show=On+hold+or+sent+back"
                className={`mt-2 flex items-center justify-between gap-3 rounded-lg px-3 py-2 ${data.orders.held ? "bg-rose-50 hover:bg-rose-100" : "bg-slate-50 hover:bg-slate-100"}`}
              >
                <span className="min-w-0">
                  <span className={`block text-[12.5px] font-semibold ${data.orders.held ? "text-rose-800" : "text-slate-700"}`}>On hold or sent back</span>
                  <span className={`block text-[11px] ${data.orders.held ? "text-rose-700" : "text-slate-500"}`}>
                    {data.orders.held ? "Answer each one on its order" : "Nothing stopped"}
                  </span>
                </span>
                <span className={`text-lg font-semibold tabular-nums ${data.orders.held ? "text-rose-700" : "text-slate-900"}`}>{data.orders.held}</span>
              </Link>
              <dl className="mt-2 grid grid-cols-2 gap-2 text-center">
                {(
                  [
                    // Each opens what it counted (Codex's review, 28 Nov): their own orders, these statuses.
                    ["Quoted, not ordered", data.orders.quoted, "/leads?queue=all&only=quoted"],
                    [
                      "With Management or Finance",
                      data.orders.atFinance,
                      "/orders?statuses=pending_approval,finance_check,ready_for_invoice&own=1&show=With+Management+or+Finance",
                    ],
                    ["Packing or on the way", data.orders.toShip, "/orders?statuses=ready_for_dispatch,packing,shipped&own=1&show=Packing+or+on+the+way"],
                    ["Day-3 check-ins due", data.orders.day3, ""],
                  ] as const
                ).map(([label, value, to]) => (
                  <Link key={label} to={to || "#day3"} className="rounded-lg bg-slate-50 px-2 py-1.5 hover:bg-slate-100">
                    <dd className="text-lg font-semibold text-slate-900 tabular-nums">{value}</dd>
                    <dt className="text-[11px] text-slate-500">{label}</dt>
                  </Link>
                ))}
              </dl>
              {data.day3.length > 0 && (
                <ul id="day3" className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
                  {data.day3.map((row) => (
                    <li key={row.orderId} className="flex items-center justify-between gap-2 py-1.5 text-[12.5px]">
                      <span className="min-w-0 truncate">
                        <b className="text-slate-900">{row.customer}</b> · delivered {dayLabel(row.deliveredOn)}
                      </span>
                      <button type="button" onClick={() => setChecking(row)} className="shrink-0 font-semibold text-emerald-700 hover:underline">
                        Checked in
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <Link to="/my/score" className="mt-3 block text-center text-[12.5px] font-semibold text-emerald-700 hover:underline">
                My score
              </Link>
            </section>
          </div>
        </>
      )}
      {checking && <Day3Dialog order={checking} onClose={() => setChecking(null)} />}
      {listed && data && <PulseList list={listed} data={data} onClose={() => setListed(null)} />}
    </div>
  );
}

/** What a tile counted, row by row (29 Nov, the full check): the last working day's invoices, each
 *  opening its order; or today's replies past the 15 minutes, each opening its case. */
function PulseList({ list, data, onClose }: { list: "invoices" | "late"; data: B2cDay; onClose: () => void }) {
  const open = useOpenOnPress();
  const day = new Date(`${data.invoiceDay}T00:00:00Z`).toLocaleDateString("en-PH", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  if (list === "invoices") {
    const total = data.invoices.reduce((sum, one) => sum + one.sales, 0);
    return (
      <Dialog title={`Invoices on ${day}`} sub="Each invoice of the day, without VAT, as My KPIs counts it" onClose={onClose}>
        {data.invoices.length === 0 ? (
          <EmptyState title="No invoice that day.">The day's invoices show here.</EmptyState>
        ) : (
          <>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {data.invoices.map((one) => (
                <li
                  key={`${one.code}-${one.invoice}`}
                  onClick={one.orderId ? open(`/orders/${one.orderId}`) : undefined}
                  className={`flex items-center gap-3 px-3 py-2 ${one.orderId ? "cursor-pointer hover:bg-slate-50" : ""}`}
                >
                  <span className="min-w-0 flex-1">
                    {one.orderId ? (
                      <Link to={`/orders/${one.orderId}`} className="block text-sm font-semibold break-words text-slate-900 hover:underline">
                        {one.customer || "—"}
                      </Link>
                    ) : (
                      <span className="block text-sm font-semibold break-words text-slate-900">{one.customer || "—"}</span>
                    )}
                    <span className="block text-[11.5px] text-slate-500">{[one.code !== one.invoice ? one.code : null, one.invoice].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="shrink-0 text-sm font-semibold tabular-nums">{peso(one.sales)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 flex justify-between text-[12.5px] text-slate-600">
              <span>
                {data.invoices.length} invoice{data.invoices.length === 1 ? "" : "s"}
              </span>
              <span className="font-semibold tabular-nums">{peso(total)}</span>
            </p>
          </>
        )}
      </Dialog>
    );
  }
  return (
    <Dialog title="Replies past 15 minutes today" sub={`A message that waited more than ${data.replyMinutes} minutes for our first answer, in working hours`} onClose={onClose}>
      {data.late.length === 0 ? (
        <EmptyState title="Every reply in time today.">A message answered after the 15 minutes shows here.</EmptyState>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {data.late.map((one) => (
            <li key={`${one.leadId}-${one.at}`} onClick={open(`/leads/${one.leadId}`)} className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-slate-50">
              <span className="min-w-0 flex-1">
                <Link to={`/leads/${one.leadId}`} className="block text-sm font-semibold break-words text-slate-900 hover:underline">
                  {one.name}
                </Link>
                <span className="block text-[11.5px] text-slate-500">
                  {[one.code, `came in ${clockOf(one.at)}`].filter(Boolean).join(" · ")}
                </span>
              </span>
              <span className={`shrink-0 text-right text-[12px] font-semibold tabular-nums ${one.answered ? "text-amber-700" : "text-rose-700"}`}>
                {one.answered ? `answered after ${waited(one.minutes)}` : `still waiting · ${waited(one.minutes)}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

function Day3Dialog({ order, onClose }: { order: B2cDay["day3"][number]; onClose: () => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const [note, setNote] = useState("");
  return (
    <Dialog title={`Day-3 check-in: ${order.customer}`} sub="Did it arrive, is it helping, when is the next refill?" onClose={onClose} busy={action.busy}>
      <textarea
        className="field min-h-24 w-full"
        value={note}
        placeholder="Arrived, taking it well, next refill in about 25 days"
        onChange={(event) => setNote(event.target.value)}
      />
      <Problem message={action.problem?.message} />
      <div className="mt-3 flex justify-end">
        <Button
          variant="primary"
          disabled={action.busy}
          onClick={() =>
            void action.run(async () => {
              await api(`/api/b2c/day3/${order.orderId}`, { method: "POST", body: { note } });
              await queries.invalidateQueries({ queryKey: ["b2c"] });
              onClose();
            })
          }
        >
          Save the check-in
        </Button>
      </div>
    </Dialog>
  );
}

/** The coach's card: each B2C CHC's desk now (three late replies today: red, the playbook's alarm). */
export function B2cDeskCard({ unit = null }: { unit?: number | null } = {}) {
  const query = useQuery({
    queryKey: ["b2c", "team", unit ?? ""],
    queryFn: () => api<B2cTeam>(withUnit("/api/b2c/team", unit ? String(unit) : null)),
    refetchInterval: 60_000,
  });
  const data = query.data;
  if (!data || data.rows.length === 0) return null;
  return (
    <section className={`${CARD} min-w-0 overflow-x-auto`}>
      <header className="flex items-baseline justify-between gap-3 px-4 pt-4 pb-2 sm:px-5">
        <h2 className="text-sm font-semibold text-slate-900">Online desk now</h2>
        <span className="text-xs text-slate-500">Replies within 15 minutes · three late in a day comes to you</span>
      </header>
      <table className="w-full text-[13px]">
        <thead>
          <tr className="border-y border-slate-100 bg-slate-50/60 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
            <th className="px-4 py-2 sm:px-5">Online agent</th>
            <th className="px-3 py-2 text-right">Waiting for a reply</th>
            <th className="px-3 py-2 text-right">Late today</th>
            <th className="px-4 py-2">Invoices</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {data.rows.map((row) => (
            <tr key={row.personId} className={row.alarm ? "bg-rose-50/50" : "hover:bg-slate-50/60"}>
              <td className="px-4 py-2.5 font-semibold text-slate-900 sm:px-5">
                <Link to={`/my/score?person=${row.personId}`} className="hover:underline">
                  {row.name}
                </Link>
              </td>
              <td className={`px-3 py-2.5 text-right tabular-nums ${row.waiting ? "font-semibold text-amber-700" : "text-slate-500"}`}>{row.waiting}</td>
              <td className={`px-3 py-2.5 text-right tabular-nums ${row.alarm ? "font-bold text-rose-700" : "text-slate-600"}`}>{row.lateToday}</td>
              <td className="px-4 py-2.5 text-[12px]">
                {row.invoicesToday} today
                {!row.invoicedLastDay && <div className="text-rose-700">none on the last working day</div>}
                {row.noInvoiceYet && <div className="text-rose-700">no invoice by 2:30 PM</div>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
