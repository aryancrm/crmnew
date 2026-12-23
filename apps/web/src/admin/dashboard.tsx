// The Admin's Home (30 Nov: "a proper dashboard for the admin side, with graphs, pies, the number of
// users active"): who is online and signing in, the accounts and their security, the activity
// log's last 30 days, and the system's health. Each figure opens the page that does the work.
// Read every minute; the figures come from /api/admin/dashboard (account/admin-dashboard.ts).

import type { AdminDashboard } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  KeyRound,
  LogIn,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  Users,
  Wifi,
} from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { AdminActions } from "./pending-actions";
import { Bars, Donut, type Slice } from "../team/charts";
import { CARD, count, PageHead, PageState, Status, Tile, timeLabel } from "../ui";

const ROLE_COLORS = ["#0ea5e9", "#10b981", "#8b5cf6", "#f59e0b", "#f43f5e", "#14b8a6", "#6366f1", "#84cc16", "#ec4899", "#64748b"];

const KIND_WORDS: Record<string, { label: string; tone: "good" | "bad" | "warn" | "info" | "plain" }> = {
  sign_in: { label: "Signed in", tone: "good" },
  sign_in_failed: { label: "Sign-in refused", tone: "bad" },
  sign_out: { label: "Signed out", tone: "plain" },
  look_start: { label: "Viewing as user", tone: "info" },
  look_end: { label: "Stopped viewing", tone: "plain" },
  act_start: { label: "Acting as user", tone: "warn" },
  act_end: { label: "Stopped acting", tone: "plain" },
  act_refused: { label: "Acting refused", tone: "bad" },
  change: { label: "Change while acting", tone: "warn" },
};

const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

