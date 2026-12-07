// Tests only. Builds bishnoi_control and two company databases in memory, with the schemas made from the
// APPROVED execution SQL itself (docs/architecture-v2/execution/03, 04, 10, 11): the DDL between their
// BEGIN-DDL and END-DDL markers, the ledger exactly as those files make it, and a ledger row per file with
// its real sha256. Nothing here is used outside tests, and no startup migration is added for these schemas.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { type Database, openDatabase, rows } from "../db/index";
import { CONTROL_DIR, migrate } from "../db/migrate";
import * as schema from "../db/schema";
import type { CompanyInfo } from "./legacy";

export const EXECUTION = fileURLToPath(new URL("../../../../docs/architecture-v2/execution/", import.meta.url));

const file = (name: string) => readFileSync(EXECUTION + name, "utf8");
const shaOf = (name: string) => createHash("sha256").update(readFileSync(EXECUTION + name)).digest("hex");
const between = (text: string, start: RegExp, end: RegExp) => {
  const from = text.search(start);
  if (from < 0) throw new Error(`marker ${start} not found`);
  const rest = text.slice(from);
  const to = rest.search(end);
  if (to < 0) throw new Error(`marker ${end} not found`);
  return rest.slice(0, to);
};
const ddl = (name: string) => between(file(name), /-- ===== BEGIN-DDL/, /-- ===== END-DDL/);
/** The ledger as 03/04 make it (the statements from "create schema if not exists v2_migration" to the state check). */
const ledger = (name: string) => between(file(name), /create schema if not exists v2_migration;/, /\nselect coalesce\(/);
/** 04's grant backfill and its check (after END-DDL, before the ledger row). */
const grants = () => between(between(file("04-TENANT-AUTHZ.sql"), /-- ===== END-DDL/, /insert into v2_migration\.ledger/), /\n/, /$/);

async function record(db: Database, name: string, ledgerName: string) {
  await db.execute(sql`insert into v2_migration.ledger (name, action, sha256) values (${ledgerName}, 'apply', ${shaOf(name)})`);
}

export async function applyControlSchema(control: Database): Promise<void> {
  const pg = (control as unknown as { $client: PGlite }).$client;
  await pg.exec(ledger("03-CENTRAL-IAM.sql"));
  await pg.transaction(async (tx) => tx.exec(ddl("03-CENTRAL-IAM.sql")));
  await record(control, "03-CENTRAL-IAM.sql", "03-CENTRAL-IAM");
  await pg.transaction(async (tx) => tx.exec(ddl("10-BACKFILL-CONTROL.sql")));
  await record(control, "10-BACKFILL-CONTROL.sql", "10-BACKFILL-CONTROL");
  await pg.transaction(async (tx) => tx.exec(ddl("16-CUTOVER-CONTROL.sql")));
  await record(control, "16-CUTOVER-CONTROL.sql", "16-CUTOVER-CONTROL");
}

export async function applyTenantSchema(tenant: Database): Promise<void> {
  const pg = (tenant as unknown as { $client: PGlite }).$client;
  await pg.exec(ledger("04-TENANT-AUTHZ.sql"));
  // Since migration 0192 (5 Dec 2026) the app makes authz itself; 04 runs only on a database without it.
  const made = (await pg.query<{ yes: boolean }>("select exists (select 1 from pg_namespace where nspname = 'authz') as yes")).rows[0]?.yes;
  if (!made) {
    await pg.transaction(async (tx) => {
      await tx.exec(ddl("04-TENANT-AUTHZ.sql"));
      await tx.exec(grants());
    });
    await record(tenant, "04-TENANT-AUTHZ.sql", "04-TENANT-AUTHZ");
  }
  await pg.transaction(async (tx) => tx.exec(ddl("11-BACKFILL-TENANT.sql")));
  await record(tenant, "11-BACKFILL-TENANT.sql", "11-BACKFILL-TENANT");
}

/** A fresh, independent copy of an in-memory database (PGlite clone). */
export async function cloneDb(db: Database): Promise<Database> {
  const copy = await (db as unknown as { $client: PGlite }).$client.clone();
  return drizzle({ client: copy as PGlite, schema }) as unknown as Database;
}

export const TWO_MG: CompanyInfo = { id: 1, orgId: "237227", name: "2MG Inc.", code: "2MG", loginDomain: "2mginc.com", database: null };
export const GPI: CompanyInfo = { id: 2, orgId: "749607", name: "GetMeds PH Inc.", code: "GPI", loginDomain: "getmeds.ph", database: "co-749607" };

export type World = { control: Database; tenants: Map<string, Database>; tenantOf: (company: CompanyInfo) => Database };

const hash = (n: number) => `scrypt$${createHash("md5").update(`salt${n}`).digest("base64url")}$${createHash("md5").update(`key${n}`).digest("base64url")}`;

/** Test people shaped like the verified staging data, with every edge case the backfill must keep. */
async function seed2mg(db: Database) {
  await db.execute(sql`insert into org_unit (name, kind) values ('2MG Inc.', 'company')`);
  const people: string[] = [];
  for (let id = 1; id <= 40; id += 1) {
    const role = id === 1 ? "admin" : id === 2 ? "ceo" : id === 3 ? "hr" : id === 5 ? "finance" : id % 7 === 0 ? "team_lead" : "medrep";
    const email =
      id >= 30 && id <= 32 ? null
      : id === 33 ? "Mixed.Case@2MGinc.com"
      : id === 34 ? "shared.person@example.com"
      : id === 35 ? "p35@getmeds.ph"
      : id === 36 ? "hos9@2mginc.com"
      : id === 37 ? "p20@2mginc.com".replace("p20", "seat20")
      : `p${id}@2mginc.com`;
    people.push(`(${id}, 'Test Person ${id}', '${role}', ${email ? `'${email}'` : "null"}, '${hash(id)}', ${![26, 27].includes(id)})`);
  }
  people.push(`(116, 'Test Person 116', 'staff', 'fin1@2mginc.com', '${hash(116)}', true)`);
  await db.execute(sql.raw(`insert into person (id, name, role, email, password_hash, active) overriding system value values ${people.join(",")}`));
  await db.execute(sql`select setval(pg_get_serial_sequence('person', 'id'), 200)`);
  await db.execute(sql`update person set must_change_password = true where id = 8`);
  await db.execute(sql`update person set password_pending = true where id = 9`);
  await db.execute(sql`update person set failed_logins = 5, locked_until = now() + interval '1 hour' where id = 10`);
  await db.execute(sql`insert into session (token_hash, person_id, expires_at) values (${"a".repeat(64)}, 27, now() + interval '1 day')`);
  await db.execute(sql`insert into seat (unit_id, title, module, login) values
    (1, 'Finance 1', 'finance', 'fin1'), (1, 'Hospital 9', 'medrep', 'hos9'), (1, 'Team lead 9', 'team_lead', 'tl9'),
    (1, 'Seat 20', 'medrep', 'seat20'), (1, 'Hospital 1', 'medrep', 'hos1'), (1, 'Hospital 2', 'medrep', 'hos2')`);
  // fin1 → person 5 (and person 116's e-mail is fin1@2mginc.com); hos9's holder 26 is inactive (its e-mail
  // owner 36 signs in with hos9@2mginc.com); tl9 vacant; seat20 → 11 while person 37's e-mail is seat20@…;
  // hos1 → 12; hos2 has two holders in force (13 and 14: HR's mistake).
  await db.execute(sql`insert into seat_holder (seat_id, person_id, kind, starts_on, ends_on) values
    (1, 5, 'holder', '2026-01-01', null), (2, 26, 'holder', '2026-01-01', null), (4, 11, 'holder', '2026-01-01', null),
    (5, 12, 'holder', '2026-01-01', null), (6, 13, 'holder', '2026-01-01', null), (6, 14, 'holder', '2026-02-01', '2099-12-31')`);
  // The earlier experimental IAM: left exactly as it is.
  await db.execute(sql`create schema iam`);
  await db.execute(sql`create table iam.account (id bigint generated always as identity primary key, person_id bigint not null, status text)`);
  await db.execute(sql`insert into iam.account (person_id, status) select id, 'blocked' from person`);
}

async function seedGpi(db: Database) {
  await db.execute(sql`insert into org_unit (name, kind) values ('GetMeds PH Inc.', 'company')`);
  await db.execute(sql.raw(`insert into person (id, name, role, email, password_hash, active) overriding system value values
    (1, 'GPI Admin', 'admin', 'admin@getmeds.ph', '${hash(1001)}', true),
    (2, 'GPI Shared', 'staff', 'shared.person@example.com', '${hash(1002)}', true),
    (3, 'GPI Rep', 'medrep', null, '${hash(1003)}', true)`));
  await db.execute(sql`select setval(pg_get_serial_sequence('person', 'id'), 50)`);
  await db.execute(sql`insert into seat (unit_id, title, module, login) values (1, 'GPI rep 1', 'medrep', 'gpi1')`);
  await db.execute(sql`insert into seat_holder (seat_id, person_id, kind, starts_on) values (1, 3, 'holder', '2026-01-01')`);
  await db.execute(sql`create schema iam`);
  await db.execute(sql`create table iam.account (id bigint generated always as identity primary key, person_id bigint not null, status text)`);
  await db.execute(sql`insert into iam.account (person_id, status) select id, 'blocked' from person`);
}

/** The template world: migrated once per test file (slow), then cloned for each scenario (fast). */
export async function makeTemplate(): Promise<World> {
  const control = openDatabase({ dir: "memory" });
  await migrate(control, CONTROL_DIR);
  await control.execute(sql`insert into company (id, org_id, name, code, login_domain, database) overriding system value values
    (1, ${TWO_MG.orgId}, ${TWO_MG.name}, ${TWO_MG.code}, ${TWO_MG.loginDomain}, null),
    (2, ${GPI.orgId}, ${GPI.name}, ${GPI.code}, ${GPI.loginDomain}, ${GPI.database})`);
  await control.execute(sql`select setval(pg_get_serial_sequence('company', 'id'), 2)`);
  await control.execute(sql`insert into control_person (login_id, name, password_hash, active) values ('opsadmin', 'Ops', 'scrypt$x$y', true)`);
  await applyControlSchema(control);
  await control.execute(sql`insert into v2_migration.environment (label, disposable, iam_backfill_allowed) values ('test-iam', true, true)`);
  const twoMg = openDatabase({ dir: "memory" });
  await migrate(twoMg);
  await seed2mg(twoMg);
  await applyTenantSchema(twoMg);
  const gpi = openDatabase({ dir: "memory" });
  await migrate(gpi);
  await seedGpi(gpi);
  await applyTenantSchema(gpi);
  return worldOf(control, new Map([[TWO_MG.orgId, twoMg], [GPI.orgId, gpi]]));
}

function worldOf(control: Database, tenants: Map<string, Database>): World {
  return { control, tenants, tenantOf: (company) => tenants.get(company.orgId) as Database };
}

export async function cloneWorld(template: World): Promise<World> {
  const tenants = new Map<string, Database>();
  for (const [org, db] of template.tenants) tenants.set(org, await cloneDb(db));
  return worldOf(await cloneDb(template.control), tenants);
}

/** A whole database's rows, table by table, as one digest: proves "nothing written here". */
export async function fingerprint(db: Database, schemas: string[]): Promise<string> {
  const tables = await rows<{ s: string; t: string }>(
    db,
    sql`select schemaname as s, tablename as t from pg_tables where schemaname in ${schemas} order by 1, 2`,
  );
  const parts: string[] = [];
  for (const one of tables) {
    const [row] = await rows<{ h: string | null }>(
      db,
      sql.raw(`select md5(coalesce(string_agg(md5(x::text), ',' order by md5(x::text)), '')) as h from "${one.s}"."${one.t}" x`),
    );
    parts.push(`${one.s}.${one.t}:${row?.h}`);
  }
  return createHash("sha256").update(parts.join("|")).digest("hex");
}

/** The three authorisations a writing run needs, for the test environment and this company's database. */
export async function authFor(world: World, company: CompanyInfo) {
  const [db] = await rows<{ name: string }>(world.tenantOf(company), sql`select current_database() as name`);
  return { environment: "test-iam", confirmDatabase: db?.name ?? "?", authorized: "test-iam" };
}
