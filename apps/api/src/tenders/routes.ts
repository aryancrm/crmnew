// Government tenders and the company's eligibility papers.

import type { Hono, MiddlewareHandler } from "hono";
import { z } from "zod";
import type { Database } from "../db/index";
import { type Env, idParam, readBody } from "../http";
import { feedSince, foundCount, foundDetail, listFound, makeTender, noteRun, robotKnown, robotMolecules, screenAllFound, screenFound, takeFound, takeScreened } from "./finder";
import { fetchNow } from "./fetch-now";
import { addBidHospital, bidHospitals, designateHospital } from "./hospitals";
import { bidProducts } from "./products";
import { screenedTenders } from "./screened";
import { laptopCode, laptopFile, laptopStep } from "./laptop-login";
import { foundFile, keepPaper, noteRobotLogin, paperForRobot, papersKept, papersWanted, robotLoginState, robotLogins, robotProducts, screenedMarks, tryLoginAgain } from "./papers";
import { robotCaller } from "./robot-caller";
import { robotRows, writeRobotRows } from "./robot-store";
import {
  addCompanyPaper,
  bidReport,
  companyPapers,
  createTender,
  handTender,
  listTenders,
  moveTender,
  removeBidder,
  saveBidder,
  saveTender,
  setLines,
  STEPS,
  tenderDesk,
  tenderDetail,
} from "./service";

const REASONS = ["lowest", "lower_price", "above_abc", "documents", "post_disqualified", "failed_bidding", "other"] as const;
const BIDDER = z.object({
  name: z.string().trim().min(2, "Name the bidder.").max(160),
  price: z.number().int().min(0).max(1_000_000_000_000).nullish(),
  lines: z.array(z.object({ medicineId: z.number().int().positive(), unitPrice: z.number().int().min(0) })).max(200).optional(),
  disqualified: z.boolean().optional(),
  note: z.string().max(500).nullish(),
});

const DAY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the day.");
const MONEY = z.number().int().min(0).max(1_000_000_000_000);
const MODES = ["competitive_bidding", "limited_source", "direct_contracting", "direct_acquisition", "repeat_order", "small_value", "negotiated", "direct_sales", "other"] as const;

