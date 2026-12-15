import { useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ApiFailure, api } from "../api";
import { ME, useMe } from "../auth";
import { startOf } from "../menus";

export function ChangePassword() {
  const me = useMe().data;
  const queries = useQueryClient();
  const navigate = useNavigate();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const first = me?.mustChangePassword;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ message: string; field?: string } | null>(null);
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    if (next !== again) {
      setBusy(false);
      setProblem({ message: "The two passwords don't match.", field: "again" });
      return;
    }
    try {
      await api("/api/auth/password", { body: { current, next } });
      // The first password of their own: straight on to where a sign-in opens (their portal; the
      // Admin, their app). Leave first, then refresh: refreshing first swapped the screen under this
      // form and the move was lost, so they were left on "Change password" as if asked again (14 Dec).
      if (first && me) {
        queries.setQueryData(ME, { ...me, mustChangePassword: false });
        navigate(startOf(me), { replace: true });
        void queries.invalidateQueries({ queryKey: ME });
        return;
      }
      await queries.invalidateQueries({ queryKey: ME });
      setAgain("");
      setDone(true);
      setCurrent("");
      setNext("");
    } catch (error) {
      setProblem(
        error instanceof ApiFailure
          ? { message: error.message, field: error.field }
          : { message: "Couldn't change it. Try again." },
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="mx-auto flex w-full max-w-sm flex-col gap-4 rounded-xl border border-line bg-white p-6 shadow-card"
    >
      <h1 className="text-xl font-bold text-ink">{first ? "Choose your password" : "Change password"}</h1>
      {me?.mustChangePassword && (
        <div className="rounded-lg bg-warn-tint px-3 py-2.5 text-warn">
          Choose a password only you know. You need it before you start.
        </div>
      )}
      <Field
        id="current"
        label={first ? "One-time password you were given" : "Current password"}
        value={current}
        onChange={setCurrent}
        autoComplete="current-password"
        error={problem?.field === "current" ? problem.message : undefined}
      />
      <Field
        id="next"
        label="New password (8 characters or more)"
        value={next}
        onChange={setNext}
        autoComplete="new-password"
        error={problem?.field === "next" ? problem.message : undefined}
      />
      <Field
        id="again"
        label="New password again"
        value={again}
        onChange={setAgain}
        autoComplete="new-password"
        error={problem?.field === "again" ? problem.message : undefined}
      />
      {problem && !problem.field && (
        <div role="alert" className="rounded-lg bg-bad-tint px-3 py-2.5 text-bad">
          {problem.message}
        </div>
      )}
      {done && (
        <div role="status" className="rounded-lg bg-good-tint px-3 py-2.5 text-good">
          Password changed. Your other devices were signed out.
        </div>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={busy}
          className="h-11 flex-1 rounded-lg bg-brand font-semibold text-white disabled:opacity-60"
        >
          {busy ? "Saving…" : "Change password"}
        </button>
        {first ? (
          <button
            type="button"
            onClick={async () => {
              await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
              queries.setQueryData(ME, null);
              navigate("/signin", { replace: true });
            }}
            className="h-11 rounded-lg border border-field px-4"
          >
            Sign out
          </button>
        ) : (
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="h-11 rounded-lg border border-field px-4"
          >
            Back
          </button>
        )}
      </div>
    </form>
  );
}

function Field(props: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  error?: string;
}) {
  // Each box has its own eye, as the sign-in page has (12 Dec 2026): to check what was typed.
  const [shown, setShown] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={props.id} className="text-xs font-medium text-ink-2">
        {props.label}
      </label>
      <div className="relative">
        <input
          id={props.id}
          type={shown ? "text" : "password"}
          required
          autoComplete={props.autoComplete}
          value={props.value}
          onChange={(event) => props.onChange(event.target.value)}
          aria-invalid={Boolean(props.error)}
          aria-describedby={props.error ? `${props.id}-error` : undefined}
          className="h-11 w-full rounded-lg border border-field bg-white px-3 pr-12"
        />
        <button
          type="button"
          onClick={() => setShown(!shown)}
          aria-label={shown ? "Hide password" : "Show password"}
          aria-pressed={shown}
          title={shown ? "Hide password" : "Show password"}
          className="absolute inset-y-0 right-1.5 grid w-10 place-items-center rounded-full text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-brand"
        >
          {shown ? <EyeOff className="size-[18px]" aria-hidden="true" /> : <Eye className="size-[18px]" aria-hidden="true" />}
        </button>
      </div>
      {props.error && (
        <div id={`${props.id}-error`} className="text-[13px] text-bad">
          {props.error}
        </div>
      )}
    </div>
  );
}
