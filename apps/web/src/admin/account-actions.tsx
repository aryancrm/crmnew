// A user account's actions (view as user, work email, password, sign out, two-step), in one place
// for the Admin's Users list and the employee record's head (PLAN 52, 25 Dec 2026, the developer:
// the ••• menu's options "wala sa loob" of the record). Same items, same dialogs, both pages.

import type { AccountHistory, AdminAccount, AdminAccounts, HrPeople, HrPerson } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Ellipsis, Eye, KeyRound, LockOpen, LogOut, Mail, ShieldCheck, ShieldOff } from "lucide-react";
import { PersonAccessDialog } from "../access/control";
import { type FormEvent, useState } from "react";
import { ApiFailure, api } from "../api";
import { ResetTwoStep } from "../account/two-step";
import { useMe } from "../auth";
import { Badge } from "../components/ui/badge";
import { Button as UiButton } from "../components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "../components/ui/dropdown-menu";
import { lookAs } from "../shell";
import { Button, Dialog, Field } from "../ui";
import { PasswordInput } from "../components/password-input";

export const ACCOUNTS = ["admin", "accounts"] as const;

/** A change behind the Admin's own password (26 Dec 2026): unlock, a new password, signing out. */
type Gated = "unlock" | "password" | "signout";
const GATED: Record<Gated, { title: string; sub: (name: string) => string; button: string; danger?: boolean }> = {
  unlock: { title: "Unlock account", sub: (name) => `${name} can sign in again; their wrong tries start from zero.`, button: "Unlock" },
  password: { title: "Reset password", sub: (name) => `${name} gets a one-time password, shown once, and chooses their own at the next sign-in.`, button: "Reset password" },
  signout: { title: "Sign out of all devices", sub: (name) => `${name} is signed out on every phone and computer and signs in again.`, button: "Sign out everywhere", danger: true },
};

export const isLocked = (one: AdminAccount) => Boolean(one.lockedUntil && new Date(one.lockedUntil) > new Date());