export function tenderRoutes(app: Hono<Env>, db: Database, signedIn: MiddlewareHandler<Env>): void {
  for (const path of ["/api/tenders", "/api/tenders/*", "/api/company-papers", "/api/bidding/*"]) app.use(path, signedIn);

  // The bidding team's assigned persons (2 and 3 Dec 2026): who handles which hospital's bids.
  app.get("/api/bidding/hospitals", async (c) => c.json(await bidHospitals(db, c.get("me"), (c.req.query("q") ?? "").slice(0, 80))));
  const otherNames = z.array(z.string().max(200)).max(20);
  app.post("/api/bidding/hospitals", async (c) => {
    const input = await readBody(c, z.object({ name: z.string().min(1).max(200), otherNames: otherNames.default([]), personId: z.number().int().positive() }));
    return c.json(await addBidHospital(db, c.get("me"), input));
  });
  app.post("/api/bidding/hospitals/:id", async (c) => {
    const input = await readBody(c, z.object({ personId: z.number().int().positive().nullable(), otherNames: otherNames.optional() }));
    await designateHospital(db, c.get("me"), idParam(c), input.personId, input.otherNames);
    return c.json({ ok: true });
  });
  // The bidding team's product list (3 Dec 2026): the medicines the tenders are screened against.
  app.get("/api/bidding/products", async (c) => c.json(await bidProducts(db, c.get("me"))));
  // Every screened tender, with its lines for our molecules (3 Dec 2026, the old Screened Tenders page).
  app.get("/api/bidding/screened", async (c) => c.json(await screenedTenders(db, c.get("me"))));
  // A tender handed to another of the team (routing, or a lead stepping in as backup).
  app.post("/api/tenders/:id/hand", async (c) => {
    const input = await readBody(c, z.object({ personId: z.number().int().positive() }));
    await handTender(db, c.get("me"), idParam(c), input.personId);
    return c.json({ ok: true });
  });
  app.get("/api/tenders", async (c) => c.json(await listTenders(db, c.get("me"))));
  app.get("/api/tenders/desk", async (c) => c.json(await tenderDesk(db, c.get("me"))));
  // The bid report: every price read, won or lost and why, by agency, securities, what is coming.
  app.get("/api/tenders/report", async (c) =>
    c.json(await bidReport(db, c.get("me"), { from: c.req.query("from"), to: c.req.query("to") })),
  );
  // The other bids read at the opening (the abstract of bids), written on the tender.
  app.post("/api/tenders/:id/bidders", async (c) => {
    const input = await readBody(c, BIDDER);
    return c.json(await saveBidder(db, c.get("me"), Number(c.req.param("id")), input));
  });
  app.post("/api/tenders/:id/bidders/:bidder", async (c) => {
    const input = await readBody(c, BIDDER);
    return c.json(await saveBidder(db, c.get("me"), Number(c.req.param("id")), input, Number(c.req.param("bidder"))));
  });
  app.post("/api/tenders/bidders/:bidder/remove", async (c) => {
    await removeBidder(db, c.get("me"), Number(c.req.param("bidder")));
    return c.json({ ok: true });
  });
  // The tender finder (docs/PLAN.md 24): what the robot found, the team's screened list, and the
  // join that makes a found notice a tender. Before "/api/tenders/:id", which would read "found"
  // as a tender's number.
  app.get("/api/tenders/found", async (c) =>
    c.json(await listFound(db, c.get("me"), c.req.query())),
  );
  app.get("/api/tenders/found/count", async (c) => c.json(await foundCount(db, c.get("me"))));
  // Screen All: every tender listed now (the same view, search and filters as the list) not screened yet.
  app.post("/api/tenders/found/screen-all", async (c) => {
    const ask = z.record(z.string(), z.string().max(4000).nullish());
    return c.json(await screenAllFound(db, c.get("me"), await readBody(c, ask)));
  });
  // A paper of a notice, as the robot got it from PhilGEPS: downloaded, never run in the page.
  app.get("/api/tenders/found/files/:id", async (c) => {
    const file = await foundFile(db, c.get("me"), idParam(c));
    return c.body(file.bytes as Uint8Array<ArrayBuffer>, 200, {
      "content-type": file.mime,
      "content-disposition": `attachment; filename="${encodeURIComponent(file.name)}"`,
      "x-content-type-options": "nosniff",
      "cache-control": "private, max-age=86400",
    });
  });
  // The robot's PhilGEPS log-in was refused: a person, the password put right, lets it try again.
  app.post("/api/tenders/found/robot/login-again", async (c) => {
    await tryLoginAgain(db, c.get("me"));
    return c.json({ ok: true });
  });
  // Fetch now: the robot runs at once instead of at the next hour (tenders/fetch-now.ts).
  app.post("/api/tenders/found/robot/fetch", async (c) => {
    const input = await readBody(c, z.object({ portal: z.enum(["philgeps", "ps"]) }));
    return c.json(await fetchNow(db, c.get("me"), input.portal));
  });
  // Connect PS-PhilGEPS from a team laptop (tenders/laptop-login.ts): a one-time log-in code for the
  // page's link, or the laptop's one-time setup file.
  app.post("/api/tenders/found/ps/connect", async (c) => {
    const input = await readBody(c, z.object({ purpose: z.enum(["login", "setup"]) }));
    const crmUrl = process.env.WEB_URL || c.req.header("origin") || "http://localhost:5180";
    return c.json(await laptopCode(db, c.get("me"), input.purpose, crmUrl));
  });
  app.get("/api/tenders/found/:id", async (c) => c.json(await foundDetail(db, c.get("me"), idParam(c))));
  app.post("/api/tenders/found/:id/screen", async (c) => {
    const input = await readBody(c, z.object({ on: z.boolean() }));
    await screenFound(db, c.get("me"), idParam(c), input.on);
    return c.json({ ok: true });
  });
  app.post("/api/tenders/found/:id/tender", async (c) => {
    const input = await readBody(
      c,
      z.object({
        agencyId: z.number().int().positive(),
        mode: z.enum(MODES),
        title: z.string().trim().min(3, "Type what the tender buys.").max(300).nullish(),
        lines: z
          .array(
            z.object({
              lineId: z.number().int().positive(),
              medicineId: z.number().int().positive(),
              qty: z.number().int("Pieces are whole numbers.").positive("Type how many pieces.").max(100_000_000),
              unitPrice: z.number().int().min(0).max(2_000_000_000),
            }),
          )
          .max(400),
      }),
    );
    return c.json(await makeTender(db, c.get("me"), idParam(c), input));
  });
  app.get("/api/tenders/:id", async (c) => c.json(await tenderDetail(db, c.get("me"), Number(c.req.param("id")))));
  app.post("/api/tenders", async (c) => {
    const input = await readBody(
      c,
      z.object({
        agencyId: z.number().int().positive(),
        title: z.string().trim().min(3, "Type what the tender buys."),
        philgepsRef: z.string().max(60).nullish(),
        mode: z.enum(MODES),
        abc: MONEY.nullish(),
        postedOn: DAY.nullish(),
        prebidOn: DAY.nullish(),
        deadlineAt: z.string().nullish(),
        openingOn: DAY.nullish(),
      }),
    );
    return c.json(await createTender(db, c.get("me"), input));
  });
  app.post("/api/tenders/:id", async (c) => {
    const input = await readBody(
      c,
      z.object({
        philgepsRef: z.string().max(60).nullish(),
        abc: MONEY.nullish(),
        prebidOn: DAY.nullish(),
        deadlineAt: z.string().nullish(),
        openingOn: DAY.nullish(),
        bidSecurityForm: z.string().max(60).nullish(),
        bidSecurityAmount: MONEY.nullish(),
        bidSecurityBackOn: DAY.nullish(),
        performanceSecurityForm: z.string().max(60).nullish(),
        performanceSecurityAmount: MONEY.nullish(),
        performanceSecurityBackOn: DAY.nullish(),
        retentionAmount: MONEY.nullish(),
        retentionBackOn: DAY.nullish(),
        deliverBy: DAY.nullish(),
        papers: z.array(z.object({ paper: z.string(), done: z.boolean() })).nullish(),
      }),
    );
    await saveTender(db, c.get("me"), Number(c.req.param("id")), {
      ...input,
      papers: input.papers ?? undefined,
    } as Parameters<typeof saveTender>[3]);
    return c.json({ ok: true });
  });
  app.post("/api/tenders/:id/lines", async (c) => {
    const input = await readBody(
      c,
      z.object({ lines: z.array(z.object({ medicineId: z.number().int().positive(), qty: z.number().int().positive(), unitPrice: z.number().int().min(0) })).min(1, "Add the medicines bid.") }),
    );
    await setLines(db, c.get("me"), Number(c.req.param("id")), input.lines);
    return c.json({ ok: true });
  });
  app.post("/api/tenders/:id/step", async (c) => {
    const input = await readBody(
      c,
      z.object({
        step: z.enum(STEPS as [string, ...string[]]),
        note: z.string().max(500).nullish(),
        on: DAY.nullish(),
        winningBid: MONEY.nullish(),
        reason: z.enum(REASONS).nullish(),
      }),
    );
    await moveTender(db, c.get("me"), Number(c.req.param("id")), input as Parameters<typeof moveTender>[3]);
    return c.json({ ok: true });
  });
  // The laptop's side of Connect PS-PhilGEPS: no sign-in on a laptop, a one-time code instead. The same
  // address the bidding system's log-in module calls (<site>/api/ps-philgeps/laptop), so it runs unchanged.
  app.post("/api/ps-philgeps/laptop", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Parameters<typeof laptopStep>[1];
    const answer = await laptopStep(db, body && typeof body === "object" ? body : {});
    return c.json(answer.body, answer.status);
  });
  app.get("/api/ps-philgeps/laptop", (c) =>
    c.body(laptopFile(c.req.query("code"), c.req.query("file") ?? ""), 200, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }),
  );
  app.get("/api/company-papers", async (c) => c.json(await companyPapers(db)));
  app.post("/api/company-papers", async (c) => {
    const input = await readBody(c, z.object({ name: z.string().trim().min(2), number: z.string().max(80).nullish(), expiresOn: DAY.nullish(), note: z.string().max(300).nullish() }));
    await addCompanyPaper(db, c.get("me"), input);
    return c.json({ ok: true });
  });
}

