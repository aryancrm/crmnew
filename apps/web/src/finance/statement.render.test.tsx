// A customer's statement as it prints (29 Nov, R6: /customers/92368/statement read "Refund · Credit
// ₱422.52" for money kept as the customer's credit): each line says what it is, in its own words.
import type { Me, Statement } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ME } from "../auth";
import { StatementPage } from "./statement";

const statement: Statement = {
  company: { name: "2MG Inc.", address: "Las Piñas", phone: null, email: null, footer: null } as unknown as Statement["company"],
  customer: { id: 92368, code: "CUS-92368", name: "R6 test Credit patient", address: null, tin: null, terms: "Advance" },
  from: "2026-11-01",
  to: "2026-11-29",
  opening: 0,
  lines: [
    { day: "2026-11-29", kind: "invoice", what: "Invoice", ref: "2MG-SI-000058", note: "2MG-500084", debit: 105630, credit: 0, balance: 105630 },
    { day: "2026-11-29", kind: "payment", what: "Payment", ref: "2MG-SI-000058", note: "Bank transfer · R6 test slip 694", debit: 0, credit: 105630, balance: 0 },
    { day: "2026-11-29", kind: "payment", what: "Credit used", ref: "2MG-SI-000059", note: "kept from 2MG-SI-000058", debit: 0, credit: 42252, balance: -42252 },
    { day: "2026-11-29", kind: "refund", what: "Kept as credit", ref: "2MG-SI-000058", note: "used on 2MG-SI-000059", debit: 42252, credit: 0, balance: 0 },
  ],
  closing: 0,
  aging: { current: 0, d30: 0, d60: 0, older: 0 },
};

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

describe("a customer's statement", () => {
  it("says each line as it is: a credit kept, its use, never \"Refund · Credit\"", () => {
    const queries = new QueryClient();
    queries.setQueryData(ME, { id: 654, name: "Sarla Devi", role: "finance" } as unknown as Me);
    queries.setQueryData(["statement", "92368", "", ""], statement);
    const text = words(
      renderToString(
        <QueryClientProvider client={queries}>
          <MemoryRouter initialEntries={["/customers/92368/statement"]}>
            <Routes>
              <Route path="/customers/:id/statement" element={<StatementPage />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      ),
    );
    expect(text).toContain("Credit used | 2MG-SI-000059 | · kept from 2MG-SI-000058");
    expect(text).toContain("Kept as credit | 2MG-SI-000058 | · used on 2MG-SI-000059 | ₱422.52");
    expect(text).not.toContain("Refund");
  });
});
