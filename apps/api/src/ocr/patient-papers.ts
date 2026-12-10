// What a patient's papers say, found in their read text (PLAN 44): the order form fills its fields
// from a prescription, a senior citizen's or PWD's ID and a guarantee letter, and the MedRep checks
// them. Only what is clearly there is taken; anything unsure is left for the MedRep to type. No
// database here, so the web app uses it too.

/** Words that end a name on a form line ("Name: JUAN DELA CRUZ  Age: 67"). */
const AFTER_NAME = /\s{2,}|\b(?:age|sex|gender|date|address|addr|birth|b-?day|dob|tel|contact|no\.?|id|signature|diagnosis|dx)\b/i;

/** A name as found: its own words only, at least two of them, in the paper's capitals made readable. */
export function cleanName(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let name = raw.split(AFTER_NAME)[0] ?? "";
  name = name.replace(/[^A-Za-zÑñ.,' -]/g, " ").replace(/\s+/g, " ").replace(/^[ ,.'-]+|[ ,'-]+$/g, "").trim();
  const words = name.split(" ").filter((word) => /[A-Za-zÑñ]{2,}/.test(word));
  if (words.length < 2 || name.length > 60) return null;
  // ALL CAPITALS on the paper reads as a name: "JUAN DELA CRUZ" → "Juan Dela Cruz".
  if (name === name.toUpperCase())
    name = name.toLowerCase().replace(/(^|[\s'-])([a-zñ])/g, (_all, edge: string, letter: string) => edge + letter.toUpperCase());
  return name;
}

const firstMatch = (text: string, rules: RegExp[]): string | null => {
  for (const rule of rules) {
    const found = rule.exec(text)?.[1];
    if (found?.trim()) return found.trim();
  }
  return null;
};

/** A prescription: the patient's name and the doctor's. */
export function rxFromText(text: string): { patientName: string | null; doctorName: string | null } {
  const patientName = cleanName(
    firstMatch(text, [
      /(?:patient(?:'s)?\s*name|name\s*of\s*(?:the\s*)?patient|patient)\s*[:;.-]\s*([^\n]+)/i,
      /^\s*name\s*[:;.-]\s*([^\n]+)/im,
    ]),
  );
  const doctor =
    firstMatch(text, [
      /\b(?:Dr|Dra)\.?[ \t]+([A-Z][A-Za-zÑñ.'-]+(?:[ \t]+[A-Z][A-Za-zÑñ.'-]*){1,4})/,
      /^[ \t]*([A-Z][A-Za-zÑñ.' -]{4,50}?),?[ \t]+M\.?[ \t]?D\.?(?=[\s,]|$)/m,
    ]) ?? null;
  const doctorName = cleanName(doctor?.replace(/,?\s*M\.?\s?D\.?.*$/i, ""));
  return { patientName, doctorName };
}

/** A senior citizen's (OSCA) or PWD's ID: which it is, its number and the name on it. */
export function reliefIdFromText(text: string): { kind: "senior" | "pwd" | null; idNo: string | null; name: string | null } {
  const kind = /\b(?:senior\s+citizen|OSCA)\b/i.test(text)
    ? "senior"
    : /\b(?:PWD|persons?\s+with\s+disabilit(?:y|ies))\b/i.test(text)
      ? "pwd"
      : null;
  const idNo =
    firstMatch(text, [
      /\b(?:OSCA\s*)?(?:PWD\s*)?(?:ID|I\.D\.|CONTROL|REF(?:ERENCE)?)\s*(?:NO\.?|NUMBER|#)\s*[:#.\-]?\s*([A-Z0-9][A-Z0-9\-/]{3,24})/i,
      /\b(\d{2}-\d{4}-\d{3}-\d{7})\b/, // the national PWD ID's pattern
    ])?.toUpperCase() ?? null;
  const name = cleanName(firstMatch(text, [/\bname\s*[:;.-]?\s*([^\n]+)/i]));
  return { kind, idNo: idNo && /\d/.test(idNo) ? idNo : null, name };
}

const PROGRAMS: [RegExp, string][] = [
  [/\bDSWD\b|social\s+welfare/i, "DSWD"],
  [/\bPCSO\b|charity\s+sweepstakes/i, "PCSO"],
  [/office\s+of\s+the\s+president|\bOP\b|malaca[nñ]ang/i, "Office of the President"],
];

/** A guarantee letter: the agency's programme, its number, the amount and the patient's name. */
export function glFromText(text: string): {
  program: string | null;
  number: string | null;
  amountPesos: string | null;
  patientName: string | null;
} {
  const program = PROGRAMS.find(([rule]) => rule.test(text))?.[1] ?? null;
  const number =
    firstMatch(text, [
      /\b(?:GL|guarantee\s+letter|control|reference|ref|tracking)\s*(?:NO\.?|NUMBER|#)\s*[:#.\-]?\s*([A-Z0-9][A-Z0-9\-/]{2,30})/i,
    ])?.toUpperCase() ?? null;
  // The amount the agency pays: written after "amount" or "the sum of", else the largest peso figure.
  const amounts = [...text.matchAll(/(?:amount(?:\s+of)?|sum\s+of|PHP|₱|\bP)\s*[:\-]?\s*(?:PHP|₱|P)?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})|\d+\.\d{2})/gi)]
    .map((match) => Number(match[1]!.replace(/,/g, "")))
    .filter((value) => value > 0);
  const amountPesos = amounts.length ? Math.max(...amounts).toFixed(2) : null;
  const patientName = cleanName(
    firstMatch(text, [
      /(?:patient|beneficiary|client)(?:'s)?\s*(?:name)?\s*[:;.-]\s*([^\n]+)/i,
      /in\s+favou?r\s+of\s+([^\n,]+)/i,
    ]),
  );
  return { program, number: number && /\d/.test(number) ? number : null, amountPesos, patientName };
}
