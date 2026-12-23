// Create order, the order form's small pieces: field styles, the part frame, labels, tiles, the draft and the line types.
import type { OrderTypeKey } from "@2mg/api/divisions";
import type { CustomerKind, InvoiceFrom, PaperKind } from "@2mg/api/types";
import { Accessibility, Building2, Pill, ReceiptText, ScrollText, UserRound } from "lucide-react";

/** The price a kind of customer usually gets. */

/** The doctor's two ways an RX Business order comes by, as Javed's Home and Headquarters name them
 *  (28 Nov, PLAN 31): the doctor buys (dispense) or sends a patient (referral). */
export const DOCTOR_WAYS: [source: string, words: string][] = [
  ["Doctor order", "Doctor dispense: the doctor buys"],
  ["Patient order referred by doctor", "Doctor referral: a patient the doctor sent"],
];

export const USUAL: Record<CustomerKind, string> = {
  hospital: "hospital",
  doctor: "doctor",
  patient: "patient",
  drugstore: "drugstore",
  distributor: "distributor",
  // No Bidding list price (12 Dec): a government buyer starts from the Hospital price; an
  // order for an award takes the tender's bid prices ("Take the bid's medicines and prices").
  government: "hospital",
};

/** The lead page's boxes and fields (frontend/components/case-start-dialog.tsx), so the order
 *  form reads like the case. */
export const BOX = "rounded-2xl border border-slate-200/90 bg-white p-4";
/** The medicine lines' columns, as ovio's quotation lines (12 Dec): medicine, price, qty, total, actions. */
export const LINE_GRID = "sm:grid-cols-[minmax(0,2.6fr)_minmax(0,1.5fr)_8.5rem_6.5rem_5.5rem]";
export const FIELD =
  "h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-[14px] text-slate-900 transition-colors placeholder:text-slate-400 hover:border-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/15 focus:outline-none";
/** A dropdown: the field, with our arrow 12px in from the right (styles.css select-arrow). */
export const SELECT = `${FIELD} select-arrow pr-10!`;
export const FIELD_LABEL = "text-xs font-semibold text-slate-600";
/** A value the form fills by itself (the day, the MedRep): shown in a field, not typed. */
export const FIXED =
  "flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-[14px] text-ink";

/** A part of the form as the hub draws it (Aryan, 17 Nov: simple like the hub): a white card
 *  a plain block inside the one form card. */
export function Part({
  number,
  title,
  children,
}: {
  number: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    // One whole form, not sectioned (12 Dec, the developer): no card and no heading per part;
    // the title stays for screen readers only.
    <section id={`part-${number}`} aria-label={title} className="flex scroll-mt-20 flex-col gap-3">
      {children}
    </section>
  );
}

/** One of the form's five parts with its heading (15 Dec, the developer: Customer Details, Delivery
 *  Address, Attachments, Order Details, Terms and Conditions), a line between each; no numbers. */
export function FormSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3 border-t border-slate-200 pt-5 first:border-t-0 first:pt-0">
      <h2 className="text-[15px] font-semibold tracking-tight text-slate-900">{title}</h2>
      {children}
    </section>
  );
}

/** A field's name: plain words, no capitals (Aryan, 1 Dec), a star when it is needed. */
export function Label({ text, needed }: { text: string; needed?: boolean }) {
  return (
    <span data-need={text} className="text-[13px] font-medium text-slate-700">
      {text}
      {needed && <span className="text-bad"> *</span>}
    </span>
  );
}
export const HELP = "text-[11px] text-ink-2";

/** A field's name as the "what is left" marks compare it: no capitals, no "(…)", no "₱", no "the". */
/** The sources that are an agency paying by a guarantee letter, and the letter's agency for each. */
export const GL_SOURCES = ["PCSO", "DSWD", "Office of the President", "IAPF"];
export const AGENCY_OF_SOURCE: Record<string, string> = { PCSO: "pcso", DSWD: "dswd", "Office of the President": "op" };

