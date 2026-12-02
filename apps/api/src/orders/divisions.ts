// What a field order carries as the hub's MedReps fill it in: the Division, the Sub-division and
// the Payment Terms agreed with the customer. Pure (no database), shared by the API and the web.
// The Divisions are the sales tracker's channels (Aryan, 19 Nov); the payment terms and the
// Sub-division rules are the hub's own (getmeds-frontend src/constants and OrderForm.jsx).

import { AGENCY_SHORT } from "../online/journey";

/** The Divisions: the sales tracker's eight channels, in its order (Aryan, 19 Nov: "we have 7 or 8
 *  channels, why so many Divisions?"; the tracker is God). Javed's RX Business and MD Telesales,
 *  Subir's B2B, BID and CLIDP, Vanessa's TeleSales and HOSP, Mhalou's MT. */
export const DIVISIONS = ["RX Business", "MD Telesales", "B2B", "BID", "CLIDP", "TeleSales", "HOSP", "MT"] as const;

/** The hub's finer Divisions (still on Zoho's history) and the tracker's channel each is now, where
 *  the November target sheet puts their people: "RX | NCL" and the rest are RX Business, "B2C | …"
 *  MD Telesales. The hub's MSA and PS had nobody and no orders. */
export const HUB_DIVISIONS: Record<string, string> = {
  URO: "RX Business",
  "B&B": "RX Business",
  STC: "RX Business",
  B2C: "MD Telesales",
  HOS: "HOSP",
  "TeleSales Anesthesia": "TeleSales",
};

/** A Division as written anywhere (the tracker's word, or the hub's older one, in any case) as the
 *  tracker's channel; null when it is neither. */
export function divisionOf(name: string | null | undefined): string | null {
  const said = name?.trim();
  if (!said) return null;
  const exact = DIVISIONS.find((one) => one === said) ?? HUB_DIVISIONS[said];
  if (exact) return exact;
  const lower = said.toLowerCase();
  return (
    DIVISIONS.find((one) => one.toLowerCase() === lower) ??
    Object.entries(HUB_DIVISIONS).find(([hub]) => hub.toLowerCase() === lower)?.[1] ??
    null
  );
}

/** A channel with no Division written on it is read by its code: the doctors' channel (RX) is the
 *  tracker's RX Business. So an Rx MedRep's order opens on their own Division like everyone's. */
export const CHANNEL_DIVISION: Record<string, string> = { RX: "RX Business" };

/** The Divisions a person's orders carry (Aryan, 19 Nov: a MedRep comes under one Division): their
 *  seats' own (the database's seat_division, migration 0114), the main seat's first, each once;
 *  with no seat, their channel's. */
export function divisionsOf(seats: (string | null)[] | null, channelDivision: string | null): string[] {
  const own = [...new Set((seats ?? []).map(divisionOf).filter((one): one is string => Boolean(one)))];
  if (own.length) return own;
  const channel = divisionOf(channelDivision);
  return channel ? [channel] : [];
}

/** Whom each Division's orders are usually for: the order form's customer list opens on these
 *  (every customer is one click away). Divisions not listed open on every customer. */
export const DIVISION_BUYERS: Record<string, string[]> = {
  "RX Business": ["patient", "doctor"],
  "MD Telesales": ["patient", "doctor"],
  B2B: ["drugstore", "distributor"],
  BID: ["government", "hospital"],
  CLIDP: ["distributor", "drugstore"],
  // The hub's TeleSales Anesthesia, most of TeleSales' history.
  TeleSales: ["hospital", "doctor"],
  HOSP: ["hospital", "doctor"],
  MT: ["drugstore", "distributor"],
};

/** The Divisions whose orders carry no Sub-division: RX Business goes by its Headquarters, the
 *  order's HQ being its MedRep's own (Aryan, 28 Nov: "the organisation chart, URO and Bone Care, is
 *  gone; the hierarchy is built on the Headquarters"; PLAN 31). */
export const NO_SUB_DIVISION = ["RX Business"];

/** The named Sub-divisions of the Divisions that have them: suggestions, never enforced. B2B's
 *  two are its teams, as the hub has them (CRR keeps accounts buying, NBD finds new ones). RX
 *  Business has none (NO_SUB_DIVISION): the hub's URO, STC and B&B places it had are gone. */
