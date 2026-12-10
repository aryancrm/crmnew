// App access (PLAN 45, the One Admin Panel): each role keeps its own department; the Admin gives
// extra apps on top, to a role, a group or one person, and takes them back. A given app opens the
// door (signing in there, its tile and menu); what they may do inside still comes from their roles
// and permissions. Every change is on the Activity log.

import { ROLE_LABEL, ROLES, type Role } from "@2mg/api/roles";
import type { AccessGroups, AccessPeople, AppAccess } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, User, UserRound, Users, X } from "lucide-react";
import { type FormEvent, useState } from "react";
import { api } from "../api";
import { Button, Dialog, PageHead, PageState, Panel, Problem, useAction } from "../ui";

const KEY = ["admin", "apps"] as const;
type Kind = "role" | "group" | "person";
const KIND_ICON = { role: UserRound, group: Users, person: User } as const;
const KIND_WORD: Record<Kind, string> = { role: "Role", group: "Group", person: "Person" };

export function AppAccessPage() {
  const query = useQuery({ queryKey: KEY, queryFn: () => api<AppAccess>("/api/admin/apps") });
  const [giving, setGiving] = useState<string | null>(null);
  const [ending, setEnding] = useState<AppAccess["grants"][number] | null>(null);
  const data = query.data;
  if (!data) return <PageState query={query} what="app access" />;
  return (
    <div className="mx-auto flex max-w-screen-lg flex-col gap-4">
      <PageHead
        title="App access"
        sub="Everyone keeps their own department. Give an app on top to a role, a group or one person: they can sign in there and see its menu. What they can do inside still comes from their roles."
        actions={
          data.can.change ? (
            <Button variant="primary" onClick={() => setGiving(data.apps[0]?.key ?? null)}>
              <Plus size={16} aria-hidden="true" /> Give an app
            </Button>
          ) : null
        }
      />
      <div className="grid gap-4 lg:grid-cols-2">
        {data.apps.map((app) => {
          const given = data.grants.filter((one) => one.app === app.key);
          return (
            <Panel
              key={app.key}
              title={app.label}
              count={given.length}
              actions={
                data.can.change ? (
                  <Button small variant="quiet" onClick={() => setGiving(app.key)} aria-label={`Give ${app.label}`}>
                    <Plus size={14} aria-hidden="true" /> Give
                  </Button>
                ) : null
              }
            >
              <div className="px-4 py-3">
              <p className="text-[13px] text-slate-600">
                <span className="font-medium text-slate-700">Their own: </span>
                {app.roles.map((role) => ROLE_LABEL[role as Role] ?? role).join(", ")}
                {app.team && " (in the Government Bidding team)"}
              </p>
              {given.length ? (
                <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {given.map((grant) => {
                    const Icon = KIND_ICON[grant.to.kind];
                    return (
                      <li key={grant.id} className="flex items-center gap-3 px-3 py-2">
                        <Icon size={16} className="shrink-0 text-slate-400" aria-hidden="true" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-ink">{grant.to.label}</span>
                          <span className="block text-xs text-slate-500">
                            {KIND_WORD[grant.to.kind]} · given {new Date(grant.grantedAt).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" })}
                            {grant.grantedBy ? ` by ${grant.grantedBy}` : ""}
                          </span>
                        </span>
                        {data.can.change && (
                          <button
                            type="button"
                            onClick={() => setEnding(grant)}
                            className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            title="Take back"
                            aria-label={`Take ${app.label} back from ${grant.to.label}`}
                          >
                            <X size={15} aria-hidden="true" />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="mt-2 text-[13px] text-slate-500">Not given to anyone else.</p>
              )}
              </div>
            </Panel>
          );
        })}
      </div>
      {giving && <GiveDialog apps={data.apps} start={giving} onClose={() => setGiving(null)} />}
      {ending && <TakeBackDialog grant={ending} onClose={() => setEnding(null)} />}
    </div>
  );
}

function GiveDialog({ apps, start, onClose }: { apps: AppAccess["apps"]; start: string; onClose: () => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const [app, setApp] = useState(start);
  const [kind, setKind] = useState<Kind>("role");
  const [target, setTarget] = useState("");
  const groups = useQuery({ queryKey: ["access", "groups"], queryFn: () => api<AccessGroups>("/api/access/groups"), enabled: kind === "group" });
  const people = useQuery({ queryKey: ["access", "people", ""], queryFn: () => api<AccessPeople>("/api/access/people?q="), enabled: kind === "person" });
  const chosen = apps.find((one) => one.key === app);
  // A role whose own department this is can't be given it (Bidding aside: its team rule).
  const roles = ROLES.filter((role) => chosen?.team || !chosen?.roles.includes(role));
  const options: { value: string; label: string }[] =
    kind === "role"
      ? roles.map((role) => ({ value: role, label: ROLE_LABEL[role] }))
      : kind === "group"
        ? (groups.data?.groups ?? []).map((group) => ({ value: String(group.id), label: group.label }))
        : (people.data?.people ?? [])
            .filter((one) => one.active && (chosen?.team || !chosen?.roles.includes(one.seatRole)))
            .map((one) => ({ value: String(one.personId), label: `${one.name} · ${one.seatRoleLabel}` }));
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const body = { app, ...(kind === "role" ? { role: target } : kind === "group" ? { groupId: Number(target) } : { personId: Number(target) }) };
    if (await action.run(async () => (await api("/api/admin/apps", { body }), await queries.invalidateQueries({ queryKey: KEY })))) onClose();
  };
  return (
    <Dialog title="Give an app" sub="On top of their own department. What they can do inside still comes from their roles." onClose={onClose} busy={action.busy}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600">App</span>
          <select className="field h-10" value={app} onChange={(event) => (setApp(event.target.value), setTarget(""))}>
            {apps.map((one) => (
              <option key={one.key} value={one.key}>
                {one.label}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-xs font-semibold text-slate-600">Give it to</legend>
          <div className="grid grid-cols-3 gap-2">
            {(["role", "group", "person"] as const).map((one) => {
              const Icon = KIND_ICON[one];
              const on = kind === one;
              return (
                <button
                  key={one}
                  type="button"
                  aria-pressed={on}
                  onClick={() => (setKind(one), setTarget(""))}
                  className={`flex h-10 items-center justify-center gap-2 rounded-lg border text-sm font-medium ${on ? "border-brand bg-brand/10 text-brand" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
                >
                  <Icon size={16} aria-hidden="true" /> {one === "role" ? "A role" : one === "group" ? "A group" : "One person"}
                </button>
              );
            })}
          </div>
        </fieldset>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600">{KIND_WORD[kind]}</span>
          <select className="field h-10" value={target} onChange={(event) => setTarget(event.target.value)} required>
            <option value="">{(kind === "group" && groups.isLoading) || (kind === "person" && people.isLoading) ? "Loading…" : "Pick one"}</option>
            {options.map((one) => (
              <option key={one.value} value={one.value}>
                {one.label}
              </option>
            ))}
          </select>
          {kind === "group" && groups.data && !groups.data.groups.length && (
            <span className="text-xs text-slate-500">No groups yet: make one on Access → Groups.</span>
          )}
        </label>
        <Problem message={action.problem?.message} />
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={action.busy || !target}>
            Give {chosen?.label ?? "the app"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function TakeBackDialog({ grant, onClose }: { grant: AppAccess["grants"][number]; onClose: () => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const [why, setWhy] = useState("");
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (
      await action.run(async () => (
        await api(`/api/admin/apps/${grant.id}/end`, { body: { reason: why.trim() } }), await queries.invalidateQueries({ queryKey: KEY })
      ))
    )
      onClose();
  };
  return (
    <Dialog title={`Take ${grant.appLabel} back`} sub={`From ${grant.to.label}. Their own department stays.`} onClose={onClose} busy={action.busy}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600">Why</span>
          <input autoFocus className="field h-10" value={why} onChange={(event) => setWhy(event.target.value)} maxLength={300} placeholder="For the Activity log" />
        </label>
        <Problem message={action.problem?.message} />
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <button
            type="submit"
            disabled={action.busy || why.trim().length < 3}
            className="inline-flex h-10 items-center rounded-[10px] bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
          >
            Take back
          </button>
        </div>
      </form>
    </Dialog>
  );
}
