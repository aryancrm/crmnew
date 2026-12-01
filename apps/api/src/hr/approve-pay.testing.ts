// For the tests: the CEO says yes to every salary change and payroll release waiting (1 Dec,
// hr/approvals.ts), as the CEO would on Approvals.
import type { PayApprovals } from "../types";

type App = { request: (path: string, init?: RequestInit) => Response | Promise<Response> };

export async function approveAllPay(app: App, ceoCookie: string): Promise<number> {
  const listed = await app.request("/api/hr/approvals", { headers: { cookie: ceoCookie } });
  if (listed.status !== 200) throw new Error(`approvals: ${listed.status} ${await listed.text()}`);
  const data = (await listed.json()) as PayApprovals;
  let done = 0;
  for (const [what, list] of [
    ["change", data.changes],
    ["release", data.releases],
  ] as const)
    for (const one of list.filter((item) => item.status === "waiting")) {
      const answer = await app.request(`/api/hr/approvals/${what}/${one.id}/decide`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: ceoCookie },
        body: JSON.stringify({ approve: true }),
      });
      if (answer.status !== 200) throw new Error(`approve ${what} ${one.id}: ${answer.status} ${await answer.text()}`);
      done += 1;
    }
  return done;
}
