// What Management checks on an order, at a glance on top of its card and in the table (Aryan):
// the price against the buyer's list, the stock, the papers that kind of buyer sends (a
// hospital's own purchase order, a patient's prescription) and the customer (new, licence,
// owing), and the MedRep's note when they wrote one. Each is a word with a dot before it, no box (Aryan): green when fine, yellow when it
// needs a look, grey when it is only for information; the full words are on hover.

import type { CustomerKind, OrderFinding, PaperKind } from "@2mg/api/types";
import { count, dayLabel, peso } from "../ui";
import { lineAmount } from "@2mg/api/price";

/** The papers a buyer is checked by, in a word each: a patient's prescription and ID (and the
 *  senior / PWD ID or the agency's letter when the order's road asks for it), a business's PO when
 *  it came with one, a prescription Division's prescription. */
const PAPER_WORD: Partial<Record<PaperKind, string>> = {
  prescription: "Prescription",
  valid_id: "ID",
  senior_id: "Senior / PWD ID",
  gl: "Guarantee letter",
  po: "Their PO",
  med_cert: "Medical certificate",
};
/** The papers an order needs, in those words ("Prescription · ID"); the slip and the receipt are
 *  Finance's and Dispatch's. */
export const paperWordsOf = (needed: { kind: PaperKind; label: string }[]): string =>
  needed
    .filter((row) => row.kind !== "payment_proof" && row.kind !== "dr")
    .map((row) => PAPER_WORD[row.kind] ?? row.label)
    .join(" · ");

/** What "Customer & papers" checks of the customer, said for who they are (Aryan, 29 Nov: "a customer
 *  doesn't have a licence"): a patient what they owe; a doctor his PRC licence; a hospital, drugstore
 *  or business its licence and BIR papers; then what they owe. The order's page and the cards both
 *  say it this way. */
export function customerWordsOf(facts: {
  /** A patient's own order, or one for a patient through a hospital or a doctor. */
  patient: boolean;
  kind: CustomerKind;
  licenceNo: string | null;
  licenceExpires: string | null;
  /** Their BIR 2303 on file (the order's or their own). */
  bir: boolean;
  /** What they owed before this order (centavos). */
  owed: number;
}): string {
  const owes = facts.owed > 0 ? `owes ${peso(facts.owed)}, nothing overdue` : "owes nothing";
  if (facts.patient) return owes;
  if (facts.kind === "doctor") return `${facts.licenceNo ? "PRC licence" : "No PRC licence on file"} · ${owes}`;
  return [
    facts.licenceExpires
      ? `Licence till ${dayLabel(facts.licenceExpires)}`
      : facts.licenceNo
        ? "Licence on file"
        : "No licence on file",
    facts.bir ? "BIR papers" : "No BIR papers",
    owes,
  ].join(" · ");
}

/** "Medicines & price" when fine: how many medicines, at the list price or not, and the total. */
export function priceWordsOf(items: { qty: number; listPrice: number; unitPrice: number; free: boolean }[], total: number): string {
  const paid = items.filter((item) => !item.free);
  const atList = paid.every((item) => item.unitPrice >= item.listPrice);
  return `${count(paid.length)} ${paid.length === 1 ? "medicine" : "medicines"}${atList ? " at list price" : ""} · ${peso(total)}`;
}

/** The paper each kind of buyer sends with an order. */
const PAPER_FOR: Partial<Record<CustomerKind, { kind: PaperKind; label: string }>> = {
  hospital: { kind: "po", label: "PO" },
  distributor: { kind: "po", label: "PO" },
  drugstore: { kind: "po", label: "PO" },
  government: { kind: "po", label: "PO" },
  patient: { kind: "prescription", label: "Rx" },
};

type Checked = { key: string; tone: "ok" | "warn" | "info"; label: string; title: string };

