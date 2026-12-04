// Admin panel > Roles & permissions (5 Dec 2026): who may do what, by role. A module per row with
// its five kinds (View, Create, Edit, Delete, Approve): an icon switches that kind on or off for the
// whole module; ✎ opens the module to set each action. Changes wait in a bar at the foot, then a
// review says what the role gains and loses before saving. The API keeps the guardrails (the Admin
// keeps sign-in security; no action is left to nobody) and logs every change.

import type { AccessKindName, AccessPage, Role } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BadgeCheck,
  Check,
  ChevronDown,
  Eye,
  Lock,
  type LucideIcon,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import { Fragment, useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { Button, Dialog, PageHead, PageState, Problem, Tabs, useAction } from "../ui";

const KINDS: { key: AccessKindName; label: string; icon: LucideIcon }[] = [
  { key: "view", label: "View", icon: Eye },
  { key: "create", label: "Create", icon: Plus },
  { key: "edit", label: "Edit", icon: Pencil },
  { key: "delete", label: "Delete", icon: Trash2 },
  { key: "approve", label: "Approve", icon: BadgeCheck },
];
const KIND_ICON = Object.fromEntries(KINDS.map((one) => [one.key, one.icon])) as Record<AccessKindName, LucideIcon>;

type Action = AccessPage["actions"][number];

export function AccessPageView() {
  const queries = useQueryClient();
  const query = useQuery({ queryKey: ["admin", "access"], queryFn: () => api<AccessPage>("/api/admin/access") });
  const data = query.data;
  const [role, setRole] = useState<Role>("finance");
  const [draft, setDraft] = useState<Set<string> | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [find, setFind] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [resetting, setResetting] = useState(false);
  const action = useAction();

  // What the role may do now (saved), and the edits on top of it.
  const saved = useMemo(
    () => new Set((data?.actions ?? []).filter((one) => (one.roles ?? []).includes(role)).map((one) => one.key)),
    [data, role],
  );
  const now = draft ?? saved;
  useEffect(() => setDraft(null), [role]);
  const changes = useMemo(() => {
    if (!data || !draft) return { gains: [] as Action[], loses: [] as Action[] };
    return {
      gains: data.actions.filter((one) => draft.has(one.key) && !saved.has(one.key)),
      loses: data.actions.filter((one) => !draft.has(one.key) && saved.has(one.key)),
    };
  }, [data, draft, saved]);
  const changed = changes.gains.length + changes.loses.length;

  if (!data) return <PageState query={query} what="roles and permissions" />;
  const editable = data.can.change;
  const label = data.roles.find((one) => one.key === role)?.label ?? role;
  const words = find.trim().toLowerCase();
  const matches = (one: Action) => !words || `${one.label} ${one.module} ${one.code}`.toLowerCase().includes(words);
  const settable = (one: Action) => editable && one.defaults !== null && !(one.locked.includes(role) && saved.has(one.key));

  const set = (keys: string[], on: boolean) => {
    const next = new Set(now);
    for (const key of keys) on ? next.add(key) : next.delete(key);
    setDraft(next);
  };
  const pickRole = (next: Role) => {
    if (next === role) return;
    if (changed && !window.confirm(`Leave ${label}'s ${changed} unsaved change${changed === 1 ? "" : "s"}?`)) return;
    setRole(next);
    setOpen(null);
  };
  async function save() {
    const done = await action.run(async () => {
      const page = await api<AccessPage>(`/api/admin/access/${role}`, { body: { grant: [...now] } });
      queries.setQueryData(["admin", "access"], page);
    });
    if (done) {
      setDraft(null);
      setReviewing(false);
    }
  }
  async function backToDefaults() {
    const done = await action.run(async () => {
      const page = await api<AccessPage>(`/api/admin/access/${role}/defaults`, { body: {} });
      queries.setQueryData(["admin", "access"], page);
    });
    if (done) {
      setDraft(null);
      setResetting(false);
    }
  }
  const differs = data.actions.some((one) => one.defaults && (one.defaults.includes(role) !== (one.roles ?? []).includes(role)));

  return (
    <div className="flex flex-col gap-4">
      <PageHead
        title="Roles & permissions"
        sub="Who may do what. Pick a role; an icon switches that kind of action on or off for a whole module, ✎ opens the module to set each action."
        actions={
          editable && differs ? (
            <Button onClick={() => setResetting(true)} className="border border-slate-200 bg-white">
              <RotateCcw size={15} aria-hidden="true" /> Back to the defaults
            </Button>
          ) : null
        }
      />

      <Tabs wrap tabs={data.roles.map((one) => ({ key: one.key, label: one.label }))} value={role} onChange={(key) => pickRole(key as Role)} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="relative w-full max-w-xs">
          <Search size={15} aria-hidden="true" className="absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
          <input
            value={find}
            onChange={(event) => setFind(event.target.value)}
            placeholder="Find an action, module or code"
            aria-label="Find an action or module"
            className="h-9 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-sm outline-none focus:border-brand"
          />
        </label>
        <ul className="flex flex-wrap items-center gap-3 text-xs text-slate-500" aria-label="Legend">
          {KINDS.map((one) => (
            <li key={one.key} className="flex items-center gap-1">
              <one.icon size={13} aria-hidden="true" /> {one.label}
            </li>
          ))}
          <li className="flex items-center gap-1.5">
            <span className="size-3 rounded-full bg-brand" /> all
          </li>
          <li className="flex items-center gap-1.5">
            <span className="size-3 rounded-full border-2 border-brand bg-brand-tint" /> some
          </li>
        </ul>
      </div>

      <div className="relative overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-left text-xs font-semibold text-slate-500">
              <th className="px-4 py-3">Module</th>
              {KINDS.map((one) => (
                <th key={one.key} className="w-20 px-1 py-3 text-center font-semibold">
                  {one.label}
                </th>
              ))}
              <th className="w-28 px-3 py-3 text-right">Actions</th>
              <th className="w-12" />
            </tr>
          </thead>
          <tbody>
            {data.modules.map((module) => {
              const inModule = data.actions.filter((one) => one.module === module && matches(one));
              if (!inModule.length) return null;
              const mine = inModule.filter((one) => now.has(one.key)).length;
              const isOpen = open === module || Boolean(words);
              return (
                <Fragment key={module}>
                  <tr className={`border-b border-slate-100 ${isOpen ? "bg-slate-50/60" : "hover:bg-slate-50/60"}`}>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{module}</td>
                    {KINDS.map((kind) => {
                      const of = inModule.filter((one) => one.kind === kind.key);
                      const can = of.filter(settable);
                      const on = of.filter((one) => now.has(one.key)).length;
                      const state = !of.length ? "none" : on === of.length ? "all" : on ? "some" : "off";
                      return (
                        <td key={kind.key} className="px-1 py-2 text-center">
                          {state === "none" ? (
                            <span className="text-slate-200" aria-hidden="true">
                              –
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={!can.length}
                              onClick={() => set(can.map((one) => one.key), state !== "all")}
                              aria-pressed={state === "all" ? true : state === "some" ? "mixed" : false}
                              aria-label={`${kind.label} in ${module} for ${label}: ${state === "all" ? "all" : state === "some" ? `${on} of ${of.length}` : "none"}`}
                              title={`${kind.label}: ${on} of ${of.length}`}
                              className={`mx-auto grid size-9 place-items-center rounded-full transition-colors disabled:cursor-not-allowed ${
                                state === "all"
                                  ? "bg-brand text-white hover:bg-brand-dark"
                                  : state === "some"
                                    ? "border-2 border-brand bg-brand-tint text-brand-dark"
                                    : "border border-slate-200 text-slate-300 hover:border-slate-400 hover:text-slate-500"
                              }`}
                            >
                              <kind.icon size={16} aria-hidden="true" />
                            </button>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2 text-right text-xs text-slate-500 tabular-nums">
                      {mine} of {inModule.length}
                    </td>
                    <td className="pr-3">
                      <button
                        type="button"
                        onClick={() => setOpen(isOpen && !words ? null : module)}
                        aria-expanded={isOpen}
                        aria-label={`${isOpen ? "Close" : "Open"} ${module}'s actions`}
                        className="grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"
                      >
                        {isOpen ? <ChevronDown size={17} aria-hidden="true" /> : <Pencil size={15} aria-hidden="true" />}
                      </button>
                    </td>
                  </tr>
                  {isOpen &&
                    inModule.map((one) => {
                      const on = now.has(one.key);
                      const Icon = KIND_ICON[one.kind];
                      const fixed = one.defaults === null;
                      const locked = one.locked.includes(role) && saved.has(one.key);
                      const moved = !fixed && one.defaults !== null && one.defaults.includes(role) !== on;
                      return (
                        <tr key={one.key} className="border-b border-slate-100 bg-slate-50/60">
                          <td colSpan={8} className="px-4 py-1.5">
                            <label className={`flex items-center gap-3 rounded-lg px-2 py-1.5 ${settable(one) ? "cursor-pointer hover:bg-white" : ""}`}>
                              <input
                                type="checkbox"
                                className="peer sr-only"
                                checked={on}
                                disabled={!settable(one)}
                                onChange={() => set([one.key], !on)}
                              />
                              <span
                                aria-hidden="true"
                                className={`grid size-5 shrink-0 place-items-center rounded-md border peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand ${
                                  on ? "border-brand bg-brand text-white" : "border-slate-300 bg-white text-transparent"
                                } ${settable(one) ? "" : "opacity-50"}`}
                              >
                                <Check size={14} strokeWidth={3} />
                              </span>
                              <Icon size={15} aria-hidden="true" className="shrink-0 text-slate-400" />
                              <span className="min-w-0 flex-1">
                                <span className={`block ${on ? "text-slate-900" : "text-slate-500"}`}>{one.label}</span>
                                <code className="block truncate text-[11px] text-slate-400">{one.code}</code>
                              </span>
                              {moved && <span className="rounded-md bg-warn-tint px-1.5 py-0.5 text-[11px] font-semibold text-warn">Changed</span>}
                              {locked && (
                                <span className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
                                  <Lock size={12} aria-hidden="true" /> The Admin always keeps it
                                </span>
                              )}
                              {fixed && (
                                <span className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
                                  <Lock size={12} aria-hidden="true" /> Decided by the system's rules
                                </span>
                              )}
                            </label>
                          </td>
                        </tr>
                      );
                    })}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {!editable && <p className="text-xs text-slate-500">Only the Admin changes these. You see them as they are.</p>}

      {changed > 0 && (
        <div className="sticky bottom-3 z-30 rounded-2xl border border-slate-200 bg-white/95 shadow-[0_12px_40px_-12px_rgba(15,23,42,0.3)] backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <span className="text-sm text-slate-700">
              <b>{changed}</b> unsaved change{changed === 1 ? "" : "s"} for <b>{label}</b>
            </span>
            <span className="flex gap-2">
              <Button onClick={() => setDraft(null)} className="border border-slate-200 bg-white">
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
        <Dialog title={`Save ${label}'s permissions?`} sub="What changes for everyone with this role, from now on." onClose={() => setReviewing(false)} busy={action.busy}>
          <div className="flex flex-col gap-4 text-sm">
            {changes.gains.length > 0 && (
              <div>
                <p className="font-semibold text-good">Gains {changes.gains.length}</p>
                <ul className="mt-1 list-disc pl-5 text-slate-700">
                  {changes.gains.map((one) => (
                    <li key={one.key}>
                      {one.label} <span className="text-slate-400">· {one.module}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {changes.loses.length > 0 && (
              <div>
                <p className="font-semibold text-bad">Loses {changes.loses.length}</p>
                <ul className="mt-1 list-disc pl-5 text-slate-700">
                  {changes.loses.map((one) => (
                    <li key={one.key}>
                      {one.label} <span className="text-slate-400">· {one.module}</span>
                    </li>
                  ))}
                </ul>
              </div>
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

      {resetting && (
        <Dialog title={`Put ${label} back to the defaults?`} sub="Every action this role was given or lost here goes back to how the system set it." onClose={() => setResetting(false)} busy={action.busy}>
          <div className="flex flex-col gap-4">
            <Problem message={action.problem?.message} />
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <Button onClick={() => setResetting(false)} disabled={action.busy}>
                Cancel
              </Button>
              <Button variant="primary" onClick={() => void backToDefaults()} disabled={action.busy}>
                {action.busy ? "Saving…" : "Back to the defaults"}
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