/** The items and their dialogs; put `items(one)` in a menu and `dialogs` once on the page. */
export function useAccountActions() {
  const queries = useQueryClient();
  const [given, setGiven] = useState<{ title: string; login: string; password: string } | null>(null);
  // The email dialog: the account, and after a refused save the email typed and why (25 Dec).
  const [emailOf, setEmailOf] = useState<{ account: AdminAccount; email?: string; problem?: string } | null>(null);
  const [twoStepOf, setTwoStepOf] = useState<AdminAccount | null>(null);
  const [accessOf, setAccessOf] = useState<AdminAccount | null>(null);
  const [gate, setGate] = useState<{ kind: Gated; one: AdminAccount } | null>(null);
  // The Admin's password, asked only when the change is saved (26 Dec 2026, the developer: "upon
  // saving saka hihingi ng password ng admin"): a small window over the first one.
  const [asking, setAsking] = useState<{ run: (password: string) => Promise<void>; done: () => void; other?: (message: string) => void } | null>(null);
  const refresh = () => queries.invalidateQueries({ queryKey: ACCOUNTS });
  const runGated = async (kind: Gated, one: AdminAccount, password: string) => {
    if (kind === "password") {
      const made = await api<{ login: string | null; email: string | null; password: string }>(`/api/admin/accounts/${one.id}/password`, { body: { password } });
      setGiven({ title: `Temporary password for ${one.name}`, login: made.login ?? made.email ?? "", password: made.password });
    } else {
      await api(`/api/admin/accounts/${one.id}/${kind === "unlock" ? "unlock" : "sessions/end"}`, { body: { password } });
    }
    await refresh();
    void queries.invalidateQueries({ queryKey: ["admin", "account-history", one.id] });
  };
  // Saved on the assumption it goes through (26 Dec 2026, the developer: "assumption is better
  // ux"): the dialog closes and the new email shows at once on the Users list and the record; the
  // toast says it is done. If the server refuses (a wrong password too), everything goes back and
  // the dialog opens again with the email typed and the reason.
  const saveEmail = async (one: AdminAccount, email: string, password: string) => {
    await queries.cancelQueries({ queryKey: ACCOUNTS });
    await queries.cancelQueries({ queryKey: ["hr"] });
    const before = [
      ...queries.getQueriesData({ queryKey: ACCOUNTS }),
      ...queries.getQueriesData({ queryKey: ["hr", "people"] }),
      ...queries.getQueriesData({ queryKey: ["hr", "person"] }),
    ];
    queries.setQueriesData<AdminAccounts>({ queryKey: ACCOUNTS }, (now) =>
      now && { ...now, accounts: now.accounts.map((row) => (row.id === one.id ? { ...row, email } : row)) },
    );
    queries.setQueriesData<HrPeople>({ queryKey: ["hr", "people"] }, (now) =>
      now?.rows ? { ...now, rows: now.rows.map((row) => (row.personId === one.id ? { ...row, loginId: email } : row)) } : now,
    );
    queries.setQueriesData<HrPerson>({ queryKey: ["hr", "person"] }, (now) => (now?.personId === one.id ? { ...now, loginId: email } : now));
    try {
      await api(`/api/admin/accounts/${one.id}/email`, { body: { email, password } });
    } catch (error) {
      for (const [key, data] of before) queries.setQueryData(key, data);
      throw error;
    }
    void queries.invalidateQueries({ queryKey: ACCOUNTS });
    void queries.invalidateQueries({ queryKey: ["hr"] });
    void queries.invalidateQueries({ queryKey: ["admin", "account-history", one.id] });
  };

  /** Opens a window: the record's User account buttons call these too. */
  const open = {
    email: (one: AdminAccount) => setEmailOf({ account: one }),
    unlock: (one: AdminAccount) => setGate({ kind: "unlock", one }),
    password: (one: AdminAccount) => setGate({ kind: "password", one }),
    signout: (one: AdminAccount) => setGate({ kind: "signout", one }),
    twoStep: (one: AdminAccount) => setTwoStepOf(one),
    access: (one: AdminAccount) => setAccessOf(one),
  };

  const items = (one: AdminAccount | undefined) => (
    <>
      {one?.active && !one.open && one.role !== "admin" && (
        <DropdownMenuItem onSelect={() => void lookAs(one.id)}>
          <Eye /> View as user
        </DropdownMenuItem>
      )}
      {one?.active && (
        <>
          {!one.open && one.role !== "admin" && (
            <DropdownMenuItem onSelect={() => open.access(one)}>
              <ShieldCheck /> Roles and apps
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => open.email(one)}>
            <Mail /> Change work email
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => open.password(one)}>
            <KeyRound /> Reset password
          </DropdownMenuItem>
          {isLocked(one) && (
            <DropdownMenuItem onSelect={() => open.unlock(one)}>
              <LockOpen /> Unlock account
            </DropdownMenuItem>
          )}
          {one.sessions > 0 && (
            <DropdownMenuItem onSelect={() => open.signout(one)}>
              <LogOut /> Sign out of all devices
            </DropdownMenuItem>
          )}
          {one.twoStep && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => open.twoStep(one)}>
                <ShieldOff /> Reset two-step verification
              </DropdownMenuItem>
            </>
          )}
        </>
      )}
    </>
  );

  const dialogs = (
    <>
      {emailOf && (
        <ChangeLogin
          {...emailOf}
          onClose={() => setEmailOf(null)}
          onSave={(email) => {
            if (email.toLowerCase() === (emailOf.account.email ?? "").toLowerCase()) return setEmailOf(null);
            setAsking({
              run: (password) => saveEmail(emailOf.account, email, password),
              done: () => setEmailOf(null),
              other: (problem) => setEmailOf({ account: emailOf.account, email, problem }),
            });
          }}
        />
      )}
      {gate && (
        <ConfirmStep
          title={GATED[gate.kind].title}
          sub={GATED[gate.kind].sub(gate.one.name)}
          button={GATED[gate.kind].button}
          danger={GATED[gate.kind].danger}
          onClose={() => setGate(null)}
          onConfirm={() => setAsking({ run: (password) => runGated(gate.kind, gate.one, password), done: () => setGate(null) })}
        />
      )}
      {asking && (
        <PasswordStep
          onClose={() => setAsking(null)}
          run={asking.run}
          onDone={() => {
            asking.done();
            setAsking(null);
          }}
          onOther={(message) => {
            setAsking(null);
            asking.other?.(message);
          }}
        />
      )}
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
      {accessOf && <PersonAccessDialog person={{ id: accessOf.id, name: accessOf.name, email: accessOf.email }} onClose={() => setAccessOf(null)} />}
    </>
  );

  return { items, dialogs, open, setGiven, refresh };
}

