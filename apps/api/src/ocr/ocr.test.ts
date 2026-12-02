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

  it("itemizes multi-entry Petty Cash Vouchers with distinct expense accounts per line", async () => {
    await postJson("fiona", "/api/books/accounts", { name: "Meals and Entertainment", type: "expense" });
    await postJson("fiona", "/api/books/accounts", { name: "Travel Expense", type: "expense" });
    const pcv = `
      PETTY CASH VOUCHER
      Voucher No. 6541
      Date: 10/11/2026
      To: ABBY A.
      - NOTARIAL - 250
      - SNACKS FOR VISITOR - 2780.50
      - FOOD FOR VISITOR - 199 + 216   415.00
      - TOLL 40
      - TRANSPO - 397 + 405   802.00
      Total: 4,287.50
    `;
    const res = await postJson("fiona", "/api/ocr/extract", { kind: "expense", text: pcv });
    expect(res.status).toBe(200);
    const out = (await res.json()) as OcrResult;
    expect(out.docNumber).toBe("6541");
    expect(out.docDate).toBe("2026-10-11");
    expect(out.totalCentavos).toBe(4287_50);
    expect(out.lines.length).toBeGreaterThanOrEqual(5);
    const notarial = out.lines.find((l) => /NOTARIAL/i.test(l.description));
    const snackLine = out.lines.find((l) => /SNACKS/i.test(l.description));
    const tollLine = out.lines.find((l) => /TOLL/i.test(l.description));
    expect(notarial?.amountCentavos).toBe(250_00);
    expect(notarial?.accountGuess).toMatch(/Professional/i);
    expect(snackLine?.amountCentavos).toBe(2780_50);
    expect(snackLine?.accountGuess).toBe("Meals and Entertainment");
    expect(tollLine?.amountCentavos).toBe(40_00);
    expect(tollLine?.accountGuess).toBe("Travel Expense");
  });

  it("guards against duplicate vendor entries by normalized name and TIN", async () => {
    const mk = await postJson("fiona", "/api/books/vendors", {
      name: "DHL Express Philippines",
      company: "DHL Express (Philippines) Corp.",
      tin: "000-444-555-000",
      currency: "PHP",
    });
    expect(mk.status).toBe(200);

    // Corporate-suffix / punctuation variant should be caught as duplicate
    const dupName = await postJson("fiona", "/api/books/vendors", {
      name: "DHL Express Phils., Corp.",
      currency: "PHP",
    });
    expect(dupName.status).toBe(409);

    // Same 9-digit TIN with different branch/name should also be caught
    const dupTin = await postJson("fiona", "/api/books/vendors", {
      name: "Completely Different Courier",
      tin: "000-444-555-001",
      currency: "PHP",
    });
    expect(dupTin.status).toBe(409);

    const checkRes = await req("fiona", "/api/books/vendors/duplicates?name=DHL+Express&tin=000-444-555-000");
    expect(checkRes.status).toBe(200);
    const hits = (await checkRes.json()) as { id: number; name: string; reason: string }[];
    expect(hits.some((h) => h.name === "DHL Express Philippines")).toBe(true);
  });

  it("itemizes Loyverse/POS thermal receipts (ignores POS metadata, reads ₱ glyphs & qty×rate lines)", async () => {
    const posReceipt = `
      Casaroma Garden Restaurant
      Employee: Casaroma Garden
      POS: POS 2
      BICOL EXPRESS   P125.00
      1 x P125.00
      RICE            ?46.00
      2 x ?23.00
      TURON
      1 x B25.00
      LUMPIANG TOGUE  €20.00
      1 x €20.00
      Total           P216.00
      Cash            P500.00
      Change          P284.00
    `;
    const res = await postJson("fiona", "/api/ocr/extract", { kind: "bill", text: posReceipt });
    expect(res.status).toBe(200);
    const out = (await res.json()) as OcrResult;
    expect(out.party.name).toBe("Casaroma Garden Restaurant");
    expect(out.totalCentavos).toBe(216_00);
    expect(out.lines.map((l) => ({ desc: l.description, qty: l.qty, rate: l.rateCentavos, amt: l.amountCentavos }))).toEqual([
      { desc: "BICOL EXPRESS", qty: 1, rate: 125_00, amt: 125_00 },
      { desc: "RICE", qty: 2, rate: 23_00, amt: 46_00 },
      { desc: "TURON", qty: 1, rate: 25_00, amt: 25_00 },
      { desc: "LUMPIANG TOGUE", qty: 1, rate: 20_00, amt: 20_00 },
    ]);
    expect(out.lines.every((l) => l.accountGuess === "Meals and Entertainment")).toBe(true);
  });

  it("handles noisy real Tesseract thermal output with logo artifacts, missed decimals, and trailing paper bleed", async () => {
    const noisyThermal = `
      Vo NER
      d hee =, 0,
      .CASAROMA
      : GARDEN.
      Casaroma Garden Reslaurans
      Employee: Casaroma Garden -d
      POS POS 2
      AE se KFPHESS #12500
      | 1 x15 010 105f
      RICE £46.00 [54752
      2x P2300
      TURON £25.00 ||00
      1 x #2500
      LUMPIANG TOGUE £20.00
      1x #20.00 ENS
      Total #216.00 ...
      Cash #500.00 I
      Change QE BEOAT
    `;
    const res = await postJson("fiona", "/api/ocr/extract", { kind: "bill", text: noisyThermal });
    expect(res.status).toBe(200);
    const out = (await res.json()) as OcrResult;
    expect(out.party.name).toBe("Casaroma Garden Reslaurans");
    expect(out.totalCentavos).toBe(216_00);
    expect(out.lines.map((l) => ({ desc: l.description, qty: l.qty, rate: l.rateCentavos, amt: l.amountCentavos }))).toEqual([
      { desc: "AE se KFPHESS", qty: 1, rate: 125_00, amt: 125_00 },
      { desc: "RICE", qty: 2, rate: 23_00, amt: 46_00 },
      { desc: "TURON", qty: 1, rate: 25_00, amt: 25_00 },
      { desc: "LUMPIANG TOGUE", qty: 1, rate: 20_00, amt: 20_00 },
    ]);
  });
});
