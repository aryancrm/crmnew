// Phase E, the central sign-in (5 Dec 2026, docs/architecture-v2/16 §10). On a rehearsal world
// (bishnoi_control and two companies made from the approved scripts, then the real backfill), GPI goes
// legacy → shadow → activate → central, through the real /api/auth/login. What must hold:
//  - legacy: nothing central is touched; shadow: the legacy answer decides, the central one is
//    compared and recorded without secrets;
//  - activation and the switch to central refuse without a clean shadow window or authorisation;
//  - central: the account decides (email and seat login), a wrong password counts and locks; any
//    doubt (drift, two-step, inactive account) goes the legacy way; the company session is linked and
//    ends with its central session (new password, sign-out);
//  - IAM_FORCE_LEGACY and back-to-legacy always work.

import { sql } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { hashPassword } from "../auth/password";
import { asCompany } from "../companies/context";
import { type Database, rows } from "../db/index";
import { activate, setSource } from "./activation";
import { forgetAuthSources, useControl } from "./auth-source";
import { apply, dryRun } from "./backfill";
import { forgetCentralSessions } from "./central-auth";
import { BackfillRefusal } from "./guard";
import { refOf } from "./legacy";
import { syncCompany } from "./sync";
import { authFor, cloneWorld, GPI, makeTemplate, type World } from "./testing";

