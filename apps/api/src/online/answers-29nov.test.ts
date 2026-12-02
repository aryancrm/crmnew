// Aryan's answers of 29 Nov morning, the Online desk's and the cases' part:
// 1. A head or a team lead reads (read only) every case of the people under them: the Online desk's
//    cases and the guarantee-letter (PAP) cases; the head's Online desk tab rows open them.
// 2. An enquiry the desk hands to PAP still counts as the desk's enquiry ("PAP is only a way orders
//    come"): the desk's list, the HQ's month, the CEO's "Enquiries this month"; PAP's own cases
//    (a MedRep's referral) stay apart, with a list that holds just them.
// 3. A case typed by hand and left at New counts on the desk's "waiting" figure and is in the list
//    it opens (the coach's, the HQ's and the CEO's waiting too).
// 4. The Admin is not offered as an owner of the desk's enquiries; a case the Admin owns keeps it.
// And, in the CEO's overview, W4's answers: work from home isn't "not in", a desk's start counts
// only today's, the week runs Monday to Saturday without the holidays.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedB2cTeam } from "../b2c/seed";
import { todayManila } from "../inventory/rules";
import { seedDemoTeam, seedPapRep } from "../orders/seed-team";
import { seedRxTeam } from "../rx/seed";
import { seedDemo } from "../seed";
import { glanceState } from "../overview/company";
import type { AttendanceDay, B2cDay, B2cTeam, ChatThread, CompanyGlance, HqOnline, LeadCase, LeadDesk, Me, TeamOnlineMonth } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const people: Record<string, Me> = {};
const month = todayManila().slice(0, 7);

