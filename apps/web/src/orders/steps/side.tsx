// What sits beside an order's steps on its page (orders/order.tsx): its money; and its timeline,
// closed at the page's foot.

import { letterWay } from "@2mg/api/divisions";
import type { OrderDetail } from "@2mg/api/types";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { billSettled, wentBack } from "../../finance/money";
import { count, dayLabel, peso, timeLabel } from "../../ui";
import { LESS, MORE, type MoneyLine, MoneySummary } from "../money";

/** An order's lines as the Money card adds them up: a line with no list price (a cold box,
 *  priced by hand) counts at its own price, so it is never read as given above the list. */
export const moneyLinesOf = (data: OrderDetail): MoneyLine[] =>
  data.items.map((item) => ({
    qty: item.qty,
    listPrice: item.listPrice > 0 ? item.listPrice : item.unitPrice,
    amount: item.amount,
    free: item.free,
    relief: item.relief,
  }));

// ---------------------------------------------------------------- side

/** The order's money, plainly (Aryan, 19 Nov: "show the money section properly"): each medicine
 *  whole (its name, pieces × price, free goods marked); then, as the old CRM's card (27 Nov), what
 *  it comes to at the list price, what came off (below the list, senior / PWD, free goods), the
 *  total; then the bill: its number, when it is due, the money that came in, what settled it without
 *  money (each by its name), where money paid beyond it went, and what is still owed. Where the
 *  page shows the medicines already (Management's Medicines & price), only the money (29 Nov). The
 *  invoice's number is said on the invoice itself (29 Nov): here "the invoice", a press away. */
