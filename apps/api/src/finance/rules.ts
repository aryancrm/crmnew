// Finance's words and rules, with no database: who may act, how an invoice is numbered and
// split for VAT, when it falls due, and how an unpaid one reads ("Overdue by 12 days").

import type { Role } from "../people/roles";
import { letterWay } from "../orders/divisions";
import type { DeductionKind, InvoiceFrom, InvoiceState, PaymentMethod, PaymentTerms, PayWay, Vat } from "../types";

/** Who confirms payments, makes invoices and records money: Finance; the Admin only by acting through one of their accounts (docs/PLAN.md 35). */
export const FINANCE_ROLES: readonly Role[] = ["finance"];
/** Who reads Finance's lists. */
export const FINANCE_READ_ROLES: readonly Role[] = ["finance", "admin", "ceo", "management"];

export const METHOD_LABEL: Record<PaymentMethod, string> = {
  bank: "Bank transfer",
  cash: "Cash",
  check: "Check",
  ewallet: "GCash / Maya",
  other: "Other",
  points: "Points",
  withholding: "Tax withheld (2307)",
  credit: "Customer's credit",
  deduction: "Deducted by the customer",
};
/** Why a customer deducted (Modern Trade's chains, mostly). */
export const DEDUCTION_LABEL: Record<DeductionKind | "retention", string> = {
  near_expiry: "Near-expiry goods kept",
  listing_fee: "Listing fee",
  promo: "Promo / rebate",
  penalty: "Penalty",
  other: "Other",
  gl_waived: "Guarantee letter shortfall let go",
  retention: "Contract retention (1%)",
};
export const METHODS = Object.keys(METHOD_LABEL) as PaymentMethod[];
/** What a person records by hand: points are paid only by the points the order used; tax withheld
 *  comes with the money it was withheld from. */
export const STAFF_METHODS = METHODS.filter(
  (method) => method !== "points" && method !== "withholding" && method !== "credit" && method !== "deduction",
);
/** Settled without cash: never counted as money in, never given back as money. */
export const NOT_CASH = ["points", "withholding", "credit", "deduction"] as const;

/** An invoice's number: the company's own series (its Company details), then six digits. */
export const invoiceCode = (series: string, n: number) => `${series}${String(n).padStart(6, "0")}`;

/** The VAT inside an invoice's lines. Prices include VAT; a 12% line holds 12/112 of itself as
 *  VAT. Worked out once over all its 12% lines, so the parts always add up to the total. */
export function vatSplit(lines: { amount: number; vat: Vat }[]): {
  vatable: number;
  vat: number;
  exempt: number;
  zeroRated: number;
} {
  const sum = (kind: Vat) =>
    lines.filter((line) => line.vat === kind).reduce((total, line) => total + line.amount, 0);
  const gross = sum("vat12");
  const vat = Math.round((gross * 12) / 112);
  return { vatable: gross - vat, vat, exempt: sum("exempt"), zeroRated: sum("zero") };
}

