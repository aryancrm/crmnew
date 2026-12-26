// A registry hospital and our own customer (Aryan, 30 Nov 2026: "press a hospital: is it ours or not,
// whose is it, all of that"; PLACES-PLAN.md phase 3). Our own hospitals (the field app's, Zoho's,
// those added in the CRM) are joined to the Department of Health's registry one by one, by a person:
// the CEO, Management, the Admin, or the head of the business holding the hospital's town. Never by
// their names alone: the person picks our customer. Nothing is deleted: a join taken off ends its row.

import { sql } from "drizzle-orm";
import { seen } from "../customers/service";
import { type Database, rows } from "../db/index";
import { allow, Refusal } from "../http";
import { iso } from "../inventory/service";
import { teamCte } from "../org/scope";
import { ledUnits } from "../org/service";
import { hqOf } from "../team/hq-name";
import type { HospitalCard, HospitalChoice, HospitalJoins, Me } from "../types";
import { businessOfPlace, inMyPlaces } from "./holders";
import { hospitalByCode } from "./hospitals";
import { hospitalBefore, hospitalsBefore } from "./hospitals-zoho";

/** Who reads a hospital's card: as for who holds the places. */
const READERS = ["ceo", "admin", "management", "team_lead", "manager"] as const;

function hospitalOrRefuse(code: string) {
  const hospital = hospitalByCode(code);
  if (!hospital) throw new Refusal(404, "not_found", "That hospital isn't in the Department of Health's registry.");
  return hospital;
}

/** The CEO and Management join anywhere (the Admin only through an account, PLAN 35); a business's head in the places his business holds. */
async function mayJoin(db: Database, me: Me, town: string): Promise<boolean> {
  if (me.role === "ceo" || me.role === "management") return true;
  if (me.role !== "manager" && me.role !== "team_lead") return false;
  const business = await businessOfPlace(db, town);
  return business !== null && (await ledUnits(db, me)).includes(business);
}

/** The registry hospitals that are our customers (codes only, no names or figures), for the map's
 *  dots: everyone signed in. `opens`: this person may open that customer's page (25 Dec 2026: another
 *  division's hospital, "Our customer", opened "No such customer"). */
export async function hospitalJoins(db: Database, me: Me): Promise<HospitalJoins> {
  return {
    before: hospitalsBefore(),
    rows: await rows<HospitalJoins["rows"][number]>(
      db,
      sql`${teamCte(me)} select j.registry_code as code, j.customer_id::int as "customerId", (c.active and ${seen(me)}) as opens
        from hospital_join j join customer c on c.id = j.customer_id where j.ended_at is null`,
    ),
  };
}

