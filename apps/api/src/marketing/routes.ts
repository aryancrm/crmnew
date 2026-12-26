// Marketing activities' addresses (marketing/service.ts). The request and its files go as one form:
// `data` (the request as JSON) and the files under their kind (request, receipt, acknowledgement).
// The approval link's two addresses need no sign-in: the link itself is the key, once, for 7 days.

import type { Context, Hono, MiddlewareHandler } from "hono";
import { z } from "zod";
import type { Database } from "../db/index";
import type { IncomingFile } from "../files/store";
import { type Env, idParam, plainIssue, Refusal, readBody } from "../http";
import {
  addFile,
  type Decision,
  decideRequest,
  fileRequest,
  financeReturn,
  type JournalIn,
  linkDecide,
  linkPage,
  liquidate,
  liquidationPost,
  liquidationReturn,
  MA_FILE_MAX,
  type MaInput,
  maChoices,
  maDetail,
  maFile,
  maList,
  maSettings,
  releaseRequest,
  resendLink,
  resubmitRequest,
  saveDepartment,
  saveRoute,
  withdrawRequest,
} from "./service";
import type { MaFileKind } from "./shared";

const centavos = z.number().int();
const input = z.object({
  departmentId: z.number().int().positive({ message: "Choose a department from the list." }),
  area: z.string().max(400).nullish(),
  dateNeeded: z.string().max(10).nullish(),
  types: z.array(z.string().max(120)).max(20),
  other: z.string().max(200).nullish(),
  title: z.string().max(400),
  purpose: z.string().max(4000),
  description: z.string().max(1000),
  personnelIncluded: z.string().max(2000).nullish(),
  targetClient: z.string().max(600),
  targetLocation: z.string().max(600),
  attendees: z.number().int(),
  startDate: z.string().max(10),
  endDate: z.string().max(10),
  fund: centavos,
  clients: z.array(z.object({ customerId: z.number().int().positive(), target: centavos })).max(60),
  products: z
    .array(z.object({ medicineId: z.number().int().positive().nullish(), name: z.string().max(300), price: centavos, discountPct: z.number(), qty: z.number() }))
    .max(30),
  returnsPct: z.number(),
  roiRemarks: z.string().max(4000),
  requestType: z.enum(["cash_advance", "reimbursement", "sponsorship"]),
  bankAccountName: z.string().max(300).nullish(),
  bankAccountNumber: z.string().max(60).nullish(),
  bankName: z.string().max(160).nullish(),
  note: z.string().max(2000).nullish(),
});
const decision = z.object({
  decision: z.enum(["approve", "return", "reject"]),
  note: z.string().max(2000).nullish(),
  amount: centavos.nullish(),
});
const journal = z.object({
  date: z.string().max(10),
  company: z.string().max(80),
  department: z.string().max(120),
  pic: z.string().max(200).nullish(),
  lines: z
    .array(z.object({ account: z.string().max(200), description: z.string().max(500).nullish(), debit: centavos.nonnegative(), credit: centavos.nonnegative() }))
    .min(2, "A journal needs at least two lines.")
    .max(20, "At most 20 lines."),
});

const KINDS: MaFileKind[] = ["request", "receipt", "acknowledgement", "liquidation"];

/** The form: its JSON under `data`, its files under their kind. */
async function formOf(c: Context<Env>): Promise<{ data: unknown; files: { kind: MaFileKind; file: IncomingFile }[] }> {
  const length = Number(c.req.header("content-length") ?? 0);
  if (length > 45 * 1024 * 1024) throw new Refusal(400, "invalid", "The files are too big together (45 MB at most at once).", "files");
  const body = await c.req.parseBody({ all: true }).catch(() => ({}) as Record<string, unknown>);
  let data: unknown = {};
  if (typeof body.data === "string")
    try {
      data = JSON.parse(body.data);
    } catch {
      throw new Refusal(400, "invalid", "The form didn't come through. Try again.");
    }
  const files: { kind: MaFileKind; file: IncomingFile }[] = [];
  for (const kind of KINDS) {
    const raw = body[kind];
    for (const one of Array.isArray(raw) ? raw : raw ? [raw] : [])
      if (one instanceof File && one.size > 0) {
        if (one.size > MA_FILE_MAX) throw new Refusal(400, "invalid", `${one.name} is over 15 MB.`, "files");
        files.push({ kind, file: { name: one.name, mime: one.type || "application/octet-stream", bytes: new Uint8Array(await one.arrayBuffer()) } });
      }
  }
  return { data, files };
}

const parsed = <T>(schema: z.ZodType<T>, data: unknown): T => {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new Refusal(400, "invalid", issue ? plainIssue(issue) : "Check the form.", issue?.path.join("."));
  }
  return result.data;
};

const fileReply = (c: Context, file: { name: string; mime: string; bytes: Uint8Array }) =>
  c.body(file.bytes as Uint8Array<ArrayBuffer>, 200, {
    "content-type": file.mime,
    "content-disposition": `inline; filename="${encodeURIComponent(file.name)}"`,
    "x-content-type-options": "nosniff",
    "cache-control": "private, no-cache",
  });

