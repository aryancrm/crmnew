// One-time data steps (Aryan, 29 Nov: "whatever changes on local must be done on live"). A change to
// the data itself, as the old organisation chart's removal, runs here once on every server when the
// update goes out (companies/start.ts readyCompany, after the migrations), so the live servers get
// what the local copy got, with no one doing anything by hand on one server only.
//
// Each step must look first and be safe to run again (a server that already has it changes nothing).
// Its outcome is kept in data_step: "done" (never run again), or "failed: why" with its lines (tried
// again at the next start, after the cause is put right); a failed step never stops the server.

import { sql } from "drizzle-orm";
import { hqPhase1 } from "../org/hq-phase1";
import { followMap } from "../places/follow";
import { type Database, rows } from "./index";

export type DataStep = { name: string; run: (db: Database, say: (line: string) => void) => Promise<unknown> };

/** In the order they are run. Never rename a step that has run anywhere: its name is its record. */
export const DATA_STEPS: DataStep[] = [
  {
    // Phase 1 of Headquarters (PLAN 256): the old chart's boxes (Uro & Onco Care, Onco-Hema Division,
    // Blood & Bone Care, MD Telesales Oncology, B2C Sales Coaching) deleted, each Rx seat straight
    // under its channel with its HQ, and the six people who got no seat deleted (Aryan, 29 Nov: "yes,
    // remove them" on live too). Done on the local copy on 28 Nov: there it finds nothing to do.
    name: "2026-11-28 hq-phase1",
    run: (db, say) => hqPhase1(db, { apply: true, say }),
  },
  {
    // Doctors and hospitals follow the map (Aryan, 30 Nov: "yes, follow the map"; migration 0186):
    // once, every doctor and hospital whose town lies in a territory split before this goes to that
    // territory's HQ, as a split from now on moves them; kept in each move's history as the CEO's.
    name: "2026-11-30 follow-the-map",
    run: async (db, say) => {
      const [by] = await rows<{ id: number }>(
        db,
        sql`select id::int as id from person where active and role in ('ceo', 'admin') order by role = 'ceo' desc, id limit 1`,
      );
      if (!by) return say("Nobody to record the moves as: nothing done.");
      const moved = await db.transaction((tx) => followMap(tx, by.id));
      say(`${moved} ${moved === 1 ? "doctor or hospital" : "doctors and hospitals"} moved to their territory's HQ.`);
    },
  },
];

/** Runs every step this database hasn't done; says what each did. */
export async function runDataSteps(db: Database, say: (line: string) => void, steps: DataStep[] = DATA_STEPS): Promise<void> {
  const done = new Set(
    (await rows<{ name: string }>(db, sql`select name from data_step where outcome = 'done'`)).map((one) => one.name),
  );
  for (const step of steps) {
    if (done.has(step.name)) continue;
    const lines: string[] = [];
    const tell = (line: string) => lines.push(line);
    let outcome = "done";
    try {
      await step.run(db, tell);
    } catch (error) {
      outcome = `failed: ${error instanceof Error ? error.message : String(error)}`.slice(0, 500);
    }
    await db.execute(
      sql`insert into data_step (name, outcome, log, ran_at) values (${step.name}, ${outcome}, ${lines.join("\n")}, now())
        on conflict (name) do update set outcome = excluded.outcome, log = excluded.log, ran_at = now()`,
    );
    say(`data step ${step.name}: ${outcome}${lines.length ? ` (${lines.length} change${lines.length === 1 ? "" : "s"})` : ""}`);
    for (const line of lines.slice(0, 60)) say(`  ${line}`);
  }
}
