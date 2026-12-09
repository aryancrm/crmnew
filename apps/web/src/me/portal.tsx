// The employee portal's Home (4 Dec 2026): where everyone lands after signing in. Their day, their
// leave, their last payslip and the papers waiting for them, each opening its own page; then the
// apps they may open (the same list as the sidebar's Workspace). A desk's shared screen has none.

import type { MyDay, MyDocuments, MyLeave, MyPayslips } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, ChevronRight, Clock, FileText, ReceiptText } from "lucide-react";
import { Link, Navigate } from "react-router-dom";
import { api } from "../api";
import { useMe, useMyPermissions } from "../auth";
import { greeting } from "../home/home";
import { clock } from "../hr/parts";
import { hasPortal, ownsHrSelf, workspaceApps } from "../menus";
import { heroLogo } from "../portal/hero-logos";
import { dayLabel, PageHead, Panel, peso, Tile } from "../ui";
import { workspaceOf } from "../workspaces";

const longDay = (day: string) =>
  new Date(`${day}T00:00:00+08:00`).toLocaleDateString("en-PH", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Manila" });
const manilaToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });

export function PortalHome() {
  const me = useMe();
  const person = me.data;
  const onTop = useMyPermissions().data?.onTop;
  const self = person ? ownsHrSelf(person) : false;
  const day = useQuery({ queryKey: ["my-day"], queryFn: () => api<MyDay>("/api/hr/my-day"), enabled: self });
  const leave = useQuery({ queryKey: ["hr", "leave", "mine"], queryFn: () => api<MyLeave>("/api/hr/leave/mine"), enabled: self });
  const slips = useQuery({ queryKey: ["hr", "payslips", "mine"], queryFn: () => api<MyPayslips>("/api/hr/payslips/mine"), enabled: self });
  const papers = useQuery({ queryKey: ["hr", "documents", "mine"], queryFn: () => api<MyDocuments>("/api/hr/documents/mine"), enabled: self });
  if (!person) return null;
  // A desk's shared screen is nobody's own, and the Admin has no portal: straight to their app.
  if (!hasPortal(person)) return <Navigate to="/" replace />;

  const today = manilaToday();
  const first = person.name.split(" ")[0];
  const apps = workspaceApps(person, onTop);
  const now = day.data?.today;
  const asked = leave.data?.lines.filter((one) => one.status === "asked").length ?? 0;
  const last = slips.data?.slips[0];
  const toSign = papers.data?.toSign.length ?? 0;
  const dash = "—";

  return (
    <div className="flex flex-col gap-4">
      <PageHead title={`${greeting()}, ${first}`} sub={`${longDay(today)} · ${person.roleLabel ?? workspaceOf(person).label}`} />

      {self && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile
            label="Today"
            icon={Clock}
            value={!now ? dash : now.timeIn ? `In ${clock(now.timeIn)}` : now.kind === "work" ? "Not in yet" : now.holiday ?? "Day off"}
            sub={
              !now
                ? undefined
                : now.timeOut
                  ? `Out ${clock(now.timeOut)}`
                  : day.data
                    ? `Hours ${day.data.schedule.start}–${day.data.schedule.end}`
                    : undefined
            }
            tone={now && now.kind === "work" && !now.timeIn ? "warn" : "plain"}
          />
          <Tile
            label="Leave left"
            icon={CalendarDays}
            value={leave.data ? `${leave.data.balances.vl.left} VL · ${leave.data.balances.sl.left} SL` : dash}
            sub={asked ? `${asked} request${asked === 1 ? "" : "s"} waiting` : "Ask for leave or a form"}
            tone={asked ? "info" : "plain"}
            to="/me/leave"
          />
          <Tile
            label="Last payslip"
            icon={ReceiptText}
            value={last ? peso(last.net) : dash}
            sub={last ? `${last.label} · paid ${dayLabel(last.payDay, today)}` : "None yet"}
            to="/me/payslips"
          />
          <Tile
            label="Papers to sign"
            icon={FileText}
            value={papers.data ? String(toSign) : dash}
            sub={toSign ? "Waiting for you" : "Nothing waiting"}
            tone={toSign ? "warn" : "plain"}
            to="/me/documents"
          />
        </div>
      )}

      <Panel title="Your workspace" count={apps.length}>
        <ul className="grid gap-1 p-2 sm:grid-cols-2">
          {apps.map((app) => (
            <li key={app.key}>
              <Link to={app.to} className="group flex min-h-16 items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-slate-50">
                <img src={heroLogo(app.key)} alt="" width={40} height={40} className="size-10 shrink-0 object-contain" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-slate-900">{app.label}</span>
                  <span className="block truncate text-xs text-slate-500">{app.about}</span>
                </span>
                <ChevronRight size={16} aria-hidden="true" className="text-slate-300 group-hover:text-slate-500" />
              </Link>
            </li>
          ))}
        </ul>
      </Panel>

      {!self && (
        <p className="text-xs text-slate-500">Your leave and pay are kept by HR. Your profile and sign-in settings are under My profile.</p>
      )}
    </div>
  );
}
