// The Company chart (docs/PLAN.md 53, Aryan, 24 Dec 2026): "one place with a proper chart where I
// drag and drop: add people, take them off, make who comes under whom, their mail IDs and
// passwords". The company on top, its businesses and departments side by side, each team's seats
// inside it, who leads a team first. Drag a person onto a seat (a vacant one takes them at once,
// a taken one asks); drag a seat or a team by its heading. Everything dragging does, a press on the
// card does too, so a phone can do it all. A move made can be undone for a few seconds.
//
// Passwords are kept scrambled, so nobody can read one back: a new one is shown when it is given,
// and those given while the page is open wait on top to be copied or downloaded together.

import type { AddedMany, ChartPerson, CompanyChart, FreshStart, OrgLogin, OrgSeat, OrgUnit, Role } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, ChevronDown, ChevronRight, Copy, Download, GripVertical, KeyRound, ListPlus, Minus, MoreHorizontal, Pencil, Plus, Search, Trash2, UserMinus, UserPlus } from "lucide-react";
import { createContext, type DragEvent, type FormEvent, type ReactNode, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "../components/ui/dropdown-menu";
import { NoResults } from "../no-results";
import { FIELD, WORK, WORK_ORDER } from "../org/dialogs";
import { seatPlace } from "../team/hq-name";
import { Button, CARD, dayLabel, Dialog, Label, PageHead, PageState, Problem, Tabs, timeLabel, useAction } from "../ui";
import { AreasTab, SellsLike } from "./areas-tab";
import { parsePeople } from "./parse-people";

const BASE = "/api/company-chart";
const KEY = ["company-chart"] as const;

type Dragged = { kind: "person"; person: ChartPerson; from: number | null } | { kind: "seat"; seat: OrgSeat } | { kind: "unit"; unit: OrgUnit };
type Pop =
  | { kind: "person"; id: number }
  | { kind: "seat"; seat: OrgSeat | null; unit: OrgUnit }
  | { kind: "add"; seat?: OrgSeat; unit?: OrgUnit; then?: (personId: number) => void }
  | { kind: "many" }
  | { kind: "unit"; unit: OrgUnit | null; parent: OrgUnit | null }
  | { kind: "taken"; person: ChartPerson; seat: OrgSeat; from: number | null }
  | { kind: "remove"; person: ChartPerson };
type Given = { name: string; login: string; password: string };

type Board = {
  data: CompanyChart;
  byId: Map<number, ChartPerson>;
  under: Map<number, OrgUnit[]>;
  drag: Dragged | null;
  /** The same, known the moment a drag starts: a quick flick drops before the page is drawn again. */
  held: { current: Dragged | null };
  setDrag: (drag: Dragged | null) => void;
  drop: (to: { seat?: OrgSeat; unit?: OrgUnit; tray?: boolean; bin?: boolean }) => void;
  open: (pop: Pop) => void;
  closed: Set<number>;
  toggle: (id: number) => void;
  hit: (text: (string | null | undefined)[]) => boolean;
  finding: boolean;
};
const BoardContext = createContext<Board | null>(null);
const useBoard = () => useContext(BoardContext) as Board;

/** Without a seat, someone with no email of their own has nothing to sign in with. */
const NO_LOGIN = "They have no email, so add one before they can sign in.";
/** How big the chart is drawn: smaller to see every division at once. */
const ZOOMS = [0.4, 0.55, 0.7, 0.85, 1];

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
const placeOf = (seat: OrgSeat) => seatPlace(seat, seat.holder?.name ?? null);
const PASSWORD_WORDS: Record<ChartPerson["password"], string> = { own: "Their own", temporary: "One-time, not used yet", none: "None yet" };

export function CompanyChartPage() {
  const query = useQuery({ queryKey: [...KEY], queryFn: () => api<CompanyChart>(BASE) });
  if (!query.data) return <PageState query={query} what="the company chart" />;
  return <Chart data={query.data} />;
}

function Chart({ data }: { data: CompanyChart }) {
  const [params, setParams] = useSearchParams();
  const asked = params.get("tab");
  const tab = asked === "people" || asked === "off" || asked === "areas" ? asked : "chart";
  const [q, setQ] = useState("");
  const [drag, setDrag] = useState<Dragged | null>(null);
  const held = useRef<Dragged | null>(null);
  const [pop, setPop] = useState<Pop | null>(null);
  const [closed, setClosed] = useState<Set<number>>(new Set());
  const [zoom, setZoom] = useState<number>(1);
  const step = (by: number) => ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(zoom) + by))] ?? 1;
  const [given, setGiven] = useState<Given[]>([]);
  const [done, setDone] = useState<{ said: string; undo?: () => Promise<unknown> } | null>(null);
  const action = useAction();
  const queries = useQueryClient();
  // Everything that reads people or the chart is read again.
  const refresh = () => queries.invalidateQueries();
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(null), 12_000);
    return () => clearTimeout(timer);
  }, [done]);

  const working = data.people.filter((one) => one.active);
  const off = data.people.filter((one) => !one.active);
  const byId = useMemo(() => new Map(data.people.map((one) => [one.id, one])), [data.people]);
  const under = useMemo(() => {
    const map = new Map<number, OrgUnit[]>();
    for (const unit of data.units) if (unit.parentId !== null) map.set(unit.parentId, [...(map.get(unit.parentId) ?? []), unit]);
    return map;
  }, [data.units]);
  const root = data.units.find((unit) => unit.kind === "company") ?? data.units[0];
  const seats = data.units.flatMap((unit) => unit.seats);
  const waiting = working.filter((one) => !one.seats.length && one.id !== data.me);
  const words = q.trim().toLowerCase();
  const hit = (text: (string | null | undefined)[]) => !words || text.some((one) => one?.toLowerCase().includes(words));

  const act = (work: () => Promise<{ said: string; undo?: () => Promise<unknown> }>) =>
    action.run(async () => {
      const next = await work();
      await refresh();
      setDone(next);
    });
  type Move = { fromSeatId?: number | null; replace?: "swap" | "off"; also?: boolean };
  const move = (person: ChartPerson, seatId: number | null, how: Move = {}) => api(`${BASE}/people/${person.id}/move`, { body: { seatId, ...how } });
  // From the seat they were dragged from (null: the tray): with two seats, the other one stays theirs.
  const moved = (person: ChartPerson, seat: OrgSeat, from: number | null, also = false) =>
    act(async () => {
      await move(person, seat.id, also ? { also } : { fromSeatId: from });
      return { said: `${person.name} is in ${placeOf(seat)}${also && person.seats.length ? " too" : ""}.`, undo: () => move(person, also ? null : from, { fromSeatId: seat.id }) };
    });
  const offSeat = (person: ChartPerson, from: number | null) =>
    act(async () => {
      await move(person, null, { fromSeatId: from });
      const left = person.seats.length > 1 && from;
      return {
        said: left ? `${person.name} is off that seat and keeps the other.` : `${person.name} has no seat now. ${person.email ? "They can still sign in." : NO_LOGIN}`,
        undo: from ? () => move(person, from, { also: true }) : undefined,
      };
    });

  const drop: Board["drop"] = (to) => {
    const item = held.current;
    held.current = null;
    setDrag(null);
    if (!item) return;
    if (item.kind === "person") {
      if (to.bin) setPop({ kind: "remove", person: item.person });
      else if (to.tray) {
        if (item.from) void offSeat(item.person, item.from);
      } else if (to.seat) {
        if (to.seat.holder?.personId === item.person.id) return;
        if (to.seat.holder) setPop({ kind: "taken", person: item.person, seat: to.seat, from: item.from });
        else void moved(item.person, to.seat, item.from);
      }
      return;
    }
    const team = to.unit;
    if (!team) return;
    if (item.kind === "seat" && item.seat.unitId !== team.id) {
      const { seat } = item;
      void act(async () => {
        await api(`${BASE}/seats/${seat.id}`, { method: "PATCH", body: { unitId: team.id } });
        return { said: `${placeOf(seat)} moved to ${team.name}.`, undo: () => api(`${BASE}/seats/${seat.id}`, { method: "PATCH", body: { unitId: seat.unitId } }) };
      });
    }
    if (item.kind === "unit" && item.unit.id !== team.id && item.unit.parentId !== team.id) {
      const { unit } = item;
      void act(async () => {
        await api(`${BASE}/units/${unit.id}`, { method: "PATCH", body: { parentId: team.id } });
        return { said: `${unit.name} moved under ${team.name}.`, undo: () => api(`${BASE}/units/${unit.id}`, { method: "PATCH", body: { parentId: unit.parentId } }) };
      });
    }
  };
  const gave = (login: OrgLogin | Given) => {
    if (!login.password) return;
    const one = { name: "name" in login ? login.name : (byId.get(login.personId)?.name ?? ""), login: login.login ?? "", password: login.password };
    setGiven((now) => [...now.filter((other) => other.name !== one.name || (other.login && one.login && other.login !== one.login)), one]);
  };
  const board: Board = {
    data,
    byId,
    under,
    drag,
    held,
    setDrag,
    drop,
    open: setPop,
    closed,
    toggle: (id) =>
      setClosed((now) => {
        const next = new Set(now);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    hit,
    finding: Boolean(words),
  };
  const setTab = (key: string) =>
    setParams((now) => {
      const next = new URLSearchParams(now);
      if (key === "chart") next.delete("tab");
      else next.set("tab", key);
      next.delete("hq");
      return next;
    });
  const teams = data.units.filter((unit) => unit.id !== root?.id);
  const allClosed = teams.length > 0 && teams.every((unit) => closed.has(unit.id));

  return (
    <BoardContext.Provider value={board}>
      <PageHead
        title="Company chart"
        sub="Everyone's place, who they report to, and how they sign in."
        actions={
          <>
            <label className="relative">
              <span className="sr-only">Find</span>
              <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <input value={q} onChange={(event) => setQ(event.target.value)} placeholder="Find a person, seat or email" className="w-60 border border-input bg-background pr-3 pl-9 text-sm" />
            </label>
            <Button onClick={() => setPop({ kind: "many" })}>
              <ListPlus size={16} /> Add many
            </Button>
            <Button variant="primary" onClick={() => setPop({ kind: "add" })}>
              <UserPlus size={16} /> Add person
            </Button>
          </>
        }
      >
        <FreshStartNote />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { key: "chart", label: "Chart" },
              { key: "areas", label: "Divisions & areas" },
              { key: "people", label: "People & logins", count: working.length },
              { key: "off", label: "Taken off", count: off.length },
            ]}
          />
          <p className="text-sm text-muted-foreground">
            {seats.length - seats.filter((one) => !one.holder).length} of {seats.length} seats filled
          </p>
        </div>
      </PageHead>

      <GivenLogins given={given} clear={() => setGiven([])} />
      {action.problem && (
        <div className="mb-4">
          <Problem message={action.problem.message} />
        </div>
      )}
      {done && (
        <div role="status" className="fixed bottom-6 left-1/2 z-40 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-lg border border-border bg-background px-4 py-2.5 text-sm shadow-lg">
          <span>{done.said}</span>
          {done.undo && (
            <Button
              small
              disabled={action.busy}
              onClick={() => {
                const undo = done.undo as () => Promise<unknown>;
                void act(async () => {
                  await undo();
                  return { said: "Put back as it was." };
                });
              }}
            >
              Undo
            </Button>
          )}
        </div>
      )}

      {tab === "chart" && root && (
        <div className="grid items-start gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
          <Tray waiting={waiting} />
          <div className={`${CARD} @container min-w-0 overflow-auto select-none bg-muted/30 lg:max-h-[calc(100dvh-7rem)]`}>
            {/* The company stays in the middle of what is seen, however wide its divisions are. */}
            <div className="sticky left-0 z-10 w-[100cqw] px-4 pt-3">
              <div className="mb-2 flex flex-wrap items-center justify-end gap-2">
                <div className="flex items-center rounded-md border border-border bg-background" role="group" aria-label="Size of the chart">
                  <button type="button" aria-label="Smaller" disabled={zoom <= Math.min(...ZOOMS)} onClick={() => setZoom(step(-1))} className="grid size-8 place-items-center text-muted-foreground hover:text-foreground disabled:opacity-40">
                    <Minus size={14} />
                  </button>
                  <span className="w-11 text-center text-xs tabular-nums">{Math.round(zoom * 100)}%</span>
                  <button type="button" aria-label="Bigger" disabled={zoom >= 1} onClick={() => setZoom(step(1))} className="grid size-8 place-items-center text-muted-foreground hover:text-foreground disabled:opacity-40">
                    <Plus size={14} />
                  </button>
                </div>
                <Button small onClick={() => setClosed(allClosed ? new Set() : new Set(teams.map((unit) => unit.id)))}>
                  {allClosed ? "Open every team" : "Close every team"}
                </Button>
              </div>
              <div className="mx-auto w-full max-w-2xl">
                <UnitBox unit={root} top />
              </div>
              <div className="mx-auto h-5 w-px bg-border" aria-hidden="true" />
            </div>
            <div className="w-fit min-w-full px-4 pb-4" style={{ zoom }}>
              <div className="mx-auto flex w-fit items-start gap-4 border-t border-border pt-5">
                {(under.get(root.id) ?? []).map((unit) => (
                  <div key={unit.id} className="relative w-[18rem] shrink-0 before:absolute before:-top-5 before:left-1/2 before:h-5 before:w-px before:bg-border empty:hidden">
                    <UnitBox unit={unit} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
      {tab === "areas" && (
        <AreasTab
          data={data}
          hit={hit}
          refresh={refresh}
          said={(words) => setDone({ said: words })}
          addPerson={(then) => setPop({ kind: "add", then })}
          editUnit={(unit) => setPop({ kind: "unit", unit, parent: null })}
          openSeat={(seat, unit) => setPop({ kind: "seat", seat, unit })}
        />
      )}
      {tab === "people" && <PeopleList people={working.filter((one) => hit([one.name, one.email, one.phone, one.employeeCode, ...one.seats.flatMap((s) => [s.title, s.team, s.login])]))} />}
      {tab === "off" && (
        <OffList
          people={off.filter((one) => hit([one.name, one.email, one.employeeCode]))}
          busy={action.busy}
          back={(person) =>
            void act(async () => {
              gave(await api<OrgLogin>(`${BASE}/people/${person.id}/back`, { body: {} }));
              return { said: `${person.name} is back, with no seat yet and a new one-time password. ${person.email ? "" : NO_LOGIN}` };
            })
          }
        />
      )}

      {pop?.kind === "person" && byId.get(pop.id) && (
        <PersonDialog
          key={pop.id}
          person={byId.get(pop.id) as ChartPerson}
          onClose={() => setPop(null)}
          refresh={refresh}
          gave={gave}
          onSeat={(seat, from, also) => {
            const person = byId.get(pop.id) as ChartPerson;
            setPop(null);
            if (!seat) void offSeat(person, from);
            else if (seat.holder) setPop({ kind: "taken", person, seat, from });
            else void moved(person, seat, from, also);
          }}
        />
      )}
      {pop?.kind === "seat" && <SeatForm seat={pop.seat} unit={pop.unit} onClose={() => setPop(null)} refresh={refresh} place={(person, seat) => (setPop(null), void moved(person, seat, null))} />}
      {pop?.kind === "add" && (
        <AddDialog
          seat={pop.seat}
          seatless={Boolean(pop.then)}
          onClose={() => setPop(null)}
          added={async (login, name) => {
            gave({ name, login: login.login ?? "", password: login.password ?? "" });
            await refresh();
            pop.then?.(login.personId);
            setPop(null);
            setDone({ said: `${name} is added. Copy their login from the top of the page.` });
          }}
        />
      )}
      {pop?.kind === "many" && (
        <ManyDialog
          onClose={() => setPop(null)}
          added={async (rows) => {
            for (const one of rows) if (one.password) gave({ name: one.name, login: one.login ?? "", password: one.password });
            await refresh();
          }}
        />
      )}
      {pop?.kind === "unit" && <UnitForm unit={pop.unit} parent={pop.parent} onClose={() => setPop(null)} refresh={refresh} />}
      {pop?.kind === "taken" && (
        <Dialog title={`${pop.seat.holder?.name} sits there`} sub={`Where does ${pop.seat.holder?.name} go when ${pop.person.name} takes ${placeOf(pop.seat)}?`} onClose={() => setPop(null)} busy={action.busy}>
          <div className="flex flex-wrap justify-end gap-2">
            <Button onClick={() => setPop(null)}>Cancel</Button>
            <Button
              disabled={action.busy}
              onClick={() => {
                const { person, seat, from } = pop;
                setPop(null);
                void act(async () => {
                  await move(person, seat.id, { replace: "off", fromSeatId: from });
                  return { said: `${person.name} is in ${placeOf(seat)}. ${seat.holder?.name} has no seat now.` };
                });
              }}
            >
              No seat for now
            </Button>
            {pop.from && (
              <Button
                variant="primary"
                disabled={action.busy}
                onClick={() => {
                  const { person, seat, from } = pop;
                  setPop(null);
                  void act(async () => {
                    await move(person, seat.id, { replace: "swap", fromSeatId: from });
                    return { said: `${person.name} and ${seat.holder?.name} changed seats.`, undo: () => move(person, from, { replace: "swap", fromSeatId: seat.id }) };
                  });
                }}
              >
                Swap their seats
              </Button>
            )}
          </div>
        </Dialog>
      )}
      {pop?.kind === "remove" && (
        <Dialog
          title={`Take ${pop.person.name} off the company?`}
          sub={`Their login stops now${pop.person.seats.length ? " and their seat falls vacant, keeping its customers and orders" : ""}. You can bring them back from "Taken off".`}
          onClose={() => setPop(null)}
          busy={action.busy}
        >
          <div className="flex justify-end gap-2">
            <Button onClick={() => setPop(null)}>Cancel</Button>
            <Button
              variant="danger"
              disabled={action.busy}
              onClick={() => {
                const { person } = pop;
                setPop(null);
                void act(async () => {
                  await api(`${BASE}/people/${person.id}/remove`, { body: {} });
                  return { said: `${person.name} is taken off.` };
                });
              }}
            >
              Take off
            </Button>
          </div>
        </Dialog>
      )}
    </BoardContext.Provider>
  );
}

function FreshStartNote() {
  const query = useQuery({ queryKey: ["admin", "fresh-start"], queryFn: () => api<FreshStart>("/api/admin/fresh-start") });
  if (!query.data?.offered) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm">
      <span>
        <b className="font-semibold">Before the real people come in:</b> delete the practice people, orders and stock. Online leads, medicines and this chart stay.
      </span>
      <Link to="/admin/start-fresh" className="font-medium text-brand hover:underline">
        See what goes
      </Link>
    </div>
  );
}

/** The logins given while this page is open, to copy or download together. */
function GivenLogins({ given, clear }: { given: Given[]; clear: () => void }) {
  const [copied, setCopied] = useState(false);
  if (!given.length) return null;
  const text = given.map((one) => `${one.name}\nLogin: ${one.login}\nOne-time password: ${one.password}\nOpen: ${window.location.origin}`).join("\n\n");
  const cell = (value: string) => `"${(/^[=+\-@]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`;
  const download = () => {
    const sheet = ["Name,Login,One-time password", ...given.map((one) => [one.name, one.login, one.password].map(cell).join(","))].join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([sheet], { type: "text/csv" }));
    link.download = "new-logins.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  };
  return (
    <section className={`${CARD} mb-4 p-4`} aria-label="New logins">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">{given.length === 1 ? "1 new login" : `${given.length} new logins`}</h2>
          <p className="text-sm text-muted-foreground">Copy them before you leave this page: a password is shown only once. Each person sets their own when they first sign in.</p>
        </div>
        <div className="flex gap-2">
          <Button
            small
            onClick={async () => {
              await navigator.clipboard?.writeText(text).catch(() => undefined);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
          >
            <Copy size={14} /> {copied ? "Copied" : "Copy all"}
          </Button>
          <Button small onClick={download}>
            <Download size={14} /> Download
          </Button>
          <Button small onClick={clear}>
            Done
          </Button>
        </div>
      </div>
      <ul className="mt-3 grid max-h-56 gap-x-6 gap-y-1 overflow-y-auto text-sm sm:grid-cols-2">
        {given.map((one) => (
          <li key={`${one.name} ${one.login}`} className="flex flex-wrap items-baseline gap-x-2 border-t border-border py-1.5">
            <span className="font-medium">{one.name}</span>
            {one.login ? <span className="text-muted-foreground select-all">{one.login}</span> : <span className="text-bad">No email yet: add one to sign in</span>}
            <code className="ml-auto font-semibold select-all">{one.password}</code>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What a box does while something is dragged over it. */
function useDropZone(takes: (drag: Dragged) => boolean, onDrop: () => void) {
  const { drag, held } = useBoard();
  const [over, setOver] = useState(false);
  const ready = Boolean(drag && takes(drag));
  const fits = () => Boolean(held.current && takes(held.current));
  return {
    ready,
    over: over && ready,
    props: {
      onDragOver: (event: DragEvent) => {
        if (!fits()) return;
        event.preventDefault();
        event.stopPropagation();
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (event: DragEvent) => {
        setOver(false);
        if (!fits()) return;
        event.preventDefault();
        event.stopPropagation();
        onDrop();
      },
    },
  };
}

/** Starts dragging `what`. The picture is taken first, then the page changes (Chrome drops a drag whose box changed at once). */
const useDragOf = (what: Dragged) => {
  const { setDrag, held } = useBoard();
  return {
    draggable: true,
    onDragStart: (event: DragEvent) => {
      event.stopPropagation();
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", "move");
      held.current = what;
      setTimeout(() => held.current && setDrag(what), 0);
    },
    onDragEnd: () => {
      held.current = null;
      setDrag(null);
    },
  };
};

/** A person to drag, or press to open. Not a real button: Firefox doesn't drag those. */
function PersonChip({ person, from = null }: { person: ChartPerson; from?: number | null }) {
  const { open } = useBoard();
  const drag = useDragOf({ kind: "person", person, from });
  const show = () => open({ kind: "person", id: person.id });
  return (
    <div
      role="button"
      tabIndex={0}
      {...drag}
      onClick={show}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        show();
      }}
      className="flex w-full min-w-0 cursor-grab items-center gap-2 rounded-md border border-border bg-background px-2 py-1.5 text-left text-sm select-none hover:border-brand/50 active:cursor-grabbing"
    >
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-tint text-[11px] font-semibold text-brand-dark" aria-hidden="true">
        {initials(person.name)}
      </span>
      <span className="min-w-0 flex-1 truncate font-medium">{person.name}</span>
      {person.locked && <span className="text-xs text-bad">Locked</span>}
    </div>
  );
}

function Tray({ waiting }: { waiting: ChartPerson[] }) {
  const { drop, drag, hit, open } = useBoard();
  const tray = useDropZone((one) => one.kind === "person" && one.from !== null, () => drop({ tray: true }));
  const bin = useDropZone((one) => one.kind === "person", () => drop({ bin: true }));
  const shown = waiting.filter((one) => hit([one.name, one.email]));
  return (
    <aside className="flex flex-col gap-3 lg:sticky lg:top-4">
      <section {...tray.props} className={`${CARD} p-3 transition-colors ${tray.over ? "border-brand bg-brand-tint" : tray.ready ? "border-dashed border-brand/50" : ""}`} aria-label="Without a seat">
        <h2 className="text-sm font-semibold">
          Without a seat <span className="font-normal text-muted-foreground">{waiting.length}</span>
        </h2>
        <p className="mt-0.5 mb-2 text-xs text-muted-foreground">{tray.ready ? (
            "Drop here to take them off their seat."
          ) : (
            <>
              <span className="pointer-coarse:hidden">Drag a person onto a seat, or press their name.</span>
              <span className="hidden pointer-coarse:inline">Press a person to give them a seat, or a seat to put someone in it.</span>
            </>
          )}</p>
        <div className="flex max-h-[45dvh] flex-col gap-1.5 overflow-y-auto">
          {shown.map((person) => (
            <PersonChip key={person.id} person={person} />
          ))}
          {!waiting.length && (
            <button type="button" onClick={() => open({ kind: "add" })} className="rounded-md border border-dashed border-border px-3 py-3 text-sm text-muted-foreground hover:border-brand/50 hover:text-foreground">
              Add a person
            </button>
          )}
        </div>
      </section>
      <section
        {...bin.props}
        aria-label="Take off the company"
        className={`flex items-center gap-2 rounded-lg border border-dashed px-3 py-3 pointer-coarse:hidden text-sm transition-colors ${bin.over ? "border-bad bg-bad-tint text-bad" : drag?.kind === "person" ? "border-bad/50 text-bad" : "border-border text-muted-foreground"}`}
      >
        <UserMinus size={16} aria-hidden="true" /> Drop here to take off the company
      </section>
    </aside>
  );
}

function SeatCard({ seat, unit }: { seat: OrgSeat; unit: OrgUnit }) {
  const { drop, byId, open, hit, finding } = useBoard();
  const zone = useDropZone((one) => one.kind === "person", () => drop({ seat, unit }));
  const drag = useDragOf({ kind: "seat", seat });
  const person = seat.holder ? byId.get(seat.holder.personId) : undefined;
  const place = placeOf(seat);
  const found = finding && hit([place, seat.title, seat.login, person?.name, person?.email]);
  return (
    <div
      {...zone.props}
      className={`rounded-lg border p-2 transition-colors ${zone.over ? "border-brand bg-brand-tint" : zone.ready && !seat.holder ? "border-dashed border-brand/60 bg-background" : found ? "border-brand bg-background" : "border-border bg-background"}`}
    >
      <div {...drag} title="Drag to another team, or press to change" className="mb-1.5 flex cursor-grab items-start gap-1 active:cursor-grabbing">
        <span className="mt-0.5 text-muted-foreground/60">
          <GripVertical size={14} aria-hidden="true" />
        </span>
        <button type="button" onClick={() => open({ kind: "seat", seat, unit })} className="group min-w-0 flex-1 cursor-[inherit] text-left" aria-label={`Change the seat ${place}`}>
          <span className="flex items-center gap-1.5">
            <span className="truncate text-[13px] font-semibold group-hover:text-brand" title={place}>
              {place}
            </span>
            {seat.lead && <span className="shrink-0 rounded bg-brand-tint px-1.5 text-[11px] font-medium text-brand-dark">Leads</span>}
            {seat.login && <span className="ml-auto shrink-0 text-xs text-muted-foreground">{seat.login}</span>}
          </span>
          {place !== seat.title && <span className="block truncate text-xs text-muted-foreground">{seat.title}</span>}
        </button>
      </div>
      {person ? (
        <PersonChip person={person} from={seat.id} />
      ) : (
        <button type="button" onClick={() => open({ kind: "seat", seat, unit })} className="w-full rounded-md border border-dashed border-border px-2 py-1.5 text-left text-sm text-muted-foreground hover:border-brand/50 hover:text-foreground">
          {zone.ready ? "Drop here" : "Vacant"}
        </button>
      )}
    </div>
  );
}

function UnitBox({ unit, top = false }: { unit: OrgUnit; top?: boolean }) {
  const { under, closed, toggle, open, drop, hit, finding, byId } = useBoard();
  const zone = useDropZone(
    (one) => (one.kind === "seat" && one.seat.unitId !== unit.id) || (one.kind === "unit" && one.unit.id !== unit.id && one.unit.parentId !== unit.id),
    () => drop({ unit }),
  );
  const drag = useDragOf({ kind: "unit", unit });
  const kids = top ? [] : (under.get(unit.id) ?? []);
  const inside = (one: OrgUnit): OrgSeat[] => [...one.seats, ...(under.get(one.id) ?? []).flatMap(inside)];
  const every = top ? unit.seats : inside(unit);
  const filled = every.filter((seat) => seat.holder).length;
  const matches = (seat: OrgSeat, team: OrgUnit) => {
    const person = seat.holder ? byId.get(seat.holder.personId) : undefined;
    return hit([placeOf(seat), seat.title, seat.login, person?.name, person?.email, team.name]);
  };
  const any = (one: OrgUnit): boolean => one.seats.some((seat) => matches(seat, one)) || hit([one.name]) || (under.get(one.id) ?? []).some(any);
  // Finding shows only the teams it is in; the company stays on top.
  if (finding && !top && !any(unit)) return null;
  const shut = closed.has(unit.id) && !finding;
  const seats = [...unit.seats].sort((a, b) => Number(b.lead) - Number(a.lead)).filter((seat) => !finding || matches(seat, unit));
  return (
    <section
      {...zone.props}
      aria-label={unit.name}
      className={`rounded-xl border p-2.5 transition-colors ${zone.over ? "border-brand bg-brand-tint" : zone.ready ? "border-dashed border-brand/40 bg-background" : top ? "border-brand/40 bg-background" : "border-border bg-card"}`}
    >
      <header {...(top ? {} : { ...drag, title: "Drag under another team, or press to open and close" })} className={`flex items-center gap-1.5 ${top ? "" : "cursor-grab active:cursor-grabbing"}`}>
        {top ? (
          <Building2 size={16} className="text-brand" aria-hidden="true" />
        ) : (
          <span className="text-muted-foreground/60">
            <GripVertical size={15} aria-hidden="true" />
          </span>
        )}
        <button type="button" onClick={() => toggle(unit.id)} aria-expanded={!shut} className="flex min-w-0 flex-1 cursor-[inherit] items-center gap-1 text-left">
          <span className="truncate text-sm font-semibold">{unit.name}</span>
          {shut ? <ChevronRight size={14} className="shrink-0 text-muted-foreground" /> : <ChevronDown size={14} className="shrink-0 text-muted-foreground" />}
          <span className="ml-auto shrink-0 pl-1 text-xs text-muted-foreground tabular-nums">
            {filled}/{every.length}
          </span>
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label={`Change ${unit.name}`} className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
              <MoreHorizontal size={16} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => open({ kind: "seat", seat: null, unit })}>
              <Plus /> Add a seat
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => open({ kind: "unit", unit: null, parent: unit })}>
              <Plus /> {unit.kind === "company" ? "Add a division or team" : "Add a team under it"}
            </DropdownMenuItem>
            {!top && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => open({ kind: "unit", unit, parent: null })}>
                  <Pencil /> Rename, move or delete
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      {!shut && (
        <div className={top ? "mt-2 grid gap-2 sm:grid-cols-2" : "mt-2 flex flex-col gap-2"}>
          {seats.map((seat) => (
            <SeatCard key={seat.id} seat={seat} unit={unit} />
          ))}
          {kids.length > 0 && (
            <div className="flex flex-col gap-2 border-l-2 border-border pl-2">
              {kids.map((kid) => (
                <UnitBox key={kid.id} unit={kid} />
              ))}
            </div>
          )}
          {!seats.length && !kids.length && !finding && (
            <button type="button" onClick={() => open({ kind: "seat", seat: null, unit })} className="rounded-md border border-dashed border-border px-2 py-2 text-left text-sm text-muted-foreground hover:text-foreground">
              Add a seat
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function PeopleList({ people }: { people: ChartPerson[] }) {
  const { open } = useBoard();
  if (!people.length) return <NoResults title="Nobody here">Try another word, or add a person.</NoResults>;
  return (
    <div className={`${CARD} overflow-x-auto`}>
      <table className="w-full text-left text-sm">
        <thead className="text-muted-foreground">
          <tr className="border-b border-border [&>th]:px-4 [&>th]:py-3 [&>th]:font-medium [&>th]:whitespace-nowrap">
            <th>Name</th>
            <th>Seat</th>
            <th>Reports to</th>
            <th>Signs in with</th>
            <th>Password</th>
            <th>Last sign-in</th>
          </tr>
        </thead>
        <tbody>
          {people.map((one) => (
            <tr key={one.id} onClick={() => open({ kind: "person", id: one.id })} className="cursor-pointer border-b border-border last:border-b-0 hover:bg-muted/50 [&>td]:px-4 [&>td]:py-3 [&>td]:align-top">
              <td>
                <button type="button" className="text-left font-medium hover:text-brand">
                  {one.name}
                </button>
                <span className="block text-xs text-muted-foreground">{one.employeeCode ?? "No employee ID"}</span>
              </td>
              <td>
                {one.seats.length ? (
                  one.seats.map((seat) => (
                    <span key={seat.id} className="block">
                      {seat.title} <span className="text-muted-foreground">· {seat.team}</span>
                    </span>
                  ))
                ) : (
                  <span className="text-muted-foreground">No seat</span>
                )}
              </td>
              <td>{one.boss ?? <span className="text-muted-foreground">Nobody above</span>}</td>
              <td>
                {!one.email && !one.seats.length && <span className="text-bad">No email yet</span>}
                {one.email && <span className="block break-all">{one.email}</span>}
                {one.seats.map((seat) => seat.login && <LoginId key={seat.id} login={seat.login} small={Boolean(one.email)} />)}
              </td>
              <td className="whitespace-nowrap">{PASSWORD_WORDS[one.password]}</td>
              <td className="whitespace-nowrap">{one.lastSignInAt ? timeLabel(one.lastSignInAt) : <span className="text-muted-foreground">Never</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LoginId({ login, small }: { login: string; small: boolean }) {
  const { data } = useBoard();
  return (
    <span className={`block break-all ${small ? "text-xs text-muted-foreground" : ""}`}>
      {login}@{data.loginDomain}
    </span>
  );
}

function OffList({ people, busy, back }: { people: ChartPerson[]; busy: boolean; back: (person: ChartPerson) => void }) {
  if (!people.length) return <NoResults title="Nobody was taken off">People you take off the company wait here, to bring back if you need them.</NoResults>;
  return (
    <ul className={`${CARD} divide-y divide-border`}>
      {people.map((one) => (
        <li key={one.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
          <span>
            <span className="font-medium">{one.name}</span>
            <span className="block text-xs text-muted-foreground">
              {[one.email, one.leftOn && `last day ${dayLabel(one.leftOn)}`].filter(Boolean).join(" · ")}
            </span>
          </span>
          <Button small disabled={busy} onClick={() => back(one)}>
            Bring back
          </Button>
        </li>
      ))}
    </ul>
  );
}

/** Every seat to pick from, the vacant ones first. */
function SeatOptions({ except, vacantOnly = false }: { except?: number[]; vacantOnly?: boolean }) {
  const { data } = useBoard();
  const all = data.units.flatMap((unit) => unit.seats.map((seat) => ({ seat, unit }))).filter(({ seat }) => !except?.includes(seat.id));
  const option = ({ seat, unit }: { seat: OrgSeat; unit: OrgUnit }) => (
    <option key={seat.id} value={seat.id}>
      {[unit.name, placeOf(seat), placeOf(seat) === seat.title ? null : seat.title, seat.holder?.name].filter(Boolean).join(" · ")}
    </option>
  );
  const taken = all.filter(({ seat }) => seat.holder);
  return (
    <>
      <optgroup label="Vacant">{all.filter(({ seat }) => !seat.holder).map(option)}</optgroup>
      {!vacantOnly && taken.length > 0 && <optgroup label="Someone sits there">{taken.map(option)}</optgroup>}
    </>
  );
}

const seatById = (data: CompanyChart, id: number) => data.units.flatMap((unit) => unit.seats).find((seat) => seat.id === id) ?? null;

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-border pt-4">
      <h3 className="font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function PersonDialog({
  person,
  onClose,
  refresh,
  gave,
  onSeat,
}: {
  person: ChartPerson;
  onClose: () => void;
  refresh: () => Promise<unknown>;
  gave: (login: OrgLogin) => void;
  onSeat: (seat: OrgSeat | null, from: number | null, also: boolean) => void;
}) {
  const { data, open } = useBoard();
  const action = useAction();
  const [name, setName] = useState(person.name);
  const [phone, setPhone] = useState(person.phone ?? "");
  const [code, setCode] = useState(person.employeeCode ?? "");
  const [email, setEmail] = useState(person.email ?? "");
  const [seatId, setSeatId] = useState("");
  const [also, setAlso] = useState(false);
  const [given, setGiven] = useState<OrgLogin | null>(null);
  const [saved, setSaved] = useState("");
  const me = person.id === data.me;
  const save = (event: FormEvent) => {
    event.preventDefault();
    setSaved("");
    void action.run(async () => {
      if (email.trim().toLowerCase() !== (person.email ?? "")) await api(`${BASE}/people/${person.id}/email`, { body: { email } });
      if (name !== person.name || phone !== (person.phone ?? "") || code !== (person.employeeCode ?? ""))
        await api(`${BASE}/people/${person.id}`, { method: "PATCH", body: { name, phone, employeeCode: code } });
      await refresh();
      setSaved("Saved.");
    });
  };
  return (
    <Dialog noDraft
      title={person.name}
      sub={person.seats.length ? `${person.seats.map((one) => `${one.title}, ${one.team}`).join(" and ")}${person.boss ? `. Reports to ${person.boss}` : ""}.` : "No seat yet."}
      onClose={onClose}
      busy={action.busy}
    >
      <div className="flex flex-col gap-4">
        <form data-no-draft onSubmit={save} className="flex flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Label text="Name" error={action.at("name")}>
              <input value={name} onChange={(event) => setName(event.target.value)} className={FIELD} required />
            </Label>
            <Label text="Email they sign in with" error={action.at("email")}>
              <input type="email" value={email} disabled={me} onChange={(event) => setEmail(event.target.value)} className={FIELD} />
            </Label>
            <Label text="Mobile" error={action.at("phone")}>
              <input value={phone} onChange={(event) => setPhone(event.target.value)} className={FIELD} />
            </Label>
            <Label text="Employee ID" error={action.at("employeeCode")}>
              <input value={code} onChange={(event) => setCode(event.target.value)} className={FIELD} />
            </Label>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span role="status" className="text-sm text-muted-foreground">
              {saved}
            </span>
            <Button type="submit" variant="primary" disabled={action.busy}>
              Save
            </Button>
          </div>
        </form>

        {!me && (
          <Part title="Password">
            {given?.password ? (
              <p>
                One-time password: <code className="font-semibold select-all">{given.password}</code>
                <span className="block text-sm text-muted-foreground">Shown only now. It also waits on top of the page to copy.</span>
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                {person.password === "own" ? "They set their own password, and nobody can see it. " : person.password === "temporary" ? "They have a one-time password and haven't used it yet. " : "They have no password yet. "}
                If they forgot it, give a new one.
              </p>
            )}
            <div>
              <Button
                disabled={action.busy}
                onClick={() =>
                  void action.run(async () => {
                    const login = await api<OrgLogin>(`${BASE}/people/${person.id}/password`, { body: {} });
                    setGiven(login);
                    gave(login);
                    await refresh();
                  })
                }
              >
                <KeyRound size={15} /> Give a new password
              </Button>
            </div>
          </Part>
        )}

        <Part title={person.seats.length > 1 ? "Seats" : "Seat"}>
          {person.seats.map((one) => (
            <div key={one.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {one.title} <span className="text-muted-foreground">· {one.team}</span>
              </span>
              {!me && (
                <Button small disabled={action.busy} onClick={() => onSeat(null, one.id, false)}>
                  Take off this seat
                </Button>
              )}
            </div>
          ))}
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1 basis-56">
              <Label text={person.seats.length ? "Move to" : "Put in"}>
                <select value={seatId} onChange={(event) => setSeatId(event.target.value)} className={FIELD}>
                  <option value="">Pick a seat</option>
                  <SeatOptions except={person.seats.map((one) => one.id)} vacantOnly={also} />
                </select>
              </Label>
            </div>
            <Button variant="primary" disabled={!seatId || action.busy} onClick={() => onSeat(seatById(data, Number(seatId)), person.seats[0]?.id ?? null, also)}>
              {also ? "Give it too" : person.seats.length ? "Move" : "Put here"}
            </Button>
          </div>
          {person.seats.length > 0 && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={also}
                onChange={(event) => {
                  setAlso(event.target.checked);
                  setSeatId("");
                }}
                className="size-4 accent-[var(--color-brand)]"
              />
              They keep the seat they have, and take this one too
            </label>
          )}
        </Part>
        <Problem message={action.general(["name", "email", "phone", "employeeCode"])} />
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
          {person.role !== "admin" ? (
            <Link to={`/hr/people/${person.id}`} className="text-sm font-medium text-brand hover:underline">
              Open the full record
            </Link>
          ) : (
            <span />
          )}
          {!me && person.role !== "ceo" && (
            <Button variant="danger" disabled={action.busy} onClick={() => open({ kind: "remove", person })}>
              <UserMinus size={15} /> Take off the company
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
}

/** A seat's job, team and boss; who sits there; a new one, or one deleted. */
function SeatForm({
  seat,
  unit,
  onClose,
  refresh,
  place,
}: {
  seat: OrgSeat | null;
  unit: OrgUnit;
  onClose: () => void;
  refresh: () => Promise<unknown>;
  place: (person: ChartPerson, seat: OrgSeat) => void;
}) {
  const { data, open, byId } = useBoard();
  const action = useAction();
  const [title, setTitle] = useState(seat?.title ?? "");
  const [module, setModule] = useState<Role>(seat?.module ?? (unit.kind === "department" ? "staff" : "medrep"));
  const [works, setWorks] = useState<string>(seat?.works ?? "");
  const [lead, setLead] = useState(seat?.lead ?? false);
  const [team, setTeam] = useState(String(unit.id));
  const [boss, setBoss] = useState(seat?.reportsToSeatId ? String(seat.reportsToSeatId) : "");
  const [who, setWho] = useState("");
  const free = data.people.filter((one) => one.active && !one.seats.length && one.id !== data.me);
  const shown = seat ? WORK_ORDER.concat(WORK_ORDER.includes(seat.module) ? [] : [seat.module]) : WORK_ORDER;
  const save = (event: FormEvent) => {
    event.preventDefault();
    void action
      .run(async () => {
        const body = {
          unitId: Number(team),
          title,
          lead,
          reportsToSeatId: boss ? Number(boss) : null,
          ...(!seat || module !== seat.module ? { module } : {}),
          ...(module === "medrep" ? { works: works || null } : {}),
        };
        if (seat) await api(`${BASE}/seats/${seat.id}`, { method: "PATCH", body });
        else await api(`${BASE}/seats`, { body });
        await refresh();
      })
      .then((ok) => ok && onClose());
  };
  return (
    <Dialog noDraft title={seat ? placeOf(seat) : `Add a seat in ${unit.name}`} sub={seat ? (seat.holder ? `${seat.holder.name} sits here.` : "Vacant.") : "A seat is a position. Add it first, then put a person in it."} onClose={onClose} busy={action.busy}>
      <div className="flex flex-col gap-4">
        {seat && !seat.holder && (
          <section className="flex flex-col gap-3">
            <h3 className="font-semibold">Put someone here</h3>
            <div className="flex flex-wrap items-end gap-2">
              {free.length > 0 && (
                <>
                  <div className="min-w-0 flex-1 basis-48">
                    <Label text="Someone without a seat">
                      <select value={who} onChange={(event) => setWho(event.target.value)} className={FIELD}>
                        <option value="">Pick a person</option>
                        {free.map((one) => (
                          <option key={one.id} value={one.id}>
                            {one.name}
                          </option>
                        ))}
                      </select>
                    </Label>
                  </div>
                  <Button variant="primary" disabled={!who} onClick={() => place(byId.get(Number(who)) as ChartPerson, seat)}>
                    Put here
                  </Button>
                </>
              )}
              <Button onClick={() => open({ kind: "add", seat })}>
                <UserPlus size={15} /> Add a new person
              </Button>
            </div>
          </section>
        )}
        {seat && !seat.lead && seat.module === "medrep" && seat.works === "field" && (
          <p className="text-sm">
            <Link to={`/admin/company?tab=areas&hq=${seat.id}`} onClick={onClose} className="font-medium text-brand hover:underline">
              Its headquarter and places on the map
            </Link>
          </p>
        )}
        <form data-no-draft onSubmit={save} className={`flex flex-col gap-3 ${seat && !seat.holder ? "border-t border-border pt-4" : ""}`}>
          {seat && <h3 className="font-semibold">The seat</h3>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Label text="Designation" error={action.at("title")}>
              <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Medical Representative" className={FIELD} required />
            </Label>
            <Label text="Screens it opens" error={action.at("module")}>
              <select value={module} onChange={(event) => setModule(event.target.value as Role)} className={FIELD}>
                {shown.map((one) => (
                  <option key={one} value={one}>
                    {WORK[one].label}
                  </option>
                ))}
              </select>
            </Label>
            <Label text="Team" error={action.at("unitId")}>
              <select value={team} onChange={(event) => setTeam(event.target.value)} className={FIELD}>
                {data.units.map((one) => (
                  <option key={one.id} value={one.id}>
                    {one.name}
                  </option>
                ))}
              </select>
            </Label>
            <Label text="Reports to" error={action.at("reportsToSeatId")}>
              <select value={boss} onChange={(event) => setBoss(event.target.value)} className={FIELD}>
                <option value="">The team's lead</option>
                {data.units.flatMap((one) =>
                  one.seats
                    .filter((other) => other.id !== seat?.id)
                    .map((other) => (
                      <option key={other.id} value={other.id}>
                        {[one.name, placeOf(other), other.holder?.name ?? "vacant"].join(" · ")}
                      </option>
                    )),
                )}
              </select>
            </Label>
            {module === "medrep" && (
              <Label text="Works">
                <select value={works} onChange={(event) => setWorks(event.target.value)} className={FIELD}>
                  <option value="">As the team's channel does</option>
                  <option value="field">In the field</option>
                  <option value="office">From the office</option>
                </select>
              </Label>
            )}
          </div>
          <p className="text-sm text-muted-foreground">{WORK[module].does}</p>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={lead} onChange={(event) => setLead(event.target.checked)} className="size-4 accent-[var(--color-brand)]" />
            This seat leads the team: the others in it report here
          </label>
          {action.at("lead") && <p className="text-xs font-medium text-bad">{action.at("lead")}</p>}
          <Problem message={action.general(["title", "module", "unitId", "reportsToSeatId", "lead"])} />
          <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-4">
            {seat && !seat.holder ? (
              <SureButton
                word="Delete the seat"
                busy={action.busy}
                press={() =>
                  void action
                    .run(async () => {
                      await api(`${BASE}/seats/${seat.id}/close`, { body: {} });
                      await refresh();
                    })
                    .then((ok) => ok && onClose())
                }
              />
            ) : (
              <span />
            )}
            <Button type="submit" variant="primary" disabled={action.busy}>
              {seat ? "Save" : "Add the seat"}
            </Button>
          </div>
        </form>
      </div>
    </Dialog>
  );
}

function AddDialog({ seat, seatless = false, onClose, added }: { seat?: OrgSeat; seatless?: boolean; onClose: () => void; added: (login: OrgLogin, name: string) => Promise<void> }) {
  const action = useAction();
  const [form, setForm] = useState({ name: "", email: "", phone: "", employeeCode: "", seatId: seat ? String(seat.id) : "" });
  const field = (key: keyof typeof form) => ({ value: form[key], onChange: (event: { target: { value: string } }) => setForm((now) => ({ ...now, [key]: event.target.value })), className: FIELD });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      const login = await api<OrgLogin>(`${BASE}/people`, { body: { ...form, seatId: form.seatId ? Number(form.seatId) : null } });
      await added(login, form.name.trim());
    });
  };
  return (
    <Dialog title="Add a person" sub="Their login is made now, with a one-time password to hand them." onClose={onClose} busy={action.busy}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Label text="Name" error={action.at("name")}>
            <input {...field("name")} required />
          </Label>
          <Label text="Email they sign in with" error={action.at("email")}>
            <input type="email" {...field("email")} required />
          </Label>
          <Label text="Mobile (optional)" error={action.at("phone")}>
            <input {...field("phone")} />
          </Label>
          <Label text="Employee ID (optional)" error={action.at("employeeCode")}>
            <input {...field("employeeCode")} />
          </Label>
        </div>
        {seatless ? (
          <p className="text-sm text-muted-foreground">They get their seat when you save the form behind this.</p>
        ) : (
          <>
            <Label text="Seat" error={action.at("seatId")}>
              <select {...field("seatId")}>
                <option value="">No seat yet</option>
                <SeatOptions vacantOnly />
              </select>
            </Label>
            <p className="text-sm text-muted-foreground">The seat decides their designation, team, boss and screens. With no seat yet, they can sign in but open no one's work.</p>
          </>
        )}
        <Problem message={action.general(["name", "email", "phone", "employeeCode", "seatId"])} />
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={action.busy}>
            {action.busy ? "Adding…" : "Add person"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function ManyDialog({ onClose, added }: { onClose: () => void; added: (rows: AddedMany[]) => Promise<void> }) {
  const action = useAction();
  const [text, setText] = useState("");
  const [result, setResult] = useState<AddedMany[] | null>(null);
  const people = useMemo(() => parsePeople(text), [text]);
  const wrong = result?.filter((one) => one.problem) ?? [];
  if (result)
    return (
      <Dialog title={`${result.length - wrong.length} of ${result.length} added`} sub="Their logins and one-time passwords wait on top of the page." onClose={onClose}>
        {wrong.length > 0 && (
          <ul className="mb-4 flex flex-col gap-1.5">
            {wrong.map((one) => (
              <li key={one.row}>
                <b className="font-semibold">{one.name || `Line ${one.row}`}</b>: {one.problem}
              </li>
            ))}
          </ul>
        )}
        <div className="flex justify-end">
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </div>
      </Dialog>
    );
  return (
    <Dialog title="Add many people" sub="One person a line, or paste the rows from Excel: name, email, mobile, seat's login ID. Only the name and email are needed." onClose={onClose} busy={action.busy} wide>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void action.run(async () => {
            const answer = await api<{ rows: AddedMany[] }>(`${BASE}/people/many`, { body: { people } });
            await added(answer.rows);
            setResult(answer.rows);
          });
        }}
        className="flex flex-col gap-3"
      >
        <Label text="People">
          <textarea value={text} onChange={(event) => setText(event.target.value)} rows={10} placeholder={"Name, email, mobile, hos1"} className={`${FIELD} !h-auto py-2 font-mono`} />
        </Label>
        <p className="text-sm text-muted-foreground">A seat's login ID (hos1, fin2…) is on its card. Left empty, the person waits without a seat, to drag onto one.</p>
        <Problem message={action.problem?.message} />
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={action.busy || !people.length}>
            {action.busy ? "Adding…" : people.length ? `Add ${people.length} ${people.length === 1 ? "person" : "people"}` : "Add"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

const KINDS = [
  { value: "business", label: "Division" },
  { value: "team", label: "Team" },
  { value: "line", label: "Business line" },
  { value: "department", label: "Department" },
];

/** A delete that asks once more in its own place: the first press only arms it. */
function SureButton({ word, busy, press }: { word: string; busy: boolean; press: () => void }) {
  const [sure, setSure] = useState(false);
  if (!sure)
    return (
      <Button variant="danger" disabled={busy} onClick={() => setSure(true)}>
        <Trash2 size={15} /> {word}
      </Button>
    );
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Button variant="danger" disabled={busy} onClick={press}>
        <Trash2 size={15} /> Yes, delete it
      </Button>
      <Button disabled={busy} onClick={() => setSure(false)}>
        Keep it
      </Button>
    </span>
  );
}

function UnitForm({ unit, parent, onClose, refresh }: { unit: OrgUnit | null; parent: OrgUnit | null; onClose: () => void; refresh: () => Promise<unknown> }) {
  const { data } = useBoard();
  const action = useAction();
  const [name, setName] = useState(unit?.name ?? "");
  // A division sits right under the company; a team in any of its boxes.
  const top = parent?.kind === "company";
  const [kind, setKind] = useState(top ? "business" : "team");
  const [under, setUnder] = useState(String(unit?.parentId ?? parent?.id ?? ""));
  const [sellsLike, setSellsLike] = useState("");
  // A division is made the same way here and on "Divisions & areas": under the company, selling as picked.
  const division = !unit && kind === "business";
  const inside = (id: number): OrgUnit[] => data.units.filter((one) => one.parentId === id && one.channel?.code !== "PAP").flatMap((one) => [one, ...inside(one.id)]);
  const goes = unit ? inside(unit.id) : [];
  const seats = unit ? [unit, ...goes].flatMap((one) => one.seats) : [];
  const sitting = seats.filter((one) => one.holder).length;
  const finish = (work: () => Promise<unknown>) =>
    void action
      .run(async () => {
        await work();
        await refresh();
      })
      .then((ok) => ok && onClose());
  return (
    <Dialog noDraft title={unit ? unit.name : top ? "Add a division, department or team" : `Add a team under ${parent?.name}`} onClose={onClose} busy={action.busy}>
      <form data-no-draft
        onSubmit={(event) => {
          event.preventDefault();
          finish(() =>
            unit
              ? api(`${BASE}/units/${unit.id}`, { method: "PATCH", body: { name, parentId: Number(under) } })
              : division
                ? api(`${BASE}/areas`, { body: { division: { name, sellsLike } } })
                : api(`${BASE}/units`, { body: { name, kind, parentId: Number(under) } }),
          );
        }}
        className="flex flex-col gap-3"
      >
        <Label text="Name" error={action.at("name") ?? action.at("divisionName")}>
          <input value={name} onChange={(event) => setName(event.target.value)} className={FIELD} required />
        </Label>
        <div className="grid gap-3 sm:grid-cols-2">
          {!unit && (
            <Label text="What it is">
              <select value={kind} onChange={(event) => setKind(event.target.value)} className={FIELD}>
                {KINDS.filter((one) => top || one.value !== "business").map((one) => (
                  <option key={one.value} value={one.value}>
                    {one.label}
                  </option>
                ))}
              </select>
            </Label>
          )}
          {division ? (
            <Label text="It sells to" error={action.at("sellsLike")}>
              <SellsLike value={sellsLike} set={setSellsLike} />
            </Label>
          ) : (
          <Label text="Under" error={action.at("parentId")}>
            <select value={under} onChange={(event) => setUnder(event.target.value)} className={FIELD}>
              {data.units
                .filter((one) => one.id !== unit?.id)
                .map((one) => (
                  <option key={one.id} value={one.id}>
                    {one.name}
                  </option>
                ))}
            </select>
          </Label>
          )}
        </div>
        <Problem message={action.general(["name", "parentId", "divisionName", "sellsLike"])} />
        <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-4">
          {unit ? (
            unit.kind === "company" ? (
              <span />
            ) : sitting > 0 ? (
              <p className="max-w-64 text-sm text-muted-foreground">
                To delete it, first move the {sitting === 1 ? "person" : `${sitting} people`} who {sitting === 1 ? "sits" : "sit"} in it.
              </p>
            ) : (
              <SureButton
                word={seats.length || goes.length ? `Delete it, with ${[seats.length && `${seats.length} empty ${seats.length === 1 ? "seat" : "seats"}`, goes.length && `${goes.length} ${goes.length === 1 ? "team" : "teams"}`].filter(Boolean).join(" and ")}` : "Delete it"}
                busy={action.busy}
                press={() => finish(() => api(`${BASE}/units/${unit.id}/close`, { body: { all: true } }))}
              />
            )
          ) : (
            <span />
          )}
          <Button type="submit" variant="primary" disabled={action.busy}>
            {unit ? "Save" : `Add the ${(KINDS.find((one) => one.value === kind)?.label ?? "team").toLowerCase()}`}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
