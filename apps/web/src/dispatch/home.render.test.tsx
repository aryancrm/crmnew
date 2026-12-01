// Dispatch's Home as the page draws it (29 Nov, the office pages' check): titled by the stage open,
// as the menu's three links name them; each count said once, on the stages (no boxes over them
// saying the same); a guarantee letter its own way on the "Paid by" chips, out of "On terms".
import type { DispatchBoard, DispatchCard, Me } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ME } from "../auth";
import { DispatchHome, wayOf, whatGoes } from "./home";

const pay = (over: Partial<NonNullable<DispatchCard["pay"]>>): DispatchCard["pay"] => ({
  terms: "days",
  days: 30,
  payBy: null,
  total: 10_000,
  balance: 10_000,
  paid: false,
  dueOn: null,
  letter: null,
  ...over,
});

const card = (id: number, over: Partial<DispatchCard>): DispatchCard => ({
  id,
  code: `2MG-5000${id}`,
  customerId: id,
  customer: `Customer ${id}`,
  customerKind: "patient",
  medrep: "Test Seller",
  address: "12 Test Street, Makati",
  receiver: null,
  receiverPhone: null,
  expectedOn: null,
  warehouse: "Main",
  note: null,
  status: "ready_for_dispatch",
  pieces: 1,
  items: [{ name: "AnnaGet 1mg", qty: 1, packSize: 1, unit: null, free: false, cold: false }],
  picks: [],
  papers: [],
  method: null,
  courier: null,
  tracking: null,
  rider: null,
  shippedAt: null,
  stepSince: "2026-11-29T01:00:00Z",
  dispatchBy: null,
  dispatchById: null,
  cameBack: false,
  cameBackCount: 0,
  cameBackReason: null,
  receivedBy: null,
  deliveredAt: null,
  deliveredOn: null,
  collect: null,
  pay: pay({}),
  cod: null,
  ...over,
});

const board: DispatchBoard = {
  today: "2026-11-29",
  counts: { toPack: 3, toShip: 0, road: 0, delivered: 2, done: 5, held: 1, coming: 0 },
  toPack: [
    card(1, { pay: pay({ terms: "cod" }) }),
    card(2, { pay: pay({ letter: "pcso" }) }),
    card(3, { pay: pay({}) }),
  ],
  toShip: [],
  road: [],
  delivered: [],
  done: [],
  doneDays: 30,
  can: { work: true },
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

const draw = (at: string) => {
  const queries = new QueryClient();
  queries.setQueryData(ME, { id: 656, name: "Test Dispatch", role: "dispatch", roleLabel: "Dispatch" } as unknown as Me);
  queries.setQueryData(["dispatch", "board"], board);
  return words(
    renderToString(
      <QueryClientProvider client={queries}>
        <MemoryRouter initialEntries={[at]}>
          <DispatchHome />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
};

describe("Dispatch's Home", () => {
  it("is titled by the stage open, as the menu names it", () => {
    expect(draw("/")).toMatch(/^[A-Za-z]+, [A-Za-z]+ \d+ \| To pack & ship \| Every order/);
    expect(draw("/?tab=road")).toMatch(/^[A-Za-z]+, [A-Za-z]+ \d+ \| On the road \| Every order/);
    expect(draw("/?tab=done")).toMatch(/^[A-Za-z]+, [A-Za-z]+ \d+ \| Delivered \| Every order/);
    expect(draw("/")).not.toContain("Dispatch desk");
  });

  it("says each count once, on the stages, with today's deliveries on Delivered", () => {
    const text = draw("/");
    expect(text).toContain("To pack & ship | 3 | Came for dispatch");
    expect(text).toContain("Delivered | 5 | The last 30 days · 2 today");
    // No boxes over the stages saying them again (On hold has its own menu link).
    for (const gone of ["approved and invoiced", "packed, waiting for the courier", "held with a reason", "delivered today"])
      expect(text).not.toContain(gone);
  });

  it("names the free pieces beside the paid ones, so the line adds up to the pieces (29 Nov, R5)", () => {
    // 2MG-500081 on the copy read "AnnaGet 1mg × 130 · 260 pieces".
    expect(
      whatGoes([
        { name: "AnnaGet 1mg", qty: 130, packSize: 1, unit: null, free: false, cold: false },
        { name: "AnnaGet 1mg", qty: 130, packSize: 1, unit: null, free: true, cold: false },
      ]),
    ).toEqual(["AnnaGet 1mg × 130 + 130 free"]);
    expect(
      whatGoes([
        { name: "AnnaGet 1mg", qty: 20, packSize: 1, unit: null, free: false, cold: false },
        { name: "Testmed 5mg", qty: 10, packSize: 1, unit: null, free: true, cold: false },
      ]),
    ).toEqual(["AnnaGet 1mg × 20", "Testmed 5mg × 10 free"]);
    const queries = new QueryClient();
    queries.setQueryData(ME, { id: 656, name: "Test Dispatch", role: "dispatch", roleLabel: "Dispatch" } as unknown as Me);
    queries.setQueryData(["dispatch", "board"], {
      ...board,
      counts: { ...board.counts, toPack: 1 },
      toPack: [
        card(81, {
          pieces: 260,
          items: [
            { name: "AnnaGet 1mg", qty: 130, packSize: 1, unit: null, free: false, cold: false },
            { name: "AnnaGet 1mg", qty: 130, packSize: 1, unit: null, free: true, cold: false },
          ],
        }),
      ],
    });
    const text = words(
      renderToString(
        <QueryClientProvider client={queries}>
          <MemoryRouter initialEntries={["/"]}>
            <DispatchHome />
          </MemoryRouter>
        </QueryClientProvider>,
      ),
    );
    expect(text).toContain("AnnaGet 1mg × 130 + 130 free | 260 pieces · from Main");
  });

  it("puts a guarantee letter on its own chip, out of On terms, and says it on its row", () => {
    const text = draw("/");
    expect(text).toContain("Paid by | All | 3 | Cash on delivery | 1 | Prepaid | 0 | Guarantee letter | 1 | On terms | 1");
    expect(text).toContain("Guarantee letter · PCSO");
    expect(wayOf({ pay: pay({ letter: "", terms: "cod" }) })).toBe("letter");
    expect(wayOf({ pay: pay({}) })).toBe("days");
    expect(wayOf({ pay: null })).toBeNull();
  });
});
