// Sample customers for the practice copy (12 Dec, the developer: "create sample customers so I can
// see proper data"). Each sample seller adds a few customers of their own Division's kinds through
// the running app (http://localhost:5280), the way a person would, so who looks after them, their
// HQ and their review are set as for anyone. Some are whole, some lack their licence and papers,
// so the order form's "the customer's licence and papers" shows. Runs again without doubling: a
// customer already there is skipped.
//
// Run: pnpm --filter @2mg/api exec tsx scripts/sample-customers.ts   (the password is read from .env)

import { readFileSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:5280";
const env = readFileSync(new URL("../.env", import.meta.url), "utf8");
const password = (env.match(/^SEED_PASSWORD=(.*)$/m)?.[1] ?? "").trim().replace(/^["']|["']$/g, "");
if (!password) throw new Error("SEED_PASSWORD isn't in apps/api/.env");

type Customer = Record<string, unknown> & { kind: string; name: string; papers?: boolean };

const licence = (n: number, type: string) => ({
  tin: `${100 + n}-${200 + n}-${300 + n}-000`,
  licenceOwner: "Ma. Teresa Villanueva",
  licenceNo: `LTO-30000${n}`,
  ltoType: type,
  licenceIssued: "2025-03-01",
  licenceExpires: "2027-03-01",
});

// What each sample seller adds. Phones are kept apart per seller (a number is one customer).
const BY_SELLER: Record<string, (p: (n: number) => string) => Customer[]> = {
  "rx-office": (p) => [
    { kind: "patient", name: "Lorna Bautista", firstName: "Lorna", lastName: "Bautista", phone: p(1), city: "Quezon City", address: "12 Kamuning Rd, Quezon City", email: "lorna.bautista@gmail.com" },
    { kind: "patient", name: "Ramon Aquino", firstName: "Ramon", lastName: "Aquino", phone: p(2) },
    { kind: "doctor", name: "Dr. Cecilia Ramos", title: "Dr.", firstName: "Cecilia", lastName: "Ramos", phone: p(3), licenceNo: "0123401", specialty: "Medical Oncology", city: "Quezon City", address: "St. Luke's Medical Center, E. Rodriguez Sr. Ave" },
  ],
  rx: (p) => [
    { kind: "patient", name: "Edgardo Santos", firstName: "Edgardo", lastName: "Santos", phone: p(1), city: "Makati", address: "45 Jupiter St, Bel-Air, Makati" },
    { kind: "doctor", name: "Dr. Paolo Mendoza", title: "Dr.", firstName: "Paolo", lastName: "Mendoza", phone: p(2), licenceNo: "0123402", specialty: "Urology", city: "Makati" },
    { kind: "doctor", name: "Dra. Isabel Cruz", title: "Dra.", firstName: "Isabel", lastName: "Cruz", phone: p(3), licenceNo: "0123403" },
  ],
  "md-telesales-field": (p) => [
    { kind: "patient", name: "Nenita Flores", firstName: "Nenita", lastName: "Flores", phone: p(1), city: "Cebu City", address: "88 Osmeña Blvd, Cebu City" },
    { kind: "doctor", name: "Dr. Jose Lim", title: "Dr.", firstName: "Jose", lastName: "Lim", phone: p(2), licenceNo: "0123404", specialty: "Hematology", city: "Cebu City" },
  ],
  telesales: (p) => [
    { kind: "patient", name: "Arturo Dizon", firstName: "Arturo", lastName: "Dizon", phone: p(1), city: "Pasig", address: "Unit 5B, Ortigas Center, Pasig" },
    { kind: "doctor", name: "Dr. Grace Tan", title: "Dr.", firstName: "Grace", lastName: "Tan", phone: p(2), licenceNo: "0123405" },
  ],
  hospital: (p) => [
    { kind: "hospital", name: "Sample Metro General Hospital", phone: p(1), city: "Manila", address: "1100 Taft Ave, Manila", contactName: "Rowena Garcia", contactRole: "Purchasing head", contactPhone: p(9), ...licence(1, "Hospital"), papers: true },
    { kind: "hospital", name: "Sample Bayview Medical Center", phone: p(2), city: "Parañaque" },
    { kind: "doctor", name: "Dr. Antonio Reyes", title: "Dr.", firstName: "Antonio", lastName: "Reyes", phone: p(3), licenceNo: "0123406", specialty: "Surgery" },
  ],
  "hosp-office": (p) => [
    { kind: "hospital", name: "Sample Northpoint Hospital", phone: p(1), city: "Caloocan", address: "Rizal Ave Ext, Caloocan", ...licence(2, "Hospital") },
    { kind: "hospital", name: "Sample Lakeside Cancer Center", phone: p(2), city: "Calamba", contactName: "Dr. Liza Ocampo", contactRole: "Pharmacy head", contactPhone: p(9) },
  ],
  "telesales-office": (p) => [
    { kind: "hospital", name: "Sample Eastgate Hospital", phone: p(1), city: "Antipolo" },
    { kind: "doctor", name: "Dr. Miguel Navarro", title: "Dr.", firstName: "Miguel", lastName: "Navarro", phone: p(2), licenceNo: "0123407" },
  ],
  "telesales-field": (p) => [
    { kind: "hospital", name: "Sample Southridge Hospital", phone: p(1), city: "Batangas City", address: "P. Burgos St, Batangas City", ...licence(3, "Hospital"), papers: true },
  ],
  nbd: (p) => [
    { kind: "drugstore", name: "Sample Botica ng Bayan", phone: p(1), city: "Marikina", address: "Shoe Ave, Marikina", contactName: "Elmer Castro", contactRole: "Owner", contactPhone: p(9), ...licence(4, "Drugstore"), papers: true },
    { kind: "distributor", name: "Sample Luzon Pharma Distributors", phone: p(2), city: "Valenzuela" },
  ],
  crr: (p) => [{ kind: "drugstore", name: "Sample Farmacia Rosales", phone: p(1), city: "San Juan" }],
  "b2b-field": (p) => [
    { kind: "distributor", name: "Sample Visayas Med Supply", phone: p(1), city: "Iloilo City", address: "Iznart St, Iloilo City", ...licence(5, "Drug Distributor-Wholesaler") },
    { kind: "drugstore", name: "Sample Generika Corner", phone: p(2), city: "Bacolod" },
  ],
  "clidp-office": (p) => [
    { kind: "drugstore", name: "Sample Clinic Pharmacy Plus", phone: p(1), city: "Taguig", ...licence(6, "Drugstore"), papers: true },
  ],
  "clidp-field": (p) => [{ kind: "distributor", name: "Sample Mindanao Drug Hub", phone: p(1), city: "Davao City" }],
  "mt-office": (p) => [
    { kind: "drugstore", name: "Sample SuperMart Pharmacy", phone: p(1), city: "Mandaluyong", address: "EDSA corner Shaw Blvd", ...licence(7, "Drugstore"), papers: true },
  ],
  "mt-field": (p) => [{ kind: "drugstore", name: "Sample Family Mart Drugs", phone: p(1), city: "Las Piñas" }],
  bidding: (p) => [
    { kind: "government", name: "Sample Provincial Health Office of Laguna", phone: p(1), city: "Santa Cruz" },
    { kind: "hospital", name: "Sample District Hospital of Rizal", phone: p(2), city: "Tanay" },
  ],
  pap: (p) => [
    { kind: "patient", name: "Corazon Villanueva", firstName: "Corazon", lastName: "Villanueva", phone: p(1), city: "Manila", address: "Tondo, Manila" },
  ],
};

async function signIn(email: string): Promise<string | null> {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) return null;
  return (res.headers.getSetCookie?.() ?? []).map((one) => one.split(";")[0]).join("; ");
}

const PDF = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52, 10, 37, 37, 69, 79, 70, 10]);

