// Bishnoi One's control panel (/control, Aryan 26 Nov 2026): the companies on Bishnoi One, each with
// its own data. Only for the people who run Bishnoi One, on logins of their own (a short ID and their
// password; no phone code, Aryan 26 Nov); no company's people or data are here.

import "@fontsource-variable/inter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Building2,
  CircleAlert,
  Copy,
  Eye,
  EyeOff,
  History,
  KeyRound,
  LoaderCircle,
  Lock,
  LogOut,
  Pause,
  Pencil,
  Play,
  Plus,
  ShieldCheck,
} from "lucide-react";
import { type FormEvent, type ReactNode, useId, useState } from "react";
import { api } from "../api";
import { Button, Card, Dialog, Field, PageHead, Pill, Problem, useAction } from "../ui";
import { Notice } from "../notice";

type PanelMe = { loginId: string; name: string };
type Company = {
  orgId: string;
  name: string;
  code: string;
  loginDomain: string;
  home: boolean;
  pausedAt: string | null;
  pausedReason: string | null;
  createdAt: string;
  running: boolean;
  problem: string | null;
  people: number | null;
  /** Its login ID (its first System admin's): info@2mginc.com. */
  loginId: string | null;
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
  admin_password: "New one-time password",
  panel_login_made: "Control panel login made",
  signed_in: "Signed in to the control panel",
};

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-PH", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" });

export default function ControlApp() {
  const me = useQuery({ queryKey: ME_KEY, queryFn: () => api<{ me: PanelMe | null; setup: boolean }>("/api/control/me") });
  // Signed out: the sign-in (or the first setup) on its own full page, as the company sign-in is.
  if (me.data && !me.data.me)
    return <Gate>{me.data.setup ? <Setup /> : <SignIn />}</Gate>;
  return (
    <div className="min-h-dvh bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-screen-2xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-xl bg-brand text-white">
              <ShieldCheck size={18} />
            </span>
            <div className="leading-tight">
              <div className="font-semibold text-slate-900">Bishnoi One</div>
              <div className="text-xs text-slate-500">Control panel</div>
            </div>
          </div>
          {me.data?.me && <SignOut me={me.data.me} />}
        </div>
      </header>
      <main className="mx-auto max-w-screen-2xl px-4 py-6">
        {me.isPending ? (
          <div className="h-40 animate-pulse rounded-2xl bg-white" />
        ) : me.isError ? (
          <Problem message="The control panel can't be reached. Try again in a minute." />
        ) : (
          <Companies />
        )}
      </main>
    </div>
  );
}

