// Government Bidding's assigned persons (the team's process, 2 and 3 Dec 2026), as the team's old
// bidding system had it: the person for each hospital we serve, the other names the portals use for
// it, and the back-ups (Aljean and Jimmy) on every one. A tender recorded for a hospital goes to its
// person by itself; a hospital not on the list stays with the back-ups. Aljean and Jimmy keep the
// list; the team reads it.

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../api";
import { Button, CARD, Dialog, Field, PageHead, PageState, Problem, Tabs, count, useAction } from "../ui";

type Hospital = {
  id: number;
  name: string;
  kind: string;
  personId: number | null;
  person: string | null;
  otherNames: string[];
  found: number;
  tenders: number;
};
type Hospitals = {
  hospitals: Hospital[];
  others: { id: number; name: string; kind: string }[];
  people: { id: number; name: string; title: string | null }[];
  backups: { id: number; name: string }[];
  unlisted: number;
  canChange: boolean;
};

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
const first = (name: string) => name.split(/\s+/)[0] ?? name;
/** The other names, typed one a line or with commas. */
const splitNames = (text: string) =>
  text
    .split(/[\n,]/)
    .map((one) => one.trim())
    .filter(Boolean);

function Badge({ name }: { name: string }) {
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-orange-100 text-[12px] font-semibold text-orange-800">
      {initials(name)}
    </span>
  );
}

