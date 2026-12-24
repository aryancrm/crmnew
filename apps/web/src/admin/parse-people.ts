// The lines pasted into the Company chart's "Add many": from Excel (tabs) or typed (commas), name,
// email, mobile, the seat's login ID. A heading row is left out; the email is found wherever it is.

export type PastedPerson = { name: string; email: string; phone: string; seat: string };

export function parsePeople(text: string): PastedPerson[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => (line.includes("\t") ? line.split("\t") : line.split(/[,;]/)).map((cell) => cell.trim().replace(/^"(.*)"$/, "$1")))
    .filter((cells) => cells.some((cell) => cell.includes("@")) || !cells.some((cell) => /^e-?mail/i.test(cell)))
    .map((cells) => {
      const at = cells.findIndex((cell) => cell.includes("@"));
      if (at < 0) return { name: cells[0] ?? "", email: "", phone: cells[2] ?? "", seat: cells[3] ?? "" };
      // Everything before the email is the name ("Cruz, Ana" typed with a comma).
      const [phone = "", seat = ""] = cells.slice(at + 1);
      // "name, email, hos1": a seat's ID where the mobile would be.
      const isSeat = /^[a-z][a-z0-9]*(@.*)?$/i.test(phone);
      return { name: cells.slice(0, at).filter(Boolean).join(" "), email: cells[at] as string, phone: isSeat ? "" : phone, seat: isSeat && !seat ? phone : seat };
    });
}