export function MoneyCard({
  data,
  lines = true,
  onInvoice,
}: {
  data: OrderDetail;
  lines?: boolean;
  /** Opens the invoice in place on the order's page (29 Nov): its number is said on the invoice. */
  onInvoice?: () => void;
}) {
  const { order } = data;
  const invoice = data.money.invoice;
  const letGo = invoice?.letGo ?? 0;
  const settled = billSettled(data.money);
  const goods = data.items.reduce((sum, item) => sum + item.amount, 0);
  const free = data.items.filter((item) => item.free).length;
  const row = "flex items-baseline justify-between gap-3";
  return (
    <section aria-label="Money" className="rounded-2xl border border-slate-200 bg-white">
      <h2 className="flex items-center justify-between border-b border-slate-100 px-3.5 py-2.5 text-sm font-semibold text-ink">
        Money
        {lines && (
          <span className="text-xs font-normal text-slate-500">
            {data.items.length} {data.items.length === 1 ? "line" : "lines"}
            {free ? ` · ${free} free` : ""}
          </span>
        )}
      </h2>
      {lines && (
      <ul className="divide-y divide-slate-100 px-3.5">
        {data.items.map((item) => (
          <li key={item.id} className="py-2">
            <div className={row}>
              <span className="line-clamp-2 min-w-0 text-sm font-medium text-slate-800">{item.medicine}</span>
              <span className={`shrink-0 text-sm font-semibold tabular-nums ${item.free ? "text-emerald-700" : "text-slate-900"}`}>
                {item.free ? "Free" : peso(item.amount)}
              </span>
            </div>
            <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
              {count(item.qty)} × {peso(item.unitPrice)}
              {!item.free && item.unitPrice < item.listPrice ? (
                <span className="ml-1.5 font-semibold text-amber-700">list {peso(item.listPrice)}</span>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      )}
      <dl className={`flex flex-col gap-1 bg-slate-50/60 px-3.5 py-2.5 text-sm ${lines ? "border-t border-slate-100" : "rounded-b-2xl"}`}>
        <MoneySummary lines={moneyLinesOf(data)} deliveryFee={order.deliveryFee} totalLabel="Order total" />
        {order.glAmount !== null && (
          // What the guarantee letter grants: the agency pays it (often later, often less).
          <div className={row}>
            <dt className="text-slate-600">Letter covers</dt>
            <dd className="tabular-nums text-violet-800">{peso(order.glAmount)}</dd>
          </div>
        )}
        {order.pointsUsed > 0 && (
          <div className={`${row} ${LESS}`}>
            <dt>{order.pointsUsed.toLocaleString("en-PH")} points</dt>
            <dd className="tabular-nums">−{peso(order.pointsUsed * 100)}</dd>
          </div>
        )}
        {invoice && goods + order.deliveryFee - invoice.total > 0 && (
          // Goods that came back: credited on the bill.
          <div className={`${row} text-slate-600`}>
            <dt>Returned</dt>
            <dd className={`tabular-nums ${LESS}`}>−{peso(goods + order.deliveryFee - invoice.total)}</dd>
          </div>
        )}
        {invoice ? (
          <>
            <div className={`${row} mt-1 border-t border-slate-200 pt-1.5 text-xs text-slate-500`}>
              <dt>
                {onInvoice ? (
                  <button type="button" onClick={onInvoice} className="font-semibold text-brand-dark hover:underline">
                    The invoice
                  </button>
                ) : (
                  "The invoice"
                )}
              </dt>
              {/* A guarantee letter's has no day to pay by: its way, as the others name theirs (29 Nov). */}
              <dd>{invoice.letter !== null ? letterWay(invoice.letter) : `due ${dayLabel(invoice.dueOn)}`}</dd>
            </div>
            {/* Received is the money that came in, as Money received counts it; what settled the bill
                without money says its own name (a customer's credit used, tax withheld, a deduction;
                the points are said above). A guarantee letter's rest the company let go is no money
                received: said apart, and nothing owed then reads "Settled", never "Paid" (29 Nov, R5:
                "Still owed: Paid" on 2MG-500036, ₱200 received and ₱15.59 let go). */}
            <div className={row}>
              <dt className="text-slate-600">Received</dt>
              {/* Money in reads green; what never came or went back reads red (Aryan, 6 Dec). */}
              <dd className={`tabular-nums ${settled.money > 0 ? MORE : ""}`}>{peso(settled.money)}</dd>
            </div>
            {settled.credit > 0 && (
              <div className={row}>
                <dt className="text-slate-600">From their credit</dt>
                <dd className="tabular-nums">{peso(settled.credit)}</dd>
              </div>
            )}
            {settled.withheld > 0 && (
              <div className={row}>
                <dt className="text-slate-600">Tax withheld (2307)</dt>
                <dd className={`tabular-nums ${LESS}`}>−{peso(settled.withheld)}</dd>
              </div>
            )}
            {settled.deducted > 0 && (
              <div className={row}>
                <dt className="text-slate-600">Deducted by the customer</dt>
                <dd className={`tabular-nums ${LESS}`}>−{peso(settled.deducted)}</dd>
              </div>
            )}
            {letGo > 0 && (
              <div className={row}>
                <dt className="text-slate-600">Let go (letter paid short)</dt>
                <dd className={`tabular-nums ${LESS}`}>−{peso(letGo)}</dd>
              </div>
            )}
            {/* Where money paid beyond the bill (a return lowered it) went, each as it is: given back,
                or kept as their credit with where it was used; still to give back while Finance hasn't
                (29 Nov, R6: 2MG-500084 and 2MG-500086 read "Received ₱1,056.30 · Still owed: Paid",
                the ₱422.52 kept and the ₱316.89 given back only in the timeline). */}
            {data.money.refunds.map((refund) => (
              <div key={refund.id} className={`${row} text-slate-600`}>
                <dt>{wentBack(refund)}</dt>
                <dd className={`tabular-nums ${LESS}`}>−{peso(refund.amount)}</dd>
              </div>
            ))}
            {settled.toGiveBack > 0 && (
              <div className={`${row} text-amber-800`}>
                <dt>{invoice.status === "cancelled" ? "To give back (the order was cancelled)" : "To give back (paid beyond the bill)"}</dt>
                <dd className="tabular-nums">{peso(settled.toGiveBack)}</dd>
              </div>
            )}
            {/* A cancelled bill owes nothing and was never paid in full: never "Paid". */}
            <div className={`${row} font-semibold`}>
              <dt>Still owed</dt>
              <dd className={`tabular-nums ${invoice.balance > 0 ? "text-rose-700" : invoice.status === "cancelled" ? "text-slate-600" : "text-emerald-700"}`}>
                {invoice.balance > 0
                  ? peso(invoice.balance)
                  : invoice.status === "cancelled"
                    ? "Nothing (cancelled)"
                    : letGo > 0
                      ? "Settled"
                      : "Paid"}
              </dd>
            </div>
          </>
        ) : (
          <p className="mt-1 border-t border-slate-200 pt-1.5 text-xs text-slate-500">No invoice yet: it is made when Management approves.</p>
        )}
      </dl>
    </section>
  );
}

/** The order's timeline at the very bottom of its page, closed to one bar (Aryan, 29 Nov: "the
 *  timeline takes so much room: put it at the very bottom; open it only on a press"): how many
 *  entries and the latest one with its time; one press opens every entry, newest first, and it
 *  stays open while the page is open. */
export function Activity({ data }: { data: OrderDetail }) {
  const [open, setOpen] = useState(false);
  const events = [...data.events].reverse();
  const latest = events[0];
  return (
    <section aria-label="Timeline" className="rounded-2xl border border-slate-200 bg-white">
      <h2 className="text-sm">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="order-timeline"
          onClick={() => setOpen((value) => !value)}
          className="flex w-full items-center gap-2 rounded-2xl px-3.5 py-3 text-left hover:bg-slate-50 pointer-coarse:min-h-11"
        >
          <ChevronDown
            className={`size-4 shrink-0 text-slate-500 transition-transform ${open ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
          {/* One line on a computer; on a phone the latest entry goes under it. */}
          <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
            <span className="font-semibold text-ink">Timeline</span>
            <span className="text-slate-500">
              · {count(events.length)} {events.length === 1 ? "entry" : "entries"}
            </span>
            {latest && (
              <span className="flex min-w-0 basis-full items-baseline gap-1.5 text-xs text-slate-500 sm:flex-1 sm:basis-0 sm:text-sm">
                <span className="hidden sm:inline">·</span>
                <span className="min-w-0 truncate">last: {latest.message}</span>
                <span className="shrink-0 whitespace-nowrap">· {timeLabel(latest.at)}</span>
              </span>
            )}
          </span>
        </button>
      </h2>
      {open && (
        <ul id="order-timeline" className="flex flex-col gap-2.5 border-t border-slate-100 px-3.5 py-3 text-sm">
          {events.map((event) => (
            <li key={event.id}>
              <div className="text-slate-800">{event.message}</div>
              <div className="text-xs text-slate-500">
                {event.by} ({event.byRole}) · {timeLabel(event.at)}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
