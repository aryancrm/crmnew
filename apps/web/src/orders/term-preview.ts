/**
 * What a payment term means for this order (12 Dec, the developer: "a preview breakdown of its
 * term"): each payment, how much and by when, counted from the day it is delivered. Money in
 * whole centavos; days as YYYY-MM-DD.
 */
export type TermStep = { when: string; amount: number | null; note?: string };

function addDays(day: string, days: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const at = new Date(Date.UTC(y!, m! - 1, d! + days));
  return at.toISOString().slice(0, 10);
}

function monthEnd(day: string, ahead: number): string {
  const [y, m] = day.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1 + ahead + 1, 0)).toISOString().slice(0, 10);
}

/** Splits a total into two whole-centavo parts, the first `share` of it (rounded), the rest after. */
function split(total: number, share: number): [number, number] {
  const first = Math.round(total * share);
  return [first, total - first];
}

/**
 * The payments a term asks for. `delivery` is the day needed (empty when not set yet: dates then
 * say "after delivery"). `day` turns a YYYY-MM-DD into words. Null when the term says nothing
 * to count (an unknown term).
 */
export function termSteps(term: string, total: number, delivery: string, day: (d: string) => string): TermStep[] | null {
  const t = term.trim();
  if (!t) return null;
  const on = (days: number) => (delivery ? day(addDays(delivery, days)) : `${days} days after delivery`);
  const atDelivery = delivery ? `On delivery, ${day(delivery)}` : "On delivery";
  let match: RegExpMatchArray | null;
  if ((match = t.match(/^PDC\s*(\d+)$/i)))
    return [{ when: on(Number(match[1])), amount: total, note: `post-dated cheque given on delivery, dated ${match[1]} days after` }];
  if ((match = t.match(/^(?:NET\s*)?(\d+)\s*days?(?: after delivery)?$/i)) || (match = t.match(/^NET\s*(\d+)$/i)))
    return [{ when: `By ${on(Number(match[1]))}`, amount: total, note: `within ${match[1]} days of delivery` }];
  if ((match = t.match(/^Pays by (\d{4}-\d{2}-\d{2})$/))) return [{ when: `By ${day(match[1]!)}`, amount: total }];
  if (/^Due end of the month$/i.test(t))
    return [{ when: delivery ? `By ${day(monthEnd(delivery, 0))}` : "By the end of the delivery month", amount: total }];
  if (/^Due end of next month$/i.test(t))
    return [{ when: delivery ? `By ${day(monthEnd(delivery, 1))}` : "By the end of the month after delivery", amount: total }];
  if (/^Advanced Payment - Partial$/i.test(t))
    return [
      { when: "Before delivery", amount: null, note: "the part agreed" },
      { when: atDelivery, amount: null, note: "the rest" },
    ];
  if (/^(Advanced Payment|Pays in advance)$/i.test(t)) return [{ when: "Before delivery", amount: total, note: "paid in full" }];
  if (/^(COD|CASH|Due on Receipt|Cash on delivery)$/i.test(t)) return [{ when: atDelivery, amount: total }];
  if ((match = t.match(/^(\d+)%\s*DP\s*(\d+)%\s*UPON DEL/i))) {
    const [first, rest] = split(total, Number(match[1]) / 100);
    return [
      { when: "Before delivery", amount: first, note: `${match[1]}% down payment` },
      { when: atDelivery, amount: rest, note: `${match[2]}%` },
    ];
  }
  if (/^(DSWD\/PCSO|OP)$/i.test(t))
    return [{ when: "When the agency pays", amount: total, note: `paid by ${t === "OP" ? "the Office of the President" : t} through the guarantee letter` }];
  return null;
}
