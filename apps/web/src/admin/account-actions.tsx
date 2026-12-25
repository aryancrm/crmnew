// A user account's actions (view as user, work email, password, sign out, two-step), in one place
// for the Admin's Users list and the employee record's head (PLAN 52, 25 Dec 2026, the developer:
// the ••• menu's options "wala sa loob" of the record). Same items, same dialogs, both pages.

import type { AdminAccount, AdminAccounts } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Ellipsis, Eye, KeyRound, LogOut, Mail, ShieldOff } from "lucide-react";
import { type FormEvent, useState } from "react";
import { api } from "../api";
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
  const [emailOf, setEmailOf] = useState<AdminAccount | null>(null);
  const [twoStepOf, setTwoStepOf] = useState<AdminAccount | null>(null);
  const refresh = () => queries.invalidateQueries({ queryKey: ACCOUNTS });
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

  const items = (one: AdminAccount | undefined) => (
    <>
      {one?.active && !one.open && one.role !== "admin" && (
        <DropdownMenuItem onSelect={() => void lookAs(one.id)}>
          <Eye /> View as user
        </DropdownMenuItem>
      )}
      {one?.active && (
        <>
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
        </>
      )}
    </>
  );

  const dialogs = (
    <>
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
