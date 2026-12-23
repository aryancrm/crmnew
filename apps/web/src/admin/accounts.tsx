// Admin panel > Accounts (docs/PLAN.md 34, 29 Nov; the table, its ⋯ menu and its pages 30 Nov): sign-in
// security for everyone. Since 4 Dec 2026 HR makes each employee's login on Add employee; the Admin
// starts only the company's first HR and its CEO (or a spare login). Here the Admin changes a login, gives a new password,
// signs an account out everywhere, resets its two-step sign-in, and opens its screen (to look, or to
// act after typing its own password again). Every change is in the activity log (Audit > Sign-ins
// and acting).

import type { AdminAccount, AdminAccounts } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Copy,
  Eye,
  KeyRound,
  LogOut,
  MapPin,
  type LucideIcon,
  Mail,
  MoreHorizontal,
  Plus,
  Search,
  ShieldCheck,
  ShieldOff,
} from "lucide-react";
import { type FormEvent, type KeyboardEvent as ReactKeyboardEvent, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { ResetTwoStep } from "../account/two-step";
import { lookAs } from "../shell";
import { Button, Dialog, Field, PageHead, PageState, Problem, Status, Tabs, timeLabel, useAction } from "../ui";

const ACCOUNTS = ["admin", "accounts"] as const;
type View = "all" | "open" | "no_two_step" | "closed";
type Where = "any" | "field" | "office";
const PER_PAGE = [10, 25, 50, 100] as const;

export function AdminAccountsPage() {
  const [q, setQ] = useState("");
  const query = useQuery({
    queryKey: [...ACCOUNTS, q],
    queryFn: () => api<AdminAccounts>(`/api/admin/accounts${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`),
    // Typing in the search keeps the table on screen while the next answer comes.
    placeholderData: (previous) => previous,
  });
  const [view, setView] = useState<View>("all");
  const [where, setWhere] = useState<Where>("any");
  // Employee (with an Employee ID) or non-employee account (PLAN 52: the Employee ID is the switch).
  const [kind, setKind] = useState<"any" | "employee" | "nonemployee">("any");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState<number>(25);
  const [making, setMaking] = useState(false);
  const [given, setGiven] = useState<{ title: string; login: string; password: string } | null>(null);
  const [emailOf, setEmailOf] = useState<AdminAccount | null>(null);
  const [twoStepOf, setTwoStepOf] = useState<AdminAccount | null>(null);
  const queries = useQueryClient();
  const action = useAction();
  const data = query.data;
  if (!data) return <PageState query={query} what="the accounts" />;
  const refresh = () => queries.invalidateQueries({ queryKey: ACCOUNTS });
  const shown = data.accounts.filter(
    (one) =>
      (view === "open" ? one.open : view === "no_two_step" ? one.active && !one.twoStep : view === "closed" ? !one.active : one.active) &&
      (where === "any" || one.works === where) &&
      (kind === "any" || (kind === "employee") === Boolean(one.employeeCode)),
  );
  const pages = Math.max(1, Math.ceil(shown.length / perPage));
  const current = Math.min(page, pages);
  const rowsHere = shown.slice((current - 1) * perPage, current * perPage);
  const pick = (next: View) => {
    setView(next);
    setPage(1);
  };

  const newPassword = (one: AdminAccount) =>
    action.run(async () => {
      const made = await api<{ login: string | null; email: string | null; password: string }>(`/api/org/people/${one.id}/password`, { body: {} });
      setGiven({ title: `Temporary password for ${one.name}`, login: made.login ?? made.email ?? "", password: made.password });
      await refresh();
    });
  const signOut = (one: AdminAccount) =>
    action.run(async () => {
      await api(`/api/admin/accounts/${one.id}/sessions/end`, { body: {} });
      await refresh();
    });

  return (
    <div>
      <PageHead
        title="Users"
        sub="Every user account and its sign-in security. Employees get their user account when HR adds them; non-employee accounts have no Employee ID."
        actions={
          <Button onClick={() => setMaking(true)}>
            <Plus size={16} aria-hidden="true" /> New HR or CEO login
          </Button>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs
            value={view}
            onChange={pick}
            tabs={[
              { key: "all", label: "Active", count: data.counts.all },
              ...(data.counts.open || view === "open" ? [{ key: "open" as const, label: "Unassigned", count: data.counts.open }] : []),
              { key: "no_two_step", label: "Two-step off", count: data.counts.noTwoStep },
              { key: "closed", label: "Deactivated", count: data.accounts.filter((one) => !one.active).length },
            ]}
          />
          <div className="flex flex-wrap items-center gap-2">
          <div role="radiogroup" aria-label="Where they work" className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white p-0.5 text-[13px]">
            {(
              [
                { key: "any", label: "Everyone", icon: null, count: null },
                { key: "field", label: "Field", icon: MapPin, count: data.counts.field },
                { key: "office", label: "Office", icon: Building2, count: data.counts.office },
              ] as const
            ).map((one) => {
              const on = where === one.key;
              const Icon = one.icon;
              return (
                <button
                  key={one.key}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => {
                    setWhere(one.key);
                    setPage(1);
                  }}
                  className={`inline-flex h-full items-center gap-1.5 rounded-md px-2.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                    on ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {Icon && <Icon size={14} aria-hidden="true" />}
                  {one.label}
                  {one.count !== null && <span className={`tabular-nums ${on ? "text-white/70" : "text-slate-400"}`}>{one.count}</span>}
                </button>
              );
            })}
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-500">
            Type
            <select
              value={kind}
              onChange={(event) => {
                setKind(event.target.value as typeof kind);
                setPage(1);
              }}
              className="field h-9 w-auto pr-8"
            >
              <option value="any">All</option>
              <option value="employee">Employees</option>
              <option value="nonemployee">Non-employee accounts</option>
            </select>
          </label>
          <label className="relative">
            <Search size={16} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
            <input
              aria-label="Search accounts"
              type="search"
              value={q}
              onChange={(event) => {
                setQ(event.target.value);
                setPage(1);
              }}
              placeholder="Filter users..."
              className="field h-9 w-72 pl-9"
            />
          </label>
          </div>
        </div>
      </PageHead>
      <Problem message={action.problem?.message} />
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1120px] text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase">
              <tr>
                <th scope="col" className="min-w-[16rem] px-4 py-3">
                  User
                </th>
                <th scope="col" className="px-4 py-3">
                  Type
                </th>
                <th scope="col" className="px-4 py-3">
                  Work email
                </th>
                <th scope="col" className="px-4 py-3">
                  Status
                </th>
                <th scope="col" className="px-4 py-3">
                  Two-step sign-in
                </th>
                <th scope="col" className="px-4 py-3">
                  Last sign-in
                </th>
                <th scope="col" className="px-4 py-3">
                  Created
                </th>
                <th scope="col" className="w-14 px-4 py-3">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rowsHere.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    {q.trim()
                      ? `No account matches "${q.trim()}".`
                      : view === "open"
                        ? "Every account is assigned to an employee."
                        : "No accounts in this view."}
                  </td>
                </tr>
              )}
              {rowsHere.map((one) => {
                const locked = Boolean(one.lockedUntil && new Date(one.lockedUntil) > new Date());
                return (
                  <tr key={one.id} className="border-t border-slate-100 hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      {one.open ? (
                        <span className="text-slate-400">Waiting for HR</span>
                      ) : (
                        <>
                          {/* The name opens the whole record, the same page HR works on (PLAN 52). */}
                          <Link to={`/hr/people/${one.id}`} className="font-semibold text-slate-900 hover:text-brand-dark hover:underline">
                            {one.name}
                          </Link>
                          <div className="text-xs text-slate-500">{one.roleLabel}</div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                            <WorkTag works={one.works} />
                            <span className="min-w-0">{one.seat || "Not on the org chart yet"}</span>
                          </div>
                        </>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <WhoTip name={one.open ? "Unassigned account" : one.name} sub={one.open ? "Not given to an employee yet" : one.roleLabel}>
                        {one.employeeCode ? (
                          <span className="rounded-full border border-slate-200 px-2 py-0.5 text-[11.5px] font-semibold text-slate-700 tabular-nums">Employee · {one.employeeCode}</span>
                        ) : (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11.5px] font-semibold text-slate-600">Non-employee account</span>
                        )}
                      </WhoTip>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{one.email ?? <span className="text-slate-400">No user account</span>}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col items-start gap-1">
                        {!one.active ? (
                          <Status>Deactivated</Status>
                        ) : locked ? (
                          <Status tone="bad">Locked</Status>
                        ) : one.open ? (
                          <Status tone="warn">Unassigned</Status>
                        ) : (
                          <Status tone="good">Active</Status>
                        )}
                        {one.active && one.mustChangePassword && <span className="text-xs text-slate-500">Temporary password</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3">{one.twoStep ? <Status tone="good">On</Status> : <Status>Off</Status>}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-700">
                      {one.lastSignInAt ? timeLabel(one.lastSignInAt) : <span className="text-slate-400">Never</span>}
                      {one.sessions > 0 && (
                        <div className="text-xs text-slate-500">
                          {one.sessions} active {one.sessions === 1 ? "session" : "sessions"}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-700">{timeLabel(one.madeAt)}</td>
                    <td className="px-4 py-3 text-right">
                      {one.active && (
                        <RowMenu
                          label={`Actions for ${one.email ?? one.name}`}
                          items={[
                            !one.open && one.role !== "admin"
                              ? { icon: Eye, label: "View as user", hint: "Look only; act after your own password", onSelect: () => void lookAs(one.id) }
                              : null,
                            { icon: Mail, label: "Change work email", onSelect: () => setEmailOf(one) },
                            { icon: KeyRound, label: "Reset password", disabled: action.busy, onSelect: () => void newPassword(one) },
                            one.sessions > 0
                              ? { icon: LogOut, label: "Sign out of all devices", disabled: action.busy, onSelect: () => void signOut(one) }
                              : null,
                            one.twoStep ? { icon: ShieldOff, label: "Reset two-step verification", danger: true, onSelect: () => setTwoStepOf(one) } : null,
                          ]}
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pager
          page={current}
          perPage={perPage}
          total={shown.length}
          onPage={setPage}
          onPer={(per) => {
            setPerPage(per);
            setPage(1);
          }}
        />
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
        <ShieldCheck size={14} aria-hidden="true" /> Every change on this page is recorded in the Audit under your name.
      </p>

      {making && (
        <NewAccount
          onClose={() => setMaking(false)}
          onMade={async (made) => {
            setMaking(false);
            setGiven({ title: "Account created", login: made.email, password: made.password });
            await refresh();
          }}
        />
      )}
      {emailOf && <ChangeLogin account={emailOf} onClose={() => setEmailOf(null)} onDone={refresh} />}
      {twoStepOf && (
        <ResetTwoStep
          person={{ id: twoStepOf.id, name: twoStepOf.name }}
          onClose={() => {
            setTwoStepOf(null);
            void refresh();
          }}
        />
      )}
      {given && <Given {...given} onClose={() => setGiven(null)} />}
    </div>
  );
}

/** The employee behind an ID, shown on hover or keyboard focus (4 Dec 2026): placed on the page
 *  itself (fixed) so the table's scrolling box never cuts it off. */
/** Where they work (9 Dec): in the field (visits) or in the office (a desk, the phone). */
function WorkTag({ works }: { works: AdminAccount["works"] }) {
  if (!works) return null;
  const field = works === "field";
  const Icon = field ? MapPin : Building2;
  return (
    <span
      title={field ? "Works in the field: visits customers" : "Works in the office"}
      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-px text-[11px] font-semibold ${
        field ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/15" : "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-600/15"
      }`}
    >
      <Icon size={12} aria-hidden="true" />
      {field ? "Field" : "Office"}
    </span>
  );
}

function WhoTip({ name, sub, children }: { name: string; sub?: string; children: React.ReactNode }) {
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const show = (event: { currentTarget: HTMLElement }) => {
    const box = event.currentTarget.getBoundingClientRect();
    setAt({ left: box.left, top: box.bottom + 6 });
  };
  return (
    <span
      tabIndex={0}
      aria-label={`${name}${sub ? `, ${sub}` : ""}`}
      onMouseEnter={show}
      onFocus={show}
      onMouseLeave={() => setAt(null)}
      onBlur={() => setAt(null)}
      className="cursor-default rounded border-b border-dotted border-slate-400 outline-none focus-visible:ring-2 focus-visible:ring-brand"
    >
      {children}
      {at && (
        <span
          role="tooltip"
          style={{ left: at.left, top: at.top }}
          className="pointer-events-none fixed z-50 block rounded-lg bg-slate-900 px-3 py-2 text-left shadow-lg"
        >
          <span className="block text-[13px] font-semibold whitespace-nowrap text-white">{name}</span>
          {sub && <span className="block text-[11.5px] whitespace-nowrap text-slate-300">{sub}</span>}
        </span>
      )}
    </span>
  );
}

export type MenuItem = { icon: LucideIcon; label: string; hint?: string; danger?: boolean; disabled?: boolean; onSelect: () => void };

/** A row's actions behind one "⋯" button. The list is placed on the page itself (fixed), so the
 *  table's scrolling box never cuts it off; it closes on a choice, a click outside, Esc or a scroll. */
export function RowMenu({ label, items }: { label: string; items: (MenuItem | null)[] }) {
  const [at, setAt] = useState<{ top: number; right: number; up: boolean } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const shown = items.filter((one): one is MenuItem => one !== null);
  useEffect(() => {
    if (!at) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (list.current?.contains(target) || button.current?.contains(target)) return;
      setAt(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setAt(null);
      button.current?.focus();
    };
    const closeNow = () => setAt(null);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", closeNow, true);
    window.addEventListener("resize", closeNow);
    list.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", closeNow, true);
      window.removeEventListener("resize", closeNow);
    };
  }, [at]);
  if (shown.length === 0) return null;
  const open = () => {
    const box = button.current?.getBoundingClientRect();
    if (!box) return;
    const up = window.innerHeight - box.bottom < 56 * shown.length + 24;
    setAt({ top: up ? box.top - 4 : box.bottom + 4, right: window.innerWidth - box.right, up });
  };
  const move = (event: ReactKeyboardEvent) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const buttons = [...(list.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
    const now = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(now + (event.key === "ArrowDown" ? 1 : buttons.length - 1)) % buttons.length]?.focus();
  };
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={Boolean(at)}
        onClick={() => (at ? setAt(null) : open())}
        className={`inline-grid size-8 place-items-center rounded-lg transition-colors hover:bg-slate-100 hover:text-slate-900 ${at ? "bg-slate-100 text-slate-900" : "text-slate-500"}`}
      >
        <MoreHorizontal size={18} aria-hidden="true" />
      </button>
      {at && (
        <div
          ref={list}
          role="menu"
          aria-label={label}
          onKeyDown={move}
          style={{ top: at.top, right: at.right, transform: at.up ? "translateY(-100%)" : undefined }}
          className="fixed z-50 w-64 rounded-xl border border-slate-200 bg-white p-1 text-left shadow-lg"
        >
          {shown.map((one) => (
            <button
              key={one.label}
              type="button"
              role="menuitem"
              disabled={one.disabled}
              onClick={() => {
                setAt(null);
                one.onSelect();
              }}
              className={`flex w-full items-start gap-2.5 rounded-lg px-3 py-2 text-left text-sm outline-none hover:bg-slate-50 focus-visible:bg-slate-100 disabled:opacity-50 ${one.danger ? "text-rose-700" : "text-slate-800"}`}
            >
              <one.icon size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
              <span className="min-w-0">
                <span className="block font-medium">{one.label}</span>
                {one.hint && <span className="block text-xs text-slate-500">{one.hint}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/** "Rows per page", "1–25 of 40" and the page buttons under the table. */
function Pager({
  page,
  perPage,
  total,
  onPage,
  onPer,
}: {
  page: number;
  perPage: number;
  total: number;
  onPage: (page: number) => void;
  onPer: (per: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / perPage));
  const from = total ? (page - 1) * perPage + 1 : 0;
  const to = Math.min(total, page * perPage);
  const step = "inline-grid size-8 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:pointer-events-none disabled:opacity-30";
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-2.5 text-sm text-slate-600">
      <label className="flex items-center gap-2">
        Rows per page
        <select value={perPage} onChange={(event) => onPer(Number(event.target.value))} className="field h-8 w-20 py-0 text-sm">
          {PER_PAGE.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <div className="flex items-center gap-1">
        <span className="mr-2 tabular-nums">
          {from}–{to} of {total}
        </span>
        <button type="button" className={step} disabled={page <= 1} onClick={() => onPage(1)} aria-label="First page">
          <ChevronsLeft size={16} />
        </button>
        <button type="button" className={step} disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
          <ChevronLeft size={16} />
        </button>
        <span className="px-2 tabular-nums">
          Page {page} of {pages}
        </span>
        <button type="button" className={step} disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page">
          <ChevronRight size={16} />
        </button>
        <button type="button" className={step} disabled={page >= pages} onClick={() => onPage(pages)} aria-label="Last page">
          <ChevronsRight size={16} />
        </button>
      </div>
    </div>
  );
}

function NewAccount({ onClose, onMade }: { onClose: () => void; onMade: (made: { id: number; email: string; password: string }) => void }) {
  const [email, setEmail] = useState("");
  const [label, setLabel] = useState("");
  const [role, setRole] = useState<"" | "hr" | "ceo">("hr");
  const action = useAction();
  async function submit(event: FormEvent) {
    event.preventDefault();
    await action.run(async () => {
      onMade(await api<{ id: number; email: string; password: string }>("/api/admin/accounts", { body: { email, label: label || null, role: role || null } }));
    });
  }
  return (
    <Dialog
      title="New HR or CEO login"
      sub="For the company's first HR or its owner. Everyone else gets their login when HR adds them as an employee."
      onClose={onClose}
      busy={action.busy}
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Login email *" error={action.at("loginEmail")}>
          {(props) => (
            <input
              {...props}
              type="email"
              autoComplete="off"
              autoFocus
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="field"
              placeholder="juan@getmeds.ph"
            />
          )}
        </Field>
        <Field label={role ? "Name" : "Note for HR (optional)"}>
          {(props) => (
            <input
              {...props}
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              className="field"
              placeholder={role ? "Their full name" : "For the new Pasay MedRep"}
            />
          )}
        </Field>
        {/* A new company has only the Admin: its first HR (who gives every other role and seat) and
            its CEO start here (1 Dec). */}
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-sm font-semibold text-slate-700">Starting role</legend>
          {(
            [
              ["hr", "HR", "For the company's HR when there is none yet. They sign in as HR at once, build the org chart and add the employees."],
              ["ceo", "CEO", "For the owner. They sign in as the CEO at once."],
              ["", "A spare login", "Rarely needed: a login with no one yet, which HR can give to a new employee."],
            ] as const
          ).map(([key, title, hint]) => (
            <label
              key={key}
              className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 text-sm ${role === key ? "border-sky-400 bg-sky-50/60" : "border-slate-200 hover:bg-slate-50"}`}
            >
              <input type="radio" name="starting-role" checked={role === key} onChange={() => setRole(key)} className="mt-0.5" />
              <span>
                <span className="block font-semibold text-slate-900">{title}</span>
                <span className="block text-xs text-slate-500">{hint}</span>
              </span>
            </label>
          ))}
          {role && <p className="text-xs text-amber-700">This gives full {role === "hr" ? "HR" : "CEO"} access from the first sign-in. It is recorded in the Audit under your name.</p>}
        </fieldset>
        <Problem message={action.general(["loginEmail"])} />
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={action.busy || !email.trim()}>
            {action.busy ? "Creating…" : "Create account"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function ChangeLogin({ account, onClose, onDone }: { account: AdminAccount; onClose: () => void; onDone: () => Promise<unknown> }) {
  const [email, setEmail] = useState(account.email ?? "");
  const action = useAction();
  async function submit(event: FormEvent) {
    event.preventDefault();
    const ok = await action.run(async () => {
      await api(`/api/admin/accounts/${account.id}/email`, { body: { email } });
      await onDone();
    });
    if (ok) onClose();
  }
  return (
    <Dialog title="Change login email" sub={`The email ${account.name} signs in with.`} onClose={onClose} busy={action.busy}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Login email" error={action.at("loginEmail")}>
          {(props) => <input {...props} type="email" autoFocus value={email} onChange={(event) => setEmail(event.target.value)} className="field" />}
        </Field>
        <Problem message={action.general(["loginEmail"])} />
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={action.busy}>
            {action.busy ? "Saving…" : "Save"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** A login and its temporary password, shown once, to hand over. */
function Given({ title, login, password, onClose }: { title: string; login: string; password: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Dialog title={title} sub="Shown only once. Share it with the user directly; they set their own password at first sign-in." onClose={onClose}>
      <div className="flex flex-col gap-4">
        <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-sm">
          <dt className="text-slate-500">Login email</dt>
          <dd className="font-semibold text-slate-900 select-all">{login}</dd>
          <dt className="text-slate-500">Temporary password</dt>
          <dd className="font-mono font-semibold tracking-wide text-slate-900 select-all">{password}</dd>
        </dl>
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button
            onClick={async () => {
              await navigator.clipboard
                ?.writeText(`Login email: ${login}\nTemporary password: ${password}\nSign in at: ${window.location.origin}`)
                .catch(() => undefined);
              setCopied(true);
            }}
          >
            {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? "Copied" : "Copy"}
          </Button>
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