/** The first small window: what happens, and the button that goes on. */
function ConfirmStep({
  title,
  sub,
  button,
  danger,
  onClose,
  onConfirm,
}: {
  title: string;
  sub: string;
  button: string;
  danger?: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog title={title} sub={sub} onClose={onClose} small>
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <UiButton type="button" variant="outline" onClick={onClose}>
          Cancel
        </UiButton>
        <UiButton type="button" variant={danger ? "destructive" : "default"} onClick={onConfirm}>
          {button}
        </UiButton>
      </div>
    </Dialog>
  );
}

/** The Admin's own password, asked over the window when its change is saved. A wrong password stays
 *  here to be typed again; any other refusal goes back to the window that asked. */
export function PasswordStep({
  onClose,
  run,
  onDone,
  onOther,
  sub = "Type the password you signed in with as the Admin, not theirs.",
  label = "Your Admin password",
  button = "Confirm",
}: {
  sub?: string;
  label?: string;
  button?: string;
  onClose: () => void;
  run: (password: string) => Promise<void>;
  onDone: () => void;
  onOther: (message: string) => void;
}) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setWrong(null);
    try {
      await run(password);
      onDone();
    } catch (error) {
      if (error instanceof ApiFailure && error.field === "password") setWrong(error.message);
      else onOther(error instanceof ApiFailure ? error.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog title="Confirm it's you" sub={sub} onClose={onClose} busy={busy} small>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label={label} error={wrong ?? undefined}>
          {(props) => (
            <PasswordInput fillInDev={setPassword} {...props} autoComplete="current-password" required autoFocus value={password} onChange={(event) => setPassword(event.target.value)} className="field" />
          )}
        </Field>
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <UiButton type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </UiButton>
          <UiButton type="submit" disabled={busy || !password}>
            {busy ? "Checking…" : button}
          </UiButton>
        </div>
      </form>
    </Dialog>
  );
}

/** The record's head: the same account menu as the Users list's •••, for the Administrator. */
export function RecordAccountMenu({ personId }: { personId: number }) {
  const { isAdmin, account: one } = useAdminAccount(personId);
  const actions = useAccountActions();
  if (!isAdmin || !one?.active) return null;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <UiButton variant="outline" size="icon" aria-label={`Account actions for ${one.name}`}>
            <Ellipsis />
          </UiButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          {actions.items(one)}
        </DropdownMenuContent>
      </DropdownMenu>
      {actions.dialogs}
    </>
  );
}

function ChangeLogin({
  account,
  email: typed,
  problem,
  onClose,
  onSave,
}: {
  account: AdminAccount;
  email?: string;
  problem?: string;
  onClose: () => void;
  onSave: (email: string) => void;
}) {
  const [email, setEmail] = useState(typed ?? account.email ?? "");
  function submit(event: FormEvent) {
    event.preventDefault();
    onSave(email.trim());
  }
  return (
    <Dialog title="Change work email" sub={`The email ${account.name} signs in with.`} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Work email" error={problem}>
          {(props) => <input {...props} type="email" required autoFocus value={email} onChange={(event) => setEmail(event.target.value)} className="field" />}
        </Field>
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <UiButton type="button" variant="outline" onClick={onClose}>
            Cancel
          </UiButton>
          <UiButton type="submit">Save</UiButton>
        </div>
      </form>
    </Dialog>
  );
}

