// Finance rebuilt (29 Nov, Aryan: "Yes, build it"), FB's part as it draws: the menu in the agreed
// shape (Finance's own, the CEO's and the Admin's Finance app), every old address on to its new
// place with its filter, Orders to check with its "Paid in advance" chip and one summary line (no
// box above the cards), Refunds & returns as one page (the road's tabs, opening on the work), the
// Guarantee letters' own work (a claim marked sent from its row, a column only where it says
// something), Bills to pay and Confirmations by this login named as the menu names them.
import type { FinanceBoard, GlMoneyList, GlMoneyRow, Me, OrderBoard, OrderCard, RefundList, RefundOwed, ReturnList, ReturnRow } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { useLeavesTo } from "../app-switch";
import { ME } from "../auth";
import { DocListPage } from "../buying/docs";
import { allItems, appsFor, type MenuItem, spaceFor } from "../menus";
import { OrdersToCheck } from "../orders/board";
import { GlMoneyPage } from "./gl";
import { cleanPicks, DEFAULT_PICKS, FinanceHome, MAX_WIDGETS, placeWidgets } from "./home";
import { FinanceLanes } from "./lanes";
import { MyConfirmations } from "./my-confirmations";
import { ByCustomer, movedTo, OLD_FINANCE_ADDRESSES, oldFinanceRoutes } from "./old-addresses";
import { RefundsAndReturns } from "./refunds";

// A static render runs no effects, so a redirect is drawn as where it goes.
vi.mock("react-router-dom", async (real) => ({
  ...(await real<typeof import("react-router-dom")>()),
  Navigate: ({ to }: { to: string }) => `→ ${to}`,
}));

const person = (over: Partial<Me>): Me =>
  ({ id: 9, name: "Test Person", email: null, title: "", role: "medrep", roleLabel: "", channel: null, business: null, divisions: [], reportsTo: null, ...over }) as unknown as Me;
const finance = person({ id: 654, name: "Test Finance", role: "finance", roleLabel: "Finance" });
const ceo = person({ id: 1, name: "Test CEO", role: "ceo", roleLabel: "CEO" });
const admin = person({ id: 2, name: "Test Admin", role: "admin", roleLabel: "Admin" });
const management = person({ id: 619, name: "Test Manager", role: "management", roleLabel: "Management" });
const dispatch = person({ id: 656, name: "Test Dispatch", role: "dispatch", roleLabel: "Dispatch" });

/** The page's words in order, each piece of text apart: "2MG-500075 | Dr. Walk Test | ₱105.63". */
const words = (html: string) =>
  html
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, "|")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .split("|")
    .map((one) => one.trim())
    .filter(Boolean)
    .join(" | ");

const draw = (at: string, me: Me, data: [readonly unknown[], unknown][], page: ReactNode) => {
  const queries = new QueryClient();
  queries.setQueryData(ME, me);
  for (const [key, value] of data) queries.setQueryData(key, value);
  return renderToString(
    <QueryClientProvider client={queries}>
      <MemoryRouter initialEntries={[at]}>{page}</MemoryRouter>
    </QueryClientProvider>,
  );
};

const OLD = ["/collect", "/owed", "/payments", "/finance/prepaid", "/refunds"];
const line = (items: MenuItem[]) => items.map((one) => [one.label, one.to, one.badge ?? null]);

