/** Each workspace's logo, as on the portal's first screen: public/system-logos/web, small copies of
 *  public/system-logos. The order is the hero's, row by row. Also used by the home page's
 *  "Every department, one connected platform" section. */
export const HERO_LOGOS: Record<string, string> = {
  // Sales Hub (PLAN 47): the MedReps logo until its own is made.
  saleshub: "medreps",
  sales: "medreps",
  leads: "teamleads",
  heads: "heads",
  management: "management",
  finance: "finance",
  dispatch: "dispatch",
  inventory: "inventory",
  online: "onlinedesk",
  hr: "hr",
  regulatory: "regulatory",
  office: "officestaff",
  ceo: "ceo",
  admin: "administration",
  books: "books",
  marketing: "digitalmarketing",
  workdrive: "workdrive",
  bidding: "bidding",
};

/** Field and the CRM have no drawn logo yet: their menu icon on a tile (24 Dec: their picture was broken). */
const ICON_LOGOS = new Set(["field", "crm"]);

/** The address of a workspace's logo. */
export const heroLogo = (key: string) =>
  ICON_LOGOS.has(key) ? `/system-logos/${key}.svg` : `/system-logos/web/${HERO_LOGOS[key] ?? key}.webp`;
