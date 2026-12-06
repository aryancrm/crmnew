// Government Bidding's people as HR's sheet gives them (Aryan, 4 Dec 2026, "Gov Bidding Department
// and Position.xlsx": "Ms. Aljean is not Sales Admin. She is Sales Admin Assistant"): each one's
// position, employee ID and department. Only the seat's title (the name everyone sees) and the HR
// record change; the seat's work stays as it is, so nobody's screens or rights move.

import { sql } from "drizzle-orm";
import { rows } from "../db/index";
import type { Runner } from "../inventory/service";
import { projectOrg } from "./service";

export const BIDDING_SHEET = [
  { name: "Aljean Carno", code: "2MG-186", position: "Sales Admin Assistant" },
  { name: "Jimmy Boy Saturinas", code: "2MG-065", position: "Government Bidding Admin Assistant" },
  { name: "Angelica Gollena", code: "2MG-131", position: "Government Bidding Associate" },
  { name: "Hazel Marie Balano", code: "2MG-192", position: "Government Bidding Associate" },
] as const;

const DEPARTMENT = "Government Bidding";

/** Safe to run again: a person not found (another company) is skipped; an employee ID already
 *  someone else's, or one HR typed already, is left as it is. */
export async function applyBiddingSheet(db: Runner, say: (line: string) => void): Promise<void> {
  let found = 0;
  for (const one of BIDDING_SHEET) {
    // Their seat today on the Government Bidding team (the BID division), by their full name.
    const [held] = await rows<{ personId: number; seatId: number; title: string | null }>(
      db,
      sql`select p.id::int as "personId", s.id::int as "seatId", s.title from person p
        join seat_holder h on h.person_id = p.id and h.kind = 'holder' and h.starts_on <= (now() at time zone 'Asia/Manila')::date
          and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
        join seat s on s.id = h.seat_id and s.active and unit_division(s.unit_id) = 'BID'
        where p.active and lower(p.name) = lower(${one.name})
        order by h.starts_on, h.id limit 1`,
    );
    if (!held) continue;
    found++;
    if (held.title !== one.position) {
      await db.execute(sql`update seat set title = ${one.position} where id = ${held.seatId}`);
      say(`${one.name}: seat "${held.title ?? ""}" is now "${one.position}".`);
    }
    const [record] = await rows<{ code: string | null; position: string | null; department: string | null }>(
      db,
      sql`select employee_code as code, position, department from employee where person_id = ${held.personId}`,
    );
    if (!record) {
      say(`${one.name}: no HR record here, so the employee ID and department wait for HR.`);
      continue;
    }
    const [taken] = await rows<{ name: string }>(
      db,
      sql`select p.name from employee e join person p on p.id = e.person_id
        where upper(e.employee_code) = upper(${one.code}) and e.person_id <> ${held.personId} limit 1`,
    );
    const code = record.code ? record.code : taken ? null : one.code;
    if (taken && !record.code) say(`${one.name}: employee ID ${one.code} is ${taken.name}'s here, so it is left for HR.`);
    await db.execute(
      sql`update employee set position = ${one.position},
          employee_code = coalesce(employee_code, ${code}),
          department = coalesce(department, ${DEPARTMENT}), updated_at = now()
        where person_id = ${held.personId}`,
    );
    if (record.position !== one.position || (!record.code && code) || !record.department)
      say(`${one.name}: HR record ${code ?? record.code ?? "(no ID)"}, ${DEPARTMENT}, ${one.position}.`);
  }
  if (!found) return say("None of the Government Bidding team's people is here: nothing done.");
  // The titles everyone reads (person.title) follow the seats.
  await projectOrg(db);
}

/** A Management desk seat inside the Government Bidding team works as the team does (Aryan, 4 Dec
 *  2026: Aljean is the Sales Admin Assistant in Government Bidding, and Management is a team of its
 *  own): an office seat of the team, so she keeps the Bidding app's work (her Admin seat runs it,
 *  tenders/service.ts runsBiddingSql) and approves no orders. Her login ID stays. */
export async function biddingSeatsOffManagement(db: Runner, say: (line: string) => void): Promise<void> {
  const seats = await rows<{ id: number; title: string | null; holder: string | null }>(
    db,
    sql`select s.id::int as id, s.title,
        (select p.name from seat_holder h join person p on p.id = h.person_id
          where h.seat_id = s.id and h.kind = 'holder' and h.ends_on is null order by h.starts_on desc limit 1) as holder
      from seat s where s.active and s.module = 'management' and unit_division(s.unit_id) = 'BID' order by s.id`,
  );
  if (!seats.length) return say("No Management seat in the Government Bidding team: nothing done.");
  // Never leave the Management desk empty (6 Dec, before this went live): somebody else must hold a
  // Management seat first. Refused, the step stays undone and is tried again on the next start.
  const [others] = await rows<{ n: number }>(
    db,
    sql`select count(*)::int as n from seat s
      where s.active and s.module = 'management' and unit_division(s.unit_id) is distinct from 'BID'
        and exists (select 1 from seat_holder h join person p on p.id = h.person_id
          where h.seat_id = s.id and h.kind = 'holder' and h.ends_on is null and p.active)`,
  );
  if (!others?.n) throw new Error("Nobody else holds a Management seat yet: the Government Bidding seat stays on the Management desk until one does.");
  for (const seat of seats) {
    await db.execute(sql`update seat set module = 'medrep', works = 'office' where id = ${seat.id}`);
    say(`${seat.holder ?? "Vacant"}: seat "${seat.title ?? ""}" is now a Government Bidding office seat, no longer the Management desk.`);
  }
  await projectOrg(db);
}
