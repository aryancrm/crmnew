// Reconciliation between bishnoi_control and one company database (docs/architecture-v2/03 §5).
// Read-only unless asked to apply (and authorised as an apply is). It never grants anything: the only write
// it makes besides its own records is completing a company link the backfill already decided (R1), and only
// when the person is unchanged since; a changed person is blocked from activation instead.
//
//   R1 central membership from a live backfill run, no company link   → complete (apply) / report
//   R2 company link pointing at another account or membership          → report
//   R3 company link with no live central membership                    → report (never deleted)
//   R4 central membership for a person the company doesn't have        → report
//   R5 seat alias whose seat is gone, inactive or renamed              → report
//   R6 membership status disagreeing with the person's active flag     → report
//   R7 central account no longer matching the person (password, restrictions changed since) → block

import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { type Authorization, assertLegacy, assertSchemaReady, assertWriteAllowed, BackfillRefusal, readOnly } from "./guard";
import type { CompanyInfo, Runner } from "./legacy";
import { planCompany } from "./plan";
import { snapshotsOf, type Tenants } from "./backfill";
import { recordBlocks, writeLinks } from "./store";

export type Finding = { check: string; personId: number | null; outcome: "ok" | "completed" | "reported" | "blocked"; detail: Record<string, string | number | boolean | null> };

type Membership = { id: string; account: string; person: number; status: string; run: string; digest: string | null; runStatus: string };

