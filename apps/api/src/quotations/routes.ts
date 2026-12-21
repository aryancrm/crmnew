// A business's quotations (docs/PLAN.md 38). Everyone signed in may ask; the service decides
// which quotations each person sees and what they may do to one.

import type { Hono, MiddlewareHandler } from "hono";
import { z } from "zod";
import type { Database } from "../db/index";
import { type Env, idParam, Refusal, readBody } from "../http";
import { PAPER_MAX_BYTES } from "../orders/service";
import type { QuotationInput } from "../types";
import {
  addQuotationFile,
  answerQuotation,
  cancelQuotation,
  listQuotations,
  makeQuotation,
  QUOTATION_VIA,
  quotationDetail,
  quotationDoc,
  readQuotationFile,
  removeQuotationFile,
  reviseQuotation,
  saveQuotation,
  sendQuotation,
  setQuotationPo,
} from "./service";

const optional = (max: number) => z.string().trim().max(max, `Keep it under ${max} characters.`).nullish();
const date = z.string({ error: "Pick the last day the rates hold." }).regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the last day the rates hold.");

/** The order form's own lines, so a quotation and its order read the same. */
const items = z
  .array(
    z.object({
      medicineId: z.number({ error: "Pick a medicine." }).int().positive("Pick a medicine."),
      qty: z.number({ error: "Type how many." }).int("Use a whole number.").positive("Type how many.").max(1_000_000, "That is too many."),
      priceKind: z.string().min(1, "Pick a price.").max(20),
      unitPrice: z.number().int().min(0, "Type the rate.").max(1_000_000_00, "That rate is too high.").nullish(),
      reason: optional(300),
      free: z.boolean().optional(),
        bundleId: z.number().int().positive().nullish(),
    }),
  )
  .min(1, "Add at least one medicine.")
  .max(60, "That is too many lines for one quotation.");

const terms = {
  items,
  validUntil: date,
  paymentTerm: optional(60),
  deliveryAddress: optional(300),
  note: optional(500),
  asked: optional(1000),
  theirRef: optional(60),
};
const quotationInput = z.object({
  customerId: z.number({ error: "Pick the customer." }).int().positive("Pick the customer."),
  ...terms,
});
const versionInput = z.object(terms);

export function quotationRoutes(app: Hono<Env>, db: Database, signedIn: MiddlewareHandler<Env>): void {
  for (const path of ["/api/quotations", "/api/quotations/*", "/api/quotation-files/*"]) app.use(path, signedIn);

  app.get("/api/quotations", async (c) => {
    const query = c.req.query();
    return c.json(
      await listQuotations(db, c.get("me"), { tab: query.tab, q: query.q, customerId: Number(query.customer) || undefined }),
    );
  });

  app.post("/api/quotations", async (c) => {
    const input = await readBody(c, quotationInput);
    return c.json({ id: await makeQuotation(db, c.get("me"), input as QuotationInput) });
  });

  app.get("/api/quotations/:id", async (c) => c.json(await quotationDetail(db, c.get("me"), idParam(c))));

  // As it is printed for the customer: the newest version, or ?v= an older one.
  app.get("/api/quotations/:id/doc", async (c) =>
    c.json(await quotationDoc(db, c.get("me"), idParam(c), Number(c.req.query("v")) || undefined)),
  );

  // The draft changed before it goes out.
  app.post("/api/quotations/:id/save", async (c) => {
    const input = await readBody(c, versionInput);
    await saveQuotation(db, c.get("me"), idParam(c), input as Omit<QuotationInput, "customerId">);
    return c.json({ ok: true });
  });

  app.post("/api/quotations/:id/send", async (c) => {
    const input = await readBody(c, z.object({ via: z.enum(QUOTATION_VIA as [string, ...string[]], { error: "Say how it was sent." }) }));
    await sendQuotation(db, c.get("me"), idParam(c), input.via as (typeof QUOTATION_VIA)[number]);
    return c.json({ ok: true });
  });

  // What the customer said: yes, another rate, or no.
  app.post("/api/quotations/:id/answer", async (c) => {
    const input = await readBody(
      c,
      z.object({
        answer: z.enum(["accepted", "asked", "refused"], { error: "Say what they answered." }),
        note: optional(500),
        customerPo: optional(60),
      }),
    );
    await answerQuotation(db, c.get("me"), idParam(c), input);
    return c.json({ ok: true });
  });

  // Another rate after the customer saw it: a new version, the old ones kept.
  app.post("/api/quotations/:id/revise", async (c) => {
    const input = await readBody(c, versionInput);
    return c.json({ version: await reviseQuotation(db, c.get("me"), idParam(c), input as Omit<QuotationInput, "customerId">) });
  });

  app.post("/api/quotations/:id/po", async (c) => {
    const input = await readBody(c, z.object({ customerPo: optional(60) }));
    await setQuotationPo(db, c.get("me"), idParam(c), input.customerPo ?? null);
    return c.json({ ok: true });
  });

  app.post("/api/quotations/:id/cancel", async (c) => {
    const input = await readBody(c, z.object({ reason: z.string({ error: "Say why it is cancelled." }).trim().min(1, "Say why it is cancelled.").max(300) }));
    await cancelQuotation(db, c.get("me"), idParam(c), input.reason);
    return c.json({ ok: true });
  });

  // A photo or PDF on a quotation: multipart, with `file` and `kind` (request, po).
  app.post("/api/quotations/:id/files", async (c) => {
    const length = Number(c.req.header("content-length") ?? 0);
    if (length > PAPER_MAX_BYTES + 64 * 1024) throw new Refusal(400, "invalid", "That file is over 10 MB. Take the photo again.", "file");
    const body = await c.req.parseBody().catch(() => ({}) as Record<string, unknown>);
    const file = body.file;
    if (!(file instanceof File)) throw new Refusal(400, "invalid", "Attach a photo or a PDF.", "file");
    const id = await addQuotationFile(db, c.get("me"), idParam(c), {
      kind: String(body.kind ?? ""),
      name: file.name,
      mime: file.type,
      bytes: new Uint8Array(await file.arrayBuffer()),
    });
    return c.json({ id });
  });

  app.get("/api/quotation-files/:id", async (c) => {
    const file = await readQuotationFile(db, c.get("me"), idParam(c));
    return c.body(file.bytes as Uint8Array<ArrayBuffer>, 200, {
      "content-type": file.mime,
      "content-disposition": `inline; filename="${encodeURIComponent(file.name)}"`,
      "x-content-type-options": "nosniff",
      "cache-control": "private, max-age=604800, immutable",
    });
  });

  app.post("/api/quotation-files/:id/remove", async (c) => {
    await removeQuotationFile(db, c.get("me"), idParam(c));
    return c.json({ ok: true });
  });
}
