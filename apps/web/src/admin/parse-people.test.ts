import { describe, expect, it } from "vitest";
import { parsePeople } from "./parse-people";

describe("people pasted into Add many", () => {
  it("reads Excel rows and typed lines, leaving the heading out", () => {
    expect(parsePeople("Name\tEmail\tMobile\tSeat\nAna Cruz\tana@example.com\t0917 555 0101\thos1\n\nBen Reyes, ben@example.com\n")).toEqual([
      { name: "Ana Cruz", email: "ana@example.com", phone: "0917 555 0101", seat: "hos1" },
      { name: "Ben Reyes", email: "ben@example.com", phone: "", seat: "" },
    ]);
  });
  it("takes a seat right after the email, and keeps a line with no email to be told so", () => {
    expect(parsePeople("Cara Lim, cara@example.com, fin2\nDan Go")).toEqual([
      { name: "Cara Lim", email: "cara@example.com", phone: "", seat: "fin2" },
      { name: "Dan Go", email: "", phone: "", seat: "" },
    ]);
  });
});
