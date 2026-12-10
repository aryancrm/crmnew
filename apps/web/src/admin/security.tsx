// The company's security policy (PLAN 45, the One Admin Panel): passwords, wrong tries, how long a
// sign-in lasts, shared computers, and who must use two-step sign-in. Its first values are what the
// system always did; a change applies at the next sign-in or password, and is on the Activity log.

import { ROLE_LABEL, ROLES, type Role } from "@2mg/api/roles";
import type { SecurityPolicy } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useState } from "react";
import { api } from "../api";
import { Button, PageHead, PageState, Panel, Problem, useAction } from "../ui";

const KEY = ["admin", "security"] as const;

export function SecurityPage() {
  const query = useQuery({ queryKey: KEY, queryFn: () => api<SecurityPolicy>("/api/admin/security") });
  if (!query.data) return <PageState query={query} what="the security policy" />;
  return (
    <div className="mx-auto max-w-screen-lg">
      <PageHead
        title="Security policy"
        sub="How people sign in to your company. A change applies from their next sign-in or new password."
      />
      <PolicyForm start={query.data} />
    </div>
  );
}

function Number_({ label, hint, value, onChange, error, unit }: { label: string; hint: string; value: number; onChange: (n: number) => void; error?: string; unit: string }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[13px] font-medium text-slate-700">{label}</span>
      <span className="flex items-center gap-2">
        <input
          className="field h-9 w-24"
          inputMode="numeric"
          value={Number.isFinite(value) ? String(value) : ""}
          onChange={(event) => onChange(Number(event.target.value.replace(/\D/g, "")))}
          aria-invalid={Boolean(error)}
        />
        <span className="text-[13px] text-slate-600">{unit}</span>
      </span>
      <span className="text-xs text-slate-500">{hint}</span>
      {error && <span className="text-xs text-bad">{error}</span>}
    </label>
  );
}

function Roles({ value, onChange, label }: { value: Role[]; onChange: (next: Role[]) => void; label: string }) {
  return (
    <fieldset className="flex flex-wrap gap-x-4 gap-y-2" aria-label={label}>
      {ROLES.map((role) => (
        <label key={role} className="inline-flex items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            checked={value.includes(role)}
            onChange={(event) => onChange(event.target.checked ? [...value, role] : value.filter((one) => one !== role))}
          />
          {ROLE_LABEL[role]}
        </label>
      ))}
    </fieldset>
  );
}

function PolicyForm({ start }: { start: SecurityPolicy }) {
  const [policy, setPolicy] = useState(start);
  useEffect(() => setPolicy(start), [start]);
  const action = useAction();
  const queries = useQueryClient();
  const set = <K extends keyof SecurityPolicy>(key: K, value: SecurityPolicy[K]) => setPolicy((all) => ({ ...all, [key]: value }));
  const changed = JSON.stringify(policy) !== JSON.stringify(start);
  function submit(event: FormEvent) {
    event.preventDefault();
    void action.run(async () => {
      await api("/api/admin/security", { body: policy });
      await queries.invalidateQueries({ queryKey: KEY });
    });
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Panel title="Passwords">
        <div className="grid gap-4 p-4 sm:grid-cols-2">
          <Number_ label="Shortest password" unit="characters" hint="From 8 to 64." value={policy.minLength} onChange={(n) => set("minLength", n)} error={action.at("minLength")} />
          <label className="flex items-start gap-2 pt-6 text-[13px]">
            <input type="checkbox" checked={policy.needsMix} onChange={(event) => set("needsMix", event.target.checked)} />
            <span>
              <span className="font-medium text-slate-700">Letters and numbers together</span>
              <span className="block text-xs text-slate-500">A new password must have both.</span>
            </span>
          </label>
        </div>
      </Panel>
      <Panel title="Wrong passwords">
        <div className="grid gap-4 p-4 sm:grid-cols-2">
          <Number_ label="Wrong tries before a lock" unit="tries" hint="From 3 to 20. A known device has its own tries." value={policy.maxTries} onChange={(n) => set("maxTries", n)} error={action.at("maxTries")} />
          <Number_ label="Locked for" unit="minutes" hint="From 1 to 1,440 (a day)." value={policy.lockMinutes} onChange={(n) => set("lockMinutes", n)} error={action.at("lockMinutes")} />
        </div>
      </Panel>
      <Panel title="Staying signed in">
        <div className="flex flex-col gap-4 p-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Number_ label="A sign-in lasts" unit="days" hint="From 1 to 90; kept alive while it is used." value={policy.sessionDays} onChange={(n) => set("sessionDays", n)} error={action.at("sessionDays")} />
            <Number_ label="Shared computers sign out after" unit="minutes idle" hint="From 5 to 240." value={policy.idleMinutes} onChange={(n) => set("idleMinutes", n)} error={action.at("idleMinutes")} />
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-medium text-slate-700">Roles on shared computers</span>
            <span className="text-xs text-slate-500">Their sign-in ends with the working day and when they are idle, so the next person signs in as themselves.</span>
            <Roles label="Roles on shared computers" value={policy.dayEndRoles} onChange={(next) => set("dayEndRoles", next)} />
          </div>
        </div>
      </Panel>
      <Panel title="Two-step sign-in">
        <div className="flex flex-col gap-2 p-4">
          <span className="text-xs text-slate-500">
            The roles ticked must turn on two-step sign-in (a code from an app on their phone). At their next visit nothing else opens
            until it is on. Everyone else may turn it on themselves.
          </span>
          <Roles label="Roles that must use two-step" value={policy.twoStepRoles} onChange={(next) => set("twoStepRoles", next)} />
        </div>
      </Panel>
      <Problem message={action.general(["minLength", "maxTries", "lockMinutes", "sessionDays", "idleMinutes"])} />
      <div className="flex justify-end gap-2">
        {changed && (
          <Button onClick={() => setPolicy(start)} disabled={action.busy}>
            Undo changes
          </Button>
        )}
        <Button type="submit" variant="primary" disabled={!changed || action.busy}>
          Save the policy
        </Button>
      </div>
    </form>
  );
}
