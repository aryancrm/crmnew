// The bar over the screens while someone looks as another account (docs/PLAN.md 33, 29 Nov). The
// CEO and the leads look only. The Admin may act through the account after typing its own
// password again: then everything it does is written under its own name, through the account, and
// 15 minutes without a press, a key or a scroll (the page loading or refreshing doesn't count), a
// day, going back or signing out end it.

import type { Me } from "@2mg/api/types";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { api, ApiFailure } from "../api";
import { ME } from "../auth";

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
  const [asking, setAsking] = useState(false);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [needsCode, setNeedsCode] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const refresh = () => void queries.invalidateQueries({ queryKey: ME });
  useActingAlive(me.acting ?? null, refresh);
  if (!viewer) return null;
  const acting = me.acting;
  const mayAct = viewer.role === "admin";

  const back = async () => {
    setBusy(true);
    await api("/api/auth/view/back", { method: "POST" }).catch(() => undefined);
    window.location.href = "/";
  };
  const act = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await api("/api/auth/act", { body: { password, ...(code.trim() ? { code: code.trim() } : {}) } });
      setPassword("");
      setCode("");
      setAsking(false);
      refresh();
    } catch (error) {
      if (error instanceof ApiFailure && error.field === "code") setNeedsCode(true);
      setProblem(error instanceof Error ? error.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const stop = async () => {
    setBusy(true);
    await api("/api/auth/act/stop", { method: "POST" }).catch(() => undefined);
    setBusy(false);
    refresh();
  };

  const button = "rounded-md px-2.5 py-0.5 text-xs font-semibold disabled:opacity-60";
  return (
    <div
      role="status"
      className={`sticky top-0 z-40 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 px-4 py-1.5 text-center text-[13px] font-medium print:hidden ${
        acting ? "bg-rose-600 text-white" : "bg-amber-400 text-amber-950"
      }`}
    >
      {acting ? (
        <span>
          <b>{viewer.name}</b> acting as <b>{me.name}</b> ({me.roleLabel}): every change is written under your
          name. Ends after {acting.idleMinutes} minutes idle, or at {timeOf(acting.endsBy)}.
        </span>
      ) : (
        <span>
          You are looking as <b>{me.name}</b> ({me.roleLabel}): you see what they see
          {mayAct ? "; to change something, act as them." : ", and nothing can be changed."}
        </span>
      )}
      {mayAct && !acting && !asking && (
        <button type="button" disabled={busy} onClick={() => setAsking(true)} className={`${button} bg-white text-amber-950 ring-1 ring-amber-950/30 hover:bg-amber-50`}>
          Act as {me.name}
        </button>
      )}
      {mayAct && !acting && asking && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void act();
          }}
        >
          <label className="sr-only" htmlFor="act-password">
            Your own password
          </label>
          <input
            id="act-password"
            type="password"
            autoComplete="current-password"
            autoFocus
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder={`${viewer.name}'s password`}
            className="h-7 w-48 rounded-md border border-amber-950/30 bg-white px-2 text-xs text-slate-900"
          />
          {needsCode && (
            <>
              <label className="sr-only" htmlFor="act-code">
                Code from your authenticator app
              </label>
              <input
                id="act-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                placeholder="6-digit code"
                className="h-7 w-28 rounded-md border border-amber-950/30 bg-white px-2 text-xs text-slate-900"
              />
            </>
          )}
          <button type="submit" disabled={busy || !password} className={`${button} bg-amber-950 text-amber-50 hover:bg-amber-900`}>
            {busy ? "Checking…" : "Act"}
          </button>
          <button type="button" disabled={busy} onClick={() => setAsking(false)} className={`${button} text-amber-950 underline`}>
            Cancel
          </button>
          {problem && <span className="basis-full text-xs font-semibold text-rose-800">{problem}</span>}
        </form>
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
        className={`${button} ${acting ? "bg-rose-950 text-white hover:bg-rose-900" : "bg-amber-950 text-amber-50 hover:bg-amber-900"}`}
      >
        {busy ? "Going back…" : `Back to ${viewer.name}`}
      </button>
    </div>
  );
}