describe("Finance's menu, domain-clustered workflow dropdowns (1 Dec)", () => {
  it("starts on Dashboard and clusters Finance + Books + BIR into 5 workflow dropdowns", () => {
    const space = spaceFor(finance, "/");
    expect(space.groups[0]?.items.map((one) => one.label)).toEqual([
      "Dashboard",
      "Sales & Collections",
      "Purchases & Suppliers",
      "Expenses & Payroll",
      "Banking & Cash",
      "Accounting & BIR",
      "Team figures",
    ]);
    expect(space.groups[0]?.items[0]?.to).toBe("/home");
    expect(line(space.groups[0]?.items[1]?.children ?? [])).toEqual([
      ["Orders to check", "/finance", "finance"],
      ["Money to collect", "/finance/collect", "latePayments"],
      ["Money received", "/finance/received", null],
      ["Invoices", "/invoices", null],
      ["Credit notes", "/books/creditnotes", null],
      ["Guarantee letters", "/finance/gl", null],
      ["Promos & bundles", "/finance/promos", null],
      ["Refunds & returns", "/returns", "refunds"],
      ["Customers", "/customers", null],
    ]);
    expect(space.groups[0]?.items[2]?.children?.map((one) => one.label)).toEqual([
      "Purchase orders",
      "Bills & EWT",
      "Payments made",
      "Vendor credits",
      "Vendors",
      "Items",
    ]);
    expect(space.groups[0]?.items[3]?.children?.map((one) => one.label)).toEqual([
      "Operating expenses",
      "MedRep reimbursements",
      "Marketing activities",
      "Payroll to Books",
    ]);
    expect(space.groups[0]?.items[4]?.children?.map((one) => one.label)).toEqual([
      "Banking overview",
      "Bank statements & rules",
      "Reconcile",
      "Transfers",
      "Deposits",
    ]);
    expect(space.groups[0]?.items[5]?.children?.map((one) => one.label)).toEqual([
      "BIR readiness & TAMP",
      "BIR returns & DAT",
      "Form 2307 & SAWT",
      "BIR tax settings",
      "Chart of accounts",
      "Manual journals",
      "Financial reports",
      // Every report in one list, the kept ones and the report maker (PLAN 39, 7 Dec).
      "All reports",
      // Type a medicine, a person, a customer (PLAN 46, 9 Dec).
      "Look it up",
      "Transaction locking",
    ]);
    expect(space.groups.find((group) => group.title === "Look up")?.items.map((one) => one.label)).toEqual(
      expect.arrayContaining(["All orders", "Confirmations by this login", "Inventory"]),
    );
    const every = allItems(space.groups.flatMap((group) => group.items));
    for (const old of OLD) expect(every.some((one) => one.to.split("?")[0] === old), old).toBe(false);
    expect(every.some((one) => /Prepaid|Due payments|Customers owe|Payments received|Refunds owed/.test(one.label))).toBe(false);
    // The phone's bar: five core shortcuts.
    expect((space.tabs ?? []).slice(0, 5).map((one) => one.short ?? one.label)).toEqual([
      "Home",
      "To check",
      "To collect",
      "Bills",
      "BIR",
    ]);
  });

  it("shares the same domain-clustered folders in the CEO's and Admin's Finance app", () => {
    for (const me of [ceo, admin]) {
      const app = appsFor(me).find((one) => one.key === "finance");
      expect(app?.groups[0]?.items.map((one) => one.label), me.role).toEqual([
        "Dashboard",
        "Sales & Collections",
        "Purchases & Suppliers",
        "Expenses & Payroll",
        "Banking & Cash",
        "Accounting & BIR",
        "Finance team figures",
        // The app's own reports (PLAN 46, 9 Dec).
        "Finance reports",
      ]);
      expect(app?.groups[0]?.items[0]?.to).toBe("/finance/overview");
      const every = allItems(spaceFor(me, "/").groups.flatMap((group) => group.items));
      for (const old of OLD) expect(every.some((one) => one.to.split("?")[0] === old), `${me.role} ${old}`).toBe(false);
    }
  });
});

describe("Finance Living Overview dashboard (NABHI_FINANCE pattern, max 5 widgets)", () => {
  it("caps customizable widgets to 5 and keeps a zero-gap 4-column Bento grid for every count 0..5", () => {
    expect(MAX_WIDGETS).toBe(5);
    expect(DEFAULT_PICKS).toHaveLength(5);
    expect(cleanPicks(["ar", "ap", "cash", "banks", "bir_ready", "bir_dl", "bogus"])).toEqual([
      "ar",
      "ap",
      "cash",
      "banks",
      "bir_ready",
    ]);
    const cols = { c1: 1, c2: 2, c4: 4 } as const;
    for (let n = 0; n <= MAX_WIDGETS; n++) {
      const placed = placeWidgets(DEFAULT_PICKS.slice(0, n));
      const totalCols = cols[placed.lead] + placed.items.reduce((s, it) => s + cols[it.span], 0);
      expect(totalCols % 4, `count=${n}`).toBe(0);
    }
  });

  it("renders the Finance Living Overview with Edit my overview button, area tabs, and 5 default widgets", () => {
    const html = draw("/", finance, [], <FinanceHome />);
    const text = words(html);
    expect(text).toContain("Edit my overview");
    expect(text).toContain("Needs attention today");
    expect(text).toContain("5/5 widgets");
    expect(text).toContain("Owed by customers (AR)");
    expect(text).toContain("Owed to suppliers (AP)");
    expect(text).toContain("Bank & cash balances");
    expect(text).toContain("BIR readiness & TAMP");
  });
});

