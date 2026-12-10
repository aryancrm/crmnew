// Files read in the background (PLAN 44): handed in, read by the document reader (a stand-in here
// that answers as workers/ocr does), kept with their text, words and searchable PDF, and seen
// only by the person who handed them in.

import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { OcrJob } from "../types";
import { drain, ocrTick } from "./jobs";

const PASSWORD = "test-password-ocr-jobs";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
let reader: Server;
/** What the stand-in reader answers next: "ok", "busy" (503) or "broken" (422). */
let answer: "ok" | "busy" | "broken" = "ok";
const seen: { type: string; auth: string; lang: string }[] = [];
const SEARCHABLE = Buffer.from("%PDF-1.7 searchable copy");

const word = (text: string, x1: number, y1: number) => ({ word: text, x1, y1, x2: x1 + text.length * 20, y2: y1 + 40, confidence: 91 });

beforeAll(async () => {
  reader = createServer(async (req, res) => {
    for await (const _ of req);
    const url = new URL(req.url ?? "/", "http://reader");
    seen.push({ type: String(req.headers["content-type"]), auth: String(req.headers.authorization ?? ""), lang: url.searchParams.get("lang") ?? "" });
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (answer === "busy") return send(503, { error: "The reader is full; try again in a minute." });
    if (answer === "broken") return send(422, { error: "That page is blank." });
    send(200, {
      text: "page 1\n======\nPURCHASE ORDER PO No.: PO-2026-118842 TOTAL 15,250.00",
      pages: [
        {
          page: 1,
          width: 1700,
          height: 1100,
          words: [word("PURCHASE", 80, 60), word("ORDER", 300, 62), word("PO", 80, 140), word("No.:", 140, 141), word("PO-2026-118842", 240, 140), word("20", 80, 220), word("Paracetamol", 140, 221), word("9,000.00", 900, 220)],
        },
      ],
      pdf: SEARCHABLE.toString("base64"),
      ms: 12,
    });
  });
  await new Promise<void>((resolve) => reader.listen(0, "127.0.0.1", resolve));
  process.env.OCR_URL = `http://127.0.0.1:${(reader.address() as AddressInfo).port}`;
  process.env.OCR_TOKEN = "reader-key";

  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["ryan", "fiona"]) {
    const res = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    expect(res.status).toBe(200);
    cookies[name] = res.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

afterAll(async () => {
  delete process.env.OCR_URL;
  delete process.env.OCR_TOKEN;
  await new Promise((resolve) => reader.close(resolve));
});

const req = (who: string, path: string, init?: RequestInit) =>
  app.request(path, { ...init, headers: { cookie: cookies[who] as string, ...(init?.headers ?? {}) } });

/** A scanned PDF: a PDF with no text inside (these bytes have none). */
const scan = () => new File([Buffer.from("%PDF-1.4\n% a scanned page, no text inside\n%%EOF")], "their PO.pdf", { type: "application/pdf" });

async function handIn(who: string, file: File, extra: Record<string, string> = {}): Promise<OcrJob> {
  const form = new FormData();
  form.set("file", file);
  for (const [key, value] of Object.entries(extra)) form.set(key, value);
  const res = await req(who, "/api/ocr/jobs", { method: "POST", body: form });
  expect(res.status).toBe(202);
  return (await res.json()) as OcrJob;
}

/** Waits for the line to be read (the hand-in started it). */
async function settled(who: string, id: number): Promise<OcrJob> {
  for (let i = 0; i < 100; i++) {
    const job = (await (await req(who, `/api/ocr/jobs/${id}`)).json()) as OcrJob;
    if (job.status !== "queued" && job.status !== "running") return job;
    await drain(db);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error("never read");
}

describe("files read in the background", () => {
  it("a scanned PDF is read by the reader: its lines, words and a searchable copy, the original kept", async () => {
    answer = "ok";
    const handed = await handIn("ryan", scan(), { purpose: "orders.po" });
    expect(handed.status === "queued" || handed.status === "running").toBe(true);
    const job = await settled("ryan", handed.id);
    expect(job).toMatchObject({ status: "done", engine: "trulyfreeocr", hadTextLayer: false, pageCount: 1, purpose: "orders.po", searchablePdf: true, error: null });
    // The words put back into lines (the reader's own text is one line a page).
    expect(job.text).toBe("PURCHASE ORDER\nPO No.: PO-2026-118842\n20 Paracetamol  9,000.00");
    expect(seen.at(-1)).toEqual({ type: "application/pdf", auth: "Bearer reader-key", lang: "eng" });

    const pdf = await req("ryan", `/api/ocr/jobs/${job.id}/pdf`);
    expect(pdf.headers.get("content-type")).toBe("application/pdf");
    expect(Buffer.from(await pdf.arrayBuffer()).equals(SEARCHABLE)).toBe(true);
    const original = await req("ryan", `/api/ocr/jobs/${job.id}/original?download=1`);
    expect(original.headers.get("content-disposition")).toContain("attachment");
    expect(Buffer.from(await original.arrayBuffer()).toString()).toContain("a scanned page");
    expect(await (await req("ryan", `/api/ocr/jobs/${job.id}/text`)).text()).toContain("PO-2026-118842");
    const json = (await (await req("ryan", `/api/ocr/jobs/${job.id}/json`)).json()) as { pages: { words: unknown[] }[] };
    expect(json.pages[0]?.words).toHaveLength(8);

    // Its text is searchable, by its owner.
    const found = (await (await req("ryan", "/api/ocr/jobs?q=paracetamol")).json()) as OcrJob[];
    expect(found.map((one) => one.id)).toContain(job.id);
  });

  it("only the person who handed it in sees it, its text or its files", async () => {
    answer = "ok";
    const job = await settled("ryan", (await handIn("ryan", scan())).id);
    expect((await req("fiona", `/api/ocr/jobs/${job.id}`)).status).toBe(404);
    expect((await req("fiona", `/api/ocr/jobs/${job.id}/pdf`)).status).toBe(404);
    expect((await req("fiona", `/api/ocr/jobs/${job.id}/original`)).status).toBe(404);
    const hers = (await (await req("fiona", "/api/ocr/jobs?q=paracetamol")).json()) as OcrJob[];
    expect(hers.map((one) => one.id)).not.toContain(job.id);
    expect((await req("ryan", "/api/ocr/jobs/abc")).status).toBe(404);
    expect((await app.request(`/api/ocr/jobs/${job.id}`)).status).toBe(401);
  });

  it("a busy reader: tried again later; a file it can't read: failed, with why", async () => {
    answer = "busy";
    const busy = await handIn("ryan", scan());
    await drain(db);
    const waiting = (await (await req("ryan", `/api/ocr/jobs/${busy.id}`)).json()) as OcrJob;
    expect(waiting).toMatchObject({ status: "queued", tries: 1, error: "The reader is full; try again in a minute." });
    answer = "ok";
    await db.execute(sql`update ocr_job set next_try_at = now() where id = ${busy.id}`);
    expect(await settled("ryan", busy.id)).toMatchObject({ status: "done", tries: 2, error: null });

    answer = "broken";
    const broken = await settled("ryan", (await handIn("ryan", scan())).id);
    expect(broken).toMatchObject({ status: "failed", error: "That page is blank.", text: null, searchablePdf: false });
    answer = "ok";
  });

  it("a read cut short by a restart goes back in line", async () => {
    answer = "ok";
    const job = await handIn("ryan", scan());
    await drain(db);
    await db.execute(sql`update ocr_job set status = 'running', started_at = now() - interval '20 minutes', tries = 1 where id = ${job.id}`);
    await ocrTick(db);
    expect(await settled("ryan", job.id)).toMatchObject({ status: "done" });
  });

  it("a scan with no reader switched on says so; a paper's fields are worked out when asked for a kind", async () => {
    const url = process.env.OCR_URL;
    delete process.env.OCR_URL;
    const off = await settled("ryan", (await handIn("ryan", scan())).id);
    expect(off.status).toBe("failed");
    expect(off.error).toContain("needs the document reader");
    process.env.OCR_URL = url;

    answer = "ok";
    const bill = await settled("fiona", (await handIn("fiona", scan(), { kind: "bill" })).id);
    expect(bill.fields?.kind).toBe("bill");
    expect(bill.fields?.rawText).toContain("PO-2026-118842");
  });

  it("refuses what it can't read", async () => {
    const form = new FormData();
    form.set("file", new File(["hello"], "notes.txt", { type: "text/plain" }));
    const res = await req("ryan", "/api/ocr/jobs", { method: "POST", body: form });
    expect(res.status).toBe(400);
    const [count] = await rows<{ n: number }>(db, sql`select count(*)::int as n from ocr_job where file_name = 'notes.txt'`);
    expect(count?.n).toBe(0);
  });
});
