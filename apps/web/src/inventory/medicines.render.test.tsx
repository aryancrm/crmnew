// Dispatch's Medicines & stock is what the warehouse needs (29 Nov, the office pages' check: seven
// price columns): each medicine's batches on the shelf, their expiry and the warehouse they are in.
// Every other desk keeps the page with its prices.
import type { Catalogue, Me } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ME } from "../auth";
import { Medicines } from "./medicines";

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

const catalogue = {
  can: { stock: false, catalogue: false, price: false, purchase: false, cost: false },
  today: "2026-11-29",
  buyerTypes: [
    { key: "patient", label: "Patient" },
    { key: "hospital", label: "Hospital" },
  ],
  categories: [],
  rows: [],
} as unknown as Catalogue;

const report = {
  today: "2026-11-29",
  expiringDays: 90,
  can: { cost: false },
  warehouses: [{ id: 1, code: "MAIN", name: "Main warehouse" }],
  rows: [
    {
      medicineId: 7,
      medicine: "AnnaGet 1mg",
      code: "GM-1",
      sku: null,
      packSize: 30,
      batchId: 70,
      batchNo: "B-701",
      expiresOn: "2027-06-30",
      daysToExpiry: 213,
      state: "ok",
      warehouseId: 1,
      warehouse: "Main warehouse",
      receivedOn: "2026-10-01",
      vendor: null,
      received: 300,
      moved: 0,
      packed: 0,
      samples: 0,
      counted: 0,
      onShelf: 300,
      unitCost: null,
      value: null,
    },
  ],
  medicines: [{ medicineId: 7, medicine: "AnnaGet 1mg", code: "GM-1", sku: null, packSize: 30, sellable: 300, expired: 0, promised: 0, promisedOrders: 0, free: 300 }],
  totals: { rows: 1, batches: 1, medicines: 1, received: 300, moved: 0, packed: 0, samples: 0, counted: 0, onShelf: 300, expired: 0, soon: 0, promised: 0, free: 300, value: null, expiredValue: null, uncosted: null },
};

const draw = (role: "dispatch" | "management") => {
  const queries = new QueryClient();
  queries.setQueryData(ME, { id: 1, name: "Test Person", role, roleLabel: role } as unknown as Me);
  queries.setQueryData(["inventory", "catalogue"], catalogue);
  queries.setQueryData(["inventory", "stock-report", ""], report);
  return words(
    renderToString(
      <QueryClientProvider client={queries}>
        <MemoryRouter initialEntries={["/medicines"]}>
          <Medicines />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
};

describe("Medicines & stock", () => {
  it("shows Dispatch the shelf by batch: expiry and warehouse, no buyers' prices", () => {
    const text = draw("dispatch");
    expect(text).toMatch(/^Medicines & stock \| What is on the shelf, batch by batch/);
    expect(text).toContain("Batch | Expiry | Warehouse");
    expect(text).toContain("B-701");
    expect(text).toContain("Main warehouse");
    for (const gone of ["Patient", "Hospital", "Promo · offers", "Medicine not available"]) expect(text, gone).not.toContain(gone);
  });

  it("keeps the page with its prices for every other desk", () => {
    const text = draw("management");
    expect(text).toMatch(/^Medicines & stock \| What is in stock, what each buyer pays/);
    expect(text).toContain("Patient");
    expect(text).not.toContain("B-701");
  });
});
