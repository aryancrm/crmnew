// Edit HQs (Aryan, 28 Nov, PLAN 31: "the edit options on Javed's screen, the HQs' names and so on: keep
// all of that apart"): the head's own page for the HQs of his channels, apart from Headquarters, which
// only shows them. Each channel with its HQs: who works it, the towns it covers, its sign-in ID; a new
// HQ, a new name, who works it, its towns, closing an empty one. The CEO and the Admin change any; a
// team lead only sees Headquarters.

import type { Headquarters } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import { CARD, PageHead, PageState } from "../ui";
import { HqTools, NewHq } from "./hq-change";

const day = (value: string) =>
  new Date(`${value}T00:00:00Z`).toLocaleDateString("en-PH", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const TH = "px-3 py-2 text-[10.5px] font-semibold tracking-wide text-slate-400 uppercase";

export function HqEditPage() {
  const query = useQuery({ queryKey: ["headquarters", ""], queryFn: () => api<Headquarters>("/api/headquarters") });
  const data = query.data;
  if (!data) return <PageState query={query} what="the headquarters" />;
  const channels = data.channels.filter((one) => one.canChange);
  // Every HQ in view with its towns: a town another HQ covers too is said when it is set.
  const all = data.channels.flatMap((channel) => channel.hqs);
  return (
    <div className="mx-auto w-full max-w-6xl space-y-4">
      <PageHead
        title="Edit HQs"
        sub="Make an HQ, rename it, decide who works it and the towns it covers, close an empty one. Headquarters shows them."
      />
      {channels.length === 0 ? (
        <section className={`${CARD} px-5 py-8 text-center text-sm text-slate-500`}>The head of the channel changes its HQs.</section>
      ) : (
        channels.map((channel) => (
          <section key={channel.unitId} className={`${CARD} min-w-0 overflow-x-auto`}>
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-5">
              <h2 className="text-[17px] font-semibold text-slate-900">
                {channel.name}
                {channel.manager && <span className="text-[13px] font-normal text-slate-500"> · Manager: {channel.manager}</span>}
              </h2>
              <NewHq channel={channel} onMade={() => undefined} />
            </header>
            <table className="w-full min-w-[820px] text-[13px]">
              <thead>
                <tr className="text-left">
                  <th className={`${TH} pl-4 sm:pl-5`}>HQ</th>
                  <th className={TH}>Who works it</th>
                  <th className={TH}>Towns it covers</th>
                  <th className={TH}>Sign-in ID</th>
                  <th className={`${TH} pr-4 sm:pr-5`} aria-label="Change" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {channel.hqs.map((hq) => (
                  <tr key={hq.seatId} className="align-top">
                    <td className="px-4 py-3 font-bold text-slate-900 sm:pl-5">{hq.hq}</td>
                    <td className="px-3 py-3">
                      {hq.person ? (
                        <>
                          <span className="block font-medium text-slate-800">{hq.person}</span>
                          {hq.since && <span className="block text-[11.5px] text-slate-500">since {day(hq.since)}</span>}
                        </>
                      ) : (
                        <span className="font-semibold text-rose-600">Empty</span>
                      )}
                    </td>
                    <td className="max-w-[18rem] px-3 py-3 text-slate-700">
                      {/* MD Telesales' HQs work from the office (PLAN 32): no towns there. */}
                      {hq.online ? (
                        <span className="text-slate-500">The office (Online desk)</span>
                      ) : hq.towns.length ? (
                        hq.towns.join(", ")
                      ) : (
                        <span className="text-slate-400">None set</span>
                      )}
                    </td>
                    <td className="px-3 py-3 font-mono text-[12px] text-slate-600">{hq.login ?? "—"}</td>
                    <td className="px-3 py-3 pr-4 sm:pr-5">
                      <HqTools
                        hq={hq}
                        onClosed={() => undefined}
                        others={all.filter((one) => one.seatId !== hq.seatId).map((one) => ({ hq: one.hq, towns: one.towns }))}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))
      )}
    </div>
  );
}
