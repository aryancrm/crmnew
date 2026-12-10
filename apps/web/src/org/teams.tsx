// Teams & people: the company as boxes and seats, for the CEO and the Admin. On the left the tree
// (the company, its businesses and lines, their teams, the departments), on the right the box
// picked: its seats by the work they do, who sits in each (or "Vacant"), whom each reports to,
// its area, and Add buttons for each kind of work. A seat stays when its person leaves; the next
// person who sits in it finds its customers and orders.

import type { OrgHolder, OrgLogin, OrgSeat, OrgTree, OrgUnit, Role } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  ChevronRight,
  Ellipsis,
  ShieldOff,
  Eye,
  FolderTree,
  KeyRound,
  Plus,
  Search,
  UserMinus,
  UserPlus,
  Users,
} from "lucide-react";
import { createContext, type ReactNode, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import { ResetTwoStep } from "../account/two-step";
import { AreasTab } from "./areas-requests";
import { SalesTreePage } from "../company/sales-tree";
import {
  AddPersonDialog,
  CoverDialog,
  LeaveDialog,
  LoginCard,
  lineUp,
  SeatDialog,
  UnitDialog,
  WORK,
  WORK_ORDER,
} from "./dialogs";
import { lookAs } from "../shell";
import { Notice } from "../notice";
import { Button, CARD, PageHead, PageState, Problem, Tabs, useAction } from "../ui";
import { NoResults } from "../no-results";
import { NewJoinerDialog } from "../hr/people";
import { seatPlace } from "../team/hq-name";

const KIND_WORD: Record<OrgUnit["kind"], string> = {
  company: "Company",
  business: "Business",
  line: "Business line",
  team: "Team",
  department: "Department",
};

/** Which work an Add button offers first in a box of this kind. */
const ADD_FOR: Record<OrgUnit["kind"], Role[]> = {
  company: ["management", "finance", "dispatch", "inventory", "hr", "admin"],
  business: ["team_lead", "medrep"],
  line: ["team_lead", "medrep"],
  team: ["medrep", "team_lead"],
  department: ["finance", "dispatch", "inventory", "management"],
};

export type Pop =
  | { kind: "add"; unit: OrgUnit; module?: Role; seat?: OrgSeat; title?: string; reportsTo?: number }
  | { kind: "seat"; unit: OrgUnit; seat?: OrgSeat; module?: Role }
  | { kind: "cover"; seat: OrgSeat }
  | { kind: "leave"; holder: OrgHolder }
  | { kind: "unit"; parent?: OrgUnit; unit?: OrgUnit; team?: boolean }
  | { kind: "twoStep"; holder: { personId: number; name: string } }
  | { kind: "login"; name: string; login: OrgLogin }
  | { kind: "joiner"; seatId: number };

const fmtDay = (day: string) =>
  new Date(`${day}T00:00:00`).toLocaleDateString("en-PH", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

export function OrgPage() {
  const query = useQuery({ queryKey: ["org"], queryFn: () => api<OrgTree>("/api/org") });
  if (!query.data) return <PageState query={query} what="the company's teams" />;
  return <Org tree={query.data} />;
}

/** What is being dragged on HR's org chart (docs/PLAN.md 34): a seat (with its person, customers and
 *  orders) or a whole team onto a team, or a person onto a vacant seat. */
type Dragged =
  | { kind: "seat"; id: number; label: string; from: number }
  | { kind: "unit"; id: number; label: string; from: number | null }
  | { kind: "person"; id: number; label: string };
const DRAG_TYPE = "application/x-org-move";
/** A drop waiting for its yes: onto a team, or a person onto a vacant seat. */
type Drop = { item: Dragged; to: OrgUnit; seat?: OrgSeat };

/** Whether the one looking may change the chart (HR; the Admin through HR's account): the CEO and
 *  the Admin look only, and see no button the server would refuse (7 Dec). */
const ChangeContext = createContext(true);

/** The page's dragging, for the rows deep inside it: off unless the chart is HR's to change. */
const DragContext = createContext<{ on: boolean; drop: (drop: Drop) => void }>({ on: false, drop: () => undefined });
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());

function Org({ tree }: { tree: OrgTree }) {
  const [params, setParams] = useSearchParams();
  const [pop, setPop] = useState<Pop | null>(null);
  // A drop asks first: "Move Fritzie into CLIDP?" (Aryan, 18 Nov: drag a person to any team; their
  // work follows the team's channel).
  const [pending, setPending] = useState<Drop | null>(null);
  const [moveDay, setMoveDay] = useState(today());
  const [moveWhy, setMoveWhy] = useState("");
  const [keepOld, setKeepOld] = useState(false);
  // A move just made, undone with one press for a few seconds.
  const [undo, setUndo] = useState<{ said: string; run: () => Promise<unknown> } | null>(null);
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), 10_000);
    return () => clearTimeout(timer);
  }, [undo]);
  const moveAction = useAction();
  const moveQueries = useQueryClient();
  const canDrag = tree.can.change;
  const ask = (drop: Drop) => {
    // A person is dropped on a vacant seat only; a team never under itself.
    if (drop.item.kind === "person" && (!drop.seat || drop.seat.holder)) return;
    if (drop.item.kind === "unit" && (drop.item.id === drop.to.id || drop.item.from === drop.to.id)) return;
    if (drop.item.kind === "seat" && drop.item.from === drop.to.id) return;
    setMoveDay(today());
    setMoveWhy("");
    setKeepOld(false);
    moveAction.run(async () => undefined);
    setPending(drop);
  };
  const root = tree.units.find((unit) => unit.kind === "company") ?? tree.units[0];
  const picked = tree.units.find((unit) => String(unit.id) === params.get("unit")) ?? root;
  const q = params.get("q") ?? "";
  // The chart first (Aryan, 17 Nov: "as a chart"); the teams list stays a tab away.
  const tab =
    (["seats", "teams", "areas"] as const).find((one) => one === params.get("tab")) ??
    "chart";
  // Who approves what is its own page, the CEO's (1 Dec); its old tab address leads there.
  const oldApprovers = params.get("tab") === "approvers";
  const set = (next: Record<string, string | null>) =>
    setParams(
      (now) => {
        const out = new URLSearchParams(now);
        for (const [key, value] of Object.entries(next))
          value ? out.set(key, value) : out.delete(key);
        return out;
      },
      { replace: true },
    );

  const children = useMemo(() => {
    const map = new Map<number, OrgUnit[]>();
    for (const unit of tree.units) {
      if (unit.parentId === null) continue;
      map.set(unit.parentId, [...(map.get(unit.parentId) ?? []), unit]);
    }
    for (const list of map.values()) list.sort((a, b) => a.sort - b.sort || a.id - b.id);
    return map;
  }, [tree.units]);
  /** People and empty seats in a box and every box under it. */
  const totals = useMemo(() => {
    const memo = new Map<number, { people: number; vacant: number }>();
    const walk = (unit: OrgUnit): { people: number; vacant: number } => {
      const known = memo.get(unit.id);
      if (known) return known;
      const own = {
        people: unit.seats.filter((seat) => seat.holder).length,
        vacant: unit.seats.filter((seat) => !seat.holder).length,
      };
      for (const child of children.get(unit.id) ?? []) {
        const sub = walk(child);
        own.people += sub.people;
        own.vacant += sub.vacant;
      }
      memo.set(unit.id, own);
      return own;
    };
    for (const unit of tree.units) walk(unit);
    return memo;
  }, [tree.units, children]);

  const seats = tree.units.flatMap((unit) => unit.seats);
  const people = new Set(seats.flatMap((seat) => (seat.holder ? [seat.holder.personId] : []))).size;
  const vacant = seats.filter((seat) => !seat.holder).length;
  const covering = seats.filter((seat) => seat.acting).length;
  if (oldApprovers) return <Navigate to="/approvers" replace />;

  const onlySeats = params.get("only") === "empty" ? "empty" : params.get("only") === "filled" ? "filled" : "all";
  return (
    <ChangeContext.Provider value={tree.can.change}>
    <div className="flex flex-col gap-4">
      <PageHead
        title="Org chart"
        sub="Every job is a seat in a team; its customers and orders stay with the seat."
        actions={
          // The chart has its own search.
          tab !== "chart" && (
          <label className="relative flex items-center">
            <Search size={16} className="pointer-events-none absolute left-3 text-slate-400" />
            <input
              value={q}
              onChange={(event) => set({ q: event.target.value || null })}
              placeholder="Find a person, area or job"
              className="h-10 w-72 max-w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-sm focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 focus:outline-none"
            />
          </label>
          )
        }
      >
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Figure label="People" value={people} />
          <Figure label="Empty seats" value={vacant} tone={vacant ? "amber" : undefined} onClick={() => set({ tab: "seats", only: "empty", q: null })} />
          <Figure label="Covering a seat" value={covering} tone={covering ? "sky" : undefined} />
          <Figure
            label="Signed in, no seat"
            value={tree.unplaced.length}
            tone={tree.unplaced.length ? "amber" : undefined}
          />
        </div>
      </PageHead>

      {/* The same tabs as every list (4 Dec 2026), not a style of their own. */}
      <div className="flex">
        <Tabs
          value={tab as "chart" | "seats" | "teams" | "areas"}
          onChange={(key) => set({ tab: key === "chart" ? null : key })}
          tabs={[
            { key: "chart", label: "Chart" },
            { key: "seats", label: "All seats", count: seats.length },
            { key: "teams", label: "Teams" },
            { key: "areas", label: "Areas", count: tree.areas.length },
          ]}
        />
      </div>
      {pending && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm">
          <span className="min-w-0 flex-1">
            {pending.item.kind === "person" ? (
              <>
                Put <b>{pending.item.label}</b> in <b>{pending.seat?.title}</b> ({pending.to.name})?{" "}
                <span className="text-slate-600">Their work, team and boss follow the seat from that day; what they sold stays with their old seat.</span>
              </>
            ) : (
              <>
                Move <b>{pending.item.label}</b> {pending.item.kind === "seat" ? "into" : "under"} <b>{pending.to.name}</b>?{" "}
                <span className="text-slate-600">
                  {pending.item.kind === "seat" ? "The seat keeps its person, customers and orders; its work follows the team's channel." : "The team moves with all its seats and people."}
                </span>
              </>
            )}
            {moveAction.problem && <span className="block text-rose-700">{moveAction.problem.message}</span>}
          </span>
          {pending.item.kind === "person" && (
            <span className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                From
                <input type="date" value={moveDay} onChange={(event) => setMoveDay(event.target.value)} className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs" />
              </label>
              <input
                aria-label="Why (transfer, promotion, handover…)"
                value={moveWhy}
                onChange={(event) => setMoveWhy(event.target.value)}
                placeholder="Why: transfer, promotion, handover…"
                className="h-8 w-56 rounded-lg border border-slate-300 bg-white px-2 text-xs"
              />
              <label className="flex items-center gap-1.5 text-xs text-slate-700">
                <input type="checkbox" checked={keepOld} onChange={(event) => setKeepOld(event.target.checked)} />
                Keep their old seat too
              </label>
            </span>
          )}
          <Button
            variant="primary"
            small
            disabled={moveAction.busy}
            onClick={() =>
              void moveAction.run(async () => {
                const { item, to, seat } = pending;
                if (item.kind === "person" && seat) {
                  await api(`/api/org/seats/${seat.id}/fill`, {
                    body: { personId: item.id, keepOther: keepOld, reason: moveWhy.trim() || null, startsOn: moveDay || null },
                  });
                } else if (item.kind === "seat") {
                  await api(`/api/org/seats/${item.id}`, { method: "PATCH", body: { unitId: to.id } });
                  setUndo({
                    said: `${item.label} moved into ${to.name}.`,
                    run: () => api(`/api/org/seats/${item.id}`, { method: "PATCH", body: { unitId: item.from } }),
                  });
                } else if (item.kind === "unit") {
                  await api(`/api/org/units/${item.id}`, { method: "PATCH", body: { parentId: to.id } });
                  if (item.from !== null)
                    setUndo({
                      said: `${item.label} moved under ${to.name}.`,
                      run: () => api(`/api/org/units/${item.id}`, { method: "PATCH", body: { parentId: item.from } }),
                    });
                }
                await moveQueries.invalidateQueries();
                setPending(null);
                set({ unit: String(to.id) });
              })
            }
          >
            {pending.item.kind === "person" ? "Put them there" : "Move"}
          </Button>
          <Button small onClick={() => setPending(null)}>
            Cancel
          </Button>
        </div>
      )}
      {undo && !pending && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm shadow-sm">
          <span className="min-w-0 flex-1">{undo.said}</span>
          <Button
            small
            disabled={moveAction.busy}
            onClick={() =>
              void moveAction.run(async () => {
                await undo.run();
                setUndo(null);
                await moveQueries.invalidateQueries();
              })
            }
          >
            Undo
          </Button>
        </div>
      )}
      {/* The Company tree's design (1 Dec): tree or org chart, zoom, fit; "Edit positions" changes it. */}
      {tab === "chart" && <SalesTreePage inOrg />}
      {tab === "areas" && <AreasTab tree={tree} />}
      {tab === "seats" && (
        <AllSeats
          tree={tree}
          // ?in=: one place and every box under it (a box of the Company flow opens its own seats, 8 Dec).
          boxes={flatTree(tree.units.find((unit) => String(unit.id) === params.get("in")) ?? root, children)}
          place={tree.units.find((unit) => String(unit.id) === params.get("in"))?.name ?? ""}
          q={q}
          only={onlySeats}
          job={params.get("job") ?? ""}
          works={params.get("works") ?? ""}
          clearJob={() => set({ job: null, works: null, in: null })}
          setOnly={(next) => set({ only: next === "all" ? null : next })}
          open={setPop}
          onTeam={(unit) => set({ tab: "teams", unit: String(unit.id), q: null, only: null, job: null, works: null, in: null })}
        />
      )}
      {tab === "teams" && (
        <DragContext.Provider value={{ on: canDrag, drop: ask }}>
        <div className="grid items-start gap-4 lg:grid-cols-[17.5rem_minmax(0,1fr)]">
          <nav
            aria-label="Company tree"
            className={`${CARD} hidden p-2 lg:sticky lg:top-4 lg:block lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto`}
          >
            {root && (
              <TreeNode
                unit={root}
                depth={0}
                childrenOf={children}
                totals={totals}
                picked={picked?.id ?? null}
                onPick={(unit) => set({ unit: String(unit.id), q: null })}
                onDropItem={canDrag ? (item, to) => ask({ item, to }) : undefined}
              />
            )}
            {/* The one place the chart is changed: HR's (docs/PLAN.md 34, 29 Nov: "it's easier,
                UX"); every other screen reads it. */}
            <p className="px-2 pt-2 text-[11px] text-slate-500">
              {canDrag
                ? "Drag a team onto another team, a seat onto a team, or a person onto a vacant seat. Each drop asks first."
                : "HR changes the chart here; every other screen reads it."}
            </p>
          </nav>
          <div className="flex min-w-0 flex-col gap-4">
            {/* On a phone the tree is a list to pick from, so the team picked stays in view. */}
            <label className="flex flex-col gap-1 lg:hidden">
              <span className="text-xs font-semibold text-slate-600">Team</span>
              <select
                value={picked?.id ?? ""}
                onChange={(event) => set({ unit: event.target.value, q: null })}
                className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                {flatTree(root, children).map(({ unit, depth }) => (
                  <option key={unit.id} value={unit.id}>
                    {`${"\u00a0\u00a0".repeat(depth)}${unit.name} · ${totals.get(unit.id)?.people ?? 0}${totals.get(unit.id)?.vacant ? ` (${totals.get(unit.id)?.vacant} vacant)` : ""}`}
                  </option>
                ))}
              </select>
            </label>
            {q.trim() ? (
              <Found tree={tree} q={q} onPick={(unit) => set({ unit: String(unit.id), q: null })} />
            ) : picked ? (
              <UnitPanel
                tree={tree}
                unit={picked}
                under={children.get(picked.id) ?? []}
                totals={totals}
                onPick={(unit) => set({ unit: String(unit.id) })}
                open={setPop}
              />
            ) : null}
            {tree.unplaced.length > 0 && !q && picked?.kind === "company" && (
              <section className={`${CARD} p-4`}>
                <h2 className="text-sm font-semibold text-slate-900">Signed in, but in no seat</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Put them in an empty seat ("Fill" → Someone already here).
                </p>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {tree.unplaced.map((person) => (
                    <li
                      key={person.id}
                      draggable={canDrag}
                      onDragStart={(event) =>
                        event.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ kind: "person", id: person.id, label: person.name } satisfies Dragged))
                      }
                      title={canDrag ? "Drag onto a vacant seat" : undefined}
                      className={`rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[13px] text-amber-950 ${canDrag ? "cursor-grab" : ""}`}
                    >
                      <b>{person.name}</b> · {person.roleLabel}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
        </DragContext.Provider>
      )}
      <OrgPops tree={tree} pop={pop} setPop={setPop} />
    </div>
    </ChangeContext.Provider>
  );
}

