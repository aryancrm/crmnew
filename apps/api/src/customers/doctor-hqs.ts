// A doctor's HQs (Aryan, 30 Nov: the HQ is the base). A doctor belongs to the HQ he sits in (his
// own, customer.area_id) and may sit in more (customer_hq): every order through him counts for the
// person who holds the seat of the HQ he sat in for that order, whichever MedRep takes it; the
// Online desk keeps its own sales (migration 0180's order_seat()). Management and the Admin give a
// doctor another HQ or take one off, as they move a customer's own HQ.

import { sql } from "drizzle-orm";
import { rows } from "../db/index";
import { allow, Refusal } from "../http";
import type { Runner } from "../inventory/service";
import { hqOf } from "../team/hq-name";
import type { DoctorHq, Me } from "../types";

/** A doctor's HQs: his own first, then the others in the order they were given; each with who holds
 *  its seat today (nobody when it is vacant). */
export async function doctorHqs(db: Runner, doctorId: number): Promise<DoctorHq[]> {
  const found = await rows<{ areaId: number; area: string; own: boolean; holder: string | null; holderId: number | null }>(
    db,
    sql`select x.area_id::int as "areaId", a.name as area, x.own, hp.name as holder, hp.id::int as "holderId"
      from (
        select c.area_id, true as own, 0 as n from customer c where c.id = ${doctorId} and c.area_id is not null
        union all
        select q.area_id, false, q.id from customer_hq q join customer c on c.id = q.customer_id
          where q.customer_id = ${doctorId} and q.active and q.area_id is distinct from c.area_id
      ) x join area a on a.id = x.area_id
      left join lateral (select p.id, p.name from seat s join seat_holder h on h.seat_id = s.id and h.kind = 'holder'
            and h.starts_on <= (now() at time zone 'Asia/Manila')::date
            and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
          join person p on p.id = h.person_id and p.active
          where s.area_id = x.area_id and s.active order by h.starts_on desc, h.id desc limit 1) hp on true
      order by x.own desc, x.n`,
  );
  return found.map((one) => ({ ...one, hq: hqOf(one.area, one.holder) }));
}

/** The HQ an order through this doctor counts for: the one asked (it must be his), else the
 *  placer's own HQ when it is one of his, else his own. Null when he has none (the rules as before). */
export async function orderDoctorHq(
  db: Runner,
  doctorId: number,
  asked: number | null | undefined,
  placerAreaId: number | null,
): Promise<number | null> {
  const hqs = await doctorHqs(db, doctorId);
  if (asked) {
    if (!hqs.some((one) => one.areaId === asked))
      throw new Refusal(400, "invalid", "Pick one of the doctor's HQs: where he saw the patient.", "doctorAreaId");
    return asked;
  }
  if (hqs.length === 0) return null;
  return (hqs.find((one) => one.areaId === placerAreaId) ?? hqs[0])?.areaId ?? null;
}

/** Gives a doctor another HQ, or takes one off (Management, the Admin). */
export async function setDoctorHq(db: Runner, me: Me, doctorId: number, areaId: number, on: boolean): Promise<DoctorHq[]> {
  allow(me, ["management", "admin"], "change a doctor's HQs");
  const [doctor] = await rows<{ kind: string; areaId: number | null }>(
    db,
    sql`select kind, area_id::int as "areaId" from customer where id = ${doctorId} and active`,
  );
  if (!doctor) throw new Refusal(404, "not_found", "That customer doesn't exist.");
  if (doctor.kind !== "doctor") throw new Refusal(400, "invalid", "Only a doctor sits in more than one HQ.");
  if (doctor.areaId === areaId)
    throw new Refusal(400, "invalid", "That is already his own HQ. Change his own HQ in Edit details.", "areaId");
  const [area] = await rows<{ id: number }>(
    db,
    sql`select a.id::int as id from area a where a.id = ${areaId} and exists (select 1 from seat s where s.area_id = a.id and s.active)`,
  );
  if (!area) throw new Refusal(400, "invalid", "Pick an HQ that has a seat.", "areaId");
  await db.execute(
    sql`insert into customer_hq (customer_id, area_id, by_person, active) values (${doctorId}, ${areaId}, ${me.id}, ${on})
      on conflict (customer_id, area_id) do update set active = ${on}, by_person = ${me.id}, at = now()`,
  );
  return doctorHqs(db, doctorId);
}

/** Every HQ a doctor may sit in: the areas a seat holds, each named as people say it. */
export async function hqChoices(db: Runner): Promise<{ areaId: number; hq: string }[]> {
  const found = await rows<{ areaId: number; area: string; holder: string | null }>(
    db,
    sql`select distinct on (a.id) a.id::int as "areaId", a.name as area, p.name as holder
      from area a join seat s on s.area_id = a.id and s.active
        left join seat_holder h on h.seat_id = s.id and h.kind = 'holder'
          and h.starts_on <= (now() at time zone 'Asia/Manila')::date
          and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
        left join person p on p.id = h.person_id
      order by a.id, h.starts_on desc nulls last`,
  );
  return found
    .map((one) => ({ areaId: one.areaId, hq: `${hqOf(one.area, one.holder)}${one.holder ? ` · ${one.holder}` : " · vacant"}` }))
    .sort((a, b) => a.hq.localeCompare(b.hq));
}
