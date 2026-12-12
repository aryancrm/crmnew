import type { InputHTMLAttributes } from "react";

/**
 * A phone number with its country (12 Dec, the developer: "all phone numbers should have the
 * country picker for accurate numbering"). A Philippine number is kept the way it always was
 * ("0917 123 4567", "(02) 8825 5236"), so every number already on file still finds its person;
 * another country's is kept as "+65 9123 4567".
 */
type Country = { code: string; name: string; dial: string; groups: number[]; example: string };

export const COUNTRIES: Country[] = [
  { code: "PH", name: "Philippines", dial: "63", groups: [3, 3, 4], example: "917 123 4567" },
  // One +1 for both: their numbers are written the same way.
  { code: "US", name: "United States / Canada", dial: "1", groups: [3, 3, 4], example: "201 555 0123" },
  { code: "GB", name: "United Kingdom", dial: "44", groups: [4, 6], example: "7400 123456" },
  { code: "AU", name: "Australia", dial: "61", groups: [3, 3, 3], example: "412 345 678" },
  { code: "NZ", name: "New Zealand", dial: "64", groups: [2, 3, 4], example: "21 123 4567" },
  { code: "SG", name: "Singapore", dial: "65", groups: [4, 4], example: "8123 4567" },
  { code: "MY", name: "Malaysia", dial: "60", groups: [2, 3, 4], example: "12 345 6789" },
  { code: "ID", name: "Indonesia", dial: "62", groups: [3, 4, 4], example: "812 3456 7890" },
  { code: "TH", name: "Thailand", dial: "66", groups: [2, 3, 4], example: "81 234 5678" },
  { code: "VN", name: "Vietnam", dial: "84", groups: [2, 3, 4], example: "91 234 5678" },
  { code: "HK", name: "Hong Kong", dial: "852", groups: [4, 4], example: "5123 4567" },
  { code: "TW", name: "Taiwan", dial: "886", groups: [3, 3, 3], example: "912 345 678" },
  { code: "CN", name: "China", dial: "86", groups: [3, 4, 4], example: "131 2345 6789" },
  { code: "JP", name: "Japan", dial: "81", groups: [2, 4, 4], example: "90 1234 5678" },
  { code: "KR", name: "South Korea", dial: "82", groups: [2, 4, 4], example: "10 1234 5678" },
  { code: "IN", name: "India", dial: "91", groups: [5, 5], example: "81234 56789" },
  { code: "AE", name: "United Arab Emirates", dial: "971", groups: [2, 3, 4], example: "50 123 4567" },
  { code: "SA", name: "Saudi Arabia", dial: "966", groups: [2, 3, 4], example: "51 234 5678" },
  { code: "QA", name: "Qatar", dial: "974", groups: [4, 4], example: "3312 3456" },
  { code: "KW", name: "Kuwait", dial: "965", groups: [4, 4], example: "5001 2345" },
  { code: "BH", name: "Bahrain", dial: "973", groups: [4, 4], example: "3600 1234" },
  { code: "OM", name: "Oman", dial: "968", groups: [4, 4], example: "9212 3456" },
  { code: "DE", name: "Germany", dial: "49", groups: [3, 4, 4], example: "151 2345 6789" },
  { code: "FR", name: "France", dial: "33", groups: [1, 2, 2, 2, 2], example: "6 12 34 56 78" },
  { code: "IT", name: "Italy", dial: "39", groups: [3, 3, 4], example: "312 345 6789" },
  { code: "ES", name: "Spain", dial: "34", groups: [3, 3, 3], example: "612 345 678" },
];

const PH = COUNTRIES[0]!;
const MAX_DIGITS = 14;

function group(digits: string, groups: number[]): string {
  const parts: string[] = [];
  let at = 0;
  for (const size of groups) {
    if (at >= digits.length) break;
    parts.push(digits.slice(at, at + size));
    at += size;
  }
  if (at < digits.length) parts.push(digits.slice(at));
  return parts.join(" ");
}

