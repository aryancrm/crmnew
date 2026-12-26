import { sql } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { beforeAll, describe, expect, it } from "vitest";
import { ticked } from "../testing/approve";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { todayManila } from "../inventory/rules";
import { seedPapRep } from "../orders/seed-team";
import { seedDemo } from "../seed";
import { deskLettersToPap } from "./service";
import { attachReceipt } from "../testing/receipt";
import { duesSql } from "../finance/dues";
import type { Catalogue, GlMoneyList, LeadCase, LeadDesk, OrderDetail } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
let medicine: { id: number; price: number };

const get = (who: string, path: string) =>
  app.request(path, { headers: { cookie: cookies[who] as string } });
const read = async <T>(who: string, path: string) => (await (await get(who, path)).json()) as T;
const post = (who: string, path: string, body: unknown = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });
const lead = (who: string, id: number) => read<LeadCase>(who, `/api/leads/${id}`);
const file = (who: string, id: number, kind: string) => {
  const form = new FormData();
  form.set("kind", kind);
  form.set(
    "file",
    new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])], `${kind}.png`, {
      type: "image/png",
    }),
  );
  return app.request(`/api/leads/${id}/files`, {
    method: "POST",
    headers: { cookie: cookies[who] as string },
    body: form,
  });
};
const shift = (days: number) =>
  new Date(Date.parse(`${todayManila()}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  expect(await seedPapRep(db, PASSWORD)).toBe(true);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["paula", "pia", "jane", "sarla", "fiona", "marco", "ryan", "naresh", "irene"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
  const catalogue = await read<Catalogue>("sarla", "/api/inventory/medicines");
  const row = catalogue.rows.find(
    (item) => item.prices.patient !== undefined && item.total >= 200 && item.rx,
  );
  if (!row) throw new Error("no prescription medicine with a patient price and stock");
  medicine = { id: row.id, price: row.prices.patient as number };
});

describe("PAP cases", () => {
  it("a PAP MedRep walks a guarantee-letter case to the agency's claim; only they see it", async () => {
    // Only a guarantee letter's road.
    expect(
      (
        await post("paula", "/api/leads", {
          source: "referral",
          name: "Lorna Cruz",
          road: "regular",
        })
      ).status,
    ).toBe(400);
    const made = await post("paula", "/api/leads", {
      source: "referral",
      name: "Lorna Cruz",
      phone: "0917 222 3344",
      city: "Manila",
      road: "gl",
      agency: "pcso",
    });
    expect(made.status).toBe(200);
    const id = ((await made.json()) as { id: number }).id;

    // Hers alone: not the Online desk's, not another MedRep's; Management reads it.
    const mine = await read<LeadDesk>("paula", "/api/leads?desk=pap&queue=all");
    expect(mine.cards.map((card) => card.id)).toContain(id);
    expect(mine.can.add).toBe(true);
    const online = await read<LeadDesk>("jane", "/api/leads?queue=all");
    expect(online.cards.map((card) => card.id)).not.toContain(id);
    expect((await get("jane", `/api/leads/${id}`)).status).toBe(404);
    // A MedRep reads the cases he handed over; another's says so, as every other refusal does (the
    // re-check, 29 Nov: "Your role can't see a case." to a MedRep opening another's letter case).
    const ryans = await get("ryan", `/api/leads/${id}`);
    expect(ryans.status).toBe(403);
    expect(((await ryans.json()) as { error: { message: string } }).error.message).toBe("That case isn't one of yours.");
    // Finance reads no case at all: its role is said.
    expect(((await (await get("fiona", `/api/leads/${id}`)).json()) as { error: { message: string } }).error.message).toBe(
      "Your role can't see a case.",
    );
    // A seller reads only the cases they handed to PAP (22 Nov): none yet. Finance reads none.
    expect((await read<LeadDesk>("ryan", "/api/leads?desk=pap&queue=all")).cards).toHaveLength(0);
    expect((await get("fiona", "/api/leads?desk=pap")).status).toBe(403);
    const seen = await lead("sarla", id);
    expect(seen.lead.desk).toBe("pap");
    expect(seen.can.work).toBe(false);
    expect((await lead("paula", id)).can.work).toBe(true);

    // The quotation, PCSO's two other vendors, the application and the letter.
    expect(
      (
        await post("paula", `/api/leads/${id}/quote`, {
          lines: [{ medicineId: medicine.id, qty: 4 }],
        })
      ).status,
    ).toBe(200);
    const total = medicine.price * 4;
    expect(
      (
        await post("paula", `/api/leads/${id}/canvass`, {
          lines: [
            { vendor: "MedExpress Pharma", amount: total + 5000 },
            { vendor: "Rose Pharmacy", amount: total + 9000 },
          ],
        })
      ).status,
    ).toBe(200);
    expect((await lead("paula", id)).lead.canvass).toHaveLength(2);
    const pdf = await get("paula", `/api/leads/${id}/quotation.pdf`);
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get("content-type")).toBe("application/pdf");
    // Ours, then one page for each other vendor.
    const printed = await PDFDocument.load(new Uint8Array(await pdf.arrayBuffer()));
    expect(printed.getPageCount()).toBe(3);
    await post("paula", `/api/leads/${id}/gl`, { appliedOn: todayManila() });
    await file("paula", id, "gl_letter");
    // An expired letter is refused.
    expect(
      (
        await post("paula", `/api/leads/${id}/gl`, {
          appliedOn: todayManila(),
          letterNo: "PCSO-777",
          amount: total,
          letterOn: todayManila(),
          expiresOn: shift(-1),
          verify: true,
        })
      ).status,
    ).toBe(400);
    // A letter for less than the quotation can't carry the order.
    await post("paula", `/api/leads/${id}/gl`, {
      appliedOn: todayManila(),
      letterNo: "PCSO-777",
      amount: total - 100,
      letterOn: todayManila(),
      expiresOn: shift(30),
      verify: true,
    });
    await file("paula", id, "rx");
    await file("paula", id, "valid_id");
    await file("paula", id, "med_cert");
    let now = await lead("paula", id);
    expect(now.step.value).toBe("verify");
    expect(now.next).toContain("is more than the letter");
    expect(now.can.placeOrder).toBe(false);
    await post("paula", `/api/leads/${id}/gl`, {
      appliedOn: todayManila(),
      letterNo: "PCSO-777",
      amount: total,
      letterOn: todayManila(),
      expiresOn: shift(30),
      verify: true,
    });
    now = await lead("paula", id);
    expect(now.step.value).toBe("ready");

    // The order is Paula's, and goes the MedRep's way: Management, then Finance, then Dispatch.
    const placed = await post("paula", `/api/leads/${id}/order`);
    expect(placed.status).toBe(200);
    const orderId = ((await placed.json()) as { id: number }).id;
    let order = await read<OrderDetail>("sarla", `/api/orders/${orderId}`);
    expect(order.order).toMatchObject({ status: "pending_approval", medrep: "Paula" });
    expect(order.order.channel).toBe("PAP");
    // PAP has no head (Aryan, 22 Nov): once the letter is in, Management approves it like any
    // order (prescription, the letter and its amount), then Finance. The PAP lead can't.
    expect(order.can.approve).toBe(true);
    const queue = await read<{ orders: { id: number }[] }>("sarla", "/api/orders/queue");
    expect(queue.orders.map((row) => row.id)).toContain(orderId);
    expect((await read<OrderDetail>("pia", `/api/orders/${orderId}`)).can.approve).toBe(false);
    const byPia = await post("pia", await ticked(db, `/api/orders/${orderId}/approve`), { finance: true });
    expect(byPia.status, await byPia.clone().text()).toBe(403);
    await db.execute(sql`delete from order_check where order_id = ${orderId}`);
    expect((await post("sarla", await ticked(db, `/api/orders/${orderId}/approve`), { finance: true })).status).toBe(
      200,
    );
    order = await read<OrderDetail>("fiona", `/api/orders/${orderId}`);
    expect(order.order.status).toBe("ready_for_invoice");
    expect((await post("fiona", `/api/finance/orders/${orderId}/invoice`, {})).status).toBe(200);
    expect((await post("marco", `/api/dispatch/orders/${orderId}/pack`, {})).status).toBe(200);
    await post("marco", `/api/dispatch/orders/${orderId}/ship`, {
      method: "courier",
      addressChecked: true,
      courier: "LBC",
      tracking: "5512",
    });
    // Before the delivery, no pick-up photo and no claim.
    expect((await file("paula", id, "pickup_photo")).status).toBe(409);
    expect(await attachReceipt(app, cookies.marco as string, orderId)).toBe(200);
    expect(
      (
        await post("marco", `/api/dispatch/orders/${orderId}/deliver`, {
          receivedBy: "Lorna Cruz",
          deliveredOn: todayManila(),
        })
      ).status,
    ).toBe(200);

    // After the delivery (Aryan, 26 Nov): the PAP person or Finance marks the claim; the agency pays
    // months later and often less; the PAP person marks what comes in, Finance confirms it.
    now = await lead("paula", id);
    expect(now.step.value).toBe("claim");
    expect(now.next).toBe("Delivered: send the claim to PCSO");
    expect((await post("ryan", `/api/leads/${id}/claim`, { sentOn: todayManila(), ref: "CL-0" })).status).toBe(403);
    expect((await post("paula", `/api/leads/${id}/claim`, { sentOn: todayManila(), ref: "CL-0" })).status).toBe(200);
    expect((await post("fiona", `/api/finance/orders/${orderId}/gl-claim`, { sentOn: todayManila(), ref: "CL-1" })).status).toBe(200);
    now = await lead("paula", id);
    expect(now.step.value).toBe("billed");
    expect(now.next).toContain("Claim sent: waiting for PCSO to pay");
    expect(now.lead).toMatchObject({ claimSentOn: todayManila(), claimRef: "CL-1" });
    expect(now.can).toMatchObject({ pay: false, deliver: false });
    order = await read<OrderDetail>("fiona", `/api/orders/${orderId}`);
    expect(order.order.glClaim).toMatchObject({ sentOn: todayManila(), ref: "CL-1", agency: "pcso" });
    const invoiceId = order.money.invoice?.id as number;
    expect(order.money.invoice?.balance).toBe(total);
    // Waiting for the agency: its money, not the patient's debt (it doesn't hold their next order).
    const waitingFor = async () =>
      (await rows<{ waiting: boolean }>(db, sql`select dd.gl_waiting as waiting from ${duesSql(todayManila())} dd where dd.order_id = ${orderId}`))[0]?.waiting;
    expect(await waitingFor()).toBe(true);
    // Finance's Guarantee letters: the claim sent, waiting for PCSO; the PAP person sees hers.
    const gl = async (who: string) => read<GlMoneyList>(who, "/api/finance/gl");
    expect((await gl("fiona")).rows.find((row) => row.orderId === orderId)).toMatchObject({ stage: "agency", letterAmount: total, owed: total, waitingDays: 0 });
    expect((await gl("paula")).rows.map((row) => row.orderId)).toContain(orderId);
    expect((await get("ryan", "/api/finance/gl")).status).toBe(403);

    // PCSO pays 1,000 less than its letter: the PAP person marks it with its proof.
    const proof = new FormData();
    proof.set("kind", "payment_proof");
    proof.set("file", new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 9])], "check.png", { type: "image/png" }));
    const filed = await app.request(`/api/orders/${orderId}/papers`, { method: "POST", headers: { cookie: cookies.paula as string }, body: proof });
    expect(filed.status, await filed.clone().text()).toBe(200);
    const proofId = ((await filed.json()) as { id: number }).id;
    const mark = (who: string, body: Record<string, unknown>) => post(who, `/api/finance/gl/${orderId}/mark`, { paidOn: todayManila(), ...body });
    expect((await mark("fiona", { payer: "agency", amount: 100 })).status).toBe(403);
    expect((await mark("paula", { payer: "agency", amount: total + 1 })).status).toBe(400);
    const agencyMark = await mark("paula", { payer: "agency", amount: total - 100000, reference: "PCSO-CHK-1", proofId });
    expect(agencyMark.status, await agencyMark.clone().text()).toBe(200);
    const agencyMarkId = ((await agencyMark.json()) as { id: number }).id;
    let list = await gl("fiona");
    expect(list.counts.confirm).toBeGreaterThanOrEqual(1);
    expect(list.can.confirm).toBe(true);
    // Not paid until Finance confirms it against the bank; the PAP person can't.
    expect((await read<OrderDetail>("fiona", `/api/orders/${orderId}`)).money.invoice?.balance).toBe(total);
    expect((await post("paula", `/api/finance/gl/marks/${agencyMarkId}/confirm`, { method: "check" })).status).toBe(403);
    const confirmed = await post("fiona", `/api/finance/gl/marks/${agencyMarkId}/confirm`, { method: "check", moneyAccount: null });
    expect(confirmed.status, await confirmed.clone().text()).toBe(200);
    expect(await waitingFor()).toBe(false);
    expect((await gl("fiona")).rows.find((row) => row.orderId === orderId)).toMatchObject({ stage: "short", agencyPaid: total - 100000, owed: 100000 });

    // The patient pays 600 of the rest: a first mark Finance doesn't find in the bank, then the right one.
    const wrong = await mark("paula", { payer: "patient", amount: 60000, reference: "GCASH-1" });
    const wrongId = ((await wrong.json()) as { id: number }).id;
    expect((await post("fiona", `/api/finance/gl/marks/${wrongId}/refuse`, { reason: "" })).status).toBe(400);
    expect((await post("fiona", `/api/finance/gl/marks/${wrongId}/refuse`, { reason: "Not in GCash yet" })).status).toBe(200);
    list = await gl("paula");
    expect(list.rows.find((row) => row.orderId === orderId)?.marks).toEqual(
      expect.arrayContaining([expect.objectContaining({ state: "refused", reason: "Not in GCash yet", decidedBy: "Fiona" })]),
    );
    const right = await mark("paula", { payer: "patient", amount: 60000, reference: "GCASH-2" });
    const rightId = ((await right.json()) as { id: number }).id;
    expect((await post("fiona", `/api/finance/gl/marks/${rightId}/confirm`, { method: "ewallet", moneyAccount: null })).status).toBe(200);
    // The last 400 let go: Finance's alone (22 Nov), nothing in cash.
    const gone = await post("fiona", `/api/invoices/${invoiceId}/payments`, {
      method: "bank",
      moneyAccount: null,
      paidOn: todayManila(),
      amount: 0,
      deducted: 40000,
      deductionKind: "gl_waived",
    });
    expect(gone.status, await gone.clone().text()).toBe(200);
    order = await read<OrderDetail>("fiona", `/api/orders/${orderId}`);
    expect(order.money.invoice).toMatchObject({ balance: 0, status: "paid" });
    const paid = order.money.payments.filter((payment) => payment.active);
    expect(paid.map((payment) => [payment.amount, payment.payer, payment.method, payment.deductionKind ?? null])).toEqual(
      expect.arrayContaining([
        [total - 100000, "agency", "check", null],
        [60000, "customer", "ewallet", null],
        [40000, "customer", "deduction", "gl_waived"],
      ]),
    );
    expect((await gl("fiona")).rows.find((row) => row.orderId === orderId)).toMatchObject({ stage: "done", owed: 0, agencyPaid: total - 100000, patientPaid: 60000, letGo: 40000 });
    now = await lead("paula", id);
    expect(now.step.value).toBe("done");
    expect(now.order?.trail.payments.map((payment) => payment.who)).toEqual(expect.arrayContaining(["The agency", "The patient", "Let go"]));
  });

  it("PCSO gets three quotations, filled from each medicine's other vendors' prices; a sister company's on its own letterhead", async () => {
    // Whoever sets prices types the two other vendors' price for one piece, once (Aryan, 26 Nov, as the old CRM).
    expect((await post("ryan", `/api/inventory/medicines/${medicine.id}/canvass`, { 2: { vendor: "X", amount: 1 } })).status).toBe(403);
    const priced = await post("irene", `/api/inventory/medicines/${medicine.id}/canvass`, {
      2: { vendor: "Getmeds Philippines Inc.", amount: medicine.price + 1500 },
      3: { vendor: "Rose Pharmacy", amount: medicine.price + 2500 },
    });
    expect(priced.status, await priced.clone().text()).toBe(200);
    const page = await read<{ canvass: { slot: number; vendor: string; amount: number }[]; priceChanges: { what: string }[] }>(
      "irene",
      `/api/inventory/medicines/${medicine.id}`,
    );
    expect(page.canvass.map((one) => one.vendor)).toEqual(["Getmeds Philippines Inc.", "Rose Pharmacy"]);
    expect(page.priceChanges.map((one) => one.what)).toEqual(expect.arrayContaining(["PCSO quotation 2 (Getmeds Philippines Inc.)"]));

    const made = await post("paula", "/api/leads", { source: "referral", name: "Nena Ramos", phone: "0917 333 4455", city: "Manila", road: "gl", agency: "pcso" });
    const id = ((await made.json()) as { id: number }).id;
    await post("paula", `/api/leads/${id}/quote`, { lines: [{ medicineId: medicine.id, qty: 3 }] });
    const pcso = await lead("paula", id);
    expect(pcso.quotesNeeded).toBe(3);
    expect(pcso.canvassAuto?.map((one) => [one.vendor, one.amount])).toEqual([
      ["Getmeds Philippines Inc.", (medicine.price + 1500) * 3],
      ["Rose Pharmacy", (medicine.price + 2500) * 3],
    ]);
    // Ours, Getmeds Philippines' on its own letterhead, Rose Pharmacy's canvass page.
    const pdf = await PDFDocument.load(new Uint8Array(await (await get("paula", `/api/leads/${id}/quotation.pdf`)).arrayBuffer()));
    expect(pdf.getPageCount()).toBe(3);

    // A medicine without the other vendors' prices: they are typed by hand.
    await post("irene", `/api/inventory/medicines/${medicine.id}/canvass`, { 3: null });
    expect((await lead("paula", id)).canvassAuto).toBeNull();
    expect(
      (await post("paula", `/api/leads/${id}/canvass`, { lines: [{ vendor: "MedExpress", amount: 900000 }, { vendor: "Rose Pharmacy", amount: 950000 }] })).status,
    ).toBe(200);
    const typed = await PDFDocument.load(new Uint8Array(await (await get("paula", `/api/leads/${id}/quotation.pdf`)).arrayBuffer()));
    expect(typed.getPageCount()).toBe(3);
  });

  it("keeps a PAP MedRep to their own cases", async () => {
    const [other] = await rows<{ id: number }>(
      db,
      sql`insert into lead (desk, source, name, road, agency, assigned_to) values ('pap', 'referral', 'Someone Else', 'gl', 'dswd', null) returning id::int as id`,
    );
    expect((await get("paula", `/api/leads/${other?.id}`)).status).toBe(404);
    expect((await post("paula", `/api/leads/${other?.id}/note`, { message: "hi" })).status).toBe(
      404,
    );
    const cards = (await read<LeadDesk>("paula", "/api/leads?desk=pap&queue=all")).cards;
    expect(cards.map((card) => card.id)).not.toContain(other?.id);
  });
  it("an Online case that turns guarantee letter goes to PAP; its sale stays with the agent", async () => {
    const made = await post("jane", "/api/leads", { source: "phone", name: "Rosa Lim", phone: "0917 555 1212", city: "Pasig" });
    expect(made.status).toBe(200);
    const id = ((await made.json()) as { id: number }).id;
    expect((await lead("jane", id)).lead.desk).toBe("online");
    // The patient will pay by a guarantee letter: PAP works it from here.
    expect(
      (await post("jane", `/api/leads/${id}`, { source: "phone", name: "Rosa Lim", phone: "0917 555 1212", city: "Pasig", road: "gl", agency: "dswd" })).status,
    ).toBe(200);
    const moved = await lead("jane", id);
    expect(moved.lead.desk).toBe("pap");
    expect(moved.lead.cameFrom?.name).toBe("Jane");
    // Jane reads it to the end, and can't work it; it is on her list "with PAP", and still on the
    // Online desk's list, marked PAP's: the desk's enquiry still (Aryan, 29 Nov: "PAP is only a way
    // orders come").
    expect(moved.can.work).toBe(false);
    expect((await post("jane", `/api/leads/${id}/note`, { message: "hi" })).status).toBe(403);
    expect((await read<LeadDesk>("jane", "/api/leads?queue=all")).cards.find((card) => card.id === id)?.desk).toBe("pap");
    const withPap = await read<LeadDesk>("jane", "/api/leads?desk=pap&queue=all");
    expect(withPap.cards.map((card) => card.id)).toContain(id);
    expect(withPap.can.add).toBe(false);
    // Paula has it, with where it came from.
    const hers = await read<LeadDesk>("paula", "/api/leads?desk=pap&queue=all");
    expect(hers.cards.find((card) => card.id === id)?.cameFrom).toContain("Jane");
    expect((await lead("paula", id)).can.work).toBe(true);

    // DSWD asks for one quotation, ours (PCSO alone asks for three: Aryan, 26 Nov, as the old
    // CRM); then the letter and the papers.
    await post("paula", `/api/leads/${id}/quote`, { lines: [{ medicineId: medicine.id, qty: 2 }] });
    const total = medicine.price * 2;
    expect((await lead("paula", id)).quotesNeeded).toBe(1);
    expect(
      (
        await post("paula", `/api/leads/${id}/canvass`, {
          lines: [
            { vendor: "MedExpress Pharma", amount: total + 5000 },
            { vendor: "Rose Pharmacy", amount: total + 9000 },
          ],
        })
      ).status,
    ).toBe(409);
    const pdf = await get("paula", `/api/leads/${id}/quotation.pdf`);
    expect((await PDFDocument.load(new Uint8Array(await pdf.arrayBuffer()))).getPageCount()).toBe(1);
    await file("paula", id, "gl_letter");
    await file("paula", id, "rx");
    await file("paula", id, "valid_id");
    await file("paula", id, "med_cert");
    await post("paula", `/api/leads/${id}/gl`, {
      appliedOn: todayManila(),
      letterNo: "DSWD-101",
      amount: total,
      letterOn: todayManila(),
      expiresOn: shift(30),
      verify: true,
    });
    expect((await lead("paula", id)).step.value).toBe("ready");
    const placed = await post("paula", `/api/leads/${id}/order`);
    expect(placed.status, await placed.clone().text()).toBe(200);
    const orderId = ((await placed.json()) as { id: number }).id;
    // The order is Jane's sale (her channel, not PAP), raised by Paula; Management approves it.
    const order = await read<OrderDetail>("sarla", `/api/orders/${orderId}`);
    // Said to be PAP's wherever it shows (26 Nov), with its case and who works it.
    expect(order.order.pap).toMatchObject({ code: expect.stringMatching(/^ENQ-/), leadId: id, by: expect.stringContaining("Paula") });
    const list = await read<{ rows: { id: number; pap?: unknown }[] }>("sarla", "/api/orders");
    expect(list.rows.find((row) => row.id === orderId)?.pap).toBeTruthy();
    expect(order.order).toMatchObject({ status: "pending_approval", medrep: "Jane", raisedBy: "Paula" });
    expect(order.order.channel).not.toBe("PAP");
    expect(order.can.approve).toBe(true);
    // Both see the order: the one who sold and the one who works it.
    expect((await get("jane", `/api/orders/${orderId}`)).status).toBe(200);
    expect((await get("paula", `/api/orders/${orderId}`)).status).toBe(200);
  });

  it("a MedRep hands a guarantee-letter patient to PAP and keeps the sale", async () => {
    const handed = await post("ryan", "/api/leads/hand-to-pap", { name: "Pedro Reyes", phone: "0918 111 2222", agency: "ovp", request: "Letrozole 2.5 mg × 30" });
    expect(handed.status, await handed.clone().text()).toBe(200);
    const id = ((await handed.json()) as { id: number }).id;
    const seen = await lead("ryan", id);
    expect(seen.lead).toMatchObject({ desk: "pap", road: "gl", agency: "ovp" });
    expect(seen.lead.cameFrom?.name).toBe("Ryan");
    expect(seen.can.work).toBe(false);
    expect((await read<LeadDesk>("ryan", "/api/leads?desk=pap&queue=all")).cards.map((card) => card.id)).toEqual([id]);
    expect((await read<LeadDesk>("paula", "/api/leads?desk=pap&queue=all")).cards.map((card) => card.id)).toContain(id);
    expect((await lead("paula", id)).can.work).toBe(true);
    // Not Finance's to hand over, and PAP starts its own case.
    expect((await post("fiona", "/api/leads/hand-to-pap", { name: "X", agency: "pcso" })).status).toBe(403);
    expect((await post("paula", "/api/leads/hand-to-pap", { name: "X", agency: "pcso" })).status).toBe(400);
  });

  it("the whole form goes with the hand-over: the letter's number, date and amount, the cash added, pick up or deliver, and the medicines (12 Dec)", async () => {
    const handed = await post("ryan", "/api/leads/hand-to-pap", {
      name: "Rosa Lim",
      phone: "0918 333 4444",
      agency: "pcso",
      glNumber: "PCSO-777",
      glDate: todayManila(),
      glAmount: 250000,
      cashAdded: 50000,
      fulfilment: "deliver",
      address: "12 Mabini St",
      items: [{ medicineId: medicine.id, qty: 2 }],
      handoff: { receiver: "Rosa Lim", note: "Call before coming" },
    });
    expect(handed.status, await handed.clone().text()).toBe(200);
    const id = ((await handed.json()) as { id: number }).id;
    const seen = await lead("paula", id);
    expect(seen.lead).toMatchObject({ cashAdded: 50000, fulfilment: "deliver" });
    const [row] = await rows<{ no: string; on: string; amount: number; asked: string; handoff: { items: unknown[]; receiver: string } }>(
      db,
      sql`select gl_letter_no as no, gl_letter_on::text as on, gl_amount::int as amount, request as asked, handoff from lead where id = ${id}`,
    );
    expect(row).toMatchObject({ no: "PCSO-777", on: todayManila(), amount: 250000 });
    expect(row?.handoff.items).toEqual([{ medicineId: medicine.id, qty: 2 }]);
    expect(row?.handoff.receiver).toBe("Rosa Lim");
    expect(row?.asked.length).toBeGreaterThan(0);
    // Pick up or deliver is one of the two; the cash added is never below nothing.
    expect((await post("ryan", "/api/leads/hand-to-pap", { name: "Y", agency: "pcso", fulfilment: "ship" })).status).toBe(400);
    expect((await post("ryan", "/api/leads/hand-to-pap", { name: "Y", agency: "pcso", cashAdded: -1 })).status).toBe(400);
  });

  it("a guarantee-letter case that lands on the desk: the desk reads the letter's boxes and it goes to PAP by itself, nobody hands it over (6 Dec)", async () => {
    // Aryan, 6 Dec, of ENQ-01011 (a website order with PCSO picked, still on the Online desk): "why
    // can Mary Jane fill the application and the letter? That is the PAP person's work; she can
    // see what was filled." And the same night, of the Hand-over button: "PAP's go to her
    // automatically, why does Mary Jane need to click?"
    const [made] = await rows<{ id: number }>(
      db,
      sql`insert into lead (desk, source, case_type, name, phone, road, agency, assigned_to) values ('online', 'website', 'website_order', 'Lita Ramos', '0917 000 6612', 'gl', 'pcso', (select id from person where lower(name) = 'jane'))
        returning id::int as id`,
    );
    const id = made?.id as number;
    const jane = await lead("jane", id);
    expect(jane.can).toMatchObject({ work: true, gl: false });
    expect(typeof jane.can.toPap).toBe("string");
    // The desk can't record the application or file the letter.
    const refused = await post("jane", `/api/leads/${id}/gl`, { appliedOn: todayManila() });
    expect(refused.status).toBe(403);
    expect(((await refused.json()) as { error: { message: string } }).error.message).toMatch(/PAP's to fill/);
    expect((await file("jane", id, "gl_letter")).status).toBe(403);
    // There is no hand-over press any more: the quarter-hour job (and each start) sends it.
    expect((await post("jane", `/api/leads/${id}/to-pap`)).status).toBe(404);
    expect(await db.transaction((tx) => deskLettersToPap(tx))).toBeGreaterThan(0);
    const after = await lead("jane", id);
    expect(after.lead).toMatchObject({ desk: "pap", road: "gl" });
    expect(after.lead.cameFrom?.name).toBe("Jane");
    expect(after.can).toMatchObject({ work: false, gl: false, toPap: null });
    // The PAP person fills it; the desk sees what she filled.
    const worker = (after.lead.assignedName ?? "").toLowerCase().startsWith("pia") ? "pia" : "paula";
    expect((await lead(worker, id)).can).toMatchObject({ work: true, gl: true, toPap: null });
    expect((await post(worker, `/api/leads/${id}/gl`, { appliedOn: todayManila() })).status).toBe(200);
    expect((await lead("jane", id)).lead.glAppliedOn).toBe(todayManila());
    // A regular case stays on the desk.
    const regular = ((await (await post("jane", "/api/leads", { source: "phone", name: "Regular One", phone: "0917 000 6613", noEmail: true })).json()) as { id: number }).id;
    expect(await db.transaction((tx) => deskLettersToPap(tx))).toBe(0);
    if (regular) expect((await lead("jane", regular)).lead.desk).toBe("online");
  });

  it("every open guarantee-letter case on the desk moves to PAP in one go; the desk still reads the ones nobody owned (6 Dec)", async () => {
    // Aryan, 6 Dec, of live's 291 guarantee-letter cases still on the Online desk (283 old Messenger
    // enquiries with no owner): "All 291".
    const add = async (name: string, more: { owner?: boolean; state?: string; road?: string } = {}) =>
      (
        await rows<{ id: number }>(
          db,
          sql`insert into lead (desk, source, name, phone, road, agency, state, assigned_to)
            values ('online', 'messenger', ${name}, null, ${more.road ?? "gl"}, ${more.road ? null : "dswd"}, ${more.state ?? "open"},
              ${more.owner ? sql`(select id from person where name = 'Jane')` : sql`null`}) returning id::int as id`,
        )
      )[0]?.id as number;
    const unowned = await add("Old Messenger One");
    const owned = await add("Jane's Letter Patient", { owner: true });
    const lost = await add("Closed Long Ago", { state: "lost" });
    const regular = await add("Pays Herself", { road: "regular" });
    const said: string[] = [];
    await db.transaction((tx) => deskLettersToPap(tx, (line) => said.push(line)));
    expect(said.some((line) => /moved from the Online desk to .+ \(PAP\)/.test(line))).toBe(true);
    const now = async (id: number) =>
      (
        await rows<{ desk: string; fromDesk: boolean; origin: string | null; worker: string | null }>(
          db,
          sql`select l.desk, l.from_desk as "fromDesk", (select name from person where id = l.origin_person_id) as origin,
              (select name from person where id = l.assigned_to) as worker
            from lead l where l.id = ${id}`,
        )
      )[0];
    expect(await now(unowned)).toMatchObject({ desk: "pap", fromDesk: true, origin: null });
    expect(await now(owned)).toMatchObject({ desk: "pap", fromDesk: true, origin: "Jane" });
    expect(await now(lost)).toMatchObject({ desk: "online", fromDesk: false });
    expect(await now(regular)).toMatchObject({ desk: "online", fromDesk: false });
    // The desk still reads one nobody owned, sees it in its list, and can't work it; PAP works it.
    const seen = await lead("jane", unowned);
    expect(seen.lead).toMatchObject({ desk: "pap", road: "gl" });
    expect(seen.can).toMatchObject({ work: false, gl: false, toPap: null });
    const list = await read<{ cards: { id: number }[] }>("jane", "/api/leads?road=gl&shown=600");
    expect(list.cards.map((card) => card.id)).toEqual(expect.arrayContaining([unowned, owned]));
    const worker = ((await now(unowned))?.worker ?? "").toLowerCase().startsWith("pia") ? "pia" : "paula";
    expect((await lead(worker, unowned)).can).toMatchObject({ work: true, gl: true });
    // Nothing is left to move the second time.
    const again: string[] = [];
    await db.transaction((tx) => deskLettersToPap(tx, (line) => again.push(line)));
    expect(again).toEqual(["No open guarantee-letter case on the Online desk: nothing done."]);
    // Not a guarantee letter after all: with no agent to go back to, it returns to the desk for one to take.
    const back = await post(worker, `/api/leads/${unowned}`, { source: "messenger", name: "Old Messenger One", road: "regular" });
    expect(back.status, await back.clone().text()).toBe(200);
    expect(await now(unowned)).toMatchObject({ desk: "online", fromDesk: false, origin: null, worker: null });
    expect((await lead("jane", unowned)).can.work).toBe(true);
  });

  it("the doctor who sent a guarantee-letter patient goes with the case to PAP's order", async () => {
    // Codex's review for Aryan, 28 Nov: a guarantee letter is a referral's, and a referral names its
    // doctor. An Rx CHC can't hand the patient over without them (here Ryan, moved to RX for it).
    const [doctor] = await rows<{ id: number; name: string }>(
      db,
      sql`insert into customer (name, kind, city, added_by) values ('Dr. Nilo Ramos', 'doctor', 'Pasay', (select id from person where name = 'Ryan'))
        returning id::int as id, name`,
    );
    const [ryan] = await rows<{ id: number; channelId: number }>(
      db,
      sql`select id::int as id, channel_id::int as "channelId" from person where name = 'Ryan'`,
    );
    await db.execute(sql`update person set channel_id = (select id from channel where code = 'RX') where id = ${ryan?.id}`);
    const without = await post("ryan", "/api/leads/hand-to-pap", { name: "Lito Cruz", agency: "dswd" });
    expect(without.status).toBe(400);
    expect(((await without.json()) as { error: { field?: string } }).error.field).toBe("doctorId");
    const handed = await post("ryan", "/api/leads/hand-to-pap", { name: "Lito Cruz", phone: "0918 222 3333", agency: "dswd", doctorId: doctor?.id });
    expect(handed.status, await handed.clone().text()).toBe(200);
    const id = ((await handed.json()) as { id: number }).id;
    // On the Rx CHC's Home: their patient with PAP, waiting for the letter (it read 0: only cases
    // assigned to them counted, and every one is PAP's since 22 Nov).
    const day = await read<{ pap: { pending: number; rows: { leadId: number }[] } }>("ryan", "/api/rx/day");
    expect(day.pap.rows.map((row) => row.leadId)).toContain(id);
    expect(day.pap.pending).toBeGreaterThanOrEqual(1);
    await db.execute(sql`update person set channel_id = ${ryan?.channelId} where id = ${ryan?.id}`);
    expect((await lead("paula", id)).lead.doctor).toBe(doctor?.name);

    // PAP works it to the order: the order names the doctor and counts for Ryan.
    await post("paula", `/api/leads/${id}/quote`, { lines: [{ medicineId: medicine.id, qty: 1 }] });
    for (const kind of ["gl_letter", "rx", "valid_id", "med_cert"]) await file("paula", id, kind);
    await post("paula", `/api/leads/${id}/gl`, {
      appliedOn: todayManila(),
      letterNo: "DSWD-202",
      amount: medicine.price,
      letterOn: todayManila(),
      expiresOn: shift(30),
      verify: true,
    });
    const placed = await post("paula", `/api/leads/${id}/order`);
    expect(placed.status, await placed.clone().text()).toBe(200);
    const orderId = ((await placed.json()) as { id: number }).id;
    const order = await read<OrderDetail>("sarla", `/api/orders/${orderId}`);
    expect(order.order).toMatchObject({ medrep: "Ryan", doctorId: doctor?.id, doctor: doctor?.name });
    // An order's note is what its seller wrote: Ryan wrote nothing, so Management isn't told "The
    // MedRep wrote: PAP case ENQ-…" (the full check, 29 Nov, I3 #16). Where it came from, its case
    // and its letter, is on the order's timeline.
    const code = (await lead("paula", id)).lead.code;
    expect(order.order.note).toBeNull();
    expect(order.findings.map((finding) => finding.kind)).not.toContain("note");
    expect(order.events.map((event) => event.message)).toContain(
      `From the PAP case ${code} (Referral) · GL DSWD-202 (DSWD): its papers came with it.`,
    );
    // The guarantee letter's new patient is filed as the letter's order is: 60 days (it was "Pays
    // in advance", I3 #12).
    const [filed] = await rows<{ terms: string; days: number | null }>(
      db,
      sql`select payment_terms as terms, payment_days::int as days from customer where id = ${order.order.customerId}`,
    );
    expect(filed).toEqual({ terms: "days", days: 60 });
  });
});
