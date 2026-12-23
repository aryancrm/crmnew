// Marketing activities (MKTG), the old Getmeds system's process: a MedRep files a request, it goes up
// the route (Team Lead, then Head), the Head may approve another amount (the clients' targets follow),
// the emailed one-time link decides as the app does, Finance releases it with a journal in our books,
// the MedRep liquidates with receipts, Finance posts it and it closes. Returned, rejected, withdrawn.

import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { seedDemoCustomers } from "../customers/seed";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { todayManila } from "../inventory/rules";
import { seedDemoInventory } from "../inventory/seed";
import { connectMailbox, type MailTransport, useMailTransport } from "../online/email";
import type { Me } from "../types";
import { seedDemo } from "../seed";
import { commitmentDate, evenTargets, type MaDetail, type MaLinkPage, type MaList, romiOf } from "./shared";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
let customers: number[] = [];
let departmentId = 0;
let accounts: string[] = [];

const get = (who: string, path: string) => app.request(path, { headers: { cookie: cookies[who] as string } });
const read = async <T>(who: string, path: string) => (await (await get(who, path)).json()) as T;
const send = (who: string, path: string, body: unknown = {}) =>
  app.request(path, { method: "POST", headers: { "content-type": "application/json", cookie: cookies[who] as string }, body: JSON.stringify(body) });
const form = (who: string, path: string, data: unknown, files: Record<string, string[]> = {}) => {
  const body = new FormData();
  body.set("data", JSON.stringify(data));
  for (const [kind, names] of Object.entries(files))
    for (const name of names) body.append(kind, new File([new Uint8Array([37, 80, 68, 70, 1, 2])], name, { type: "application/pdf" }));
  return app.request(path, { method: "POST", headers: { cookie: cookies[who] as string }, body });
};
const message = async (response: Response) => ((await response.clone().json()) as { error?: { message: string } }).error?.message;

const request = (fund = 1_000_000, more: Record<string, unknown> = {}) => {
  const targets = evenTargets(fund * 10, 2);
  return {
    departmentId,
    area: "Pasay",
    types: ["Breakfast", "Other"],
    other: "Doctors' lunch talk",
    title: "Breakfast Activity in Pasay General",
    purpose: "Introduce the new antibiotic to the hospital's doctors.",
    description: "A breakfast for 20 doctors with a product presentation.",
    personnelIncluded: "Daniel",
    targetClient: "Pasay General's doctors",
    targetLocation: "Pasay General Hospital",
    attendees: 20,
    startDate: "2027-01-10",
    endDate: "2027-01-10",
    fund,
    clients: customers.slice(0, 2).map((customerId, at) => ({ customerId, target: targets[at] })),
    products: [{ name: "Amoxicillin 500mg", price: 2_500, discountPct: 10, qty: 4_000 }],
    returnsPct: 5,
    roiRemarks: "Two hospital orders a month.",
    requestType: "cash_advance",
    ...more,
  };
};
const journal = (amount: number) => ({
  date: todayManila(),
  company: "2MG",
  department: "Finance",
  lines: [
    { account: accounts[0] as string, debit: amount, credit: 0 },
    { account: accounts[1] as string, debit: 0, credit: amount },
  ],
});

