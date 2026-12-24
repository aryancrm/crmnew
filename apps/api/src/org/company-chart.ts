// The Company chart (docs/PLAN.md 53, Aryan, 24 Dec 2026): "one place with a proper chart where I
// drag and drop, add people, take them off, make who comes under whom, and their mail IDs and
// passwords too"; the split between HR's and the Admin's pages "didn't feel right". So the company's
// Admin does all of it here, as itself. The rules are the org chart's own (org/service.ts): this file
// only lets the Admin use them, and adds what one place needs: a person with no seat yet, many people
// at once, two people changing seats, and someone taken off brought back.
//
// HR's own pages stay as they are. Every change is in the activity log under the Admin's name.

import { sql } from "drizzle-orm";
import type { Hono, MiddlewareHandler } from "hono";
import { z } from "zod";
import { accountEvent } from "../account/events";
import { hashPassword } from "../auth/password";
import { type Database, rows } from "../db/index";
import { hrEvent } from "../hr/events";
import { checkLoginEmail, ensureRecords, personBack, setLogin } from "../hr/people";
import { allow, type Env, idParam, readBody, Refusal } from "../http";
import type { Runner } from "../inventory/service";
import { todayManila } from "../inventory/rules";
import { DIVISIONS } from "../orders/divisions";
import { ROLES } from "../people/roles";
import { areaSave, chartMap, clearAreas, closeWithSeats } from "./areas";
import type { AddedMany, ChartPerson, CompanyChart, Me, OrgLogin } from "../types";
import {
  ACCOUNT_ROLES,
  addPerson,
  addSeat,
  addUnit,
  asHr,
  change,
  closeSeat,
  closeUnit,
  endHoldingIn,
  fillSeatIn,
  freshPassword,
  inForce,
  loginDomain,
  orgTree,
  personLeaves,
  resetPassword,
  seatRow,
  TOP_ROLES,
  updateSeat,
  updateUnit,
} from "./service";

const only = (me: Me) => allow(me, ACCOUNT_ROLES, "change the company chart");
const clean = (value: string | null | undefined) => value?.trim().replace(/\s+/g, " ") || null;

/** The chart, everyone who can sign in with how they do, and who was taken off. */
export async function companyChart(db: Database, me: Me): Promise<CompanyChart> {
  only(me);
  await ensureRecords(db);
  const today = todayManila();
  const [tree, map, people] = await Promise.all([
    orgTree(db, me),
    chartMap(db),
    rows<ChartPerson>(
      db,
      sql`select p.id::int as id, p.name, p.email, p.phone, p.role, p.active, e.employee_code as "employeeCode",
          to_char(e.left_on, 'YYYY-MM-DD') as "leftOn", p.last_sign_in_at::text as "lastSignInAt",
          case when p.password_pending then 'none' when p.must_change_password then 'temporary' else 'own' end as password,
          coalesce(p.locked_until > now(), false) as locked,
          (select b.name from person b where b.id = p.reports_to and b.active) as boss,
          coalesce((select json_agg(json_build_object('id', s.id::int, 'title', s.title, 'team', u.name, 'login', s.login) order by s.lead desc, h.starts_on, h.id)
            from seat_holder h join seat s on s.id = h.seat_id and s.active join org_unit u on u.id = s.unit_id
            where h.person_id = p.id and h.kind = 'holder' and ${inForce("h", today)}), '[]'::json) as seats
        from person p left join employee e on e.person_id = p.id
        where not p.former order by p.active desc, lower(p.name)`,
    ),
  ]);
  return { ...tree, me: me.id, people, map, can: { change: true } };
}

/** Someone with no seat opens nothing but their own page until they are put in one. */
async function unseat(tx: Runner, personId: number): Promise<void> {
  await tx.execute(
    sql`update person set role = case when role in ('ceo', 'admin') then role else 'staff' end,
        title = null, channel_id = null, area_id = null, reports_to = null where id = ${personId}`,
  );
}

async function checkCode(tx: Runner, code: string, personId: number | null): Promise<void> {
  const [taken] = await rows<{ name: string }>(
    tx,
    sql`select p.name from employee e join person p on p.id = e.person_id
      where upper(e.employee_code) = ${code} and p.id <> ${personId ?? 0} and p.active`,
  );
  if (taken) throw new Refusal(409, "taken", `${code} is already ${taken.name}'s employee ID.`, "employeeCode");
}