export const SUB_DIVISIONS: Record<string, string[]> = {
  B2B: ["CRR", "NBD"],
  HOSP: [
    "GENSAN",
    "PALAWAN",
    "BAGUIO",
    "BICOL",
    "CABANATUAN",
    "CAMANAVA",
    "CAVITE",
    "CDO",
    "COMMONWEALTH",
    "DAVAO NORTH",
    "DAVAO SOUTH",
    "ILOILO",
    "LAGUNA",
    "LAS PINAS",
    "MANILA VACANT",
    "MARIKINA",
    "NORTH CEBU",
    "PAMPANGA",
    "PARANAQUE",
    "PASAY",
    "QUEZON PROVINCE",
    "SOUTH CEBU",
    "TUGUEGARAO",
    "ZAMBOANGA",
  ],
};

/** The Payment Terms offered (Zoho's own list, PDC and NET first); any other can be typed. */
export const PAYMENT_TERMS = [
  "PDC 15",
  "PDC 30",
  "PDC 45",
  "PDC 60",
  "NET 15",
  "NET 30",
  "NET 45",
  "NET 60",
  "Due end of the month",
  "Due end of next month",
  "Advanced Payment",
  "Advanced Payment - Partial",
  "COD",
  "CASH",
  "Due on Receipt",
  "60% DP 40% UPON DEL",
  // "30 days", "45 Day" and "60 Day" left the list (1 Dec, the order walk: the same as NET 30, 45, 60);
  // an order that says them keeps its words and its days.
  "90 Day",
  "120 Day",
  "180 Day",
  "DSWD/PCSO",
  "OP",
  "INITIAL STOCKING",
  "Samples",
  "Donation/Charity",
];

/** The Division an order starts with: the MedRep's channel's (Management can change it). */
export function divisionOfChannel(code: string | null | undefined): string {
  switch (code) {
    case "HOSP":
    case "B2B":
    case "BID":
    case "MT":
      return code;
    case "TS":
      return "TeleSales";
    case "PAP":
    case "ONLINE":
      return "MD Telesales";
    default:
      return "";
  }
}

/** The hub's rule for what an order's Division brings with it (getmeds-frontend OrderForm.jsx
 *  divisionRule, 2 Oct 2026; Aryan, 19 Nov: "as soon as the MedRep puts the Division, the fields
 *  follow"), on the tracker's channels: the Sub-division (fixed, or CRR / NBD) and the Headquarter
 *  (filled, editable). RX Business has no Sub-division and its Headquarter is the MedRep's own HQ,
 *  filled by itself (`ownHq`, 28 Nov, PLAN 31): no more picking the hub's places. A
 *  patient-assistance order (a guarantee letter) in RX Business, MD Telesales or HOSP (the hub's
 *  B&B, URO, STC, B2C and HOS) has the Sub-division Telesales; its Headquarter is the seller's own
 *  HQ in RX Business and MD Telesales (28 Nov), Telesales in HOSP. Null: the Sub-division and
 *  Headquarter are typed. */
export const PAP_DIVISIONS = ["RX Business", "MD Telesales", "HOSP"];
/** The programmes a guarantee letter comes from (the hub's PAP list); one is the order's Source. */
export const PAP_PROGRAMS = ["DSWD", "PCSO", "Office of the President", "Other"] as const;
/** The prescription Divisions, Javed's Prescription Business (the hub's B2C, STC, URO and B&B):
 *  their orders carry a prescription, or say why there is none. */
