import { describe, expect, it } from "vitest";
import { cleanName, glFromText, reliefIdFromText, rxFromText } from "./patient-papers";

describe("a patient's papers, from their read text", () => {
  it("a prescription: the patient and the doctor", () => {
    const rx = rxFromText(
      "ST. LUKE'S MEDICAL CENTER\nDr. Maria L. Santos\nInternal Medicine\nName: JUAN DELA CRUZ  Age: 67  Sex: M\nDate: 12/09/2026\nRx\nAmlodipine 5mg #30",
    );
    expect(rx).toEqual({ patientName: "Juan Dela Cruz", doctorName: "Maria L. Santos" });
    expect(rxFromText("JOSE P. RIZAL, M.D.\nPatient: Ana Reyes\nLosartan 50mg").doctorName).toBe("Jose P. Rizal");
    expect(rxFromText("Amoxicillin 500 mg\nTake 1 cap 3x a day")).toEqual({ patientName: null, doctorName: null });
  });

  it("a senior citizen's or PWD's ID: which, its number and the name", () => {
    expect(reliefIdFromText("OFFICE OF THE SENIOR CITIZENS AFFAIRS\nOSCA ID No.: 2026-00451\nName: LOURDES M. GARCIA\nDate of birth 1950")).toEqual({
      kind: "senior",
      idNo: "2026-00451",
      name: "Lourdes M. Garcia",
    });
    expect(reliefIdFromText("PERSONS WITH DISABILITY\nID No: 13-7404-000-0012345\nName PEDRO SANTOS").kind).toBe("pwd");
    expect(reliefIdFromText("Republic of the Philippines\n13-7404-000-0012345").idNo).toBe("13-7404-000-0012345");
    expect(reliefIdFromText("some card").idNo).toBeNull();
  });

  it("a guarantee letter: programme, number, amount and patient", () => {
    const gl = glFromText(
      "DEPARTMENT OF SOCIAL WELFARE AND DEVELOPMENT\nGL No.: DSWD-NCR-2026-11873\nThis is to guarantee the amount of PHP 25,450.00 for the medicines of\nPatient: MARIA CLARA IBARRA  Address: Manila\nPHP 1,000.00 processing",
    );
    expect(gl).toEqual({ program: "DSWD", number: "DSWD-NCR-2026-11873", amountPesos: "25450.00", patientName: "Maria Clara Ibarra" });
    expect(glFromText("PHILIPPINE CHARITY SWEEPSTAKES OFFICE\nControl No. 88123").program).toBe("PCSO");
    expect(glFromText("a letter").program).toBeNull();
  });

  it("names: two words at least, nothing after the name", () => {
    expect(cleanName("JUAN")).toBeNull();
    expect(cleanName("ANA MARIE O'NEIL-REYES  Age 40")).toBe("Ana Marie O'Neil-Reyes");
    expect(cleanName("Ana Reyes, Sex: F")).toBe("Ana Reyes");
  });
});