type NewPerson = { name: string; email?: string | null; phone?: string | null; employeeCode?: string | null; seatId?: number | null };

/** A new person with their login: on a vacant seat, or waiting with none. The one-time password is
 *  answered once. */
export async function chartAdd(db: Database, me: Me, input: NewPerson): Promise<OrgLogin> {
  only(me);
  const name = clean(input.name);
  if (!name) throw new Refusal(400, "invalid", "Type their name.", "name");
  if (!clean(input.email)) throw new Refusal(400, "invalid", "Type the email they sign in with.", "email");
  if (input.seatId) {
    const seatId = input.seatId;
    const email = await asField("email", () => db.transaction((tx) => checkLoginEmail(tx, input.email, null, seatId)));
    const made = await addPerson(db, asHr(me), { name, email, phone: input.phone, employeeCode: input.employeeCode, seatId }, async (tx, one) => {
      await accountEvent(tx, one.personId, me.id, "password_given", "Login made by the Admin on the Company chart");
      await hrEvent(tx, one.personId, me.id, "joined", `Added on the Company chart, signing in as ${email}`);
    });
    return { ...made, login: email };
  }
  const password = freshPassword();
  const hash = await hashPassword(password);
  return db.transaction(async (tx) => {
    const email = await asField("email", () => checkLoginEmail(tx, input.email, null, null));
    const code = clean(input.employeeCode)?.toUpperCase() ?? null;
    if (code) await checkCode(tx, code, null);
    const [made] = await rows<{ id: number }>(
      tx,
      sql`insert into person (name, email, phone, role, password_hash, must_change_password)
        values (${name}, ${email}, ${clean(input.phone)}, 'staff', ${hash}, true) returning id::int as id`,
    );
    const personId = made?.id as number;
    await tx.execute(
      sql`insert into employee (person_id, hire_date, mobile, employee_code, created_by)
        values (${personId}, ${todayManila()}::date, ${clean(input.phone)}, ${code}, ${me.id})`,
    );
    await accountEvent(tx, personId, me.id, "password_given", "Login made by the Admin on the Company chart");
    await hrEvent(tx, personId, me.id, "joined", `Added on the Company chart with no seat yet, signing in as ${email}`);
    return { personId, seatId: null, login: email, email, password };
  });
}

/** checkLoginEmail names HR's box ("loginEmail"); this page's is "email". */
async function asField<T>(field: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof Refusal && error.field === "loginEmail") throw new Refusal(error.status, error.code, error.message, field);
    throw error;
  }
}


/** Many at once, a line each. Each line stands alone: a wrong one says why and the others are made. */
export async function chartAddMany(
  db: Database,
  me: Me,
  people: (Omit<NewPerson, "seatId"> & { seat?: string | null })[],
): Promise<AddedMany[]> {
  only(me);
  const out: AddedMany[] = [];
  for (const [index, one] of people.entries()) {
    const said = { row: index + 1, name: one.name.trim() };
    try {
      const seat = clean(one.seat)?.toLowerCase().split("@")[0] ?? null;
      let seatId: number | null = null;
      if (seat) {
        const [found] = await rows<{ id: number }>(db, sql`select id::int as id from seat where active and lower(login) = ${seat}`);
        if (!found) throw new Refusal(404, "not_found", `There is no seat "${one.seat}".`);
        seatId = found.id;
      }
      const made = await chartAdd(db, me, { ...one, seatId });
      out.push({ ...said, login: made.login, password: made.password, problem: null });
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      out.push({ ...said, login: null, password: null, problem: error.message });
    }
  }
  return out;
}

/**
 * A person onto a seat, or off every seat (`seatId` null). A seat someone sits in is refused unless
 * `replace`: then that person takes the mover's old seat ("swap"), or waits with no seat.
 */
export async function chartMove(db: Database, me: Me, personId: number, input: Move): Promise<void> {
  only(me);
  await change(db, (tx, today) => moveIn(tx, asHr(me), personId, input, today));
}

export type Move = {
  seatId: number | null;
  /** The seat they are moved from: with two seats, the other one stays theirs. */
  fromSeatId?: number | null;
  /** They keep every seat they have, and take this one too. */
  also?: boolean;
  replace?: "swap" | "off" | null;
};

