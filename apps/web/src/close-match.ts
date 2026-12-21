// A search that forgives one wrong, missing or extra letter, so "cedric" still finds "Cendric"
// (the user, 12 Dec: names spelled one way in the HR Portal and another here).

/** How many letters must change, be added or be taken away to turn one word into the other. */
export function lettersApart(a: string, b: string): number {
  let before = Array.from({ length: b.length + 1 }, (_, at) => at);
  for (let i = 1; i <= a.length; i += 1) {
    const now = [i];
    for (let j = 1; j <= b.length; j += 1) {
      now[j] = Math.min(
        (before[j] ?? 0) + 1,
        (now[j - 1] ?? 0) + 1,
        (before[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    before = now;
  }
  return before[b.length] ?? 0;
}

/** Does a word of the text start with what was typed, give or take one letter? Only for three
 *  letters or more: shorter, almost every name would match. */
const startsNear = (word: string, typed: string) =>
  typed.length >= 3 &&
  [typed.length - 1, typed.length, typed.length + 1].some(
    (size) => size <= word.length && lettersApart(word.slice(0, size), typed) <= 1,
  );

/** How the typed words find this text: "exact" when every word is in it as typed, "close" when
 *  each is in it or one letter off the start of one of its words, null when not found. */
export function findIn(text: string, typed: string): "exact" | "close" | null {
  const words = typed.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return "exact";
  const hay = text.toLowerCase();
  if (words.every((word) => hay.includes(word))) return "exact";
  const hayWords = hay.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return words.every((word) => hay.includes(word) || hayWords.some((one) => startsNear(one, word)))
    ? "close"
    : null;
}

/** The rows the typed words find, exact ones first, then the close spellings. */
export function findRows<T>(rows: readonly T[], typed: string, textOf: (row: T) => string): T[] {
  const exact: T[] = [];
  const close: T[] = [];
  for (const row of rows) {
    const found = findIn(textOf(row), typed);
    if (found === "exact") exact.push(row);
    else if (found === "close") close.push(row);
  }
  return [...exact, ...close];
}