/** One hospital: our customer joined to it (with how it buys, its HQ and who holds it), its history. */
export async function hospitalCard(db: Database, me: Me, code: string): Promise<HospitalCard> {
  const hospital = hospitalOrRefuse(code);
  // The leads, heads and desks read every hospital; a seller the hospitals in the places split to
  // their seat (30 Nov, map phase A).
  if (!(READERS as readonly string[]).includes(me.role) && !(await inMyPlaces(db, me, hospital.town)))
    allow(me, READERS, "see hospitals outside your area");
  const [ours] = await rows<Omit<NonNullable<HospitalCard["ours"]>, "hq"> & { area: string | null }>(
    db,
    sql`${teamCte(me)} select c.id::int as "customerId", c.name, c.code as "customerCode", c.city, a.name as area, (c.active and ${seen(me)}) as opens,
        (select hp.name from seat s join seat_holder h on h.seat_id = s.id and h.kind = 'holder'
            and h.starts_on <= (now() at time zone 'Asia/Manila')::date and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
          join person hp on hp.id = h.person_id and hp.active
          where s.area_id = c.area_id and s.active order by h.starts_on desc limit 1) as holder,
        coalesce((select sum(v.net) from sale_invoice v where v.customer_id = c.id and v.status <> 'cancelled'
          and v.issued_on >= (now() at time zone 'Asia/Manila')::date - 365), 0)::float8 as sold12,
        (select count(*) from sale_invoice v where v.customer_id = c.id and v.status <> 'cancelled'
          and v.issued_on >= (now() at time zone 'Asia/Manila')::date - 365)::int as "invoices12",
        (select max(v.issued_on)::text from sale_invoice v where v.customer_id = c.id and v.status <> 'cancelled') as "lastInvoice",
        coalesce((select sum(greatest(v.total - v.paid, 0)) from sale_invoice v where v.customer_id = c.id and v.status <> 'cancelled'), 0)::float8 as owed,
        (select count(*) from customer d where d.works_at = c.id and d.kind = 'doctor' and d.active)::int as doctors,
        p.name as "joinedBy", ${iso("j.at")} as "joinedAt"
      from hospital_join j join customer c on c.id = j.customer_id left join area a on a.id = c.area_id join person p on p.id = j.by_person
      where j.registry_code = ${hospital.code} and j.ended_at is null`,
  );
  const history = await rows<HospitalCard["history"][number]>(
    db,
    sql`select c.name as customer, p.name as by, ${iso("j.at")} as at, ${iso("j.ended_at")} as "endedAt", e.name as "endedBy"
      from hospital_join j join customer c on c.id = j.customer_id join person p on p.id = j.by_person left join person e on e.id = j.ended_by
      where j.registry_code = ${hospital.code} order by j.at desc, j.id desc`,
  );
  return {
    code: hospital.code,
    ours: ours ? (({ area, ...one }) => ({ ...one, hq: area ? hqOf(area, one.holder) : null }))(ours) : null,
    history,
    before: hospitalBefore(hospital.code),
    can: { join: await mayJoin(db, me, hospital.town) },
  };
}

/** Our hospital customers a person may join to a registry hospital: by the name they type. */
export async function hospitalChoices(db: Database, me: Me, code: string, typed: string): Promise<HospitalChoice[]> {
  const hospital = hospitalOrRefuse(code);
  if (!(await mayJoin(db, me, hospital.town))) throw new Refusal(403, "not_allowed", "Only the CEO, Management, the Admin or this place's division head joins hospitals.");
  const words = typed.trim();
  if (words.length < 2) return [];
  return rows<HospitalChoice>(
    db,
    sql`select c.id::int as id, c.name, c.code, c.city,
        (select j.registry_code from hospital_join j where j.customer_id = c.id and j.ended_at is null) as "joinedTo"
      from customer c where c.kind = 'hospital' and c.active
        and (c.name ilike ${`%${words}%`} or c.code ilike ${`%${words}%`})
      order by c.name limit 20`,
  );
}

/** Joins a registry hospital to our customer, or takes the join off (`customerId` null). */
export async function joinHospital(db: Database, me: Me, code: string, customerId: number | null): Promise<void> {
  const hospital = hospitalOrRefuse(code);
  if (!(await mayJoin(db, me, hospital.town))) throw new Refusal(403, "not_allowed", "Only the CEO, Management, the Admin or this place's division head joins hospitals.");
  if (customerId !== null) {
    const [customer] = await rows<{ kind: string; joined: string | null }>(
      db,
      sql`select c.kind, (select j.registry_code from hospital_join j where j.customer_id = c.id and j.ended_at is null) as joined
        from customer c where c.id = ${customerId} and c.active`,
    );
    if (!customer || customer.kind !== "hospital") throw new Refusal(400, "invalid", "Pick one of our hospital customers.", "customerId");
    if (customer.joined && customer.joined !== hospital.code) {
      const other = hospitalByCode(customer.joined);
      throw new Refusal(409, "taken", `That customer is already joined to ${other?.name ?? customer.joined}: take it off there first.`, "customerId");
    }
  }
  await db.transaction(async (tx) => {
    const [open] = await rows<{ customer: number }>(
      tx,
      sql`select customer_id::int as customer from hospital_join where registry_code = ${hospital.code} and ended_at is null for update`,
    );
    if ((open?.customer ?? null) === customerId) return;
    await tx.execute(sql`update hospital_join set ended_at = now(), ended_by = ${me.id} where registry_code = ${hospital.code} and ended_at is null`);
    if (customerId !== null)
      await tx.execute(sql`insert into hospital_join (registry_code, customer_id, by_person) values (${hospital.code}, ${customerId}, ${me.id})`);
  });
}
