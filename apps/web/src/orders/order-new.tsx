// A new order, as designed on the canvas (artboard "NewOrder") in the old CRM's look: who it is
// for, the medicines (search to add one; its stock by warehouse and what is coming; tap the
// price being given; a lower price says how much and why), payment and address, a note, the
// total, and what Management will see. A MedRep's order is always his own; Dispatch decides how
// it goes out.

import {
  DIVISION_BUYERS,
  DIVISIONS,
  divisionOf,
  divisionRule,
  isPatientType,
  NO_SUB_DIVISION,
  ORDER_SOURCES,
  ORDER_TYPE_HINT,
  ORDER_TYPE_LABEL,
  type OrderTypeKey,
  PAP_DIVISIONS,
  PAP_PROGRAMS,
  PAYMENT_TERMS,
  REFERRAL_SOURCE,
  RX_DIVISIONS,
  SUB_DIVISIONS,
  subDivisionOfArea,
  termsOfLabel,
} from "@2mg/api/divisions";
import { DEFAULT_SCHEDULE, type WorkSchedule } from "@2mg/api/work-time";
import { hqName } from "../team/hq-name";
import type {
  BuyerType,
  Catalogue,
  DoctorHq,
  CatalogueBundle,
  CatalogueRow,
  CustomerDetail,
  CustomerKind,
  CustomerList,
  InventoryList,
  InvoiceFrom,
  NoProofReason,
  OrderDetail,
  OrderForList,
  OrderInput,
  OrderUsual,
  PaperKind,
  OrderAssignment,
  QuotationDetail,
} from "@2mg/api/types";
import { bundleShares, forDivision, promoPrice } from "@2mg/api/promo";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Accessibility,
  Building2,
  Camera,
  Check,
  ClipboardCheck,
  Banknote,
  FileCheck2,
  FileText,
  Gift,
  Truck,
  CalendarClock,
  Stethoscope,
  Info,
  MapPin,
  Megaphone,
  Minus,
  Paperclip,
  Pencil,
  Pill,
  Plus,
  ReceiptText,
  ScrollText,
  Search,
  TriangleAlert,
  UserRound,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { type FormEvent, Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { hasPap } from "../menus";
import { Notice } from "../notice";
import { AssignmentPicker, assignmentKey } from "./assignment-picker";
import { AGENCIES } from "../online/parts";
import { VAT_WORDS } from "../inventory/vat";
import { MedicineFinder, packWord } from "./medicine-finder";
import { nextDeliveryDay, packStep, papersAskedIn } from "./form-helps";
import { useMe } from "../auth";
import { shownChannel } from "../seat-words";
import { shortPeso } from "../ceo";
import { CustomerDialog } from "../customers/dialog";
import { NO_PROOF_REASONS } from "../finance/no-proof";
import { MedicineRequestDialog } from "../inventory/requests";
import { initials } from "../look";
import { OrderChecksBox } from "./parts";
import { PAPER_ACCEPT, smaller, uploadPaper } from "../photo";
import { termSteps } from "./term-preview";
import { CARD, count, Dialog, dayLabel, inPacks, PageState, peso, timeLabel, useAction } from "../ui";
import { medicineLabel } from "../inventory/names";
import { EmptyState, NoInvoicesArt } from "../no-results";
import { LESS } from "./money";
import { lineAmount, priceText, typedPrice } from "@2mg/api/price";
import { readRules } from "@2mg/api/app-settings";
import { choicesOf, useAppConfig } from "../settings/app-config";
import { PhoneInput } from "../phone-input";

/** The price a kind of customer usually gets. */

/** The doctor's two ways an RX Business order comes by, as Javed's Home and Headquarters name them
 *  (28 Nov, PLAN 31): the doctor buys (dispense) or sends a patient (referral). */
const DOCTOR_WAYS: [source: string, words: string][] = [
  ["Doctor order", "Doctor dispense: the doctor buys"],
  ["Patient order referred by doctor", "Doctor referral: a patient the doctor sent"],
];

const USUAL: Record<CustomerKind, string> = {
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
const BOX = "rounded-2xl border border-slate-200/90 bg-white p-4";
/** The medicine lines' columns, as ovio's quotation lines (12 Dec): medicine, price, qty, total, actions. */
const LINE_GRID = "sm:grid-cols-[minmax(0,2.6fr)_minmax(0,1.5fr)_8.5rem_6.5rem_5.5rem]";
const FIELD =
  "h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-[14px] text-slate-900 transition-colors placeholder:text-slate-400 hover:border-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/15 focus:outline-none";
/** A dropdown: the field, with our arrow 12px in from the right (styles.css select-arrow). */
const SELECT = `${FIELD} select-arrow pr-10!`;
const FIELD_LABEL = "text-xs font-semibold text-slate-600";
/** A value the form fills by itself (the day, the MedRep): shown in a field, not typed. */
const FIXED =
  "flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-[14px] text-ink";

/** A part of the form as the hub draws it (Aryan, 17 Nov: simple like the hub): a white card
 *  a plain block inside the one form card. */
function Part({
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

/** A field's name: plain words, no capitals (Aryan, 1 Dec), a star when it is needed. */
function Label({ text, needed }: { text: string; needed?: boolean }) {
  return (
    <span data-need={text} className="text-[13px] font-medium text-slate-700">
      {text}
      {needed && <span className="text-bad"> *</span>}
    </span>
  );
}
const HELP = "text-[11px] text-ink-2";

/** A field's name as the "what is left" marks compare it: no capitals, no "(…)", no "₱", no "the". */
/** The sources that are an agency paying by a guarantee letter, and the letter's agency for each. */
const GL_SOURCES = ["PCSO", "DSWD", "Office of the President", "IAPF"];
const AGENCY_OF_SOURCE: Record<string, string> = { PCSO: "pcso", DSWD: "dswd", "Office of the President": "op" };

function plainName(name: string) {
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
function needSay(name: string, paper: boolean) {
  if (name.startsWith("proof of payment")) return "Add the proof, or pick why there is none yet.";
  if (paper) return "Add a photo of it before placing the order.";
  if (name === "customer") return "Pick a customer, or add a new one.";
  if (name.startsWith("at least one medicine")) return "Add at least one medicine.";
  return "Fill this in to place the order.";
}
const NEED_ALIAS: Record<string, string> = {
  "A patient's order type (Patient, Senior / PWD or Guarantee letter)": "Order type",
};

/** Each order type's look: an icon and a colour that mean the same everywhere on the form. */
/** The order types a customer's kind can have (12 Dec): a patient's own, or a business's PO or none.
 *  A guarantee letter is a tick on a patient's order, not a choice of its own. */
function typesFor(kind: string): OrderTypeKey[] {
  return kind === "patient" ? ["patient", "senior_pwd"] : ["po", "no_po"];
}

const TYPE_LOOK: Record<OrderTypeKey, { icon: typeof Pill; tone: string }> = {
  po: { icon: ReceiptText, tone: "bg-emerald-50 text-emerald-700" },
  no_po: { icon: Building2, tone: "bg-slate-100 text-slate-600" },
  patient: { icon: UserRound, tone: "bg-sky-50 text-sky-700" },
  senior_pwd: { icon: Accessibility, tone: "bg-violet-50 text-violet-700" },
  gl: { icon: ScrollText, tone: "bg-amber-50 text-amber-700" },
};

/** One choice of a few (the order type, the programme): its icon, its name, what it means, and a
 *  round mark that fills when picked. A radio, read out as one. */
function ChoiceTile({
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
function SubHead({ icon: Icon, children }: { icon: typeof Pill; children: React.ReactNode }) {
  return (
    <div className="col-span-full flex items-center gap-2 pt-2 first:pt-0">
      <span className="text-[12.5px] font-semibold text-slate-700">{children}</span>
      <span aria-hidden="true" className="h-px flex-1 bg-slate-100" />
    </div>
  );
}
/** A customer's own number (CUS-00012) when the row carries one. */
const codeOf = (row: object): string | null =>
  "code" in row && typeof row.code === "string" && row.code ? row.code : null;

/** A kind of customer in the plural, for "HOS orders are usually for hospitals and doctors". */
const BUYER_WORDS: Record<string, string> = {
  hospital: "hospitals",
  doctor: "doctors",
  patient: "patients",
  drugstore: "drugstores",
  distributor: "distributors",
  government: "government buyers",
};
/** Dispatch's word about a medicine, as its stock news says it. */
const NEWS_WORDS: Record<string, string> = {
  out: "Dispatch: out of stock",
  low: "Dispatch: low stock",
  back: "Dispatch: back in stock",
  note: "Dispatch",
};

type Line = {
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

type Relief = { kind: "senior" | "pwd"; idNo: string; name: string };


/** A price without its VAT (a 12% medicine), and a senior's or PWD's: no VAT, then 20% off. The
 *  form's estimate; the API works out the price it keeps (the same rule). */
const exVat = (price: number, vat: string) => (vat === "vat12" ? Math.round(price / 1.12) : price);
const reliefOf = (price: number, vat: string) =>
  Math.round((vat === "vat12" ? price / 1.12 : price) * 0.8);

/** What the form keeps on this device as it is filled (12 Dec: by itself). Photos are not kept. */
type Draft = {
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
const draftKey = (personId: number) => `crm:draft:order:${personId}`;
const readDraft = (personId: number): Draft | null => {
  try {
    const text = localStorage.getItem(draftKey(personId));
    return text ? (JSON.parse(text) as Draft) : null;
  } catch {
    return null;
  }
};

const PAPERS: { kind: PaperKind; label: string; patient?: boolean; business?: boolean }[] = [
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
const paperRank = (kind: PaperKind, patient: boolean) =>
  (patient
    ? ["prescription", "valid_id", "senior_id", "gl", "po", "payment_proof"]
    : ["po", "bir_2303", "lto_permit", "business_permit", "prescription", "payment_proof"]
  ).indexOf(kind);

/** Today's date in Manila, as the API counts days. */
const manilaToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
/** The next refill's quick days, as the Online desk's case offers them (customers/refill.tsx). */
const REFILL_DAYS = [15, 30, 60, 90] as const;
const plusDays = (day: string, days: number) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
const centavos = (text: string) => Math.round(Number(text.replace(/[,₱\s]/g, "")) * 100);
const monthYear = (day: string) =>
  new Intl.DateTimeFormat("en-PH", {
    month: "short",
    year: "numeric",
    timeZone: "Asia/Manila",
  }).format(new Date(`${day}T00:00:00+08:00`));

export function OrderNew({
  fix = false,
  change: management = false,
}: {
  fix?: boolean;
  /** Management changing a placed order before approving it. */
  change?: boolean;
}) {
  const me = useMe().data;
  const navigate = useNavigate();
  const queries = useQueryClient();
  const action = useAction();
  const [params] = useSearchParams();
  // Fixing an order Management sent back: the same form, filled from the order.
  const routeId = useParams().id;
  // Management changing a placed order before approving it: the same form again.
  const fixId = fix || management ? Number(routeId) || null : null;
  const fixing = useQuery({
    queryKey: ["orders", "one", fixId],
    queryFn: () => api<OrderDetail>(`/api/orders/${fixId}`),
    enabled: Boolean(fixId),
  });
  // Made from an accepted quotation (docs/PLAN.md 38): the form opens filled from it, the customer,
  // medicines, pieces, rates and terms, and the order keeps the quotation's number.
  const quotationId = fixId ? null : Number(params.get("quotation")) || null;
  const quoted = useQuery({
    queryKey: ["quotations", "one", quotationId],
    queryFn: () => api<QuotationDetail>(`/api/quotations/${quotationId}`),
    enabled: Boolean(quotationId),
  });
  const sentBack = fix ? fixing.data?.order : undefined;
  const changing = management ? fixing.data?.order : undefined;
  const [answer, setAnswer] = useState("");
  const catalogue = useQuery({
    queryKey: ["inventory", "medicines"],
    queryFn: () => api<Catalogue>("/api/inventory/medicines"),
  });
  const stock = useQuery({
    queryKey: ["inventory", "list"],
    queryFn: () => api<InventoryList>("/api/inventory"),
  });

  const [customerId, setCustomerId] = useState<number | null>(
    Number(params.get("customer")) || null,
  );
  // Add order on a field visit (docs/PLAN.md 22): the order joins the call, then back to it.
  const visitId = fixId ? null : Number(params.get("visit")) || null;
  const [findCustomer, setFindCustomer] = useState("");
  // A team lead (or Management) places the order in one of their MedReps' names: the MedRep of
  // the customer's area unless they pick another; nobody picked = their own (an empty seat's).
  // Opened from a person's page (?for=, 28 Nov, the walk: New order on TAFT · Marwin Dy opened the
  // head's own form, his Division and no HQ): that person, when this account may order for them.
  const forPerson = fixId ? null : Number(params.get("for")) || null;
  const [medrepId, setMedrepId] = useState<number | null>(null);
  const [medrepTouched, setMedrepTouched] = useState(false);
  const forWhom = useQuery({
    queryKey: ["orders", "for", customerId],
    queryFn: () => api<OrderForList>(`/api/orders/for${customerId ? `?customerId=${customerId}` : ""}`),
    // A new order asks whose it is first, before the customer (28 Nov, Aryan's "Yes, start": the
    // lead set the customer, then scrolled down for the person, then back up to see the Division
    // and HQ follow): read at once for a lead or head. A MedRep's too, for a colleague they cover (9 Dec,
    // the old hub's rule); the Online desk's never.
    enabled:
      (Boolean(customerId) || Boolean(forPerson) || !fixId) && Boolean(me) && me?.role !== "online" && !fix,
    // The person picked stays while the customer's own MedRep is read (the list is the same), so
    // the Division and HQ don't jump back to the lead's own for a moment.
    placeholderData: (previous) => previous,
  });
  useEffect(() => {
    if (medrepTouched) return;
    if (forPerson && forWhom.data?.medreps.some((rep) => rep.id === forPerson)) setMedrepId(forPerson);
    else if (!forPerson || forWhom.data) setMedrepId(forWhom.data?.suggested ?? null);
  }, [forWhom.data, medrepTouched, forPerson]);
  const [askedCustomer, setAskedCustomer] = useState("");
  const [adding, setAdding] = useState(false);
  // The customer list opens on the Division's usual buyers; every customer is one click away.
  const [everyKind, setEveryKind] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setAskedCustomer(findCustomer.trim()), 250);
    return () => clearTimeout(timer);
  }, [findCustomer]);
  const customers = useQuery({
    queryKey: ["customers", "pick", askedCustomer],
    queryFn: () => api<CustomerList>(`/api/customers?q=${encodeURIComponent(askedCustomer)}`),
    enabled: !customerId,
  });
  const customer = useQuery({
    queryKey: ["customers", "one", customerId],
    queryFn: () => api<CustomerDetail>(`/api/customers/${customerId}`),
    enabled: Boolean(customerId),
  });
  const picked = customer.data?.customer;
  // What the customer's file still lacks for an order (12 Dec, the developer: the customer is added
  // with what is known; its order asks for the rest and puts it on the same file, never twice).
  const [fill, setFill] = useState<Record<FillKey, string>>(EMPTY_FILL);
  const [fillPapers, setFillPapers] = useState<Partial<Record<FillPaper, File>>>({});
  useEffect(() => {
    setFill(EMPTY_FILL);
    setFillPapers({});
  }, [customerId]);
  const lacks = (customer.data?.missing ?? [])
    .map((label) => FILLS.find((one) => one.label === label))
    .filter((one): one is (typeof FILLS)[number] => Boolean(one));
  const stillLacks = lacks.filter((one) =>
    one.paper ? !fillPapers[one.key as FillPaper] : !fill[one.key as FillKey]?.trim(),
  );
  // What a new order for this customer starts with (29 Nov, the walk's flow ideas): their last order's
  // payment terms, source and doctor, and this seller's own usual terms at the top of the list.
  const usual = useQuery({
    queryKey: ["orders", "usual", customerId ?? 0],
    queryFn: () => api<OrderUsual>(`/api/orders/usual${customerId ? `?customerId=${customerId}` : ""}`),
    enabled: Boolean(me) && !fixId,
    staleTime: 60_000,
  });
  const lastOrder = usual.data?.last ?? null;
  // Their senior citizen's or PWD's ID from their last such order (4 Dec, the team's feedback: an
  // existing client isn't asked for it every time): filled in again, and changed as any field.
  const reliefOnFile = usual.data?.relief ?? null;
  // The company's working days and holidays: "Date needed" starts on the next delivery day.
  const calendar = useQuery({
    queryKey: ["work-calendar"],
    queryFn: () => api<{ schedule: WorkSchedule; holidays: string[] }>("/api/hr/calendar"),
    staleTime: 60 * 60_000,
    enabled: !fixId,
  });
  // The Documents part lists only the papers the order asks for; "Another paper" opens the rest.
  const [morePapers, setMorePapers] = useState(false);
  const standing = customer.data?.standing;

  const [lines, setLines] = useState<Line[]>([]);
  const [findMedicine, setFindMedicine] = useState("");
  const [askingMedicine, setAskingMedicine] = useState(false);
  const [address, setAddress] = useState("");
  const [receiver, setReceiver] = useState("");
  const [receiverPhone, setReceiverPhone] = useState("");
  // What the picked customer filled into the receiver, so the next customer may replace it.
  const receiverFilled = useRef({ name: "", phone: "" });
  const [expectedOn, setExpectedOn] = useState("");
  const [customerPo, setCustomerPo] = useState("");
  // A bidding order: the tender whose award it delivers (one of the customer's awards with no order).
  const [tenderId, setTenderId] = useState<number | null>(null);
  // The hub's "Customer remarks": what Management reads with the order (needed, as in the hub).
  const [note, setNote] = useState("");
  // The Orders app's settings (PLAN 45): the Admin's lists, the fields asked or hidden, the rules.
  const orderSettings = useAppConfig("orders");
  const sourceChoices = choicesOf(orderSettings.data, "source", ORDER_SOURCES);
  const termChoices = choicesOf(orderSettings.data, "payment_term", PAYMENT_TERMS);
  const programChoices = choicesOf(orderSettings.data, "pap_program", PAP_PROGRAMS);
  // Where the order came from: the hub's Source list (needed). Opened from a doctor's page's "New
  // order ▾" (?source=, 29 Nov, the doctor master): the way picked there, his clinic's or a patient's
  // he sent, changed as any other choice.
  const [source, setSource] = useState(() => {
    const asked = !fix && !management ? params.get("source") : null;
    return asked && (ORDER_SOURCES as readonly string[]).includes(asked) ? asked : "";
  });
  // The hub's last step: a Confirm window, and "why are you proceeding?" when a medicine is short.
  const [confirming, setConfirming] = useState(false);
  // The "Hand to PAP" window (a guarantee-letter patient, 22 Nov).
  const [handing, setHanding] = useState(false);
  // A guarantee-letter patient handed to PAP comes with the whole form and the letter's details
  // (12 Dec, the developer): its agency, number, date and amount, the cash they add, pick up or deliver.
  const [glAgency, setGlAgency] = useState("");
  const [glDate, setGlDate] = useState("");
  const [cashAdded, setCashAdded] = useState("");
  const [fulfilment, setFulfilment] = useState<"" | "pickup" | "deliver">("");
  const [stockReason, setStockReason] = useState("");
  const [invoiceFrom, setInvoiceFrom] = useState<InvoiceFrom>("2mg");
  const [doctor, setDoctor] = useState<{ id: number; name: string } | null>(null);
  // A doctor not in the CRM yet is added right here (2 Dec: a referral needs its doctor, and a
  // new doctor could not be named, so the order could not be placed).
  const [addingDoctor, setAddingDoctor] = useState(false);
  // Where the doctor saw the patient, when he sits in more than one HQ (Aryan, 30 Nov: the HQ is the
  // base; the order counts for that HQ's person). Empty: the rule picks (yours when it is one of his,
  // else his own).
  const [doctorAreaId, setDoctorAreaId] = useState<number | null>(null);
  const doctorHqs = useQuery({
    queryKey: ["customers", doctor?.id ?? 0, "hqs"],
    queryFn: () => api<{ hqs: DoctorHq[] }>(`/api/customers/${doctor?.id}/hqs`),
    enabled: Boolean(doctor?.id),
  });
  // Another doctor starts with no pick; an order opened to fix keeps the HQ it named.
  const keptDoctorArea = useRef<{ doctor: number; area: number } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only another doctor resets the pick
  useEffect(() => {
    const kept = keptDoctorArea.current;
    setDoctorAreaId(kept && kept.doctor === doctor?.id ? kept.area : null);
  }, [doctor?.id]);
  const [findDoctor, setFindDoctor] = useState("");
  const [papers, setPapers] = useState<Partial<Record<PaperKind, File>>>({});
  // The order's type, picked first (Aryan, 19 Nov: "the MedRep knows whose order it is; pick it
  // first, as the Online case's GL, PWD and Regular, and the whole order follows it"): its papers,
  // the SC/PWD price and the PO follow it. A patient's type with a hospital or a doctor as the
  // customer is an order for one patient: its prescription and the patient's ID go with it, and
  // Management checks them as on a patient's own order.
  // Opened as a hand-over (a patient's page's "Hand to PAP": ?pap=1, 29 Nov): a guarantee letter.
  const [orderType, setOrderType] = useState<OrderTypeKey | null>(() =>
    !fix && !management && params.get("pap") === "1" ? "gl" : null,
  );
  const patientOrder = Boolean(picked && picked.kind !== "patient" && isPatientType(orderType));
  const [patientName, setPatientName] = useState("");
  // A senior citizen's or PWD's ID shown (RA 9994, RA 10754), on any order: 20% off and no VAT,
  // or a promo without VAT when lower, never both. Their OSCA / PWD ID number goes on the invoice.
  const [relief, setRelief] = useState<Relief | null>(null);
  // A guarantee letter's order may be a senior citizen's or PWD's too (12 Dec, the developer): the
  // letter is a tick, Patient or Senior / PWD stays picked beside it.
  const [glSenior, setGlSenior] = useState(false);
  const seniorOrder = orderType === "senior_pwd" || (orderType === "gl" && glSenior);
  // An advance order without its slip says why (the hub's rule): Finance reads it.
  const [noProof, setNoProof] = useState<NoProofReason | "">("");
  const [noProofNote, setNoProofNote] = useState("");
  const [noProofAsk, setNoProofAsk] = useState(false);
  const [draftNote, setDraftNote] = useState<string | null>(null);
  // The switch at the top: to Management and to Finance before Dispatch. Off unless asked, or
  // unless something is wrong on the order (then Management is locked on).
  // A field MedRep's order goes to Management by default (Management completes and approves it).
  const [askManagement, setAskManagement] = useState<boolean | null>(null);
  const toManagement = askManagement ?? me?.role === "medrep";
  const setToManagement = (on: boolean) => setAskManagement(on);
  // Who chooses whether Management and Finance check their own order (the API reads no one else's).
  const switches = me?.role === "admin";
  // The hub's Division, Sub-division and the Payment Terms agreed with the customer.
  const [division, setDivision] = useState<string | null>(null);
  const [subDivision, setSubDivision] = useState<string | null>(null);
  // The hub's Headquarter (null: the Division's own), a prescription Division's order's reason for
  // having no prescription, and a guarantee letter's programme, which is its Source (19 Nov, evening).
  const [headquarter, setHeadquarter] = useState<string | null>(null);
  const [noRxReason, setNoRxReason] = useState("");
  const [program, setProgram] = useState("");
  // The letter's number and approved amount, when it is already in (else written on the order later).
  const [glNumber, setGlNumber] = useState("");
  const [glAmount, setGlAmount] = useState("");
  const [paymentTerm, setPaymentTerm] = useState("");
  // "Next refill" (Aryan, 29 Nov, decision 17: "keep it manual, no system rhythm"): the day typed by
  // the seller, never suggested, and a note; on placing it is the customer's refill set by hand.
  const [refillOn, setRefillOn] = useState("");
  const [refillNote, setRefillNote] = useState("");
  // How the terms are given: from the list, as a number of days, or as a date to pay by.
  const [termMode, setTermMode] = useState<"list" | "__days" | "__date">("list");
  // A lead ordering in a MedRep's name books it under that MedRep's channel and area.
  const forRep = forWhom.data?.can
    ? forWhom.data.medreps.find((rep) => rep.id === medrepId)
    : undefined;
  // The order's Division starts as its person's own and may be any other (Aryan, 19 Nov, evening:
  // "universal, as the hub's: a hospital MedRep who gets a prescription order picks that Division
  // and the fields follow"); it still counts for its MedRep. Management and the Admin, ordering for
  // nobody in particular, pick one.
  const anyDivision = me ? ["management", "admin", "ceo"].includes(me.role) && !forRep : false;
  // The Divisions are the sales tracker's eight channels (Aryan, 19 Nov); a hub word (an older
  // draft's) is read as its channel.
  const ownDivisions = (
    forRep ? forRep.divisions : (me?.divisions ?? (me?.channel?.division ? [me.channel.division] : []))
  )
    .map(divisionOf)
    .filter((one): one is string => Boolean(one));
  // Their own marked; every channel one press away.
  const ownChips: readonly string[] = anyDivision ? [] : ownDivisions;
  const ownDivision = ownDivisions[0] ?? "";
  // The General part is the account's (26 Nov, the backend developer; it replaces "any other a pick
  // away"): a seller orders in their account's Divisions only; another Division's order is placed
  // from an account of that Division (Add another account, then switch). The API refuses it too.
  const lockedDivisions = !anyDivision && ownDivisions.length > 0;
  // What the account holds on the company's tree (27 Nov: "each account has its assigned Division and
  // Sub-division; one may handle several"): one shows as it is, several in a searchable list.
  const assignments =
    useQuery({
      queryKey: ["orders", "assignments", forRep?.id ?? 0],
      queryFn: () =>
        api<{ assignments: OrderAssignment[] }>(`/api/orders/assignments${forRep ? `?medrep=${forRep.id}` : ""}`),
      enabled: Boolean(me) && lockedDivisions && !fixId,
    }).data?.assignments ?? [];
  const askedDivision = divisionOf(division);
  const pickedAssignment =
    lockedDivisions && !fixId && assignments.length
      ? (assignments.find((one) => one.division === askedDivision && one.subDivision === subDivision) ??
        assignments.find((one) => one.division === askedDivision) ??
        assignments[0])
      : null;
  const pickedDivision =
    pickedAssignment?.division ??
    // An order being fixed keeps the Division it was placed in.
    ((askedDivision && (!lockedDivisions || fixId || ownDivisions.includes(askedDivision)) ? askedDivision : null) ?? ownDivision);
  // The account's own Sub-division (its team, CRR or NBD, or its place), when it has one: fixed like
  // the Division (27 Nov, the backend developer: "he is a CRR already, it should be recorded").
  const accountSub =
    pickedAssignment?.subDivision ||
    (lockedDivisions && !fixId && pickedDivision === ownDivision
      ? subDivisionOfArea(ownDivision, forRep ? forRep.area : me?.area?.name, forRep ? null : me?.title)
      : "");
  const pickedSubDivision =
    accountSub ||
    (subDivision ??
      (pickedDivision
        ? subDivisionOfArea(pickedDivision, forRep ? forRep.area : me?.area?.name, forRep ? null : me?.title)
        : ""));
  // The hub's rule for the Division (and a guarantee letter's order in its five Divisions): a fixed
  // Sub-division shows as it is, B2B's is CRR or NBD; the Headquarter starts as the Division's.
  const pap = orderType === "gl" && PAP_DIVISIONS.includes(pickedDivision);
  // A guarantee letter is picked in the Source (14 Dec, the developer: "one setup"): an agency
  // (PCSO, DSWD…) as a patient's source in a PAP Division makes it a guarantee letter's order.
  const canGl = picked?.kind === "patient" && PAP_DIVISIONS.includes(pickedDivision) && !management;
  const glSources = canGl ? sourceChoices.filter((name) => GL_SOURCES.includes(name)) : [];
  const otherSources = sourceChoices.filter((name) => !glSources.includes(name));
  function pickSource(name: string) {
    setSource(name);
    if (!canGl) return;
    if (GL_SOURCES.includes(name)) {
      if (orderType !== "gl") {
        setGlSenior(orderType === "senior_pwd");
        setOrderType("gl");
        setHeadquarter(null);
      }
      setProgram(programChoices.includes(name) ? name : "Other");
      const agency = AGENCY_OF_SOURCE[name];
      if (agency) setGlAgency(agency);
    } else if (orderType === "gl") {
      setOrderType(glSenior ? "senior_pwd" : "patient");
      setProgram("");
      setHeadquarter(null);
    }
  }
  const rule = divisionRule(pickedDivision, pap);
  // RX Business has no Sub-division, and its Headquarter is the MedRep's own HQ, filled by itself
  // (Aryan, 28 Nov: "the hierarchy is built on the Headquarters"; PLAN 31): TAFT for Marwin.
  const noSub = NO_SUB_DIVISION.includes(pickedDivision);
  const sentSub = noSub
    ? ""
    : (rule?.sub ??
      (rule?.subOptions ? (rule.subOptions.includes(pickedSubDivision) ? pickedSubDivision : "") : pickedSubDivision));
  const ownArea = forRep ? forRep.area : (me?.area?.name ?? null);
  const ownHq = rule?.ownHq && ownArea ? hqName(ownArea, forRep ? forRep.name : (me?.name ?? null)) : null;
  const shownHq = ownHq ?? headquarter ?? rule?.hq ?? "";
  // The doctor's HQ, when the order names a doctor (not on the Online desk's, which keeps its own):
  // the one he sits in, or the one picked where he saw the patient.
  const doctorHqList = doctor && me?.role !== "online" ? (doctorHqs.data?.hqs ?? []) : [];
  const doctorHqPicked =
    doctorHqList.length === 1 ? doctorHqList[0] : doctorHqList.find((one) => one.areaId === doctorAreaId);
  const doctorHqShown = doctorHqPicked
    ? `${doctorHqPicked.hq} · ${doctorHqPicked.holder ?? "vacant"} · the doctor's`
    : doctorHqList.length > 1
      ? "The doctor's: pick where he saw the patient"
      : null;
  // A prescription Division's order (RX Business, MD Telesales) carries the prescription, or says why.
  const rxDivision = RX_DIVISIONS.includes(pickedDivision);
  /** Another Division (or type) picked: its own Sub-division and Headquarter, as the hub does. */
  const divisionPicked = (name: string) => {
    setDivision(name);
    setSubDivision(name === ownDivision ? null : "");
    setHeadquarter(null);
    if (orderType === "gl" && !PAP_DIVISIONS.includes(name)) setOrderType(null);
  };
  // A customer picked: the order type follows their kind (12 Dec). A patient starts as Patient; a
  // business picks With their PO or No PO. An order being fixed or approved keeps its own.
  useEffect(() => {
    if (!picked || fixId || management) return;
    if (picked.kind === "patient" ? !isPatientType(orderType) : isPatientType(orderType)) {
      setOrderType(picked.kind === "patient" ? "patient" : null);
      setRelief(null);
      setProgram("");
    }
  }, [picked?.id, picked?.kind]);
  // The customers shown: the Division's usual buyers, unless every customer is asked for.
  const divisionKinds = DIVISION_BUYERS[pickedDivision] ?? null;
  // A business's order type never lists patients (19 Nov).
  const allCustomerRows = customers.data?.rows ?? [];
  const kindRows =
    divisionKinds && !everyKind
      ? allCustomerRows.filter((row) => divisionKinds.includes(row.kind))
      : allCustomerRows;
  const otherKinds = allCustomerRows.length - kindRows.length;
  // Finance checks every order unless Management switches it off (Aryan, 17 Nov).
  const [toFinance, setToFinance] = useState(true);
  const doctors = useQuery({
    queryKey: ["customers", "doctors", findDoctor.trim()],
    queryFn: () =>
      api<CustomerList>(`/api/customers?kind=doctor&q=${encodeURIComponent(findDoctor.trim())}`),
    enabled: !doctor && findDoctor.trim().length >= 1,
  });
  // Whether this seller may add a doctor, and the kinds the add window knows.
  const doctorBook = useQuery({
    queryKey: ["customers", "doctors", "can-add"],
    queryFn: () => api<CustomerList>(`/api/customers?kind=doctor`),
    enabled: !doctor,
    staleTime: 5 * 60_000,
  });
  const canAddDoctor = Boolean(
    doctorBook.data?.can.add && doctorBook.data.kinds.some((entry) => entry.key === "doctor"),
  );

  // An order placed at a visit to a doctor names that doctor (Aryan, 23 Nov: the order is made
  // right there on the call): if the buyer is then changed to the doctor's patient, the doctor stays.
  const doctorFromVisit = useRef(false);
  useEffect(() => {
    if (!visitId || doctorFromVisit.current || !picked) return;
    doctorFromVisit.current = true;
    if (picked.kind === "doctor") setDoctor((now) => now ?? { id: picked.id, name: picked.name });
  }, [visitId, picked]);

  // A draft saved on this device comes back when the form is opened again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only once, when the person is known
  useEffect(() => {
    // Not on an order started for one person either (28 Nov): a saved draft is someone else's order;
    // nor on one started for a doctor's patient (?doctor=, the doctor master's "A patient he sent").
    if (!me || params.get("customer") || params.get("doctor") || params.get("quotation") || forPerson || fix) return;
    draftReady.current = true;
    const draft = readDraft(me.id);
    if (!draft) return;
    setCustomerId(draft.customerId);
    setLines(draft.lines);
    setReceiver(draft.receiver);
    setReceiverPhone(draft.receiverPhone);
    setExpectedOn(draft.expectedOn);
    setCustomerPo(draft.customerPo);
    setNote(draft.note);
    if (draft.division !== undefined) setDivision(draft.division);
    if (draft.subDivision !== undefined) setSubDivision(draft.subDivision);
    if (draft.headquarter !== undefined) setHeadquarter(draft.headquarter);
    if (draft.paymentTerm !== undefined) {
      setPaymentTerm(draft.paymentTerm);
      if (draft.paymentTerm.startsWith("Pays by ")) setTermMode("__date");
      else if (/^\d+ days$/.test(draft.paymentTerm) && !PAYMENT_TERMS.includes(draft.paymentTerm as (typeof PAYMENT_TERMS)[number]))
        setTermMode("__days");
    }
    if (draft.source !== undefined) setSource(draft.source);
    if (draft.orderType !== undefined) setOrderType(draft.orderType);
    if (draft.glSenior !== undefined) setGlSenior(draft.glSenior);
    if (draft.program !== undefined) setProgram(draft.program);
    if (draft.glAgency !== undefined) setGlAgency(draft.glAgency);
    if (draft.glNumber !== undefined) setGlNumber(draft.glNumber);
    if (draft.glDate !== undefined) setGlDate(draft.glDate);
    if (draft.glAmount !== undefined) setGlAmount(draft.glAmount);
    if (draft.cashAdded !== undefined) setCashAdded(draft.cashAdded);
    if (draft.fulfilment !== undefined) setFulfilment(draft.fulfilment);
    if (draft.relief !== undefined) setRelief(draft.relief);
    setInvoiceFrom(draft.invoiceFrom);
    setDoctor(draft.doctor);
    restoredAddress.current = draft.address;
    setDraftNote(
      `Draft from ${timeLabel(draft.savedAt)} brought back. Photos aren't kept in a draft.`,
    );
  }, [me?.id]);
  const restoredAddress = useRef<string | null>(null);
  // Saved by itself a moment after each change (12 Dec, the developer: a lost connection or a
  // reload loses nothing), once any draft has come back; never on an order being fixed or one
  // started for someone else. Only this browser: nothing is sent to the server.
  const draftReady = useRef(false);
  const filled = useRef(false);
  useEffect(() => {
    const data = fixing.data;
    if (!data || filled.current) return;
    filled.current = true;
    const { order, items } = data;
    setCustomerId(order.customerId);
    setLines(
      items.map((item, index) => ({
        key: index + 1,
        medicineId: item.medicineId,
        priceKind: item.priceKind,
        qty: item.qty,
        // A bundle's line keeps its bundle: its price is the set's share, not typed (12 Dec).
        lower: !item.free && !item.relief && !item.bundleId && item.unitPrice !== item.listPrice,
        given:
          !item.free && !item.relief && !item.bundleId && item.unitPrice !== item.listPrice
            ? priceText(item.unitPrice)
            : "",
        reason: item.relief || item.bundleId ? "" : (item.reason ?? ""),
        free: item.free,
        ...(item.relief ? { kept: item.unitPrice } : {}),
        ...(item.bundleId ? { bundleId: item.bundleId } : {}),
      })),
    );
    setRelief(
      order.relief
        ? { kind: order.relief.kind, idNo: order.relief.idNo ?? "", name: order.relief.name ?? "" }
        : null,
    );
    restoredAddress.current = order.deliveryAddress ?? "";
    setReceiver(order.receiver ?? "");
    setReceiverPhone(order.receiverPhone ?? "");
    setExpectedOn(order.expectedOn && order.expectedOn >= manilaToday() ? order.expectedOn : "");
    setCustomerPo(order.customerPo ?? "");
    setNote(order.note ?? "");
    setInvoiceFrom(order.invoiceFrom);
    keptDoctorArea.current = order.doctorId && order.doctorAreaId ? { doctor: order.doctorId, area: order.doctorAreaId } : null;
    setDoctor(order.doctorId && order.doctor ? { id: order.doctorId, name: order.doctor } : null);
    if (order.division) setDivision(order.division);
    if (order.subDivision) setSubDivision(order.subDivision);
    setPaymentTerm(order.paymentTerm ?? "");
    setTermMode(
      order.paymentTerm?.startsWith("Pays by ")
        ? "__date"
        : order.paymentTerm && /^\d+ days$/.test(order.paymentTerm) && !PAYMENT_TERMS.includes(order.paymentTerm as (typeof PAYMENT_TERMS)[number])
          ? "__days"
          : "list",
    );
    setSource(order.source ?? "");
    setHeadquarter(order.headquarter ?? null);
    setNoRxReason(order.noRxReason ?? "");
    if ((PAP_PROGRAMS as readonly string[]).includes(order.source ?? "")) setProgram(order.source ?? "");
    setStockReason(order.stockReason ?? "");
    // An order placed before types: worked out from what it carries.
    setOrderType(
      order.type ??
        (order.relief
          ? "senior_pwd"
          : order.customerKind === "patient" || order.patientOrder
            ? "patient"
            : order.customerPo
              ? "po"
              : "no_po"),
    );
    setGlSenior(order.type === "gl" && Boolean(order.relief));
    setPatientName(order.patientName ?? "");
    // Cash on delivery's "on payment terms" is what the form fills by itself now: left to it, so the
    // fix form says "Not needed · pays on delivery" as the new form does (29 Nov).
    setNoProof(order.noProofReason === "on_terms" && order.paymentTerms === "cod" ? "" : (order.noProofReason ?? ""));
    setNoProofNote(order.noProofNote === "Pays on delivery" ? "" : (order.noProofNote ?? ""));
  }, [fixing.data]);

  // The quotation's newest version fills the form once, when it and the price list are read. A
  // rate that isn't today's list price stays as quoted, with its reason (the quotation's own, or
  // "As quoted"), so the order's rates are the ones the customer accepted.
  const fromQuotation = useRef(false);
  useEffect(() => {
    const data = quoted.data;
    const current = data?.versions[0];
    if (!data || !current || !catalogue.data || fromQuotation.current) return;
    fromQuotation.current = true;
    const prices = new Map(catalogue.data.rows.map((row) => [row.id, row.prices as Record<string, number | undefined>]));
    setCustomerId(data.quotation.customerId);
    setLines(
      current.lines.map((line, index) => {
        const today = prices.get(line.medicineId)?.[line.priceKind];
        const lower = !line.free && (line.unitPrice !== line.listPrice || (today !== undefined && today !== line.unitPrice));
        return {
          key: index + 1,
          medicineId: line.medicineId,
          priceKind: line.priceKind,
          qty: line.qty,
          lower,
          given: lower ? priceText(line.unitPrice) : "",
          reason: line.free ? (line.reason ?? "Free") : lower ? line.reason || `As quoted on ${data.quotation.code}` : "",
          free: line.free,
        };
      }),
    );
    if (data.quotation.customerPo) setCustomerPo(data.quotation.customerPo);
    if (data.quotation.customerPo || data.files.some((file) => file.kind === "po")) setOrderType("po");
    if (current.paymentTerm) {
      setPaymentTerm(current.paymentTerm);
      setTermMode(
        current.paymentTerm.startsWith("Pays by ")
          ? "__date"
          : /^\d+ days$/.test(current.paymentTerm) && !PAYMENT_TERMS.includes(current.paymentTerm as (typeof PAYMENT_TERMS)[number])
            ? "__days"
            : "list",
      );
    }
    if (current.deliveryAddress) restoredAddress.current = current.deliveryAddress;
    if (current.note) setNote(current.note);
  }, [quoted.data, catalogue.data]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: saved when any of the form's own values change
  useEffect(() => {
    if (fixId || management) return;
    const timer = window.setTimeout(saveDraft, 700);
    return () => window.clearTimeout(timer);
  }, [customerId, lines, address, receiver, receiverPhone, expectedOn, customerPo, note, invoiceFrom, doctor, pickedDivision, pickedSubDivision, headquarter, paymentTerm, source, orderType, glSenior, program, glAgency, glNumber, glDate, glAmount, cashAdded, fulfilment, relief]);
  function saveDraft() {
    if (!me || !draftReady.current) return;
    if (!customerId && !lines.length) return;
    const draft: Draft = {
      savedAt: new Date().toISOString(),
      customerId,
      lines,
      address,
      receiver,
      receiverPhone,
      expectedOn,
      customerPo,
      note,
      invoiceFrom,
      doctor,
      division: pickedDivision,
      subDivision: pickedSubDivision,
      headquarter,
      paymentTerm,
      source,
      orderType,
      glSenior,
      program,
      glAgency,
      glNumber,
      glDate,
      glAmount,
      cashAdded,
      fulfilment,
      relief,
    };
    try {
      localStorage.setItem(draftKey(me.id), JSON.stringify(draft));
      setDraftNote(`Saved on this device at ${timeLabel(draft.savedAt)}. Photos aren't kept in a draft.`);
    } catch {
      setDraftNote("This device couldn't keep the draft.");
    }
  }
  function discardDraft() {
    if (me) localStorage.removeItem(draftKey(me.id));
    setDraftNote(null);
    setCustomerId(null);
    setLines([]);
    setAddress("");
    setReceiver("");
    setReceiverPhone("");
    setExpectedOn("");
    setCustomerPo("");
    setNote("");
    setSource("");
    setInvoiceFrom("2mg");
    setDoctor(null);
    setPapers({});
    // A fresh form fills again from the next customer's last order and the next delivery day.
    autoFilled.current = { customer: null, paymentTerm: "", source: "", doctorId: null };
    setFilledFrom(null);
    dateFilled.current = false;
  }
  // The delivery address starts as the customer's own (or the draft's).
  useEffect(() => {
    if (!picked) return;
    setAddress(
      restoredAddress.current ??
        // Their own delivery address when they keep one (12 Dec), else their address.
        (picked.deliveryAddress ||
        (picked.address &&
        picked.city &&
        picked.address.toLowerCase().endsWith(picked.city.toLowerCase())
          ? picked.address
          : [picked.address, picked.city].filter(Boolean).join(", "))),
    );
    restoredAddress.current = null;
    // Who receives it comes from the customer too (12 Dec, the developer): a business's person to
    // call, else the customer, and their number. What someone typed over it stays; what the last
    // customer filled in gives way to this one's.
    const name = picked.contactName || picked.name || "";
    const phone = picked.contactPhone || picked.phone || "";
    const was = receiverFilled.current;
    setReceiver((now) => (!now || now === was.name ? name : now));
    setReceiverPhone((now) => (!now || now === was.phone ? phone : now));
    receiverFilled.current = { name, phone };
    // No proof of payment is asked by the order's own terms now, not the customer's file (29 Nov,
    // the walk): see `proofReason` below.
  }, [picked]);

  // The doctor who sent the patient, when the page that opened the form knows him (a patient's
  // page's "Hand to PAP": ?doctor=<id>, 29 Nov): read by his record, filled in over the last
  // order's doctor.
  const doctorParam = fix || management ? null : Number(params.get("doctor")) || null;
  const askedDoctor = useQuery({
    queryKey: ["customers", "one", doctorParam],
    queryFn: () => api<CustomerDetail>(`/api/customers/${doctorParam}`),
    enabled: Boolean(doctorParam),
  });
  const doctorFromParam = useRef(false);
  useEffect(() => {
    if (doctorFromParam.current || !askedDoctor.data) return;
    doctorFromParam.current = true;
    const one = askedDoctor.data.customer;
    if (one.kind === "doctor") setDoctor({ id: one.id, name: one.name });
  }, [askedDoctor.data]);

  // The customer's last order fills what the form would ask again (29 Nov, the walk's flow ideas:
  // about six presses an order): its payment terms, its source and the doctor named on it, each
  // only where nothing is chosen yet, and each one changed as any other choice. Picking another
  // customer fills from theirs, over what the first one's filled and nobody changed.
  const autoFilled = useRef<{ customer: number | null; paymentTerm: string; source: string; doctorId: number | null }>({
    customer: null,
    paymentTerm: "",
    source: "",
    doctorId: null,
  });
  const [filledFrom, setFilledFrom] = useState<{ code: string; on: string; what: string[] } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once each customer's last order is read
  useEffect(() => {
    if (fixId || management || !picked || !usual.data || usual.isFetching) return;
    if (autoFilled.current.customer === picked.id) return;
    const before = autoFilled.current;
    const last = usual.data.last;
    const free = <T,>(now: T, auto: T, empty: T) => now === empty || (before.customer !== null && now === auto);
    const what: string[] = [];
    const next = { customer: picked.id, paymentTerm: "", source: "", doctorId: null as number | null };
    if (last?.paymentTerm && free(paymentTerm, before.paymentTerm, "")) {
      setPaymentTerm(last.paymentTerm);
      setTermMode(
        last.paymentTerm.startsWith("Pays by ")
          ? "__date"
          : /^\d+ days$/.test(last.paymentTerm) && !PAYMENT_TERMS.includes(last.paymentTerm as (typeof PAYMENT_TERMS)[number])
            ? "__days"
            : "list",
      );
      next.paymentTerm = last.paymentTerm;
      what.push("payment terms");
    } else if (!last && before.customer !== null && paymentTerm === before.paymentTerm && before.paymentTerm) {
      setPaymentTerm("");
      setTermMode("list");
    }
    // Not on an order from a visit: how a visit's order starts (dispense or not) waits for Aryan.
    if (!visitId && last?.source && sourceChoices.includes(last.source) && free(source, before.source, "")) {
      setSource(last.source);
      next.source = last.source;
      what.push("source");
    }
    // The doctor who sent the patient (a referral), never the doctor buying for himself.
    if (last?.doctor && !doctorParam && picked.kind !== "doctor" && free(doctor?.id ?? null, before.doctorId, null)) {
      setDoctor(last.doctor);
      next.doctorId = last.doctor.id;
      what.push("doctor");
    }
    autoFilled.current = next;
    setFilledFrom(last && what.length ? { code: last.code, on: last.placedOn, what } : null);
  }, [picked?.id, usual.data, usual.isFetching]);

  // On picking a customer (12 Dec, the developer): what they still owe is said before anything
  // else, and someone who ordered before may have their last order filled in whole (its medicines,
  // address, receiver and the rest) or start a new one.
  const [asking, setAsking] = useState<number | null>(null);
  const askedFor = useRef<number | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once each customer's last order is read
  useEffect(() => {
    if (fixId || management || quotationId || !picked || !usual.data || usual.isFetching) return;
    if (askedFor.current === picked.id) return;
    askedFor.current = picked.id;
    const repeatable = Boolean(usual.data.last?.items.length) && lines.length === 0;
    if (picked.owed > 0 || repeatable) setAsking(picked.id);
  }, [picked?.id, usual.data, usual.isFetching]);
  function repeatLast() {
    const last = usual.data?.last;
    if (!last) return;
    setLines(
      last.items.flatMap((item, at) => {
        const row = byId.get(item.medicineId);
        if (!row) return [];
        const kinds = pricesOf(row).map((price) => price.kind);
        return [
          {
            key: at + 1,
            medicineId: row.id,
            priceKind: kinds.includes(item.priceKind) ? item.priceKind : (kinds[0] ?? ""),
            qty: item.qty,
            lower: false,
            given: "",
            reason: "",
            beforeBuyer: false,
          },
        ];
      }),
    );
    if (last.deliveryAddress) setAddress(last.deliveryAddress);
    if (last.receiver) setReceiver(last.receiver);
    if (last.receiverPhone) setReceiverPhone(last.receiverPhone);
    if (last.note) setNote(last.note);
    if (last.type) setOrderType(last.type as OrderTypeKey);
  }

  // A Senior / PWD order for someone whose ID is on an earlier order: it comes filled in (4 Dec, the
  // team's feedback), the law's price on the lines as when Senior or PWD is pressed.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once the type and their ID are known
  useEffect(() => {
    if (fixId || management || !picked || !seniorOrder || relief || !reliefOnFile) return;
    setRelief({ kind: reliefOnFile.kind, idNo: reliefOnFile.idNo, name: reliefOnFile.name || (picked.kind === "patient" ? picked.name : patientName) });
    setLines((all) => all.map((line) => (line.free ? line : { ...line, lower: false, given: "", reason: "" })));
  }, [orderType, picked?.id, reliefOnFile?.idNo]);

  // From a patient's page's "Hand to PAP" (?pap=1): the hand-over window opens by itself, the
  // patient filled in, once they are read (29 Nov; the card's button stays for a second try). Who
  // hands over is as `handsToPap` below says (before the page's early returns, as hooks must be).
  const papAsked = useRef(params.get("pap") === "1");
  useEffect(() => {
    if (!papAsked.current || !picked || orderType !== "gl" || fix || management) return;
    if (!me || !["medrep", "team_lead", "manager", "online"].includes(me.role) || me.channel?.code === "PAP") return;
    // After their last order is read, so the doctor who sent them comes filled in too (and the
    // doctor the page named, when it named one).
    if (!usual.isFetched && !usual.isError) return;
    if (doctorParam && !askedDoctor.isFetched && !askedDoctor.isError) return;
    // The whole form is filled first now (12 Dec): the window opens on "Hand to PAP".
    papAsked.current = false;
  }, [picked, orderType, me, fix, management, usual.isFetched, usual.isError, doctorParam, askedDoctor.isFetched, askedDoctor.isError]);

  // "Date needed" starts on the next delivery day (29 Nov, the walk's flow ideas); changed as before.
  const dateFilled = useRef(false);
  useEffect(() => {
    if (fixId || management || dateFilled.current || expectedOn) return;
    if (!calendar.data && !calendar.isError) return;
    dateFilled.current = true;
    setExpectedOn(
      nextDeliveryDay(manilaToday(), calendar.data?.schedule ?? DEFAULT_SCHEDULE, new Set(calendar.data?.holidays ?? [])),
    );
  }, [calendar.data, calendar.isError, expectedOn, fixId, management]);

  const medicines = catalogue.data?.rows ?? [];
  const byId = useMemo(() => new Map(medicines.map((row) => [row.id, row])), [medicines]);
  const stockOf = (id: number) => stock.data?.medicines.find((row) => row.id === id);
  // A patient buys (their own order, or one for one patient through a hospital or a doctor): the
  // patient's price, or "Other price" with its reason (Aryan, 29 Nov, decision 11: "why say the
  // distributor price separately? We give the patient some other price: it goes in Other price, and
  // only there a reason must be written"). The Distributor, Doctor, Hospital and Drugstore prices
  // aren't offered; the patients' offers and a running promo stay. The API keeps the same rule.
  const patientPrices = isPatientType(orderType) || picked?.kind === "patient" || patientOrder;
  /** Whose prices and offers the lines take: the patient's on a patient's order. */
  const buyerKind: string | null = patientPrices ? "patient" : (picked?.kind ?? null);
  /** The offer running for this buyer on a medicine: one for their kind first, else every
   *  buyer's (the server picks the same). */
  // Only Finance's promos given to this order's Division, or to every Division (12 Dec).
  const offerOf = (row: CatalogueRow) => {
    const here = (row.offers ?? []).filter((one) => forDivision(one.divisions, pickedDivision));
    return here.find((one) => buyerKind && one.buyerKind === buyerKind) ?? here.find((one) => one.buyerKind === null) ?? null;
  };
  /** The buyer's own price of a medicine: what a % or ₱ off promo and a bundle's share start from. */
  const ownPriceOf = (row: CatalogueRow) => {
    const kind = patientPrices ? "patient" : picked ? USUAL[picked.kind] : (divisionKinds?.[0] ?? "patient");
    return (row.prices as Record<string, number | undefined>)[kind] ?? row.prices.patient;
  };
  const pricesOf = (row: CatalogueRow) => {
    const usual = patientPrices ? "patient" : picked ? USUAL[picked.kind] : "";
    const offer = offerOf(row);
    const options = [
      // An offer's own price (the Christmas offers' "customer pays") comes first.
      ...(offer && promoPrice(offer, ownPriceOf(row)) !== null
        ? [{ kind: "offer", label: offer.name, amount: promoPrice(offer, ownPriceOf(row)) as number }]
        : []),
      ...(catalogue.data?.buyerTypes ?? [])
        .filter(
          (type) =>
            row.prices[type.key] !== undefined &&
            (!patientPrices || type.key === "patient") &&
            // Only the Division's own prices (12 Dec: teams don't share pricing), and the customer's own kind.
            (!divisionKinds || divisionKinds.includes(type.key) || type.key === usual),
        )
        .map((type) => ({
          kind: type.key as string,
          label: type.label,
          amount: row.prices[type.key] as number,
        })),
      ...(row.promo
        ? [
            {
              kind: "promo",
              label: `Promo to ${dayLabel(row.promo.endsOn)}`,
              amount: row.promo.amount,
            },
          ]
        : []),
    ];
    // The customer's own kind of price first, then the promo, then the rest.
    return options.sort(
      (a, b) =>
        Number(b.kind === "offer") - Number(a.kind === "offer") ||
        Number(b.kind === usual) - Number(a.kind === usual) ||
        Number(b.kind === "promo") - Number(a.kind === "promo"),
    );
  };
  const listOf = (line: Line) => {
    if (line.priceKind === "bundle") return bundleEach(line);
    const row = byId.get(line.medicineId);
    return row ? (pricesOf(row).find((option) => option.kind === line.priceKind)?.amount ?? 0) : 0;
  };
  // Finance's bundles running for this Division (12 Dec), and a bundle line's share of the set's
  // price, worked out as the server does (orders/promo-price.ts).
  const bundlesHere = (catalogue.data?.bundles ?? []).filter((bundle) => forDivision(bundle.divisions, pickedDivision));
  const bundleEach = (line: Line) => {
    const bundle = catalogue.data?.bundles.find((one) => one.id === line.bundleId);
    if (!bundle) return 0;
    const shares = bundleShares(
      bundle.price,
      bundle.items.map((item) => {
        const row = byId.get(item.medicineId);
        return (row ? (ownPriceOf(row) ?? 0) : 0) * item.qty;
      }),
    );
    const at = bundle.items.findIndex((item) => item.medicineId === line.medicineId);
    const item = bundle.items[at];
    return item ? Math.round(((shares[at] ?? 0) / item.qty) * 10_000) / 10_000 : 0;
  };
  /** Adds a bundle: its medicines, one set, in place of any line of them already on the order. */
  function addBundle(bundle: CatalogueBundle) {
    setLines((all) => {
      const kept = all.filter((line) => !bundle.items.some((item) => item.medicineId === line.medicineId));
      let key = Math.max(0, ...all.map((line) => line.key));
      return [
        ...kept,
        ...bundle.items.map((item) => ({
          key: ++key,
          medicineId: item.medicineId,
          priceKind: "bundle",
          qty: item.qty,
          lower: false,
          given: "",
          reason: "",
          bundleId: bundle.id,
        })),
      ];
    });
  }
  /** A bundle's sets on the order: one more or one less, for all its medicines together. */
  function bundleSets(line: Line, more: boolean) {
    const bundle = catalogue.data?.bundles.find((one) => one.id === line.bundleId);
    const item = bundle?.items.find((one) => one.medicineId === line.medicineId);
    if (!bundle || !item) return;
    const sets = Math.max(1, Math.round(line.qty / item.qty) + (more ? 1 : -1));
    setLines((all) =>
      all.map((one) => {
        const part = one.bundleId === bundle.id ? bundle.items.find((it) => it.medicineId === one.medicineId) : undefined;
        return part ? { ...one, qty: part.qty * sets } : one;
      }),
    );
  }
  // A line at a price no longer offered (the order became a patient's after its medicines were
  // added): it moves to the first one offered, the patient's price (29 Nov, decision 11).
  // biome-ignore lint/correctness/useExhaustiveDependencies: when whose prices they are changes
  useEffect(() => {
    if (!catalogue.data) return;
    setLines((all) => {
      let moved = false;
      const now = all.map((line) => {
        const row = byId.get(line.medicineId);
        const options = row ? pricesOf(row) : [];
        if (line.priceKind === "bundle" || !row || !options.length || options.some((option) => option.kind === line.priceKind)) return line;
        moved = true;
        return { ...line, priceKind: options[0]?.kind ?? line.priceKind };
      });
      return moved ? now : all;
    });
  }, [patientPrices, buyerKind, catalogue.data, lines.length]);
  // Each medicine starts at the customer's own kind of price (12 Dec, the developer: "a doctor, it
  // must be the doctor price"): picking or changing the customer moves every line to theirs, unless
  // a price was picked or typed for it by hand. The list stays open to pick another.
  const buyerBefore = useRef<string | null | undefined>(undefined);
  // biome-ignore lint/correctness/useExhaustiveDependencies: when whose prices they are changes
  useEffect(() => {
    if (!catalogue.data) return;
    const was = buyerBefore.current;
    buyerBefore.current = buyerKind;
    if (was === undefined || was === buyerKind || !buyerKind || fixId || management) return;
    setLines((all) =>
      all.map((line) => {
        if (line.priceKind === "bundle" || line.free || line.lower || line.pricePicked) return { ...line, beforeBuyer: false };
        const row = byId.get(line.medicineId);
        const first = row ? pricesOf(row)[0] : undefined;
        return first ? { ...line, priceKind: first.kind, beforeBuyer: false } : line;
      }),
    );
  }, [buyerKind, catalogue.data]);
  // Any order whose buyer shows a senior citizen's or PWD's ID takes their price (Aryan, 17 Nov).
  const withRelief = Boolean(relief);
  // An SC/PWD line: the lowest of the law's price (the patient price less VAT and 20%), a promo
  // without VAT, or the price it keeps.
  const reliefBase = (line: Line) => byId.get(line.medicineId)?.prices.patient ?? listOf(line);
  const reliefEach = (line: Line) => {
    const row = byId.get(line.medicineId);
    if (!row) return 0;
    const options = [reliefOf(reliefBase(line), row.vat)];
    if (row.promo) options.push(exVat(row.promo.amount, row.vat));
    if (line.kept !== undefined) options.push(line.kept);
    return Math.min(...options);
  };
  /** The free pieces an offer adds to a paid line, worked out as the server does (Buy X Take Y:
   *  Y for every X bought); none with an SC/PWD price (the law: never both). */
  const offerTakes = (medicineId: number) => {
    const row = byId.get(medicineId);
    const offer = row ? offerOf(row) : null;
    return offer && offer.take > 0 && !withRelief ? offer : null;
  };
  const offerFree = (line: Line) => {
    const offer = line.free ? null : offerTakes(line.medicineId);
    return offer ? Math.floor(line.qty / offer.buy) * offer.take : 0;
  };
  const eachOf = (line: Line) =>
    line.free
      ? 0
      : withRelief
        ? reliefEach(line)
        : line.lower && line.given.trim()
          ? typedPrice(line.given)
          : listOf(line);
  const change = (key: number, changes: Partial<Line>) =>
    setLines((all) => all.map((line) => (line.key === key ? { ...line, ...changes } : line)));

  function addMedicine(row: CatalogueRow) {
    const first = pricesOf(row)[0];
    setLines((all) => [
      ...all,
      {
        key: Math.max(0, ...all.map((line) => line.key)) + 1,
        medicineId: row.id,
        priceKind: first?.kind ?? "",
        qty: row.packSize,
        lower: false,
        given: "",
        reason: "",
        beforeBuyer: !buyerKind,
      },
    ]);
    setFindMedicine("");
  }

  // A guarantee-letter patient's file carries his letter's terms: his own plain order starts on cash
  // on delivery (29 Nov, Aryan's answers), as the API places it.
  const letterPatient = usual.data?.letter != null && orderType !== "gl" && !fixId && !management;
  // How this order is paid, as its payment terms say (picked, or else the customer's file).
  const orderTerms: "advance" | "cod" | "days" | null = paymentTerm.trim()
    ? termsOfLabel(paymentTerm).terms
    : letterPatient
      ? "cod"
      : (picked?.paymentTerms ?? null);
  const listTotal = lines.reduce((sum, line) => sum + lineAmount(line.qty, listOf(line)), 0);
  const total = lines.reduce((sum, line) => sum + lineAmount(line.qty, eachOf(line)), 0);
  const warnings: string[] = [];
  for (const line of lines) {
    const row = byId.get(line.medicineId);
    if (!row) continue;
    const name = medicineLabel(row.name, row.strength);
    if (line.free)
      warnings.push(`${name} × ${count(line.qty)} given free (${line.reason.trim() || "promo"})`);
    if (line.qty > row.free)
      warnings.push(
        `${name} is short by ${count(line.qty - row.free)}${row.promised ? ` (${count(row.promised)} of the shelf already promised to other orders)` : ""}`,
      );
    if (!withRelief && line.lower && eachOf(line) < listOf(line))
      warnings.push(`${name} is ${peso(listOf(line) - eachOf(line))} below the price, each`);
    if (!withRelief && line.lower && eachOf(line) > listOf(line))
      warnings.push(`${name} is ${peso(eachOf(line) - listOf(line))} above the price, each`);
  }
  if (withRelief)
    warnings.push(
      `${relief?.kind === "pwd" ? "PWD" : "Senior citizen"} discount: 20% off and no VAT (or a promo, never both)`,
    );
  if (picked?.review === "to_review")
    warnings.push("This customer is new: Management hasn't checked its details yet");
  if (picked?.licenceState === "expired") warnings.push("The customer's licence has expired");
  // The order's own terms (picked on the form, else the customer's file), not only the file (29 Nov,
  // the walk: with cash on delivery picked, the review said "this customer pays in advance").
  if (orderTerms === "advance" && !papers.payment_proof)
    warnings.push("No proof of payment yet, and this order is paid in advance");
  // What sends it to Management whatever the switch says (short stock is Dispatch's).
  const checkReasons = warnings.filter(
    (warning) =>
      !warning.includes(" is short by ") &&
      (toFinance ? !warning.startsWith("No proof of payment") : true),
  );

  // The "what is left" marks (13 Dec): kept above the early returns, as hooks must be.
  const formRef = useRef<HTMLFormElement>(null);
  const [tried, setTried] = useState(false);
  const [unplaced, setUnplaced] = useState<string[]>([]);
  const [marked, setMarked] = useState(0);
  // Once tried, the marks follow what is typed: a field filled loses its red.
  useEffect(() => {
    if (tried) markMissing();
  });
  if (fixId && !fixing.data) return <PageState query={fixing} what="the order" />;
  // PAP brings orders by a guarantee letter, from its PAP case (Aryan, 29 Nov: "Fhaye can't place
  // orders: she is only a way to bring letter orders"): the form isn't offered (the API refuses a
  // plain order too). Fixing her letter order sent back stays.
  if (!fixId && !management && me?.role === "medrep" && me.channel?.code === "PAP")
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-700 shadow-2xs">
        PAP brings orders by a guarantee letter: start a PAP case.{" "}
        <Link to="/pap?new=1" className="font-semibold text-emerald-700 hover:underline">
          New PAP case
        </Link>
      </div>
    );
  if (changing && changing.status !== "pending_approval")
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
        {changing.code} isn't waiting for Management: it is {changing.statusLabel.toLowerCase()}{" "}
        now.{" "}
        <Link
          to={`/orders/${changing.id}`}
          className="font-semibold text-emerald-700 hover:underline"
        >
          Open the order
        </Link>
      </div>
    );
  if (sentBack && sentBack.status !== "draft")
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
        {sentBack.code} isn't waiting for a fix: it is {sentBack.statusLabel.toLowerCase()} now.{" "}
        <Link
          to={`/orders/${sentBack.id}`}
          className="font-semibold text-emerald-700 hover:underline"
        >
          Open the order
        </Link>
      </div>
    );
  if (!catalogue.data || !stock.data)
    return <PageState query={catalogue.data ? stock : catalogue} what="the medicines" />;

  // The field says why there is no proof of payment on any order (the hub's rule; Management
  // doesn't). A customer on credit or cash on delivery starts as "on payment terms".
  const asksProof = !management && me?.role !== "management";
  // Only terms paid before delivery ask for a proof (the developer, 14 Dec: "not every term is paid
  // right away"): advance, cash, due on receipt, and a down payment's first part. Cash on delivery
  // and credit ask nothing; the order goes "on payment terms".
  const termText = paymentTerm.trim().toLowerCase();
  const paysFirst = orderTerms === "advance" || /\bdp\b|down ?payment|partial/.test(termText);
  const proofMissing = asksProof && paysFirst && !papers.payment_proof;
  // Why there is no slip, by the order's own terms unless the seller says otherwise (29 Nov, the walk:
  // a cash-on-delivery order still asked for a proof of payment or a reason; Finance's step says it
  // isn't needed). Cash on delivery: "Pays on delivery", asked of nobody; credit: on payment terms.
  // Only a prefill: the seller can pick another reason, and attach a slip when there is one.
  const autoReason: NoProofReason | "" = !paysFirst && (orderTerms === "cod" || orderTerms === "days") ? "on_terms" : "";
  const proofReason: NoProofReason | "" = noProof || autoReason;
  const proofNote = noProofNote.trim() || (!noProof && orderTerms === "cod" ? "Pays on delivery" : "");
  const paysOnDelivery = !noProof && orderTerms === "cod" && !paysFirst;
  const forPatient = isPatientType(orderType) || picked?.kind === "patient" || patientOrder;
  // "Next refill" is asked on a patient's order and a doctor's own buying (29 Nov, decision 17), on a
  // new order (not a fix, nor Management's change).
  const refillAsked = !fixId && !management && Boolean(picked && (picked.kind === "patient" || picked.kind === "doctor"));
  // What a sent-back order already has on file counts (its prescription stays on the order).
  const onFile = new Set((fixing.data?.papers ?? []).map((paper) => paper.kind));
  // The papers Management named when it sent the order back, not on the order yet.
  const sentBackFor = sentBack
    ? papersAskedIn(sentBack.sentBackReason ?? sentBack.flagReason).filter((kind) => !onFile.has(kind))
    : [];
  // What the customer has on their own file and lasts (27 Nov): an ID, a business's papers. A
  // prescription is for one order's medicines, so it is asked each time.
  const lasting: PaperKind[] =
    picked?.kind === "patient"
      ? ["valid_id", "senior_id", "bir_2303", "lto_permit", "business_permit"]
      : ["bir_2303", "lto_permit", "business_permit"];
  const onTheirFile = new Set(
    (customer.data?.papers ?? [])
      .map((paper) => paper.kind as string as PaperKind)
      .filter((kind) => lasting.includes(kind)),
  );
  // A business's paper still missing from their file (the hub's list): offered on the order.
  const theyLack = (paper: { kind: PaperKind; label: string; business?: boolean }) =>
    Boolean(paper.business) && paper.kind !== "po" && Boolean(customer.data?.missing.includes(paper.label));
  // Whenever a patient buys, the prescription is needed (Aryan, 17 Nov). The type's own papers
  // are asked for too (19 Nov): Management's Documents check reads them; only the prescription
  // keeps the order from going.
  const paperNeeded = (kind: PaperKind) =>
    (kind === "prescription" && (forPatient || rxDivision)) ||
    // A patient's order carries the patient's ID, as its type says ("Prescription and the patient's
    // ID"): its own slot, not under "+ Another paper" (29 Nov, the walk: Management sent one back
    // for the ID the form never showed).
    (kind === "valid_id" && orderType === "patient") ||
    (kind === "senior_id" && seniorOrder) ||
    (kind === "gl" && orderType === "gl") ||
    (kind === "po" && orderType === "po") ||
    // What Management sent the order back for shows first on the fix form (29 Nov, the walk's ideas).
    sentBackFor.includes(kind);
  // The papers the Documents part lists without being asked: the needed ones, and the proof of
  // payment (or why there is none), which the field says on every order.
  const paperAsked = (kind: PaperKind) => paperNeeded(kind) || (kind === "payment_proof" && asksProof);
  const shortLines = lines.filter((line) => {
    const row = byId.get(line.medicineId);
    return row ? line.qty > row.free : false;
  });
  // What still keeps the order from going (the hub's "Missing: …"): Management changing an
  // order isn't held by it.
  /** The delivery address is only the customer's town (or its words), no house or street. */
  const townOnlyAddress = (() => {
    const typed = address.trim().toLowerCase().replace(/[\s,.]+/g, " ").trim();
    if (!typed) return false;
    const town = (picked?.city ?? "").toLowerCase().replace(/[\s,.]+/g, " ").trim();
    return Boolean(town) && (typed === town || town.startsWith(typed));
  })();
  // The Admin's settings read against the order as it is (PLAN 45): fields hidden or asked, and
  // what a rule refuses. The server reads the same and refuses the same.
  const paperIn = (kind: PaperKind) => Boolean(papers[kind]) || onFile.has(kind) || onTheirFile.has(kind);
  const verdict = readRules(
    "orders",
    orderSettings.data ?? { fields: {}, rules: [] },
    {
      customerKind: picked?.kind ?? null,
      orderType,
      division: pickedDivision || null,
      subDivision,
      source,
      paymentTerm,
      deliveryAddress: address,
      receiver,
      receiverPhone,
      note,
      expectedOn,
      customerPo,
      doctor: Boolean(doctor),
      patientName,
      program: orderType === "gl" ? program : null,
      glNumber,
      glAmount: glAmount.trim() ? Number(glAmount) : null,
      nextRefill: refillOn,
      "paper.prescription": paperIn("prescription"),
      "paper.valid_id": paperIn("valid_id"),
      "paper.senior_id": paperIn("senior_id"),
      "paper.gl": paperIn("gl"),
      "paper.po": paperIn("po"),
      "paper.payment_proof": paperIn("payment_proof"),
    },
    "form",
  );
  const shown = (key: string) => !verdict.hidden.has(key);
  const asked = (key: string) => verdict.required.has(key);
  const papPatient =
    me?.role === "medrep" && me.channel?.code === "PAP" && hasPap(me) && picked?.kind === "patient";
  // PAP is a process one person looks after (Aryan, 22 Nov): a guarantee-letter patient from any
  // channel is handed to PAP, who gets the quotations and the letter; the sale stays the seller's.
  const handsToPap =
    orderType === "gl" &&
    !fixId &&
    !management &&
    !papPatient &&
    // A company without PAP (our control panel's switch): its sellers place the letter's order themselves.
    hasPap(me) &&
    Boolean(me && ["medrep", "team_lead", "manager", "online"].includes(me.role) && me.channel?.code !== "PAP");
  const builtIn: string[] = management
    ? []
    : [
        ...(customerId ? [] : ["Customer"]),
        ...(handsToPap
          ? [
              ...(glAgency ? [] : ["Agency"]),
              ...(glNumber.trim() ? [] : ["GL #"]),
              ...(glDate ? [] : ["GL date"]),
              ...(glAmount.trim() && Number.isFinite(centavos(glAmount)) ? [] : ["GL amount"]),
              ...(fulfilment ? [] : ["Pick up or deliver"]),
            ]
          : []),
        ...(fixId ? [] : stillLacks.map((one) => `Customer's ${one.label}`)),
        ...(pickedDivision ? [] : ["Division"]),
        ...(orderType ? [] : ["Order type"]),
        // A patient's own order is one of the patient types (19 Nov).
        ...(orderType && !isPatientType(orderType) && picked?.kind === "patient"
          ? ["A patient's order type (Patient, Senior / PWD or Guarantee letter)"]
          : []),
        ...(seniorOrder && !relief ? ["Senior citizen or PWD"] : []),
        ...(orderType === "po" && !customerPo.trim() ? ["Their PO number"] : []),
        // A guarantee letter's order: its programme and the letter itself (the hub's PAP rule).
        ...(pap && !handsToPap && !program ? ["Programme (DSWD, PCSO…)"] : []),
        ...(orderType === "gl" && !papers.gl && !onFile.has("gl") ? ["Guarantee letter"] : []),
        // Only the town is no address a courier delivers to (1 Dec, the order walk: "City of Tarlac,
        // Tarlac" went to Dispatch with no street). An empty one is asked as the settings say.
        ...(address.trim() && townOnlyAddress && !(handsToPap && fulfilment === "pickup") ? ["Delivery address"] : []),
        // A referral names its doctor (Aryan, 28 Nov, PLAN 31).
        ...(source === REFERRAL_SOURCE && !doctor ? ["The doctor who sent them"] : []),
        ...(lines.length ? [] : ["At least one medicine"]),
        ...(lines.some((line) => !line.free && !withRelief && line.lower && !line.reason.trim())
          ? ["Why the price is different"]
          : []),
        ...(patientOrder && picked?.kind !== "patient" && !patientName.trim()
          ? ["The patient's name"]
          : []),
        ...(withRelief && !relief?.idNo.trim() ? ["SC / PWD ID number"] : []),
        // Whenever a patient buys, the prescription goes with the order (Aryan, 17 Nov).
        ...(forPatient && !papers.prescription && !onFile.has("prescription")
          ? ["Prescription"]
          : []),
        // And the patient's ID on a patient's order, unless it is on their file already (29 Nov, the
        // walk: Management sends the order back without it; the form now says so first).
        ...(orderType === "patient" && !papers.valid_id && !onFile.has("valid_id") && !onTheirFile.has("valid_id")
          ? ["Patient's ID"]
          : []),
        // A prescription Division's order (the hub's rule): the prescription, or why there is none.
        ...(rxDivision && !forPatient && !papers.prescription && !onFile.has("prescription") && !noRxReason.trim()
          ? ["Prescription (or why there is none)"]
          : []),
        ...(proofMissing &&
        !onFile.has("payment_proof") &&
        (!proofReason || (proofReason === "other" && !noProofNote.trim()))
          ? ["Proof of payment (or why there is none)"]
          : []),
        ...(fixId && !answer.trim() ? ["Your answer to Management"] : []),
      ];
  // What the settings ask beyond the system's own checks (a paper the system asks already is
  // said once), then what a rule refuses.
  const missing: string[] = management
    ? []
    : [
        ...builtIn,
        ...verdict.missing
          // Picked up from us (a hand-over to PAP): no delivery address or receiver to ask.
          .filter((one) => !(handsToPap && fulfilment === "pickup" && ["deliveryAddress", "receiver", "receiverPhone"].includes(one.key)))
          .map((one) => one.label.replace(/ \(paper\)$/, ""))
          .filter((label) => !builtIn.some((said) => said === label || said.startsWith(label))),
        ...verdict.blocks.map((message) => `Rule: ${message}`),
      ];
  // What is left is marked on the form itself (13 Dec, the developer: no "Missing" list): placing
  // with something missing marks each of those fields red and scrolls up to the first one. Done on
  // the device only; nothing is sent.
  function markMissing(): HTMLElement | null {
    const form = formRef.current;
    if (!form) return null;
    form.querySelectorAll("[data-missing]").forEach((one) => one.removeAttribute("data-missing"));
    form.querySelectorAll("[data-missing-say]").forEach((one) => one.removeAttribute("data-missing-say"));
    const named = Array.from(form.querySelectorAll<HTMLElement>("[data-need]"));
    const names = (one: HTMLElement) => (one.dataset.need ?? "").split("|").map(plainName).filter(Boolean);
    const left: string[] = [];
    // The order type is asked once a customer is picked, so it isn't said before that.
    const asked = missing.includes("Customer") ? missing.filter((item) => !NEED_ALIAS[item]) : missing;
    for (const item of asked) {
      const want = plainName(NEED_ALIAS[item] ?? item);
      const found =
        named.find((one) => names(one).some((have) => have === want)) ??
        named.find((one) => names(one).some((have) => have.startsWith(want) || want.startsWith(have)));
      if (!found) {
        left.push(item);
        continue;
      }
      // A field's name: its whole field is marked (the label around it, or the group it heads).
      const box = found.tagName === "SPAN" ? (found.closest("label") ?? found.parentElement ?? found) : found;
      const row = found.hasAttribute("data-need-row");
      box.setAttribute("data-missing", needSay(want, row));
      // A paper row's line goes under the paper's name, inside the row.
      if (row && !want.startsWith("proof of payment")) found.firstElementChild?.setAttribute("data-missing-say", needSay(want, row));
    }
    setUnplaced((before) => (before.join("\n") === left.join("\n") ? before : left));
    setMarked(form.querySelectorAll("[data-missing]").length);
    return form.querySelector<HTMLElement>("[data-missing]");
  }
  function showMissing() {
    setTried(true);
    const first = markMissing();
    if (!first) return;
    first.scrollIntoView({ behavior: "smooth", block: "center" });
    // The cursor goes into a plain field; a search box is only scrolled to, so its list doesn't
    // open over the other marks.
    const field = first.querySelector<HTMLElement>("input:not([type=file]):not([type=hidden]), select, textarea, button");
    if (field && field.getAttribute("role") !== "combobox") field.focus({ preventScroll: true });
  }
  // A PAP MedRep's patient is paid by a guarantee letter: that starts as a PAP case, where the
  // quotation, the application, the letter and the claim are tracked.
  function submit(event: FormEvent) {
    event.preventDefault();
    if (papPatient && !fixId) {
      navigate("/pap?new=1");
      return;
    }
    if (handsToPap) {
      if (!missing.length) setHanding(true);
      else showMissing();
      return;
    }
    if (missing.length) {
      if (missing.some((item) => item.startsWith("Proof of payment"))) setNoProofAsk(true);
      showMissing();
      return;
    }
    // Management changing an order saves at once; the field confirms what goes (the hub's window).
    if (management) void place();
    else {
      // Fixing a sent-back order: the answer just written to Management is also why it goes on short
      // (6 Dec, the walk: the same thing was asked twice); it can still be changed in the window.
      if (fixId && shortLines.length > 0 && !stockReason.trim() && answer.trim()) setStockReason(answer.trim());
      setConfirming(true);
    }
  }
  async function place() {
    let id = 0;
    const body: OrderInput = {
      customerId: customerId ?? 0,
      ...(quotationId ? { quotationId } : {}),
      // The day the seller typed for their next refill (decision 17), on a new order only.
      nextRefill: refillAsked && refillOn ? { on: refillOn, note: refillNote.trim() || null } : null,
      ...(forWhom.data?.can ? { medrepId } : {}),
      items: lines.filter((line) => !(line.free && offerTakes(line.medicineId))).map((line) => ({
        medicineId: line.medicineId,
        qty: line.qty,
        priceKind: line.priceKind,
        // An SC/PWD line sends the price it keeps (or none), a bundle's none: the API works the rest out.
        unitPrice: withRelief ? (line.free ? 0 : line.kept) : line.priceKind === "bundle" ? null : eachOf(line),
        reason: line.free ? line.reason || "Free" : !withRelief && line.lower ? line.reason : null,
        free: Boolean(line.free),
        ...(line.bundleId ? { bundleId: line.bundleId } : {}),
      })),
      relief: withRelief && relief
        ? { kind: relief.kind, idNo: relief.idNo.trim() || null, name: relief.name.trim() || null }
        : null,
      deliveryAddress: address,
      receiver,
      receiverPhone,
      expectedOn: expectedOn || null,
      customerPo,
      note,
      invoiceFrom,
      doctorId: doctor?.id ?? null,
      doctorAreaId: doctor ? doctorAreaId : null,
      tenderId: (customer.data?.standing.awards ?? []).some((award) => award.id === tenderId) ? tenderId : null,
      // The field sends no choice: Management checks it and decides about Finance on approving.
      // Only the Admin's switch is read (the API's ORDER_MANAGE_ROLES; Management places none).
      ...(switches ? { checks: { management: toManagement, finance: toFinance } } : {}),
      division: pickedDivision || null,
      subDivision: sentSub || null,
      headquarter: shownHq.trim() || null,
      ...(orderType === "gl"
        ? {
            glNumber: glNumber.trim() || null,
            glAmount: glAmount.trim() && Number.isFinite(centavos(glAmount)) ? centavos(glAmount) : null,
          }
        : {}),
      noRxReason:
        rxDivision && !forPatient && !papers.prescription && !onFile.has("prescription")
          ? noRxReason.trim() || null
          : null,
      paymentTerm: paymentTerm.trim() || null,
      type: orderType,
      patientOrder,
      patientName: patientOrder ? patientName.trim() || null : null,
      noProofReason: asksProof && !papers.payment_proof && proofReason ? proofReason : null,
      noProofNote: asksProof && !papers.payment_proof && proofReason ? proofNote || null : null,
      source: source || null,
      stockReason: shortLines.length ? stockReason.trim() || null : null,
    };
    const done = await action.run(async () => {
      // What the customer lacked goes onto their file first: the order then finds it there.
      if (!fixId && customerId && (lacks.length || (!picked?.address && address.trim()))) {
        const typed: Record<string, string> = Object.fromEntries(Object.entries(fill).filter(([, value]) => value.trim()));
        // A customer added without a street address gets the order's delivery address as theirs.
        if (!picked?.address && address.trim()) typed.address = address.trim();
        if (Object.keys(typed).length) await api(`/api/customers/${customerId}/complete`, { body: typed });
        for (const [kind, file] of Object.entries(fillPapers) as [FillPaper, File][]) {
          const form = new FormData();
          form.set("kind", kind);
          form.set("file", await smaller(file));
          await api(`/api/customers/${customerId}/papers`, { body: form });
        }
        await queries.invalidateQueries({ queryKey: ["customers", "one", customerId] });
      }
      if (fixId) {
        await api(`/api/orders/${fixId}/${management ? "change" : "revise"}`, {
          body: { ...body, answer },
        });
        id = fixId;
      } else
        id = (await api<{ id: number }>("/api/orders", { body: visitId ? { ...body, visitId } : body })).id;
    });
    if (!done) {
      setConfirming(false);
      return;
    }
    // The order is placed; now its papers. One that fails can be added again on the order.
    const failed: string[] = [];
    for (const [kind, file] of Object.entries(papers) as [PaperKind, File][]) {
      try {
        await uploadPaper(id, kind, file);
      } catch {
        failed.push(PAPERS.find((paper) => paper.kind === kind)?.label ?? kind);
      }
    }
    if (me && !fixId) localStorage.removeItem(draftKey(me.id));
    await queries.invalidateQueries({ queryKey: ["orders"] });
    if (visitId && !failed.length) {
      await queries.invalidateQueries({ queryKey: ["mr"] });
      navigate(`/visits/${visitId}`, { replace: true });
      return;
    }
    // A refill call's order (refill-flow.tsx): back to the same list, for the next one.
    const refills = !fixId && params.get("from") === "refills" ? params.get("state") : null;
    if (refills && !failed.length) {
      navigate(`/to-call?state=${refills}`, { replace: true, state: { placed: { orderId: id } } });
      return;
    }
    navigate(`/orders/${id}`, {
      replace: true,
      state: failed.length
        ? {
            paperProblem: `The order is ${fixId ? "sent again" : "placed"}, but ${failed.join(" and ")} didn't upload. Add it again under Papers.`,
          }
        : null,
    });
  }

  const kindLabel = picked
    ? customer.data?.kinds.find((kind) => kind.key === picked.kind)?.label
    : "";
  const terms = picked
    ? letterPatient
      ? "Cash on delivery"
      : picked.paymentTerms === "days"
        ? `${picked.paymentDays} days after delivery`
        : picked.paymentTerms === "cod"
          ? "Cash on delivery"
          : "Pays in advance"
    : "";
  // The terms first in the list: the customer's last order's, then the seller's most used (29 Nov).
  const usualTerms = [
    ...new Set(
      [lastOrder?.paymentTerm, ...(usual.data?.myTerms ?? [])].filter(
        (one): one is string => Boolean(one?.trim()) && !one?.startsWith("Pays by "),
      ),
    ),
  ].slice(0, 5);
  const lineError = (index: number, name: string) => action.at(`items.${index}.${name}`);
  /** One paper's row: its name, whether it is needed or on file, and Add photo. */
  const renderPaper = (paper: (typeof PAPERS)[number]) => {
              const file = papers[paper.kind];
              const theirs = !onFile.has(paper.kind) && onTheirFile.has(paper.kind);
              // Their purchase order's file sits on the quotation this order is made from: it
              // comes onto the order by itself, so it isn't asked for again (PLAN 38).
              const onQuotation =
                paper.kind === "po" && Boolean(quotationId) && Boolean(quoted.data?.files.some((one) => one.kind === "po"));
              const already = onFile.has(paper.kind) || theirs || onQuotation;
              // Whenever a patient buys, the prescription is needed (Aryan, 17 Nov).
              // The type's own papers are asked for too (19 Nov): Management's Documents check
              // reads them; only the prescription keeps the order from going.
              const needed = paperNeeded(paper.kind);
              return (
                <div
                  key={paper.kind}
                  data-need={paper.label}
                  data-need-row=""
                  className="flex min-h-13 items-center justify-between gap-3 border-b border-slate-100 px-4 py-2 last:border-b-0"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] text-slate-900">
                      {paper.label}
                      {needed && !file && !already && (
                        <span className="ml-2 rounded bg-bad-tint px-1.5 py-0.5 text-[10px] font-semibold text-bad">
                          {sentBackFor.includes(paper.kind) ? "Management asked for it" : "Needed"}
                        </span>
                      )}
                      {already && !file && (
                        <span className="ml-2 text-[11px] text-good">
                          {onQuotation ? "On the quotation: it comes onto the order by itself" : theirs ? "On their file already" : "On the order already"}
                        </span>
                      )}
                      {theyLack(paper) && !file && (
                        <span className="ml-2 text-[11px] text-ink-2">Missing from their file</span>
                      )}
                    </div>
                    {paper.kind === "payment_proof" && asksProof && !file && !already && paysOnDelivery && (
                        // Cash on delivery: nothing to ask (29 Nov), in Finance's own words; a slip
                        // can still be added when they paid first.
                        <div id="no-proof" className="mt-0.5 text-[12px] text-ink-2">
                          <span className="font-semibold text-good">Not needed</span> · pays on delivery
                        </div>
                      )}
                    {/* The reason's note and the warning stay under the name; the reason itself is
                        on the right, beside Add photo (Aryan, 1 Dec). */}
                    {paper.kind === "payment_proof" && asksProof && !file && !already && !paysOnDelivery && (proofReason || noProofAsk) && (
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          {proofReason && (
                            <input
                              aria-label="A word for Finance"
                              value={noProofNote}
                              maxLength={300}
                              onChange={(event) => setNoProofNote(event.target.value)}
                              placeholder={
                                proofReason === "other"
                                  ? "Say what (needed)"
                                  : "A word for Finance (optional)"
                              }
                              className={`h-8 min-w-40 flex-1 rounded-lg border bg-white px-2 text-xs ${noProofAsk && proofReason === "other" && !noProofNote.trim() ? "border-rose-400" : "border-slate-200"}`}
                            />
                          )}
                          {noProofAsk && (
                            <span className="w-full text-[11px] text-rose-700">
                              Add the proof, or say why it isn't here yet
                            </span>
                          )}
                        </div>
                      )}
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                  {paper.kind === "payment_proof" && asksProof && !file && !already && !paysOnDelivery && (
                    <select
                      id="no-proof"
                      aria-label="Why there is no proof yet"
                      value={proofReason}
                      onChange={(event) => {
                        setNoProof(event.target.value as NoProofReason | "");
                        setNoProofAsk(false);
                      }}
                      className={`h-8 max-w-48 rounded-lg border bg-white select-arrow pl-2 pr-8 text-xs ${noProofAsk && !proofReason ? "border-rose-400" : "border-slate-200"}`}
                    >
                      <option value="">Why no proof yet?</option>
                      {NO_PROOF_REASONS.map((one) => (
                        <option key={one.value} value={one.value}>
                          {one.label}
                        </option>
                      ))}
                    </select>
                  )}
                  {file ? (
                    <div className="flex min-w-0 items-center gap-2 text-xs">
                      <FileCheck2 className="size-4 shrink-0 text-emerald-600" />
                      <span
                        className="max-w-40 truncate font-semibold text-emerald-700"
                        title={file.name}
                      >
                        {file.name}
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove the ${paper.label.toLowerCase()}`}
                        onClick={() => setPapers((all) => ({ ...all, [paper.kind]: undefined }))}
                        className="grid size-7 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        <span aria-hidden="true">×</span>
                      </button>
                    </div>
                  ) : (
                    <label className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50">
                      <Camera className="size-4" /> Add photo
                      <input
                        type="file"
                        accept={PAPER_ACCEPT}
                        className="sr-only"
                        onChange={(event) => {
                          const chosen = event.target.files?.[0];
                          if (chosen) setPapers((all) => ({ ...all, [paper.kind]: chosen }));
                          event.target.value = "";
                        }}
                      />
                    </label>
                  )}
                  </div>
                </div>
              );
            };
  const proofPaper = PAPERS.find((paper) => paper.kind === "payment_proof") as (typeof PAPERS)[number];

  return (
    <>
    <form ref={formRef} onSubmit={submit} data-no-draft className="lofi mx-auto flex max-w-screen-2xl flex-col gap-4 pb-4">
      {/* A guarantee letter is handed to PAP in one path (29 Nov, the walk: the full form stayed, with
          a second, greyed "Hand to PAP" at its foot): the hand-over card under the customer. */}
      {handing && (
        <HandToPapConfirm
          rows={[
            ["Patient", picked?.name ?? ""],
            ["Agency", AGENCIES.find((one) => one.key === glAgency)?.label ?? ""],
            ["GL #", glNumber],
            ["GL date", glDate ? dayLabel(glDate) : ""],
            ["GL amount", glAmount ? peso(centavos(glAmount)) : ""],
            ["Cash added", cashAdded.trim() ? peso(centavos(cashAdded)) : "None"],
            ["Pick up or deliver", fulfilment === "pickup" ? "Picks it up" : fulfilment === "deliver" ? `Delivered to ${address}` : ""],
            ["Medicines", lines.map((line) => `${byId.get(line.medicineId)?.name ?? "A medicine"} × ${line.qty}`).join(", ")],
            ...(doctor ? ([["Doctor", doctor.name]] as [string, string][]) : []),
          ]}
          payload={{
            name: picked?.name ?? "",
            phone: picked?.phone ?? null,
            agency: glAgency,
            city: picked?.city ?? null,
            address: fulfilment === "deliver" ? address : (picked?.address ?? null),
            doctorId: me?.role === "online" ? null : (doctor?.id ?? null),
            customerId: customerId,
            glNumber: glNumber.trim(),
            glDate,
            glAmount: centavos(glAmount),
            cashAdded: cashAdded.trim() ? centavos(cashAdded) : null,
            fulfilment: fulfilment || null,
            items: lines.filter((line) => !line.free).map((line) => ({ medicineId: line.medicineId, qty: line.qty })),
            handoff: {
              orderType: glSenior ? "senior_pwd" : "patient",
              relief: withRelief && relief ? relief : null,
              division: pickedDivision || null,
              deliveryAddress: fulfilment === "deliver" ? address : null,
              receiver: fulfilment === "deliver" ? receiver : null,
              receiverPhone: fulfilment === "deliver" ? receiverPhone : null,
              expectedOn: expectedOn || null,
              paymentTerm: paymentTerm || null,
              source: source || null,
              note: note || null,
            },
          }}
          papers={papers}
          onClose={() => setHanding(false)}
          // The case opens in the form's place, so its Back goes where the form was opened from.
          onDone={(id) => navigate(`/leads/${id}`, { replace: true })}
        />
      )}
      {papPatient && !fixId && (
        <Notice
          icon={Info}
          title="A patient on a guarantee letter starts as a PAP case."
          actions={
            <Link to="/pap?new=1" className="text-[13px] font-semibold text-emerald-700 hover:underline">
              Start a PAP case
            </Link>
          }
        />
      )}
      {/* No back arrow beside the title (Aryan, 1 Dec): the menu and the browser go back. */}
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] sm:text-[24px] font-semibold tracking-tight text-ink">
            {sentBack
              ? `Fix order ${sentBack.code}`
              : changing
                ? `Change order ${changing.code}`
                : "Create New Order"}
          </h1>
          <p className="text-sm text-ink-2">
            {changing
              ? "Change the medicines or details before you approve it."
              : handsToPap
                ? "A guarantee letter goes to PAP: fill the whole form and the letter's details, then hand it to PAP."
                : visitId
                ? "Placed at your visit: it joins the call. Management approves it, then Finance and Dispatch take it on."
                : "Management approves it, then Finance and Dispatch take it on."}
          </p>
        </div>

      </div>
      {draftNote && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-600">
          <span>{draftNote}</span>
          <button
            type="button"
            onClick={discardDraft}
            className="font-semibold text-rose-700 hover:underline"
          >
            Discard draft
          </button>
        </div>
      )}

      {quotationId && quoted.data && (
        <Notice
          icon={FileText}
          title={`From quotation ${quoted.data.quotation.code} (version ${quoted.data.quotation.version})`}
          actions={
            <Link to={`/quotations/${quotationId}`} className="text-xs font-semibold text-emerald-800 hover:underline">
              Back to the quotation
            </Link>
          }
        >
          The medicines, pieces and rates below are the ones {quoted.data.quotation.customer} accepted: nothing is typed again.
          {quoted.data.files.length > 0
            ? ` Their ${quoted.data.files.length === 1 ? "paper" : `${quoted.data.files.length} papers`} on the quotation ${quoted.data.files.length === 1 ? "goes" : "go"} onto the order by ${quoted.data.files.length === 1 ? "itself" : "themselves"}.`
            : ""}{" "}
          Fill in the rest (date needed, source, remarks) and place it. A line changed here is told to Management as different from the quotation.
        </Notice>
      )}
      {quotationId && quoted.isError && (
        <Notice icon={TriangleAlert} title="That quotation couldn't be opened">
          It may not be yours, or it no longer waits for an order. Open it from Quotations and press Make the sales order again.
        </Notice>
      )}

      {sentBack && (
        <Notice
          icon={TriangleAlert}
          title={
            <>
              {sentBack.sentBackBy ?? "Management"} sent it back
              {sentBack.sentBackAt ? ` · ${timeLabel(sentBack.sentBackAt)}` : ""}
            </>
          }
        >
          <div>{sentBack.sentBackReason ?? sentBack.flagReason}</div>
          <div className="mt-1.5 text-xs">
            Change what is needed below, write your answer at the bottom, and send it to
            Management again.
            {/* The paper it was sent back for, one press away (29 Nov, the walk's flow ideas). */}
            {sentBackFor.length > 0 && (
              <button
                type="button"
                onClick={() => document.getElementById("part-4")?.scrollIntoView({ block: "start" })}
                className="mt-2 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 ring-1 ring-amber-300 hover:bg-amber-100"
              >
                Add the{" "}
                {sentBackFor
                  .map((kind) => PAPERS.find((paper) => paper.kind === kind)?.label ?? kind)
                  // "Patient's ID" reads "patient's ID"; "BIR 2303" stays as it is.
                  .map((label) => (/^[A-Z]{2}/.test(label) ? label : label.charAt(0).toLowerCase() + label.slice(1)))
                  .join(" and ")}{" "}
                under Documents
              </button>
            )}
          </div>
        </Notice>
      )}

      {changing && (
        <Notice icon={Pencil} title={<>You're changing {changing.medrep}'s order before approving it.</>}>
          Write why at the bottom: they are told what changed. It stays with you to approve.
        </Notice>
      )}

      {/* Who checks the order is the office's call: the field and the Online desk only place it,
          so only the Admin, whose switch the API reads, sees it. */}
      {switches && !changing && (
        <OrderChecksBox
          reasons={checkReasons}
          management={toManagement}
          onManagement={setToManagement}
          finance={toFinance}
          onFinance={setToFinance}
        />
      )}

      <div className={`${CARD} flex flex-col gap-6 p-4 sm:p-6`}>

      {/* 1 · General: whose order, the day, the Division (the hub's first part) */}


      {/* Short as the hub's (Aryan, 23 Nov: "he went to take an order, not to sit an exam"): the
          day and the MedRep on the part's header, the Division one small list. */}
      {/* 2 · Customer details: who buys, where it goes, how they pay (the hub's second part) */}
      <Part number={2} title="Customer details">
        {picked ? (
          <div className={`${BOX} flex flex-col gap-2.5`}>
            <div className="flex items-start gap-3">
              <span
                className="flex size-10 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[13px] font-semibold text-white"
              >
                {initials(picked.name)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold tracking-tight text-slate-900">
                  {picked.name}
                </div>
                <div className="text-[11px] text-slate-500">
                  {[
                    // A business's own number tells two of the same name apart (27 Nov).
                    picked.kind !== "patient" ? picked.code : null,
                    kindLabel,
                    picked.city,
                    picked.lastOrderOn
                      ? `last order ${dayLabel(picked.lastOrderOn)}`
                      : "no order yet",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
              </div>
              {!fixId && (
                <button
                  type="button"
                  onClick={() => setCustomerId(null)}
                  className="h-9 px-1 text-xs font-medium text-emerald-700 hover:underline"
                >
                  Change
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {me?.role === "medrep" &&
                (picked.inMyArea ? (
                  <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                    In your area
                  </span>
                ) : (
                  <span className="rounded-full bg-amber-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                    Not in your area
                  </span>
                ))}
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                {terms}
              </span>
              {picked.licenceState === "expired" ? (
                <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                  Licence expired
                </span>
              ) : picked.licenceExpires ? (
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                  Licence to {monthYear(picked.licenceExpires)}
                </span>
              ) : null}
              {picked.review === "to_review" && (
                <span className="rounded-full bg-amber-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                  Not checked yet
                </span>
              )}
              {/* What the customer's channel keeps on it (19 Nov: "as the MedRep picks, the relevant
                  things come"): the licence missing, a hospital's accreditation and formulary, a
                  chain's listings. */}
              {picked.licenceState === "none" && ["hospital", "drugstore", "distributor"].includes(picked.kind) && (
                <span className="rounded-full bg-amber-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                  No FDA licence on file
                </span>
              )}
              {standing?.accreditation ? (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    standing.accreditation.status === "accredited"
                      ? "border border-emerald-200 bg-emerald-50 text-emerald-800"
                      : standing.accreditation.status === "refused"
                        ? "bg-rose-50 text-rose-700"
                        : "bg-amber-50 text-amber-800"
                  }`}
                >
                  {standing.accreditation.status === "accredited"
                    ? `2MG accredited${standing.accreditation.validUntil ? ` to ${monthYear(standing.accreditation.validUntil)}` : ""}`
                    : standing.accreditation.status === "refused"
                      ? "Accreditation refused"
                      : "Accreditation applied for"}
                </span>
              ) : (
                picked.kind === "hospital" &&
                pickedDivision === "HOSP" && (
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                    Accreditation not recorded
                  </span>
                )
              )}
              {standing && standing.formulary.approved + standing.formulary.requested > 0 && (
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                  {standing.formulary.approved} of ours on its formulary
                  {standing.formulary.requested ? ` · ${standing.formulary.requested} asked for` : ""}
                </span>
              )}
              {standing && standing.listed > 0 && (
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                  {standing.listed} of ours listed
                </span>
              )}
            </div>
            {standing && standing.awards.length > 0 && (
              <label className="mt-2 flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-700">Which award does this order deliver?</span>
                <select
                  value={tenderId ?? ""}
                  onChange={(event) => setTenderId(event.target.value ? Number(event.target.value) : null)}
                  className={SELECT}
                >
                  <option value="">None: not for a tender</option>
                  {standing.awards.map((award) => (
                    <option key={award.id} value={award.id}>
                      {award.code} · {award.title}
                      {award.deliverBy ? ` · deliver by ${dayLabel(award.deliverBy)}` : ""}
                    </option>
                  ))}
                </select>
                <span className={HELP}>Its tender won, with no order yet: the tender keeps this order as its delivery.</span>
                {/* A tender's order is placed at the bid that won it (Aryan, 23 Nov): its medicines,
                    pieces and prices in one press. Each line says it is the bid's price. */}
                {(() => {
                  const award = standing.awards.find((one) => one.id === tenderId);
                  if (!award || award.lines.length === 0) return null;
                  return (
                    <button
                      type="button"
                      onClick={() =>
                        setLines(
                          award.lines.flatMap((bid, at) => {
                            const row = byId.get(bid.medicineId);
                            const first = row ? pricesOf(row)[0] : undefined;
                            if (!row || !first) return [];
                            return [
                              {
                                key: at + 1,
                                medicineId: bid.medicineId,
                                priceKind: first.kind,
                                qty: bid.qty,
                                lower: bid.unitPrice !== first.amount,
                                given: priceText(bid.unitPrice),
                                reason: `Bid price of ${award.code}`,
                              },
                            ];
                          }),
                        )
                      }
                      className="self-start rounded-[10px] border border-emerald-300 bg-emerald-50 px-3 py-2 text-[13px] font-semibold text-emerald-800 hover:bg-emerald-100"
                    >
                      Take the bid's {award.lines.length} {award.lines.length === 1 ? "medicine" : "medicines"} and prices
                    </button>
                  );
                })()}
              </label>
            )}
            {standing && standing.clidpRates.length > 0 && (
              <Notice className="mt-2" icon={Banknote} title="Agreed CLIDP prices">
                {standing.clidpRates.map((rate) => (
                  <span key={rate.medicineId} className="block">
                    {rate.medicine}: {peso(rate.unitPrice)} each{rate.moq ? ` · at least ${rate.moq}` : ""}
                    <span className="text-slate-500"> · since {dayLabel(rate.agreedOn)}</span>
                  </span>
                ))}
              </Notice>
            )}
            {(picked.overdue > 0 ||
              (picked.creditLimit != null && picked.owed + total > picked.creditLimit)) && (
              // Said before placing, so the MedRep can collect or talk to Management first.
              <Notice
                className="mt-2"
                icon={Wallet}
                title={
                  picked.overdue > 0 ? (
                    <>
                      <span className="font-semibold">{shortPeso(picked.overdue)} past due</span>, the oldest {picked.overdueDays}{" "}
                      {picked.overdueDays === 1 ? "day" : "days"} late (owes {shortPeso(picked.owed)} in all).
                    </>
                  ) : (
                    picked.creditLimit != null && (
                      <>
                        With this order they would owe {shortPeso(picked.owed + total)}, over their
                        credit limit of {shortPeso(picked.creditLimit)}.
                      </>
                    )
                  )
                }
              >
                {picked.overdue > 0 && (
                  <>
                    Management sees it before approving: collect first if you can.
                    {picked.creditLimit != null && picked.owed + total > picked.creditLimit && (
                      <span className="block">
                        With this order they would owe {shortPeso(picked.owed + total)}, over their
                        credit limit of {shortPeso(picked.creditLimit)}.
                      </span>
                    )}
                  </>
                )}
              </Notice>
            )}
          </div>
        ) : null}
        {/* "Whose order is it?" is asked first now, in part 1 (28 Nov). */}
        {picked ? null : customerId ? (
          <PageState query={customer} what="the customer" />
        ) : (
          <CustomerCombo
            find={findCustomer}
            onFind={setFindCustomer}
            rows={
              findCustomer.trim()
                ? kindRows.slice(0, 12)
                : // Nothing typed: their customers of this Division's types show straight away
                  // (12 Dec, the developer), the ones ordered for lately first, then by name.
                  [...kindRows]
                    .sort(
                      (a, b) =>
                        (b.lastOrderAt ?? "").localeCompare(a.lastOrderAt ?? "") || a.name.localeCompare(b.name),
                    )
                    .slice(0, 12)
            }
            recentHeading={kindRows.some((row) => row.lastOrderAt) ? "Ordered for lately, then your customers" : "Your customers"}
            kindLabel={(kind) => customers.data?.kinds.find((one) => one.key === kind)?.label}
            loading={customers.isPending}
            otherKinds={!everyKind ? otherKinds : 0}
            onEveryKind={() => setEveryKind(true)}
            canAdd={Boolean(customers.data?.can.add)}
            error={action.at("customerId")}
            onPick={(id) => setCustomerId(id)}
            onAdd={() => setAdding(true)}
          />
        )}
        {/* The order's type follows the customer (12 Dec, the developer): a patient's order is
            Patient or Senior / PWD (a guarantee letter is picked in the Source); a business's is With
            their PO or No PO. Nothing to pick before the customer. */}
        {picked && (
        <div className="flex flex-col gap-1.5">
          <Label text="Order type" needed />
          <div
            className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(10.5rem,1fr))]"
            role="radiogroup"
            aria-label="Order type"
          >
            {typesFor(picked.kind)
              .map((key) => (
                <ChoiceTile
                  key={key}
                  on={orderType === "gl" ? (key === "senior_pwd") === glSenior : orderType === key}
                  disabled={management}
                  icon={TYPE_LOOK[key].icon}
                  tone={TYPE_LOOK[key].tone}
                  title={ORDER_TYPE_LABEL[key]}
                  hint={ORDER_TYPE_HINT[key]}
                  stacked
                  onPick={() => {
                    if (orderType === "gl") {
                      // The letter stays ticked: only Patient or Senior / PWD changes.
                      setGlSenior(key === "senior_pwd");
                      if (key !== "senior_pwd") setRelief(null);
                      return;
                    }
                    setOrderType(key);
                    // Only a Senior / PWD order has their price.
                    if (key !== "senior_pwd") setRelief(null);
                  }}
                />
              ))}
          </div>
          {picked.kind === "patient" && (seniorOrder || relief) ? (
          // A senior citizen's or PWD's ID shown: 20% off and no VAT (the law), or a promo
          // without VAT when lower, never both. Management keeps what the MedRep chose. A Senior /
          // PWD order picks which (19 Nov); no other type has it.
          <div data-need="Senior citizen or PWD|SC / PWD ID number" className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[13px] font-semibold text-slate-900">
                Senior citizen or PWD?
              </span>
              <span className="flex gap-1 rounded-lg bg-slate-100 p-0.5 text-xs font-semibold">
                {(
                  [
                    { kind: null, label: "No" },
                    { kind: "senior", label: "Senior citizen" },
                    { kind: "pwd", label: "PWD" },
                  ] as const
                )
                  .filter((choice) => !(seniorOrder && choice.kind === null))
                  .map((choice) => {
                  const on = (relief?.kind ?? null) === choice.kind;
                  return (
                    <button
                      key={choice.label}
                      type="button"
                      disabled={management}
                      aria-pressed={on}
                      onClick={() => {
                        setRelief(
                          choice.kind
                            ? {
                                kind: choice.kind,
                                idNo: relief?.idNo ?? (reliefOnFile?.kind === choice.kind ? reliefOnFile.idNo : ""),
                                name:
                                  relief?.name ??
                                  (reliefOnFile?.kind === choice.kind && reliefOnFile.name
                                    ? reliefOnFile.name
                                    : picked.kind === "patient"
                                      ? picked.name
                                      : patientName),
                              }
                            : null,
                        );
                        // The law's price replaces any other price typed on the lines.
                        if (choice.kind)
                          setLines((all) =>
                            all.map((line) =>
                              line.free ? line : { ...line, lower: false, given: "", reason: "" },
                            ),
                          );
                      }}
                      className={`rounded-md px-3 py-1.5 disabled:cursor-not-allowed ${on ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}
                    >
                      {choice.label}
                    </button>
                  );
                })}
              </span>
            </div>
            {relief && (
              <div className="flex flex-wrap gap-3">
                <label className="flex min-w-40 flex-1 flex-col gap-1">
                  <span className={FIELD_LABEL}>
                    {relief.kind === "senior" ? "OSCA ID number" : "PWD ID number"}
                  </span>
                  <input
                    value={relief.idNo}
                    disabled={management}
                    onChange={(event) => setRelief({ ...relief, idNo: event.target.value })}
                    className={FIELD}
                    placeholder="As on their ID"
                  />
                </label>
                <label className="flex min-w-48 flex-1 flex-col gap-1">
                  <span className={FIELD_LABEL}>Name on the ID</span>
                  <input
                    value={relief.name}
                    disabled={management}
                    onChange={(event) => setRelief({ ...relief, name: event.target.value })}
                    className={FIELD}
                  />
                </label>
              </div>
            )}
            {(action.at("relief.idNo") ?? action.at("relief")) && (
              <div className="text-xs text-rose-700">
                {action.at("relief.idNo") ?? action.at("relief")}
              </div>
            )}
            {relief && !management && reliefOnFile && relief.kind === reliefOnFile.kind && relief.idNo === reliefOnFile.idNo && (
              <span className="text-[11px] font-medium text-emerald-700">
                Their ID number is from their order {reliefOnFile.from}: change it if they show another.
              </span>
            )}
            {relief && (
              <span className="text-[11px] text-slate-500">
                {management
                  ? "As the MedRep placed it. "
                  : ""}
                Every paid medicine at its patient price without VAT and 20% off, or its promo
                without VAT when lower (never both).{" "}
                {customer.data?.papers.some((paper) => paper.kind === "senior_id")
                  ? "Their ID's photo is on their file: Management checks it."
                  : "Attach a photo of their ID under Papers: Management checks it."}
              </span>
            )}
          </div>
        ) : null}
          {/* Their PO number: asked on an order with their PO, never on a patient's own (19 Nov). */}
          {orderType === "po" && (
            <label data-need="Their PO number" className="flex max-w-md flex-col gap-1">
              <Label
                text={picked?.kind === "hospital" ? "Hospital PO number" : "Customer's PO number"}
                needed={orderType === "po"}
              />
              <input
                value={customerPo}
                onChange={(event) => setCustomerPo(event.target.value)}
                className={FIELD}
              />
              {orderType === "po" && <span className={HELP}>As on their PO: it goes on the invoice. Attach the PO under Documents.</span>}
            </label>
          )}
          {!orderType && (
            <span className="text-[12px] text-amber-700">Pick the order type: the papers it needs follow.</span>
          )}
        </div>
        )}
      {/* The customer first, then the medicines at that customer's price (12 Dec, the developer). */}
      {(
      <>
      {/* 3 · Medicines: price from Inventory by the buyer's kind, VAT shown (the hub's third part) */}
      <Part
        number={3}
        title="Medicines"
      >
          <datalist id="promo-kinds">
            {["Buy 1 Take 1", "Buy 2 Take 1", "Buy 10 Take 1", "Sample", "Promo"].map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>

        {askingMedicine && catalogue.data && (
          <MedicineRequestDialog
            catalogue={catalogue.data}
            start={{ id: 0, name: findMedicine.trim(), strength: null }}
            onClose={() => {
              setAskingMedicine(false);
              setFindMedicine("");
            }}
          />
        )}
        {action.at("items") && <div className="text-xs text-rose-700">{action.at("items")}</div>}
        <div>
        <div aria-hidden="true" className={`hidden gap-x-3 border-b border-slate-200 pb-1.5 text-[11px] font-semibold tracking-wide text-slate-500 uppercase sm:grid ${LINE_GRID}`}>
          <span>Medicine</span>
          <span>Price</span>
          <span className="text-center">Qty</span>
          <span className="text-right">Total</span>
          <span />
        </div>
        <ul className="divide-y divide-slate-200 border-b border-slate-200">
        {lines.length === 0 && (
          <li className="py-4 text-[13px] text-slate-500">No medicines yet. Find one below to add it.</li>
        )}
        {lines.map((line, index) => {
          const row = byId.get(line.medicineId);
          if (!row) return null;
          // A medicine with a Buy X Take Y running: its free pieces come by themselves (below).
          if (line.free && offerTakes(line.medicineId)) return null;
          if (line.free)
            return (
              <li key={line.key} className="flex flex-col gap-2 bg-emerald-50/70 px-3 py-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="mr-2 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                      Free
                    </span>
                    <span className="text-sm font-semibold text-slate-900">
                      {medicineLabel(row.name, row.strength)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-sm font-semibold text-emerald-800 tabular-nums">₱0</span>
                    <button
                      type="button"
                      aria-label={`Remove the free ${row.name}`}
                      onClick={() =>
                        setLines((all) => all.filter((other) => other.key !== line.key))
                      }
                      className="grid size-7 place-items-center rounded-md text-slate-400 hover:bg-white hover:text-slate-700"
                    >
                      <span aria-hidden="true">×</span>
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-end gap-3">
                  <label className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className={FIELD_LABEL}>Promo</span>
                    <input
                      list="promo-kinds"
                      value={line.reason}
                      onChange={(event) => change(line.key, { reason: event.target.value })}
                      className={FIELD}
                      placeholder="e.g. Buy 1 Take 1"
                    />
                  </label>
                  <label className="flex w-28 flex-col gap-1">
                    <span className={FIELD_LABEL}>Free pieces</span>
                    <input
                      inputMode="numeric"
                      value={line.qty}
                      onChange={(event) =>
                        change(line.key, {
                          qty: Math.max(0, Number(event.target.value.replace(/\D/g, "")) || 0),
                        })
                      }
                      className={`${FIELD} text-center font-semibold tabular-nums`}
                    />
                  </label>
                </div>
                {lineError(index, "qty") && (
                  <div className="text-xs text-rose-700">{lineError(index, "qty")}</div>
                )}
              </li>
            );
          const held = stockOf(row.id);
          const short = line.qty > row.free;
          const list = listOf(line);
          const each = eachOf(line);
          const below = line.lower && each < list;
          const option = pricesOf(row).find((item) => item.kind === line.priceKind);
          // A patient's order (not SC/PWD's: the law sets that price) offers "Other price" (decision 11).
          const otherTile = patientPrices && !withRelief;
          return (
            <li key={line.key} className="flex flex-col gap-2 py-3">
              {/* One line per medicine (12 Dec, the developer): name with an "i" for the details on
                  hover, the price, how many, the amount, + Free and remove. */}
              <div className={`grid items-center gap-x-3 gap-y-2 ${LINE_GRID}`}>
                <div className="min-w-0">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-sm font-semibold tracking-tight text-slate-900">
                    {medicineLabel(row.name, row.strength)}
                  </span>
                  <span className="group relative shrink-0">
                    <button
                      type="button"
                      aria-label={`About ${row.name}`}
                      className="grid size-5 place-items-center rounded-full border border-slate-300 text-[11px] font-semibold italic leading-none text-slate-500 hover:border-slate-500 hover:text-slate-800"
                    >
                      i
                    </button>
                    <span
                      role="tooltip"
                      className="pointer-events-none invisible absolute top-6 left-0 z-30 w-72 rounded-lg border border-slate-200 bg-white p-3 text-[12px] leading-snug text-slate-700 opacity-0 shadow-lg transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100"
                    >
                      {row.pack && <span className="block">Pack: {row.pack.toLowerCase()}</span>}
                      {/* VAT as Inventory keeps it, so nobody looks it up by hand (Aryan, 17 Nov). */}
                      <span className="block">{VAT_WORDS[row.vat] ?? row.vat}</span>
                      <span className="block">{row.rx ? "Needs a prescription" : "Over the counter"}</span>
                      <span className="block">
                        {peso(each)} each{inPacks(line.qty, row.packSize) ? ` · ${inPacks(line.qty, row.packSize)}` : ""}
                      </span>
                      {withRelief && (
                        <span className="block">
                          {relief?.kind === "pwd" ? "PWD" : "Senior citizen"} price {peso(each)} (patient price {peso(reliefBase(line))}, no VAT, 20% off)
                        </span>
                      )}
                      {held?.coming && short && <span className="block">More arrive {dayLabel(held.coming.on)}</span>}
                      {/* What Dispatch announced about this medicine (the hub showed it on the items). */}
                      {(stock.data?.news ?? [])
                        .filter((one) => one.medicineId === row.id)
                        .map((one) => (
                          <span key={one.id} className="block">
                            {NEWS_WORDS[one.kind]}
                            {one.message ? `: ${one.message}` : ""} · {one.by}
                          </span>
                        ))}
                    </span>
                  </span>
                  {/* Sellers don't need the shelf's numbers (Aryan, 18 Nov): only when it runs out. */}
                  {short && (
                    <span className="shrink-0 text-[11px] font-semibold text-rose-700">
                      {row.free <= 0 ? "Out of stock" : "Not all in stock"}
                    </span>
                  )}
                </div>
                {row.generic && <div className="truncate text-[11px] text-slate-500">{row.generic}</div>}
                </div>
                {line.priceKind === "bundle" ? (
                  <span className="truncate text-[13px] text-slate-700" title="Its share of the bundle's price, set by Finance">
                    {catalogue.data?.bundles.find((one) => one.id === line.bundleId)?.name ?? "Bundle"} · {peso(eachOf(line))}
                  </span>
                ) : pricesOf(row).length === 0 ? (
                  <span className="text-xs text-rose-700">No price set yet. Ask Management.</span>
                ) : (
                  <select
                    aria-label={`Price of ${row.name}`}
                    value={!withRelief && line.lower ? "__other" : line.priceKind}
                    onChange={(event) => {
                      const value = event.target.value;
                      if (value === "__other")
                        change(line.key, {
                          lower: true,
                          given: otherTile ? line.given || priceText(listOf(line)) : String(list / 100),
                          // A PO's price is mapped against ours (Aryan, 19 Nov); Management decides.
                          ...(orderType === "po" && !otherTile ? { reason: "As on their PO" } : {}),
                        });
                      else change(line.key, { priceKind: value, lower: false, given: "", reason: "", pricePicked: true });
                    }}
                    className="h-10 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-[13px] tabular-nums"
                  >
                    {pricesOf(row).map((item) => (
                      <option key={item.kind} value={item.kind}>
                        {item.label} · {peso(item.amount)}
                      </option>
                    ))}
                    {!withRelief && (
                      <option value="__other">{orderType === "po" && !otherTile ? "Their PO's price…" : "Other price…"}</option>
                    )}
                  </select>
                )}
                {/* + and − move by the pack (29 Nov, the walk's flow ideas: a box of 30 went to 31);
                    below one pack, by a piece. Any number can still be typed. */}
                <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white">
                  <button
                    type="button"
                    aria-label={`One ${row.packSize > 1 ? packWord(row).split(" ")[0] || "pack" : (row.unit ?? "piece")} less of ${row.name}`}
                    onClick={() => (line.bundleId ? bundleSets(line, false) : change(line.key, { qty: packStep(line.qty, row.packSize, false) }))}
                    className="grid size-10 place-items-center text-slate-600 hover:bg-slate-50"
                  >
                    <span aria-hidden="true" className="text-lg leading-none">−</span>
                  </button>
                  <input
                    aria-label={`How many ${row.unit ?? "pieces"} of ${row.name}`}
                    inputMode="numeric"
                    value={line.qty}
                    // A bundle's pieces go by whole sets (− and +).
                    readOnly={Boolean(line.bundleId)}
                    onChange={(event) =>
                      change(line.key, {
                        qty: Math.max(0, Number(event.target.value.replace(/\D/g, "")) || 0),
                      })
                    }
                    className="w-14 border-0 bg-transparent text-center text-sm font-semibold text-slate-900 tabular-nums focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label={`One ${row.packSize > 1 ? packWord(row).split(" ")[0] || "pack" : (row.unit ?? "piece")} more of ${row.name}`}
                    onClick={() => (line.bundleId ? bundleSets(line, true) : change(line.key, { qty: packStep(line.qty, row.packSize, true) }))}
                    className="grid size-10 place-items-center text-slate-600 hover:bg-slate-50"
                  >
                    <span aria-hidden="true" className="text-lg leading-none">+</span>
                  </button>
                </div>
                <span className="text-right text-sm font-semibold text-slate-900 tabular-nums">
                  {peso(lineAmount(line.qty, each))}
                </span>
                <div className="flex items-center justify-end gap-1">
                <button
                  type="button"
                  aria-label={line.bundleId ? `Remove the bundle with ${row.name}` : `Remove ${row.name}`}
                  onClick={() =>
                    setLines((all) =>
                      all.filter((other) => (line.bundleId ? other.bundleId !== line.bundleId : other.key !== line.key)),
                    )
                  }
                  className="grid size-8 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <span aria-hidden="true">×</span>
                </button>
                </div>
              </div>
              {lineError(index, "priceKind") && (
                <div className="text-xs text-rose-700">{lineError(index, "priceKind")}</div>
              )}
              {lineError(index, "qty") && (
                <div className="text-xs text-rose-700">{lineError(index, "qty")}</div>
              )}

              {!withRelief && line.lower && (
                <div data-need={line.reason.trim() ? undefined : "Why the price is different"} className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-amber-900">
                      {otherTile
                        ? `Other price · the patient's price is ${peso(list)}`
                        : (
                          <>
                            {orderType === "po" ? "Their PO's price against " : "Giving another price than "}
                            {option ? `the ${option.label.toLowerCase()} price` : "these"}
                          </>
                        )}
                    </span>
                    <button
                      type="button"
                      onClick={() => change(line.key, { lower: false, given: "", reason: "" })}
                      className="text-[11px] font-medium text-amber-800 hover:underline"
                    >
                      {otherTile ? "Use the patient's price" : "Use the price"}
                    </button>
                  </div>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-amber-900">
                      {orderType === "po" ? "Their PO price (₱ each)" : otherTile ? "The patient pays (₱ each)" : "You gave it at (₱ each)"}
                    </span>
                    <input
                      inputMode="decimal"
                      value={line.given}
                      onChange={(event) => {
                        // Up to 6 decimals, as the old hub's price box.
                        if (/^[\d,]*\.?\d{0,6}$/.test(event.target.value.replace(/[₱\s]/g, ""))) change(line.key, { given: event.target.value });
                      }}
                      className={FIELD}
                    />
                  </label>
                  {lineError(index, "unitPrice") && (
                    <div className="text-xs text-rose-700">{lineError(index, "unitPrice")}</div>
                  )}
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-amber-900">{otherTile ? "Why (needed)" : "Why"}</span>
                    <input
                      value={line.reason}
                      onChange={(event) => change(line.key, { reason: event.target.value })}
                      className={FIELD}
                      placeholder={otherTile ? "e.g. the price the doctor promised the patient" : "e.g. Hospital asked to match their last order"}
                    />
                  </label>
                  {lineError(index, "reason") && (
                    <div className="text-xs text-rose-700">{lineError(index, "reason")}</div>
                  )}
                  {below && (
                    <div className="text-xs text-amber-900">
                      {peso(list - each)} below the {option?.label.toLowerCase()} price (
                      {((100 * (list - each)) / list).toFixed(1)}%). Management decides.
                    </div>
                  )}
                  {line.lower && each > list && (
                    <div className="text-xs text-amber-900">
                      {peso(each - list)} above the {option?.label.toLowerCase()} price. Management
                      sees it.
                    </div>
                  )}
                </div>
              )}
              {offerTakes(line.medicineId) && (
                // The hub's "🎁 Buy 1 Take 1 · +N free": added by the system, as the offer gives it.
                <div className="flex items-center gap-2 rounded-lg bg-good-tint px-3 py-2 text-xs font-semibold text-good">
                  <Gift className="size-4 shrink-0" aria-hidden="true" />
                  {offerTakes(line.medicineId)?.name} · +{count(offerFree(line))} free, added by itself
                  {offerFree(line) === 0
                    ? ` (from ${count(offerTakes(line.medicineId)?.buy ?? 1)} bought)`
                    : ""}
                </div>
              )}
            </li>
          );
        })}
        </ul>
        {/* The lines as an invoice, as ovio's quotation sets them out, and the search under them, so
            each medicine found is added at the foot of the list (12 Dec, the developer). */}
        <div data-need="At least one medicine">
        <MedicineFinder
          id="order-medicine"
          buyer={(patientPrices ? "patient" : picked ? USUAL[picked.kind] : (divisionKinds?.[0] ?? "patient")) as BuyerType}
          division={divisionKinds ? { name: pickedDivision, kinds: divisionKinds } : null}
          catalogue={{ ...catalogue.data, rows: medicines }}
          taken={lines.map((line) => line.medicineId)}
          takenWhy="Already on the order"
          onPick={addMedicine}
          missing={(text) => (
            // Not in our list: ask Inventory for it, so it can be bought in (the order waits).
            <span className="flex items-center justify-between gap-3">
              <span>"{text}" isn't in our list.</span>
              <button
                type="button"
                onClick={() => {
                  setFindMedicine(text);
                  setAskingMedicine(true);
                }}
                className="shrink-0 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark"
              >
                Ask Inventory for it
              </button>
            </span>
          )}
        />
        </div>
        {/* Finance's bundles for this Division (12 Dec, as ovio has them): one press adds the set. */}
        {bundlesHere.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[12px] font-semibold text-slate-600">Bundles for {pickedDivision || "this order"}:</span>
            {bundlesHere.map((bundle) => (
              <button
                key={bundle.id}
                type="button"
                onClick={() => addBundle(bundle)}
                title={bundle.items.map((item) => `${item.qty} × ${byId.get(item.medicineId)?.name ?? "a medicine"}`).join(", ")}
                className="rounded-full border border-slate-300 bg-white px-2.5 py-1 text-[12px] font-medium text-slate-800 hover:border-slate-500"
              >
                + {bundle.name} · {peso(bundle.price)}
              </button>
            ))}
          </div>
        )}
        </div>
        {/* "Next refill" (Aryan, 29 Nov: "in the Online desk the refill was asked right when making
            the order; keep it manual in the MedRep's order too"): the case's own question, in its
            words, empty until the seller types it. Optional. */}
        {refillAsked && shown("nextRefill") && (
          <div className={`${BOX} flex flex-col gap-3`}>
            <div>
              <div className="text-[13px] font-semibold text-slate-900">
                Next refill <span className="font-normal text-slate-500">(optional)</span>
              </div>
              <div className="mt-0.5 text-[12px] text-slate-600">When do their medicines run out? Ask them, or count the tablets.</div>
            </div>
            {/* The quick gaps as one control, the day beside it at the same height. */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <span className="text-[13px] font-medium text-slate-700">In</span>
                <div role="group" aria-label="Next refill in" className="grid h-11 grid-cols-4 overflow-hidden rounded-lg border border-slate-300">
                  {REFILL_DAYS.map((days) => {
                    const day = plusDays(manilaToday(), days);
                    const on = refillOn === day;
                    return (
                      <button
                        key={days}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setRefillOn(day)}
                        className={`border-l border-slate-300 text-[13px] font-semibold first:border-l-0 ${on ? "bg-slate-900 text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`}
                      >
                        {days} days
                      </button>
                    );
                  })}
                </div>
              </div>
              <label className="flex flex-col gap-1">
                <span className="flex items-center justify-between text-[13px] font-medium text-slate-700">
                  Or on a day
                  {refillOn && (
                    <button
                      type="button"
                      onClick={(event) => {
                        event.preventDefault();
                        setRefillOn("");
                        setRefillNote("");
                      }}
                      className="text-[12px] font-medium text-slate-500 hover:text-slate-900 hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </span>
                <input
                  type="date"
                  aria-label="Next refill day"
                  className={FIELD}
                  min={manilaToday()}
                  value={refillOn}
                  onChange={(event) => setRefillOn(event.target.value)}
                />
              </label>
            </div>
            {action.at("nextRefill.on") && <div className="text-xs text-rose-700">{action.at("nextRefill.on")}</div>}
            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-medium text-slate-700">Note</span>
              <input
                className={FIELD}
                aria-label="Next refill note"
                placeholder="e.g. 30 tablets, 1 a day"
                maxLength={200}
                value={refillNote}
                onChange={(event) => setRefillNote(event.target.value)}
              />
            </label>
            <div className={HELP}>
              {refillOn
                ? `Their next refill: ${dayLabel(refillOn)}. It is kept on ${picked?.name ?? "the customer"} once the order is placed, and shows on your refills.`
                : "Set it and it shows on your refills, their page and My doctors."}
            </div>
          </div>
        )}
      </Part>
      </>
      )}
        <div className="grid grid-cols-1 gap-x-3 gap-y-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
          {/* Handed to PAP and picked up: no delivery part; payment, the doctor and the remarks stay. */}
          {(!handsToPap || fulfilment === "deliver") && (
          <>
          <SubHead icon={Truck}>Delivery</SubHead>
          <label className="flex flex-col gap-1 sm:col-span-2">
            <Label text="Delivery address" needed={asked("deliveryAddress")} />
            <textarea
              rows={2}
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              className={`${FIELD} h-auto py-2`}
              placeholder="Filled from the customer: change it if it goes elsewhere"
            />
            {townOnlyAddress && (
              <span className="text-[12px] text-amber-800">Only the town: add the house number, street and barangay, so the courier finds them.</span>
            )}
          </label>
          {shown("receiver") && (
          <label className="flex flex-col gap-1">
            <Label text="Receiver name" needed={asked("receiver")} />
            <input
              value={receiver}
              onChange={(event) => setReceiver(event.target.value)}
              className={FIELD}
            />
          </label>
          )}
          {shown("receiverPhone") && (
          <label className="flex flex-col gap-1">
            <Label text="Receiver contact no." needed={asked("receiverPhone")} />
            <PhoneInput aria-label="Receiver contact no." value={receiverPhone} onValue={setReceiverPhone} className={FIELD} />
          </label>
          )}
          </>
          )}
          <SubHead icon={CalendarClock}>Payment and timing</SubHead>
          <div className="flex flex-col gap-1" hidden={!shown("paymentTerm")}>
            <Label text="Payment terms" needed={asked("paymentTerm")} />
            {/* Any terms the customer agreed (Aryan, 18 Nov: "30, 45, 60 days, three months, a
                date"): the usual list, any number of days, or a particular date. */}
            <select
              aria-label="Payment terms"
              value={termMode === "list" ? paymentTerm : termMode}
              onChange={(event) => {
                const value = event.target.value;
                if (value === "__days" || value === "__date") {
                  setTermMode(value);
                  setPaymentTerm("");
                } else {
                  setTermMode("list");
                  setPaymentTerm(value);
                }
              }}
              className={SELECT}
            >
              {/* Left empty, the order goes on the customer's file's terms: said as theirs (29 Nov,
                  the walk: "Usual: Pays in advance" read as his usual, while his last order was COD). */}
              <option value="">
                {picked ? (letterPatient ? `${terms}: their own order, not the letter's` : `As on their file: ${terms}`) : "-- Not set --"}
              </option>
              {/* His few usual terms first (29 Nov, the walk's flow ideas: a long scroll each time):
                  the customer's last order's and the ones he uses most; then every term. */}
              {usualTerms.length > 0 && (
                <optgroup label="Your usual">
                  {usualTerms.map((name) => (
                    <option key={`usual-${name}`} value={name}>
                      {name}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label={usualTerms.length > 0 ? "Every term" : "Terms"}>
                {termChoices.filter((name) => !usualTerms.includes(name)).map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </optgroup>
              {termMode === "list" &&
                paymentTerm &&
                !termChoices.includes(paymentTerm) &&
                !usualTerms.includes(paymentTerm) && <option value={paymentTerm}>{paymentTerm}</option>}
              <option value="__days">Other: number of days…</option>
              <option value="__date">By a date…</option>
            </select>
            {termMode === "__days" && (
              <label className="flex items-center gap-2 text-[13px] text-slate-600">
                <input
                  aria-label="Days to pay"
                  inputMode="numeric"
                  value={paymentTerm.replace(/\D/g, "")}
                  onChange={(event) => {
                    const n = event.target.value.replace(/\D/g, "").slice(0, 3);
                    setPaymentTerm(n ? `${n} days` : "");
                  }}
                  placeholder="e.g. 75"
                  className={`${FIELD} w-24`}
                />
                days after delivery
              </label>
            )}
            {termMode === "__date" && (
              <label className="flex items-center gap-2 text-[13px] text-slate-600">
                Pays by
                <input
                  aria-label="Pays by"
                  type="date"
                  min={manilaToday()}
                  value={paymentTerm.startsWith("Pays by ") ? paymentTerm.slice(8) : ""}
                  onChange={(event) => setPaymentTerm(event.target.value ? `Pays by ${event.target.value}` : "")}
                  className={`${FIELD} w-44`}
                />
              </label>
            )}
            <TermPreview
              term={paymentTerm || (picked ? terms : "")}
              total={total}
              delivery={expectedOn}
              empty={lines.length === 0}
            />
            {/* Paid before delivery: its proof right here, under the terms that ask for it. */}
            {(paysFirst || Boolean(papers.payment_proof) || onFile.has("payment_proof")) && !management && (
              <div className="mt-1 flex flex-col rounded-xl border border-slate-200 bg-white">{renderPaper(proofPaper)}</div>
            )}
            {filledFrom && (
              <span className={HELP}>
                Filled from their last order, {filledFrom.code} ({dayLabel(filledFrom.on)}): {filledFrom.what.join(", ")}.
                Change any.
              </span>
            )}
          </div>
          <label className="flex flex-col gap-1">
            <Label text="Source" needed={asked("source")} />
            <select
              value={source}
              onChange={(event) => pickSource(event.target.value)}
              className={SELECT}
            >
              <option value="">-- Pick the source --</option>
              {glSources.length > 0 && (
                <optgroup label="Guarantee letter: an agency pays">
                  {glSources.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </optgroup>
              )}
              {pickedDivision === "RX Business" ? (
                // The doctor's two ways first, in the words of Javed's screens (28 Nov, PLAN 31); every
                // other source still one pick away.
                <>
                  <optgroup label="The doctor's two ways">
                    {DOCTOR_WAYS.map(([name, words]) => (
                      <option key={name} value={name}>
                        {words}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Other sources">
                    {otherSources.filter((name) => !DOCTOR_WAYS.some(([way]) => way === name)).map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </optgroup>
                </>
              ) : glSources.length > 0 ? (
                <optgroup label="Other sources">
                  {otherSources.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </optgroup>
              ) : (
                otherSources.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))
              )}
            </select>
            {action.at("source") && <span className="text-xs text-rose-700">{action.at("source")}</span>}
          </label>
          {/* A guarantee letter's order (its agency is the Source above): the Sub-division and
              Headquarter become Telesales, and the letter's number and amount when it is in. */}
          {pap && !handsToPap && (
          <div className="flex flex-col gap-1.5 rounded-lg border border-slate-300 px-4 py-3 sm:col-span-2">
            <div className="text-[13px] font-semibold text-slate-900">Guarantee letter</div>
            <span className={HELP}>
              {/* Its HQ as the order shows it (PLAN 293: the seller's own, TAFT), not "Telesales". */}
              Sub-division {rule?.sub ?? "Telesales"} · Headquarter {shownHq || "Telesales"}; attach the guarantee letter under Documents.
            </span>
            {/* The agency writes on the letter what it pays for our quotation (Aryan, 19 Nov): typed
                here when the letter is already in, else on the order when it comes. */}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <Label text="Letter number (when it is in)" />
                <input value={glNumber} onChange={(event) => setGlNumber(event.target.value)} className={FIELD} />
              </label>
              <label className="flex flex-col gap-1">
                <Label text="Amount on the letter, ₱ (when it is in)" />
                <input
                  inputMode="decimal"
                  value={glAmount}
                  onChange={(event) => setGlAmount(event.target.value)}
                  className={FIELD}
                  placeholder="What the agency approves"
                />
              </label>
            </div>
          </div>
        )}
          {handsToPap && (
          <div className="sm:col-span-2">
        <PapHandoffFields
          showAgency={!AGENCY_OF_SOURCE[source]}
          agency={glAgency}
          onAgency={setGlAgency}
          number={glNumber}
          onNumber={setGlNumber}
          date={glDate}
          onDate={setGlDate}
          amount={glAmount}
          onAmount={setGlAmount}
          cash={cashAdded}
          onCash={setCashAdded}
          fulfilment={fulfilment}
          onFulfilment={setFulfilment}
        />
          </div>
          )}
          {shown("expectedOn") && (
          <label className="flex flex-col gap-1">
            <Label text="Date needed" needed={asked("expectedOn")} />
            <input
              type="date"
              value={expectedOn}
              min={manilaToday()}
              onChange={(event) => setExpectedOn(event.target.value)}
              className={FIELD}
            />
            {action.at("expectedOn") && (
              <span className="text-xs text-rose-700">{action.at("expectedOn")}</span>
            )}
          </label>
          )}
          <SubHead icon={Stethoscope}>Doctor and remarks</SubHead>
          <div className="sm:col-span-2 flex flex-col gap-1">
            {doctor && <Label text={source === REFERRAL_SOURCE ? "Doctor who sent them" : "Doctor (if any)"} needed={source === REFERRAL_SOURCE} />}
            {doctor ? (
              <div className="flex items-center justify-between gap-2 rounded-[10px] border border-slate-200 bg-slate-50 px-3 py-2 text-[13px]">
                <span className="font-medium text-slate-900">{doctor.name}</span>
                <button
                  type="button"
                  aria-label="Take the doctor off"
                  onClick={() => setDoctor(null)}
                  className="grid size-6 place-items-center rounded text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                >
                  <span aria-hidden="true">×</span>
                </button>
              </div>
            ) : (
              // One box like the customer's (12 Dec, the developer): the doctors at a hospital or the
              // matches drop down, and the last line adds the name typed as a new doctor.
              <CustomerCombo
                noun="doctor"
                label={source === REFERRAL_SOURCE ? "Doctor who sent them" : "Doctor (if any)"}
                needed={source === REFERRAL_SOURCE}
                placeholder="Type the doctor's name or PRC number"
                recentHeading="Doctors at this hospital"
                find={findDoctor}
                onFind={setFindDoctor}
                rows={(findDoctor.trim() ? (doctors.data?.rows ?? []) : (customer.data?.doctors ?? [])).slice(0, 8)}
                line={(row) => [(row as { specialty?: string | null }).specialty, codeOf(row)].filter(Boolean).join(" · ")}
                kindLabel={() => undefined}
                loading={doctors.isFetching}
                otherKinds={0}
                onEveryKind={() => {}}
                canAdd={canAddDoctor}
                onPick={(id) => {
                  const row = [...(doctors.data?.rows ?? []), ...(customer.data?.doctors ?? [])].find((one) => one.id === id);
                  if (row) setDoctor({ id: row.id, name: row.name });
                  setFindDoctor("");
                }}
                onAdd={() => setAddingDoctor(true)}
              />
            )}
            {action.at("doctorId") && (
              <span className="text-xs text-rose-700">{action.at("doctorId")}</span>
            )}
            {doctor && me?.role !== "online" && <DoctorHqPick hqs={doctorHqs.data?.hqs ?? []} picked={doctorAreaId} onPick={setDoctorAreaId} />}
            {/* A referral names its doctor (Aryan, 28 Nov, PLAN 31): it counts on the HQ's doctor list. */}
            {source === REFERRAL_SOURCE && !doctor && !action.at("doctorId") && (
              <span className="text-xs text-amber-700">A referral order names the doctor who sent them.</span>
            )}
          </div>
          {shown("note") && (
          <label className="sm:col-span-2 flex flex-col gap-1">
            <Label text="Customer remarks" needed={asked("note")} />
            <textarea
              rows={2}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className={`${FIELD} h-auto py-2`}
              placeholder="What the customer asked, anything Management should know"
            />
          </label>
          )}
        </div>
      </Part>

      <Part
        number={1}
        title="General"
      >
        {/* Whose order it is, first (28 Nov, Aryan's "Yes, start"): a lead or head sets the person
            before anything else and the Division and HQ below follow at once; it was asked in
            part 2 only once a customer was picked, so he scrolled down for it and back up. Left
            alone it still becomes the customer's own MedRep once the customer is picked, as before;
            from a person's page (?for=) it starts as theirs. A MedRep's starts as their own and can be a
            colleague's they cover (9 Dec, as the old hub). */}
        {/* One row: whose order, the Division, its Sub-division and the HQ (9 Dec: no field alone on
            a whole row); what "whose" means under the row, so the fields stay level. */}
        {/* The order's Division: the sales tracker's eight channels (Aryan, 19 Nov: "we have 8
            channels"), their own marked, any other one pick away; the sub-division, the order
            types, the customer list and the papers follow it. */}
        <div
          className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${
            [
              "",
              "",
              "lg:grid-cols-2",
              "lg:grid-cols-3",
              "lg:grid-cols-4",
            ][(forWhom.data?.can && !fixId ? 1 : 0) + 2 + (noSub ? 0 : 1)]
          }`}
        >
          {forWhom.data?.can && !fixId && (
            <label className="flex flex-col gap-1">
              <Label text="Whose order is it?" />
            <select
              aria-label="Whose order is it?"
              value={medrepId ?? ""}
              onChange={(event) => {
                setMedrepTouched(true);
                setMedrepId(event.target.value ? Number(event.target.value) : null);
              }}
              className={SELECT}
            >
              <option value="">{me?.role === "medrep" ? "Mine" : "Mine (no MedRep: an empty seat's customer)"}</option>
              {forWhom.data.medreps.map((rep) => (
                <option key={rep.id} value={rep.id}>
                  {rep.name}
                  {rep.login ? ` · ${rep.login}` : ""}
                  {/* Their HQ as the map names it, as the part's header does (never the Zoho-era "RX | TAFT"). */}
                  {rep.area ? ` · ${hqName(rep.area, rep.name)}` : ""}
                  {rep.id === forWhom.data?.suggested ? " (this customer's MedRep)" : ""}
                </option>
              ))}
            </select>
            </label>
          )}
          <label className="flex flex-col gap-1">
            <Label text="Division" needed />
            {pickedAssignment && assignments.length > 1 ? (
              // Several held: only those, searchable; the Sub-division follows the pick.
              <AssignmentPicker
                options={assignments}
                value={assignmentKey(pickedAssignment)}
                className={FIELD}
                onPick={(one) => {
                  setDivision(one.division);
                  setSubDivision(one.subDivision);
                  setHeadquarter(null);
                  if (orderType === "gl" && !PAP_DIVISIONS.includes(one.division)) setOrderType(null);
                }}
              />
            ) : lockedDivisions && (assignments.length === 1 || ownDivisions.length === 1) ? (
              // The account's own, as it is: another Division's order comes from that Division's account.
              <div className={FIXED} title="Your account's Division. For another Division, switch to an account of that Division.">
                {pickedDivision}
                {fixId ? "" : forRep ? " · theirs" : " · yours"}
              </div>
            ) : (
              <select
                aria-label="Division"
                value={pickedDivision}
                disabled={Boolean(fixId)}
                onChange={(event) => event.target.value && divisionPicked(event.target.value)}
                className={SELECT}
              >
                {!pickedDivision && <option value="">-- Pick the Division --</option>}
                {(lockedDivisions ? ownDivisions : DIVISIONS).map((name) => (
                  <option key={name} value={name}>
                    {name}
                    {ownChips.includes(name) ? (forRep ? " · theirs" : " · yours") : ""}
                  </option>
                ))}
              </select>
            )}
          </label>
            {!noSub && (
            <label className="flex flex-col gap-1">
              <Label text="Sub-division" />
              {rule?.sub ? (
                // Fixed by the Division (the hub's rule).
                <div className={FIXED}>{rule.sub}</div>
              ) : accountSub ? (
                // The account's own.
                <div className={FIXED} title="Your account's Sub-division.">
                  {accountSub}
                </div>
              ) : rule?.subOptions ? (
                <select value={sentSub} onChange={(event) => setSubDivision(event.target.value)} className={SELECT}>
                  <option value="">-- Not set --</option>
                  {rule.subOptions.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              ) : (SUB_DIVISIONS[pickedDivision] ?? []).length > 0 ? (
                <select
                  value={pickedSubDivision}
                  onChange={(event) => setSubDivision(event.target.value)}
                  className={SELECT}
                >
                  <option value="">-- Not set --</option>
                  {[
                    ...(pickedSubDivision &&
                    !(SUB_DIVISIONS[pickedDivision] ?? []).includes(pickedSubDivision)
                      ? [pickedSubDivision]
                      : []),
                    ...(SUB_DIVISIONS[pickedDivision] ?? []),
                  ].map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  value={pickedSubDivision}
                  onChange={(event) => setSubDivision(event.target.value.toUpperCase())}
                  className={FIELD}
                  placeholder="The area within the Division"
                />
              )}
            </label>
            )}
            <label className="flex flex-col gap-1">
              <Label text="Headquarter" />
              {doctorHqShown ? (
                // An order through a doctor counts for his HQ's person, whoever takes it (30 Nov):
                // the box says so, as the server records it (4 Dec, the team's feedback: the box
                // offered every place, or a blank to type in).
                <div className={FIXED} title="The doctor's HQ: the order counts for its person.">
                  {doctorHqShown}
                </div>
              ) : ownHq ? (
                // The MedRep's own HQ: it follows where the head puts them (Headquarters).
                <div className={FIXED} title={forRep ? "Their HQ: the order counts for it." : "Your HQ: the order counts for it."}>
                  {ownHq}
                  {forRep ? " · theirs" : " · yours"}
                </div>
              ) : rule?.hqOptions ? (
                <select value={shownHq} onChange={(event) => setHeadquarter(event.target.value)} className={SELECT}>
                  <option value="">-- Pick the location --</option>
                  {[...(shownHq && !rule.hqOptions.includes(shownHq) ? [shownHq] : []), ...rule.hqOptions].map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              ) : rxDivision ? (
                // A prescription Division's HQ is a seat's, never typed (4 Dec, the team's feedback:
                // "exclusive to the MedRep's area"): a lead picks whose order it is above and their
                // HQ follows; a seat with none yet waits for its head to give it one.
                <div className={`${FIXED} text-slate-500`}>
                  {forWhom.data?.can ? "Pick whose order it is: their HQ follows" : "Your seat has no HQ yet"}
                </div>
              ) : (
                <input
                  value={shownHq}
                  onChange={(event) => setHeadquarter(event.target.value.toUpperCase())}
                  className={FIELD}
                  placeholder="Optional"
                />
              )}
            </label>
        </div>
        {forWhom.data?.can && !fixId && (
          <span className={HELP}>
              {medrepId
                ? "For a colleague: it counts for their sales and target. You stay on it as who raised it, and you both see it."
                : me?.role === "medrep"
                  ? "Covering a colleague? Pick them: the order becomes theirs."
                  : "The order counts for this MedRep's sales and target, and they follow it like their own."}
          </span>
        )}
        {!pickedDivision && (
          <span className="text-[12px] text-amber-700">Pick the Division this order counts for.</span>
        )}
        {pickedDivision && ownChips.length > 0 && !ownChips.includes(pickedDivision) && (
          <span className={HELP}>
            Another Division's order: its fields and papers are {pickedDivision}'s; it still counts for{" "}
            {forRep ? "them" : "you"} and goes to {forRep ? "their" : "your"} own team lead and head.
          </span>
        )}
      </Part>


      {(
      <>

      {/* 4 · Documents: proof of payment or why not, the prescription, the customer's papers */}
      <Part number={4} title="Documents">
        {!fixId && !management && lacks.length > 0 && (
          <CustomerFill lacks={lacks} fill={fill} onFill={setFill} papers={fillPapers} onPaper={setFillPapers} />
        )}
        {/* For one patient through a hospital or a doctor: a patient's type for that customer
            (19 Nov), so only the patient's name is asked. */}
        {patientOrder && (
          <div data-need="The patient's name" className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3">
            <span className="text-[13px] font-semibold text-slate-900">For one patient</span>
            <input
              aria-label="The patient's name"
              value={patientName}
              onChange={(event) => setPatientName(event.target.value)}
              placeholder="The patient's name"
              className={`${FIELD} min-w-48 flex-1`}
            />
            <span className="w-full text-[11px] text-slate-500">
              Add the prescription and the patient's ID below: Management checks them.
            </span>
          </div>
        )}
        {/* No prescription yet on a prescription Division's order: why (the hub's "No prescription?
            Say why"); Management reads it with the papers. */}
        {rxDivision && !forPatient && !papers.prescription && !onFile.has("prescription") && (
          <label className="flex flex-col gap-1 rounded-2xl border border-amber-200 bg-amber-50/60 px-4 py-3">
            <span className="text-[13px] font-semibold text-amber-900">No prescription? Say why</span>
            <textarea
              value={noRxReason}
              onChange={(event) => setNoRxReason(event.target.value)}
              rows={2}
              className={FIELD}
              placeholder="e.g. The doctor sends it before delivery / The clinic keeps stock for its patients"
            />
          </label>
        )}
        {!morePapers && (
          <button type="button" onClick={() => setMorePapers(true)} className="self-start text-[13px] font-semibold text-emerald-700 hover:underline">
            + Another paper (their PO, licence, prescription…)
          </button>
        )}
        <div className="flex flex-col rounded-2xl border border-slate-200 bg-white empty:hidden">
          {[...PAPERS]
            .sort((a, b) => paperRank(a.kind, forPatient) - paperRank(b.kind, forPatient))
            .filter((paper) =>
              forPatient
                ? // A hospital's or doctor's PO may come with one patient's order; the SC/PWD ID
                  // and the guarantee letter with their own types (19 Nov).
                  (!paper.business || (paper.kind === "po" && patientOrder)) &&
                  (paper.kind !== "senior_id" || seniorOrder || withRelief) &&
                  (paper.kind !== "gl" || orderType === "gl" || !orderType)
                : !paper.patient ||
                  paper.kind === "prescription" ||
                  // The SC/PWD ID, on any order given their price.
                  (paper.kind === "senior_id" && withRelief),
            )
            // Only the papers this order asks for, and those already attached; the others one
            // press away (Aryan, 23 Nov: a short form).
            // A business's paper missing from its file is asked in "The customer's licence and papers"
            // above and kept on its file (12 Dec): not twice.
            .filter((paper) => fixId || management || !theyLack(paper))
            // The proof of payment sits under Payment terms, asked only when the terms pay first.
            .filter((paper) => paper.kind !== "payment_proof")
            .filter(
              (paper) =>
                morePapers ||
                paperAsked(paper.kind) ||
                theyLack(paper) ||
                Boolean(papers[paper.kind]) ||
                onFile.has(paper.kind),
            )
            .map(renderPaper)}
        </div>
      </Part>

      {/* 5 · Review and place: what is missing, then the hub's Confirm window */}
      <Part number={5} title="Review and place">
      {lines.length > 0 && listTotal > total && (
        <div className="flex flex-col gap-1.5 rounded-lg bg-slate-50 px-4 py-3 text-[13px]">
          <div className="flex justify-between">
            <span className="text-slate-500">
              Subtotal, {lines.length} {lines.length === 1 ? "medicine" : "medicines"}
            </span>
            <span className="tabular-nums">{peso(listTotal)}</span>
          </div>
          {listTotal > total && (
            <div className="flex justify-between">
              <span className="text-slate-500">Lower price given</span>
              <span className={`tabular-nums ${LESS}`}>−{peso(listTotal - total)}</span>
            </div>
          )}
          <div className="flex justify-between">
            <span className="text-slate-500">VAT</span>
            <span>Included in the prices</span>
          </div>
          <div className="mt-1 flex justify-between border-t border-slate-100 pt-2 font-semibold">
            <span>Total</span>
            <span className="text-base tabular-nums">{peso(total)}</span>
          </div>
        </div>
      )}

      {picked && lines.length > 0 && warnings.length > 0 && (
        <Notice
          icon={TriangleAlert}
          title={warnings.map((warning) => (
            <span key={warning} className="block">
              {warning}. Management sees this.
            </span>
          ))}
        />
      )}

      {fixId && (
        <section data-need="Your answer to Management" className="flex flex-col gap-2 rounded-2xl border border-slate-200/90 bg-white p-4">
          <label htmlFor="answer" className="text-sm font-semibold text-slate-900">
            {management ? "Why you changed it (the MedRep is told)" : "Your answer to Management"}
          </label>
          <textarea
            id="answer"
            required
            value={answer}
            onChange={(event) => setAnswer(event.target.value)}
            placeholder={
              management
                ? "Only 20 in stock; price as agreed with the hospital"
                : "What you changed, or why it is right as it is"
            }
            className={`${FIELD} min-h-20 py-2`}
            aria-invalid={Boolean(action.at("answer"))}
          />
          {action.at("answer") && (
            <span className="text-xs font-medium text-rose-700">{action.at("answer")}</span>
          )}
        </section>
      )}

      {action.problem && !action.problem.field && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800"
        >
          {action.problem.message}
        </div>
      )}
      {/* Once placing was tried: how many fields are marked, and only what has no field to mark (a
          rule, or a field not on the screen) is named. */}
      {(() => {
        const named = tried ? unplaced : missing.filter((item) => item.startsWith("Rule: "));
        const count = tried && missing.length ? marked : 0;
        if (!count && !named.length) return null;
        return (
          <div role="alert" className="rounded-lg border border-bad/30 bg-bad-tint px-3 py-2 text-[13px] text-bad">
            {count > 0 && (
              <div className="font-medium">
                {count === 1
                  ? "1 field still needs filling. It's marked in red above."
                  : `${count} fields still need filling. They're marked in red above.`}
              </div>
            )}
            {named.length > 0 && <div>{named.map((item) => item.replace(/^Rule: /, "")).join(" · ")}</div>}
          </div>
        );
      })()}
      {missing.length === 0 && (
        !management && (
          <div className="flex items-center gap-2 text-[13px] text-good">
            <Check className="size-4" aria-hidden="true" /> Everything needed is filled. Place it to
            see the summary first.
          </div>
        )
      )}
      </Part>

      {/* The button alone at the bottom right, a normal size (11 Dec, the developer): no total and
          no count beside it; each part's heading says what is left. */}
      <div className="flex justify-end pt-1">
        <button
          type="submit"
          disabled={action.busy}
          className="h-10 rounded-lg bg-brand px-6 text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-50"
        >
          {action.busy
            ? fixId
              ? "Saving…"
              : "Placing…"
            : management
              ? "Save the changes"
              : fixId
                ? "Send to Management"
                : papPatient
                  ? "Start a PAP case"
                  : handsToPap
                    ? "Hand to PAP"
                    : "Place order"}
        </button>
      </div>

      </>
      )}
      </div>

      {asking !== null && picked && asking === picked.id && (
        <Dialog title={picked.name} sub={usual.data?.last ? `Ordered before · last ${usual.data.last.code}, ${dayLabel(usual.data.last.placedOn)}` : undefined} onClose={() => setAsking(null)} small>
          <div className="flex flex-col gap-3 text-[13px] text-slate-800">
            {picked.owed > 0 && (
              <div className="rounded-lg border border-slate-900 px-3 py-2">
                <div className="font-semibold text-slate-900">They have unpaid orders: {peso(picked.owed)} owed</div>
                {picked.overdue > 0 && (
                  <div>
                    {peso(picked.overdue)} past due, the oldest {picked.overdueDays} {picked.overdueDays === 1 ? "day" : "days"} late.
                  </div>
                )}
                <div className="text-slate-600">Management sees it before approving: collect first if you can.</div>
              </div>
            )}
            {usual.data?.last && usual.data.last.items.length > 0 && lines.length === 0 && (
              <div>
                <div className="font-semibold text-slate-900">Same as their last order?</div>
                <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {usual.data.last.items.slice(0, 5).map((item) => (
                    <li key={item.medicineId} className="flex items-center justify-between gap-3 px-3 py-2">
                      <span className="min-w-0 truncate text-slate-900">{item.name}</span>
                      <span className="shrink-0 tabular-nums text-slate-600">× {count(item.qty)}</span>
                    </li>
                  ))}
                  {usual.data.last.items.length > 5 && (
                    <li className="px-3 py-2 text-slate-500">and {usual.data.last.items.length - 5} more</li>
                  )}
                </ul>
                <div className="mt-2 text-[12px] text-slate-500">
                  Repeating fills in its medicines, address, receiver and terms. You can change anything after.
                </div>
              </div>
            )}
            {/* The two choices side by side, the way back under them: it all fits the small window. */}
            <div className="mt-1 flex flex-col gap-3 border-t border-slate-100 pt-4">
              <div className="flex items-center gap-2">
              {usual.data?.last && usual.data.last.items.length > 0 && lines.length === 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => setAsking(null)}
                    className="h-10 flex-1 whitespace-nowrap rounded-lg border border-slate-300 px-3.5 text-[13px] font-semibold text-slate-900 hover:bg-slate-50"
                  >
                    New order
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      repeatLast();
                      setAsking(null);
                    }}
                    className="h-10 flex-1 whitespace-nowrap rounded-lg bg-slate-900 px-3.5 text-[13px] font-semibold text-white hover:bg-slate-700"
                  >
                    Repeat last order
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setAsking(null)}
                  className="h-10 flex-1 whitespace-nowrap rounded-lg bg-slate-900 px-3.5 text-[13px] font-semibold text-white hover:bg-slate-700"
                >
                  Go on with the order
                </button>
              )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setAsking(null);
                  setCustomerId(null);
                }}
                className="mx-auto whitespace-nowrap text-[13px] font-medium text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline"
              >
                Pick another customer
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {confirming && (
        // The hub's Confirm window: what goes, before it goes. A medicine short on the shelf asks
        // "why are you proceeding?" (Management and Dispatch read the answer).
        <Dialog
          title={fixId ? "Send it to Management again?" : "Place this order?"}
          sub={picked?.name}
          onClose={() => setConfirming(false)}
          busy={action.busy}
        >
          <div className="flex flex-col gap-3 text-[13px]">
            <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1">
              {(
                [
                  ["Customer", picked ? `${picked.name}${kindLabel ? ` · ${kindLabel}` : ""}` : ""],
                  ...(picked && picked.owed > 0
                    ? ([["Unpaid", `${peso(picked.owed)} owed${picked.overdue > 0 ? `, ${peso(picked.overdue)} past due` : ""}`]] as const)
                    : []),
                  ["Division", [pickedDivision, pickedSubDivision].filter(Boolean).join(" · ")],
                  ["Pays", paymentTerm || terms],
                  // In the form's own words (29 Nov, the walk: the form said "Doctor referral", the
                  // window "Patient order referred by doctor").
                  ["Source", DOCTOR_WAYS.find(([way]) => way === source)?.[1] ?? source],
                  // The doctor who sent them, or who is named on it (28 Nov: the window left it out).
                  ...(doctor ? ([[source === REFERRAL_SOURCE ? "Sent by" : "Doctor", doctor.name]] as const) : []),
                  ["Date needed", expectedOn ? dayLabel(expectedOn) : ""],
                  ...(refillAsked && refillOn
                    ? ([["Next refill", `${dayLabel(refillOn)}${refillNote.trim() ? ` · ${refillNote.trim()}` : ""}`]] as const)
                    : []),
                  ["Deliver to", address],
                  [
                    "Documents",
                    [
                      ...Object.entries(papers)
                        .filter(([, file]) => file)
                        .map(([kind]) => PAPERS.find((paper) => paper.kind === kind)?.label ?? kind),
                      ...(rxDivision && !forPatient && !papers.prescription && !onFile.has("prescription") && noRxReason.trim()
                        ? [`no prescription: ${noRxReason.trim()}`]
                        : []),
                      ...(proofMissing && proofReason && !papers.payment_proof
                        ? [
                            paysOnDelivery
                              ? "no proof needed: pays on delivery"
                              : `no proof: ${NO_PROOF_REASONS.find((one) => one.value === proofReason)?.label}`,
                          ]
                        : []),
                    ].join(", ") || "None",
                  ],
                ] as const
              ).map(([label, value]) => (
                <Fragment key={label}>
                  <dt className="text-ink-2">{label}</dt>
                  <dd className="text-ink">{value || "—"}</dd>
                </Fragment>
              ))}
            </dl>
            <ul className="flex flex-col divide-y divide-slate-100 rounded-lg border border-slate-200">
              {lines.filter((line) => !(line.free && offerTakes(line.medicineId))).map((line) => {
                const row = byId.get(line.medicineId);
                return (
                  <li key={line.key} className="flex flex-wrap justify-between gap-x-3 px-3 py-1.5">
                    <span className="min-w-0 truncate">
                      {[row?.name, row?.strength].filter(Boolean).join(" ")} × {count(line.qty)}
                      {line.free ? " (free)" : ""}
                    </span>
                    <span className="shrink-0 tabular-nums">{peso(lineAmount(line.qty, eachOf(line)))}</span>
                    {offerFree(line) > 0 && (
                      <span className="basis-full text-xs text-good">
                        + {count(offerFree(line))} free ({offerTakes(line.medicineId)?.name})
                      </span>
                    )}
                  </li>
                );
              })}
              <li className="flex justify-between px-3 py-1.5 font-semibold">
                <span>Total</span>
                <span className="tabular-nums">{peso(total)}</span>
              </li>
            </ul>
            {shortLines.length > 0 && (
              <label className="flex flex-col gap-1 rounded-lg border border-amber-200 bg-amber-50 p-3">
                <span className="font-semibold text-amber-900">
                  Short on the shelf:{" "}
                  {shortLines
                    .map((line) => [byId.get(line.medicineId)?.name, byId.get(line.medicineId)?.strength].filter(Boolean).join(" "))
                    .join(", ")}
                  . Why are you proceeding?
                </span>
                <textarea
                  rows={2}
                  value={stockReason}
                  onChange={(event) => setStockReason(event.target.value)}
                  className={`${FIELD} h-auto py-2`}
                  placeholder="e.g. The hospital waits for the next delivery"
                  autoFocus
                />
                <span className="text-[11px] text-amber-800">Management and Dispatch read it.</span>
              </label>
            )}
            <div className="text-ink-2">
              Management checks it first, then Finance and Dispatch. You are told at each step.
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setConfirming(false)}
                disabled={action.busy}
                className="h-10 rounded-lg px-4 text-sm font-semibold text-ink-2 hover:bg-slate-100"
              >
                Go back
              </button>
              <button
                type="button"
                onClick={() => void place()}
                disabled={action.busy || (shortLines.length > 0 && !stockReason.trim())}
                className="h-10 rounded-lg bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
              >
                {action.busy ? "Placing…" : fixId ? "Send to Management" : "Confirm and place"}
              </button>
            </div>
          </div>
        </Dialog>
      )}

    </form>
      {/* Outside the order's own form: a form inside a form sent the page away when "Add doctor"
          was pressed, and the customer was never saved (found walking TeleSales, 23 Nov). */}
      {adding && customers.data && (
        <CustomerDialog
          can={customers.data.can}
          kinds={customers.data.kinds}
          // A new customer starts as the Division's usual buyer (a hospital for HOS, a drugstore for B2B).
          kind={(divisionKinds?.[0] as CustomerKind | undefined) ?? undefined}
          division={pickedDivision || null}
          name={findCustomer.trim()}
          onClose={() => setAdding(false)}
          onSaved={(id) => setCustomerId(id)}
          onPick={(id) => setCustomerId(id)}
        />
      )}
      {addingDoctor && doctorBook.data && (
        <CustomerDialog
          can={doctorBook.data.can}
          kinds={doctorBook.data.kinds}
          kind="doctor"
          onlyKind
          name={findDoctor.trim()}
          onClose={() => setAddingDoctor(false)}
          onSaved={(id, name) => {
            setDoctor({ id, name });
            setFindDoctor("");
          }}
          onPick={(id, name) => {
            setDoctor({ id, name });
            setFindDoctor("");
          }}
        />
      )}
    </>
  );
}

