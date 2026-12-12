// A guarantee-letter case as it draws (29 Nov, R6): each person named by what they are (the MedRep
// who sent the patient, PAP who has the case; it read "MedRep Fhaye Norella" for the PAP person), and
// the next refill's "Set the day" only for whoever can set it (Javed and Honey were offered it and the
// server refused their Save).
import type { LeadCase, Me } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ME } from "../auth";
import { LeadPage } from "./lead";

const person = (over: Partial<Me>): Me =>
  ({ id: 9, name: "Test Person", email: null, title: "", role: "medrep", roleLabel: "", channel: null, business: null, divisions: [], reportsTo: null, ...over }) as unknown as Me;
const pap = person({ id: 562, name: "Test PAP Officer", title: "Patient Assistance Program Officer", roleLabel: "MedRep", channel: { code: "PAP", name: "Patient assistance", division: null } });
const head = person({ id: 563, name: "Test Head", role: "manager", roleLabel: "Manager" });

const words = (html: string) =>
  html
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, "|")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .split("|")
    .map((one) => one.trim())
    .filter(Boolean)
    .join(" | ");

/** A letter case PAP placed and delivered, the patient sent by an Rx MedRep (the copy's ENQ-00033, small). */
function letterCase(over: { work: boolean; canSet: boolean; desk?: boolean }): LeadCase {
  return {
    lead: {
      id: 397, code: "ENQ-09033", source: "referral", sourceLabel: "Referral", caseType: "enquiry", name: "Test GL Patient", relation: null,
      patientName: "Test GL Patient", phone: "0917 000 0003", email: null, city: null, address: null, customerId: 92401, assignedTo: 562,
      assignedName: "Test PAP Officer", road: "gl", agency: "pcso", request: "Testmed 1mg x 30", buyerKind: null, buyerName: null, buyerTerms: null,
      quoteSentVia: null, quoteSentAt: null, glAppliedOn: "2026-11-29", glLetterNo: "GL-TEST-1", glAmount: 316890, glLetterOn: "2026-11-29", cashAdded: null, fulfilment: null,
      glVerifiedAt: "2026-11-29T14:55:33Z", glExpiresOn: "2026-12-29", claimSentOn: null, claimRef: null, canvass: [], desk: "pap",
      cameFrom: { id: 603, name: "Test MedRep", channel: "RX Business", desk: over.desk ?? false }, doctor: "Dr. Test Doctor", state: "open",
      lostReason: null, firstContactAt: "2026-11-29T14:10:33Z", createdBy: "Test MedRep", chatChannel: null, chatAccount: null,
      awaitingReply: false, lastInboundAt: null,
    },
    step: { value: "claim", label: "Photo to agency", hint: "take the hand-over photo" },
    steps: [
      { value: "new", label: "New", hint: "" },
      { value: "ordered", label: "Ordered", hint: "" },
      { value: "claim", label: "Photo to agency", hint: "" },
      { value: "done", label: "Paid", hint: "" },
    ],
    stepIndex: 2,
    next: "Send the claim",
    papers: [],
    unsorted: [],
    web: null,
    points: { program: { enabled: false, rateBps: 1000 }, accountId: null, balance: 0, toUse: 0, why: "" },
    quote: { lines: [], subtotal: 0, relief: null, total: 0, stale: false, savedAt: null },
    quotesNeeded: 3,
    canvassAuto: null,
    order: {
      id: 727, code: "2MG-509087", status: "completed", statusLabel: "Delivered", total: 316890, terms: "days", proof: true, flagReason: null,
      invoice: { code: "2MG-SI-009061", state: { word: "Due", tone: "warn", overdueDays: 0 }, balance: 316890 },
      trail: {
        check: { state: "approved", by: "Test Manager", at: "2026-11-29T14:57:22Z", reasons: [] },
        finance: { state: "done", by: "Test Finance", at: "2026-11-29T14:57:53Z", reason: null },
        packed: { by: "Test Dispatch", at: "2026-11-29T14:58:32Z", warehouse: "Main", batches: [] },
        shipped: { how: "Our rider", by: "Test Dispatch", at: "2026-11-29T14:58:36Z" },
        delivered: { on: "2026-11-29", receivedBy: "Test GL Patient", by: "Test Dispatch" },
        receiver: "Test GL Patient", receiverPhone: "0917 000 0003", address: "2 Test St", pointsUsed: 0,
        invoice: { id: 430, code: "2MG-SI-009061", total: 316890, paid: 0, balance: 316890, state: { word: "Due", tone: "warn", overdueDays: 0 } },
        payments: [],
      },
    },
    journey: { lead: {}, rx: {}, gl: {}, order: {}, approved: [] },
    events: [],
    agents: [],
    history: { number: "9170000003", customerId: 92401, orders: [], enquiries: [], ordersTotal: 0, cancelledTotal: 0, enquiriesTotal: 0 },
    refill: { lastOn: "2026-11-29", orders: 1, usual: 28, suggestedOn: "2026-12-27", setOn: null, note: null, setBy: null, setAt: null, nextOn: "2026-12-27", canSet: over.canSet },
    buyers: [],
    can: { work: over.work, gl: over.work, toPap: null, placeOrder: false, placeWhy: "The order is placed.", deliver: false, pay: false },
  } as unknown as LeadCase;
}

const draw = (me: Me, data: LeadCase, address = "/leads/397?step=pay") => {
  const queries = new QueryClient();
  queries.setQueryData(ME, me);
  queries.setQueryData(["leads", "case", 397], data);
  return words(
    renderToString(
      <QueryClientProvider client={queries}>
        <MemoryRouter initialEntries={[address]}>
          <Routes>
            <Route path="/leads/:id" element={<LeadPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
};

describe("a guarantee-letter case names each person by what they are (29 Nov, R6)", () => {
  it("PAP's own person reads With PAP beside her name, the MedRep who sent the patient as the MedRep", () => {
    const text = draw(pap, letterCase({ work: true, canSet: true }));
    expect(text).toContain("From MedRep Test MedRep · RX Business");
    expect(text).toContain("With PAP | Test PAP Officer");
    expect(text).not.toContain("MedRep | Test PAP Officer");
    // She sets the next refill.
    expect(text).toContain("Set the day");
  });

  it("a head reading it reads the same words, and no Set the day he can't save", () => {
    const text = draw(head, letterCase({ work: false, canSet: false }));
    expect(text).toContain("From MedRep Test MedRep · RX Business");
    expect(text).toContain("With PAP | Test PAP Officer");
    expect(text).toContain("Follow-up · next refill");
    expect(text).not.toContain("Set the day");
  });

  it("a patient sent by the Online desk names its agent so", () => {
    expect(draw(pap, letterCase({ work: true, canSet: true, desk: true }))).toContain("From Online desk agent Test MedRep · RX Business");
  });
});