describe("Finance's old addresses land on the right list, the filter kept", () => {
  it("knows where each one is now", () => {
    const at = (path: string, home: "/home" | "/finance" = "/home") => {
      const [pathname = "", search = ""] = path.split("?");
      return movedTo(pathname, search ? `?${search}` : "", home);
    };
    expect(at("/collect")).toBe("/finance/collect");
    expect(at("/collect?way=gl&agency=pcso")).toBe("/finance/collect?way=gl&agency=pcso");
    expect(at("/collect?stand=late")).toBe("/finance/collect?stand=late");
    expect(at("/collect?tab=due&way=cod")).toBe("/finance/collect?way=cod");
    // Due payments' Collected tab is Money received, on the same month.
    expect(at("/collect?tab=collected&month=2026-10")).toBe("/finance/received?month=2026-10");
    // Customers owe was the list by customer.
    // Customers owe: Money to collect by customer, its own `by` and `only` read as they are.
    expect(at("/owed")).toBe("/finance/collect?view=customer");
    expect(at("/owed?only=late")).toBe("/finance/collect?only=late&view=customer");
    expect(at("/owed?by=medrep&only=late")).toBe("/finance/collect?by=medrep&only=late");
    expect(at("/owed?by=team")).toBe("/finance/collect?by=team");
    expect(at("/payments?month=2026-11&method=cash")).toBe("/finance/received?month=2026-11&method=cash");
    // Prepaid orders: the person's own Orders to check with the chip on.
    expect(at("/finance/prepaid")).toBe("/home?terms=advance");
    expect(at("/finance/prepaid?tab=hold", "/finance")).toBe("/finance?tab=hold&terms=advance");
    expect(at("/refunds")).toBe("/returns?status=refunds");
    // Not moved: the pages that stay.
    for (const kept of ["/returns", "/invoices", "/finance/gl", "/finance", "/"]) expect(at(kept), kept).toBeNull();
  });

  it("sends each from the router's own routes, Finance to its Home, the CEO to /finance", () => {
    const land = (at: string, me: Me) =>
      words(
        draw(
          at,
          me,
          [],
          <Routes>
            {oldFinanceRoutes()}
            <Route path="*" element={<p>not moved</p>} />
          </Routes>,
        ),
      );
    expect(OLD_FINANCE_ADDRESSES.map((path) => `/${path}`)).toEqual(OLD);
    expect(land("/collect?way=gl", finance)).toBe("→ /finance/collect?way=gl");
    expect(land("/owed", ceo)).toBe("→ /finance/collect?view=customer");
    expect(land("/payments?month=2026-11", finance)).toBe("→ /finance/received?month=2026-11");
    expect(land("/finance/prepaid", finance)).toBe("→ /home?terms=advance");
    expect(land("/finance/prepaid", ceo)).toBe("→ /finance?terms=advance");
    expect(land("/refunds", management)).toBe("→ /returns?status=refunds");
    expect(land("/returns", finance)).toBe("not moved");
  });

  it("opens Books' Customers Owe on Money to collect by customer, unless its address asks another way", () => {
    const books = (at: string) => words(draw(at, finance, [], <ByCustomer><p>the page</p></ByCustomer>));
    expect(books("/books/finance/owed")).toBe("→ ?view=customer");
    expect(books("/books/finance/owed?view=seller")).toBe("the page");
    expect(books("/books/finance/owed?by=team")).toBe("the page");
  });
});

