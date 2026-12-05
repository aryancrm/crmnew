// The permission grid (5 Dec 2026): a module per row with its five kinds (View, Create, Edit,
// Delete, Approve). An icon switches that kind on or off for the whole module; ✎ opens the module
// to tick each permission. Used by the permission set editor; read-only for presets and readers.

import type { AccessKindName } from "@2mg/api/types";
import { BadgeCheck, Check, ChevronDown, Eye, Lock, type LucideIcon, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Fragment, useState } from "react";

export const KINDS: { key: AccessKindName; label: string; icon: LucideIcon }[] = [
  { key: "view", label: "View", icon: Eye },
  { key: "create", label: "Create", icon: Plus },
  { key: "edit", label: "Edit", icon: Pencil },
  { key: "delete", label: "Delete", icon: Trash2 },
  { key: "approve", label: "Approve", icon: BadgeCheck },
];
const KIND_ICON = Object.fromEntries(KINDS.map((one) => [one.key, one.icon])) as Record<AccessKindName, LucideIcon>;

export type GridPermission = { code: string; label: string; module: string; kind: AccessKindName; fixed: boolean };

export function SetGrid({
  modules,
  permissions,
  held,
  locked = [],
  editable,
  onChange,
  what,
}: {
  modules: string[];
  permissions: GridPermission[];
  held: Set<string>;
  locked?: string[];
  editable: boolean;
  onChange: (next: Set<string>) => void;
  /** Whose grid, for the buttons' names ("Finance: own permissions"). */
  what: string;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [find, setFind] = useState("");
  const words = find.trim().toLowerCase();
  const matches = (one: GridPermission) => !words || `${one.label} ${one.module} ${one.code}`.toLowerCase().includes(words);
  const settable = (one: GridPermission) => editable && !one.fixed && !(locked.includes(one.code) && held.has(one.code));
  const set = (codes: string[], on: boolean) => {
    const next = new Set(held);
    for (const code of codes) on ? next.add(code) : next.delete(code);
    onChange(next);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="relative w-full max-w-xs">
          <Search size={15} aria-hidden="true" className="absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
          <input
            value={find}
            onChange={(event) => setFind(event.target.value)}
            placeholder="Find a permission, module or code"
            aria-label="Find a permission, module or code"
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
                <th key={one.key} className="w-20 px-1 py-3 text-center">
                  {one.label}
                </th>
              ))}
              <th className="w-28 px-3 py-3 text-right">Permissions</th>
              <th className="w-12" />
            </tr>
          </thead>
          <tbody>
            {modules.map((module) => {
              const inModule = permissions.filter((one) => one.module === module && matches(one));
              if (!inModule.length) return null;
              const mine = inModule.filter((one) => held.has(one.code)).length;
              const isOpen = open === module || Boolean(words);
              return (
                <Fragment key={module}>
                  <tr className={`border-b border-slate-100 ${isOpen ? "bg-slate-50/60" : "hover:bg-slate-50/60"}`}>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{module}</td>
                    {KINDS.map((kind) => {
                      const of = inModule.filter((one) => one.kind === kind.key && !one.fixed);
                      const can = of.filter(settable);
                      const on = of.filter((one) => held.has(one.code)).length;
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
                              onClick={() => set(can.map((one) => one.code), state !== "all")}
                              aria-pressed={state === "all" ? true : state === "some" ? "mixed" : false}
                              aria-label={`${kind.label} in ${module} for ${what}: ${state === "all" ? "all" : state === "some" ? `${on} of ${of.length}` : "none"}`}
                              title={`${kind.label}: ${on} of ${of.length}`}
                              className={`mx-auto grid size-9 place-items-center rounded-full transition-colors disabled:cursor-default ${
                                state === "all"
                                  ? "bg-brand text-white enabled:hover:bg-brand-dark"
                                  : state === "some"
                                    ? "border-2 border-brand bg-brand-tint text-brand-dark"
                                    : "border border-slate-200 text-slate-300 enabled:hover:border-slate-400 enabled:hover:text-slate-500"
                              }`}
                            >
                              <kind.icon size={16} aria-hidden="true" />
                            </button>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2 text-right text-xs text-slate-500 tabular-nums">
                      {mine} of {inModule.filter((one) => !one.fixed).length}
                    </td>
                    <td className="pr-3">
                      <button
                        type="button"
                        onClick={() => setOpen(isOpen && !words ? null : module)}
                        aria-expanded={isOpen}
                        aria-label={`${isOpen ? "Close" : "Open"} ${module}'s permissions`}
                        className="grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"
                      >
                        {isOpen ? <ChevronDown size={17} aria-hidden="true" /> : <Pencil size={15} aria-hidden="true" />}
                      </button>
                    </td>
                  </tr>
                  {isOpen &&
                    inModule.map((one) => {
                      const on = held.has(one.code);
                      const Icon = KIND_ICON[one.kind];
                      return (
                        <tr key={one.code} className="border-b border-slate-100 bg-slate-50/60">
                          <td colSpan={8} className="px-4 py-1.5">
                            <label className={`flex items-center gap-3 rounded-lg px-2 py-1.5 ${settable(one) ? "cursor-pointer hover:bg-white" : ""}`}>
                              <input type="checkbox" className="peer sr-only" checked={on} disabled={!settable(one)} onChange={() => set([one.code], !on)} />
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
                              {locked.includes(one.code) && held.has(one.code) && (
                                <span className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
                                  <Lock size={12} aria-hidden="true" /> The Admin always keeps it
                                </span>
                              )}
                              {one.fixed && (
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
    </div>
  );
}