/** The robot's own door (docs/PLAN.md 24): the tender finder's worker is no person, so it has no
 *  sign-in; on every call it shows who it is (tenders/robot-caller.ts: this repository's own
 *  GitHub workflow, by GitHub's signature, or the key TENDER_FINDER_KEY). It may ask which
 *  molecules are ours and which notices are already read, and hand in what it found and how its
 *  run went. Nothing else of the CRM opens that way. */
export function tenderFinderDoor(app: Hono<Env>, db: Database): void {
  app.use("/webhooks/tender-finder/*", async (c, next) => {
    const caller = await robotCaller(c.req.header("authorization"));
    if (caller === "off") return c.json({ error: { code: "not_set_up", message: "The tender finder's robot has no way in on this server." } }, 503);
    if (caller === "no") return c.json({ error: { code: "not_allowed", message: "Not the tender finder's robot." } }, 401);
    await next();
  });
  const SOURCE = z.enum(["philgeps", "ps"]);
  app.get("/webhooks/tender-finder/molecules", async (c) => c.json(await robotMolecules(db)));
  app.post("/webhooks/tender-finder/known", async (c) => {
    const input = await readBody(c, z.object({ source: SOURCE.default("philgeps"), refs: z.array(z.string().min(1).max(60)).max(1000) }));
    return c.json(await robotKnown(db, input.source, input.refs));
  });
  app.post("/webhooks/tender-finder/notices", async (c) => {
    const input = await readBody(
      c,
      z.object({
        notices: z
          .array(
            z.object({
              source: SOURCE.optional(),
              ref_no: z.string().trim().min(1).max(60),
              title: z.string().max(4000),
              procuring_entity: z.string().max(1000).nullish(),
              publish_date: z.string().max(40).nullish(),
              closing_date: z.string().max(40).nullish(),
              abc_amount: z.number().nullish(),
              detail_link: z.string().max(1000).nullish(),
              items_text: z.string().max(400_000).nullish(),
              details: z.record(z.string(), z.unknown()).nullish(),
            }),
          )
          .min(1)
          .max(50),
      }),
    );
    return c.json(await takeFound(db, input.notices));
  });
  // The tender papers (tenders/papers.ts): our medicines as the paper reader's product list, the
  // notices whose papers it looks after, a paper handed in or asked back, and its PhilGEPS log-ins.
  app.get("/webhooks/tender-finder/products", async (c) => c.json(await robotProducts(db)));
  app.get("/webhooks/tender-finder/papers", async (c) => c.json(await papersWanted(db)));
  app.post("/webhooks/tender-finder/papers/file", async (c) => {
    const ref = (c.req.query("ref") ?? "").trim();
    const path = (c.req.query("path") ?? "").trim();
    const name = (c.req.query("name") ?? "").trim();
    if (!ref || !path || !name || ref.length > 60 || path.length > 400) return c.json({ error: { code: "invalid", message: "Say the notice, the file's path and its name." } }, 400);
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    return c.json(await keepPaper(db, { source: c.req.query("source") === "ps" ? "ps" : "philgeps", ref, path, name, bulletin: c.req.query("kind") === "bulletin", bytes }));
  });
  app.get("/webhooks/tender-finder/papers/file", async (c) => {
    const bytes = await paperForRobot(db, c.req.query("source") === "ps" ? "ps" : "philgeps", (c.req.query("ref") ?? "").trim(), (c.req.query("path") ?? "").trim());
    if (!bytes) return c.json({ error: { code: "not_found", message: "No such paper." } }, 404);
    return c.body(bytes as Uint8Array<ArrayBuffer>, 200, { "content-type": "application/octet-stream" });
  });
  app.get("/webhooks/tender-finder/login-state", async (c) => c.json(await robotLoginState(db)));
  app.get("/webhooks/tender-finder/logins", async (c) => c.json(await robotLogins(db, (c.req.query("site") ?? "philgeps").slice(0, 40), c.req.query("since") ?? null)));
  app.post("/webhooks/tender-finder/logins", async (c) => {
    const input = await readBody(
      c,
      z.object({
        site: z.string().min(1).max(40),
        outcome: z.enum(["started", "submitted", "ok", "rejected", "busy", "error", "cancelled", "unset"]),
        detail: z.string().max(2000).nullish(),
        source: z.string().max(40).nullish(),
      }),
    );
    await noteRobotLogin(db, input);
    return c.json({ ok: true });
  });
  // The bidding team's own system hands over while it moves in (docs/PLAN.md 25): what it
  // screened, and since when it has handed over.
  // The robots' own records (tenders/robot-store.ts): a table's rows, rows handed in or taken away.
  app.get("/webhooks/tender-finder/store", async (c) => c.json({ rows: await robotRows(db, c.req.query("table") ?? "") }));
  app.post("/webhooks/tender-finder/store", async (c) => {
    const input = await readBody(
      c,
      z.object({
        table: z.string().min(3).max(40),
        upsert: z.array(z.object({ key: z.string().min(1).max(300), value: z.record(z.string(), z.unknown()) })).max(500).optional(),
        remove: z.array(z.string().min(1).max(300)).max(500).optional(),
      }),
    );
    return c.json(await writeRobotRows(db, input.table, input));
  });
  // What is screened in the CRM, and the papers it keeps of one notice: the robot keeps the files
  // of screened tenders and does not download again what the CRM has.
  app.get("/webhooks/tender-finder/screened", async (c) => c.json(await screenedMarks(db)));
  app.get("/webhooks/tender-finder/papers/list", async (c) =>
    c.json(await papersKept(db, c.req.query("source") === "ps" ? "ps" : "philgeps", (c.req.query("ref") ?? "").trim())),
  );
  app.get("/webhooks/tender-finder/feed-state", async (c) => c.json(await feedSince(db)));
  app.post("/webhooks/tender-finder/screened", async (c) => {
    const input = await readBody(
      c,
      z.object({ marks: z.array(z.object({ source: SOURCE, ref: z.string().trim().min(1).max(60), by: z.string().max(200).nullish(), at: z.string().max(40).nullish() })).max(2000) }),
    );
    return c.json(await takeScreened(db, input.marks));
  });
  app.post("/webhooks/tender-finder/run", async (c) => {
    const input = await readBody(
      c,
      z.object({
        source: SOURCE.optional(),
        trigger: z.string().max(40).nullish(),
        status: z.enum(["success", "failed"]),
        summary: z.string().max(2000).nullish(),
        found: z.number().int().min(0).optional(),
        matched: z.number().int().min(0).optional(),
        fresh: z.number().int().min(0).optional(),
      }),
    );
    await noteRun(db, input);
    return c.json({ ok: true });
  });
}
