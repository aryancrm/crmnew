// Bishnoi One's control panel (/control, Aryan 26 Nov 2026): the companies on Bishnoi One, each with
// its own data. Only for the people who run Bishnoi One, on logins of their own (a short ID and their
// password; no phone code, Aryan 26 Nov); no company's people or data are here.

import "@fontsource-variable/inter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  AtSign,
  ChevronDown,
  Building2,
  CircleAlert,
  Copy,
  Eye,
  EyeOff,
  Headset,
  History,
  KeyRound,
  LayoutGrid,
  LoaderCircle,
  Lock,
  LogOut,
  type LucideIcon,
  HeartHandshake,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  ShieldCheck,
  UserCheck,
  UserPlus,
  UserX,
  Users,
} from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { api } from "../api";
import { Button, Dialog, Field, PageHead, Problem, Status, Tabs, timeLabel, useAction } from "../ui";
import { RowMenu } from "../admin/accounts";
import { avatarSolid, initials } from "../look";
import { Notice } from "../notice";
import { PasswordInput as EyePassword } from "../components/password-input";

type PanelRole = "super_admin" | "support";
const PANEL_ROLES: Record<PanelRole, string> = { super_admin: "Super Admin", support: "Platform Support" };
type PanelMe = { loginId: string; name: string; role: PanelRole; mustChange: boolean };
type Company = {
  orgId: string;
  name: string;
  code: string;
  /** Its own email domain; null when it has none (its people use Gmail and the like). */
  loginDomain: string | null;
  home: boolean;
  pausedAt: string | null;
  pausedReason: string | null;
  createdAt: string;
  running: boolean;
  problem: string | null;
  people: number | null;
  /** Its login ID (its first System admin's): info@2mginc.com. */
  loginId: string | null;
  /** The extras it has, switched here ("pap"). */
  features?: string[];
  /** The apps it doesn't have (PLAN 51). */
  appsOff?: string[];
};
type Event = { id: number; at: string; what: string; detail: Record<string, unknown>; by: string | null; company: string | null };

const ME_KEY = ["control-me"];
const COMPANIES_KEY = ["control-companies"];
const EVENTS_KEY = ["control-events"];

const WHAT: Record<string, string> = {
  added: "Added",
  changed: "Changed",
  paused: "Paused",
  resumed: "Resumed",
  feature_on: "Switched an extra on",
  feature_off: "Switched an extra off",
  admin_password: "New one-time password",
  panel_login_made: "Control panel login made",
  signed_in: "Signed in to the control panel",
  password_changed: "Changed their own password",
  login_id_changed: "Changed their own login ID",
  team_added: "Added a person to the team",
  team_changed: "Changed a team member",
  team_password: "Reset a team member's password",
  team_deactivated: "Switched off a team login",
  team_reactivated: "Switched a team login on again",
};

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-PH", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" });

type Page = "companies" | "team" | "activity";

