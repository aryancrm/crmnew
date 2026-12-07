// The hub's team switch (Aryan, 17 Nov, from Subir Dey's hub page; a dropdown since 5 Dec, when its
// chips had grown to three rows): at the top of a lead's
// team page — All · each team under them, by its lead ("B2B Telesales · Jessa Domino") — and one
// press turns the whole page to that team. Read from the chart (the same boxes as the sidebar),
// kept in the address (?unit=), so the dates and the rest of the page stay as they were. On every
// lead page (Aryan, 19 Nov): My team, Scorecards, Targets, Sales performance, Collections, Team
// orders, Calls, Visits, Who's working; a lead of two teams has both, "All" both together.
// One row, always (Aryan, 7 Dec, on the CEO's HOSP page: "so many made on top, another row under
// it, and only then the data"): the teams of the box picked (a team with none of its own stays in
// its own row, lit), and a first button back up to the box above. It showed a row for every level
// on the way down: the whole company, then Hospital Division's, then HOSP's.

import type { OrgMenuUnit } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { Search, Users } from "lucide-react";
import { useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { Choice, Dropdown } from "../popover";

/** The box picked on the team switch (?unit=), to send with the page's own reads: the server
 *  counts that box and every box under it (org/scope.ts). */
export function useTeamUnit(): string | null {
  const [params] = useSearchParams();
  return params.get("unit");
}

/** A read's address with the box picked on the team switch added. */
export function withUnit(path: string, unit: string | null): string {
  if (!unit) return path;
  return `${path}${path.includes("?") ? "&" : "?"}unit=${encodeURIComponent(unit)}`;
}

/** The name of the box picked on the team switch, null when none is (or it isn't one of mine):
 *  for a page's own words ("HOSP", not "the whole company", 7 Dec). */
export function useTeamUnitName(): string | null {
  const unit = useTeamUnit();
  const menu = useQuery({
    queryKey: ["org", "menu"],
    queryFn: () => api<{ units: OrgMenuUnit[]; whole?: boolean }>("/api/org/menu"),
    staleTime: 5 * 60_000,
    enabled: Boolean(unit),
  });
  return unit ? (menu.data?.units.find((one) => String(one.id) === unit)?.name ?? null) : null;
}

/** Who leads the box above the one picked (its head or team lead), for a box with no lead seat of
 *  its own ("HOSP · under Vanessa Escalderon", as the sales chain says it). */
export function useLeadAbove(): string | null {
  const unit = useTeamUnit();
  const menu = useQuery({
    queryKey: ["org", "menu"],
    queryFn: () => api<{ units: OrgMenuUnit[]; whole?: boolean }>("/api/org/menu"),
    staleTime: 5 * 60_000,
    enabled: Boolean(unit),
  });
  const units = menu.data?.units ?? [];
  let at = units.find((one) => String(one.id) === unit);
  while (at?.parentId) {
    at = units.find((one) => one.id === at?.parentId);
    if (at?.lead) return at.lead;
  }
  return null;
}

/** drop: what the page picked within the team that another team can't keep (28 Nov: Business
 *  orders' Division and one person's orders), cleared when the team changes. */
export function TeamSwitch({ wholeLabel = "All", field = false, drop = [] }: { wholeLabel?: string; field?: boolean; drop?: string[] }) {
  const query = useQuery({
    queryKey: ["org", "menu"],
    queryFn: () => api<{ units: OrgMenuUnit[]; whole?: boolean }>("/api/org/menu"),
    staleTime: 5 * 60_000,
  });
  // Each box's people as the team board counts them when it is picked, someone in two seats once,
  // and All's the board's own (29 Nov: "All · my 2 teams (15)" beside Whole business's "14 people").
  const counts = useQuery({
    queryKey: ["team", "switch-people"],
    queryFn: () => api<{ whole: number; units: { id: number; people: number }[] }>("/api/team/switch-people"),
    staleTime: 5 * 60_000,
  }).data;
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  // On the field pages an office team (MD Telesales' Online desk) is no choice: it has no field (PLAN 32).
  const counted = new Map((counts?.units ?? []).map((one) => [one.id, one.people]));
  const units = (query.data?.units ?? [])
    .filter((one) => !(field && one.office))
    .map((one) => ({ ...one, people: counted.get(one.id) ?? one.people }));
  if (units.length < 2) return null;
  const picked = Number(params.get("unit")) || null;
  const byId = new Map(units.map((one) => [one.id, one]));
  const childrenOf = (id: number | null) =>
    units.filter((one) => (id === null ? one.level === 0 : one.parentId === id && one.level > 0));
  const tops = childrenOf(null);
  // A lead with one box: All is that box, its teams the first row. The CEO: All is the company.
  const root = tops.length === 1 ? (tops[0] as OrgMenuUnit) : null;
  const go = (unit: number | null) => {
    const next = new URLSearchParams(params);
    const target = unit === null || unit === root?.id ? null : unit;
    if (target !== picked) for (const key of drop) next.delete(key);
    if (unit === null || unit === root?.id) next.delete("unit");
    else next.set("unit", String(unit));
    navigate(`${location.pathname}${next.size ? `?${next}` : ""}`);
  };
  // Every box under the lead (or the company), top down, each under its parent: one list.
  const list: { unit: OrgMenuUnit; depth: number }[] = [];
  const walk = (parent: number | null, depth: number) => {
    for (const one of parent === null ? tops : childrenOf(parent)) {
      list.push({ unit: one, depth });
      walk(one.id, depth + 1);
    }
  };
  walk(root ? root.id : null, 0);
  const allLabel = root
    ? `${wholeLabel} · ${root.name}`
    : query.data?.whole
      ? `${wholeLabel} · the company`
      : `${wholeLabel} · my ${tops.length} teams`;
  // Everyone once: the board's count with no box picked (on the field pages, where an office team is
  // no choice, the teams shown added up as before).
  const allPeople = root?.people ?? (counts && !field ? counts.whole : tops.reduce((sum, one) => sum + one.people, 0));
  const current = picked && picked !== root?.id ? byId.get(picked) : null;
  return (
    <Dropdown
      icon={<Users />}
      label="Team"
      value={
        <>
          {current ? current.name : allLabel}{" "}
          <span className="font-normal tabular-nums text-slate-400">({current ? current.people : allPeople})</span>
        </>
      }
    >
      {(close) => (
        <TeamList
          all={{ label: allLabel, people: allPeople, picked: !current }}
          list={list}
          picked={current?.id ?? null}
          onPick={(id) => {
            close();
            go(id);
          }}
        />
      )}
    </Dropdown>
  );
}

/** The dropdown's list: All first, then each team under its parent, a search when it is long. */
function TeamList({
  all,
  list,
  picked,
  onPick,
}: {
  all: { label: string; people: number; picked: boolean };
  list: { unit: OrgMenuUnit; depth: number }[];
  picked: number | null;
  onPick: (id: number | null) => void;
}) {
  const [q, setQ] = useState("");
  const words = q.trim().toLowerCase();
  const shown = words
    ? list.filter(({ unit }) => `${unit.name} ${unit.lead ?? ""}`.toLowerCase().includes(words))
    : list;
  return (
    <div role="listbox" aria-label="Pick a team">
      {list.length > 8 && (
        <div className="relative mb-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-slate-400" />
          <input
            autoFocus
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder="Find a team or its lead"
            aria-label="Find a team"
            className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 pr-2 pl-8 text-[13px] outline-none focus:border-brand focus:bg-white"
          />
        </div>
      )}
      <div className="max-h-80 overflow-y-auto">
        {!words && (
          <Choice picked={all.picked} onPick={() => onPick(null)} aside={all.people}>
            {all.label}
          </Choice>
        )}
        {shown.map(({ unit, depth }) => (
          <Choice
            key={unit.id}
            picked={picked === unit.id}
            onPick={() => onPick(unit.id)}
            aside={unit.people}
            indent={words ? 0 : depth}
          >
            {unit.name}
            {unit.lead && <span className="font-normal text-slate-400"> · {unit.lead}</span>}
          </Choice>
        ))}
        {words && !shown.length && <p className="px-3 py-2 text-[13px] text-slate-500">No team by that name.</p>}
      </div>
    </div>
  );
}
