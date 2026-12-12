// The new-customer form, all three systems together (12 Dec): a person's title, first and last
// name, a delivery address of its own and a business's contact person (getmeds-system); each
// Customer Type's own questions (ovio), kept by key, checked by their kind of answer; and the
// Admin's list of those questions (rename, require, hide, add), which a seller can't change.

import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { CustomerDetail, CustomerFieldList } from "../types";

const PASSWORD = "test-password-1";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};
const call = (who: string, path: string, body?: unknown) =>
  app.request(path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", cookie: cookies[who] as string },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const read = async <T>(who: string, path: string) => (await (await call(who, path)).json()) as T;

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["ryan", "sarla", "admin"]) {
    const response = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    cookies[name] = response.headers.get("set-cookie")?.split(";")[0] as string;
  }
});

describe("the customer form (12 Dec)", () => {
  it("keeps a person's name parts, a delivery address, a business's contact and the type's own answers", async () => {
    const patient = await call("ryan", "/api/customers", {
      kind: "patient",
      name: "Ms. Liza Ramos",
      title: "Ms.",
      firstName: "Liza",
      lastName: "Ramos",
      phone: "0917 300 1122",
      address: "12 Mabini St.",
      deliveryAddress: "Her daughter's house, 4 Rizal Ave.",
      profile: { gender: "Female", birthday: "1958-03-02" },
    });
    expect(patient.status).toBe(200);
    const { id } = (await patient.json()) as { id: number };
    const page = await read<CustomerDetail>("ryan", `/api/customers/${id}`);
    expect(page.customer).toMatchObject({
      name: "Ms. Liza Ramos",
      title: "Ms.",
      firstName: "Liza",
      lastName: "Ramos",
      deliveryAddress: "Her daughter's house, 4 Rizal Ave.",
      profile: { gender: "Female", birthday: "1958-03-02" },
    });

    // A doctor's own questions; a choice not on the list is refused, naming the field.
    const wrong = await call("ryan", "/api/customers", {
      kind: "doctor",
      name: "Dr. Ana Cruz",
      phone: "0917 300 2233",
      licenceNo: "0778899",
      profile: { department: "Astrology" },
    });
    expect(wrong.status).toBe(400);
    expect((await wrong.json()).error.field).toBe("profile.department");
    const doctor = await call("ryan", "/api/customers", {
      kind: "doctor",
      name: "Dr. Ana Cruz",
      phone: "0917 300 2233",
      licenceNo: "0778899",
      profile: { department: "Medical oncology", patients_per_day: "25", molecule_1: "Imatinib", cancer_patients: 9 },
    });
    expect(doctor.status).toBe(200);
    const doctorPage = await read<CustomerDetail>("ryan", `/api/customers/${((await doctor.json()) as { id: number }).id}`);
    // A hospital's question isn't kept on a doctor.
    expect(doctorPage.customer.profile).toEqual({ department: "Medical oncology", patients_per_day: 25, molecule_1: "Imatinib" });

    // A business's contact person.
    const store = await call("sarla", "/api/customers", {
      kind: "drugstore",
      name: "Botika ng Bayan Tarlac",
      phone: "0917 300 3344",
      contactName: "Joel Santos",
      contactRole: "Purchaser",
      contactPhone: "0918 111 2222",
      profile: { monthly_volume: 5000000 },
    });
    expect(store.status).toBe(200);
    const storePage = await read<CustomerDetail>("sarla", `/api/customers/${((await store.json()) as { id: number }).id}`);
    expect(storePage.customer).toMatchObject({ contactName: "Joel Santos", contactRole: "Purchaser", profile: { monthly_volume: 5000000 } });
  });

  it("lets the Admin add, require and hide a question; a seller only reads the list", async () => {
    const list = await read<CustomerFieldList>("ryan", "/api/customer-fields");
    expect(list.can.edit).toBe(false);
    expect(list.fields.find((field) => field.key === "philgeps")).toMatchObject({ kinds: ["government"], standard: true });
    expect((await call("ryan", "/api/customer-fields", { label: "Clinic hours", type: "text" })).status).toBe(403);

    const added = await call("admin", "/api/customer-fields", { label: "Clinic hours", type: "text", kinds: ["doctor"], required: true });
    expect(added.status).toBe(200);
    const fields = (await read<CustomerFieldList>("admin", "/api/customer-fields")).fields;
    const hours = fields.find((field) => field.key === "clinic_hours");
    expect(hours).toMatchObject({ label: "Clinic hours", required: true, standard: false });

    // Now asked of every new doctor.
    const missing = await call("ryan", "/api/customers", { kind: "doctor", name: "Dr. Ben Lim", phone: "0917 300 4455", licenceNo: "0661122", profile: {} });
    expect((await missing.json()).error.field).toBe("profile.clinic_hours");
    // Hidden: no longer asked.
    await call("admin", `/api/customer-fields/${hours?.id}`, { label: "Clinic hours", type: "text", kinds: ["doctor"], required: true, hidden: true });
    expect((await call("ryan", "/api/customers", { kind: "doctor", name: "Dr. Ben Lim", phone: "0917 300 4455", licenceNo: "0661122", profile: {} })).status).toBe(200);
    // A pick list needs two choices.
    expect((await (await call("admin", "/api/customer-fields", { label: "Shift", type: "choice", options: ["Day"] })).json()).error.field).toBe("options");
  });
});
