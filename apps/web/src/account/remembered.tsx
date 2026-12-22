// The accounts this browser has used (5 Dec 2026, "like Google"): an account signed out, or whose
// session ran out, stays on the account menu and on the sign-in, marked "Signed out" or "Session
// expired", with Sign in and Remove. Kept on this browser only (its name, email, login ID, title and company:
// never a password or a session); Remove forgets it here.

import { useEffect, useState } from "react";
import { Avatar } from "./avatar";

export type Remembered = {
  key: string;
  id: number;
  name: string;
  email: string | null;
  /** The login ID they sign in with (hos1…), filled in when Sign in is pressed. */
  login?: string | null;
  title: string | null;
  company: string | null;
  /** Signed out on purpose; otherwise its session ran out. */
  out?: boolean;
};

const STORE = "crm:accounts-here";
const MAX = 10;
const CHANGED = "crm:accounts-here-changed";

function load(): Remembered[] {
  try {
    const list = JSON.parse(localStorage.getItem(STORE) ?? "[]") as unknown;
    return Array.isArray(list) ? (list as Remembered[]).filter((one) => one && typeof one.key === "string" && typeof one.name === "string") : [];
  } catch {
    return [];
  }
}
function save(list: Remembered[]) {
  try {
    localStorage.setItem(STORE, JSON.stringify(list.slice(0, MAX)));
    window.dispatchEvent(new Event(CHANGED));
  } catch {
    // A private window keeps none.
  }
}

/** The accounts signed in here now: remembered, as signed in (newest first). */
export function noteSignedIn(accounts: Omit<Remembered, "out">[]) {
  const keys = new Set(accounts.map((one) => one.key));
  const fresh = accounts.map(({ key, id, name, email, login, title, company }) => ({ key, id, name, email, login, title, company }));
  save([...fresh, ...load().filter((one) => !keys.has(one.key))]);
}
/** Signed out on purpose: kept, as "Signed out". */
export function markSignedOut(keys: string[]) {
  save(load().map((one) => (keys.includes(one.key) ? { ...one, out: true } : one)));
}
export function forget(key: string) {
  save(load().filter((one) => one.key !== key));
}

/** The accounts remembered here that aren't signed in (live: the keys signed in now). */
export function useRemembered(live: string[] | null): Remembered[] {
  const [list, setList] = useState(load);
  useEffect(() => {
    const again = () => setList(load());
    window.addEventListener(CHANGED, again);
    window.addEventListener("storage", again);
    return () => {
      window.removeEventListener(CHANGED, again);
      window.removeEventListener("storage", again);
    };
  }, []);
  return live ? list.filter((one) => !live.includes(one.key)) : list;
}

/** One remembered account: its state, and Sign in and Remove under it (as Google's). */
export function RememberedRow({
  one,
  companyTag,
  onSignIn,
  onRemove,
}: {
  one: Remembered;
  companyTag?: React.ReactNode;
  onSignIn: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="px-4 py-2.5">
      <div className="flex items-center gap-3">
        <span className="opacity-60">
          <Avatar person={{ id: one.id, name: one.name, photo: null }} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-slate-700">
            {one.name}
            {companyTag}
          </span>
          <span className="block truncate text-xs text-ink-2">{one.email ?? one.title}</span>
        </span>
        <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
          {one.out ? "Signed out" : "Session expired"}
        </span>
      </div>
      <div className="mt-2 flex gap-2 pl-12">
        <button
          type="button"
          onClick={onSignIn}
          className="h-8 rounded-full bg-brand-tint px-4 text-[13px] font-semibold text-brand-dark hover:bg-[#d6effa]"
        >
          Sign in
        </button>
        <button
          type="button"
          onClick={onRemove}
          className="h-8 rounded-full border border-slate-300 px-4 text-[13px] font-semibold text-brand-dark hover:bg-slate-50"
        >
          Remove
        </button>
      </div>
    </div>
  );
}