let world: World;
let gpi: Database;
let app: ReturnType<typeof createApp>;
const ADMIN = "admin@getmeds.ph";
const ADMIN_PASSWORD = "gpi-admin-password-1";
const REP_PASSWORD = "gpi-rep-password-1";
const inGpi = <T>(work: () => Promise<T>) => asCompany(refOf(GPI), work);
const login = (email: string, password: string) =>
  inGpi(async () => app.request("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) }));
const cookieOf = (response: Response) => response.headers.getSetCookie().map((line) => line.split(";")[0]).join("; ");
const one = async <T>(db: Database, query: ReturnType<typeof sql>) => (await rows<T>(db, query))[0] as T;
const settle = () => new Promise((done) => setTimeout(done, 150));
const source = async (to: "legacy" | "shadow" | "central", withAuth = true) =>
  setSource(world.control, gpi, GPI.orgId, to, "rehearsal", withAuth ? await authFor(world, GPI) : null, 0);

beforeAll(async () => {
  world = await cloneWorld(await makeTemplate());
  gpi = world.tenantOf(GPI);
  const { report } = await dryRun(world.control, world.tenantOf, GPI.orgId);
  await apply(world.control, world.tenantOf, { orgId: GPI.orgId, auth: await authFor(world, GPI), planDigest: report.planDigest });
  // Passwords anyone can type (the world's are made-up hashes), copied in by the sync.
  await gpi.execute(sql`update person set password_hash = ${await hashPassword(ADMIN_PASSWORD)} where id = 1`);
  await gpi.execute(sql`update person set password_hash = ${await hashPassword(REP_PASSWORD)} where id = 3`);
  await inGpi(() => syncCompany(world.control, gpi, GPI.id));
  useControl(world.control);
  app = createApp(gpi, { webUrl: "http://localhost:5180", quiet: true });
}, 600_000);
afterEach(() => {
  delete process.env.IAM_FORCE_LEGACY;
  forgetAuthSources();
  forgetCentralSessions();
});

describe("legacy and shadow", () => {
  it("legacy: signs in as today and touches nothing central", async () => {
    const response = await login(ADMIN, ADMIN_PASSWORD);
    expect(response.status, await response.clone().text()).toBe(200);
    expect(await one<{ n: number }>(gpi, sql`select count(*)::int as n from authz.session_link`)).toEqual({ n: 0 });
    expect(await one<{ n: number }>(world.control, sql`select count(*)::int as n from iam.session`)).toEqual({ n: 0 });
  });

  it("activation and central refuse before a clean shadow window; shadow compares without deciding", async () => {
    await expect(source("central")).rejects.toThrow(BackfillRefusal);
    await expect(source("shadow", false)).rejects.toThrow(/authorisation/);
    await source("shadow");
    await expect(activate(world.control, gpi, GPI.orgId, await authFor(world, GPI), 0)).rejects.toThrow(/No sign-in compared/);
    expect((await login(ADMIN, ADMIN_PASSWORD)).status).toBe(200);
    expect((await login(ADMIN, "not-the-password-1")).status).toBe(401);
    expect((await login("gpi1", REP_PASSWORD)).status).toBe(200);
    await settle();
    const events = await rows<{ legacy: number | null; outcome: string; central: number | null; same: boolean; digest: string }>(
      world.control,
      sql`select legacy_person::int as legacy, legacy_outcome as outcome, central_person::int as central, same, typed_digest as digest
        from v2_migration.iam_shadow_event order by id`,
    );
    expect(events.map(({ legacy, outcome, central, same }) => ({ legacy, outcome, central, same }))).toEqual([
      { legacy: 1, outcome: "signed_in", central: 1, same: true },
      { legacy: 1, outcome: "wrong_login", central: 1, same: true },
      { legacy: 3, outcome: "signed_in", central: 3, same: true },
    ]);
    // Never the typed string: a one-way digest only.
    for (const event of events) expect(event.digest).toMatch(/^[0-9a-f]{16}$/);
    expect(await one<{ n: number }>(gpi, sql`select count(*)::int as n from authz.session_link`)).toEqual({ n: 0 });
  });
});

describe("central", () => {
  let session = "";
  it("activates, switches, and the account decides: email and seat login; the session is linked", async () => {
    const done = await activate(world.control, gpi, GPI.orgId, await authFor(world, GPI), 0);
    expect(done.activated).toBeGreaterThan(0);
    await source("central");
    const response = await login(ADMIN, ADMIN_PASSWORD);
    expect(response.status, await response.clone().text()).toBe(200);
    session = cookieOf(response);
    expect(await one<{ n: number }>(gpi, sql`select count(*)::int as n from authz.session_link`)).toEqual({ n: 1 });
    expect(await one<{ kind: string }>(world.control, sql`select kind from iam.account_event where kind like 'sign_in.%' order by id desc limit 1`)).toEqual({ kind: "sign_in.ok" });
    expect((await login("gpi1", REP_PASSWORD)).status).toBe(200);
    expect(await one<{ n: number }>(gpi, sql`select count(*)::int as n from authz.session_link`)).toEqual({ n: 2 });
    expect((await inGpi(async () => app.request("/api/me", { headers: { cookie: session } }))).status).toBe(200);
  });

  it("a wrong password counts on the account and locks it after five", async () => {
    expect((await login("gpi1", "wrong-password-1")).status).toBe(401);
    const account = await one<{ id: string; tries: number }>(
      world.control,
      sql`select a.id::text as id, a.failed_logins as tries from iam.account a join iam.company_membership m on m.account_id = a.id
        where m.company_id = ${GPI.id} and m.company_person_id = 3`,
    );
    expect(account.tries).toBe(1);
    for (let i = 0; i < 4; i++) await login("gpi1", "wrong-password-1");
    expect((await login("gpi1", REP_PASSWORD)).status).toBe(429);
    await world.control.execute(sql`update iam.account set failed_logins = 0, locked_until = null where id = ${account.id}::uuid`);
  });

  it("drift goes the legacy way; after the sync, the old central session ends", async () => {
    // The password changed on the company's record (as today's code writes it), not yet copied.
    await gpi.execute(sql`update person set password_hash = ${await hashPassword("a-newer-password-1")} where id = 1`);
    const bridged = await login(ADMIN, "a-newer-password-1");
    expect(bridged.status).toBe(200);
    expect(await one<{ kind: string; reason: string }>(world.control, sql`select kind, detail->>'reason' as reason from iam.account_event order by id desc limit 1`)).toEqual({
      kind: "sign_in.legacy_bridge",
      reason: "drift",
    });
    await inGpi(() => syncCompany(world.control, gpi, GPI.id));
    forgetCentralSessions();
    expect((await inGpi(async () => app.request("/api/me", { headers: { cookie: session } }))).status).toBe(401);
    // With the copy current, the account decides again.
    expect((await login(ADMIN, "a-newer-password-1")).status).toBe(200);
    expect(await one<{ kind: string }>(world.control, sql`select kind from iam.account_event where kind like 'sign_in.%' order by id desc limit 1`)).toEqual({ kind: "sign_in.ok" });
  });

  it("sign-out ends the central session; IAM_FORCE_LEGACY and back-to-legacy always work", async () => {
    const response = await login(ADMIN, "a-newer-password-1");
    const cookie = cookieOf(response);
    await inGpi(async () => app.request("/api/auth/logout", { method: "POST", headers: { cookie } }));
    const [revoked] = await rows<{ reason: string }>(world.control, sql`select revoked_reason as reason from iam.session where revoked_at is not null order by revoked_at desc limit 1`);
    expect(revoked?.reason).toBe("sign_out");

    process.env.IAM_FORCE_LEGACY = "1";
    forgetAuthSources();
    const before = await one<{ n: number }>(gpi, sql`select count(*)::int as n from authz.session_link`);
    expect((await login(ADMIN, "a-newer-password-1")).status).toBe(200);
    expect(await one<{ n: number }>(gpi, sql`select count(*)::int as n from authz.session_link`)).toEqual(before);
    delete process.env.IAM_FORCE_LEGACY;

    // The emergency path: no authorisation asked.
    expect(await source("legacy", false)).toEqual({ from: "central", to: "legacy" });
    expect((await login(ADMIN, "a-newer-password-1")).status).toBe(200);
    expect(await one<{ n: number }>(gpi, sql`select count(*)::int as n from authz.session_link`)).toEqual(before);
  });
});
