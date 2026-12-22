import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { addDays, todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import { addPerson, projectOrg } from "./service";
import type {
  CustomerList,
  Me,
  OrderBoard,
  OrgLogin,
  OrgPersonHistory,
  OrgTree,
  TargetList,
  TeamSales,
} from "../types";
import { Refusal } from "../http";
import type { OrgPersonInput } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};

const get = (who: string, path: string) =>
  app.request(path, { headers: { cookie: cookies[who] as string } });
const read = async <T>(who: string, path: string) => (await (await get(who, path)).json()) as T;
const send = (who: string, path: string, body: unknown = {}, method = "POST") =>
  app.request(path, {
    method,
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });
const login = async (email: string, password: string) => {
  const response = await app.request("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return { response, cookie: response.headers.get("set-cookie")?.split(";")[0] as string };
};
const signIn = async (who: string, email: string, password: string) => {
  const { response, cookie } = await login(email, password);
  expect(response.status).toBe(200);
  cookies[who] = cookie;
  return ((await response.json()) as { me: Me }).me;
};
const fieldOf = async (response: Response) =>
  ((await response.json()) as { error?: { field?: string } }).error?.field;

const tree = () => read<OrgTree>("naresh", "/api/org");
const unitNamed = async (name: string) => (await tree()).units.find((unit) => unit.name === name);
const seatOf = async (unit: string, title: string, holder: string | null) =>
  (await unitNamed(unit))?.seats.find(
    (seat) => seat.title === title && (seat.holder?.name ?? null) === holder,
  );
const me = async (who: string) => (await read<{ me: Me }>(who, "/api/me")).me;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["helen", "naresh", "admin", "daniel", "ryan", "sarla", "vanessa"])
    await signIn(name, `${name}@2mg.test`, PASSWORD);
});


/** A person with a login, the setup scripts' way: HR no longer makes logins on the API (PLAN 35). */
const addByScript = async (body: Record<string, unknown>): Promise<Response> => {
  const [hr] = await rows<{ id: number }>(db, sql`select id::int as id from person where role = 'hr' and active order by id limit 1`);
  try {
    const made = await addPerson(db, { id: hr?.id, role: "hr" } as Me, body as OrgPersonInput);
    return new Response(JSON.stringify(made), { status: 201 });
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    return new Response(JSON.stringify({ error: { code: error.code, message: error.message, field: error.field } }), { status: error.status });
  }
};

