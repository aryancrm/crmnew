// The hub's team switch (Aryan, 17 Nov, from Subir Dey's hub page): one row at the top of a lead's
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
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";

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
  // The boxes from the top down to the one picked.
  const chain: OrgMenuUnit[] = [];
  for (let at = picked ? byId.get(picked) : undefined; at; at = at.parentId ? byId.get(at.parentId) : undefined)
    chain.unshift(at);
  const go = (unit: number | null) => {
    const next = new URLSearchParams(params);
    const target = unit === null || unit === root?.id ? null : unit;
    if (target !== picked) for (const key of drop) next.delete(key);
    if (unit === null || unit === root?.id) next.delete("unit");
    else next.set("unit", String(unit));
    navigate(`${location.pathname}${next.size ? `?${next}` : ""}`);
  };
  // One row per level that has teams: the first under the lead (or the company), then under each
  // box picked on the way down. Only the last one shows; the one before it is one press up.
  const rows: { owner: OrgMenuUnit | null; teams: OrgMenuUnit[] }[] = [];
  const first = root ? childrenOf(root.id) : tops;
  if (first.length) rows.push({ owner: root, teams: first });
  for (const box of chain) {
    if (box.id === root?.id) continue;
    const under = childrenOf(box.id);
    if (under.length) rows.push({ owner: box, teams: under });
  }
  const row = rows[rows.length - 1];
  if (!row) return null;
  const top = rows.length === 1;
  // The box above the row's own: where the up button goes (the lead's whole when there is none).
  const above = row.owner?.parentId ? byId.get(row.owner.parentId) : undefined;
  const upTo = above && above.id !== root?.id ? above : null;
  const wholeName = root ? root.name : query.data?.whole ? "The company" : `My ${tops.length} teams`;
  const active = (id: number | null) =>
    id === null ? !picked || picked === root?.id : chain.some((one) => one.id === id);
  const chip = (key: string, label: string, people: number, on: boolean, onClick: () => void) => (
    <button
      key={key}
      type="button"
      onClick={onClick}
      aria-pressed={on}
      // On a phone the row slides sideways (below): the chip that is lit is brought into sight.
      ref={on ? (chipNow) => chipNow?.parentElement?.scrollTo({ left: Math.max(0, chipNow.offsetLeft - 48) }) : undefined}
      className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${on ? "bg-brand text-white shadow-sm" : "text-slate-600 hover:bg-slate-100"}`}
    >
      {label} <span className="ml-0.5 tabular-nums opacity-75">({people})</span>
    </button>
  );
  return (
    // One row on a phone too, sliding sideways (7 Dec: six teams wrapped into six lines there).
    <div className="relative flex items-center gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 sm:flex-wrap sm:overflow-visible" role="group" aria-label="Pick a team">
      {!top && (
        <button
          type="button"
          onClick={() => go(upTo ? upTo.id : null)}
          title={`Back up to ${upTo ? upTo.name : wholeName}`}
          className="shrink-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-slate-600 hover:bg-slate-100"
        >
          ‹ {upTo ? upTo.name : wholeName}
        </button>
      )}
      {top
        ? chip(
            "all",
            // A lead of two teams (Honey: RX Business, MD Telesales): All is both.
            root ? `${wholeLabel} · ${root.name}` : query.data?.whole ? `${wholeLabel} · the company` : `${wholeLabel} · my ${tops.length} teams`,
            // Everyone once: the board's count with no box picked (on the field pages, where an
            // office team is no choice, the teams shown added up as before).
            root?.people ?? (counts && !field ? counts.whole : tops.reduce((sum, one) => sum + one.people, 0)),
            active(null),
            () => go(null),
          )
        : row.owner && chip(`all-${row.owner.id}`, `All of ${row.owner.name}`, row.owner.people, picked === row.owner.id, () => go(row.owner?.id ?? null))}
      {row.teams.map((team) => chip(String(team.id), team.lead ? `${team.name} · ${team.lead}` : team.name, team.people, active(team.id) && !(!top && picked === row.owner?.id), () => go(team.id)))}
    </div>
  );
}
