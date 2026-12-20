// ---- Sales incentives (20 Dec 2026): by My KPIs' % of target, slabs set by the CEO. Money in centavos. ----

export type IncentiveSlab = {
  /** From this % of target, one decimal. */
  fromPercent: number;
  /** Basis points of the month's sales without VAT (100 = 1%). */
  salesBps: number;
  /** A fixed amount, centavos. */
  fixed: number;
};

/** A seller's month: the slab reached, what it pays, and the next one. */
export type IncentiveOf = {
  amount: number;
  /** The slab reached (its "from %"), or null below the first. */
  reached: number | null;
  next: { fromPercent: number; amount: number; salesNeeded: number } | null;
};

export type IncentiveRow = {
  personId: number;
  name: string;
  /** The seat they hold, e.g. "Rx Taft". */
  seat: string | null;
  sales: number;
  target: number;
  percent: number;
  reached: number | null;
  amount: number;
  /** Once sent: on the payroll; on it but with no salary on record (no payslip is made for them
   *  until there is); taken off the payslip by HR since; or not employed in the payroll's month. */
  paid: "on_payroll" | "no_salary" | "removed" | "not_employed" | null;
};

export type IncentivesPage = {
  month: string;
  today: string;
  running: boolean;
  /** The plan counting for this month and the month it started. */
  plan: { startsOn: string; slabs: IncentiveSlab[] } | null;
  /** A change waiting for a later month. */
  coming: { startsOn: string; slabs: IncentiveSlab[] } | null;
  rows: IncentiveRow[];
  /** Sellers with no target this month: no % of target, no incentive. */
  noTarget: number;
  total: number;
  sent: { at: string; by: string; payMonth: string } | null;
  can: { setPlan: boolean; send: boolean };
  /** Why it can't be sent yet (for HR). */
  whyNotSend: string | null;
  before: string;
  after: string | null;
};

export type IncentivePlanInput = { startsOn: string; slabs: IncentiveSlab[] };