export default function ControlApp() {
  const me = useQuery({ queryKey: ME_KEY, queryFn: () => api<{ me: PanelMe | null; setup: boolean }>("/api/control/me") });
  const [page, setPage] = useState<Page>(() => {
    const hash = window.location.hash.slice(1);
    return hash === "activity" || hash === "team" ? hash : "companies";
  });
  const go = (next: Page) => {
    setPage(next);
    window.history.replaceState(null, "", next === "companies" ? window.location.pathname : `#${next}`);
  };
  // Signed out: the sign-in (or the first setup) on its own full page, as the company sign-in is.
  if (me.data && !me.data.me)
    return <Gate>{me.data.setup ? <Setup /> : <SignIn />}</Gate>;
  if (me.data?.me?.mustChange)
    return (
      <Gate>
        <ChooseOwnPassword me={me.data.me} />
      </Gate>
    );
  const boss = me.data?.me?.role === "super_admin";
  // Support never sees the Team page.
  const here: Page = page === "team" && !boss ? "companies" : page;
  // Signed in: the same frame as every Bishnoi One app (4 Dec 2026): the white sidebar on the left,
  // the top bar with the account on the right, the page on white.
  const nav: { key: Page; label: string; icon: LucideIcon }[] = [
    { key: "companies", label: "Companies", icon: Building2 },
    ...(boss ? [{ key: "team" as const, label: "Team", icon: Users }] : []),
    { key: "activity", label: "Activity", icon: History },
  ];
  return (
    <div className="flex min-h-dvh bg-white">
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-slate-200/80 bg-white md:flex">
        <div className="flex items-center gap-2 px-4 pt-6 pb-1">
          <img src="/brand/bishnoi-one-mark.png" alt="" className="size-8 shrink-0 object-contain" />
          <span className="flex min-w-0 flex-col text-[17px] leading-[1.15] font-semibold tracking-tight text-slate-700">
            Bishnoi One
            <span className="text-[13px] font-medium text-slate-500">Control panel</span>
          </span>
        </div>
        <div className="px-4 pt-6 pb-2 text-[11px] font-semibold tracking-wide text-slate-400 uppercase">Platform</div>
        <nav aria-label="Control panel" className="flex flex-col gap-0.5 px-3">
          {nav.map((item) => {
            const on = item.key === here;
            return (
              <button
                key={item.key}
                type="button"
                aria-current={on ? "page" : undefined}
                onClick={() => go(item.key)}
                className={`group flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] transition-colors ${
                  on ? "bg-[#e8f6fc] font-medium text-slate-900" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                <item.icon size={17} aria-hidden="true" className={on ? "text-[#1784b5]" : "text-slate-400 group-hover:text-slate-600"} />
                <span className="flex-1 truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="mt-auto flex items-start gap-2 border-t border-slate-200/80 px-4 py-3 text-[11.5px] leading-snug text-slate-500">
          <ShieldCheck size={14} aria-hidden="true" className="mt-px shrink-0 text-slate-400" />
          Platform team only. No company's people or data are shown here.
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 bg-white px-3 md:border-b md:border-slate-200/80 md:px-4">
          <div className="flex items-center gap-2 md:hidden">
            <img src="/brand/bishnoi-one-mark.png" alt="" className="size-7 object-contain" />
            <span className="text-[15px] font-semibold tracking-tight text-slate-900">Control panel</span>
          </div>
          <div className="ml-auto">{me.data?.me && <AccountMenu me={me.data.me} />}</div>
        </header>
        <div className="border-b border-slate-200/80 px-3 pb-2 md:hidden">
          <Tabs value={here} onChange={go} tabs={nav.map(({ key, label }) => ({ key, label }))} />
        </div>
        <main className="min-w-0 flex-1 bg-white px-4 pt-4 pb-16 md:px-8 md:pt-6 md:pb-10">
          {me.isPending ? (
            <div className="h-40 animate-pulse rounded-2xl bg-slate-50" />
          ) : me.isError ? (
            <Problem message="The control panel can't be reached. Try again in a minute." />
          ) : here === "activity" ? (
            <Activity />
          ) : here === "team" && me.data?.me ? (
            <Team me={me.data.me} />
          ) : (
            <Companies boss={boss} onActivity={() => go("activity")} />
          )}
        </main>
      </div>
    </div>
  );
}

/** The account in the top bar, as in the apps: the initials, and a menu with who is signed in and Sign out. */
function AccountMenu({ me }: { me: PanelMe }) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [changing, setChanging] = useState<"password" | "loginId" | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  const signOut = async () => {
    await api("/api/control/logout", { body: {} }).catch(() => undefined);
    client.setQueryData(ME_KEY, { me: null, setup: false });
    client.removeQueries({ queryKey: COMPANIES_KEY });
    client.removeQueries({ queryKey: EVENTS_KEY });
  };
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${me.name}, ${PANEL_ROLES[me.role]}`}
        onClick={() => setOpen((value) => !value)}
        className="flex h-10 items-center gap-2 rounded-lg px-1.5 hover:bg-head"
      >
        <span className={`grid size-8 place-items-center rounded-full text-[12px] font-semibold ${avatarSolid(me.name)}`}>{initials(me.name)}</span>
        <span className="hidden text-left leading-tight sm:block">
          <span className="block text-[13px] font-medium text-slate-900">{me.name}</span>
          <span className="block text-[11px] text-slate-500">{PANEL_ROLES[me.role]}</span>
        </span>
        <ChevronDown size={15} aria-hidden="true" className="hidden text-slate-400 sm:block" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-1 text-[13px] shadow-lg">
          <div className="px-3 py-2.5">
            <div className="font-semibold text-slate-900">{me.name}</div>
            <div className="text-xs text-slate-500">
              {PANEL_ROLES[me.role]} · Login ID {me.loginId}
            </div>
          </div>
          <div className="my-1 h-px bg-slate-100" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setChanging("loginId");
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left font-medium text-slate-800 hover:bg-slate-50"
          >
            <AtSign size={16} aria-hidden="true" /> Change my login ID
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setChanging("password");
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left font-medium text-slate-800 hover:bg-slate-50"
          >
            <KeyRound size={16} aria-hidden="true" /> Change my password
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => void signOut()}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left font-medium text-slate-800 hover:bg-slate-50"
          >
            <LogOut size={16} aria-hidden="true" /> Sign out
          </button>
        </div>
      )}
      {changing === "password" && <ChangePassword onClose={() => setChanging(null)} />}
      {changing === "loginId" && <ChangeLoginId me={me} onClose={() => setChanging(null)} />}
    </div>
  );
}

/** The signed-out page (3 Dec 2026): the company sign-in's language (Inter, round fields, the
 *  orange action) on a split screen, but with a dark panel, so nobody mistakes this restricted
 *  platform door for their company's sign-in. Phones: a short dark band on top, the form below. */
function Gate({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col bg-white font-[Inter_Variable,Inter,sans-serif] text-[#1f2733] selection:bg-[#f36b21]/20 lg:flex-row">
      <aside className="relative isolate flex shrink-0 flex-col overflow-hidden bg-[#141a24] px-6 py-5 text-white lg:w-[44%] lg:px-12 lg:py-10">
        {/* One warm light from the corner: the brand's orange, low, behind the words. */}
        <div aria-hidden="true" className="pointer-events-none absolute -top-48 -left-40 -z-10 size-[36rem] rounded-full bg-[#f36b21] opacity-[0.16] blur-[140px]" />
        <div className="flex items-center gap-2.5">
          <img src="/brand/bishnoi-one-mark.png" alt="" className="size-8 brightness-0 invert" />
          <span className="text-[17px] font-semibold tracking-[-0.03em]">Bishnoi One</span>
          <span className="ml-1 rounded-full border border-white/15 px-2.5 py-0.5 text-[12px] font-medium text-[#c9cfda]">Control panel</span>
        </div>
        <div className="hidden flex-1 flex-col justify-center lg:flex">
          <h2 className="max-w-[16ch] text-[clamp(32px,3.2vw,44px)] leading-[1.08] font-semibold tracking-[-0.035em] text-balance">
            The companies on Bishnoi One, in one place.
          </h2>
          <p className="mt-4 max-w-[42ch] text-[15px] leading-relaxed text-[#aab2c0]">
            For the platform team only. Each company's people and data stay in its own database and never show here.
          </p>
          <ul className="mt-10 grid max-w-[42ch] gap-3.5 text-[14px] text-[#c9cfda]">
            <li className="flex items-start gap-3">
              <Lock className="mt-0.5 size-4 shrink-0 text-[#f7a072]" aria-hidden="true" /> Restricted to platform administrators
            </li>
            <li className="flex items-start gap-3">
              <History className="mt-0.5 size-4 shrink-0 text-[#f7a072]" aria-hidden="true" /> Every sign-in and change is recorded
            </li>
            <li className="flex items-start gap-3">
              <Building2 className="mt-0.5 size-4 shrink-0 text-[#f7a072]" aria-hidden="true" /> Add, change, pause and resume companies
            </li>
          </ul>
        </div>
        <a
          href="/"
          className="hidden min-h-11 items-center gap-1.5 self-start text-[13px] text-[#aab2c0] transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#f36b21] lg:inline-flex"
        >
          Looking for your company's sign-in? <span className="font-semibold text-white">Go there</span>
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </a>
      </aside>
      <section className="flex flex-1 justify-center px-6 pt-10 pb-12 lg:items-center lg:py-10">
        <div className="w-full max-w-[22rem]">{children}</div>
      </section>
    </main>
  );
}

const FIELD =
  "h-11 w-full rounded-full border border-[#d5d9e1] bg-white px-5 text-[14px] text-[#1f2733] caret-[#f36b21] outline-none transition-[border-color,outline-color] placeholder:text-[#6b7380] hover:border-[#b9bfcb] focus:border-[#f36b21] focus:outline-solid! focus:outline-2! focus:outline-offset-2! focus:outline-[#f36b21]! disabled:bg-[#f6f7f9] aria-[invalid=true]:border-rose-500 aria-[invalid=true]:focus:outline-rose-500!";
const PRIMARY =
  "mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#f36b21] text-[14px] font-semibold text-white transition-colors hover:bg-[#e05a12] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f36b21] disabled:cursor-wait disabled:opacity-70";

/** One labelled field; its error sits right under it (proximity). */
function GateField({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  children: (props: { id: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode;
}) {
  const id = useId();
  const described = [hint ? `${id}-hint` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined;
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-[12.5px] font-semibold text-[#1f2733]">
        {label}
      </label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": described })}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-[12.5px] text-[#5b6472]">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="flex items-start gap-1.5 text-[13px] text-rose-700">
          <CircleAlert className="mt-px size-4 shrink-0" aria-hidden="true" /> {error}
        </p>
      )}
    </div>
  );
}

/** A password field with show/hide and the Caps Lock warning, as on the company sign-in. */
function PasswordInput({
  value,
  onChange,
  autoComplete,
  disabled,
  field,
}: {
  value: string;
  onChange: (value: string) => void;
  autoComplete: "current-password" | "new-password";
  disabled: boolean;
  field: { id: string; "aria-invalid"?: true; "aria-describedby"?: string };
}) {
  const [shown, setShown] = useState(false);
  const [caps, setCaps] = useState(false);
  return (
    <>
      <div className="relative">
        <input
          {...field}
          type={shown ? "text" : "password"}
          autoComplete={autoComplete}
          required
          disabled={disabled}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyUp={(event) => setCaps(event.getModifierState("CapsLock"))}
          onBlur={() => setCaps(false)}
          className={`${FIELD} pr-12`}
        />
        <button
          type="button"
          onClick={() => setShown(!shown)}
          aria-label={shown ? "Hide password" : "Show password"}
          aria-pressed={shown}
          title={shown ? "Hide password" : "Show password"}
          className="absolute inset-y-0 right-1.5 grid w-10 place-items-center rounded-full text-[#6b7380] hover:text-[#1f2733] focus-visible:outline-2 focus-visible:outline-[#f36b21]"
        >
          {shown ? <EyeOff className="size-[18px]" aria-hidden="true" /> : <Eye className="size-[18px]" aria-hidden="true" />}
        </button>
      </div>
      {caps && <p className="text-[13px] text-[#8a4b00]">Caps Lock is on.</p>}
    </>
  );
}

function GateHead({ title, sub }: { title: string; sub: ReactNode }) {
  return (
    <>
      <h1 className="text-[clamp(24px,2.4vw,28px)] leading-tight font-semibold tracking-[-0.03em] text-balance text-[#1f2733]">{title}</h1>
      <p className="mt-1.5 text-[14px] leading-relaxed text-[#5b6472]">{sub}</p>
    </>
  );
}

function SignIn() {
  const client = useQueryClient();
  const action = useAction();
  const [form, setForm] = useState({ loginId: "", password: "" });
  async function submit(event: FormEvent) {
    event.preventDefault();
    await action.run(async () => {
      const done = await api<{ me: PanelMe }>("/api/control/login", { body: form });
      client.setQueryData(ME_KEY, { me: done.me, setup: false });
    });
  }
  // A refusal about neither field (wrong login, too many tries) shows under the password.
  const passwordError = action.at("password") ?? action.general(["loginId", "password"]);
  return (
    <>
      <GateHead title="Sign in to the control panel" sub="Use your control panel login ID." />
      <form onSubmit={submit} className="mt-6 grid gap-3.5" aria-busy={action.busy}>
        <GateField label="Login ID" error={action.at("loginId")}>
          {(props) => (
            <input
              {...props}
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              autoFocus
              disabled={action.busy}
              placeholder="Your control panel login ID"
              value={form.loginId}
              onChange={(event) => setForm({ ...form, loginId: event.target.value })}
              className={FIELD}
            />
          )}
        </GateField>
        <GateField label="Password" error={passwordError}>
          {(props) => (
            <PasswordInput
              field={props}
              autoComplete="current-password"
              disabled={action.busy}
              value={form.password}
              onChange={(password) => setForm({ ...form, password })}
            />
          )}
        </GateField>
        <button type="submit" disabled={action.busy} className={PRIMARY}>
          {action.busy && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
          {action.busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <p className="mt-5 border-t border-[#eceef3] pt-3 text-[12.5px] text-[#5b6472]">
        Forgot your password? Ask a Super Admin for a one-time password.
      </p>
      <a href="/" className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-[13px] font-semibold text-[#5b6472] hover:text-[#c2410c] lg:hidden">
        Company sign-in <ArrowRight className="size-3.5" aria-hidden="true" />
      </a>
    </>
  );
}

function Setup() {
  const client = useQueryClient();
  const action = useAction();
  const [form, setForm] = useState({ key: "", loginId: "", name: "", password: "", again: "" });
  const [mismatch, setMismatch] = useState(false);
  const set = (key: keyof typeof form) => (event: { target: { value: string } }) => setForm({ ...form, [key]: event.target.value });

  // One step (Aryan, 26 Nov: no phone code): the login is made and signed in at once.
  async function start(event: FormEvent) {
    event.preventDefault();
    setMismatch(form.password !== form.again);
    if (form.password !== form.again) return;
    await action.run(async () => {
      const done = await api<{ me: PanelMe }>("/api/control/setup", {
        body: { key: form.key, loginId: form.loginId, name: form.name, password: form.password },
      });
      client.setQueryData(ME_KEY, { me: done.me, setup: false });
    });
  }

  return (
    <>
      <GateHead
        title="Set up the control panel"
        sub="Nobody can sign in here yet. Make the first platform administrator's login with the one-time setup key."
      />
      <form onSubmit={start} className="mt-6 grid gap-3.5" aria-busy={action.busy}>
        <GateField label="Setup key" hint="It's in the API's log on the server. It works once." error={action.at("key")}>
          {(props) => (
            <input {...props} required autoFocus disabled={action.busy} className={`${FIELD} font-mono`} autoComplete="off" spellCheck={false} value={form.key} onChange={set("key")} />
          )}
        </GateField>
        <GateField label="Your name" error={action.at("name")}>
          {(props) => <input {...props} required disabled={action.busy} className={FIELD} autoComplete="name" value={form.name} onChange={set("name")} />}
        </GateField>
        <GateField label="Login ID" hint="A short ID or an email." error={action.at("loginId")}>
          {(props) => (
            <input {...props} required disabled={action.busy} className={FIELD} autoComplete="username" autoCapitalize="none" spellCheck={false} value={form.loginId} onChange={set("loginId")} />
          )}
        </GateField>
        <GateField label="Password" hint="At least 8 characters." error={action.at("password")}>
          {(props) => (
            <PasswordInput field={props} autoComplete="new-password" disabled={action.busy} value={form.password} onChange={(password) => setForm({ ...form, password })} />
          )}
        </GateField>
        <GateField label="Password again" error={mismatch ? "The two passwords aren't the same." : action.general(["key", "loginId", "name", "password"])}>
          {(props) => (
            <PasswordInput
              field={props}
              autoComplete="new-password"
              disabled={action.busy}
              value={form.again}
              onChange={(again) => {
                setForm({ ...form, again });
                setMismatch(false);
              }}
            />
          )}
        </GateField>
        <button type="submit" disabled={action.busy} className={PRIMARY}>
          {action.busy && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
          {action.busy ? "Setting up…" : "Make my login and sign in"}
        </button>
      </form>
    </>
  );
}

type View = "all" | "working" | "paused" | "down";

const stateOf = (one: Company): Exclude<View, "all"> => (one.pausedAt ? "paused" : one.running ? "working" : "down");

/** The companies as the apps show a list (4 Dec 2026, as Admin > Accounts): views with counts, a
 *  search, one table, each row's actions behind its ⋯. */
function Companies({ boss, onActivity }: { boss: boolean; onActivity: () => void }) {
  const companies = useQuery({ queryKey: COMPANIES_KEY, queryFn: () => api<{ companies: Company[] }>("/api/control/companies") });
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Company | null>(null);
  const [appsOf, setAppsOf] = useState<Company | null>(null);
  const [pausing, setPausing] = useState<Company | null>(null);
  const [resetting, setResetting] = useState<Company | null>(null);
  const [given, setGiven] = useState<ShownProps | null>(null);
  const [view, setView] = useState<View>("all");
  const [q, setQ] = useState("");
  const refresh = useRefresh();
  const resume = useAction();
  const all = companies.data?.companies ?? [];
  const counts = { working: 0, paused: 0, down: 0 };
  for (const one of all) counts[stateOf(one)] += 1;
  const term = q.trim().toLowerCase();
  const shown = all.filter(
    (one) =>
      (view === "all" || stateOf(one) === view) &&
      (!term || [one.name, one.code, one.orgId, one.loginId ?? ""].some((text) => text.toLowerCase().includes(term))),
  );
  const tabs: { key: View; label: string; count: number }[] = [
    { key: "all", label: "All", count: all.length },
    { key: "working", label: "Working", count: counts.working },
    { key: "paused", label: "Paused", count: counts.paused },
    ...(counts.down ? [{ key: "down" as const, label: "Can't be reached", count: counts.down }] : []),
  ];

  return (
    <div>
      <PageHead
        title="Companies"
        sub="Each company has its own database: its own people, stock, orders and money."
        actions={
          boss && (
            <Button variant="primary" onClick={() => setAdding(true)}>
              <Plus size={16} aria-hidden="true" /> Add company
            </Button>
          )
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs value={view} onChange={setView} tabs={tabs} />
          <label className="relative w-full sm:w-auto">
            <Search size={16} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
            <input
              aria-label="Search companies"
              type="search"
              value={q}
              onChange={(event) => setQ(event.target.value)}
              placeholder="Search companies"
              className="field h-9 w-full pl-9 sm:w-80"
            />
          </label>
        </div>
      </PageHead>
      <Problem message={companies.isError ? "The companies didn't load. Try again." : resume.problem?.message} />
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase">
              <tr>
                <th scope="col" className="px-4 py-3">Company</th>
                <th scope="col" className="px-4 py-3">Org ID</th>
                <th scope="col" className="px-4 py-3">Admin login</th>
                <th scope="col" className="px-4 py-3 text-right">People</th>
                <th scope="col" className="px-4 py-3">Status</th>
                <th scope="col" className="px-4 py-3">Added</th>
                <th scope="col" className="w-14 px-4 py-3">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {companies.isPending &&
                [0, 1].map((n) => (
                  <tr key={n} className="border-t border-slate-100">
                    <td colSpan={7} className="px-4 py-3">
                      <div className="h-9 animate-pulse rounded-lg bg-slate-100" />
                    </td>
                  </tr>
                ))}
              {companies.data && shown.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    {term ? `No company matches "${q.trim()}".` : all.length === 0 ? "No companies yet. Add the first one." : "No companies in this view."}
                  </td>
                </tr>
              )}
              {shown.map((one) => {
                const state = stateOf(one);
                return (
                  <tr key={one.orgId} className="border-t border-slate-100 align-top hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-tint text-brand">
                          <Building2 size={17} aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900">{one.name}</div>
                          <div className="text-xs text-slate-500">
                            Code {one.code} · {one.loginDomain ? `@${one.loginDomain}` : "No own email domain"}
                          </div>
                          {/* Its extras (11 Dec 2026: PAP is ours, not every company's). */}
                          {one.features?.includes("pap") && (
                            <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                              <HeartHandshake size={12} aria-hidden="true" /> PAP
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800 tabular-nums">{one.orgId}</td>
                    <td className="px-4 py-3 text-slate-800">{one.loginId ?? <span className="text-slate-400">None yet</span>}</td>
                    <td className="px-4 py-3 text-right text-slate-800 tabular-nums">
                      {one.people ?? <span className="text-slate-400">–</span>}
                    </td>
                    <td className="px-4 py-3">
                      {state === "paused" ? (
                        <Status tone="warn">Paused</Status>
                      ) : state === "working" ? (
                        <Status tone="good">Working</Status>
                      ) : (
                        <Status tone="bad">Can't be reached</Status>
                      )}
                      {one.pausedAt && (
                        <div className="mt-1 max-w-56 text-xs text-slate-500">
                          Since {timeLabel(one.pausedAt)}
                          {one.pausedReason ? `: ${one.pausedReason}` : ""}
                        </div>
                      )}
                      {one.problem && <div className="mt-1 max-w-56 text-xs text-bad">{one.problem}</div>}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-700">{timeLabel(one.createdAt)}</td>
                    <td className="px-4 py-3 text-right">
                      <RowMenu
                        label={`Actions for ${one.name}`}
                        items={[
                          boss ? { icon: Pencil, label: "Edit details", hint: "Name, code and admin login", onSelect: () => setEditing(one) } : null,
                          // The apps it pays for (PLAN 51).
                          boss
                            ? {
                                icon: LayoutGrid,
                                label: "Apps",
                                hint: one.appsOff?.length ? `${one.appsOff.length} switched off` : "All apps on",
                                onSelect: () => setAppsOf(one),
                              }
                            : null,
                          // PAP (the Patient Assistance Program) is an extra: ours, not every company's.
                          boss
                            ? {
                                icon: HeartHandshake,
                                label: one.features?.includes("pap") ? "Switch PAP off" : "Switch PAP on",
                                hint: one.features?.includes("pap")
                                  ? "Its PAP pages and hand-overs go; nothing is deleted"
                                  : "Guarantee letters worked by a PAP person, its pages and hand-overs",
                                disabled: resume.busy,
                                onSelect: () =>
                                  void resume.run(async () => {
                                    await api(`/api/control/companies/${one.orgId}/features`, { body: { key: "pap", on: !one.features?.includes("pap") } });
                                    refresh();
                                  }),
                              }
                            : null,
                          one.loginId
                            ? { icon: KeyRound, label: "Reset admin password", hint: "A new one-time password, shown once", onSelect: () => setResetting(one) }
                            : null,
                          // Every company the same, 2MG too (Aryan, 26 Nov: "2MG is normal like the others").
                          !boss
                            ? null
                            : one.pausedAt
                            ? {
                                icon: Play,
                                label: "Resume company",
                                hint: "Its people can sign in again",
                                disabled: resume.busy,
                                onSelect: () =>
                                  void resume.run(async () => {
                                    await api(`/api/control/companies/${one.orgId}/resume`, { body: {} });
                                    refresh();
                                  }),
                              }
                            : { icon: Pause, label: "Pause company", hint: "Nobody can sign in; nothing is deleted", danger: true, onSelect: () => setPausing(one) },
                        ]}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <p className="mt-3 text-xs text-slate-500">
        <ShieldCheck size={14} aria-hidden="true" className="mr-1.5 inline align-[-3px]" />
        Every change on this page is recorded under your name.{" "}
        <button type="button" onClick={onActivity} className="font-medium text-brand-dark hover:underline">
          See the activity
        </button>
      </p>

      {adding && <AddCompany companies={all} onClose={() => setAdding(false)} onDone={(made) => { setAdding(false); setGiven(made); }} />}
      {editing && <EditCompany company={editing} onClose={() => setEditing(null)} />}
      {appsOf && <CompanyApps company={appsOf} onClose={() => setAppsOf(null)} />}
      {pausing && <PauseCompany company={pausing} onClose={() => setPausing(null)} />}
      {resetting && <NewAdminPassword company={resetting} onClose={() => setResetting(null)} onDone={(made) => { setResetting(null); setGiven(made); }} />}
      {given && <Shown {...given} onClose={() => setGiven(null)} />}
    </div>
  );
}

/** Every sign-in and change on the control panel, newest first. */
function Activity() {
  const events = useQuery({ queryKey: EVENTS_KEY, queryFn: () => api<{ events: Event[] }>("/api/control/events") });
  const list = events.data?.events ?? [];
  return (
    <div>
      <PageHead title="Activity" sub="Every sign-in and change on the control panel, newest first. Nothing here can be edited or deleted." />
      <Problem message={events.isError ? "The activity didn't load. Try again." : null} />
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase">
              <tr>
                <th scope="col" className="px-4 py-3">What</th>
                <th scope="col" className="px-4 py-3">Company</th>
                <th scope="col" className="px-4 py-3">By</th>
                <th scope="col" className="px-4 py-3">When</th>
              </tr>
            </thead>
            <tbody>
              {events.isPending && (
                <tr>
                  <td colSpan={4} className="px-4 py-3">
                    <div className="h-9 animate-pulse rounded-lg bg-slate-100" />
                  </td>
                </tr>
              )}
              {events.data && list.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-slate-500">
                    Nothing yet.
                  </td>
                </tr>
              )}
              {list.map((one) => (
                <tr key={one.id} className="border-t border-slate-100 hover:bg-slate-50/60">
                  <td className="px-4 py-3 font-medium text-slate-900">{WHAT[one.what] ?? one.what}</td>
                  <td className="px-4 py-3 text-slate-700">{one.company ?? <span className="text-slate-400">–</span>}</td>
                  <td className="px-4 py-3 text-slate-700">{one.by ?? "The server"}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-slate-700">{when(one.at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/** A one-time password (new or reset login): its own password is chosen before anything opens. */
function ChooseOwnPassword({ me }: { me: PanelMe }) {
  const client = useQueryClient();
  const action = useAction();
  const [form, setForm] = useState({ current: "", password: "", again: "" });
  const mismatch = form.again.length > 0 && form.again !== form.password ? "The two passwords aren't the same." : null;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (form.password !== form.again) return;
    const ok = await action.run(async () => {
      await api("/api/control/password", { body: { current: form.current, password: form.password } });
    });
    if (ok) client.setQueryData(ME_KEY, { me: { ...me, mustChange: false }, setup: false });
  }
  return (
    <>
      <GateHead title={`Welcome, ${me.name.split(" ")[0]}`} sub="You signed in with a one-time password. Choose your own to continue." />
      <form onSubmit={submit} className="mt-6 grid gap-3.5" aria-busy={action.busy}>
        <GateField label="One-time password" error={action.at("current")}>
          {(props) => (
            <PasswordInput field={props} autoComplete="current-password" disabled={action.busy} value={form.current} onChange={(current) => setForm({ ...form, current })} />
          )}
        </GateField>
        <GateField label="New password" hint="At least 8 characters." error={action.at("password")}>
          {(props) => (
            <PasswordInput field={props} autoComplete="new-password" disabled={action.busy} value={form.password} onChange={(password) => setForm({ ...form, password })} />
          )}
        </GateField>
        <GateField label="New password again" error={mismatch ?? action.general(["current", "password"])}>
          {(props) => (
            <PasswordInput field={props} autoComplete="new-password" disabled={action.busy} value={form.again} onChange={(again) => setForm({ ...form, again })} />
          )}
        </GateField>
        <button type="submit" disabled={action.busy || !!mismatch} className={PRIMARY}>
          {action.busy && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
          {action.busy ? "Saving…" : "Save and continue"}
        </button>
      </form>
      <button
        type="button"
        onClick={async () => {
          await api("/api/control/logout", { body: {} }).catch(() => undefined);
          client.setQueryData(ME_KEY, { me: null, setup: false });
        }}
        className="mt-4 min-h-11 text-[13px] font-semibold text-[#5b6472] hover:text-[#c2410c]"
      >
        Not {me.name.split(" ")[0]}? Sign out
      </button>
    </>
  );
}

/** Changing one's own login ID, from the account menu: the password confirms it. */
function ChangeLoginId({ me, onClose }: { me: PanelMe; onClose: () => void }) {
  const client = useQueryClient();
  const action = useAction();
  const [form, setForm] = useState({ loginId: me.loginId, current: "" });
  async function submit(event: FormEvent) {
    event.preventDefault();
    const ok = await action.run(async () => {
      const done = await api<{ loginId: string }>("/api/control/login-id", { body: form });
      client.setQueryData(ME_KEY, { me: { ...me, loginId: done.loginId }, setup: false });
      void client.invalidateQueries({ queryKey: TEAM_KEY });
      void client.invalidateQueries({ queryKey: EVENTS_KEY });
    });
    if (ok) onClose();
  }
  return (
    <Dialog title="Change my login ID" sub={`You sign in with it from now on, instead of ${me.loginId}. You stay signed in.`} onClose={onClose} busy={action.busy}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="New login ID (a short ID or an email)" error={action.at("loginId")}>
          {(props) => (
            <input {...props} className="field lowercase" autoComplete="off" spellCheck={false} value={form.loginId} onChange={(e) => setForm({ ...form, loginId: e.target.value })} />
          )}
        </Field>
        <Field label="Your password, to confirm" error={action.at("current")}>
          {(props) => <EyePassword {...props} autoComplete="current-password" className="field" value={form.current} onChange={(e) => setForm({ ...form, current: e.target.value })} />}
        </Field>
        <Problem message={action.general(["loginId", "current"])} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={action.busy}>
            Change login ID
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Changing one's own password, from the account menu. */
function ChangePassword({ onClose }: { onClose: () => void }) {
  const action = useAction();
  const [form, setForm] = useState({ current: "", password: "", again: "" });
  const [done, setDone] = useState(false);
  const mismatch = form.again.length > 0 && form.again !== form.password ? "The two passwords aren't the same." : null;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (form.password !== form.again) return;
    if (await action.run(() => api("/api/control/password", { body: { current: form.current, password: form.password } }))) setDone(true);
  }
  if (done)
    return (
      <Dialog title="Password changed" sub="Your other sign-ins were signed out. This one stays." onClose={onClose}>
        <div className="flex justify-end">
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </div>
      </Dialog>
    );
  return (
    <Dialog title="Change my password" onClose={onClose} busy={action.busy}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="Current password" error={action.at("current")}>
          {(props) => <EyePassword {...props} autoComplete="current-password" className="field" value={form.current} onChange={(e) => setForm({ ...form, current: e.target.value })} />}
        </Field>
        <Field label="New password (at least 8 characters)" error={action.at("password")}>
          {(props) => <EyePassword {...props} autoComplete="new-password" className="field" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />}
        </Field>
        <Field label="New password again" error={mismatch ?? undefined}>
          {(props) => <EyePassword {...props} autoComplete="new-password" className="field" value={form.again} onChange={(e) => setForm({ ...form, again: e.target.value })} />}
        </Field>
        <Problem message={action.general(["current", "password"])} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={action.busy || !!mismatch}>
            Change password
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

type Member = {
  id: number;
  loginId: string;
  name: string;
  role: PanelRole;
  active: boolean;
  mustChange: boolean;
  locked: boolean;
  deactivatedAt: string | null;
  createdAt: string;
  lastSignInAt: string | null;
};
const TEAM_KEY = ["control-team"];

const ROLE_WHAT: Record<PanelRole, string> = {
  super_admin: "Everything here: adds, changes, pauses and resumes companies, and manages the team's logins.",
  support: "Sees the companies and the activity, and resets a company admin's password. Changes nothing else.",
};

/** The people who run Bishnoi One (Super Admin only): their logins and roles. */
function Team({ me }: { me: PanelMe }) {
  const team = useQuery({ queryKey: TEAM_KEY, queryFn: () => api<{ team: Member[] }>("/api/control/team") });
  const client = useQueryClient();
  const action = useAction();
  const [view, setView] = useState<"active" | "off">("active");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [offing, setOffing] = useState<Member | null>(null);
  const [given, setGiven] = useState<ShownProps | null>(null);
  const all = team.data?.team ?? [];
  const shown = all.filter((one) => (view === "active" ? one.active : !one.active));
  const refresh = () => {
    void client.invalidateQueries({ queryKey: TEAM_KEY });
    void client.invalidateQueries({ queryKey: EVENTS_KEY });
  };
  const oneTime = (one: Member, path: string, title: string) =>
    action.run(async () => {
      const made = await api<{ loginId: string; password: string }>(`/api/control/team/${one.id}/${path}`, { body: {} });
      refresh();
      setGiven({
        title,
        rows: [
          ["Login ID", made.loginId],
          ["One-time password", made.password],
        ],
        note: "Shown only this once: give it to them now. They choose their own password when they sign in.",
      });
    });

  return (
    <div>
      <PageHead
        title="Team"
        sub="The people who run Bishnoi One. Each has a login of their own and a role."
        actions={
          <Button variant="primary" onClick={() => setAdding(true)}>
            <UserPlus size={16} aria-hidden="true" /> Add person
          </Button>
        }
      >
        <div className="flex">
          <Tabs
            value={view}
            onChange={setView}
            tabs={[
              { key: "active", label: "Active", count: all.filter((one) => one.active).length },
              { key: "off", label: "Switched off", count: all.filter((one) => !one.active).length },
            ]}
          />
        </div>
      </PageHead>
      <Problem message={team.isError ? "The team didn't load. Try again." : action.problem?.message} />
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase">
              <tr>
                <th scope="col" className="px-4 py-3">Person</th>
                <th scope="col" className="px-4 py-3">Role</th>
                <th scope="col" className="px-4 py-3">Status</th>
                <th scope="col" className="px-4 py-3">Last sign-in</th>
                <th scope="col" className="px-4 py-3">Added</th>
                <th scope="col" className="w-14 px-4 py-3">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {team.isPending && (
                <tr>
                  <td colSpan={6} className="px-4 py-3">
                    <div className="h-9 animate-pulse rounded-lg bg-slate-100" />
                  </td>
                </tr>
              )}
              {team.data && shown.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    {view === "off" ? "No switched-off logins." : "Nobody yet."}
                  </td>
                </tr>
              )}
              {shown.map((one) => {
                const self = one.loginId === me.loginId;
                return (
                  <tr key={one.id} className="border-t border-slate-100 hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span className={`grid size-9 shrink-0 place-items-center rounded-full text-[12px] font-semibold ${avatarSolid(one.name)}`}>
                          {initials(one.name)}
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold whitespace-nowrap text-slate-900">
                            {one.name} {self && <span className="font-normal text-slate-400">(you)</span>}
                          </div>
                          <div className="text-xs text-slate-500">Login ID {one.loginId}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${
                          one.role === "super_admin" ? "bg-brand-tint text-brand-dark" : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {one.role === "super_admin" ? <ShieldCheck size={13} aria-hidden="true" /> : <Headset size={13} aria-hidden="true" />}
                        {PANEL_ROLES[one.role]}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {!one.active ? (
                        <Status>Switched off</Status>
                      ) : one.locked ? (
                        <Status tone="bad">Locked</Status>
                      ) : one.mustChange ? (
                        <Status tone="warn">Waiting for first sign-in</Status>
                      ) : (
                        <Status tone="good">Active</Status>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-700">
                      {one.lastSignInAt ? timeLabel(one.lastSignInAt) : <span className="text-slate-400">Never</span>}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-700">{timeLabel(one.createdAt)}</td>
                    <td className="px-4 py-3 text-right">
                      {!self && (
                        <RowMenu
                          label={`Actions for ${one.name}`}
                          items={
                            one.active
                              ? [
                                  { icon: Pencil, label: "Edit details", hint: "Name, login ID and role", onSelect: () => setEditing(one) },
                                  {
                                    icon: KeyRound,
                                    label: "Reset password",
                                    hint: "A new one-time password; signed out everywhere",
                                    disabled: action.busy,
                                    onSelect: () => void oneTime(one, "password", `New one-time password for ${one.name}`),
                                  },
                                  { icon: UserX, label: "Switch off login", hint: "They can't sign in; history stays", danger: true, onSelect: () => setOffing(one) },
                                ]
                              : [
                                  {
                                    icon: UserCheck,
                                    label: "Switch on again",
                                    hint: "With a new one-time password",
                                    disabled: action.busy,
                                    onSelect: () => void oneTime(one, "reactivate", `${one.name} can sign in again`),
                                  },
                                ]
                          }
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {(["super_admin", "support"] as const).map((role) => (
          <div key={role} className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-slate-900">
              {role === "super_admin" ? <ShieldCheck size={15} aria-hidden="true" className="text-brand" /> : <Headset size={15} aria-hidden="true" className="text-slate-500" />}
              {PANEL_ROLES[role]}
            </div>
            <p className="mt-1 text-xs text-slate-500">{ROLE_WHAT[role]}</p>
          </div>
        ))}
      </div>

      {adding && <AddMember onClose={() => setAdding(false)} onDone={(made) => { setAdding(false); refresh(); setGiven(made); }} />}
      {editing && <EditMember member={editing} onClose={() => setEditing(null)} onDone={refresh} />}
      {offing && <SwitchOff member={offing} onClose={() => setOffing(null)} onDone={refresh} />}
      {given && <Shown {...given} onClose={() => setGiven(null)} />}
    </div>
  );
}

function RolePick({ value, onChange }: { value: PanelRole; onChange: (role: PanelRole) => void }) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1.5 text-[13px] font-medium text-slate-700">Role</legend>
      {(["support", "super_admin"] as const).map((role) => (
        <label
          key={role}
          className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 transition-colors ${
            value === role ? "border-brand bg-brand-tint/60" : "border-slate-200 hover:bg-slate-50"
          }`}
        >
          <input type="radio" name="role" className="mt-1 accent-[#1d9fda]" checked={value === role} onChange={() => onChange(role)} />
          <span>
            <span className="block text-sm font-semibold text-slate-900">{PANEL_ROLES[role]}</span>
            <span className="block text-xs text-slate-500">{ROLE_WHAT[role]}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function AddMember({ onClose, onDone }: { onClose: () => void; onDone: (shown: ShownProps) => void }) {
  const action = useAction();
  const [form, setForm] = useState<{ name: string; loginId: string; role: PanelRole }>({ name: "", loginId: "", role: "support" });
  async function submit(event: FormEvent) {
    event.preventDefault();
    await action.run(async () => {
      const made = await api<{ loginId: string; password: string }>("/api/control/team", { body: form });
      onDone({
        title: `${form.name} is on the team`,
        rows: [
          ["Login ID", made.loginId],
          ["One-time password", made.password],
        ],
        note: "Shown only this once: give it to them now. They choose their own password at their first sign-in, at /control.",
      });
    });
  }
  return (
    <Dialog title="Add person" sub="They get a control panel login of their own. It opens no company's data." onClose={onClose} busy={action.busy}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="Name" error={action.at("name")}>
          {(props) => <input {...props} className="field" placeholder="Juan dela Cruz" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}
        </Field>
        <Field label="Login ID (a short ID or an email)" error={action.at("loginId")}>
          {(props) => (
            <input {...props} className="field lowercase" placeholder="juan" autoComplete="off" value={form.loginId} onChange={(e) => setForm({ ...form, loginId: e.target.value })} />
          )}
        </Field>
        <RolePick value={form.role} onChange={(role) => setForm({ ...form, role })} />
        <Problem message={action.general(["name", "loginId", "role"])} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={action.busy}>
            Add person
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function EditMember({ member, onClose, onDone }: { member: Member; onClose: () => void; onDone: () => void }) {
  const action = useAction();
  const [form, setForm] = useState({ name: member.name, loginId: member.loginId, role: member.role });
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (await action.run(() => api(`/api/control/team/${member.id}`, { method: "PATCH", body: form }))) {
      onDone();
      onClose();
    }
  }
  return (
    <Dialog title={`Edit ${member.name}`} sub="A new login ID works from their next sign-in; tell them first." onClose={onClose} busy={action.busy}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="Name" error={action.at("name")}>
          {(props) => <input {...props} className="field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}
        </Field>
        <Field label="Login ID (a short ID or an email)" error={action.at("loginId")}>
          {(props) => (
            <input {...props} className="field lowercase" autoComplete="off" spellCheck={false} value={form.loginId} onChange={(e) => setForm({ ...form, loginId: e.target.value })} />
          )}
        </Field>
        <RolePick value={form.role} onChange={(role) => setForm({ ...form, role })} />
        <Problem message={action.general(["name", "loginId", "role"])} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={action.busy}>
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function SwitchOff({ member, onClose, onDone }: { member: Member; onClose: () => void; onDone: () => void }) {
  const action = useAction();
  return (
    <Dialog
      title={`Switch off ${member.name}'s login?`}
      sub="They are signed out now and can't sign in. Nothing is deleted; their history stays, and a Super Admin can switch it on again."
      onClose={onClose}
      busy={action.busy}
    >
      <div className="flex flex-col gap-3">
        <Problem message={action.problem?.message} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button
            variant="primary"
            className="bg-rose-600 hover:bg-rose-700"
            disabled={action.busy}
            onClick={async () => {
              if (await action.run(() => api(`/api/control/team/${member.id}/deactivate`, { body: {} }))) {
                onDone();
                onClose();
              }
            }}
          >
            Switch off
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function useRefresh() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: COMPANIES_KEY });
    void client.invalidateQueries({ queryKey: EVENTS_KEY });
  };
}

type ShownProps = { title: string; rows: [string, string][]; note: string };

function AddCompany({ companies, onClose, onDone }: { companies: Company[]; onClose: () => void; onDone: (shown: ShownProps) => void }) {
  const refresh = useRefresh();
  const action = useAction();
  const [form, setForm] = useState({ name: "", code: "", loginId: "", domain: "", copyStockFrom: "" });
  const set = (key: keyof typeof form) => (event: { target: { value: string } }) => setForm({ ...form, [key]: event.target.value });
  async function submit(event: FormEvent) {
    event.preventDefault();
    await action.run(async () => {
      const made = await api<{ orgId: string; name: string; loginId: string; password: string; stock: { medicines: number; pieces: number } | null }>(
        "/api/control/companies",
        { body: { ...form, domain: form.domain.trim() || null, copyStockFrom: form.copyStockFrom || null } },
      );
      refresh();
      onDone({
        title: `${made.name} is on Bishnoi One`,
        rows: [
          ["Org ID", made.orgId],
          ["Login ID", made.loginId],
          ["One-time password", made.password],
          ...(made.stock ? ([["Stock copied", `${made.stock.medicines} medicines, ${made.stock.pieces.toLocaleString("en-PH")} pieces`]] as [string, string][]) : []),
        ],
        note: "Give them the login ID and the one-time password now: the password is shown only this once. They choose their own password when they first sign in, then add their people.",
      });
    });
  }
  return (
    <Dialog title="Add a company" sub="It gets its own database: its own people, stock, orders and money." onClose={onClose} busy={action.busy} wide>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="Company name" error={action.at("name")}>
          {(props) => <input {...props} className="field" placeholder="GetMeds Philippines Inc." value={form.name} onChange={set("name")} />}
        </Field>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Field label="Short code, for documents" error={action.at("code")}>
            {(props) => <input {...props} className="field uppercase" placeholder="GM" maxLength={8} value={form.code} onChange={set("code")} />}
          </Field>
          <Field label="Login ID (any email)" error={action.at("loginId")}>
            {(props) => <input {...props} className="field lowercase" placeholder="info@getmeds.ph or admin@gmail.com" autoComplete="off" value={form.loginId} onChange={set("loginId")} />}
          </Field>
        </div>
        <Field label="Own email domain (optional)" error={action.at("domain")}>
          {(props) => (
            <>
              <div className="relative">
                <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400">@</span>
                <input {...props} className="field pl-7 lowercase placeholder:normal-case" placeholder="getmeds.ph" autoComplete="off" value={form.domain} onChange={set("domain")} />
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Only if the company has its own email domain. Leave it empty if its people use Gmail, Yahoo and the like.
              </p>
            </>
          )}
        </Field>
        <Field label="Start with" error={action.at("copyStockFrom")}>
          {(props) => (
            <select {...props} className="field" value={form.copyStockFrom} onChange={set("copyStockFrom")}>
              <option value="">Nothing: an empty company</option>
              {companies
                .filter((one) => one.running)
                .map((one) => (
                  <option key={one.orgId} value={one.orgId}>
                    A copy of {one.name}'s medicines, prices and stock
                  </option>
                ))}
            </select>
          )}
        </Field>
        <div className="rounded-xl bg-slate-50 px-3 py-2 text-[13px] text-slate-600">
          This login ID opens all the company's apps with a one-time password, shown once; they change it at their first sign-in. Any email works, a Gmail too.
        </div>
        <Problem message={action.general(["name", "code", "loginId", "domain", "copyStockFrom"])} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={action.busy}>
            {action.busy ? "Making its database…" : "Add the company"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function EditCompany({ company, onClose }: { company: Company; onClose: () => void }) {
  const refresh = useRefresh();
  const action = useAction();
  const [form, setForm] = useState({ name: company.name, code: company.code, loginId: company.loginId ?? "", domain: company.loginDomain ?? "" });
  const set = (key: keyof typeof form) => (event: { target: { value: string } }) => setForm({ ...form, [key]: event.target.value });
  async function submit(event: FormEvent) {
    event.preventDefault();
    const ok = await action.run(async () => {
      await api(`/api/control/companies/${company.orgId}`, {
        method: "PATCH",
        body: { name: form.name, code: form.code, loginId: typed || undefined, domain: newDomain || null },
      });
    });
    if (ok) {
      refresh();
      onClose();
    }
  }
  const typed = form.loginId.trim().toLowerCase();
  const newDomain = form.domain.trim().toLowerCase().replace(/^@/, "");
  const domainChanged = newDomain !== (company.loginDomain ?? "");
  return (
    <Dialog title={`Change ${company.name}`} sub={`Org ID ${company.orgId} never changes.`} onClose={onClose} busy={action.busy}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="Company name" error={action.at("name")}>
          {(props) => <input {...props} className="field" value={form.name} onChange={set("name")} />}
        </Field>
        <Field label="Short code, for documents" error={action.at("code")}>
          {(props) => <input {...props} className="field uppercase" maxLength={8} value={form.code} onChange={set("code")} />}
        </Field>
        <Field label="Login ID (any email)" error={action.at("loginId")}>
          {(props) => <input {...props} className="field lowercase" autoComplete="off" value={form.loginId} onChange={set("loginId")} />}
        </Field>
        <Field label="Own email domain (optional)" error={action.at("domain")}>
          {(props) => (
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400">@</span>
              <input {...props} className="field pl-7 lowercase placeholder:normal-case" placeholder="None: its people use Gmail and the like" autoComplete="off" value={form.domain} onChange={set("domain")} />
            </div>
          )}
        </Field>
        {domainChanged && (
          <Notice
            icon={KeyRound}
            title={
              newDomain ? (
                <>Short logins at {company.name} will end in @{newDomain}{company.loginDomain ? ` instead of @${company.loginDomain}` : ""}.</>
              ) : (
                <>Short logins at {company.name} will end in its Org ID (@{company.orgId}) instead of @{company.loginDomain}.</>
              )
            }
          >
            People who sign in with their own email (Gmail and the like) aren't affected. Tell the others first.
          </Notice>
        )}
        <Problem message={action.general(["name", "code", "loginId", "domain"])} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={action.busy}>
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** The apps a company has (PLAN 51, 22 Dec 2026): it takes only the ones it pays for. Administration,
 *  CEO and Office staff are always on. Off: nobody of it signs in to the app or sees its tile; nothing
 *  of its data is touched, and on again all is as it was. */
function CompanyApps({ company, onClose }: { company: Company; onClose: () => void }) {
  const apps = useQuery({ queryKey: ["control", "apps"], queryFn: () => api<{ apps: { key: string; label: string }[] }>("/api/control/apps") });
  const refresh = useRefresh();
  const action = useAction();
  const [off, setOff] = useState<string[]>(company.appsOff ?? []);
  const was = company.appsOff ?? [];
  const changed = (apps.data?.apps ?? []).filter((one) => was.includes(one.key) !== off.includes(one.key));
  async function submit(event: FormEvent) {
    event.preventDefault();
    const ok = await action.run(async () => {
      for (const one of changed)
        await api(`/api/control/companies/${company.orgId}/apps`, { body: { key: one.key, on: !off.includes(one.key) } });
    });
    if (ok) {
      refresh();
      onClose();
    }
  }
  return (
    <Dialog title={`${company.name}'s apps`} sub="Only the apps it pays for. Administration, CEO and Office staff are always on." onClose={onClose} busy={action.busy}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-2">
          {(apps.data?.apps ?? []).map((one) => (
            <label key={one.key} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800">
              <input
                type="checkbox"
                checked={!off.includes(one.key)}
                onChange={(event) => setOff((now) => (event.target.checked ? now.filter((key) => key !== one.key) : [...now, one.key]))}
              />
              {one.label}
            </label>
          ))}
        </div>
        {changed.some((one) => off.includes(one.key)) && (
          <Notice icon={CircleAlert} title="Its people can't open an app switched off.">
            Nothing of its data is deleted: switched on again, everything is as it was.
          </Notice>
        )}
        <Problem message={action.general(["key"])} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={action.busy || changed.length === 0}>
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function PauseCompany({ company, onClose }: { company: Company; onClose: () => void }) {
  const refresh = useRefresh();
  const action = useAction();
  const [reason, setReason] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    const ok = await action.run(async () => {
      await api(`/api/control/companies/${company.orgId}/pause`, { body: { reason } });
    });
    if (ok) {
      refresh();
      onClose();
    }
  }
  return (
    <Dialog
      title={`Pause ${company.name}?`}
      sub="Nobody of it can sign in or work until it is resumed. Nothing of its data is deleted."
      onClose={onClose}
      busy={action.busy}
    >
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="Why (they see this only as 'paused')" error={action.at("reason")}>
          {(props) => <input {...props} className="field" placeholder="Not paid since October" value={reason} onChange={(event) => setReason(event.target.value)} />}
        </Field>
        <Problem message={action.general(["reason"])} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" className="bg-rose-600 hover:bg-rose-700" disabled={action.busy}>
            Pause it
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function NewAdminPassword({ company, onClose, onDone }: { company: Company; onClose: () => void; onDone: (shown: ShownProps) => void }) {
  const refresh = useRefresh();
  const action = useAction();
  return (
    <Dialog
      title={`A new one-time password for ${company.name}?`}
      sub={`${company.loginId} is signed out everywhere and chooses their own password at the next sign-in. Their phone code, if they use one, stays on.`}
      onClose={onClose}
      busy={action.busy}
    >
      <div className="flex flex-col gap-3">
        <Problem message={action.problem?.message} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={action.busy}
            onClick={() =>
              action.run(async () => {
                const given = await api<{ loginId: string; password: string }>(`/api/control/companies/${company.orgId}/admin-password`, { body: {} });
                refresh();
                onDone({
                  title: company.name,
                  rows: [
                    ["Login ID", given.loginId],
                    ["One-time password", given.password],
                  ],
                  note: "Shown only this once: give it to them now.",
                });
              })
            }
          >
            Give a new one-time password
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function Shown({ title, rows, note, onClose }: ShownProps & { onClose: () => void }) {
  return (
    <Dialog title={title} sub={note} onClose={onClose}>
      <div className="flex flex-col gap-2">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2">
            <div>
              <div className="text-xs text-slate-500">{label}</div>
              <div className="font-mono text-[15px] font-semibold break-all text-slate-900">{value}</div>
            </div>
            <Button small aria-label={`Copy ${label}`} onClick={() => void navigator.clipboard?.writeText(value)}>
              <Copy size={14} />
            </Button>
          </div>
        ))}
        <div className="flex justify-end pt-2">
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
