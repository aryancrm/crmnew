// How a payment's recording time reads beside the day it was paid on, for every list of payments
// (Money received, an invoice's payments). Its pages moved (29 Nov, Finance rebuilt): Payments
// received is Money received (received.tsx), Customers owe is Money to collect (collect.tsx), Refunds
// owed is Refunds & returns (refunds.tsx).

import { manilaDay, timeLabel } from "../ui";

/** When a payment was recorded, beside the day it was paid on: the time alone when it is that very
 *  day ("10:39 AM"), so the row says its day once (29 Nov, the structure check: "29 Nov 2026" and
 *  "Nov 29, 10:39 AM" on every row); with its own day when recorded on another ("Nov 30, 9:05 AM").
 *  Money received and an invoice's payments read it. */
export const recordedAt = (at: string, paidOn: string) =>
  manilaDay(at) === paidOn
    ? new Intl.DateTimeFormat("en-PH", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" }).format(new Date(at))
    : timeLabel(at);
