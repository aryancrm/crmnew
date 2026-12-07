// `npm run practice` (local practice copy only): after the API is up (it makes its own tables), the
// central sign-in's data is filled in: the control scripts 03, 10, 16 on bishnoi_control and 11 on each
// company's database (each says "already applied" when it is), the practice copy marked disposable, then
// the backfill (plan, then apply with that plan) for every company. Safe to run every time: a second
// run changes nothing; a company already in shadow or central is skipped. Each company's sign-in way (legacy / shadow / central) is left as it is.
//
// Refuses unless DATABASE_URL is a Postgres on this computer and DEV_PGDATA is set (the practice copy).

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const LABEL = "local-disposable";

export function fillPractice(root, env, say = console.log) {
  const db = env.DATABASE_URL ? new URL(env.DATABASE_URL) : null;
  if (!db || !env.DEV_PGDATA || !["localhost", "127.0.0.1"].includes(db.hostname)) {
    say("not a practice copy on this computer (DATABASE_URL local and DEV_PGDATA set): nothing filled");
    return;
  }
  const bin = join(homedir(), "scoop/apps/postgresql/current/bin");
  const psqlPath = existsSync(join(bin, "psql.exe")) ? join(bin, "psql.exe") : existsSync(join(bin, "psql")) ? join(bin, "psql") : "psql";
  const conn = ["-X", "-h", db.hostname, "-p", db.port || "5432", "-U", decodeURIComponent(db.username)];
  const pgEnv = { ...process.env, PGPASSWORD: decodeURIComponent(db.password || "") };
  const home = db.pathname.slice(1);
  const psql = (database, args) => execFileSync(psqlPath, [...conn, "-d", database, "-v", "ON_ERROR_STOP=1", ...args], { env: pgEnv, encoding: "utf8" });
  const scripts = join(root, "docs/architecture-v2/execution");
  const apply = (database, file) => {
    const path = join(scripts, file);
    const sha = createHash("sha256").update(readFileSync(path)).digest("hex");
    const out = psql(database, ["-q", "-v", `script_sha=${sha}`, "-f", path]);
    say(`${file} on ${database}: ${out.trim().split(/\r?\n/).pop() ?? "done"}`);
  };

  for (const file of ["03-CENTRAL-IAM.sql", "10-BACKFILL-CONTROL.sql", "16-CUTOVER-CONTROL.sql"]) apply("bishnoi_control", file);
  psql("bishnoi_control", [
    "-qc",
    `insert into v2_migration.environment (label, disposable, iam_backfill_allowed, note)
     values ('${LABEL}', true, true, 'practice copy on this PC') on conflict do nothing`,
  ]);
  const companies = psql("bishnoi_control", ["-Atc", "select c.org_id || '|' || c.code || '|' || coalesce(c.database, '') || '|' || coalesce(s.auth_source, 'legacy') from company c left join iam.company_auth_state s on s.company_id = c.id order by c.id"])
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [orgId, code, database, way] = line.split("|");
      return { orgId, code, database: database || home, way };
    });
  for (const one of companies) apply(one.database, "11-BACKFILL-TENANT.sql");

  const api = join(root, "apps/api");
  const job = (args) =>
    JSON.parse(
      execFileSync("npx", ["tsx", "scripts/iam-backfill.ts", ...args], {
        cwd: api,
        shell: process.platform === "win32",
        env: { ...process.env, DATABASE_URL: env.DATABASE_URL, IAM_BACKFILL_AUTHORIZED: LABEL },
        encoding: "utf8",
      }),
    );
  for (const one of companies) {
    // The backfill runs only before the cut-over; a company in shadow or central keeps its accounts
    // (the sync on its tick keeps them current).
    if (one.way !== "legacy") {
      say(`${one.code}: on ${one.way}, its accounts kept as they are`);
      continue;
    }
    const plan = job(["plan", `--company=${one.orgId}`]);
    const digest = (plan.report ?? plan).planDigest;
    const done = job(["apply", `--company=${one.orgId}`, `--plan-digest=${digest}`, `--environment=${LABEL}`, `--confirm-database=${one.database}`]);
    const blocked = (done.blockedPeople ?? []).length;
    say(`${one.code}: ${done.counts?.people ?? 0} people, ${done.counts?.accounts ?? 0} new accounts${blocked ? `, ${blocked} held back (a login clash)` : ""}`);
  }
  const ways = psql("bishnoi_control", [
    "-Atc",
    "select string_agg(c.code || ' ' || coalesce(s.auth_source, 'legacy'), ', ' order by c.id) from company c left join iam.company_auth_state s on s.company_id = c.id",
  ]).trim();
  say(`filled. Sign-in way now: ${ways}`);
}
