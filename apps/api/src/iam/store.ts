// The identity backfill's writes, each inside a transaction the job opens (backfill.ts). Central rows go to
// bishnoi_control (schema iam, with provenance in v2_migration); the company's link goes to its own database
// (authz.identity_link, with provenance in its v2_migration). Every insert is keyed by the stable ids of
// ids.ts and does nothing when the row is already there, then checks the row it found is the one it meant.

import { sql } from "drizzle-orm";
import { rows } from "../db/index";
import { sha256 } from "./ids";
import type { CompanyInfo, Runner } from "./legacy";
import type { CompanyPlan, PlannedConflict, PlannedPerson, PlannedSeatAlias } from "./plan";

const provenance = (tx: Runner, runId: string, entity: string, key: string, companyId: number, personId: number | null, digest: string | null) =>
  tx.execute(
    sql`insert into v2_migration.iam_provenance (run_id, entity, entity_key, company_id, company_person_id, source_digest)
        values (${runId}::uuid, ${entity}, ${key}, ${companyId}, ${personId}, ${digest})
        on conflict (run_id, entity, entity_key) do nothing`,
  );

/** Whether a row with this id was created now (true) or was already there (false). */
async function inserted(tx: Runner, query: ReturnType<typeof sql>): Promise<boolean> {
  return (await rows(tx, query)).length > 0;
}

export async function writeSeatAliases(tx: Runner, runId: string, company: CompanyInfo, seats: PlannedSeatAlias[]): Promise<{ written: number; taken: number[] }> {
  let written = 0;
  const taken: number[] = [];
  for (const seat of seats) {
    const made = await inserted(
      tx,
      sql`insert into iam.login_alias (id, kind, alias, company_id, company_seat_id, verified_at, verification)
          values (${seat.id}::uuid, 'seat', ${seat.alias}, ${company.id}, ${seat.seatId}, now(), 'company_seat')
          on conflict do nothing returning id`,
    );
    if (made) {
      written += 1;
      await provenance(tx, runId, "login_alias", seat.id, company.id, null, null);
      continue;
    }
    const [mine] = await rows<{ seat: number }>(tx, sql`select company_seat_id::int as seat from iam.login_alias where id = ${seat.id}::uuid`);
    if (mine?.seat !== seat.seatId) taken.push(seat.seatId);
  }
  return { written, taken };
}

export type PersonWrite = { created: boolean; aliasTaken: boolean };

/** One person's identity, staged account, e-mail alias, membership and two-step factor. */
export async function writePerson(tx: Runner, runId: string, company: CompanyInfo, person: PlannedPerson): Promise<PersonWrite> {
  const companyId = company.id;
  const created = await inserted(
    tx,
    sql`insert into iam.identity (id, display_name) values (${person.identityId}::uuid, ${person.displayName})
        on conflict (id) do nothing returning id`,
  );
  if (created) await provenance(tx, runId, "identity", person.identityId, companyId, person.personId, person.digest);

  const madeAccount = await inserted(
    tx,
    sql`insert into iam.account (id, identity_id, password_hash, password_scheme, credential_version, must_change_password,
          password_pending, failed_logins, locked_until, status, status_reason)
        values (${person.accountId}::uuid, ${person.identityId}::uuid, ${person.account.passwordHash}, 'scrypt-v1', 1,
          ${person.account.mustChange}, ${person.account.pending}, ${person.account.failedLogins}, ${person.account.lockedUntil}::timestamptz,
          'staged', ${`migrated from Org ${company.orgId}; awaiting an approved activation`})
        on conflict (id) do nothing returning id`,
  );
  if (madeAccount) await provenance(tx, runId, "account", person.accountId, companyId, person.personId, person.digest);
  const [account] = await rows<{ identity: string; status: string }>(
    tx,
    sql`select identity_id::text as identity, status from iam.account where id = ${person.accountId}::uuid`,
  );
  if (account?.identity !== person.identityId) throw new Error(`Account of person ${person.personId} belongs to another identity.`);

  let aliasTaken = false;
  if (person.emailAlias) {
    const made = await inserted(
      tx,
      sql`insert into iam.login_alias (id, kind, alias, account_id, verified_at, verification)
          values (${person.emailAlias.id}::uuid, 'email', ${person.emailAlias.alias}, ${person.accountId}::uuid, now(), 'legacy_backfill')
          on conflict do nothing returning id`,
    );
    if (made) await provenance(tx, runId, "login_alias", person.emailAlias.id, companyId, person.personId, person.digest);
    const [owner] = await rows<{ account: string | null }>(
      tx,
      sql`select account_id::text as account from iam.login_alias where id = ${person.emailAlias.id}::uuid`,
    );
    if (owner?.account === person.accountId)
      await tx.execute(sql`update iam.account set primary_alias_id = ${person.emailAlias.id}::uuid
                             where id = ${person.accountId}::uuid and primary_alias_id is null`);
    else aliasTaken = true;
  }

  const madeMembership = await inserted(
    tx,
    sql`insert into iam.company_membership (id, account_id, company_id, company_person_id, status, status_reason, source, started_at)
        values (${person.membershipId}::uuid, ${person.accountId}::uuid, ${companyId}, ${person.personId}, ${person.membership.status},
          ${person.membership.status === "suspended" ? "inactive in the company when migrated" : null}, 'legacy_backfill',
          ${person.membership.startedAt}::timestamptz)
        on conflict do nothing returning id`,
  );
  if (madeMembership) await provenance(tx, runId, "company_membership", person.membershipId, companyId, person.personId, person.digest);
  const [membership] = await rows<{ id: string }>(
    tx,
    sql`select id::text as id from iam.company_membership where company_id = ${companyId} and company_person_id = ${person.personId} and status <> 'ended'`,
  );
  if (membership?.id !== person.membershipId) throw new Error(`Person ${person.personId} already has another live membership.`);

  if (person.mfa) {
    const mfa = person.mfa;
    const made = await inserted(
      tx,
      sql`insert into iam.mfa (id, account_id, kind, status, secret_sealed, binding, confirmed_at, last_step, failed, locked_until)
          values (${mfa.id}::uuid, ${person.accountId}::uuid, 'totp', 'active', ${mfa.secretSealed}, ${mfa.binding},
            ${mfa.confirmedAt}::timestamptz, ${mfa.lastStep}::bigint, ${mfa.failed}, ${mfa.lockedUntil}::timestamptz)
          on conflict do nothing returning id`,
    );
    if (made) await provenance(tx, runId, "mfa", mfa.id, companyId, person.personId, person.digest);
    for (const hash of mfa.recovery) {
      const madeCode = await inserted(
        tx,
        sql`insert into iam.mfa_recovery_code (mfa_id, code_hash) values (${mfa.id}::uuid, ${hash})
            on conflict (mfa_id, code_hash) do nothing returning id`,
      );
      if (madeCode) await provenance(tx, runId, "mfa_recovery_code", sha256(`${mfa.id}:${hash}`).slice(0, 32), companyId, person.personId, null);
    }
  }
  return { created: madeAccount, aliasTaken };
}

