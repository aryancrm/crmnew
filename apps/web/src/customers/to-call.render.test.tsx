// A head's patients' refills as the page draws them (29 Nov, the full check): By seller has a line
// for each seller's list (whoever sold the customer's last order, decision 9) with its HQ and its
// Next refills, the head's own line apart; each row names the seller whose list it is.
import type { Me, Reorders } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ME } from "../auth";
import { ToCallPage } from "./to-call";

const javed = {
  id: 563,
  name: "Javed Shaikh",
  email: null,
  title: "PH Country Mentor",
  role: "manager",
  roleLabel: "Head",
  channel: { code: "RX", name: "Doctors", division: null },
  business: "RX",
  divisions: ["RX Business"],
  reportsTo: null,
} as unknown as Me;

const line = (over: Partial<Reorders["areas"][number]>): Reorders["areas"][number] => ({
  areaId: null,
  area: "No area",
  seller: null,
  sellerId: null,
  handSet: 0,
  soon: 0,
  due: 0,
  late: 0,
  atRisk: 0,
  lost: 0,
  ok: 0,
  ...over,
});

const reorders: Reorders = {
  today: "2026-11-29",
  state: "due",
  kind: "patient",
  counts: [
    { state: "ok", customers: 9, lastValue: 0 },
    { state: "soon", customers: 0, lastValue: 0 },
    { state: "due", customers: 1, lastValue: 6000 },
    { state: "late", customers: 0, lastValue: 0 },
    { state: "at_risk", customers: 0, lastValue: 0 },
    { state: "lost", customers: 0, lastValue: 0 },
  ],
  rows: [
    {
      customerId: 91973,
      name: "Walk Test Referred Patient",
      kind: "patient",
      city: "Manila",
      phone: null,
      area: "B2C | Rachelle Upao",
      seller: "Rachelle Upao",
      lastOn: "2026-10-30",
      orders: 3,
      usual: 30,
      since: 30,
      expectedOn: "2026-11-29",
      setOn: null,
      setBy: null,
      refillNote: null,
      lastVisitOn: null,
      lastVisitBy: null,
      nextVisitOn: null,
      lastTotal: 6000,
      lastItems: "AbiraGet 250mg × 1",
    },
  ],
  areas: [
    // One of Marwin's due in two days (29 Nov, the re-check: on no column, so his lines read 14 of 15).
    line({ areaId: 339, area: "RX | TAFT", seller: "Marwin Dy", sellerId: 1, handSet: 3, ok: 7, soon: 1 }),
    line({ areaId: 345, area: "B2C | Rachelle Upao", seller: "Rachelle Upao", sellerId: 2, handSet: 2, due: 1, ok: 1 }),
    line({ areaId: null, area: "Own line", seller: "Javed Shaikh", sellerId: 563, ok: 1 }),
  ],
  scope: { label: "Prescription Business", detail: "My team's patients, every seat under me" },
  handSet: 5,
};

const page = () => {
  const queries = new QueryClient();
  queries.setQueryData(ME, javed);
  queries.setQueryData(["reorders", "due", null, "patient"], reorders);
  return renderToString(
    <QueryClientProvider client={queries}>
      <MemoryRouter initialEntries={["/to-call?kind=patient"]}>
        <ToCallPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

/** The page's words in order, each piece of text apart: "TAFT | Marwin Dy | 3 | 7". */
const words = (html: string) =>
  html
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, "|")
    .replace(/&#x27;/g, "'")
    .split("|")
    .map((one) => one.trim())
    .filter(Boolean)
    .join(" | ");

describe("a head's patients' refills", () => {
  const text = words(page());
  it("is titled as his menu names it, and says what it holds", () => {
    expect(text).toContain("Patients' refills | Prescription Business | My team's patients, every seat under me");
  });
  it("names each row's seller as decision 9 lists it, with that list's HQ", () => {
    expect(text).toContain("Walk Test Referred Patient | patient | Manila | Last: AbiraGet 250mg × 1 | Rachelle Upao | ON SITE");
  });
  it("has a By seller line for each seller's list with its Next refills, and the head's own line apart", () => {
    // Every state of a seller's list has its column: on time, in 2 days, due, late, at risk, lost.
    expect(text).toContain("HQ · seller | Next refills | On time | In 2 days | Due | Late | At risk | Lost");
    expect(text).toContain("TAFT | Marwin Dy | 3 | 7 | 1 | 0 | 0 | 0 | 0");
    expect(text).toContain("ON SITE | Rachelle Upao | 2 | 1 | 0 | 1 | 0 | 0 | 0");
    expect(text).toContain("Own line | Javed Shaikh | 0 | 1 | 0 | 0 | 0 | 0 | 0");
  });
  it("opens the head's own line like every line: its name pressed is a button (29 Nov)", () => {
    const html = page();
    expect(html).toMatch(/<button[^>]*>Own line<\/button>/);
    expect(html).toMatch(/<button[^>]*>TAFT<\/button>/);
  });
});

describe("the head's own line, opened by its seller", () => {
  const own = reorders.areas[2] as Reorders["areas"][number];
  const queries = new QueryClient();
  queries.setQueryData(ME, javed);
  queries.setQueryData(["reorders", "due", null, "patient", "563"], { ...reorders, rows: [], areas: [own] });
  const text = words(
    renderToString(
      <QueryClientProvider client={queries}>
        <MemoryRouter initialEntries={["/to-call?kind=patient&seller=563"]}>
          <ToCallPage />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  it("names the line it shows, with a way back to every line, and no By seller table under it", () => {
    expect(text).toContain("Patients' refills | Own line · Javed Shaikh");
    expect(text).toContain("All areas");
    expect(text).not.toContain("By seller: whose customers are slipping");
  });
});
