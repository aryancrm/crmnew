// Government Bidding's designated hospitals (2 Dec 2026, the team's process): each hospital or agency
// that buys by tender has its coordinator (Angel's, Hazel's…). A tender made from the finder goes
// to that person by itself. Jimmy and the Sales Admin keep the list; the team reads it.

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../api";
import { CARD, PageHead, PageState, Problem, useAction } from "../ui";

type Hospitals = {
  hospitals: { id: number; name: string; kind: string; personId: number | null; person: string | null; tenders: number }[];
  people: { id: number; name: string; title: string | null }[];
  canChange: boolean;
};

export function BidHospitalsPage() {
  const [find, setFind] = useState("");
  const queries = useQueryClient();
  const action = useAction();
  const query = useQuery({
    queryKey: ["tenders", "hospitals", find],
    queryFn: () => api<Hospitals>(`/api/bidding/hospitals?q=${encodeURIComponent(find)}`),
    placeholderData: (before) => before,
  });
  const data = query.data;
  const set = (customerId: number, personId: number | null) =>
    void action.run(async () => {
      await api(`/api/bidding/hospitals/${customerId}`, { method: "POST", body: { personId } });
      await queries.invalidateQueries({ queryKey: ["tenders", "hospitals"] });
    });
  const designated = data?.hospitals.filter((one) => one.personId !== null).length ?? 0;

  return (
    <div className="mx-auto max-w-screen-lg space-y-3">
      <PageHead
        title="Designated hospitals"
        sub={
          data?.canChange
            ? "Who handles each hospital's bids. A tender taken from the finder goes to that person by itself."
            : "Who handles each hospital's bids. Jimmy and the Sales Admin change it."
        }
      />
      <div className="flex flex-wrap items-center gap-3">
        <input
          value={find}
          onChange={(event) => setFind(event.target.value)}
          placeholder="Search a hospital or agency"
          aria-label="Search a hospital or agency"
          className="h-10 w-full max-w-sm rounded-lg border border-slate-300 bg-white px-3 text-[14px]"
        />
        {data && <span className="text-[13px] text-slate-500">{designated} designated of {data.hospitals.length} shown</span>}
      </div>
      <Problem message={action.problem?.message} />
      {!data ? (
        <PageState query={query} what="the hospitals" />
      ) : (
        <section className={`${CARD} divide-y divide-slate-100`}>
          {data.hospitals.length === 0 && <p className="p-4 text-[13px] text-slate-500">No hospital or agency by that name.</p>}
          {data.hospitals.map((one) => (
            <div key={one.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[14px] font-medium text-slate-900">{one.name}</div>
                <div className="text-[12px] text-slate-500">
                  {one.kind === "hospital" ? "Government hospital" : "Government agency"}
                  {one.tenders > 0 ? ` · ${one.tenders} tender${one.tenders === 1 ? "" : "s"}` : ""}
                </div>
              </div>
              {data.canChange ? (
                <select
                  aria-label={`Who handles ${one.name}`}
                  value={one.personId ?? ""}
                  disabled={action.busy}
                  onChange={(event) => set(one.id, event.target.value ? Number(event.target.value) : null)}
                  className="h-9 w-56 rounded-lg border border-slate-300 bg-white px-2 text-[13px]"
                >
                  <option value="">Nobody yet</option>
                  {one.personId !== null && !data.people.some((p) => p.id === one.personId) && <option value={one.personId}>{one.person}</option>}
                  {data.people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-[13px] text-slate-700">{one.person ?? "Nobody yet"}</span>
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
