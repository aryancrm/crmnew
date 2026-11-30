// The order cards and Management's queue as they draw (29 Nov): Management's three checks, the
// customer and their papers one ("Customer & papers", its filter and its chip, said for who the
// customer is, never a licence for a patient); each fact once on a card (the check bar, not again
// beside the seller or in the next line; a cancelled card says Cancelled once; a letter's order its
// way of paying once); the queue's Table says next what the card says; All orders' Delivered and
// Stuck over 2 days.
import type { Me, OrderBoard, OrderCard, ReturnRow } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ME } from "../auth";
import { RefundsAndReturns } from "../finance/refunds";
import { OrderCardItem, OrdersToCheck } from "./board";

const person = (over: Partial<Me>): Me =>
  ({ id: 9, name: "Test Person", email: null, title: "", role: "medrep", roleLabel: "", channel: null, business: null, divisions: [], reportsTo: null, ...over }) as unknown as Me;
const management = person({ id: 619, name: "Test Manager", role: "management", roleLabel: "Management" });
const finance = person({ id: 654, name: "Test Finance", role: "finance", roleLabel: "Finance" });

/** A patient's order waiting for Management: papers on file not read yet, the patient new. */
function card(over: Partial<OrderCard> = {}): OrderCard {
  return {
    id: 7001,
    code: "2MG-509001",
    orderType: "patient",
    division: "MD Telesales",
    customerId: 92001,
    customer: "Test Patient One",
    medrep: "Test Seller",
    status: "pending_approval",
    deliveryFee: 0,
    pointsUsed: 0,
    statusLabel: "Pending Management Approval",
    credit: false,
    total: 316890,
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
    hq: "ON SITE",
    approverId: null,
    approverName: null,
    customerKind: "patient",
    customerCity: "Taguig",
    channel: "MD Telesales",
    area: null,
    paymentTerms: "cod",
    paymentDays: null,
    payBy: null,
    submittedAt: "2026-11-29T01:18:35Z",
    stepSince: "2026-11-29T01:18:35Z",
    deliveryAddress: "12 Test Street, Taguig",
    receiver: "Test Patient One",
    receiverPhone: null,
    expectedOn: null,
    pieces: 30,
    dispatchBy: null,
    dispatchById: null,
    handledBy: null,
    handledById: null,
    cameBackCount: 0,
    cameBackReason: null,
    lines: "Testmed 1mg × 30",
    items: [{ medicineId: 170, name: "Testmed 1mg", qty: 30, priceLabel: "Patient", listPrice: 10563, unitPrice: 10563, free: false, reason: null, cold: false }],
    papersCheckedAt: null,
    papersCheckedBy: null,
    findings: [{ kind: "customer", short: "Customer not checked", decide: "a new customer, details not checked yet", text: "New customer: Management hasn't checked its details yet" }],
    sentBackCount: 0,
    sentBackReason: null,
    sentBackBy: null,
    reply: null,
    approvedAt: null,
    takeBack: false,
    step: 1,
    next: "Decide: a new customer, details not checked yet",
    placedOn: "2026-11-29",
    customerPhone: "0917 000 9001",
    warehouse: null,
    creditLimit: null,
    papers: ["prescription", "valid_id"],
    missingPapers: [],
    neededPapers: [
      { kind: "prescription", label: "Prescription" },
      { kind: "valid_id", label: "Patient's ID" },
    ],
    birOnFile: false,
    owedBefore: 0,
    licenceNo: null,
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

/** A hospital's order, its papers read, nothing found: every check fine. */
const hospital = card({
  id: 7002,
  code: "2MG-509002",
  orderType: "no_po",
  customer: "Test Hospital",
  customerKind: "hospital",
  findings: [],
  papers: [],
  neededPapers: [],
  papersCheckedAt: "2026-11-29T02:00:00Z",
  licenceNo: "LTO-1",
  licenceExpires: "2027-03-03",
  birOnFile: true,
  next: "Nothing found: approve",
});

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
const times = (text: string, part: string) => text.split(part).length - 1;

const board = (cards: OrderCard[], over: Partial<OrderBoard> = {}): OrderBoard =>
  ({
    desk: "management",
    tab: "needs",
    status: null,
    counts: { needs: cards.length },
    byStatus: {},
    cards,
    channels: [],
    medreps: [],
    byRep: [],
    can: { place: false, manage: true, finance: false, dispatch: false },
    advance: null,
    ...over,
  }) as OrderBoard;

const drawBoard = (
  me: Me,
  data: OrderBoard,
  address = "/",
  props: { all?: boolean; defaultTab?: OrderBoard["tab"] } = {},
  more: [readonly unknown[], unknown][] = [],
) => {
  // The data given is fresh: nothing is fetched while drawing, so the page shows what it says at rest.
  const queries = new QueryClient({ defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY } } });
  queries.setQueryData(ME, me);
  for (const [key, value] of more) queries.setQueryData(key, value);
  const params = new URLSearchParams(address.split("?")[1] ?? "");
  const search = new URLSearchParams({
    desk: data.desk,
    tab: params.get("tab") ?? props.defaultTab ?? (props.all ? "all" : "needs"),
    status: "",
    channel: "",
    medrep: "",
    q: "",
    shown: "0",
  }).toString();
  queries.setQueryData(["orders", "board", search], data);
  return renderToString(
    <QueryClientProvider client={queries}>
      <MemoryRouter initialEntries={[address]}>
        <OrdersToCheck desk={data.desk} all={props.all} defaultTab={props.defaultTab} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

const drawCard = (me: Me, one: OrderCard, desk: "management" | "finance" = "management") => {
  const queries = new QueryClient();
  queries.setQueryData(ME, me);
  return renderToString(
    <QueryClientProvider client={queries}>
      <MemoryRouter>
        <OrderCardItem card={one} desk={desk} manage busy={false} onApprove={() => {}} onResume={() => {}} onAsk={() => {}} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe("Management's queue: three checks, the customer and their papers one (29 Nov)", () => {
  it("filters by Customer & papers, never Documents or Customer & licence", () => {
    const text = words(drawBoard(management, board([card(), hospital])));
    expect(text).toContain("Customer & papers | 1");
    expect(text).toContain("Medicines & price | 0");
    expect(text).toContain("Stock | 0");
    expect(text).not.toContain("Documents");
    expect(text).not.toContain("Customer & licence");
  });

  it("draws three checks on a card, in the order page's words for who the customer is", () => {
    const patient = words(drawCard(management, card()));
    expect(patient).toContain("Management check | 2 of 3 fine");
    expect(patient).toContain("Customer & papers | Papers to check · Customer not checked");
    expect(patient).toContain("Price | 1 medicine at list price · ₱3,168.90");
    expect(patient).toContain("Stock | In stock");
    expect(patient).not.toMatch(/licence/i);
    // Read and checked, a patient's says the papers they are checked by.
    const read = words(drawCard(management, card({ findings: [], papersCheckedAt: "2026-11-29T02:00:00Z" })));
    expect(read).toContain("Customer & papers | Prescription · ID · owes nothing");
    expect(read).not.toMatch(/licence/i);
    // A hospital: its licence and BIR papers.
    expect(words(drawCard(management, hospital))).toContain("Customer & papers | Licence till 3 Mar 2027 · BIR papers · owes nothing");
    // A doctor: his PRC licence.
    expect(words(drawCard(management, { ...hospital, customerKind: "doctor", licenceNo: "0123456", licenceExpires: null }))).toContain(
      "Customer & papers | PRC licence · owes nothing",
    );
  });

  it("says each fact once: the bar says what is marked, the next line only the move", () => {
    const patient = words(drawCard(management, card()));
    expect(times(patient, "Customer not checked")).toBe(1);
    expect(times(patient, "Papers to check")).toBe(1);
    expect(patient).toContain("Next action | Look at what is marked, then approve it");
    expect(patient).not.toContain("Look at:");
    expect(words(drawCard(management, hospital))).toContain("Next action | Everything checks out: approve it");
    // Finance's card: the missing prescription in its bar alone (the copy's 2MG-500076 said it three times).
    const atFinance = card({
      status: "finance_check",
      statusLabel: "With Finance",
      customerKind: "doctor",
      customer: "Dr. Test Doctor",
      paymentTerms: "advance",
      papers: ["payment_proof"],
      missingPapers: ["Prescription"],
      findings: [],
      approvedAt: "2026-11-29T02:00:00Z",
      next: "Check the payment and confirm it",
    });
    const money = words(drawCard(finance, atFinance, "finance"));
    expect(times(money, "No Prescription")).toBe(1);
    expect(money).toContain("Papers | No Prescription");
    expect(money).toContain("Next action | Approve or hold what is marked, then confirm the payment");
  });

  it("says Cancelled once on a cancelled card, and a letter's order its way of paying once", () => {
    const gone = words(drawCard(management, card({ status: "cancelled", statusLabel: "Cancelled", next: "Cancelled", findings: [] })));
    expect(times(gone, "Cancelled")).toBe(1);
    const why = words(drawCard(management, card({ status: "cancelled", statusLabel: "Cancelled", next: "Cancelled", flagReason: "The patient bought elsewhere", findings: [] })));
    expect(why).toContain("Why | The patient bought elsewhere");
    expect(times(why, "Cancelled")).toBe(1);
    const letter = words(
      drawCard(
        management,
        card({ status: "finance_check", statusLabel: "With Finance", orderType: "gl", channel: "PAP", pap: { leadId: 1, code: "ENQ-1", by: "Test PAP", agency: "pcso" } as OrderCard["pap"], findings: [] }),
      ),
    );
    expect(letter).toContain("Guarantee letter · PCSO");
    expect(letter).not.toContain("PAP · GL");
  });

  it("gives the Table's Next the card's words", () => {
    const html = drawBoard(management, board([card(), hospital]), "/?view=table");
    const text = words(html);
    expect(text).toContain("2MG-509001");
    expect(text).toContain("Look at what is marked, then approve it");
    expect(text).toContain("Everything checks out: approve it");
    expect(text).not.toContain("Decide: a new customer");
    // Its checks as the card's: the papers to read too.
    expect(text).toContain("Papers to check");
    expect(text).toContain("Customer not checked");
    // A letter's order: its way of paying, as its card says it (round 3: "PAP · GL").
    const letter = card({ id: 7003, code: "2MG-509003", orderType: "gl", channel: "PAP", pap: { leadId: 1, code: "ENQ-1", by: "Test PAP", agency: "pcso" } as OrderCard["pap"] });
    const table = words(drawBoard(management, board([letter]), "/?view=table"));
    expect(table).toContain("Guarantee letter · PCSO");
    expect(table).not.toContain("PAP · GL");
  });
});

describe("Finance's Customers owe box (29 Nov)", () => {
  it("says what is owed as Due payments, Customers owe and Collections do: not the advance money Finance hasn't checked", () => {
    const glance = {
      today: "2026-11-29",
      totals: { owed: 7782799, overdue: 12000, onDelivery: 0, invoices: 3, customers: 2, checking: 21126 },
      ages: { notDue: 7770799, d30: 12000, d60: 0, older: 0 },
      customers: [{ id: 5, name: "Test Late Hospital", medrep: "Test Seller", team: null, total: 12000, late: 12000, oldest: 12, invoices: 1 }],
    };
    const text = words(
      drawBoard(finance, board([], { desk: "finance", can: { place: false, manage: false, finance: true, dispatch: false } }), "/", {}, [
        [["finance", "owed", "glance"], glance],
      ]),
    );
    expect(text).toContain("₱77,827.99 | Owed in all");
    expect(text).not.toContain("₱78,039.25");
    expect(text).toContain("Test Late Hospital | ₱120 | 12d");
  });
});

describe("the queues' words (29 Nov, the review)", () => {
  it("names sellers, not MedReps (the Online desk and PAP sell too)", () => {
    const html = drawBoard(
      management,
      board([card(), hospital], {
        medreps: [
          { id: 603, name: "Test Seller" },
          { id: 611, name: "Test Desk Agent" },
        ],
      }),
    );
    const text = words(html);
    expect(text).toContain("Every seller");
    expect(text).not.toContain("Every MedRep");
    expect(html).toContain('placeholder="Search customer, medicine, seller or order…"');
  });

  it("draws a page of one tab without the tab or another to try (Dispatch's On hold)", () => {
    const dispatchMe = person({ id: 656, role: "dispatch", roleLabel: "Dispatch" });
    const html = drawBoard(
      dispatchMe,
      board([], { desk: "dispatch", tab: "hold", counts: { hold: 0 }, can: { place: false, manage: false, finance: false, dispatch: true } }),
      "/",
      { defaultTab: "hold" },
    );
    const text = words(html);
    expect(html).not.toContain('aria-label="Orders"');
    expect(text).toContain("Orders Dispatch holds show here.");
    expect(text).not.toContain("Try another tab");
  });

  it("titles the returns page as the menu names the address opened", () => {
    const draw = (address: string) => {
      const queries = new QueryClient();
      queries.setQueryData(ME, management);
      // Every return is read at once, whatever the tab (29 Nov, R5: each tab counts the rows it lists).
      queries.setQueryData(["returns", ""], { rows: [], counts: {} });
      // The page at /returns is Refunds & returns since Finance was rebuilt (29 Nov): it reads the refunds too.
      queries.setQueryData(["finance", "refunds"], { owed: [], done: [], can: { refund: false } });
      return words(
        renderToString(
          <QueryClientProvider client={queries}>
            <MemoryRouter initialEntries={[address]}>
              <RefundsAndReturns />
            </MemoryRouter>
          </QueryClientProvider>,
        ),
      );
    };
    expect(draw("/returns?status=requested")).toContain("Returns to approve");
  });
});

describe("R5's check, the queues (29 Nov)", () => {
  /** An order at Finance's credit check (cash on delivery), its papers on file unless said. */
  const atCheck = (id: number, over: Partial<OrderCard> = {}) =>
    card({
      id,
      code: `2MG-5091${id}`,
      status: "ready_for_invoice",
      statusLabel: "With Finance",
      findings: [],
      approvedAt: "2026-11-29T02:00:00Z",
      next: "Check what they owe and send it on (cash on delivery)",
      ...over,
    });
  const financeBoard = (cards: OrderCard[]) =>
    board(cards, { desk: "finance", can: { place: false, manage: false, finance: true, dispatch: false } });

  it("sends on together only the orders with nothing on any of Finance's checks, their papers too", () => {
    // 2MG-500081 on the copy: nothing in the money's findings, its card's Papers "No Prescription".
    const text = words(drawBoard(finance, financeBoard([atCheck(1), atCheck(2, { missingPapers: ["Prescription"] })])));
    expect(text).toContain("Send on the 1 with nothing found");
    expect(text).not.toContain("Send on the 2");
    // One order with something found and none without: no button at all.
    expect(words(drawBoard(finance, financeBoard([atCheck(2, { missingPapers: ["Prescription"] })])))).not.toContain("with nothing found");
  });

  it("counts a check's filter as the list it opens, with no Load more that loads nothing", () => {
    const below = (id: number) =>
      card({
        id,
        code: `2MG-5092${id}`,
        findings: [{ kind: "price", short: "Below hospital price", decide: "given lower", text: "Given lower than the list" }],
      });
    const cards = [below(1), below(2), below(3), below(4), hospital];
    const all = words(drawBoard(management, board(cards)));
    expect(all).toContain("Medicines & price | 4");
    const price = words(drawBoard(management, board(cards), "/?look=price"));
    // The copy read "4 of 5" with "Load more · 1 more".
    expect(price).toContain("4 | of 4");
    expect(price).not.toContain("Load more");
    // A list longer than its load still offers the next ones.
    const long = words(drawBoard(management, board(cards, { tab: "all", counts: { all: 80 } }), "/", { all: true }));
    expect(long).toContain("Load more · 75 more");
  });

  it("shows the customer remarks on Management's card as written, never as a MedRep's note", () => {
    const remarks = words(drawCard(management, { ...hospital, note: "Deliver before Friday noon" }));
    expect(remarks).toContain("Customer remarks: | Deliver before Friday noon");
    expect(remarks).not.toContain("MedRep's note");
    expect(remarks).toContain("Management check | 3 of 3 fine");
    // An Online case's order carries its case's label there: not shown as remarks.
    const fromCase = words(drawCard(management, { ...hospital, note: "Online case ENQ-00001", via: { code: "ENQ-00001", source: "Messenger" } }));
    expect(fromCase).not.toContain("Customer remarks");
  });
});

describe("Refunds & returns: each return on one tab (29 Nov, R5)", () => {
  const ret = (id: number, over: Partial<ReturnRow> = {}): ReturnRow => ({
    id,
    code: `RET-0000${id}`,
    orderId: 8000 + id,
    orderCode: `2MG-50080${id}`,
    customer: `Test Customer ${id}`,
    medrep: "Test Seller",
    status: "received",
    statusLabel: "Credited",
    goods: "coming_back",
    goodsLabel: "Coming back",
    reason: "not_needed",
    reasonLabel: "Not needed",
    note: null,
    requestedBy: "Test Seller",
    requestedById: 603,
    requestedAt: "2026-11-29T10:00:00Z",
    decidedBy: "Test Manager",
    decidedNote: null,
    decidedAt: "2026-11-29T10:30:00Z",
    receivedBy: null,
    receivedAt: null,
    creditedBy: "Test Manager",
    creditedAt: "2026-11-29T11:00:00Z",
    credit: 80400,
    lines: [{ id: id * 10, medicine: "Testmed 1mg", qty: 20, unitPrice: 4020, outcome: "restocked" }],
    can: { decide: false, receive: false, credit: false, cancel: false },
    ...over,
  });
  const owedFor = (row: ReturnRow) => ({
    invoiceId: row.id + 100,
    invoiceCode: `2MG-SI-0001${row.id}`,
    orderId: row.orderId,
    orderCode: row.orderCode,
    customerId: 9000 + row.id,
    customer: row.customer,
    received: 52815,
    refunded: 0,
    owed: 52815,
    reason: `Return ${row.code}: Not needed, the patient no longer needs it`,
    cancelledAt: "2026-11-29T11:47:00Z",
    days: 0,
  });
  // RET-00003 on the copy: a paid order its return cancelled, credited, its money to give back.
  const credited = ret(2);
  const cancelledPaid = ret(3, { goods: "not_shipped", statusLabel: "Order cancelled: Finance gives back what was paid", credit: 0 });
  const takenBack = ret(4, { status: "cancelled", statusLabel: "Cancelled", creditedBy: null, creditedAt: null, credit: 0 });
  const draw = (me: Me, address = "/returns?status=all") => {
    const queries = new QueryClient();
    queries.setQueryData(ME, me);
    queries.setQueryData(["returns", ""], { rows: [credited, cancelledPaid, takenBack], counts: { received: 2, cancelled: 1 } });
    queries.setQueryData(["finance", "refunds"], { owed: [owedFor(cancelledPaid)], done: [], can: { refund: me.role === "finance" } });
    return words(
      renderToString(
        <QueryClientProvider client={queries}>
          <MemoryRouter initialEntries={[address]}>
            <RefundsAndReturns />
          </MemoryRouter>
        </QueryClientProvider>,
      ),
    );
  };

  it("puts a credited return whose money is to give back on To give back alone; the tabs add up to All", () => {
    const text = draw(finance);
    // The copy read "Credited 2 · To give back 1 · All 2".
    expect(text).toContain("Credited | 1");
    expect(text).toContain("To give back | 1");
    expect(text).toContain("Given back or kept as credit | 0");
    expect(text).toContain("Cancelled | 1");
    expect(text).toContain("All | 3");
    // All lists those three rows: two returns' cards and the refund's row, RET-00003 as that row only.
    expect(text).toContain("2 returns · 1 refund to give back");
    const parts = text.split(" | ");
    expect(parts).toContain("RET-00002");
    expect(parts).toContain("RET-00004");
    expect(parts).not.toContain("RET-00003");
    expect(text).toContain("Return RET-00003: Not needed");
    // Credited lists only the return whose money is done.
    const creditedTab = draw(finance, "/returns?status=received");
    expect(creditedTab).toContain("RET-00002");
    expect(creditedTab).not.toContain("RET-00003");
    expect(creditedTab).toContain("1 return · ₱804 credited");
  });

  it("keeps a credited return on Credited for whoever has no money tabs", () => {
    const seller = person({ id: 603, name: "Test Seller", role: "medrep", roleLabel: "MedRep" });
    const text = draw(seller);
    expect(text).toContain("Credited | 2");
    expect(text).not.toContain("To give back");
    expect(text).toContain("All | 3");
  });
});

describe("All orders' tabs (29 Nov)", () => {
  it("has Delivered (every delivered order) and Stuck over 2 days, with its words when picked", () => {
    const all = words(drawBoard(management, board([], { tab: "all", counts: { all: 0 } }), "/", { all: true }));
    expect(all).toContain("Delivered | 0");
    expect(all).not.toContain("Delivered today");
    expect(all).toContain("Stuck over 2 days | 0");
    const stuck = words(drawBoard(management, board([], { tab: "stuck", counts: { stuck: 0 } }), "/", { all: true, defaultTab: "stuck" }));
    expect(stuck).toContain("more than two working days, at any desk");
    expect(stuck).not.toContain("Total orders:");
  });
});
