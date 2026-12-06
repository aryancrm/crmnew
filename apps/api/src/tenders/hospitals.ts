// Government Bidding's assigned persons (the team's process, 2 and 3 Dec 2026): each hospital the team
// serves has the coordinator who handles its bids (Angelica's, Hazel's), and may go by other names on
// the portals. Aljean (the Sales Admin, who alone looks for the tenders) and Jimmy are the back-ups of
// every hospital; a hospital not on the list goes to them. Aljean and Jimmy keep the list; the team
// reads it. Nothing is deleted: a change ends the old row and starts a new one.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { Refusal } from "../http";
import type { Me } from "../types";
import { agencyKey, agencyMatcher, agencyNames } from "./finder";
import { biddingPeople, onBiddingTeam, recordsTenders, runsBidding, runsBiddingSql } from "./service";

export type BidHospital = {
  id: number;
  name: string;
  kind: string;
  personId: number | null;
  person: string | null;
  otherNames: string[];
  /** Notices the finder found from it, and the tenders recorded for it. */
  found: number;
  tenders: number;
};

const HOSPITAL = sql`c.id::int as id, c.name, c.kind, p.id::int as "personId", p.name as person,
  coalesce((select array_agg(n.name order by n.id) from bid_hospital_name n where n.customer_id = c.id and n.ended_at is null), '{}') as "otherNames",
  (select count(*)::int from tender_found f where f.agency_id = c.id) as found,
  (select count(*)::int from tender t where t.agency_id = c.id) as tenders`;

/** The list: every hospital with its assigned person; and, when searching, the hospitals and agencies
 *  not on it yet, to add. The back-ups, and how many notices came from hospitals not on the list. */
export async function bidHospitals(db: Database, me: Me, q: string) {
  if (!(await recordsTenders(db, me))) throw new Refusal(403, "not_allowed", "The list is the bidding team's.");
  const words = q.trim();
  const hospitals = await rows<BidHospital>(
    db,
    sql`select ${HOSPITAL}
      from bid_hospital b join customer c on c.id = b.customer_id join person p on p.id = b.person_id
      where b.ended_at is null order by c.name`,
  );
  const others = words
    ? await rows<{ id: number; name: string; kind: string }>(
        db,
        sql`select c.id::int as id, c.name, c.kind from customer c
          where c.active and c.kind in ('government', 'hospital') and c.name ilike ${`%${words}%`}
            and not exists (select 1 from bid_hospital b where b.customer_id = c.id and b.ended_at is null)
          order by c.name limit 30`,
      )
    : [];
  const people = await biddingPeople(db);
  const backups = (
    await rows<{ id: number; name: string }>(
      db,
      sql`select p.id::int as id, p.name from person p where p.active and p.role in ('medrep', 'team_lead', 'management') and ${runsBiddingSql(sql`p.id`)} order by p.name`,
    )
  );
  const [unlisted] = await rows<{ n: number }>(
    db,
    sql`select count(*)::int as n from tender_found f
      where not exists (select 1 from bid_hospital b where b.customer_id = f.agency_id and b.ended_at is null)`,
  );
  return { hospitals, others, people, backups, unlisted: unlisted?.n ?? 0, canChange: await runsBidding(db, me) };
}