export function marketingRoutes(app: Hono<Env>, db: Database, signedIn: MiddlewareHandler<Env>) {
  // The emailed link: no sign-in (its own key).
  app.get("/api/mktg-link/:token", async (c) => {
    c.header("cache-control", "no-store");
    return c.json(await linkPage(db, c.req.param("token")));
  });
  app.post("/api/mktg-link/:token", async (c) => {
    await linkDecide(db, c.req.param("token"), (await readBody(c, decision)) as Decision);
    return c.json({ ok: true });
  });

  app.use("/api/marketing/*", signedIn);
  app.use("/api/marketing", signedIn);
  app.get("/api/marketing", async (c) => c.json(await maList(db, c.get("me"))));
  app.get("/api/marketing/choices", async (c) => c.json(await maChoices(db, c.get("me"))));
  app.get("/api/marketing/settings", async (c) => c.json(await maSettings(db, c.get("me"))));
  app.post("/api/marketing/settings/departments", async (c) => {
    const body = await readBody(
      c,
      z.object({ id: z.number().int().positive().nullish(), name: z.string().max(200), active: z.boolean(), commitmentMonths: z.number().int(), unitIds: z.array(z.number().int().positive()).max(200) }),
    );
    return c.json(await saveDepartment(db, c.get("me"), body));
  });
  app.post("/api/marketing/settings/routes", async (c) => {
    const body = await readBody(
      c,
      z.object({
        scope: z.string().max(40),
        steps: z
          .array(
            z.object({
              label: z.string().max(120),
              kind: z.enum(["team_lead", "head", "management", "person"]),
              personId: z.number().int().positive().nullish(),
              appliesTo: z.array(z.enum(["medrep", "team_lead", "head", "other"])).nullish(),
            }),
          )
          .max(8),
      }),
    );
    await saveRoute(db, c.get("me"), body);
    return c.json({ ok: true });
  });
  app.post("/api/marketing", async (c) => {
    const form = await formOf(c);
    return c.json(await fileRequest(db, c.get("me"), parsed(input, form.data) as MaInput, form.files));
  });
  app.get("/api/marketing/:id", async (c) => c.json(await maDetail(db, c.get("me"), idParam(c))));
  app.post("/api/marketing/:id/resubmit", async (c) => {
    const form = await formOf(c);
    await resubmitRequest(db, c.get("me"), idParam(c), parsed(input, form.data) as MaInput, form.files);
    return c.json({ ok: true });
  });
  app.post("/api/marketing/:id/decide", async (c) => {
    await decideRequest(db, c.get("me"), idParam(c), (await readBody(c, decision)) as Decision);
    return c.json({ ok: true });
  });
  app.post("/api/marketing/:id/withdraw", async (c) => {
    await withdrawRequest(db, c.get("me"), idParam(c));
    return c.json({ ok: true });
  });
  app.post("/api/marketing/:id/resend", async (c) => {
    await resendLink(db, c.get("me"), idParam(c));
    return c.json({ ok: true });
  });
  app.post("/api/marketing/:id/finance-return", async (c) => {
    const body = await readBody(c, z.object({ note: z.string().max(1000) }));
    await financeReturn(db, c.get("me"), idParam(c), body.note);
    return c.json({ ok: true });
  });
  app.post("/api/marketing/:id/release", async (c) => {
    await releaseRequest(db, c.get("me"), idParam(c), (await readBody(c, journal)) as JournalIn);
    return c.json({ ok: true });
  });
  app.post("/api/marketing/:id/liquidation", async (c) => {
    const form = await formOf(c);
    const body = parsed(z.object({ spent: centavos, remarks: z.string().max(4000).nullish() }), form.data);
    await liquidate(
      db,
      c.get("me"),
      idParam(c),
      body,
      form.files.filter((one) => one.kind === "liquidation").map((one) => one.file),
    );
    return c.json({ ok: true });
  });
  app.post("/api/marketing/:id/liquidation/return", async (c) => {
    const body = await readBody(c, z.object({ note: z.string().max(1000) }));
    await liquidationReturn(db, c.get("me"), idParam(c), body.note);
    return c.json({ ok: true });
  });
  app.post("/api/marketing/:id/liquidation/post", async (c) => {
    await liquidationPost(db, c.get("me"), idParam(c), (await readBody(c, journal)) as JournalIn);
    return c.json({ ok: true });
  });
  app.post("/api/marketing/:id/files", async (c) => {
    const form = await formOf(c);
    const one = form.files[0];
    if (!one) throw new Refusal(400, "invalid", "Attach the file.", "files");
    await addFile(db, c.get("me"), idParam(c), one.kind, one.file);
    return c.json({ ok: true });
  });
  app.get("/api/marketing/:id/files/:file", async (c) => fileReply(c, await maFile(db, c.get("me"), idParam(c), idParam(c, "file"))));
}