describe("Orders to check's Board look (29 Nov)", () => {
  const lanes: FinanceBoard = {
    today: "2026-11-29",
    check: [],
    invoice: [],
    collect: [
      {
        invoiceId: 61,
        code: "2MG-SI-000061",
        orderId: 761,
        orderCode: "2MG-500761",
        customerId: 7,
        customer: "Test Part Paid Hospital",
        medrep: "Test Seller",
        terms: "days",
        total: 500000,
        balance: 200000,
        dueOn: "2026-12-29",
        daysLate: -30,
        delivered: true,
        deliveryMethod: null,
        courier: null,
        rider: null,
        lastPaidOn: "2026-11-29",
        letter: null,
        riderCash: 0,
      },
    ],
    money: { inToday: 300000, inMonth: 900000, invoicedMonth: 1500000, owed: 200000, overdue: 0, onDelivery: 0, refunds: 1, held: 0, coming: 0, toCollect: 1 },
    can: { work: true },
  };
  const text = words(draw("/?view=board", finance, [[["finance", "board"], lanes]], <FinanceLanes />));

  it("says the money in one line, each figure opening its list, and a part payment as one", () => {
    expect(text).toContain("₱3,000 | in today | · | ₱9,000 | in this month | (₱15,000 invoiced) · | ₱2,000 | to collect | · | ₱0 | late");
    // A card says its order's one number; the invoice's is the invoice's own.
    expect(text).toContain("Test Part Paid Hospital | 2MG-500761 | · Test Seller");
    expect(text).not.toContain("2MG-SI-000061");
    // A part payment named the one way every screen names it, with what is left (29 Nov, R5).
    expect(text).toMatch(/Part paid · ₱2,000 left · last payment 29 Nov/);
    expect(text).not.toContain("Last paid");
    expect(text).toContain("1 refund to give back");
    expect(text).not.toMatch(/Money in today|Customers owe/);
  });
});

/** A doctor's advance order at Finance's payment check. */
function card(over: Partial<OrderCard> = {}): OrderCard {
  return {
    id: 7101,
    code: "2MG-509101",
    orderType: "doctor",
    division: "RX Business",
    customerId: 92101,
    customer: "Dr. Test Advance",
    medrep: "Test Seller",
    status: "finance_check",
    deliveryFee: 0,
    pointsUsed: 0,
    statusLabel: "With Finance",
    credit: false,
    total: 10563,
    createdAt: "2026-11-29T01:18:35Z",
    updatedAt: "2026-11-29T01:18:35Z",
    flagReason: null,
    patientOrder: false,
    patientName: null,
    note: null,
    changed: false,
    via: null,
    pap: null,
    medrepId: 603,
    hq: "TAFT",
    approverId: null,
    approverName: null,
    customerKind: "doctor",
    customerCity: "Manila",
    channel: "RX Business",
    area: null,
    paymentTerms: "advance",
    paymentDays: null,
    payBy: null,
    submittedAt: "2026-11-29T01:18:35Z",
    stepSince: "2026-11-29T02:00:00Z",
    deliveryAddress: "12 Test Street, Manila",
    receiver: "Dr. Test Advance",
    receiverPhone: null,
    expectedOn: null,
    pieces: 1,
    dispatchBy: null,
    dispatchById: null,
    handledBy: null,
    handledById: null,
    cameBackCount: 0,
    cameBackReason: null,
    lines: "Testmed 1mg × 1",
    items: [{ medicineId: 170, name: "Testmed 1mg", qty: 1, priceLabel: "Doctor", listPrice: 10563, unitPrice: 10563, free: false, reason: null, cold: false }],
    papersCheckedAt: "2026-11-29T02:00:00Z",
    papersCheckedBy: null,
    findings: [],
    sentBackCount: 0,
    sentBackReason: null,
    sentBackBy: null,
    reply: null,
    approvedAt: "2026-11-29T02:00:00Z",
    takeBack: false,
    step: 2,
    next: "Check the payment and confirm it",
    placedOn: "2026-11-29",
    customerPhone: null,
    warehouse: null,
    creditLimit: null,
    papers: ["payment_proof"],
    missingPapers: [],
    neededPapers: [],
    birOnFile: false,
    owedBefore: 0,
    licenceNo: "0123456",
    licenceExpires: null,
    paid: false,
    heldFrom: null,
    heldRole: null,
    deliveryMethod: null,
    courier: null,
    tracking: null,
    rider: null,
    ...over,
  } as OrderCard;
}
const cod = card({ id: 7102, code: "2MG-509102", customer: "Test Credit Hospital", customerKind: "hospital", paymentTerms: "cod", status: "ready_for_invoice", total: 316890 });

