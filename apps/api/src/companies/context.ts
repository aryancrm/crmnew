// Which company a request (or a timed job) works for. Each company's data is in its own database
// (companies/registry.ts), so the code under a request never names a company: the database it is
// given is that company's. A few things outside the database follow the company too: the domain
// its login IDs end in, and the answers kept in memory for a while.
//
// With one company (COMPANIES not on, as before 26 Nov 2026) there is no company here at all, and
// everything is as it was: the login domain comes from LOGIN_DOMAIN (2mginc.com).

import { AsyncLocalStorage } from "node:async_hooks";
import type { WorkspaceKey } from "../auth/workspaces";

export type CompanyRef = {
  /** The company's account number with us: six digits. */
  orgId: string;
  name: string;
  /** Its short code, for documents: 2MG, GM. */
  code: string;
  /** What its people type after the @ to sign in: 2mginc.com, getmeds.ph. */
  loginDomain: string;
  /** The first company, in the server's own database: webhooks and the robots work for it. */
  home: boolean;
  /** The extras it has, switched in our control panel (FEATURES); a ref without them has none. */
  features?: readonly FeatureKey[];
  /** The apps it doesn't have, switched off in our control panel (PLAN 51); none by default. */
  appsOff?: readonly WorkspaceKey[];
};

/** Extras a company has or not, switched in our control panel (11 Dec 2026, the developer: "PAP is an
 *  exclusive feature for our company; not all companies will have PAP"). */
export const FEATURES = [
  {
    key: "pap",
    label: "PAP (Patient Assistance Program)",
    about: "Guarantee letters worked by a PAP person, the PAP section in the Sales Hub, handing a patient to PAP.",
  },
] as const;
export type FeatureKey = (typeof FEATURES)[number]["key"];
export const FEATURE_KEYS = FEATURES.map((one) => one.key) as FeatureKey[];

const current = new AsyncLocalStorage<CompanyRef>();

export const companyNow = (): CompanyRef | null => current.getStore() ?? null;

/** The other companies a browser has accounts in (27 Nov: "add another account" with another
 *  company's email): set by the company router, so one company's sign-in can show, end and switch to
 *  a session kept in another's database. Null with one company. */
export type OtherCompanies = {
  whoIs: (orgId: string, token: string) => Promise<import("../types").Me | null>;
  end: (orgId: string, token: string) => Promise<void>;
  code: (orgId: string) => string | null;
};
let others: OtherCompanies | null = null;
export const setOtherCompanies = (hook: OtherCompanies | null): void => {
  others = hook;
};
export const otherCompanies = (): OtherCompanies | null => others;

/** Whether this company has an extra. With one company (COMPANIES not on) it has them all, as before. */
export const hasFeature = (key: FeatureKey): boolean => {
  const company = companyNow();
  return company ? (company.features ?? []).includes(key) : true;
};
/** The extras this company has (all of them with one company). */
export const companyFeatures = (): FeatureKey[] => FEATURE_KEYS.filter((key) => hasFeature(key));

/** Whether this company has an app (PLAN 51): all of them unless switched off in our control panel;
 *  with one company (COMPANIES not on), every app. */
export const companyHasApp = (key: string): boolean => !(companyNow()?.appsOff ?? []).includes(key as WorkspaceKey);
/** The apps this company doesn't have (none with one company). */
export const companyAppsOff = (): WorkspaceKey[] => [...(companyNow()?.appsOff ?? [])];

/** A person's apps on top of their own, less the ones this company doesn't have (PLAN 51). */
export const keepCompanyApps = <T extends { apps: WorkspaceKey[]; roleApps: WorkspaceKey[] }>(given: T): T => ({
  ...given,
  apps: given.apps.filter(companyHasApp),
  roleApps: given.roleApps.filter(companyHasApp),
});

/** Runs work (a request, a timed job) as one company's. */
export const asCompany = <T>(company: CompanyRef, work: () => T): T => current.run(company, work);

/** The domain this company's login IDs end in: "hos1@2mginc.com". */
export const loginDomain = (): string =>
  companyNow()?.loginDomain ?? (process.env.LOGIN_DOMAIN ?? "2mginc.com").toLowerCase();

/** A key for an answer kept in memory, so one company's figures are never shown to another. */
export const companyKey = (key: string): string => {
  const company = companyNow();
  return company ? `${company.orgId}:${key}` : key;
};

/** Work that only the first company does (a robot or a mailbox set up on the server, not in a
 *  company's data): true with one company, and for the first of several. */
export const isHomeCompany = (): boolean => companyNow()?.home ?? true;

// One company per database (Aryan, 26 Nov night: "2MG and GetMeds separate: no 'invoice from 2MG or
// GetMeds', no 'employer 2MG or GPI'; everything separate"). Inside a company everything is its own.
/** The company's name for labels: Bishnoi One's list's ("2MG Inc." with one company). Papers print
 *  the name in its Company details (settings/service.ts companyInfo). */
export const ownCompanyName = (): string => companyNow()?.name ?? "2MG Inc.";
/** Its short code (the panel's: 2MG, GM). */
export const ownCompanyCode = (): string => companyNow()?.code ?? "2MG";
/** 2MG's invoice series from before the separation (its invoices out keep their numbers); any other
 *  company types its own in Company details before its first invoice. */
export const homeInvoiceSeries = (): string | null => (isHomeCompany() ? "2MG-SI-" : null);

/** A new company's details before its Admin fills them: its name, nothing of another company's. */
export const blankDetails = (name: string) => ({
  name,
  address: "",
  phone: "",
  email: "",
  tin: "",
  vat: true,
  licence: "",
  footer: "",
  signatory: "",
  signatoryTitle: "",
  invoiceSeries: "",
});
