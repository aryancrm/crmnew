// What a customer's PO says, found in its read text (PLAN 44): the order form fills it in, and
// the MedRep checks it and changes it if it is wrong. No database here, so the web app uses it too.

/** "PO No.: PO-2026-118842", "P.O. # 4500123", "Purchase Order Number 2026-0042", "PO#88123". */
const PO_NUMBER = [
  /\b(?:P\.?\s?O\.?|PURCHASE\s+ORDER)\s*(?:NO\.?|NUMBER|NUM\.?|#)\s*[:#.\-]?\s*([A-Z0-9][A-Z0-9\-/]{2,30})/i,
  /\bPO\s*#\s*([A-Z0-9][A-Z0-9\-/]{2,30})/i,
  /\b(PO[-\s]?\d{4}(?:[-/]?\d{2,10}){1,3})\b/i,
];

export function poFromText(text: string): { poNumber: string | null } {
  for (const rule of PO_NUMBER) {
    const found = rule.exec(text)?.[1]?.replace(/[-/.]+$/, "").toUpperCase();
    if (found && /\d/.test(found)) return { poNumber: found.replace(/\s+/g, "-") };
  }
  return { poNumber: null };
}
