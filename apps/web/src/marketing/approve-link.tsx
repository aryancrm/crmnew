// Marketing activities: the emailed approval link's page (no sign-in, as the old system's). The link
// is its own key: it works once, for 7 days; a newer link sent for the same step ends the older one.

import type { MaLinkPage } from "@2mg/api/marketing";
import { useQuery } from "@tanstack/react-query";
import { CircleAlert, CircleCheck } from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { api } from "../api";
import { PageState, peso } from "../ui";
import { DecidePanel, RequestBody } from "./detail";
import { MaStatusPill } from "./parts";

export function MarketingApproveLink() {
  const { token = "" } = useParams();
  const { search } = useLocation();
  const org = new URLSearchParams(search).get("org") ?? "";
  const address = `/api/mktg-link/${encodeURIComponent(token)}${/^[1-9][0-9]{5}$/.test(org) ? `?org=${org}` : ""}`;
  const query = useQuery({ queryKey: ["mktg-link", token, org], queryFn: () => api<MaLinkPage>(address), retry: false });
  const [decided, setDecided] = useState(false);
  const page = query.data;
  return (
    <main className="min-h-dvh bg-[#f6f7fb] text-slate-800">
      <header className="mx-auto flex w-full max-w-5xl items-center gap-2.5 px-4 py-4 sm:px-6">
        <Link to="/" className="flex min-h-11 items-center gap-2.5 rounded-lg hover:text-[#c2410c]">
          <img src="/brand/bishnoi-one-mark.png" alt="" className="size-8" />
          <span className="text-[18px] font-semibold tracking-[-0.03em]">Bishnoi One</span>
        </Link>
      </header>
      <div className="mx-auto w-full max-w-5xl px-4 pb-12 sm:px-6">
        {!page ? (
          <PageState query={query} what="the request" />
        ) : decided ? (
          <Note icon="done" title="Thank you: your decision is recorded.">
            The requester and the next approver have been told. You can close this page.
          </Note>
        ) : page.state !== "open" ? (
          <Note icon={page.state === "decided" ? "done" : "stop"} title={page.code ? `${page.code}: ${page.message}` : page.message}>
            {page.state === "expired"
              ? "Ask the requester or the Admin to send the link again, or decide in the app."
              : page.state === "invalid"
                ? "Check that the whole link was opened, or decide in the app."
                : "Nothing more to do here."}
          </Note>
        ) : (
          <>
            <div className="mb-4 flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-[22px] leading-tight font-semibold tracking-tight text-slate-900">
                  {page.request.code} · {page.request.title}
                </h1>
                <MaStatusPill status={page.request.status} />
              </div>
              <p className="text-sm text-slate-500">
                {page.request.requester.name} · {page.request.department.name} · {peso(page.request.fundRequested)} · for {page.step.approver} ({page.step.label})
              </p>
            </div>
            <DecidePanel
              data={page.request}
              path={address}
              otherAmount={page.canOtherAmount}
              onDone={() => {
                setDecided(true);
              }}
            />
            <div className="flex flex-col gap-4">
              <RequestBody data={page.request} />
            </div>
          </>
        )}
      </div>
    </main>
  );
}

function Note({ icon, title, children }: { icon: "done" | "stop"; title: string; children: React.ReactNode }) {
  const Icon = icon === "done" ? CircleCheck : CircleAlert;
  return (
    <div className="mx-auto mt-8 flex max-w-md flex-col items-center gap-3 rounded-2xl border border-slate-200 bg-white p-8 text-center">
      <Icon size={36} strokeWidth={1.6} className={icon === "done" ? "text-emerald-600" : "text-amber-600"} aria-hidden="true" />
      <h1 className="text-lg font-semibold text-slate-900">{title}</h1>
      <p className="text-sm text-slate-600">{children}</p>
    </div>
  );
}
