// The Company chart's "Divisions & areas" (docs/PLAN.md 54; Aryan, 25 Dec 2026: "on the map, one
// place where we pick: this one handles this area, this is the head, this the team lead", "in the
// same place where the people are added; divisions and headquarters we pick ourselves"). Divisions,
// their teams and headquarters on one side, the map on the other. Press a place (or several) and say
// who handles it; press a headquarter to change it. One form, one save.

import type { AreaSave, ChartPerson, CompanyChart, OrgSeat, OrgUnit, Sitter } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { MapPinned, Pencil, Plus, Search, Trash2, UserPlus, X } from "lucide-react";
import { type FormEvent, useCallback, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api";
import { FIELD } from "../org/dialogs";
import { chainOf, fetchJson, type Index, LEVEL_WORD, type Place, placeWord, regionWords } from "../places/geo";
import { seatPlace } from "../team/hq-name";
import { Button, CARD, Label, PageState, Problem, useAction } from "../ui";
import { AreasMap, type PickLevel } from "./areas-map";
import { holderOf, insideOthers, toggle } from "./areas-picks";

/** How a division's orders work, in the words the Admin picks by; it can be called anything. */
export const SELLS = [
  ["HOSP", "Hospitals, in the field"],
  ["RX Business", "Doctors and their patients, in the field"],
  ["MD Telesales", "Patients and doctors, by phone and Messenger"],
  ["TeleSales", "Hospitals and doctors, by phone"],
  ["B2B", "Distributors and drugstores"],
  ["CLIDP", "CLIDP distributors and drugstores"],
  ["BID", "Government bidding"],
  ["MT", "Modern trade"],
] as const;
/** Those who sell from the office unless places are picked for them. */
const BY_PHONE = ["MD Telesales", "TeleSales", "B2B", "CLIDP", "BID"];
// None blue: the sea is.
const COLOURS = ["#ea580c", "#16a34a", "#db2777", "#7c3aed", "#ca8a04", "#0f766e", "#dc2626", "#65a30d", "#c026d3", "#92400e", "#059669", "#9333ea"];
const LEVELS: [PickLevel, string][] = [
  ["region", "Regions"],
  ["province", "Provinces"],
  ["town", "Cities & towns"],
];
/** The list first, then as many more as needed, each apart from the last and none the sea's blue. */
const colour = (at: number) => {
  const hue = (at * 137.5) % 310;
  return COLOURS[at] ?? `hsl(${Math.round(hue > 185 ? hue + 50 : hue)}, 60%, ${at % 2 ? 30 : 62}%)`;
};
const listOf = (names: string[], most = 3) => (names.length > most ? `${names.slice(0, most).join(", ")} and ${names.length - most} more` : names.join(", "));

type Hq = { seat: OrgSeat; unit: OrgUnit; division: OrgUnit; name: string; person: string | null; places: string[] };
type Division = { unit: OrgUnit; colour: string; head: OrgSeat | null; teams: OrgUnit[]; hqs: Hq[]; desks: { seat: OrgSeat; unit: OrgUnit }[]; places: string[] };
type Form = {
  /** pick: places first, then whose; hq / division: that one, its places exactly those picked. */
  on: { kind: "pick" } | { kind: "hq"; seatId: number } | { kind: "division"; unitId: number };
  picked: string[];
  division: string;
  divisionName: string;
  sellsLike: string;
  team: string;
  teamName: string;
  hq: string;
  /** null: not typed yet, so it follows the places. */
  hqName: string | null;
  /** A new one's work; null: as its kind of division usually does. */
  office: boolean | null;
  head: Who;
  lead: Who;
  person: Who;
  inside: boolean;
};
/** "": as it is now; "none": nobody; else a person. */
type Who = { id: string; keep: boolean };
const NOW: Who = { id: "", keep: false };
const EMPTY: Form = { on: { kind: "pick" }, picked: [], division: "", divisionName: "", sellsLike: "", team: "", teamName: "", hq: "new", hqName: null, office: null, head: NOW, lead: NOW, person: NOW, inside: false };

const fromOffice = (seat: OrgSeat) => seat.works === "office" || seat.module === "online";
const leadOf = (unit: OrgUnit | null | undefined) => unit?.seats.find((seat) => seat.lead) ?? null;

/** The divisions as the chart has them, with their teams, headquarters and places. */
function readDivisions(data: CompanyChart): Division[] {
  const byId = new Map(data.units.map((unit) => [unit.id, unit]));
  const divisionOf = (unit: OrgUnit | undefined): OrgUnit | null => (!unit ? null : unit.kind === "business" ? unit : divisionOf(unit.parentId === null ? undefined : byId.get(unit.parentId)));
  const divisions = data.units.filter((unit) => unit.kind === "business" && unit.channel?.code !== "PAP");
  return divisions.map((unit, at) => {
    const teams = data.units.filter((one) => one.id !== unit.id && one.kind !== "business" && divisionOf(one)?.id === unit.id);
    const selling = [unit, ...teams].flatMap((one) => one.seats.filter((seat) => !seat.lead && ["medrep", "online"].includes(seat.module)).map((seat) => ({ seat, unit: one })));
    return {
      unit,
      colour: colour(at),
      head: leadOf(unit),
      teams,
      hqs: selling
        .filter(({ seat }) => !fromOffice(seat))
        .map(({ seat, unit: own }) => ({
          seat,
          unit: own,
          division: unit,
          name: seatPlace(seat, seat.holder?.name ?? null),
          person: seat.holder?.name ?? null,
          places: data.map.hqs.filter((one) => one.seatId === seat.id).map((one) => one.code),
        })),
      desks: selling.filter(({ seat }) => fromOffice(seat)),
      places: data.map.divisions.filter((one) => one.unitId === unit.id).map((one) => one.code),
    };
  });
}

export function AreasTab(props: {
  data: CompanyChart;
  hit: (text: (string | null | undefined)[]) => boolean;
  refresh: () => Promise<unknown>;
  said: (words: string) => void;
  addPerson: (then: (personId: number) => void) => void;
  editUnit: (unit: OrgUnit) => void;
  openSeat: (seat: OrgSeat, unit: OrgUnit) => void;
}) {
  const index = useQuery({ queryKey: ["geo", "index"], queryFn: () => fetchJson<Index>("/maps/geo/index.json"), staleTime: Number.POSITIVE_INFINITY });
  if (!index.data) return <PageState query={index} what="the map" />;
  return <Areas {...props} index={index.data} />;
}

function Areas({ data, hit, refresh, said, addPerson, editUnit, openSeat, index }: Parameters<typeof AreasTab>[0] & { index: Index }) {
  const [params, setParams] = useSearchParams();
  const places = useMemo(() => new Map(index.places.map((place) => [place.code, place])), [index]);
  const divisions = useMemo(() => readDivisions(data), [data]);
  const hqs = useMemo(() => new Map(divisions.flatMap((one) => one.hqs.map((hq) => [hq.seat.id, hq] as const))), [divisions]);
  const unitOf = useCallback((seatId: number) => hqs.get(seatId)?.division.id ?? null, [hqs]);
  const holder = useMemo(() => holderOf(places, data.map, unitOf), [places, data.map, unitOf]);
  const [level, setLevel] = useState<PickLevel>("province");
  const [focus, setFocus] = useState<number | null>(null);
  const [go, setGo] = useState<{ box: Place["box"]; n: number } | null>(null);
  const [free, setFree] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const word = (code: string) => {
    const place = places.get(code);
    return place ? placeWord(place) : code;
  };

  const editHq = (hq: Hq): Form => ({
    ...EMPTY,
    on: { kind: "hq", seatId: hq.seat.id },
    picked: hq.places,
    division: String(hq.division.id),
    team: hq.unit.id === hq.division.id ? "" : String(hq.unit.id),
    hq: String(hq.seat.id),
  });
  // A link from the chart opens its headquarter here (?tab=areas&hq=12).
  const linked = hqs.get(Number(params.get("hq")));
  const [form, setForm] = useState<Form | null>(() => (linked ? editHq(linked) : null));
  const show = (codes: string[]) => {
    const boxes = codes.flatMap((code) => places.get(code)?.box ?? []);
    if (!boxes.length) return;
    const at = (n: number) => boxes.filter((_, i) => i % 4 === n);
    setGo({ box: [Math.min(...at(0)), Math.min(...at(1)), Math.max(...at(2)), Math.max(...at(3))], n: Date.now() });
  };
  const open = (next: Form | null) => {
    setForm(next);
    if (params.has("hq"))
      setParams(
        (now) => {
          const rest = new URLSearchParams(now);
          rest.delete("hq");
          return rest;
        },
        { replace: true },
      );
    panel.current?.scrollTo({ top: 0 });
  };
  const openHq = (hq: Hq) => {
    open(editHq(hq));
    show(hq.places);
  };

  const press = (place: Place) => {
    if (form) return setForm({ ...form, picked: toggle(places, form.picked, place.code) });
    const now = holder(place.code);
    const hq = now.seatId === null ? undefined : hqs.get(now.seatId);
    const only = divisions.length === 1 ? divisions[0]?.unit.id : undefined;
    open({
      ...EMPTY,
      picked: [place.code],
      division: String(now.unitId ?? focus ?? only ?? ""),
      team: hq && hq.unit.id !== hq.division.id ? String(hq.unit.id) : "",
      hq: hq ? String(hq.seat.id) : "new",
    });
  };
  const whose = (code: string) => {
    const now = holder(code);
    const hq = now.seatId === null ? undefined : hqs.get(now.seatId);
    if (hq) return [hq.division.name, hq.unit.id === hq.division.id ? null : hq.unit.name, hq.name, hq.person ?? "vacant"].filter(Boolean).join(" › ");
    const division = divisions.find((one) => one.unit.id === now.unitId);
    return division ? `${division.unit.name} › no headquarter yet` : "Nobody yet";
  };

  const paint = useMemo(() => {
    const byDivision = new Map(divisions.map((one) => [one.unit.id, one.colour]));
    const within = new Map((divisions.find((one) => one.unit.id === focus)?.hqs ?? []).map((hq, at) => [hq.seat.id, colour(at)]));
    return (code: string) => {
      const now = holder(code);
      if (now.unitId === null) return { fill: "#94a3b8", op: 0.12 };
      if (focus !== null && now.unitId !== focus) return { fill: "#94a3b8", op: 0.22 };
      if (focus !== null) return now.seatId === null ? { fill: byDivision.get(focus) ?? "#94a3b8", op: 0.2 } : { fill: within.get(now.seatId) ?? "#94a3b8", op: 0.6 };
      return { fill: byDivision.get(now.unitId) ?? "#94a3b8", op: now.seatId === null ? 0.25 : 0.6 };
    };
  }, [divisions, focus, holder]);
  const given = useMemo(
    () => [...new Set([...data.map.divisions, ...data.map.hqs].map((one) => one.code))].filter((code) => ["city", "municipality"].includes(places.get(code)?.level ?? "")),
    [data.map, places],
  );
  const nobody = useMemo(() => index.places.filter((one) => one.level === "province" && holder(one.code).seatId === null).sort((a, b) => a.name.localeCompare(b.name)), [index, holder]);
  const shown = divisions
    .map((one) => ({ ...one, desks: one.desks.filter(({ seat, unit }) => hit([one.unit.name, unit.name, seat.title, seat.area?.name, seat.holder?.name])), hqs: one.hqs.filter((hq) => hit([one.unit.name, one.head?.holder?.name, hq.name, hq.person, hq.unit.name, ...hq.places.map(word)])) }))
    .filter((one) => one.hqs.length || one.desks.length || hit([one.unit.name, one.head?.holder?.name]));

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[23rem_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-2 lg:order-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-md border border-border bg-background p-0.5" role="group" aria-label="What a press picks">
            {LEVELS.map(([key, label]) => (
              <button key={key} type="button" aria-pressed={level === key} onClick={() => setLevel(key)} className={`h-8 rounded px-3 text-sm font-medium ${level === key ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}>
                {label}
              </button>
            ))}
          </div>
          <PlaceFinder
            index={index}
            places={places}
            pick={(place) => {
              show([place.code]);
              if (!form?.picked.includes(place.code)) press(place);
            }}
          />
        </div>
        <div className={`${CARD} h-[58dvh] overflow-hidden p-0 lg:h-[calc(100dvh-10.5rem)]`}>
          <AreasMap places={places} level={level} paintOf={paint} given={given} picked={form?.picked ?? []} tip={whose} onPress={press} go={go} />
        </div>
      </div>

      <div ref={panel} className={`${CARD} min-w-0 overflow-y-auto p-4 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-8rem)]`}>
        {form ? (
          <AreaForm
            key={form.on.kind === "hq" ? `hq${form.on.seatId}` : form.on.kind}
            form={form}
            set={(change) => setForm((now) => (now ? { ...now, ...change } : now))}
            close={() => open(null)}
            {...{ data, divisions, hqs, places, holder, whose, word, unitOf, refresh, said, addPerson, openHq }}
          />
        ) : (
          <div className="flex flex-col gap-4">
            <div>
              <h2 className="font-semibold">Who handles which area</h2>
              <p className="text-sm text-muted-foreground">Press a place on the map to say who handles it, or a headquarter here to change it.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button small variant="primary" onClick={() => open({ ...EMPTY, division: "new", hq: "" })}>
                <Plus size={15} /> New division
              </Button>
              {divisions.length > 0 && (
                <Button small onClick={() => open({ ...EMPTY, division: focus === null ? "" : String(focus) })}>
                  <Plus size={15} /> New headquarter
                </Button>
              )}
            </div>
            {shown.map((one) => (
              <DivisionCard
                key={one.unit.id}
                division={one}
                focused={focus === one.unit.id}
                focus={() => {
                  setFocus(focus === one.unit.id ? null : one.unit.id);
                  if (focus !== one.unit.id) show([...one.places, ...one.hqs.flatMap((hq) => hq.places)]);
                }}
                openHq={openHq}
                openSeat={openSeat}
                word={word}
                edit={() => editUnit(one.unit)}
                areas={() => {
                  open({ ...EMPTY, on: { kind: "division", unitId: one.unit.id }, picked: one.places, division: String(one.unit.id), hq: "" });
                  show(one.places);
                }}
              />
            ))}
            {divisions.length > 0 && !shown.length && <p className="text-sm text-muted-foreground">Nothing here matches what you typed on top.</p>}
            {divisions.length === 0 && <p className="text-sm text-muted-foreground">No division yet. Make the first one, then give it a head, headquarters and places.</p>}
            <section className="border-t border-border pt-3">
              <button type="button" aria-expanded={free} onClick={() => setFree(!free)} className="flex w-full items-center justify-between gap-2 text-left text-sm font-medium">
                Provinces with no headquarter
                <span className="tabular-nums text-muted-foreground">
                  {nobody.length} of {index.places.filter((one) => one.level === "province").length}
                </span>
              </button>
              {free && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {nobody.map((place) => (
                    <button
                      key={place.code}
                      type="button"
                      onClick={() => {
                        show([place.code]);
                        press(place);
                      }}
                      className="rounded-full border border-border px-2.5 py-1 text-xs hover:border-foreground"
                    >
                      {placeWord(place)}
                    </button>
                  ))}
                </div>
              )}
            </section>
            {data.map.divisions.length > 0 && <TakeAllBack divisions={divisions.length} refresh={refresh} said={said} />}
          </div>
        )}
      </div>
    </div>
  );
}

function PlaceFinder({ index, places, pick }: { index: Index; places: Map<string, Place>; pick: (place: Place) => void }) {
  const [q, setQ] = useState("");
  const words = q.trim().toLowerCase();
  // "Cebu City" as well as the list's "City of Cebu"; those that start with it first.
  const called = (one: Place) => `${placeWord(one)} | ${one.name}`.toLowerCase();
  const found =
    words.length < 2
      ? []
      : index.places
          .filter((one) => called(one).includes(words))
          .sort((a, b) => Number(called(b).startsWith(words)) - Number(called(a).startsWith(words)) || placeWord(a).length - placeWord(b).length || a.name.localeCompare(b.name));
  const choose = (place: Place) => {
    setQ("");
    pick(place);
  };
  return (
    <div className="relative min-w-48 flex-1 sm:max-w-80">
      <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <input
        value={q}
        onChange={(event) => setQ(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && found[0]) choose(found[0]);
          if (event.key === "Escape") setQ("");
        }}
        aria-label="Find a place"
        placeholder="Find a region, province, city or town"
        className="h-9 w-full rounded-md border border-input bg-background pr-3 pl-9 text-sm"
      />
      {words.length > 1 && (
        <ul className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-md border border-border bg-background py-1 shadow-lg">
          {found.slice(0, 40).map((place) => (
            <li key={place.code}>
              <button type="button" onClick={() => choose(place)} className="flex w-full flex-col px-3 py-1.5 text-left text-sm hover:bg-muted">
                {placeWord(place)}
                <span className="text-xs text-muted-foreground">
                  {[LEVEL_WORD[place.level], place.province && places.get(place.province)?.name, place.region && regionWords(places.get(place.region)?.name ?? "").short].filter(Boolean).join(" · ")}
                </span>
              </button>
            </li>
          ))}
          {!found.length && <li className="px-3 py-1.5 text-sm text-muted-foreground">No place of that name.</li>}
        </ul>
      )}
    </div>
  );
}

function DivisionCard({ division, focused, focus, openHq, openSeat, word, edit, areas }: { division: Division; focused: boolean; focus: () => void; openHq: (hq: Hq) => void; openSeat: (seat: OrgSeat, unit: OrgUnit) => void; word: (code: string) => string; edit: () => void; areas: () => void }) {
  const { unit, head, teams, hqs, desks } = division;
  const groups = [unit, ...teams].map((team) => ({ team, hqs: hqs.filter((hq) => hq.unit.id === team.id) })).filter((one) => one.hqs.length || (one.team.id !== unit.id && one.team.seats.length === 0));
  return (
    <section className={`rounded-lg border ${focused ? "border-foreground" : "border-border"}`}>
      <div className="flex items-start gap-1 p-1.5">
        <button type="button" aria-pressed={focused} onClick={focus} title={focused ? "Show every division" : "Show only this division on the map"} className="flex min-w-0 flex-1 items-start gap-2.5 rounded-md p-1.5 text-left hover:bg-muted">
          <span className="mt-1 size-3 shrink-0 rounded-full" style={{ background: division.colour }} aria-hidden="true" />
          <span className="min-w-0">
            <b className="block font-semibold">{unit.name}</b>
            <span className="block text-sm text-muted-foreground">
              Head: {head?.holder?.name ?? "nobody yet"} · {hqs.length} {hqs.length === 1 ? "headquarter" : "headquarters"}
            </span>
          </span>
        </button>
        <button type="button" aria-label={`Places of ${unit.name}`} title="Its head and places" onClick={areas} className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
          <MapPinned size={15} />
        </button>
        <button type="button" aria-label={`Rename or delete ${unit.name}`} title="Rename or delete" onClick={edit} className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
          <Pencil size={14} />
        </button>
      </div>
      {groups.map(({ team, hqs: own }) => (
        <div key={team.id} className="border-t border-border px-1.5 py-1.5">
          {team.id !== unit.id && (
            <p className="px-1.5 pt-0.5 pb-1 text-xs text-muted-foreground">
              <b className="font-semibold text-foreground">{team.name}</b> · Team lead: {leadOf(team)?.holder?.name ?? "nobody yet"}
            </p>
          )}
          {own.map((hq) => (
            <button key={hq.seat.id} type="button" onClick={() => openHq(hq)} className="flex w-full items-center justify-between gap-3 rounded-md px-1.5 py-1.5 text-left hover:bg-muted">
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{hq.name}</span>
                {/* Named by its places: they aren't said twice. */}
                {(hq.seat.area?.named || !hq.places.length) && <span className="block truncate text-xs text-muted-foreground">{hq.places.length ? listOf(hq.places.map(word)) : "No places yet"}</span>}
              </span>
              <span className={`shrink-0 text-xs ${hq.person ? "" : "text-warn"}`}>{hq.person ?? "Vacant"}</span>
            </button>
          ))}
        </div>
      ))}
      {desks.length > 0 && (
        <div className="border-t border-border px-1.5 py-1.5">
          <p className="px-1.5 pt-0.5 pb-1 text-xs text-muted-foreground">From the office, with no places</p>
          {desks.map(({ seat, unit: own }) => (
            <button key={seat.id} type="button" onClick={() => openSeat(seat, own)} className="flex w-full items-center justify-between gap-3 rounded-md px-1.5 py-1.5 text-left hover:bg-muted">
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{seatPlace(seat, seat.holder?.name ?? null)}</span>
                {own.id !== unit.id && <span className="block truncate text-xs text-muted-foreground">{own.name}</span>}
              </span>
              <span className={`shrink-0 text-xs ${seat.holder ? "" : "text-warn"}`}>{seat.holder?.name ?? "Vacant"}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function TakeAllBack({ divisions, refresh, said }: { divisions: number; refresh: () => Promise<unknown>; said: (words: string) => void }) {
  const action = useAction();
  const [sure, setSure] = useState(false);
  return (
    <section className="flex flex-col gap-2 border-t border-border pt-3">
      {sure ? (
        <>
          <p className="text-sm">Every place is taken back from {divisions === 1 ? "the division" : `all ${divisions} divisions`} and their headquarters. The divisions, headquarters and people stay.</p>
          <div className="flex flex-wrap gap-2">
            <Button
              small
              variant="danger"
              disabled={action.busy}
              onClick={() =>
                void action.run(async () => {
                  await api("/api/company-chart/areas/clear", { body: {} });
                  await refresh();
                  setSure(false);
                  said("Every place is taken back. The map is empty.");
                })
              }
            >
              Yes, empty the map
            </Button>
            <Button small disabled={action.busy} onClick={() => setSure(false)}>
              Keep them
            </Button>
          </div>
        </>
      ) : (
        <div>
          <Button small variant="danger" onClick={() => setSure(true)}>
            Take back every place
          </Button>
        </div>
      )}
      <Problem message={action.problem?.message} />
    </section>
  );
}

/** Who sits in a seat: as now, nobody, or a person (who may keep the seat they have). */
function Sits({ label, seat, value, set, people, addPerson, error }: { label: string; seat: OrgSeat | null; value: Who; set: (who: Who) => void; people: ChartPerson[]; addPerson: (then: (personId: number) => void) => void; error?: string }) {
  const chosen = people.find((one) => String(one.id) === value.id);
  const others = chosen?.seats.filter((one) => one.id !== seat?.id) ?? [];
  return (
    <div className="flex flex-col gap-1.5">
      <Label text={label} error={error}>
        <select value={value.id} onChange={(event) => set({ id: event.target.value, keep: false })} className={FIELD}>
          <option value="">{seat?.holder ? seat.holder.name : "Nobody yet"}</option>
          {seat?.holder && <option value="none">Leave it empty</option>}
          <optgroup label="No seat yet">
            {people.filter((one) => !one.seats.length).map((one) => (
              <option key={one.id} value={one.id}>
                {one.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Has a seat">
            {people
              .filter((one) => one.seats.length && one.id !== seat?.holder?.personId)
              .map((one) => (
                <option key={one.id} value={one.id}>
                  {one.name} · {one.seats.map((held) => `${held.title}, ${held.team}`).join("; ")}
                </option>
              ))}
          </optgroup>
        </select>
      </Label>
      {others.length > 0 && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={value.keep} onChange={(event) => set({ ...value, keep: event.target.checked })} className="mt-0.5 size-4 accent-[var(--color-brand)]" />
          <span>They also keep {listOf(others.map((one) => `${one.title}, ${one.team}`))}</span>
        </label>
      )}
      <button type="button" onClick={() => addPerson((id) => set({ id: String(id), keep: false }))} className="flex w-fit items-center gap-1.5 text-sm font-medium text-brand hover:underline">
        <UserPlus size={14} /> Add a new person
      </button>
    </div>
  );
}

function AreaForm({
  form,
  set,
  close,
  data,
  divisions,
  hqs,
  places,
  holder,
  whose,
  word,
  unitOf,
  refresh,
  said,
  addPerson,
  openHq,
}: {
  form: Form;
  set: (change: Partial<Form>) => void;
  close: () => void;
  data: CompanyChart;
  divisions: Division[];
  hqs: Map<number, Hq>;
  places: Map<string, Place>;
  holder: ReturnType<typeof holderOf>;
  whose: (code: string) => string;
  word: (code: string) => string;
  unitOf: (seatId: number) => number | null;
  refresh: () => Promise<unknown>;
  said: (words: string) => void;
  addPerson: (then: (personId: number) => void) => void;
  openHq: (hq: Hq) => void;
}) {
  const action = useAction();
  const [sure, setSure] = useState(false);
  const { on, picked } = form;
  const division = divisions.find((one) => String(one.unit.id) === form.division) ?? null;
  const team = division?.teams.find((one) => String(one.id) === form.team) ?? null;
  const editing = on.kind === "hq" ? (hqs.get(on.seatId) ?? null) : null;
  const hq = editing ?? hqs.get(Number(form.hq)) ?? null;
  const withHq = on.kind !== "division" && form.hq !== "";
  const people = data.people.filter((one) => one.active && one.id !== data.me && !["ceo", "admin"].includes(one.role)).sort((a, b) => a.name.localeCompare(b.name));
  const named = (who: Who) => people.find((one) => String(one.id) === who.id)?.name ?? null;

  const suggested = picked.slice(0, 2).map(word).join(", ").toUpperCase();
  const hqName = form.hqName ?? (form.hq === "new" ? suggested : (hq?.name ?? ""));
  const called = form.hqName?.trim() ? form.hqName.trim().toUpperCase() : hqName;
  const divisionName = form.division === "new" ? form.divisionName.trim() || "The new division" : (division?.unit.name ?? "");
  const sells = form.division === "new" ? form.sellsLike : (division?.unit.sellsLike ?? "");
  const office = form.hq === "new" && !picked.length && (form.office ?? BY_PHONE.includes(sells));
  const own = withHq ? (hq?.places ?? []) : (division?.places ?? []);
  // A pick adds to what they hold already; opened by itself, what is picked is all it holds.
  const all = on.kind === "pick" ? [...new Set([...own, ...picked])] : picked;
  const seatId = withHq ? (hq?.seat.id ?? null) : null;
  const unitId = division?.unit.id ?? null;
  const others = insideOthers(places, data.map, all, withHq ? (seatId ?? -1) : null, unitId, unitOf);
  const fresh = all.filter((code) => !own.includes(code));
  // Out of the picks and in no wider one of them.
  const gone = own.filter((code) => !chainOf(places, code).some((one) => all.includes(one)));
  const leaves = fresh
    .map((code) => ({ code, now: holder(code) }))
    .filter(({ now }) => (withHq ? (now.seatId !== null && now.seatId !== seatId) || (now.unitId !== null && now.unitId !== unitId) : now.unitId !== null && now.unitId !== unitId));
  // What a division gives up, its headquarters give up with it.
  const losing = !withHq && gone.length ? (division?.hqs ?? []).filter((one) => one.places.some((code) => { const up = chainOf(places, code); return up.some((o) => gone.includes(o)) && !up.some((o) => all.includes(o)); })) : [];
  const heldHere = !withHq && on.kind === "pick" ? [...new Set(picked.map((code) => holder(code)).filter((now) => now.unitId === unitId && now.seatId !== null).map((now) => now.seatId as number))] : [];

  // Who leaves a seat, and who is left with none: said before it is saved.
  const sits: { who: Who; seat: OrgSeat | null }[] = [
    { who: form.head, seat: division?.head ?? null },
    ...(withHq ? [{ who: form.lead, seat: form.team && form.team !== "new" ? leadOf(team) : null }, { who: form.person, seat: hq?.seat ?? null }] : []),
  ].filter((one) => one.who.id !== "");
  const filled = sits.filter((one) => one.who.id !== "none").map((one) => one.seat?.id);
  const left = sits.flatMap(({ who, seat }) => {
    const comes = people.find((one) => String(one.id) === who.id);
    const out = people.find((one) => one.id === seat?.holder?.personId);
    const empties = who.keep ? [] : (comes?.seats ?? []).filter((one) => one.id !== seat?.id && !filled.includes(one.id));
    const unseated = out && out.id !== comes?.id && !out.seats.some((one) => one.id !== seat?.id) && !sits.some((one) => one.who.id === String(out.id));
    return [
      empties.length > 0 && `${comes?.name} leaves ${listOf(empties.map((one) => hqs.get(one.id)?.name ?? `${one.title}, ${one.team}`))}: vacant for now.`,
      unseated && `${out.name} has no seat for now.`,
    ];
  });

  const lines = [
    form.division === "new" && `${divisionName} is made, a new division.`,
    named(form.head) && `${named(form.head)} heads ${divisionName}.`,
    form.head.id === "none" && `${divisionName} has no head for now.`,
    withHq && form.team === "new" && `${form.teamName.trim() || "The new team"} is made, a team of ${divisionName}.`,
    withHq && named(form.lead) && `${named(form.lead)} leads ${form.team === "new" ? form.teamName.trim() || "the new team" : team?.name}.`,
    withHq && form.lead.id === "none" && `${team?.name} has no team lead for now.`,
    withHq && form.hq === "new" && `${called || "The new headquarter"} is made, ${office ? "a desk in the office" : "a new headquarter"}.`,
    editing && form.hqName !== null && form.hqName.trim() && form.hqName.trim() !== editing.name && `${editing.name} is called ${form.hqName.trim().toUpperCase()}.`,
    editing && String(editing.division.id) !== form.division && form.division && `${editing.name} moves to ${divisionName}, with its places.`,
    withHq && named(form.person) && `${named(form.person)} works ${called || "it"}.`,
    withHq && form.person.id === "none" && `${called} is vacant for now.`,
    ...left,
    fresh.length > 0 && `${withHq ? called || "The new headquarter" : divisionName} gets ${listOf(fresh.map(word))}.`,
    ...leaves.slice(0, 4).map(({ code }) => `${word(code)} leaves ${whose(code).split(" › ").filter((one) => one !== "no headquarter yet").slice(0, 3).join(", ")}.`),
    leaves.length > 4 && `${leaves.length - 4} more places leave who has them.`,
    gone.length > 0 && `${withHq ? called : divisionName} gives up ${listOf(gone.map(word))}.`,
    losing.length > 0 && `${listOf(losing.map((one) => one.name))} ${losing.length === 1 ? "loses it" : "lose it"} too.`,
    form.inside && others.length > 0 && `${listOf(others.map((one) => word(one.code)))} inside ${others.length === 1 ? "is" : "are"} taken too.`,
  ].filter((one): one is string => Boolean(one));
  const moves = editing && form.team !== "new" && form.team !== (editing.unit.id === editing.division.id ? "" : String(editing.unit.id)) && form.division === String(editing.division.id);
  if (moves) lines.push(`${editing.name} moves ${team ? `to ${team.name}` : `straight under ${divisionName}'s head`}.`);

  const sitter = (who: Who): Sitter | undefined => (who.id === "" ? undefined : who.id === "none" ? null : { id: Number(who.id), keep: who.keep });
  const save = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      const body: AreaSave = {
        division: form.division === "new" ? { name: form.divisionName, sellsLike: form.sellsLike } : { id: Number(form.division) },
        head: sitter(form.head),
        places: all,
        inside: form.inside,
        ...(withHq
          ? {
              team: form.team === "new" ? { name: form.teamName } : form.team ? { id: Number(form.team) } : null,
              lead: form.team ? sitter(form.lead) : undefined,
              hq: form.hq === "new" ? { name: hqName, office } : { seatId: seatId as number, ...(form.hqName?.trim() && form.hqName.trim() !== hq?.name ? { name: form.hqName } : {}) },
              person: sitter(form.person),
            }
          : {}),
      };
      await api("/api/company-chart/areas", { body });
      await refresh();
      close();
      said(`Saved. ${lines[0] ?? ""}`);
    });
  };
  const chooseHq = (value: string) => {
    const next = hqs.get(Number(value));
    set({ hq: value, hqName: null, person: NOW, ...(next ? { team: next.unit.id === next.division.id ? "" : String(next.unit.id), lead: NOW } : {}) });
  };
  const title = on.kind === "hq" ? (editing?.name ?? "Headquarter") : on.kind === "division" ? `${divisionName}: head and places` : form.picked.length ? "Who handles this area" : form.division === "new" ? "New division" : "New headquarter";
  const SHOWN = ["divisionName", "sellsLike", "teamName", "hqName", "division", "team"];

  // Not kept as a draft: a change closed half made must not come back and move somebody.
  return (
    <form onSubmit={save} data-no-draft className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        <button type="button" aria-label="Close" onClick={close} className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
          <X size={16} />
        </button>
      </div>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">{picked.length ? `${picked.length} ${picked.length === 1 ? "place" : "places"}` : "Places"}</h3>
        {picked.length === 0 && <p className="text-sm text-muted-foreground">Press places on the map to add them.</p>}
        <ul className="flex max-h-52 flex-col overflow-y-auto">
          {picked.map((code) => (
            <li key={code} className="flex items-center justify-between gap-2 border-b border-border py-1 last:border-0">
              <span className="min-w-0">
                <span className="block text-sm">{word(code)}</span>
                {!own.includes(code) && <span className="block text-xs text-muted-foreground">Now: {whose(code)}</span>}
              </span>
              <button type="button" aria-label={`Take out ${word(code)}`} onClick={() => set({ picked: picked.filter((one) => one !== code) })} className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3 border-t border-border pt-4">
        {on.kind !== "division" && (
          <Label text="Division" error={action.at("division")}>
            <select value={form.division} onChange={(event) => set({ division: event.target.value, team: "", teamName: "", head: NOW, lead: NOW, ...(editing ? {} : { hq: event.target.value === "new" && !picked.length ? "" : "new", hqName: null, person: NOW }) })} className={FIELD} required>
              <option value="">Pick a division</option>
              {divisions.map((one) => (
                <option key={one.unit.id} value={one.unit.id}>
                  {one.unit.name}
                </option>
              ))}
              <option value="new">+ New division</option>
            </select>
          </Label>
        )}
        {form.division === "new" && (
          <>
            <Label text="Its name" error={action.at("divisionName")}>
              <input value={form.divisionName} onChange={(event) => set({ divisionName: event.target.value })} className={FIELD} required maxLength={80} />
            </Label>
            <Label text="It sells to" error={action.at("sellsLike")}>
              <SellsLike value={form.sellsLike} set={(sellsLike) => set({ sellsLike })} />
            </Label>
          </>
        )}
        {form.division && <Sits label="Head of the division" seat={division?.head ?? null} value={form.head} set={(head) => set({ head })} people={people} addPerson={addPerson} />}
      </section>

      {form.division && on.kind !== "division" && (
        <section className="flex flex-col gap-3 border-t border-border pt-4">
          {!editing && (
            <Label text="Headquarter">
              <select value={form.hq} onChange={(event) => chooseHq(event.target.value)} className={FIELD}>
                <option value="">None yet, only the division</option>
                {(division?.hqs ?? []).map((one) => (
                  <option key={one.seat.id} value={one.seat.id}>
                    {[one.name, one.person ?? "vacant", one.unit.id === one.division.id ? null : one.unit.name].filter(Boolean).join(" · ")}
                  </option>
                ))}
                <option value="new">+ New headquarter</option>
              </select>
            </Label>
          )}
          {withHq && (form.hq === "new" || editing) && (
            <Label text="Headquarter's name" error={action.at("hqName")}>
              <input value={hqName} onChange={(event) => set({ hqName: event.target.value })} className={FIELD} required maxLength={60} />
            </Label>
          )}
          {form.hq === "new" && !picked.length && (
            <Label text="Works">
              <select value={office ? "office" : "field"} onChange={(event) => set({ office: event.target.value === "office" })} className={FIELD}>
                <option value="field">In the field, with places on the map</option>
                <option value="office">From the office, with no places</option>
              </select>
            </Label>
          )}
          {withHq && (
            <Sits label="Who works it" seat={hq?.seat ?? null} value={form.person} set={(person) => set({ person })} people={people} addPerson={addPerson} />
          )}
          {withHq && (
            <Label text="Team" error={action.at("team")}>
              <select value={form.team} onChange={(event) => set({ team: event.target.value, lead: NOW })} className={FIELD}>
                <option value="">No team, straight under the head</option>
                {(division?.teams ?? []).map((one) => (
                  <option key={one.id} value={one.id}>
                    {one.name}
                  </option>
                ))}
                <option value="new">+ New team</option>
              </select>
            </Label>
          )}
          {withHq && form.team === "new" && (
            <Label text="The team's name" error={action.at("teamName")}>
              <input value={form.teamName} onChange={(event) => set({ teamName: event.target.value })} className={FIELD} required maxLength={80} />
            </Label>
          )}
          {withHq && form.team && <Sits label="Team lead" seat={leadOf(team)} value={form.lead} set={(lead) => set({ lead })} people={people} addPerson={addPerson} />}
          {heldHere.map((id) => {
            const one = hqs.get(id);
            return (
              one && (
                <p key={id} className="text-sm text-muted-foreground">
                  {one.name} keeps its places here.{" "}
                  <button type="button" onClick={() => openHq(one)} className="font-medium text-brand hover:underline">
                    Open it to take some out
                  </button>
                </p>
              )
            );
          })}
        </section>
      )}

      {others.length > 0 && form.division && (
        <label className="flex items-start gap-2 rounded-md bg-muted p-3 text-sm">
          <input type="checkbox" checked={form.inside} onChange={(event) => set({ inside: event.target.checked })} className="mt-0.5 size-4 accent-[var(--color-brand)]" />
          <span>
            Take what is inside too: {listOf(others.map((one) => `${word(one.code)} (${(one.seatId !== null && hqs.get(one.seatId)?.name) || divisions.find((d) => d.unit.id === one.unitId)?.unit.name || "another"})`))}. Left unticked, they keep it.
          </span>
        </label>
      )}

      {lines.length > 0 && form.division && (
        <section className="border-t border-border pt-4">
          <h3 className="mb-1.5 text-sm font-medium">What changes when you save</h3>
          <ul className="flex list-disc flex-col gap-1 pl-4 text-sm">
            {lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </section>
      )}
      <Problem message={action.general(SHOWN)} />
      <div className="sticky bottom-0 -mx-4 -mb-4 flex flex-wrap items-center justify-between gap-2 border-t border-border bg-card px-4 py-3">
        {editing && !editing.person ? (
          <Button
            small
            variant="danger"
            disabled={action.busy}
            onClick={() =>
              sure
                ? void action.run(async () => {
                    await api(`/api/company-chart/seats/${editing.seat.id}/close`, { body: {} });
                    await refresh();
                    close();
                    said(`${editing.name} is deleted. Its places have no headquarter now.`);
                  })
                : setSure(true)
            }
          >
            <Trash2 size={14} /> {sure ? "Yes, delete it" : "Delete"}
          </Button>
        ) : (
          <span />
        )}
        <span className="flex gap-2">
          <Button onClick={close}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={action.busy || lines.length === 0}>
            {action.busy ? "Saving…" : "Save"}
          </Button>
        </span>
      </div>
    </form>
  );
}

export function SellsLike({ value, set }: { value: string; set: (value: string) => void }) {
  return (
    <select value={value} onChange={(event) => set(event.target.value)} className={FIELD} required>
      <option value="">Pick who it sells to</option>
      {SELLS.map(([key, label]) => (
        <option key={key} value={key}>
          {label}
        </option>
      ))}
    </select>
  );
}