/** Conflicts found by the plan: one row each, seen again by a later run instead of repeated. */
export async function recordConflicts(tx: Runner, runId: string, company: CompanyInfo, conflicts: PlannedConflict[]): Promise<void> {
  for (const one of conflicts)
    await tx.execute(
      sql`insert into iam.credential_migration_conflict (first_run_id, last_seen_run_id, company_id, company_person_id, kind, alias,
            other_company_id, other_company_person_id, detail)
          values (${runId}::uuid, ${runId}::uuid, ${company.id}, ${one.personId}, ${one.kind}, ${one.alias}, ${one.otherCompanyId},
            ${one.otherPersonId}, ${JSON.stringify(one.detail)}::jsonb)
          on conflict (kind, company_id, coalesce(company_person_id, 0), coalesce(alias, ''), coalesce(other_company_id, 0), coalesce(other_company_person_id, 0))
          do update set last_seen_run_id = excluded.last_seen_run_id`,
    );
}

/** People who may not be activated until a person decides. Open blocks are never doubled. */
export async function recordBlocks(tx: Runner, runId: string, company: CompanyInfo, blocks: { personId: number; reason: string; detail?: object }[]): Promise<number> {
  let made = 0;
  for (const one of blocks) {
    const done = await rows(
      tx,
      sql`insert into v2_migration.iam_activation_block (company_id, company_person_id, reason, run_id, detail)
          values (${company.id}, ${one.personId}, ${one.reason}, ${runId}::uuid, ${JSON.stringify(one.detail ?? {})}::jsonb)
          on conflict (company_id, company_person_id, reason) where cleared_at is null do nothing returning id`,
    );
    made += done.length;
  }
  return made;
}

export const blocksOf = (plan: CompanyPlan) =>
  plan.people.flatMap((person) => person.blocks.map((reason) => ({ personId: person.personId, reason })));

/** The company's own link, written after the central rows committed. */
export async function writeLinks(tx: Runner, runId: string, people: PlannedPerson[]): Promise<number> {
  let made = 0;
  for (const person of people) {
    const done = await rows(
      tx,
      sql`insert into authz.identity_link (person_id, identity_id, account_id, membership_id)
          values (${person.personId}, ${person.identityId}::uuid, ${person.accountId}::uuid, ${person.membershipId}::uuid)
          on conflict (person_id) do nothing returning person_id`,
    );
    const [link] = await rows<{ account: string; membership: string }>(
      tx,
      sql`select account_id::text as account, membership_id::text as membership from authz.identity_link where person_id = ${person.personId} and status = 'active'`,
    );
    if (link?.account !== person.accountId || link.membership !== person.membershipId)
      throw new Error(`Person ${person.personId} is linked to another account in the company database.`);
    if (done.length) {
      made += 1;
      await tx.execute(
        sql`insert into v2_migration.iam_link_provenance (run_id, person_id, membership_id, account_id, source_digest)
            values (${runId}::uuid, ${person.personId}, ${person.membershipId}::uuid, ${person.accountId}::uuid, ${person.digest})
            on conflict (run_id, person_id) do nothing`,
      );
    }
  }
  return made;
}
