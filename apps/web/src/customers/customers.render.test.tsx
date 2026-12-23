// The customers list as the page draws it (29 Nov, the full check): titled as the menu names it, "of
// 1 customer", a head's own customer under him ("Javed Shaikh · own line", not "Nobody yet"), and the
// By MedRep row in a box of its own that never makes the page wider than the screen.
import type { CustomerList, CustomerRow, Me } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ME } from "../auth";
import { Customers, doctorLine } from "./customers";

const person = (over: Partial<Me>): Me =>
  ({ id: 9, name: "Test Person", email: null, title: "", role: "medrep", roleLabel: "", channel: null, business: null, divisions: [], reportsTo: null, ...over }) as unknown as Me;

const row = (over: Partial<CustomerRow>): CustomerRow => ({
  id: 92300,
  code: "CUS-92300",
  kind: "patient",
  name: "Own Line Patient",
  phone: "0917 000 4411",
  city: "Quezon City",
  area: null,
  hq: null,
  medrep: null,
  prc: null,
  specialty: null,
  worksAt: null,
  review: "to_review",
  manager: null,
  deskOwner: null,
  ownLine: null,
  orders: 0,
  sent: 0,
  lastOrderAt: null,
  owed: 0,
  overdue: 0,
  creditLimit: null,
  ...over,
});

const list = (rows: CustomerRow[]): CustomerList => ({
  can: { add: true, manage: true, credit: true, money: true },
  kinds: [
    { key: "hospital", label: "Hospital", plural: "Hospitals" },
    { key: "doctor", label: "Doctor", plural: "Doctors" },
    { key: "patient", label: "Patient", plural: "Patients" },
  ],
  counts: { patient: rows.length },
  total: rows.length,
  page: 1,
  pageSize: 50,
  rows,
  byRep: [
    { id: 563, name: "Javed Shaikh", channel: "RX Business", area: null, count: 1 },
    { id: 611, name: "Rachelle Upao", channel: "MD Telesales", area: "B2C | Rachelle Upao", count: 0 },
  ],
  unassigned: 0,
  summary: { all: rows.length, toCheck: rows.length, orderedThisMonth: 0, neverOrdered: rows.length },
});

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

const draw = (me: Me, data: CustomerList) => {
  const queries = new QueryClient();
  queries.setQueryData(ME, me);
  queries.setQueryData(["customers", "list", "", "", 1, false, "", "", "", "", ""], data);
  return renderToString(
    <QueryClientProvider client={queries}>
      <MemoryRouter initialEntries={["/customers"]}>
        <Customers />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe("the customers list", () => {
  it("is titled as the Online desk's menu names it, and says one customer", () => {
    const desk = person({ role: "online", roleLabel: "Online desk", title: "Online desk", channel: { code: "ONLINE", name: "Online", division: null } });
    const text = words(draw(desk, list([row({ deskOwner: "Rachelle Upao", review: "ok" })])));
    expect(text).toContain("All patients | 1 customer");
    expect(text).toContain("Ordered this month | 0 | of 1 customer");
    expect(text).not.toContain("1 customers");
  });

  it("names a head's own customer under him, and keeps the By MedRep row in its own box", () => {
    const management = person({ role: "management", roleLabel: "Management", title: "Operations management" });
    const html = draw(management, list([row({ ownLine: "Javed Shaikh" })]));
    const text = words(html);
    expect(text).toContain("Under | Javed Shaikh | · own line");
    expect(text).not.toContain("Nobody yet");
    // The strip's box may shrink to the screen, and its chips wrap on a wide screen.
    expect(html).toMatch(/class="min-w-0 basis-full[^"]*sm:\[&amp;_fieldset&gt;div\]:flex-wrap"/);
  });
});

/** The office's whole list: every kind (a drugstore too), 12 of 39 still to check. */
const officeList = (over: Partial<CustomerList>): CustomerList => ({
  ...list([row({ kind: "doctor", name: "Dr. Sent Patients", sent: 2, orders: 0, review: "ok" })]),
  kinds: [
    { key: "hospital", label: "Hospital", plural: "Hospitals" },
    { key: "doctor", label: "Doctor", plural: "Doctors" },
    { key: "patient", label: "Patient", plural: "Patients" },
    { key: "drugstore", label: "Drugstore", plural: "Drugstores" },
  ],
  counts: { hospital: 2, doctor: 11, patient: 25, drugstore: 1 },
  summary: { all: 39, toCheck: 12, orderedThisMonth: 33, neverOrdered: 5 },
  ...over,
});

describe("Management's customers (29 Nov, the office pages' check)", () => {
  const management = person({ role: "management", roleLabel: "Management", title: "Operations management" });

  it("is titled All customers as the menu names it, its box names every kind, and a doctor's card says what it counts", () => {
    const text = words(draw(management, officeList({})));
    expect(text).toMatch(/^All customers \|/);
    expect(text).toContain("Customers | 39 | 2 hospitals · 11 doctors · 25 patients · 1 drugstore");
    expect(text).toContain("+2 orders from patients he sent");
    expect(text).not.toContain("by a patient");
    // The sellers' strip says sellers: it holds the Online desk, PAP and the heads too.
    expect(text).toContain("Every seller");
    expect(text).not.toContain("Every MedRep");
  });

  it("counts the list shown on Customers to check's kind tabs, and says one true sentence", () => {
    const queries = new QueryClient();
    queries.setQueryData(ME, management);
    queries.setQueryData(
      ["customers", "list", "", "", 1, true, "", "", "", "", ""],
      officeList({ checkCounts: { hospital: 2, doctor: 3, patient: 6, drugstore: 1 }, total: 12 }),
    );
    const text = words(
      renderToString(
        <QueryClientProvider client={queries}>
          <MemoryRouter initialEntries={["/customers?review=1"]}>
            <Customers />
          </MemoryRouter>
        </QueryClientProvider>,
      ),
    );
    expect(text).toContain("All | 12 | Hospitals | 2 | Doctors | 3 | Patients | 6 | Drugstores | 1");
    expect(text).toContain("Customers a seller added, of every kind. Their orders go through meanwhile");
    // The box over the list still counts every customer, apart.
    expect(text).toContain("Customers | 39 |");
  });
});

describe("a patient's doctor in words (30 Nov)", () => {
  it("says who sent or dispensed to them, Dr. once, or that there is no doctor yet", () => {
    expect(doctorLine({ id: 4, name: "Dr. Ana Cruz", way: "referral" })).toBe("Referred by Dr. Ana Cruz");
    expect(doctorLine({ id: null, name: "Ana Zoho", way: "dispense" })).toBe("Dispensed by Dr. Ana Zoho");
    expect(doctorLine({ id: 5, name: "Ben Uy", way: null })).toBe("Dr. Ben Uy");
    expect(doctorLine(null)).toBe("No doctor yet");
  });
});
