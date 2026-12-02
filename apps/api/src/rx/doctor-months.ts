// A doctor's buying by month, split by the way it came (the doctor master, 29 Nov): his clinic's
// own orders (dispense) and the orders of the patients he sent (referral, a guarantee letter's
// among them). Read from the very rows Headquarters and My prescriptions count
// (team/headquarters.ts doctorOrdersWithPending, by the doctor's key), so each figure is theirs.

import { type DoctorOrder, wayOfSource } from "../team/headquarters";

export type WayMonth = { month: string; dispense: number; referral: number; dispenseOrders: number; referralOrders: number };

/** The last `count` months up to `today`'s ("2026-06" … "2026-11"), oldest first. */
export function monthsUpTo(today: string, count: number): string[] {
  const [year, month] = today.slice(0, 7).split("-").map(Number) as [number, number];
  const out: string[] = [];
  for (let back = count - 1; back >= 0; back -= 1) {
    const at = new Date(Date.UTC(year, month - 1 - back, 1));
    out.push(at.toISOString().slice(0, 7));
  }
  return out;
}

/** Each doctor's (by key) buying in each of the months asked, dispense and referral apart, in
 *  centavos; an order of no way (no Source a doctor's order has) is left out, as Headquarters does. */
export function byMonthAndWay(orders: Pick<DoctorOrder, "dkey" | "day" | "total" | "way">[], months: string[]): Map<string, WayMonth[]> {
  const out = new Map<string, WayMonth[]>();
  for (const order of orders) {
    const way = wayOfSource(order.way);
    if (!way) continue;
    const index = months.indexOf(order.day.slice(0, 7));
    if (index < 0) continue;
    const rows = out.get(order.dkey) ?? months.map((month) => ({ month, dispense: 0, referral: 0, dispenseOrders: 0, referralOrders: 0 }));
    const row = rows[index] as WayMonth;
    if (way === "dispense") {
      row.dispense += order.total;
      row.dispenseOrders += 1;
    } else {
      row.referral += order.total;
      row.referralOrders += 1;
    }
    out.set(order.dkey, rows);
  }
  return out;
}

/** How he buys now: this month's way(s) against last month's ("Dispense → Referral" when it
 *  changed; "none this month" when he bought last month and not this one). */
export type BuyWay = "dispense" | "referral" | "both" | "none";
export function howHeBuys(rows: WayMonth[] | undefined): { now: BuyWay; before: BuyWay } {
  const wayOf = (row?: WayMonth): BuyWay =>
    !row || (row.dispenseOrders === 0 && row.referralOrders === 0)
      ? "none"
      : row.dispenseOrders > 0 && row.referralOrders > 0
        ? "both"
        : row.dispenseOrders > 0
          ? "dispense"
          : "referral";
  const last = rows?.[rows.length - 1];
  const before = rows?.[rows.length - 2];
  return { now: wayOf(last), before: wayOf(before) };
}

/** The first day of the window that covers `count` months up to today. */
export const windowStart = (today: string, count: number) => `${monthsUpTo(today, count)[0]}-01`;
