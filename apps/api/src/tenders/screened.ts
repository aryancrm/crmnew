// Government Bidding's Screened Tenders (the bidding team, 3 Dec 2026), as the team's old system had
// the page: every tender the team added to Screened, on PhilGEPS and PS-PhilGEPS, with its lines for
// our molecules, who added it and when; the counts on top (screened, our molecule lines, their
// budget). The finder's Screened tab hides a screened tender once it is made a CRM tender; this
// list keeps it, marked, as the old page did.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import type { Me } from "../types";
import { mustFind, TO_CHECK, TYPE } from "./finder";

export type ScreenedLine = { description: string; abcTotal: number | null };
export type ScreenedTender = {
  id: number;
  source: "philgeps" | "ps";
  refNo: string;
  type: string;
  agency: string | null;
  title: string;
  molecules: string[];
  /** The lines asking for our molecules, as written on the notice or its papers. */
  lines: ScreenedLine[];
  abc: number | null;
  publishedOn: string | null;
  closingAt: string | null;
  screenedAt: string;
  screenedBy: string | null;
  tenderId: number | null;
  tenderCode: string | null;
  /** Once its papers are read: our molecules with no complete line, and why (as on Bid Match). */
  toCheck: { product: string; why: string }[];
  /** Its papers kept in the CRM, for the documents' download. */
  files: { id: number; name: string }[];
};

export async function screenedTenders(db: Database, me: Me): Promise<ScreenedTender[]> {
  await mustFind(db, me);
  return rows<ScreenedTender>(
    db,
    sql`select f.id::int as id, f.source, f.ref_no as "refNo", ${TYPE} as type, f.agency_name as agency, f.title, f.molecules,
        coalesce((select json_agg(json_build_object('description', l.description, 'abcTotal', l.abc_total::float8) order by l.position)
          from tender_found_line l where l.found_id = f.id and l.replaced_at is null and cardinality(l.molecules) > 0), '[]'::json) as lines,
        f.abc::float8 as abc, to_char(f.published_on, 'YYYY-MM-DD') as "publishedOn",
        to_char(f.closing_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "closingAt",
        to_char(f.screened_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "screenedAt", coalesce(p.name, f.screened_as) as "screenedBy",
        f.tender_id::int as "tenderId", t.code as "tenderCode", ${TO_CHECK} as "toCheck",
        coalesce((select json_agg(json_build_object('id', k.id::int, 'name', k.name) order by k.kind desc, k.id)
          from tender_found_file k where k.found_id = f.id), '[]'::json) as files
      from tender_found f left join person p on p.id = f.screened_by left join tender t on t.id = f.tender_id
      where f.screened_at is not null
      order by f.screened_at desc, f.id desc`,
  );
}
