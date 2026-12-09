import { describe, expect, it } from "vitest";
import { textFromWords } from "./engine";
import { poFromText } from "./po";

describe("a customer's PO number, from its read text", () => {
  it.each([
    ["PURCHASE ORDER\nPO No.: PO-2026-118842\nDate: December 9, 2026", "PO-2026-118842"],
    ["P.O. # 4500123 \n Supplier: 2MG", "4500123"],
    ["Purchase Order Number: 2026-0042", "2026-0042"],
    ["PO#88123 dated 12/09/2026", "88123"],
    ["Reference PO-202611-0091 attached", "PO-202611-0091"],
  ])("%s", (text, want) => expect(poFromText(text).poNumber).toBe(want));

  it("no number, nothing filled", () => {
    expect(poFromText("PURCHASE ORDER\nSupplier: 2MG Incorporated").poNumber).toBeNull();
  });
});

describe("the reader's words, back into lines", () => {
  it("keeps lines and a table's columns", () => {
    const w = (word: string, x1: number, y1: number) => ({ word, x1, y1, x2: x1 + word.length * 20, y2: y1 + 40, confidence: 95 });
    const text = textFromWords([
      { page: 1, width: 1000, height: 1000, words: [w("Amount", 700, 102), w("Qty", 50, 100), w("TOTAL", 50, 200), w("9,000.00", 700, 198)] },
      { page: 2, width: 1000, height: 1000, words: [w("Thank", 50, 50), w("you", 170, 51)] },
    ]);
    expect(text).toBe("Qty  Amount\nTOTAL  9,000.00\n\nThank you");
  });
});