/** A day plus some days, as YYYY-MM-DD. */
export function addDays(day: string, days: number): string {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

/** Days from one day to another (positive when `to` is later). */
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** When an invoice falls due: on credit, so many days after it is made; cash on delivery, the
 *  day the goods are expected (or the day it is made); paid in advance, at once. */
export function dueOn(
  terms: PaymentTerms,
  days: number | null,
  issuedOn: string,
  expectedOn: string | null,
): string {
  if (terms === "days") return addDays(issuedOn, days ?? 0);
  if (terms === "cod") return expectedOn && expectedOn > issuedOn ? expectedOn : issuedOn;
  return issuedOn;
}

/** Pesos as the screens write them (the web's `peso`): ₱3,226 when whole, ₱556.30 with centavos. */
export const screenPeso = (centavos: number) =>
  `₱${(centavos / 100).toLocaleString("en-PH", { minimumFractionDigits: centavos % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;

/** A part payment, named one way on every screen (29 Nov, R5: "Part paid · ₱3,226 of ₱5,226",
 *  "Part payment · ₱3,226 left" and "Partly paid · Due in 30 days" were one thing): what is left. */
export const partPaidWords = (left: number) => `Part paid · ${screenPeso(left)} left`;

/** A guarantee letter whose rest the company let go: settled, never "Paid" (Aryan, 29 Nov: "Paid"
 *  only when paid in full). */
export const settledWords = (letGo: number) => `Settled · ${screenPeso(letGo)} let go`;

/** A statement line said as it is (29 Nov, R6: money kept as the customer's credit read "Refund ·
 *  Credit", a guarantee letter's rest let go "Payment · Deduction"): what the line is, and its note in
 *  the words the other screens use. Money given back is "Given back" with how it went; money paid
 *  beyond a bill that Finance kept is "Kept as credit" (no money went out) with where it was used
 *  since; a credit used is "Credit used" with where it was kept; a letter's rest let go is the
 *  company's, never a payment; points, tax withheld and a customer's deduction by their own names. */
export function statementWords(move: {
  kind: "invoice" | "payment" | "refund";
  /** An invoice's order number. */
  note: string | null;
  method: PaymentMethod | null;
  deductionKind: string | null;
  reference: string | null;
  /** A credit used: kept from one of our bills ("kept"), or Zoho's credit note or advance ("zoho"). */
  source: "kept" | "zoho" | null;
  /** A credit kept: the invoices it was used on since. */
  usedOn: string | null;
}): { what: string; note: string | null } {
  const with_ = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" · ") || null;
  if (move.kind === "invoice" || !move.method) return { what: "Invoice", note: move.note };
  if (move.kind === "refund")
    return move.method === "credit"
      ? { what: "Kept as credit", note: move.usedOn ? `used on ${move.usedOn}` : "for their next invoice" }
      : { what: "Given back", note: with_(METHOD_LABEL[move.method], move.reference) };
  if (move.method === "credit")
    return {
      what: "Credit used",
      note: move.reference ? (move.source === "kept" ? `kept from ${move.reference}` : `credit ${move.reference}`) : null,
    };
  if (move.method === "deduction")
    return move.deductionKind === "gl_waived"
      ? { what: "Let go (letter paid short)", note: null }
      : {
          what: METHOD_LABEL.deduction,
          note: with_(DEDUCTION_LABEL[move.deductionKind as keyof typeof DEDUCTION_LABEL], move.reference),
        };
  if (move.method === "points" || move.method === "withholding")
    return { what: METHOD_LABEL[move.method], note: move.reference };
  return { what: "Payment", note: with_(METHOD_LABEL[move.method], move.reference) };
}

/** The order timeline's line when an order is complete (delivered, and nothing owed): paid in full,
 *  or settled when a guarantee letter's rest was let go (29 Nov, R5: "Completed: delivered and
 *  paid" on an order whose rest was let go). Pesos as the timeline writes them, with centavos. */
const COMPLETED_PAID = "Completed: delivered and paid.";
export const completedLine = (letGo: number) =>
  letGo > 0
    ? `Completed: delivered, settled: ₱${(letGo / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} let go.`
    : COMPLETED_PAID;
/** That line as it was written before (29 Nov), read in today's words on an order whose rest was
 *  let go; the timeline keeps what was written. */
export const completedLineNow = (message: string, letGo: number) =>
  letGo > 0 && message === COMPLETED_PAID ? completedLine(letGo) : message;

/** How an invoice stands today, in a few words, and the colour it is shown in. A cash-on-delivery
 *  invoice is never late before the goods have arrived. */
export function invoiceState(
  invoice: {
    status: "open" | "paid" | "cancelled";
    terms: PaymentTerms;
    dueOn: string;
    paid: number;
    total: number;
    /** Money given back on it: no longer paid (what is left counts it, as the invoice's balance). */
    refunded?: number;
    delivered: boolean;
    /** Paid first, the money not checked by Finance yet. */
    awaiting?: boolean;
    /** A guarantee letter's: its agency's short name ("PCSO"; "" unnamed). Its money comes when
     *  the agency pays, never late on a fixed day (Aryan, 29 Nov). */
    byLetter?: string | null;
    /** Cash the rider collected at the door that Finance hasn't recorded yet. */
    riderCash?: number;
    /** A guarantee letter's shortfall the company let go (centavos): settled, not paid in full. */
    letGo?: number;
  },
  today: string,
): InvoiceState {
  if (invoice.status === "cancelled") return { word: "Cancelled", tone: "plain", overdueDays: 0 };
  // A letter whose rest was let go is settled, not paid in full (Aryan's rule, 29 Nov: "Paid" only
  // when paid in full).
  if (invoice.status === "paid" && (invoice.letGo ?? 0) > 0)
    return { word: settledWords(invoice.letGo ?? 0), tone: "good", overdueDays: 0 };
  if (invoice.status === "paid") return { word: "Paid", tone: "good", overdueDays: 0 };
  // Something paid and some still left: the part payment named with what is left, then where the
  // rest stands ("Part paid · ₱3,226 left · Due in 30 days").
  const left = invoice.total - invoice.paid + (invoice.refunded ?? 0);
  const partly = invoice.paid > 0 && left > 0 ? `${partPaidWords(left)} · ` : "";
  // Paid first and waiting for Finance's check: nobody is late, the money is checked there (it
  // read "Overdue by 1 day" the morning after Management approved it).
  if (invoice.awaiting) return { word: `${partly}Payment to check`, tone: "warn", overdueDays: 0 };
  if (invoice.terms === "cod" && !invoice.delivered)
    return { word: `${partly}Collect on delivery`, tone: "info", overdueDays: 0 };
  // The customer paid the rider at the door: no one's late debt while Finance records it (29 Nov,
  // Aryan's answers: it read "Overdue by 1 day" until the cash was in the bank).
  if ((invoice.riderCash ?? 0) > 0)
    return { word: `${partly}Cash with the rider: Finance records it`, tone: "info", overdueDays: 0 };
  // One way of paying among the others, named as they are: never "Overdue" or "Due in 60 days".
  if (invoice.byLetter !== undefined && invoice.byLetter !== null)
    return { word: `${partly}${letterWay(invoice.byLetter)}`, tone: "info", overdueDays: 0 };
  const late = daysBetween(invoice.dueOn, today);
  if (late > 0)
    return {
      word: `${partly}Overdue by ${late} ${late === 1 ? "day" : "days"}`,
      tone: "bad",
      overdueDays: late,
    };
  if (late === 0) return { word: `${partly}Due today`, tone: "warn", overdueDays: 0 };
  return {
    word: `${partly}Due in ${-late} ${late === -1 ? "day" : "days"}`,
    tone: "plain",
    overdueDays: 0,
  };
}

/**
 * How an invoice is paid, as Due payments lists and filters it (Aryan, 29 Nov: one Due list with
 * every way in it, each a filter; payment terms aren't fixed 30 or 45 days, "anything can happen"):
 * cash on delivery, credit of any days or by a date, a guarantee letter of its agency (one way like
 * the others), in advance, or an invoice from before the switch (Zoho's, `terms` "zoho"). `agency`
 * is a letter order's agency ("PCSO"; "" unnamed), null on every other.
 */
export function wayOfPaying(
  terms: string,
  days: number | null,
  agency: string | null,
  byDate = false,
): { way: PayWay; wayWords: string } {
  if (agency !== null) return { way: "gl", wayWords: letterWay(agency) };
  if (terms === "zoho") return { way: "before", wayWords: "From before" };
  if (terms === "cod") return { way: "cod", wayWords: "Cash on delivery" };
  if (terms === "advance") return { way: "advance", wayWords: "In advance" };
  if (byDate) return { way: "credit", wayWords: "Credit · by a date" };
  return { way: "credit", wayWords: days ? `Credit · ${days} ${days === 1 ? "day" : "days"}` : "Credit" };
}

/** The age brackets of what customers owe, by days past the due date. */
export const AGE_BUCKETS = [
  { key: "current", label: "Not due yet" },
  { key: "d30", label: "1–30 days" },
  { key: "d60", label: "31–60 days" },
  { key: "d90", label: "61–90 days" },
  { key: "older", label: "Over 90 days" },
] as const;