/** Every place in the company in one list (Aryan, 7 Dec: "one place I go to, where the place is
 *  the big thing, not the people's names; someone leaves, I take them out there and bring a new
 *  one"): each team's seats under its name, the place first and who sits there now beside it; the
 *  empty ones alone with one press. The same rows, dialogs and rules as the Teams tab. */
function AllSeats({
  tree,
  boxes,
  place,
  q,
  only,
  job,
  works,
  clearJob,
  setOnly,
  open,
  onTeam,
}: {
  tree: OrgTree;
  boxes: { unit: OrgUnit; depth: number }[];
  /** The place picked with ?in= (its seats and those under it), "" for the whole company. */
  place: string;
  q: string;
  only: "all" | "filled" | "empty";
  /** One kind of seat only (?job=team_lead, ?works=field), as a box of the Company flow opens it (8 Dec). */
  job: string;
  works: string;
  clearJob: () => void;
  setOnly: (next: "all" | "filled" | "empty") => void;
  open: (pop: Pop) => void;
  onTeam: (unit: OrgUnit) => void;
}) {
  const can = useContext(ChangeContext);
  const ofJob = (seat: OrgSeat) => (!job || seat.module === job) && (!works || seat.works === works);
  const all = boxes.flatMap(({ unit }) => unit.seats).filter(ofJob);
  const empty = all.filter((seat) => !seat.holder).length;
  const jobLabel = job ? `${works ? `${works} ` : ""}${all[0]?.moduleLabel ?? job}` : "";
  const words = q.trim().toLowerCase();
  const found = (seat: OrgSeat, unit: OrgUnit) =>
    !words ||
    [seatPlace(seat, seat.holder?.name ?? null), seat.title, seat.login, seat.holder?.name, seat.acting?.name, seat.area?.name, unit.name].some((word) =>
      word?.toLowerCase().includes(words),
    );
  const shown = boxes
    .map(({ unit }) => ({
      unit,
      seats: unit.seats
        .filter((seat) => ofJob(seat) && (only === "empty" ? !seat.holder : only === "filled" ? Boolean(seat.holder) : true) && found(seat, unit))
        // The lead's seat first, as on the Teams tab.
        .sort((a, b) => Number(b.lead) - Number(a.lead)),
    }))
    .filter((box) => box.seats.length);
  const count = shown.reduce((sum, box) => sum + box.seats.length, 0);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-xl border border-slate-200 bg-white p-1" role="group" aria-label="Which seats">
          {(
            [
              ["all", `All · ${all.length}`],
              ["filled", `Someone sits · ${all.length - empty}`],
              ["empty", `Empty · ${empty}`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={only === key}
              onClick={() => setOnly(key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${only === key ? "bg-brand text-white shadow-sm" : "text-slate-600 hover:bg-slate-100"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-500">
          {can
            ? "A seat stays when its person changes: mark who left, then put the new person in the same seat."
            : "A seat stays when its person changes. HR takes a person out and puts a new one in here; you see it."}
        </p>
      </div>
      {(job || place) && (
        <p className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span>
            Only the {job && <b className="font-semibold text-slate-900">{jobLabel}</b>} seats
            {place && (
              <>
                {" "}of <b className="font-semibold text-slate-900">{place}</b> and the teams under it
              </>
            )}
          </span>
          <button type="button" onClick={clearJob} className="font-semibold text-brand hover:underline">
            Show every seat
          </button>
        </p>
      )}
      {words && (
        <p className="text-xs text-slate-500">
          {plural(count, "seat", "seats")} for "{q.trim()}"
        </p>
      )}
      {shown.length === 0 && <NoResults title="No seat here">Try another word, or All.</NoResults>}
      {shown.map(({ unit, seats }) => {
        const path = lineUp(tree, unit.id).reverse();
        const gone = seats.filter((seat) => !seat.holder).length;
        return (
          <section key={unit.id} className={`${CARD} overflow-hidden`}>
            <button
              type="button"
              onClick={() => onTeam(unit)}
              title={`Open ${unit.name} on the Teams tab`}
              className="flex min-h-12 w-full flex-wrap items-center gap-x-2 gap-y-0.5 border-b border-slate-100 px-4 py-2 text-left hover:bg-slate-50"
            >
              <span className="text-sm font-semibold text-slate-900">{unit.name}</span>
              {path.length > 1 && (
                <span className="text-xs text-slate-500">
                  {path
                    .slice(0, -1)
                    .filter((one) => one.kind !== "company")
                    .map((one) => one.name)
                    .join(" › ")}
                </span>
              )}
              <span className="ml-auto flex items-center gap-2 text-xs text-slate-500">
                {plural(seats.length, "seat", "seats")}
                {gone > 0 && <span className="rounded-full bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-800">{gone} empty</span>}
                <ChevronRight size={14} className="text-slate-400" />
              </span>
            </button>
            <ul className="divide-y divide-slate-100">
              {seats.map((seat) => (
                <SeatRow key={seat.id} seat={seat} unit={unit} open={open} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** The dialog a Teams & people action opens: add or fill, a seat, a cover, leaving, a box, the
 *  login shown once. Shared with the Admin panel's channel page. */
export function OrgPops({
  tree,
  pop,
  setPop,
}: {
  tree: OrgTree;
  pop: Pop | null;
  setPop: (pop: Pop | null) => void;
}) {
  const seats = tree.units.flatMap((unit) => unit.seats);
  return (
    <>
      {pop?.kind === "add" && (
        <AddPersonDialog
          tree={tree}
          unit={pop.unit}
          seat={pop.seat}
          module={pop.module}
          title={pop.title}
          reportsTo={pop.reportsTo}
          onClose={() => setPop(null)}
          onJoiner={(seatId) => setPop({ kind: "joiner", seatId })}
        />
      )}
      {pop?.kind === "joiner" && <NewJoinerDialog seatId={pop.seatId} onClose={() => setPop(null)} />}
      {pop?.kind === "seat" && (
        <SeatDialog
          tree={tree}
          unit={pop.unit}
          seat={pop.seat}
          module={pop.module}
          onClose={() => setPop(null)}
        />
      )}
      {pop?.kind === "cover" && (
        <CoverDialog tree={tree} seat={pop.seat} onClose={() => setPop(null)} />
      )}
      {pop?.kind === "leave" && (
        <LeaveDialog
          holder={pop.holder}
          seats={seats.filter((seat) => seat.holder?.personId === pop.holder.personId)}
          onClose={() => setPop(null)}
        />
      )}
      {pop?.kind === "unit" && (
        <UnitDialog
          tree={tree}
          parent={pop.parent}
          unit={pop.unit}
          team={pop.team}
          onClose={() => setPop(null)}
        />
      )}
      {pop?.kind === "login" && (
        <LoginCard name={pop.name} login={pop.login} onClose={() => setPop(null)} />
      )}
      {pop?.kind === "twoStep" && (
        <ResetTwoStep person={{ id: pop.holder.personId, name: pop.holder.name }} onClose={() => setPop(null)} />
      )}
    </>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The tree in reading order, each box with its depth. */
function flatTree(
  root: OrgUnit | undefined,
  children: Map<number, OrgUnit[]>,
): { unit: OrgUnit; depth: number }[] {
  const out: { unit: OrgUnit; depth: number }[] = [];
  const walk = (unit: OrgUnit, depth: number) => {
    out.push({ unit, depth });
    for (const kid of children.get(unit.id) ?? []) walk(kid, depth + 1);
  };
  if (root) walk(root, 0);
  return out;
}

function Figure({ label, value, tone, onClick }: { label: string; value: number; tone?: "amber" | "sky"; onClick?: () => void }) {
  const Box = onClick ? "button" : "div";
  return (
    <Box type={onClick ? "button" : undefined} onClick={onClick} className={`${CARD} px-4 py-3 text-left ${onClick ? "transition-colors hover:border-emerald-300" : ""}`}>
      <div className="text-xs text-slate-500">{label}</div>
      <div
        className={`mt-1 text-2xl font-semibold tracking-tight tabular-nums ${tone === "amber" ? "text-amber-600" : tone === "sky" ? "text-sky-700" : "text-slate-900"}`}
      >
        {value}
      </div>
    </Box>
  );
}

function TreeNode({
  unit,
  depth,
  childrenOf,
  totals,
  picked,
  onPick,
  onDropItem,
}: {
  unit: OrgUnit;
  depth: number;
  childrenOf: Map<number, OrgUnit[]>;
  totals: Map<number, { people: number; vacant: number }>;
  picked: number | null;
  onPick: (unit: OrgUnit) => void;
  onDropItem?: (item: Dragged, to: OrgUnit) => void;
}) {
  const kids = childrenOf.get(unit.id) ?? [];
  const [over, setOver] = useState(false);
  const sum = totals.get(unit.id) ?? { people: 0, vacant: 0 };
  const isPicked = picked === unit.id;
  return (
    <div>
      <button
        type="button"
        onClick={() => onPick(unit)}
        draggable={Boolean(onDropItem) && unit.kind !== "company"}
        onDragStart={(event) =>
          event.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ kind: "unit", id: unit.id, label: unit.name, from: unit.parentId } satisfies Dragged))
        }
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          const raw = event.dataTransfer.getData(DRAG_TYPE);
          if (raw) onDropItem?.(JSON.parse(raw) as Dragged, unit);
        }}
        aria-current={isPicked ? "true" : undefined}
        style={{ paddingLeft: `${0.5 + depth * 0.9}rem` }}
        className={`flex w-full items-center gap-1.5 rounded-lg py-1.5 pr-2 text-left text-[13px] ${over ? "ring-2 ring-emerald-500 ring-offset-1" : ""} ${
          isPicked
            ? "bg-emerald-50 font-semibold text-emerald-900"
            : "text-slate-700 hover:bg-slate-50"
        }`}
      >
        <span className={`min-w-0 flex-1 truncate ${depth <= 1 ? "font-semibold" : ""}`}>
          {unit.name}
        </span>
        {unit.channel && depth <= 2 && unit.kind !== "team" && (
          <span className="rounded bg-slate-100 px-1 text-[10px] font-bold text-slate-500">
            {unit.channel.code}
          </span>
        )}
        <span className="shrink-0 text-[11px] text-slate-400 tabular-nums">{sum.people}</span>
        {sum.vacant > 0 && (
          <span
            className="shrink-0 rounded-full bg-amber-100 px-1.5 text-[10px] font-bold text-amber-800 tabular-nums"
            title={`${sum.vacant} vacant`}
          >
            {sum.vacant}
          </span>
        )}
      </button>
      {kids.length > 0 && (
        <div
          className="border-l border-slate-100"
          style={{ marginLeft: `${0.9 + depth * 0.9}rem` }}
        >
          {kids.map((kid) => (
            <TreeNode
              key={kid.id}
              unit={kid}
              depth={depth + 1}
              childrenOf={childrenOf}
              totals={totals}
              picked={picked}
              onPick={onPick}
              onDropItem={onDropItem}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function UnitPanel({
  tree,
  unit,
  under,
  totals,
  onPick,
  open,
}: {
  tree: OrgTree;
  unit: OrgUnit;
  under: OrgUnit[];
  totals: Map<number, { people: number; vacant: number }>;
  onPick: (unit: OrgUnit) => void;
  open: (pop: Pop) => void;
}) {
  const path = lineUp(tree, unit.id).reverse();
  const lead = unit.seats.find((seat) => seat.lead);
  const others = unit.seats.filter((seat) => !seat.lead);
  // Seats by the work they do, in the order the work is offered.
  const groups = WORK_ORDER.map((module) => ({
    module,
    seats: others.filter(
      (seat) => (seat.module === "manager" ? "team_lead" : seat.module) === module,
    ),
  })).filter((group) => group.seats.length);
  const adds = ADD_FOR[unit.kind].filter(
    (module) => !(lead && module !== "medrep" && unit.kind === "team" && module === "team_lead"),
  );
  const channel = path.find((one) => one.channel)?.channel ?? null;
  const close = useAction();
  const queries = useQueryClient();
  const empty = unit.seats.length === 0 && under.length === 0 && unit.kind !== "company";
  const can = useContext(ChangeContext);

  return (
    <>
      <section className={`${CARD} p-4 sm:p-5`}>
        <div className="flex flex-wrap items-center gap-1 text-xs text-slate-500">
          {path.slice(0, -1).map((one) => (
            <span key={one.id} className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onPick(one)}
                className="hover:text-emerald-700 hover:underline"
              >
                {one.name}
              </button>
              <ChevronRight size={12} />
            </span>
          ))}
        </div>
        <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="flex flex-wrap items-center gap-2 text-xl font-bold tracking-tight text-slate-900">
              {unit.name}
              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">
                {KIND_WORD[unit.kind]}
              </span>
              {channel && (
                <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-bold text-emerald-800 ring-1 ring-emerald-200">
                  {channel.code} · {channel.name}
                </span>
              )}
              {unit.kind !== "company" && can && <ReportChannel unit={unit} />}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {lead ? (
                <>
                  Led by{" "}
                  <b className="text-slate-800">
                    {lead.acting?.name ?? lead.holder?.name ?? "nobody yet (vacant)"}
                  </b>
                  {lead.acting && " (covering)"} · {lead.title}
                </>
              ) : (
                "No lead seat: its people report to the lead above."
              )}
              {" · "}
              {plural(totals.get(unit.id)?.people ?? 0, "person", "people")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {can && (
              <Button variant="primary" onClick={() => open({ kind: "add", unit, module: adds[0] })}>
                <UserPlus size={16} /> Add person
              </Button>
            )}
            {unit.kind !== "company" && (
              <Link
                to={`/my-team?unit=${unit.id}`}
                className="inline-flex h-10 items-center gap-2 rounded-[10px] px-3 text-sm font-semibold text-emerald-700 hover:bg-emerald-50"
              >
                Its work
              </Link>
            )}
            {can && (
              <Button onClick={() => open({ kind: "unit", parent: unit })}>
                <FolderTree size={16} /> Add team under it
              </Button>
            )}
            <Menu
              items={!can ? [] : [
                {
                  label: "A vacant seat (fill later)",
                  onClick: () => open({ kind: "seat", unit, module: adds[0] }),
                },
                ...(unit.kind !== "company"
                  ? [{ label: "Rename / channel", onClick: () => open({ kind: "unit", unit }) }]
                  : []),
                ...(empty
                  ? [
                      {
                        label: `Close ${unit.name}`,
                        danger: true,
                        onClick: () =>
                          close.run(async () => {
                            await api(`/api/org/units/${unit.id}/close`, { body: {} });
                            await queries.invalidateQueries({ queryKey: ["org"] });
                            if (unit.parentId)
                              onPick(tree.units.find((one) => one.id === unit.parentId) as OrgUnit);
                          }),
                      },
                    ]
                  : []),
              ]}
            />
          </div>
        </div>
        <Problem message={close.problem?.message} />
      </section>

      {lead && (
        <SeatGroup title="Lead" tree={tree}>
          <SeatRow seat={lead} unit={unit} open={open} />
        </SeatGroup>
      )}
      {groups.map((group) => (
        <SeatGroup
          key={group.module}
          title={`${WORK[group.module].label}${group.seats.length === 1 ? "" : "s"}`}
          count={group.seats.length}
          tree={tree}
          add={
            can && (
              <Button small onClick={() => open({ kind: "add", unit, module: group.module })}>
                <Plus size={14} /> Add {WORK[group.module].label}
              </Button>
            )
          }
        >
          {group.seats.map((seat) => (
            <SeatRow key={seat.id} seat={seat} unit={unit} open={open} />
          ))}
        </SeatGroup>
      ))}
      {/* Work this kind of box usually has, not here yet: one click adds the first one. */}
      {can && adds.some(
        (module) => !groups.some((group) => group.module === module) && !(lead?.module === module),
      ) && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-dashed border-slate-300 px-4 py-3">
          <span className="text-[13px] text-slate-500">Add to {unit.name}:</span>
          {adds
            .filter(
              (module) =>
                !groups.some((group) => group.module === module) && lead?.module !== module,
            )
            .map((module) => (
              <Button key={module} small onClick={() => open({ kind: "add", unit, module })}>
                <Plus size={14} /> {WORK[module].label}
              </Button>
            ))}
        </div>
      )}

      {under.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="px-1 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
            Under {unit.name}
          </h3>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {under.map((kid) => {
              const kidLead = kid.seats.find((seat) => seat.lead);
              const sum = totals.get(kid.id) ?? { people: 0, vacant: 0 };
              return (
                <button
                  key={kid.id}
                  type="button"
                  onClick={() => onPick(kid)}
                  className={`${CARD} flex flex-col gap-1 p-4 text-left transition-colors hover:border-emerald-300`}
                >
                  <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    {kid.kind === "department" ? (
                      <Building2 size={15} className="text-slate-400" />
                    ) : (
                      <Users size={15} className="text-slate-400" />
                    )}
                    <span className="truncate">{kid.name}</span>
                    {kid.channel && (
                      <span className="rounded bg-slate-100 px-1 text-[10px] font-bold text-slate-500">
                        {kid.channel.code}
                      </span>
                    )}
                  </span>
                  <span className="text-xs text-slate-500">
                    {KIND_WORD[kid.kind]}
                    {kidLead
                      ? ` · ${kidLead.acting?.name ?? kidLead.holder?.name ?? "lead vacant"}`
                      : ""}
                  </span>
                  <span className="mt-1 flex items-center gap-2 text-xs text-slate-600">
                    <b className="tabular-nums">{sum.people}</b>{" "}
                    {sum.people === 1 ? "person" : "people"}
                    {sum.vacant > 0 && (
                      <span className="rounded-full bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-800">
                        {sum.vacant} vacant
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}

function SeatGroup({
  title,
  count,
  add,
  children,
}: {
  title: string;
  count?: number;
  tree: OrgTree;
  add?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={`${CARD} overflow-hidden`}>
      <div className="flex min-h-12 items-center justify-between gap-2 border-b border-slate-100 px-4 py-2">
        <h3 className="text-sm font-semibold text-slate-900">
          {title}
          {count !== undefined && (
            <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500 tabular-nums">
              {count}
            </span>
          )}
        </h3>
        {add}
      </div>
      <ul className="divide-y divide-slate-100">{children}</ul>
    </section>
  );
}

export function SeatRow({
  seat,
  unit,
  open,
  fixed = false,
}: {
  seat: OrgSeat;
  unit: OrgUnit;
  open: (pop: Pop) => void;
  /** Shown only, nothing to press or drag (the Admin's Channels: places change on the Company tree). */
  fixed?: boolean;
}) {
  const admin = useMe().data?.role === "admin";
  const queries = useQueryClient();
  const act = useAction();
  const holder = seat.holder;
  const drag = useContext(DragContext);
  const dragging = drag.on && !fixed;
  const [over, setOver] = useState(false);
  const run = (path: string, body: object = {}, then?: (answer: unknown) => void) =>
    act.run(async () => {
      const answer = await api(path, { body });
      await queries.invalidateQueries({ queryKey: ["org"] });
      then?.(answer);
    });
  const can = useContext(ChangeContext) && !fixed;
  // The place first, the name that lasts (Aryan, 7 Dec: "the place is the big thing, not the
  // people's names; people leave"): a field seat's HQ or towns, an office seat's desk, else the
  // job; who sits there now under it.
  const place = seatPlace(seat, holder?.name ?? null);
  const facts = [
    place !== seat.title ? seat.title : null,
    seat.boss ? `reports to ${seat.boss}` : null,
  ].filter(Boolean);
  return (
    <li
      draggable={dragging}
      onDragStart={(event) =>
        event.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ kind: "seat", id: seat.id, label: holder ? `${seat.title} (${holder.name})` : seat.title, from: unit.id } satisfies Dragged))
      }
      onDragOver={(event) => {
        if (!dragging || holder || !event.dataTransfer.types.includes(DRAG_TYPE)) return;
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        if (!dragging || holder) return;
        event.preventDefault();
        setOver(false);
        const raw = event.dataTransfer.getData(DRAG_TYPE);
        const item = raw ? (JSON.parse(raw) as Dragged) : null;
        if (item?.kind === "person") drag.drop({ item, to: unit, seat });
      }}
      className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 ${holder ? "" : "bg-amber-50/40"} ${dragging ? "cursor-grab" : ""} ${over ? "ring-2 ring-inset ring-emerald-500" : ""}`}
    >
      <div className="flex min-w-0 flex-1 basis-full flex-col gap-0.5 sm:basis-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-slate-900" title={seat.area ? `Its area on the Areas tab: ${seat.area.name}` : undefined}>
            {place}
          </span>
          {seat.login && (
            <span
              className="rounded-md bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200"
              title="The seat's login ID: whoever sits here signs in with it"
            >
              {seat.login}
            </span>
          )}
          {facts.length > 0 && <span className="text-xs text-slate-500">{facts.join(" · ")}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {holder ? (
            <>
              <span
                draggable={dragging}
                onDragStart={(event) => {
                  // The person alone, onto a vacant seat (the row itself carries the seat).
                  event.stopPropagation();
                  event.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ kind: "person", id: holder.personId, label: holder.name } satisfies Dragged));
                }}
                title={dragging ? "Drag the name onto a vacant seat to move them; drag the row to move the seat" : undefined}
                className="text-[13px] font-medium text-slate-700"
              >
                {holder.name}
              </span>
              <span className="text-xs text-slate-500">sits here since {fmtDay(holder.startsOn)}</span>
            </>
          ) : (
            <>
              <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">Empty</span>
              <span className="text-xs text-slate-500">nobody sits here{seat.acting ? "" : seat.boss ? `; its work waits with ${seat.boss}` : ""}</span>
            </>
          )}
          {holder?.newLogin && (
            <span
              className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600"
              title="Hasn't set their own password yet"
            >
              New login
            </span>
          )}
          {holder?.elsewhere && (
            <span className="rounded-md bg-violet-50 px-1.5 py-0.5 text-[11px] font-semibold text-violet-700">
              {holder.elsewhere}
            </span>
          )}
          {seat.acting && (
            <span className="rounded-md bg-sky-50 px-1.5 py-0.5 text-[11px] font-semibold text-sky-800 ring-1 ring-sky-200">
              {seat.acting.name} covers until {fmtDay(seat.acting.endsOn ?? "")}
            </span>
          )}
          {holder?.email && <span className="text-xs text-slate-400">{holder.email}</span>}
        </div>
        {act.problem && (
          <span className="text-xs font-medium text-rose-700">{act.problem.message}</span>
        )}
      </div>
      {(seat.customers > 0 || seat.openOrders > 0) && (
        <div className="flex gap-4 text-xs text-slate-500">
          {seat.customers > 0 && (
            <span>
              <b className="text-slate-800 tabular-nums">{seat.customers}</b>{" "}
              {seat.customers === 1 ? "customer" : "customers"}
            </span>
          )}
          {seat.openOrders > 0 && (
            <span>
              <b className="text-slate-800 tabular-nums">{seat.openOrders}</b> open{" "}
              {seat.openOrders === 1 ? "order" : "orders"}
            </span>
          )}
        </div>
      )}
      <div className={fixed ? "hidden" : "flex items-center gap-1.5"}>
        {can && !holder && (
          <Button small variant="primary" onClick={() => open({ kind: "add", unit, seat })}>
            <UserPlus size={14} /> Put a person in
          </Button>
        )}
        {/* On the row, not in the menu (7 Dec: "someone leaves, I take them out there"). */}
        {can && holder && seat.module !== "ceo" && seat.module !== "admin" && (
          <Button small onClick={() => open({ kind: "leave", holder })}>
            <UserMinus size={14} /> Has left
          </Button>
        )}
        <Menu
          busy={act.busy}
          items={[
            ...(!can ? [] : [
            // A lead's seat isn't covered by someone else (26 Nov): vacant, its people go to the lead above.
            ...(seat.lead
              ? []
              : [
                  {
                    label: holder ? "Someone covers (leave)" : "Someone covers it meanwhile",
                    onClick: () => open({ kind: "cover", seat }),
                  },
                ]),
            ...(seat.acting
              ? [
                  {
                    label: `End ${seat.acting.name}'s cover now`,
                    onClick: () => run(`/api/org/holdings/${seat.acting?.id}/end`),
                  },
                ]
              : []),
            // Someone in two seats leaves this one and keeps the other (9 Dec: Claire stays the
            // District Sales Coach, out of CRR – Mindanao). "Has left" is for leaving the company.
            ...(holder && holder.kind === "holder" && holder.otherSeats > 0
              ? [
                  {
                    label: `Take ${holder.name} out of this seat (keeps ${holder.elsewhere ?? "the other seat"})`,
                    onClick: () => {
                      const reason = window.prompt(
                        `Take ${holder.name} out of "${seat.title}"? They keep ${holder.elsewhere ?? "their other seat"}; this seat is left empty. Why?`,
                      );
                      if (reason === null) return;
                      run(`/api/org/holdings/${holder.id}/end`, { reason: reason.trim() || "Out of this seat, keeps the other" });
                    },
                  },
                ]
              : []),
            {
              label: "Change the seat (work, boss, area)",
              onClick: () => open({ kind: "seat", unit, seat }),
            },
            ]),
            ...(holder
              ? [
                  // Logins and passwords are the Admin's, and so is opening an account's screen
                  // (docs/PLAN.md 34); HR's chart shows neither.
                  ...(admin
                    ? [
                        {
                          label: "See their screens (act after your password)",
                          icon: <Eye size={14} />,
                          onClick: () => lookAs(holder.personId),
                        },
                        {
                          label: "Give a new password",
                          icon: <KeyRound size={14} />,
                          onClick: () => {
                            if (!window.confirm(`Give ${holder.name} a new password? Their old one stops working and they are signed out.`)) return;
                            run(`/api/org/people/${holder.personId}/password`, {}, (answer) =>
                              open({ kind: "login", name: holder.name, login: answer as OrgLogin }),
                            );
                          },
                        },
                      ]
                    : []),
                  ...(admin
                    ? [
                        {
                          label: "Reset two-step sign-in…",
                          icon: <ShieldOff size={14} />,
                          onClick: () => open({ kind: "twoStep", holder }),
                        },
                      ]
                    : []),
                ]
              : !can
                ? []
                : [
                    {
                      label: "Close this seat",
                      danger: true,
                      onClick: () => run(`/api/org/seats/${seat.id}/close`),
                    },
                  ]),
          ]}
        />
      </div>
    </li>
  );
}

/** A small "…" menu of the less used actions. Closes on a click outside or Esc. */
export function Menu({
  items,
  busy,
}: {
  items: { label: string; onClick: () => void; danger?: boolean; icon?: ReactNode }[];
  busy?: boolean;
}) {
  const [shown, setShown] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!shown) return;
    const away = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setShown(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShown(false);
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", onKey);
    };
  }, [shown]);
  if (!items.length) return null;
  // Nothing to offer (someone who only looks): no button at all.
  if (!items.length) return null;
  return (
    <div ref={box} className="relative">
      <Button
        small
        variant="quiet"
        aria-label="More"
        aria-expanded={shown}
        disabled={busy}
        onClick={() => setShown((now) => !now)}
      >
        <Ellipsis size={16} />
      </Button>
      {shown && (
        <div
          role="menu"
          className="absolute right-0 z-20 mt-1 w-64 rounded-xl border border-slate-200 bg-white p-1 shadow-lg"
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setShown(false);
                item.onClick();
              }}
              className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] ${
                item.danger ? "text-rose-700 hover:bg-rose-50" : "text-slate-700 hover:bg-slate-50"
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** What the search finds: people, areas and jobs anywhere in the tree. */
function Found({ tree, q, onPick }: { tree: OrgTree; q: string; onPick: (unit: OrgUnit) => void }) {
  const words = q.trim().toLowerCase();
  const hits = tree.units.flatMap((unit) =>
    unit.seats
      .filter((seat) =>
        [
          seat.holder?.name,
          seat.holder?.email,
          seat.login,
          seat.acting?.name,
          seat.title,
          seat.area?.name,
          ...(seat.area?.cities ?? []),
          unit.name,
          WORK[seat.module].label,
        ]
          .filter(Boolean)
          .some((text) => (text as string).toLowerCase().includes(words)),
      )
      .map((seat) => ({ seat, unit })),
  );
  return (
    <section className={`${CARD} overflow-hidden`}>
      <div className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-900">
        {hits.length} found for "{q.trim()}"
      </div>
      <ul className="divide-y divide-slate-100">
        {hits.map(({ seat, unit }) => (
          <li key={seat.id}>
            <button
              type="button"
              onClick={() => onPick(unit)}
              className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-left hover:bg-slate-50"
            >
              <span className="text-sm font-semibold text-slate-900">
                {seat.holder?.name ?? (
                  <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">
                    Vacant
                  </span>
                )}
              </span>
              <span className="text-xs text-slate-500">
                {[
                  seat.title,
                  seat.area?.name,
                  lineUp(tree, unit.id)
                    .reverse()
                    .slice(1)
                    .map((one) => one.name)
                    .join(" › "),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </button>
          </li>
        ))}
        {hits.length === 0 && (
          <li>
            <NoResults title="Nobody matches.">Check the spelling, or search for another name.</NoResults>
          </li>
        )}
      </ul>
    </section>
  );
}

/** The line a team's sales are reported under in Sales performance (CLIDP inside B2B), else its
 *  channel's. The CEO and the Admin set it here. */
function ReportChannel({ unit }: { unit: OrgUnit }) {
  const queries = useQueryClient();
  const act = useAction();
  return (
    <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-500" title={act.problem?.message}>
      Reports as
      <select
        className="rounded-md border border-slate-200 bg-white py-0 pr-6 pl-1.5 text-[11px] font-bold text-slate-700"
        value={unit.reportChannel ?? ""}
        disabled={act.busy}
        onChange={(event) =>
          void act.run(async () => {
            await api(`/api/org/units/${unit.id}`, { method: "PATCH", body: { reportChannel: event.target.value || null } });
            await queries.invalidateQueries({ queryKey: ["org"] });
          })
        }
      >
        <option value="">its channel</option>
        {["B2B", "RX", "HOSP", "BID", "CLIDP", "TELESALES", "B2C", "MT"].map((line) => (
          <option key={line} value={line}>
            {line}
          </option>
        ))}
      </select>
    </label>
  );
}
