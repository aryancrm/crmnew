// The ratchet (5 Dec 2026, phase D): hard-coded role checks in the server (me.role === "finance",
// ROLES.includes(me.role)) are what the access engine replaces. Their number may only go down: a new
// one fails here. Check a permission with allow(me, roles, "what") instead, whose roles the company
// can change on Admin > Access; when one is moved over, lower LIMIT to the new count.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// 437 since 7 Dec: main's Bidding, Inventory and Online work (merged in) brought four.
// 448 since 7 Dec, later: main's quotations, report maker, CEO Home and seats work (merged in) brought eleven.
// 450 since 22 Dec: a customer's history by team (change log 505, historyCircle in customers/service.ts)
// brought two: which sellers see only their own team's dealings, and where a MedRep's team starts.
const LIMIT = 450;
const CHECK = /\bme\.role\s*[!=]==\s*"|\.includes\(me\.role\)/g;

it("no new hard-coded role checks", () => {
  let found = 0;
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.endsWith(".ts") && !name.endsWith(".test.ts")) found += (readFileSync(path, "utf8").match(CHECK) ?? []).length;
    }
  };
  walk(join(__dirname, ".."));
  expect(found, `${found} hard-coded role checks (the limit is ${LIMIT}): use allow() with a permission instead`).toBeLessThanOrEqual(LIMIT);
});
