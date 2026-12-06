// The identity backfill's plan for one company, worked out from snapshots alone (no database here), so a
// dry run and an apply see exactly the same thing and the plan has a digest that can be checked again just
// before writing (docs/architecture-v2/06 step 2; execution/05 shows the same in SQL).
//
// Rules (approved 2 Dec 2026, execution review and phase 2 revisions):
//   - one identity, one STAGED account and one membership per company person; ids from ids.ts;
//   - the password hash, must-change, password-pending, failed tries and lock-out are copied as they are;
//   - an inactive person's membership is 'suspended' (the restriction kept, reversible);
//   - nothing is merged across companies: two companies' people are two accounts, always;
//   - an e-mail alias goes to the person the legacy router reaches with it (legacy.ts legacyCompany);
//     everyone else with the same e-mail gets no alias for it, and all of them are blocked from activation;
//   - seat aliases belong to the seat (signing in whoever holds it today, resolved in the company);
//   - an e-mail that a seat of its domain's company shadows keeps coexisting (legacy precedence), and its
//     owner is blocked from activation until a person decides;
//   - a switched-on two-step factor moves only when its key opens, is this person's, and its recovery codes
//     have the stored form; setups started but never confirmed are reported, not moved.

import { checkLegacyFactor, legacyBinding } from "./mfa";
import { ids, sha256 } from "./ids";
import { legacyCompany, type PersonRow, seatHolderToday, type Snapshot, type TwoStepRow } from "./legacy";

/** Kinds the central schema (execution/03) knows. */
export type ConflictKind =
  | "alias_email_seat_shadow"
  | "alias_email_duplicate"
  | "email_in_several_companies"
  | "email_not_normalised"
  | "no_email"
  | "password_pending"
  | "mfa_unreadable"
  | "person_inactive_with_sessions"
  | "seat_multiple_holders";

/** What keeps an account from ever being activated until a person clears it (execution/10). */
export type BlockReason =
  | "alias_email_seat_shadow"
  | "email_in_several_companies"
  | "email_not_normalised"
  | "mfa_unreadable"
  | "seat_multiple_holders"
  | "source_changed"
  | "alias_taken";

export const BLOCKING: Readonly<Record<ConflictKind, BlockReason | null>> = {
  alias_email_seat_shadow: "alias_email_seat_shadow",
  alias_email_duplicate: "alias_taken",
  email_in_several_companies: "email_in_several_companies",
  email_not_normalised: "email_not_normalised",
  mfa_unreadable: "mfa_unreadable",
  seat_multiple_holders: "seat_multiple_holders",
  no_email: null,
  password_pending: null,
  person_inactive_with_sessions: null,
};

export type PlannedConflict = {
  kind: ConflictKind;
  personId: number | null;
  /** Never an e-mail: a seat login, or null. */
  alias: string | null;
  otherCompanyId: number | null;
  otherPersonId: number | null;
  detail: Record<string, string | number | boolean | null>;
};

export type PlannedPerson = {
  personId: number;
  /** One-way digest of everything about this person the plan depends on (compared again before writing). */
  digest: string;
  identityId: string;
  accountId: string;
  membershipId: string;
  displayName: string;
  account: {
    passwordHash: string;
    mustChange: boolean;
    pending: boolean;
    failedLogins: number;
    lockedUntil: string | null;
  };
  membership: { status: "active" | "suspended"; startedAt: string };
  emailAlias: { id: string; alias: string } | null;
  mfa: { id: string; secretSealed: string; binding: string; confirmedAt: string; lastStep: number | null; failed: number; lockedUntil: string | null; recovery: string[] } | null;
  blocks: BlockReason[];
};

export type PlannedSeatAlias = { id: string; seatId: number; alias: string };

export type CompanyPlan = {
  orgId: string;
  companyId: number;
  database: string | null;
  digest: string;
  people: PlannedPerson[];
  seatAliases: PlannedSeatAlias[];
  conflicts: PlannedConflict[];
  pendingTwoStepSetups: number[];
  skippedSeatLogins: number[];
};

const ALIAS_EMAIL = /^[^@\s]+@[^@\s]+$/;
const ALIAS_SHORT = /^[^@\s]+$/;

/** The person's own e-mail as an alias, or why not. Legacy compares lower(email) with the trimmed, lower-cased
 *  typed string (app.ts:486, router.ts:143): capitals don't matter, but an e-mail stored with spaces around it
 *  is reached by nobody, and one with spaces or two "@" inside can't be held as an alias. */
