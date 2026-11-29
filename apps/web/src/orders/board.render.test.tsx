// The order cards and Management's queue as they draw (29 Nov): Management's three checks, the
// customer and their papers one ("Customer & papers", its filter and its chip, said for who the
// customer is, never a licence for a patient); each fact once on a card (the check bar, not again
// beside the seller or in the next line; a cancelled card says Cancelled once; a letter's order its
// way of paying once); the queue's Table says next what the card says; All orders' Delivered and
// Stuck over 2 days.
import type { Me, OrderBoard, OrderCard } from "@2mg/api/types";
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
    findings: [{ kind: "customer", short: "Not checked yet", decide: "a new customer, details not checked yet", text: "New customer: Management hasn't checked its details yet" }],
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
  const queries = new QueryClient();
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
    expect(patient).toContain("Customer & papers | Papers to check · Not checked yet");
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
    expect(times(patient, "Not checked yet")).toBe(1);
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
    expect(text).toContain("Not checked yet");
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
      const status = new URLSearchParams(address.split("?")[1] ?? "").get("status") ?? "";
      queries.setQueryData(["returns", status], { rows: [], counts: {} });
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
