// What a company's database needs when the server starts, and every quarter of an hour after: the
// same for every company on the server (before 26 Nov 2026 this was all in server.ts, for one).
// Run as the company's (companies/context.ts), so its login domain and its name are right.

import { ocrTick } from "../ocr/jobs";
import { runAutomations } from "../automations/daily";
import { seedB2bTeam } from "../b2b/seed";
import { seedB2cTeam } from "../b2c/seed";
import { seedClidp } from "../clidp/seed";
import { seedDemoCustomers } from "../customers/seed";
import { sql } from "drizzle-orm";
import { type Database, freshenPlanner, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemoDispatch } from "../dispatch/seed";
import { seedDemoFinance } from "../finance/seed";
import { ensureCompanyTree, makeFirstAdmin } from "../first-admin";
import { seedDemoAttendance } from "../hr/seed";
import { seedDemoInventory } from "../inventory/seed";
import { endDaysLeftOpen } from "../mr/day-end";
import { seedModernTrade } from "../mt/seed";
import { seedDemoOnline } from "../online/seed";
import { seedDemoOrders } from "../orders/seed";
import { seedDemoTeam, seedPapRep } from "../orders/seed-team";
import { alignDemoMoneyDates } from "../orders/seed-times";
import { fillOrderSeats, projectOrg } from "../org/service";
import { seedRegulatory } from "../regulatory/seed";
import { seedRxTeam } from "../rx/seed";
import { hashPassword } from "../auth/password";
import { blankDetails, companyNow } from "./context";
import { lockDue } from "../scores/service";
import { seedDemo } from "../seed";
import { seedHospitalBoxes } from "../sellers/seed";
import { closeLocalAsks } from "../tenders/fetch-now";
import { seedBidding, seedBiddingTeam, seedFound } from "../tenders/seed";
import { seedDemoPast } from "../zoho/seed";
import { seedOfficeStaff } from "../worklog/seed";
import { runDataSteps } from "../db/data-steps";
import { deskLettersToPap } from "../online/service";

export type CompanyStart = {
  /** The first company (the server's own database): the environment's first Admin, the demo, the
   *  tender robot's leftovers are its alone. */
  home: boolean;
  /** An embedded database (PGlite) learns its tables' sizes only when told. */
  embedded: boolean;
  /** Put before each line it writes when the server has several companies: "[GM]". */
  label?: string;
};

const sayer = (label?: string) => (text: string) => console.log(label ? `[${label}] ${text}` : text);

// The embedded database learns its tables' sizes (no autovacuum there); online Postgres does it.
const freshen = (db: Database, start: CompanyStart) =>
  start.embedded
    ? freshenPlanner(db)
        .then((names) => names.length && sayer(start.label)(`database: analysed ${names.length} tables`))
        .catch((error) => console.error("database: couldn't analyse the tables", error))
    : Promise.resolve();

// Last month's scorecards are locked on the 1st (and any month of the past year not yet locked).
const lockScores = (db: Database, start: CompanyStart) =>
  lockDue(db)
    .then((locked) => locked && sayer(start.label)(`scores: ${locked} monthly cards locked`))
    .catch((error) => console.error("scores: couldn't lock the month", error));

// A day left open ends by itself at midnight (Aryan, 29 Nov: "no telling anyone, it simply turns off
// by itself at midnight"): a field day nobody stopped and a desk start left open, closed by this
// timer with no one pressing anything; nobody is told.
const endOpenDays = (db: Database, start: CompanyStart) =>
  endDaysLeftOpen(db)
    .then((ended) => (ended.fieldDays || ended.deskStarts) && sayer(start.label)(`days left open: ${ended.fieldDays} field days and ${ended.deskStarts} desk starts ended by themselves at midnight`))
    .catch((error) => console.error("days left open: couldn't end them", error));