let sent: { to: string; text: string }[] = [];

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedDemoInventory(db);
  await seedDemoCustomers(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["ryan", "daniel", "vanessa", "fiona", "sarla", "helen"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
  customers = (await rows<{ id: number }>(db, sql`select id::int as id from customer order by id limit 3`)).map((one) => one.id);
  await db.execute(sql`insert into book_account (name, type) values ('Advances to Officers and Employees', 'other_current_asset'), ('BDO - 2MG 6722', 'bank')`);
  accounts = ["Advances to Officers and Employees", "BDO - 2MG 6722"];
  departmentId = (await rows<{ id: number }>(db, sql`select id::int as id from ma_department where name = 'MSA'`))[0]?.id as number;
  // The approvers' emails go through a mailbox of the company's (a test one here).
  await db.execute(sql`update person set email = lower(name) || '@2mg.test' where email is null`);
  const transport: MailTransport = {
    check: async () => ({ error: null, cursor: null }),
    read: async () => ({ cursor: { uidValidity: "1", lastUid: 0 }, sources: [] }),
    send: async (_box, mail) => {
      sent.push({ to: mail.to, text: mail.text });
    },
  };
  useMailTransport(transport);
  const [admin] = await rows<{ id: number }>(db, sql`select id::int as id from person where email = 'admin@2mg.test'`);
  await connectMailbox(db, { id: admin?.id, name: "Admin", role: "admin" } as Me, {
    address: "hello@company.test",
    password: "app-pass-for-tests",
    imapHost: "imap.company.test",
    imapPort: 993,
    smtpHost: "smtp.company.test",
    smtpPort: 465,
  });
});
afterAll(() => useMailTransport(null));

describe("the sums, as the old system's", () => {
  it("splits targets evenly, keeps a commitment date in its month, and works out ROMI", () => {
    expect(evenTargets(1_000, 3)).toEqual([333, 333, 334]);
    expect(commitmentDate("2027-01-31", 1)).toBe("2027-02-28");
    expect(commitmentDate("2027-11-15", 3)).toBe("2028-02-15");
    const romi = romiOf(100_000, 0, [{ price: 11_200, discountPct: 0, qty: 100, vatPct: 12, unitCost: 5_600 }]);
    expect(romi.revenue).toBe(1_000_000);
    expect(romi.cogs).toBe(500_000);
    expect(romi.romiPct).toBe(400);
    expect(romi.roas).toBe(10);
    expect(romiOf(100_000, 0, [{ price: 100, discountPct: 0, qty: 1, vatPct: 0, unitCost: null }]).romiPct).toBeNull();
  });
});