/** chartMove's work, inside a change already open. */
export async function moveIn(tx: Runner, hr: Me, personId: number, input: Move, today: string): Promise<void> {
  const [person] = await rows<{ name: string; role: string }>(
    tx,
    sql`select name, role from person where id = ${personId} and active and not former for update`,
  );
  if (!person) throw new Refusal(404, "not_found", "That person isn't working here any more.");
  const held = await rows<{ id: number; seatId: number }>(
    tx,
    sql`select h.id::int as id, h.seat_id::int as "seatId" from seat_holder h join seat s on s.id = h.seat_id
      where h.person_id = ${personId} and h.kind = 'holder' and ${inForce("h", today)} order by s.lead desc, h.starts_on, h.id`,
  );
  const from = input.fromSeatId ? held.find((one) => one.seatId === input.fromSeatId) : undefined;
  if (input.fromSeatId && !from) throw new Refusal(409, "moved", `${person.name} isn't in that seat any more. Open the page again.`);
  if (input.seatId === null) {
    for (const one of from ? [from] : held) await endHoldingIn(tx, hr, one.id, "Taken off the seat on the Company chart", today);
    await seatless(tx, personId, today);
    return;
  }
  // With two seats, only the one they are moved from is left.
  const take = async (seatId: number) => {
    if (from && held.length > 1 && !input.also) {
      await endHoldingIn(tx, hr, from.id, "Moved on the Company chart", today);
      await fillSeatIn(tx, hr, seatId, { personId, keepOther: true }, today);
    } else await fillSeatIn(tx, hr, seatId, { personId, keepOther: Boolean(input.also && held.length) }, today);
  };
  const seat = await seatRow(tx, input.seatId, today);
  if (seat.holderId === personId) return;
  if (!seat.holderId) return await take(seat.id);

  if (!input.replace) throw new Refusal(409, "taken", `${seat.holder} sits there.`, "seatId");
  const holderId = seat.holderId;
  const back = input.replace === "swap" ? (from ?? held[0])?.seatId : undefined;
  if (input.replace === "swap" && !back) throw new Refusal(409, "invalid", `${person.name} has no seat to swap.`);
  await emptySeat(tx, hr, seat.id, `${person.name} took the seat`, today, Boolean(back));
  await take(seat.id);
  if (back) await fillSeatIn(tx, hr, back, { personId: holderId, keepOther: true }, today);
}

/** Whoever sits in a seat leaves it, keeping any other seat they have. */
export async function emptySeat(tx: Runner, hr: Me, seatId: number, reason: string, today: string, goesOn = false): Promise<void> {
  const [sits] = await rows<{ id: number; personId: number; name: string; role: string }>(
    tx,
    sql`select h.id::int as id, p.id::int as "personId", p.name, p.role from seat_holder h join person p on p.id = h.person_id and p.active
      where h.seat_id = ${seatId} and h.kind = 'holder' and ${inForce("h", today)}`,
  );
  if (!sits) return;
  if ((TOP_ROLES as readonly string[]).includes(sits.role))
    throw new Refusal(403, "not_allowed", `${sits.name}'s seat isn't given to someone else here.`, "seatId");
  await endHoldingIn(tx, hr, sits.id, reason, today);
  if (!goesOn) await seatless(tx, sits.personId, today);
}

async function seatless(tx: Runner, personId: number, today: string): Promise<void> {
  const [still] = await rows(tx, sql`select 1 from seat_holder h where h.person_id = ${personId} and h.kind = 'holder' and ${inForce("h", today)} limit 1`);
  if (!still) await unseat(tx, personId);
}

