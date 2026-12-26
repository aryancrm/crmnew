// The hospital master (2 Dec, the map revamp's phase 5; Aryan, 1 Dec: "I don't see the hospital,
// doctor and patient masters"): every hospital in the Philippines as the Department of Health lists
// it, each with where it is, its size, whose area it falls in on the Territory Map (the narrowest
// place given wins, as on the map) and whether it is our customer yet. A press opens our customer's
// page, else the map at its province. Doctors and patients are the Doctors and Patients lists.

import type { HospitalJoins, HospitalList, PlaceHolders, RegistryHospital } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { Building2, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { useMe } from "../auth";
import { count, PageHead, PageState } from "../ui";

type Place = { code: string; name: string; level: string; region?: string; province?: string };
type Index = { places: Place[] };

const fetchJson = async <T,>(path: string): Promise<T> => {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Couldn't read ${path}`);
  return (await response.json()) as T;
};

/** "ST. LUKE'S MEDICAL CENTER" → "St. Luke's Medical Center". */
const titled = (name: string) => name.toLowerCase().replace(/(^|[\s(\-/.])([a-z])/g, (_, before: string, letter: string) => before + letter.toUpperCase());
/** "Region VII (Central Visayas)" → "Central Visayas". */
const regionWord = (name: string) => /\((.+)\)$/.exec(name)?.[1] ?? name;

const PAGE = 50;
type Show = "all" | "ours" | "not";

export function HospitalMasterPage() {
  const me = useMe().data;
  const navigate = useNavigate();
  const canRead = Boolean(me && ["ceo", "admin", "management", "team_lead", "manager"].includes(me.role));
  const list = useQuery({ queryKey: ["places", "hospitals"], queryFn: () => api<HospitalList>("/api/places/hospitals"), staleTime: 5 * 60_000 });
  const joins = useQuery({ queryKey: ["places", "hospital-joins"], queryFn: () => api<HospitalJoins>("/api/places/hospital-joins") });
  const holders = useQuery({ queryKey: ["places", "holders"], queryFn: () => api<PlaceHolders>("/api/places/holders"), enabled: canRead });
  const index = useQuery({ queryKey: ["geo", "index"], queryFn: () => fetchJson<Index>("/maps/geo/index.json"), staleTime: Number.POSITIVE_INFINITY });
  const [text, setText] = useState("");
  const [region, setRegion] = useState("");
  const [show, setShow] = useState<Show>("all");
  const [page, setPage] = useState(1);

  const byCode = useMemo(() => new Map((index.data?.places ?? []).map((one) => [one.code, one])), [index.data]);
  const ours = useMemo(() => new Map((joins.data?.rows ?? []).map((one) => [one.code, one])), [joins.data]);
  /** A town and the places above it, narrowest first. */
  const chainOf = (town: string) => {
    const place = byCode.get(town);
    return [town, place?.province, place?.region].filter(Boolean) as string[];
  };
  /** Whose area a town is in: the business given it, and the person it is split to (narrowest wins). */
  const whoseOf = (town: string): { business: string | null; person: string | null } => {
    const data = holders.data;
    if (!data) return { business: null, person: null };
    const chain = chainOf(town);
    const grant = chain.map((code) => data.grants.find((one) => one.code === code)).find(Boolean);
    if (!grant) return { business: null, person: null };
    const business = data.businesses.find((one) => one.id === grant.unitId)?.name ?? null;
    const seat = chain.map((code) => data.seats.find((one) => one.code === code && one.unitId === grant.unitId)).find(Boolean);
    return { business, person: seat ? (seat.holder ?? `${seat.hq} (vacant)`) : null };
  };
  const whereOf = (one: RegistryHospital) => {
    const town = byCode.get(one.town);
    const province = town?.province ? byCode.get(town.province) : undefined;
    return [town?.name, province?.name].filter(Boolean).join(", ");
  };
  const regions = useMemo(() => (index.data?.places ?? []).filter((one) => one.level === "region").sort((a, b) => a.code.localeCompare(b.code)), [index.data]);

  const shown = useMemo(() => {
    const want = text.trim().toLowerCase();
    return (list.data?.hospitals ?? [])
      .filter((one) => !region || byCode.get(one.town)?.region === region)
      .filter((one) => (show === "ours" ? ours.has(one.code) : show === "not" ? !ours.has(one.code) : true))
      .filter((one) => !want || `${one.name} ${one.old.join(" ")} ${byCode.get(one.town)?.name ?? ""}`.toLowerCase().includes(want))
      .sort((a, b) => Number(ours.has(b.code)) - Number(ours.has(a.code)) || (b.beds ?? 0) - (a.beds ?? 0) || a.name.localeCompare(b.name));
  }, [list.data, region, show, text, ours, byCode]);
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const rows = shown.slice((page - 1) * PAGE, page * PAGE);
  const open = (one: RegistryHospital) => {
    // Another division's customer opens on the map, as one not ours does: its page is theirs.
    const customer = ours.get(one.code);
    if (customer?.opens) return navigate(`/customers/${customer.customerId}`);
    const town = byCode.get(one.town);
    const next = new URLSearchParams();
    if (town?.region) next.set("region", town.region);
    if (town?.province) next.set("province", town.province);
    navigate(`/places?${next}`);
  };

  if (!list.data || !index.data) return <PageState query={list.data ? index : list} what="the hospitals" />;
  const total = list.data.hospitals.length;
  const ourCount = list.data.hospitals.filter((one) => ours.has(one.code)).length;
  const pick = "h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-700";

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHead
        title="Every hospital"
        sub={
          <>
            {count(total)} hospitals in the Philippines (Department of Health, read {list.data.read}) · {count(ourCount)} our customers ·{" "}
            <Link to="/hospitals" className="font-semibold text-brand hover:underline">
              Our hospital customers
            </Link>
          </>
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-slate-400" aria-hidden="true" />
          <input
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setPage(1);
            }}
            placeholder="Find a hospital or a town"
            aria-label="Find a hospital or a town"
            className={`${pick} w-full pl-8`}
          />
        </label>
        <select
          aria-label="Region"
          value={region}
          onChange={(event) => {
            setRegion(event.target.value);
            setPage(1);
          }}
          className={pick}
        >
          <option value="">Every region</option>
          {regions.map((one) => (
            <option key={one.code} value={one.code}>
              {regionWord(one.name)}
            </option>
          ))}
        </select>
        <fieldset className="inline-flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 text-[12.5px]">
          <legend className="sr-only">Show</legend>
          {(
            [
              ["all", "All"],
              ["ours", "Our customers"],
              ["not", "Not yet ours"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={show === key}
              onClick={() => {
                setShow(key);
                setPage(1);
              }}
              className={`rounded-md px-2.5 py-1 ${show === key ? "bg-white font-semibold text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.12)]" : "text-slate-500 hover:text-slate-800"}`}
            >
              {label}
            </button>
          ))}
        </fieldset>
      </div>
      <p className="mb-2 text-xs text-slate-500">
        {count(shown.length)} {shown.length === 1 ? "hospital" : "hospitals"}
        {canRead ? " · whose area each is in, as the Territory Map gives it" : ""}
      </p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map((one) => {
          const whose = canRead ? whoseOf(one.town) : null;
          const isOurs = ours.has(one.code);
          return (
            <button
              key={one.code}
              type="button"
              onClick={() => open(one)}
              className={`flex min-w-0 flex-col gap-2 rounded-2xl border p-3.5 text-left shadow-sm transition hover:shadow-md ${isOurs ? "border-emerald-300 bg-emerald-50/60 hover:border-emerald-400" : "border-slate-200/90 bg-white hover:border-emerald-300"}`}
            >
              <span className="flex items-start gap-3">
                <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${isOurs ? "bg-rose-600 text-white" : "bg-rose-50 text-rose-600"}`}>
                  <Building2 className="size-4" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="line-clamp-2 block text-[15px] leading-snug font-semibold text-slate-900">{titled(one.name)}</span>
                  <span className="block truncate text-[12px] text-slate-500">{whereOf(one) || "—"}</span>
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className={`rounded-full px-2 py-0.5 font-semibold ${isOurs ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>
                  {isOurs ? "Our customer" : "Not yet ours"}
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{one.owner}</span>
                {one.level ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">Level {one.level}</span> : null}
                {one.beds ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{count(one.beds)} beds</span> : null}
              </span>
              {whose && (
                <span className="truncate text-[12px] text-slate-600">
                  {whose.business ? (
                    <>
                      <span className="font-semibold text-slate-800">{whose.person ?? "Nobody yet"}</span> · {whose.business}
                    </>
                  ) : (
                    "Not given to a division yet"
                  )}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {pages > 1 && (
        <div className="mt-4 flex items-center justify-end gap-2 text-xs text-slate-500">
          <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-semibold disabled:opacity-40">
            Back
          </button>
          <span>
            Page {page} of {pages}
          </span>
          <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)} className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-semibold disabled:opacity-40">
            Next
          </button>
        </div>
      )}
    </div>
  );
}
