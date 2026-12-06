import { describe, expect, it } from "vitest";
import { crc32, makeZip } from "./zip";

describe("the ZIP made in the browser", () => {
  it("checks each file as every ZIP reader does", () => {
    expect(crc32(new TextEncoder().encode("hello"))).toBe(0x3610a686);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it("holds each file under its folder, as it was, and says where each starts", async () => {
    const files = [
      { name: "182581-DR JOSE FABELLA/Bid docs.pdf", bytes: new TextEncoder().encode("%PDF-1.7 first") },
      { name: "161030-WESTERN VISAYAS/Ñame.docx", bytes: new Uint8Array([1, 2, 3, 4, 5]) },
    ];
    const bytes = new Uint8Array(await makeZip(files).arrayBuffer());
    const view = new DataView(bytes.buffer);
    // The end record: two entries, and where the list of them starts.
    const end = bytes.length - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(2);
    let at = view.getUint32(end + 16, true);
    const decoder = new TextDecoder();
    for (const file of files) {
      expect(view.getUint32(at, true)).toBe(0x02014b50);
      const size = view.getUint32(at + 24, true);
      const nameLength = view.getUint16(at + 28, true);
      const local = view.getUint32(at + 42, true);
      expect(decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength))).toBe(file.name);
      expect(view.getUint32(at + 16, true)).toBe(crc32(file.bytes));
      // Its own header, then its bytes as they were.
      expect(view.getUint32(local, true)).toBe(0x04034b50);
      const start = local + 30 + view.getUint16(local + 26, true);
      expect([...bytes.subarray(start, start + size)]).toEqual([...file.bytes]);
      at += 46 + nameLength;
    }
  });
});