export function plainName(name: string) {
  return name
    .toLowerCase()
    .replace(/\(.*?\)/g, "")
    .replace(/,?\s*₱/g, "")
    .replace(/^(the|customer's)\s+/, "")
    .replace(/[?*:]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
/** What is left whose field goes by another name on the form. */
// The line under a field left empty: what to do, in a few words.
export function needSay(name: string, paper: boolean) {
  if (name.startsWith("proof of payment")) return "Add the proof, or pick why there is none yet.";
  if (paper) return "Add a photo of it before placing the order.";
  if (name === "customer") return "Pick a customer, or add a new one.";
  if (name.startsWith("at least one medicine")) return "Add at least one medicine.";
  return "Fill this in to place the order.";
}
export const NEED_ALIAS: Record<string, string> = {
  "A patient's order type (Patient, Senior / PWD or Guarantee letter)": "Order type",
};

/** Each order type's look: an icon and a colour that mean the same everywhere on the form. */
/** The order types a customer's kind can have (12 Dec): a patient's own, or a business's PO or none.
 *  A guarantee letter is a tick on a patient's order, not a choice of its own. */
export function typesFor(kind: string): OrderTypeKey[] {
  return kind === "patient" ? ["patient", "senior_pwd"] : ["po", "no_po"];
}
/** The order type a customer's kind gives by itself (15 Dec, the developer: "removal of the order
 *  type"): what we receive from them. A hospital or a government buyer sends its PO; a distributor,
 *  a drugstore or a doctor orders without one; a patient is a patient (Senior / PWD is a tick). */
export function typeOf(kind: string): OrderTypeKey {
  return kind === "patient" ? "patient" : kind === "hospital" || kind === "government" ? "po" : "no_po";
}
/** A doctor may send a PO, or may not (22 Dec, the developer: "sometimes they ask for it, sometimes
 *  not"): No PO by itself, with a tick for when they did. */
export function poOptional(kind: string | undefined): boolean {
  return kind === "doctor";
}

export const TYPE_LOOK: Record<OrderTypeKey, { icon: typeof Pill; tone: string }> = {
  po: { icon: ReceiptText, tone: "bg-emerald-50 text-emerald-700" },
  no_po: { icon: Building2, tone: "bg-slate-100 text-slate-600" },
  patient: { icon: UserRound, tone: "bg-sky-50 text-sky-700" },
  senior_pwd: { icon: Accessibility, tone: "bg-violet-50 text-violet-700" },
  gl: { icon: ScrollText, tone: "bg-amber-50 text-amber-700" },
};

/** One choice of a few (the order type, the programme): its icon, its name, what it means, and a
 *  round mark that fills when picked. A radio, read out as one. */
export function ChoiceTile({
  on,
  disabled,
  icon: Icon,
  tone,
  title,
  hint,
  stacked,
  onPick,
}: {
  on: boolean;
  /** On a wide screen: the icon above the name, the mark in the corner (a row of five). */
  stacked?: boolean;
  disabled?: boolean;
  icon: typeof Pill;
  tone: string;
  title: string;
  hint?: string;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      disabled={disabled}
      onClick={onPick}
      className={`relative flex items-start gap-3 rounded-xl border p-3 text-left transition-[border-color,background-color,box-shadow] duration-150 ${stacked ? "lg:flex-col lg:gap-2.5 lg:pr-3" : ""} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:cursor-not-allowed disabled:opacity-60 ${
        on ? "border-brand bg-brand-tint/60 shadow-[0_1px_2px_rgb(29_159_218/0.18)] ring-1 ring-brand" : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
      }`}
    >
      <span className="min-w-0 flex-1 pt-px">
        <span className="block text-[13.5px] leading-tight font-semibold text-slate-900">{title}</span>
        {hint && <span className="mt-1 block text-[11.5px] leading-snug text-slate-500">{hint}</span>}
      </span>
      <span
        aria-hidden="true"
        className={`mt-0.5 grid size-[18px] shrink-0 place-items-center rounded-full border transition-colors ${stacked ? "lg:absolute lg:top-3 lg:right-3 lg:mt-0" : ""} ${on ? "border-brand bg-brand text-white" : "border-slate-300 bg-white"}`}
      >
        {on && <span className="size-2 rounded-full bg-current" />}
      </span>
    </button>
  );
}

/** A group's name inside a part (Delivery, Payment and timing…): an icon, the words, a hairline. */
export function SubHead({ icon: Icon, children }: { icon: typeof Pill; children: React.ReactNode }) {
  return (
    <div className="col-span-full flex items-center gap-2 pt-2 first:pt-0">
      <span className="text-[12.5px] font-semibold text-slate-700">{children}</span>
      <span aria-hidden="true" className="h-px flex-1 bg-slate-100" />
    </div>
  );
}
/** A customer's own number (CUS-00012) when the row carries one. */
export const codeOf = (row: object): string | null =>
  "code" in row && typeof row.code === "string" && row.code ? row.code : null;

/** A kind of customer in the plural, for "HOS orders are usually for hospitals and doctors". */
export const BUYER_WORDS: Record<string, string> = {
  hospital: "hospitals",
  doctor: "doctors",
  patient: "patients",
  drugstore: "drugstores",
  distributor: "distributors",
  government: "government buyers",
};
/** Dispatch's word about a medicine, as its stock news says it. */
export const NEWS_WORDS: Record<string, string> = {
  out: "Dispatch: out of stock",
  low: "Dispatch: low stock",
  back: "Dispatch: back in stock",
  note: "Dispatch",
};

export type Line = {
  key: number;
  medicineId: number;
  priceKind: string;
  qty: number;
  lower: boolean;
  given: string;
  reason: string;
  /** The same medicine again at no charge (a Buy 1 Take 1, a sample). */
  free?: boolean;
  /** A changed order's SC/PWD price as it stands (a case's quote): sent back as it is, kept. */
  kept?: number;
  /** Added before the customer was picked (the medicines come first, 12 Dec): its price is
   *  the customer's own kind once they are picked. */
  beforeBuyer?: boolean;
  /** A price picked by hand from the list: it stays when the customer changes. */
  pricePicked?: boolean;
  /** Sold in one of Finance's bundles (12 Dec): its share of the set's price. */
  bundleId?: number;
};

export type Relief = { kind: "senior" | "pwd"; idNo: string; name: string };


/** A price without its VAT (a 12% medicine), and a senior's or PWD's: no VAT, then 20% off. The
 *  form's estimate; the API works out the price it keeps (the same rule). */
export const exVat = (price: number, vat: string) => (vat === "vat12" ? Math.round(price / 1.12) : price);
export const reliefOf = (price: number, vat: string) =>
  Math.round((vat === "vat12" ? price / 1.12 : price) * 0.8);

/** What the form keeps on this device as it is filled (12 Dec: by itself). Photos are not kept. */
export type Draft = {
  savedAt: string;
  customerId: number | null;
  lines: Line[];
  address: string;
  receiver: string;
  receiverPhone: string;
  expectedOn: string;
  customerPo: string;
  note: string;
  invoiceFrom: InvoiceFrom;
  doctor: { id: number; name: string } | null;
  division?: string;
  subDivision?: string;
  headquarter?: string | null;
  paymentTerm?: string;
  source?: string;
  orderType?: OrderTypeKey | null;
  glSenior?: boolean;
  // A guarantee letter's details (12 Dec).
  program?: string;
  glAgency?: string;
  glNumber?: string;
  glDate?: string;
  glAmount?: string;
  cashAdded?: string;
  fulfilment?: "" | "pickup" | "deliver";
  relief?: Relief | null;
};
export const draftKey = (personId: number) => `crm:draft:order:${personId}`;
export const readDraft = (personId: number): Draft | null => {
  try {
    const text = localStorage.getItem(draftKey(personId));
    return text ? (JSON.parse(text) as Draft) : null;
  } catch {
    return null;
  }
};

export const PAPERS: { kind: PaperKind; label: string; patient?: boolean; business?: boolean }[] = [
  { kind: "prescription", label: "Prescription", patient: true },
  { kind: "valid_id", label: "Patient's ID", patient: true },
  { kind: "senior_id", label: "Senior citizen / PWD ID", patient: true },
  { kind: "gl", label: "Guarantee letter", patient: true },
  { kind: "po", label: "Customer's PO", business: true },
  // A business's three papers, picked one by one (27 Nov): each goes on their file too.
  { kind: "bir_2303", label: "BIR 2303", business: true },
  { kind: "lto_permit", label: "LTO permit", business: true },
  { kind: "business_permit", label: "Business permit", business: true },
  { kind: "payment_proof", label: "Proof of payment" },
];

/** The order papers are shown in: a patient's prescription and ID first; a hospital's PO first. */
export const paperRank = (kind: PaperKind, patient: boolean) =>
  (patient
    ? ["prescription", "valid_id", "senior_id", "gl", "po", "payment_proof"]
    : ["po", "bir_2303", "lto_permit", "business_permit", "prescription", "payment_proof"]
  ).indexOf(kind);

/** Today's date in Manila, as the API counts days. */
export const manilaToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
/** The next refill's quick days, as the Online desk's case offers them (customers/refill.tsx). */
export const REFILL_DAYS = [15, 30, 60, 90] as const;
export const plusDays = (day: string, days: number) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
export const centavos = (text: string) => Math.round(Number(text.replace(/[,₱\s]/g, "")) * 100);
export const monthYear = (day: string) =>
  new Intl.DateTimeFormat("en-PH", {
    month: "short",
    year: "numeric",
    timeZone: "Asia/Manila",
  }).format(new Date(`${day}T00:00:00+08:00`));