const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });
const read = async <T>(who: string, path: string): Promise<T> => {
  const response = await get(who, path);
  expect(response.status, `${who} ${path}`).toBe(200);
  return (await response.json()) as T;
};
const post = (who: string, path: string, body: unknown = {}) =>
  app.request(path, {
    method: "POST",
    headers: { cookie: cookies[who] as string, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
const made = async (response: Response) => {
  expect(response.status, await response.clone().text()).toBe(200);
  return ((await response.json()) as { id: number }).id;
};
const ids = (desk: LeadDesk) => desk.cards.map((card) => card.id);

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedDemoTeam(db, PASSWORD);
  expect(await seedRxTeam(db, PASSWORD)).toBe(true);
  expect(await seedPapRep(db, PASSWORD)).toBe(true);
  expect(await seedB2cTeam(db, PASSWORD)).toBe(true);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["rosa", "lara", "daniel", "mae", "jane", "joy", "kim", "paula", "naresh", "admin"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    expect(response.status, name).toBe(200);
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
    people[name] = ((await response.json()) as { me: Me }).me;
  }
});

describe("a head or a team lead reads every case of the people under them", () => {
  it("opens the Online desk's and the guarantee-letter cases of their people, read only, and nobody else gains one", async () => {
    // Mae works the Online desk under Lara (MD Telesales' lead), who is under Rosa (the head).
    expect(people.mae?.role).toBe("online");
    expect(people.lara?.role).toBe("team_lead");
    expect(people.rosa?.role).toBe("manager");
    const [chain] = await rows<{ under: boolean }>(
      db,
      sql`with recursive team as (select id from person where id = ${people.lara?.id as number}
          union all select p.id from person p join team t on p.reports_to = t.id)
        select ${people.mae?.id as number} in (select id from team) as under`,
    );
    expect(chain?.under).toBe(true);

    const enquiry = await made(await post("mae", "/api/leads", { source: "phone", name: "Lead Reads Desk Patient" }));
    for (const lead of ["rosa", "lara"]) {
      const opened = await read<LeadCase>(lead, `/api/leads/${enquiry}`);
      expect(opened.lead.id).toBe(enquiry);
      // Read only: the desk works it.
      expect(opened.can.work).toBe(false);
      expect(opened.can.placeOrder).toBe(false);
      expect((await post(lead, `/api/leads/${enquiry}/note`, { message: "Looking" })).status).toBe(403);
      expect((await post(lead, `/api/leads/${enquiry}/lost`, { reason: "No" })).status).toBe(403);
    }
    // A team lead over other people, a MedRep, PAP: not theirs.
    expect((await get("daniel", `/api/leads/${enquiry}`)).status).toBe(403);
    expect((await get("joy", `/api/leads/${enquiry}`)).status).toBe(403);
    expect((await get("paula", `/api/leads/${enquiry}`)).status).toBe(404);
    // The desk still works it.
    expect((await read<LeadCase>("mae", `/api/leads/${enquiry}`)).can.work).toBe(true);

    // Its conversation reads with the case: a head opens his people's chat, and can't answer it.
    const [chat] = await rows<{ id: number }>(db, sql`select id::int as id from lead where name = 'Rosario Lim'`);
    const thread = await read<ChatThread>("rosa", `/api/leads/${chat?.id}/thread`);
    expect(thread.can.reply).toBe(false);
    expect((await get("daniel", `/api/leads/${chat?.id}/thread`)).status).toBe(403);

    // A guarantee-letter case one of the team lead's people handed to PAP: she reads it now, as the
    // head does (decision 5); before, only the cases she handed herself.
    const handed = await made(await post("kim", "/api/leads/hand-to-pap", { name: "Lead Reads Letter Patient", agency: "pcso" }));
    const letter = await read<LeadCase>("lara", `/api/leads/${handed}`);
    expect(letter.can.work).toBe(false);
    expect(ids(await read<LeadDesk>("lara", "/api/leads?desk=pap&queue=all"))).toContain(handed);
    expect(ids(await read<LeadDesk>("rosa", "/api/leads?desk=pap&queue=all"))).toContain(handed);
    expect((await get("daniel", `/api/leads/${handed}`)).status).toBe(403);
    expect(ids(await read<LeadDesk>("daniel", "/api/leads?desk=pap&queue=all"))).not.toContain(handed);
    // A MedRep still reads only her own.
    expect((await get("joy", `/api/leads/${handed}`)).status).toBe(403);

    // The head's Online desk tab: each of his people's rows opens the case now.
    const tab = await read<TeamOnlineMonth>("rosa", "/api/team/online-month");
    const row = tab.cases.find((one) => one.id === enquiry);
    expect(row?.canOpen).toBe(true);
    expect(tab.cases.every((one) => one.canOpen)).toBe(true);
  });
});

describe("an enquiry the desk hands to PAP is still the desk's", () => {
  it("counts on the desk's list, the HQ's month and the CEO's enquiries, each the list it opens; PAP's own cases apart", async () => {
    const before = await read<CompanyGlance>("naresh", "/api/ceo/company");
    const [seat] = await rows<{ id: number }>(
      db,
      sql`select seat_id::int as id from seat_holder where person_id = ${people.mae?.id as number} and kind = 'holder' and ends_on is null limit 1`,
    );
    const hqBefore = await read<HqOnline>("rosa", `/api/headquarters/${seat?.id}/online`);

    // Mae's enquiry turns guarantee letter: PAP works it, it came from her.
    const letter = await made(await post("mae", "/api/leads", { source: "messenger", name: "Desk To PAP Patient", road: "gl", agency: "pcso" }));
    const [moved] = await rows<{ desk: string; origin: number }>(
      db,
      sql`select desk, origin_person_id::int as origin from lead where id = ${letter}`,
    );
    expect(moved).toEqual({ desk: "pap", origin: people.mae?.id });
    // A MedRep's patient handed to PAP: PAP's own referral, not the desk's.
    const [doctor] = await rows<{ id: number }>(
      db,
      sql`select id::int as id from customer where kind = 'doctor' and area_id = (select area_id from person where id = ${people.joy?.id as number}) order by id limit 1`,
    );
    const referral = await made(await post("joy", "/api/leads/hand-to-pap", { name: "Referral Not Desk", agency: "dswd", doctorId: doctor?.id }));

    // The desk's list holds it (with PAP), "mine" for Mae; not waiting on the desk's word.
    const all = await read<LeadDesk>("mae", "/api/leads?queue=all");
    const card = all.cards.find((one) => one.id === letter);
    expect(card?.desk).toBe("pap");
    expect(ids(all)).not.toContain(referral);
    expect(ids(await read<LeadDesk>("mae", "/api/leads?queue=all&who=mine"))).toContain(letter);
    expect(ids(await read<LeadDesk>("mae", "/api/leads?queue=attention"))).not.toContain(letter);
    // The desk reads it (PAP works it): Mae who handed it, and the desk's other agent.
    expect((await read<LeadCase>("mae", `/api/leads/${letter}`)).can.work).toBe(false);
    if (people.jane?.role === "online") expect((await read<LeadCase>("jane", `/api/leads/${letter}`)).can.work).toBe(false);
    expect((await read<LeadCase>("paula", `/api/leads/${letter}`)).can.work).toBe(true);
    // The desk can't read PAP's own referral.
    expect((await get("mae", `/api/leads/${referral}`)).status).toBe(404);

    // The CEO's "Enquiries this month" counts it, and equals the list it opens; PAP's cases apart
    // count the referral, not the desk's, and equal theirs.
    const after = await read<CompanyGlance>("naresh", "/api/ceo/company");
    expect(after.enquiries.month).toBe(before.enquiries.month + 1);
    expect(after.enquiries.pap).toBe((before.enquiries.pap ?? 0) + 1);
    const opened = await read<LeadDesk>("naresh", `/api/leads?queue=all&month=${month}`);
    expect(opened.total).toBe(after.enquiries.month);
    expect(ids(opened)).toContain(letter);
    const apart = await read<LeadDesk>("naresh", `/api/leads?desk=pap&queue=all&only=apart&month=${month}`);
    expect(apart.total).toBe(after.enquiries.pap);
    expect(ids(apart)).toContain(referral);
    expect(ids(apart)).not.toContain(letter);
    // Still every PAP case on PAP's own list.
    expect(ids(await read<LeadDesk>("paula", "/api/leads?desk=pap&queue=all"))).toEqual(expect.arrayContaining([letter, referral]));

    // Mae's Online desk HQ counts it for her, in its cases.
    const hq = await read<HqOnline>("rosa", `/api/headquarters/${seat?.id}/online`);
    expect(hq.cases).toBe(hqBefore.cases + 1);
    expect(hq.latest.map((one) => one.id)).toContain(letter);
    expect(hq.latest.map((one) => one.id)).not.toContain(referral);
  });
});

describe("a case typed by hand and left at New waits for the desk's answer", () => {
  it("counts on the desk's waiting figures and is in the list they open, until it is started", async () => {
    const before = await read<B2cDay>("mae", "/api/b2c/day");
    const coachBefore = await read<B2cTeam>("lara", "/api/b2c/team");
    const ceoBefore = await read<CompanyGlance>("naresh", "/api/ceo/company");
    const typed = await made(await post("mae", "/api/leads", { source: "walk_in", name: "Typed New Patient", request: "AmloGet 10 mg × 30" }));
    // One typed for nobody yet: it waits for the desk too (hers or nobody's). The Admin types none as
    // itself (PLAN 35): the desk's lead leaves it unassigned.
    expect((await post("admin", "/api/leads", { source: "phone", name: "Typed By Admin" })).status).toBe(403);
    const nobodys = await made(await post("jane", "/api/leads", { source: "phone", name: "Typed Nobody Patient", assignedTo: null }));

    const day = await read<B2cDay>("mae", "/api/b2c/day");
    const waiting = day.pulse.find((one) => one.key === "waiting");
    expect(Number(waiting?.value)).toBe(Number(before.pulse.find((one) => one.key === "waiting")?.value) + 2);
    const row = day.waiting.find((one) => one.leadId === typed);
    expect(row).toMatchObject({ name: "Typed New Patient", lastMessage: "AmloGet 10 mg × 30", prospect: true, unassigned: false });
    expect(day.waiting.find((one) => one.leadId === nobodys)?.unassigned).toBe(true);
    // The list it opens holds the same, as many.
    const list = await read<LeadDesk>("mae", "/api/leads?queue=all&only=waiting");
    expect(list.total).toBe(Number(waiting?.value));
    expect(ids(list)).toEqual(expect.arrayContaining([typed, nobodys]));
    expect(list.cards.map((card) => card.id).sort()).toEqual(day.waiting.map((one) => one.leadId).sort());
    // New prospects: the same rule, those with no customer yet.
    const prospects = day.pulse.find((one) => one.key === "prospects");
    expect((await read<LeadDesk>("mae", "/api/leads?queue=all&only=prospects")).total).toBe(Number(prospects?.value));
    // The coach's desk counts it for Mae; the CEO's waiting counts both.
    const coach = await read<B2cTeam>("lara", "/api/b2c/team");
    const mae = (team: B2cTeam) => team.rows.find((one) => one.name === "Mae")?.waiting ?? 0;
    expect(mae(coach)).toBe(mae(coachBefore) + 1);
    expect((await read<CompanyGlance>("naresh", "/api/ceo/company")).enquiries.waiting).toBe(ceoBefore.enquiries.waiting + 2);

    // Started (closed here): it waits no more, everywhere.
    expect((await post("mae", `/api/leads/${typed}/lost`, { reason: "Bought elsewhere" })).status).toBe(200);
    const later = await read<B2cDay>("mae", "/api/b2c/day");
    expect(later.waiting.map((one) => one.leadId)).not.toContain(typed);
    expect(ids(await read<LeadDesk>("mae", "/api/leads?queue=all&only=waiting"))).not.toContain(typed);
    expect(mae(await read<B2cTeam>("lara", "/api/b2c/team"))).toBe(mae(coachBefore));
    // A prescription on file starts it too (the step is past New): the Admin's leaves the figure.
    await db.execute(
      sql`insert into lead_file (lead_id, kind, name, mime, size, data, by_person)
        values (${nobodys}, 'rx', 'rx.jpg', 'image/jpeg', 3, '\\x010203'::bytea, ${people.admin?.id as number})`,
    );
    expect((await read<B2cDay>("mae", "/api/b2c/day")).waiting.map((one) => one.leadId)).not.toContain(nobodys);
    expect((await read<CompanyGlance>("naresh", "/api/ceo/company")).enquiries.waiting).toBe(ceoBefore.enquiries.waiting);
  });
});

describe("the owners of the desk's enquiries", () => {
  it("offers the desk's people, not the Admin; a case the Admin owns keeps it", async () => {
    const admin = people.admin?.id as number;
    const desk = await read<LeadDesk>("mae", "/api/leads?queue=all");
    expect(desk.agents.map((one) => one.id)).not.toContain(admin);
    expect(desk.agents.map((one) => one.id)).toContain(people.mae?.id);
    // Not given to the Admin.
    expect((await post("mae", "/api/leads", { source: "phone", name: "Owner Admin Patient", assignedTo: admin })).status).toBe(400);
    const id = await made(await post("mae", "/api/leads", { source: "phone", name: "Owner Kept Patient" }));
    const body = { source: "phone", name: "Owner Kept Patient" };
    expect((await post("mae", `/api/leads/${id}`, { ...body, assignedTo: admin })).status).toBe(400);
    // One the Admin already owns (from before): its page lists the Admin, and keeps it on save.
    await db.execute(sql`update lead set assigned_to = ${admin} where id = ${id}`);
    const page = await read<LeadCase>("mae", `/api/leads/${id}`);
    expect(page.agents.map((one) => one.id)).toContain(admin);
    expect((await post("mae", `/api/leads/${id}`, { ...body, assignedTo: admin })).status).toBe(200);
    // Given to one of the desk, it can't go back to the Admin.
    expect((await post("mae", `/api/leads/${id}`, { ...body, assignedTo: people.mae?.id })).status).toBe(200);
    expect((await read<LeadCase>("mae", `/api/leads/${id}`)).agents.map((one) => one.id)).not.toContain(admin);
    expect((await post("mae", `/api/leads/${id}`, { ...body, assignedTo: admin })).status).toBe(400);
  });
});

describe("the CEO's At work today (W4's answers, in the CEO's overview)", () => {
  const day = (more: Partial<AttendanceDay>): AttendanceDay => ({
    day: todayManila(),
    kind: "work",
    holiday: null,
    timeIn: null,
    timeOut: null,
    outFrom: null,
    inFrom: null,
    working: false,
    workedMinutes: 0,
    lateMinutes: 0,
    undertimeMinutes: 0,
    afterHoursMinutes: 0,
    absent: false,
    leave: null,
    halfDay: false,
    form: null,
    overtimeMinutes: 0,
    note: null,
    ...more,
  });
  it("doesn't count one on approved work from home or official business as not in", () => {
    expect(glanceState(day({}))).toBe("notIn");
    expect(glanceState(day({ form: "wfh" }))).toBe("away");
    expect(glanceState(day({ form: "ob" }))).toBe("away");
    // In anyway: on time or late as anyone; on leave stays on leave; a rest day is off.
    expect(glanceState(day({ form: "wfh", timeIn: new Date().toISOString() }))).toBe("onTime");
    expect(glanceState(day({ leave: "vl" }))).toBe("onLeave");
    expect(glanceState(day({ kind: "rest" }))).toBe("off");
  });

  it("lists at a desk only a start of today, and its week runs Monday to Saturday without the holidays", async () => {
    const [sarla] = await rows<{ id: number; name: string }>(db, sql`select id::int as id, name from person where email = 'sarla@2mg.test'`);
    const atDesk = async () =>
      (await read<CompanyGlance>("naresh", "/api/ceo/company")).attendance.desks
        .find((one) => one.desk === "Management")
        ?.people.map((one) => one.name) ?? [];
    // A start left open from yesterday: nobody at the desk today.
    await db.execute(sql`insert into desk_shift (person_id, desk, started_at) values (${sarla?.id as number}, 'management', now() - interval '1 day')`);
    expect(await atDesk()).not.toContain(sarla?.name);
    await db.execute(sql`update desk_shift set ended_at = now() where person_id = ${sarla?.id as number} and ended_at is null`);
    await db.execute(sql`insert into desk_shift (person_id, desk, started_at) values (${sarla?.id as number}, 'management', now())`);
    expect(await atDesk()).toContain(sarla?.name);

    // The week: Monday to today, Sundays out, a holiday out.
    const today = todayManila();
    const monday = new Date(`${today}T00:00:00Z`);
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
    const mondayDay = monday.toISOString().slice(0, 10);
    await db.execute(sql`insert into holiday (day, name) values (${mondayDay}::date, 'Answers test holiday') on conflict do nothing`);
    const week = (await read<CompanyGlance>("naresh", "/api/ceo/company")).attendance.week.map((one) => one.day);
    expect(week).not.toContain(mondayDay);
    expect(week.every((one) => new Date(`${one}T00:00:00Z`).getUTCDay() !== 0)).toBe(true);
    const saturday = new Date(monday);
    saturday.setUTCDate(saturday.getUTCDate() + 5);
    const saturdayDay = saturday.toISOString().slice(0, 10);
    if (saturdayDay <= today) expect(week).toContain(saturdayDay);
    await db.execute(sql`update holiday set active = false where name = 'Answers test holiday'`);
  });
});
