// The CEO's People overview (1 Dec 2026, docs/PLAN.md 34): HR keeps every person's data, the CEO
// sees the whole at once, read only. Each figure opens HR's page behind it. The API is
// hr/overview.ts.

import type { PeopleOverview } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, CalendarDays, Clock, UserMinus, UserPlus, Users, UserX, Wallet } from "lucide-react";
import { api } from "../api";
import { Bars } from "../team/charts";
import { CARD, count, PageHead, PageState, peso, Tile } from "../ui";

const monthName = (key: string) => {
  const [year = 2000, month = 1] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleString("en-PH", { month: "long", year: "numeric", timeZone: "UTC" });
};

export function PeopleOverviewPage() {
  const query = useQuery({
    queryKey: ["hr", "overview"],
    queryFn: () => api<PeopleOverview>("/api/hr/overview"),
    refetchInterval: 5 * 60_000,
  });
  const data = query.data;
  if (!data) return <PageState query={query} what="the people overview" />;
  const [last, before] = data.payroll;
  const waiting = data.payChangesWaiting + data.payrollWaiting;
  return (
    <div className="flex flex-col gap-4">
      <PageHead title="People" sub="The company's people at a glance. HR keeps the records; this page only shows them." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Headcount" value={count(data.headcount)} sub="Working now" icon={Users} to="/hr/people" />
        <Tile
          label="In today"
          value={count(data.today.in)}
          sub={`${count(data.today.onLeave)} on leave`}
          icon={Clock}
          to="/hr/attendance"
        />
        <Tile label="Vacant seats" value={count(data.vacant)} sub="Positions nobody holds" icon={UserX} tone={data.vacant ? "warn" : "plain"} to="/vacant-seats" />
        <Tile
          label="Waiting for your yes"
          value={count(waiting)}
          sub={`${data.payChangesWaiting} salary · ${data.payrollWaiting} payroll`}
          icon={BadgeCheck}
          tone={waiting ? "warn" : "good"}
          to="/approvals"
        />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Joined this month" value={count(data.month.joiners)} icon={UserPlus} to="/hr/people?stage=joining" />
        <Tile label="Left this month" value={count(data.month.leavers)} icon={UserMinus} to="/hr/people?stage=left" />
        <Tile label="Overtime this month" value={count(data.month.overtimeForms)} sub="Approved overtime forms" icon={CalendarDays} to="/hr/leave" />
        <Tile
          label="Last payroll"
          value={last ? peso(last.net) : "None yet"}
          sub={
            last
              ? `${monthName(last.month)} · ${last.people} people${before ? ` · ${last.net >= before.net ? "up" : "down"} ${peso(Math.abs(last.net - before.net))} on ${monthName(before.month)}` : ""}`
              : "No payroll released"
          }
          icon={Wallet}
          to="/hr/payroll"
        />
      </div>
      <section className={`${CARD} flex flex-col gap-4 p-5`}>
        <div>
          <h2 className="text-[15px] font-semibold text-slate-900">People by business</h2>
          <p className="text-xs text-slate-500">Everyone working now, by the business they sell in</p>
        </div>
        {data.byBusiness.length ? (
          <Bars rows={data.byBusiness.map((one) => ({ key: one.name, label: one.name, value: one.people }))} format={count} color="bg-teal-500" />
        ) : (
          <p className="py-6 text-center text-sm text-slate-400">Nobody working yet.</p>
        )}
      </section>
    </div>
  );
}