/** Their name, phone and employee ID. */
export async function chartPerson(
  db: Database,
  me: Me,
  personId: number,
  input: { name?: string; phone?: string | null; employeeCode?: string | null },
): Promise<void> {
  only(me);
  await ensureRecords(db);
  await db.transaction(async (tx) => {
    const [person] = await rows<{ name: string; phone: string | null; code: string | null }>(
      tx,
      sql`select p.name, p.phone, e.employee_code as code from person p join employee e on e.person_id = p.id where p.id = ${personId} and p.active for update of p`,
    );
    if (!person) throw new Refusal(404, "not_found", "That person isn't working here any more.");
    const name = input.name === undefined ? person.name : clean(input.name);
    if (!name) throw new Refusal(400, "invalid", "Type their name.", "name");
    const phone = input.phone === undefined ? person.phone : clean(input.phone);
    const code = input.employeeCode === undefined ? person.code : (clean(input.employeeCode)?.toUpperCase() ?? null);
    if (code && code !== person.code) await checkCode(tx, code, personId);
    // The parts of the name (HR's boxes) are read again from the name typed here.
    await tx.execute(
      sql`update person set name = ${name}, phone = ${phone} ${name === person.name ? sql`` : sql`, first_name = null, middle_name = null, last_name = null, name_suffix = null`} where id = ${personId}`,
    );
    await tx.execute(sql`update employee set employee_code = ${code}, mobile = ${phone}, updated_at = now(), updated_by = ${me.id} where person_id = ${personId}`);
    const changes = [
      { field: "name", label: "Name", from: person.name, to: name, hidden: false },
      { field: "mobile", label: "Mobile", from: person.phone, to: phone, hidden: false },
      { field: "employeeCode", label: "Employee ID", from: person.code, to: code, hidden: false },
    ].filter((one) => one.from !== one.to);
    if (changes.length) await hrEvent(tx, personId, me.id, "record", "Changed on the Company chart", changes);
  });
}

/** Back at work, with no seat yet and a one-time password. */
export async function chartBack(db: Database, me: Me, personId: number): Promise<OrgLogin> {
  only(me);
  const [person] = await rows(db, sql`select 1 from person where id = ${personId} and not former`);
  if (!person) throw new Refusal(404, "not_found", "No such person.");
  await personBack(db, asHr(me), personId);
  await change(db, async (tx, today) => {
    // Taken off today, their old seat was theirs to the end of the day: it isn't any more.
    await tx.execute(
      sql`update seat_holder set ends_on = greatest(${today}::date - 1, starts_on - 1) where person_id = ${personId} and (ends_on is null or ends_on >= ${today}::date)`,
    );
    await unseat(tx, personId);
  });
  return resetPassword(db, me, personId);
}

const text = (max: number) => z.string().trim().max(max, `Keep it under ${max} characters.`);
const id = (message: string) => z.number({ error: message }).int(message).positive(message);
const person = { name: text(120), email: text(200).nullish(), phone: text(30).nullish(), employeeCode: text(40).nullish() };
const seatFields = {
  unitId: id("Pick the team."),
  title: text(80).min(1, "Name the job (its title)."),
  module: z.enum(ROLES, { error: "Pick the work this seat does." }),
  works: z.enum(["office", "field"]).nullable().optional(),
  lead: z.boolean().optional(),
  reportsToSeatId: id("Pick the seat it reports to.").nullable().optional(),
};
const sitter = z.object({ id: id("Pick the person."), keep: z.boolean().optional() }).nullable().optional();
const areaInput = z.object({
  division: z.union([
    z.object({ id: id("Pick the division.") }),
    z.object({ name: text(80).min(1, "Name the division."), sellsLike: z.enum(DIVISIONS, { error: "Pick how its orders work." }) }),
  ]),
  team: z.union([z.object({ id: id("Pick the team.") }), z.object({ name: text(80).min(1, "Name the team.") })]).nullable().optional(),
  hq: z
    .union([
      z.object({ seatId: id("Pick the headquarter."), name: text(60).min(1, "Name the headquarter.").optional() }),
      z.object({ name: text(60).min(1, "Name the headquarter."), office: z.boolean().optional() }),
    ])
    .nullable()
    .optional(),
  head: sitter,
  lead: sitter,
  person: sitter,
  places: z.array(z.string().regex(/^\d{10}$/)).max(400, "At most 400 places at a time.").optional(),
  inside: z.boolean().optional(),
});
const unitFields = { name: text(80).min(1, "Name the team."), parentId: id("Pick where it sits.") };