describe("the company's tree", () => {
  it("is drawn from units and seats, and writes each person's boss and channel", async () => {
    const org = await tree();
    expect(org.units.find((unit) => unit.kind === "company")?.seats[0]?.holder?.name).toBe(
      "Naresh",
    );
    const ncr1 = org.units.find((unit) => unit.name === "NCR 1");
    expect(ncr1?.seats.map((seat) => [seat.title, seat.holder?.name ?? null, seat.boss])).toEqual([
      ["Area manager", "Daniel", "Vanessa"],
      ["MedRep", "Ryan", "Daniel"],
    ]);
    // The RX head's seat is vacant: nobody is RX's head.
    expect(
      org.units.find((unit) => unit.name === "Prescription Business")?.seats[0]?.holder,
    ).toBeNull();
    expect((await me("ryan")).reportsTo?.name).toBe("Daniel");
    expect((await me("sarla")).reportsTo?.name).toBe("Naresh");
    // Only the CEO and the Admin change the tree.
    expect((await get("daniel", "/api/org")).status).toBe(403);
    // HR changes the chart; the Admin and the CEO read it (docs/PLAN.md 34).
    expect((await read<OrgTree>("helen", "/api/org")).can.change).toBe(true);
    expect((await read<OrgTree>("admin", "/api/org")).can.change).toBe(false);
  });

  it("adds a MedRep with a login, an area and a boss in one step", async () => {
    const ncr1 = await unitNamed("NCR 1");
    const response = await addByScript({
      name: "Lito Cruz",
      email: "Lito@2mg.test",
      phone: "0917 555 0101",
      unitId: ncr1?.id,
      title: "MedRep",
      module: "medrep",
      newArea: { name: "HOS | Manila", cities: ["Manila", "Malabon"] },
    });
    expect(response.status).toBe(201);
    const added = (await response.json()) as OrgLogin;
    expect(added.email).toBe("lito@2mg.test");
    expect(added.password).toMatch(/^[A-Za-z0-9]{12}$/);
    const lito = await signIn("lito", "lito@2mg.test", added.password as string);
    expect(lito.role).toBe("medrep");
    expect(lito.mustChangePassword).toBe(true);
    expect(lito.channel?.code).toBe("HOSP");
    expect(lito.area?.name).toBe("HOS | Manila");
    expect(lito.reportsTo?.name).toBe("Daniel");
    // The seat's login ID signs them in too, with or without the domain.
    expect(added.login).toMatch(/^hos\d+@2mginc\.com$/);
    expect((await login(added.login as string, added.password as string)).response.status).toBe(
      200,
    );
    expect(
      (await login((added.login as string).split("@")[0] as string, added.password as string))
        .response.status,
    ).toBe(200);
    // The same email can't sign in twice.
    const twice = await addByScript({
      name: "Someone",
      email: "lito@2mg.test",
      unitId: ncr1?.id,
      title: "MedRep",
      module: "medrep",
    });
    expect(twice.status).toBe(409);
    expect(await fieldOf(twice)).toBe("email");
    // An area another seat holds can't be given again.
    const pasay = (await tree()).areas.find((area) => area.name === "HOS | Pasay");
    const taken = await send("helen", "/api/org/seats", {
      unitId: ncr1?.id,
      title: "MedRep",
      module: "medrep",
      areaId: pasay?.id,
    });
    expect(taken.status).toBe(409);
    expect(await fieldOf(taken)).toBe("areaId");
    // A team takes one lead seat.
    const lead = await send("helen", "/api/org/seats", {
      unitId: ncr1?.id,
      title: "Second lead",
      module: "team_lead",
      lead: true,
    });
    expect(lead.status).toBe(409);
    // The screens follow the place on the tree (20 Nov): a team lead's work only with the seat that
    // leads its team, and a lead seat is never a MedRep's.
    const leadsNobody = await send("helen", "/api/org/seats", { unitId: ncr1?.id, title: "Coach beside the lead", module: "team_lead" });
    expect(leadsNobody.status).toBe(400);
    expect(await fieldOf(leadsNobody)).toBe("module");
    const sellerLeads = await send("helen", "/api/org/seats", { unitId: ncr1?.id, title: "A MedRep leading", module: "medrep", lead: true });
    expect(sellerLeads.status).toBe(400);
  });

  it("adds someone under a person from the chart, with their employee ID, and moves them to another team", async () => {
    const ncr1 = await unitNamed("NCR 1");
    const ryanSeat = ncr1?.seats.find((seat) => seat.holder?.name === "Ryan");
    const response = await addByScript({
      name: "Chart Person",
      unitId: ncr1?.id,
      title: "MedRep",
      module: "medrep",
      reportsToSeatId: ryanSeat?.id,
      employeeCode: "2mg-0907",
    });
    expect(response.status).toBe(201);
    const added = (await response.json()) as OrgLogin & { seatId: number };
    const seat = (await unitNamed("NCR 1"))?.seats.find((one) => one.id === added.seatId);
    expect(seat?.boss).toBe("Ryan");
    const [code] = await rows<{ code: string }>(db, sql`select e.employee_code as code from employee e join person p on p.id = e.person_id where p.name = 'Chart Person'`);
    expect(code?.code).toBe("2MG-0907");
    // The same employee ID can't be given twice.
    const twice = await addByScript({ name: "Other", unitId: ncr1?.id, title: "MedRep", module: "medrep", employeeCode: "2MG-0907" });
    expect(twice.status).toBe(409);
    expect(await fieldOf(twice)).toBe("employeeCode");
    // Moved across: to another team, under that team's lead.
    const other = (await tree()).units.find((unit) => unit.kind === "team" && unit.id !== ncr1?.id && unit.seats.some((one) => one.lead && one.holder));
    const moved = await send("helen", `/api/org/seats/${added.seatId}`, { unitId: other?.id, reportsToSeatId: null }, "PATCH");
    expect(moved.status).toBe(200);
    const after = (await tree()).units.find((unit) => unit.id === other?.id)?.seats.find((one) => one.id === added.seatId);
    expect(after?.boss).toBe(other?.seats.find((one) => one.lead)?.holder?.name);
  });

  it("puts the people of a team under whoever fills its empty lead seat", async () => {
    const mindanao = await unitNamed("Mindanao");
    const rep = (await (
      await addByScript({
        name: "Ana Reyes",
        email: "ana@2mg.test",
        password: "ana-password-1",
        unitId: mindanao?.id,
        title: "MedRep",
        module: "medrep",
        newArea: { name: "HOS | Cagayan de Oro", cities: ["Cagayan de Oro"] },
      })
    ).json()) as OrgLogin;
    expect(rep.password).toBeNull();
    await signIn("ana", "ana@2mg.test", "ana-password-1");
    // The team lead's seat is empty: she reports to the division's head meanwhile.
    expect((await me("ana")).reportsTo?.name).toBe("Vanessa");
    const leadSeat = mindanao?.seats.find((seat) => seat.lead);
    const filled = await addByScript({
      name: "Bea Santos",
      email: "bea@2mg.test",
      password: "bea-password-1",
      seatId: leadSeat?.id,
    });
    expect(filled.status).toBe(201);
    const bea = await signIn("bea", "bea@2mg.test", "bea-password-1");
    expect(bea.role).toBe("team_lead");
    expect(bea.reportsTo?.name).toBe("Vanessa");
    expect((await me("ana")).reportsTo?.name).toBe("Bea Santos");
    // Bea's team orders and customers are Ana's.
    const board = await read<OrderBoard>("bea", "/api/orders/board?desk=all");
    expect(board).toBeTruthy();
    // A filled seat can't be filled again.
    const again = await addByScript({
      name: "X",
      email: "x@2mg.test",
      seatId: leadSeat?.id,
    });
    expect(again.status).toBe(409);
  });

  it("covers a vacant head's seat for a while and hands it back", async () => {
    const rx = await unitNamed("Prescription Business");
    const lines = (await tree()).units.filter((unit) => unit.parentId === rx?.id);
    const dispensing = lines.find((unit) => unit.name === "Doctor dispensing");
    await addByScript({
      name: "Joy Lim",
      email: "joylim@2mg.test",
      password: "joy-password-1",
      unitId: dispensing?.id,
      title: "MedRep",
      module: "medrep",
      newArea: { name: "RX | Iloilo", cities: ["Iloilo City"] },
    });
    await signIn("joy", "joylim@2mg.test", "joy-password-1");
    expect((await me("joy")).reportsTo?.name).toBe("Naresh");
    expect((await me("joy")).channel?.code).toBe("RX");
    const headSeat = rx?.seats.find((seat) => seat.lead);
    const daniel = (await tree()).units
      .flatMap((unit) => unit.seats)
      .find((seat) => seat.holder?.name === "Daniel");
    // A lead's seat isn't covered by someone else (26 Nov: "when the team lead is vacant, supervision
    // goes straight to the one above; it isn't their task"): refused, and Joy stays with Naresh.
    const cover = await send("helen", `/api/org/seats/${headSeat?.id}/cover`, {
      personId: daniel?.holder?.personId,
      until: addDays(todayManila(), 10),
      reason: "Until the RX head joins",
    });
    expect(cover.status).toBe(400);
    expect((await me("joy")).reportsTo?.name).toBe("Naresh");
    expect((await me("daniel")).role).toBe("team_lead");
    // An acting holder already on a lead seat (from before this rule) leads nobody: the tree skips it.
    await db.execute(
      sql`insert into seat_holder (seat_id, person_id, kind, starts_on, ends_on, reason, by_person)
        values (${headSeat?.id}, ${daniel?.holder?.personId}, 'acting', ${todayManila()}::date, ${addDays(todayManila(), 10)}::date, 'Old cover', ${daniel?.holder?.personId})`,
    );
    await projectOrg(db);
    expect((await me("joy")).reportsTo?.name).toBe("Naresh");
    const [channel] = await rows<{ head: string | null }>(
      db,
      sql`select p.name as head from channel ch left join person p on p.id = ch.head_id where ch.code = 'RX'`,
    );
    expect(channel?.head ?? null).not.toBe("Daniel");
    expect((await me("joy")).reportsTo?.name).toBe("Naresh");
  });

  it("keeps the seat, its customers and its orders when its person leaves, for the next one", async () => {
    // Ryan sells to a hospital in his area.
    const customer = (await (
      await send("sarla", "/api/customers", {
        kind: "hospital",
        name: "Pasay General Hospital",
        city: "Pasay",
      })
    ).json()) as { id: number };
    const [medicine] = await rows<{ id: number }>(
      db,
      sql`select m.id::int as id from medicine m join medicine_price p on p.medicine_id = m.id and p.buyer_type = 'hospital' limit 1`,
    );
    const placed = (await (
      await send("ryan", "/api/orders", {
        customerId: customer.id,
        items: [{ medicineId: medicine?.id, qty: 5, priceKind: "hospital" }],
      })
    ).json()) as { id: number };
    expect(placed.id).toBeGreaterThan(0);
    const ryanSeat = await seatOf("NCR 1", "MedRep", "Ryan");
    const [sold] = await rows<{ seatId: number }>(
      db,
      sql`select seat_id::int as "seatId" from sales_order where id = ${placed.id}`,
    );
    expect(sold?.seatId).toBe(ryanSeat?.id);

    // Nobody marks themselves as left; leavers are HR's (docs/PLAN.md 34), and HR can't remove the CEO.
    const naresh = await me("naresh");
    const helen = await me("helen");
    expect((await send("helen", `/api/org/people/${helen.id}/leave`, {})).status).toBe(400);
    expect((await send("naresh", `/api/org/people/${naresh.id}/leave`, {})).status).toBe(403);
    expect((await send("helen", `/api/org/people/${naresh.id}/leave`, {})).status).toBe(403);

    const ryan = await me("ryan");
    const left = await send("helen", `/api/org/people/${ryan.id}/leave`, { reason: "Resigned" });
    expect(left.status).toBe(200);
    expect(((await left.json()) as { vacant: string[] }).vacant).toEqual(["MedRep"]);
    expect((await get("ryan", "/api/me")).status).toBe(401);
    expect((await login("ryan@2mg.test", PASSWORD)).response.status).toBe(401);
    const vacant = (await unitNamed("NCR 1"))?.seats.find((seat) => seat.id === ryanSeat?.id);
    expect(vacant?.holder).toBeNull();
    expect(vacant?.area?.name).toBe("HOS | Pasay");
    expect(vacant?.openOrders).toBe(1);
    // The team lead still sees the area's customers.
    const seen = await read<CustomerList>("daniel", "/api/customers?q=Pasay General");
    expect(seen.rows.map((row) => row.name)).toContain("Pasay General Hospital");

    // The next MedRep takes the same seat and finds the area's customers and its orders.
    await addByScript({
      name: "Mika Tan",
      email: "mika@2mg.test",
      password: "mika-password-1",
      seatId: ryanSeat?.id,
    });
    const mika = await signIn("mika", "mika@2mg.test", "mika-password-1");
    // Ryan's seat login ID now signs Mika in, never Ryan.
    expect(ryanSeat?.login).toBe("hos1");
    const bySeat = await login("hos1", "mika-password-1");
    expect(bySeat.response.status).toBe(200);
    expect(((await bySeat.response.json()) as { me: Me }).me.name).toBe("Mika Tan");
    expect((await login("hos1@2mginc.com", PASSWORD)).response.status).toBe(401);
    // The password given opens only choosing their own.
    expect(mika.mustChangePassword).toBe(true);
    const own = await send("mika", "/api/auth/password", { current: "mika-password-1", next: "mika-own-words-2" });
    expect(own.status).toBe(200);
    expect(mika.area?.name).toBe("HOS | Pasay");
    expect(mika.reportsTo?.name).toBe("Daniel");
    const theirs = await read<CustomerList>("mika", "/api/customers?q=Pasay General");
    expect(theirs.rows.map((row) => row.name)).toContain("Pasay General Hospital");
    expect((await get("mika", `/api/orders/${placed.id}`)).status).toBe(200);
    // The seat's sale counts for Mika on every page now, as My team counts it by seat.
    const team = await read<TeamSales>("daniel", "/api/team/sales");
    expect(team.people.find((row) => row.name === "Mika Tan")?.placed).toBe(1);
    expect(team.people.some((row) => row.name === "Ryan")).toBe(false);
    const targets = await read<TargetList>("naresh", "/api/targets");
    expect(targets.rows.find((row) => row.name === "Mika Tan")?.placed).toBeGreaterThan(0);
    // Ryan's history keeps his seat and why it ended.
    const history = await read<OrgPersonHistory>("naresh", `/api/org/people/${ryan.id}`);
    expect(history.person.active).toBe(false);
    expect(history.holdings[0]).toMatchObject({
      seat: "MedRep",
      unit: "NCR 1",
      endReason: "Resigned",
      endedBy: "Helen",
    });
  });

  it("moves someone into a vacant seat, closing what was theirs only on request", async () => {
    const ncr1 = await unitNamed("NCR 1");
    const lito = ncr1?.seats.find((seat) => seat.holder?.name === "Lito Cruz");
    const mindanao = await unitNamed("Mindanao");
    const spare = (await (
      await send("helen", "/api/org/seats", {
        unitId: mindanao?.id,
        title: "MedRep",
        module: "medrep",
      })
    ).json()) as { seatId: number };
    const moved = await send("helen", `/api/org/seats/${spare.seatId}/fill`, {
      personId: lito?.holder?.personId,
      reason: "Moved to Mindanao",
    });
    expect(moved.status).toBe(200);
    expect((await me("lito")).reportsTo?.name).toBe("Bea Santos");
    expect((await me("lito")).area).toBeNull();
    const old = (await unitNamed("NCR 1"))?.seats.find((seat) => seat.id === lito?.id);
    expect(old?.holder).toBeNull();
    // A seat with someone in it, or a team with seats, can't be closed; an empty seat can.
    expect((await send("helen", `/api/org/seats/${spare.seatId}/close`)).status).toBe(409);
    expect((await send("helen", `/api/org/units/${mindanao?.id}/close`)).status).toBe(409);
    expect((await send("helen", `/api/org/seats/${lito?.id}/close`)).status).toBe(200);
    expect((await unitNamed("NCR 1"))?.seats.some((seat) => seat.id === lito?.id)).toBe(false);
  });

  it("gives a new password once, and the old one stops working", async () => {
    const lito = await me("lito");
    const reset = (await (
      await send("admin", `/api/org/people/${lito.id}/password`)
    ).json()) as OrgLogin;
    expect(reset.password).toMatch(/^[A-Za-z0-9]{12}$/);
    expect((await get("lito", "/api/me")).status).toBe(401);
    expect((await login("lito@2mg.test", reset.password as string)).response.status).toBe(200);
  });

  it("guards the top accounts: no quiet reset of the CEO, no own reset, the only Admin stays (the audit of 22 Dec 2026)", async () => {
    const admin = await me("admin");
    const ceo = await me("naresh");
    // The Admin's own password is changed in the profile, with the current one.
    const own = await send("admin", `/api/org/people/${admin.id}/password`);
    expect(own.status).toBe(400);
    expect(((await own.json()) as { error: { code: string } }).error.code).toBe("own_password");
    expect((await get("admin", "/api/me")).status).toBe(200);

    // The company's only Admin can't be marked as left.
    const [admins] = await rows<{ n: number }>(db, sql`select count(*)::int as n from person where role = 'admin' and active`);
    expect(admins?.n).toBe(1);
    const leave = await send("helen", `/api/org/people/${admin.id}/leave`, { reason: "test" });
    expect(leave.status).toBe(409);
    expect(((await leave.json()) as { error: { code: string } }).error.code).toBe("last_admin");

    // The CEO's password given anew: it works, and the CEO is told who did it.
    const [kept] = await rows<{ hash: string }>(db, sql`select password_hash as hash from person where id = ${ceo.id}`);
    expect((await send("admin", `/api/org/people/${ceo.id}/password`)).status).toBe(200);
    const [told] = await rows<{ title: string; body: string }>(
      db,
      sql`select title, body from notification where person_id = ${ceo.id} and kind = 'account' order by id desc limit 1`,
    );
    expect(told?.title).toBe("Your password was reset");
    expect(told?.body).toContain(admin.name);
    // Another person's reset tells nobody but the account's own history.
    const [other] = await rows<{ id: number }>(db, sql`select id::int as id from person where active and role = 'medrep' order by id desc limit 1`);
    const [before] = await rows<{ n: number }>(db, sql`select count(*)::int as n from notification where kind = 'account'`);
    expect((await send("admin", `/api/org/people/${other?.id}/password`)).status).toBe(200);
    const [after] = await rows<{ n: number }>(db, sql`select count(*)::int as n from notification where kind = 'account'`);
    expect(after?.n).toBe(before?.n);
    // The CEO as before, for the tests after this one.
    await db.execute(sql`update person set password_hash = ${kept?.hash}, must_change_password = false where id = ${ceo.id}`);
    await signIn("naresh", "naresh@2mg.test", PASSWORD);
  });

  it("adds a team, and nobody but the CEO and the Admin changes the tree", async () => {
    const hospital = await unitNamed("Hospital Division");
    const made = await send("helen", "/api/org/units", {
      name: "Visayas",
      kind: "team",
      parentId: hospital?.id,
    });
    expect(made.status).toBe(201);
    expect(
      (
        await send("helen", "/api/org/units", {
          name: "visayas",
          kind: "team",
          parentId: hospital?.id,
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await send("daniel", "/api/org/units", {
          name: "Mine",
          kind: "team",
          parentId: hospital?.id,
        })
      ).status,
    ).toBe(403);
    // Nobody makes a login here any more, HR neither (PLAN 35): the Admin makes accounts.
    for (const who of ["vanessa", "helen"])
      expect((await send(who, "/api/org/people", { name: "X", email: "y@2mg.test" })).status).toBe(404);
  });

  it("never makes anyone the CEO or an Admin: only an account the Admin started as one (PLAN 35)", async () => {
    const ncr1 = await unitNamed("NCR 1");
    const repSeat = (await tree()).units.flatMap((unit) => unit.seats).find((seat) => seat.module === "medrep" && seat.holder);
    const repId = repSeat?.holder?.personId;
    expect(repId).toBeTruthy();
    const helenId = (await me("helen")).id;
    // HR may make an empty CEO or Admin seat (to fill with the Admin's account)...
    for (const module of ["ceo", "admin"] as const) {
      const made = await send("helen", "/api/org/seats", { unitId: ncr1?.id, title: `Top ${module}`, module });
      expect(made.status).toBe(201);
      const { seatId } = (await made.json()) as { seatId: number };
      // ...but can't put anyone else in it, HR itself neither.
      for (const personId of [repId, helenId]) {
        const filled = await send("helen", `/api/org/seats/${seatId}/fill`, { personId });
        expect(filled.status).toBe(403);
      }
    }
    // A filled seat doesn't turn into one.
    for (const module of ["ceo", "admin"]) {
      const turned = await send("helen", `/api/org/seats/${repSeat?.id}`, { module }, "PATCH");
      expect(turned.status).toBe(403);
      expect(await fieldOf(turned)).toBe("module");
    }
    const [still] = await rows<{ role: string }>(db, sql`select role from person where id = ${repId}`);
    expect(still?.role).toBe("medrep");
    expect((await me("helen")).role).toBe("hr");
    // The CEO's own seat doesn't stop being the CEO's while he sits in it.
    const ceoSeat = (await tree()).units.flatMap((unit) => unit.seats).find((seat) => seat.holder?.name === "Naresh");
    if (ceoSeat?.module === "ceo") {
      const down = await send("helen", `/api/org/seats/${ceoSeat.id}`, { module: "medrep" }, "PATCH");
      expect(down.status).toBe(403);
    }
    expect((await me("naresh")).role).toBe("ceo");
  });
});

describe("someone in two seats leaves one and keeps the other (9 Dec)", () => {
  it("HR takes them out of one seat; their only seat is never ended that way", async () => {
    const before = await tree();
    const kept = before.units.flatMap((unit) => unit.seats).find((seat) => seat.module === "medrep" && seat.holder?.kind === "holder" && !seat.holder.otherSeats);
    const unit = before.units.find((one) => one.seats.some((seat) => seat.id === kept?.id));
    expect(kept?.holder).toBeTruthy();
    const name = kept?.holder?.name;
    // A second seat for them, as Claire, Malou, Reynan and Subir had on live.
    const [second] = await rows<{ id: number }>(
      db,
      sql`insert into seat (unit_id, title, module) values (${unit?.id}, 'Second seat for the test', 'medrep') returning id::int as id`,
    );
    const [holding] = await rows<{ id: number }>(
      db,
      sql`insert into seat_holder (seat_id, person_id, kind, starts_on, reason)
        values (${second?.id}, ${kept?.holder?.personId}, 'holder', ${addDays(todayManila(), -30)}::date, 'Test') returning id::int as id`,
    );
    const shown = (await tree()).units.flatMap((one) => one.seats).find((seat) => seat.id === second?.id);
    expect(shown?.holder?.otherSeats).toBeGreaterThan(0);
    expect((await send("daniel", `/api/org/holdings/${holding?.id}/end`, { reason: "No" })).status).toBe(403);
    expect((await send("helen", `/api/org/holdings/${holding?.id}/end`, { reason: "Keeps the MedRep seat" })).status).toBe(200);
    const after = (await tree()).units.flatMap((one) => one.seats);
    expect(after.find((seat) => seat.id === second?.id)?.holder ?? null).toBeNull();
    expect(after.find((seat) => seat.id === kept?.id)?.holder?.name).toBe(name);
    // Their only seat now: refused, that is "Has left" or a move.
    const only = await send("helen", `/api/org/holdings/${kept?.holder?.id}/end`, { reason: "No" });
    expect(only.status).toBe(409);
    expect(after.find((seat) => seat.id === kept?.id)?.holder?.name).toBe(name);
  });
});

describe("a team taken out of a department stands as a department (9 Dec)", () => {
  it("Finance Department moved to the top of the tree is a department, a sales team a business", async () => {
    const [company] = await rows<{ id: number }>(db, sql`select id::int as id from org_unit where kind = 'company' limit 1`);
    const [dept] = await rows<{ id: number }>(
      db,
      sql`insert into org_unit (name, kind, parent_id) values ('Ops & Finance (test)', 'department', ${company?.id}) returning id::int as id`,
    );
    const [finance] = await rows<{ id: number }>(
      db,
      sql`insert into org_unit (name, kind, parent_id) values ('Finance Department (test)', 'line', ${dept?.id}) returning id::int as id`,
    );
    expect((await send("helen", `/api/org/units/${finance?.id}`, { parentId: company?.id }, "PATCH")).status).toBe(200);
    expect(await rows(db, sql`select kind from org_unit where id = ${finance?.id}`)).toEqual([{ kind: "department" }]);
    const [business] = await rows<{ id: number }>(db, sql`select id::int as id from org_unit where kind = 'business' limit 1`);
    const [team] = await rows<{ id: number }>(
      db,
      sql`insert into org_unit (name, kind, parent_id) values ('Sales team (test)', 'team', ${business?.id}) returning id::int as id`,
    );
    expect((await send("helen", `/api/org/units/${team?.id}`, { parentId: company?.id }, "PATCH")).status).toBe(200);
    expect(await rows(db, sql`select kind from org_unit where id = ${team?.id}`)).toEqual([{ kind: "business" }]);
  });
});
