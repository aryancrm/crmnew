import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { type Database, openDatabase } from "../db/index";
import { migrate } from "../db/migrate";
import { seedDemo } from "../seed";
import type { OcrResult } from "../types";

const PASSWORD = "test-password-ocr";
let db: Database;
let app: ReturnType<typeof createApp>;
const cookies: Record<string, string> = {};

const req = (who: string, path: string, init?: RequestInit) =>
  app.request(path, { ...init, headers: { cookie: cookies[who] as string, ...(init?.headers ?? {}) } });

const postJson = (who: string, path: string, body: unknown) =>
  req(who, path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

beforeAll(async () => {
  db = openDatabase({ dir: "memory" });
  await migrate(db);
  await seedDemo(db, PASSWORD);
  app = createApp(db, { webUrl: "http://localhost:5180" });
  for (const name of ["fiona", "ryan"]) {
    const res = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `${name}@2mg.test`, password: PASSWORD }),
    });
    expect(res.status).toBe(200);
    cookies[name] = res.headers.get("set-cookie")?.split(";")[0] as string;
  }
  await postJson("fiona", "/api/books/bir/settings/seed-coa", { company: "2mg" });
});

describe("Smart OCR extraction and PH BIR/CRM grounding", () => {
  it("reports Free Local OCR status when no AI key is configured", async () => {
    const res = await req("fiona", "/api/ocr/status");
    expect(res.status).toBe(200);
    const status = (await res.json()) as { aiConfigured: boolean; provider: string; freeLocalAvailable: boolean };
    expect(status.freeLocalAvailable).toBe(true);
    expect(typeof status.aiConfigured).toBe("boolean");
  });

  it("matches vendor by TIN, ignores BIR printer ATP/OCN TINs, and flags Meralco partial VAT", async () => {
    const vRes = await postJson("fiona", "/api/books/vendors", {
      name: "Manila Electric Company (Meralco)",
      company: "Manila Electric Company",
      tin: "000-101-528-00000",
      country: "Philippines",
      currency: "PHP",
    });
    expect(vRes.status).toBe(200);

    const sampleMeralcoText = `
      MANILA ELECTRIC COMPANY
      VAT Reg TIN: 000-101-528-00000
      Bill No: MER-2026-8841
      Billing Date: 2026-11-18
      Due Date: 2026-12-05
      VATable Sales: 9,660.00
      12% VAT Amount: 840.00
      Total Amount Due: PHP 10,500.00
      BIR ATP No: OCN-12345 Printer TIN: 999-888-777-00000 Serial No: 001-500
    `;

    const res = await postJson("fiona", "/api/ocr/extract", { kind: "bill", text: sampleMeralcoText });
    expect(res.status).toBe(200);
    const out = (await res.json()) as OcrResult;
    expect(out.party.matchBy).toBe("tin");
    expect(out.party.name).toContain("Meralco");
    expect(out.docNumber).toBe("MER-2026-8841");
    expect(out.docDate).toBe("2026-11-18");
    expect(out.dueDate).toBe("2026-12-05");
    expect(out.totalCentavos).toBe(10500_00);
    expect(out.vatCentavos).toBe(840_00);
    expect(out.isPartialVat).toBe(true);
    expect(out.purchaseType).toBe("services");
    expect(out.lines[0]?.accountGuess).toBe("Utilities Expense");
  });

  it("extracts GCash / Bank payment slips and matches active money accounts", async () => {
    const slipText = `
      InstaPay Transfer Receipt
      Successfully Transferred to BDO Unibank
      Amount: PHP 12,450.00
      Date: 11/28/2026
      Reference No: INSTA99887766
    `;
    const res = await postJson("fiona", "/api/ocr/extract", { kind: "payment_slip", text: slipText });
    expect(res.status).toBe(200);
    const out = (await res.json()) as OcrResult;
    expect(out.reference).toBe("INSTA99887766");
    expect(out.docDate).toBe("2026-11-28");
    expect(out.totalCentavos).toBe(12450_00);
    expect(out.paymentMethod).toBe("bank");
    expect(out.moneyAccountGuess).toMatch(/BDO/i);
  });

  it("extracts BIR Form 2307 ATC codes and withheld tax amounts", async () => {
    const form2307 = `
      BIR Form No. 2307
      Certificate of Creditable Tax Withheld at Source
      ATC: WC158
      Income Payment: 50,000.00
      Tax Withheld: 500.00
      Date: 2026-11-25
      Reference No: 2307-2026-0041
    `;
    const res = await postJson("fiona", "/api/ocr/extract", { kind: "form_2307", text: form2307 });
    expect(res.status).toBe(200);
    const out = (await res.json()) as OcrResult;
    expect(out.atcCode).toBe("WC158");
    expect(out.ewtCentavos).toBe(500_00);
    expect(out.reference).toBe("2307-2026-0041");
  });

  it("extracts Guarantee Letter agency & approved amount for PAP / Finance", async () => {
    const glText = `
      PHILIPPINE CHARITY SWEEPSTAKES OFFICE (PCSO)
      GUARANTEE LETTER
      GL No: GL-2026-7712
      Date: 11/20/2026
      Patient: Juan Dela Cruz
      Approved Amount: PHP 25,000.00
    `;
    const res = await postJson("ryan", "/api/ocr/extract", { kind: "gl", text: glText });
    expect(res.status).toBe(200);
    const out = (await res.json()) as OcrResult;
    expect(out.glAgency).toBe("pcso");
    expect(out.docNumber).toBe("GL-2026-7712");
    expect(out.totalCentavos).toBe(25000_00);
    expect(out.docDate).toBe("2026-11-20");
  });

  it("extracts bank statement lines with inflows & outflows for /books/bankstatement", async () => {
    const stmt = `
      2026-11-05 INSTAPAY REF99123456 15,000.00 115,000.00
      2026-11-06 BANK CHARGE DEBIT MEMO -250.00 114,750.00
    `;
    const res = await postJson("fiona", "/api/ocr/extract", { kind: "bank_statement", text: stmt });
    expect(res.status).toBe(200);
    const out = (await res.json()) as OcrResult;
    expect(out.bankRows).toEqual([
      { date: "2026-11-05", description: "INSTAPAY REF99123456", reference: "REF99123456", amount: 15000_00 },
      { date: "2026-11-06", description: "BANK CHARGE DEBIT MEMO", reference: null, amount: -250_00 },
    ]);
  });
});
