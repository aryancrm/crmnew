// Phase E (5 Dec 2026, docs/architecture-v2/16 §2.2–2.3, §4.4): the central sign-in, for a company
// whose source is `central`. Same rules as the legacy sign-in: a seat login ID signs in whoever holds
// the seat today; otherwise the email alias's account, through its membership in this company.
//
// It decides only when it is sure. Anything else is answered by the unchanged legacy code for that
// request (the per-account bridge): no central account or alias, an account or membership not
// active (staged, blocked), two-step sign-in on (legacy's own step handles it), a password not set,
// a copy that differs from the company's record (drift), any error, or no answer in 2 seconds.
// The person's record stays the one writer of their password (sync.ts copies it); so a central
// answer can never use an old password.
//
// A central sign-in opens the same company session as today (letIn), linked to an iam.session in
// authz.session_link; every request then also checks the central session (revoked, ended, a newer
// credential, the account or membership no longer active), kept 30 s.

import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { passwordMatches } from "../auth/password";
import { twoStepOn } from "../auth/two-step";
import { type Database, rows } from "../db/index";
import { personOfSeatLogin, seatLoginOf } from "../org/service";
import { controlDb } from "./auth-source";
import { sha256 } from "./ids";

export type CentralAnswer =
  | { kind: "ok"; personId: number; accountId: string; membershipId: string; credentialVersion: number }
  | { kind: "wrong"; accountId: string }
  | { kind: "locked" }
  | { kind: "bridge"; reason: string; accountId?: string };

const TRIES = 5;
const LOCK_MINUTES = 15;
const WAIT_MS = 2_000;
const SESSION_DAYS = 30;

type Account = { id: string; status: string; hash: string | null; version: number; mustChange: boolean; pending: boolean; locked: boolean };

/** Who the typed login ID reaches in this company, centrally: their account and membership. */
type Reached = { personId: number; accountId: string } | { reason: string };

export async function reach(control: Database, db: Database, companyId: number, typed: string): Promise<Reached> {
  const lower = typed.trim().toLowerCase();
  // A seat login ID: whoever holds the seat today, if the seat has its central alias.
  const holder = await personOfSeatLogin(db, typed);
  if (holder) {
    const seat = seatLoginOf(typed);
    const [alias] = await rows(control, sql`select 1 from iam.login_alias where kind = 'seat' and company_id = ${companyId} and alias = ${seat} and valid_to is null`);
    if (!alias) return { reason: "no_seat_alias" };
    const [link] = await rows<{ account: string }>(db, sql`select account_id::text as account from authz.identity_link where person_id = ${holder} and status = 'active'`);
    if (!link) return { reason: "no_link" };
    return { personId: holder, accountId: link.account };
  }
  const [alias] = await rows<{ account: string }>(
    control,
    sql`select account_id::text as account from iam.login_alias where kind = 'email' and alias = ${lower} and valid_to is null`,
  );
  if (!alias) return { reason: "no_alias" };
  const [member] = await rows<{ person: number }>(
    control,
    sql`select company_person_id::int as person from iam.company_membership where account_id = ${alias.account}::uuid and company_id = ${companyId} and status <> 'ended'`,
  );
  if (!member) return { reason: "no_membership" };
  return { personId: member.person, accountId: alias.account };
}

async function decide(db: Database, companyId: number, typed: string, password: string): Promise<CentralAnswer> {
  const control = controlDb();
  if (!control) return { kind: "bridge", reason: "no_control" };
  const reached = await reach(control, db, companyId, typed);
  if ("reason" in reached) return { kind: "bridge", reason: reached.reason };
  const { personId, accountId } = reached;
  const [account] = await rows<Account>(
    control,
    sql`select id::text as id, status, password_hash as hash, credential_version as version, must_change_password as "mustChange",
        password_pending as pending, (locked_until is not null and locked_until > now()) as locked from iam.account where id = ${accountId}::uuid`,
  );
  const [membership] = await rows<{ id: string; status: string }>(
    control,
    sql`select id::text as id, status from iam.company_membership where account_id = ${accountId}::uuid and company_id = ${companyId}
      and company_person_id = ${personId} and status <> 'ended'`,
  );
  if (!account || account.status !== "active" || membership?.status !== "active") return { kind: "bridge", reason: "not_active", accountId };
  const [person] = await rows<{ active: boolean; hash: string | null; mustChange: boolean; pending: boolean }>(
    db,
    sql`select p.active, p.password_hash as hash, p.must_change_password as "mustChange", p.password_pending as pending
      from person p where p.id = ${personId}`,
  );
  if (!person?.active) return { kind: "bridge", reason: "person_inactive", accountId };
  if (await twoStepOn(db, personId)) return { kind: "bridge", reason: "two_step", accountId };
  if (person.pending || account.pending || !account.hash) return { kind: "bridge", reason: "no_password", accountId };
  if (account.hash !== person.hash || account.mustChange !== person.mustChange) return { kind: "bridge", reason: "drift", accountId };
  if (account.locked) return { kind: "locked" };
  if (!(await passwordMatches(password, account.hash))) {
    await control.execute(
      sql`update iam.account set failed_logins = failed_logins + 1,
          locked_until = case when failed_logins + 1 >= ${TRIES} then now() + make_interval(mins => ${LOCK_MINUTES}) else locked_until end
        where id = ${accountId}::uuid`,
    );
    return { kind: "wrong", accountId };
  }
  await control.execute(sql`update iam.account set failed_logins = 0, locked_until = null, last_sign_in_at = now() where id = ${accountId}::uuid`);
  return { kind: "ok", personId, accountId, membershipId: membership.id, credentialVersion: account.version };
}