export function checksOf(card: {
  findings: OrderFinding[];
  papers: PaperKind[];
  customerKind: CustomerKind;
  /** An order for one patient through a hospital or a doctor: checked as a patient's. */
  patientOrder?: boolean;
  /** Its type (19 Nov): "With their PO" asks for the PO; "No PO" doesn't mention one. */
  orderType?: string | null;
  items?: { qty: number; listPrice: number; unitPrice: number; free: boolean }[];
  /** Management's own reading (Aryan, 19 Nov): papers on file count as fine only once someone
   *  looked at them by hand and said so; until then they are "to check". */
  manual?: boolean;
  papersCheckedAt?: string | null;
  papersCheckedBy?: string | null;
  /** The papers the order's page says are missing, from the API's paper list (a card's): said the
   *  same here (29 Nov, the full check: a card read "4 of 4 fine" or "Rx & ID attached" where the
   *  order's page said "No Prescription", "No patient ID"). */
  missingPapers?: string[];
}): Checked[] {
  const found = (kinds: OrderFinding["kind"][]) =>
    card.findings.filter((one) => kinds.includes(one.kind));
  const one = (key: string, kinds: OrderFinding["kind"][], fine: string, fineTitle: string) => {
    const list = found(kinds);
    return list.length
      ? {
          key,
          tone: "warn" as const,
          label: list[0]?.short ?? fine,
          title: list.map((item) => item.text).join("\n"),
        }
      : { key, tone: "ok" as const, label: fine, title: fineTitle };
  };
  // How far below the buyer's list the paid lines come to, said on the price check itself.
  const paid = (card.items ?? []).filter((item) => !item.free);
  const list = paid.reduce((sum, item) => sum + item.qty * item.listPrice, 0);
  const offered = paid.reduce((sum, item) => sum + lineAmount(item.qty, item.unitPrice), 0);
  const off = list > 0 && offered < list ? Math.round((1 - offered / list) * 100) : 0;
  const price = one("price", ["price"], "Price OK", "Every medicine at this buyer's list price");
  if (off > 0) price.label = `Price ${off}% below list`;
  const out: Checked[] = [
    price,
    one("stock", ["stock"], "In stock", "Everything on it is free on the shelf"),
  ];
  // What the MedRep wrote on the order: Management reads it before approving (Aryan, 17 Nov).
  const note = found(["note"])[0];
  if (note) out.unshift({ key: "note", tone: "warn", label: note.short, title: note.text });
  // A hospital's (or distributor's) purchase order is their own paper, which the MedRep brings
  // when they gave one: for information, never a problem. A patient's prescription is needed for
  // a prescription medicine.
  // A patient's order: the prescription and the ID, which Management checks.
  const patient = card.customerKind === "patient" || card.patientOrder;
  const rx = found(["rx"]);
  const paper = patient || card.orderType === "no_po" ? undefined : PAPER_FOR[card.customerKind];
  if (patient)
    out.push(
      rx.length
        ? {
            key: "paper",
            tone: "warn",
            label: rx.map((item) => item.short).join(", "),
            title: rx.map((item) => item.text).join("\n"),
          }
        : {
            key: "paper",
            tone: "ok",
            label: "Rx & ID attached",
            title: "Prescription and ID on file",
          },
    );
  // An order with their PO: the PO is asked for, as the order's page asks (19 Nov).
  if (paper?.kind === "po" && card.orderType === "po" && !card.papers.includes("po"))
    out.push({
      key: "paper",
      tone: "warn",
      label: "No PO attached",
      title: "An order with their PO: attach the customer's purchase order.",
    });
  else if (paper)
    out.push(
      card.papers.includes(paper.kind)
        ? {
            key: "paper",
            tone: "ok",
            label: paper.kind === "po" ? "Their PO attached" : "Rx attached",
            title:
              paper.kind === "po"
                ? "The customer's purchase order is on file"
                : "The prescription is on file",
          }
        : paper.kind === "po"
          ? {
              key: "paper",
              tone: "info",
              label: "No PO from them",
              title:
                "The customer's own purchase order (their paper asking us for these medicines) isn't attached. Optional: the MedRep adds it when they gave one.",
            }
          : {
              key: "paper",
              tone: "warn",
              label: "No prescription",
              title: "No prescription attached yet",
            },
    );
  // What the order's page says is missing comes first, in its words ("No Prescription").
  if (card.missingPapers?.length) {
    const said: Checked = {
      key: "paper",
      tone: "warn",
      label: `No ${card.missingPapers.join(", ")}`,
      title: `Not on file yet: ${card.missingPapers.join(", ")}`,
    };
    const at = out.findIndex((item) => item.key === "paper");
    if (at >= 0) out[at] = said;
    else out.push(said);
  }
  // Management's reading: a paper on file is never fine by itself; a person reads it and says so.
  const readable = card.papers.filter((kind) => kind !== "payment_proof" && kind !== "dr");
  if (card.manual && readable.length) {
    const at = out.findIndex((item) => item.key === "paper");
    const checked: Checked = card.papersCheckedAt
      ? { key: "paper", tone: "ok", label: "Papers checked", title: `Checked by hand${card.papersCheckedBy ? ` by ${card.papersCheckedBy}` : ""}` }
      : { key: "paper", tone: "warn", label: "Papers to check", title: "Papers are on file: open each and say they are right" };
    // Something missing (a patient's prescription) stays the first thing said.
    if (at >= 0 && out[at]?.tone !== "warn") out[at] = checked;
    else if (at < 0) out.push(checked);
  }
  const proof = found(["papers"]);
  if (proof.length)
    out.push({
      key: "proof",
      tone: "warn",
      label: proof[0]?.short ?? "No payment proof",
      title: proof.map((item) => item.text).join("\n"),
    });
  out.push(
    one(
      "customer",
      ["customer", "licence", "owes", "credit"],
      "Customer OK",
      // Never a licence for a patient (Aryan, 29 Nov).
      patient ? "Checked customer, nothing overdue" : "Checked customer, licence in date, nothing overdue",
    ),
  );
  return out;
}