const queue = (me: Me, data: OrderBoard, at = "/", terms = "") => {
  const search = new URLSearchParams({ desk: data.desk, ...(terms ? { terms } : {}), tab: "needs", status: "", channel: "", medrep: "", q: "", shown: "0" }).toString();
  return draw(at, me, [[["orders", "board", search], data]], <OrdersToCheck desk={data.desk} />);
};
const financeBoard = (cards: OrderCard[], over: Partial<OrderBoard> = {}): OrderBoard =>
  ({
    desk: "finance",
    tab: "needs",
    status: null,
    counts: { needs: cards.length, hold: 1, passed: 3 },
    byStatus: {},
    cards,
    channels: [],
    medreps: [],
    byRep: [],
    can: { place: false, manage: false, finance: true, dispatch: false },
    // The reminder's list is still read (the morning message), but not drawn as a box.
    advance: { count: 1, amount: 10563, oldestMinutes: 5, held: 1, orders: [{ id: 7101, code: "2MG-509101", customer: "Dr. Test Advance", amount: 10563, status: "finance_check", since: "2026-11-29T02:00:00Z", minutes: 5 }] },
    prepaid: cards.filter((one) => one.paymentTerms === "advance").length,
    sum: cards.reduce((sum, one) => sum + one.total, 0),
    ...over,
  }) as OrderBoard;

describe("Orders to check: Prepaid orders is its chip, one summary line, no box above the cards", () => {
  it("counts the tab's advance orders on the chip and says the list's orders and money once", () => {
    const html = queue(finance, financeBoard([card(), cod]));
    const text = words(html);
    expect(html).toMatch(/aria-pressed="false"[^>]*>Paid in advance/);
    expect(text).toContain("Paid in advance | 1");
    expect(text).toMatch(/2 \| orders · \| ₱3,274\.53 \| · the oldest waiting .+ in office hours/);
    // The yellow box is gone: its count, money and orders are the chip, the line and the cards.
    expect(text).not.toMatch(/money check|advance payments? waits?/i);
    expect(text).not.toContain("of 2");
  });

  it("lists only the advance orders when pressed, the line saying so", () => {
    const html = queue(finance, financeBoard([card()], { prepaid: 1 }), "/?terms=advance", "advance");
    expect(html).toMatch(/aria-pressed="true"[^>]*>Paid in advance/);
    const text = words(html);
    expect(text).toContain("1 | order paid in advance · | ₱105.63");
    expect(text).toContain("Clear");
  });

  it("is Finance's alone: Management's queue has no such chip", () => {
    const board = { ...financeBoard([]), desk: "management", can: { place: false, manage: true, finance: false, dispatch: false }, counts: { needs: 0 } } as OrderBoard;
    expect(words(queue(management, board))).not.toContain("Paid in advance");
  });
});

/** A return at one step. */
const returned = (over: Partial<ReturnRow>): ReturnRow =>
  ({
    id: 31,
    code: "RET-0031",
    orderId: 701,
    orderCode: "2MG-500701",
    customer: "Test Return Hospital",
    medrep: "Test Seller",
    status: "requested",
    statusLabel: "Waiting for Management",
    goods: "coming_back",
    goodsLabel: "Coming back",
    reason: "damaged",
    reasonLabel: "Damaged",
    note: null,
    requestedBy: "Test Seller",
    requestedById: 603,
    requestedAt: "2026-11-29T02:00:00Z",
    decidedBy: null,
    decidedNote: null,
    decidedAt: null,
    receivedBy: null,
    receivedAt: null,
    creditedBy: null,
    creditedAt: null,
    credit: 0,
    lines: [{ id: 1, medicine: "Testmed 1mg", qty: 2, unitPrice: 10563, outcome: null }],
    can: { decide: false, receive: false, credit: false, cancel: false },
    ...over,
  }) as ReturnRow;
