// A customer's payments as their page lists them (29 Nov, R6: /customers/92369's ₱316.89 given back
// showed only in Activity): what went back to them is listed with the payments, each as it is (given
// back and how, or kept as their credit and where it was used), so the list adds up to their "Paid".
import type { CustomerPage } from "@2mg/api/types";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { Money } from "./customer";

const page = (over: Partial<CustomerPage>): CustomerPage =>
  ({
    invoices: [],
    payments: [],
    refunds: [],
    ...over,
  }) as unknown as CustomerPage;
const payment = (over: Partial<CustomerPage["payments"][number]>): CustomerPage["payments"][number] => ({
  id: 266, amount: 105630, method: "bank", methodLabel: "Bank transfer", reference: "R6 test slip 696", paidOn: "2026-11-29",
  invoiceId: 399, invoiceCode: "2MG-SI-000060", by: "Sarla Devi", ...over,
});
const back = (over: Partial<NonNullable<CustomerPage["refunds"]>[number]>): NonNullable<CustomerPage["refunds"]>[number] => ({
  id: 35, amount: 31689, method: "bank", kept: false, methodLabel: "Bank transfer", reference: "R6 test refund 0001", refundedOn: "2026-11-29",
  invoiceId: 399, invoiceCode: "2MG-SI-000060", by: "Sarla Devi", usedOn: null, ...over,
});
const words = (data: CustomerPage) =>
  renderToString(
    <MemoryRouter>
      <Money data={data} />
    </MemoryRouter>,
  )
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, "|")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .split("|")
    .map((one) => one.trim())
    .filter(Boolean)
    .join(" | ");

describe("a customer's payments and what went back to them", () => {
  it("lists money given back with the payments, after the money in of that day", () => {
    const text = words(page({ payments: [payment({})], refunds: [back({})] }));
    expect(text).toContain("Payments received · 1 · given back · 1");
    expect(text).toContain(
      "29 Nov 2026 | Given back · Bank transfer · R6 test refund 0001 | · by Sarla Devi | 2MG-SI-000060 | −₱316.89 | 29 Nov 2026 | Bank transfer · R6 test slip 696 | · by Sarla Devi | 2MG-SI-000060 | ₱1,056.30",
    );
  });

  it("says money kept as their credit for what it is, and where it was used", () => {
    const text = words(
      page({
        payments: [
          payment({ id: 298, amount: 42252, method: "credit", methodLabel: "Customer's credit", reference: "2MG-SI-000058", invoiceId: 398, invoiceCode: "2MG-SI-000059" }),
          payment({ id: 265, reference: "R6 test slip 694", invoiceId: 397, invoiceCode: "2MG-SI-000058" }),
        ],
        refunds: [back({ id: 34, amount: 42252, method: "credit", kept: true, methodLabel: "Kept as their credit", reference: null, invoiceId: 397, invoiceCode: "2MG-SI-000058", usedOn: "2MG-SI-000059" })],
      }),
    );
    expect(text).toContain("Payments received · 2 · kept as credit · 1");
    expect(text).toContain("Kept as credit · used on 2MG-SI-000059 | · by Sarla Devi | 2MG-SI-000058 | −₱422.52");
    expect(text).not.toContain("Given back");
  });

  it("is the payments alone when nothing went back", () => {
    const text = words(page({ payments: [payment({})] }));
    expect(text).toContain("Payments received · 1");
    expect(text).not.toContain("given back");
  });
});
