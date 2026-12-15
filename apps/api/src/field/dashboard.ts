// Field's Dashboard (PLAN 50, 14 Dec 2026): the field's four KPIs this month (calls a field day,
// coverage and frequency, tour plan kept, sales from their area), read as the Field work card reads
// them (scores/service.ts fieldKpis), the day's route, who on their list isn't seen yet this month,
// and the samples in hand. A lead or head sees each field person under them side by side (capped:
// one small reading each, so a big team costs at most TEAM_SHOWN readings).

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { allow } from "../http";
import { todayManila } from "../inventory/rules";
import { team } from "../customers/service";
import { FIELD, scoreOf } from "../scores/recipes";
import { fieldKpis } from "../scores/service";
import type { FieldDashboard, FieldKpi, Me } from "../types";
import { askedToSee } from "./visits";

export const FIELD_ROLES: Me["role"][] = ["medrep", "team_lead", "manager"];
/** Who sees the team's field people side by side: leads and heads. */
const TEAM_VIEW: Partial<Record<Me["role"], true>> = { team_lead: true, manager: true };
const TEAM_SHOWN = 40;
const STOPS_SHOWN = 12;
const NOT_SEEN_SHOWN = 8;
const TO_VISIT_SHOWN = 60;

async function cardFor(db: Database, personId: number, month: string, upTo: string) {
  const measured = await fieldKpis(db, personId, month, upTo);
  const scored = scoreOf(FIELD, measured.values);
  const kpis: FieldKpi[] = scored.kpis.map((one) => ({
    key: one.key,
    label: one.label,
    value: one.value,
    unit: one.unit === "count" ? "count" : "%",
    weight: one.weight,
    points: one.points,
    note: measured.notes[one.key] ?? "",
  }));
  return { kpis, total: scored.total, max: scored.max, active: measured.active };
}

export async function fieldDashboard(db: Database, me: Me): Promise<FieldDashboard> {
  allow(me, FIELD_ROLES, "open Field's dashboard");
  const today = todayManila();
  const month = today.slice(0, 7);
  const first = `${month}-01`;

  const card = await cardFor(db, me.id, month, today);
  const lead = TEAM_VIEW[me.role] === true;

  const stops = await rows<{ id: number; customerId: number; customer: string; status: "planned" | "done" | "skipped" }>(
    db,
    sql`select v.id::int, v.customer_id::int as "customerId", c.name as customer, v.status
      from visit v join customer c on c.id = v.customer_id
      where v.person_id = ${me.id} and v.day = ${today}::date
      order by (v.status = 'planned') desc, v.id limit ${STOPS_SHOWN + 40}`,
  );
  const notSeen = await rows<{ id: number; name: string; asks: number; pin: string | null; total: number }>(
    db,
    sql`select a.id::int, c.name, a.asks::int, c.pin, count(*) over ()::int as total
      from ${askedToSee(sql`${me.id}`, first, today)} a join customer c on c.id = a.id
      where a.seen = 0 order by a.asks desc, c.name limit ${NOT_SEEN_SHOWN}`,
  );
  const [samples] = await rows<{ pieces: number; medicines: number }>(
    db,
    sql`select coalesce(sum(s.qty), 0)::int as pieces, count(distinct b.medicine_id)::int as medicines
      from sample_stock s join batch b on b.id = s.batch_id where s.person_id = ${me.id} and s.qty > 0`,
  );

  let teamRows: FieldDashboard["team"] = null;
  let teamMore = 0;
  if (lead) {
    const people = await rows<{ id: number; name: string; total: number }>(
      db,
      sql`${team(me)} select p.id::int, p.name, count(*) over ()::int as total
        from person p where p.id in (select id from team) and p.id <> ${me.id} and p.active
          and person_works(p.id) = 'field'
        order by p.name limit ${TEAM_SHOWN}`,
    );
    teamMore = Math.max(0, (people[0]?.total ?? 0) - people.length);
    teamRows = [];
    for (const one of people) {
      const theirs = await cardFor(db, one.id, month, today);
      const value = (key: string) => theirs.kpis.find((kpi) => kpi.key === key)?.value ?? null;
      teamRows.push({
        id: one.id,
        name: one.name,
        total: theirs.total,
        max: theirs.max,
        calls: value("calls"),
        coverage: value("coverage"),
        frequency: value("frequency"),
        tour: value("tour"),
        area: value("area"),
      });
    }
  }

  // The places to visit: the planned visits two weeks ahead, theirs and (a lead's) their field
  // people's; capped, each at its customer's pin.
  const whose = lead && teamRows?.length ? [me.id, ...teamRows.map((one) => one.id)] : [me.id];
  const toVisit = await rows<FieldDashboard["toVisit"][number]>(
    db,
    sql`select v.id::int, to_char(v.day, 'YYYY-MM-DD') as day, c.id::int as "customerId", c.name as customer, c.city, c.pin,
        p.id::int as "personId", p.name as person, case when v.made_by <> v.person_id then m.name end as "plannedBy"
      from visit v join customer c on c.id = v.customer_id join person p on p.id = v.person_id
        left join person m on m.id = v.made_by
      where v.person_id in (${sql.join(whose.map((id) => sql`${id}`), sql`, `)}) and v.status = 'planned'
        and v.day between ${today}::date and ${today}::date + 13
      order by v.day, p.name, c.name limit ${TO_VISIT_SHOWN}`,
  );

  const shown = stops.slice(0, STOPS_SHOWN);
  return {
    month,
    mine: !lead || card.active ? { kpis: card.kpis, total: card.total, max: card.max } : null,
    today: {
      day: today,
      planned: stops.filter((one) => one.status === "planned").length,
      done: stops.filter((one) => one.status === "done").length,
      skipped: stops.filter((one) => one.status === "skipped").length,
      stops: shown,
    },
    notSeen: { count: notSeen[0]?.total ?? 0, customers: notSeen.map(({ total: _total, ...one }) => one) },
    samples: samples ?? { pieces: 0, medicines: 0 },
    toVisit,
    team: teamRows,
    teamMore,
  };
}
