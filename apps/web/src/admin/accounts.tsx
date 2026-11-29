// Admin panel > Accounts (docs/PLAN.md 33, 29 Nov): the Admin makes each account as an empty shell (a
// login and its one-time password); HR gives it to a person with their record and seat. Here the
// Admin also changes a login, gives a new password, signs an account out everywhere, resets its
// two-step sign-in, and opens its screen (to look, or to act after typing its own password again).
// Every change is in the activity log (Audit > Sign-ins and acting).

import type { AdminAccount, AdminAccounts } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Eye, KeyRound, LogOut, Mail, Plus, ShieldCheck, ShieldOff } from "lucide-react";
import { type FormEvent, useState } from "react";
import { api } from "../api";
import { ResetTwoStep } from "../account/two-step";
import { lookAs } from "../shell";
import { Button, Dialog, Field, PageHead, PageState, Pill, Problem, Tabs, timeLabel, useAction } from "../ui";

const ACCOUNTS = ["admin", "accounts"] as const;
type View = "all" | "open" | "no_two_step" | "closed";

export function AdminAccountsPage() {
  const [q, setQ] = useState("");
  const query = useQuery({
    queryKey: [...ACCOUNTS, q],
    queryFn: () => api<AdminAccounts>(`/api/admin/accounts${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`),
  });
  const [view, setView] = useState<View>("all");
  const [making, setMaking] = useState(false);
  const [given, setGiven] = useState<{ title: string; login: string; password: string } | null>(null);
  const [emailOf, setEmailOf] = useState<AdminAccount | null>(null);
  const [twoStepOf, setTwoStepOf] = useState<AdminAccount | null>(null);
  const queries = useQueryClient();
  const action = useAction();
  const data = query.data;
  if (!data) return <PageState query={query} what="the accounts" />;
  const refresh = () => queries.invalidateQueries({ queryKey: ACCOUNTS });
  const shown = data.accounts.filter((one) =>
    view === "open" ? one.open : view === "no_two_step" ? one.active && !one.twoStep : view === "closed" ? !one.active : one.active,
  );

  const newPassword = (one: AdminAccount) =>
    action.run(async () => {
      const made = await api<{ login: string | null; email: string | null; password: string }>(`/api/org/people/${one.id}/password`, { body: {} });
      setGiven({ title: `${one.name}: a new one-time password`, login: made.login ?? made.email ?? "", password: made.password });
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
        title="Accounts"
        sub="Each login of the company. Make an account here; HR gives it to a person with their record and seat."
        actions={
          <Button variant="primary" onClick={() => setMaking(true)}>
            <Plus size={16} aria-hidden="true" /> New account
          </Button>
        }
      >
        <div className="flex flex-wrap items-center gap-3">
          <Tabs
            value={view}
            onChange={setView}
            tabs={[
              { key: "all", label: "Working", count: data.counts.all },
              { key: "open", label: "Not given yet", count: data.counts.open },
              { key: "no_two_step", label: "No two-step yet", count: data.counts.noTwoStep },
              { key: "closed", label: "Closed" },
            ]}
          />
          <input
            aria-label="Find an account"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder="Find by name or login…"
            className="field h-9 w-64"
          />
        </div>
      </PageHead>
      <Problem message={action.problem?.message} />
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-600">
            <tr>
              <th className="px-4 py-2.5">Account</th>
              <th className="px-4 py-2.5">Person and seat</th>
              <th className="px-4 py-2.5">Security</th>
              <th className="px-4 py-2.5">Last signed in</th>
              <th className="px-4 py-2.5 text-right">Do</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  {view === "open" ? "Every account is given to someone." : "No account here."}
                </td>
              </tr>
            )}
            {shown.map((one) => (
              <tr key={one.id} className="border-t border-slate-100 align-top">
                <td className="px-4 py-3">
                  <div className="font-semibold text-slate-900">{one.email ?? "No login email"}</div>
                  <div className="text-xs text-slate-500">Made {timeLabel(one.madeAt)}</div>
                </td>
                <td className="px-4 py-3">
                  {one.open ? (
                    <Pill tone="warn">Not given yet: HR gives it</Pill>
                  ) : (
                    <>
                      <div className="text-slate-900">{one.name}</div>
                      <div className="text-xs text-slate-500">
                        {[one.roleLabel, one.seat, one.employeeCode].filter(Boolean).join(" · ")}
                      </div>
                    </>
                  )}
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1.5">
                    {one.twoStep ? <Pill tone="good">Two-step on</Pill> : <Pill>No two-step</Pill>}
                    {one.mustChangePassword && <Pill tone="warn">One-time password</Pill>}
                    {one.lockedUntil && new Date(one.lockedUntil) > new Date() && <Pill tone="bad">Locked a while</Pill>}
                    {!one.active && <Pill>Closed</Pill>}
                  </div>
                </td>
                <td className="px-4 py-3 text-slate-600">
                  {one.lastSignInAt ? timeLabel(one.lastSignInAt) : "Never"}
                  {one.sessions > 0 && <div className="text-xs text-slate-500">{one.sessions} open {one.sessions === 1 ? "session" : "sessions"}</div>}
                </td>
                <td className="px-4 py-3">
                  {one.active && (
                    <div className="flex flex-wrap justify-end gap-1.5">
                      {!one.open && one.role !== "admin" && (
                        <Button small onClick={() => void lookAs(one.id)} title="See their screen; act after your own password">
                          <Eye size={14} aria-hidden="true" /> Open screen
                        </Button>
                      )}
                      <Button small onClick={() => setEmailOf(one)}>
                        <Mail size={14} aria-hidden="true" /> Login
                      </Button>
                      <Button small disabled={action.busy} onClick={() => void newPassword(one)}>
                        <KeyRound size={14} aria-hidden="true" /> New password
                      </Button>
                      {one.sessions > 0 && (
                        <Button small disabled={action.busy} onClick={() => void signOut(one)}>
                          <LogOut size={14} aria-hidden="true" /> Sign out
                        </Button>
                      )}
                      {one.twoStep && (
                        <Button small onClick={() => setTwoStepOf(one)}>
                          <ShieldOff size={14} aria-hidden="true" /> Reset two-step
                        </Button>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
        <ShieldCheck size={14} aria-hidden="true" /> Every change here is written in the Audit, with your name.
      </p>

      {making && (
        <NewAccount
          onClose={() => setMaking(false)}
          onMade={async (made) => {
            setMaking(false);
            setGiven({ title: "The new account", login: made.email, password: made.password });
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

function NewAccount({ onClose, onMade }: { onClose: () => void; onMade: (made: { id: number; email: string; password: string }) => void }) {
  const [email, setEmail] = useState("");
  const [label, setLabel] = useState("");
  const action = useAction();
  async function submit(event: FormEvent) {
    event.preventDefault();
    await action.run(async () => {
      onMade(await api<{ id: number; email: string; password: string }>("/api/admin/accounts", { body: { email, label: label || null } }));
    });
  }
  return (
    <Dialog title="New account" sub="A login and a one-time password. HR gives it to the person, with their record and seat." onClose={onClose} busy={action.busy}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Login email *" error={action.at("loginEmail")}>
          {(props) => (
            <input {...props} type="email" autoComplete="off" autoFocus value={email} onChange={(event) => setEmail(event.target.value)} className="field" placeholder="juan@getmeds.ph" />
          )}
        </Field>
        <Field label="A note for HR (optional)">
          {(props) => (
            <input {...props} value={label} onChange={(event) => setLabel(event.target.value)} className="field" placeholder="For the new Pasay MedRep" />
          )}
        </Field>
        <Problem message={action.general(["loginEmail"])} />
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={action.busy || !email.trim()}>
            {action.busy ? "Making…" : "Make the account"}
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
    <Dialog title={`${account.name}'s login`} sub="The email they sign in with." onClose={onClose} busy={action.busy}>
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

/** A login and its one-time password, shown once, to hand over. */
function Given({ title, login, password, onClose }: { title: string; login: string; password: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Dialog title={title} sub="Shown once. Hand it over yourself; they choose their own at the first sign-in." onClose={onClose}>
      <div className="flex flex-col gap-4">
        <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-sm">
          <dt className="text-slate-500">Login</dt>
          <dd className="font-semibold text-slate-900 select-all">{login}</dd>
          <dt className="text-slate-500">Password</dt>
          <dd className="font-mono font-semibold tracking-wide text-slate-900 select-all">{password}</dd>
        </dl>
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button
            onClick={async () => {
              await navigator.clipboard?.writeText(`Login: ${login}\nPassword: ${password}\nOpen: ${window.location.origin}`).catch(() => undefined);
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
