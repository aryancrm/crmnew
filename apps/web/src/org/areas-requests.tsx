// The Areas tab of HR's Org chart: each channel's places, the cities in each, which seat holds it,
// its customers; added and changed by HR. (The team leads' asks for people are gone, 1 Dec: a lead
// asks aloud, the CEO says yes aloud, HR builds it.)

import type { OrgTree } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MapPin, Network, Pencil, Plus, UserPlus } from "lucide-react";
import { type FormEvent, useState } from "react";
import { api } from "../api";
import { Button, CARD, Dialog, PageState, Problem, useAction } from "../ui";
import { FIELD, LoginCard } from "./dialogs";
import { EmptyState, NoInvoicesArt } from "../no-results";

/** The first word of a new area's name by its channel, as Zoho's salespeople are named. */
const AREA_PREFIX: Record<string, string> = { HOSP: "HOS", ONLINE: "B2C", TS: "TeleSales", PAP: "MD Telesales" };

const LABEL = "text-xs font-semibold text-slate-600";
const cityList = (text: string) =>
  text
    .split(",")
    .map((city) => city.trim())
    .filter(Boolean);

export function AreaDialog({
  channel,
  area,
  onClose,
}: {
  channel: { id: number; code: string; name: string; division?: string | null };
  area?: OrgTree["areas"][number];
  onClose: () => void;
}) {
  const queries = useQueryClient();
  const action = useAction();
  // Areas are named as Zoho names the salespeople ("HOS | Pasay", "B2C | …"), which ties their
  // Zoho history to them: the channel's code, or the hub's word for it.
  const [name, setName] = useState(area?.name ?? `${AREA_PREFIX[channel.code] ?? channel.code} | `);
  const [cities, setCities] = useState(area?.cities.join(", ") ?? "");
  async function submit(event: FormEvent) {
    event.preventDefault();
    const done = await action.run(() =>
      area
        ? api(`/api/org/areas/${area.id}`, {
            method: "PATCH",
            body: { name, cities: cityList(cities) },
          })
        : api("/api/org/areas", {
            body: { channelId: channel.id, name, cities: cityList(cities) },
          }),
    );
    if (done) {
      await queries.invalidateQueries({ queryKey: ["org"] });
      onClose();
    }
  }
  return (
    <Dialog
      title={area ? `Change ${area.name}` : `A new area in ${channel.code}`}
      sub="Customers in its cities who have no area yet join it."
      onClose={onClose}
      busy={action.busy}
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1">
          <span className={LABEL}>Name *</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            className={FIELD}
            required
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className={LABEL}>Cities in it (comma between)</span>
          <input
            value={cities}
            onChange={(event) => setCities(event.target.value)}
            className={FIELD}
            placeholder="Makati, Taguig, Pateros"
          />
        </label>
        <Problem message={action.problem?.message} />
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={action.busy}>
            {action.busy ? "Saving…" : area ? "Save" : "Add area"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Every channel's areas: their cities, the seat holding each (or nobody), their customers. */
export function AreasTab({ tree }: { tree: OrgTree }) {
  const [pop, setPop] = useState<{
    channel: OrgTree["channels"][number];
    area?: OrgTree["areas"][number];
  } | null>(null);
  const seats = tree.units.flatMap((unit) => unit.seats.map((seat) => ({ seat, unit })));
  return (
    <div className="flex flex-col gap-4">
      {tree.channels
        .filter((channel) => channel.active)
        .map((channel) => {
          const areas = tree.areas.filter((area) => area.channelId === channel.id);
          return (
            <section key={channel.id} className={`${CARD} overflow-hidden`}>
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
                <h3 className="text-sm font-semibold text-slate-900">
                  {channel.code} · {channel.name}
                  <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">
                    {areas.length}
                  </span>
                </h3>
                <Button small onClick={() => setPop({ channel })}>
                  <Plus size={14} /> Add area
                </Button>
              </div>
              {areas.length === 0 ? (
                <EmptyState art={<NoInvoicesArt size={72} />} title="No area yet.">
                  Areas added with Add area show here.
                </EmptyState>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {areas.map((area) => {
                    const held = seats.find(({ seat }) => seat.id === area.seatId);
                    return (
                      <li
                        key={area.id}
                        className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-2.5"
                      >
                        <span className="flex min-w-0 flex-1 flex-col gap-1">
                          <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                            <MapPin size={13} className="text-slate-400" /> {area.name}
                          </span>
                          <span className="flex flex-wrap gap-1">
                            {area.cities.length ? (
                              area.cities.map((city) => (
                                <span
                                  key={city}
                                  className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600"
                                >
                                  {city}
                                </span>
                              ))
                            ) : (
                              <span className="text-[11px] text-slate-400">No city yet</span>
                            )}
                          </span>
                        </span>
                        <span className="text-xs text-slate-600">
                          {held ? (
                            held.seat.holder ? (
                              <>
                                <b>{held.seat.holder.name}</b> · {held.unit.name}
                              </>
                            ) : (
                              <span className="rounded-md bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800">
                                Vacant seat · {held.unit.name}
                              </span>
                            )
                          ) : (
                            <span className="text-slate-400">No seat holds it</span>
                          )}
                        </span>
                        <span className="w-24 text-right text-xs text-slate-500 tabular-nums">
                          {area.customers} customer{area.customers === 1 ? "" : "s"}
                        </span>
                        <Button
                          small
                          variant="quiet"
                          onClick={() => setPop({ channel, area })}
                          aria-label={`Change ${area.name}`}
                        >
                          <Pencil size={14} />
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      {pop && <AreaDialog channel={pop.channel} area={pop.area} onClose={() => setPop(null)} />}
    </div>
  );
}