export const RX_DIVISIONS = ["RX Business", "MD Telesales"];
export function divisionRule(
  division: string | null | undefined,
  pap: boolean,
): { sub?: string; subOptions?: string[]; hq: string; hqOptions?: string[]; ownHq?: boolean } | null {
  if (!division) return null;
  // A guarantee letter's order in Javed's business keeps its seller's own HQ (Aryan, 28 Nov: "Yes,
  // show TAFT"; it said the hub's "Telesales"); the Sub-division stays the hub's. The hospital
  // team's keeps the hub's both (its orders have no HQ of their own yet).
  if (pap && (division === "RX Business" || division === "MD Telesales")) return { sub: "Telesales", hq: "", ownHq: true };
  if (pap && PAP_DIVISIONS.includes(division)) return { sub: "Telesales", hq: "Telesales" };
  if (division === "RX Business") return { hq: "", ownHq: true };
  // MD Telesales (the hub's B2C): its HQ is its person's own, ON SITE as the sheet has it (28 Nov,
  // PLAN 32; it said the hub's "B2C").
  if (division === "MD Telesales") return { sub: "MD Telesales", hq: "", ownHq: true };
  if (division === "HOSP") return { sub: "Hospital", hq: "N/A" };
  if (division === "CLIDP") return { sub: "CLIDP", hq: "ON SITE" };
  if (division === "B2B") return { subOptions: ["CRR", "NBD"], hq: "ON SITE" };
  return null;
}

/** The Sub-division an area's name points at ("HOS | Pasay" -> "PASAY"), when it is a known one. */
export function subDivisionOfArea(
  division: string,
  area: string | null | undefined,
  title?: string | null,
): string {
  if (NO_SUB_DIVISION.includes(division)) return "";
  // B2B's are its two teams, never a place: the seat's own (an NBD's, a CRR's), else blank.
  if (division === "B2B") {
    const said = `${area ?? ""} ${title ?? ""}`;
    return /\bNBD\b/i.test(said) ? "NBD" : /\bCRR\b/i.test(said) ? "CRR" : "";
  }
  const place = (area ?? "").split("|").pop()?.trim().toUpperCase() ?? "";
  return (SUB_DIVISIONS[division] ?? []).find((name) => name === place) ?? place;
}

/**
 * What the CRM's money rules make of a typed Payment Term: paid before it goes out, cash on
 * delivery, or so many days after the invoice. Anything with a number of days in it (PDC 30,
 * NET 45, 60 Day) is credit for those days; Advanced Payment, CASH and Due on Receipt are paid
 * first; COD and a down payment with the rest on delivery are cash on delivery; the month-end
 * terms are 30 and 60 days; the government's and the rest are 60 days.
 */
