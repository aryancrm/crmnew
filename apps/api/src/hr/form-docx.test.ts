// The HR Portal's own Word forms (the user, 22 Dec): a form is previewed before it is sent (nothing
// saved) and downloaded once filed, written from the HR Portal's template with what was typed and
// the e-signatures in force; only those who may read the form open it.

import { sql } from "drizzle-orm";
import PizZip from "pizzip";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { addDays, todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import type { Me } from "../types";
import { DEFAULT_SCHEDULE, isWorkDay } from "./work-time";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const ids: Record<string, number> = {};
let day = "";
let later = "";

const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });
const send = (who: string, path: string, body: unknown = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });
/** The Word file's text, and how many signature pictures it carries. */
const opened = async (response: Response) => {
  const zip = new PizZip(Buffer.from(await response.arrayBuffer()));
  const xml = zip.file("word/document.xml")?.asText() ?? "";
  return {
    text: xml.replace(/<[^>]+>/g, ""),
    signatures: Object.keys(zip.files).filter((name) => /^word\/media\/signature_\d+\.png$/.test(name)).length,
  };
};
const ob = {
  kind: "ob",
  reason: "",
  dayWeight: 0.5,
  stops: [
    { from: "Office", to: "St. Luke Medical Center BGC", purpose: "Deliver the tender papers", departure: "09:00", return: "11:30" },
    { from: "St. Luke Medical Center BGC", to: "BIR Makati", purpose: "Submit the monthly report", departure: "13:00", return: null },
  ],
};

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["ryan", "naresh", "helen", "jane"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
    ids[name] = ((await response.json()) as { me: Me }).me.id;
  }
  const holidays = new Set(
    (await rows<{ day: string }>(db, sql`select to_char(day, 'YYYY-MM-DD') as day from holiday`)).map((one) => one.day),
  );
  day = addDays(todayManila(), 1);
  while (!isWorkDay(day, DEFAULT_SCHEDULE, holidays)) day = addDays(day, 1);
  later = addDays(day, 1);
  while (!isWorkDay(later, DEFAULT_SCHEDULE, holidays)) later = addDays(later, 1);
  const drawing = await sharp({
    create: { width: 60, height: 20, channels: 4, background: { r: 10, g: 10, b: 10, alpha: 1 } },
  })
    .png()
    .toBuffer();
  for (const who of ["ryan", "naresh"]) {
    const body = new FormData();
    body.set("file", new File([new Uint8Array(drawing)], "signature.png", { type: "image/png" }));
    await app.request("/api/hr/signature", { method: "POST", headers: { cookie: cookies[who] as string }, body });
  }
});

describe("the HR Portal's Word forms", () => {
  it("previews an Official Business form before sending, with the filer's signature, and saves nothing", async () => {
    const before = await rows<{ n: number }>(db, sql`select count(*)::int as n from hr_form`);
    const response = await send("ryan", "/api/hr/forms/preview", { ...ob, day });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("wordprocessingml");
    const form = await opened(response);
    expect(form.text).toContain("OFFICIAL BUSINESS FORM");
    expect(form.text).toContain("St. Luke Medical Center BGC");
    expect(form.text).toContain("Deliver the tender papers");
    expect(form.text).toContain("9:00 AM");
    // Every stop of the itinerary, and the half day.
    expect(form.text).toContain("BIR Makati");
    expect(form.text).toContain("Submit the monthly report");
    expect(form.text).toContain("(half day)");
    expect(form.signatures).toBe(1);
    expect(await rows<{ n: number }>(db, sql`select count(*)::int as n from hr_form`)).toEqual(before);
  });

  it("asks for the e-signature first: no preview and no filing without one", async () => {
    for (const path of ["/api/hr/forms/preview", "/api/hr/forms"]) {
      const response = await send("jane", path, { ...ob, day });
      expect(response.status, path).toBe(400);
      expect(((await response.json()) as { error: { code: string } }).error.code, path).toBe("no_signature");
    }
  });

  it("refuses a preview the filing itself would refuse", async () => {
    expect((await send("ryan", "/api/hr/forms/preview", { ...ob, day, stops: [{ to: "BIR Makati", purpose: "", departure: "09:00" }] })).status).toBe(400);
  });

  it("downloads a filed form signed so far, then with the approver's signature once approved", async () => {
    const made = await send("ryan", "/api/hr/forms", { ...ob, day });
    const { id } = (await made.json()) as { id: number };
    const waiting = await opened(await get("ryan", `/api/hr/forms/${id}/docx`));
    expect(waiting.text).toContain("Deliver the tender papers");
    expect(waiting.signatures).toBe(1);
    const [form] = await rows<{ approver: number }>(db, sql`select approver_id::int as approver from hr_form where id = ${id}`);
    const approver = Object.entries(ids).find(([, value]) => value === form?.approver)?.[0] ?? "helen";
    expect((await send(approver, `/api/hr/forms/${id}/decide`, { approve: true })).status).toBe(200);
    const approved = await opened(await get("ryan", `/api/hr/forms/${id}/docx`));
    expect(approved.signatures).toBe(approver === "naresh" ? 2 : 1);
    expect((await get("helen", `/api/hr/forms/${id}/docx`)).status).toBe(200);
    expect((await get("jane", `/api/hr/forms/${id}/docx`)).status).toBe(403);
  });

  it("writes the Overtime, Work From Home, Daily Accomplishment and Incident Report forms", async () => {
    const forms = [
      { kind: "ot", day: later, from: "18:00", to: "21:00", reason: "Month-end stock count", heading: "OVERTIME REQUISITION FORM" },
            {
        kind: "wfh",
        day,
        reason: "Prepare the bid documents",
        activities: [{ timeIn: "08:00", timeOut: "12:00", details: "Wrote the price schedule", deadline: "Dec 30" }],
        heading: "Field Work / Work from Home",
      },
      {
        kind: "eod",
        day,
        reason: "Tender follow-ups",
        activities: [{ timeIn: "08:00", timeOut: "10:00", details: "Called three hospitals" }],
        heading: "Called three hospitals",
      },
      {
        kind: "incident",
        day: todayManila(),
        reason: "A box fell in the stockroom",
        incident: { time: "14:00", location: "Stockroom", type: "Safety / Accident", persons: "No one else", action: "Cleaned up" },
        heading: "Employee Incident Report Form",
      },
    ];
    for (const { heading, ...input } of forms) {
      const response = await send("ryan", "/api/hr/forms/preview", input);
      expect(response.status, input.kind).toBe(200);
      const form = await opened(response);
      expect(form.text).toContain(heading);
      expect(form.text).toContain(input.reason);
      // The filer's e-signature above their name on every form (the user, 23 Dec: "Where is the signatures?").
      expect(form.signatures, input.kind).toBe(1);
    }
  });
});
