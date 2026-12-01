// A team lead's (or head's) team, from the seats under them; the CEO and the Admin any box.

import type { Hono, MiddlewareHandler } from "hono";
import { z } from "zod";
import type { Database } from "../db/index";
import { type Env, idParam, readBody } from "../http";
import { teamAccounts } from "./accounts";
import { seatOwed, seatOwnCustomers, seatSold, switchPeople, teamActivity, teamBoard, territories } from "./service";
import { orderWays } from "./ways";
import { doctorHistory, headquarters, hqDoctors, myHqDoctors, teamHqs } from "./headquarters";
import { addHq, closeHq, hqPeople, renameHq, setHqPerson, setHqTowns } from "./hq-change";
import { hqOnline } from "./hq-online";
import { salesVsTarget } from "./sales-target";
import { teamDoctorsMonth, teamLetters, teamMonths, teamOnlineMonth } from "./health";

const hqName = z.string({ error: "Name the HQ." }).trim().min(1, "Name the HQ.").max(40, "Keep the HQ's name under 40 characters.");
const personId = z.number({ error: "Pick the person." }).int("Pick the person.").positive("Pick the person.");

export function teamRoutes(app: Hono<Env>, db: Database, signedIn: MiddlewareHandler<Env>): void {
  app.use("/api/team/board", signedIn);
  app.use("/api/team/switch-people", signedIn);
  // The team switch's counts, as the board counts each box's people (a person once; 29 Nov).
  app.get("/api/team/switch-people", async (c) => c.json(await switchPeople(db, c.get("me"))));
  app.use("/api/team/accounts", signedIn);
  // The team's customers (a box picked: its own), with their buying, gaps, money owed and calls.
  app.get("/api/team/accounts", async (c) => c.json(await teamAccounts(db, c.get("me"))));
  app.use("/api/team/seat/*", signedIn);
  // A lead's own work's customers, for their own page (28 Nov, "His own line").
  app.get("/api/team/seat/:id/customers", async (c) => c.json(await seatOwnCustomers(db, c.get("me"), idParam(c))));
  // What a seat's customers owe, customer by customer: the board's "They owe", opened (28 Nov).
  app.get("/api/team/seat/:id/owed", async (c) => c.json(await seatOwed(db, c.get("me"), idParam(c))));
  app.get("/api/team/seat/:id/sold", async (c) =>
    c.json(await seatSold(db, c.get("me"), idParam(c), { from: c.req.query("from"), to: c.req.query("to") })),
  );
  app.use("/api/team/territories", signedIn);
  // The map: each area of the seats in view, the shapes its cities cover (read, never typed).
  app.get("/api/team/territories", async (c) =>
    c.json(await territories(db, c.get("me"), { unitId: Number(c.req.query("unit")) || null })),
  );
  app.use("/api/headquarters", signedIn);
  // Each HQ of the team: who works it, who did before, what it sold this month and today (27 Nov).
  app.get("/api/headquarters", async (c) => c.json(await headquarters(db, c.get("me"), { month: c.req.query("month") })));
  app.use("/api/headquarters/*", signedIn);
  // One doctor's whole history in the team, by their name's key (28 Nov).
  app.get("/api/headquarters/doctor", async (c) => c.json(await doctorHistory(db, c.get("me"), c.req.query("key") ?? "")));
  // A MedRep's own HQ's doctors, as Headquarters shows them (28 Nov, PLAN 31).
  app.get("/api/headquarters/mine/doctors", async (c) => c.json(await myHqDoctors(db, c.get("me"), { month: c.req.query("month") })));
  // One HQ's doctors: who sent patients (referral), who bought (dispense) (28 Nov).
  app.get("/api/headquarters/:seatId/doctors", async (c) =>
    c.json(await hqDoctors(db, c.get("me"), Number(c.req.param("seatId")) || 0, { month: c.req.query("month") })),
  );
  // One Online desk HQ's month: the cases from Messenger and the websites, not doctors (28 Nov).
  app.get("/api/headquarters/:seatId/online", async (c) =>
    c.json(await hqOnline(db, c.get("me"), Number(c.req.param("seatId")) || 0, { month: c.req.query("month") })),
  );
  // The head makes, renames and closes HQs and decides who works each (28 Nov, PLAN 264).
  app.get("/api/headquarters/people", async (c) => c.json(await hqPeople(db, c.get("me"))));
  app.post("/api/headquarters", async (c) => {
    const body = await readBody(
      c,
      z.object({ unitId: z.number({ error: "Pick the channel." }).int().positive(), name: hqName, personId: personId.nullable().optional() }),
    );
    return c.json(await addHq(db, c.get("me"), body), 201);
  });
  app.patch("/api/headquarters/:id", async (c) => {
    await renameHq(db, c.get("me"), idParam(c), await readBody(c, z.object({ name: hqName })));
    return c.json({ ok: true });
  });
  app.post("/api/headquarters/:id/person", async (c) => {
    await setHqPerson(db, c.get("me"), idParam(c), await readBody(c, z.object({ personId: personId.nullable() })));
    return c.json({ ok: true });
  });
  // The towns an HQ covers, the head's to set (28 Nov, PLAN 31).
  app.post("/api/headquarters/:id/towns", async (c) => {
    await setHqTowns(db, c.get("me"), idParam(c), await readBody(c, z.object({ towns: z.array(z.string().max(80)).max(60) })));
    return c.json({ ok: true });
  });
  app.post("/api/headquarters/:id/close", async (c) => {
    await closeHq(db, c.get("me"), idParam(c));
    return c.json({ ok: true });
  });
  app.use("/api/team/sales-vs-target", signedIn);
  // Each HQ's target, sold, balance to do and today, as the team's sheet (28 Nov, PLAN 272).
  app.get("/api/team/sales-vs-target", async (c) => c.json(await salesVsTarget(db, c.get("me"), { month: c.req.query("month") })));
  // A head's business at a glance (28 Nov, his plan's points 6, 7, 9 and 10).
  for (const path of ["/api/team/months", "/api/team/doctors-month", "/api/team/online-month", "/api/team/letters"]) app.use(path, signedIn);
  app.get("/api/team/months", async (c) => c.json(await teamMonths(db, c.get("me"))));
  app.get("/api/team/doctors-month", async (c) => c.json(await teamDoctorsMonth(db, c.get("me"))));
  app.get("/api/team/online-month", async (c) => c.json(await teamOnlineMonth(db, c.get("me"))));
  app.get("/api/team/letters", async (c) => c.json(await teamLetters(db, c.get("me"))));
  app.use("/api/team/hqs", signedIn);
  // Each person's HQ in the team in view, for the pages that name people (28 Nov, PLAN 269).
  app.get("/api/team/hqs", async (c) => c.json(await teamHqs(db, c.get("me"))));
  app.use("/api/team/ways", signedIn);
  // How the month's orders came: the doctor dispensing, the doctor's referral, and the rest (27 Nov).
  app.get("/api/team/ways", async (c) => c.json(await orderWays(db, c.get("me"), { month: c.req.query("month") })));
  app.use("/api/team/activity", signedIn);
  app.get("/api/team/activity", async (c) => c.json(await teamActivity(db, c.get("me"), Number(c.req.query("unit")) || null)));
  app.get("/api/team/board", async (c) =>
    c.json(
      await teamBoard(db, c.get("me"), {
        unitId: Number(c.req.query("unit")) || null,
        from: c.req.query("from"),
        to: c.req.query("to"),
      }),
    ),
  );
}