/** A login and its temporary password, shown once, to hand over. */
export function Given({ title, login, password, onClose }: { title: string; login: string; password: string; onClose: () => void }) {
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

function useAdminAccount(personId: number) {
  const me = useMe().data;
  const isAdmin = me?.role === "admin" || me?.viewedBy?.role === "admin";
  const query = useQuery({ queryKey: [...ACCOUNTS], queryFn: () => api<AdminAccounts>("/api/admin/accounts"), enabled: isAdmin, retry: false });
  return { isAdmin, account: query.data?.accounts.find((one) => one.id === personId) };
}

const whenWords = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-PH", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : null;

/** The record's User account as the Administrator sees it (26 Dec 2026): sign-in, security and
 *  access, each change in a small window behind the Admin's own password. Null for anyone else. */
export function AdminAccountPanel({ personId }: { personId: number }) {
  const { isAdmin, account: one } = useAdminAccount(personId);
  const actions = useAccountActions();
  if (!isAdmin || !one) return null;
  const locked = isLocked(one);
  const row = (label: string, value: React.ReactNode, button?: React.ReactNode) => (
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        <div className="text-sm text-muted-foreground">{value}</div>
      </div>
      {button}
    </div>
  );
  const box = (title: string, about: string, children: React.ReactNode) => (
    <section className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <div className="border-b border-border px-5 py-3.5">
        <h3 className="font-semibold">{title}</h3>
        <p className="text-sm text-muted-foreground">{about}</p>
      </div>
      <div className="divide-y divide-border">{children}</div>
    </section>
  );
  const act = (label: string, onClick: () => void, danger = false) =>
    one.active ? (
      <UiButton variant="outline" size="sm" onClick={onClick} className={danger ? "text-destructive hover:text-destructive" : undefined}>
        {label}
      </UiButton>
    ) : null;
  return (
    <div className="flex flex-col gap-5">
      {box(
        "Sign-in",
        "How they sign in.",
        <>
          {row("Work email", one.email ?? "None yet", act("Change", () => actions.open.email(one)))}
          {row(
            "Password",
            one.mustChangePassword ? <span className="text-warn">A one-time password waits to be changed at their next sign-in.</span> : "Their own.",
            act("Reset password", () => actions.open.password(one)),
          )}
          {row("Last sign-in", whenWords(one.lastSignInAt) ?? "Never")}
        </>,
      )}
      {box(
        "Security",
        "Two-step sign-in, devices and locks.",
        <>
          {row(
            "Two-step verification",
            one.twoStep ? <Badge variant="good">On</Badge> : <Badge variant="warn">Off</Badge>,
            one.twoStep ? act("Reset", () => actions.open.twoStep(one), true) : undefined,
          )}
          {row(
            "Signed-in devices",
            one.sessions ? `${one.sessions} device${one.sessions === 1 ? "" : "s"}` : "None now",
            one.sessions ? act("Sign out of all devices", () => actions.open.signout(one), true) : undefined,
          )}
          {row(
            "Account lock",
            locked ? <span className="text-bad">Locked after wrong passwords, until {whenWords(one.lockedUntil)}.</span> : "Not locked.",
            locked ? act("Unlock", () => actions.open.unlock(one)) : undefined,
          )}
        </>,
      )}
      {one.role !== "admin" &&
        box(
          "Access",
          "What they can open and do.",
          row("Role", `${one.roleLabel}, from their designation`, act("Roles and apps", () => actions.open.access(one))),
        )}
      {actions.dialogs}
    </div>
  );
}

/** What was done to the account, for the record's History (the Administrator's view). */
export function AccountHistoryList({ personId }: { personId: number }) {
  const { isAdmin } = useAdminAccount(personId);
  const query = useQuery({
    queryKey: ["admin", "account-history", personId],
    queryFn: () => api<AccountHistory>(`/api/admin/accounts/${personId}/history`),
    enabled: isAdmin,
    retry: false,
  });
  if (!isAdmin || !query.data) return null;
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <div className="border-b border-border px-5 py-3.5">
        <h3 className="font-semibold">Account</h3>
        <p className="text-sm text-muted-foreground">Sign-in and security changes, and who made them.</p>
      </div>
      <ol className="divide-y divide-border text-sm">
        {query.data.events.map((one) => (
          <li key={one.id} className="flex flex-wrap justify-between gap-2 px-5 py-2.5">
            <span>
              {one.what}
              {one.by && <span className="text-muted-foreground"> · by {one.by}</span>}
            </span>
            <span className="text-xs text-muted-foreground tabular-nums">{whenWords(one.at)}</span>
          </li>
        ))}
        {!query.data.events.length && <li className="px-5 py-4 text-muted-foreground">Nothing yet.</li>}
      </ol>
    </section>
  );
}
