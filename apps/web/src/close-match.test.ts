import { describe, expect, it } from "vitest";
import { findIn, findRows, lettersApart } from "./close-match";

describe("a search that forgives one letter", () => {
  it("counts the letters between two words", () => {
    expect(lettersApart("cedric", "cendric")).toBe(1);
    expect(lettersApart("malaluan", "malauan")).toBe(1);
    expect(lettersApart("same", "same")).toBe(0);
  });

  it("finds Cendric when Cedric is typed, and by the start of the name", () => {
    expect(findIn("Cendric Angelo Gencianos staff8", "cedric")).toBe("close");
    expect(findIn("Cendric Angelo Gencianos staff8", "ced")).toBe("close");
    expect(findIn("Cendric Angelo Gencianos staff8", "cendric")).toBe("exact");
    expect(findIn("Cendric Angelo Gencianos staff8", "cedric gencianos")).toBe("close");
  });

  it("finds the HR Portal's spelling of the other four", () => {
    expect(findIn("Kindred Malauan", "malaluan")).toBe("close");
    expect(findIn("Paula Pentallana", "petallana")).toBe("close");
    expect(findIn("Emie Bacoron", "bacaron")).toBe("close");
    expect(findIn("Rommel Arcanghel", "arcangel")).toBe("close");
  });

  it("does not stretch short words or names far off", () => {
    expect(findIn("Aaron Manila", "ab")).toBeNull();
    expect(findIn("Aaron Manila", "cedric")).toBeNull();
  });

  it("puts the exact ones first", () => {
    const rows = ["Cendric Gencianos", "Cedric Santos"];
    expect(findRows(rows, "cedric", (one) => one)).toEqual(["Cedric Santos", "Cendric Gencianos"]);
  });
});
