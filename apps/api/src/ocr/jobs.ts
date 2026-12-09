// Files read in the background (PLAN 44). Any module hands a file in with handIn() and asks with
// jobOf() until it is done; the person's screen does the same through /api/ocr/jobs. The read is
// the one reader's (engine.ts). Each company's jobs are in its own database and read under its
// own name; only the person who handed one in sees it, its text or its files.
//
// Resources: one file is read at a time on this server (OCR_JOBS raises it), whatever the
// company: reading is heavy and the reader has its own line. A read that fails because the reader
// was busy or down is tried again (three times in all, later each time); one that can't be read
// stays failed with why. A read cut short by a restart is picked up by the company's timer.

import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { bytesOf, keepFile, type IncomingFile } from "../files/store";
import { Refusal } from "../http";
import type { Me, OcrDocKind, OcrEngineKind, OcrJob, OcrPage, OcrProviderKind } from "../types";
import { READ_MAX_BYTES, ReadFailed, readableType, readDocument } from "./engine";
import { groundOcrExtraction } from "./ground";

export const OCR_KINDS = ["bill", "expense", "payment_slip", "form_2307", "gl", "vendor_credit", "credit_note", "bank_statement"] as const;
const TRIES = 3;
/** A read still "running" this long after it started was cut short (a restart): it goes back in line. */
const STUCK_MINUTES = 15;

type JobRow = {
  id: number;
  byPerson: number;
  purpose: string | null;
  kind: OcrDocKind | null;
  lang: string;
  fileName: string;
  fileMime: string;
  status: OcrJob["status"];
  tries: number;
  error: string | null;
  engine: OcrEngineKind | null;
  pageCount: number | null;
  hadTextLayer: boolean;
  text: string | null;
  hasPdf: boolean;
  createdAt: string;
  finishedAt: string | null;
};

const JOB_COLUMNS = sql`id::int as id, by_person::int as "byPerson", purpose, kind, lang, file_name as "fileName",
  file_mime as "fileMime", status, tries, error, engine, page_count as "pageCount", had_text_layer as "hadTextLayer",
  text, (pdf_size is not null) as "hasPdf", created_at as "createdAt", finished_at as "finishedAt"`;

/** Hands a file in to be read; it is kept first (files/store.ts), as every file is. */
export async function handIn(
  db: Database,
  me: Me,
  file: IncomingFile,
  opts: { purpose?: string | null; kind?: OcrDocKind | null; lang?: string } = {},
): Promise<OcrJob> {
  if (!readableType(file)) throw new Refusal(400, "invalid", "Send a PDF, a photo or a screenshot to read.", "file");
  if (file.bytes.byteLength === 0) throw new Refusal(400, "invalid", "That file is empty.", "file");
  if (file.bytes.byteLength > READ_MAX_BYTES) throw new Refusal(400, "invalid", "That file is over 15 MB.", "file");
  const lang = opts.lang ?? "eng";
  if (!/^[a-z_]{3,8}(\+[a-z_]{3,8}){0,3}$/.test(lang)) throw new Refusal(400, "invalid", "That language code isn't one.", "lang");
  const kept = await keepFile("ocr", { name: file.name.trim().slice(0, 200) || "file", mime: file.mime, bytes: file.bytes });
  const [made] = await rows<{ id: number }>(
    db,
    sql`insert into ocr_job (by_person, purpose, kind, lang, file_name, file_mime, file_size, file_data, file_key)
      values (${me.id}, ${opts.purpose?.slice(0, 60) || null}, ${opts.kind ?? null}, ${lang}, ${kept.name}, ${kept.mime},
        ${kept.size}, ${kept.data}, ${kept.key})
      returning id::int as id`,
  );
  kick(db);
  return jobOf(db, me, made!.id);
}

/** The person's own job; anyone else's is not there for them. */
export async function jobOf(db: Database, me: Me, id: number): Promise<OcrJob> {
  const row = await ownRow(db, me, id);
  return view(db, row);
}

