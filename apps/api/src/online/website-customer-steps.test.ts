// What a website's customer sees on their order page, step by step (Aryan, 19 Dec 2026: "check from
// the front end side that the consumer's My orders works: order received, confirmed, delivered,
// paid"). The website draws the customer's steps from two things the CRM gives it: the status it
// sends (confirmed, shipped, delivered, cancelled) and its answer to "where does this order stand"
// (the journey's stops). One cash-on-delivery website order is walked through every desk with the
// same actions their buttons send, and at each step both are read. With WEB_STEPS_OUT set, every
// step is written to that file, for the website's own code to draw (2MG lib/order-journey.ts).

import { createHmac } from "node:crypto";
import { writeFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase, rows } from "../db/index";
import { migrate } from "../db/migrate";
import { seedFixture } from "../inventory/fixture";
import { todayManila } from "../inventory/rules";
import { seedDemo } from "../seed";
import { ticked } from "../testing/approve";
import { attachReceipt } from "../testing/receipt";
import type { OrderDetail } from "../types";
import { pushWebsites, useWebHttp } from "./websites";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
let secret = "";
const posted: { url: string; body: string }[] = [];
useWebHttp({
  async file() {
    return { bytes: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2]), mime: "image/png" };
  },
  async post(url, body) {
    posted.push({ url, body });
    return { status: 200, json: { ok: true } };
  },
});

const send = (who: string, path: string, body: unknown = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: JSON.stringify(body),
  });
const ok = async (who: string, path: string, body: unknown = {}) => {
  const response = await send(who, path, body);
  expect(response.status, `${who} POST ${path}: ${await response.clone().text()}`).toBe(200);
  return response;
};
const sign = (body: string) => `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;

type Progress = { road: string; step: { key: string }; closed: boolean; stops: { key: string; label: string; state: string }[]; payment: { balance: number } | null; letter: null };
type Seen = { step: string; websiteStatus: string | null; progress: Progress };
const seen: Seen[] = [];
let websiteStatus: string | null = null;

/** After a desk's step: what the CRM told the website, and what it answers about the order. */
async function look(step: string): Promise<Seen> {
  const before = posted.length;
  await pushWebsites(db);
  for (const one of posted.slice(before)) {
    const said = JSON.parse(one.body) as { data?: { status?: string } };
    if (said.data?.status) websiteStatus = said.data.status;
  }
  const body = JSON.stringify({ site: "https://www.2mginc.com", ref: "2MG-200001", sentAt: new Date().toISOString() });
  const response = await app.request("/webhooks/store/2mg/order-progress", {
    method: "POST",
    headers: { "content-type": "application/json", "x-crm-signature": sign(body) },
    body,
  });
  expect(response.status).toBe(200);
  const { progress } = (await response.json()) as { progress: Progress };
  const one = { step, websiteStatus, progress };
  seen.push(one);
  return one;
}
const current = (one: Seen) => one.progress.stops.find((stop) => stop.state === "current")?.key ?? null;
const done = (one: Seen) => one.progress.stops.filter((stop) => stop.state === "done").map((stop) => stop.key);

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  await seedFixture(db);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["admin", "jane", "sarla", "fiona", "marco"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
  const made = await send("admin", "/api/channels/website", { name: "2MG website", site: "https://www.2mginc.com" });
  secret = ((await made.json()) as { secret: string }).secret;
});

describe("a website customer's order page, step by step", () => {
  it("moves from Order received to Paid as the desks work the order", async () => {
    const body = JSON.stringify({
      event: "order.created",
      deliveryId: crypto.randomUUID(),
      sentAt: new Date().toISOString(),
      site: "https://www.2mginc.com",
      statusUrl: "https://www.2mginc.com/api/crm/order-status",
      data: {
        orderNumber: "2MG-200001",
        createdAt: new Date().toISOString(),
        status: "pending",
        customer: { name: "Mila Santos", phone: "0917 555 2001", email: "mila@mail.test", address: "5 Ayala Ave, Makati" },
        paymentMethod: "cod",
        items: [{ name: "Letrozole 2.5 mg", quantity: 2, unitPrice: 1400, lineTotal: 2800 }],
        currency: "PHP",
        subtotal: 2800,
        vatExempted: 0,
        discount: 0,
        deliveryFee: 150,
        total: 2950,
        documents: [{ id: "r1", kind: "prescription", url: "https://files.test/rx.png" }],
      },
    });
    const taken = await app.request("/webhooks/store/2mg", {
      method: "POST",
      headers: { "content-type": "application/json", "x-crm-signature": sign(body) },
      body,
    });
    expect(taken.status).toBe(200);
    const [found] = await rows<{ leadId: number }>(db, sql`select lead_id::int as "leadId" from web_order where ref = '2MG-200001'`);
    const leadId = found?.leadId as number;

    // 1. Just placed: the order is received; nothing confirmed yet.
    const placed = await look("placed on the website");
    expect(placed.websiteStatus).toBeNull();
    expect(done(placed)).toContain("enquiry");
    expect(done(placed)).not.toContain("order");

    // 2. The Online desk places the order; Management approves: the website hears "confirmed".
    const made = await ok("jane", `/api/leads/${leadId}/order`);
    const orderId = ((await made.json()) as { id: number }).id;
    const desk = await look("order placed by the Online desk");
    expect(desk.websiteStatus).toBeNull();
    await ok("sarla", await ticked(db, `/api/orders/${orderId}/approve`));
    const approved = await look("approved by Management");
    expect(approved.websiteStatus).toBe("confirmed");

    // 3. Finance invoices it (cash on delivery): ready for Dispatch.
    await ok("fiona", `/api/finance/orders/${orderId}/invoice`);
    const invoiced = await look("invoiced by Finance");
    expect(done(invoiced)).toContain("order");

    // 4. Dispatch packs, ships, delivers.
    await ok("marco", `/api/dispatch/orders/${orderId}/pack`);
    const packed = await look("packed by Dispatch");
    expect(done(packed)).toContain("packed");
    await ok("marco", `/api/dispatch/orders/${orderId}/ship`, { method: "rider", rider: "Jun", addressChecked: true });
    const shipped = await look("shipped");
    expect(shipped.websiteStatus).toBe("shipped");
    expect(await attachReceipt(app, cookies.marco as string, orderId)).toBe(200);
    await ok("marco", `/api/dispatch/orders/${orderId}/deliver`, { receivedBy: "Mila Santos", deliveredOn: todayManila() });
    const delivered = await look("delivered");
    expect(delivered.websiteStatus).toBe("delivered");
    expect(done(delivered)).toContain("pickup");
    expect(current(delivered)).toBe("paid");

    // 5. The cash is in: Finance records it, and the customer's last step is done.
    const detail = (await (await app.request(`/api/orders/${orderId}`, { headers: { cookie: cookies.fiona as string } })).json()) as OrderDetail;
    const invoice = detail.money.invoice;
    if (!invoice) throw new Error("no invoice");
    await ok("fiona", `/api/invoices/${invoice.id}/payments`, { amount: invoice.total, method: "cash", reference: "COD-200001", paidOn: todayManila() });
    const paid = await look("paid");
    expect(paid.progress.payment?.balance).toBe(0);
    expect(done(paid)).toContain("paid");

    if (process.env.WEB_STEPS_OUT) writeFileSync(process.env.WEB_STEPS_OUT, JSON.stringify(seen, null, 1));
  });
});
