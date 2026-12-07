// A person's row on a team report opens that person's own report (their orders, customers, calls,
// visits and collections, any days) when pressed anywhere on it, for the CEO and the Admin, whose
// report it is (docs/PLAN.md 39, 7 Dec: "I click him and learn nothing"). For anyone else the row
// stays as it was.

import type { MouseEvent } from "react";
import { useMe } from "../auth";
import { useOpenOnPress } from "../ui";

export function useOpenPerson(): (personId: number | null | undefined) => { onClick?: (event: MouseEvent) => void; title?: string; style?: { cursor: string } } {
  const role = useMe().data?.role ?? "";
  const open = useOpenOnPress();
  const may = role === "ceo" || role === "admin";
  return (personId) => (may && personId ? { onClick: open(`/custom-report?person=${personId}`), title: "Open this person's report", style: { cursor: "pointer" } } : {});
}
