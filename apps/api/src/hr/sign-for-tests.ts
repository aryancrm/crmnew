// Tests only: gives every person in a test company a drawn signature, as if each had drawn theirs
// once, since a form is sent only with the filer's e-signature (the HR Portal's rule).

import { sql } from "drizzle-orm";
import sharp from "sharp";
import { type Database, rows } from "../db/index";
import { keepFile } from "../files/store";
import { addDays, todayManila } from "../inventory/rules";

/** The next day from today a person may file official business or work from home for (never a
 *  Sunday), `skip` working days further on. */
export function aheadDay(skip = 0): string {
  let day = todayManila();
  for (let left = skip; ; day = addDays(day, 1)) {
    if (new Date(`${day}T00:00:00Z`).getUTCDay() === 0) continue;
    if (left-- === 0) return day;
  }
}

/** Moves a filed form to another day: a test of how a past day counts files it ahead (a form is
 *  filed for today or later), then moves it. */
export async function moveForm(db: Database, id: number, day: string) {
  await db.execute(sql`update hr_form set day = ${day}::date where id = ${id}`);
}

/** An official business's one stop, as the HR Portal's itinerary. */
export const obStops = (to = "Pasay General", purpose = "Meeting", departure = "09:00", back: string | null = "12:00") => [
  { from: "Office", to, purpose, departure, return: back },
];
/** Work from home's or the daily report's one activity. */
export const oneActivity = (details = "Monthly reports") => [
  { timeIn: "08:00", timeOut: "12:00", details, location: "Home", deadline: null, remarks: null },
];

export async function signEveryone(db: Database) {
  const png = await sharp({
    create: { width: 60, height: 20, channels: 4, background: { r: 10, g: 10, b: 10, alpha: 1 } },
  })
    .png()
    .toBuffer();
  const people = await rows<{ id: number }>(
    db,
    sql`select p.id::int as id from person p
      where not exists (select 1 from person_signature s where s.person_id = p.id and s.archived_at is null)`,
  );
  for (const one of people) {
    const kept = await keepFile("signature", { name: "signature.png", mime: "image/png", bytes: new Uint8Array(png) });
    await db.execute(
      sql`insert into person_signature (person_id, name, mime, size, data, key)
        values (${one.id}, ${kept.name}, ${kept.mime}, ${kept.size}, ${kept.data}, ${kept.key})`,
    );
  }
}
