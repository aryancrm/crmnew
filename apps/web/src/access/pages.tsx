// Access administration screens (5 Dec 2026, phase B): Roles (a searchable directory; start a role
// from a preset), a role, Permission sets (the grid lives in a set's editor) and Access assignments
// (roles given on top of a person's seat role, and "why may they…?"). The API keeps the guardrails.

import type { AccessExplain, AccessPeople, AccessRoleRow, AccessRoles, AccessSetDetail, AccessSetRow } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, HelpCircle, Layers, Lock, Plus, Search, ShieldCheck, Trash2, UserPlus, X } from "lucide-react";
import { type FormEvent, type ReactNode, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import { Button, Dialog, PageHead, PageState, Panel, Problem, Tabs, useAction, Label } from "../ui";
import { RemoveDialog } from "./remove-dialog";
import { type GridPermission, SetGrid } from "./set-grid";

const FIELD = "h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand";
const OUTLINED = "border border-slate-200 bg-white";

/** Built-in roles that never go: the Admin's (sign-in security) and the CEO's (the top). */
const KEPT_ROLES = ["admin", "ceo"];

function Badge({ children, tone = "plain" }: { children: ReactNode; tone?: "plain" | "brand" | "violet" }) {
  const look = tone === "brand" ? "bg-brand-tint text-brand-dark" : tone === "violet" ? "bg-violet-50 text-violet-700" : "bg-slate-100 text-slate-600";
  return <span className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${look}`}>{children}</span>;
}

function FindBox({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  return (
    <label className="relative w-full max-w-xs">
      <Search size={15} aria-hidden="true" className="absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={label}
        aria-label={label}
        className="h-9 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-sm outline-none focus:border-brand"
      />
    </label>
  );
}

export const useRoles = () => useQuery({ queryKey: ["access", "roles"], queryFn: () => api<AccessRoles>("/api/access/roles") });

// ------------------------------------------------------------------ Roles

export function RolesPage() {
  const query = useRoles();
  const [find, setFind] = useState("");
  const [view, setView] = useState<"all" | "system" | "custom">("all");
  const [making, setMaking] = useState(false);
  const [removing, setRemoving] = useState<{ code: string; label: string } | null>(null);
  const data = query.data;
  if (!data) return <PageState query={query} what="the roles" />;
  const words = find.trim().toLowerCase();
  const list = data.roles.filter(
    (one) =>
      (view === "all" || (view === "system") === one.system) &&
      (!words || `${one.label} ${one.code} ${one.description ?? ""} ${one.sets.map((set) => set.label).join(" ")}`.toLowerCase().includes(words)),
  );
  return (
    <div className="flex flex-col gap-4">
      <PageHead
        title="Roles"
        sub="What each kind of job may do. A role holds permission sets; people get a role from their seat, or one given on top."
        actions={
          data.can.change ? (
            <Button variant="primary" onClick={() => setMaking(true)}>
              <Plus size={16} aria-hidden="true" /> New role
            </Button>
          ) : null
        }
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FindBox value={find} onChange={setFind} label="Find a role, set or code" />
        <Tabs
          value={view}
          onChange={setView}
          tabs={[
            { key: "all", label: "All", count: data.roles.length },
            { key: "system", label: "System", count: data.roles.filter((one) => one.system).length },
            { key: "custom", label: "Custom", count: data.roles.filter((one) => !one.system).length },
          ]}
        />
      </div>
      <div className="relative overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full min-w-[820px] text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-left text-xs font-semibold text-slate-500">
              <th className="px-4 py-3">Role</th>
              <th className="px-3 py-3">Type</th>
              <th className="px-3 py-3">Permission sets</th>
              <th className="px-3 py-3 text-right">People</th>
              <th className="px-3 py-3 text-right">Permissions</th>
              <th className="w-20" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {list.map((one) => (
              <tr key={one.code} className="group hover:bg-slate-50/60">
                <td className="px-4 py-3">
                  <Link to={`/admin/roles/${one.code}`} className="font-semibold text-slate-900 hover:text-brand-dark">
                    {one.label}
                  </Link>
                  {one.description && <div className="max-w-md truncate text-xs text-slate-500">{one.description}</div>}
                </td>
                <td className="px-3 py-3">
                  <Badge tone={one.system ? "plain" : "violet"}>{one.system ? "System" : "Custom"}</Badge>
                  {one.adminOnly && (
                    <span className="ml-1">
                      <Badge>Admin gives</Badge>
                    </span>
                  )}
                </td>
                <td className="px-3 py-3">
                  <div className="flex flex-wrap gap-1">
                    {one.sets.map((set) => (
                      <Badge key={set.id} tone={set.preset ? "brand" : "plain"}>
                        {set.own ? "Own permissions" : set.label}
                      </Badge>
                    ))}
                  </div>
                </td>
                <td className="px-3 py-3 text-right text-xs text-slate-600 tabular-nums">
                  {one.people.seat} by seat{one.people.given ? ` · ${one.people.given} given` : ""}
                </td>
                <td className="px-3 py-3 text-right tabular-nums">{one.permissions}</td>
                <td className="pr-3">
                  <div className="flex items-center justify-end gap-0.5">
                    {data.can.change &&
                      (KEPT_ROLES.includes(one.code) ? (
                        <span title="Always kept: sign-in security and the top of the company" className="grid size-8 place-items-center text-slate-300">
                          <Lock size={14} aria-label={`${one.label} is always kept`} />
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setRemoving({ code: one.code, label: one.label })}
                          title="Retire (to the recycle bin)"
                          aria-label={`Retire ${one.label}`}
                          className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      ))}
                    <Link to={`/admin/roles/${one.code}`} aria-label={`Open ${one.label}`} className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100">
                      <ChevronRight size={16} aria-hidden="true" />
                    </Link>
                  </div>
                </td>
              </tr>
            ))}
            {!list.length && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                  No role matches.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {making && <NewRoleDialog data={data} onClose={() => setMaking(false)} />}
      {removing && (
        <RemoveDialog
          target={{ kind: "role", ...removing }}
          roles={data.roles.map((one) => ({ code: one.code, label: one.label }))}
          onClose={() => setRemoving(null)}
          onDone={() => setRemoving(null)}
        />
      )}
    </div>
  );
}

export function NewRoleDialog({ data, onClose, from }: { data: AccessRoles; onClose: () => void; from?: string }) {
  const queries = useQueryClient();
  const navigate = useNavigate();
  const action = useAction();
  const presets = data.sets.filter((one) => one.preset);
  const [values, setValues] = useState({ label: "", description: "", from: from ?? (presets[0] ? `preset:${presets[0].id}` : "empty") });
  async function submit(event: FormEvent) {
    event.preventDefault();
    const [kind, value] = values.from.split(":");
    let made: { code: string } | null = null;
    await action.run(async () => {
      made = await api<{ code: string }>("/api/access/roles", {
        body: {
          label: values.label,
          description: values.description || null,
          presetSetId: kind === "preset" ? Number(value) : null,
          copyRole: kind === "role" ? value : null,
        },
      });
    });
    if (made) {
      await queries.invalidateQueries({ queryKey: ["access"] });
      onClose();
      navigate(`/admin/roles/${(made as { code: string }).code}`);
    }
  }
  return (
    <Dialog title="New role" sub="Start from a preset if you're new to the system; you can change it after." onClose={onClose} busy={action.busy} wide>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Label text="Name *" error={action.at("label")}>
            <input value={values.label} onChange={(event) => setValues({ ...values, label: event.target.value })} className={FIELD} placeholder="Collections clerk" />
          </Label>
          <Label text="What it's for">
            <input value={values.description} onChange={(event) => setValues({ ...values, description: event.target.value })} className={FIELD} placeholder="Confirms payments for NCR" />
          </Label>
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-xs font-semibold text-slate-600">Start from</legend>
          <div className="grid max-h-[46vh] gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
            {[
              ...presets.map((one) => ({ key: `preset:${one.id}`, title: one.label, hint: one.description ?? "", tag: "Preset" })),
              ...data.roles.map((one) => ({ key: `role:${one.code}`, title: `Copy of ${one.label}`, hint: `${one.permissions} permissions`, tag: "Copy" })),
              { key: "empty", title: "Empty", hint: "No permissions yet: add sets after.", tag: "" },
            ].map((one) => (
              <label
                key={one.key}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 text-sm ${values.from === one.key ? "border-brand/50 bg-brand-tint/60" : "border-slate-200 hover:bg-slate-50"}`}
              >
                <input type="radio" name="start-from" checked={values.from === one.key} onChange={() => setValues({ ...values, from: one.key })} className="mt-0.5" />
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-900">
                    {one.title} {one.tag && <Badge tone={one.tag === "Preset" ? "brand" : "plain"}>{one.tag}</Badge>}
                  </span>
                  <span className="block text-xs text-slate-500">{one.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <Problem message={action.general(["label"])} />
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={action.busy}>
            {action.busy ? "Making…" : "Make the role"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

// ------------------------------------------------------------------ a role

export function RolePage() {
  const { code } = useParams();
  const queries = useQueryClient();
  const navigate = useNavigate();
  const query = useRoles();
  const action = useAction();
  const [adding, setAdding] = useState("");
  const [retiring, setRetiring] = useState(false);
  const data = query.data;
  if (!data) return <PageState query={query} what="the role" />;
  const role = data.roles.find((one) => one.code === code);
  if (!role) return <PageState query={{ ...query, isError: true, error: new Error("No such role.") } as never} what="the role" />;
  const own = role.sets.find((one) => one.own);
  const others = data.sets.filter((one) => !role.sets.some((set) => set.id === one.id) && !one.ownRole);
  const refresh = () => queries.invalidateQueries({ queryKey: ["access"] });
  const link = (setId: number, on: boolean) => action.run(async () => (await api(`/api/access/roles/${role.code}/sets`, { body: { setId, on } }), refresh()));
  return (
    <div className="flex flex-col gap-4">
      <PageHead
        title={role.label}
        sub={role.description ?? (role.system ? "One of the system's roles: people get it from their seat." : "A custom role: people get it when it's given to them.")}
        actions={
          data.can.change && !KEPT_ROLES.includes(role.code) ? (
            <Button className={OUTLINED} onClick={() => setRetiring(true)}>
              <Trash2 size={15} aria-hidden="true" /> Retire the role
            </Button>
          ) : null
        }
      />
      <Problem message={action.problem?.message} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Permission sets" count={role.sets.length} className="lg:col-span-2">
          <ul className="divide-y divide-slate-100">
            {role.sets.map((set) => (
              <li key={set.id} className="flex items-center gap-3 px-4 py-3">
                <Layers size={16} aria-hidden="true" className="text-slate-400" />
                <Link to={`/admin/permission-sets/${set.id}`} className="flex-1 font-medium text-slate-900 hover:text-brand-dark">
                  {set.own ? "Own permissions" : set.label}
                </Link>
                {set.preset && <Badge tone="brand">Preset</Badge>}
                {data.can.change && !set.own && (
                  <button type="button" onClick={() => void link(set.id, false)} aria-label={`Take ${set.label} off ${role.label}`} className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-rose-600">
                    <X size={15} aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {data.can.change && others.length > 0 && (
            <div className="flex gap-2 border-t border-slate-100 px-4 py-3">
              <select value={adding} onChange={(event) => setAdding(event.target.value)} className={FIELD} aria-label="Add a permission set">
                <option value="">Add a permission set…</option>
                {others.map((set) => (
                  <option key={set.id} value={set.id}>
                    {set.label}
                    {set.preset ? " (preset)" : ""}
                  </option>
                ))}
              </select>
              <Button variant="primary" disabled={!adding || action.busy} onClick={() => void link(Number(adding), true).then(() => setAdding(""))}>
                Add
              </Button>
            </div>
          )}
        </Panel>
        <Panel title="About">
          <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-2 px-4 py-3 text-sm">
            <dt className="text-slate-500">Code</dt>
            <dd>
              <code>{role.code}</code>
            </dd>
            <dt className="text-slate-500">Type</dt>
            <dd>{role.system ? "System" : "Custom"}</dd>
            <dt className="text-slate-500">Permissions</dt>
            <dd>{role.permissions}</dd>
            <dt className="text-slate-500">People</dt>
            <dd>
              {role.people.seat} by seat, {role.people.given} given ·{" "}
              <Link to="/admin/assignments" className="text-brand-dark hover:underline">
                Assignments
              </Link>
            </dd>
          </dl>
          {own && (
            <div className="border-t border-slate-100 px-4 py-3">
              <Link to={`/admin/permission-sets/${own.id}`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-dark hover:underline">
                <ShieldCheck size={15} aria-hidden="true" /> Edit its own permissions
              </Link>
            </div>
          )}
        </Panel>
      </div>
      {retiring && (
        <RemoveDialog
          target={{ kind: "role", code: role.code, label: role.label }}
          roles={data.roles.map((one) => ({ code: one.code, label: one.label }))}
          onClose={() => setRetiring(false)}
          onDone={() => navigate("/admin/roles")}
        />
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Permission sets

export function SetsPage() {
  const query = useRoles();
  const queries = useQueryClient();
  const navigate = useNavigate();
  const action = useAction();
  const [find, setFind] = useState("");
  const [view, setView] = useState<"all" | "own" | "preset" | "custom">("all");
  const [making, setMaking] = useState<null | { copyFrom: AccessSetRow | null }>(null);
  const [deleting, setDeleting] = useState<AccessSetRow | null>(null);
  const [label, setLabel] = useState("");
  const data = query.data;
  if (!data) return <PageState query={query} what="the permission sets" />;
  const kind = (one: AccessSetRow) => (one.preset ? "preset" : one.ownRole ? "own" : "custom");
  const words = find.trim().toLowerCase();
  const list = data.sets.filter((one) => (view === "all" || kind(one) === view) && (!words || `${one.label} ${one.code} ${one.description ?? ""}`.toLowerCase().includes(words)));
  return (
    <div className="flex flex-col gap-4">
      <PageHead
        title="Permission sets"
        sub="Reusable bundles of permissions. Roles hold sets; one set can serve many roles. Presets are ready-made and read-only: copy one to change it."
        actions={
          data.can.change ? (
            <Button variant="primary" onClick={() => setMaking({ copyFrom: null })}>
              <Plus size={16} aria-hidden="true" /> New set
            </Button>
          ) : null
        }
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FindBox value={find} onChange={setFind} label="Find a set" />
        <Tabs
          value={view}
          onChange={setView}
          tabs={[
            { key: "all", label: "All", count: data.sets.length },
            { key: "own", label: "Roles' own", count: data.sets.filter((one) => kind(one) === "own").length },
            { key: "preset", label: "Presets", count: data.sets.filter((one) => one.preset).length },
            { key: "custom", label: "Custom", count: data.sets.filter((one) => kind(one) === "custom").length },
          ]}
        />
      </div>
      <div className="relative overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-left text-xs font-semibold text-slate-500">
              <th className="px-4 py-3">Set</th>
              <th className="px-3 py-3">Kind</th>
              <th className="px-3 py-3">Used by</th>
              <th className="px-3 py-3 text-right">Permissions</th>
              <th className="w-28" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {list.map((one) => (
              <tr key={one.id} className="group hover:bg-slate-50/60">
                <td className="px-4 py-3">
                  <Link to={`/admin/permission-sets/${one.id}`} className="font-semibold text-slate-900 hover:text-brand-dark">
                    {one.label}
                  </Link>
                  {one.description && <div className="max-w-md truncate text-xs text-slate-500">{one.description}</div>}
                </td>
                <td className="px-3 py-3">
                  <Badge tone={one.preset ? "brand" : one.ownRole ? "plain" : "violet"}>{one.preset ? "Preset" : one.ownRole ? "Role's own" : "Custom"}</Badge>
                </td>
                <td className="px-3 py-3 text-xs text-slate-600">{one.roles.map((role) => role.label).join(", ") || "—"}</td>
                <td className="px-3 py-3 text-right tabular-nums">{one.permissions}</td>
                <td className="pr-3 text-right">
                  {data.can.change && (
                    <div className="flex items-center justify-end gap-0.5">
                      {kind(one) === "custom" && (
                        <button
                          type="button"
                          onClick={() => setDeleting(one)}
                          title="Remove (to the recycle bin)"
                          aria-label={`Remove ${one.label}`}
                          className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      )}
                      <Button small className={OUTLINED} onClick={() => setMaking({ copyFrom: one })}>
                        Copy
                      </Button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {making && (
        <Dialog title={making.copyFrom ? `Copy ${making.copyFrom.label}` : "New permission set"} onClose={() => setMaking(null)} busy={action.busy}>
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              let made: { id: number } | null = null;
              await action.run(async () => {
                made = await api<{ id: number }>("/api/access/sets", { body: { label, copyFrom: making.copyFrom?.id ?? null } });
              });
              if (made) {
                await queries.invalidateQueries({ queryKey: ["access"] });
                setMaking(null);
                navigate(`/admin/permission-sets/${(made as { id: number }).id}`);
              }
            }}
            className="flex flex-col gap-4"
          >
            <Label text="Name *" error={action.at("label")}>
              <input value={label} onChange={(event) => setLabel(event.target.value)} className={FIELD} placeholder={making.copyFrom ? `${making.copyFrom.label} (copy)` : "Night shift stock"} />
            </Label>
            <Problem message={action.general(["label"])} />
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <Button onClick={() => setMaking(null)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={action.busy}>
                {making.copyFrom ? "Copy" : "Make the set"}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
      {deleting && (
        <RemoveDialog target={{ kind: "set", id: deleting.id, label: deleting.label }} onClose={() => setDeleting(null)} onDone={() => setDeleting(null)} />
      )}
    </div>
  );
}

export function SetPage() {
  const { id } = useParams();
  return <SetEditor id={id ?? ""} />;
}

/** A permission set's grid with its save bar; on a role's page (inline) without the page head. */
export function SetEditor({ id, inline = false }: { id: string; inline?: boolean }) {
  const queries = useQueryClient();
  const action = useAction();
  const query = useQuery({ queryKey: ["access", "set", id], queryFn: () => api<AccessSetDetail>(`/api/access/sets/${id}`) });
  const roles = useRoles();
  const [draft, setDraft] = useState<Set<string> | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const navigate = useNavigate();
  const data = query.data;
  const saved = useMemo(() => new Set(data?.items ?? []), [data]);
  const held = draft ?? saved;
  const changes = useMemo(() => {
    if (!data || !draft) return { gains: [] as GridPermission[], loses: [] as GridPermission[] };
    return {
      gains: data.permissions.filter((one) => draft.has(one.code) && !saved.has(one.code)),
      loses: data.permissions.filter((one) => !draft.has(one.code) && saved.has(one.code)),
    };
  }, [data, draft, saved]);
  if (!data) return <PageState query={query} what="the permission set" />;
  const changed = changes.gains.length + changes.loses.length;
  const canChange = Boolean(roles.data?.can.change) && data.editable;
  async function save() {
    const done = await action.run(async () => {
      const next = await api<AccessSetDetail>(`/api/access/sets/${id}`, { body: { grant: [...held] } });
      queries.setQueryData(["access", "set", id], next);
      await queries.invalidateQueries({ queryKey: ["access", "roles"] });
    });
    if (done) {
      setDraft(null);
      setReviewing(false);
    }
  }
  return (
    <div className="flex flex-col gap-4">
      {!inline && <PageHead
        title={data.set.label}
        sub={
          data.set.preset
            ? "A preset: ready-made and read-only. Copy it on Permission sets to change it."
            : `Used by ${data.set.roles.map((one) => one.label).join(", ") || "no role yet"}. ${data.set.description ?? ""}`
        }
        actions={
          roles.data?.can.change && !data.set.preset && !data.set.ownRole ? (
            <Button className={OUTLINED} onClick={() => setDeleting(true)}>
              <Trash2 size={15} aria-hidden="true" /> Remove the set
            </Button>
          ) : null
        }
      />}
      {deleting && (
        <RemoveDialog
          target={{ kind: "set", id: data.set.id, label: data.set.label }}
          onClose={() => setDeleting(false)}
          onDone={() => navigate("/admin/permission-sets")}
        />
      )}
      <SetGrid modules={data.modules} permissions={data.permissions} held={held} locked={data.locked} editable={canChange} onChange={setDraft} what={data.set.label} />
      {!canChange && !data.set.preset && <p className="text-xs text-slate-500">Only the Admin changes permission sets.</p>}
      {changed > 0 && (
        <div className="sticky bottom-3 z-30 rounded-2xl border border-slate-200 bg-white/95 shadow-[0_12px_40px_-12px_rgba(15,23,42,0.3)] backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <span className="text-sm text-slate-700">
              <b>{changed}</b> unsaved change{changed === 1 ? "" : "s"}
            </span>
            <span className="flex gap-2">
              <Button onClick={() => setDraft(null)} className={OUTLINED}>
                Discard
              </Button>
              <Button variant="primary" onClick={() => setReviewing(true)}>
                Review & save
              </Button>
            </span>
          </div>
        </div>
      )}
      {reviewing && (
        <Dialog title={`Save ${data.set.label}?`} sub={`What changes for every role using it: ${data.set.roles.map((one) => one.label).join(", ") || "none yet"}.`} onClose={() => setReviewing(false)} busy={action.busy}>
          <div className="flex flex-col gap-4 text-sm">
            {(
              [
                ["Gains", changes.gains, "text-good"],
                ["Loses", changes.loses, "text-bad"],
              ] as const
            ).map(([title, list, tone]) =>
              list.length ? (
                <div key={title}>
                  <p className={`font-semibold ${tone}`}>
                    {title} {list.length}
                  </p>
                  <ul className="mt-1 list-disc pl-5 text-slate-700">
                    {list.map((one) => (
                      <li key={one.code}>
                        {one.label} <span className="text-slate-400">· {one.module}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null,
            )}
            <Problem message={action.problem?.message} />
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <Button onClick={() => setReviewing(false)} disabled={action.busy}>
                Cancel
              </Button>
              <Button variant="primary" onClick={() => void save()} disabled={action.busy}>
                {action.busy ? "Saving…" : "Save"}
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Access assignments

export function AssignmentsPage() {
  const queries = useQueryClient();
  const action = useAction();
  const [find, setFind] = useState("");
  const query = useQuery({ queryKey: ["access", "people", find], queryFn: () => api<AccessPeople>(`/api/access/people?q=${encodeURIComponent(find)}`) });
  const [giving, setGiving] = useState<{ personId: number; name: string } | null>(null);
  const [ending, setEnding] = useState<{ id: number; name: string; label: string } | null>(null);
  const [asking, setAsking] = useState<{ personId: number; name: string } | null>(null);
  const me = useMe().data;
  // Nobody changes their own access (the server refuses it): their own row offers only "Why?".
  const isMe = (personId: number) => personId === me?.id || personId === me?.viewedBy?.id;
  const data = query.data;
  const refresh = () => queries.invalidateQueries({ queryKey: ["access"] });
  return (
    <div className="flex flex-col gap-4">
      <PageHead title="Accessibility" sub="Each person's role from their seat, and roles given on top of it. Ask why someone may or may not do something." />
      <FindBox value={find} onChange={setFind} label="Find a person" />
      {!data ? (
        <PageState query={query} what="the people" />
      ) : (
        <div className="relative overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-xs font-semibold text-slate-500">
                <th className="px-4 py-3">Person</th>
                <th className="px-3 py-3">From their seat</th>
                <th className="px-3 py-3">Given on top</th>
                <th className="w-64" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.people.map((one) => (
                <tr key={one.personId} className={one.active ? "" : "opacity-60"}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{one.name}</div>
                    <div className="text-xs text-slate-500">{one.email ?? one.title ?? "—"}</div>
                  </td>
                  <td className="px-3 py-3">
                    <Badge>{one.seatRoleLabel}</Badge>
                    {!one.active && <span className="ml-1 text-xs text-slate-500">left</span>}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-1">
                      {one.given.map((grant) => (
                        <span key={grant.id} title={`${grant.scope} · ${grant.reason ?? ""}`} className="inline-flex items-center gap-1 rounded-md bg-violet-50 py-0.5 pr-1 pl-1.5 text-[11px] font-semibold text-violet-700">
                          {grant.label}
                          {grant.scope !== "Whole company" && <span className="font-medium text-violet-500">· {grant.scope}</span>}
                          {data.can.change && !isMe(one.personId) && (
                            <button type="button" onClick={() => setEnding({ id: grant.id, name: one.name, label: grant.label })} aria-label={`End ${grant.label} for ${one.name}`} className="grid size-4 place-items-center rounded hover:bg-violet-100">
                              <X size={11} aria-hidden="true" />
                            </button>
                          )}
                        </span>
                      ))}
                      {!one.given.length && <span className="text-xs text-slate-400">—</span>}
                    </div>
                  </td>
                  <td className="pr-3 text-right">
                    <span className="inline-flex gap-1.5">
                      {data.can.change && one.active && !isMe(one.personId) && (
                        <Button small className={OUTLINED} onClick={() => setGiving({ personId: one.personId, name: one.name })}>
                          <UserPlus size={14} aria-hidden="true" /> Give a role
                        </Button>
                      )}
                      {data.can.change && isMe(one.personId) && (
                        <span className="inline-flex items-center gap-1 px-2 text-xs text-slate-500" title="Nobody changes their own access: another Admin does">
                          <Lock size={13} aria-hidden="true" /> You
                        </span>
                      )}
                      <Button small className={OUTLINED} onClick={() => setAsking({ personId: one.personId, name: one.name })}>
                        <HelpCircle size={14} aria-hidden="true" /> Why?
                      </Button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {giving && data && <GiveRoleDialog person={giving} roles={data.roles} onClose={() => setGiving(null)} onDone={refresh} />}
      {ending && (
        <ReasonDialog
          title={`End ${ending.label} for ${ending.name}?`}
          button="End it"
          onClose={() => setEnding(null)}
          send={async (reason) => {
            await api(`/api/access/grants/${ending.id}/end`, { body: { reason } });
            await refresh();
          }}
        />
      )}
      {asking && <ExplainDialog person={asking} onClose={() => setAsking(null)} />}
      <Problem message={action.problem?.message} />
    </div>
  );
}

function GiveRoleDialog({
  person,
  roles,
  onClose,
  onDone,
}: {
  person: { personId: number; name: string };
  roles: AccessPeople["roles"];
  onClose: () => void;
  onDone: () => Promise<unknown>;
}) {
  const action = useAction();
  const [role, setRole] = useState("");
  const [reason, setReason] = useState("");
  const [kind, setKind] = useState<"company" | "channel" | "area" | "org_unit">("company");
  const [part, setPart] = useState("");
  const scopes = useQuery({
    queryKey: ["access", "scopes"],
    queryFn: () => api<{ channels: { id: number; label: string }[]; areas: { id: number; label: string }[]; units: { id: number; label: string }[] }>("/api/access/scopes"),
  });
  const parts = kind === "channel" ? scopes.data?.channels : kind === "area" ? scopes.data?.areas : kind === "org_unit" ? scopes.data?.units : [];
  return (
    <Dialog title={`Give ${person.name} a role`} sub="On top of their seat's role. Their permissions add up; over part of the company, they reach only that part." onClose={onClose} busy={action.busy}>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const done = await action.run(async () => {
            await api(`/api/access/people/${person.personId}/roles`, {
              body: { role, reason, scope: kind === "company" ? null : { kind, id: Number(part) || null } },
            });
            await onDone();
          });
          if (done) onClose();
        }}
        className="flex flex-col gap-4"
      >
        <Label text="Role *" error={action.at("role")}>
          <select value={role} onChange={(event) => setRole(event.target.value)} className={FIELD}>
            <option value="">Pick a role…</option>
            {/* The Admin's and the CEO's roles come with their own logins: never given on top. */}
            {roles
              .filter((one) => one.code !== "admin" && one.code !== "ceo")
              .map((one) => (
                <option key={one.code} value={one.code}>
                  {one.label}
                  {one.system ? "" : " (custom)"}
                </option>
              ))}
          </select>
        </Label>
        <p className="-mt-2 text-xs text-slate-500">
          It opens the role's pages, lists and records, under "Given to you" in their menu, and the CEO is told. An order's own steps (approving it, confirming its payment,
          invoicing, packing, shipping) stay with the people seated at Management, Finance and Dispatch.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Label text="Over">
            <select value={kind} onChange={(event) => (setKind(event.target.value as typeof kind), setPart(""))} className={FIELD}>
              <option value="company">The whole company</option>
              <option value="channel">A channel</option>
              <option value="area">An area</option>
              <option value="org_unit">A unit and everything under it</option>
            </select>
          </Label>
          {kind !== "company" && (
            <Label text="Which *" error={action.at("scope")}>
              <select value={part} onChange={(event) => setPart(event.target.value)} className={FIELD}>
                <option value="">Pick…</option>
                {(parts ?? []).map((one) => (
                  <option key={one.id} value={one.id}>
                    {one.label}
                  </option>
                ))}
              </select>
            </Label>
          )}
        </div>
        {kind !== "company" && (
          <p className="-mt-2 text-xs text-slate-500">
            Over part of the company it opens that part's orders and people's records; elsewhere it opens nothing yet.
          </p>
        )}
        <Label text="Why *" error={action.at("reason")}>
          <input value={reason} onChange={(event) => setReason(event.target.value)} className={FIELD} placeholder="Reads Finance's invoices for the month's report" />
        </Label>
        {/* Said before it is given (the audit of 22 Dec 2026, H5): the screen promised more than the order line allows. */}
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] leading-snug text-amber-900">
          A role given here opens that desk's pages and lists. The steps on an order (approve, check payment, make the
          invoice, pack, ship, deliver) stay with the people seated at that desk. To cover a desk's work, put the person
          in its seat: People → Seats &amp; who sits there.
        </p>
        <Problem message={action.general(["role", "reason", "scope"])} />
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={action.busy || !role || (kind !== "company" && !part)}>
            {action.busy ? "Giving…" : "Give the role"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function ReasonDialog({ title, button, onClose, send }: { title: string; button: string; onClose: () => void; send: (reason: string) => Promise<void> }) {
  const action = useAction();
  const [reason, setReason] = useState("");
  return (
    <Dialog title={title} onClose={onClose} busy={action.busy}>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (await action.run(() => send(reason))) onClose();
        }}
        className="flex flex-col gap-4"
      >
        <Label text="Why *" error={action.at("reason")}>
          <input value={reason} onChange={(event) => setReason(event.target.value)} className={FIELD} placeholder="Back from leave" />
        </Label>
        <Problem message={action.general(["reason"])} />
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={action.busy}>
            {button}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function ExplainDialog({ person, onClose }: { person: { personId: number; name: string }; onClose: () => void }) {
  const list = useQuery({ queryKey: ["access", "permissions"], queryFn: () => api<{ permissions: GridPermission[] }>("/api/access/permissions") });
  const [find, setFind] = useState("");
  const [code, setCode] = useState<string | null>(null);
  const answer = useQuery({
    queryKey: ["access", "explain", person.personId, code],
    queryFn: () => api<AccessExplain>(`/api/access/explain?person=${person.personId}&permission=${encodeURIComponent(code ?? "")}`),
    enabled: Boolean(code),
  });
  const words = find.trim().toLowerCase();
  const matches = (list.data?.permissions ?? []).filter((one) => words && `${one.label} ${one.module} ${one.code}`.toLowerCase().includes(words)).slice(0, 8);
  return (
    <Dialog title={`Why may ${person.name}…?`} sub="Pick what they want to do: the answer says which role and set give it, or why not." onClose={onClose} wide>
      <div className="flex flex-col gap-3">
        <FindBox value={find} onChange={(value) => (setFind(value), setCode(null))} label="Find a permission (Approve pay, Write the books…)" />
        {!code && matches.length > 0 && (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {matches.map((one) => (
              <li key={one.code}>
                <button type="button" onClick={() => setCode(one.code)} className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-slate-50">
                  <span className="flex-1">
                    {one.label} <span className="text-xs text-slate-400">· {one.module}</span>
                  </span>
                  <code className="text-[11px] text-slate-400">{one.code}</code>
                </button>
              </li>
            ))}
          </ul>
        )}
        {answer.data && (
          <div className={`rounded-xl border px-4 py-3 text-sm ${answer.data.allowed ? "border-emerald-200 bg-emerald-50/60" : "border-rose-200 bg-rose-50/60"}`}>
            <p className={`font-semibold ${answer.data.allowed ? "text-good" : "text-bad"}`}>
              {answer.data.allowed ? "Allowed" : "Not allowed"}: {answer.data.permission.label}
            </p>
            <ul className="mt-1.5 list-disc pl-5 text-slate-700">
              {answer.data.reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Dialog>
  );
}

export type { AccessRoleRow };

// ------------------------------------------------------------------ Data access

/** Where a role over part of the company already reaches only that part (phase C, area by area). */
const SCOPED_AREAS = [
  { what: "Orders", how: "the orders of the channel, the area, or the seats in the unit and below" },
  { what: "People's records (HR)", how: "the people of the channel or area, or sitting in the unit and below; read only" },
];

export function DataAccessPage() {
  const query = useQuery({ queryKey: ["access", "people", ""], queryFn: () => api<AccessPeople>("/api/access/people?q=") });
  const data = query.data;
  if (!data) return <PageState query={query} what="data access" />;
  const scoped = data.people.flatMap((one) => one.given.filter((grant) => grant.scope !== "Whole company").map((grant) => ({ ...grant, name: one.name })));
  return (
    <div className="flex flex-col gap-4">
      <PageHead
        title="Limit by area"
        sub="A role given over part of the company (a channel, an area, a unit and below) reaches only that part's records. Give one on Accessibility."
      />
      <Panel title="Where a part of the company is respected" count={SCOPED_AREAS.length}>
        <ul className="divide-y divide-slate-100">
          {SCOPED_AREAS.map((one) => (
            <li key={one.what} className="px-4 py-3 text-sm">
              <span className="font-semibold text-slate-900">{one.what}</span>
              <span className="text-slate-500">: {one.how}.</span>
            </li>
          ))}
          <li className="px-4 py-3 text-xs text-slate-500">Everywhere else a role over part of the company opens nothing, until that area learns to filter by it.</li>
        </ul>
      </Panel>
      <Panel title="Roles over part of the company" count={scoped.length}>
        {scoped.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs font-semibold text-slate-500">
                  <th className="px-4 py-2">Person</th>
                  <th className="px-3 py-2">Role</th>
                  <th className="px-3 py-2">Over</th>
                  <th className="px-3 py-2">Why</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scoped.map((one) => (
                  <tr key={one.id}>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{one.name}</td>
                    <td className="px-3 py-2.5">{one.label}</td>
                    <td className="px-3 py-2.5">{one.scope}</td>
                    <td className="px-3 py-2.5 text-slate-500">{one.reason ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="px-4 py-6 text-center text-sm text-slate-500">Nobody holds a role over only part of the company.</p>
        )}
      </Panel>
    </div>
  );
}
