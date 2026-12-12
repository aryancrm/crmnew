// Marketing activities (MKTG): what the list, the form and the request's page share.

import type { MaStatus } from "@2mg/api/marketing";
import { STATUS_WORDS } from "@2mg/api/marketing";
import { Pill } from "../ui";

type Tone = "plain" | "brand" | "good" | "warn" | "bad" | "info" | "violet";
export const STATUS_TONE: Record<MaStatus, Tone> = {
  pending_approval: "warn",
  returned: "violet",
  rejected: "bad",
  withdrawn: "plain",
  for_finance: "info",
  advance_posted: "brand",
  liquidation_submitted: "info",
  awaiting_receipt: "brand",
  closed: "good",
};

export function MaStatusPill({ status }: { status: MaStatus }) {
  return <Pill tone={STATUS_TONE[status]}>{STATUS_WORDS[status]}</Pill>;
}

/** Pesos typed ("1,500.50", "₱2000") as whole centavos; NaN when it isn't a number. */
export const centavosOf = (typed: string): number => {
  const value = Number(typed.replace(/[₱,\s]/g, ""));
  return typed.trim() && Number.isFinite(value) ? Math.round(value * 100) : Number.NaN;
};
/** Centavos as pesos to type into a box ("1500.50"). */
export const pesosText = (centavos: number | null | undefined) =>
  centavos === null || centavos === undefined || Number.isNaN(centavos) ? "" : (centavos / 100).toFixed(2).replace(/\.00$/, "");

export const EVENT_WORDS: Record<string, string> = {
  submitted: "Filed",
  resubmitted: "Resubmitted",
  approved: "Approved",
  returned: "Returned for revision",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
  amount_changed: "Approved at another amount",
  fully_approved: "Fully approved: to Finance",
  returned_by_finance: "Returned by Finance",
  advance_posted: "Released by Finance",
  liquidation_filed: "Liquidation filed",
  liquidation_returned: "Liquidation returned",
  liquidation_posted: "Liquidation posted: closed",
  link_resent: "Approval link sent again",
  file_added: "File added",
  closed: "Closed",
};

export const FILE_WORDS: Record<string, string> = {
  request: "Attachment",
  receipt: "Receipt",
  acknowledgement: "Acknowledgement letter",
  liquidation: "Liquidation receipt",
};
