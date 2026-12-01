// Phase 1 of Headquarters (Aryan, 27 Nov, PLAN 255-256): Javed's part of the tree as his November
// sheet photo has it, the HQ the main thing. Each salesperson's seat gets its HQ as its territory
// ("RX | NCL": the HQ's Zoho name too, so what Zoho sold under it counts for the HQ), every seat
// sits straight under its channel (RX Business, MD Telesales, both Honey's), the boxes Uro & Onco
// Care, Blood & Bone Care and B2C Sales Coaching are deleted with their history ("remove them
// completely"), and the people not on the photo whose place was asked about are deleted with their
// seats ("delete those who didn't get a seat"). Targets are not touched ("decided elsewhere").
// Done through the tree's own change step, so everyone's role, channel and boss are worked out
// again as when the Admin moves a seat. Each step looks first: safe to run again.
//
//   npx tsx scripts/hq-phase1.ts            what it would do (the local database; stop the API first)
//   npx tsx scripts/hq-phase1.ts --apply    does it (back up .data/pg first)
//   DATABASE_URL=… for another database (live only on Aryan's word)


import { fileURLToPath } from "node:url";
import { openDatabase } from "../src/db/index";
import { migrate } from "../src/db/migrate";
import { hqPhase1 } from "../src/org/hq-phase1";

const apply = process.argv.includes("--apply");
const say = (line: string) => console.log(`${apply ? "" : "would: "}${line}`);
const url = process.env.DATABASE_URL || undefined;
const dir = process.env.PGLITE_DIR ?? fileURLToPath(new URL("../../../.data/pg", import.meta.url));
const db = openDatabase({ url, dir });
await migrate(db);
const had = await hqPhase1(db, { apply, say });
console.log(!had ? "Nothing of it here." : apply ? "Done." : "Nothing written. Run with --apply (back up .data/pg first).");
process.exit(0);
