// Management's Home: who and when, four figures (what waits for them, orders today, this month,
// sales against the targets), what is held or with Dispatch, then the queue to approve with who
// sold what beside it. Nothing Management only looks at (Aryan, 15 Nov: how fast each approver
// is lives under Speed).

import type { CompanyKpis } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import { count, peso } from "../ui";
import { Figure, type Period } from "../home/figures";
import { todayWords } from "../home/home";
import { took, useWorkClock } from "../work-clock";
import { OrdersToCheck } from "../orders/board";

export function ManagementHome() {
  const me = useMe().data;
  const clock = useWorkClock();
  const [params] = useSearchParams();
  const location = useLocation();
  // "Waiting for you" and "on hold" open the queue below, on its tab: once per link followed,
  // after the page has drawn (a link opened from outside lands before the figures are read).
  const scrolledFor = useRef<string | null>(null);
  const period = (params.get("period") ?? "today") as Period;
  const day = params.get("day") ?? "";
  const kpis = useQuery({
    queryKey: ["orders", "company-kpis", period, day],
    queryFn: () =>
      api<CompanyKpis>(`/api/orders/company-kpis?period=${period}${day ? `&day=${day}` : ""}`),
    placeholderData: (previous) => previous,
    refetchInterval: 60_000,
  });
  const drawn = Boolean(me && kpis.data);
  useEffect(() => {
    if (!drawn || location.hash !== "#queue" || scrolledFor.current === location.key) return;
    scrolledFor.current = location.key;
    requestAnimationFrame(() =>
      document.getElementById("queue")?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  }, [drawn, location.hash, location.key]);
  if (!me) return null;
  const data = kpis.data;
  // The oldest wait in office hours and its lateness by the desk's own limit, as Speed counts
  // them (29 Nov: one rule; it counted the clock and called 4 clock hours late), written in Speed's
  // words (29 Nov, the full check: "3h 08m" here, "3h 7m" on Speed and Javed's for the same order).
  const waited = data?.oldestWaiting ? clock.waitedAt("pending_approval", data.oldestWaiting) : null;
  const oldest = waited === null ? null : `${took(waited)} in office hours`;
  const late = data?.oldestWaiting ? clock.lateAt("pending_approval", data.oldestWaiting) : false;

  // One common screen for the whole of Management (Aryan, 18 Nov): the desk's name, not a person's;
  // Management's own work only; the people beside it, each with their Start.
  return (
    <div className="mx-auto max-w-screen-2xl">
      <div className="min-w-0 space-y-4">
        <div>
          <div className="text-xs text-slate-500">{todayWords()}</div>
          <h1 className="text-[28px] font-semibold tracking-tight text-slate-900">Management desk</h1>
          <div className="mt-0.5 text-xs text-slate-500">
            Every order to approve, shared automatically among the people started (left).
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Figure
            label="Waiting for approval"
            value={data ? count(data.waiting) : "—"}
            sub={data ? (oldest ? `oldest ${oldest}` : "nothing waiting") : undefined}
            tone={late ? "warn" : undefined}
            to="/#queue"
          />
          <Figure
            label="On hold"
            value={data ? count(data.onHold) : "—"}
            sub="held with a reason"
            to="/on-hold"
          />
          <Figure
            label="Customers to check"
            value={data ? count(data.toReview) : "—"}
            sub="before their first order"
            to="/customers?review=1"
          />
          <Figure
            label="Orders today"
            value={data ? count(data.todayOrders) : "—"}
            sub={data ? peso(data.todayValue) : undefined}
            to="/orders"
          />
        </div>

        {/* The queue to approve, each card naming whose it is. */}
        <div id="queue" className="scroll-mt-20">
          <OrdersToCheck embedded />
        </div>
      </div>
    </div>
  );
}
