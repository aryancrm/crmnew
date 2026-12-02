// Management's Home as the page draws it (29 Nov, the office pages' check): titled "Orders to
// approve" as the menu names it, each count once (the queue's heading and tabs), no boxes saying
// them again over the queue, and the oldest wait kept in one line over the title.
import type { CompanyKpis, Me, OrderBoard } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ME } from "../auth";
import { ManagementHome, oldestWords } from "./management-home";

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

const board: OrderBoard = {
  desk: "management",
  tab: "needs",
  status: null,
  counts: { needs: 0 },
  byStatus: {},
  cards: [],
  channels: [],
  medreps: [],
  byRep: [],
  can: { place: false, manage: true, finance: false, dispatch: false },
};

const draw = (kpis: Partial<CompanyKpis>) => {
  const queries = new QueryClient();
  queries.setQueryData(ME, { id: 619, name: "Test Management", role: "management", roleLabel: "Management", channel: null } as unknown as Me);
  queries.setQueryData(["orders", "company-kpis", "today", ""], { waiting: 0, oldestWaiting: null, onHold: 2, toReview: 12, todayOrders: 29, todayValue: 15_126_818, ...kpis });
  const search = new URLSearchParams({ desk: "management", tab: "needs", status: "", channel: "", medrep: "", q: "", shown: "0" }).toString();
  queries.setQueryData(["orders", "board", search], board);
  return words(
    renderToString(
      <QueryClientProvider client={queries}>
        <MemoryRouter initialEntries={["/"]}>
          <ManagementHome />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
};

describe("Management's Home", () => {
  it("is titled as the menu names it, with no boxes saying the queue's counts again", () => {
    const text = draw({});
    expect(text).toContain("Orders to approve");
    expect(text).not.toContain("Management desk");
    for (const gone of ["Waiting for approval", "Customers to check", "before their first order", "Orders today", "held with a reason"])
      expect(text, gone).not.toContain(gone);
  });

  it("keeps how long the oldest order has waited, in one line over the title", () => {
    const since = new Date(Date.now() - 5 * 60_000).toISOString();
    const text = draw({ waiting: 1, oldestWaiting: since });
    expect(text).toMatch(/^[A-Za-z]+, [A-Za-z]+ \d+ · \| the oldest has waited .+ in office hours \| Orders to approve/);
    expect(oldestWords(null)).toBeNull();
    expect(oldestWords(65)).toBe("the oldest has waited 1h 5m in office hours");
  });
});
