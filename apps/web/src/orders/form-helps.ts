// What the order form works out by itself (29 Nov, the walk's flow ideas on Marwin's orders): the day
// it is needed by starts on the next delivery day, + and − on a medicine step by its pack, and the fix
// form shows the papers Management sent the order back for.

import type { PaperKind } from "@2mg/api/types";
import { isWorkDay, type WorkSchedule } from "@2mg/api/work-time";

/** The next day Dispatch delivers after today: the company's next working day (not a Sunday, not a
 *  holiday). "Date needed" starts on it (it started empty: two or three presses on a phone's
 *  calendar each time); the seller changes it when the customer says another day. */
export function nextDeliveryDay(today: string, schedule: WorkSchedule, holidays: ReadonlySet<string>): string {
  let day = today;
  for (let n = 0; n < 14; n++) {
    day = new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    if (isWorkDay(day, schedule, holidays)) return day;
  }
  return day;
}

/** + and − on a medicine line move by its pack (a box of 30: 30 → 60, not 31), to the next whole
 *  pack; below one pack, by one piece. A pack of one moves by one. */
export function packStep(qty: number, pack: number, up: boolean): number {
  const size = Math.max(1, Math.floor(pack) || 1);
  if (size === 1) return up ? qty + 1 : Math.max(1, qty - 1);
  if (up) return (Math.floor(qty / size) + 1) * size;
  if (qty <= size) return Math.max(1, qty - 1);
  return Math.max(size, (Math.ceil(qty / size) - 1) * size);
}

/** The papers Management's words name when it sends an order back ("please add the patient's ID"),
 *  so the fix form shows those slots first (the ID's slot hid under "+ Another paper" though
 *  Management sent the order back for it). */
export function papersAskedIn(reason: string | null | undefined): PaperKind[] {
  const said = (reason ?? "").toLowerCase();
  if (!said) return [];
  const found: PaperKind[] = [];
  const ask = (kind: PaperKind, test: RegExp) => {
    if (test.test(said) && !found.includes(kind)) found.push(kind);
  };
  ask("senior_id", /\b(senior|osca|pwd)\b/);
  ask("valid_id", /\bid\b|\bidentification\b/);
  ask("prescription", /\bprescription\b|\brx\b/);
  ask("gl", /\bguarantee letter\b|\bgl\b/);
  ask("po", /\bpurchase order\b|\bp\.?o\b/);
  ask("payment_proof", /\bproof\b|\bslip\b/);
  ask("bir_2303", /\bbir\b|\b2303\b/);
  ask("lto_permit", /\blto\b/);
  ask("business_permit", /\bbusiness permit\b|\bmayor'?s permit\b/);
  // "ID" beside "senior" or "PWD" is their senior or PWD ID; the patient's own ID only when said so.
  return found.includes("senior_id") && !/\bpatient'?s\b|\bvalid\b/.test(said)
    ? found.filter((kind) => kind !== "valid_id")
    : found;
}
