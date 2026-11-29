// How a payment's recording time reads beside the day it was paid on, for every list of payments
// (Money received, an invoice's payments); and what went back to a customer, given back or kept as
// their credit, in the same words on every screen. Its pages moved (29 Nov, Finance rebuilt): Payments
// received is Money received (received.tsx), Customers owe is Money to collect (collect.tsx), Refunds
// owed is Refunds & returns (refunds.tsx).

import type { OrderDetail, PaymentMethod, RefundRow } from "@2mg/api/types";
import { count, manilaDay, peso, timeLabel } from "../ui";

/** Ways that settle a bill without money (the API's NOT_CASH, finance/rules.ts): never money received
 *  or collected, never given back as money. */
export const NOT_MONEY: ReadonlySet<PaymentMethod> = new Set<PaymentMethod>(["points", "withholding", "credit", "deduction"]);

/** How an order's bill was settled: the money that came in (Received, as Money received counts it),
 *  what settled it without money, each by its name (a customer's credit used, tax withheld, a
 *  customer's deduction; points and a letter's rest let go are said by their own rows), and what is
 *  still to give back: paid beyond a bill a return lowered (or a cancelled one's money), not given
 *  back or kept as credit yet (the API's refundOwed). */
export function billSettled(money: OrderDetail["money"]) {
  const live = money.payments.filter((payment) => payment.active);
  const sum = (test: (payment: (typeof live)[number]) => boolean) =>
    live.filter(test).reduce((total, payment) => total + payment.amount, 0);
  const notMoney = sum((payment) => NOT_MONEY.has(payment.method));
  const invoice = money.invoice;
  const cashIn = invoice ? invoice.paid - invoice.refunded - notMoney : 0;
  return {
    money: sum((payment) => !NOT_MONEY.has(payment.method)),
    credit: sum((payment) => payment.method === "credit"),
    withheld: sum((payment) => payment.method === "withholding"),
    deducted: sum((payment) => payment.method === "deduction" && payment.deductionKind !== "gl_waived"),
    toGiveBack: !invoice
      ? 0
      : Math.max(0, invoice.status === "cancelled" ? cashIn : Math.min(cashIn, invoice.paid - invoice.refunded - invoice.total)),
  };
}

/** Money paid beyond a bill that Finance kept as the customer's credit (no money went out), not given
 *  back as money (29 Nov, R6: it was counted and shown as "given back"). */
export const keptAsCredit = (row: Pick<RefundRow, "method">) => row.method === "credit";

/** What went back to a customer, said as it is, everywhere it shows (Refunds & returns, the order's
 *  money, its invoice, the customer's page): "Given back · Bank transfer", or "Kept as credit · used on
 *  2MG-SI-000059" (where that credit went since; "not used yet" while it waits for their next invoice). */
export function wentBack(row: Pick<RefundRow, "method" | "methodLabel" | "usedOn">): string {
  if (!keptAsCredit(row)) return `Given back · ${row.methodLabel}`;
  return row.usedOn ? `Kept as credit · used on ${row.usedOn}` : "Kept as credit · not used yet";
}

/** How many were given back and how many kept as credit, and how much, apart: "1 given back · ₱528.15
 *  · 1 kept as credit · ₱422.52" (29 Nov, R6: "2 refunds given back · ₱950.67" held a credit kept). */
export function givenAndKept(rows: Pick<RefundRow, "method" | "amount">[]) {
  const sum = (list: typeof rows) => ({ n: list.length, amount: list.reduce((total, row) => total + row.amount, 0) });
  const given = sum(rows.filter((row) => !keptAsCredit(row)));
  const kept = sum(rows.filter(keptAsCredit));
  const words = [
    ...(given.n ? [`${count(given.n)} given back · ${peso(given.amount)}`] : []),
    ...(kept.n ? [`${count(kept.n)} kept as credit · ${peso(kept.amount)}`] : []),
  ].join(" · ");
  return { given, kept, words };
}

/** When a payment was recorded, beside the day it was paid on: the time alone when it is that very
 *  day ("10:39 AM"), so the row says its day once (29 Nov, the structure check: "29 Nov 2026" and
 *  "Nov 29, 10:39 AM" on every row); with its own day when recorded on another ("Nov 30, 9:05 AM").
 *  Money received and an invoice's payments read it. */
export const recordedAt = (at: string, paidOn: string) =>
  manilaDay(at) === paidOn
    ? new Intl.DateTimeFormat("en-PH", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" }).format(new Date(at))
    : timeLabel(at);
