// What the API sends and takes: org. All of them are re-exported by ../types.ts.
import type { Role } from "../people/roles";

// ---- The company as units and seats (org). A seat is a job that stays when its person leaves. ----

export type OrgUnitKind = "company" | "business" | "line" | "team" | "department";

/** Someone sitting in a seat: its holder, or an acting cover with an end day. */
export type OrgHolder = {
  /** The holding's own id (to end a cover). */
  id: number;
  personId: number;
  name: string;
  email: string | null;
  phone: string | null;
  kind: "holder" | "acting";
  startsOn: string;
  endsOn: string | null;
  /** Holds more than this seat (a second seat, or covering another). */
  otherSeats: number;
  /** Those other seats in words: "Covers Area manager · Mindanao". */
  elsewhere: string | null;
  /** Has to change the password given to them before working. */
  newLogin: boolean;
};

export type OrgSeat = {
  id: number;
  unitId: number;
  /** The seat's login ID without the domain: "hos1". */
  login: string | null;
  title: string;
  module: Role;
  moduleLabel: string;
  /** A MedRep seat's kind: office or field. */
  works: SeatWorks | null;
  lead: boolean;
  /** `named`: called what the Admin called it; else by its places on the map (PLAN 54). */
  area: { id: number; name: string; cities: string[]; named?: boolean } | null;
  reportsToSeatId: number | null;
  /** Whom the seat reports to today (a vacant boss seat is skipped). */
  boss: string | null;
  holder: OrgHolder | null;
  acting: OrgHolder | null;
  /** Customers in the seat's area. */
  customers: number;
  /** Orders sold from this seat that are still open. */
  openOrders: number;
};

export type OrgUnit = {
  id: number;
  name: string;
  kind: OrgUnitKind;
  parentId: number | null;
  channel: { id: number; code: string; name: string } | null;
  /** The business line its sales are reported under, when it is not its channel's (CLIDP). */
  reportChannel: string | null;
  /** A division's: how its orders work (one of orders/divisions.ts), whatever it is called. */
  sellsLike: string | null;
  sort: number;
  seats: OrgSeat[];
};

export type OrgTree = {
  today: string;
  /** Seat login IDs end in this: "hos1@2mginc.com". */
  loginDomain: string;
  units: OrgUnit[];
  /** People with a login but no seat. */
  unplaced: {
    id: number;
    name: string;
    email: string | null;
    role: Role;
    roleLabel: string;
    title: string | null;
  }[];
  channels: { id: number; code: string; name: string; division: string | null; active: boolean }[];
  /** Every area, and the seat that holds it. */
  areas: {
    id: number;
    name: string;
    channelId: number;
    cities: string[];
    seatId: number | null;
    /** Customers in it. */
    customers: number;
  }[];
  modules: { value: Role; label: string }[];
  can: { change: boolean };
};

/** Add a new person: their login and the seat they sit in (a new one, or a vacant one). */
export type OrgPersonInput = {
  name: string;
  /** Their own email, to reach them (optional): they sign in with the seat's login ID. */
  email?: string | null;
  phone?: string | null;
  /** Empty: one is made and shown once. */
  password?: string | null;
  /** Into this vacant seat; else a new seat with the fields below. */
  seatId?: number | null;
  unitId?: number | null;
  title?: string | null;
  module?: Role | null;
  /** The new seat's kind, when it is a MedRep's: office or field. */
  works?: SeatWorks | null;
  lead?: boolean;
  reportsToSeatId?: number | null;
  areaId?: number | null;
  newArea?: { name: string; cities: string[] } | null;
  startsOn?: string | null;
  /** The company's employee ID ("2MG-0042"), when HR has it. */
  employeeCode?: string | null;
};

/** One Division and Sub-division an account orders in, from a seat it holds on the company's tree
 *  (27 Nov: "each account has its assigned Division and Sub-division, from the tree in the Admin"). */