/** The central answer, or the bridge on any error or after 2 s. */
export async function centralCheck(db: Database, companyId: number, typed: string, password: string): Promise<CentralAnswer> {
  try {
    return await Promise.race([
      decide(db, companyId, typed, password),
      new Promise<CentralAnswer>((done) => setTimeout(() => done({ kind: "bridge", reason: "timeout" }), WAIT_MS)),
    ]);
  } catch {
    return { kind: "bridge", reason: "error" };
  }
}

/** One line in iam.account_event (ids only, never a typed string or a secret). */
export async function centralEvent(companyId: number, kind: string, accountId: string | null, detail: object = {}, sessionId: string | null = null) {
  const control = controlDb();
  if (!control) return;
  try {
    await control.execute(
      sql`insert into iam.account_event (account_id, company_id, session_id, kind, detail)
        values (${accountId}::uuid, ${companyId}, ${sessionId}::uuid, ${kind}, ${JSON.stringify(detail)}::jsonb)`,
    );
  } catch {
    // The record is a help, never a reason to refuse a sign-in.
  }
}

/** The central session beside the company one, and their link. */
export async function linkCentralSession(db: Database, companyId: number, answer: Extract<CentralAnswer, { kind: "ok" }>, companySessionId: number) {
  const control = controlDb();
  if (!control) return;
  const [made] = await rows<{ id: string }>(
    control,
    sql`insert into iam.session (token_hash, account_id, credential_version, auth_method, active_company_id, active_membership_id, expires_at, absolute_expires_at)
      values (${sha256(randomBytes(32).toString("hex"))}, ${answer.accountId}::uuid, ${answer.credentialVersion}, 'password', ${companyId},
        ${answer.membershipId}::uuid, now() + make_interval(days => ${SESSION_DAYS}), now() + make_interval(days => ${SESSION_DAYS}))
      returning id::text as id`,
  );
  if (!made) return;
  await db.execute(sql`insert into authz.session_link (session_id, central_session_id) values (${companySessionId}, ${made.id}::uuid) on conflict do nothing`);
  await centralEvent(companyId, "sign_in.ok", answer.accountId, {}, made.id);
}

const ALIVE = new Map<number, { alive: boolean; at: number }>();
const ALIVE_MS = 30_000;
export const forgetCentralSessions = () => ALIVE.clear();

/** A company session made by a central sign-in is alive while its central session is (kept 30 s).
 *  An unlinked session, or no answer from the control database, keeps the legacy rules. */
export async function centralSessionAlive(db: Database, companySessionId: number | undefined): Promise<boolean> {
  if (!companySessionId) return true;
  const kept = ALIVE.get(companySessionId);
  if (kept && Date.now() - kept.at < ALIVE_MS) return kept.alive;
  let alive = true;
  try {
    const [link] = await rows<{ central: string }>(db, sql`select central_session_id::text as central from authz.session_link where session_id = ${companySessionId}`);
    const control = controlDb();
    if (link && control) {
      const [state] = await rows<{ ok: boolean }>(
        control,
        sql`select (s.revoked_at is null and s.absolute_expires_at > now() and s.credential_version = a.credential_version
            and a.status = 'active' and m.status = 'active') as ok
          from iam.session s join iam.account a on a.id = s.account_id join iam.company_membership m on m.id = s.active_membership_id
          where s.id = ${link.central}::uuid`,
      );
      alive = state?.ok ?? false;
    }
  } catch {
    alive = true;
  }
  ALIVE.set(companySessionId, { alive, at: Date.now() });
  return alive;
}

/** Sign-out ends the linked central session too. */
export async function revokeCentralSession(db: Database, companySessionId: number | undefined, reason: "sign_out" | "security" = "sign_out") {
  const control = controlDb();
  if (!control || !companySessionId) return;
  try {
    const [link] = await rows<{ central: string }>(db, sql`select central_session_id::text as central from authz.session_link where session_id = ${companySessionId}`);
    if (link) await control.execute(sql`update iam.session set revoked_at = now(), revoked_reason = ${reason} where id = ${link.central}::uuid and revoked_at is null`);
    ALIVE.delete(companySessionId);
  } catch {
    // The company session ends anyway.
  }
}