// The CRM tells the right person what needs them (stuck orders, expiring licences and stock, late
// customers, samples to count, the CEO's morning): only messages, each told once.
const automate = (db: Database, start: CompanyStart) =>
  runAutomations(db)
    .then((told) => {
      const sum = Object.values(told).reduce((total, n) => total + n, 0);
      if (sum) sayer(start.label)(`automations: ${JSON.stringify(told)}`);
    })
    .catch((error) => console.error("automations: couldn't run", error));

// A guarantee-letter case goes to the PAP person by itself (Aryan, 6 Dec): the net under every way
// one can land on the Online desk, and for the day a PAP person is seated after the cases came.
const lettersToPap = (db: Database, start: CompanyStart) =>
  db
    .transaction((tx) => deskLettersToPap(tx))
    .then((moved) => moved && sayer(start.label)(`guarantee letters: ${moved} case${moved === 1 ? "" : "s"} went from the Online desk to PAP by themselves`))
    .catch((error) => console.error("guarantee letters: couldn't send them to PAP", error));

/** Brings a company's database up to date and readies what it needs before it answers. */
export async function readyCompany(db: Database, start: CompanyStart): Promise<void> {
  const say = sayer(start.label);
  const applied = await migrate(db);
  if (applied.length) say(`database: applied ${applied.join(", ")}`);
  await freshen(db, start);

  // A company added before 26 Nov night got 2MG's details from migration 0017 (address, phone,
  // email, licence, foot line): untouched, they become its own blank ones (Aryan: "everything separate").
  if (!start.home && (await ownDetailsIfSeeded(db))) say("company details: 2MG's from the old migration replaced by its own");
  if (start.home && (await makeFirstAdmin(db))) say("database: the first System admin made");
  if (start.home) {
    const stopped = await closeLocalAsks(db);
    if (stopped) say(`tender finder: ${stopped} Fetch now press(es) closed (their robot ended with the last API)`);
  }
  if (await ensureCompanyTree(db)) say("database: the company's tree made (one box per channel)");
  // The data's one-time steps: what the local copy got, every server gets (Aryan, 29 Nov).
  await runDataSteps(db, say);

  if (start.home && process.env.SEED_DEMO === "1") {
    const password = process.env.SEED_PASSWORD;
    if (!password) throw new Error("SEED_DEMO=1 needs SEED_PASSWORD (the demo people's password).");
    await seedDemoCompany(db, password, say);
  }
  await devSamePassword(db, say);

  // The tree writes each person's role, boss and area; a cover that ended yesterday stops today.
  await projectOrg(db);
  await fillOrderSeats(db);
  await lockScores(db, start);
  await endOpenDays(db, start);
  await lettersToPap(db, start);
  void automate(db, start);
  // Files read in the background: reads cut short by a restart go back in line (ocr/jobs.ts).
  ocrTick(db).catch((error) => console.error("ocr: couldn't look at the line", error));
}

/**
 * A developer's own computer (26 Dec 2026, the developer: "all accounts to be the same password on
 * dev"): with SEED_DEMO=1 and a database on this computer, every account in every company signs in
 * with SEED_PASSWORD from apps/api/.env, unlocked and with no change asked. Done at every start, so a
 * password given while testing goes back to it on the next start. Never on a server.
 */
export async function devSamePassword(db: Database, say: (line: string) => void): Promise<void> {
  const password = process.env.SEED_PASSWORD;
  const url = process.env.DATABASE_URL;
  const local = !url || /^postgres(ql)?:\/\/[^@]*@(localhost|127\.0\.0\.1)[:/]/.test(url);
  if (process.env.SEED_DEMO !== "1" || !password || !local || process.env.NODE_ENV === "production") return;
  const hash = await hashPassword(password);
  const [done] = await rows<{ n: number }>(
    db,
    sql`with changed as (
          update person set password_hash = ${hash}, must_change_password = false, failed_logins = 0, locked_until = null
          where email is not null returning 1)
        select count(*)::int as n from changed`,
  );
  say(`dev: ${done?.n ?? 0} accounts sign in with the practice password`);
}

