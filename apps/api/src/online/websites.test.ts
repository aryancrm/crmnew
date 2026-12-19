import { createHmac } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ticked } from "../testing/approve";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { useBucket } from "../files/store";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { seedPapRep } from "../orders/seed-team";
import { seedDemo } from "../seed";
import type { ChannelsData, LeadCase, LeadDesk, OrderDetail } from "../types";
import { todayManila } from "../inventory/rules";
import { catalogProducts, pushCatalog, watchCatalog, type WebsiteBoard } from "./catalog";
import { pushWebsites, useWebHttp } from "./websites";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
let secret = "";

// ---- the website, as the tests want it
const posted: { url: string; body: string; headers: Record<string, string> }[] = [];
let answer: { status: number; json: Record<string, unknown> | null } = {
  status: 200,
  json: { ok: true },
};
useWebHttp({
  async file(url) {
    if (url.includes("broken")) return null;
    return { bytes: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2]), mime: "image/png" };
  },
  async post(url, body, headers) {
    posted.push({ url, body, headers });
    return answer;
  },
});

const get = (who: string, path: string) =>
  app.request(path, { headers: { cookie: cookies[who] as string } });
const read = async <T>(who: string, path: string) => (await (await get(who, path)).json()) as T;
const post = (who: string, path: string, body: unknown = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });

const sign = (body: string, key = secret) =>
  `sha256=${createHmac("sha256", key).update(body).digest("hex")}`;
