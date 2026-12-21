// Opening another of one's apps (PLAN 45): /open/<app> moves this sign-in there and starts it
// afresh. In an app that came with a role given on top (Heads for a MedRep given Head), the session
// works in that role; their own app's tile brings them back to their seat's role. ?to= names the
// app's first page when it isn't its Home (Bidding: Bid Match or Bidding's Home), a page of ours only.

import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { ApiFailure, api } from "../api";
import { Problem } from "../ui";
import { APP_HOME } from "../menus";

export function OpenApp() {
  const { key } = useParams();
  const [search] = useSearchParams();
  const asked = search.get("to") ?? "";
  const to = asked.startsWith("/") && !asked.startsWith("//") ? asked : APP_HOME;
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    api("/api/auth/workspace", { body: { workspace: key } })
      .then(() => window.location.assign(to))
      .catch((error) => setProblem(error instanceof ApiFailure ? error.message : "That app didn't open. Try again."));
  }, [key, to]);
  return <div className="p-6">{problem ? <Problem message={problem} /> : <p className="text-sm text-slate-500">Opening…</p>}</div>;
}
