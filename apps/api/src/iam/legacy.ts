// What a company's database says about signing in today, read once (a "snapshot"), and the legacy rules
// that decide who a typed login ID reaches. The identity backfill plans from the snapshot; the parity
// checks compare these legacy answers with the central ones (resolve.ts).
//
// The rules are the live code's, not a copy of it where that can be avoided:
//   - which company:   companies/router.ts:135-183 and registry.ts byLoginEmail (291-299): an e-mail goes
//                      to the company with an ACTIVE person having it, the e-mail domain's own company
//                      asked first and then the list in its order (company id); else the domain's
//                      company; else the remembered company (org cookie); else the home company.
//   - which person:    app.ts:481-490: the seat's holder today (org/service.ts personOfSeatLogin, using
//                      seatLoginOf and inForce from there), else the person with that e-mail;
//   - the outcome:     app.ts:491-501: nobody or an inactive person = "wrong login"; password_pending is
//                      said before any password is checked.

import { sql } from "drizzle-orm";
import { asCompany, type CompanyRef } from "../companies/context";
import { type Database, rows } from "../db/index";

/** Anything that runs SQL: a database or a transaction. */
export type Runner = Pick<Database, "execute">;
import { todayManila } from "../inventory/rules";
import { inForce, seatLoginOf } from "../org/service";

export type CompanyInfo = {
  id: number;
  orgId: string;
  name: string;
  code: string;
  loginDomain: string;
  /** Null: the server's own database (the home company). */
  database: string | null;
};

export type PersonRow = {
  id: number;
  name: string;
  role: string;
  active: boolean;
  email: string | null;
  passwordHash: string;
  mustChange: boolean;
  pending: boolean;
  failedLogins: number;
  lockedUntil: string | null;
  createdAt: string;
  liveSessions: number;
};

export type TwoStepRow = {
  personId: number;
  secret: string | null;
  pending: string | null;
  onAt: string | null;
  recovery: string[];
  lastStep: number | null;
  failed: number;
  lockedUntil: string | null;
};

export type SeatRow = { id: number; login: string | null; active: boolean };

/** Holders in force today of active seats that have a login ID, in the legacy order. */
export type HolderRow = { seatId: number; login: string; personId: number; personActive: boolean };

export type Snapshot = {
  company: CompanyInfo;
  today: string;
  people: PersonRow[];
  twoStep: TwoStepRow[];
  seats: SeatRow[];
  holders: HolderRow[];
};

export const refOf = (company: CompanyInfo): CompanyRef => ({
  orgId: company.orgId,
  name: company.name,
  code: company.code,
  loginDomain: company.loginDomain,
  home: company.database === null,
});

/** The companies on the list, in its own order (registry.ts companyRows: by id). */
export async function companiesOf(control: Runner): Promise<CompanyInfo[]> {
  return rows<CompanyInfo>(
    control,
    sql`select id::int as id, org_id as "orgId", name, code, lower(login_domain) as "loginDomain", database
          from company order by id`,
  );
}

/** Everything the backfill needs from one company's database. Run inside a read-only transaction. */
export async function readSnapshot(db: Runner, company: CompanyInfo, today = todayManila()): Promise<Snapshot> {
  const people = await rows<PersonRow>(
    db,
    sql`select p.id::int as id, p.name, p.role, p.active, p.email, p.password_hash as "passwordHash",
          p.must_change_password as "mustChange", p.password_pending as pending, p.failed_logins as "failedLogins",
          p.locked_until::text as "lockedUntil", p.created_at::text as "createdAt",
          (select count(*)::int from session s where s.person_id = p.id and s.expires_at > now()) as "liveSessions"
        from person p order by p.id`,
  );
  const twoStep = await rows<TwoStepRow>(
    db,
    sql`select person_id::int as "personId", secret, pending, on_at::text as "onAt", recovery, last_step::float8 as "lastStep",
          failed, locked_until::text as "lockedUntil"
        from person_two_step order by person_id`,
  );
  const seats = await rows<SeatRow>(db, sql`select id::int as id, login, active from seat order by id`);
  const holders = await rows<HolderRow>(
    db,
    sql`select s.id::int as "seatId", lower(s.login) as login, h.person_id::int as "personId", p.active as "personActive"
          from seat s join seat_holder h on h.seat_id = s.id and h.kind = 'holder' and ${inForce("h", today)}
          join person p on p.id = h.person_id
         where s.active and s.login is not null
         order by lower(s.login), h.starts_on, h.id`,
  );
  return { company, today, people, twoStep, seats, holders };
}

