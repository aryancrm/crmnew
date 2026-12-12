// Marketing activities as they draw: the list opens on what waits on the person, the request's page
// gives each person their own next move (the approver decides, Finance releases, the requester
// liquidates), and the emailed link says plainly when it no longer works.
import type { MaDetail, MaLinkPage, MaList } from "@2mg/api/marketing";
import type { Me } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ME } from "../auth";
import { MarketingApproveLink } from "./approve-link";
import { MarketingDetail } from "./detail";
import { MarketingList } from "./list";

const me = { id: 7, name: "Test Lead", role: "team_lead", roleLabel: "Team Lead", channel: null, business: null, divisions: [], reportsTo: null } as unknown as Me;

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

const draw = (at: string, path: string, page: ReactNode, data: [unknown[], unknown][]) => {
  const queries = new QueryClient();
  queries.setQueryData(ME, me);
  for (const [key, value] of data) queries.setQueryData(key, value);
  return words(
    renderToString(
      <QueryClientProvider client={queries}>
        <MemoryRouter initialEntries={[at]}>
          <Routes>
            <Route path={path} element={page} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
};

const NO: MaDetail["can"] = {
  decide: false,
  otherAmount: false,
  resubmit: false,
  withdraw: false,
  resend: false,
  financeReturn: false,
  release: false,
  liquidate: false,
  liquidationDecide: false,
  addReceipt: false,
  seeCost: false,
};

const detail = (over: Partial<MaDetail>): MaDetail => ({
  id: 3,
  code: "MKTG-0003",
  liqCode: "LIQ-0003",
  round: 1,
  status: "pending_approval",
  requester: { id: 9, name: "Ryan MedRep" },
  level: "medrep",
  department: { id: 1, name: "MSA" },
  area: null,
  dateNeeded: null,
  types: ["Breakfast"],
  title: "Doctors' breakfast",
  purpose: "Launch the new line",
  description: "Breakfast for 12 doctors",
  personnelIncluded: null,
  targetClient: "Cardiologists",
  targetLocation: "Pasay",
  attendees: 12,
  startDate: "2026-12-20",
  endDate: "2026-12-20",
  fundRequested: 1_000_000,
  fundApproved: null,
  fundReason: null,
  returnsPct: 0,
  roiRemarks: "",
  requestType: "cash_advance",
  bank: { accountName: null, accountNumber: null, bankName: null },
  financeNote: null,
  released: null,
  clients: [{ customerId: 5, name: "Dr. Cruz", kind: "doctor", target: 10_000_000, commitmentDate: "2027-03-20" }],
  products: [],
  romi: { revenue: 0, cogs: 0, grossProfit: null, netContribution: null, romiPct: null, roas: null, expectedReturn: 10_000_000, missing: [] },
  files: [],
  steps: [
    { id: 1, round: 1, n: 1, label: "Team Lead", kind: "team_lead", person: "Test Lead", status: "pending", skipReason: null, decidedBy: null, decidedAt: null, note: null, via: null, linkExpires: null },
    { id: 2, round: 1, n: 2, label: "Head", kind: "head", person: "Vanessa", status: "waiting", skipReason: null, decidedBy: null, decidedAt: null, note: null, via: null, linkExpires: null },
  ],
  events: [{ id: 1, round: 1, action: "submitted", by: "Ryan MedRep", as: null, via: null, note: null, at: "2026-12-11T01:00:00Z" }],
  liquidation: null,
  can: NO,
  ...over,
});

describe("Marketing activities", () => {
  it("the list opens on what waits for my approval", () => {
    const list: MaList = {
      rows: [
        { id: 3, code: "MKTG-0003", title: "Doctors' breakfast", department: "MSA", requester: "Ryan MedRep", startDate: "2026-12-20", endDate: "2026-12-20", fund: 1_000_000, status: "pending_approval", waitingOn: "Test Lead", liquidationDue: false, mine: false, mineToApprove: true },
        { id: 2, code: "MKTG-0002", title: "Dine out", department: "MSA", requester: "Test Lead", startDate: "2026-12-01", endDate: "2026-12-01", fund: 500_000, status: "closed", waitingOn: null, liquidationDue: false, mine: true, mineToApprove: false },
      ],
      counts: { waiting: 1, returned: 0, finance: 0, liquidation: 0, closed: 1, toApprove: 1 },
      can: { file: true, finance: false, settings: false },
    };
    const text = draw("/marketing", "/marketing", <MarketingList />, [[["marketing"], list]]);
    expect(text).toContain("New request");
    expect(text).toContain("MKTG-0003");
    expect(text).toContain("Yours to approve");
    expect(text).not.toContain("MKTG-0002");
  });

  it("the approver sees their three choices; Finance sees the release", () => {
    const approver = draw("/marketing/3", "/marketing/:id", <MarketingDetail />, [[["marketing", 3], detail({ can: { ...NO, decide: true, otherAmount: true } })]]);
    expect(approver).toContain("Yours to approve: Team Lead");
    expect(approver).toContain("Approve another amount");
    expect(approver).toContain("Return for revision");
    expect(approver).toContain("Reject");
    expect(approver).not.toContain("Release");

    const finance = draw("/marketing/3", "/marketing/:id", <MarketingDetail />, [
      [["marketing", 3], detail({ status: "for_finance", fundApproved: 800_000, can: { ...NO, release: true, financeReturn: true } })],
    ]);
    expect(finance).toContain("Release ₱8,000");
    expect(finance).not.toContain("Yours to approve");
  });

  it("the requester liquidates after the release", () => {
    const text = draw("/marketing/3", "/marketing/:id", <MarketingDetail />, [
      [["marketing", 3], detail({ status: "advance_posted", released: { at: "2026-12-12T02:00:00Z", by: "Fiona", amount: 1_000_000, journal: "JV-1" }, can: { ...NO, liquidate: true } })],
    ]);
    expect(text).toContain("File the liquidation");
  });

  it("a used link says so, with nothing to press", () => {
    const page: MaLinkPage = { state: "decided", code: "MKTG-0003", message: "This step is already decided." };
    const text = draw("/approve/mktg/abc", "/approve/mktg/:token", <MarketingApproveLink />, [[["mktg-link", "abc", ""], page]]);
    expect(text).toContain("MKTG-0003: This step is already decided.");
    expect(text).not.toContain("Approve");
  });
});
