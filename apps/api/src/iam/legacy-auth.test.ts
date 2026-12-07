// Activation blocks belong to the new central IAM only: after the backfill, people blocked there (the fin1 e-mail
// owner, people sharing an e-mail with another company, a shadowed e-mail, two holders of one seat) sign in through
// the REAL legacy endpoint exactly as before, and the seat keeps its precedence.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { hashPassword } from "../auth/password";
import { rows } from "../db/index";
import { apply, dryRun } from "./backfill";
import { authFor, cloneWorld, makeTemplate, TWO_MG, type World } from "./testing";

let world: World;
beforeAll(async () => {
  world = await cloneWorld(await makeTemplate());
}, 600_000);

const PEOPLE = [5, 116, 34, 36, 13, 14, 26];
const passwordOf = (id: number) => `own-password-${id}`;

describe("legacy sign-in is untouched by the backfill and its activation blocks", () => {
  it("the same login strings and passwords give the same answers before and after, and blocked people still sign in", async () => {
    const tenant = world.tenantOf(TWO_MG);
    for (const id of PEOPLE)
      await tenant.execute(sql`update person set password_hash = ${await hashPassword(passwordOf(id))} where id = ${id}`);
    const app = createApp(tenant, { webUrl: "http://localhost:5180" });
    const tries: [string, number][] = [
      ["fin1@2mginc.com", 5], // the seat: its holder (person 5) signs in
      ["fin1@2mginc.com", 116], // the e-mail's owner can't use it while the seat is held (as today)
      ["shared.person@example.com", 34], // the same e-mail is in GPI too: 2MG's person, as the router sends it
      ["hos9@2mginc.com", 36], // seat hos9's holder is inactive: the e-mail owner signs in
      ["hos2", 13], // two holders of hos2: the earliest
      ["p14@2mginc.com", 14], // the other holder, by e-mail
      ["p26@2mginc.com", 26], // inactive: refused
    ];
    const statuses = async () => {
      const out: number[] = [];
      for (const [email, id] of tries)
        out.push((await app.request("/api/auth/login", {
          method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: passwordOf(id) }),
        })).status);
      return out;
    };
    const before = await statuses();
    expect(before).toEqual([200, 401, 200, 200, 200, 200, 401]);

    const { report } = await dryRun(world.control, world.tenantOf, TWO_MG.orgId);
    await apply(world.control, world.tenantOf, { orgId: TWO_MG.orgId, auth: await authFor(world, TWO_MG), planDigest: report.planDigest });
    const blocked = (await rows<{ person: number }>(
      world.control,
      sql`select distinct company_person_id::int as person from v2_migration.iam_activation_block where company_id = 1 and cleared_at is null order by 1`,
    )).map((r) => r.person);
    expect(blocked).toEqual(expect.arrayContaining([13, 14, 34, 36, 116]));

    expect(await statuses()).toEqual(before);
    // The new system can't be used by them (or anyone): every account staged, no central session.
    const [state] = await rows<{ active: number; sessions: number; sources: number }>(
      world.control,
      sql`select (select count(*)::int from iam.account where status <> 'staged') as active,
                 (select count(*)::int from iam.session) as sessions,
                 (select count(*)::int from iam.company_auth_state where auth_source <> 'legacy') as sources`,
    );
    expect(state).toEqual({ active: 0, sessions: 0, sources: 0 });
  });
});
