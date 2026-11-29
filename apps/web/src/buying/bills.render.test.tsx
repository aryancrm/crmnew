// Bills to pay as it draws (29 Nov, R6: with no bill to pay it listed the one paid bill, "Paid · ₱0
// to pay · 1 in all"): each tab lists only its own bills, an empty one says so, and Bills to pay is
// every bill still to pay with what they add up to, the CEO's "Supplier bills unpaid".
import type { BookList, BookRow, Me } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ME } from "../auth";
import { DocListPage } from "./docs";

const finance = { id: 654, name: "Test Finance", email: null, title: "", role: "finance", roleLabel: "Finance", channel: null, business: null, divisions: [], reportsTo: null } as unknown as Me;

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

const row = (over: Partial<BookRow>): BookRow =>
  ({
    id: 350362, number: "R6-TEST-BILL-0001", reference: null, date: "2026-11-29", dueDate: "2026-12-15", status: "paid", overdueDays: null,
    party: "10 ACE PRINTING SERVICES", partyId: 1, currency: "PHP", total: 125000, balance: 0, received: null, billed: null, linked: null,
    mode: null, unused: null, qty: null, extra: null, ...over,
  }) as BookRow;
const list = (over: Partial<BookList>): BookList => ({ kind: "bill", today: "2026-11-29", views: [], view: "all", page: 1, perPage: 50, total: 0, rows: [], ...over });

/** The page at an address, the API's answers as given: every bill (for the tabs), and the list asked. */
const draw = (at: string, all: BookList, asked: [string, BookList]) => {
  const queries = new QueryClient();
  queries.setQueryData(ME, finance);
  queries.setQueryData(["books", "bill", "list", "perPage=10"], all);
  queries.setQueryData(["books", "bill", "list", asked[0]], asked[1]);
  return words(
    renderToString(
      <QueryClientProvider client={queries}>
        <MemoryRouter initialEntries={[at]}>
          <DocListPage kind="bill" />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
};

describe("Bills to pay (29 Nov, R6)", () => {
  const paid = row({});
  it("with every bill paid: lists none and says so, its tab counting 0, never the paid bill", () => {
    const all = list({ views: [{ key: "all", count: 1 }, { key: "unpaid", count: 0 }, { key: "paid", count: 1 }], total: 1, rows: [paid] });
    const text = draw("/purchases/bills?view=open", all, ["view=unpaid&page=1&perPage=50", list({ view: "unpaid", owed: 0 })]);
    expect(text).toMatch(/^Bills to pay \|/);
    expect(text).toContain("All | 1 | To pay | 0 | Paid | 1");
    expect(text).toContain("Nothing to pay. | Every bill is paid.");
    expect(text).not.toContain("R6-TEST-BILL-0001");
    expect(text).not.toContain("still to pay on");
    // Overdue, the same: its own bills or its own words.
    const overdue = draw("/purchases/bills?view=overdue", all, ["view=overdue&page=1&perPage=50", list({ view: "overdue", owed: 0 })]);
    expect(overdue).toContain("No bill is overdue.");
    expect(overdue).not.toContain("R6-TEST-BILL-0001");
  });

  it("lists every bill still to pay, part paid and overdue too, with what they add up to", () => {
    const due = row({ id: 1, number: "INV-801", status: "open", total: 25000, balance: 25000 });
    const late = row({ id: 2, number: "INV-802", status: "overdue", overdueDays: 302, total: 90000, balance: 30000 });
    const all = list({
      views: [{ key: "all", count: 3 }, { key: "unpaid", count: 2 }, { key: "open", count: 1 }, { key: "overdue", count: 1 }, { key: "paid", count: 1 }],
      total: 3,
      rows: [late, due, paid],
    });
    const text = draw("/purchases/bills?view=open", all, ["view=unpaid&page=1&perPage=50", list({ view: "unpaid", total: 2, rows: [late, due], owed: 55000 })]);
    // One To pay tab, the open bills inside it (not a second tab beside it).
    expect(text).toContain("All | 3 | To pay | 2 | Overdue | 1 | Paid | 1");
    expect(text).toContain("₱550.00 | still to pay on 2 bills");
    expect(text).toContain("INV-801");
    expect(text).toContain("INV-802");
    expect(text).not.toContain("R6-TEST-BILL-0001");
  });
});
