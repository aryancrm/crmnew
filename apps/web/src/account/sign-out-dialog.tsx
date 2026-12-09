// Signing out, asked first (1 Dec): one account on this browser, a plain "Sign out?"; several, a
// tick box for each (all ticked at first) and only the ticked ones are signed out. The account in
// use, when ticked and others stay, makes the next one open.

import type { AccountsOnBrowser } from "../shell";
import { Check } from "lucide-react";
import { useState } from "react";
import { Avatar } from "./avatar";
import { Button, Dialog } from "../ui";

type Account = AccountsOnBrowser["accounts"][number];

export function SignOutDialog({
  accounts,
  onClose,
  signOutAll,
  remove,
}: {
  /** Every account on this browser, the one in use among them. */
  accounts: Account[];
  onClose: () => void;
  /** Signs every account on this browser out. */
  signOutAll: () => Promise<void>;
  /** Signs one account out of this browser (the one in use: the next one opens). */
  remove: (key: string) => Promise<void>;
}) {
  const [picked, setPicked] = useState<string[]>(() => accounts.map((one) => one.key));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const several = accounts.length > 1;
  const current = accounts.find((one) => one.current);

  async function confirm() {
    setBusy(true);
    setProblem(null);
    try {
      if (!several || picked.length === accounts.length) {
        await signOutAll();
        return;
      }
      // The others first; the one in use last, so the page opens on one still signed in.
      const others = picked.filter((key) => key !== current?.key);
      for (const key of others) await remove(key);
      if (current && picked.includes(current.key)) await remove(current.key);
      onClose();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Couldn't sign out. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const toggle = (key: string) =>
    setPicked((now) => (now.includes(key) ? now.filter((one) => one !== key) : [...now, key]));

  return (
    <Dialog
      title={several ? "Sign out of which accounts?" : "Sign out?"}
      sub={
        several
          ? "Pick the accounts to sign out of this browser. The others stay signed in."
          : `${current?.name ?? "This account"} is signed out of this browser.`
      }
      onClose={onClose}
      busy={busy}
      small
      narrow={!several}
    >
      <div className="flex flex-col gap-3">
        {several && (
          <ul className="flex flex-col gap-2">
            {accounts.map((one) => {
              const on = picked.includes(one.key);
              return (
                <li key={one.key}>
                  {/* The system's own tick box (5 Dec): blue when picked, the row tinted with it. */}
                  <label
                    className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand ${
                      on ? "border-brand/40 bg-brand-tint/60" : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <input type="checkbox" checked={on} onChange={() => toggle(one.key)} className="peer sr-only" />
                    <span
                      aria-hidden="true"
                      className={`grid size-5 shrink-0 place-items-center rounded-md border transition-colors ${
                        on ? "border-brand bg-brand text-white" : "border-slate-300 bg-white text-transparent"
                      }`}
                    >
                      <Check size={14} strokeWidth={3} />
                    </span>
                    <Avatar person={one} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-slate-900">
                        {one.name}
                        {one.current && (
                          <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 align-middle text-[11px] font-semibold text-slate-600">
                            In use
                          </span>
                        )}
                      </span>
                      <span className="block truncate text-xs text-slate-500">{one.email ?? one.title ?? one.roleLabel}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        {problem && <p className="text-sm text-rose-700">{problem}</p>}
        <div className="flex justify-end gap-1 border-t border-slate-100 pt-3">
          <Button variant="plain" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          {/* Plain, as Cancel, no red (Aryan, 2 Dec); a little bolder, being the answer. */}
          <Button variant="plain" className="font-semibold text-slate-900" onClick={() => void confirm()} disabled={busy || picked.length === 0}>
            {busy
              ? "Signing out…"
              : !several
                ? "Sign out"
                : picked.length === accounts.length
                  ? "Sign out of all"
                  : `Sign out of ${picked.length}`}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
