// HTTP endpoints for intelligent document OCR & PH BIR/CRM auto-fill.

import type { Hono, MiddlewareHandler } from "hono";
import { z } from "zod";
import type { Database } from "../db/index";
import { allow, type Env, readBody, Refusal } from "../http";
import type { OcrDocKind } from "../types";
import { readerStatus } from "./engine";
import { handIn, jobFile, jobOf, myJobs, OCR_KINDS, searchMyJobs } from "./jobs";
import { extractDocument, ocrEngineStatus } from "./vision";

const OCR_ROLES = ["inventory", "management", "finance", "ceo", "admin", "medrep"] as const;
const KIND_SCHEMA = z.enum(OCR_KINDS);

export function ocrRoutes(app: Hono<Env>, db: Database, signedIn: MiddlewareHandler<Env>) {
  app.use("/api/ocr/*", signedIn);

  app.get("/api/ocr/status", async (c) => {
    allow(c.get("me"), [...OCR_ROLES], "use document scanning");
    return c.json(ocrEngineStatus());
  });

  // ---- Reading in the background (PLAN 44): for every module and every signed-in person. What is
  // handed in is the person's own: nobody else sees it, its text or its files.

  app.get("/api/ocr/reader", async (c) => c.json(await readerStatus()));

  app.post("/api/ocr/jobs", async (c) => {
    if (Number(c.req.header("content-length") ?? 0) > 15 * 1024 * 1024 + 64 * 1024)
      throw new Refusal(400, "invalid", "That file is over 15 MB.", "file");
    const form = await c.req.parseBody().catch(() => ({}) as Record<string, unknown>);
    const file = form.file;
    if (!(file instanceof File)) throw new Refusal(400, "invalid", "Attach a PDF, a photo or a screenshot.", "file");
    const kind = typeof form.kind === "string" && form.kind ? KIND_SCHEMA.safeParse(form.kind) : null;
    if (kind && !kind.success) throw new Refusal(400, "invalid", "Pick a valid document type to scan.", "kind");
    const job = await handIn(
      db,
      c.get("me"),
      { name: file.name || "file", mime: file.type || "application/octet-stream", bytes: new Uint8Array(await file.arrayBuffer()) },
      {
        kind: kind?.data ?? null,
        purpose: typeof form.purpose === "string" ? form.purpose : null,
        lang: typeof form.lang === "string" && form.lang ? form.lang : undefined,
      },
    );
    return c.json(job, 202);
  });

  app.get("/api/ocr/jobs", async (c) => {
    const words = c.req.query("q")?.trim();
    return c.json(words ? await searchMyJobs(db, c.get("me"), words.slice(0, 200)) : await myJobs(db, c.get("me"), c.req.query("purpose") || undefined));
  });

  app.get("/api/ocr/jobs/:id", async (c) => c.json(await jobOf(db, c.get("me"), jobId(c.req.param("id")))));

  app.get("/api/ocr/jobs/:id/:which{original|pdf|text|json}", async (c) => {
    const which = c.req.param("which") as "original" | "pdf" | "text" | "json";
    const file = await jobFile(db, c.get("me"), jobId(c.req.param("id")), which);
    const how = c.req.query("download") === "1" ? "attachment" : "inline";
    return c.body(file.bytes as Uint8Array<ArrayBuffer>, 200, {
      "content-type": file.mime,
      "content-disposition": `${how}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    });
  });

  app.post("/api/ocr/extract", async (c) => {
    allow(c.get("me"), [...OCR_ROLES], "scan documents");
    const contentType = c.req.header("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const body = await readBody(
        c,
        z.object({
          kind: KIND_SCHEMA,
          text: z.string().max(200_000),
        }),
      );
      return c.json(await extractDocument(db, { kind: body.kind as OcrDocKind, text: body.text }));
    }

    if (Number(c.req.header("content-length") ?? 0) > 10 * 1024 * 1024 + 64 * 1024) {
      throw new Refusal(400, "invalid", "That file is over 10 MB.", "file");
    }
    const form = await c.req.parseBody().catch(() => ({}) as Record<string, unknown>);
    const kindParsed = KIND_SCHEMA.safeParse(typeof form.kind === "string" ? form.kind : "bill");
    if (!kindParsed.success) {
      throw new Refusal(400, "invalid", "Pick a valid document type to scan.", "kind");
    }
    const file = form.file;
    if (!(file instanceof File)) {
      throw new Refusal(400, "invalid", "Attach a photo (JPG/PNG/WebP) or PDF to scan.", "file");
    }
    return c.json(
      await extractDocument(db, {
        kind: kindParsed.data,
        file: {
          name: file.name || "scan",
          mime: file.type || "application/octet-stream",
          bytes: new Uint8Array(await file.arrayBuffer()),
        },
      }),
    );
  });
}

const jobId = (raw: string): number => {
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id <= 0) throw new Refusal(404, "not_found", "That read isn't there.");
  return id;
};
