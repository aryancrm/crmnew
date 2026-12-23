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
  Ellipsis,
  UserRound,
  X,
} from "lucide-react";
import { type FormEvent, type KeyboardEvent as ReactKeyboardEvent, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { ResetTwoStep } from "../account/two-step";
import { lookAs } from "../shell";
import { Badge } from "../components/ui/badge";
import { Button as UiButton } from "../components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "../components/ui/dropdown-menu";
import { FacetedFilter } from "../components/ui/faceted-filter";
import { Input, NativeSelect } from "../components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { Button, Dialog, Field, PageState, Problem, Status, timeLabel, useAction } from "../ui";

const ACCOUNTS = ["admin", "accounts"] as const;
const PER_PAGE = [10, 25, 50, 100] as const;

export function AdminAccountsPage() {
  const [q, setQ] = useState("");
  const query = useQuery({
    queryKey: [...ACCOUNTS, q],
    queryFn: () => api<AdminAccounts>(`/api/admin/accounts${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`),
    // Typing in the search keeps the table on screen while the next answer comes.
    placeholderData: (previous) => previous,
  });
  // Filters (PLAN 52, shadcn/ui's dashed buttons): status, employee or not, field or office.
  const [statuses, setStatuses] = useState<string[]>(["active"]);
  const [kinds, setKinds] = useState<string[]>([]);
  const [wheres, setWheres] = useState<string[]>([]);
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
  const statusOf: Record<string, (one: AdminAccount) => boolean> = {
    active: (one) => one.active,
    open: (one) => one.open,
    no_two_step: (one) => one.active && !one.twoStep,
    closed: (one) => !one.active,
  };
  const shown = data.accounts.filter(
    (one) =>
      (!statuses.length || statuses.some((key) => statusOf[key]?.(one))) &&
      (!wheres.length || wheres.includes(one.works ?? "")) &&
      (!kinds.length || kinds.includes(one.employeeCode ? "employee" : "nonemployee")),
  );
  const pages = Math.max(1, Math.ceil(shown.length / perPage));
  const current = Math.min(page, pages);
  const rowsHere = shown.slice((current - 1) * perPage, current * perPage);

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
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Users</h1>
          <p className="text-muted-foreground">Every user account and its sign-in security. Employees get theirs when HR adds them; non-employee accounts have no Employee ID.</p>
        </div>
        <UiButton onClick={() => setMaking(true)}>
          <Plus /> New HR or CEO login
        </UiButton>
      </div>

      {/* The data table's toolbar (shadcn/ui, PLAN 52): a text filter and dashed filter buttons with counts. */}
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="search"
          aria-label="Filter users"
          value={q}
          onChange={(event) => {
            setQ(event.target.value);
            setPage(1);
          }}
          placeholder="Filter users..."
          className="h-8 w-[150px] lg:w-[250px]"
        />
        <FacetedFilter
          title="Status"
          selected={statuses}
          onChange={(next) => {
            setStatuses(next);
            setPage(1);
          }}
          options={[
            { value: "active", label: "Active", count: data.counts.all },
            ...(data.counts.open ? [{ value: "open", label: "Unassigned", count: data.counts.open }] : []),
            { value: "no_two_step", label: "Two-step off", count: data.counts.noTwoStep },
            { value: "closed", label: "Deactivated", count: data.accounts.filter((one) => !one.active).length },
          ]}
        />
        <FacetedFilter
          title="Type"
          selected={kinds}
          onChange={(next) => {
            setKinds(next);
            setPage(1);
          }}
          options={[
            { value: "employee", label: "Employee", count: data.accounts.filter((one) => one.employeeCode).length },
            { value: "nonemployee", label: "Non-employee", count: data.accounts.filter((one) => !one.employeeCode).length },
          ]}
        />
        <FacetedFilter
          title="Works"
          selected={wheres}
          onChange={(next) => {
            setWheres(next);
            setPage(1);
          }}
          options={[
            { value: "field", label: "Field", count: data.counts.field },
            { value: "office", label: "Office", count: data.counts.office },
          ]}
        />
        {(statuses.length !== 1 || statuses[0] !== "active" || kinds.length > 0 || wheres.length > 0 || q) && (
          <UiButton
            variant="ghost"
            size="sm"
            className="h-8 px-2 lg:px-3"
            onClick={() => {
              setStatuses(["active"]);
              setKinds([]);
              setWheres([]);
              setQ("");
              setPage(1);
            }}
          >
            Reset <X />
          </UiButton>
        )}
      </div>
      <Problem message={action.problem?.message} />

      <div className="overflow-hidden rounded-md border border-border bg-card">
        <Table className="min-w-[1000px]">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-4">User</TableHead>
              <TableHead>Work email</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Two-step</TableHead>
              <TableHead>Last sign-in</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-12">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rowsHere.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                  No results.
                </TableCell>
              </TableRow>
            )}
            {rowsHere.map((one) => {
              const locked = Boolean(one.lockedUntil && new Date(one.lockedUntil) > new Date());
              return (
                <TableRow key={one.id}>
                  <TableCell className="pl-4">
                    {one.open ? (
                      <span className="text-muted-foreground">Unassigned · waiting for HR</span>
                    ) : (
                      <div className="flex items-center gap-2.5">
                        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-tint text-xs font-semibold text-brand-dark">
                          {one.name
                            .split(" ")
                            .map((word) => word[0])
                            .slice(0, 2)
                            .join("")}
                        </span>
                        <div className="min-w-0">
                          {/* The name opens the whole record, the page HR works on (PLAN 52). */}
                          <Link to={`/hr/people/${one.id}`} className="block font-medium hover:underline">
                            {one.name}
                          </Link>
                          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <WorkTag works={one.works} />
                            {one.roleLabel}
                            {one.seat ? ` · ${one.seat}` : ""}
                          </span>
                        </div>
                      </div>
                    )}
                  </TableCell>
                  <TableCell>{one.email ?? <span className="text-muted-foreground">No user account</span>}</TableCell>
                  <TableCell>{one.employeeCode ? <Badge variant="outline">Employee · {one.employeeCode}</Badge> : <Badge variant="grey">Non-employee</Badge>}</TableCell>
                  <TableCell>{one.twoStep ? <Badge variant="good">On</Badge> : <Badge variant="outline">Off</Badge>}</TableCell>
                  <TableCell>
                    {one.lastSignInAt ? timeLabel(one.lastSignInAt) : <span className="text-muted-foreground">Never</span>}
                    {one.sessions > 0 && (
                      <span className="block text-xs text-muted-foreground">
                        {one.sessions} active {one.sessions === 1 ? "session" : "sessions"}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col items-start gap-1">
                      {!one.active ? (
                        <Badge variant="bad">Deactivated</Badge>
                      ) : locked ? (
                        <Badge variant="bad">Locked</Badge>
                      ) : one.open ? (
                        <Badge variant="warn">Unassigned</Badge>
                      ) : one.mustChangePassword ? (
                        <Badge variant="info">Temporary password</Badge>
                      ) : (
                        <Badge variant="good">Active</Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    {one.active && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <UiButton variant="ghost" size="icon-sm" aria-label={`Actions for ${one.email ?? one.name}`}>
                            <Ellipsis />
                          </UiButton>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-60">
                          {!one.open && (
                            <DropdownMenuItem asChild>
                              <Link to={`/hr/people/${one.id}`}>
                                <UserRound /> View employee record
                              </Link>
                            </DropdownMenuItem>
                          )}
                          {!one.open && one.role !== "admin" && (
                            <DropdownMenuItem onSelect={() => void lookAs(one.id)}>
                              <Eye /> View as user
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem onSelect={() => setEmailOf(one)}>
                            <Mail /> Change work email
                          </DropdownMenuItem>
                          <DropdownMenuItem disabled={action.busy} onSelect={() => void newPassword(one)}>
                            <KeyRound /> Reset password
                          </DropdownMenuItem>
                          {one.sessions > 0 && (
                            <DropdownMenuItem disabled={action.busy} onSelect={() => void signOut(one)}>
                              <LogOut /> Sign out of all devices
                            </DropdownMenuItem>
                          )}
                          {one.twoStep && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem variant="destructive" onSelect={() => setTwoStepOf(one)}>
                                <ShieldOff /> Reset two-step verification
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      {/* The table's footer (shadcn/ui): how many, rows per page, the pages. */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-sm">
        <span className="text-muted-foreground">{shown.length} users</span>
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2">
            Rows per page
            <NativeSelect
              value={perPage}
              onChange={(event) => {
                setPerPage(Number(event.target.value));
                setPage(1);
              }}
              className="h-8 w-20"
            >
              {PER_PAGE.map((one) => (
                <option key={one} value={one}>
                  {one}
                </option>
              ))}
            </NativeSelect>
          </label>
          <span className="font-medium">
            Page {current} of {pages}
          </span>
          <div className="flex gap-1">
            <UiButton variant="outline" size="icon-sm" aria-label="First page" disabled={current <= 1} onClick={() => setPage(1)}>
              <ChevronsLeft />
            </UiButton>
            <UiButton variant="outline" size="icon-sm" aria-label="Previous page" disabled={current <= 1} onClick={() => setPage(current - 1)}>
              <ChevronLeft />
            </UiButton>
            <UiButton variant="outline" size="icon-sm" aria-label="Next page" disabled={current >= pages} onClick={() => setPage(current + 1)}>
              <ChevronRight />
            </UiButton>
            <UiButton variant="outline" size="icon-sm" aria-label="Last page" disabled={current >= pages} onClick={() => setPage(pages)}>
              <ChevronsRight />
            </UiButton>
          </div>
        </div>
      </div>
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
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