export function termsOfLabel(label: string): {
  terms: "advance" | "cod" | "days";
  days: number | null;
  /** Paid by a particular date ("Pays by 2027-01-15"): its due day, whatever the invoice's. */
  payBy?: string | null;
} {
  const text = label.trim().toLowerCase();
  // Any particular date (Aryan, 18 Nov: "different dates"): due on that day.
  const by = text.match(/^pays by (\d{4}-\d{2}-\d{2})$/);
  if (by) {
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
    const days = Math.max(0, Math.round((Date.parse(`${by[1]}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000));
    return { terms: "days", days, payBy: by[1] };
  }
  // Months, as said ("3 months"): thirty days each.
  const months = text.match(/(\d+)\s*months?\b/);
  if (months) return { terms: "days", days: Number(months[1]) * 30 };
  const days = text.match(/(\d+)\s*(?:day|days)?\b/);
  if (/^(pdc|net)\b/.test(text) && days) return { terms: "days", days: Number(days[1]) };
  if (/\bday/.test(text) && days) return { terms: "days", days: Number(days[1]) };
  if (/advance|^cash$|due on receipt|bpo wallet|samples|donation|charity/.test(text))
    return { terms: "advance", days: null };
  if (/^cod$|upon del|on delivery/.test(text)) return { terms: "cod", days: null };
  if (/end of next month/.test(text)) return { terms: "days", days: 60 };
  if (/end of the month|^net$|initial stocking/.test(text)) return { terms: "days", days: 30 };
  return { terms: "days", days: 60 };
}

/** A guarantee letter as a way of paying, said where and as "Cash on delivery" or "Paid in advance"
 *  are (Aryan, 29 Nov: "why do you treat the guarantee letter so separately? It is just one way"):
 *  "Guarantee letter · PCSO", the agency's short name when the order names one. */
export const letterWay = (agency?: string | null): string => `Guarantee letter${agency ? ` · ${agency}` : ""}`;

/** The names of Management's checks a send-back reason starts with, as its order page names them
 *  (since 29 Nov "Customer & papers"; the older names stay for reasons written before). */
const CHECK_NAMES = ["Customer & papers", "RX & documents", "Documents", "Medicines & price", "Stock & warehouse", "Customer & licence"];

/** A send-back reason with its check's name first (29 Nov, the re-check: the reason window opened
 *  with "RX & documents: " and the words typed went before it, so 2MG-500074's page read
 *  "…send it again unchanged.RX & documents:"): a name left bare at the end goes to the front. */
export function tidyReason(reason: string): string {
  const text = reason.trim();
  for (const name of CHECK_NAMES) {
    const tail = `${name}:`;
    if (text.length > tail.length && text.endsWith(tail)) {
      const said = text.slice(0, -tail.length).trim();
      if (said) return `${tail} ${said}`;
    }
  }
  return text;
}

/** An agency's code ("pcso") in its short name ("PCSO"); a name typed on an order ("Office of the
 *  President") as it is, as the customer's page and Collections name it. */
export const agencyShort = (code?: string | null): string | null =>
  code ? (AGENCY_SHORT[code.toLowerCase()] ?? code) : null;

/** Where an order came from: the hub's Source list, asked on every order the field places. */
/** A doctor's referral: a patient the doctor sent. Its doctor is named, always (Aryan, 28 Nov: "on a
 *  referral order the doctor's name must be put"), so it counts on the HQ's doctor list. */
export const REFERRAL_SOURCE = "Patient order referred by doctor";

export const ORDER_SOURCES = [
  "Doctor order",
  "Patient order referred by doctor",
  "Patient order referred by patient",
  "Emergency purchase",
  "Hospital PO",
  "Distributor order",
  "Bidding Order",
  "B2C Order",
  "PCSO",
  "IAPF",
  "DSWD",
  "Office of the President",
  "Digital Marketing",
] as const;

/** An order's type, picked first on the order form (Aryan, 19 Nov: "pick it first, as the Online
 *  case's GL, PWD and Regular, and the whole order follows it"): whose order it is, and so which
 *  papers it carries. */
export const ORDER_TYPES = ["patient", "senior_pwd", "gl", "po", "no_po"] as const;
export type OrderTypeKey = (typeof ORDER_TYPES)[number];
export const ORDER_TYPE_LABEL: Record<OrderTypeKey, string> = {
  patient: "Patient",
  senior_pwd: "Senior / PWD",
  gl: "Guarantee letter",
  po: "With their PO",
  no_po: "No PO",
};
/** What each type asks for, in a few words. */
export const ORDER_TYPE_HINT: Record<OrderTypeKey, string> = {
  patient: "Prescription and the patient's ID",
  senior_pwd: "Prescription, ID and their senior or PWD ID: 20% off, no VAT",
  gl: "Prescription, ID and the guarantee letter",
  po: "Their purchase order: its number and the paper",
  no_po: "A business buying without a PO",
};
/** A patient's medicines (their own order, or one for a patient through a hospital or doctor). */
export const isPatientType = (type: string | null | undefined): boolean =>
  type === "patient" || type === "senior_pwd" || type === "gl";
/** The types in the order a Division's orders usually are: a patients' Division's first. */
export function orderTypesFor(division: string | null | undefined): OrderTypeKey[] {
  const buyers = (division && DIVISION_BUYERS[division]) || [];
  return buyers[0] === "patient"
    ? ["patient", "senior_pwd", "gl", "no_po", "po"]
    : ["po", "no_po", "patient", "senior_pwd", "gl"];
}

/** Whether the customer's purchase order (their PO to us, not ours to a supplier) comes with the
 *  order. Its type says so (19 Nov): "With their PO" needs it, a patient's own order never has
 *  one, any other business may give one. An order placed before types: needed when it came as a
 *  Hospital PO or a bidding order, never from a patient, else when they give one. A needed one
 *  missing shows on Management's Documents check, which decides; it never stops the order. */
export function poExpected(order: {
  type?: string | null;
  kind: string | null | undefined;
  source?: string | null;
}): "never" | "optional" | "expected" {
  if (order.type === "po") return "expected";
  if (!order.kind || order.kind === "patient") return "never";
  if (order.type) return "optional";
  return order.source === "Bidding Order" || order.source === "Hospital PO" ? "expected" : "optional";
}