async function main() {
  const domains = ["2mginc.com", "getmeds.ph"];
  let added = 0;
  for (const [d, domain] of domains.entries()) {
    console.log(`\n${domain}`);
    for (const [s, [key, make]] of Object.entries(BY_SELLER).entries()) {
      const email = `sample.${key}@${domain}`;
      const cookie = await signIn(email);
      if (!cookie) {
        console.log(`  can't sign in as ${email}`);
        continue;
      }
      // 09xx: one block of numbers per company and seller.
      const phone = (n: number) => `09${d + 5}${String(s).padStart(2, "0")} 55${String(n).padStart(1, "0")} ${String(1000 + s * 10 + n).slice(-4)}`;
      for (const { papers, ...customer } of make(phone)) {
        const res = await fetch(`${BASE}/api/customers`, {
          method: "POST",
          headers: { "content-type": "application/json", cookie },
          body: JSON.stringify(customer),
        });
        const body = (await res.json().catch(() => ({}))) as { id?: number; error?: { message?: string } };
        if (!res.ok) {
          console.log(`  skip  ${customer.name}: ${body.error?.message ?? res.status}`);
          continue;
        }
        added += 1;
        if (papers && body.id)
          for (const kind of ["bir_2303", "lto_permit", "business_permit"]) {
            const form = new FormData();
            form.set("kind", kind);
            form.set("file", new File([PDF], `${kind}.pdf`, { type: "application/pdf" }));
            await fetch(`${BASE}/api/customers/${body.id}/papers`, { method: "POST", headers: { cookie }, body: form });
          }
        console.log(`  adds  ${customer.name} (${customer.kind}) by ${email}${papers ? ", with its papers" : ""}`);
      }
    }
  }
  console.log(`\n${added} added.`);
}

void main();
