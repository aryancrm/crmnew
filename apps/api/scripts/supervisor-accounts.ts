// Accounts follow their company (9 Dec 2026, the developer: "we fix all accounts; follow our algo").
// One rule, for everyone in 2MG and GPI:
//   1. An account's sign-in email is on its own company's domain (2MG @2mginc.com, GPI @getmeds.ph):
//      sales4@getmeds.ph in 2MG becomes sales4@2mginc.com. The address they read now is kept as the
//      account's mailbox: its emails go there until the new address has a mailbox of its own.
//   2. Every team lead and manager also gets an account in the other company, on that company's
//      domain (sales4@getmeds.ph in GPI), its emails going to the same mailbox. It leads the team of
//      the same name there: its empty lead seat, else a new lead seat; a team not there is made at the
//      top of the tree (HR moves it). Its first password is the Admin's to give; none is printed.
//   An address already someone else's (the old desk mailboxes are crossed between the companies) is
//   made from the name instead: kindred.malauan@getmeds.ph.
// Emails on other domains (Gmail and the like) are left as they are, and so are the CEO's and the
// Admin's. Each person is reminded on screen to add their personal or other emails (profile).
//
// Check first (the default): it reads and says what it would do; nothing is written. --apply writes.
//   On this computer's live copy:  DATABASE_URL=<localhost…> npx tsx scripts/supervisor-accounts.ts --copy [--apply]
//   In Coolify's API terminal:     node --import tsx scripts/supervisor-accounts.ts --live [--apply]

import { sql } from "drizzle-orm";
import { asCompany } from "../src/companies/context";
import { openCompanies, postgresPlaces, type Running } from "../src/companies/registry";
import { rows } from "../src/db/index";
import { migrate } from "../src/db/migrate";
import { setLogin } from "../src/hr/people";
import { addPerson, addUnit, asHr, projectOrg } from "../src/org/service";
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
const twoMg = list.all().find((one) => one.ref.code === "2MG");
const gpi = list.all().find((one) => one.ref.code === "GPI");
if (!twoMg || !gpi) throw new Error("Needs both companies, 2MG and GPI, on the server.");
const mg: Running = twoMg;
const gm: Running = gpi;
const both = [twoMg, gpi];
const domainOf = (one: Running) => (one === twoMg ? "2mginc.com" : "getmeds.ph");
const other = (one: Running) => (one === twoMg ? gpi : twoMg);
const OURS = new Set<string>(both.map(domainOf));
console.log(`${copy ? "LIVE COPY (this computer)" : "LIVE"} · ${apply ? "APPLYING" : "checking only (nothing is written)"}`);

type Person = { id: number; name: string; email: string | null; mailbox: string | null; title: string; module: string | null; unit: string | null; unitKind: string | null; supervisor: boolean };
const peopleOf = (one: Running) =>
  rows<Person>(
    one.db,
    sql`select p.id::int as id, p.name, lower(p.email) as email, p.mailbox, coalesce(s.title, p.title, '') as title, s.module, u.name as unit, u.kind as "unitKind",
        coalesce(s.module in ('team_lead', 'manager'), false) as supervisor
      from person p
      left join lateral (
        select s.title, s.module, s.unit_id from seat_holder h join seat s on s.id = h.seat_id and s.active
        where h.person_id = p.id and h.kind = 'holder' and h.starts_on <= current_date and (h.ends_on is null or h.ends_on >= current_date)
        order by case s.module when 'manager' then 0 when 'team_lead' then 1 else 2 end, h.starts_on, h.id limit 1
      ) s on true
      left join org_unit u on u.id = s.unit_id
      where p.active and p.role not in ('ceo', 'admin')
      order by p.id`,
  );

// Every address in use, in both companies (anyone's, left people too: an email is one person's for
// good), and the seat login IDs. Those moving free theirs first, so crossed pairs swap (Javed gets
// sales1@2mginc.com as Fritzie gets sales1@getmeds.ph); each address given out is held from then on.
const held = new Set<string>();
for (const one of both) {
  for (const row of await rows<{ email: string }>(one.db, sql`select lower(email) as email from person where email is not null`)) held.add(row.email);
  for (const row of await rows<{ login: string }>(one.db, sql`select lower(login) as login from seat where login is not null`))
    held.add(`${row.login}@${domainOf(one)}`);
}
const fromName = (name: string) => {
  const words = name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z\s-]/g, "")
    .split(/\s+/)
    .filter((word) => word.length > 1);
  return words.length >= 2 ? `${words[0]}.${words[words.length - 1]}` : (words[0] ?? "staff");
};
/** local@domain, or name@domain when that is someone else's (then name2@…); held from then on. */
function addressFor(local: string, name: string, domain: string): string {
  let next = `${local}@${domain}`;
  for (let n = 1; held.has(next); n++) next = `${fromName(name)}${n === 1 ? "" : n}@${domain}`;
  held.add(next);
  return next;
}
const splitEmail = (email: string | null) => {
  const at = email?.lastIndexOf("@") ?? -1;
  return email && at > 0 ? { local: email.slice(0, at), domain: email.slice(at + 1) } : null;
};