function call(event: string, data: object, options: { key?: string; site?: string } = {}) {
  const body = JSON.stringify({
    event,
    deliveryId: crypto.randomUUID(),
    sentAt: new Date().toISOString(),
    site: options.site ?? "https://www.2mginc.com",
    statusUrl: "https://www.2mginc.com/api/crm/order-status",
    data,
  });
  return app.request("/webhooks/store/2mg", {
    method: "POST",
    headers: { "content-type": "application/json", "x-crm-signature": sign(body, options.key) },
    body,
  });
}
const order = (ref: string, extra: object = {}) => ({
  orderNumber: ref,
  createdAt: new Date().toISOString(),
  status: "pending",
  customer: {
    name: "Lito Ramirez",
    phone: "0918 222 4410",
    email: "lito@mail.test",
    address: "12 Taft Ave, Pasay",
  },
  paymentMethod: "cod",
  items: [{ name: "Letrozole 2.5 mg", quantity: 2, unitPrice: 1400, lineTotal: 2800 }],
  currency: "PHP",
  subtotal: 2800,
  vatExempted: 0,
  discount: 0,
  deliveryFee: 150,
  total: 2950,
  ...extra,
});
const caseOfRef = async (ref: string) =>
  (
    await rows<{ id: number | null }>(
      db,
      sql`select lead_id::int as id from web_order where ref = ${ref}`,
    )
  )[0]?.id ?? null;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["admin", "jane", "sarla", "naresh", "fiona", "irene"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

afterAll(() => useWebHttp(null));

describe("a website", () => {
  it("is connected by the Admin or the CEO, with a secret shown once", async () => {
    expect(
      (
        await post("jane", "/api/channels/website", {
          name: "2MG website",
          site: "https://www.2mginc.com",
        })
      ).status,
    ).toBe(403);
    const made = await post("admin", "/api/channels/website", {
      name: "2MG website",
      site: "https://www.2mginc.com",
    });
    expect(made.status).toBe(200);
    const body = (await made.json()) as { key: string; secret: string };
    expect(body.key).toBe("2mginc.com");
    secret = body.secret;
    expect(JSON.stringify(await read<ChannelsData>("admin", "/api/channels"))).not.toContain(
      secret,
    );
    const [stored] = await rows<{ secret: string }>(
      db,
      sql`select secret from channel_account where key = '2mginc.com'`,
    );
    expect(stored?.secret).not.toContain(secret);
  });

  it("keeps the secret a website already has, when the Admin pastes it (moving from the old CRM)", async () => {
    const old = "old-crm-shared-secret-0123456789abcdef";
    const made = await post("admin", "/api/channels/website", {
      name: "Caps & Pills",
      site: "capsandpills",
      secret: old,
    });
    expect(made.status).toBe(200);
    const body = (await made.json()) as { key: string; secret: string; kept: boolean };
    expect(body).toMatchObject({ key: "capsandpills", kept: true, secret: "" });
    // Signed with the secret it had: taken (not 401).
    expect((await call("order.status_updated", { orderNumber: "CP-1", status: "pending" }, { site: "capsandpills", key: old })).status).not.toBe(401);
    // A short one is refused.
    expect(
      (await post("admin", "/api/channels/website", { name: "X", site: "x.test", secret: "short" })).status,
    ).toBe(400);
  });

  it("refuses a website it doesn't know and a body it didn't sign", async () => {
    expect((await call("order.created", order("X-1"), { site: "unknown.test" })).status).toBe(404);
    expect((await call("order.created", order("X-1"), { key: "not-the-secret" })).status).toBe(401);
  });
});

describe("a website order", () => {
  it("opens a case with the road, the medicines as its quotation and the documents to file; a retry finishes the documents", async () => {
    const data = order("2MG-100040", {
      benefit: { type: "senior", status: "pending" },
      items: [
        { name: "Anastrozole 1 mg", quantity: 2, unitPrice: 1450, lineTotal: 2900 },
        { name: "Herbal tea", quantity: 1, unitPrice: 300, lineTotal: 300 },
      ],
      documents: [
        { id: "d1", kind: "prescription", url: "https://files.test/rx.png" },
        { id: "d2", kind: "id", url: "https://files.test/broken" },
      ],
    });
    const first = await call("order.created", data);
    expect(first.status).toBe(503);
    expect(await first.json()).toMatchObject({ outcome: "documents_pending" });
    const id = (await caseOfRef("2MG-100040")) as number;
    let lead = await read<LeadCase>("jane", `/api/leads/${id}`);
    expect(lead.lead).toMatchObject({
      caseType: "website_order",
      sourceLabel: "2MG website",
      road: "senior",
      name: "Lito Ramirez",
      phone: "0918 222 4410",
      email: "lito@mail.test",
    });
    expect(lead.quote.lines).toEqual([
      expect.objectContaining({ medicine: "Anastrozole 1 mg", qty: 2, unitPrice: 145000 }),
    ]);
    // An item the catalogue doesn't have keeps the quotation for the agent to check and save.
    expect(lead.quote.stale).toBe(true);
    // The website names each file, so it is filed as that paper: nothing is left to sort.
    expect(lead.unsorted).toHaveLength(0);
    expect((await rows<{ kind: string }>(db, sql`select kind from lead_file where lead_id = ${id} and active order by id`)).map((file) => file.kind)).toEqual(["rx"]);
    expect(lead.web).toMatchObject({
      ref: "2MG-100040",
      site: "2MG website",
      statusLabel: "Order placed",
      money: { deliveryFee: 15000, total: 295000 },
    });
    expect(lead.web?.items.map((item) => item.matched)).toEqual([true, false]);

    // The website sends it again with fresh links: the ID comes, no second case.
    const again = await call("order.created", {
      ...data,
      documents: [
        { id: "d1", kind: "prescription", url: "https://files.test/rx.png" },
        { id: "d2", kind: "id", url: "https://files.test/id.png" },
      ],
    });
    expect(again.status).toBe(200);
    lead = await read<LeadCase>("jane", `/api/leads/${id}`);
    expect(lead.unsorted).toHaveLength(0);
    // The ID of a senior citizen's order is the senior citizen's ID.
    expect((await rows<{ kind: string }>(db, sql`select kind from lead_file where lead_id = ${id} and active order by id`)).map((file) => file.kind)).toEqual(["rx", "osca_id"]);
    expect(await rows(db, sql`select id from lead where case_type = 'website_order'`)).toHaveLength(
      1,
    );
    const desk = await read<LeadDesk>("jane", "/api/leads");
    expect(desk.cards.find((card) => card.id === id)).toMatchObject({
      caseType: "website_order",
      sourceLabel: "2MG website",
    });
  });

  it("places the case's order with the website's delivery fee and payment, and tells the website each step", async () => {
    expect(
      (
        await call(
          "order.created",
          order("2MG-100041", {
            documents: [{ id: "r1", kind: "prescription", url: "https://files.test/rx.png" }],
          }),
        )
      ).status,
    ).toBe(200);
    const id = (await caseOfRef("2MG-100041")) as number;
    const lead = await read<LeadCase>("jane", `/api/leads/${id}`);
    expect(lead.quote.stale).toBe(false);
    // The prescription came filed: the agent has nothing to sort before placing the order.
    expect(lead.unsorted).toHaveLength(0);
    expect((await read<LeadCase>("jane", `/api/leads/${id}`)).step.value).toBe("ready");

    const placed = await post("jane", `/api/leads/${id}/order`);
    expect(placed.status).toBe(200);
    const orderId = ((await placed.json()) as { id: number }).id;
    // Management approves every order (Aryan, 17 Nov).
    expect((await post("sarla", await ticked(db, `/api/orders/${orderId}/approve`))).status).toBe(200);
    const detail = await read<OrderDetail>("sarla", `/api/orders/${orderId}`);
    expect(detail.order).toMatchObject({
      total: 2 * 140000 + 15000,
      deliveryFee: 15000,
      paymentTerms: "cod",
    });

    // Approved, it goes to Finance with its invoice (cash on delivery: Finance looks at what the
    // customer owes), and the website hears "confirmed" at once (18 Nov).
    expect(detail.order.status).toBe("ready_for_invoice");
    const [invoice] = await rows<{ total: number }>(
      db,
      sql`select total::int as total from invoice where order_id = ${orderId}`,
    );
    expect(invoice?.total).toBe(2 * 140000 + 15000);
    answer = { status: 200, json: { ok: true, status: "confirmed" } };
    expect(await pushWebsites(db)).toBe(1);
    const sent = posted.at(-1);
    expect(sent?.url).toBe("https://www.2mginc.com/api/crm/order-status");
    expect(sent?.headers["x-crm-signature"]).toBe(sign(sent?.body ?? ""));
    expect(JSON.parse(sent?.body ?? "{}").data).toMatchObject({
      orderNumber: "2MG-100041",
      status: "confirmed",
    });
    expect(await pushWebsites(db)).toBe(0);

    // On the way with its tracking.
    await db.execute(
      sql`update sales_order set status = 'shipped', courier = 'LBC', tracking = 'LBC-777' where id = ${orderId}`,
    );
    answer = { status: 200, json: { ok: true, status: "shipped" } };
    await pushWebsites(db);
    expect(JSON.parse(posted.at(-1)?.body ?? "{}").data).toMatchObject({
      status: "shipped",
      trackingNumber: "LBC-777",
    });
    // The tracking typed or corrected after shipping: "shipped" goes again with it, once (the
    // old CRM's way).
    await db.execute(sql`update sales_order set tracking = 'LBC-778' where id = ${orderId}`);
    await pushWebsites(db);
    expect(JSON.parse(posted.at(-1)?.body ?? "{}").data).toMatchObject({
      status: "shipped",
      trackingNumber: "LBC-778",
    });
    const sentOnce = posted.length;
    await pushWebsites(db);
    expect(posted.length).toBe(sentOnce);

    // The website refuses one: no more tries until someone says try again.
    await db.execute(sql`update sales_order set status = 'completed' where id = ${orderId}`);
    answer = { status: 409, json: { message: "Order is on hold on the website." } };
    await pushWebsites(db);
    const [refused] = await rows<{ error: string; attempts: number }>(
      db,
      sql`select push_error as error, push_attempts::int as attempts from web_order where ref = '2MG-100041'`,
    );
    expect(refused).toMatchObject({ attempts: 30 });
    expect(refused?.error).toContain("on hold");
    const count = posted.length;
    await pushWebsites(db);
    expect(posted.length).toBe(count);
    answer = { status: 200, json: { ok: true, status: "delivered" } };
    const [webOrder] = await rows<{ id: number }>(
      db,
      sql`select id::int as id from web_order where ref = '2MG-100041'`,
    );
    expect((await post("jane", `/api/web-orders/${webOrder?.id}/push`)).status).toBe(200);
    expect(
      (
        await rows<{ status: string }>(
          db,
          sql`select status from web_order where ref = '2MG-100041'`,
        )
      )[0]?.status,
    ).toBe("delivered");
  });

  it("follows the website's own status forward only, and a cancel closes a case not ordered yet", async () => {
    await call("order.created", order("2MG-100042"));
    const id = (await caseOfRef("2MG-100042")) as number;
    const later = new Date(Date.now() + 60_000).toISOString();
    await call("order.status_updated", {
      orderNumber: "2MG-100042",
      status: "confirmed",
      changedAt: later,
    });
    await call("order.status_updated", {
      orderNumber: "2MG-100042",
      status: "pending",
      changedAt: new Date(Date.now() + 120_000).toISOString(),
    });
    expect(
      (
        await rows<{ status: string }>(
          db,
          sql`select status from web_order where ref = '2MG-100042'`,
        )
      )[0]?.status,
    ).toBe("confirmed");
    await call("order.status_updated", {
      orderNumber: "2MG-100042",
      status: "cancelled",
      cancelReason: "Changed my mind",
      changedAt: new Date(Date.now() + 180_000).toISOString(),
    });
    const lead = await read<LeadCase>("jane", `/api/leads/${id}`);
    expect(lead.lead).toMatchObject({
      state: "lost",
      lostReason: "Cancelled on the website: Changed my mind",
    });
  });

  it("leaves an order that came days late for a person, who can open its case", async () => {
    const old = new Date(Date.now() - 4 * 86_400_000).toISOString();
    expect((await call("order.created", order("2MG-100030", { createdAt: old }))).status).toBe(200);
    expect(await caseOfRef("2MG-100030")).toBeNull();
    const channels = await read<ChannelsData>("admin", "/api/channels");
    const site = channels.channels.find((channel) => channel.kind === "website");
    expect(site?.website?.noCase.map((row) => row.ref)).toContain("2MG-100030");
    const webId = site?.website?.noCase.find((row) => row.ref === "2MG-100030")?.id;
    const opened = await post("jane", `/api/web-orders/${webId}/open-case`);
    expect(opened.status).toBe(200);
    expect(await caseOfRef("2MG-100030")).not.toBeNull();
  });

  it("opens the case from the website admin's \"Open in the CRM\" link", async () => {
    const found = await read<{ leadId: number; orderId: number }>(
      "jane",
      "/api/website-order?site=https%3A%2F%2Fwww.2mginc.com&ref=2MG-100041",
    );
    expect(found.leadId).toBe(await caseOfRef("2MG-100041"));
    expect(found.orderId).toBeGreaterThan(0);
    expect((await get("jane", "/api/website-order?site=2mginc.com&ref=NOPE-1")).status).toBe(404);
    // Never without signing in.
    expect((await app.request("/api/website-order?site=2mginc.com&ref=2MG-100041")).status).toBe(401);
  });

  it("lets the website's admin read where its order stands", async () => {
    const body = JSON.stringify({
      site: "https://www.2mginc.com",
      ref: "2MG-100041",
      sentAt: new Date().toISOString(),
    });
    const response = await app.request("/webhooks/store/2mg/order-progress", {
      method: "POST",
      headers: { "content-type": "application/json", "x-crm-signature": sign(body) },
      body,
    });
    expect(response.status).toBe(200);
    // The shape the website checks (2MG src/server/admin/crm-progress.ts), as the old CRM answered.
    const answered = (await response.json()) as {
      found: boolean;
      progress: {
        ref: string;
        road: string;
        roadLabel: string;
        step: { key: string; label: string };
        nextStep: string;
        closed: boolean;
        stops: { key: string; label: string; state: string }[];
        delivery: { status: string; statusLabel: string; trackingNumber: string | null } | null;
        payment: { method: string | null; invoiced: boolean; total: number; received: number; balance: number } | null;
        letter: null;
      };
    };
    expect(answered.found).toBe(true);
    expect(answered.progress).toMatchObject({ ref: "2MG-100041", road: "regular", roadLabel: "Regular", closed: false, letter: null });
    expect(typeof answered.progress.nextStep).toBe("string");
    expect(answered.progress.stops.length).toBeGreaterThan(3);
    expect(answered.progress.stops.every((stop) => ["done", "current", "pending"].includes(stop.state))).toBe(true);
    expect(answered.progress.delivery).toMatchObject({ status: "delivered", statusLabel: "Delivered", trackingNumber: "LBC-778" });
    expect(answered.progress.payment).toMatchObject({ method: "Cash on delivery (COD)", invoiced: true, total: 2950 });
    // An order the CRM doesn't have: found false, a 404.
    const none = JSON.stringify({ site: "https://www.2mginc.com", ref: "NOPE-9", sentAt: new Date().toISOString() });
    const missing = await app.request("/webhooks/store/2mg/order-progress", {
      method: "POST",
      headers: { "content-type": "application/json", "x-crm-signature": sign(none) },
      body: none,
    });
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({ found: false });
  });
  it("asks for no prescription when the website order holds only over-the-counter medicines", async () => {
    // The website sells a prescription medicine only with its prescription, so an order of
    // over-the-counter medicines alone is ready to place as it arrives (Aryan, 13 Dec).
    await db.execute(sql`update medicine set rx = false where name = 'Letrozole'`);
    try {
      expect((await call("order.created", order("2MG-100060"))).status).toBe(200);
      const id = (await caseOfRef("2MG-100060")) as number;
      const lead = await read<LeadCase>("jane", `/api/leads/${id}`);
      expect(lead.quote.stale).toBe(false);
      expect(lead.step.value).toBe("ready");
    } finally {
      await db.execute(sql`update medicine set rx = true where name = 'Letrozole'`);
    }
    // The same order of a prescription medicine waits for its prescription.
    expect((await call("order.created", order("2MG-100061"))).status).toBe(200);
    const withRx = (await caseOfRef("2MG-100061")) as number;
    expect((await read<LeadCase>("jane", `/api/leads/${withRx}`)).step.value).toBe("rx_wait");
  });
  it("prices a website order from the Website list, gives it only the website's offers and asks for no ID", async () => {
    const [medicine] = await rows<{ id: number; webId: string | null }>(
      db,
      sql`select id::int as id, web_id::text as "webId" from medicine where name = 'Letrozole'`,
    );
    const medicineId = medicine?.id as number;
    // The Website list: ₱1,500 a piece (the patient's is ₱1,400). Set with the other prices.
    expect(
      (await post("irene", `/api/inventory/medicines/${medicineId}/prices`, { prices: { website: 150000 } })).status,
    ).toBe(200);
    // A Buy 1 Take 1 for patients runs: a website's order doesn't take it.
    const patients = await post("irene", `/api/inventory/medicines/${medicineId}/offers`, {
      buyerKind: "patient",
      buy: 1,
      take: 1,
      price: null,
      name: "Patients' Buy 1 Take 1",
      startsOn: todayManila(),
    });
    expect(patients.status).toBe(200);
    const patientsOffer = ((await patients.json()) as { id: number }).id;
    const data = (ref: string) =>
      order(ref, {
        items: [{ name: "Letrozole 2.5 mg", quantity: 2, unitPrice: 1500, lineTotal: 3000 }],
        subtotal: 3000,
        total: 3150,
        documents: [{ id: `rx-${ref}`, kind: "prescription", url: "https://files.test/rx.png" }],
      });
    try {
      expect((await call("order.created", data("2MG-100070"))).status).toBe(200);
      const id = (await caseOfRef("2MG-100070")) as number;
      const lead = await read<LeadCase>("jane", `/api/leads/${id}`);
      // The website's price is the list's: no reason to give, nothing "above the list".
      expect(lead.quote.lines).toEqual([
        expect.objectContaining({ qty: 2, unitPrice: 150000, listPrice: 150000, reason: null }),
      ]);
      expect(lead.step.value).toBe("ready");
      const placed = await post("jane", `/api/leads/${id}/order`);
      expect(placed.status).toBe(200);
      const orderId = ((await placed.json()) as { id: number }).id;
      const detail = await read<OrderDetail>("sarla", `/api/orders/${orderId}`);
      // One line, at the Website price; no free pieces from the patients' offer.
      expect(detail.items).toEqual([
        expect.objectContaining({ priceKind: "website", unitPrice: 150000, listPrice: 150000, free: false }),
      ]);
      expect(detail.findings.filter((one) => one.kind === "price")).toEqual([]);
      // No ID is asked for on a plain website order: not by Management, not by Finance's list.
      expect(detail.findings.map((one) => one.short)).not.toContain("No patient ID");
      expect(detail.paperList.find((paper) => paper.kind === "valid_id")?.needed).toBe(false);

      // An offer made for website orders: the next website order takes it, and the website is told.
      const forWebsite = await post("irene", `/api/inventory/medicines/${medicineId}/offers`, {
        buyerKind: "website",
        buy: 1,
        take: 1,
        price: null,
        name: "Website Christmas offer",
        startsOn: todayManila(),
      });
      expect(forWebsite.status).toBe(200);
      const websiteOffer = ((await forWebsite.json()) as { id: number }).id;
      expect((await call("order.created", data("2MG-100071"))).status).toBe(200);
      const second = (await caseOfRef("2MG-100071")) as number;
      const placedSecond = await post("jane", `/api/leads/${second}/order`);
      expect(placedSecond.status).toBe(200);
      const withOffer = await read<OrderDetail>(
        "sarla",
        `/api/orders/${((await placedSecond.json()) as { id: number }).id}`,
      );
      expect(withOffer.items).toEqual([
        expect.objectContaining({ free: false, unitPrice: 150000 }),
        expect.objectContaining({ free: true, qty: 2, reason: "Website Christmas offer" }),
      ]);
      // The stock link sends the Website price and the offer.
      const products = (await catalogProducts(db)).map((one) => one.product);
      expect(products.find((one) => one.id === medicine?.webId) ?? products.find((one) => one.name === "Letrozole")).toMatchObject({
        price: 1500,
        patientPrice: null,
        offer: { name: "Website Christmas offer", buy: 1, take: 1 },
      });
      expect((await post("irene", `/api/inventory/offers/${websiteOffer}/end`)).status).toBe(200);

      // A senior citizen's website order keeps to the patient's price (the law's discount is
      // worked out from it) and still needs the ID; only a plain order reads the Website list.
      expect(
        (await call("order.created", { ...data("2MG-100072"), benefit: { type: "senior", status: "pending" } })).status,
      ).toBe(200);
      const senior = await read<LeadCase>("jane", `/api/leads/${(await caseOfRef("2MG-100072")) as number}`);
      expect(senior.quote.lines).toEqual([expect.objectContaining({ listPrice: 140000 })]);
      expect(senior.step.value).toBe("papers");
    } finally {
      await post("irene", `/api/inventory/offers/${patientsOffer}/end`);
      await post("irene", `/api/inventory/medicines/${medicineId}/prices`, { prices: { website: null } });
    }
  });
});

describe("a prescription or enquiry from a website", () => {
  it("lands on the person's open case by their number, else opens one", async () => {
    const before =
      (await rows<{ n: number }>(db, sql`select count(*)::int as n from lead`))[0]?.n ?? 0;
    const onCase = await call("prescription.uploaded", {
      requestNumber: "RX-100003",
      createdAt: new Date().toISOString(),
      customer: { name: "Lito R.", phone: "+63 918 222 4410" },
      fileName: "rx.jpg",
      fileUrl: "https://files.test/rx2.png",
    });
    expect(onCase.status).toBe(200);
    expect((await rows<{ n: number }>(db, sql`select count(*)::int as n from lead`))[0]?.n).toBe(
      before,
    );
    const [request] = await rows<{ leadId: number }>(
      db,
      sql`select lead_id::int as "leadId" from web_request where ref = 'RX-100003'`,
    );
    const [lead] = await rows<{ phone: string }>(
      db,
      sql`select phone_key as phone from lead where id = ${request?.leadId}`,
    );
    expect(lead?.phone).toBe("9182224410");

    const fresh = await call("enquiry.created", {
      requestNumber: "ENQ-100006",
      subject: "Bulk enquiry",
      customer: { name: "Ana Clinic", phone: "0917 000 1111" },
      message: "Price for 50 boxes?",
    });
    expect(fresh.status).toBe(200);
    const [made] = await rows<{ request: string; source: string }>(
      db,
      sql`select l.request, l.source from web_request r join lead l on l.id = r.lead_id where r.ref = 'ENQ-100006'`,
    );
    expect(made).toMatchObject({ source: "website" });
    expect(made?.request).toContain("Bulk enquiry · ENQ-100006");
  });

  it("is found by the website's number in the top search and on the desk (Aryan, 19 Dec)", async () => {
    // The patient gives the website's number ("2MG-100102", "RX-…"): the desk and the Admin find
    // the case by it; anyone who doesn't read the Online desk gets no case.
    await call("order.created", order("2MG-100777"));
    const ordered = await caseOfRef("2MG-100777");
    const [rx] = await rows<{ leadId: number }>(db, sql`select lead_id::int as "leadId" from web_request where ref = 'RX-100003'`);
    for (const who of ["jane", "admin"]) {
      const found = await read<{ cases: { id: number; webRef: string | null }[] }>(who, "/api/search?q=2mg-100777");
      expect(found.cases).toEqual([expect.objectContaining({ id: ordered, webRef: "2MG-100777" })]);
      const byRx = await read<{ cases: { id: number }[] }>(who, "/api/search?q=RX-100003");
      expect(byRx.cases.map((one) => one.id)).toContain(rx?.leadId);
    }
    expect((await read<{ cases: unknown[] }>("sarla", "/api/search?q=2MG-100777")).cases).toEqual([]);
    const desk = await read<LeadDesk>("jane", "/api/leads?q=2MG-100777&queue=all");
    expect(JSON.stringify(desk)).toContain(`"id":${ordered}`);
  });

  it("keeps the order and the prescription when the file store refuses their papers (16-19 Dec)", async () => {
    // The live bucket refused every file: each website order and prescription that came with a
    // paper was answered 503 and never reached the desk. Now the case stays, the paper is retried.
    useBucket({
      async put() {
        throw new Error("bucket refused the file");
      },
      async get() {
        return null;
      },
    });
    try {
      const data = order("2MG-100102", {
        customer: { name: "Store Down", phone: "0927 952 0884", address: "1 Rizal Ave" },
        benefit: { type: "senior", status: "pending" },
        documents: [{ id: "s1", kind: "id", url: "https://files.test/id-down.png" }],
      });
      const placed = await call("order.created", data);
      expect(placed.status).toBe(503);
      expect(await placed.json()).toMatchObject({ outcome: "documents_pending" });
      const orderCase = (await caseOfRef("2MG-100102")) as number;
      expect(orderCase).toBeTruthy();
      expect((await read<LeadDesk>("jane", "/api/leads")).cards.some((card) => card.id === orderCase)).toBe(true);

      const rx = await call("prescription.uploaded", {
        requestNumber: "RX-100082",
        createdAt: new Date().toISOString(),
        customer: { name: "Rx Down", phone: "0917 555 0101" },
        fileName: "rx.jpg",
        fileUrl: "https://files.test/rx-down.png",
      });
      expect(rx.status).toBe(503);
      expect(await rx.json()).toMatchObject({ outcome: "documents_pending" });
      const [request] = await rows<{ leadId: number | null }>(
        db,
        sql`select lead_id::int as "leadId" from web_request where ref = 'RX-100082'`,
      );
      expect(request?.leadId).toBeTruthy();

      // The website's retries: one case each, and after the last one a note tells the desk where
      // the paper is.
      for (let i = 0; i < 6; i += 1) {
        await call("order.created", data);
        await call("prescription.uploaded", {
          requestNumber: "RX-100082",
          customer: { name: "Rx Down", phone: "0917 555 0101" },
          fileUrl: "https://files.test/rx-down.png",
        });
      }
      expect((await call("order.created", data)).status).toBe(200);
      const notes = await rows<{ message: string }>(
        db,
        sql`select message from lead_event where lead_id in (${orderCase}, ${request?.leadId})`,
      );
      expect(notes.some((note) => note.message.includes("ID from website order 2MG-100102 couldn't be copied"))).toBe(true);
      expect(notes.some((note) => note.message.includes("prescription RX-100082") && note.message.includes("couldn't be copied"))).toBe(true);
      expect(await rows(db, sql`select id from web_order where ref = '2MG-100102'`)).toHaveLength(1);
    } finally {
      useBucket(undefined);
    }
  });
});

describe("the stock link (the old CRM's catalogue push)", () => {
  it("sends every medicine once with its prices and stock, signed, then only what changed", async () => {
    const [site] = await rows<{ id: number }>(
      db,
      sql`select id::int as id from channel_account where key = '2mginc.com'`,
    );
    const id = site?.id as number;
    // Off until the Admin sets the website's catalogue address.
    expect((await pushCatalog(db, id)).off).toBe(true);
    expect(
      (await post("admin", `/api/channels/${id}/catalog`, { url: "https://www.2mginc.com/api/crm/catalog" })).status,
    ).toBe(200);
    answer = { status: 200, json: { ok: true, kept: 1, shown: 1 } };
    const first = await pushCatalog(db, id);
    expect(first.sent).toBeGreaterThan(0);
    const sent = posted.at(-1);
    expect(sent?.url).toBe("https://www.2mginc.com/api/crm/catalog");
    expect(sent?.headers["x-crm-signature"]).toBe(sign(sent?.body ?? ""));
    const body = JSON.parse(sent?.body ?? "{}") as { event: string; products: Record<string, unknown>[] };
    expect(body.event).toBe("catalog.products");
    expect(body.products.length).toBeLessThanOrEqual(200);
    expect(body.products[0]).toMatchObject({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      name: expect.any(String),
      vatRate: expect.any(Number),
      price: expect.any(Number),
      packPrice: expect.any(Number),
      onHand: expect.any(Number),
      packUnits: expect.any(Number),
      active: expect.any(Boolean),
    });
    // Nothing changed: nothing goes.
    expect((await pushCatalog(db, id)).sent).toBe(0);
    // A price changed: that one medicine goes again, with the same id.
    const [medicine] = await rows<{ id: number; webId: string }>(
      db,
      sql`select id::int as id, web_id::text as "webId" from medicine where active order by id limit 1`,
    );
    await db.execute(sql`update medicine set srp = coalesce(srp, 0) + 100 where id = ${medicine?.id}`);
    expect((await pushCatalog(db, id)).sent).toBe(1);
    expect(JSON.parse(posted.at(-1)?.body ?? "{}").products[0].id).toBe(medicine?.webId);
    // The website refuses: the change stays to go again, the card says so.
    await db.execute(sql`update medicine set srp = srp + 100 where id = ${medicine?.id}`);
    answer = { status: 500, json: { error: "Not kept; send it again." } };
    const refused = await pushCatalog(db, id);
    expect(refused.failed).toBeTruthy();
    answer = { status: 200, json: { ok: true } };
    expect((await pushCatalog(db, id)).sent).toBe(1);

    // Real time (14 Dec, "keep it real time sync"): a price saved on the screen reaches the
    // website by itself within seconds, with no one pressing anything.
    const board = async () => {
      const res = await app.request("/api/inventory/website", { headers: { cookie: cookies.sarla as string } });
      expect(res.status).toBe(200);
      return (await res.json()) as WebsiteBoard;
    };
    const inSync = await board();
    expect(inSync.site).toMatchObject({ id, linkOn: true, error: null });
    expect(inSync.rows.find((row) => row.medicineId === medicine?.id)).toMatchObject({ sync: "sent" });
    watchCatalog(db);
    const before = posted.length;
    const priced = await post("irene", `/api/inventory/medicines/${medicine?.id}/prices`, { prices: { website: 123400 } });
    expect(priced.status).toBe(200);
    expect((await board()).rows.find((row) => row.medicineId === medicine?.id)).toMatchObject({
      sync: "waiting",
      priceFrom: "website",
      price: 1234,
    });
    await new Promise((done) => setTimeout(done, 4500));
    expect(posted.length).toBe(before + 1);
    const pushed = JSON.parse(posted.at(-1)?.body ?? "{}") as { products: { id: string; price: number }[] };
    expect(pushed.products).toEqual([expect.objectContaining({ id: medicine?.webId, price: 1234 })]);
    expect((await board()).rows.find((row) => row.medicineId === medicine?.id)).toMatchObject({ sync: "sent" });
    // Only those who look after the stock, the prices or the websites read it.
    const seller = await app.request("/api/inventory/website", { headers: { cookie: cookies.jane as string } });
    expect(seller.status).toBe(403);
    await post("irene", `/api/inventory/medicines/${medicine?.id}/prices`, { prices: { website: null } });
  }, 20000);
});


describe("a guarantee letter's customer (the old CRM's quotation_sent)", () => {
  it("tells the website once that our quotation went out, moving no status", async () => {
    expect(
      (
        await call(
          "order.created",
          order("2MG-100090", { assistance: { program: "dswd", status: "pending", letterStatus: "needed" } }),
        )
      ).status,
    ).toBe(200);
    const id = (await caseOfRef("2MG-100090")) as number;
    // Nothing to say until the quotation goes out.
    const before = posted.length;
    await pushWebsites(db);
    expect(posted.length).toBe(before);
    await db.execute(sql`update lead set quote_sent_at = now(), quote_sent_via = 'email' where id = ${id}`);
    answer = { status: 200, json: { ok: true, status: "pending" } };
    await pushWebsites(db);
    expect(JSON.parse(posted.at(-1)?.body ?? "{}").data).toMatchObject({
      orderNumber: "2MG-100090",
      status: "quotation_sent",
    });
    const [web] = await rows<{ letter: string; status: string; push: string | null }>(
      db,
      sql`select letter, status, push_status as push from web_order where ref = '2MG-100090'`,
    );
    expect(web).toMatchObject({ letter: "quoted", status: "pending", push: null });
    const sent = posted.length;
    await pushWebsites(db);
    expect(posted.length).toBe(sent);
  });
});

describe("a guarantee-letter order from the website, with a PAP person seated", () => {
  it("goes to the PAP person by itself; the desk presses nothing and still reads it (Aryan, 6 Dec)", async () => {
    // "PAP's go to her automatically, why does Mary Jane need to click?"
    expect(await seedPapRep(db, PASSWORD)).toBe(true);
    expect(
      (await call("order.created", order("2MG-100190", { assistance: { program: "pcso", status: "pending", letterStatus: "needed" } }))).status,
    ).toBe(200);
    const id = (await caseOfRef("2MG-100190")) as number;
    const [now] = await rows<{ desk: string; road: string; fromDesk: boolean; holder: string | null; channel: string | null }>(
      db,
      sql`select l.desk, l.road, l.from_desk as "fromDesk", p.name as holder, (select code from channel where id = p.channel_id) as channel
        from lead l left join person p on p.id = l.assigned_to where l.id = ${id}`,
    );
    expect(now).toMatchObject({ desk: "pap", road: "gl", fromDesk: true, channel: "PAP" });
    const seen = (await (await app.request(`/api/leads/${id}`, { headers: { cookie: cookies.jane as string } })).json()) as LeadCase;
    expect(seen.lead).toMatchObject({ desk: "pap", fromDesk: true });
    expect(seen.can).toMatchObject({ work: false, gl: false, toPap: null });
    // A regular website order stays on the desk.
    expect((await call("order.created", order("2MG-100191"))).status).toBe(200);
    const regular = (await caseOfRef("2MG-100191")) as number;
    expect((await rows<{ desk: string }>(db, sql`select desk from lead where id = ${regular}`))[0]?.desk).toBe("online");
  });
});

describe("the delivery options (19 Dec 2026)", () => {
  it("are kept by the Admin, sent to the website with its stock link, and the customer's choice shows on the case", async () => {
    // Only the Admin keeps them.
    expect((await get("jane", "/api/delivery-options")).status).toBe(403);
    const empty = await read<{ options: unknown[]; websites: { linked: boolean }[] }>("admin", "/api/delivery-options");
    expect(empty.options).toEqual([]);
    expect(empty.websites[0]?.linked).toBe(true);
    // An option switched on needs an area.
    const noArea = await post("admin", "/api/delivery-options", {
      options: [{ name: "Standard", fee: 15000, areas: [], active: true }],
    });
    expect(noArea.status).toBe(400);

    answer = { status: 200, json: { ok: true, kept: 2 } };
    const before = posted.length;
    const saved = await post("admin", "/api/delivery-options", {
      options: [
        { name: "Standard delivery", description: "2-3 days", fee: 15000, freeAbove: 300000, areas: ["metro_manila"], active: true },
        { name: "Provincial", fee: 35000, areas: ["outside_metro_manila"], active: true },
      ],
    });
    expect(saved.status).toBe(200);
    const sent = posted.slice(before).find((one) => one.url.endsWith("/api/crm/delivery"));
    expect(sent?.url).toBe("https://www.2mginc.com/api/crm/delivery");
    expect(sent?.headers["x-crm-signature"]).toBe(sign(sent?.body ?? ""));
    const body = JSON.parse(sent?.body ?? "{}") as { event: string; sentAt: string; options: Record<string, unknown>[] };
    expect(body.event).toBe("delivery.options");
    expect(body.options).toEqual([
      { code: "standard-delivery", name: "Standard delivery", description: "2-3 days", fee: 150, freeAbove: 3000, areas: ["metro_manila"], active: true, sort: 0 },
      { code: "provincial", name: "Provincial", description: null, fee: 350, freeAbove: null, areas: ["outside_metro_manila"], active: true, sort: 1 },
    ]);
    const page = await read<{ options: { id: number; code: string }[]; websites: { sentAt: string | null; error: string | null }[] }>(
      "admin",
      "/api/delivery-options",
    );
    expect(page.websites[0]).toMatchObject({ error: null });
    expect(page.websites[0]?.sentAt).toBeTruthy();

    // Unchanged: not sent again. One left out: switched off, kept, and the website told so.
    const again = posted.length;
    const standard = page.options[0] as { id: number };
    await post("admin", "/api/delivery-options", {
      options: [{ id: standard.id, name: "Standard delivery", description: "2-3 days", fee: 15000, freeAbove: 300000, areas: ["metro_manila"], active: true }],
    });
    const next = JSON.parse(posted.slice(again).find((one) => one.url.endsWith("/delivery"))?.body ?? "{}") as {
      options: { code: string; active: boolean }[];
    };
    expect(next.options).toEqual([
      expect.objectContaining({ code: "standard-delivery", active: true }),
      expect.objectContaining({ code: "provincial", active: false }),
    ]);

    // A website refusing it: said on the page, tried again on the next pass.
    answer = { status: 400, json: { error: "provincial: an active option needs an area" } };
    await post("admin", "/api/delivery-options", {
      options: [{ id: standard.id, name: "Standard delivery", fee: 16000, areas: ["metro_manila"], active: true }],
    });
    expect((await read<{ websites: { error: string | null }[] }>("admin", "/api/delivery-options")).websites[0]?.error).toBe(
      "provincial: an active option needs an area",
    );
    answer = { status: 200, json: { ok: true } };

    // The customer's choice comes with the order and shows on its case.
    await call("order.created", order("2MG-100555", { delivery: { option: "standard-delivery", optionName: "Standard delivery", area: "metro_manila" } }));
    const leadId = await caseOfRef("2MG-100555");
    const opened = await read<LeadCase>("jane", `/api/leads/${leadId}`);
    expect(opened.web?.delivery).toEqual({ option: "standard-delivery", name: "Standard delivery", area: "metro_manila" });
  });
});
