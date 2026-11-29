// The order page as it draws (Aryan, 29 Nov: "Timeline · Items · Payment · Dispatch · Documents
// repeat what is on the side: why repeat?"; "Customer & licence and Documents belong together"; "a
// customer doesn't have a licence"; "the timeline takes so much room: put it at the very bottom").
// Then: "this side is the same as the journey, so why repeat?". For every viewer: no tabs box; the
// journey is the one road and a desk's side keeps only its own checks; one timeline, closed, at the
// very bottom; the customer's history, the medicines, the hold's reason and who placed it said once;
// and "Customer & papers" says what is checked for who the customer is, never a licence for a patient.
import type { Me, OrderDetail } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ME } from "../auth";
import { Order } from "./order";
import { CHECKS, checkStates } from "./steps/management";

const person = (over: Partial<Me>): Me =>
  ({ id: 9, name: "Test Person", email: null, title: "", role: "medrep", roleLabel: "", channel: null, business: null, divisions: [], reportsTo: null, ...over }) as unknown as Me;

const NO = {
  approve: false, send_back: false, reject: false, hold: false, exception: false, resume: false, cancel: false,
  answer: false, withdraw: false, resubmit: false, take_back: false, restore: false, confirm_payment: false,
  make_invoice: false, pack: false, unpack: false, ship: false, deliver: false, failed: false, addPaper: false,
  addProof: false, addDr: false, recordPayment: false, waitStock: false, undoConfirm: false, glLetter: false,
};

type Over = {
  order?: Partial<OrderDetail["order"]>;
  can?: Partial<OrderDetail["can"]>;
} & Partial<Omit<OrderDetail, "order" | "can">>;

