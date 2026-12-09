// Access governance screens (5 Dec 2026, phase D): Groups (a role given to a group reaches its
// members), Access policies (refusals that win over every grant; separation of duties) and Access
// reviews (keep or remove each role given on top). The API keeps the guardrails.

import type { AccessGroups, AccessPeople, AccessPolicies, AccessReviewDetail, AccessReviewRow, AppAccess } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Plus, ShieldOff, Trash2, UserPlus, Users, X } from "lucide-react";
import { type FormEvent, type ReactNode, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import { Button, Dialog, PageHead, PageState, Panel, Problem, useAction } from "../ui";
import { WORKSPACES } from "../workspaces";
import { RemoveDialog } from "./remove-dialog";

const FIELD = "h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand";
const OUTLINED = "border border-slate-200 bg-white";

function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control comes in as the children.
    <label className="flex flex-col gap-1">
      <span className="text-xs font-semibold text-slate-600">{label}</span>
      {children}
      {error && <span className="text-xs font-medium text-rose-700">{error}</span>}
    </label>
  );
}

/** A small form in a dialog: its fields, Cancel and the main button. */
function FormDialog({ title, sub, button, onClose, onSubmit, children, busy, problem }: { title: string; sub?: string; button: string; onClose: () => void; onSubmit: (event: FormEvent) => void; children: ReactNode; busy: boolean; problem?: string | null }) {
  return (
    <Dialog title={title} sub={sub} onClose={onClose} busy={busy}>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        {children}
        <Problem message={problem} />
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={busy}>
            {button}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** A reason typed in a box of the page's own, with Cancel that cancels (7 Dec, the review: the
 *  browser's own prompt didn't show in every shell, and its Cancel still removed the role). */
function WhyDialog({ title, sub, label, placeholder, required, yes, busy, problem, onClose, onYes }: { title: string; sub?: string; label: string; placeholder?: string; required?: boolean; yes: string; busy: boolean; problem?: string | null; onClose: () => void; onYes: (why: string) => void }) {
  const [why, setWhy] = useState("");
  return (
    <Dialog title={title} sub={sub} onClose={onClose} busy={busy}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onYes(why.trim());
        }}
        className="flex flex-col gap-4"
      >
        <Field label={label}>
          <input autoFocus value={why} onChange={(event) => setWhy(event.target.value)} className={FIELD} placeholder={placeholder} maxLength={300} />
        </Field>
        <Problem message={problem} />
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <button
            type="submit"
            disabled={busy || (required && why.trim().length < 3)}
            className="inline-flex h-10 items-center rounded-[10px] bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
          >
            {yes}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

// ------------------------------------------------------------------ Groups

export function GroupsPage() {
  const queries = useQueryClient();
  const query = useQuery({ queryKey: ["access", "groups"], queryFn: () => api<AccessGroups>("/api/access/groups") });
  const people = useQuery({ queryKey: ["access", "people", ""], queryFn: () => api<AccessPeople>("/api/access/people?q=") });
  const action = useAction();
  const [making, setMaking] = useState(false);
  const [label, setLabel] = useState("");
  const [adding, setAdding] = useState<Record<number, string>>({});
  const [giving, setGiving] = useState<{ id: number; label: string } | null>(null);
  const [ending, setEnding] = useState<{ id: number; group: string; role: string } | null>(null);
  const [role, setRole] = useState("");
  const [reason, setReason] = useState("");
  const [retiring, setRetiring] = useState<{ id: number; label: string } | null>(null);
  // The apps given to each group by name (App access, PLAN 45): the Admin's; hidden from others.
  const apps = useQuery({ queryKey: ["admin", "apps"], queryFn: () => api<AppAccess>("/api/admin/apps"), retry: false });
  const [givingApp, setGivingApp] = useState<{ id: number; label: string } | null>(null);
  const [appPick, setAppPick] = useState("");
  const [endingApp, setEndingApp] = useState<{ id: number; group: string; app: string } | null>(null);
  const me = useMe().data;
  const data = query.data;
  if (!data) return <PageState query={query} what="the groups" />;
  const refresh = () => queries.invalidateQueries({ queryKey: ["access"] });
  // Nobody changes their own groups (the server refuses it): not offered for themselves.
  const isMe = (personId: number) => personId === me?.id || personId === me?.viewedBy?.id;
  const member = (groupId: number, personId: number, on: boolean) =>
    action.run(async () => (await api(`/api/access/groups/${groupId}/members`, { body: { personId, on } }), await refresh()));
  return (
    <div className="flex flex-col gap-4">
      <PageHead
        title="Groups"
        sub="People gathered to share access: a role given to a group reaches everyone in it, for as long as they are in it."
        actions={
          data.can.change ? (
            <Button variant="primary" onClick={() => setMaking(true)}>
              <Plus size={16} aria-hidden="true" /> New group
            </Button>
          ) : null
        }
      />
      <Problem message={action.problem?.message} />
      {!data.groups.length && <p className="rounded-2xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">No groups yet.</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        {data.groups.map((group) => (
          <Panel
            key={group.id}
            title={group.label}
            count={group.members.length}
            actions={
              data.can.change ? (
                <button
                  type="button"
                  onClick={() => setRetiring({ id: group.id, label: group.label })}
                  title="Retire (to the recycle bin)"
                  aria-label={`Retire ${group.label}`}
                  className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              ) : null
            }
          >
            <div className="flex flex-col gap-3 px-4 py-3 text-sm">
              <div>
                <p className="mb-1 text-xs font-semibold text-slate-500">Roles (what they may do)</p>
                <div className="flex flex-wrap gap-1">
                  {group.roles.map((one) => (
                    <span key={one.id} title={one.reason ?? ""} className="inline-flex items-center gap-1 rounded-md bg-violet-50 px-1.5 py-0.5 text-[11px] font-semibold text-violet-700">
                      {one.label}
                      {one.scope !== "Whole company" && <span className="font-medium text-violet-500">· {one.scope}</span>}
                      {data.can.change && (
                        <button
                          type="button"
                          aria-label={`End ${one.label} for ${group.label}`}
                          onClick={() => setEnding({ id: one.id, group: group.label, role: one.label })}
                          className="grid size-4 place-items-center rounded hover:bg-violet-100"
                        >
                          <X size={11} aria-hidden="true" />
                        </button>
                      )}
                    </span>
                  ))}
                  {!group.roles.length && <span className="text-xs text-slate-400">None yet</span>}
                  {data.can.change && (
                    <button type="button" onClick={() => setGiving({ id: group.id, label: group.label })} className="text-xs font-semibold text-brand-dark hover:underline">
                      + Give a role
                    </button>
                  )}
                </div>
              </div>
              {apps.data && (
                <div>
                  <p className="mb-1 text-xs font-semibold text-slate-500">Apps they can open</p>
                  <div className="flex flex-wrap gap-1">
                    {/* The app named after each of the group's roles comes with the role. */}
                    {[...new Set(group.roles.flatMap((one) => {
                      const app = WORKSPACES.find((space) => space.roles.includes(one.role as never));
                      return app && apps.data.apps.some((given) => given.key === app.key) ? [app.label] : [];
                    }))].map((label) => (
                      <span key={`role-${label}`} title="Comes with the role" className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-1.5 py-0.5 text-[11px] font-semibold text-sky-700">
                        {label} <span className="font-medium text-sky-500">· with its role</span>
                      </span>
                    ))}
                    {apps.data.grants
                      .filter((one) => one.to.kind === "group" && one.to.id === String(group.id))
                      .map((one) => (
                        <span key={one.id} className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-1.5 py-0.5 text-[11px] font-semibold text-sky-700">
                          {one.appLabel}
                          {apps.data.can.change && (
                            <button
                              type="button"
                              aria-label={`Take ${one.appLabel} back from ${group.label}`}
                              onClick={() => setEndingApp({ id: one.id, group: group.label, app: one.appLabel })}
                              className="grid size-4 place-items-center rounded hover:bg-sky-100"
                            >
                              <X size={11} aria-hidden="true" />
                            </button>
                          )}
                        </span>
                      ))}
                    {!apps.data.grants.some((one) => one.to.kind === "group" && one.to.id === String(group.id)) &&
                      !group.roles.some((one) => WORKSPACES.some((space) => space.roles.includes(one.role as never) && apps.data.apps.some((given) => given.key === space.key))) && (
                        <span className="text-xs text-slate-400">None yet</span>
                      )}
                    {apps.data.can.change && (
                      <button type="button" onClick={() => (setAppPick(""), setGivingApp({ id: group.id, label: group.label }))} className="text-xs font-semibold text-brand-dark hover:underline">
                        + Give an app
                      </button>
                    )}
                  </div>
                </div>
              )}
              <div>
                <p className="mb-1 text-xs font-semibold text-slate-500">Members</p>
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100">
                  {group.members.map((one) => (
                    <li key={one.personId} className="flex items-center gap-2 px-3 py-2">
                      <Users size={14} aria-hidden="true" className="text-slate-400" />
                      <span className="flex-1">{one.name}</span>
                      {data.can.change && !isMe(one.personId) && (
                        <button type="button" onClick={() => void member(group.id, one.personId, false)} aria-label={`Take ${one.name} out of ${group.label}`} className="grid size-7 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-rose-600">
                          <X size={14} aria-hidden="true" />
                        </button>
                      )}
                    </li>
                  ))}
                  {!group.members.length && <li className="px-3 py-2 text-xs text-slate-400">Nobody yet</li>}
                </ul>
                {data.can.change && (
                  <div className="mt-2 flex gap-2">
                    <select value={adding[group.id] ?? ""} onChange={(event) => setAdding({ ...adding, [group.id]: event.target.value })} className={FIELD} aria-label={`Add someone to ${group.label}`}>
                      <option value="">Add someone…</option>
                      {(people.data?.people ?? [])
                        .filter((one) => one.active && !isMe(one.personId) && !group.members.some((m) => m.personId === one.personId))
                        .map((one) => (
                          <option key={one.personId} value={one.personId}>
                            {one.name}
                          </option>
                        ))}
                    </select>
                    <Button variant="primary" disabled={!adding[group.id] || action.busy} onClick={() => void member(group.id, Number(adding[group.id]), true).then(() => setAdding({ ...adding, [group.id]: "" }))}>
                      <UserPlus size={15} aria-hidden="true" /> Add
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </Panel>
        ))}
      </div>
      {retiring && <RemoveDialog target={{ kind: "group", ...retiring }} onClose={() => setRetiring(null)} onDone={() => setRetiring(null)} />}
      {making && (
        <FormDialog
          title="New group"
          button="Make the group"
          busy={action.busy}
          problem={action.general(["label"])}
          onClose={() => setMaking(false)}
          onSubmit={async (event) => {
            event.preventDefault();
            if (await action.run(async () => (await api("/api/access/groups", { body: { label } }), await refresh()))) setMaking(false);
          }}
        >
          <Field label="Name *" error={action.at("label")}>
            <input value={label} onChange={(event) => setLabel(event.target.value)} className={FIELD} placeholder="Month-end helpers" />
          </Field>
        </FormDialog>
      )}
      {givingApp && apps.data && (
        <FormDialog
          title={`Give an app to ${givingApp.label}`}
          sub="Every member can sign in there and sees it on their portal. What they may do inside comes from the group's roles."
          button="Give the app"
          busy={action.busy}
          problem={action.problem?.message}
          onClose={() => setGivingApp(null)}
          onSubmit={(event) => {
            event.preventDefault();
            void action
              .run(async () => (await api("/api/admin/apps", { body: { app: appPick, groupId: givingApp.id } }), await queries.invalidateQueries({ queryKey: ["admin", "apps"] })))
              .then((done) => done && setGivingApp(null));
          }}
        >
          <Field label="App">
            <select required value={appPick} onChange={(event) => setAppPick(event.target.value)} className={FIELD}>
              <option value="">Pick one</option>
              {apps.data.apps
                .filter((one) => !apps.data.grants.some((g) => g.app === one.key && g.to.kind === "group" && g.to.id === String(givingApp.id)))
                .map((one) => (
                  <option key={one.key} value={one.key}>
                    {one.label}
                  </option>
                ))}
            </select>
          </Field>
        </FormDialog>
      )}
      {endingApp && (
        <WhyDialog
          title={`Take ${endingApp.app} back from ${endingApp.group}?`}
          sub="Every member loses it at once; their own department stays."
          label="Why *"
          placeholder="The audit week is over"
          required
          yes="Take back"
          busy={action.busy}
          problem={action.problem?.message}
          onClose={() => setEndingApp(null)}
          onYes={(why) =>
            void action
              .run(async () => (await api(`/api/admin/apps/${endingApp.id}/end`, { body: { reason: why } }), await queries.invalidateQueries({ queryKey: ["admin", "apps"] })))
              .then((done) => done && setEndingApp(null))
          }
        />
      )}
      {ending && (
        <WhyDialog
          title={`End ${ending.role} for ${ending.group}?`}
          sub="Every member loses it at once."
          label="Why it ends *"
          placeholder="The month is closed"
          required
          yes="End the role"
          busy={action.busy}
          problem={action.problem?.message}
          onClose={() => setEnding(null)}
          onYes={(why) => void action.run(async () => (await api(`/api/access/group-grants/${ending.id}/end`, { body: { reason: why } }), await refresh())).then((done) => done && setEnding(null))}
        />
      )}
      {giving && (
        <FormDialog
          title={`Give ${giving.label} a role`}
          sub="Every member gets it, over the whole company."
          button="Give the role"
          busy={action.busy}
          problem={action.general(["role", "reason"])}
          onClose={() => setGiving(null)}
          onSubmit={async (event) => {
            event.preventDefault();
            if (await action.run(async () => (await api(`/api/access/groups/${giving.id}/roles`, { body: { role, reason } }), await refresh()))) setGiving(null);
          }}
        >
          <Field label="Role *" error={action.at("role")}>
            <select value={role} onChange={(event) => setRole(event.target.value)} className={FIELD}>
              <option value="">Pick a role…</option>
              {(people.data?.roles ?? [])
                .filter((one) => one.code !== "admin" && one.code !== "ceo")
                .map((one) => (
                  <option key={one.code} value={one.code}>
                    {one.label}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Why *" error={action.at("reason")}>
            <input value={reason} onChange={(event) => setReason(event.target.value)} className={FIELD} placeholder="They help close the month" />
          </Field>
        </FormDialog>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Access policies

const CONDITIONS = { always: "Always", outside_hours: "Outside working hours", weekend: "On weekends" } as const;
type PolicyReach = { stops: string[]; people: number; who: string };

export function PoliciesPage() {
  const queries = useQueryClient();
  const query = useQuery({ queryKey: ["access", "policies"], queryFn: () => api<AccessPolicies>("/api/access/policies") });
  const perms = useQuery({ queryKey: ["access", "permissions"], queryFn: () => api<{ permissions: { code: string; label: string; module: string }[] }>("/api/access/permissions") });
  const action = useAction();
  const [making, setMaking] = useState(false);
  const [pairing, setPairing] = useState(false);
  const [form, setForm] = useState({ label: "", target: "", who: "", condition: "always" as keyof typeof CONDITIONS });
  const [pair, setPair] = useState({ roleA: "", roleB: "", reason: "" });
  const [removing, setRemoving] = useState<{ id: number; label: string } | null>(null);
  // What a policy would stop and for whom, shown before it is made or switched on: the yes is a
  // second press (7 Dec, the review: one click stopped every MedRep placing orders).
  const [sure, setSure] = useState<{ title: string; reach: PolicyReach; when: string; yes: string; run: () => Promise<void> } | null>(null);
  const data = query.data;
  if (!data) return <PageState query={query} what="the policies" />;
  const refresh = () => queries.invalidateQueries({ queryKey: ["access"] });
  return (
    <div className="flex flex-col gap-4">
      <PageHead
        title="Blocking rules"
        sub="Refusals that win over every role: a permission or a whole module, for a role, a group or everyone, always or at some times. And roles one person may not hold together."
        actions={
          data.can.change ? (
            <Button variant="primary" onClick={() => setMaking(true)}>
              <Plus size={16} aria-hidden="true" /> New policy
            </Button>
          ) : null
        }
      />
      <Problem message={action.problem?.message} />
      <Panel title="Policies" count={data.policies.length}>
        {data.policies.length ? (
          <ul className="divide-y divide-slate-100">
            {data.policies.map((one) => (
              <li key={one.id} className={`flex flex-wrap items-center gap-3 px-4 py-3 text-sm ${one.active ? "" : "opacity-60"}`}>
                <ShieldOff size={16} aria-hidden="true" className="text-rose-500" />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-slate-900">{one.label}</span>
                  <span className="block text-xs text-slate-500">
                    Refuses {one.what} to {one.who}, {CONDITIONS[one.condition].toLowerCase()}
                  </span>
                </span>
                {data.can.change && (
                  <span className="flex items-center gap-1">
                    <Button
                      small
                      className={OUTLINED}
                      disabled={action.busy}
                      onClick={() => {
                        const flip = async () => (await api(`/api/access/policies/${one.id}/switch`, { body: { active: !one.active } }), await refresh());
                        // Switching off lifts a refusal: one press. Switching on refuses again: said first.
                        if (one.active) return void action.run(flip);
                        void action.run(async () => {
                          const reach = await api<PolicyReach>(`/api/access/policies/${one.id}/reach`);
                          setSure({ title: `Switch on "${one.label}"?`, reach, when: CONDITIONS[one.condition].toLowerCase(), yes: "Yes, switch it on", run: flip });
                        });
                      }}
                    >
                      {one.active ? "Switch off" : "Switch on"}
                    </Button>
                    <button
                      type="button"
                      onClick={() => setRemoving({ id: one.id, label: one.label })}
                      title="Remove"
                      aria-label={`Remove ${one.label}`}
                      className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-6 text-center text-sm text-slate-500">No policies: roles alone decide.</p>
        )}
      </Panel>
      <Panel
        title="Separation of duties"
        count={data.conflicts.length}
        actions={
          data.can.change ? (
            <Button small className={OUTLINED} onClick={() => setPairing(true)}>
              <Plus size={14} aria-hidden="true" /> Add a pair
            </Button>
          ) : null
        }
      >
        {data.conflicts.length ? (
          <ul className="divide-y divide-slate-100">
            {data.conflicts.map((one) => (
              <li key={`${one.roleA}-${one.roleB}`} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-slate-900">
                    {one.labelA} and {one.labelB}
                  </span>
                  <span className="block text-xs text-slate-500">{one.reason}</span>
                  {one.holders.length > 0 && <span className="block text-xs font-semibold text-warn">Held together today by {one.holders.join(", ")}: put it right.</span>}
                </span>
                {data.can.change && (
                  <button type="button" aria-label={`Allow ${one.labelA} and ${one.labelB} together`} onClick={() => void action.run(async () => (await api("/api/access/conflicts", { body: { roleA: one.roleA, roleB: one.roleB, on: false } }), await refresh()))} className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-rose-600">
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-6 text-center text-sm text-slate-500">No pairs: any roles may be held together.</p>
        )}
      </Panel>
      {sure && (
        <Dialog title={sure.title} sub="It refuses at once, even to people whose roles allow it. You can switch it off again here." onClose={() => setSure(null)} busy={action.busy}>
          <div className="flex flex-col gap-3 text-sm text-slate-700">
            <p>
              <span className="font-semibold text-slate-900">
                {sure.reach.people} {sure.reach.people === 1 ? "person" : "people"} working today
              </span>{" "}
              ({sure.reach.who}) can no longer do {sure.reach.stops.length === 1 ? "this" : `these ${sure.reach.stops.length} things`}, {sure.when}:
            </p>
            <ul className="max-h-48 list-disc overflow-y-auto rounded-lg border border-slate-100 bg-slate-50 py-2 pr-3 pl-7 text-xs">
              {sure.reach.stops.map((one) => (
                <li key={one}>{one}</li>
              ))}
            </ul>
            <p className="text-xs text-slate-500">It stops these actions only. What a person sees by their own seat (their own orders, their own customers) stays.</p>
          </div>
          <Problem message={action.problem?.message} />
          <div className="flex justify-end gap-2 pt-3">
            <Button onClick={() => setSure(null)} disabled={action.busy}>
              Cancel
            </Button>
            <button
              type="button"
              disabled={action.busy}
              onClick={() => void action.run(sure.run).then((done) => done && setSure(null))}
              className="inline-flex h-10 items-center rounded-[10px] bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {sure.yes}
            </button>
          </div>
        </Dialog>
      )}
      {removing && (
        <Dialog title={`Remove "${removing.label}"?`} sub="It stops refusing at once and goes to the recycle bin (Admin panel), where you can restore it. To keep it here but not in force, switch it off instead." onClose={() => setRemoving(null)} busy={action.busy}>
          <Problem message={action.problem?.message} />
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setRemoving(null)}>Cancel</Button>
            <button
              type="button"
              disabled={action.busy}
              onClick={() =>
                void action
                  .run(async () => (await api(`/api/access/policies/${removing.id}/remove`, { body: {} }), await refresh()))
                  .then((done) => done && setRemoving(null))
              }
              className="inline-flex h-10 items-center rounded-[10px] bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              Remove the policy
            </button>
          </div>
        </Dialog>
      )}
      {making && (
        <FormDialog
          title="New policy"
          sub="It refuses even to people whose roles allow it. Sign-in administration can't be refused."
          button="Make the policy"
          busy={action.busy}
          problem={action.general(["label", "permission", "module", "role"])}
          onClose={() => setMaking(false)}
          onSubmit={async (event) => {
            event.preventDefault();
            const [kind, value] = form.target.split("|");
            const [whoKind, whoValue] = form.who.split("|");
            const body = {
              label: form.label,
              permission: kind === "p" ? value : null,
              module: kind === "m" ? value : null,
              role: whoKind === "r" ? whoValue : null,
              groupId: whoKind === "g" ? Number(whoValue) : null,
              condition: form.condition,
            };
            if (form.label.trim().length < 3 || !form.target) return void action.run(async () => void (await api("/api/access/policies", { body })));
            await action.run(async () => {
              const reach = await api<PolicyReach>("/api/access/policies/reach", { body: { permission: body.permission, module: body.module, role: body.role, groupId: body.groupId } });
              setSure({
                title: `Make "${form.label.trim()}"?`,
                reach,
                when: CONDITIONS[form.condition].toLowerCase(),
                yes: "Yes, make the policy",
                run: async () => (await api("/api/access/policies", { body }), await refresh(), setMaking(false)),
              });
            });
          }}
        >
          <Field label="What it's for *" error={action.at("label")}>
            <input value={form.label} onChange={(event) => setForm({ ...form, label: event.target.value })} className={FIELD} placeholder="No payroll release on weekends" />
          </Field>
          <Field label="Refuses *" error={action.at("permission") ?? action.at("module")}>
            <select value={form.target} onChange={(event) => setForm({ ...form, target: event.target.value })} className={FIELD}>
              <option value="">Pick a module or one permission…</option>
              <optgroup label="A whole module">
                {data.modules.map((one) => (
                  <option key={one} value={`m|${one}`}>
                    All of {one}
                  </option>
                ))}
              </optgroup>
              <optgroup label="One permission">
                {(perms.data?.permissions ?? [])
                  .filter((one) => one.module !== "Accounts & sign-in")
                  .map((one) => (
                    <option key={one.code} value={`p|${one.code}`}>
                      {one.label} ({one.module})
                    </option>
                  ))}
              </optgroup>
            </select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="To" error={action.at("role")}>
              <select value={form.who} onChange={(event) => setForm({ ...form, who: event.target.value })} className={FIELD}>
                <option value="">Everyone</option>
                {data.roles.map((one) => (
                  <option key={one.code} value={`r|${one.code}`}>
                    {one.label}
                  </option>
                ))}
                {data.groups.map((one) => (
                  <option key={one.id} value={`g|${one.id}`}>
                    Group {one.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="When">
              <select value={form.condition} onChange={(event) => setForm({ ...form, condition: event.target.value as keyof typeof CONDITIONS })} className={FIELD}>
                {Object.entries(CONDITIONS).map(([key, words]) => (
                  <option key={key} value={key}>
                    {words}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </FormDialog>
      )}
      {pairing && (
        <FormDialog
          title="Two roles not held together"
          sub="Nobody may hold both: giving one to someone who holds the other is refused."
          button="Add the pair"
          busy={action.busy}
          problem={action.general(["roleB", "reason"])}
          onClose={() => setPairing(false)}
          onSubmit={async (event) => {
            event.preventDefault();
            if (await action.run(async () => (await api("/api/access/conflicts", { body: { ...pair, on: true } }), await refresh()))) setPairing(false);
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            {(["roleA", "roleB"] as const).map((key, at) => (
              <Field key={key} label={at ? "And *" : "Role *"} error={action.at(key)}>
                <select value={pair[key]} onChange={(event) => setPair({ ...pair, [key]: event.target.value })} className={FIELD}>
                  <option value="">Pick…</option>
                  {data.roles.map((one) => (
                    <option key={one.code} value={one.code}>
                      {one.label}
                    </option>
                  ))}
                </select>
              </Field>
            ))}
          </div>
          <Field label="Why *" error={action.at("reason")}>
            <input value={pair.reason} onChange={(event) => setPair({ ...pair, reason: event.target.value })} className={FIELD} placeholder="Approves and confirms the same order" />
          </Field>
        </FormDialog>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Access reviews

export function ReviewsPage() {
  const queries = useQueryClient();
  const navigate = useNavigate();
  const query = useQuery({ queryKey: ["access", "reviews"], queryFn: () => api<{ reviews: AccessReviewRow[]; can: { change: boolean } }>("/api/access/reviews") });
  const action = useAction();
  const [title, setTitle] = useState("");
  const [starting, setStarting] = useState(false);
  const data = query.data;
  if (!data) return <PageState query={query} what="the reviews" />;
  return (
    <div className="flex flex-col gap-4">
      <PageHead
        title="Access check-ups"
        sub="Every so often, each role given on top of someone's seat (or to a group) is kept or removed. Removed, it ends at once."
        actions={
          data.can.change ? (
            <Button variant="primary" onClick={() => setStarting(true)}>
              <Plus size={16} aria-hidden="true" /> Start a review
            </Button>
          ) : null
        }
      />
      <Panel title="Reviews" count={data.reviews.length}>
        {data.reviews.length ? (
          <ul className="divide-y divide-slate-100">
            {data.reviews.map((one) => (
              <li key={one.id}>
                <Link to={`/admin/reviews/${one.id}`} className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-slate-50">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-slate-900">{one.title}</span>
                    <span className="block text-xs text-slate-500">
                      Started {one.startedAt.slice(0, 10)} by {one.startedBy ?? "—"} · {one.decided} of {one.items} decided
                    </span>
                  </span>
                  <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${one.closedAt ? "bg-slate-100 text-slate-600" : "bg-warn-tint text-warn"}`}>{one.closedAt ? "Closed" : "Open"}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-6 text-center text-sm text-slate-500">No review yet.</p>
        )}
      </Panel>
      {starting && (
        <FormDialog
          title="Start a review"
          sub="It lists every role given on top today, to decide one by one."
          button="Start"
          busy={action.busy}
          problem={action.general(["title"])}
          onClose={() => setStarting(false)}
          onSubmit={async (event) => {
            event.preventDefault();
            let made: { id: number } | null = null;
            await action.run(async () => {
              made = await api<{ id: number }>("/api/access/reviews", { body: { title } });
              await queries.invalidateQueries({ queryKey: ["access"] });
            });
            if (made) navigate(`/admin/reviews/${(made as { id: number }).id}`);
          }}
        >
          <Field label="Name *" error={action.at("title")}>
            <input value={title} onChange={(event) => setTitle(event.target.value)} className={FIELD} placeholder="Q4 2026 access review" />
          </Field>
        </FormDialog>
      )}
    </div>
  );
}

export function ReviewPage() {
  const { id } = useParams();
  const queries = useQueryClient();
  const query = useQuery({ queryKey: ["access", "review", id], queryFn: () => api<AccessReviewDetail>(`/api/access/reviews/${id}`) });
  const action = useAction();
  // Remove asks why in the page's own box; its Cancel leaves the role as it is.
  const [removing, setRemoving] = useState<{ id: number; who: string; role: string } | null>(null);
  const data = query.data;
  if (!data) return <PageState query={query} what="the review" />;
  const refresh = () => queries.invalidateQueries({ queryKey: ["access"] });
  const decide = (item: number, decision: "keep" | "remove", note?: string) =>
    action.run(async () => (await api(`/api/access/review-items/${item}`, { body: { decision, note: note || null } }), await refresh()));
  const left = data.items.filter((one) => !one.decision).length;
  return (
    <div className="flex flex-col gap-4">
      <PageHead
        title={data.review.title}
        sub={data.review.closedAt ? `Closed ${data.review.closedAt.slice(0, 10)}.` : `${left} of ${data.items.length} still to decide. Nobody decides their own.`}
        actions={
          data.can.change ? (
            <Button variant="primary" disabled={left > 0 || action.busy} onClick={() => void action.run(async () => (await api(`/api/access/reviews/${id}/close`, { body: {} }), await refresh()))}>
              Close the review
            </Button>
          ) : null
        }
      />
      <Problem message={action.problem?.message} />
      <div className="relative overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-left text-xs font-semibold text-slate-500">
              <th className="px-4 py-3">Who</th>
              <th className="px-3 py-3">Role</th>
              <th className="px-3 py-3">Over</th>
              <th className="px-3 py-3">Why given</th>
              <th className="w-56 px-3 py-3 text-right">Decision</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.items.map((one) => (
              <tr key={one.id}>
                <td className="px-4 py-2.5 font-medium text-slate-900">{one.who}</td>
                <td className="px-3 py-2.5">{one.role}</td>
                <td className="px-3 py-2.5">{one.scope}</td>
                <td className="px-3 py-2.5 text-slate-500">{one.reason ?? "—"}</td>
                <td className="px-3 py-2.5 text-right">
                  {one.decision ? (
                    <span className={`text-xs font-semibold ${one.decision === "keep" ? "text-good" : "text-bad"}`}>
                      {one.decision === "keep" ? "Kept" : "Removed"} by {one.decidedBy}
                    </span>
                  ) : data.can.change ? (
                    <span className="inline-flex gap-1.5">
                      <Button small className={OUTLINED} onClick={() => void decide(one.id, "keep")}>
                        <Check size={14} aria-hidden="true" /> Keep
                      </Button>
                      <Button small variant="danger" onClick={() => setRemoving({ id: one.id, who: one.who, role: one.role })}>
                        Remove
                      </Button>
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400">Waiting</span>
                  )}
                </td>
              </tr>
            ))}
            {!data.items.length && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  Nothing was given on top: nothing to review.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {removing && (
        <WhyDialog
          title={`Remove ${removing.role} from ${removing.who}?`}
          sub="They lose it at once. It is written in the review and the audit log."
          label="Why remove it (optional)"
          placeholder="No longer covers Finance"
          yes="Remove the role"
          busy={action.busy}
          problem={action.problem?.message}
          onClose={() => setRemoving(null)}
          onYes={(why) => void decide(removing.id, "remove", why).then((done) => done && setRemoving(null))}
        />
      )}
    </div>
  );
}