function SignOut({ me }: { me: PanelMe }) {
  const client = useQueryClient();
  return (
    <div className="flex items-center gap-2 text-sm text-slate-600">
      <span className="hidden sm:inline">
        {me.name} <span className="text-slate-400">({me.loginId})</span>
      </span>
      <Button
        small
        onClick={async () => {
          await api("/api/control/logout", { body: {} }).catch(() => undefined);
          client.setQueryData(ME_KEY, { me: null, setup: false });
          client.removeQueries({ queryKey: COMPANIES_KEY });
        }}
      >
        <LogOut size={15} /> Sign out
      </Button>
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
          href="/login"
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
      <GateHead title="Sign in to the control panel" sub="Use your control panel login ID, not your company email." />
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
        Forgot your password? Ask another platform administrator for a one-time password.
      </p>
      <a href="/login" className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-[13px] font-semibold text-[#5b6472] hover:text-[#c2410c] lg:hidden">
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
        <GateField label="Login ID" hint="Short, not an email." error={action.at("loginId")}>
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

function Companies() {
  const companies = useQuery({ queryKey: COMPANIES_KEY, queryFn: () => api<{ companies: Company[] }>("/api/control/companies") });
  const events = useQuery({ queryKey: EVENTS_KEY, queryFn: () => api<{ events: Event[] }>("/api/control/events") });
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Company | null>(null);
  const [pausing, setPausing] = useState<Company | null>(null);
  const [resetting, setResetting] = useState<Company | null>(null);
  const [given, setGiven] = useState<{ title: string; rows: [string, string][]; note: string } | null>(null);
  const all = companies.data?.companies ?? [];

  return (
    <>
      <PageHead
        title="Companies"
        sub="Each company's people, stock, orders and money are in a database of its own."
        actions={
          <Button variant="primary" onClick={() => setAdding(true)}>
            <Plus size={16} /> Add a company
          </Button>
        }
      />
      {companies.isError && <Problem message="The companies didn't load. Try again." />}
      <div className="flex flex-col gap-3">
        {all.map((one) => (
          <Card key={one.orgId} className="p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-tint text-brand">
                  <Building2 size={18} />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">{one.name}</span>
                    <Pill>{one.code}</Pill>
                    {one.pausedAt ? <Pill tone="warn">Paused</Pill> : one.running ? <Pill tone="good">Working</Pill> : <Pill tone="bad">Can't be reached</Pill>}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-slate-600">
                    <span>
                      Org ID <span className="font-mono font-semibold text-slate-900">{one.orgId}</span>
                    </span>
                    {one.loginId && (
                      <span>
                        Login ID <span className="font-semibold text-slate-900">{one.loginId}</span>
                      </span>
                    )}
                    {one.people !== null && <span>{one.people} people</span>}
                    <span>Added {when(one.createdAt)}</span>
                  </div>
                  {one.pausedAt && (
                    <div className="mt-1 text-[13px] text-amber-700">
                      Paused {when(one.pausedAt)}
                      {one.pausedReason ? `: ${one.pausedReason}` : ""}
                    </div>
                  )}
                  {one.problem && <div className="mt-1 text-[13px] text-bad">{one.problem}</div>}
                </div>
              </div>
              <div className="flex flex-wrap gap-1">
                <Button small onClick={() => setEditing(one)}>
                  <Pencil size={14} /> Change
                </Button>
                {one.loginId && (
                  <Button small onClick={() => setResetting(one)}>
                    <KeyRound size={14} /> New one-time password
                  </Button>
                )}
                {/* Every company the same, 2MG too (Aryan, 26 Nov: "2MG is normal like the others"). */}
                {one.pausedAt ? (
                  <ResumeButton company={one} />
                ) : (
                  <Button small variant="danger" onClick={() => setPausing(one)}>
                    <Pause size={14} /> Pause
                  </Button>
                )}
              </div>
            </div>
          </Card>
        ))}
        {companies.isPending && <div className="h-24 animate-pulse rounded-2xl bg-white" />}
      </div>

      <h2 className="mt-8 mb-2 text-sm font-semibold text-slate-700">What was done here</h2>
      <Card className="divide-y divide-slate-100">
        {(events.data?.events ?? []).slice(0, 30).map((one) => (
          <div key={one.id} className="flex flex-wrap justify-between gap-2 px-4 py-2.5 text-[13px]">
            <span className="text-slate-800">
              {WHAT[one.what] ?? one.what}
              {one.company ? `: ${one.company}` : ""}
            </span>
            <span className="text-slate-500">
              {one.by ?? "The server"} · {when(one.at)}
            </span>
          </div>
        ))}
        {events.data && events.data.events.length === 0 && <div className="px-4 py-3 text-[13px] text-slate-500">Nothing yet.</div>}
      </Card>

      {adding && <AddCompany companies={all} onClose={() => setAdding(false)} onDone={(shown) => { setAdding(false); setGiven(shown); }} />}
      {editing && <EditCompany company={editing} onClose={() => setEditing(null)} />}
      {pausing && <PauseCompany company={pausing} onClose={() => setPausing(null)} />}
      {resetting && <NewAdminPassword company={resetting} onClose={() => setResetting(null)} onDone={(shown) => { setResetting(null); setGiven(shown); }} />}
      {given && <Shown {...given} onClose={() => setGiven(null)} />}
    </>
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
  const [form, setForm] = useState({ name: "", code: "", loginId: "", copyStockFrom: "" });
  const set = (key: keyof typeof form) => (event: { target: { value: string } }) => setForm({ ...form, [key]: event.target.value });
  async function submit(event: FormEvent) {
    event.preventDefault();
    await action.run(async () => {
      const made = await api<{ orgId: string; name: string; loginId: string; password: string; stock: { medicines: number; pieces: number } | null }>(
        "/api/control/companies",
        { body: { ...form, copyStockFrom: form.copyStockFrom || null } },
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
          <Field label="Login ID (an email on its own domain)" error={action.at("loginId")}>
            {(props) => <input {...props} className="field lowercase" placeholder="info@getmeds.ph" autoComplete="off" value={form.loginId} onChange={set("loginId")} />}
          </Field>
        </div>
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
          This login ID opens all the company's apps with a one-time password, shown once; they change it at their first sign-in.
        </div>
        <Problem message={action.general(["name", "code", "loginId", "copyStockFrom"])} />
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
  const [form, setForm] = useState({ name: company.name, code: company.code, loginId: company.loginId ?? "" });
  const set = (key: keyof typeof form) => (event: { target: { value: string } }) => setForm({ ...form, [key]: event.target.value });
  async function submit(event: FormEvent) {
    event.preventDefault();
    const ok = await action.run(async () => {
      await api(`/api/control/companies/${company.orgId}`, { method: "PATCH", body: { ...form, loginId: typed || undefined } });
    });
    if (ok) {
      refresh();
      onClose();
    }
  }
  const typed = form.loginId.trim().toLowerCase();
  const domainChanged = typed.includes("@") && typed.slice(typed.lastIndexOf("@") + 1) !== company.loginDomain;
  return (
    <Dialog title={`Change ${company.name}`} sub={`Org ID ${company.orgId} never changes.`} onClose={onClose} busy={action.busy}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="Company name" error={action.at("name")}>
          {(props) => <input {...props} className="field" value={form.name} onChange={set("name")} />}
        </Field>
        <Field label="Short code, for documents" error={action.at("code")}>
          {(props) => <input {...props} className="field uppercase" maxLength={8} value={form.code} onChange={set("code")} />}
        </Field>
        <Field label="Login ID" error={action.at("loginId")}>
          {(props) => <input {...props} className="field lowercase" autoComplete="off" value={form.loginId} onChange={set("loginId")} />}
        </Field>
        {domainChanged && (
          <Notice
            icon={KeyRound}
            title={
              <>
                Everyone at {company.name} will sign in with @{typed.slice(typed.lastIndexOf("@") + 1)} instead of @{company.loginDomain}.
              </>
            }
          >
            Tell them first.
          </Notice>
        )}
        <Problem message={action.general(["name", "code", "loginId"])} />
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

function ResumeButton({ company }: { company: Company }) {
  const refresh = useRefresh();
  const action = useAction();
  return (
    <Button
      small
      disabled={action.busy}
      onClick={() => action.run(async () => {
        await api(`/api/control/companies/${company.orgId}/resume`, { body: {} });
        refresh();
      })}
    >
      <Play size={14} /> Resume
    </Button>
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