export type OrderAssignment = {
  division: string;
  subDivision: string;
  /** The seat's area ("HOS | Pasay"), job title and team, to tell two apart. */
  area: string | null;
  seat: string | null;
  team: string | null;
};

/** Office: works by phone, Messenger and email. Field: visits doctors and hospitals. */
export type SeatWorks = "office" | "field";

export type OrgSeatInput = {
  unitId: number;
  title: string;
  module: Role;
  /** A MedRep seat's kind; left out, it follows how its channel works. */
  works?: SeatWorks | null;
  lead?: boolean;
  reportsToSeatId?: number | null;
  areaId?: number | null;
  newArea?: { name: string; cities: string[] } | null;
};

export type OrgUnitInput = {
  name: string;
  kind: Exclude<OrgUnitKind, "company">;
  parentId: number;
  channelId?: number | null;
};

/** What adding a person or resetting a password answers: the password, shown once. */
export type OrgLogin = {
  personId: number;
  seatId: number | null;
  /** What they type to sign in: the seat's login ID ("hos3@2mginc.com"). */
  login: string | null;
  email: string | null;
  password: string | null;
};

/** One person's seats now and before, for their page. */
export type OrgPersonHistory = {
  person: {
    id: number;
    name: string;
    email: string | null;
    phone: string | null;
    active: boolean;
    role: Role;
    title: string | null;
  };
  holdings: {
    id: number;
    seatId: number;
    seat: string;
    unit: string;
    kind: "holder" | "acting";
    startsOn: string;
    endsOn: string | null;
    reason: string | null;
    by: string | null;
    endReason: string | null;
    endedBy: string | null;
  }[];
};

/** Everyone on the Company chart page (docs/PLAN.md 53): who they are and how they sign in. */
export type ChartPerson = {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  role: Role;
  active: boolean;
  employeeCode: string | null;
  leftOn: string | null;
  lastSignInAt: string | null;
  /** Their own password, a one-time one not used yet, or none until one is given. */
  password: "own" | "temporary" | "none";
  locked: boolean;
  boss: string | null;
  seats: { id: number; title: string; team: string; login: string | null }[];
};
export type CompanyChart = OrgTree & { me: number; people: ChartPerson[]; map: ChartMap };

/** Which places each division and each headquarter holds now (docs/PLAN.md 54): a place's code is its
 *  PSA one; the narrowest wins (a town over its province, a province over its region). */
export type ChartMap = {
  divisions: { code: string; unitId: number }[];
  hqs: { code: string; seatId: number }[];
};
/** One save of the Company chart's areas: what is picked is set, what is left out stays as it is. */
export type AreaSave = {
  division: { id: number } | { name: string; sellsLike: string };
  /** The team it sits in; null: straight under the division's head. */
  team?: { id: number } | { name: string } | null;
  /** `office`: a new one that works by phone and Messenger, with no places. */
  hq?: { seatId: number; name?: string } | { name: string; office?: boolean } | null;
  /** Who sits in each: a person, or null for nobody. `keep`: they keep the seat they have too. */
  head?: Sitter;
  lead?: Sitter;
  person?: Sitter;
  /** Every place it holds after this, no others: the headquarter's, or with none the division's. */
  places?: string[];
  /** Also the places inside them that were given to others. */
  inside?: boolean;
};
export type Sitter = { id: number; keep?: boolean } | null;

/** The one-time clean-up before the real company comes in (docs/PLAN.md 53). */
export type FreshStart = {
  offered: boolean;
  company: string;
  people: { id: number; name: string; email: string | null; role: Role; seat: string | null; login: string | null; openLeads: number; me: boolean; /** Named to stay when this was offered. */ named: boolean }[];
  goes: { label: string; count: number }[];
  stays: { label: string; count: number }[];
};

export type AddedMany = { row: number; name: string; login: string | null; password: string | null; problem: string | null };