/** A stored number read back: its country and the digits after the country code. */
export function readPhone(value: string, fallback: string = PH.code): { country: Country; digits: string } {
  const text = value.trim();
  if (text.startsWith("+")) {
    const all = text.replace(/\D/g, "");
    // The longest country code that fits ("+852" before "+8…"); +1 stays with the country picked.
    const found = [...COUNTRIES]
      .filter((one) => all.startsWith(one.dial))
      .sort((a, b) => b.dial.length - a.dial.length || (a.code === fallback ? -1 : 1))[0];
    if (found) return { country: found, digits: all.slice(found.dial.length) };
  }
  let digits = text.replace(/\D/g, "");
  if (digits.startsWith("63") && digits.length >= 11) digits = digits.slice(2);
  return { country: PH, digits: digits.replace(/^0/, "") };
}

/** A Philippine number the way it is stored: "0917 123 4567", "(02) 8825 5236", "(032) 255 8000". */
function storePh(digits: string): string {
  const d = `0${digits}`;
  if (d.length === 11 && d.startsWith("09")) return `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}`;
  if (d.length === 10 && d.startsWith("02")) return `(02) ${d.slice(2, 6)} ${d.slice(6)}`;
  if (d.length === 10) return `(${d.slice(0, 3)}) ${d.slice(3, 6)} ${d.slice(6)}`;
  return d;
}

/** The number to keep, from a country and the digits typed after its code. */
export function writePhone(country: Country, digits: string): string {
  const clean = digits.replace(/\D/g, "").replace(/^0+/, "").slice(0, MAX_DIGITS);
  if (!clean) return "";
  if (country.code === "PH") return storePh(clean);
  return `+${country.dial} ${group(clean, country.groups)}`;
}

/** What shows in the box: the digits after the code, grouped the country's way. */
function shown(country: Country, digits: string): string {
  if (country.code === "PH") {
    // A Metro Manila line is 2 + 8 digits, another area's 2–3 + 7; a mobile 3-3-4.
    if (digits.startsWith("2")) return group(digits, [1, 4, 4]);
    if (!digits.startsWith("9") && digits.length <= 9) return group(digits, [2, 3, 4]);
  }
  return group(digits, country.groups);
}

export function PhoneInput({
  value,
  onValue,
  className = "",
  selectClassName = "",
  country: fixed,
  ...more
}: {
  value: string;
  onValue: (value: string) => void;
  /** The class of the number box; the country picker takes the same look unless given its own. */
  className?: string;
  selectClassName?: string;
  /** The country a blank box starts on. */
  country?: string;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type" | "className">) {
  const start = COUNTRIES.find((one) => one.code === fixed) ?? PH;
  const read = value ? readPhone(value, start.code) : { country: start, digits: "" };
  return (
    <div className="flex min-w-0 gap-1.5">
      {/* Each in a box of its own width: a field class that says "full width" can't squeeze the number out. */}
      <div className="w-[6.75rem] shrink-0">
      <select
        aria-label="Country"
        value={read.country.code}
        disabled={more.disabled}
        onChange={(event) => {
          const next = COUNTRIES.find((one) => one.code === event.target.value) ?? PH;
          onValue(writePhone(next, read.digits));
        }}
        className={`${selectClassName || className} w-full`}
        title={read.country.name}
      >
        {COUNTRIES.map((one) => (
          <option key={one.code} value={one.code}>
            {one.code} +{one.dial}
          </option>
        ))}
      </select>
      </div>
      <div className="min-w-0 flex-1">
      <input
        {...more}
        type="tel"
        inputMode="tel"
        autoComplete={more.autoComplete ?? "off"}
        placeholder={more.placeholder ?? read.country.example}
        value={shown(read.country, read.digits)}
        onChange={(event) => {
          let typed = event.target.value;
          // A whole number pasted with its code ("+65 8123 4567", "+63 917…") picks its country.
          if (typed.trim().startsWith("+")) {
            const found = readPhone(typed, read.country.code);
            onValue(writePhone(found.country, found.digits));
            return;
          }
          if (read.country.code === "PH") typed = typed.replace(/^\s*63(?=9\d{9})/, "");
          onValue(writePhone(read.country, typed));
        }}
        className={`${className} w-full font-mono`}
      />
      </div>
    </div>
  );
}
