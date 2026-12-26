// The two-step sign-in reminder (docs/PLAN.md 34, 29 Nov: "2FA is not required, it has persistent
// notifs and buttons"). Until a person turns it on, a slim note sits over every page with a button
// to set it up; "Later" hides it for this browser's day, and it comes back the next day. Not on a
// desk's shared screen (nobody's own account) nor while looking as someone.

import type { Me } from "@2mg/api/types";
import { useQueryClient } from "@tanstack/react-query";
import { Mail, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ME } from "../auth";
import { NoticeMark } from "../notice";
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
  if (me.twoStep !== false || me.viewedBy || me.mustChangePassword) return null;
  return (
    <>
      {!later && (
        // Light blue with the app's drawing (three dots and a shield), as every note (Aryan, 2 Dec).
        // On a phone the words take the whole line and the two buttons go to their own line under
        // them, lined up with the words (Aryan, 2 Dec: they were squeezed into a narrow column).
        <div role="note" className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-blue-100 bg-[#e8f1fd] px-4 py-2 text-[12px] text-slate-700 sm:py-1.5 print:hidden">
          <NoticeMark icon={ShieldCheck} small />
          <span className="min-w-0 flex-1 leading-snug max-sm:basis-[calc(100%-2.75rem)]">
            <span className="font-medium text-slate-900">Turn on two-step sign-in.</span> With a code from an app on your phone, a stolen password alone can't open your account.
          </span>
          <div className="flex items-center gap-2 max-sm:pl-11">
          <button
            type="button"
            onClick={() => setSetting(true)}
            className="rounded-md bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-700"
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
            className="rounded-md px-2 py-1 text-xs font-semibold text-blue-700 underline hover:bg-blue-100"
          >
            Later
          </button>
          </div>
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

/** Asks for another email while the sign-in email has no mailbox yet (9 Dec): not hidden for good,
 *  "Later" hides it for this browser's day, as the two-step note. */
export function EmailReminder({ me }: { me: Me }) {
  const key = "bo:email-later";
  const [later, setLater] = useState(() => {
    try {
      return localStorage.getItem(key) === `${me.id}:${manilaDay()}`;
    } catch {
      return false;
    }
  });
  if (!me.needsEmail || me.viewedBy || me.mustChangePassword || later) return null;
  return (
    <div role="note" className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-blue-100 bg-[#e8f1fd] px-4 py-2 text-[12px] text-slate-700 sm:py-1.5 print:hidden">
      <NoticeMark icon={Mail} small />
      <span className="min-w-0 flex-1 leading-snug max-sm:basis-[calc(100%-2.75rem)]">
        <span className="font-medium text-slate-900">Add another email address.</span> The email you sign in with has no inbox of its own yet. Add your personal or other work email address on your profile.
      </span>
      <div className="flex items-center gap-2 max-sm:pl-11">
        <Link to="/profile" className="rounded-md bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-700">
          Add an email
        </Link>
        <button
          type="button"
          onClick={() => {
            try {
              localStorage.setItem(key, `${me.id}:${manilaDay()}`);
            } catch {
              // Storage blocked: hidden for this page only.
            }
            setLater(true);
          }}
          className="rounded-md px-2 py-1 text-xs font-semibold text-blue-700 underline hover:bg-blue-100"
        >
          Later
        </button>
      </div>
    </div>
  );
}

/** The reminders' strip over the page, its height kept in --reminders: a page as tall as the screen
 *  (Books' forms, Messages, the Inbox) leaves room for it. Without it their last row, Save, was
 *  pushed half under the screen while a reminder showed (25 Dec 2026, the whole check). */
export function Reminders({ children }: { children: ReactNode }) {
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = strip.current;
    if (!element) return;
    const root = document.documentElement.style;
    const watch = new ResizeObserver(() => root.setProperty("--reminders", `${element.offsetHeight}px`));
    watch.observe(element);
    return () => {
      watch.disconnect();
      root.removeProperty("--reminders");
    };
  }, []);
  return (
    <div ref={strip} className="shrink-0">
      {children}
    </div>
  );
}