/** personOfSeatLogin's answer, from the snapshot: the earliest holder today who is active. */
export function seatHolderToday(snapshot: Snapshot, seatLogin: string): number | null {
  return snapshot.holders.find((one) => one.login === seatLogin && one.personActive)?.personId ?? null;
}

/** The seat ID a typed login ID stands for in this company (the live seatLoginOf, in its context). */
export const seatIdIn = (company: CompanyInfo, typed: string): string | null =>
  asCompany(refOf(company), () => seatLoginOf(typed));

export type Outcome = "password" | "password_pending" | "wrong_login";
export type SignIn = { orgId: string; personId: number | null; outcome: Outcome };

/** The router's choice of company (see the top of this file). */
export function legacyCompany(snapshots: Snapshot[], typed: string, rememberedOrg: string | null): Snapshot {
  const lower = typed.trim().toLowerCase();
  const domain = lower.includes("@") ? lower.slice(lower.lastIndexOf("@") + 1) : "";
  const home = snapshots.find((one) => one.company.database === null) ?? (snapshots[0] as Snapshot);
  if (domain) {
    const order = [...snapshots].sort(
      (a, b) => Number(b.company.loginDomain === domain) - Number(a.company.loginDomain === domain),
    );
    const byEmail = order.find((one) => one.people.some((p) => p.active && p.email !== null && p.email.toLowerCase() === lower));
    const chosen = byEmail ?? snapshots.find((one) => one.company.loginDomain === domain);
    if (chosen) return chosen;
  }
  return snapshots.find((one) => one.company.orgId === rememberedOrg) ?? home;
}

/** Who a typed login ID reaches today, and what the sign-in says before the password is checked. */
export function legacySignIn(snapshots: Snapshot[], typed: string, rememberedOrg: string | null): SignIn {
  const snapshot = legacyCompany(snapshots, typed, rememberedOrg);
  const seat = seatIdIn(snapshot.company, typed);
  const holder = seat ? seatHolderToday(snapshot, seat) : null;
  const lower = typed.trim().toLowerCase();
  const found = holder !== null
    ? snapshot.people.find((p) => p.id === holder)
    : snapshot.people.find((p) => p.email !== null && p.email.toLowerCase() === lower);
  const outcome: Outcome = !found?.active ? "wrong_login" : found.pending ? "password_pending" : "password";
  return { orgId: snapshot.company.orgId, personId: found?.id ?? null, outcome };
}

/** Every login string anyone could type today in any of these companies, with variants of case and space. */
export function loginStrings(snapshots: Snapshot[]): string[] {
  const out = new Set<string>();
  for (const one of snapshots) {
    for (const seat of one.seats)
      if (seat.login) {
        out.add(seat.login);
        out.add(`${seat.login}@${one.company.loginDomain}`);
        out.add(`  ${seat.login.toUpperCase()}@${one.company.loginDomain.toUpperCase()} `);
        for (const other of snapshots) out.add(`${seat.login}@${other.company.loginDomain}`);
      }
    for (const person of one.people)
      if (person.email) {
        out.add(person.email);
        out.add(` ${person.email.toUpperCase()} `);
        out.add(person.email.slice(0, person.email.indexOf("@")));
      }
    out.add(`nobody-at-all@${one.company.loginDomain}`);
  }
  out.add("nobody-at-all@example.com");
  return [...out].filter((one) => one.trim() !== "").sort();
}