const returns = (rows: ReturnRow[]): ReturnList => ({
  rows,
  counts: rows.reduce<ReturnList["counts"]>((counts, row) => ({ ...counts, [row.status]: (counts[row.status] ?? 0) + 1 }), {}),
});
const everyReturn = returns([
  returned({}),
  returned({ id: 32, code: "RET-0032", orderId: 702, orderCode: "2MG-500702", status: "checked", statusLabel: "Goods checked: Management credits it", credit: 21126 }),
]);
const refunds: RefundList = {
  owed: [
    { invoiceId: 81, invoiceCode: "2MG-SI-000081", orderId: 781, orderCode: "2MG-500781", customerId: 5, customer: "Test Cancelled Patient", received: 316890, refunded: 0, owed: 316890, reason: "The patient bought elsewhere", cancelledAt: "2026-11-26T02:00:00Z", days: 3 },
    { invoiceId: 82, invoiceCode: "2MG-SI-000082", orderId: 782, orderCode: "2MG-500782", customerId: 6, customer: "Test Returned Hospital", received: 50000, refunded: 0, owed: 10000, reason: "Goods returned: RET-0030", cancelledAt: "2026-11-29T02:00:00Z", days: 0 },
  ],
  done: [
    { id: 5, invoiceId: 80, amount: 7500, method: "credit", methodLabel: "Customer's credit", reference: null, refundedOn: "2026-11-28", note: null, by: "Test Finance", at: "2026-11-28T02:00:00Z", invoiceCode: "2MG-SI-000080", orderId: 780, orderCode: "2MG-500780", customer: "Test Kept Credit" },
  ],
  can: { refund: true },
};
// Every return is read at once, whatever the tab (29 Nov, R5: each tab counts the rows it lists).
const refundsPage = (at: string, me: Me, money: RefundList | null = refunds, list: ReturnList = everyReturn) =>
  draw(
    at,
    me,
    [[["returns", ""], list], ...(money ? ([[["finance", "refunds"], money]] as [readonly unknown[], unknown][]) : [])],
    <RefundsAndReturns />,
  );