/** A patient's order waiting for Management, its prescription and ID on file, the patient new. */
function detail(over: Over = {}): OrderDetail {
  const { order, can, ...rest } = over;
  const base = {
    order: {
      id: 7001, code: "2MG-509001", customerId: 92001, customer: "Test Patient One", medrep: "Test Seller",
      status: "pending_approval", statusLabel: "Pending Management Approval", credit: false, total: 316890,
      deliveryFee: 0, pointsUsed: 0, createdAt: "2026-11-29T01:18:35Z", updatedAt: "2026-11-29T01:21:03Z",
      flagReason: null, patientOrder: false, patientName: null, note: null, orderType: "patient", division: "MD Telesales",
      changed: false, via: null, pap: null, leadId: null, customerKind: "patient", customerCode: "CUS-92001",
      customerCity: "Taguig", customerReview: "to_review", customerPhone: "0917 000 9001", customerAddedBy: "Test Seller",
      customerAddedOn: "2026-11-29", licenceNo: null, licenceExpires: null, tin: null, noProofReason: null, noProofNote: null,
      source: null, stockReason: null, approverName: null, holdProofs: [], raisedBy: "Test Seller", sellerRole: "medrep",
      soldAs: null, covered: false, channel: "MD Telesales", area: null, paymentTerms: "cod", paymentDays: null,
      deliveryAddress: "12 Test Street, Taguig", receiver: "Test Patient One", receiverPhone: "0917 000 9001",
      customerPo: null, invoiceFrom: "2mg", invoiceFromLabel: "2MG Inc.", doctorId: null, doctor: null, expectedOn: null,
      warehouseId: null, warehouse: null, heldFrom: null, heldRole: null, submittedAt: "2026-11-29T01:18:35Z",
      approvedAt: null, approvedBy: null, papersCheckedAt: null, papersCheckedBy: null, deliveryMethod: null, courier: null,
      tracking: null, trackingWait: null, rider: null, packedAt: null, packedBy: null, shippedAt: null, shippedBy: null,
      deliveredOn: null, deliveredBy: null, receivedBy: null, subDivision: null, paymentTerm: null, financeCheck: true,
      sentBackCount: 0, sentBackReason: null, sentBackBy: null, sentBackAt: null, reply: null, takeBackUntil: null,
      relief: null, type: "patient", headquarter: null, noRxReason: null, glClaim: null, glNumber: null, glAmount: null,
      glSetBy: null, hq: null, customerMissing: [],
      ...order,
    },
    items: [
      {
        id: 1, medicineId: 170, medicine: "Testmed 1mg", sku: "T-1", unit: "pcs", packSize: 1, qty: 30, priceKind: "patient",
        priceLabel: "Patient", listPrice: 10563, unitPrice: 10563, reason: null, amount: 316890, inStock: 900, lastPrice: null,
        free: false, relief: false, vat: "exempt", rx: true, offerId: null, cold: false, coldBox: false,
      },
    ],
    asks: [],
    askUp: null,
    versions: [],
    findings: [
      { kind: "customer", short: "Not checked yet", decide: "a new customer, details not checked yet", text: "New customer: Management hasn't checked its details yet" },
    ],
    stages: [
      { key: "created", label: "Created", at: "2026-11-29T01:18:35Z" },
      { key: "approved", label: "Management Approved", at: null },
      { key: "finance_verified", label: "Finance Verified", at: null },
      { key: "paid", label: "Paid", at: null },
    ],
    steps: [{ status: "pending_approval", label: "Pending Management Approval", enteredAt: "2026-11-29T01:18:35Z", leftAt: null, minutes: 187 }],
    events: [
      { id: 1, kind: "status", stage: "created", message: "Test Seller placed this order.", by: "Test Seller", byRole: "MedRep", at: "2026-11-29T01:18:35Z" },
      { id: 2, kind: "paper", stage: null, message: "Prescription attached (rx.webp).", by: "Test Seller", byRole: "MedRep", at: "2026-11-29T01:19:00Z" },
      { id: 3, kind: "paper", stage: null, message: "Patient's ID attached (id.webp).", by: "Test Seller", byRole: "MedRep", at: "2026-11-29T01:20:00Z" },
    ],
    warehouses: [],
    resumeTo: [],
    checksApproved: [],
    waitingStock: null,
    dues: { owed: 0, overdue: 0, days: 0, zoho: 0, creditLimit: null, credit: 0 },
    warehouseFill: null,
    papers: [
      { id: 501, kind: "prescription", name: "rx.webp", mime: "image/webp", size: 7602, by: "Test Seller", at: "2026-11-29T01:19:00Z", kindLabel: "Prescription" },
      { id: 502, kind: "valid_id", name: "id.webp", mime: "image/webp", size: 5166, by: "Test Seller", at: "2026-11-29T01:20:00Z", kindLabel: "Patient's ID" },
    ],
    paperList: [
      { kind: "prescription", label: "Prescription", needed: true, why: "The doctor's prescription for these medicines", onFile: true, onCustomer: false },
      { kind: "valid_id", label: "Patient's ID", needed: true, why: "The patient's valid ID", onFile: true, onCustomer: false },
      { kind: "senior_id", label: "Senior citizen / PWD ID", needed: false, why: null, onFile: false, onCustomer: false },
      { kind: "gl", label: "Guarantee letter", needed: false, why: null, onFile: false, onCustomer: false },
      { kind: "payment_proof", label: "Proof of payment", needed: false, why: "Not needed · pays on delivery", onFile: false, onCustomer: false },
      { kind: "dr", label: "Signed delivery receipt", needed: false, why: null, onFile: false, onCustomer: false },
    ],
    money: { invoice: null, payments: [], refunds: [] },
    picks: [],
    can: { ...NO, ...can },
    ...rest,
  };
  return base as unknown as OrderDetail;
}

/** A business's paper list: their three papers (the BIR 2303 on their file), no PO asked. */
const businessPapers = (bir: boolean): OrderDetail["paperList"] => [
  { kind: "bir_2303", label: "BIR 2303", needed: false, why: null, onFile: bir, onCustomer: bir },
  { kind: "lto_permit", label: "LTO permit", needed: false, why: null, onFile: false, onCustomer: false },
  { kind: "business_permit", label: "Business permit", needed: false, why: null, onFile: false, onCustomer: false },
  { kind: "payment_proof", label: "Proof of payment", needed: false, why: null, onFile: false, onCustomer: false },
  { kind: "prescription", label: "Prescription", needed: false, why: null, onFile: false, onCustomer: false },
  { kind: "dr", label: "Signed delivery receipt", needed: false, why: null, onFile: false, onCustomer: false },
];

const words = (html: string) =>
  html
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, "|")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .split("|")
    .map((one) => one.trim())
    .filter(Boolean)
    .join(" | ");