const adminOf = async (one: Running, hands: "hr" | "admin" = "hr"): Promise<Me> => {
  const [admin] = await rows<{ id: number; name: string }>(one.db, sql`select id::int as id, name from person where role = 'admin' and active order by id limit 1`);
  if (!admin) throw new Error(`${one.ref.name} has no System admin working.`);
  // HR's work done with the Admin's name (docs/PLAN.md 34), as scripts/align-companies.ts does.
  const me = { id: admin.id, name: admin.name, role: "admin", roleLabel: "Admin", email: null, title: null, mustChangePassword: false, channel: null, area: null, reportsTo: null } as Me;
  // An HR person's login is the Admin's own to change (hr/people.ts), so logins are the Admin's hands.
  return hands === "admin" ? me : asHr(me);
};

type Move = { one: Running; person: Person; to: string; mailbox: string };
/** Where the second account sits: the empty lead seat of the team of the same name, a new lead seat
 *  there when it has none, or that team made at the top of the tree (HR moves it) when there is none. */
type Place = { fill: number } | { lead: number } | { team: string; kind: string } | { busy: string };
type Second = { one: Running; person: Person; email: string; mailbox: string; place: Place };
const moves: Move[] = [];
const seconds: Second[] = [];
const notes: string[] = [];

async function placeIn(there: Running, person: Person): Promise<Place> {
  const team = person.unit ?? person.title;
  const [unit] = await rows<{ id: number }>(there.db, sql`select id::int as id from org_unit where active and lower(name) = lower(${team}) order by id limit 1`);
  if (!unit) return { team, kind: person.unitKind && person.unitKind !== "company" ? person.unitKind : "team" };
  const leads = await rows<{ id: number; holder: string | null }>(
    there.db,
    sql`select s.id::int as id, (select p.name from seat_holder h join person p on p.id = h.person_id where h.seat_id = s.id and h.kind = 'holder'
          and h.starts_on <= current_date and (h.ends_on is null or h.ends_on >= current_date) limit 1) as holder
      from seat s where s.unit_id = ${unit.id} and s.active and s.lead order by s.id`,
  );
  const empty = leads.find((one) => !one.holder);
  if (empty) return { fill: empty.id };
  if (!leads.length) return { lead: unit.id };
  return { busy: `${team} is led by ${leads[0]?.holder} there` };
}
const placeText = (place: Place, team: string | null) =>
  "fill" in place ? `in the empty lead seat of ${team}` : "lead" in place ? `leading ${team} (a new lead seat)` : "team" in place ? `leading a new "${place.team}" at the top of the tree (HR moves it)` : `not made: ${place.busy}`;

// One account per person (9 Dec, the user): 2MG's shared "Aryan & Saurav" (ONLINE head, tl1) becomes
// Aryan's, aryan@2mginc.com; Saurav, whose own account is GPI's saurav@getmeds.ph, gets one in 2MG too,
// saurav@2mginc.com, leading the Online desk under Aryan (a team has one lead seat). Done once.
async function splitShared(write: boolean): Promise<string[]> {
  const said: string[] = [];
  const [shared] = await rows<{ id: number; unitId: number }>(
    mg.db,
    sql`select p.id::int as id, s.unit_id::int as "unitId" from person p
      join seat_holder h on h.person_id = p.id and h.kind = 'holder' and (h.ends_on is null or h.ends_on >= current_date)
      join seat s on s.id = h.seat_id and s.active
      where p.active and p.name = 'Aryan & Saurav' limit 1`,
  );
  if (!shared) return said;
  const [desk] = await rows<{ id: number }>(
    mg.db,
    sql`select id::int as id from org_unit where active and parent_id = ${shared.unitId} and name = 'Online desk' limit 1`,
  );
  const [saurav] = await rows<{ email: string }>(gm.db, sql`select lower(email) as email from person where active and name = 'Saurav Kumar' limit 1`);
  said.push(`[2MG] "Aryan & Saurav" becomes Aryan: aryan@2mginc.com, ONLINE head`);
  said.push(`[2MG] Saurav Kumar: saurav@2mginc.com, leading the Online desk under Aryan   (emails go to ${saurav?.email ?? "saurav@2mginc.com"})`);
  if (!write) return said;
  const admin = await adminOf(mg, "admin");
  const hr = await adminOf(mg);
  await asCompany(mg.ref, async () => {
    await mg.db.execute(sql`update person set name = 'Aryan' where id = ${shared.id}`);
    await setLogin(mg.db, admin, shared.id, { email: "aryan@2mginc.com" });
    // No mailbox yet: he is asked to add the email he reads.
    await mg.db.execute(sql`update person set mailbox = 'aryan@2mginc.com' where id = ${shared.id}`);
    const deskId =
      desk?.id ?? (await addUnit(mg.db, hr, { name: "Online desk", kind: "team", parentId: shared.unitId, channelId: null })).unitId;
    const made = await addPerson(mg.db, hr, { name: "Saurav Kumar", email: "saurav@2mginc.com", unitId: deskId, title: "ONLINE head", module: "team_lead" as never, lead: true });
    await mg.db.execute(sql`update person set mailbox = ${saurav?.email ?? "saurav@2mginc.com"} where id = ${made.personId}`);
  });
  return said;
}
const shared = await splitShared(apply);
held.add("aryan@2mginc.com");
held.add("saurav@2mginc.com");

