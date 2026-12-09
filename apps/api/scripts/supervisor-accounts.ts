// Supervisors in both companies (9 Dec 2026, the developer): every team lead and manager keeps their
// account in their own company and gets a second one in the other company, so they supervise both.
// "Follow the proper": an account's email is its company's domain. So, for each supervisor:
//   1. Their own account's email becomes their own company's domain (2MG @2mginc.com, GPI
//      @getmeds.ph): javed@getmeds.ph in 2MG becomes javed@2mginc.com.
//   2. A second account in the other company, with the other company's domain (javed@getmeds.ph in
//      GPI: the address they used before now opens GPI). Same name, same job title and seat kind, in
//      the team of the same name there if there is one, else at the top of the company tree, not as
//      its lead; HR then places it in the org chart. No Employee ID on it (the ID stays on their own
//      company's record, so the company split never moves it). The Admin gives its first password
//      (HR → the person → Login, or the Org chart's "Give a new password"); none is printed here.
// The CEO and the Admin keep theirs as they are (their accounts are the Admin's to start).
//
// Check first (the default): it reads and says what it would do; nothing is written. --apply writes.
//   On this computer's live copy:  DATABASE_URL=<localhost…> npx tsx scripts/supervisor-accounts.ts --copy [--apply]
//   In Coolify's API terminal:     node --import tsx scripts/supervisor-accounts.ts --live [--apply]

import { sql } from "drizzle-orm";
import { openCompanies, postgresPlaces, type Running } from "../src/companies/registry";
import { rows } from "../src/db/index";
import { migrate } from "../src/db/migrate";
import { setLogin } from "../src/hr/people";
import { asCompany } from "../src/companies/context";
import { addPerson, asHr, projectOrg } from "../src/org/service";
import type { Me } from "../src/types";

const apply = process.argv.includes("--apply");
const copy = process.argv.includes("--copy");
const live = process.argv.includes("--live") || copy;
if (!live) throw new Error("Say where: --copy (this computer's live copy) or --live (in Coolify).");
if (!process.env.DATABASE_URL) throw new Error("Needs DATABASE_URL.");
if (copy && !/^postgres(ql)?:\/\/[^@]*@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL))
  throw new Error("--copy is for the live copy on this computer: DATABASE_URL must be on localhost.");
process.env.COMPANIES = "on";
process.env.CHANNEL_JOBS = "off";

const SUPERVISOR_SEATS = ["team_lead", "manager"];

const places = postgresPlaces(process.env.DATABASE_URL);
const list = await openCompanies({
  control: await places.control(),
  places,
  home: {
    name: process.env.HOME_COMPANY_NAME ?? "2MG Inc.",
    code: process.env.HOME_COMPANY_CODE ?? "2MG",
    loginDomain: process.env.LOGIN_DOMAIN ?? "2mginc.com",
    loginId: process.env.HOME_COMPANY_LOGIN || undefined,
  },
  ready: async (db) => {
    await migrate(db);
    return { fetch: () => new Response("supervisor-accounts", { status: 503 }) };
  },
});
const companies = list.all();
const twoMg = companies.find((one) => one.ref.code === "2MG");
const gpi = companies.find((one) => one.ref.code === "GPI");
if (!twoMg || !gpi) throw new Error("Needs both companies, 2MG and GPI, on the server.");
const other = (one: Running) => (one === twoMg ? gpi : twoMg);
console.log(`${copy ? "LIVE COPY (this computer)" : "LIVE"} · ${apply ? "APPLYING" : "checking only (nothing is written)"}`);
for (const one of companies) console.log(`  ${one.ref.code}: ${one.ref.name}, @${one.ref.loginDomain}`);

type Supervisor = { personId: number; name: string; email: string; title: string; module: string; unit: string };
const supervisorsOf = (one: Running) =>
  rows<Supervisor>(
    one.db,
    sql`select distinct on (p.id) p.id::int as "personId", p.name, lower(p.email) as email, s.title, s.module, u.name as unit
      from seat_holder h join person p on p.id = h.person_id join seat s on s.id = h.seat_id join org_unit u on u.id = s.unit_id
      where p.active and p.role not in ('ceo', 'admin') and h.kind = 'holder' and s.active
        and h.starts_on <= current_date and (h.ends_on is null or h.ends_on >= current_date)
        and s.module in (${sql.join(SUPERVISOR_SEATS.map((one) => sql`${one}`), sql`, `)})
      order by p.id, case s.module when 'manager' then 0 else 1 end, s.id`,
  );