/** The customer's history as the bar and as their page tell it: 5 orders here, 1 in the old system. */
const HISTORY = {
  number: "9170009001",
  customerId: 92001,
  customer: "Test Patient One",
  code: "CUS-92001",
  orders: [
    { id: 7001, code: "2MG-509001", total: 316890, status: "pending_approval", statusLabel: "Pending Management Approval", at: "2026-11-29T01:18:35Z", leadId: null, medicines: "Testmed 1mg × 30", invoiceBalance: null },
  ],
  ordersTotal: 7,
  cancelledTotal: 2,
};
const CUSTOMER_PAGE = {
  customer: { id: 92001, kind: "patient", name: "Test Patient One" },
  totals: { orders: 5, bought: 1200000, owed: 0, overdue: 0, zohoOwed: 0, zohoOverdue: 0, zohoDays: 0, paid: 1200000, firstOrderAt: "2026-03-02T02:00:00Z", lastOrderAt: "2026-11-29T01:18:35Z" },
  orders: [
    { id: 7001, code: "2MG-509001", status: "pending_approval", statusLabel: "Pending Management Approval", total: 316890, at: "2026-11-29T01:18:35Z", medrep: "Test Seller", raisedBy: "Test Seller", medicines: "Testmed 1mg × 30", leadId: null, invoice: null },
    { id: 6990, code: "2MG-508990", status: "completed", statusLabel: "Delivered", total: 210000, at: "2026-10-02T01:00:00Z", medrep: "Test Seller", raisedBy: "Test Seller", medicines: "Testmed 1mg × 20", leadId: null, invoice: null },
  ],
};
const CUSTOMER_PRICES = { past: { orders: 1, bought: 50000, firstOn: "2025-12-01", lastOn: "2025-12-01" } };

