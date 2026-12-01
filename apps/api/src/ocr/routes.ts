// HTTP endpoints for intelligent document OCR & PH BIR/CRM auto-fill.

import type { Hono, MiddlewareHandler } from "hono";
import { z } from "zod";
import type { Database } from "../db/index";
import { allow, type Env, readBody, Refusal } from "../http";
import type { OcrDocKind } from "../types";
import { extractDocument, ocrEngineStatus } from "./vision";

const OCR_ROLES = ["inventory", "management", "finance", "ceo", "admin", "medrep"] as const;
const KIND_SCHEMA = z.enum(["bill", "expense", "payment_slip", "form_2307", "gl", "vendor_credit", "credit_note", "bank_statement"]);

export function ocrRoutes(app: Hono<Env>, db: Database, signedIn: MiddlewareHandler<Env>) {
  app.use("/api/ocr/*", signedIn);

  app.get("/api/ocr/status", async (c) => {
    allow(c.get("me"), [...OCR_ROLES], "use document scanning");
    return c.json(ocrEngineStatus());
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