export function BidHospitalsPage() {
  const [find, setFind] = useState("");
  const [who, setWho] = useState("all");
  const [editing, setEditing] = useState<Hospital | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ["tenders", "hospitals", find.trim()],
    queryFn: () => api<Hospitals>(`/api/bidding/hospitals?q=${encodeURIComponent(find.trim())}`),
    placeholderData: (before) => before,
  });
  const data = query.data;
  const words = find.trim().toLowerCase();
  const assigned = (data?.people ?? []).filter((p) => data?.hospitals.some((h) => h.personId === p.id));
  const shown = (data?.hospitals ?? []).filter(
    (h) =>
      (who === "all" || String(h.personId) === who) &&
      (!words || [h.name, h.person ?? "", ...h.otherNames].some((text) => text.toLowerCase().includes(words))),
  );
  const backups = data?.backups.map((one) => first(one.name)).join(" and ") ?? "";

  return (
    <div className="mx-auto max-w-screen-lg space-y-3">
      <PageHead
        title="Assigned persons"
        sub={`The person for each hospital we serve, on PhilGEPS and PS-PhilGEPS${data ? ` · ${count(data.hospitals.length)} hospitals` : ""}. A tender for a hospital goes to its person by itself.`}
        actions={
          data?.canChange && (
            <Button variant="primary" onClick={() => setAdding("")}>
              + Add hospital
            </Button>
          )
        }
      />
      {!data ? (
        <PageState query={query} what="the list" />
      ) : (
        <>
          <section className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {data.backups.map((one) => (
              <div key={`b${one.id}`} className={`${CARD} flex items-center gap-3 p-3`}>
                <Badge name={one.name} />
                <div className="min-w-0">
                  <div className="truncate text-[14px] font-medium text-slate-900">{one.name}</div>
                  <div className="text-[12px] text-slate-500">Back-up · on every hospital</div>
                </div>
              </div>
            ))}
            {assigned.map((one) => (
              <div key={`p${one.id}`} className={`${CARD} flex items-center gap-3 p-3`}>
                <Badge name={one.name} />
                <div className="min-w-0">
                  <div className="truncate text-[14px] font-medium text-slate-900">{one.name}</div>
                  <div className="text-[12px] text-slate-500">
                    {count(data.hospitals.filter((h) => h.personId === one.id).length)} hospitals
                  </div>
                </div>
              </div>
            ))}
          </section>
          {backups && (
            <p className="text-[13px] text-slate-600">
              A hospital not on this list goes to the back-ups ({backups})
              {data.unlisted > 0 ? ` · ${count(data.unlisted)} notices found are from such hospitals and agencies.` : "."}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Tabs
              value={who}
              onChange={setWho}
              tabs={[
                { key: "all", label: "All", count: data.hospitals.length },
                ...assigned.map((one) => ({
                  key: String(one.id),
                  label: first(one.name),
                  count: data.hospitals.filter((h) => h.personId === one.id).length,
                })),
              ]}
            />
            <input
              value={find}
              onChange={(event) => setFind(event.target.value)}
              placeholder="Search a hospital, another name or a person"
              aria-label="Search a hospital, another name or a person"
              className="h-9 w-full max-w-sm rounded-lg border border-slate-300 bg-white px-3 text-[14px]"
            />
          </div>
          <section className={`${CARD} overflow-x-auto`}>
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-slate-100 text-[12px] text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-medium">No.</th>
                  <th className="px-2 py-2 font-medium">Hospital</th>
                  <th className="px-2 py-2 font-medium">Assigned person</th>
                  <th className="px-2 py-2 font-medium">Back-ups</th>
                  <th className="px-2 py-2 font-medium" title="Notices the finder found from it · tenders recorded for it">
                    Found · Bid
                  </th>
                  {data.canChange && <th className="px-4 py-2" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shown.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-4 text-slate-500">
                      No hospital on the list by that name.
                    </td>
                  </tr>
                )}
                {shown.map((one, index) => (
                  <tr key={one.id}>
                    <td className="px-4 py-2.5 text-slate-500 tabular-nums">{index + 1}</td>
                    <td className="px-2 py-2.5">
                      <div className="font-medium text-slate-900">{one.name}</div>
                      {one.otherNames.length > 0 && <div className="text-[12px] text-slate-500">Also: {one.otherNames.join(" · ")}</div>}
                    </td>
                    <td className="px-2 py-2.5 text-slate-800">{one.person ?? "Nobody yet"}</td>
                    <td className="px-2 py-2.5 text-slate-500">{data.backups.map((b) => first(b.name)).join(" · ")}</td>
                    <td className="px-2 py-2.5 text-slate-600 tabular-nums">
                      {one.found || one.tenders ? `${count(one.found)} · ${count(one.tenders)}` : "—"}
                    </td>
                    {data.canChange && (
                      <td className="px-4 py-2.5 text-right">
                        <Button small onClick={() => setEditing(one)}>
                          Edit
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          {data.canChange && data.others.length > 0 && (
            <section className={`${CARD} divide-y divide-slate-100`}>
              <div className="px-4 py-2 text-[12px] font-medium text-slate-500">Not on the list yet</div>
              {data.others.map((one) => (
                <div key={one.id} className="flex items-center gap-3 px-4 py-2">
                  <div className="min-w-0 flex-1 truncate text-[13px] text-slate-800">{one.name}</div>
                  <Button small onClick={() => setAdding(one.name)}>
                    Add to the list
                  </Button>
                </div>
              ))}
            </section>
          )}
        </>
      )}
      {data && editing && <EditHospital hospital={editing} people={data.people} onClose={() => setEditing(null)} />}
      {data && adding !== null && <AddHospital name={adding} people={data.people} onClose={() => setAdding(null)} />}
    </div>
  );
}

function PersonSelect({
  id,
  value,
  people,
  onChange,
  allowNone,
}: {
  id: string;
  value: string;
  people: Hospitals["people"];
  onChange: (value: string) => void;
  allowNone?: boolean;
}) {
  return (
    <select id={id} value={value} onChange={(event) => onChange(event.target.value)} className="field">
      <option value="">{allowNone ? "Nobody (off the list)" : "Pick the person"}</option>
      {people.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  );
}

function EditHospital({ hospital, people, onClose }: { hospital: Hospital; people: Hospitals["people"]; onClose: () => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const [personId, setPersonId] = useState(hospital.personId ? String(hospital.personId) : "");
  const [names, setNames] = useState(hospital.otherNames.join("\n"));
  const save = () =>
    void action.run(async () => {
      await api(`/api/bidding/hospitals/${hospital.id}`, {
        method: "POST",
        body: { personId: personId ? Number(personId) : null, otherNames: splitNames(names) },
      });
      await queries.invalidateQueries({ queryKey: ["tenders", "hospitals"] });
      onClose();
    });
  return (
    <Dialog title={hospital.name} sub="Its person, and the other names the portals use for it." onClose={onClose} busy={action.busy}>
      <div className="space-y-3">
        <Field label="Assigned person" error={action.at("personId")}>
          {(props) => <PersonSelect id={props.id} value={personId} people={people} onChange={setPersonId} allowNone />}
        </Field>
        <Field label="Other names (one a line)" error={action.at("otherNames")}>
          {(props) => <textarea {...props} rows={3} value={names} onChange={(event) => setNames(event.target.value)} className="field py-2" />}
        </Field>
        <Problem message={action.general(["personId", "otherNames"])} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} disabled={action.busy}>
            Save
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function AddHospital({ name: start, people, onClose }: { name: string; people: Hospitals["people"]; onClose: () => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const [name, setName] = useState(start);
  const [personId, setPersonId] = useState("");
  const [names, setNames] = useState("");
  const save = () =>
    void action.run(async () => {
      await api("/api/bidding/hospitals", {
        method: "POST",
        body: { name, personId: Number(personId) || 0, otherNames: splitNames(names) },
      });
      await queries.invalidateQueries({ queryKey: ["tenders", "hospitals"] });
      onClose();
    });
  return (
    <Dialog
      title="Add a hospital"
      sub="Found by its name or another name when it is already a customer; else added as a government hospital."
      onClose={onClose}
      busy={action.busy}
    >
      <div className="space-y-3">
        <Field label="Hospital" error={action.at("name")}>
          {(props) => <input {...props} value={name} onChange={(event) => setName(event.target.value)} className="field" />}
        </Field>
        <Field label="Assigned person" error={action.at("personId")}>
          {(props) => <PersonSelect id={props.id} value={personId} people={people} onChange={setPersonId} />}
        </Field>
        <Field label="Other names (one a line)" error={action.at("otherNames")}>
          {(props) => <textarea {...props} rows={3} value={names} onChange={(event) => setNames(event.target.value)} className="field py-2" />}
        </Field>
        <Problem message={action.general(["name", "personId", "otherNames"])} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} disabled={action.busy || !name.trim() || !personId}>
            Add
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