describe("Refunds & returns, one page (once Refunds owed and Returns)", () => {
  it("opens Finance on the money to give back, the road's tabs in order with their counts", () => {
    const html = refundsPage("/returns", finance);
    const text = words(html);
    expect(text).toContain("Refunds & returns");
    // All is every row of the tabs, which add up to it (29 Nov, R5: All said 2 beside 5).
    expect(text).toContain(
      "Waiting for Management | 1 | Goods to check | 0 | Checked: to credit | 1 | Credited | 0 | To give back | 2 | Given back or kept as credit | 1 | Not approved | 0 | Cancelled | 0 | All | 5",
    );
    expect(html).toMatch(/aria-selected="true"[^>]*>To give back/);
    // One line: how many, how much, the oldest wait; the list as many as the tab says.
    expect(text).toContain("2 refunds · ₱3,268.90 to give back · the oldest waiting 3 days");
    expect(text.match(/Give back/g)?.length).toBe(4); // a card and a row each (phone, laptop)
    // Its order once: no invoice number beside it; no column of "—" on every row.
    expect(text).not.toContain("2MG-SI-000081");
    expect(text).toContain("Order | Customer | Why | Since | Received | To give back");
    expect(text).not.toContain("Received | Given back | To give back");
  });

  it("opens Books' Refunds Owed and Returns on what they are named, inside Books", () => {
    const none = { ...refunds, owed: [] };
    const owedLink = draw("/books/finance/refunds", finance, [[["returns", ""], everyReturn], [["finance", "refunds"], none]], <RefundsAndReturns start="refunds" />);
    expect(owedLink).toMatch(/aria-selected="true"[^>]*>To give back/);
    expect(words(owedLink)).toContain("Nothing to give back.");
    const returnsLink = draw("/books/finance/returns", finance, [[["returns", ""], everyReturn], [["finance", "refunds"], refunds]], <RefundsAndReturns start="all" />);
    expect(returnsLink).toMatch(/aria-selected="true"[^>]*>All/);
  });

  it("opens on All when nothing waits on the one looking, and keeps a picked tab from its address", () => {
    const none = words(refundsPage("/returns", finance, { ...refunds, owed: [] }));
    expect(none).toContain("2 returns");
    expect(none).toContain("RET-0031");
    const given = refundsPage("/returns?status=given", finance);
    expect(given).toMatch(/aria-selected="true"[^>]*>Given back/);
    const text = words(given);
    // Kept as the customer's credit, never "given back" (29 Nov, R6): no money went out.
    expect(text).toContain("1 kept as credit · ₱75");
    expect(text).not.toContain("given back · ₱75");
    expect(text).toContain("Date | Order | Customer | How | By | Amount");
    expect(text).toContain("2MG-500780 | Test Kept Credit | Kept as credit · not used yet | Test Finance | ₱75");
  });

  it("says money given back and money kept as credit apart, each row as it is (29 Nov, R6)", () => {
    // The copy's three: ₱528.15 and ₱316.89 given back by bank, ₱422.52 kept and used on the next bill.
    const both: RefundList = {
      owed: [],
      done: [
        { ...(refunds.done[0] as RefundList["done"][number]), id: 7, amount: 31689, method: "bank", methodLabel: "Bank transfer", reference: "R6 test refund 0001", orderId: 696, orderCode: "2MG-500086", customer: "R6 test Refund patient" },
        { ...(refunds.done[0] as RefundList["done"][number]), id: 6, amount: 42252, usedOn: "2MG-SI-000059", orderId: 694, orderCode: "2MG-500084", customer: "R6 test Credit patient" },
        { ...(refunds.done[0] as RefundList["done"][number]), id: 4, amount: 52815, method: "bank", methodLabel: "Bank transfer", reference: "R5 test ref 0003", orderId: 693, orderCode: "2MG-500083", customer: "R5 test Cancel patient" },
      ],
      can: { refund: true },
    };
    const text = words(refundsPage("/returns?status=given", finance, both));
    expect(text).toContain("Given back or kept as credit | 3");
    expect(text).toContain("2 given back · ₱845.04 · 1 kept as credit · ₱422.52");
    expect(text).not.toContain("₱1,267.56");
    expect(text).toContain("2MG-500086 | R6 test Refund patient | Given back · Bank transfer | R6 test refund 0001");
    expect(text).toContain("2MG-500084 | R6 test Credit patient | Kept as credit · used on 2MG-SI-000059 | —");
    // All: the returns, then each kind counted by its own name.
    expect(words(refundsPage("/returns?status=all", finance, both))).toContain("2 returns · 2 given back · 1 kept as credit");
    // To give back: what already went back on a row, each as it is.
    const partly: RefundList = {
      ...both,
      owed: [{ ...(refunds.owed[1] as RefundOwed), received: 100000, refunded: 10000, kept: 10000, owed: 30000 }],
    };
    const owedText = words(refundsPage("/returns?status=refunds", finance, partly));
    expect(owedText).toContain("of ₱1,000 received · ₱100 kept as credit");
    expect(owedText).toContain("Received | Given back or kept | To give back");
    expect(owedText).not.toContain("₱100 given back");
  });

  it("opens Management on what it decides, Dispatch on the goods to check (Dispatch sees no money)", () => {
    expect(refundsPage("/returns", management)).toMatch(/aria-selected="true"[^>]*>Waiting for Management/);
    const atDispatch = returns([returned({ status: "approved", statusLabel: "Approved: Dispatch checks the goods" })]);
    const html = refundsPage("/returns", dispatch, null, atDispatch);
    expect(html).toMatch(/aria-selected="true"[^>]*>Goods to check/);
    const text = words(html);
    expect(text).toMatch(/^Returns \|/);
    expect(text).not.toMatch(/To give back|Given back|Refunds/);
  });

  it("opens Management's Returns to approve, To decide's Returns to credit and Refunds owed's old address on their own tab", () => {
    expect(refundsPage("/returns?status=requested", management, refunds, returns([returned({})]))).toMatch(
      /aria-selected="true"[^>]*>Waiting for Management/,
    );
    const credit = refundsPage("/returns?status=checked", management, refunds, returns([returned({ id: 32, status: "checked", credit: 21126 })]));
    expect(credit).toMatch(/aria-selected="true"[^>]*>Checked: to credit/);
    expect(words(credit)).toContain("1 return · ₱211.26 to credit");
    expect(refundsPage("/returns?status=refunds", management)).toMatch(/aria-selected="true"[^>]*>To give back/);
    // Each titled as its menu names the address: Management's, Dispatch's, Finance's own.
    expect(words(refundsPage("/returns?status=requested", management, refunds, returns([returned({})])))).toMatch(/^Returns to approve \|/);
    const check = returns([returned({ status: "approved" })]);
    expect(words(refundsPage("/returns?status=approved", dispatch, null, check))).toMatch(/^Returns to check \|/);
    expect(words(refundsPage("/returns", finance))).toMatch(/^Refunds & returns \|/);
  });
});