/** The other names typed one per line or comma-separated: trimmed, each once, not the hospital's own. */
function cleanNames(own: string, names: string[]): string[] {
  const seen = new Set([agencyKey(own)]);
  const kept: string[] = [];
  for (const raw of names) {
    const name = raw.trim().replace(/\s+/g, " ").slice(0, 200);
    const key = agencyKey(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    kept.push(name);
  }
  return kept.slice(0, 20);
}

async function checkPerson(db: Database, personId: number | null): Promise<void> {
  if (personId === null) return;
  const [ok] = await rows<{ id: number }>(db, sql`select id::int as id from person where id = ${personId} and active and ${onBiddingTeam(sql`${personId}`)}`);
  if (!ok) throw new Refusal(400, "invalid", "Pick someone of the bidding team.", "personId");
}

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** Writes a hospital's assigned person and other names as given; what changed only. */
async function writeHospital(tx: Tx, by: number | null, customerId: number, personId: number | null, names: string[] | undefined): Promise<void> {
  const [now] = await rows<{ personId: number | null }>(
    tx,
    sql`select person_id::int as "personId" from bid_hospital where customer_id = ${customerId} and ended_at is null`,
  );
  if ((now?.personId ?? null) !== personId) {
    await tx.execute(sql`update bid_hospital set ended_at = now(), ended_by = ${by} where customer_id = ${customerId} and ended_at is null`);
    if (personId !== null) await tx.execute(sql`insert into bid_hospital (customer_id, person_id, set_by) values (${customerId}, ${personId}, ${by})`);
  }
  if (names === undefined) return;
  const held = await rows<{ id: number; key: string }>(
    tx,
    sql`select id::int as id, key from bid_hospital_name where customer_id = ${customerId} and ended_at is null`,
  );
  const wanted = new Map(names.map((name) => [agencyKey(name), name]));
  for (const one of held)
    if (!wanted.has(one.key)) await tx.execute(sql`update bid_hospital_name set ended_at = now(), ended_by = ${by} where id = ${one.id}`);
  for (const [key, name] of wanted) {
    if (held.some((one) => one.key === key)) continue;
    const [taken] = await rows<{ name: string }>(
      tx,
      sql`select c.name from bid_hospital_name n join customer c on c.id = n.customer_id where n.key = ${key} and n.ended_at is null`,
    );
    if (taken) throw new Refusal(400, "invalid", `"${name}" is already another name of ${taken.name}.`, "otherNames");
    await tx.execute(sql`insert into bid_hospital_name (customer_id, name, key, added_by) values (${customerId}, ${name}, ${key}, ${by})`);
  }
}

/** A hospital's assigned person set or taken off, and its other names when given. */
export async function designateHospital(
  db: Database,
  me: Me,
  customerId: number,
  personId: number | null,
  otherNames?: string[],
): Promise<void> {
  if (!(await runsBidding(db, me))) throw new Refusal(403, "not_allowed", "Aljean and Jimmy keep the list of assigned persons.");
  const [hospital] = await rows<{ name: string }>(db, sql`select name from customer where id = ${customerId} and active and kind in ('government', 'hospital')`);
  if (!hospital) throw new Refusal(404, "not_found", "No such hospital or agency.");
  await checkPerson(db, personId);
  const names = otherNames === undefined ? undefined : cleanNames(hospital.name, otherNames);
  await db.transaction((tx) => writeHospital(tx, me.id, customerId, personId, names));
}

/** A hospital added to the list by name: the customer it already is (by its name or another name),
 *  else a new government hospital. */
export async function addBidHospital(
  db: Database,
  me: Me,
  input: { name: string; otherNames: string[]; personId: number },
): Promise<{ id: number }> {
  if (!(await runsBidding(db, me))) throw new Refusal(403, "not_allowed", "Aljean and Jimmy keep the list of assigned persons.");
  const name = input.name.trim().replace(/\s+/g, " ");
  if (!agencyKey(name)) throw new Refusal(400, "invalid", "Type the hospital's name.", "name");
  await checkPerson(db, input.personId);
  const id = await placeHospital(db, me.id, name, input.otherNames);
  const [own] = await rows<{ name: string }>(db, sql`select name from customer where id = ${id}`);
  const [held] = await rows<{ person: string }>(
    db,
    sql`select p.name as person from bid_hospital b join person p on p.id = b.person_id where b.customer_id = ${id} and b.ended_at is null`,
  );
  if (held) throw new Refusal(400, "invalid", `${own?.name ?? name} is on the list already (${held.person}): edit it there.`, "name");
  const known = await rows<{ name: string }>(db, sql`select name from bid_hospital_name where customer_id = ${id} and ended_at is null`);
  const names = cleanNames(own?.name ?? name, [...known.map((one) => one.name), name, ...input.otherNames]);
  await db.transaction((tx) => writeHospital(tx, me.id, id, input.personId, names));
  return { id };
}

/** The customer a hospital is, by its name or one of its other names; made when it is none. */
async function placeHospital(db: Database, by: number, name: string, otherNames: string[]): Promise<number> {
  const of = agencyMatcher(await agencyNames(db));
  for (const one of [name, ...otherNames]) {
    const found = of(one);
    if (found) return found;
  }
  const [made] = await rows<{ id: number }>(
    db,
    sql`insert into customer (name, kind, added_by, note) values (${name}, 'hospital', ${by}, 'Added by the bidding team (its list of assigned persons).') returning id::int as id`,
  );
  return made?.id as number;
}

/** One hospital of the team's old Assigned Persons list (the old bidding system, 3 Dec 2026). */
export type AssignedEntry = { name: string; also?: string[]; person: "angelica" | "hazel" };

/** Who each of the old list's names is in Bishnoi One: the real person, or the demo's. */
const PERSON_NAMES: Record<AssignedEntry["person"], string[]> = {
  angelica: ["Angelica Gollena", "Angel"],
  hazel: ["Hazel Marie Balano", "Hazel"],
};

/** The old list brought over, once (a data step): each hospital as the customer it is (made when
 *  missing), its other names, its person. A hospital already on the list here, or once on it, is
 *  left as it is, so running it again changes nothing. Recorded as the CEO's. */
export async function loadAssignedList(db: Database, list: AssignedEntry[], say: (line: string) => void): Promise<void> {
  const [by] = await rows<{ id: number }>(db, sql`select id::int as id from person where active and role in ('ceo', 'admin') order by role = 'ceo' desc, id limit 1`);
  if (!by) return say("Nobody to record it as: nothing done.");
  const people = new Map<string, number>();
  for (const [key, names] of Object.entries(PERSON_NAMES)) {
    for (const name of names) {
      const [found] = await rows<{ id: number }>(
        db,
        sql`select p.id::int as id from person p where p.active and lower(p.name) = lower(${name}) and ${onBiddingTeam(sql`p.id`)} order by p.id limit 1`,
      );
      if (found) {
        people.set(key, found.id);
        break;
      }
    }
  }
  if (!people.size) return say("Neither Angelica nor Hazel is on the bidding team here: nothing done.");
  let added = 0;
  let skipped = 0;
  for (const entry of list) {
    const personId = people.get(entry.person);
    if (!personId) {
      skipped++;
      continue;
    }
    const id = await placeHospital(db, by.id, entry.name, entry.also ?? []);
    const [ever] = await rows<{ n: number }>(db, sql`select count(*)::int as n from bid_hospital where customer_id = ${id}`);
    if (ever?.n) {
      skipped++;
      continue;
    }
    const [own] = await rows<{ name: string }>(db, sql`select name from customer where id = ${id}`);
    const taken = await rows<{ key: string }>(db, sql`select key from bid_hospital_name where ended_at is null`);
    const names = cleanNames(own?.name ?? entry.name, [entry.name, ...(entry.also ?? [])]).filter(
      (name) => !taken.some((one) => one.key === agencyKey(name)),
    );
    await db.transaction((tx) => writeHospital(tx, null, id, personId, names));
    added++;
  }
  say(`${added} hospitals put on the list of assigned persons, ${skipped} left as they were.`);
}
