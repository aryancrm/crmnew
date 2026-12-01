// A head reads his people's guarantee-letter cases (Aryan, 29 Nov: "Yes"): the PAP cases one of his
// people handed to PAP open for him, read only (PAP still works them), and his Home's "Guarantee
// letters" card's figures open the very cases they count. Nobody else gains a case.

import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { todayManila } from "../inventory/rules";
import { seedDemoTeam, seedPapRep } from "../orders/seed-team";
import { seedRxTeam } from "../rx/seed";
import { seedDemo } from "../seed";
import type { LeadCase, LeadDesk, Me, TeamLetters } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const people: Record<string, number> = {};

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
const listed = async (who: string, only = "") =>
  (await read<LeadDesk>(who, `/api/leads?desk=pap&queue=all${only ? `&only=${only}` : ""}`)).cards.map((card) => card.id);

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedDemoTeam(db, PASSWORD);
  expect(await seedRxTeam(db, PASSWORD)).toBe(true);
  expect(await seedPapRep(db, PASSWORD)).toBe(true);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["rosa", "lara", "joy", "mia", "paula", "pia"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
    people[name] = ((await response.json()) as { me: Me }).me.id;
  }
});

describe("a head reads his people's guarantee-letter cases", () => {
  it("opens them read only, lists them, and the Home's card counts what its figures open", async () => {
    // Rosa heads the Prescription business; Joy, an Rx MedRep, reports up to her; Mia (a hospital
    // MedRep) does not. Pia heads PAP itself.
    const chain = await rows<{ id: number }>(
      db,
      sql`with recursive team as (select id from person where id = ${people.rosa} union all
        select p.id from person p join team t on p.reports_to = t.id) select id::int as id from team`,
    );
    expect(chain.map((one) => one.id)).toContain(people.joy);
    expect(chain.map((one) => one.id)).not.toContain(people.mia);

    // Joy hands her patient to PAP, naming the doctor who sent them; Mia hands hers too.
    const [doctor] = await rows<{ id: number }>(
      db,
      sql`select id::int as id from customer where kind = 'doctor' and area_id = (select area_id from person where id = ${people.joy}) order by id limit 1`,
    );
    const handed = await post("joy", "/api/leads/hand-to-pap", { name: "Head Reads Patient", agency: "pcso", doctorId: doctor?.id });
    expect(handed.status).toBe(200);
    const joys = ((await handed.json()) as { id: number }).id;
    const other = await post("mia", "/api/leads/hand-to-pap", { name: "Not His Patient", agency: "dswd" });
    expect(other.status).toBe(200);
    const mias = ((await other.json()) as { id: number }).id;

    // Before the rule a head read only what he handed himself; now his people's cases open for him.
    const opened = await read<LeadCase>("rosa", `/api/leads/${joys}`);
    expect(opened.lead.id).toBe(joys);
    // Read only: PAP works it.
    expect(opened.can.work).toBe(false);
    expect(opened.can.placeOrder).toBe(false);
    expect((await post("rosa", `/api/leads/${joys}/note`, { message: "Looking at it" })).status).toBe(403);
    expect((await post("rosa", `/api/leads/${joys}/lost`, { reason: "No" })).status).toBe(403);
    // Not another team's patient.
    expect((await get("rosa", `/api/leads/${mias}`)).status).toBe(403);
    // Nobody else gains it: a team lead not over Joy, another MedRep, PAP's own head.
    expect((await get("lara", `/api/leads/${joys}`)).status).toBe(403);
    expect((await get("mia", `/api/leads/${joys}`)).status).toBe(403);
    expect((await get("pia", `/api/leads/${joys}`)).status).toBe(403);
    // Those who read it before still do: Joy who handed it, Paula who works it.
    expect((await get("joy", `/api/leads/${joys}`)).status).toBe(200);
    expect((await read<LeadCase>("paula", `/api/leads/${joys}`)).can.work).toBe(true);

    // His list of patients with PAP holds it, not another team's.
    const mine = await listed("rosa");
    expect(mine).toContain(joys);
    expect(mine).not.toContain(mias);
    // A MedRep's list is still her own cases only.
    expect(await listed("joy")).toEqual([joys]);

    // His Home's card: each figure opens the cases it counts.
    const card = await read<TeamLetters>("rosa", "/api/team/letters");
    expect(card.preparing).toBeGreaterThanOrEqual(1);
    expect((await listed("rosa", "gl_preparing")).length).toBe(card.preparing);
    expect(await listed("rosa", "gl_preparing")).toContain(joys);
    expect((await listed("rosa", "gl_applied")).length).toBe(card.applied);
    expect((await listed("rosa", "gl_letter")).length).toBe(card.letterIn);
    expect((await listed("rosa", "gl_ordered")).length).toBe(card.ordered);
    expect((await listed("rosa", "gl")).length).toBe(card.preparing + card.applied + card.letterIn + card.ordered);

    // PAP applies for the letter: the case moves from "papers being readied" to "waiting for the
    // letter" on his card and in the list it opens.
    expect((await post("paula", `/api/leads/${joys}/gl`, { appliedOn: todayManila(), letterOn: null })).status).toBeLessThan(300);
    const after = await read<TeamLetters>("rosa", "/api/team/letters");
    expect(after.applied).toBe(card.applied + 1);
    expect(await listed("rosa", "gl_applied")).toContain(joys);
    expect(await listed("rosa", "gl_preparing")).not.toContain(joys);
  });

  it("offers the next refill's day only to whoever can set it, names each person by what they are, and writes plain days (29 Nov, R6)", async () => {
    const [doctor] = await rows<{ id: number }>(
      db,
      sql`select id::int as id from customer where kind = 'doctor' and area_id = (select area_id from person where id = ${people.joy}) order by id limit 1`,
    );
    const handed = await post("joy", "/api/leads/hand-to-pap", { name: "Refill Day Patient", agency: "pcso", doctorId: doctor?.id });
    expect(handed.status, await handed.clone().text()).toBe(200);
    const id = ((await handed.json()) as { id: number }).id;
    // The case's patient on file (as once its order is placed): the refill is kept on him.
    const [patient] = await rows<{ id: number }>(
      db,
      sql`insert into customer (kind, name, added_by) values ('patient', 'Refill Day Patient', ${people.paula}) returning id::int as id`,
    );
    await db.execute(sql`update lead set customer_id = ${patient?.id} where id = ${id}`);
    const soon = new Date(Date.parse(`${todayManila()}T00:00:00Z`) + 10 * 86_400_000).toISOString().slice(0, 10);

    // Rosa, his head, and Joy, who sent the patient, read it: no "Set the day", and the server says no.
    for (const who of ["rosa", "joy"]) {
      const seen = await read<LeadCase>(who, `/api/leads/${id}`);
      expect(seen.refill?.canSet, who).toBe(false);
      expect((await post(who, `/api/leads/${id}/refill`, { on: soon })).status, who).toBeGreaterThanOrEqual(400);
    }
    // Paula, who works it at PAP, sets it.
    const pap = await read<LeadCase>("paula", `/api/leads/${id}`);
    expect(pap.refill?.canSet).toBe(true);
    expect((await post("paula", `/api/leads/${id}/refill`, { on: soon })).status).toBe(200);

    // Joy is the MedRep who sent the patient, on the case and on its card (not "From Joy").
    expect(pap.lead.cameFrom).toMatchObject({ id: people.joy, desk: false });
    const cards = (await read<LeadDesk>("rosa", "/api/leads?desk=pap&queue=all")).cards;
    expect(cards.find((card) => card.id === id)?.cameFrom).toMatch(/^MedRep Joy\b/);

    // The activity's days in plain words: the letter, the claim's and the refill's lines, and a line
    // written before (with 2026-11-29 in it) read today.
    expect((await post("paula", `/api/leads/${id}/gl`, { appliedOn: todayManila(), letterOn: null })).status).toBeLessThan(300);
    await db.execute(
      sql`insert into lead_event (lead_id, kind, message, by_person) values (${id}, 'gl', 'Guarantee letter: applied on 2026-11-29, letter GL-1, valid until 2026-12-29.', ${people.paula})`,
    );
    const lines = (await read<LeadCase>("paula", `/api/leads/${id}`)).events.map((one) => one.message);
    const [year, month, date] = todayManila().split("-");
    const words = `${Number(date)} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(month) - 1]} ${year}`;
    expect(lines).toContain(`Guarantee letter: applied on ${words}.`);
    expect(lines).toContain("Guarantee letter: applied on 29 Nov 2026, letter GL-1, valid until 29 Dec 2026.");
    expect(lines.some((line) => line.startsWith("Next refill set for ") && !/\d{4}-\d{2}-\d{2}/.test(line))).toBe(true);
    for (const line of lines.filter((one) => /applied on|valid until|sent to the agency on/.test(one))) expect(line).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });
});
