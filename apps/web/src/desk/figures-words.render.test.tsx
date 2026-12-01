// Speed and Team figures say what each counts, so one isn't read as the other (29 Nov, R6: Speed's
// "Sarla 44 orders" at Finance beside Team figures' "43 let go to Dispatch, 7 held"): Team figures
// counts each time, an order held and then let go in both columns; a person's page says how many
// orders those times were on, the figure Speed gives them.
import type { DeskPerson, DeskReport, Me } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ME } from "../auth";
import { DeskPersonPage, doneWords } from "./person";
import { DeskReportPage } from "./report";

const finance = { id: 654, name: "Test Finance", email: null, title: "Finance Coach", role: "finance", roleLabel: "Finance", channel: null, business: null, divisions: [], reportsTo: null } as unknown as Me;
const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
const from = `${today.slice(0, 7)}-01`;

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

const figures = { id: 654, name: "Test Finance", hours: 0, given: 0, took: 0, done: 2, packed: 0, shipped: 0, sentBack: 0, held: 1, rejected: 0, medianMinutes: 0, late: 0, open: 0 };

const draw = (at: string, path: string, page: ReactNode, data: [readonly unknown[], unknown]) => {
  const queries = new QueryClient();
  queries.setQueryData(ME, finance);
  queries.setQueryData(data[0], data[1]);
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

describe("Team figures and Speed say what each counts (29 Nov, R6)", () => {
  it("Team figures counts each time, an order held then let go in both columns", () => {
    const report: DeskReport = { desk: "finance", from, to: today, limitMinutes: 540, people: [figures] };
    const text = draw("/desk/team?range=month", "/desk/team", <DeskReportPage />, [["desk", "finance", "report", from, today], report]);
    expect(text).toContain("What they did counts each time: an order held, then let go, is in Held and in Let go to Dispatch.");
  });

  it("a person's page says how many orders their moves were on", () => {
    const done = [
      { id: 701, code: "2MG-509701", customer: "Test One", total: 10563, outcome: "done", at: `${today}T03:00:00Z`, minutes: 1 },
      { id: 701, code: "2MG-509701", customer: "Test One", total: 10563, outcome: "held", at: `${today}T02:00:00Z`, minutes: 1 },
      { id: 702, code: "2MG-509702", customer: "Test Two", total: 10563, outcome: "done", at: `${today}T01:00:00Z`, minutes: 1 },
    ];
    const person = { desk: "finance", from, to: today, limitMinutes: 540, person: { id: 654, name: "Test Finance", title: "Finance Coach", startedAt: null }, figures, open: [], done } as unknown as DeskPerson;
    const text = draw("/desk/person/654?range=month", "/desk/person/:id", <DeskPersonPage />, [["desk", "finance", "person", 654, from, today], person]);
    expect(text).toContain("What they did · 3 times, on 2 orders");
    // Moved on once each: the one count.
    expect(doneWords([{ id: 1 }, { id: 2 }])).toBe("2");
  });
});
