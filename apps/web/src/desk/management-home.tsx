// Management's Home: the queue to approve, titled as the menu names it ("Orders to approve"), with
// who sold what on each card. Each count is said once (29 Nov, the office pages' check): the
// queue's heading and tabs count what waits, what is on hold and the customers to check, as the
// menu's badges do, so the four boxes that said them again over the queue are gone; "Orders today"
// opened every order, not today's. What only the boxes said stays, in one line over the title: the
// day, and how long the oldest order has waited in office hours (in Speed's words, late in amber).
// Nothing Management only looks at (Aryan, 15 Nov: how fast each approver is lives under Speed).

import type { CompanyKpis } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import { useMe } from "../auth";
import { todayWords } from "../home/home";
import { took, useWorkClock } from "../work-clock";
import { OrdersToCheck } from "../orders/board";

/** The line over the queue: the day, and the oldest wait when an order waits. */
export function oldestWords(waited: number | null): string | null {
  return waited === null ? null : `the oldest has waited ${took(waited)} in office hours`;
}

export function ManagementHome() {
  const me = useMe().data;
  const clock = useWorkClock();
  const kpis = useQuery({
    queryKey: ["orders", "company-kpis", "today", ""],
    queryFn: () => api<CompanyKpis>("/api/orders/company-kpis?period=today"),
    placeholderData: (previous) => previous,
    refetchInterval: 60_000,
  });
  if (!me) return null;
  const data = kpis.data;
  // The oldest wait in office hours and its lateness by the desk's own limit, as Speed counts
  // them (29 Nov: one rule; it counted the clock and called 4 clock hours late), written in Speed's
  // words (29 Nov, the full check: "3h 08m" here, "3h 7m" on Speed and Javed's for the same order).
  const waited = data?.oldestWaiting && data.waiting > 0 ? clock.waitedAt("pending_approval", data.oldestWaiting) : null;
  const late = data?.oldestWaiting ? clock.lateAt("pending_approval", data.oldestWaiting) : false;
  const oldest = oldestWords(waited);

  // One common screen for the whole of Management (Aryan, 18 Nov): the desk's work only; its
  // people beside it, each with their Take orders, and the orders shared among those taking them.
  return (
    <div className="mx-auto max-w-screen-2xl">
      <div className="mb-1 text-xs text-slate-500">
        {todayWords()}
        {oldest && (
          <>
            {" · "}
            <span className={late ? "font-semibold text-amber-700" : undefined}>{oldest}</span>
          </>
        )}
      </div>
      <OrdersToCheck title="Orders to approve" />
    </div>
  );
}
