// The two-step sign-in reminder (docs/PLAN.md 33, 29 Nov: "2FA is not required, it has persistent
// notifs and buttons"). Until a person turns it on, a slim note sits over every page with a button
// to set it up; "Later" hides it for this browser's day, and it comes back the next day. Not on a
// desk's shared screen (nobody's own account) nor while looking as someone.

import type { Me } from "@2mg/api/types";
import { useQueryClient } from "@tanstack/react-query";
import { ShieldAlert } from "lucide-react";
import { useState } from "react";
import { ME } from "../auth";
import { SetUpTwoStep } from "./two-step";

const LATER_KEY = "bo:two-step-later";
const manilaDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());

function laterToday(id: number): boolean {
  try {
    return localStorage.getItem(LATER_KEY) === `${id}:${manilaDay()}`;
  } catch {
    return false;
  }
}

export function TwoStepReminder({ me }: { me: Me }) {
  const queries = useQueryClient();
  const [later, setLater] = useState(() => laterToday(me.id));
  const [setting, setSetting] = useState(false);
  if (me.twoStep !== false || me.viewedBy || me.deskScreen || me.mustChangePassword) return null;
  return (
    <>
      {!later && (
        <div role="note" className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-amber-200 bg-amber-50 px-4 py-2 text-[13px] text-amber-950 print:hidden">
          <ShieldAlert size={16} aria-hidden="true" className="shrink-0 text-amber-700" />
          <span className="min-w-0 flex-1">
            <b>Turn on two-step sign-in.</b> With a code from an app on your phone, a stolen password alone can't open your account.
          </span>
          <button
            type="button"
            onClick={() => setSetting(true)}
            className="rounded-md bg-amber-900 px-2.5 py-1 text-xs font-semibold text-amber-50 hover:bg-amber-800"
          >
            Turn it on
          </button>
          <button
            type="button"
            onClick={() => {
              try {
                localStorage.setItem(LATER_KEY, `${me.id}:${manilaDay()}`);
              } catch {
                // Storage blocked: hidden for this page only.
              }
              setLater(true);
            }}
            className="rounded-md px-2 py-1 text-xs font-semibold text-amber-900 underline hover:bg-amber-100"
          >
            Later
          </button>
        </div>
      )}
      {setting && (
        <SetUpTwoStep
          onClose={() => {
            setSetting(false);
            void queries.invalidateQueries({ queryKey: ME });
          }}
        />
      )}
    </>
  );
}