describe("a marketing activity from filing to closing", () => {
  let id = 0;

  it("checks the form as the old one did", async () => {
    expect(await message(await form("ryan", "/api/marketing", request(1_000_000, { title: "" })))).toBe("Type the marketing activity's title.");
    expect(await message(await form("ryan", "/api/marketing", request(1_000_000, { endDate: "2027-01-01" })))).toBe("The end date is before the start date.");
    const off = request();
    off.clients[0] = { customerId: customers[0] as number, target: 1 };
    expect(await message(await form("ryan", "/api/marketing", off))).toMatch(/^The clients' targets add up to/);
    expect(await message(await form("ryan", "/api/marketing", request(1_000_000, { requestType: "reimbursement" })))).toBe("A reimbursement needs the account name, number and bank.");
    expect(await message(await form("ryan", "/api/marketing", request(1_000_000, { requestType: "sponsorship" })))).toBe("A sponsorship needs the acknowledgement letter attached.");
    expect((await form("fiona", "/api/marketing", request())).status).toBe(403);
  });

  it("is filed, numbered, and waits for the requester's Team Lead, then the Head", async () => {
    const made = await form("ryan", "/api/marketing", request(), { request: ["plan.pdf"] });
    expect(made.status, await made.clone().text()).toBe(200);
    const body = (await made.json()) as { id: number; code: string };
    id = body.id;
    expect(body.code).toMatch(/^MKTG-\d{4}$/);
    const detail = await read<MaDetail>("ryan", `/api/marketing/${id}`);
    expect(detail.status).toBe("pending_approval");
    expect(detail.steps.map((one) => [one.label, one.person, one.status])).toEqual([
      ["Team Lead", "Daniel", "pending"],
      ["Head", "Vanessa", "waiting"],
    ]);
    expect(detail.types).toEqual(["Breakfast", "Other: Doctors' lunch talk"]);
    expect(detail.clients).toHaveLength(2);
    expect(detail.romi.cogs).toBeNull();
    expect(detail.files.map((one) => one.kind)).toEqual(["request"]);
    // Daniel is told in the app and by email, with a one-time link.
    expect(sent.some((one) => one.to === "daniel@2mg.test" && one.text.includes("/approve/mktg/"))).toBe(true);
    expect((await read<MaList>("daniel", "/api/marketing")).counts.toApprove).toBe(1);
    // The count beside the menu's link: Daniel's to approve; nothing for Vanessa yet.
    const badge = async (who: string) => ((await read<{ attention: { marketing?: number } }>(who, "/api/orders/dashboard")).attention.marketing ?? 0);
    expect(await badge("daniel")).toBe(1);
    expect(await badge("vanessa")).toBe(0);
    // Helen (HR) has nothing to do with it.
    expect((await get("helen", `/api/marketing/${id}`)).status).toBe(404);
    // Vanessa can't decide before Daniel.
    expect((await send("vanessa", `/api/marketing/${id}/decide`, { decision: "approve" })).status).toBe(403);
  });

  it("never shows an attachment that could run a script as a page of the CRM (the audit of 22 Dec 2026)", async () => {
    // A drawing with a script inside is refused at the door.
    const body = new FormData();
    body.set("data", JSON.stringify(request()));
    body.append("request", new File(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], "programme.svg", { type: "image/svg+xml" }));
    const refused = await app.request("/api/marketing", { method: "POST", headers: { cookie: cookies.ryan as string }, body });
    expect(refused.status).toBe(400);
    expect(await message(refused)).toBe("programme.svg: attach a PDF, a photo, Word or Excel.");

    // The PDF filed above still opens in the browser.
    const files = (await read<MaDetail>("ryan", `/api/marketing/${id}`)).files;
    const path = `/api/marketing/${id}/files/${files[0]?.id}`;
    const pdf = await get("daniel", path);
    expect(pdf.headers.get("content-type")).toBe("application/pdf");
    expect(pdf.headers.get("content-disposition")).toMatch(/^inline/);

    // One kept before the fix (its type said "a drawing"): downloaded, never shown.
    await db.execute(sql`update ma_file set mime = 'image/svg+xml' where id = ${files[0]?.id}`);
    const old = await get("daniel", path);
    expect(old.status).toBe(200);
    expect(old.headers.get("content-type")).toBe("application/octet-stream");
    expect(old.headers.get("content-disposition")).toMatch(/^attachment/);
    expect(old.headers.get("content-security-policy")).toContain("sandbox");
    expect(old.headers.get("x-content-type-options")).toBe("nosniff");
    await db.execute(sql`update ma_file set mime = 'application/pdf' where id = ${files[0]?.id}`);
  });

  it("the Team Lead approves by the emailed link, once", async () => {
    const token = (sent.find((one) => one.to === "daniel@2mg.test")?.text.match(/approve\/mktg\/([A-Za-z0-9_-]+)/) ?? [])[1] as string;
    const page = (await (await app.request(`/api/mktg-link/${token}`)).json()) as MaLinkPage;
    expect(page.state).toBe("open");
    if (page.state === "open") {
      expect(page.step.approver).toBe("Daniel");
      expect(page.canOtherAmount).toBe(false);
    }
    const decided = await app.request(`/api/mktg-link/${token}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ decision: "approve" }) });
    expect(decided.status, await decided.clone().text()).toBe(200);
    expect(((await (await app.request(`/api/mktg-link/${token}`)).json()) as MaLinkPage).state).toBe("decided");
    const detail = await read<MaDetail>("vanessa", `/api/marketing/${id}`);
    expect(detail.steps[0]?.via).toBe("email");
    expect(detail.can.decide).toBe(true);
    expect(detail.can.otherAmount).toBe(true);
  });

  it("the Head approves another amount: the asked one stays, the targets follow, then Finance", async () => {
    expect(await message(await send("vanessa", `/api/marketing/${id}/decide`, { decision: "approve", amount: 800_000 }))).toBe("Say why the amount changes.");
    const ok = await send("vanessa", `/api/marketing/${id}/decide`, { decision: "approve", amount: 800_000, note: "Twenty doctors at most." });
    expect(ok.status, await ok.clone().text()).toBe(200);
    const detail = await read<MaDetail>("fiona", `/api/marketing/${id}`);
    expect(detail.status).toBe("for_finance");
    expect([detail.fundRequested, detail.fundApproved]).toEqual([1_000_000, 800_000]);
    expect(detail.clients.reduce((sum, one) => sum + one.target, 0)).toBe(8_000_000);
    expect(detail.can.release).toBe(true);
    expect((await read<{ attention: { marketing?: number } }>("fiona", "/api/orders/dashboard")).attention.marketing).toBe(1);
  });

  it("Finance releases it with a journal in our books for the approved amount", async () => {
    expect(await message(await send("fiona", `/api/marketing/${id}/release`, journal(1_000_000)))).toMatch(/the fund released is ₱8,000.00/);
    const released = await send("fiona", `/api/marketing/${id}/release`, journal(800_000));
    expect(released.status, await released.clone().text()).toBe(200);
    const detail = await read<MaDetail>("ryan", `/api/marketing/${id}`);
    expect(detail.status).toBe("advance_posted");
    expect(detail.released?.amount).toBe(800_000);
    const [doc] = await rows<{ reference: string; status: string }>(db, sql`select reference, status from book_doc where kind = 'journal' order by id desc limit 1`);
    expect(doc).toEqual({ reference: detail.code, status: "published" });
    expect(detail.can.liquidate).toBe(true);
  });

  it("the requester liquidates with the receipts; Finance returns it once, then posts it and it closes", async () => {
    expect(await message(await form("ryan", `/api/marketing/${id}/liquidation`, { spent: 750_000 }))).toBe("Upload the receipts / proof of billing first.");
    expect((await form("ryan", `/api/marketing/${id}/liquidation`, { spent: 750_000 }, { liquidation: ["or-1.pdf"] })).status).toBe(200);
    expect((await send("fiona", `/api/marketing/${id}/liquidation/return`, { note: "The second receipt is missing." })).status).toBe(200);
    expect((await read<MaDetail>("ryan", `/api/marketing/${id}`)).status).toBe("advance_posted");
    expect((await form("ryan", `/api/marketing/${id}/liquidation`, { spent: 750_000, remarks: "Both receipts." }, { liquidation: ["or-2.pdf"] })).status).toBe(200);
    const posted = await send("fiona", `/api/marketing/${id}/liquidation/post`, journal(750_000));
    expect(posted.status, await posted.clone().text()).toBe(200);
    const detail = await read<MaDetail>("ryan", `/api/marketing/${id}`);
    expect(detail.status).toBe("closed");
    expect(detail.liquidation?.status).toBe("posted");
    expect(detail.events.map((one) => one.action)).toEqual(
      expect.arrayContaining(["submitted", "approved", "amount_changed", "fully_approved", "advance_posted", "liquidation_filed", "liquidation_returned", "liquidation_posted"]),
    );
  });
});

describe("returned, resubmitted, rejected, withdrawn", () => {
  it("a return needs a note, the resubmission starts again from step 1, a rejection closes it", async () => {
    const id = ((await (await form("ryan", "/api/marketing", request(500_000))).json()) as { id: number }).id;
    expect(await message(await send("daniel", `/api/marketing/${id}/decide`, { decision: "return" }))).toBe("Say what needs fixing.");
    expect((await send("daniel", `/api/marketing/${id}/decide`, { decision: "return", note: "Name the hospital." })).status).toBe(200);
    expect((await read<MaDetail>("ryan", `/api/marketing/${id}`)).can.resubmit).toBe(true);
    const again = await form("ryan", `/api/marketing/${id}/resubmit`, request(500_000, { title: "Breakfast at Pasay General Hospital", note: "Named it." }));
    expect(again.status, await again.clone().text()).toBe(200);
    const detail = await read<MaDetail>("ryan", `/api/marketing/${id}`);
    expect([detail.round, detail.status, detail.steps.filter((one) => one.round === 2)[0]?.status]).toEqual([2, "pending_approval", "pending"]);
    expect((await send("daniel", `/api/marketing/${id}/decide`, { decision: "reject", note: "Not this quarter." })).status).toBe(200);
    expect((await read<MaDetail>("ryan", `/api/marketing/${id}`)).status).toBe("rejected");
    expect((await send("ryan", `/api/marketing/${id}/withdraw`)).status).toBe(400);
  });

  it("the requester withdraws one still waiting; its link stops working", async () => {
    sent = [];
    const id = ((await (await form("ryan", "/api/marketing", request(300_000))).json()) as { id: number }).id;
    const token = (sent.find((one) => one.to === "daniel@2mg.test")?.text.match(/approve\/mktg\/([A-Za-z0-9_-]+)/) ?? [])[1] as string;
    expect((await send("ryan", `/api/marketing/${id}/withdraw`)).status).toBe(200);
    expect(((await (await app.request(`/api/mktg-link/${token}`)).json()) as MaLinkPage).state).toBe("closed");
  });

  it("a Team Lead's own request skips the Team Lead step and goes to the Head", async () => {
    const id = ((await (await form("daniel", "/api/marketing", request(200_000))).json()) as { id: number }).id;
    const detail = await read<MaDetail>("daniel", `/api/marketing/${id}`);
    expect(detail.steps.map((one) => [one.label, one.status])).toEqual([
      ["Team Lead", "skipped"],
      ["Head", "pending"],
    ]);
  });
});

describe("the Admin's settings", () => {
  it("keeps the departments and the approval route; only the Admin", async () => {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "admin@2mg.test", password: PASSWORD }),
    });
    cookies.admin = response.headers.get("set-cookie")?.split(";")[0] as string;
    expect((await get("ryan", "/api/marketing/settings")).status).toBe(403);
    const added = await send("admin", "/api/marketing/settings/departments", { name: "Hospital Division", active: true, commitmentMonths: 6, unitIds: [] });
    expect(added.status, await added.clone().text()).toBe(200);
    expect(await message(await send("admin", "/api/marketing/settings/departments", { name: "msa", active: true, commitmentMonths: 3, unitIds: [] }))).toBe("That department is on the list already.");
    expect(await message(await send("admin", "/api/marketing/settings/routes", { scope: "*", steps: [] }))).toBe("Every team needs at least one approval step.");
    // Everyone's route becomes the Head, then Management.
    expect((await send("admin", "/api/marketing/settings/routes", { scope: "*", steps: [{ label: "Head", kind: "head" }, { label: "Management", kind: "management" }] })).status).toBe(200);
    const id = ((await (await form("ryan", "/api/marketing", request(100_000))).json()) as { id: number }).id;
    expect((await read<MaDetail>("ryan", `/api/marketing/${id}`)).steps.map((one) => [one.label, one.person, one.status])).toEqual([
      ["Head", "Vanessa", "pending"],
      ["Management", "Management", "waiting"],
    ]);
    expect((await send("vanessa", `/api/marketing/${id}/decide`, { decision: "approve" })).status).toBe(200);
    // Anyone in Management decides a Management step.
    expect((await read<MaList>("sarla", "/api/marketing")).counts.toApprove).toBe(1);
    expect((await send("sarla", `/api/marketing/${id}/decide`, { decision: "approve" })).status).toBe(200);
    expect((await read<MaDetail>("ryan", `/api/marketing/${id}`)).status).toBe("for_finance");
    const settings = (await read<{ routes: { scope: string; steps: { label: string }[] }[]; departments: { name: string; commitmentMonths: number }[] }>("admin", "/api/marketing/settings"));
    expect(settings.routes[0]?.steps.map((one) => one.label)).toEqual(["Head", "Management"]);
    expect(settings.departments.find((one) => one.name === "Hospital Division")?.commitmentMonths).toBe(6);
  });
});