/** The person's latest jobs (a module's, with `purpose`). */
export async function myJobs(db: Database, me: Me, purpose?: string): Promise<OcrJob[]> {
  const found = await rows<JobRow>(
    db,
    sql`select ${JOB_COLUMNS} from ocr_job where by_person = ${me.id} ${purpose ? sql`and purpose = ${purpose}` : sql``}
      order by id desc limit 50`,
  );
  return Promise.all(found.map((row) => view(db, { ...row, text: null }, false)));
}

/** The person's own jobs whose text has these words (the searchable text). */
export async function searchMyJobs(db: Database, me: Me, words: string): Promise<OcrJob[]> {
  const found = await rows<JobRow>(
    db,
    sql`select ${JOB_COLUMNS} from ocr_job
      where by_person = ${me.id} and status = 'done' and search @@ plainto_tsquery('simple', ${words})
      order by id desc limit 50`,
  );
  return Promise.all(found.map((row) => view(db, { ...row, text: null }, false)));
}

/** A job's file to download: the one handed in, the searchable PDF, its text, or its words' boxes. */
export async function jobFile(
  db: Database,
  me: Me,
  id: number,
  which: "original" | "pdf" | "text" | "json",
): Promise<{ name: string; mime: string; bytes: Uint8Array }> {
  const job = await ownRow(db, me, id);
  const base = job.fileName.replace(/\.[^.]+$/, "") || "document";
  if (which === "original" || (which === "pdf" && job.hadTextLayer && job.fileMime === "application/pdf")) {
    const [file] = await rows<{ data: Uint8Array | null; key: string | null }>(
      db,
      sql`select file_data as data, file_key as key from ocr_job where id = ${id}`,
    );
    return { name: job.fileName, mime: job.fileMime, bytes: await bytesOf(file!) };
  }
  if (job.status !== "done") throw new Refusal(409, "not_ready", "It isn't read yet.");
  if (which === "text") return { name: `${base}.txt`, mime: "text/plain; charset=utf-8", bytes: Buffer.from(job.text ?? "", "utf8") };
  if (which === "json") {
    const [found] = await rows<{ pages: OcrPage[] | null }>(db, sql`select pages from ocr_job where id = ${id}`);
    const body = { file: job.fileName, engine: job.engine, pageCount: job.pageCount, text: job.text ?? "", pages: found?.pages ?? [] };
    return { name: `${base}.json`, mime: "application/json", bytes: Buffer.from(JSON.stringify(body), "utf8") };
  }
  if (!job.hasPdf) throw new Refusal(404, "not_found", "There is no searchable PDF for this one.");
  const [pdf] = await rows<{ data: Uint8Array | null; key: string | null }>(
    db,
    sql`select pdf_data as data, pdf_key as key from ocr_job where id = ${id}`,
  );
  return { name: `${base} (searchable).pdf`, mime: "application/pdf", bytes: await bytesOf(pdf!) };
}

async function ownRow(db: Database, me: Me, id: number): Promise<JobRow> {
  const [row] = await rows<JobRow>(db, sql`select ${JOB_COLUMNS} from ocr_job where id = ${id} and by_person = ${me.id}`);
  if (!row) throw new Refusal(404, "not_found", "That read isn't there.");
  return row;
}

const PROVIDER: Record<OcrEngineKind, OcrProviderKind> = {
  text_layer: "local_pdf",
  trulyfreeocr: "local_trulyfreeocr",
  tesseract_js: "local_tesseract",
};

async function view(db: Database, row: JobRow, withFields = true): Promise<OcrJob> {
  const done = row.status === "done";
  return {
    id: row.id,
    status: row.status,
    fileName: row.fileName,
    fileMime: row.fileMime,
    purpose: row.purpose,
    kind: row.kind,
    lang: row.lang,
    engine: row.engine,
    pageCount: row.pageCount,
    hadTextLayer: row.hadTextLayer,
    tries: row.tries,
    error: row.error,
    text: done ? row.text : null,
    fields:
      withFields && done && row.kind
        ? await groundOcrExtraction(db, { kind: row.kind, rawText: row.text ?? "", provider: PROVIDER[row.engine ?? "tesseract_js"], aiConfigured: false })
        : null,
    searchablePdf: done && (row.hasPdf || (row.hadTextLayer && row.fileMime === "application/pdf")),
    createdAt: new Date(row.createdAt).toISOString(),
    finishedAt: row.finishedAt ? new Date(row.finishedAt).toISOString() : null,
  };
}

