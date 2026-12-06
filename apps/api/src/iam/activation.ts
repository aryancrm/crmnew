// Phase E (5 Dec 2026, docs/architecture-v2/16 §4.2–4.3): the operator's steps, per company.
//   status   - its sign-in source, accounts by status, shadow differences;
//   activate - staged → active for its accounts without an open activation block (the database's
//              guard refuses any blocked one); only in shadow mode, after a shadow window with no
//              difference;
//   source   - legacy | shadow | central, with a reason; into central only when accounts are active,
//              the copies are freshly synced and the shadow window was clean; back to legacy always.
// Writing steps take the backfill's authorisation (guard.ts: a disposable environment label marked in
// bishnoi_control, the database named), so nothing here runs on production until that is decided
// (16 §11 D5). Every step is one line in iam.account_event.

import { sql } from "drizzle-orm";
import { asCompany } from "../companies/context";
import { type Database, rows } from "../db/index";
import { forgetAuthSources } from "./auth-source";
import { type Authorization, assertWriteAllowed, BackfillRefusal } from "./guard";
import { type CompanyInfo, refOf } from "./legacy";
import { syncCompany } from "./sync";

export type CutoverStatus = {
  orgId: string;
  source: string;
  accounts: Record<string, number>;
  shadow: { events: number; differences: number; since: string | null };
};

async function companyOf(control: Database, orgId: string): Promise<CompanyInfo> {
  const [company] = await rows<CompanyInfo>(
    control,
    sql`select id::int as id, org_id as "orgId", name, code, coalesce(login_domain, org_id) as "loginDomain", database from company where org_id = ${orgId}`,
  );
  if (!company) throw new BackfillRefusal(`No company with Org ID ${orgId}.`);
  return company;
}

const shadowWindow = async (control: Database, companyId: number, days: number) =>
  (
    await rows<{ events: number; differences: number; since: string | null }>(
      control,
      sql`select count(*)::int as events, count(*) filter (where not same)::int as differences, min(at)::text as since
        from v2_migration.iam_shadow_event where company_id = ${companyId}
          and (${days} <= 0 or at > now() - make_interval(days => ${days}))`,
    )
  )[0] ?? { events: 0, differences: 0, since: null };

export async function cutoverStatus(control: Database, orgId: string, days = 14): Promise<CutoverStatus> {
  const company = await companyOf(control, orgId);
  const [state] = await rows<{ source: string }>(control, sql`select auth_source as source from iam.company_auth_state where company_id = ${company.id}`);
  const accounts: Record<string, number> = {};
  for (const one of await rows<{ status: string; n: number }>(
    control,
    sql`select a.status, count(*)::int as n from iam.account a join iam.company_membership m on m.account_id = a.id
      where m.company_id = ${company.id} and m.status <> 'ended' group by a.status`,
  ))
    accounts[one.status] = one.n;
  return { orgId, source: state?.source ?? "legacy", accounts, shadow: await shadowWindow(control, company.id, days) };
}

/** The window the shadow must have run clean: days, and at least one sign-in compared (0 days, a
 *  rehearsal: every sign-in compared so far, however recent). */
async function assertCleanShadow(control: Database, companyId: number, days: number) {
  const shadow = await shadowWindow(control, companyId, days);
  if (!shadow.events) throw new BackfillRefusal(`No sign-in compared in shadow mode in the last ${days} days.`);
  if (shadow.differences) throw new BackfillRefusal(`${shadow.differences} shadow differences in the last ${days} days: explain them first.`);
  const [first] = await rows<{ old: boolean }>(
    control,
    sql`select min(at) <= now() - make_interval(days => ${days}) as old from v2_migration.iam_shadow_event where company_id = ${companyId}`,
  );
  if (days > 0 && !first?.old) throw new BackfillRefusal(`Shadow mode has run less than ${days} days.`);
}

