// A practice company beside the first one (5 Dec 2026: GPI moved to its own database to try the
// multi-company setup before the live one). It adds the company the way the control panel does
// (its own database, migrated, its first System admin, its company box), fills it with the demo
// company (people, stock, customers, orders, money, deliveries, attendance) and gives its people
// their own names and emails on the company's domain, so nobody shares a login with another company.
//
// Practice only: it refuses a database that isn't on this computer. The demo people's password is
// SEED_PASSWORD; the first System admin gets it too, to change on first sign-in.
//
//   pnpm --filter @2mg/api exec tsx --env-file=.env scripts/simulate-company.ts "Getmeds Philippines Inc." GPI gpi.test

import { sql } from "drizzle-orm";
import { hashPassword } from "../src/auth/password";
import { asCompany } from "../src/companies/context";
import { openCompanies, postgresPlaces } from "../src/companies/registry";
import { seedDemoCompany } from "../src/companies/start";
import { rows } from "../src/db/index";

const [name, code, domain] = process.argv.slice(2);
if (!name || !code || !domain) throw new Error('Give the name, code and domain: "Getmeds Philippines Inc." GPI gpi.test');
const url = process.env.DATABASE_URL;
if (!url || !["localhost", "127.0.0.1"].includes(new URL(url).hostname))
  throw new Error("Practice only: DATABASE_URL must be a database on this computer.");
const password = process.env.SEED_PASSWORD;
if (!password) throw new Error("Give SEED_PASSWORD (the demo people's password).");

// Each company's people get their own first names (the demo's are 2MG's), in the order they were made.
const NAMES = [
  "Ramon", "Admin", "Celia", "Gloria", "Benjie", "Teresa", "Hilda", "Joanna", "Mylene", "Victor", "Rowena", "Dennis",
  "Lorna", "Arnold", "Cristy", "Edgar", "Marissa", "Noel", "Pilar", "Rodel", "Susan", "Tomas", "Ursula", "Vilma",
  "Wilfredo", "Yolanda", "Zaldy", "Agnes", "Bernard", "Carmela", "Dante", "Elena", "Felix", "Gina", "Hector", "Imelda",
  "Jerome", "Karen", "Leonardo", "Minda", "Nestor", "Ofelia", "Patricio", "Queenie", "Rogelio", "Sheila", "Tristan",
  "Virgilio", "Wendy", "Xander", "Yvette", "Zenaida", "Alma", "Boyet", "Cora", "Dindo", "Estela", "Fidel", "Ging",
];

const places = postgresPlaces(url);
const control = await places.control();
const list = await openCompanies({
  control,
  places,
  home: {
    name: process.env.HOME_COMPANY_NAME ?? "2MG Inc.",
    code: process.env.HOME_COMPANY_CODE ?? "2MG",
    loginDomain: process.env.LOGIN_DOMAIN ?? "2mginc.com",
  },
  // Nothing is served from here: the running server picks the new company up when it starts again.
  ready: async () => ({ fetch: () => new Response(null, { status: 503 }) }),
});
// On the list already (a run stopped half way): it carries on; each demo part is made once.
const there = list.all().find((one) => one.ref.code === code.toUpperCase());
const { db, ref } = there ?? (await list.add({ name, code, loginId: `it@${domain}`, domain }, null)).company;
let at = 0;
await asCompany(ref, async () => {
  // The demo builds the whole tree itself: the empty boxes and the System admin's seat that setup
  // made come off first (a new company: nothing points at them yet). The System admin stays.
  if (!there)
    await db.transaction(async (tx) => {
      await tx.execute(sql`delete from seat_holder`);
      await tx.execute(sql`delete from seat`);
      await tx.execute(sql`delete from org_unit`);
    });
  // Its own invoice series (Company details), as its Admin types it before the first invoice.
  await db.execute(
    sql`update setting set value = jsonb_set(value, '{invoiceSeries}', to_jsonb(${`${code.toUpperCase()}-SI-`}::text)) where key = 'company'`,
  );
  await seedDemoCompany(db, password, (line) => console.log(`[${ref.code}] ${line}`));
  await db.execute(sql`update org_unit set name = ${name} where kind = 'company'`);
  // Its own people: a name each, and their email on the company's domain.
  // Only the demo's own (still on the demo's domain): a second run renames nobody twice.
  const people = await rows<{ id: number; email: string | null }>(db, sql`select id::int as id, email from person where email like '%@2mg.test' order by id`);
  const [done] = await rows<{ n: number }>(db, sql`select count(*)::int as n from person where email like ${`%@${domain}`} and email <> ${`it@${domain}`}`);
  at = done?.n ?? 0;
  for (const one of people) {
    if (one.email === `it@${domain}`) continue;
    const first = NAMES[at % NAMES.length] as string;
    const next = at < NAMES.length ? first : `${first}${Math.floor(at / NAMES.length) + 1}`;
    at++;
    await db.execute(sql`update person set name = ${next}, email = ${`${next.toLowerCase()}@${domain}`} where id = ${one.id}`);
  }
  // The first System admin signs in with the demo password, then chooses their own.
  await db.execute(sql`update person set password_hash = ${await hashPassword(password)}, must_change_password = true where email = ${`it@${domain}`}`);
});
console.log(`${name} (${ref.code}, Org ID ${ref.orgId}) made in its own database with ${at} demo people on @${domain}.`);
console.log("Start the server again (Ctrl+C, npm run all) so it serves the new company.");
process.exit(0);