export function companyChartRoutes(app: Hono<Env>, db: Database, signedIn: MiddlewareHandler<Env>): void {
  app.use("/api/company-chart", signedIn);
  app.use("/api/company-chart/*", signedIn);
  app.get("/api/company-chart", async (c) => c.json(await companyChart(db, c.get("me"))));
  app.post("/api/company-chart/people", async (c) =>
    c.json(await chartAdd(db, c.get("me"), await readBody(c, z.object({ ...person, seatId: id("Pick the seat.").nullish() }))), 201),
  );
  app.post("/api/company-chart/people/many", async (c) => {
    const input = await readBody(
      c,
      z.object({ people: z.array(z.object({ ...person, seat: text(120).nullish() })).min(1, "Paste at least one person.").max(200, "At most 200 at a time.") }),
    );
    return c.json({ rows: await chartAddMany(db, c.get("me"), input.people) });
  });
  app.patch("/api/company-chart/people/:id", async (c) => {
    await chartPerson(db, c.get("me"), idParam(c), await readBody(c, z.object(person).omit({ email: true }).partial()));
    return c.json({ ok: true });
  });
  app.post("/api/company-chart/people/:id/move", async (c) => {
    const input = await readBody(c, z.object({ seatId: id("Pick the seat.").nullable(), fromSeatId: id("Pick the seat.").nullish(), also: z.boolean().optional(), replace: z.enum(["swap", "off"]).nullish() }));
    await chartMove(db, c.get("me"), idParam(c), input);
    return c.json({ ok: true });
  });
  app.post("/api/company-chart/people/:id/email", async (c) => {
    only(c.get("me"));
    const input = await readBody(c, z.object({ email: text(200) }));
    return c.json(await asField("email", () => setLogin(db, c.get("me"), idParam(c), { email: input.email })));
  });
  app.post("/api/company-chart/people/:id/password", async (c) => c.json(await resetPassword(db, c.get("me"), idParam(c))));
  app.post("/api/company-chart/people/:id/remove", async (c) => {
    only(c.get("me"));
    const input = await readBody(c, z.object({ reason: text(200).nullish() }));
    return c.json(await personLeaves(db, asHr(c.get("me")), idParam(c), { reason: input.reason ?? "Taken off the Company chart" }));
  });
  app.post("/api/company-chart/people/:id/back", async (c) => c.json(await chartBack(db, c.get("me"), idParam(c))));

  app.post("/api/company-chart/seats", async (c) => {
    only(c.get("me"));
    return c.json(await addSeat(db, asHr(c.get("me")), await readBody(c, z.object(seatFields))), 201);
  });
  app.patch("/api/company-chart/seats/:id", async (c) => {
    only(c.get("me"));
    await updateSeat(db, asHr(c.get("me")), idParam(c), await readBody(c, z.object(seatFields).partial()));
    return c.json({ ok: true });
  });
  app.post("/api/company-chart/seats/:id/close", async (c) => {
    only(c.get("me"));
    await closeSeat(db, asHr(c.get("me")), idParam(c));
    return c.json({ ok: true });
  });
  app.post("/api/company-chart/units", async (c) => {
    only(c.get("me"));
    const input = await readBody(c, z.object({ ...unitFields, kind: z.enum(["business", "line", "team", "department"], { error: "Pick what kind of box it is." }) }));
    return c.json(await addUnit(db, asHr(c.get("me")), input), 201);
  });
  app.patch("/api/company-chart/units/:id", async (c) => {
    only(c.get("me"));
    await updateUnit(db, asHr(c.get("me")), idParam(c), await readBody(c, z.object(unitFields).partial()));
    return c.json({ ok: true });
  });
  app.post("/api/company-chart/units/:id/close", async (c) => {
    only(c.get("me"));
    // `all`: with the empty seats and teams inside it; else only an empty box goes.
    const { all } = await readBody(c, z.object({ all: z.boolean().optional() }));
    if (all) await closeWithSeats(db, asHr(c.get("me")), idParam(c));
    else await closeUnit(db, asHr(c.get("me")), idParam(c));
    return c.json({ ok: true });
  });
  // Divisions, headquarters and their places (docs/PLAN.md 54).
  app.post("/api/company-chart/areas", async (c) => {
    only(c.get("me"));
    return c.json(await areaSave(db, asHr(c.get("me")), await readBody(c, areaInput)));
  });
  app.post("/api/company-chart/areas/clear", async (c) => {
    only(c.get("me"));
    const { unitId } = await readBody(c, z.object({ unitId: id("Pick the division.").nullish() }));
    return c.json(await clearAreas(db, asHr(c.get("me")), unitId ?? null));
  });
}