async function event(control: Database, companyId: number, kind: string, detail: object) {
  await control.execute(sql`insert into iam.account_event (company_id, kind, detail) values (${companyId}, ${kind}, ${JSON.stringify(detail)}::jsonb)`);
}

export async function activate(control: Database, tenant: Database, orgId: string, auth: Authorization, days = 14): Promise<{ activated: number; staying: number }> {
  const company = await companyOf(control, orgId);
  await assertWriteAllowed(control, tenant, auth);
  const [state] = await rows<{ source: string }>(control, sql`select auth_source as source from iam.company_auth_state where company_id = ${company.id}`);
  if (state?.source !== "shadow") throw new BackfillRefusal("Activate only in shadow mode: switch the source to shadow, and let it run.");
  await assertCleanShadow(control, company.id, days);
  await asCompany(refOf(company), () => syncCompany(control, tenant, company.id));
  return control.transaction(async (tx) => {
    const done = await rows<{ id: string }>(
      tx,
      sql`update iam.account a set status = 'active', status_reason = null, status_changed_at = now()
        where a.status = 'staged' and exists (select 1 from iam.company_membership m where m.account_id = a.id and m.company_id = ${company.id} and m.status = 'active')
          and not exists (select 1 from iam.company_membership m join v2_migration.iam_activation_block b
            on b.company_id = m.company_id and b.company_person_id = m.company_person_id and b.cleared_at is null where m.account_id = a.id and m.status <> 'ended')
        returning a.id::text as id`,
    );
    const [left] = await rows<{ n: number }>(
      tx,
      sql`select count(*)::int as n from iam.account a join iam.company_membership m on m.account_id = a.id
        where m.company_id = ${company.id} and m.status <> 'ended' and a.status = 'staged'`,
    );
    await event(tx as unknown as Database, company.id, "cutover.activate", { activated: done.length, staying: left?.n ?? 0, environment: auth.environment });
    return { activated: done.length, staying: left?.n ?? 0 };
  });
}

export async function setSource(
  control: Database,
  tenant: Database,
  orgId: string,
  to: "legacy" | "shadow" | "central",
  reason: string,
  auth: Authorization | null,
  days = 14,
): Promise<{ from: string; to: string }> {
  const company = await companyOf(control, orgId);
  if (reason.trim().length < 3) throw new BackfillRefusal("Give a reason.");
  const [state] = await rows<{ source: string }>(control, sql`select auth_source as source from iam.company_auth_state where company_id = ${company.id}`);
  const from = state?.source ?? "legacy";
  // Back to legacy is the emergency path: always allowed, no authorisation asked.
  if (to !== "legacy") {
    if (!auth) throw new BackfillRefusal("Switching to shadow or central needs the authorisation flags.");
    await assertWriteAllowed(control, tenant, auth);
  }
  if (to === "central") {
    if (from !== "shadow") throw new BackfillRefusal("Into central only from shadow.");
    const [active] = await rows<{ n: number }>(
      control,
      sql`select count(*)::int as n from iam.account a join iam.company_membership m on m.account_id = a.id where m.company_id = ${company.id} and a.status = 'active'`,
    );
    if (!active?.n) throw new BackfillRefusal("No active account: activate first.");
    await assertCleanShadow(control, company.id, days);
    const synced = await asCompany(refOf(company), () => syncCompany(control, tenant, company.id));
    if (synced.refreshed) throw new BackfillRefusal(`The last sync found ${synced.refreshed} copies behind: run it again and look why.`);
  }
  await control.transaction(async (tx) => {
    await tx.execute(
      sql`insert into iam.company_auth_state (company_id, auth_source, reason, changed_at) values (${company.id}, ${to}, ${reason}, now())
        on conflict (company_id) do update set auth_source = excluded.auth_source, reason = excluded.reason, changed_at = now()`,
    );
    await event(tx as unknown as Database, company.id, "cutover.source", { from, to, reason, environment: auth?.environment ?? null });
  });
  forgetAuthSources();
  return { from, to };
}
