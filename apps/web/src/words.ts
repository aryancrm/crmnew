// Words more than one screen uses.

import type { MoveRow } from "@2mg/api/types";

export const MOVE_WORDS: Record<MoveRow["kind"], string> = {
  receive: "Received",
  move_out: "Transferred",
  move_in: "Transferred in",
  count: "Adjusted",
  deliver: "Packed for an order",
  return: "Back from an order",
  sample_out: "Samples to a rep",
};

/** A doctor's PRC number as screens show it: "PRC 9900102". A number saved with the word already
 *  in it ("PRC 9900102", "PRC-0098123", "PRC no. 123") isn't shown as "PRC PRC …" (20 Dec walk). */
export const prcLabel = (prc: string | null | undefined): string | null => {
  const number = (prc ?? "").trim().replace(/^prc\s*(no\.?|number|#)?\s*[-:]?\s*/i, "");
  return number ? `PRC ${number}` : null;
};
