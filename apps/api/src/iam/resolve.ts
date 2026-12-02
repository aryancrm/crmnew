// The central answer to "who does this login ID reach?", worked out from what the backfill wrote
// (bishnoi_control's aliases, accounts and memberships, each company's identity links) plus the company's
// own seat holders today (seat aliases sign in whoever holds the seat, resolved in the company). It is
// NOT used by the live sign-in: it exists to prove, before any cut-over, that the central data reaches
// exactly the people the legacy code reaches today (parity), for every login string in every company.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { readOnly } from "./guard";
import { digestOf } from "./ids";
import { type CompanyInfo, legacySignIn, loginStrings, type Outcome, seatHolderToday, seatIdIn, type SignIn, type Snapshot } from "./legacy";

export type CentralView = {
  email: Map<string, string>;
  seat: Set<string>;
  accounts: Map<string, { pending: boolean; status: string }>;
  memberships: Map<string, { companyId: number; personId: number; status: string }[]>;
  /** company id → company person id → account id */
  links: Map<number, Map<number, string>>;
};

export async function loadCentral(control: Database, tenants: (company: CompanyInfo) => Database, companies: CompanyInfo[]): Promise<CentralView> {
  return readOnly(control, async (tx) => {
    const email = new Map<string, string>();
    const seat = new Set<string>();
    for (const one of await rows<{ kind: string; alias: string; account: string | null; company: number | null }>(
      tx,
      sql`select kind, alias, account_id::text as account, company_id::int as company from iam.login_alias where valid_to is null`,
    )) {
      if (one.kind === "email" && one.account) email.set(one.alias, one.account);
      if (one.kind === "seat") seat.add(`${one.company}:${one.alias}`);
    }
    const accounts = new Map<string, { pending: boolean; status: string }>();
    for (const one of await rows<{ id: string; pending: boolean; status: string }>(
      tx,
      sql`select id::text as id, password_pending as pending, status from iam.account`,
    ))
      accounts.set(one.id, { pending: one.pending, status: one.status });
    const memberships = new Map<string, { companyId: number; personId: number; status: string }[]>();
    for (const one of await rows<{ account: string; company: number; person: number; status: string }>(
      tx,
      sql`select account_id::text as account, company_id::int as company, company_person_id::int as person, status
            from iam.company_membership where status <> 'ended'`,
    ))
      memberships.set(one.account, [...(memberships.get(one.account) ?? []), { companyId: one.company, personId: one.person, status: one.status }]);
    const links = new Map<number, Map<number, string>>();
    for (const company of companies) {
      const map = new Map<number, string>();
      for (const one of await readOnly(tenants(company), (t) =>
        rows<{ person: number; account: string }>(t, sql`select person_id::int as person, account_id::text as account from authz.identity_link where status = 'active'`),
      ))
        map.set(one.person, one.account);
      links.set(company.id, map);
    }
    return { email, seat, accounts, memberships, links };
  });
}

/** The central rules (docs/architecture-v2/04 §1, corrected): same precedence as legacy.ts. */
export function centralSignIn(view: CentralView, snapshots: Snapshot[], typed: string, rememberedOrg: string | null): SignIn {
  const lower = typed.trim().toLowerCase();
  const domain = lower.includes("@") ? lower.slice(lower.lastIndexOf("@") + 1) : "";
  const home = snapshots.find((one) => one.company.database === null) ?? (snapshots[0] as Snapshot);
  let routed: Snapshot | undefined;
  if (domain) {
    // An e-mail alias whose owner may work in a company sends the sign-in there (legacy: an active person).
    const account = view.email.get(lower);
    const active = account ? view.memberships.get(account)?.find((m) => m.status === "active") : undefined;
    routed = active ? snapshots.find((one) => one.company.id === active.companyId) : undefined;
    routed ??= snapshots.find((one) => one.company.loginDomain === domain);
  }
  routed ??= snapshots.find((one) => one.company.orgId === rememberedOrg) ?? home;

  const company = routed.company;
  let personId: number | null = null;
  let accountId: string | null = null;
  const seat = seatIdIn(company, typed);
  if (seat && view.seat.has(`${company.id}:${seat}`)) {
    const holder = seatHolderToday(routed, seat);
    if (holder !== null) {
      personId = holder;
      accountId = view.links.get(company.id)?.get(holder) ?? null;
    }
  }
  if (personId === null) {
    const account = view.email.get(lower);
    const member = account ? view.memberships.get(account)?.find((m) => m.companyId === company.id) : undefined;
    if (account && member) {
      personId = member.personId;
      accountId = account;
    }
  }
  const membership = accountId ? view.memberships.get(accountId)?.find((m) => m.companyId === company.id && m.personId === personId) : undefined;
  const outcome: Outcome =
    personId === null || !accountId || !membership || membership.status !== "active"
      ? "wrong_login"
      : view.accounts.get(accountId)?.pending ? "password_pending" : "password";
  return { orgId: company.orgId, personId, outcome };
}

export type ParityResult = { tested: number; same: number; differences: { string: string; remembered: string | null; legacy: SignIn; central: SignIn }[] };

/** Every login string anyone could type, with every remembered company and none: legacy vs central. */
export function parity(view: CentralView, snapshots: Snapshot[]): ParityResult {
  const remembered: (string | null)[] = [null, ...snapshots.map((one) => one.company.orgId)];
  const differences: ParityResult["differences"] = [];
  let tested = 0;
  for (const typed of loginStrings(snapshots))
    for (const org of remembered) {
      tested += 1;
      const legacy = legacySignIn(snapshots, typed, org);
      const central = centralSignIn(view, snapshots, typed, org);
      const reached = (one: SignIn) => (one.outcome === "wrong_login" ? "refused" : `${one.orgId}:${one.personId}:${one.outcome}`);
      if (reached(legacy) !== reached(central)) differences.push({ string: digestOf(typed), remembered: org, legacy, central });
    }
  return { tested, same: tested - differences.length, differences };
}
