// Deterministic Philippine BIR, CRM & Banking grounding engine for OCR text or AI JSON output.
// Strips BIR printer ATP/OCN TINs and 2MG's own TIN, matches active vendors/customers/accounts
// against the live database, verifies centavo math (including partial VAT), and checks duplicates.

import { sql } from "drizzle-orm";
import { CWT_STATUTORY_BP, originByName, WITHHOLDING } from "../bir/ewt";
import { OWN } from "../companies";
import { type Database, rows } from "../db/index";
import type { OcrDocKind, OcrProviderKind, OcrResult } from "../types";

const PRINTER_MARKERS = [
  "PRINTER",
  "ACCREDITATION",
  "OCN",
  "ATP",
  "AUTHORITY TO PRINT",
  "PTU",
  "SERIAL",
  "MASTERPRESS",
  "BUNDY",
  "VALID UNTIL",
];

const FOREIGN_CURRENCY = /\b(USD|EUR|SGD|INR|GBP|CNY|JPY)\b|\$/i;

export const digits9 = (tin?: string | null) => String(tin ?? "").replace(/\D/g, "").slice(0, 9);

const normName = (s?: string | null) =>
  String(s ?? "")
    .toUpperCase()
    .replace(/\b(INC|CORP|CORPORATION|LTD|LIMITED|CO|COMPANY|PHILS|PHILIPPINES)\b\.?/g, "")
    .replace(/[^A-Z0-9]/g, "");

export const parseCentavos = (raw: string | number | null | undefined): number | null => {
  if (typeof raw === "number") return Number.isFinite(raw) && raw > 0 ? Math.round(raw * 100) : null;
  const cleaned = String(raw ?? "").replace(/[₱P,\s]/gi, "");
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) return null;
  const v = Math.round(Number(cleaned) * 100);
  return v > 0 ? v : null;
};

/** Extracts 9-digit TIN candidates while filtering out BIR printer ATP/OCN blocks and 2MG's own TIN. */
export function extractCandidateTins(text: string, ownTinDigits = "010065182"): string[] {
  const out: string[] = [];
  const upper = text.toUpperCase();
  const rx = /\b(\d{3}[-\s]?\d{3}[-\s]?\d{3}(?:[-\s]?\d{3,5})?)\b/g;
  for (const m of text.matchAll(rx)) {
    const start = m.index ?? 0;
    const prefix = upper.slice(Math.max(0, start - 70), start);
    if (PRINTER_MARKERS.some((k) => prefix.includes(k))) continue;
    const d9 = digits9(m[1]);
    if (d9.length === 9 && d9 !== ownTinDigits && d9 !== "000000000" && !out.includes(d9)) {
      out.push(d9);
    }
  }
  return out;
}

const MONTHS: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