describe("Guarantee letters: the letters' own work", () => {
  const letter = (over: Partial<GlMoneyRow>): GlMoneyRow => ({
    orderId: 620,
    orderCode: "2MG-500069",
    status: "completed",
    patient: "I1 Patient Taft GL",
    seller: "Marwin Dy",
    leadId: 23,
    caseCode: "ENQ-00023",
    agency: "pcso",
    letterNo: "PCSO-I3-0001",
    letterAmount: 2587080,
    papBy: "Fhaye Norella",
    invoiceId: 41,
    invoiceCode: "2MG-SI-000041",
    total: 2587080,
    owed: 2587080,
    deliveredOn: "2026-11-29",
    claimSentOn: null,
    claimRef: null,
    waitingDays: 0,
    agencyPaid: 0,
    patientPaid: 0,
    letGo: 0,
    stage: "claim",
    marks: [],
    ...over,
  });
  const list: GlMoneyList = {
    rows: [
      letter({}),
      letter({ orderId: 535, orderCode: "2MG-500035", patient: "Walk Test GL Patient", owed: 0, agencyPaid: 2000040, letGo: 587040, claimSentOn: "2026-11-20", stage: "done", waitingDays: null }),
    ],
    counts: { confirm: 0, approve: 0, deliver: 0, claim: 1, agency: 0, short: 0, done: 1 },
    can: { confirm: true, mark: false },
  };
  const page = (at: string, data = list) => draw(at, finance, [[["finance", "gl"], data]], <GlMoneyPage />);

  it("marks a claim sent from its row, with only the columns that say something there", () => {
    const text = words(page("/finance/gl"));
    expect(text).toContain("Claim sent");
    expect(text).toContain("Order · patient | Agency · letter | Delivered · claim | On the letter | Still owed");
    expect(text).not.toMatch(/Agency paid|Patient paid|Let go/);
    expect(text).not.toContain("Still owed here");
    // A card a letter on a phone, the table from a laptop up: the letter shows in each.
    expect(text.match(/I1 Patient Taft GL/g)?.length).toBe(2);
  });

  it("shows what was paid on the letters done, without a Still owed column saying Paid on every row", () => {
    const text = words(page("/finance/gl?tab=done"));
    expect(text).toContain("Order · patient | Agency · letter | Delivered · claim | On the letter | Agency paid | Let go");
    expect(text).not.toContain("Still owed |");
    expect(text).not.toContain("Claim sent |");
  });

  it("offers no claim button to whoever can't mark it", () => {
    expect(words(page("/finance/gl", { ...list, can: { confirm: false, mark: false } }))).not.toMatch(/\| Claim sent \|/);
  });
});

describe("pages named as Finance's menu names them", () => {
  it("Bills to pay, opened on the bills to pay", () => {
    expect(words(draw("/purchases/bills?view=open", finance, [], <DocListPage kind="bill" />))).toMatch(/^Bills to pay \|/);
    expect(words(draw("/purchases/bills", finance, [], <DocListPage kind="bill" />))).toMatch(/^Bills \|/);
  });

  it("Confirmations by this login (the desk's screen may be a shared login)", () => {
    const text = words(draw("/finance/mine", finance, [], <MyConfirmations />));
    expect(text).toMatch(/^Confirmations by this login \|/);
    expect(text).not.toContain("My confirmations");
  });

  it("shows no redirect (LeavesArrow) icon on /books/* links for Finance, CEO, or Admin", () => {
    function Probe({ who }: { who: Me }) {
      const leavesTo = useLeavesTo();
      const space = who.role === "admin" ? appsFor(who).find((one) => one.key === "finance")! : spaceFor(who, "/");
      const items = allItems(space.groups.flatMap((g) => g.items));
      const booksTargets = items.filter((one) => one.to.startsWith("/books/"));
      return <>{booksTargets.map((one) => `${one.to}:${leavesTo(one.to) ?? "same"}`).join("|")}</>;
    }
    for (const who of [finance, ceo, admin]) {
      const out = draw("/", who, [], <Probe who={who} />);
      expect(out, who.role).toContain("/books/bills?view=unpaid:same");
      expect(out, who.role).not.toMatch(/\/books\/[^:]+:(?!same)/);
    }
  });

  it("keeps Finance in its own sidebar even if a /purchases/* URL is opened", () => {
    const sp = spaceFor(finance, "/purchases/orders");
    expect(sp.key).toBe("desk");
    expect(sp.label).toBe("Finance");
    expect(allItems(sp.groups.flatMap((g) => g.items)).some((one) => one.to === "/transfers")).toBe(false);
  });
});