export function AdminDashboardPage() {
  const query = useQuery({
    queryKey: ["admin", "dashboard"],
    queryFn: () => api<AdminDashboard>("/api/admin/dashboard"),
    refetchInterval: 60_000,
  });
  const data = query.data;
  if (!data) return <PageState query={query} what="the overview" />;
  const { people, online, days, system } = data;
  const twoStepShare = percent(people.twoStepOn, people.active);
  const last7 = days.slice(-7);
  const signIns7 = last7.reduce((sum, one) => sum + one.signIns, 0);
  const failed7 = last7.reduce((sum, one) => sum + one.failed, 0);
  const updated = query.dataUpdatedAt ? new Date(query.dataUpdatedAt).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" }) : "";

  const roles: Slice[] = data.roles.map((one, n) => ({
    label: one.label,
    value: one.count,
    color: ROLE_COLORS[n % ROLE_COLORS.length] as string,
  }));
  const status: Slice[] = [
    { label: "Assigned", value: people.assigned, color: "#10b981", to: "/admin/accounts" },
    { label: "Unassigned", value: people.unassigned, color: "#f59e0b", to: "/admin/accounts" },
    { label: "Deactivated", value: people.deactivated, color: "#94a3b8", to: "/admin/accounts" },
  ];
  const security: Slice[] = [
    { label: "Two-step on", value: people.twoStepOn, color: "#10b981" },
    { label: "Two-step off", value: people.active - people.twoStepOn, color: "#f43f5e" },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHead title="Dashboard" sub={`Users, sign-ins, pending actions and system health${updated ? ` · updated ${updated}` : ""}`} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          label="Online now"
          value={count(online.now)}
          sub={`Used the system in the last ${data.onlineMinutes} minutes`}
          icon={Wifi}
          tone={online.now ? "good" : "plain"}
        />
        <Tile
          label="Active users today"
          value={count(online.today)}
          sub={`${count(online.week)} this week · ${count(online.month)} in 30 days`}
          icon={Users}
        />
        <Tile
          label="Active accounts"
          value={count(people.active)}
          sub={people.unassigned ? `${count(people.unassigned)} waiting for HR to assign` : "All assigned to employees"}
          icon={KeyRound}
          to="/admin/accounts"
        />
        <Tile
          label="Two-step sign-in"
          value={`${twoStepShare}%`}
          sub={`${count(people.twoStepOn)} of ${count(people.active)} accounts protected`}
          icon={twoStepShare >= 80 ? ShieldCheck : ShieldAlert}
          tone={twoStepShare >= 80 ? "good" : twoStepShare >= 40 ? "warn" : "bad"}
          to="/admin/accounts"
        />
      </div>

      {/* What HR's changes leave for the Admin, and the accounts to put right (PLAN 52). */}
      <AdminActions />

      <div className="grid gap-4 xl:grid-cols-3">
        <Box
          className="xl:col-span-2"
          title="Sign-ins, last 30 days"
          sub={`${count(signIns7)} sign-ins and ${count(failed7)} refused in the last 7 days`}
          legend={[
            ["#0ea5e9", "Successful"],
            ["#f43f5e", "Refused"],
          ]}
        >
          <DayColumns
            days={days.map((one) => one.day)}
            label="Sign-ins each day"
            series={[
              { label: "Successful", color: "#0ea5e9", values: days.map((one) => one.signIns) },
              { label: "Refused", color: "#f43f5e", values: days.map((one) => one.failed) },
            ]}
          />
          <Since at={data.logSince} />
        </Box>
        <Box title="Users by role" sub={`${count(people.assigned)} assigned accounts`}>
          {roles.length ? <Donut slices={roles} middle={count(people.assigned)} label="users" centred /> : <Empty>No assigned accounts yet.</Empty>}
        </Box>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Box
          className="xl:col-span-2"
          title="Activity, last 30 days"
          sub="Changes saved in the system, and how many people worked each day"
          legend={[
            ["#8b5cf6", "Changes saved"],
            ["#10b981", "People active"],
          ]}
        >
          <DayColumns
            days={days.map((one) => one.day)}
            label="Changes and active people each day"
            series={[
              { label: "Changes saved", color: "#8b5cf6", values: days.map((one) => one.changes) },
              { label: "People active", color: "#10b981", values: days.map((one) => one.people) },
            ]}
            side
          />
          <Since at={data.logSince} />
        </Box>
        <div className="grid gap-4">
          <Box title="Account status">
            <Donut slices={status} middle={count(people.assigned + people.unassigned + people.deactivated)} label="accounts" size={104} />
          </Box>
          <Box title="Account security">
            <Donut slices={security} middle={`${twoStepShare}%`} label="protected" size={104} />
          </Box>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Box title="Most active, last 7 days" sub="Changes saved, by account">
          {data.busiest.length ? (
            <Bars
              rows={data.busiest.map((one) => ({ key: one.id, label: one.name, sub: one.roleLabel, value: one.changes }))}
              format={count}
              color="bg-violet-500"
            />
          ) : (
            <Empty>No changes saved in the last 7 days.</Empty>
          )}
        </Box>
        <Box title="Recent security events" sub="Sign-ins, refusals, viewing and acting as users" more={{ to: "/audit?kind=security", label: "Open the audit" }}>
          {data.recent.length ? (
            <ul className="-my-1 divide-y divide-slate-100">
              {data.recent.map((one) => {
                const kind = KIND_WORDS[one.kind] ?? { label: one.kind, tone: "plain" as const };
                return (
                  <li key={one.id} className="flex items-start justify-between gap-3 py-2 text-[13px]">
                    <div className="min-w-0">
                      <Status tone={kind.tone}>{kind.label}</Status>
                      <div className="truncate text-slate-600">
                        {one.who ?? "Unknown login"}
                        {one.through ? ` as ${one.through}` : ""}
                        {one.ip ? <span className="text-slate-400"> · {one.ip}</span> : null}
                      </div>
                    </div>
                    <span className="shrink-0 text-xs whitespace-nowrap text-slate-400">{timeLabel(one.at)}</span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty>Nothing recorded yet.</Empty>
          )}
        </Box>
        <Box title="System health">
          <ul className="-my-1 divide-y divide-slate-100 text-[13px]">
            <Health
              icon={LogIn}
              label="Refused sign-ins today"
              value={online.failedToday}
              tone={online.failedToday >= 10 ? "bad" : online.failedToday ? "warn" : "good"}
              to="/audit?kind=security"
            />
            <Health icon={ShieldAlert} label="Accounts locked now" value={people.locked} tone={people.locked ? "bad" : "good"} to="/admin/accounts" />
            <Health
              icon={KeyRound}
              label="Still on a temporary password"
              value={people.temporaryPassword}
              tone={people.temporaryPassword ? "warn" : "good"}
              to="/admin/accounts"
            />
            <Health icon={Users} label="Never signed in" value={people.neverSignedIn} tone={people.neverSignedIn ? "warn" : "good"} to="/admin/accounts" />
            <Health icon={Activity} label="Open sessions" value={online.sessions} tone="plain" sub={online.acting ? `${online.acting} acting as a user` : undefined} />
            <Health icon={UserPlus} label="Sign-ups waiting" value={system.signUpsWaiting} tone={system.signUpsWaiting ? "warn" : "good"} sub="HR confirms them" />
            <Health
              icon={Activity}
              label="Slow answers, 14 days"
              value={system.slowAnswers}
              tone={system.slowAnswers > 50 ? "warn" : "good"}
              sub={system.slowestPath ? `Slowest: ${system.slowestPath}` : undefined}
              to="/admin/slow-screens"
            />
          </ul>
        </Box>
      </div>
    </div>
  );
}

function Box({
  title,
  sub,
  legend,
  more,
  className = "",
  children,
}: {
  title: string;
  sub?: string;
  legend?: [string, string][];
  more?: { to: string; label: string };
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`${CARD} flex min-w-0 flex-col gap-4 p-5 ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-slate-900">{title}</h2>
          {sub && <p className="text-xs text-slate-500">{sub}</p>}
        </div>
        {legend && (
          <div className="flex flex-wrap gap-3 text-xs text-slate-600">
            {legend.map(([color, label]) => (
              <span key={label} className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm" style={{ background: color }} />
                {label}
              </span>
            ))}
          </div>
        )}
        {more && (
          <Link to={more.to} className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline">
            {more.label} <ArrowRight size={13} aria-hidden="true" />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

/** Columns by day: stacked (one on top of the other), or side by side with `side`. */
function DayColumns({
  days,
  series,
  label,
  side = false,
}: {
  days: string[];
  series: { label: string; color: string; values: number[] }[];
  label: string;
  side?: boolean;
}) {
  const top = Math.max(1, ...days.map((_, n) => (side ? Math.max(...series.map((one) => one.values[n] ?? 0)) : series.reduce((sum, one) => sum + (one.values[n] ?? 0), 0))));
  const every = Math.max(1, Math.ceil(days.length / 10));
  const scale = [top, Math.round(top / 2), 0];
  return (
    <div className="grid grid-cols-[auto_1fr] gap-x-2">
      <div className="flex h-44 flex-col justify-between text-right text-[10px] text-slate-400 tabular-nums">
        {scale.map((value, n) => (
          <span key={n}>{count(value)}</span>
        ))}
      </div>
      <div className="relative">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-44">
          {[0, 50, 100].map((at) => (
            <div key={at} className="absolute inset-x-0 border-t border-slate-100" style={{ top: `${at}%` }} />
          ))}
        </div>
        <div className="relative flex h-44 items-end gap-[3px]" role="img" aria-label={label}>
          {days.map((day, n) => {
            const tip = `${dayWords(day)}: ${series.map((one) => `${one.label} ${count(one.values[n] ?? 0)}`).join(" · ")}`;
            return (
              <div key={day} title={tip} className={`flex h-full min-w-0 flex-1 justify-center rounded-sm hover:bg-slate-50 ${side ? "items-end gap-px" : "flex-col-reverse"}`}>
                {series.map((one) => {
                  const value = one.values[n] ?? 0;
                  return (
                    <div
                      key={one.label}
                      className={`${side ? "w-1/2 max-w-2.5" : "mx-auto w-3/5 max-w-4"} rounded-t-[2px]`}
                      style={{ height: `${(value / top) * 100}%`, background: one.color, minHeight: value ? 2 : 0 }}
                    />
                  );
                })}
              </div>
            );
          })}
        </div>
        <div className="mt-1.5 flex gap-[3px] text-[10px] text-slate-400 tabular-nums">
          {days.map((day, n) => (
            <div key={day} className="min-w-0 flex-1 text-center">
              {n % every === 0 || n === days.length - 1 ? Number(day.slice(8)) : ""}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Health({
  icon: Icon,
  label,
  value,
  tone,
  sub,
  to,
}: {
  icon: typeof Activity;
  label: string;
  value: number;
  tone: "good" | "warn" | "bad" | "plain";
  sub?: string;
  to?: string;
}) {
  const colour = { good: "text-emerald-700", warn: "text-amber-700", bad: "text-rose-700", plain: "text-slate-900" }[tone];
  const body = (
    <>
      <Icon size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-slate-400" />
      <span className="min-w-0 flex-1">
        <span className="block text-slate-700">{label}</span>
        {sub && <span className="block truncate text-xs text-slate-400">{sub}</span>}
      </span>
      <span className={`shrink-0 font-semibold tabular-nums ${colour}`}>{count(value)}</span>
    </>
  );
  return (
    <li>
      {to ? (
        <Link to={to} className="-mx-2 flex items-start gap-2.5 rounded-lg px-2 py-2 hover:bg-slate-50">
          {body}
        </Link>
      ) : (
        <div className="flex items-start gap-2.5 py-2">{body}</div>
      )}
    </li>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-sm text-slate-400">{children}</p>;
}

/** The log began with this version: the days before it have no figures yet. */
function Since({ at }: { at: string | null }) {
  if (!at) return <p className="text-xs text-slate-400">Figures start from the first sign-in recorded.</p>;
  return <p className="text-xs text-slate-400">Recorded since {timeLabel(at)}.</p>;
}

const dayWords = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