function emailOf(person: PersonRow): { alias: string } | { problem: "none" | "not_normalised" } {
  if (person.email === null) return { problem: "none" };
  const alias = person.email.toLowerCase();
  if (person.email !== person.email.trim() || !ALIAS_EMAIL.test(alias)) return { problem: "not_normalised" };
  return { alias };
}

function personDigest(snapshot: Snapshot, person: PersonRow, twoStep: TwoStepRow | undefined): string {
  const seats = snapshot.holders.filter((one) => one.personId === person.id).map((one) => `${one.seatId}:${one.login}`);
  return sha256(
    JSON.stringify([
      person.id, person.role, person.active, sha256(person.passwordHash), person.email, person.mustChange, person.pending,
      person.failedLogins, person.lockedUntil, person.name,
      twoStep ? [twoStep.onAt, twoStep.pending !== null, twoStep.secret ? sha256(twoStep.secret) : null, [...twoStep.recovery].sort(), twoStep.lastStep, twoStep.failed, twoStep.lockedUntil] : null,
      seats.sort(),
    ]),
  );
}

export function planCompany(snapshots: Snapshot[], orgId: string): CompanyPlan {
  const snapshot = snapshots.find((one) => one.company.orgId === orgId);
  if (!snapshot) throw new Error(`No company with Org ID ${orgId} on the list.`);
  const { company } = snapshot;
  const conflicts: PlannedConflict[] = [];
  const blocks = new Map<number, Set<BlockReason>>();
  const block = (personId: number, reason: BlockReason) => {
    const set = blocks.get(personId) ?? new Set<BlockReason>();
    set.add(reason);
    blocks.set(personId, set);
  };
  const conflict = (one: PlannedConflict) => {
    conflicts.push(one);
    const reason = BLOCKING[one.kind];
    if (reason && one.personId !== null) block(one.personId, reason);
  };

  // Seat aliases: active seats with a login ID that legacy can reach (no "@", no spaces, as typed).
  const seatAliases: PlannedSeatAlias[] = [];
  const skippedSeatLogins: number[] = [];
  for (const seat of snapshot.seats) {
    if (!seat.active || seat.login === null) continue;
    const alias = seat.login.toLowerCase();
    if (!ALIAS_SHORT.test(alias) || alias !== alias.trim()) {
      skippedSeatLogins.push(seat.id);
      continue;
    }
    seatAliases.push({ id: ids.seatAlias(orgId, seat.id, alias), seatId: seat.id, alias });
  }
  // A seat with more than one holder in force today: legacy signs in the earliest; HR must fix it.
  const holdersBySeat = new Map<number, number[]>();
  for (const one of snapshot.holders) holdersBySeat.set(one.seatId, [...(holdersBySeat.get(one.seatId) ?? []), one.personId]);
  for (const [seatId, holders] of holdersBySeat)
    if (holders.length > 1)
      for (const personId of holders)
        conflict({ kind: "seat_multiple_holders", personId, alias: snapshot.holders.find((h) => h.seatId === seatId)?.login ?? null, otherCompanyId: null, otherPersonId: null, detail: { seatId, holders: holders.length } });

  const people: PlannedPerson[] = [];
  const pendingTwoStepSetups: number[] = [];
  for (const person of snapshot.people) {
    const twoStep = snapshot.twoStep.find((one) => one.personId === person.id);
    let emailAlias: PlannedPerson["emailAlias"] = null;
    const email = emailOf(person);
    if ("problem" in email) {
      if (email.problem === "none") conflict({ kind: "no_email", personId: person.id, alias: null, otherCompanyId: null, otherPersonId: null, detail: {} });
      else conflict({ kind: "email_not_normalised", personId: person.id, alias: null, otherCompanyId: null, otherPersonId: null, detail: {} });
    } else {
      // Everyone, in every company, holding this e-mail as it would be typed.
      const holders = snapshots.flatMap((one) =>
        one.people.filter((p) => p.email !== null && p.email.trim().toLowerCase() === email.alias).map((p) => ({ snapshot: one, person: p })),
      );
      const routed = legacyCompany(snapshots, email.alias, null);
      const owner = routed.people.find((p) => p.email !== null && p.email.toLowerCase() === email.alias);
      const ownsIt = routed.company.orgId === orgId && owner?.id === person.id;
      if (holders.length > 1) {
        for (const other of holders.filter((h) => !(h.snapshot.company.orgId === orgId && h.person.id === person.id)))
          conflict({
            kind: other.snapshot.company.orgId === orgId ? "alias_email_duplicate" : "email_in_several_companies",
            personId: person.id, alias: null, otherCompanyId: other.snapshot.company.id, otherPersonId: other.person.id,
            detail: { ownsAlias: ownsIt },
          });
      }
      // The router reaches a company only by an active person's e-mail, or by the domain: a lone inactive owner
      // in another domain's company keeps the alias too (nobody else can take it; legacy refuses them anyway).
      if (ownsIt || holders.length === 1) emailAlias = { id: ids.emailAlias(orgId, person.id, email.alias), alias: email.alias };
      // A seat of the e-mail domain's company with the same login ID takes precedence in that company.
      const domainCompany = snapshots.find((one) => one.company.loginDomain === email.alias.slice(email.alias.lastIndexOf("@") + 1));
      const local = email.alias.slice(0, email.alias.lastIndexOf("@"));
      // Not when that seat is the person's own (6 Dec: Gilbert's hr2 seat and hr2@getmeds.ph reach the same person).
      const ownSeat = domainCompany?.company.orgId === orgId && seatHolderToday(domainCompany, local) === person.id;
      if (!ownSeat && domainCompany?.seats.some((s) => s.active && s.login !== null && s.login.toLowerCase() === local))
        conflict({
          kind: "alias_email_seat_shadow", personId: person.id, alias: local,
          otherCompanyId: domainCompany.company.id, otherPersonId: seatHolderToday(domainCompany, local),
          detail: { seatSignsInToday: seatHolderToday(domainCompany, local) !== null },
        });
    }

    if (person.pending) conflict({ kind: "password_pending", personId: person.id, alias: null, otherCompanyId: null, otherPersonId: null, detail: {} });
    if (!person.active && person.liveSessions > 0)
      conflict({ kind: "person_inactive_with_sessions", personId: person.id, alias: null, otherCompanyId: null, otherPersonId: null, detail: { sessions: person.liveSessions } });

    let mfa: PlannedPerson["mfa"] = null;
    if (twoStep?.onAt) {
      const check = checkLegacyFactor(orgId, twoStep);
      if (check.ok && twoStep.secret)
        mfa = {
          id: ids.mfa(orgId, person.id), secretSealed: twoStep.secret, binding: legacyBinding(orgId, person.id),
          confirmedAt: twoStep.onAt, lastStep: twoStep.lastStep, failed: twoStep.failed, lockedUntil: twoStep.lockedUntil,
          recovery: [...twoStep.recovery].sort(),
        };
      else conflict({ kind: "mfa_unreadable", personId: person.id, alias: null, otherCompanyId: null, otherPersonId: null, detail: { reason: check.ok ? "no_secret" : check.reason } });
    } else if (twoStep?.pending) pendingTwoStepSetups.push(person.id);

    people.push({
      personId: person.id,
      digest: personDigest(snapshot, person, twoStep),
      identityId: ids.identity(orgId, person.id),
      accountId: ids.account(orgId, person.id),
      membershipId: ids.membership(orgId, person.id),
      displayName: person.name.trim().slice(0, 120) || `Person ${person.id}`,
      account: {
        passwordHash: person.passwordHash, mustChange: person.mustChange, pending: person.pending,
        failedLogins: person.failedLogins, lockedUntil: person.lockedUntil,
      },
      membership: { status: person.active ? "active" : "suspended", startedAt: person.createdAt },
      emailAlias,
      mfa,
      blocks: [],
    });
  }
  for (const one of people) one.blocks = [...(blocks.get(one.personId) ?? [])].sort();

  const digest = sha256(
    JSON.stringify({
      orgId,
      people: people.map((p) => [p.personId, p.digest, p.emailAlias?.id ?? null, p.mfa?.id ?? null, p.blocks]),
      seats: seatAliases.map((s) => [s.id, s.seatId]),
      conflicts: conflicts.map((c) => [c.kind, c.personId, c.alias, c.otherCompanyId, c.otherPersonId]).sort(),
    }),
  );
  return {
    orgId, companyId: company.id, database: company.database, digest, people, seatAliases, conflicts,
    pendingTwoStepSetups, skippedSeatLogins,
  };
}

export const personDigestOf = personDigest;
