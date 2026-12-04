// The bidding team's Assigned Persons list from the old bidding system (pasted by the team, 3 Dec
// 2026): which coordinator handles which hospital, and the other names the portals use for it.
// Aljean and Jimmy are the back-ups (Cc) of every one. Brought over once by a data step
// (db/data-steps.ts); after that the team keeps it on the Assigned persons page.

import type { AssignedEntry } from "./hospitals";

/** Rows 1 to 25 of 47 (the first page of the old list). */
export const ASSIGNED_LIST_1: AssignedEntry[] = [
  { name: "Southern Philippines Medical Center", person: "hazel" },
  { name: "Bicol Medical Center", person: "angelica" },
  { name: "Dr. Jose Fabella Memorial Hospital", person: "hazel" },
  { name: "Jose B. Lingad Memorial General Hospital", also: ["Jose B. Lingad Memorial Regional Hospital", "Jose B. Lingad Memorial"], person: "hazel" },
  { name: "Dr. Paulino J. Garcia Memorial Research and Medical Center", also: ["Paulino J. Garcia Memorial"], person: "hazel" },
  { name: "East Avenue Medical Center", person: "angelica" },
  { name: "Baguio General Hospital and Medical Center", person: "hazel" },
  { name: "Dr. Jose N. Rodriguez Memorial Hospital", also: ["Jose N. Rodriguez Memorial"], person: "hazel" },
  { name: "Batangas Medical Center", person: "angelica" },
  { name: "Jose R. Reyes Memorial Medical Center", person: "angelica" },
  { name: "Amai Pakpak Medical Center", person: "angelica" },
  { name: "Bataan General Hospital and Medical Center", person: "hazel" },
  { name: "Mariano Marcos Memorial Hospital and Medical Center", person: "hazel" },
  { name: "Western Visayas Medical Center", person: "hazel" },
  { name: "Corazon Locsin Montelibano Memorial Regional Hospital", also: ["Corazon Locsin Montelibano"], person: "hazel" },
  { name: "Southern Isabela Medical Center", person: "hazel" },
  { name: "Ilocos Training and Regional Medical Center", person: "angelica" },
  { name: "Region II Trauma and Medical Center", also: ["Region 2 Trauma and Medical Center"], person: "angelica" },
  { name: "Tondo Medical Center", person: "angelica" },
  { name: "Amang Rodriguez Memorial Medical Center", person: "angelica" },
  { name: "Rizal Medical Center", person: "angelica" },
  { name: "Bicol Regional Hospital and Medical Center", person: "angelica" },
  { name: "National Children's Hospital", person: "angelica" },
  { name: "Gov. Celestino Gallares Memorial Hospital", also: ["Celestino Gallares Memorial"], person: "angelica" },
  { name: "Cotabato Sanitarium and General Hospital", also: ["Cotabato Sanitarium"], person: "hazel" },
];
