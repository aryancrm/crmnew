// Marketing activities: the Admin's settings. The departments a request is charged to (and the teams
// tied to each, whose people get it filled in), and the approval line: one for everyone, and a team's
// own where it differs.

import { LEVELS, type Level, type MaSettings, STEP_KINDS, type StepKind } from "@2mg/api/marketing";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { Button, Dialog, Field, PageHead, PageState, Panel, Pill, Problem, useAction } from "../ui";

export function MarketingSettings() {
  const query = useQuery({ queryKey: ["marketing", "settings"], queryFn: () => api<MaSettings>("/api/marketing/settings") });
  const [department, setDepartment] = useState<MaSettings["departments"][number] | "new" | null>(null);
  const [route, setRoute] = useState<string | null>(null);
  const data = query.data;
  if (!data) return <PageState query={query} what="the settings" />;
  const routeOf = (scope: string) => data.routes.find((one) => one.scope === scope);
  const unitsWithout = data.units.filter((one) => !routeOf(`unit:${one.id}`));
  return (
    <div className="mx-auto max-w-5xl">
      <PageHead
        title="Marketing activities: settings"
        sub="The departments a request is charged to, and who approves it."
        actions={
          <Link to="/marketing" className="font-semibold text-slate-700 hover:bg-slate-100">
            All requests
          </Link>
        }
      />
      <div className="flex flex-col gap-4">
        <Panel
          title="Approval lines"
          actions={
            unitsWithout.length > 0 && (
              <select
                aria-label="Give a team its own approval line"
                className="field h-8 w-56 text-sm"
                value=""
                onChange={(event) => event.target.value && setRoute(event.target.value)}
              >
                <option value="">Give a team its own line…</option>
                {unitsWithout.map((one) => (
                  <option key={one.id} value={`unit:${one.id}`}>
                    {one.name}
                  </option>
                ))}
              </select>
            )
          }
        >
          <ul className="divide-y divide-slate-100">
            {data.routes.map((one) => (
              <li key={one.scope} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900">{one.scope === "*" ? "Everyone (unless their team has its own)" : one.scopeName}</div>
                  <ol className="mt-1 flex flex-wrap items-center gap-1.5 text-[13px] text-slate-600">
                    {one.steps.map((step, index) => (
                      <li key={step.n} className="flex items-center gap-1.5">
                        {index > 0 && <span className="text-slate-300">→</span>}
                        <span className="font-medium text-slate-800">{step.label}</span>
                        {step.person && <span className="text-slate-500">({step.person})</span>}
                        {step.appliesTo && <Pill>{step.appliesTo.map((level) => LEVELS[level]).join(", ")} only</Pill>}
                      </li>
                    ))}
                    <li className="flex items-center gap-1.5">
                      <span className="text-slate-300">→</span>
                      <span>Finance</span>
                    </li>
                  </ol>
                </div>
                <Button small onClick={() => setRoute(one.scope)}>
                  <Pencil size={14} aria-hidden="true" /> Change
                </Button>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel
          title="Departments"
          count={data.departments.length}
          actions={
            <Button small onClick={() => setDepartment("new")}>
              <Plus size={14} aria-hidden="true" /> Add a department
            </Button>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="border-b border-slate-100 text-left text-xs font-semibold text-slate-500">
                <tr>
                  <th scope="col" className="px-4 py-2">Department</th>
                  <th scope="col" className="px-4 py-2">Teams tied to it</th>
                  <th scope="col" className="px-4 py-2">Commitment</th>
                  <th scope="col" className="px-4 py-2">
                    <span className="sr-only">Change</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.departments.map((one) => (
                  <tr key={one.id} className={one.active ? "" : "text-slate-400"}>
                    <td className="px-4 py-2.5 font-medium">
                      {one.name} {!one.active && <Pill>Off</Pill>}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{one.units.map((unit) => unit.name).join(", ") || "—"}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">{one.commitmentMonths} months</td>
                    <td className="px-4 py-2.5 text-right">
                      <Button small onClick={() => setDepartment(one)}>
                        Change
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
      {department && <DepartmentDialog data={data} department={department === "new" ? null : department} onClose={() => setDepartment(null)} />}
      {route && <RouteDialog data={data} scope={route} onClose={() => setRoute(null)} />}
    </div>
  );
}

function DepartmentDialog({
  data,
  department,
  onClose,
}: {
  data: MaSettings;
  department: MaSettings["departments"][number] | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { busy, run, at, general } = useAction();
  const [name, setName] = useState(department?.name ?? "");
  const [active, setActive] = useState(department?.active ?? true);
  const [months, setMonths] = useState(String(department?.commitmentMonths ?? 3));
  const [units, setUnits] = useState<number[]>(department?.units.map((one) => one.id) ?? []);
  const elsewhere = new Map(
    data.departments.filter((one) => one.id !== department?.id).flatMap((one) => one.units.map((unit) => [unit.id, one.name] as const)),
  );
  return (
    <Dialog title={department ? `Change ${department.name}` : "Add a department"} onClose={onClose} busy={busy}>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_9rem]">
        <Field label="Name" error={at("name")}>
          {(props) => <input {...props} className="field" value={name} onChange={(event) => setName(event.target.value)} />}
        </Field>
        <Field label="Commitment (months)" error={at("commitmentMonths")}>
          {(props) => <input {...props} className="field" inputMode="numeric" value={months} onChange={(event) => setMonths(event.target.value.replace(/\D/g, ""))} />}
        </Field>
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" className="accent-brand" checked={active} onChange={(event) => setActive(event.target.checked)} />
        In use (off: no new request can pick it)
      </label>
      <fieldset className="mt-4">
        <legend className="mb-1.5 text-xs font-semibold text-slate-600">Teams whose requests go to it (filled in for them)</legend>
        <div className="grid max-h-64 gap-1 overflow-y-auto rounded-xl border border-slate-200 p-2 sm:grid-cols-2">
          {data.units.map((one) => (
            <label key={one.id} className="flex items-center gap-2 rounded-lg px-2 py-1 text-sm hover:bg-slate-50">
              <input
                type="checkbox"
                className="accent-brand"
                checked={units.includes(one.id)}
                onChange={(event) => setUnits((now) => (event.target.checked ? [...now, one.id] : now.filter((id) => id !== one.id)))}
              />
              <span className="min-w-0 truncate">{one.name}</span>
              {elsewhere.has(one.id) && !units.includes(one.id) && <span className="ml-auto shrink-0 text-xs text-slate-400">{elsewhere.get(one.id)}</span>}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-3">
        <Problem message={general(["name", "commitmentMonths"])} />
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="primary"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await api("/api/marketing/settings/departments", {
                body: { id: department?.id ?? null, name, active, commitmentMonths: Number(months) || 0, unitIds: units },
              });
              await queryClient.invalidateQueries({ queryKey: ["marketing"] });
              onClose();
            })
          }
        >
          Save
        </Button>
      </div>
    </Dialog>
  );
}

type StepDraft = { key: number; label: string; kind: StepKind; personId: number | null; appliesTo: Level[] };

function RouteDialog({ data, scope, onClose }: { data: MaSettings; scope: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { busy, run, problem } = useAction();
  const existing = data.routes.find((one) => one.scope === scope);
  const name = scope === "*" ? "Everyone" : (existing?.scopeName ?? data.units.find((one) => `unit:${one.id}` === scope)?.name ?? "The team");
  const start = existing ?? data.routes.find((one) => one.scope === "*");
  const [steps, setSteps] = useState<StepDraft[]>(
    (start?.steps ?? []).map((one, index) => ({ key: index + 1, label: one.label, kind: one.kind, personId: one.personId, appliesTo: one.appliesTo ?? [] })),
  );
  const change = (key: number, patch: Partial<StepDraft>) => setSteps((now) => now.map((one) => (one.key === key ? { ...one, ...patch } : one)));
  const move = (index: number, by: number) =>
    setSteps((now) => {
      const next = [...now];
      const [one] = next.splice(index, 1);
      if (one) next.splice(index + by, 0, one);
      return next;
    });
  const save = (list: StepDraft[]) =>
    run(async () => {
      await api("/api/marketing/settings/routes", {
        body: {
          scope,
          steps: list.map((one) => ({ label: one.label, kind: one.kind, personId: one.kind === "person" ? one.personId : null, appliesTo: one.appliesTo.length ? one.appliesTo : null })),
        },
      });
      await queryClient.invalidateQueries({ queryKey: ["marketing"] });
      onClose();
    });
  return (
    <Dialog wide title={`Approval line: ${name}`} sub="In order. A step is skipped when nobody fits it, or the approver is the requester." onClose={onClose} busy={busy}>
      <ol className="flex flex-col gap-2">
        {steps.map((one, index) => (
          <li key={one.key} className="rounded-xl border border-slate-200 p-3">
            <div className="grid items-end gap-2 sm:grid-cols-[2rem_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
              <span className="grid size-8 place-items-center rounded-full bg-slate-100 text-sm font-semibold text-slate-600">{index + 1}</span>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">Step</span>
                <input className="field" value={one.label} onChange={(event) => change(one.key, { label: event.target.value })} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-slate-600">Who approves</span>
                <select className="field" value={one.kind} onChange={(event) => change(one.key, { kind: event.target.value as StepKind })}>
                  {(Object.entries(STEP_KINDS) as [StepKind, string][]).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {one.kind === "person" ? (
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-slate-600">The person</span>
                  <select className="field" value={one.personId ?? ""} onChange={(event) => change(one.key, { personId: Number(event.target.value) || null })}>
                    <option value="">Choose…</option>
                    {data.people.map((person) => (
                      <option key={person.id} value={person.id}>
                        {person.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <span />
              )}
              <div className="flex gap-1">
                <Button small aria-label="Move up" disabled={index === 0} onClick={() => move(index, -1)}>
                  <ArrowUp size={14} aria-hidden="true" />
                </Button>
                <Button small aria-label="Move down" disabled={index === steps.length - 1} onClick={() => move(index, 1)}>
                  <ArrowDown size={14} aria-hidden="true" />
                </Button>
                <Button small variant="danger" aria-label="Remove the step" onClick={() => setSteps((now) => now.filter((step) => step.key !== one.key))}>
                  <Trash2 size={14} aria-hidden="true" />
                </Button>
              </div>
            </div>
            <fieldset className="mt-2 flex flex-wrap items-center gap-3 pl-0 text-[13px] text-slate-600 sm:pl-10">
              <legend className="sr-only">Only for requests from</legend>
              <span>Only for requests from:</span>
              {(Object.entries(LEVELS) as [Level, string][]).map(([key, label]) => (
                <label key={key} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    className="accent-brand"
                    checked={one.appliesTo.includes(key)}
                    onChange={(event) =>
                      change(one.key, { appliesTo: event.target.checked ? [...one.appliesTo, key] : one.appliesTo.filter((level) => level !== key) })
                    }
                  />
                  {label}
                </label>
              ))}
              <span className="text-slate-400">(none ticked: everyone)</span>
            </fieldset>
          </li>
        ))}
      </ol>
      <Button
        small
        className="mt-2"
        disabled={steps.length >= 8}
        onClick={() => setSteps((now) => [...now, { key: Math.max(0, ...now.map((step) => step.key)) + 1, label: "", kind: "management", personId: null, appliesTo: [] }])}
      >
        <Plus size={14} aria-hidden="true" /> Add a step
      </Button>
      <div className="mt-3">
        <Problem message={problem?.message} />
      </div>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        {scope !== "*" && existing && (
          <Button variant="danger" className="mr-auto" disabled={busy} onClick={() => void save([])}>
            Use the line for everyone
          </Button>
        )}
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={busy || steps.length === 0} onClick={() => void save(steps)}>
          Save
        </Button>
      </div>
    </Dialog>
  );
}
