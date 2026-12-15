// The visit picker when the doctor isn't on the list (Aryan, 29 Nov, as a MedRep on a phone: he
// typed a doctor who wasn't there and "Pick whom to visit" could go no further). The picker offers
// "Add new doctor «typed name»" right there, with an empty list too; the short form asks the name,
// the PRC licence number (it can't be left blank: every doctor is known by it), the clinic or
// hospital and the town, and says Management checks the new doctor as every new customer.
import type { ClientList } from "@2mg/api/mr";
import type { Me } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ME } from "../auth";
import { looksLikePrc, NewDoctorForm } from "./new-doctor";
import { AddVisitsDialog, PickNone } from "./plan";

const marwin = {
  id: 603,
  name: "Marwin Dy",
  email: null,
  title: "Rx CHC",
  role: "medrep",
  roleLabel: "MedRep",
  channel: { code: "RX", name: "Doctors", division: null },
  business: "RX",
  divisions: ["RX Business"],
  reportsTo: null,
  works: "field",
} as unknown as Me;

const draw = (node: ReactNode, data: [readonly unknown[], unknown][] = []) => {
  const queries = new QueryClient();
  queries.setQueryData(ME, marwin);
  for (const [key, value] of data) queries.setQueryData(key, value);
  return renderToString(
    <QueryClientProvider client={queries}>
      <MemoryRouter initialEntries={["/field"]}>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
};

/** The page's words in order, each piece of text apart. */
const words = (html: string) =>
  html
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, "|")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .split("|")
    .map((one) => one.trim())
    .filter(Boolean)
    .join(" | ");

describe("the visit picker with no doctor found", () => {
  it("offers a new doctor with an empty list too", () => {
    const empty: ClientList["rows"] = [];
    const html = draw(<AddVisitsDialog day="2026-11-30" today thenOpen onClose={() => {}} />, [
      [["mr", "pick", "doctor", "", ""], empty],
      [["mr", "cities"], { cities: [] }],
    ]);
    const text = words(html);
    expect(text).toContain("Whom are you going to see?");
    expect(text).toContain("None of yours here yet. | Add a new doctor");
    // The search finds a doctor by his PRC too (the API does), and says so.
    expect(html).toContain('placeholder="Search by name, code or PRC"');
  });

  it("offers the typed name as a new doctor when nobody by it is found", () => {
    const text = words(draw(<ul><PickNone q="Dr. Juan Santos " cities={[]} kind="doctor" onAnyTown={() => {}} onNewDoctor={() => {}} /></ul>));
    expect(text).toBe('No one of yours named "Dr. Juan Santos" here. | Add new doctor «Dr. Juan Santos»');
  });

  it("first looks in any town when a town narrows the list, and the new doctor stays offered", () => {
    const text = words(draw(<ul><PickNone q="" cities={["Manila"]} kind="doctor" onAnyTown={() => {}} onNewDoctor={() => {}} /></ul>));
    expect(text).toBe("None of yours in Manila. | Look in any town | Add a new doctor");
  });

  it("offers no new doctor on the hospitals' or KBLs' list (a hospital comes with its papers)", () => {
    const text = words(draw(<ul><PickNone q="St. Luke" cities={[]} kind="hospital" onAnyTown={() => {}} onNewDoctor={() => {}} /></ul>));
    expect(text).toBe('No one of yours named "St. Luke" here.');
  });
});

describe("the new doctor's short form", () => {
  it("asks the name, the PRC number (not left blank), the clinic or hospital and the town", () => {
    const html = draw(<NewDoctorForm typed="Dr. Juan Santos" town="Manila" towns={["Manila", "Malate"]} onAdded={() => {}} onBack={() => {}} />);
    const text = words(html);
    expect(text).toContain("New doctor | Saved as your new customer and picked for this visit. Management checks the doctor, as every new customer.");
    expect(text).toContain("Name *");
    expect(html).toContain('value="Dr. Juan Santos"');
    expect(text).toContain("PRC licence no. *");
    expect(text).toContain("so it can't be left blank");
    expect(text).toContain("Clinic or hospital");
    expect(text).toMatch(/Town \| .*\| Manila \|/);
    expect(text).toContain("Add the doctor | Back to the list");
  });

  it("puts a PRC number typed in the picker's search in the PRC field, not the name", () => {
    expect(looksLikePrc("0991234")).toBe(true);
    expect(looksLikePrc("Dr. Santos")).toBe(false);
    const html = draw(<NewDoctorForm typed="0991234" onAdded={() => {}} onBack={() => {}} />);
    expect(html).toMatch(/aria-label="The doctor&#x27;s name"[^>]*value=""|value=""[^>]*aria-label="The doctor&#x27;s name"/);
    expect(html).toMatch(/value="0991234"/);
  });
});