// ---- The line: one database's jobs read one after another; at most OCR_JOBS reads on the server.

const draining = new WeakSet<Database>();
let reading = 0;
const waitingForSlot: (() => void)[] = [];
const slots = () => Math.max(1, Number(process.env.OCR_JOBS ?? 1));

async function slot(): Promise<void> {
  if (reading < slots()) {
    reading++;
    return;
  }
  await new Promise<void>((resolve) => waitingForSlot.push(resolve));
}
function freeSlot(): void {
  const next = waitingForSlot.shift();
  if (next) next();
  else reading--;
}

/** Starts reading this database's waiting jobs, unless it already is. */
export function kick(db: Database): void {
  if (draining.has(db)) return;
  draining.add(db);
  void drain(db)
    .catch((error) => console.error("ocr: the line stopped", error))
    .finally(() => draining.delete(db));
}

/** Reads the waiting jobs one by one; answers how many it read (tests wait on it). */
export async function drain(db: Database): Promise<number> {
  let done = 0;
  for (;;) {
    await slot();
    try {
      const [job] = await rows<{ id: number; fileName: string; fileMime: string; lang: string; tries: number; data: Uint8Array | null; key: string | null }>(
        db,
        sql`update ocr_job set status = 'running', started_at = now(), tries = tries + 1
          where id = (select id from ocr_job where status = 'queued' and next_try_at <= now() order by id limit 1 for update skip locked)
          returning id::int as id, file_name as "fileName", file_mime as "fileMime", lang, tries, file_data as data, file_key as key`,
      );
      if (!job) return done;
      await readOne(db, job);
      done++;
    } finally {
      freeSlot();
    }
  }
}

async function readOne(
  db: Database,
  job: { id: number; fileName: string; fileMime: string; lang: string; tries: number; data: Uint8Array | null; key: string | null },
): Promise<void> {
  try {
    const bytes = await bytesOf(job);
    const out = await readDocument({ name: job.fileName, mime: job.fileMime, bytes }, { lang: job.lang });
    const pdf = out.searchablePdf
      ? await keepFile("ocr", { name: `${job.fileName.replace(/\.[^.]+$/, "")} (searchable).pdf`, mime: "application/pdf", bytes: out.searchablePdf })
      : null;
    await db.execute(
      sql`update ocr_job set status = 'done', error = null, engine = ${out.engine}, page_count = ${out.pageCount},
        had_text_layer = ${out.hadTextLayer}, text = ${out.text.replace(/\u0000/g, "")}, pages = ${JSON.stringify(out.pages)}::jsonb,
        pdf_size = ${pdf?.size ?? null}, pdf_data = ${pdf?.data ?? null}, pdf_key = ${pdf?.key ?? null}, finished_at = now()
        where id = ${job.id}`,
    );
  } catch (error) {
    const again = error instanceof ReadFailed && error.retry && job.tries < TRIES;
    const why =
      error instanceof ReadFailed || error instanceof Refusal ? error.message : "This file couldn't be read.";
    if (!(error instanceof ReadFailed) && !(error instanceof Refusal)) console.error(`ocr: job ${job.id} couldn't be read`, error);
    await db.execute(
      again
        ? sql`update ocr_job set status = 'queued', error = ${why}, next_try_at = now() + make_interval(mins => ${job.tries * 2}) where id = ${job.id}`
        : sql`update ocr_job set status = 'failed', error = ${why}, finished_at = now() where id = ${job.id}`,
    );
  }
}

/** The company's timer: reads cut short go back in line, and the line is started. */
export async function ocrTick(db: Database): Promise<void> {
  await db.execute(
    sql`update ocr_job set status = case when tries >= ${TRIES} then 'failed' else 'queued' end,
        error = case when tries >= ${TRIES} then 'Reading was cut short too many times.' else error end,
        finished_at = case when tries >= ${TRIES} then now() else finished_at end
      where status = 'running' and started_at < now() - make_interval(mins => ${STUCK_MINUTES})`,
  );
  kick(db);
}