/** The letter's own details, asked before a guarantee-letter patient is handed to PAP (12 Dec). */
function PapHandoffFields(props: {
  showAgency: boolean;
  agency: string;
  onAgency: (value: string) => void;
  number: string;
  onNumber: (value: string) => void;
  date: string;
  onDate: (value: string) => void;
  amount: string;
  onAmount: (value: string) => void;
  cash: string;
  onCash: (value: string) => void;
  fulfilment: "" | "pickup" | "deliver";
  onFulfilment: (value: "pickup" | "deliver") => void;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-slate-300 px-4 py-3">
      <div className="text-[13px] font-semibold text-slate-900">
        Guarantee letter
        <span className="font-normal text-slate-500"> · PAP works the case; the sale stays yours</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {/* The agency is the Source; asked here only when the Source doesn't name one (IAPF). */}
        {props.showAgency && (
        <label className="flex flex-col gap-1">
          <Label text="Agency" needed />
          <select value={props.agency} onChange={(event) => props.onAgency(event.target.value)} className={SELECT}>
            <option value="">-- Pick --</option>
            {AGENCIES.map((one) => (
              <option key={one.key} value={one.key}>
                {one.label}
              </option>
            ))}
          </select>
        </label>
        )}
        <label className="flex flex-col gap-1">
          <Label text="GL #" needed />
          <input value={props.number} onChange={(event) => props.onNumber(event.target.value)} className={FIELD} />
        </label>
        <label className="flex flex-col gap-1">
          <Label text="GL date" needed />
          <input type="date" value={props.date} onChange={(event) => props.onDate(event.target.value)} className={FIELD} />
        </label>
        <label className="flex flex-col gap-1">
          <Label text="GL amount, ₱" needed />
          <input inputMode="decimal" value={props.amount} onChange={(event) => props.onAmount(event.target.value)} className={FIELD} placeholder="What the agency approves" />
        </label>
        <label className="flex flex-col gap-1">
          <Label text="Add cash, ₱" />
          <input inputMode="decimal" value={props.cash} onChange={(event) => props.onCash(event.target.value)} className={FIELD} placeholder="What the patient pays over the letter" />
        </label>
        <div className="flex flex-col gap-1">
          <Label text="Pick up or deliver" needed />
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Pick up or deliver">
            {(
              [
                ["pickup", "Pick up"],
                ["deliver", "Deliver"],
              ] as const
            ).map(([key, word]) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={props.fulfilment === key}
                onClick={() => props.onFulfilment(key)}
                className={`h-10 rounded-lg border text-[13px] font-semibold ${
                  props.fulfilment === key ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-900"
                }`}
              >
                {word}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** The papers the form carries, as a PAP case keeps them. */
const LEAD_PAPER: Partial<Record<string, string>> = {
  prescription: "rx",
  valid_id: "valid_id",
  senior_id: "osca_id",
  gl: "gl_letter",
  other: "other",
};

/** "Hand to PAP?": what goes, then the case is made with the whole form and its papers. */
function HandToPapConfirm(props: {
  rows: [string, string][];
  payload: Record<string, unknown>;
  papers: Partial<Record<string, File>>;
  onClose: () => void;
  onDone: (id: number) => void;
}) {
  const action = useAction();
  return (
    <Dialog title="Hand to PAP?" sub="PAP gets the quotations and works the letter. The sale stays yours." onClose={props.onClose} busy={action.busy}>
      <div className="flex flex-col gap-3 text-[13px]">
        <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1">
          {props.rows.map(([term, value]) => (
            <Fragment key={term}>
              <dt className="text-slate-500">{term}</dt>
              <dd className="text-slate-900">{value || "—"}</dd>
            </Fragment>
          ))}
        </dl>
        {action.problem && <p className="text-sm text-rose-700">{action.problem.message}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={props.onClose} disabled={action.busy} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700">
            Back to the form
          </button>
          <button
            type="button"
            disabled={action.busy}
            onClick={() =>
              void action.run(async () => {
                const made = await api<{ id: number }>("/api/leads/hand-to-pap", { body: props.payload });
                // Its papers onto the case; one that fails can be added on the case.
                for (const [kind, file] of Object.entries(props.papers)) {
                  const as = LEAD_PAPER[kind];
                  if (!file || !as) continue;
                  const form = new FormData();
                  form.set("kind", as);
                  form.set("file", await smaller(file));
                  await api(`/api/leads/${made.id}/files`, { body: form }).catch(() => undefined);
                }
                props.onDone(made.id);
              })
            }
            className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {action.busy ? "Handing over…" : "Hand to PAP"}
          </button>
        </div>
      </div>
    </Dialog>
  );
}

/** Whose sale an order through a doctor is (Aryan, 30 Nov: the HQ is the base): his HQ's person,
 *  whoever takes it. When he sits in more than one HQ, where he saw the patient decides. */
function DoctorHqPick({ hqs, picked, onPick }: { hqs: DoctorHq[]; picked: number | null; onPick: (areaId: number | null) => void }) {
  if (hqs.length === 0) return null;
  const words = (one: DoctorHq) => `${one.hq} · ${one.holder ?? "vacant"}`;
  if (hqs.length === 1)
    return (
      <span className="text-xs text-slate-500">
        Counts for the doctor's HQ: <b className="font-semibold text-slate-700">{words(hqs[0] as DoctorHq)}</b>
      </span>
    );
  return (
    <label className="mt-1 flex flex-col gap-1">
      <span className="text-xs font-semibold text-slate-600">Where he saw the patient (he sits in {hqs.length} HQs)</span>
      <select
        aria-label="Where he saw the patient"
        value={picked ?? ""}
        onChange={(event) => onPick(event.target.value ? Number(event.target.value) : null)}
        className={FIELD}
      >
        <option value="">Your HQ when it is one of his, else his own</option>
        {hqs.map((one) => (
          <option key={one.areaId} value={one.areaId}>
            {words(one)}
            {one.own ? " (his own)" : ""}
          </option>
        ))}
      </select>
      <span className="text-xs text-slate-500">The order counts for that HQ's person.</span>
    </label>
  );
}

/** The customer box (12 Dec, the developer: "merge it in one, a search box combo box with a
 *  dropdown"): one box to type in; the list drops under it (the latest ones before anything is
 *  typed), and its last line adds what was typed as a new customer. The new-customer window opens
 *  with the name filled in and shows anyone already on file with a name close to it, so a typo
 *  isn't added twice. Arrows move, Enter picks, Esc closes. */
type FillKey = "tin" | "licenceOwner" | "licenceNo" | "ltoType" | "licenceIssued" | "licenceExpires";
type FillPaper = "bir_2303" | "lto_permit" | "business_permit";
const EMPTY_FILL: Record<FillKey, string> = {
  tin: "",
  licenceOwner: "",
  licenceNo: "",
  ltoType: "",
  licenceIssued: "",
  licenceExpires: "",
};
/** The customer's file's missing words (customers/service.ts missingOf), and what fills each. */
const FILLS = [
  { label: "TIN", key: "tin", paper: false },
  { label: "licence owner", key: "licenceOwner", paper: false },
  { label: "LTO number", key: "licenceNo", paper: false },
  { label: "LTO type", key: "ltoType", paper: false },
  { label: "licence issue date", key: "licenceIssued", paper: false, date: true },
  { label: "licence expiry", key: "licenceExpires", paper: false, date: true },
  { label: "BIR 2303", key: "bir_2303", paper: true },
  { label: "LTO permit", key: "lto_permit", paper: true },
  { label: "Business permit", key: "business_permit", paper: true },
] as const;
const LTO_TYPES = [
  "Hospital",
  "Drugstore",
  "Drug Wholesaler",
  "Drug Distributor-Wholesaler",
  "Drug Importer/Wholesaler",
  "Drug Importer/Exporter/Wholesaler",
  "Drug Importer",
  "Medical Device Distributor-Wholesaler",
];

/** The customer's licence and papers still missing, asked on the order and kept on their file. */
function CustomerFill(props: {
  lacks: (typeof FILLS)[number][];
  fill: Record<FillKey, string>;
  onFill: (next: Record<FillKey, string>) => void;
  papers: Partial<Record<FillPaper, File>>;
  onPaper: (next: Partial<Record<FillPaper, File>>) => void;
}) {
  const typed = props.lacks.filter((one) => !one.paper);
  const files = props.lacks.filter((one) => one.paper);
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-slate-300 px-4 py-3">
      <div className="text-[13px] font-semibold text-slate-900">
        The customer's licence and papers
        <span className="font-normal text-slate-500"> · not on their file yet: they are kept there for their next orders</span>
      </div>
      {typed.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-3">
          {typed.map((one) => (
            <label key={one.key} className="flex flex-col gap-1">
              <Label text={one.label.charAt(0).toUpperCase() + one.label.slice(1)} needed />
              {one.key === "ltoType" ? (
                <select
                  value={props.fill.ltoType}
                  onChange={(event) => props.onFill({ ...props.fill, ltoType: event.target.value })}
                  className={SELECT}
                >
                  <option value="">-- Pick --</option>
                  {LTO_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type={"date" in one ? "date" : "text"}
                  value={props.fill[one.key as FillKey]}
                  onChange={(event) => props.onFill({ ...props.fill, [one.key]: event.target.value })}
                  className={FIELD}
                />
              )}
            </label>
          ))}
        </div>
      )}
      {files.length > 0 && (
        <ul className="flex flex-col divide-y divide-slate-100">
          {files.map((one) => {
            const file = props.papers[one.key as FillPaper];
            return (
              <li key={one.key} data-need={one.label} data-need-row="" className="flex items-center justify-between gap-3 py-2 text-[13px]">
                <span className="text-slate-900">
                  {one.label}
                  {file && <span className="text-slate-500"> · {file.name}</span>}
                </span>
                <label className="cursor-pointer text-xs font-semibold text-slate-900 underline-offset-2 hover:underline">
                  {file ? "Change" : "Attach"}
                  <input
                    type="file"
                    accept={PAPER_ACCEPT}
                    className="sr-only"
                    onChange={(event) => {
                      const chosen = event.target.files?.[0];
                      if (chosen) props.onPaper({ ...props.papers, [one.key]: chosen });
                      event.target.value = "";
                    }}
                  />
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** What the payment term means for this order (12 Dec): each payment, how much and by when. */
function TermPreview(props: { term: string; total: number; delivery: string; empty: boolean }) {
  const steps = termSteps(props.term, props.total, props.delivery, (day) => dayLabel(day));
  if (!steps) return null;
  return (
    <div className="rounded-lg border border-slate-200 px-3 py-2 text-[12px] text-slate-700" aria-label="What the term means">
      <div className="mb-1 font-semibold text-slate-900">{props.term}</div>
      <ul className="flex flex-col gap-0.5">
        {steps.map((step, at) => (
          <li key={at} className="flex items-baseline justify-between gap-3">
            <span>
              {step.when}
              {step.note && <span className="text-slate-500"> · {step.note}</span>}
            </span>
            <span className="shrink-0 font-semibold tabular-nums text-slate-900">
              {step.amount === null ? "" : props.empty ? "—" : peso(step.amount)}
            </span>
          </li>
        ))}
      </ul>
      {props.empty && <div className="mt-1 text-slate-500">The amounts show once medicines are added.</div>}
    </div>
  );
}

function CustomerCombo(props: {
  /** What it picks (12 Dec): "customer" by default, or "doctor" for the order's doctor. */
  noun?: string;
  label?: string;
  needed?: boolean;
  placeholder?: string;
  recentHeading?: string;
  line?: (row: { id: number; name: string; kind?: string; code?: string | null; city?: string | null; phone?: string | null }) => string;
  find: string;
  onFind: (text: string) => void;
  rows: { id: number; name: string; kind?: string; code?: string | null; city?: string | null; phone?: string | null }[];
  kindLabel: (kind: string) => string | undefined;
  loading: boolean;
  otherKinds: number;
  onEveryKind: () => void;
  canAdd: boolean;
  error?: string;
  onPick: (id: number) => void;
  onAdd: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const typed = props.find.trim();
  const noun = props.noun ?? "customer";
  const id = `${noun}-option`;
  const options = props.rows.length + (props.canAdd ? 1 : 0);
  const choose = (at: number) => {
    const row = props.rows[at];
    setOpen(false);
    if (row) props.onPick(row.id);
    else if (props.canAdd) props.onAdd();
  };
  return (
    <div className="relative flex flex-col gap-1">
      <Label text={props.label ?? "Customer"} needed={props.needed ?? true} />
      <input
        role="combobox"
        aria-label={props.label ?? "Customer"}
        aria-expanded={open}
        aria-controls={`${id}s`}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        autoComplete="off"
        placeholder={props.placeholder ?? "Type a name, phone number or city"}
        value={props.find}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(event) => {
          props.onFind(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
            setActive((at) => Math.min(at + 1, options - 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActive((at) => Math.max(at - 1, 0));
          } else if (event.key === "Enter" && open && options > 0) {
            event.preventDefault();
            choose(active);
          } else if (event.key === "Escape") setOpen(false);
        }}
        className={FIELD}
      />
      {props.error && <div className="text-xs text-rose-700">{props.error}</div>}
      {open && (
        <ul
          id={`${id}s`}
          role="listbox"
          className="absolute top-full right-0 left-0 z-20 mt-1 flex max-h-80 flex-col overflow-y-auto rounded-xl border border-slate-300 bg-white shadow-lg"
        >
          {!typed && props.rows.length > 0 && (
            <li className="px-3.5 pt-2 pb-1 text-[11px] font-semibold text-slate-500">{props.recentHeading ?? "Ordered for lately"}</li>
          )}
          {props.rows.map((row, at) => (
            <li
              key={row.id}
              id={`${id}-${at}`}
              role="option"
              aria-selected={active === at}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(at)}
              onClick={() => choose(at)}
              className={`cursor-pointer border-b border-slate-100 px-3.5 py-2 ${active === at ? "bg-slate-100" : ""}`}
            >
              <span className="block truncate text-[13px] font-semibold text-slate-900">{row.name}</span>
              <span className="block truncate text-[11px] text-slate-500">
                {props.line
                  ? props.line(row)
                  : [row.kind !== "patient" ? row.code : null, props.kindLabel(row.kind ?? ""), row.city, row.phone]
                      .filter(Boolean)
                      .join(" · ")}
              </span>
            </li>
          ))}
          {props.loading && <li className="px-3.5 py-2 text-xs text-slate-500">Searching…</li>}
          {!props.loading && typed && props.rows.length === 0 && (
            <li className="px-3.5 py-2 text-xs text-slate-500">No {noun} by that name.</li>
          )}
          {props.otherKinds > 0 && (typed || props.rows.length === 0) && (
            <li className="px-3.5 py-2">
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={props.onEveryKind}
                className="text-xs font-semibold text-slate-900 underline-offset-2 hover:underline"
              >
                {props.otherKinds} more of other kinds: show every customer
              </button>
            </li>
          )}
          {props.canAdd && (
            <li
              id={`${id}-${props.rows.length}`}
              role="option"
              aria-selected={active === props.rows.length}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(props.rows.length)}
              onClick={() => choose(props.rows.length)}
              className={`cursor-pointer px-3.5 py-2.5 text-[13px] font-semibold text-slate-900 ${
                active === props.rows.length ? "bg-slate-100" : ""
              }`}
            >
              {typed ? `+ Add "${typed}" as a new ${noun}` : `+ New ${noun}`}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