const draw = (me: Me, data: OrderDetail, address = `/orders/${data.order.id}`) => {
  const queries = new QueryClient();
  queries.setQueryData(ME, me);
  queries.setQueryData(["orders", "one", data.order.id], data);
  // The customer's history, for the bar and for Management's Customer & papers.
  queries.setQueryData(["orders", "history", data.order.id], HISTORY);
  queries.setQueryData(["customers", "one", data.order.customerId, "page"], CUSTOMER_PAGE);
  queries.setQueryData(["customers", "prices", data.order.customerId], CUSTOMER_PRICES);
  return renderToString(
    <QueryClientProvider client={queries}>
      <MemoryRouter initialEntries={[address]}>
        <Routes>
          <Route path="/orders/:id" element={<Order />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};
/** The desk's side list's words, from its heading to its end (none: no side list). */
const side = (html: string) => {
  const at = html.indexOf('aria-label="Steps"');
  return at < 0 ? "" : words(html.slice(at, html.indexOf("</nav>", at)));
};
/** A section's own words, by its name. */
const section = (html: string, label: string) => {
  const at = html.indexOf(`aria-label="${label}"`);
  return at < 0 ? "" : words(html.slice(at, html.indexOf("</section>", at)));
};
/** The words in the order they come, each found after the one before. */
const inOrder = (text: string, list: string[]) => {
  let at = -1;
  for (const one of list) {
    const next = text.indexOf(one, at + 1);
    if (next < 0) return `missing or out of order: ${one}`;
    at = next;
  }
  return "in order";
};
const times = (text: string, part: string) => text.split(part).length - 1;

const management = person({ id: 619, name: "Test Manager", role: "management", roleLabel: "Management" });
const finance = person({ id: 654, role: "finance", roleLabel: "Finance" });
const dispatch = person({ id: 656, role: "dispatch", roleLabel: "Dispatch" });
const seller = person({ id: 603, role: "medrep", roleLabel: "MedRep" });
const ceo = person({ id: 1, role: "ceo", roleLabel: "CEO" });

/** Approved, then held by Finance for a paper (the copy's 2MG-500075, drawn small). */
const heldByFinance = (can: Partial<OrderDetail["can"]> = {}) =>
  detail({
    order: {
      status: "on_hold",
      statusLabel: "On Hold",
      heldRole: "finance",
      heldFrom: "finance_check",
      flagReason: "The licence copy to check (test)",
      approvedAt: "2026-11-29T01:59:00Z",
      approvedBy: "Test Manager",
      papersCheckedAt: "2026-11-29T01:59:00Z",
      customerReview: "ok",
    },
    findings: [],
    can,
    steps: [
      { status: "pending_approval", label: "Pending Management Approval", enteredAt: "2026-11-29T01:18:35Z", leftAt: "2026-11-29T01:59:00Z", minutes: 40 },
      { status: "finance_check", label: "With Finance", enteredAt: "2026-11-29T01:59:00Z", leftAt: "2026-11-29T02:03:00Z", minutes: 4 },
      { status: "on_hold", label: "On Hold", enteredAt: "2026-11-29T02:03:00Z", leftAt: null, minutes: 30 },
    ],
    stages: [
      { key: "created", label: "Created", at: "2026-11-29T01:18:35Z" },
      { key: "approved", label: "Management Approved", at: "2026-11-29T01:59:00Z" },
      { key: "finance_verified", label: "Finance Verified", at: null },
      { key: "paid", label: "Paid", at: null },
    ],
    events: [
      { id: 1, kind: "status", stage: "created", message: "Test Seller placed this order.", by: "Test Seller", byRole: "MedRep", at: "2026-11-29T01:18:35Z" },
      { id: 2, kind: "status", stage: "approved", message: "Approved. It goes to Finance to check the payment.", by: "Test Manager", byRole: "Management", at: "2026-11-29T01:59:00Z" },
      { id: 3, kind: "status", stage: null, message: "Put on hold by Finance. Reason: The licence copy to check (test)", by: "Test Finance", byRole: "Finance", at: "2026-11-29T02:03:00Z" },
      { id: 4, kind: "paper", stage: null, message: "Proof of payment attached (slip.webp).", by: "Test Seller", byRole: "MedRep", at: "2026-11-29T02:10:00Z" },
    ],
  });

describe("the order page, one place for each thing (29 Nov)", () => {
  it("has no tabs box for any viewer; the timeline is one bar, closed, at the very bottom", () => {
    for (const me of [management, finance, dispatch, seller, ceo]) {
      const html = draw(me, detail({ can: { approve: me.role === "management", send_back: me.role === "management" } }));
      const text = words(html);
      expect(html, me.role).not.toContain('role="tablist"');
      expect(html, me.role).not.toContain('role="tab"');
      // One timeline: its bar, closed (no entries drawn), the page's last part.
      expect(html.match(/aria-controls="order-timeline"/g), me.role).toHaveLength(1);
      expect(html, me.role).toContain('aria-expanded="false" aria-controls="order-timeline"');
      expect(html, me.role).not.toContain('id="order-timeline"');
      expect(text, me.role).toContain("Timeline | · 3 entries | · | last: Patient's ID attached (id.webp).");
      expect(html.lastIndexOf('aria-label="Timeline"'), me.role).toBeGreaterThan(html.lastIndexOf("Order total"));
      // The money once.
      expect(text.match(/Order total/g), me.role).toHaveLength(1);
    }
  });

  it("says the road once, as the journey: no road at the side for any viewer, a desk keeps its own checks", () => {
    // Every viewer reads the journey, a stop for each step, on a computer and on a phone.
    for (const me of [management, finance, dispatch, seller, ceo]) {
      const html = draw(me, detail({ can: { approve: me.role === "management" } }));
      expect(html, me.role).toContain('aria-label="Order journey steps"');
      expect(inOrder(words(html), ["Order journey", "Placed", "Management check", "Finance check", "Pack & ship", "Delivered", "Paid"]), me.role).toBe("in order");
    }
    // Management: its three checks, nothing of the road.
    const mine = side(draw(management, detail({ can: { approve: true, send_back: true } })));
    expect(inOrder(mine, ["Management checks", "Customer & papers", "Medicines & price", "Stock & warehouse"])).toBe("in order");
    for (const stop of ["Placed", "Finance check", "Pack & ship", "Delivered", "Paid", "After", "Where the order is"]) expect(mine, stop).not.toContain(stop);
    // Finance: its four checks and its Paid (the money in, its own work).
    const atFinance = detail({
      order: { status: "finance_check", statusLabel: "With Finance", approvedAt: "2026-11-29T02:00:00Z", approvedBy: "Test Manager", paymentTerms: "advance" },
      can: { confirm_payment: true, hold: true },
      findings: [],
    });
    const money = side(draw(finance, atFinance));
    expect(inOrder(money, ["Finance checks", "Payment", "Papers", "Owed before", "Credit limit", "Paid", "After delivery"])).toBe("in order");
    for (const stop of [/\| Finance check \|/, /Pack & ship/, /Delivered/, /After Finance/]) expect(money).not.toMatch(stop);
    // Dispatch: its two steps.
    const packing = side(draw(dispatch, detail({ order: { status: "ready_for_dispatch", statusLabel: "To pack" }, can: { pack: true } })));
    expect(inOrder(packing, ["Dispatch steps", "Pack & ship", "Your step", "Delivered"])).toBe("in order");
    for (const stop of ["Paid", "Finance check", "Placed", "After"]) expect(packing, stop).not.toContain(stop);
    // Whoever only follows the order: no list at the side at all; the journey is the road.
    for (const me of [seller, ceo]) expect(side(draw(me, detail())), me.role).toBe("");
  });

  it("opens the part of the stop where the order stands, for whoever follows it and for a desk with nothing to do", () => {
    // A seller on an order waiting for Management: Management's check, each check said for him.
    const waiting = words(draw(seller, detail()));
    expect(waiting).toContain("2 | Management check | Customer & papers | On file: Management reads them · Not checked yet");
    expect(waiting).toContain("Management looks at | the papers · not checked yet | , then approves.");
    // Management on an order Finance holds: Finance's check, where it stands.
    expect(words(draw(management, heldByFinance()))).toContain("3 | Finance check | Held by Test Finance");
  });

  it("says the hold's reason once, in the band at the top; Finance's check says who held it and what to do", () => {
    for (const [me, can] of [[seller, { answer: true }], [management, {}], [ceo, {}]] as const) {
      const html = draw(me, heldByFinance(can));
      const page = words(html.slice(0, html.indexOf('aria-label="Timeline"')));
      expect(times(page, "The licence copy to check (test)"), me.role).toBe(1);
      expect(page, me.role).toContain("On Hold: | The licence copy to check (test)");
      expect(page, me.role).toMatch(/Held by Test Finance, Nov 29, 10:03 AM\. (Answer it at the top \(Answer the hold\); it|It) goes on once Finance takes it off hold\./);
    }
  });

  it("says the customer's history once: Management in Customer & papers, as their page counts it; everyone else on the bar", () => {
    const desk = draw(management, detail({ can: { approve: true, send_back: true } }));
    // No bar for Management; the summary in Customer & papers, the customer's page's own figures:
    // 5 orders here and 1 in the old system, recent orders a press away.
    expect(desk).not.toContain("Orders on 0917 000 9001");
    const summary = section(desk, "The customer");
    expect(summary).toContain("Orders | 6 | · 1 in the old system");
    expect(summary).toContain("Bought | ₱12,500");
    expect(summary).toContain("Buying since | 1 Dec 2025");
    expect(summary).toContain("Recent orders (2)");
    expect(summary).toContain("Whole history →");
    // Everyone else: the bar alone (its count as the customer's page counts: 5 orders, 2 cancelled).
    for (const me of [finance, dispatch, seller, ceo]) {
      const html = draw(me, detail());
      expect(words(html), me.role).toContain("Orders on 0917 000 9001");
      expect(words(html), me.role).toContain("5 orders · 2 cancelled");
      expect(section(html, "The customer"), me.role).toBe("");
    }
  });

  it("gives Management's Money card the money only: its medicines are on Medicines & price", () => {
    const desk = section(draw(management, detail({ can: { approve: true } })), "Money");
    expect(desk).not.toContain("Testmed 1mg");
    expect(desk).toContain("Order total");
    for (const me of [finance, dispatch, seller, ceo]) {
      const money = section(draw(me, detail()), "Money");
      expect(money, me.role).toContain("Testmed 1mg");
      expect(money, me.role).toContain("30 × ₱105.63");
    }
    // Medicines & price shows them, with the list price beside the price given.
    expect(words(draw(management, detail({ can: { approve: true } }), "/orders/7001?step=management&check=price"))).toContain("Testmed 1mg");
  });

  it("says who placed it and when once: on the journey's first stop, not in the top details", () => {
    const html = draw(seller, detail());
    const text = words(html);
    expect(html).not.toMatch(/<dt[^>]*>Placed<\/dt>/);
    expect(html).not.toMatch(/<dt[^>]*>MedRep<\/dt>/);
    expect(text).toContain("Placed | Test Seller | Nov 29, 9:18 AM");
    // A cancelled order draws no stops: its top says them.
    const cancelled = draw(seller, detail({ order: { status: "cancelled", statusLabel: "Cancelled" } }));
    expect(cancelled).toMatch(/<dt[^>]*>Placed<\/dt>/);
    expect(cancelled).toMatch(/<dt[^>]*>MedRep<\/dt>/);
  });

  it("lists Management's three checks, Customer & papers first, its part the customer then the papers", () => {
    const html = draw(management, detail({ can: { approve: true, send_back: true } }));
    const list = side(html);
    expect(list).not.toContain("Documents");
    expect(list).not.toContain("Customer & licence");
    // A new patient whose papers are on file, not read yet: both halves to look at, no licence.
    expect(list).toContain("Customer & papers | Papers to check · Not checked yet");
    expect(list).not.toMatch(/licence/i);
    // Its part (an old link's "customer" opens it): the customer, then the papers.
    const part = words(draw(management, detail({ can: { approve: true, send_back: true } }), "/orders/7001?step=management&check=customer"));
    expect(inOrder(part, ["Customer & papers", "Open the customer", "Orders", "Prescription", "Patient's ID", "2 papers on file, not checked yet"])).toBe("in order");
  });
});

describe("Customer & papers says what is checked for who the customer is (29 Nov)", () => {
  const note = (data: OrderDetail) => checkStates(data).papers.note;
  it("is three checks, Customer & papers first", () => {
    expect(CHECKS.map((item) => item.label)).toEqual(["Customer & papers", "Medicines & price", "Stock & warehouse"]);
  });

  it("a patient: the prescription and the ID, never a licence", () => {
    const read = detail({ findings: [], order: { customerReview: "ok", papersCheckedAt: "2026-11-29T02:00:00Z", papersCheckedBy: "Test Manager" } });
    expect(checkStates(read).papers).toEqual({ ok: true, note: "Prescription · ID · owes nothing" });
    // Waiting: what needs a look takes its half's place.
    expect(note(detail())).toBe("Papers to check · Not checked yet");
    const noRx = detail({
      papers: [],
      paperList: detail().paperList.map((row) => (row.kind === "prescription" ? { ...row, onFile: false } : row)),
    });
    expect(note(noRx)).toBe("No Prescription · Not checked yet");
    for (const one of [read, detail(), noRx]) expect(note(one)).not.toMatch(/licence/i);
    // Owing, nothing late: said with the papers.
    expect(note(detail({ findings: [], dues: { owed: 150000, overdue: 0, days: 0, zoho: 0, creditLimit: null, credit: 0 }, order: { customerReview: "ok", papersCheckedAt: "2026-11-29T02:00:00Z" } }))).toBe(
      "Prescription · ID · owes ₱1,500, nothing overdue",
    );
  });

  it("an order for one patient through a hospital is checked as the patient's: no licence", () => {
    const forPatient = detail({ findings: [], order: { customerKind: "hospital", patientOrder: true, customerReview: "ok", licenceNo: "LTO-1", papersCheckedAt: "2026-11-29T02:00:00Z" } });
    expect(note(forPatient)).toBe("Prescription · ID · owes nothing");
  });

  it("a doctor: the PRC licence", () => {
    const doctor = detail({
      findings: [],
      papers: [],
      paperList: businessPapers(false),
      order: { customerKind: "doctor", type: "no_po", customerReview: "ok", licenceNo: "0123456" },
    });
    expect(checkStates(doctor).papers).toEqual({ ok: true, note: "PRC licence · owes nothing" });
    expect(note(detail({ findings: [], papers: [], paperList: businessPapers(false), order: { customerKind: "doctor", type: "no_po", customerReview: "ok" } }))).toBe(
      "No PRC licence on file · owes nothing",
    );
  });

  it("a hospital, drugstore or business: the licence and the BIR papers", () => {
    const hospital = detail({
      findings: [],
      papers: [],
      paperList: businessPapers(true),
      order: { customerKind: "hospital", type: "no_po", customerReview: "ok", licenceNo: "LTO-1", licenceExpires: "2027-03-03" },
    });
    expect(checkStates(hospital).papers).toEqual({ ok: true, note: "Licence till 3 Mar 2027 · BIR papers · owes nothing" });
    const drugstore = detail({ findings: [], papers: [], paperList: businessPapers(false), order: { customerKind: "drugstore", type: "no_po", customerReview: "ok" } });
    expect(note(drugstore)).toBe("No licence on file · No BIR papers · owes nothing");
  });
});