export async function reconcile(control: Database, tenants: Tenants, orgId: string, options: { apply?: boolean; auth?: Authorization } = {}) {
  const { companies, snapshots } = await snapshotsOf(control, tenants);
  const company = companies.find((one) => one.orgId === orgId);
  if (!company) throw new BackfillRefusal(`No company with Org ID ${orgId} on the list.`);
  const tenant = tenants(company);
  await readOnly(control, (c) => readOnly(tenant, async (t) => {
    await assertSchemaReady(c, t);
    await assertLegacy(c, company);
  }));
  if (options.apply) {
    if (!options.auth) throw new BackfillRefusal("Reconcile --apply needs the same authorisation as an apply.");
    await assertWriteAllowed(control, tenant, options.auth);
  }

  const snapshot = snapshots.find((one) => one.company.id === company.id);
  if (!snapshot) throw new Error("No snapshot.");
  const plan = planCompany(snapshots, orgId);
  const findings: Finding[] = [];

  const memberships = await readOnly(control, (c) =>
    rows<Membership>(
      c,
      sql`select m.id::text as id, m.account_id::text as account, m.company_person_id::int as person, m.status,
                 p.run_id::text as run, p.source_digest as digest, r.status as "runStatus"
            from iam.company_membership m
            join v2_migration.iam_provenance p on p.entity = 'company_membership' and p.entity_key = m.id::text and p.removed_at is null
            join v2_migration.iam_run r on r.id = p.run_id
           where m.company_id = ${company.id} and m.status <> 'ended'`,
    ),
  );
  const links = await readOnly(tenant, (t) =>
    rows<{ person: number; account: string; membership: string }>(
      t,
      sql`select person_id::int as person, account_id::text as account, membership_id::text as membership from authz.identity_link where status = 'active'`,
    ),
  );
  const accounts = await readOnly(control, (c) =>
    rows<{ id: string; hash: string; must: boolean; pending: boolean; failed: number; locked: string | null }>(
      c,
      sql`select a.id::text as id, a.password_hash as hash, a.must_change_password as must, a.password_pending as pending,
                 a.failed_logins as failed, a.locked_until::text as locked
            from iam.account a join iam.company_membership m on m.account_id = a.id where m.company_id = ${company.id}`,
    ),
  );
  const seatAliases = await readOnly(control, (c) =>
    rows<{ alias: string; seat: number }>(c, sql`select alias, company_seat_id::int as seat from iam.login_alias where kind = 'seat' and company_id = ${company.id} and valid_to is null`),
  );

  const complete: { runId: string; people: typeof plan.people }[] = [];
  for (const m of memberships) {
    const person = snapshot.people.find((p) => p.id === m.person);
    if (!person) {
      findings.push({ check: "R4", personId: m.person, outcome: "reported", detail: {} });
      continue;
    }
    const planned = plan.people.find((p) => p.personId === m.person);
    const link = links.find((l) => l.person === m.person);
    if (!link) {
      if (["rolling_back", "rolled_back"].includes(m.runStatus))
        findings.push({ check: "R1", personId: m.person, outcome: "reported", detail: { runBeingRolledBack: true } });
      else if (planned && planned.digest === m.digest && planned.membershipId === m.id) {
        findings.push({ check: "R1", personId: m.person, outcome: options.apply ? "completed" : "reported", detail: { completable: true } });
        const group = complete.find((g) => g.runId === m.run) ?? { runId: m.run, people: [] };
        if (!complete.includes(group)) complete.push(group);
        group.people.push(planned);
      } else findings.push({ check: "R1", personId: m.person, outcome: options.apply ? "blocked" : "reported", detail: { sourceChanged: true } });
    } else if (link.account !== m.account || link.membership !== m.id)
      findings.push({ check: "R2", personId: m.person, outcome: "reported", detail: {} });
    if (m.status === "active" !== person.active) findings.push({ check: "R6", personId: m.person, outcome: "reported", detail: { membership: m.status, active: person.active } });
    const account = accounts.find((a) => a.id === m.account);
    if (account && (account.hash !== person.passwordHash || account.must !== person.mustChange || account.pending !== person.pending
        || account.failed !== person.failedLogins || account.locked !== person.lockedUntil))
      findings.push({ check: "R7", personId: m.person, outcome: options.apply ? "blocked" : "reported", detail: {} });
  }
  for (const link of links)
    if (!memberships.some((m) => m.person === link.person)) findings.push({ check: "R3", personId: link.person, outcome: "reported", detail: {} });
  for (const alias of seatAliases) {
    const seat = snapshot.seats.find((s) => s.id === alias.seat);
    if (!seat?.active || seat.login?.toLowerCase() !== alias.alias)
      findings.push({ check: "R5", personId: null, outcome: "reported", detail: { seatId: alias.seat } });
  }

  if (!options.apply) return { runId: null, findings };

  const runId = randomUUID();
  await control.transaction(async (c) => {
    await c.execute(sql`insert into iam.migration_run (id, company_id, mode, status) values (${runId}::uuid, ${company.id}, 'reconcile', 'running')`);
    await c.execute(sql`insert into v2_migration.iam_run (id, kind, company_id, org_id, environment) values (${runId}::uuid, 'reconcile', ${company.id}, ${company.orgId}, ${options.auth?.environment ?? "?"})`);
    const blocked = findings.filter((f) => f.outcome === "blocked" && f.personId !== null).map((f) => ({ personId: f.personId as number, reason: "source_changed" }));
    await recordBlocks(c, runId, company, blocked);
  });
  for (const group of complete) await tenant.transaction((t) => writeLinks(t, group.runId, group.people));
  await control.transaction(async (c) => {
    for (const f of findings) await record(c, runId, company, f);
    const counts = JSON.stringify(Object.fromEntries(["R1", "R2", "R3", "R4", "R5", "R6", "R7"].map((k) => [k, findings.filter((f) => f.check === k).length])));
    await c.execute(sql`update iam.migration_run set status = 'done', finished_at = now(), counts = ${counts}::jsonb where id = ${runId}::uuid`);
    await c.execute(sql`update v2_migration.iam_run set status = 'done', finished_at = now(), counts = ${counts}::jsonb where id = ${runId}::uuid`);
  });
  return { runId, findings };
}

const record = (c: Runner, runId: string, company: CompanyInfo, f: Finding) =>
  c.execute(
    sql`insert into v2_migration.iam_reconcile_record (run_id, company_id, check_name, company_person_id, outcome, detail)
        values (${runId}::uuid, ${company.id}, ${f.check}, ${f.personId}, ${f.outcome}, ${JSON.stringify(f.detail)}::jsonb)`,
  );