const DOT = { ok: "bg-good-fill", warn: "bg-amber-400", info: "bg-slate-300" };

export function Checks({
  card,
  small = false,
  wrap = false,
}: {
  card: Parameters<typeof checksOf>[0];
  /** The table's: only what needs a look, on one line ("All fine" when nothing does). */
  small?: boolean;
  /** A card's: what needs a look goes on as many lines as it takes (29 Nov, the walk: on a phone the
   *  row ran off the card, "No payment proof • N…"). */
  wrap?: boolean;
}) {
  const all = checksOf(card);
  // The card shows what is fine and what needs a look; information only (no PO from a hospital)
  // stays on the order's page. The table shows only what needs a look.
  const shown = all.filter((one) => (small ? one.tone === "warn" : one.tone !== "info"));
  const list: Checked[] = shown.length
    ? shown
    : [
        {
          key: "fine",
          tone: "ok",
          label: "All fine",
          title: all.map((one) => one.title).join("\n"),
        },
      ];
  return (
    <span className={`flex min-w-0 gap-x-3 gap-y-0.5 ${small && !wrap ? "flex-nowrap" : "flex-wrap"}`}>
      {list.map((one) => (
        <span
          key={one.key}
          title={one.title}
          className={`inline-flex items-center gap-1.5 font-semibold ${wrap ? "" : "whitespace-nowrap"} ${small ? "text-[11px]" : "text-[11.5px]"} ${
            one.tone === "info" ? "text-slate-500" : "text-slate-800"
          }`}
        >
          <span className={`size-1.5 shrink-0 rounded-full ${DOT[one.tone]}`} aria-hidden="true" />
          {one.label}
        </span>
      ))}
    </span>
  );
}
