// Access governance screens (5 Dec 2026, phase D): Groups (a role given to a group reaches its
// members), Access policies (refusals that win over every grant; separation of duties) and Access
// reviews (keep or remove each role given on top). The API keeps the guardrails.

import type { AccessGroups, AccessPeople, AccessPolicies, AccessReviewDetail, AccessReviewRow } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Plus, ShieldOff, Trash2, UserPlus, Users, X } from "lucide-react";
import { type FormEvent, type ReactNode, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { Button, Dialog, PageHead, PageState, Panel, Problem, useAction } from "../ui";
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
  const [role, setRole] = useState("");
  const [reason, setReason] = useState("");
  const [retiring, setRetiring] = useState<{ id: number; label: string } | null>(null);
  const data = query.data;
  if (!data) return <PageState query={query} what="the groups" />;
  const refresh = () => queries.invalidateQueries({ queryKey: ["access"] });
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
                <p className="mb-1 text-xs font-semibold text-slate-500">Roles</p>
                <div className="flex flex-wrap gap-1">
                  {group.roles.map((one) => (
                    <span key={one.id} title={one.reason ?? ""} className="inline-flex items-center gap-1 rounded-md bg-violet-50 px-1.5 py-0.5 text-[11px] font-semibold text-violet-700">
                      {one.label}
                      {one.scope !== "Whole company" && <span className="font-medium text-violet-500">· {one.scope}</span>}
                      {data.can.change && (
                        <button
                          type="button"
                          aria-label={`End ${one.label} for ${group.label}`}
                          onClick={() => {
                            const why = window.prompt(`Why does ${group.label} no longer get ${one.label}?`);
                            if (why) void action.run(async () => (await api(`/api/access/group-grants/${one.id}/end`, { body: { reason: why } }), await refresh()));
                          }}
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
              <div>
                <p className="mb-1 text-xs font-semibold text-slate-500">Members</p>
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100">
                  {group.members.map((one) => (
                    <li key={one.personId} className="flex items-center gap-2 px-3 py-2">
                      <Users size={14} aria-hidden="true" className="text-slate-400" />
                      <span className="flex-1">{one.name}</span>
                      {data.can.change && (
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
                        .filter((one) => one.active && !group.members.some((m) => m.personId === one.personId))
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
              {(people.data?.roles ?? []).map((one) => (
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
  const data = query.data;
  if (!data) return <PageState query={query} what="the policies" />;
  const refresh = () => queries.invalidateQueries({ queryKey: ["access"] });
  return (
    <div className="flex flex-col gap-4">
      <PageHead
        title="Access policies"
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
                    <Button small className={OUTLINED} onClick={() => void action.run(async () => (await api(`/api/access/policies/${one.id}/switch`, { body: { active: !one.active } }), await refresh()))}>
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
            if (await action.run(async () => (await api("/api/access/policies", { body }), await refresh()))) setMaking(false);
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
        title="Access reviews"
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
  const data = query.data;
  if (!data) return <PageState query={query} what="the review" />;
  const refresh = () => queries.invalidateQueries({ queryKey: ["access"] });
  const decide = (item: number, decision: "keep" | "remove") => {
    const note = decision === "remove" ? window.prompt("Why remove it? (optional)") ?? undefined : undefined;
    return action.run(async () => (await api(`/api/access/review-items/${item}`, { body: { decision, note: note || null } }), await refresh()));
  };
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
                      <Button small variant="danger" onClick={() => void decide(one.id, "remove")}>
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
    </div>
  );
}