const emailIn = async (one: Running, email: string) =>
  (await rows<{ id: number; name: string }>(one.db, sql`select id::int as id, name from person where active and lower(email) = ${email}`))[0];
const adminOf = async (one: Running): Promise<Me> => {
  const [admin] = await rows<{ id: number; name: string }>(one.db, sql`select id::int as id, name from person where role = 'admin' and active order by id limit 1`);
  if (!admin) throw new Error(`${one.ref.name} has no System admin working.`);
  // HR's work done with the Admin's name (docs/PLAN.md 34), as scripts/align-companies.ts does.
  return asHr({ id: admin.id, name: admin.name, role: "admin", roleLabel: "Admin", email: null, title: null, mustChangePassword: false, channel: null, area: null, reportsTo: null } as Me);
};

let changed = 0;
let made = 0;
const problems: string[] = [];
for (const own of companies.filter((one) => one === twoMg || one === gpi)) {
  const there = other(own);
  const people = await supervisorsOf(own);
  console.log(`\n[${own.ref.code}] ${people.length} supervisors (team leads and managers):`);
  const ownMe = await adminOf(own);
  const thereMe = await adminOf(there);
  for (const person of people) {
    if (!person.email?.includes("@")) {
      problems.push(`${person.name} (${own.ref.code}): no email on the account; skipped.`);
      continue;
    }
    const local = person.email.slice(0, person.email.lastIndexOf("@"));
    const mine = `${local}@${own.ref.loginDomain}`;
    const second = `${local}@${there.ref.loginDomain}`;
    console.log(`  ${person.name} · ${person.title} (${person.unit})`);

    // 1. Their own account on their own company's domain.
    if (person.email !== mine) {
      const taken = (await emailIn(own, mine)) ?? (await emailIn(there, mine));
      if (taken) {
        problems.push(`${person.name}: ${mine} is already ${taken.name}'s; their own email is left as ${person.email}, and no second account is made.`);
        continue;
      }
      console.log(`      own account: ${person.email} → ${mine}`);
      if (apply) await asCompany(own.ref, () => setLogin(own.db, ownMe, person.personId, { email: mine }));
      changed++;
    } else console.log(`      own account: ${mine} (already its company's)`);

    // 2. The second account in the other company.
    const already = await emailIn(there, second);
    if (already) {
      console.log(`      ${there.ref.code} account: ${second} is there already (${already.name}); left as it is`);
      continue;
    }
    const [unit] = await rows<{ id: number }>(
      there.db,
      sql`select id::int as id from org_unit where active and lower(name) = lower(${person.unit}) order by id limit 1`,
    );
    const [top] = await rows<{ id: number }>(there.db, sql`select id::int as id from org_unit where kind = 'company' order by id limit 1`);
    const place = unit ? person.unit : "the top of the company tree (HR places it)";
    console.log(`      ${there.ref.code} account: ${second}, ${person.title} (${person.module === "manager" ? "manager" : "team lead"}) in ${place}`);
    if (apply)
      await asCompany(there.ref, () =>
        addPerson(there.db, thereMe, {
          name: person.name,
          email: second,
          unitId: unit?.id ?? top?.id,
          title: person.title,
          module: person.module as never,
          lead: false,
        }),
      );
    made++;
  }
}
if (apply) for (const one of companies) await asCompany(one.ref, () => projectOrg(one.db));

console.log(`\n${apply ? "Done" : "Would do"}: ${changed} own accounts moved to their company's email, ${made} second accounts made.`);
if (made) console.log("Next: the Admin gives each new account its first password; HR places each in the org chart.");
if (problems.length) {
  console.log("\nTo look at:");
  for (const line of problems) console.log(`  - ${line}`);
}
process.exit(0);
