// One-time data steps (Aryan, 29 Nov: "whatever changes on local must be done on live"). A change to
// the data itself, as the old organisation chart's removal, runs here once on every server when the
// update goes out (companies/start.ts readyCompany, after the migrations), so the live servers get
// what the local copy got, with no one doing anything by hand on one server only.
//
// Each step must look first and be safe to run again (a server that already has it changes nothing).
// Its outcome is kept in data_step: "done" (never run again), or "failed: why" with its lines (tried
// again at the next start, after the cause is put right); a failed step never stops the server.

import { sql } from "drizzle-orm";
import { carryPersonTargets, ceoDemo } from "../demo/ceo-demo";
import { applyBiddingSheet, biddingSeatsOffManagement } from "../org/bidding-sheet";
import { deskLettersToPap } from "../online/service";
import { fillJoinedWebsitePrices, fillPairedWebsitePrices, fillWebsitePrices } from "../online/website-prices";
import { hqPhase1 } from "../org/hq-phase1";
import { markOfficeDesks, markPersonNamed } from "../places/area-names";
import { followMap } from "../places/follow";
import { ASSIGNED_LIST_1 } from "../tenders/assigned-list";
import { loadAssignedList } from "../tenders/hospitals";
import { companyNow } from "../companies/context";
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
  {
    // The places the CEO gave on 30 Nov (Aryan: "give Vanessa's and Javed's businesses their areas"),
    // made on the local CRM: every region to the Hospital Division; Tarlac, the Metro Manila cities,
    // the Cebu cities and Davao City to the Prescription Business (the narrowest wins). Only where
    // nothing is given yet, so a CRM where the CEO has started giving keeps his own.
    name: "2026-12-01 places-given",
    run: async (db, say) => {
      const [open] = await rows<{ n: number }>(db, sql`select count(*)::int as n from place_grant where ended_at is null`);
      if ((open?.n ?? 0) > 0) return say("Places are given here already: nothing changed.");
      const [by] = await rows<{ id: number }>(db, sql`select id::int as id from person where active and role = 'ceo' order by id limit 1`);
      const units = await rows<{ id: number; name: string }>(
        db,
        sql`select id::int as id, name from org_unit where active and kind = 'business' and name in ('Hospital Division', 'Prescription Business')`,
      );
      const hospital = units.find((one) => one.name === "Hospital Division");
      const rx = units.find((one) => one.name === "Prescription Business");
      if (!by || !hospital || !rx) return say("No CEO, or no Hospital Division / Prescription Business here: nothing changed.");
      const regions = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12", "13", "14", "16", "17", "18", "19"].map((two) => `${two}00000000`);
      const rxPlaces = ["0306900000", "1380300000", "1380500000", "1380600000", "1381200000", "1381300000", "1381400000", "1381500000", "0730600000", "0731100000", "0731300000", "1130700000"];
      await db.transaction(async (tx) => {
        for (const code of regions) await tx.execute(sql`insert into place_grant (place_code, unit_id, by_person) values (${code}, ${hospital.id}, ${by.id})`);
        for (const code of rxPlaces) await tx.execute(sql`insert into place_grant (place_code, unit_id, by_person) values (${code}, ${rx.id}, ${by.id})`);
        await followMap(tx, by.id);
      });
      say(`${regions.length} regions given to the Hospital Division, ${rxPlaces.length} places to the Prescription Business.`);
    },
  },
  {
    // Demo data for the boss's walkthrough (Aryan, 1 Dec: "fill dummy data so it looks full … then
    // put it live"): the 2MG company only, only while it has no orders (demo/ceo-demo.ts).
    name: "2026-12-01 demo-for-the-ceo",
    run: (db, say) => ceoDemo(db, say),
  },
  {
    // The people's own December targets too (My KPIs said "No target set"): November's where none
    // is set, as the seats' were in the step above.
    name: "2026-12-01 december-person-targets",
    run: (db, say) => carryPersonTargets(db, say),
  },
  {
    // Live's 2MG had a few try-out orders, so the demo step above made nothing there: the demo
    // beside them (Aryan, 1 Dec: "put it live"), only where no demo is yet (local has it already).
    name: "2026-12-01 demo-for-the-ceo beside orders",
    run: (db, say) => ceoDemo(db, say, { besideOrders: true }),
  },
  {
    // The bidding team's Assigned Persons list from its old system (the team, 3 Dec 2026: "there is a
    // list of personnel assigned to that hospital"): rows 1 to 25, each hospital with Angelica or
    // Hazel; a hospital already on the list here is left as it is.
    name: "2026-12-03 assigned-persons 1-25",
    run: (db, say) => loadAssignedList(db, ASSIGNED_LIST_1, say),
  },
  {
    // Government Bidding's positions, employee IDs and department from HR's sheet (Aryan, 4 Dec:
    // "Ms. Aljean is not Sales Admin. She is Sales Admin Assistant"): titles only, the seats' work
    // stays (org/bidding-sheet.ts).
    name: "2026-12-04 bidding-positions",
    run: (db, say) => db.transaction((tx) => applyBiddingSheet(tx, say)),
  },
  {
    // Aljean off the Management desk (Aryan, 4 Dec: Management is a team of its own; she works in
    // Government Bidding): her seat works as the team's office seats do; the Bidding app's work
    // stays hers (org/bidding-sheet.ts).
    name: "2026-12-04 bidding-off-management",
    run: (db, say) => db.transaction((tx) => biddingSeatsOffManagement(tx, say)),
  },
  {
    // Every open guarantee-letter case still on the Online desk goes to the PAP person (Aryan,
    // 6 Dec: "All 291"; online/service.ts deskLettersToPap). The desk still reads them.
    name: "2026-12-06 desk-letters-to-pap",
    run: (db, say) => db.transaction((tx) => deskLettersToPap(tx, say)),
  },
  {
    // The place is the big thing, not the people's names (Aryan, 7 Dec; PLAN 41): every office
    // seat's area with no towns and no places on the map was typed after whoever sat there
    // ("B2B | LONIE"); marked once, so every screen says the seat's desk ("Desk b2b5") instead.
    name: "2026-12-07 office-desks",
    run: async (db, say) => say(`${await markOfficeDesks(db)} office seats' places marked: said by their desk from now on`),
  },
  {
    // Modern Trade's two empty field seats were called after people too ("MT | ARLENE", "MT | JASPER":
    // question 83). Aryan, 7 Dec: "you name it accordingly": said by their seat ("Seat mt1", "Seat mt2")
    // until they are given towns on the map or an HQ's name.
    name: "2026-12-07 modern-trade-seats",
    run: async (db, say) => say(`${await markPersonNamed(db, ["MT | ARLENE", "MT | JASPER"])} Modern Trade seats marked: said by their seat from now on`),
  },  {
    // The Website price list starts with what the website sells at today (Aryan, 13 Dec; migration
    // 0214): nothing changes for a customer, and from now on the price is set here.
    name: "2026-12-13 website-prices",
    run: (db, say) => fillWebsitePrices(db, say),
  },
  {
    // The stock link went on the same day: the medicines the website is joined to, found by the
    // id they are sent under, given the website's own price where the first fill missed them (a
    // name spaced differently), so none shows a sale it never had.
    name: "2026-12-13 website-prices-joined",
    run: (db, say) => fillJoinedWebsitePrices(db, say),
  },
  {
    // And the thirteen whose names differ too much to pair by rule, paired by hand.
    name: "2026-12-13 website-prices-paired",
    run: (db, say) => fillPairedWebsitePrices(db, say),
  },
  {
    // The practice data's two vendors (Natco Pharma; Beta Drugs Ltd., beside the real BETA DRUGS
    // LIMITED from Zoho) were in the vendor list and the purchase order's vendor box (Aryan, 14 Dec:
    // "what is extra"). Put under Inactive, with their history; never one from Zoho, never one with
    // an order still coming or a document in the books.
    name: "2026-12-14 practice-vendors-inactive",
    run: async (db, say) => {
      const off = await rows<{ name: string }>(
        db,
        sql`update supplier s set active = false
              where s.active and s.zoho_id is null and s.name in ('Natco Pharma', 'Beta Drugs Ltd.')
                and not exists (select 1 from purchase p where p.supplier_id = s.id and p.state = 'ordered')
                and not exists (select 1 from book_doc d where d.supplier_id = s.id)
            returning s.name`,
      );
      for (const one of off) say(`${one.name}: put under Inactive`);
    },
  },
  {
    // Prices, promos and offers are Inventory's, not Management's (Aryan, 14 Dec: "the Inventory
    // person adds all the prices; Management has nothing to do with it"). Each company's own copy
    // of who may do what (authz) is moved too: the code's change alone reaches only new companies.
    name: "2026-12-14 prices-are-inventorys",
    run: async (db, say) => {
      const [ready] = await rows<{ ok: boolean }>(db, sql`select to_regclass('authz.permission_set_item') is not null as ok`);
      if (!ready?.ok) return;
      const codes = ["inventory.prices.update", "inventory.promo.create", "inventory.offer.create", "inventory.promo.end", "inventory.offer.end"];
      let moved = 0;
      for (const code of codes) {
        const [known] = await rows<{ ok: boolean }>(db, sql`select exists (select 1 from authz.permission where code = ${code}) as ok`);
        if (!known?.ok) continue;
        const off = await rows<{ x: number }>(
          db,
          sql`delete from authz.permission_set_item i using authz.permission_set s
                where i.set_id = s.id and s.code = 'role:management' and i.permission = ${code} returning 1 as x`,
        );
        const on = await rows<{ x: number }>(
          db,
          sql`insert into authz.permission_set_item (set_id, permission)
                select s.id, ${code} from authz.permission_set s where s.code = 'role:inventory'
              on conflict do nothing returning 1 as x`,
        );
        moved += off.length + on.length;
      }
      if (moved) {
        await db.execute(sql`update authz.state set version = version + 1`);
        say("prices, promos and offers: Inventory's now, no longer Management's");
      }
    },
  },
  {
    // The Online desk reads its own reports (Aryan, 15 Dec: "is the Online report made properly…
    // which website, which Messenger page, what he typed in"): its Online reports page listed
    // nothing for it. The desk opens its desk's reports and reports on its enquiries; Management
    // reads the enquiries too, as it reads the cases. Added to each company's own sets, once.
    name: "2026-12-15 online-reads-its-reports",
    run: async (db, say) => {
      const [ready] = await rows<{ ok: boolean }>(db, sql`select to_regclass('authz.permission_set_item') is not null as ok`);
      if (!ready?.ok) return;
      const give: [string, string][] = [
        ["role:online", "reports.desk_reports.view"],
        ["role:online", "reports.maker_enquiries.view"],
        ["role:online", "online.business_sources.view"],
        ["role:management", "reports.maker_enquiries.view"],
        ["role:management", "online.business_sources.view"],
      ];
      let added = 0;
      for (const [set, permission] of give) {
        const made = await rows<{ x: number }>(
          db,
          sql`insert into authz.permission_set_item (set_id, permission)
                select s.id, ${permission} from authz.permission_set s
                 where s.code = ${set} and exists (select 1 from authz.permission p where p.code = ${permission})
              on conflict do nothing returning 1 as x`,
        );
        added += made.length;
      }
      if (added) {
        await db.execute(sql`update authz.state set version = version + 1`);
        say(`Online reports: the desk reads its own (${added} permission${added === 1 ? "" : "s"} given)`);
      }
    },
  },
  {
    // The Admin reads every employee record (change log 515): a company made before that never got
    // it, so its Users page took every employee for a "Non-employee". The only default it missed.
    name: "2026-12-25 admin-reads-records",
    run: (db, say) => adminMay(db, "hr.people_records.view", "The Admin may read the employee records, as the Users page needs", say),
  },
  {
    // The Admin gives places to the divisions too (Aryan, 25 Dec: "only the CEO can assign: that is
    // totally wrong"; PLAN 54), in the companies made before.
    name: "2026-12-25 admin-gives-places",
    run: (db, say) => adminMay(db, "org.places_businesses.assign", "The Admin may give places to the divisions", say),
  },
  {
    // A fresh start offered to 2MG (Aryan, 24 Dec: "delete all the data except the online leads, and
    // all the people", but Mary Jane Viñas, seat online1): only offered. Its Admin sees what goes, live, and does it (companies/fresh-start.ts).
    name: "2026-12-24 fresh-start-offered",
    run: async (db, say) => {
      if (companyNow()?.home === false) return say("Not this company's: nothing offered.");
      await db.execute(sql`insert into setting (key, value) values ('fresh_start', '{"state":"offered","keep":["online1"]}'::jsonb) on conflict (key) do nothing`);
      say("Offered to its Admin (Company chart, Start fresh). Nothing was deleted.");
    },
  },
];

/** A default the Admin's role gained after this company was made: each company keeps its own copy. */
async function adminMay(db: Database, permission: string, done: string, say: (line: string) => void): Promise<void> {
  const [ready] = await rows<{ ok: boolean }>(db, sql`select to_regclass('authz.permission_set_item') is not null as ok`);
  if (!ready?.ok) return;
  const made = await rows<{ x: number }>(
    db,
    sql`insert into authz.permission_set_item (set_id, permission)
          select s.id, ${permission}::text from authz.permission_set s
           where s.code = 'role:admin' and exists (select 1 from authz.permission p where p.code = ${permission})
        on conflict do nothing returning 1 as x`,
  );
  if (!made.length) return;
  await db.execute(sql`update authz.state set version = version + 1`);
  say(done);
}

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
