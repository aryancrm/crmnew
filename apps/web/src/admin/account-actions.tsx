// A user account's actions (view as user, work email, password, sign out, two-step), in one place
// for the Admin's Users list and the employee record's head (PLAN 52, 25 Dec 2026, the developer:
// the ••• menu's options "wala sa loob" of the record). Same items, same dialogs, both pages.

import type { AdminAccount, AdminAccounts, HrPeople, HrPerson } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Ellipsis, Eye, KeyRound, LogOut, Mail, ShieldCheck, ShieldOff } from "lucide-react";
import { PersonAccessDialog } from "../access/control";
import { type FormEvent, useState } from "react";
import { ApiFailure, api } from "../api";
import { ResetTwoStep } from "../account/two-step";
import { useMe } from "../auth";
import { Button as UiButton } from "../components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "../components/ui/dropdown-menu";
import { lookAs } from "../shell";
import { Button, Dialog, Field, Problem, useAction } from "../ui";

export const ACCOUNTS = ["admin", "accounts"] as const;

/** The items and their dialogs; put `items(one)` in a menu and `dialogs` once on the page. */
export function useAccountActions() {
  const queries = useQueryClient();
  const action = useAction();
  const [given, setGiven] = useState<{ title: string; login: string; password: string } | null>(null);
  // The email dialog: the account, and after a refused save the email typed and why (25 Dec).
  const [emailOf, setEmailOf] = useState<{ account: AdminAccount; email?: string; problem?: string } | null>(null);
  const [twoStepOf, setTwoStepOf] = useState<AdminAccount | null>(null);
  const [accessOf, setAccessOf] = useState<AdminAccount | null>(null);
  const refresh = () => queries.invalidateQueries({ queryKey: ACCOUNTS });
  const newPassword = (one: AdminAccount) =>
    action.run(async () => {
      const made = await api<{ login: string | null; email: string | null; password: string }>(`/api/org/people/${one.id}/password`, { body: {} });
      setGiven({ title: `Temporary password for ${one.name}`, login: made.login ?? made.email ?? "", password: made.password });
      await refresh();
    });
  // Saved on the assumption it goes through (26 Dec 2026, the developer: "assumption is better
  // ux"): the dialog closes and the new email shows at once on the Users list and the record; the
  // toast says it is done. If the server refuses, everything goes back and the dialog opens again
  // with the email typed and the reason.
  const saveEmail = async (one: AdminAccount, email: string) => {
    setEmailOf(null);
    if (email.trim().toLowerCase() === (one.email ?? "").toLowerCase()) return;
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
      await api(`/api/admin/accounts/${one.id}/email`, { body: { email } });
    } catch (error) {
      for (const [key, data] of before) queries.setQueryData(key, data);
      setEmailOf({ account: one, email, problem: error instanceof ApiFailure ? error.message : "That didn't work. Try again." });
      return;
    }
    void queries.invalidateQueries({ queryKey: ACCOUNTS });
    void queries.invalidateQueries({ queryKey: ["hr"] });
  };
  const signOut = (one: AdminAccount) =>
    action.run(async () => {
      await api(`/api/admin/accounts/${one.id}/sessions/end`, { body: {} });
      await refresh();
    });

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
            <DropdownMenuItem onSelect={() => setAccessOf(one)}>
              <ShieldCheck /> Roles and apps
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => setEmailOf({ account: one })}>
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
        </>
      )}
    </>
  );

  const dialogs = (
    <>
      {emailOf && <ChangeLogin {...emailOf} onClose={() => setEmailOf(null)} onSave={(email) => void saveEmail(emailOf.account, email)} />}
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

  return { items, dialogs, problem: action.problem?.message, setGiven, refresh };
}

/** The record's head: the same account menu as the Users list's •••, for the Administrator. */
export function RecordAccountMenu({ personId }: { personId: number }) {
  const me = useMe().data;
  const isAdmin = me?.role === "admin";
  const query = useQuery({
    queryKey: [...ACCOUNTS],
    queryFn: () => api<AdminAccounts>("/api/admin/accounts"),
    enabled: isAdmin,
    retry: false,
  });
  const actions = useAccountActions();
  const one = query.data?.accounts.find((account) => account.id === personId);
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
      {actions.problem && <Problem message={actions.problem} />}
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
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary">
            Save
          </Button>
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