const everyone = new Map<Running, Person[]>();
for (const one of both) everyone.set(one, await peopleOf(one));
// Checking only: Aryan's account as it will be, so his second account in GPI shows in the plan.
if (!apply)
  for (const person of everyone.get(twoMg) ?? [])
    if (person.name === "Aryan & Saurav") Object.assign(person, { name: "Aryan", email: "aryan@2mginc.com", mailbox: "aryan@2mginc.com" });

// First the moves: whoever is on the other company's domain frees their address, then each gets theirs.
const moving: { one: Running; person: Person; email: string; local: string }[] = [];
for (const one of both)
  for (const person of everyone.get(one) ?? []) {
    const parts = splitEmail(person.email);
    if (person.email && parts && OURS.has(parts.domain) && parts.domain !== domainOf(one))
      moving.push({ one, person, email: person.email, local: parts.local });
  }
for (const move of moving) held.delete(move.email);
for (const move of moving)
  moves.push({ one: move.one, person: move.person, to: addressFor(move.local, move.person.name, domainOf(move.one)), mailbox: move.email });

// Then the second accounts of team leads and managers, on the other company's domain.
for (const one of both) {
  for (const person of everyone.get(one) ?? []) {
    if (!person.supervisor) continue;
    const there = other(one);
    // The address they read now: where the account's emails go.
    const reads = person.mailbox ?? person.email;
    if (!reads) {
      notes.push(`${person.name} (${one.ref.code}): no email at all, so no second account. HR adds one first.`);
      continue;
    }
    // Made on an earlier run: same name, emails going to the same mailbox.
    const [had] = await rows<{ id: number }>(
      there.db,
      sql`select id::int as id from person where active and lower(name) = lower(${person.name}) and (mailbox = ${reads} or lower(email) = ${reads})`,
    );
    if (had) continue;
    const local = splitEmail(reads)?.local ?? fromName(person.name);
    seconds.push({ one: there, person, email: addressFor(local, person.name, domainOf(there)), mailbox: reads, place: await placeIn(there, person) });
  }
}

if (shared.length) {
  console.log("\nThe shared account, one per person:");
  for (const line of shared) console.log(`  ${line}`);
}
console.log(`\nSign-in emails moved to their own company's domain (${moves.length}):`);
for (const move of moves)
  console.log(`  [${move.one.ref.code}] ${move.person.name}: ${move.person.email} -> ${move.to}   (emails still go to ${move.mailbox})`);
console.log(`\nSecond accounts for team leads and managers (${seconds.length}):`);
for (const second of seconds)
  console.log(`  [${second.one.ref.code}] ${second.person.name}: ${second.email}, ${placeText(second.place, second.person.unit)}   (emails go to ${second.mailbox})`);
if (notes.length) {
  console.log("\nTo look at:");
  for (const line of notes) console.log(`  - ${line}`);
}

if (apply) {
  const failed: string[] = [];
  for (const move of moves) {
    const me = await adminOf(move.one, "admin");
    try {
      await asCompany(move.one.ref, async () => {
        await setLogin(move.one.db, me, move.person.id, { email: move.to });
        await move.one.db.execute(sql`update person set mailbox = ${move.mailbox} where id = ${move.person.id}`);
      });
    } catch (error) {
      failed.push(`${move.person.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  for (const second of seconds) {
    const { one, person, place } = second;
    if ("busy" in place) {
      failed.push(`${person.name} (${one.ref.code}): ${place.busy}; HR gives them a seat there.`);
      continue;
    }
    const me = await adminOf(one);
    try {
      await asCompany(one.ref, async () => {
        let unitId = "lead" in place ? place.lead : null;
        if ("team" in place) {
          const [top] = await rows<{ id: number }>(one.db, sql`select id::int as id from org_unit where parent_id is null and active order by id limit 1`);
          unitId = (await addUnit(one.db, me, { name: place.team, kind: place.kind as never, parentId: top?.id as number, channelId: null })).unitId;
        }
        const made = await addPerson(
          one.db,
          me,
          "fill" in place
            ? { name: person.name, email: second.email, seatId: place.fill }
            : { name: person.name, email: second.email, unitId: unitId ?? undefined, title: person.title, module: (person.module ?? "team_lead") as never, lead: true },
        );
        await one.db.execute(sql`update person set mailbox = ${second.mailbox} where id = ${made.personId}`);
      });
    } catch (error) {
      failed.push(`${person.name} (${one.ref.code}): ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  for (const one of both) await asCompany(one.ref, () => projectOrg(one.db));
  console.log(`\nDone: ${moves.length + seconds.length - failed.length} of ${moves.length + seconds.length} written.`);
  if (failed.length) {
    console.log("Not done:");
    for (const line of failed) console.log(`  - ${line}`);
  }
  console.log("Next: the Admin gives each new account its first password (HR -> the person -> Login).");
} else console.log("\nNothing was written. Add --apply to do it.");
process.exit(0);