/** Every quarter of an hour: the tree, the month's scorecards, the days left open, the planner's sizes, the messages. */
export function companyTick(db: Database, start: CompanyStart): void {
  projectOrg(db).catch((error) => console.error("org: couldn't bring the tree up to date", error));
  void lockScores(db, start);
  void endOpenDays(db, start);
  void lettersToPap(db, start);
  void freshen(db, start);
  void automate(db, start);
  // Files read in the background: reads cut short by a restart go back in line (ocr/jobs.ts).
  ocrTick(db).catch((error) => console.error("ocr: couldn't look at the line", error));
}

/** The details migration 0017 writes into every database: 2MG's, by its name and email. */
const SEEDED = { name: "2MG Inc.", email: "info@2mginc.com", address: "Unit 301 & 305, 17 Vatican Bldg." };

/**
 * Another company still holding 2MG's details exactly as the old migration wrote them (nobody has
 * saved its Company details since): they become its own blank ones under its own name. Answers
 * whether they did. A company that saved its details is never touched.
 */
export async function ownDetailsIfSeeded(db: Database): Promise<boolean> {
  const company = companyNow();
  if (!company || company.home) return false;
  const [found] = await rows<{ value: { name?: string; email?: string; address?: string }; savedBy: number | null }>(
    db,
    sql`select value, updated_by::int as "savedBy" from setting where key = 'company'`,
  );
  const value = found?.value;
  if (!found || found.savedBy !== null || value?.name !== SEEDED.name || value?.email !== SEEDED.email || !value?.address?.startsWith(SEEDED.address))
    return false;
  await db.execute(
    sql`update setting set value = ${JSON.stringify(blankDetails(company.name))}::jsonb, updated_at = now() where key = 'company'`,
  );
  return true;
}


/** A whole demo company (SEED_DEMO, and a practice company made by scripts/simulate-company.ts):
 *  its people, stock, customers, orders, money, deliveries, history, enquiries, every channel's
 *  team and two weeks of attendance. Each part runs once. */
export async function seedDemoCompany(db: Database, password: string, say: (line: string) => void): Promise<void> {
  if (await seedDemo(db, password)) say("database: demo people made");
  if (await seedDemoInventory(db)) say("database: demo stock made");
  if (await seedDemoCustomers(db)) say("database: demo customers made");
  if (await seedDemoOrders(db)) say("database: demo orders made");
  if (await seedDemoFinance(db)) say("database: demo invoices and payments made");
  if (await seedDemoDispatch(db)) say("database: demo deliveries made");
  if (await seedDemoPast(db)) say("database: demo history from the old system made");
  if (await seedDemoOnline(db)) say("database: demo enquiries made");
  if (await seedDemoTeam(db, password)) say("database: more demo MedReps and their orders made");
  if (await seedPapRep(db, password)) say("database: a demo PAP MedRep made");
  if (await seedRxTeam(db, password)) say("database: the Prescription channel's demo people made");
  if (await seedB2cTeam(db, password)) say("database: the B2C channel's demo people made");
  if (await seedB2bTeam(db, password)) say("database: B2B Telesales' demo people made");
  if (await seedClidp(db, password)) say("database: CLIDP's demo made");
  if (await seedBidding(db, password)) say("database: Government Bidding's demo made");
  if (await seedBiddingTeam(db, password)) say("database: Government Bidding's Aljean and Angel added");
  if (await seedFound(db)) say("database: the tender finder's demo notices made");
  if (await seedModernTrade(db, password)) say("database: Modern Trade's demo made");
  if (await seedOfficeStaff(db, password)) say("database: Digital Marketing's and IT's demo people made");
  if (await seedRegulatory(db, password)) say("database: In-licensing & Regulatory's demo made");
  if (await seedHospitalBoxes(db, password)) say("database: the Hospital Division's anesthesia telesales and government account made");
  if (await seedDemoAttendance(db)) say("database: two weeks of demo attendance made");
  // Older demo databases had invoices dated before their orders: put them right once.
  const aligned = await alignDemoMoneyDates(db);
  if (aligned) say(`database: ${aligned} demo invoices dated after their orders`);
}
