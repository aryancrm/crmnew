// Signing out, asked first (1 Dec): one account on this browser, a plain "Sign out?"; several, a
// tick box for each (all ticked at first) and only the ticked ones are signed out. The account in
// use, when ticked and others stay, makes the next one open.

import type { AccountsOnBrowser } from "../shell";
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
          ? "Tick the accounts to sign out of this browser. The ones left ticked off stay signed in."
          : `${current?.name ?? "This account"} is signed out of this browser.`
      }
      onClose={onClose}
      busy={busy}
    >
      <div className="flex flex-col gap-4">
        {several && (
          <ul className="flex flex-col divide-y divide-line-soft rounded-xl border border-line-soft">
            {accounts.map((one) => (
              <li key={one.key}>
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-hover">
                  <input
                    type="checkbox"
                    checked={picked.includes(one.key)}
                    onChange={() => toggle(one.key)}
                    className="size-4 accent-rose-600"
                  />
                  <Avatar person={one} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {one.name}
                      {one.current && <span className="ml-1.5 text-xs font-normal text-ink-2">(in use)</span>}
                    </span>
                    <span className="block truncate text-xs text-ink-2">{one.email ?? one.title ?? one.roleLabel}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
        {problem && <p className="text-sm text-rose-700">{problem}</p>}
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button variant="plain" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => void confirm()} disabled={busy || picked.length === 0}>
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
