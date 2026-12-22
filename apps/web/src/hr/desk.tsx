// HR's dashboard (4 Dec 2026): HR's Home. The people, today, what waits for HR, this month's
// payroll and what comes next, each opening the HR page behind it. The API is hr/desk.ts.

import type { HrDesk, LeaveKind } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import {
  BadgeCheck,
  CalendarClock,
  CalendarDays,
  CalendarHeart,
  ChevronRight,
  ClipboardList,
  Clock,
  FileWarning,
  type LucideIcon,
  Plane,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  UserX,
  Wallet,
  Wrench,
} from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import { count, dayLabel, PageHead, PageState, Panel, peso, Status, Tile } from "../ui";

const LEAVE: Record<LeaveKind, string> = { vl: "Vacation leave", sl: "Sick leave", lwop: "Leave without pay", ml: "Maternity / Paternity", other: "Leave" };
const PAY_STATUS = {
  running: ["Month running", "info"],
  ready: ["Ready to release", "warn"],
  released: ["Released", "good"],
} as const;

const longDay = (day: string) =>
  new Date(`${day}T00:00:00+08:00`).toLocaleDateString("en-PH", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Manila" });

export function HrDeskPage() {
  const me = useMe();
  const query = useQuery({
    queryKey: ["hr", "desk"],
    queryFn: () => api<HrDesk>("/api/hr/desk"),
    refetchInterval: () => (document.visibilityState === "visible" ? 2 * 60_000 : false),
  });
  const data = query.data;
  if (!data) return <PageState query={query} what="HR's dashboard" />;
  const { people, day, waiting, payroll, comingUp } = data;
  const toDo = waiting.leave + waiting.forms + waiting.fixes + waiting.signUps;
  // Of the people attendance counts, as the Attendance page says it (the CEO doesn't clock in).
  const notIn = Math.max(0, day.staff - day.in - day.onLeave);
  const first = me.data?.name.split(" ")[0];

  return (
    <div className="flex flex-col gap-4">
      <PageHead title={first ? `Good day, ${first}` : "HR Dashboard"} sub={`${longDay(data.today)} · HR's day at a glance`} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Active" value={count(people.working)} sub={`${count(people.joining)} joining`} icon={Users} to="/hr/people" />
        <Tile
          label="In today"
          value={count(day.in)}
          sub={`${count(day.onLeave)} on leave · ${count(notIn)} not in yet · of ${count(day.staff)} who clock in`}
          icon={Clock}
          to="/hr/attendance"
        />
        <Tile
          label="For Your Approval"
          value={count(toDo)}
          sub={toDo ? "Leave, forms, fixes and sign-ups" : "All clear"}
          icon={ClipboardList}
          tone={toDo ? "warn" : "good"}
          to={waiting.leave + waiting.forms + waiting.fixes ? "/hr/leave" : "/hr/sign-ups"}
        />
        <Tile
          label="Vacant seats"
          value={count(people.vacant)}
          sub="Positions nobody holds"
          icon={UserX}
          tone={people.vacant ? "warn" : "plain"}
          to="/vacant-seats"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
          <Panel title="For Your Approval" count={toDo}>
            <ul className="divide-y divide-slate-100">
              <Row icon={CalendarDays} label="Leave requests" n={waiting.leave} to="/hr/leave" />
              <Row icon={ClipboardList} label="Forms (overtime, official business…)" n={waiting.forms} to="/hr/leave" />
              <Row icon={Wrench} label="Attendance fixes" n={waiting.fixes} to="/hr/leave" />
              <Row icon={UserCheck} label="Sign-ups to confirm" n={waiting.signUps} to="/hr/sign-ups" />
            </ul>
            {waiting.payChanges + waiting.payrollAtCeo > 0 && (
              <Link
                to="/approvals"
                className="flex items-center gap-2 border-t border-slate-100 bg-slate-50/60 px-4 py-2.5 text-[13px] text-slate-600 hover:bg-slate-50"
              >
                <BadgeCheck size={15} aria-hidden="true" className="text-slate-400" />
                At the CEO: {waiting.payChanges} salary {waiting.payChanges === 1 ? "change" : "changes"}, {waiting.payrollAtCeo}{" "}
                {waiting.payrollAtCeo === 1 ? "payroll" : "payrolls"}
                <ChevronRight size={15} aria-hidden="true" className="ml-auto text-slate-400" />
              </Link>
            )}
          </Panel>

          <Panel title="People">
            <ul className="divide-y divide-slate-100">
              <Row icon={UserPlus} label="Joining, not started yet" n={people.joining} to="/hr/people?view=joining" tone="info" />
              <Row icon={FileWarning} label="Records with details missing" n={people.detailsMissing} to="/hr/people?view=missing" />
              <Row icon={UserPlus} label="Joined this month" n={people.joinedThisMonth} to="/hr/people" tone="info" />
              <Row icon={UserMinus} label="Left this month" n={people.leftThisMonth} to="/hr/people?view=left" tone="info" />
            </ul>
          </Panel>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <Panel
            title="Payroll"
            actions={
              <Link to="/hr/payroll" className="text-[13px] font-semibold text-brand-dark hover:underline">
                Open payroll
              </Link>
            }
          >
            <div className="flex flex-col gap-3 px-4 py-3.5">
              {payroll.toRelease && (
                <Link
                  to={`/hr/payroll/${payroll.toRelease.key}`}
                  className="flex items-start gap-2.5 rounded-xl border border-warn/30 bg-warn-tint px-3 py-2.5 text-[13px] text-warn hover:brightness-[0.98]"
                >
                  <Wallet size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
                  <span>
                    <b>{payroll.toRelease.label}</b> has ended and isn't released yet. Pay day {dayLabel(payroll.toRelease.payDay, data.today)}.
                  </span>
                </Link>
              )}
              {payroll.current ? (
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{payroll.current.label}</span>
                    <Status tone={PAY_STATUS[payroll.current.status][1]}>{PAY_STATUS[payroll.current.status][0]}</Status>
                  </div>
                  <div className="mt-1 text-[13px] text-slate-500">Pay day {dayLabel(payroll.current.payDay, data.today)}</div>
                </div>
              ) : (
                <p className="text-[13px] text-slate-500">No payroll set up for this month.</p>
              )}
              {payroll.last && (
                <div className="border-t border-slate-100 pt-3 text-[13px] text-slate-600">
                  Last released: <b className="text-slate-900">{peso(payroll.last.net)}</b> to {count(payroll.last.people)} people
                </div>
              )}
            </div>
          </Panel>

          <Panel title="Coming up">
            <div className="flex flex-col gap-4 px-4 py-3.5 text-[13px]">
              <Upcoming icon={UserPlus} title="Starting" empty="Nobody starting soon.">
                {comingUp.starters.map((one) => (
                  <Line key={one.personId} to={`/hr/people/${one.personId}`} when={dayLabel(one.on, data.today)} what={one.name} sub={one.position} />
                ))}
              </Upcoming>
              <Upcoming icon={Plane} title="On leave, next 7 days" empty="No approved leave coming.">
                {comingUp.leave.map((one) => (
                  <Line
                    key={one.id}
                    to={`/hr/people/${one.personId}`}
                    when={one.from === one.to ? dayLabel(one.from, data.today) : `${dayLabel(one.from, data.today)} – ${dayLabel(one.to, data.today)}`}
                    what={one.name}
                    sub={LEAVE[one.kind]}
                  />
                ))}
              </Upcoming>
              <Upcoming icon={CalendarHeart} title="Holidays, next 30 days" empty="No holidays coming.">
                {comingUp.holidays.map((one) => (
                  <Line
                    key={one.day}
                    to="/hr/holidays"
                    when={dayLabel(one.day, data.today)}
                    what={one.name}
                    sub={one.kind === "regular" ? "Regular holiday" : "Special day"}
                  />
                ))}
              </Upcoming>
            </div>
          </Panel>
        </div>
      </div>
      <p className="flex items-center gap-1.5 text-xs text-slate-500">
        <CalendarClock size={14} aria-hidden="true" /> Refreshes every two minutes. Each figure opens the page behind it.
      </p>
    </div>
  );
}

/** One line of a list: what, how many, and where it opens. Zero reads quiet. */
function Row({ icon: Icon, label, n, to, tone = "warn" }: { icon: LucideIcon; label: string; n: number; to: string; tone?: "warn" | "info" }) {
  return (
    <li>
      <Link to={to} className="group flex items-center gap-3 px-4 py-3 hover:bg-slate-50/70">
        <Icon size={17} aria-hidden="true" className="shrink-0 text-slate-400 group-hover:text-slate-600" />
        <span className={`flex-1 text-sm ${n ? "text-slate-900" : "text-slate-500"}`}>{label}</span>
        <span
          className={`inline-grid h-6 min-w-6 place-items-center rounded-full px-2 text-xs font-semibold tabular-nums ${
            !n ? "bg-slate-100 text-slate-400" : tone === "warn" ? "bg-warn-tint text-warn" : "bg-info-tint text-info"
          }`}
        >
          {count(n)}
        </span>
        <ChevronRight size={16} aria-hidden="true" className="text-slate-300 group-hover:text-slate-500" />
      </Link>
    </li>
  );
}

function Upcoming({ icon: Icon, title, empty, children }: { icon: LucideIcon; title: string; empty: string; children: React.ReactNode[] }) {
  return (
    <section>
      <h3 className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase">
        <Icon size={13} aria-hidden="true" /> {title}
      </h3>
      {children.length ? <ul className="flex flex-col">{children}</ul> : <p className="text-slate-400">{empty}</p>}
    </section>
  );
}

function Line({ to, when, what, sub }: { to: string; when: string; what: string; sub: string | null }) {
  return (
    <li>
      <Link to={to} className="-mx-2 flex items-baseline gap-3 rounded-lg px-2 py-1.5 hover:bg-slate-50">
        <span className="w-24 shrink-0 text-slate-500 tabular-nums">{when}</span>
        <span className="min-w-0">
          <span className="block truncate font-medium text-slate-900">{what}</span>
          {sub && <span className="block truncate text-xs text-slate-500">{sub}</span>}
        </span>
      </Link>
    </li>
  );
}