function validIso(y: number, m: number, d: number): string | null {
  if (y < 2018 || y > 2035 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function extractDates(text: string): { docDate: string | null; dueDate: string | null } {
  const found: { iso: string; idx: number; ctx: string }[] = [];
  const push = (iso: string | null, idx: number) => {
    if (!iso) return;
    const ctx = text.slice(Math.max(0, idx - 35), idx).toLowerCase();
    found.push({ iso, idx, ctx });
  };
  for (const m of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) {
    push(validIso(Number(m[1]), Number(m[2]), Number(m[3])), m.index ?? 0);
  }
  for (const m of text.matchAll(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/g)) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = Number(m[3]);
    // If first part > 12, it's DD/MM/YYYY; otherwise default MM/DD/YYYY (PH standard).
    const iso = a > 12 ? validIso(y, b, a) : validIso(y, a, b) ?? validIso(y, b, a);
    push(iso, m.index ?? 0);
  }
  for (const m of text.matchAll(/\b([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})\b/g)) {
    const mo = MONTHS[m[1]!.toLowerCase()];
    if (mo) push(validIso(Number(m[3]), mo, Number(m[2])), m.index ?? 0);
  }
  for (const m of text.matchAll(/\b(\d{1,2})[-\s]([A-Za-z]{3,9})[-\s](\d{4})\b/g)) {
    const mo = MONTHS[m[2]!.toLowerCase()];
    if (mo) push(validIso(Number(m[3]), mo, Number(m[1])), m.index ?? 0);
  }
  const due = found.find((f) => /\bdue\b/.test(f.ctx))?.iso ?? null;
  const doc = found.find((f) => /\b(date|issued|paid|trans)\b/.test(f.ctx) && !/\bdue\b/.test(f.ctx))?.iso
    ?? found.find((f) => f.iso !== due)?.iso
    ?? found[0]?.iso
    ?? null;
  return { docDate: doc, dueDate: due };
}

export function extractDocNumber(text: string, kind: OcrDocKind): { docNumber: string | null; reference: string | null } {
  const refRx = [
    /(?:REF(?:ERENCE)?\s*(?:NO\.?|#)|TRACE\s*(?:NO\.?|#)|APPROVAL\s*CODE|AUTH\s*CODE)\s*[:#-]?\s*([A-Z0-9-]{4,32})/i,
    /(?:REF(?:ERENCE)?|INSTAPAY|PESONET)\s*(?:NO\.?|REF|#)?\s*[:#-]?\s*([A-Z0-9-]*\d[A-Z0-9-]{3,31})/i,
    /\b(\d{9,16})\b/,
  ];
  let reference: string | null = null;
  for (const rx of refRx) {
    const m = rx.exec(text);
    if (m?.[1]) {
      reference = m[1].trim().toUpperCase();
      break;
    }
  }
  if (kind === "payment_slip") {
    return { docNumber: reference, reference };
  }
  const patterns =
    kind === "gl"
      ? [
          /(?:GL\s*(?:NO\.?|#)|CASE\s*NO\.?|CONTROL\s*NO\.?|REF(?:ERENCE)?\s*NO\.?)\s*[:#-]?\s*([A-Z0-9-]{3,32})/i,
        ]
      : [
          /(?:BILL\s*(?:NO\.?|#)|CASH\s*INVOICE\s*(?:NO\.?|NUMBER|#)?|SALES\s*INVOICE\s*(?:NO\.?|NUMBER|#)?|OFFICIAL\s*RECEIPT\s*(?:NO\.?|NUMBER|#)?|INVOICE\s*(?:NO\.?|NUMBER|#)|VOUCHER\s*(?:NO\.?|NUMBER|#)|PCV\s*(?:NO\.?|NUMBER|#)|OR\s*(?:NO\.?|#)|SI\s*(?:NO\.?|#)|CI\s*(?:NO\.?|#)|CREDIT\s*(?:NOTE|MEMO)\s*(?:NO\.?|#)?)\s*[:#-]?\s*([A-Z0-9-]*\d[A-Z0-9-]{2,29})/i,
          /\b((?:SI|OR|INV|BI|BL|CN|CM|BS|CI|PCV)[-\s]?\d{3,15}(?:-\d{1,8})?)\b/i,
        ];
  let docNumber: string | null = null;
  for (const rx of patterns) {
    const m = rx.exec(text);
    if (m?.[1]) {
      docNumber = m[1].trim().replace(/\s+/g, "-").toUpperCase();
      break;
    }
  }
  return { docNumber, reference };
}

function moneyInLine(line: string): number | null {
  const matches = [...line.matchAll(/(?:₱|PHP|P)?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})|\d+\.\d{2})/gi)];
  if (!matches.length) return null;
  return parseCentavos(matches[matches.length - 1]![1]);
}

export function extractAmounts(text: string): {
  subTotalCentavos: number | null;
  vatCentavos: number | null;
  ewtCentavos: number | null;
  totalCentavos: number | null;
  isPartialVat: boolean;
  vatKind: "vat" | "zero" | "exempt" | "none" | null;
} {
  const lines = text.split(/\r?\n/);
  let totalCentavos: number | null = null;
  let vatCentavos: number | null = null;
  let subTotalCentavos: number | null = null;
  let ewtCentavos: number | null = null;

  for (let i = lines.length - 1; i >= 0; i--) {
    const ln = lines[i]!;
    if (totalCentavos == null && /\b(TOTAL\s*AMOUNT\s*DUE|AMOUNT\s*DUE|NET\s*PAYABLE|GRAND\s*TOTAL|TOTAL\s*DUE|TOTAL\s*PAID|AMOUNT\s*PAID|APPROVED\s*AMOUNT|TOTAL)\b/i.test(ln) && !/SUB\s*TOTAL|VATABLE/i.test(ln)) {
      totalCentavos = moneyInLine(ln);
    }
    if (vatCentavos == null && /\b(12%\s*VAT|VAT\s*AMOUNT|OUTPUT\s*VAT|INPUT\s*VAT|VALUE\s*ADDED\s*TAX|VAT)\b/i.test(ln) && !/EXEMPT|NON[-\s]?VAT|ZERO|VATABLE\s*SALES|INCLUSIVE/i.test(ln)) {
      vatCentavos = moneyInLine(ln);
    }
    if (subTotalCentavos == null && /\b(VATABLE\s*SALES|VAT\s*ABLE\s*SALES|NET\s*OF\s*VAT|SUB\s*TOTAL)\b/i.test(ln)) {
      subTotalCentavos = moneyInLine(ln);
    }
    if (ewtCentavos == null && /\b(EWT|WITHHOLDING\s*TAX|TAX\s*WITHHELD|CWT)\b/i.test(ln)) {
      ewtCentavos = moneyInLine(ln);
    }
  }

  if (totalCentavos == null) {
    const nums = [...text.matchAll(/\b(\d{1,3}(?:,\d{3})*\.\d{2})\b/g)]
      .map((m) => parseCentavos(m[1]))
      .filter((n): n is number => n !== null && n < 50_000_000_00);
    if (nums.length) totalCentavos = Math.max(...nums);
  }

  const upper = text.toUpperCase();
  const isZero = /\bZERO[-\s]?RATED\b/.test(upper);
  const isNonVat = /\bNON[-\s]?VAT\b/.test(upper);
  const isExempt = /\bVAT[-\s]?EXEMPT\b/.test(upper) && !/\bVATABLE\b/.test(upper);
  const vatKind: "vat" | "zero" | "exempt" | "none" | null = isZero
    ? "zero"
    : isNonVat
      ? "none"
      : isExempt && !vatCentavos
        ? "exempt"
        : vatCentavos != null || /\bVATABLE\b|12%\s*VAT/i.test(upper)
          ? "vat"
          : null;

  if (vatCentavos != null && subTotalCentavos == null && totalCentavos != null && totalCentavos > vatCentavos) {
    subTotalCentavos = totalCentavos - vatCentavos;
  }
  if (vatCentavos == null && totalCentavos != null && vatKind === "vat") {
    const net = Math.round(totalCentavos / 1.12);
    vatCentavos = totalCentavos - net;
    if (subTotalCentavos == null) subTotalCentavos = net;
  }

  // Partial-VAT check (e.g., Meralco utility bill with both VATable and Non-VAT pass-through charges):
  let isPartialVat = false;
  if (vatCentavos != null && vatCentavos > 0 && subTotalCentavos != null && subTotalCentavos > 0) {
    const full12 = Math.round(subTotalCentavos * 0.12);
    if (Math.abs(full12 - vatCentavos) > 200 && totalCentavos != null && vatCentavos < Math.round(totalCentavos * 0.105)) {
      isPartialVat = true;
    }
  }

  return { subTotalCentavos, vatCentavos, ewtCentavos, totalCentavos, isPartialVat, vatKind };
}

export function extractBankRowsFromText(text: string): { date: string; description: string; reference: string | null; amount: number }[] {
  const rowsOut: { date: string; description: string; reference: string | null; amount: number }[] = [];
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const ln of lines) {
    const dm = /^(?:(\d{4}-\d{2}-\d{2})|(\d{1,2}[/-]\d{1,2}[/-]\d{4})|(\d{1,2}[-\s][A-Za-z]{3}[-\s]\d{4}))\s+(.+)$/.exec(ln);
    if (!dm) continue;
    const rawDate = dm[1] ?? dm[2] ?? dm[3]!;
    const { docDate } = extractDates(rawDate);
    if (!docDate) continue;
    const rest = dm[4]!;
    const amounts = [...rest.matchAll(/([-(]?\s*(?:₱|PHP|P)?\s*\d{1,3}(?:,\d{3})*\.\d{2}\)?)/gi)];
    if (!amounts.length) continue;
    // Heuristic: if line has 2 trailing numbers (Debit/Credit + Running Balance) take the transaction amount before balance unless labelled CR/DR.
    const picked = amounts.length >= 2 ? amounts[amounts.length - 2]! : amounts[0]!;
    const token = picked[1]!;
    const negative = /^\s*[-(\u2212]/.test(token) || /\bDR\b|\bDEBIT\b|\bWITHDRAW/i.test(rest);
    const val = parseCentavos(token.replace(/[()-]/g, ""));
    if (!val) continue;
    const descEnd = picked.index ?? rest.length;
    const desc = rest.slice(0, descEnd).replace(/\s+/g, " ").trim() || "Bank transaction";
    const refToken = [...desc.matchAll(/\b([A-Z0-9-]{5,24})\b/gi)].find((m) => /\d/.test(m[1]!))?.[1] ?? null;
    rowsOut.push({
      date: docDate,
      description: desc,
      reference: refToken,
      amount: negative ? -val : val,
    });
  }
  return rowsOut;
}

const ACCOUNT_HINTS: [RegExp, string[]][] = [
  [/notarial|notary|legal|attorney|lawyer|affidavit|sec\b|dti\b|permit|clearance/i, ["Professional Fees", "Professional and Brokerage", "Professional", "Legal", "Taxes and Licenses"]],
  [/meralco|electric|water|maynilad|manila water|pldt|globe|smart|converge|internet|telecom|load|utilit/i, ["Utilities Expense", "Utilities", "Telephone", "Internet"]],
  [/rent|lease|lessor|assoc/i, ["Rent Expense", "Rent"]],
  [/snack|food|meal|merienda|lunch|dinner|breakfast|visitor|pantry|coffee|jollibee|mcdo|chowking|restaurant|cafe|bistro|eatery|catering|bicol|rice|turon|lumpiang|representation/i, ["Meals and Entertainment", "Meals", "Representation", "Promotional Materials"]],
  [/grab|angkas|moveit|taxi|jeep|tricycle|commute|transpo|transport|fare|toll|rfid|easytrip|autosweep|parking|fuel|gasoline|petron|shell|caltex|airfare|travel/i, ["Travel Expense", "Transportation", "Travel", "Fuel"]],
  [/dhl|fedex|lbc|j&t|courier|freight|customs|duty|duties|brokerage|shipping|delivery|cargo/i, ["Freight", "Customs", "Professional and Brokerage", "Cost of Goods Sold", "Shipping"]],
  [/office|paper|bond|toner|ink|staple|tape|hardware|mr\.?\s*diy|supplies|sanitizer|alcohol|tissue|repair|maint/i, ["Office Supplies", "Repairs and Maintenance", "Office"]],
  [/medicine|pharma|capsule|tablet|vial|ampoule|syrup|mg\b|ml\b/i, ["Purchases", "Cost of Goods Sold", "Inventory"]],
  [/bank\s*fee|bank\s*charge|instapay|pesonet/i, ["Bank Fees and Charges"]],
];

export function guessAccount(text: string, availableAccounts: string[]): string | null {
  for (const [rx, candidates] of ACCOUNT_HINTS) {
    if (!rx.test(text)) continue;
    for (const c of candidates) {
      const hit = availableAccounts.find((a) => a.toLowerCase().includes(c.toLowerCase()));
      if (hit) return hit;
    }
  }
  const lower = text.toLowerCase();
  const tokenHit = availableAccounts.find((a) => {
    const words = a
      .toLowerCase()
      .split(/[\s/&,-]+/)
      .filter((w) => w.length >= 4 && !["expense", "expenses", "other", "income", "payable", "receivable"].includes(w));
    return words.some((w) => lower.includes(w));
  });
  if (tokenHit) return tokenHit;
  return availableAccounts.find((a) => /\b(office supplies|miscellaneous|general expense)\b/i.test(a)) ?? null;
}

const SKIP_VENDOR_HEADER = /^(?:PETTY\s*CASH\s*VOUCHER|SALES\s*INVOICE|OFFICIAL\s*RECEIPT|CASH\s*INVOICE|CUSTOMS\s*DUTY|STATEMENT|BILL\s*TO|SOLD\s*TO|SHIP\s*TO|PARTICULARS|DESCRIPTION|AMOUNT|DATE|TIN|VAT|MIN\b|SN\b|PAGE\b|BIR\b|POS\b|EMPLOYEE\b|CASHIER\b|TERMINAL\b|2MG\b|BISHNOI)/i;
const ADDRESS_PREFIX = /^(?:UNIT|BLK|LOT|FLOOR|FLR|BRGY|ST\.?|STREET|AVE|ROAD|CORNER|CITY|NCR|METRO\s*MANILA)\b/i;

export function extractVendorHeaderName(text: string): string | null {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l.length >= 3 && l.length <= 80);

  // Corporate / business header lines (tolerate minor thermal OCR slips like "Reslaurans")
  for (const ln of lines.slice(0, 22)) {
    if (SKIP_VENDOR_HEADER.test(ln) || ADDRESS_PREFIX.test(ln)) continue;
    if (/\b(?:2MG|BISHNOI)\b/i.test(ln)) continue;
    if (/\b(?:CORP\.?|CORPORATION|INC\.?|INCORPORATED|PHARMACY|DRUGSTORE|DRUG|TRADING|ENTERPRISES|EXPRESS|POWER|WATER|TELECOM|RES[TL]AUR\w*|CAFE|EATERY|BAKERY|BISTRO|HOTEL|STORE|SUPERMARKET|MART|HARDWARE|SHOP)\b/i.test(ln)) {
      return ln.replace(/[^\w\s().&/-]/g, "").trim();
    }
  }

  // Receipt Employee / Store / Payee line (e.g., "Employee: Casaroma Garden -d", "To: ABBY A.")
  const emp = /^\s*Employee\s*:\s*([A-Za-z][A-Za-z0-9\s.&'-]{3,45})/im.exec(text)?.[1]
    ?.replace(/\s+-[A-Za-z]$/, "")
    .trim();
  if (emp && !/\b(?:2MG|BISHNOI)\b/i.test(emp)) return emp;

  // Clean multi-word or long store title (avoid short circular-logo noise like "Vo NER")
  for (const ln of lines.slice(0, 12)) {
    if (SKIP_VENDOR_HEADER.test(ln) || ADDRESS_PREFIX.test(ln)) continue;
    if (/\b(?:2MG|BISHNOI)\b/i.test(ln)) continue;
    if (/^\d|[:=]|@|\.(?:com|ph)/i.test(ln)) continue;
    const words = ln.split(/\s+/).filter((w) => /^[A-Za-z][A-Za-z.&'-]{2,}$/.test(w));
    const hasLongWords = words.filter((w) => w.length >= 4).length >= 2 || (words.length === 1 && words[0]!.length >= 6);
    if (hasLongWords && /^[A-Za-z][A-Za-z0-9\s.&'()-]{4,45}$/.test(ln)) {
      return ln;
    }
  }
  const payee = /^\s*(?:PAY\s*TO|PAYEE|TO)\s*:\s*([A-Za-z][A-Za-z0-9\s.&'-]{2,50})/im.exec(text)?.[1]?.trim();
  if (payee && !/\b(?:2MG|BISHNOI)\b/i.test(payee)) return payee;
  return null;
}

const SKIP_ITEM_LINE = /\b(SUB[\s-]?TOTAL|TOTAL|VATABLE|VAT\s*AMT|VAT\s*AMOUNT|OUTPUT\s*VAT|INPUT\s*VAT|VAT\s*EXEMPT|ZERO\s*RATED|AMOUNT\s*DUE|NET\s*PAYABLE|GRAND\s*TOTAL|CASH\b|CHANGE\b|BALANCE\b|EWT\b|WITHHOLDING|TAX\s*WITHHELD|TIN\b|MIN\b|ACCN|PTU|ATP|SERIAL|VALID\s*UNTIL|OR\s*NO|SI\s*NO|INVOICE\s*NO|VOUCHER\s*NO|DATE\b|APPROVED|RECEIVED|EXCHANGE|POS\b|TERMINAL|REGISTER|CASHIER|CLERK|SERVER|STAFF|EMPLOYEE|TABLE\b|PAX\b|GUEST|STATION|BRANCH|QUEUE|COUNTER|SHIFT|ORDER\b)\b/i;

// Matches currency prefixes including common Tesseract misreads of ₱ (P, B, E, F, R, €, £, ?, #)
const CUR_SYM = "(?:PHP|PhP|[^\\d\\sA-Za-z.,]{1,2}|[PpBbEeFfRr])";
const CUR_OPT = `${CUR_SYM}?`;
// Decimal (46.00 or 46,00) OR currency-prefixed missed-dot cents (#12500 -> 125.00, P2300 -> 23.00)
const NUM_DEC = "(?:\\d{1,3}(?:,\\d{3})+|\\d+)[.,]\\d{2}";
const QTY_RATE_LINE = new RegExp(
  `^[|\\s]*(\\d+(?:\\.\\d{1,2})?)\\s*[xX×*]\\s*(?:${CUR_OPT}\\s*(${NUM_DEC})|${CUR_SYM}\\s*(\\d{1,5}00)\\b)`,
);

export function extractLineItemsFromText(
  text: string,
  allAccountNames: string[],
  vatKind: "vat" | "zero" | "exempt" | "none" | null,
  isPartialVat: boolean,
): OcrResult["lines"] {
  const out: OcrResult["lines"] = [];
  const defaultTaxPct = vatKind === "vat" && !isPartialVat ? 12 : 0;
  const rawLines = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim());
  // Allow trailing thermal-paper bleed noise after the price (e.g. "RICE £46.00 [54752", "TURON £25.00 ||00")
  const decRx = new RegExp(`^[-*•|\\s]*([A-Za-z][A-Za-z0-9\\s/+&.,'()-]{1,80}?)\\s+${CUR_OPT}\\s*(${NUM_DEC})(?:\\s.*|$)$`);
  const nodotRx = new RegExp(`^[-*•|\\s]*([A-Za-z][A-Za-z0-9\\s/+&.,'()-]{1,80}?)\\s+${CUR_SYM}\\s*(\\d{1,5}00)(?:\\s.*|$)$`);
  const intRx = /^[-*•\s]*([A-Za-z][A-Za-z\s/+&.,'()-]{2,60}?)(?:\s*[-–:]\s*|\s{1,})(?:PHP|₱|P)?\s*(\d{1,6})\.?$/;

  const toNormCentavos = (rawNum: string) => parseCentavos(rawNum.replace(/,(\d{2})$/, ".$1"));

  const readQtyRate = (line: string): { qty: number; rate: number } | null => {
    const qm = QTY_RATE_LINE.exec(line);
    if (!qm) return null;
    const qty = Number(qm[1]);
    const rate = qm[2] ? toNormCentavos(qm[2]) : qm[3] ? Number(qm[3]) : null;
    if (!qty || qty <= 0 || !rate || rate <= 0) return null;
    return { qty, rate };
  };

  for (let i = 0; i < rawLines.length; i++) {
    const ln = rawLines[i]!;
    if (ln.length < 2 || SKIP_ITEM_LINE.test(ln) || readQtyRate(ln)) continue;

    const decMatch = decRx.exec(ln);
    const nodotMatch = !decMatch ? nodotRx.exec(ln) : null;
    const intMatch = !decMatch && !nodotMatch ? intRx.exec(ln) : null;

    if (decMatch || nodotMatch || intMatch) {
      const desc = (decMatch?.[1] ?? nodotMatch?.[1] ?? intMatch?.[1] ?? "").replace(/[-:\s]+$/, "").trim();
      if (!desc || desc.length < 2 || /^\d+$/.test(desc)) continue;
      if (/^(?:QTY|ITEM|UNIT|PAGE|REF|NO|DATE|TEL|ZIP|BRGY)\b/i.test(desc)) continue;
      const amt = decMatch
        ? toNormCentavos(decMatch[2]!)
        : nodotMatch
          ? Number(nodotMatch[2]!)
          : parseCentavos(intMatch![2]!);
      if (!amt || amt > 50_000_000_00) continue;
      if (intMatch && amt >= 2020_00 && amt <= 2035_00 && amt % 100 === 0) continue;

      const isTaxablePrice = Boolean(decMatch || nodotMatch);
      let qty = 1;
      let netCentavos = vatKind === "vat" && !isPartialVat && isTaxablePrice ? Math.round(amt / 1.12) : amt;
      let rateCentavos = netCentavos;

      // Check next line for Loyverse / POS "2x P23.00" or "2x P2300" breakdown
      const qr = readQtyRate(rawLines[i + 1] ?? "");
      if (qr && Math.abs(qr.qty * qr.rate - amt) <= 200) {
        qty = qr.qty;
        rateCentavos = vatKind === "vat" && !isPartialVat && isTaxablePrice ? Math.round(qr.rate / 1.12) : qr.rate;
        netCentavos = Math.round(qty * rateCentavos);
        i += 1;
      }

      out.push({
        description: desc,
        qty,
        rateCentavos,
        taxPct: defaultTaxPct,
        amountCentavos: netCentavos,
        accountGuess: guessAccount(desc, allAccountNames),
      });
      continue;
    }

    // Two-line fallback: item name on line i (when right-hand total was missed), "qty x ₱rate" on line i+1
    const qr = readQtyRate(rawLines[i + 1] ?? "");
    if (qr && /^[A-Za-z][A-Za-z0-9\s/+&.,'()-]{2,60}$/.test(ln) && !/[:=]/.test(ln)) {
      const gross = Math.round(qr.qty * qr.rate);
      const rateCentavos = vatKind === "vat" && !isPartialVat ? Math.round(qr.rate / 1.12) : qr.rate;
      const netCentavos = vatKind === "vat" && !isPartialVat ? Math.round(gross / 1.12) : gross;
      out.push({
        description: ln,
        qty: qr.qty,
        rateCentavos,
        taxPct: defaultTaxPct,
        amountCentavos: netCentavos,
        accountGuess: guessAccount(ln, allAccountNames),
      });
      i += 1;
    }
  }
  return out;
}

export type AiExtractedDraft = Partial<{
  partyName: string | null;
  tin: string | null;
  docNumber: string | null;
  reference: string | null;
  docDate: string | null;
  dueDate: string | null;
  subTotalPesos: number | null;
  vatPesos: number | null;
  ewtPesos: number | null;
  totalPesos: number | null;
  vatKind: "vat" | "zero" | "exempt" | "none" | null;
  purchaseType: "other_goods" | "services" | "capital_goods" | "importation" | null;
  atcCode: string | null;
  paymentMethod: "bank" | "cash" | "check" | "ewallet" | "other" | null;
  bankOrWalletName: string | null;
  glAgency: "pcso" | "dswd" | "ovp" | "op" | null;
  patientName: string | null;
  lines: { description: string; qty: number; ratePesos: number; taxPct: number }[];
  bankRows: { date: string; description: string; reference?: string | null; amountPesos: number }[];
}>;

export async function groundOcrExtraction(
  db: Database,
  opts: {
    kind: OcrDocKind;
    rawText: string;
    provider: OcrProviderKind;
    aiConfigured: boolean;
    aiDraft?: AiExtractedDraft | null;
  },
): Promise<OcrResult> {
  const text = opts.rawText.trim();
  const warnings: string[] = [];

  const [ownProf] = await rows<{ tin: string | null }>(
    db,
    sql`select tin from bir_taxpayer_profile where company = ${OWN} limit 1`,
  );
  const ownTin9 = digits9(ownProf?.tin) || "010065182";

  const candidateTins = extractCandidateTins(text, ownTin9);
  if (opts.aiDraft?.tin) {
    const aiTin9 = digits9(opts.aiDraft.tin);
    if (aiTin9.length === 9 && aiTin9 !== ownTin9 && !candidateTins.includes(aiTin9)) {
      candidateTins.unshift(aiTin9);
    }
  }

  const partyRole = opts.kind === "payment_slip" || opts.kind === "form_2307" || opts.kind === "credit_note" ? "customer" : "supplier";
  let matchedParty: OcrResult["party"] = {
    id: null,
    name: opts.aiDraft?.partyName ?? null,
    tin: candidateTins[0] ? `${candidateTins[0].slice(0, 3)}-${candidateTins[0].slice(3, 6)}-${candidateTins[0].slice(6, 9)}` : null,
    matchBy: "none",
    defaultAtc: null,
    defaultPurchaseType: null,
    defaultVatKind: null,
    defaultAccount: null,
    currency: null,
    paymentTerms: null,
  };

  if (partyRole === "supplier") {
    const suppliers = await rows<{
      id: number;
      name: string;
      company: string | null;
      tin: string | null;
      currency: string | null;
      paymentTerms: string | null;
      defaultAtc: string | null;
      defaultPurchaseType: string | null;
      defaultVatKind: string | null;
      defaultAccount: string | null;
    }>(
      db,
      sql`select s.id::int as id, s.name, s.company_name as company, s.tin, s.currency, s.payment_terms as "paymentTerms",
          bt.atc_code as "defaultAtc", bt.purchase_type as "defaultPurchaseType", bt.vat_kind as "defaultVatKind",
          ba.account as "defaultAccount"
        from supplier s
        left join lateral (
          select t.atc_code, t.purchase_type, t.vat_kind
          from book_doc d join book_doc_tax_meta t on t.doc_id = d.id
          where d.supplier_id = s.id and d.kind in ('bill', 'expense')
            and (t.atc_code is not null or t.purchase_type is not null or t.vat_kind is not null)
          order by d.id desc limit 1
        ) bt on true
        left join lateral (
          select l.account
          from book_line l join book_doc d on d.id = l.doc_id
          where d.supplier_id = s.id and d.kind in ('bill', 'expense') and d.status <> 'void' and l.account is not null
          order by d.id desc, l.n asc limit 1
        ) ba on true
        where s.active order by length(s.name) desc`,
    );

    const byTin = new Map(suppliers.filter((s) => digits9(s.tin).length === 9).map((s) => [digits9(s.tin), s]));
    let hit = candidateTins.map((t) => byTin.get(t)).find(Boolean);
    let matchBy: "tin" | "name" | "none" = hit ? "tin" : "none";

    if (!hit) {
      const hay = normName(`${opts.aiDraft?.partyName ?? ""}\n${text}`);
      hit = suppliers.find((s) => {
        const n1 = normName(s.name);
        const n2 = normName(s.company);
        return (n1.length >= 5 && hay.includes(n1)) || (n2.length >= 5 && hay.includes(n2));
      });
      if (hit) matchBy = "name";
    }
    if (hit) {
      matchedParty = {
        id: hit.id,
        name: hit.name,
        tin: hit.tin ?? matchedParty.tin,
        matchBy,
        defaultAtc: hit.defaultAtc,
        defaultPurchaseType: hit.defaultPurchaseType,
        defaultVatKind: hit.defaultVatKind,
        defaultAccount: hit.defaultAccount,
        currency: hit.currency,
        paymentTerms: hit.paymentTerms,
      };
    } else {
      const detectedName = matchedParty.name ?? extractVendorHeaderName(text);
      const detNorm = normName(detectedName);
      const detTokens = String(detectedName ?? "").toUpperCase().replace(/[^A-Z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length >= 3);
      const suggestedMatches = detectedName
        ? suppliers
            .filter((s) => {
              const sNorm = normName(s.name);
              return (
                (detNorm.length >= 4 && sNorm.length >= 4 && (sNorm.includes(detNorm) || detNorm.includes(sNorm))) ||
                detTokens.some((w) => s.name.toUpperCase().includes(w))
              );
            })
            .slice(0, 3)
            .map((s) => ({ id: s.id, name: s.name, tin: s.tin, reason: "similar_name" }))
        : [];
      matchedParty = {
        ...matchedParty,
        name: detectedName,
        ...(suggestedMatches.length ? { suggestedMatches } : {}),
      };
    }
  } else {
    const customers = await rows<{ id: number; name: string; company: string | null; tin: string | null }>(
      db,
      sql`select id::int as id, name, zoho_fields->>'Company Name' as company, tin from customer where active order by length(name) desc`,
    );
    const byTin = new Map(customers.filter((c) => digits9(c.tin).length === 9).map((c) => [digits9(c.tin), c]));
    let hit = candidateTins.map((t) => byTin.get(t)).find(Boolean);
    let matchBy: "tin" | "name" | "none" = hit ? "tin" : "none";
    if (!hit) {
      const hay = normName(`${opts.aiDraft?.partyName ?? ""}\n${text}`);
      hit = customers.find((c) => {
        const n1 = normName(c.name);
        const n2 = normName(c.company);
        return (n1.length >= 5 && hay.includes(n1)) || (n2.length >= 5 && hay.includes(n2));
      });
      if (hit) matchBy = "name";
    }
    if (hit) {
      matchedParty = {
        ...matchedParty,
        id: hit.id,
        name: hit.name,
        tin: hit.tin ?? matchedParty.tin,
        matchBy,
      };
    }
  }

  const dates = extractDates(text);
  const docDate = opts.aiDraft?.docDate && /^\d{4}-\d{2}-\d{2}$/.test(opts.aiDraft.docDate) ? opts.aiDraft.docDate : dates.docDate;
  const dueDate = opts.aiDraft?.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(opts.aiDraft.dueDate) ? opts.aiDraft.dueDate : dates.dueDate;

  const nums = extractDocNumber(text, opts.kind);
  const docNumber = opts.aiDraft?.docNumber?.trim() || nums.docNumber;
  const reference = opts.aiDraft?.reference?.trim() || nums.reference;

  const amts = extractAmounts(text);
  const subTotalCentavos = opts.aiDraft?.subTotalPesos != null ? Math.round(opts.aiDraft.subTotalPesos * 100) : amts.subTotalCentavos;
  const vatCentavos = opts.aiDraft?.vatPesos != null ? Math.round(opts.aiDraft.vatPesos * 100) : amts.vatCentavos;
  const ewtCentavos = opts.aiDraft?.ewtPesos != null ? Math.round(opts.aiDraft.ewtPesos * 100) : amts.ewtCentavos;
  const totalCentavos = opts.aiDraft?.totalPesos != null ? Math.round(opts.aiDraft.totalPesos * 100) : amts.totalCentavos;
  const vatKind = opts.aiDraft?.vatKind ?? amts.vatKind;

  let isPartialVat = amts.isPartialVat;
  if (vatCentavos != null && vatCentavos > 0 && subTotalCentavos != null && subTotalCentavos > 0) {
    const full12 = Math.round(subTotalCentavos * 0.12);
    if (Math.abs(full12 - vatCentavos) > 200) isPartialVat = true;
  }

  // Detect ATC code in text or fall back to matched vendor's historical ATC
  const allAtcs = [...new Set([...Object.keys(WITHHOLDING), ...Object.keys(CWT_STATUTORY_BP)])];
  let atcCode: string | null = opts.aiDraft?.atcCode?.toUpperCase() ?? null;
  if (!atcCode) {
    for (const code of allAtcs) {
      if (new RegExp(`\\b${code}\\b`, "i").test(text)) {
        atcCode = code;
        break;
      }
    }
  }
  if (!atcCode && matchedParty.defaultAtc) atcCode = matchedParty.defaultAtc;

  const supplierOrigin: "local" | "foreign" =
    originByName(matchedParty.name) === "foreign" || FOREIGN_CURRENCY.test(text) ? "foreign" : "local";
  if (supplierOrigin === "foreign") atcCode = null;

  const purchaseType =
    opts.aiDraft?.purchaseType ??
    (matchedParty.defaultPurchaseType as OcrResult["purchaseType"]) ??
    (/meralco|electric|water|telecom|pldt|globe|rent|freight|service|utilit|internet|billing/i.test(text) ? "services" : "other_goods");

  // Payment method & money account matching
  const accounts = await rows<{ name: string; type: string }>(
    db,
    sql`select name, type from book_account where active order by lower(name)`,
  );
  const allAccountNames = accounts.map((a) => a.name);
  const bankNames = accounts.filter((a) => ["bank", "cash", "payment_clearing", "credit_card"].includes(a.type)).map((a) => a.name);

  let paymentMethod: OcrResult["paymentMethod"] = opts.aiDraft?.paymentMethod ?? null;
  if (!paymentMethod) {
    if (/gcash|maya|paymaya/i.test(text)) paymentMethod = "ewallet";
    else if (/\bcheck\b|\bcheque\b/i.test(text)) paymentMethod = "check";
    else if (/\bcash\b|petty cash/i.test(text)) paymentMethod = "cash";
    else if (/bdo|metrobank|bpi|unionbank|landbank|instapay|pesonet|transfer/i.test(text)) paymentMethod = "bank";
  }

  let moneyAccountGuess: string | null = null;
  const bankHint = `${opts.aiDraft?.bankOrWalletName ?? ""} ${text}`.toLowerCase();
  for (const b of bankNames) {
    const tokens = b.toLowerCase().split(/[\s-]+/).filter((t) => t.length >= 3 && t !== "cash" && t !== "bank");
    if (tokens.some((t) => bankHint.includes(t))) {
      moneyAccountGuess = b;
      break;
    }
  }
  if (!moneyAccountGuess && paymentMethod === "cash") {
    moneyAccountGuess = bankNames.find((b) => /petty|cash on hand/i.test(b)) ?? null;
  }

  // GL agency detection
  let glAgency: OcrResult["glAgency"] = opts.aiDraft?.glAgency ?? null;
  if (!glAgency) {
    if (/\bpcso\b|philippine charity sweepstakes/i.test(text)) glAgency = "pcso";
    else if (/\bdswd\b|social welfare/i.test(text)) glAgency = "dswd";
    else if (/\bovp\b|vice president/i.test(text)) glAgency = "ovp";
    else if (/\bmalasakit\b|office of the president/i.test(text)) glAgency = "op";
  }

  // Line items + account guess (multi-line voucher / itemized receipt aware)
  const accountGuess = guessAccount(text, allAccountNames) ?? matchedParty.defaultAccount ?? null;
  const extractedLines = !opts.aiDraft?.lines?.length
    ? extractLineItemsFromText(text, allAccountNames, vatKind, isPartialVat)
    : [];
  const extractedSum = extractedLines.reduce((s, l) => s + l.amountCentavos, 0);
  const useMultiLines =
    extractedLines.length >= 2 &&
    (totalCentavos == null || (extractedSum >= totalCentavos * 0.4 && extractedSum <= totalCentavos * 1.35));

  const effectiveTotalCentavos =
    totalCentavos ?? (useMultiLines && extractedSum > 0 ? extractedSum : null);

  const lines: OcrResult["lines"] =
    opts.aiDraft?.lines?.length
      ? opts.aiDraft.lines.map((l) => {
          const amt = Math.round((l.qty || 1) * (l.ratePesos || 0) * 100);
          return {
            description: l.description,
            qty: l.qty || 1,
            rateCentavos: Math.round((l.ratePesos || 0) * 100),
            taxPct: l.taxPct ?? (vatKind === "vat" && !isPartialVat ? 12 : 0),
            amountCentavos: amt,
            accountGuess: guessAccount(l.description, allAccountNames) ?? matchedParty.defaultAccount ?? accountGuess,
          };
        })
      : useMultiLines
        ? extractedLines.map((l) => ({ ...l, accountGuess: l.accountGuess ?? matchedParty.defaultAccount ?? accountGuess }))
        : effectiveTotalCentavos
          ? (() => {
              const single = extractedLines[0];
              const singleClose =
                single && Math.abs(single.amountCentavos - effectiveTotalCentavos) <= Math.max(500, effectiveTotalCentavos * 0.25);
              return [
                {
                  description: singleClose
                    ? single.description
                    : matchedParty.name
                      ? `${matchedParty.name}${docNumber ? ` (${docNumber})` : ""}`
                      : docNumber ?? "Scanned item",
                  qty: 1,
                  rateCentavos: isPartialVat ? effectiveTotalCentavos : (subTotalCentavos ?? effectiveTotalCentavos),
                  taxPct: vatKind === "vat" && !isPartialVat ? 12 : 0,
                  amountCentavos: isPartialVat ? effectiveTotalCentavos : (subTotalCentavos ?? effectiveTotalCentavos),
                  accountGuess: (singleClose ? single.accountGuess : null) ?? matchedParty.defaultAccount ?? accountGuess,
                },
              ];
            })()
          : [];

  const bankRows: OcrResult["bankRows"] =
    opts.kind === "bank_statement"
      ? opts.aiDraft?.bankRows?.length
        ? opts.aiDraft.bankRows.map((r) => ({
            date: r.date,
            description: r.description,
            reference: r.reference ?? null,
            amount: Math.round(r.amountPesos * 100),
          }))
        : extractBankRowsFromText(text)
      : [];

  // Duplicate check
  let duplicate: OcrResult["duplicate"] = null;
  if (docNumber && (opts.kind === "bill" || opts.kind === "vendor_credit" || opts.kind === "credit_note")) {
    const [dup] = await rows<{ id: number; kind: string; number: string; date: string }>(
      db,
      sql`select id::int as id, kind, number, to_char(doc_date, 'YYYY-MM-DD') as date
          from book_doc
          where lower(number) = lower(${docNumber}) and voided_at is null
            and (${matchedParty.id ?? null}::int is null or supplier_id = ${matchedParty.id ?? null})
          limit 1`,
    );
    if (dup) duplicate = { docId: dup.id, kind: dup.kind, number: dup.number, date: dup.date };
  } else if (reference && opts.kind === "payment_slip") {
    const [dupPay] = await rows<{ id: number; number: string; date: string }>(
      db,
      sql`select p.id::int as id, i.code as number, to_char(p.paid_on, 'YYYY-MM-DD') as date
          from payment p join invoice i on i.id = p.invoice_id
          where lower(p.reference) = lower(${reference}) and p.removed_at is null limit 1`,
    );
    if (dupPay) duplicate = { docId: dupPay.id, kind: "payment", number: dupPay.number, date: dupPay.date };
  }

  if (!text && !opts.aiDraft) {
    warnings.push("No readable text was found in this file. Review the image side-by-side and type the fields.");
  }
  if (opts.kind === "bill" || opts.kind === "expense") {
    if (!matchedParty.id) warnings.push("Vendor was not matched in the directory — pick the vendor before saving.");
    if (supplierOrigin === "local" && !atcCode) warnings.push("TAMP rule: pick an ATC withholding code or no-withholding reason.");
    if (isPartialVat) warnings.push("Partial VAT detected — Manual Input VAT Override has been pre-filled.");
  }
  if (duplicate) {
    warnings.push(`Possible duplicate: ${duplicate.number} already exists on ${duplicate.date}.`);
  }

  const score =
    opts.kind === "bank_statement"
      ? bankRows.length > 0
        ? 3
        : 0
      : [matchedParty.id || glAgency, docNumber || reference, docDate, effectiveTotalCentavos].filter(Boolean).length;
  const confidence: OcrResult["confidence"] = score >= 3 ? "high" : score >= 1 ? "medium" : "low";

  return {
    kind: opts.kind,
    provider: opts.provider,
    aiConfigured: opts.aiConfigured,
    confidence,
    rawText: text.slice(0, 8000),
    party: matchedParty,
    docNumber,
    reference,
    docDate,
    dueDate,
    subTotalCentavos,
    vatCentavos,
    ewtCentavos,
    totalCentavos: effectiveTotalCentavos,
    isPartialVat,
    vatKind,
    purchaseType,
    atcCode,
    supplierOrigin,
    paymentMethod,
    moneyAccountGuess,
    glAgency,
    patientName: opts.aiDraft?.patientName ?? null,
    lines,
    bankRows,
    duplicate,
    warnings,
  };
}
