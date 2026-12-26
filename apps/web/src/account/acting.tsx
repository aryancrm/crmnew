// The bar over the screens while someone looks as another account (docs/PLAN.md 34, 29 Nov). The
// CEO and the leads look only. Reading is free; when the Admin saves, adds or removes something, a
// dialog asks for its own password (1 Dec: no password box on the bar), and the change goes on by
// itself once it is right: then everything it does is written under its own name, through the account, and
// 15 minutes without a press, a key or a scroll (the page loading or refreshing doesn't count), a
// day, going back or signing out end it.

import type { Me } from "@2mg/api/types";
import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { api, ApiFailure, onViewingRefusal } from "../api";
import { ME } from "../auth";
import { Button, Dialog, Field, Problem } from "../ui";
import { APP_HOME } from "../menus";
import { PasswordInput } from "../components/password-input";

const ALIVE_EVERY_MS = 60_000;

/** Keeps the acting alive while the Admin works, and ends it on the screen when it runs out. */
function useActingAlive(acting: Me["acting"], onEnded: () => void) {
  const ended = useRef(onEnded);
  ended.current = onEnded;
  useEffect(() => {
    if (!acting) return;
    let touched = Date.now();
    let sent = Date.now();
    let gone = false;
    const idleMs = acting.idleMinutes * 60 * 1000;
    const endsBy = new Date(acting.endsBy).getTime();
    const finish = async () => {
      if (gone) return;
      gone = true;
      await api("/api/auth/act/alive", { method: "POST" }).catch(() => undefined);
      ended.current();
    };
    const touch = () => {
      if (gone) return;
      const now = Date.now();
      if (now - touched >= idleMs || now >= endsBy) return void finish();
      touched = now;
      if (now - sent < ALIVE_EVERY_MS) return;
      sent = now;
      void api<{ acting: Me["acting"] }>("/api/auth/act/alive", { method: "POST" })
        .then((answer) => {
          if (!answer.acting) void finish();
        })
        .catch(() => undefined);
    };
    const check = () => {
      const now = Date.now();
      if (now - touched >= idleMs || now >= endsBy) void finish();
    };
    const events = ["pointerdown", "keydown", "wheel", "touchstart", "scroll"] as const;
    for (const event of events) window.addEventListener(event, touch, { capture: true, passive: true });
    const timer = setInterval(check, 15_000);
    return () => {
      clearInterval(timer);
      for (const event of events) window.removeEventListener(event, touch, { capture: true });
    };
  }, [acting]);
}

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" });

export function LookingBar({ me }: { me: Me }) {
  const queries = useQueryClient();
  const viewer = me.viewedBy;
  const [busy, setBusy] = useState(false);
  // The change waiting on the Admin's password: answered true once acting, false if cancelled.
  const [asked, setAsked] = useState<((acting: boolean) => void) | null>(null);
  const waiting = useRef<Promise<boolean> | null>(null);
  const refresh = () => void queries.invalidateQueries({ queryKey: ME });
  useActingAlive(me.acting ?? null, refresh);
  const mayAct = viewer?.role === "admin";
  // Its height (one line, or two on a phone) is where the sticky top bar and the sidebar start, so
  // they never slide under it (4 Dec 2026).
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = strip.current;
    if (!element) return;
    const root = document.documentElement.style;
    const watch = new ResizeObserver(() => root.setProperty("--looking-bar", `${element.offsetHeight}px`));
    watch.observe(element);
    return () => {
      watch.disconnect();
      root.removeProperty("--looking-bar");
    };
  }, []);
  useEffect(() => {
    if (!mayAct) return;
    // Two changes at once ask once.
    return onViewingRefusal(() => {
      waiting.current ??= new Promise<boolean>((resolve) => setAsked(() => resolve)).finally(() => {
        waiting.current = null;
      });
      return waiting.current;
    });
  }, [mayAct]);
  if (!viewer) return null;
  const acting = me.acting;

  const back = async () => {
    setBusy(true);
    await api("/api/auth/view/back", { method: "POST" }).catch(() => undefined);
    window.location.href = APP_HOME;
  };
  const stop = async () => {
    setBusy(true);
    await api("/api/auth/act/stop", { method: "POST" }).catch(() => undefined);
    setBusy(false);
    refresh();
  };
  const answer = (yes: boolean) => {
    asked?.(yes);
    setAsked(null);
    if (yes) refresh();
  };

  const button = "rounded-md px-2.5 py-0.5 text-xs font-semibold disabled:opacity-60";
  return (
    <>
      <div
        ref={strip}
        role="status"
        className={`sticky top-0 z-40 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 px-4 py-1.5 text-center text-[13px] font-medium print:hidden ${
          acting ? "bg-rose-600 text-white" : "bg-amber-400 text-[#461901]"
        }`}
      >
        {acting ? (
          <span>
            <b>{viewer.name}</b> acting as <b>{me.name}</b> ({me.roleLabel}): every change is recorded under your
            name. Ends after {acting.idleMinutes} minutes idle, or at {timeOf(acting.endsBy)}.
          </span>
        ) : (
          <span>
            Viewing as <b>{me.name}</b> ({me.roleLabel})
            {mayAct ? ": read only. Saving a change asks for your password first." : ": read only, nothing can be changed."}
          </span>
        )}
        {acting && (
          <button type="button" disabled={busy} onClick={() => void stop()} className={`${button} bg-white text-rose-700 hover:bg-rose-50`}>
            Stop acting
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => void back()}
          className={`${button} ${acting ? "bg-rose-950 text-white hover:bg-rose-900" : "bg-[#461901] text-[#fffbeb] hover:bg-[#7b3306]"}`}
        >
          {busy ? "Going back…" : `Back to ${viewer.name}`}
        </button>
      </div>
      {asked && <ActDialog me={me} viewerName={viewer.name} onDone={answer} />}
    </>
  );
}

/** "Confirm it's you": the Admin's own password (and its two-step code, if on) to act as the account. */
function ActDialog({ me, viewerName, onDone }: { me: Me; viewerName: string; onDone: (acting: boolean) => void }) {
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [needsCode, setNeedsCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      await api("/api/auth/act", { body: { password, ...(code.trim() ? { code: code.trim() } : {}) } });
      onDone(true);
    } catch (error) {
      if (error instanceof ApiFailure && error.field === "code") setNeedsCode(true);
      setProblem(error instanceof Error ? error.message : "That didn't work. Try again.");
      setBusy(false);
    }
  }
  return (
    <Dialog
      title="Confirm it's you"
      sub={
        <>
          You are about to make a change as <b>{me.name}</b> ({me.roleLabel}). Enter your own password ({viewerName}) to continue.
          Everything you change is recorded under your name, through {me.name}'s account. It ends after 15 minutes idle, after a
          day, or when you go back.
        </>
      }
      onClose={() => onDone(false)}
      busy={busy}
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Your password">
          {(props) => (
            <PasswordInput fillInDev={setPassword}
              {...props}
             
              autoComplete="current-password"
              autoFocus
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="field"
            />
          )}
        </Field>
        {needsCode && (
          <Field label="Code from your authenticator app">
            {(props) => (
              <input
                {...props}
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                className="field w-40"
                placeholder="6-digit code"
              />
            )}
          </Field>
        )}
        <Problem message={problem} />
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={() => onDone(false)} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={busy || !password}>
            {busy ? "Checking…" : "Confirm and continue"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
