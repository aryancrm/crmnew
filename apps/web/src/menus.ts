// Who sees which menu. A person works at their own **desk** (only their own work), and an
// **app** (Inventory, Customers, Reports) has a menu of its own that shows while one of its
// pages is open. The Admin and the CEO start on a page of apps. Nothing here leads to a
// screen that isn't built.

import { officeMedrep } from "./auth";
import { b2bRole, seatWords } from "./seat-words";
import type { Me, Role } from "@2mg/api/types";
import {
  Armchair,
  ArrowLeftRight,
  FilePlus2,
  BadgeCheck,
  Briefcase,
  LayoutDashboard,
  FileBarChart,
  FileSpreadsheet,
  BookOpenCheck,
  Landmark,
  ListTree,
  Lock,
  Banknote,
  BarChart3,
  BellRing,
  Boxes,
  Building2,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  CheckCheck,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  Factory,
  FlaskConical,
  FileText,
  Search,
  Gauge,
  Gavel,
  Gift,
  ShieldAlert,
  HandCoins,
  Handshake,
  HeartHandshake,
  House,
  Inbox,
  Layers,
  LayoutGrid,
  type LucideIcon,
  MapPin,
  MessageCircle,
  MessageSquarePlus,
  Megaphone,
  MessagesSquare,
  NotebookPen,
  KeyRound,
  Network,
  PackageCheck,
  PackageX,
  PhoneCall,
  TrendingUp,
  Pill,
  Radio,
  Receipt,
  ReceiptText,
  Settings,
  ShieldCheck,
  ShoppingCart,
  SlidersHorizontal,
  Store,
  Stethoscope,
  UserRound,
  Target,
  Timer,
  TriangleAlert,
  Truck,
  Undo2,
  User,
  UserCheck,
  UserPlus,
  Sparkles,
  Users,
  UserX,
  Wallet,
  ListChecks,
  ScrollText,
  ScanSearch,
  Map as MapIcon,
  Smartphone,
  CalendarHeart,
  Trash2,
  Workflow,
  Ban,
  ListFilter,
  History,
  UserCog,
  BadgePercent,
} from "lucide-react";
import { createElement, forwardRef } from "react";
import { heroLogo } from "./portal/hero-logos";
import { WORKSPACES, workspaceOf } from "./workspaces";
import { ZOHO_REPORT_GROUPS } from "./zoho-reports";

/** A count from the orders dashboard shown beside a link. "finance" is Finance's own work:
 *  payments to confirm and orders to invoice together. */
export type Badge =
  | "messages"
  | "onTheWay"
  | "dispatchHeld"
  | "sentBack"
  | "requests"
  | "samplesToIssue"
  | "samplesToDecide"
  | "stuck"
  | "awaiting"
  | "flagged"
  | "customers"
  | "finance"
  | "refunds"
  | "dispatch"
  | "inbox"
  | "important"
  | "updates"
  | "leave"
  // HR's Leave Requests (leave and attendance days to put right) and Form Requests, apart (10 Dec).
  | "leaveRequests"
  | "formRequests"
  | "decisions"
  | "refills"
  | "latePayments"
  | "signUps"
  // The CEO's approvals where money moves (1 Dec).
  | "payApprovals"
  // Returns waiting for Dispatch's check of the goods, and for Management's word (29 Nov, R5); and
  // the checked ones for Management to credit (29 Nov, R6).
  | "returnsToCheck"
  | "returnsToApprove"
  | "returnsToCredit"
  // A business's quotations waiting on the seller (docs/PLAN.md 38): the page's "To do" tab.
  | "quotations"
  // Marketing activities waiting on the person (approvals, Finance's queue, their own to fix).
  | "marketing";
export type MenuItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  badge?: Badge;
  /** What the phone's tab bar calls it, where the label is too long for a tab. */
  short?: string;
  /** Its own pages, opened under it in the same sidebar (never a sidebar of their own). In the
   *  sidebar it only opens the list; as a phone's tab it opens the first of them. */
  children?: MenuItem[];
  /** The company's teams (or the lead's) are listed under this link, each opening its page. */
  teams?: boolean;
  /** Other addresses that are this same page seen another way (Medicines & stock: by warehouse, by
   *  batch): the link stays lit on them. Exact addresses only. */
  also?: string[];
  /** Pages about one thing, shown as tabs across the top of each of them (UI guide, PLAN 52, 23 Dec
   *  2026): the sidebar has one link, lit on every tab's page. The first tab is the link itself. */
  tabs?: MenuItem[];
  /** One short line saying what the page is for, shown on hover and read out with the label
   *  (9 Dec: a new Admin didn't know what "Data access" or "Access reviews" were). */
  hint?: string;
  /** The permission it needs (application.resource.action, 5 Dec 2026): the link hides from whoever
   *  doesn't hold it (shell.tsx, /api/me/permissions). Links without one follow the role, as before. */
  permission?: string;
  /** On a lead's menu, under Look up whatever its address (the Country Mentor's doctors' refills
   *  beside his patients' refills, 29 Nov); every other lead's call list stays with their work. */
  lookUp?: boolean;
};

/** A list of pages under one name: a press unfolds it, and it is open while any of them is. */
const folder = (
  label: string,
  icon: LucideIcon,
  children: MenuItem[],
  short?: string,
): MenuItem => ({
  to: children[0]?.to ?? "/",
  label,
  icon,
  // A link named like its own folder read as the same thing twice (Aryan, 23 Nov: Tenders under
  // Tenders, Patients under Patients): inside the folder it is "All tenders", "All patients".
  children: children.map((child) => (child.label === label ? { ...child, label: `All ${label.charAt(0).toLowerCase()}${label.slice(1)}` } : child)),
  ...(short ? { short } : {}),
});

/** Every link of a menu, the pages inside folders too. */
export const allItems = (items: MenuItem[]): MenuItem[] =>
  items.flatMap((item) => [
    item,
    ...(item.children ? allItems(item.children) : []),
    ...(item.tabs ?? []).filter((tab) => tab.to !== item.to),
  ]);

/** A sidebar link whose pages are tabs (PLAN 52): the link opens the first tab, and stays lit on
 *  every tab's page. */
export const tabbed = (item: Omit<MenuItem, "to" | "tabs">, tabs: MenuItem[]): MenuItem => ({
  ...item,
  to: tabs[0]?.to ?? "/",
  tabs,
  also: [...new Set([...(item.also ?? []), ...tabs.map((tab) => tab.to.split("?")[0] ?? tab.to)])],
});

/** The tabs to draw over the page at this address: those of the link whose tab it is, the
 *  closest tab (the one whose ?query matches most) picked. Null when the page is no tab's. */
export function tabsHere(space: { groups: MenuGroup[] }, pathname: string, search: string): { tabs: MenuItem[]; at: string } | null {
  const asked = new URLSearchParams(search);
  for (const group of space.groups)
    for (const item of group.items) {
      if (!item.tabs || item.tabs.length < 2) continue;
      let best: { to: string; fit: number } | null = null;
      for (const tab of item.tabs) {
        const [path = "", query = ""] = tab.to.split("?");
        if (path !== pathname) continue;
        const wants = [...new URLSearchParams(query)];
        if (!wants.every(([key, value]) => asked.get(key) === value)) continue;
        if (!best || wants.length > best.fit) best = { to: tab.to, fit: wants.length };
      }
      if (best) return { tabs: item.tabs, at: best.to };
    }
  return null;
}

/** What a head's menu calls a page ("Whole business", "Doctors & patients"), so its title says the
 *  same (28 Nov); nothing for anyone else, whose pages keep their own titles. */
export function headsMenuName(me: Me | null | undefined, path: string): string | undefined {
  if (me?.role !== "manager") return undefined;
  // The page's own link, not the folder it sits in (a folder takes its first page's address).
  return allItems(spaceFor(me, path).groups.flatMap((group) => group.items)).find((item) => item.to === path && !item.children)?.label;
}
export type MenuGroup = {
  title?: string;
  items: MenuItem[];
  /** A thin line above it in place of a heading (the person's own links at the foot). */
  divider?: boolean;
};

/** A desk or an app: its name, its tile and its menu. */
export type Space = {
  key: string;
  label: string;
  icon: LucideIcon;
  /** The tile's colours. */
  tone: string;
  groups: MenuGroup[];
  /** The button on top of the menu, as the hub has "Create New Order": every seller's the same
   *  (Aryan, 19 Nov: one common way to start an order, whatever the seat). */
  cta?: { to: string; label: string; short?: string };
  /** The seat's own second action under it (an Rx CHC's Visit a doctor, Bidding's Record a tender). */
  cta2?: { to: string; label: string };
  /** The way back to the person's own desk, when this is an app they stepped into. */
  back?: { to: string; label: string };
  /** The phone's tab bar, when it isn't the menu's first links. */
  tabs?: MenuItem[];
};

const COST_ROLES: Role[] = ["inventory", "management", "finance", "ceo", "admin"];
const APP_ROLES: Role[] = ["ceo", "admin"];

const INVENTORY_PATHS = [
  "/inventory",
  "/medicines",
  "/adjustments",
  "/transfers",
  "/receives",
  "/purchases",
  "/suppliers",
];
const under = (pathname: string, paths: string[]) =>
  paths.some((path) => pathname === path || pathname.startsWith(`${path}/`));

/** The app's own Home (11 Dec 2026: the address "/" is the company's home page for everyone, signed
 *  in or not; a person's dashboard is here). */
export const APP_HOME = "/home";
const home: MenuItem = { to: APP_HOME, label: "Home", icon: House };
const customers: MenuItem = { to: "/customers", label: "Customers", icon: Users };
/** The masters (2 Dec, the map revamp's phase 5; Aryan, 1 Dec: "I don't see the hospital, doctor and
 *  patient masters"): every hospital in the country, our hospitals, doctors and patients, all customers. */
const mastersFolder = (): MenuItem =>
  folder(
    "Customers",
    Users,
    [
      { to: "/hospitals/country", label: "Every hospital", icon: Building2 },
      { to: "/hospitals", label: "Our hospitals", icon: Building2 },
      { to: "/doctors", label: "Doctors", icon: Stethoscope },
      { to: "/patients", label: "Patients", icon: User },
      { to: "/customers", label: "All customers", icon: Users },
    ],
    "Customers",
  );
/** The one way into the shared stock from every desk. */
const stockLink: MenuItem = {
  to: "/medicines",
  label: "Medicines & stock",
  icon: Pill,
  short: "Stock",
};
const newOrder = { to: "/orders/new", label: "Create New Order", short: "New order" };

/** Management's order screens, in the hub's own order. */
const orderLinks: MenuItem[] = [
  { to: "/orders/check", label: "Orders to check", icon: ClipboardCheck, badge: "awaiting" },
  { to: "/on-hold", label: "On hold", icon: TriangleAlert, badge: "flagged" },
  { to: "/orders", label: "All orders", icon: ClipboardList },
];

/** A MedRep's or a team's orders: one link to all of them. Where they stand (sent back, with
 *  Management, ...) and Returns are tabs on the page itself, not more links here (Aryan, 17 Nov:
 *  "All" on top, less clutter). The badge counts what was sent back. */
const ordersLink = (label: string): MenuItem => ({
  to: "/orders",
  label,
  icon: ClipboardList,
  badge: "sentBack",
  short: "Orders",
});

/** A business's quotations (docs/PLAN.md 38): our rates for a hospital, clinic, drugstore or
 *  distributor that asked, answered, then made into a sales order. Right under the orders link on
 *  the menus of those who sell to businesses and of their leads and heads (`withQuotations`); the
 *  count is what waits on them, the page's "To do" tab. */
const quotationsLink: MenuItem = { to: "/quotations", label: "Quotations", icon: FileText, badge: "quotations", short: "Quotes" };
/** Sells to businesses, or leads those who do: not the Online desk, PAP, nor the Prescription
 *  Business, whose buyers are patients and doctors (a quotation for one of their business
 *  customers is still written from that customer's page). */
const quotes = (me: Me) =>
  ["medrep", "team_lead", "manager"].includes(me.role) &&
  !officeMedrep(me) &&
  !["RX", "PAP", "ONLINE"].includes(me.channel?.code ?? "") &&
  !(me.channel?.code === "TS" && me.business === "RX");
/** Marketing activities (MKTG, from the old Getmeds system): breakfasts, dine outs and
 *  sponsorships asked for by the sellers, approved up the line, released and posted by Finance;
 *  Management and the Admin see all of them. The count is what waits on this person. */
const marketingLink: MenuItem = { to: "/marketing", label: "Marketing activities", icon: HandCoins, badge: "marketing", short: "Marketing" };
const MARKETING_ROLES: Role[] = ["medrep", "team_lead", "manager", "management", "admin", "finance", "ceo"];
export const readsMarketing = (me: Pick<Me, "role">): boolean => MARKETING_ROLES.includes(me.role);
/** The Marketing activities link in the person's own desk: after Quotations (or the orders), else
 *  at the end of the first group. */
function withMarketing(me: Me, space: Space): Space {
  if (!readsMarketing(me) || space.groups.some((group) => allItems(group.items).some((item) => item.to === marketingLink.to))) return space;
  const [first, ...rest] = space.groups;
  if (!first) return space;
  const items = first.items;
  const after = [quotationsLink.to, "/orders"].map((to) => items.findIndex((item) => item.to === to || Boolean(item.children?.some((child) => child.to === to)))).find((at) => at >= 0);
  const placed = after === undefined ? [...items, marketingLink] : [...items.slice(0, after + 1), marketingLink, ...items.slice(after + 1)];
  return { ...space, groups: [{ ...first, items: placed }, ...rest] };
}

/** The Quotations link right after the orders link (or the orders folder), where there is one. */
function withQuotations(me: Me, items: MenuItem[]): MenuItem[] {
  if (!quotes(me) || allItems(items).some((item) => item.to === quotationsLink.to)) return items;
  const at = items.findIndex((item) => item.to === "/orders" || Boolean(item.children?.some((child) => child.to === "/orders")));
  return at < 0 ? items : [...items.slice(0, at + 1), quotationsLink, ...items.slice(at + 1)];
}

/** A seller's field work in one folder (SEFMED's work in the MedRep's pages, docs/PLAN.md 22): My
 *  day (Start working, the day report, the tiles), their visits (or calls), the tour plan (the
 *  month: no second calendar, 25 Nov), expenses and samples. Their phone log is with their
 *  numbers, and their customers (the field's KOLs, hospitals, KBLs too) in their one customer
 *  list, `customersLink` (25 Nov). */
const fieldFolder = (label: string, visits: string): MenuItem =>
  folder(
    label,
    CalendarCheck,
    [
      { to: "/field", label: "My day", icon: Smartphone },
      { to: "/visits", label: visits, icon: CalendarCheck },
      // One plan, one link (Aryan, 22 Nov: "two features of one thing: merge them"). The tour plan's
      // calendar and its view by customer (the visits each class asks for) are the same
      // month's plan, sent to the team lead once: each page opens the other.
      { to: "/field/plan", label: "Tour plan", icon: CalendarRange },
      { to: "/visits/expenses", label: "My expenses", icon: Receipt },
      { to: "/me/samples", label: "My samples & gifts", icon: Gift },
    ],
    label,
  );

/** A lead's field work (docs/PLAN.md 22): the team today and what waits for them (day reports,
 *  calls to judge, tour plans, changes, expenses), the team's visits and customers, the reports,
 *  where the team is; their own day too. Every page follows the company tree (the team switch). */
const teamFieldItems = (calendar = false): MenuItem[] => [
  { to: "/field/team", label: "Team today", icon: Users },
  { to: "/visits?person=all", label: "Team visits", icon: CalendarCheck },
  { to: "/field/plan?view=team", label: "Approve tour plans", icon: CalendarRange },
  { to: "/visits/expenses?waiting=1", label: "Expenses to approve", icon: Receipt },
  // The team's customers open from Team today's "Customers" (30 Nov: the hospital lists repeated:
  // Hospitals, Hospitals & doctors, Team's customers; the page stays).
  // The field's are visits; a call is a phone call (Aryan, 29 Nov).
  { to: "/field/reports", label: "Visit reports", icon: BarChart3 },
  { to: "/field/report", label: "Visits report", icon: BarChart3 },
  ...(calendar ? [{ to: "/visits/calendar", label: "Team calendar", icon: CalendarDays }] : []),
  // People today: where each one is and the day's places, on a map and listed (30 Nov: one page,
  // "Today's places" no longer listed beside it; its page stays for one person's day).
  { to: "/field/live", label: "People today", icon: MapPin },
  { to: "/field/samples", label: "Team samples & gifts", icon: Gift, badge: "samplesToDecide" },
  { to: "/field", label: "My own day", icon: Smartphone },
];

/** A seller's own numbers in one folder: their score and the day's sales performance (and the
 *  Hospital CHC's evening huddle). */
const numbersFolder = (first: MenuItem[] = [], score = true): MenuItem =>
  folder(
    "My numbers",
    Gauge,
    [...first, ...(score ? [{ to: "/my/score", label: "My score", icon: Gauge }] : []), salesLink],
    "Numbers",
  );

// The links several sellers' menus share, written once (the medrep branch, 25 Nov).
const callsLink: MenuItem = { to: "/calls", label: "My calls", icon: PhoneCall };
const collectionsLink: MenuItem = { to: "/collections", label: "Collections", icon: HandCoins };
const salesLink: MenuItem = { to: "/sales-performance", label: "Sales performance", icon: TrendingUp };
// No Care groups anywhere (Aryan, 28 Nov: "I never understood care groups; not needed, remove it").
/** A tender's road from posting to payment: the Hospital Division's Government Account coachee's
 *  (Government Bidding works its tenders in the Bidding app). */
const tendersFolder: MenuItem = folder(
  "Tenders",
  FileText,
  [
    { to: "/tenders", label: "Tenders", icon: FileText },
    { to: "/tenders/finder", label: "Tender finder", icon: Search },
    { to: "/tenders/report", label: "Bid report", icon: FileText },
    { to: "/company-papers", label: "Documents", icon: ClipboardCheck },
  ],
  "Tenders",
);
/** The seat's customers to call, in its channel's words ("Accounts to call", "Refills due":
 *  seat-words.ts), one page for every seller. */
const toCallLink = (me: Me, short?: string): MenuItem => ({
  to: "/to-call",
  label: seatWords(me).toCall,
  icon: PhoneCall,
  badge: "refills",
  ...(short ? { short } : {}),
});
/** A field seller's one customer list (`mr/clients.tsx`): every kind, with the orders and the
 *  visits on each card; `tab` opens it on one kind (a PAP officer's patients). */
const customersLink = (label: string, icon: LucideIcon, tab?: "patient"): MenuItem => ({
  to: tab ? `/field/clients?kind=${tab}` : "/field/clients",
  label,
  icon,
});
/** The seat's own customers, in its channel's words ("My accounts", "My patients"). */
const myCustomersLink = (me: Me, icon: LucideIcon): MenuItem => ({ to: "/my/area", label: seatWords(me).myCustomers, icon });

/** Inventory, laid out the way Zoho Inventory lays out its own. */
function inventoryApp(me: Me): Space {
  const seesCost = COST_ROLES.includes(me.role);
  return {
    key: "inventory",
    label: "Inventory",
    icon: Boxes,
    tone: "bg-amber-500 text-white",
    groups: [
      { items: [{ to: "/inventory/overview", label: "Overview", icon: House }] },
      {
        title: "Items",
        items: [
          // One list, three ways to see it: prices & details, by warehouse, by batch (14 Dec: three
          // menu items listed the same 248 medicines). The page's own switch picks the view.
          {
            to: "/medicines",
            label: "Medicines & stock",
            icon: Pill,
            also: ["/inventory", "/inventory/stock-report", "/inventory/website"],
          },
          {
            to: "/inventory/requests",
            label: "Medicine requests",
            icon: MessageSquarePlus,
            badge: "requests",
          },
        ],
      },
      {
        title: "Inventory",
        items: [
          { to: "/adjustments", label: "Adjustments", icon: SlidersHorizontal },
          { to: "/transfers", label: "Transfers", icon: ArrowLeftRight },
          // Our stock at pharmacies, billed on their report of what sold (16 Dec).
          { to: "/inventory/pharmacies", label: "Stock at pharmacies", icon: Store },
          { to: "/field/samples", label: "Samples to reps", icon: Gift, badge: "samplesToIssue" },
          // The app's own reports, the stock report and the batch trace among them (Aryan, 9 Dec:
          // "every app its reports beside it", PLAN 46; 14 Dec: one menu item for them all).
          me.role === "regulatory"
            ? { to: "/inventory/trace", label: "Batch trace", icon: ScanSearch }
            : { to: "/reports/app/inventory", label: "Inventory reports", icon: BarChart3, also: ["/inventory/trace"] },
        ],
      },
      // Purchases in this CRM's own look (Aryan, 18 Nov): the same records as Zoho's screens,
      // which stay one press away ("Zoho view") for showing both. In the order the work goes
      // (Aryan: "vendors first, then the rest in order"): vendor → order → receive → bill → pay →
      // credit; the board of what is due and what to buy again after them.
      {
        title: "Purchases",
        items: [
          ...(seesCost
            ? [
                // The day's purchase work first (to receive, to bill, to pay, buy again), then the lists.
                { to: "/purchases", label: "To do & buy again", icon: LayoutDashboard },
                { to: "/purchases/vendors", label: "Vendors", icon: Factory },
                { to: "/purchases/orders", label: "Purchase orders", icon: ShoppingCart },
              ]
            : []),
          // The books are for the stock and money desks; the others see what came in on the shelf.
          seesCost
            ? { to: "/purchases/receives", label: "Receives", icon: PackageCheck }
            : { to: "/receives", label: "Receives", icon: PackageCheck },
          ...(seesCost
            ? [
                { to: "/purchases/bills", label: "Bills", icon: ReceiptText },
                { to: "/purchases/payments", label: "Payments made", icon: Banknote },
                // The Books app has the same records in its own look; no second way in here (14 Dec).
                { to: "/purchases/credits", label: "Vendor credits", icon: Undo2 },
              ]
            : []),
        ],
      },
    ],
  };
}

const customersApp = (me: Me): Space => ({
  key: "customers",
  label: "Customers",
  icon: Users,
  tone: "bg-sky-600 text-white",
  groups: [
    {
      items: [
        { to: "/customers", label: "All customers", icon: Users },
        { to: "/hospitals", label: "Hospitals", icon: Building2 },
        { to: "/doctors", label: "Doctors", icon: Stethoscope },
        { to: "/patients", label: "Patients", icon: User },
        ...(me.role === "admin"
          ? [{ to: "/customers?review=1", label: "Customers to check", icon: UserPlus }]
          : []),
        { to: "/reports/app/customers", label: "Customer reports", icon: BarChart3 },
      ],
    },
  ],
});

const ordersApp = (me: Me): Space => ({
  key: "orders",
  label: "Orders",
  icon: ClipboardList,
  tone: "bg-emerald-600 text-white",
  // Management's whole desk, as the CEO steps into it (Aryan, 18 Nov: "are their full screens there").
  groups: [
    {
      items: [
        ...orderLinks,
        { to: "/quotations", label: "Quotations", icon: FileText },
        { to: "/orders/sent-back", label: "Sent back", icon: Undo2, badge: "sentBack" },
        { to: "/orders?stuck=1", label: "Stuck over 2 days", icon: Timer, badge: "stuck" },
        { to: "/returns?status=requested", label: "Returns to approve", icon: PackageX, badge: "returnsToApprove" },
        { to: "/returns?status=checked", label: "Returns to credit", icon: PackageX, badge: "returnsToCredit" },
        { to: "/customers?review=1", label: "Customers to check", icon: UserPlus, badge: "customers" },
        { to: "/desk/team?desk=management", label: "Management team figures", icon: BarChart3 },
        { to: "/reports/app/orders", label: "Order reports", icon: FileBarChart },
      ],
    },
  ],
  ...(me.role === "admin" ? { cta: newOrder } : {}),
});

/** Domain-clustered Finance navigation (1 Dec): replaces the separate Zoho Books shell and flat list
 *  with workflow-grouped dropdowns — Dashboard, Sales & Collections (AR), Purchases & Suppliers (AP),
 *  Expenses & Payroll, Banking & Cash, and Accounting & BIR — shared by Finance, CEO, and Admin. */
const financeClusters = (dashboardTo: string, late = false): MenuItem[] => [
  { to: dashboardTo, label: "Dashboard", icon: LayoutDashboard, short: "Home" },
  folder(
    "Sales & Collections",
    Wallet,
    [
      { to: "/finance", label: "Orders to check", icon: ClipboardCheck, badge: "finance", short: "To check" },
      {
        to: "/finance/collect",
        label: "Money to collect",
        icon: Wallet,
        ...(late ? { badge: "latePayments" as const } : {}),
        short: "To collect",
      },
      { to: "/finance/received", label: "Money received", icon: Banknote, short: "Received" },
      { to: "/invoices", label: "Invoices", icon: FileText },
      { to: "/books/creditnotes", label: "Credit notes", icon: FileText },
      { to: "/finance/gl", label: "Guarantee letters", icon: HeartHandshake, short: "Letters" },
      { to: "/finance/promos", label: "Promos & bundles", icon: Gift, short: "Promos" },
      { to: "/returns", label: "Refunds & returns", icon: Undo2, badge: "refunds", short: "Refunds" },
      { to: "/customers", label: "Customers", icon: Users },
    ],
    "Sales",
  ),
  folder(
    "Purchases & Suppliers",
    ShoppingCart,
    [
      { to: "/books/purchaseorders", label: "Purchase orders", icon: ShoppingCart },
      { to: "/books/bills?view=unpaid", label: "Bills & EWT", icon: Receipt, short: "Bills" },
      { to: "/books/paymentsmade", label: "Payments made", icon: CreditCard },
      { to: "/books/vendorcredits", label: "Vendor credits", icon: Undo2 },
      { to: "/books/vendors", label: "Vendors", icon: Factory },
      { to: "/books/items", label: "Items", icon: Boxes },
    ],
    "Purchases",
  ),
  folder(
    "Expenses & Payroll",
    HandCoins,
    [
      { to: "/books/expenses", label: "Operating expenses", icon: Receipt },
      { to: "/finance/reimbursements", label: "MedRep reimbursements", icon: HandCoins, short: "Reimburse" },
      // Marketing activities to release and liquidations to post (MKTG).
      marketingLink,
      { to: "/finance/payroll", label: "Payroll to Books", icon: BookOpenCheck, short: "Payroll GL" },
    ],
    "Expenses",
  ),
  folder(
    "Banking & Cash",
    Landmark,
    [
      { to: "/books/banking", label: "Banking overview", icon: Landmark },
      { to: "/books/bankstatement", label: "Bank statements & rules", icon: FileBarChart },
      { to: "/books/reconcile", label: "Reconcile", icon: CheckCheck },
      { to: "/books/transfers", label: "Transfers", icon: ArrowLeftRight },
      { to: "/books/deposits", label: "Deposits", icon: Banknote },
    ],
    "Banking",
  ),
  folder(
    "Accounting & BIR",
    FileSpreadsheet,
    [
      { to: "/books/bir/readiness", label: "BIR readiness & TAMP", icon: ShieldCheck, short: "BIR" },
      { to: "/books/bir/returns", label: "BIR returns & DAT", icon: FileSpreadsheet },
      { to: "/books/bir/certificates", label: "Form 2307 & SAWT", icon: FileText },
      { to: "/books/bir/settings", label: "BIR tax settings", icon: Settings },
      { to: "/books/accounts", label: "Chart of accounts", icon: ListTree },
      { to: "/books/journals", label: "Manual journals", icon: BookOpenCheck },
      { to: "/books/reports", label: "Financial reports", icon: BarChart3 },
      // Every report Finance opens in one list, the kept ones and the report maker (PLAN 39).
      { to: "/reports", label: "All reports", icon: FilePlus2 },
      { to: "/reports/find", label: "Look it up", icon: Search },
      { to: "/books/locking", label: "Transaction locking", icon: Lock },
    ],
    "BIR",
  ),
];

const financeApp: Space = {
  key: "finance",
  label: "Finance",
  icon: HandCoins,
  tone: "bg-teal-600 text-white",
  groups: [
    {
      items: [
        ...financeClusters("/finance/overview"),
        { to: "/desk/team?desk=finance", label: "Finance team figures", icon: BarChart3 },
        { to: "/reports/app/finance", label: "Finance reports", icon: FileBarChart },
      ],
    },
  ],
};

const dispatchApp: Space = {
  key: "dispatch",
  label: "Dispatch",
  icon: Truck,
  tone: "bg-sky-700 text-white",
  groups: [
    {
      items: [
        { to: "/dispatch", label: "Orders to check", icon: ClipboardCheck, badge: "dispatch" },
        { to: "/shipments", label: "On the road", icon: Truck },
        { to: "/dispatch/hold", label: "On hold", icon: TriangleAlert, badge: "dispatchHeld" },
        { to: "/returns?status=approved", label: "Returns to check", icon: PackageX, badge: "returnsToCheck" },
        { to: "/reports/app/dispatch", label: "Dispatch reports", icon: BarChart3 },
      ],
    },
  ],
};

/** The Online desk's enquiries, as the CEO and the Admin step into them. */
const onlineApp: Space = {
  key: "online",
  label: "Online",
  icon: Inbox,
  tone: "bg-emerald-700 text-white",
  groups: [
    {
      items: [
        { to: "/leads", label: "Leads & enquiries", icon: Inbox, short: "Leads" },
        { to: "/inbox", label: "Inbox", icon: MessagesSquare, badge: "inbox" },
        { to: "/to-call", label: "Refills due", icon: Pill, badge: "refills" },
        { to: "/patients", label: "Patients", icon: Users },
        { to: "/points", label: "Points", icon: Gift },
        { to: "/channels", label: "Channels", icon: Radio },
        { to: "/settings", label: "Company details", icon: Building2 },
        { to: "/reports/app/online", label: "Online reports", icon: BarChart3, also: ["/reports/online/business"] },
      ],
    },
  ],
};

/** PAP (Aryan, 22 Nov: a process, not a channel): every guarantee-letter case in one place,
 *  whichever channel the patient came from, with the step it is at and where its sale counts. */
const papApp: Space = {
  key: "pap",
  label: "PAP",
  icon: HeartHandshake,
  tone: "bg-rose-600 text-white",
  groups: [
    {
      items: [
        // Each named as its page names itself, as PAP's and Finance's own menus (29 Nov, the re-check:
        // "Guarantee-letter cases" opened "PAP cases", "Guarantee letters' money" "Guarantee letters").
        { to: "/pap", label: "PAP cases", icon: HeartHandshake },
        // Their money, months after the delivery: marked by PAP, confirmed by Finance (26 Nov).
        { to: "/finance/gl", label: "Guarantee letters", icon: Banknote },
        { to: "/reports/app/pap", label: "PAP reports", icon: BarChart3 },
      ],
    },
  ],
};

const reportsApp: Space = {
  key: "reports",
  label: "Reports",
  icon: BarChart3,
  tone: "bg-violet-600 text-white",
  groups: [
    {
      items: [
        // Every report in one list, with a search and stars; the report maker beside it (7 Dec).
        { to: "/reports", label: "All reports", icon: BarChart3 },
        // Type a medicine, a person, a customer, a batch: tick what to see (Aryan, 9 Dec, PLAN 46).
        { to: "/reports/find", label: "Look it up", icon: Search },
        { to: "/reports/new", label: "Create a report", icon: FilePlus2 },
        // One person, any days (it was "Custom report" until the report maker came, 7 Dec).
        { to: "/custom-report", label: "Person report", icon: FileBarChart },
      ],
    },
    {
      title: "Sales",
      items: [
        // One page for sales by channel, the CEO's report with its print and CSV (22 Nov).
        { to: "/key-reports/channels", label: "By channel", icon: Users },
        { to: "/team", label: "By person", icon: User },
        { to: "/team-scores", label: "Scorecards", icon: Gauge },
        { to: "/to-call", label: "Customers to call", icon: PhoneCall, badge: "refills" },
        { to: "/collections", label: "Collections", icon: HandCoins },
        { to: "/huddle", label: "Evening huddles", icon: Megaphone },
        { to: "/rx/field", label: "Rx field team", icon: Stethoscope },
        { to: "/b2b/team", label: "B2B team", icon: Building2 },
        { to: "/clidp/team", label: "CLIDP", icon: FileText },
        { to: "/clidp/road", label: "CLIDP pharmacies", icon: Building2 },
        // Government tenders, side by side: found, bid, how they went. Not a folder here: this app sits
        // inside the CEO's and the Admin's "Reports" folder, and a folder inside a folder shows as one link.
        { to: "/tenders", label: "Tenders", icon: FileText },
        { to: "/tenders/finder", label: "Tender finder", icon: Search },
        { to: "/tenders/report", label: "Bid report", icon: FileText },
        { to: "/targets", label: "Targets", icon: Target },
        // The sales incentives by My KPIs (20 Dec): the CEO sets the slabs.
        { to: "/incentives", label: "Sales incentives", icon: BadgePercent },
      ],
    },
    {
      title: "Office",
      items: [
        { to: "/work-logs", label: "Work logs", icon: NotebookPen },
        { to: "/reports/regulatory", label: "Pipeline & registrations", icon: FlaskConical },
      ],
    },
  ],
};

/** HR as the CEO and the Admin open it: the reports. HR's own desk does the work (joiners,
 *  records, putting days right, leave). */
const hrApp: Space = {
  key: "hr",
  label: "HR",
  icon: CalendarClock,
  tone: "bg-teal-600 text-white",
  groups: [
    {
      items: [
        { to: "/hr/report", label: "Attendance Report", icon: BarChart3 },
        { to: "/hr/leave?view=approved", label: "Leave", icon: CalendarDays },
        { to: "/hr/payroll", label: "Payroll", icon: Wallet },
        { to: "/hr/holidays", label: "Holidays", icon: CalendarHeart },
        { to: "/hr/people", label: "Employees", icon: Users },
        { to: "/reports/app/hr", label: "Custom Reports", icon: FileBarChart },
      ],
    },
  ],
};

/** Field as the CEO and the Admin open it (docs/PLAN.md 22): everyone's day, visits, tour plans,
 *  expenses, customers and reports, read from the top of the tree (the team switch narrows it). */
const fieldApp: Space = {
  key: "field",
  label: "Field",
  icon: CalendarCheck,
  tone: "bg-sky-600 text-white",
  groups: [
    {
      items: [
        { to: "/field/team", label: "Team today", icon: Users },
        { to: "/visits", label: "Visits", icon: CalendarCheck },
        { to: "/field/plan?view=team", label: "Tour plans", icon: CalendarRange },
        { to: "/visits/expenses?waiting=1", label: "Expenses waiting", icon: Receipt },
        // KOLs, hospitals, KBLs open from Team today's "Customers" (30 Nov: a repeat of the
        // customer lists; the page stays).
        // The field's are visits; a call is a phone call (Aryan, 29 Nov).
        { to: "/field/reports", label: "Visit reports", icon: BarChart3 },
        { to: "/field/report", label: "Visits report", icon: CalendarCheck },
        { to: "/visits/calendar", label: "Calendar", icon: CalendarDays },
        { to: "/field/live", label: "People today", icon: MapPin },
        { to: "/field/samples", label: "Samples & gifts", icon: Gift, badge: "samplesToDecide" },
        { to: "/reports/app/field", label: "Field reports", icon: FileBarChart },
      ],
    },
  ],
};

const ADMIN_ONLY_PAGES = ["/channels", "/settings"];
/** The apps on the Admin's and the CEO's page of apps, in order. */
export const appsFor = (me: Me): Space[] =>
  APP_ROLES.includes(me.role)
    ? [
        ordersApp(me),
        // Channels and Company details are the Admin's alone (the server refuses anyone else), so
        // the CEO's Online app doesn't list two pages that would only say "not allowed".
        me.role === "admin"
          ? onlineApp
          : { ...onlineApp, groups: onlineApp.groups.map((group) => ({ ...group, items: group.items.filter((item) => !ADMIN_ONLY_PAGES.includes(item.to)) })) },
        ...(hasPap(me) ? [papApp] : []),
        financeApp,
        dispatchApp,
        inventoryApp(me),
        customersApp(me),
        fieldApp,
        hrApp,
        // Targets and the sales incentives are the CEO's (1 Dec, 20 Dec): not on the Admin's Reports.
        me.role === "admin"
          ? { ...reportsApp, groups: reportsApp.groups.map((group) => ({ ...group, items: group.items.filter((item) => item.to !== "/targets" && item.to !== "/incentives") })) }
          : reportsApp,
      ]
    : [];

/** How long each desk keeps an order, and who is late: for the desks, team leads and the CEO. */
const speedLink: MenuItem = { to: "/speed", label: "Speed", icon: Timer };
/** The Territory Map (30 Nov: "open it for the CEO and the MedReps too"; renamed and put right
 *  after Home: "most things will be managed from here"). */
const placesLink: MenuItem = { to: "/places", label: "Territory Map", icon: MapIcon };
/** Who looks the map up: the desks that read who holds the places, the leads and heads, and the
 *  MedReps in the field (those with the field visits folder), who see their own area on it. Not the
 *  office, telesales or Online desk sellers: they have no towns. */
const MAP_ROLES: Role[] = ["ceo", "admin", "management", "team_lead", "manager", "medrep"];
const SPEED_ROLES: Role[] = ["ceo", "management", "finance", "dispatch", "team_lead", "manager"];
/** Each of the desk's people: given, done, time per order, late (18 Nov). */
const teamFiguresLink: MenuItem = { to: "/desk/team", label: "Team figures", icon: BarChart3, short: "Team" };
/** The desks whose Team figures sit at the foot of Look up. Finance's menu is being rebuilt on its
 *  own (29 Nov): its Team figures stays where its menu puts it. */
const FIGURES_AT_THE_FOOT: Role[] = ["management", "dispatch"];

/** Messages on everyone's desk: what needs them, the news (no bell to miss), and the chats. */
const messagesLink: MenuItem = folder(
  "Messages",
  MessageCircle,
  [
    // Every decision waiting on the person, from every desk, in one list (ERP phase 2).
    { to: "/decisions", label: "To decide", icon: ListChecks, badge: "decisions" },
    // A customer's complaint or a side-effect, reported by anyone, handled by Regulatory.
    { to: "/complaints", label: "Complaints & side-effects", icon: ShieldAlert },
    { to: "/messages?box=important", label: "Needs you", icon: BellRing, badge: "important" },
    { to: "/messages?box=updates", label: "Updates", icon: Inbox, badge: "updates" },
    { to: "/messages", label: "Chats", icon: MessageCircle, badge: "messages" },
  ],
  "Messages",
);

/** Each role's own desk, with "Me" (their own leave, forms and payslips) and Messages at the foot
 *  of its work, and Speed with what they look things up in: few links, folders for the rest
 *  (Aryan, 15 Nov: less clutter). */
function deskFor(me: Me): Space {
  const desk = withWorks(me, ownDesk(me));
  const space = withVacantSeats(me, withSalesLinks(me, desk));
  const [first, ...rest] = space.groups;
  if (!first) return space;
  const listed = allItems(space.groups.flatMap((group) => group.items));
  // Their own leave, payslips and papers are in their portal since 4 Dec 2026 (portalSpace), not
  // in each app: an app carries only the work.
  const speed =
    SPEED_ROLES.includes(me.role) && !listed.some((item) => item.to === "/speed")
      ? [speedLink]
      : [];
  // Each desk person's figures in the same place on the desks' menus (29 Nov, the office pages'
  // check: Management's was second, Dispatch's in the middle of Look up): at the foot of Look up,
  // beside Speed, the desk's other figures.
  const figures =
    FIGURES_AT_THE_FOOT.includes(me.role) && !listed.some((item) => item.to === teamFiguresLink.to) ? [teamFiguresLink] : [];
  const [lookUp, ...others] = rest;
  // A lead's or a head's desk is long: the same links, under three headings (the day's work, the
  // team, what they look things up in) so it doesn't read as one long list. Nothing is taken off
  // (Aryan, 17 Nov), and the phone's tab bar keeps the links it had.
  const sorted = LEAD_ROLES.includes(me.role) ? sortLead(first.items) : null;
  // A seller's look-ups (the stock) sit under Look up too, below their own work (19 Nov); the
  // Online desk's as well (22 Nov).
  const seller = !sorted && (me.role === "medrep" || me.role === "online");
  const sellerLookUp = seller ? first.items.filter((item) => SELLER_LOOK_UP.includes(item.to)) : [];
  // Management approves orders: the calls and the sales figures are what it looks up (22 Nov).
  const deskLookUp = me.role === "management" ? first.items.filter((item) => !item.children && MANAGEMENT_LOOK_UP.includes(item.to)) : [];
  const own = first.items.filter((item) => !sellerLookUp.includes(item) && !deskLookUp.includes(item));
  // Aryan, 22 Nov: "what can be grouped, group": a seller's score, calls and sales figures go in
  // one "My numbers" folder; a lead's loose team links (targets, scorecards, calls, sales figures)
  // in one "Team numbers" folder. Every link stays, in its folder.
  const work = sorted ? sorted.work : seller ? numbersTogether(own) : own;
  const found = [...(sorted ? sorted.lookUp : []), ...deskLookUp];
  const team = looseTogether(sorted?.team ?? []);
  const map =
    MAP_ROLES.includes(me.role) && !listed.some((item) => item.to === placesLink.to) && (me.role !== "medrep" || listed.some(isFieldFolder))
      ? [me.role === "medrep" ? { ...placesLink, label: "My territory" } : placesLink]
      : [];
  // The Territory Map right after Home (Aryan, 30 Nov: "most things will be managed from here").
  const homeAt = work.findIndex((item) => item.to === APP_HOME);
  const withMap = map.length ? [...work.slice(0, homeAt + 1), ...map, ...work.slice(homeAt + 1)] : work;
  // Quotations right under the orders (PLAN 38); the phone's bottom bar keeps the links it had.
  const workWithMap = withQuotations(me, withMap);
  const lookUpItems = [...(lookUp?.items ?? []), ...found, ...sellerLookUp, ...figures, ...speed];
  // Their own leave, payslips and messages at the foot of every menu, under the work (19 Nov: "each
  // one's own things on top").
  // The CEO's and the Admin's messages (decisions to take) stay at the top with their work.
  const personal = [messagesLink];
  const onTop = me.role === "ceo" || me.role === "admin";
  return {
    ...space,
    // The phone's bottom bar keeps its links (the map sits in the menu, not the four tabs).
    ...(sorted ? { tabs: first.items } : map.length || workWithMap !== withMap ? { tabs: space.tabs ?? work } : {}),
    groups: [
      { ...first, items: onTop ? [...workWithMap, ...personal] : workWithMap },
      ...(team.length ? [{ title: "Team", items: team }] : []),
      ...(lookUpItems.length ? [{ title: "Look up", ...(lookUp ?? {}), items: lookUpItems }] : []),
      ...others,
      ...(personal.length && !onTop ? [{ divider: true, items: personal }] : []),
    ],
  };
}

// ------------------------------------------------------------------ Sales Hub

/** The seller roles: they all open Sales Hub, in place of the MedReps, Team leads and Heads doors
 *  (PLAN 47, 10 Dec 2026). */
export const SELLER_ROLES: Role[] = ["medrep", "team_lead", "manager"];
/** Whether the company has PAP (our control panel's switch, 11 Dec 2026: PAP is ours, not every
 *  company's). An older answer without the list: it has. */
export const hasPap = (me: Pick<Me, "features"> | null | undefined): boolean => (me?.features ?? ["pap"]).includes("pap");
/** The PAP channel's people: the PAP section of Sales Hub is theirs. */
export const papPerson = (me: Pick<Me, "channel" | "features">): boolean => me.channel?.code === "PAP" && hasPap(me);

/** PAP's own pages: off every menu in a company without PAP. */
const PAP_ONLY = ["/pap", "/reports/app/pap"];
/** A menu without PAP's own pages (an empty folder goes too). */
export function withoutPap(space: Space): Space {
  const keep = (item: MenuItem): MenuItem[] => {
    if (item.children) {
      const children = item.children.flatMap(keep);
      if (!children.length) return [];
      return [{ ...item, to: children.some((kid) => kid.to === item.to) ? item.to : (children[0]?.to ?? item.to), children }];
    }
    return underAny(item.to, PAP_ONLY) ? [] : [item];
  };
  const { cta, ...rest } = space;
  return {
    ...rest,
    ...(cta && !underAny(cta.to, PAP_ONLY) ? { cta } : {}),
    groups: space.groups.map((group) => ({ ...group, items: group.items.flatMap(keep) })).filter((group) => group.items.length > 0),
    ...(space.tabs ? { tabs: space.tabs.flatMap(keep) } : {}),
  };
}

/** The Customers section: the customers, doctors, hospitals, visits, the map, leads and enquiries,
 *  calls (what was CRM's own app for a day, 10 Dec 2026). */
const CUSTOMER_PATHS = [
  "/customers",
  "/my/area",
  "/hospital-board",
  "/hospitals/country",
  "/to-call",
  "/rx/doctors",
  "/field",
  "/visits",
  "/places",
  "/b2b/prospects",
  "/b2b/accounts",
  "/clidp/road",
  "/clidp/listings",
  "/mt/chains",
  "/mt/listings",
  "/leads",
  "/inbox",
  "/calls",
  "/headquarters",
  "/huddle",
];
/** Field's pages (PLAN 50, 14 Dec 2026): the day, the visits, the tour plan, expenses, samples and
 *  the evening huddle, for whoever opens Field (a field MedRep, a lead or head with field people). */
const FIELD_PATHS = ["/field", "/visits", "/me/samples", "/huddle"];
/** The PAP section: the cases and the guarantee letters' money. */
const PAP_PATHS = ["/pap", "/finance/gl"];
/** A lead's team attendance and leave: their approvals sit in the portal (PLAN 47, step 5). */
const TEAM_PORTAL_PATHS = ["/hr/attendance", "/hr/leave"];

const pathOf = (to: string) => to.split("?")[0] ?? "";
const underAny = (to: string, paths: string[]) => {
  const path = pathOf(to);
  return paths.some((one) => path === one || path.startsWith(`${one}/`));
};

export type SellerSection = "sell" | "customers" | "pap" | "field";
/** Where a seller's page sits: Sell, Customers or PAP in Sales Hub, or the portal; Home and the
 *  messages where they always were. */
export function sellerSectionOf(me: Pick<Me, "channel" | "features" | "field">, to: string): SellerSection | "portal" | "all" {
  const path = pathOf(to);
  if (path === APP_HOME || path === "/messages") return "all";
  if (underAny(to, TEAM_PORTAL_PATHS)) return "portal";
  // PAP's people work the cases in their own section; any other seller follows their patients with
  // PAP from Sell (read only, the order form's "Hand to PAP").
  if (underAny(to, PAP_PATHS)) return papPerson(me) ? "pap" : "sell";
  // Who opens Field works the field there (PLAN 50); everyone else keeps those pages in the CRM.
  if (me.field && underAny(to, FIELD_PATHS)) return "field";
  if (underAny(to, CUSTOMER_PATHS)) return "customers";
  return "sell";
}

/** A seller's whole menu, as their role and channel make it: Sales Hub puts it in sections (the
 *  tests check no page is lost). */
export const wholeSellerMenu = (me: Me): Space => deskFor(me);

/** A seller's menu cut to the pages of some sections (a folder left with one page is that page). */
function sellerPick(me: Me, wanted: (of: SellerSection | "portal" | "all") => boolean) {
  const keep = (item: MenuItem): MenuItem[] => {
    if (item.children) {
      const children = item.children.flatMap(keep);
      if (!children.length) return [];
      if (children.length === 1 && item.children.length > 1) return children;
      return [{ ...item, to: children[0]?.to ?? item.to, children }];
    }
    return wanted(sellerSectionOf(me, item.to)) ? [item] : [];
  };
  return keep;
}

/** Sales Hub (PLAN 47; 14 Dec 2026, PLAN 49: the customers went back to the CRM): the seller's own
 *  menu, its selling first (orders, quotations, collections, the numbers), then PAP for PAP's
 *  people. My team (leads and heads) and Look up keep their selling pages; a lead's team leave and
 *  attendance are in the portal instead. */
export function salesHub(me: Me, space: Space): Space {
  const sell = sellerPick(me, (of) => of === "sell" || of === "all");
  const pap = sellerPick(me, (of) => of === "pap");
  const rest = sellerPick(me, (of) => of !== "portal" && of !== "customers" && of !== "field");
  const groups: MenuGroup[] = [];
  space.groups.forEach((group, at) => {
    if (at === 0 && !group.title && !group.divider) {
      groups.push({ items: group.items.flatMap(sell) });
      groups.push({ title: "PAP", items: group.items.flatMap(pap) });
      return;
    }
    groups.push({ ...group, ...(group.title === "Team" ? { title: "My team" } : {}), items: group.items.flatMap(rest) });
  });
  // The seller's customers in Sales Hub too (15 Dec, the developer: "where are my customers here?"):
  // the same page as the CRM's, first under Look up, so a seller doesn't switch apps to find them.
  // Its own name on this seller's menu (Patients, Doctors & patients…), as the CRM calls it.
  const theirs = allItems(space.groups.flatMap((group) => group.items)).find((item) => item.to === "/customers" && !item.children);
  const customersLink: MenuItem = { to: "/customers", label: theirs?.label ?? "Customers", icon: theirs?.icon ?? Users };
  const lookUpAt = groups.findIndex((group) => group.title === "Look up");
  if (!groups.some((group) => allItems(group.items).some((item) => pathOf(item.to) === "/customers"))) {
    const found = groups[lookUpAt];
    if (found) groups[lookUpAt] = { ...found, items: [customersLink, ...found.items] };
    else groups.push({ title: "Look up", items: [customersLink] });
  }
  const { cta2: _visit, ...plain } = space;
  return {
    ...plain,
    key: "saleshub",
    label: "Sales Hub",
    icon: ClipboardList,
    groups: groups.filter((group) => group.items.length > 0),
    ...(space.tabs ? { tabs: space.tabs.flatMap(rest).slice(0, 5) } : {}),
  };
}

/** The CRM (PLAN 49, 14 Dec 2026: its own app again): its Dashboard first, Today (who needs action), the customers,
 *  doctors, hospitals, prospects and accounts, leads, calls and refills, the visits and the field,
 *  the deals and the clean-up; My team's customer pages for leads and heads. Its own action is the
 *  visit; an order is Sales Hub's. */
export function crmApp(me: Me, space: Space): Space {
  const dashboard: MenuItem = { to: APP_HOME, label: "Dashboard", icon: LayoutDashboard, short: "Home" };
  const today: MenuItem = { to: "/crm/today", label: "Today", icon: BellRing };
  const own = sellerPick(me, (of) => of === "customers");
  const messages = sellerPick(me, (of) => of === "all");
  const groups: MenuGroup[] = [];
  space.groups.forEach((group, at) => {
    if (at === 0 && !group.title && !group.divider) {
      groups.push({ items: [dashboard, today, ...group.items.flatMap(own), ...CRM_OWN] });
      return;
    }
    groups.push({
      ...group,
      ...(group.title === "Team" ? { title: "My team" } : {}),
      items: group.items.flatMap(own).concat(group.items.flatMap(messages).filter((item) => pathOf(item.to) !== APP_HOME)),
    });
  });
  const tabs = [dashboard, today, ...(space.tabs ?? []).flatMap(own)].slice(0, 5);
  return {
    ...space,
    key: "crm",
    label: "CRM",
    icon: Users,
    tone: "bg-emerald-600 text-white",
    groups: groups.filter((group) => group.items.length > 0),
    tabs,
    cta: space.cta2 && !me.field ? { to: space.cta2.to, label: space.cta2.label, short: "Visit" } : undefined,
    cta2: undefined,
  };
}

/** Field (PLAN 50, 14 Dec 2026), an app of its own for the field: its Dashboard (the field's four
 *  KPIs), the day, the tour plan, visits, expenses and samples; for a lead or head, the team's
 *  field work (Team today, approvals, reports, People today). A field MedRep's customers are here
 *  too (they open no CRM); a lead's stay in the CRM. Its own action is the visit. */
export function fieldAppOf(me: Me, space: Space): Space {
  const rep = me.role === "medrep";
  // A field MedRep's Home is Today (15 Dec 2026: one Today page; the KPIs on My numbers).
  const dashboard: MenuItem = rep
    ? { to: APP_HOME, label: "Today", icon: Smartphone, short: "Today" }
    : { to: APP_HOME, label: "Dashboard", icon: LayoutDashboard, short: "Home" };
  const picked = sellerPick(me, (of) => of === "field" || (rep && of === "customers"));
  // Today is the Home, so My day (/field) is not listed again.
  const withoutDay = (item: MenuItem): MenuItem | null => {
    if (!item.children) return pathOf(item.to) === "/field" ? null : item;
    const children = item.children.filter((child) => pathOf(child.to) !== "/field");
    return children.length ? { ...item, to: children[0]?.to ?? item.to, children } : null;
  };
  const own = (item: MenuItem): MenuItem[] => {
    const kept = rep ? withoutDay(item) : item;
    return kept ? picked(kept) : [];
  };
  const numbers: MenuItem[] = rep ? [{ to: "/field/numbers", label: "My numbers", icon: Gauge }] : [];
  const messages = sellerPick(me, (of) => of === "all");
  const groups: MenuGroup[] = [];
  space.groups.forEach((group, at) => {
    if (at === 0 && !group.title && !group.divider) {
      groups.push({ items: [dashboard, ...group.items.flatMap(own), ...numbers] });
      return;
    }
    groups.push({
      ...group,
      ...(group.title === "Team" ? { title: "My team" } : {}),
      items: group.items.flatMap(own).concat(group.items.flatMap(messages).filter((item) => pathOf(item.to) !== APP_HOME)),
    });
  });
  const tabs = [dashboard, ...(space.tabs ?? []).flatMap(own)].slice(0, 5);
  return {
    ...space,
    key: "field",
    label: "Field",
    icon: MapPin,
    tone: "bg-sky-600 text-white",
    groups: groups.filter((group) => group.items.length > 0),
    tabs,
    cta: space.cta2 ? { to: space.cta2.to, label: space.cta2.label, short: "Visit" } : undefined,
    cta2: undefined,
  };
}

/** The CRM's own pages (PLAN 49): the deals and the clean-up of the customer list. */
const CRM_OWN: MenuItem[] = [
  { to: "/crm/deals", label: "Deals", icon: Handshake },
  { to: "/crm/clean-up", label: "Clean-up", icon: Sparkles },
];

/** Whether a menu lists the page open (its own path or one under it; Home only on Home). */
const listsPage = (space: Space, pathname: string) =>
  space.groups.some((group) =>
    allItems(group.items).some((item) => {
      const path = pathOf(item.to);
      return path === APP_HOME ? pathname === APP_HOME : pathname === path || pathname.startsWith(`${path}/`);
    }),
  );

/** A seller's menu on a page: the app this sign-in opened, unless the page is the other one's (an
 *  order's customer opened from Sales Hub shows the CRM's menu): the menu always names the page. */
export function sellerSpaceAt(me: Me, pathname: string): Space {
  const desk = withMarketing(me, deskFor(me));
  const hub = salesHub(me, desk);
  const crm = crmApp(me, desk);
  const field = me.field ? fieldAppOf(me, desk) : undefined;
  // A field MedRep's plain sign-in (no app named) opens Field, their own app (PLAN 50).
  const inField = field && (me.workspace === "field" || (!me.workspace && me.role === "medrep"));
  const now = me.workspace === "crm" ? crm : inField ? field : hub;
  if (listsPage(now, pathname)) return now;
  // A field MedRep opens no CRM: a page of the CRM's shows Field's menu (PLAN 50).
  const order = me.role === "medrep" && field ? [field, hub, crm] : [hub, crm, ...(field ? [field] : [])];
  return order.find((one) => one !== now && listsPage(one, pathname)) ?? now;
}

/** What a seller only looks things up in. */
const SELLER_LOOK_UP = ["/medicines"];
/** What Management only looks things up in, beside the orders it approves. */
const MANAGEMENT_LOOK_UP = ["/calls", "/sales-performance"];
/** A seller's own figures: their score, their calls, the day's sales. */
const NUMBER_LINKS = ["/my/score", "/calls", "/sales-performance"];

/** A seller's loose number links into their "My numbers" folder (made when there is none and two
 *  or more are loose), where the first of them stood. Nothing is taken off. */
function numbersTogether(items: MenuItem[]): MenuItem[] {
  const loose = items.filter((item) => !item.children && NUMBER_LINKS.includes(item.to));
  if (!loose.length) return items;
  const kept = items.find((item) => item.children && item.label === "My numbers");
  if (kept) {
    const more = loose.filter((one) => !kept.children?.some((kid) => kid.to === one.to));
    return items
      .filter((item) => !loose.includes(item))
      .map((item) => (item === kept ? { ...kept, children: [...(kept.children ?? []), ...more] } : item));
  }
  if (loose.length < 2) return items;
  const before = items.slice(0, items.indexOf(loose[0] as MenuItem)).filter((item) => !loose.includes(item)).length;
  const rest = items.filter((item) => !loose.includes(item));
  rest.splice(before, 0, folder("My numbers", Gauge, loose, "Numbers"));
  return rest;
}

/** A lead's loose team links (not in a folder) into one "Team numbers" folder, where the first
 *  of them stood; one alone stays as it is. Nothing is taken off. */
function looseTogether(items: MenuItem[]): MenuItem[] {
  const loose = items.filter((item) => !item.children);
  if (loose.length < 2) return items;
  const before = items.slice(0, items.indexOf(loose[0] as MenuItem)).filter((item) => item.children).length;
  const rest = items.filter((item) => item.children);
  rest.splice(before, 0, folder("Team numbers", Gauge, loose, "Numbers"));
  return rest;
}

/** A lead's vacant seats (HR-PLAN, moves and vacant seats): under their My team, beside the
 *  whole team; they give a vacant area to one of their people from there. */
function withVacantSeats(me: Me, space: Space): Space {
  if (!LEAD_ROLES.includes(me.role)) return space;
  const link: MenuItem = { to: "/vacant-seats", label: "Vacant seats", icon: UserX };
  let added = false;
  const into = (items: MenuItem[]): MenuItem[] =>
    items.map((item) => {
      if (added || !item.children) return item;
      if (item.children.some((kid) => kid.to === "/my-team")) {
        added = true;
        const at = item.children.findIndex((kid) => kid.to === "/my-team") + 1;
        return { ...item, children: [...item.children.slice(0, at), link, ...item.children.slice(at)] };
      }
      return { ...item, children: into(item.children) };
    });
  const groups = space.groups.map((group) => ({ ...group, items: into(group.items) }));
  return { ...space, groups };
}

/** Calls and the daily sales performance on every selling desk and those above them (18 Nov,
 *  the B2B team's Google Form and end-of-day Excel, now here). */
const CALL_ROLES: Role[] = ["medrep", "team_lead", "manager", "online"];
const PERFORMANCE_ROLES: Role[] = [...CALL_ROLES, "ceo", "management", "admin"];
function withSalesLinks(me: Me, space: Space): Space {
  const [first, ...rest] = space.groups;
  if (!first || !PERFORMANCE_ROLES.includes(me.role)) return space;
  const listed = allItems(space.groups.flatMap((group) => group.items)).map((item) => item.to);
  const own = CALL_ROLES.includes(me.role) && !LEAD_ROLES.includes(me.role);
  const add: MenuItem[] = [
    // An Rx CHC's phone log says "phone", apart from his visits to the doctors (once named calls).
    ...(listed.includes("/calls")
      ? []
      : [{ to: "/calls", label: own ? (me.channel?.code === "RX" ? "My phone calls" : "My calls") : "Calls", icon: PhoneCall }]),
    // The Admin sets the company up; sales figures are the CEO's and the leads' (Aryan, 18 Nov). A
    // menu with Sales vs target opens Sales performance from there (PLAN 272).
    ...(listed.includes("/sales-performance") || listed.includes("/sales-vs-target") || me.role === "admin"
      ? []
      : [{ to: "/sales-performance", label: "Sales performance", icon: TrendingUp }]),
  ];
  return { ...space, groups: [{ ...first, items: [...first.items, ...add] }, ...rest] };
}

const LEAD_ROLES: Role[] = ["team_lead", "manager"];
/** Links about the people under a lead: their team, scores, targets, visits and attendance. */
const TEAM_LINKS = ["/my-team", "/sales-vs-target", "/team-scores", "/targets", "/hr/attendance", "/field/report", "/rx/field", "/calls", "/sales-performance"];
/** The patients' refills page, as the Home's Patients' refills card opens it (the Country Mentor's
 *  menu, 28 Nov). */
const PATIENT_REFILLS = "/to-call?kind=patient";
/** What a lead looks things up in: customers and the stock (and the Country Mentor's patients'
 *  refills, with his customers; every other lead's call list stays with their day's work). */
const LOOK_UP_LINKS = ["/customers", "/medicines", PATIENT_REFILLS];
/** Splits a lead's links into the day's work, the team and the look-ups, keeping their order. A
 *  "Team" heading over a single link would say nothing, so one team link stays with the work. */
function sortLead(items: MenuItem[]): { work: MenuItem[]; team: MenuItem[]; lookUp: MenuItem[] } {
  const looked = (item: MenuItem) => LOOK_UP_LINKS.includes(item.to) || Boolean(item.lookUp);
  const lookUp = items.filter(looked);
  const rest = items.filter((item) => !looked(item));
  const team = rest.filter((item) => TEAM_LINKS.includes(item.to));
  if (team.length < 2) return { work: rest, team: [], lookUp };
  return { work: rest.filter((item) => !TEAM_LINKS.includes(item.to)), team, lookUp };
}

/** The field folder: the one with My visits in it. */
const isFieldFolder = (item: MenuItem) => Boolean(item.children?.some((child) => child.to === "/visits"));

/** Office or field (docs/PLAN.md 29): the seat's kind decides the field's pages. An office seat
 *  loses the field folder (My day, visits, tour plan, expenses, samples) and "Visit a doctor"; a field
 *  seat whose channel sells by phone gets the folder, before their numbers. */
export function withWorks(me: Me, space: Space): Space {
  if (me.role !== "medrep" || !me.works) return space;
  const items = space.groups.flatMap((group) => group.items);
  const has = items.some(isFieldFolder);
  if (me.works === "office") {
    if (!has && space.cta2?.to !== "/field") return space;
    const { cta2, ...rest } = space;
    return {
      ...rest,
      ...(cta2 && cta2.to !== "/field" ? { cta2 } : {}),
      groups: space.groups.map((group) => ({ ...group, items: group.items.filter((one) => !isFieldFolder(one)) })),
      ...(space.tabs ? { tabs: space.tabs.filter((one) => !isFieldFolder(one) && one.to !== "/field") } : {}),
    };
  }
  if (has) return space;
  const [first, ...others] = space.groups;
  if (!first) return space;
  const numbers = first.items.findIndex((one) => one.label === "My numbers");
  const stock = first.items.findIndex((one) => one.to === stockLink.to);
  const at = numbers >= 0 ? numbers : stock >= 0 ? stock : first.items.length;
  const visits = fieldFolder("Visits", "My visits");
  return { ...space, groups: [{ ...first, items: [...first.items.slice(0, at), visits, ...first.items.slice(at)] }, ...others] };
}

/** Each role's own desk: only that person's work, and one link into the shared stock (not HR's). */
function ownDesk(me: Me): Space {
  const desk = (items: MenuItem[], icon: LucideIcon = House): Space => ({
    key: "desk",
    label: seatWords(me).desk,
    icon,
    tone: "bg-brand text-white",
    // HR's work is people, leave and pay: no stock (26 Nov; the API refuses it too).
    groups: [{ items: me.role === "hr" ? items : [...items, stockLink] }],
  });
  switch (me.role) {
    case "medrep": {
      // The Online channel's MedRep sits in the office: the Online desk first, then their orders.
      if (officeMedrep(me))
        return {
          ...desk([
            home,
            { to: "/leads", label: "Leads & enquiries", icon: Inbox, short: "Leads" },
            { to: "/inbox", label: "Inbox", icon: MessagesSquare, badge: "inbox" },
            // Their guarantee-letter cases, which the PAP person works (22 Nov), named as the page
            // names them (29 Nov, the full check: "With PAP" opened "My patients with PAP").
            { to: "/pap", label: "My patients with PAP", icon: HeartHandshake },
            { ...toCallLink(me, "Refills"), icon: Pill },
            ordersLink("My orders"),
            { to: "/customers", label: "Patients", icon: Users },
            { to: "/points", label: "Points", icon: Gift },
            numbersFolder(),
          ]),
          cta: { to: "/leads?new=1", label: "New lead" },
        };
      // Every seller's menu (Aryan, 19 Nov: "their own things on top, bundled, no clutter"): their
      // day's work first (the list to call, their orders, their customers), what belongs together
      // in one folder, their numbers in one, and what they only look up at the foot.
      // A Hospital CHC: the day of the Hospital CHC Playbook, in its order (docs/PLAN.md 16.1).
      if (me.channel?.code === "HOSP") {
        const bidding = /bidding/i.test(me.title ?? "");
        return {
          ...desk([
            home,
            ordersLink("My orders"),
            folder(
              "Hospitals",
              Building2,
              [
                { to: "/hospital-board", label: "My hospitals", icon: Building2 },
                toCallLink(me),
                collectionsLink,
                // Every customer of the area (hospitals, and their doctors and patients): it said
                // "Hospital list" (22 Nov). Not seat-words' "My hospitals": that is the board above.
                customersLink("All my customers", Building2),
              ],
              "Hospitals",
            ),
            fieldFolder("Visits", "My visits"),
            // The Government Account's bidding coachee works tenders; the CHCs declare the 7 PM huddle
            // (a report of the day, not a number: its own link, 25 Nov).
            ...(bidding ? [tendersFolder] : [{ to: "/huddle", label: "Tonight's huddle", icon: Megaphone }]),
            numbersFolder(),
          ]),
          cta: newOrder,
        };
      }
      // B2B Telesales (docs/PLAN.md 16.4): the NBD hunts new accounts, the CRR keeps them buying.
      if (b2bRole(me) === "nbd")
        return {
          ...desk([
            home,
            folder(
              "Prospects",
              Building2,
              [
                { to: "/b2b/prospects", label: "My prospects", icon: Building2 },
                { to: "/b2b/prospects?view=handed", label: "Handed over", icon: UserCheck },
              ],
              "Prospects",
            ),
            ordersLink("My orders"),
            { ...callsLink, short: "Calls" },
            numbersFolder(),
          ]),
          cta: newOrder,
        };
      // The CRR (Aryan, 19 Nov): their accounts' delivered orders, whether each ordered again, and a
      // call to the ones who didn't. The accounts due to reorder come first.
      if (b2bRole(me) === "crr")
        return {
          ...desk([
            home,
            toCallLink(me, "Call"),
            { to: "/b2b/accounts", label: seatWords(me).myCustomers, icon: Building2, short: "Accounts" },
            folder(
              "My orders",
              ClipboardList,
              [
                { to: "/orders", label: "All my orders", icon: ClipboardList, badge: "sentBack" },
                { to: "/orders?stage=delivered", label: "Delivered", icon: PackageCheck },
              ],
              "Orders",
            ),
            callsLink,
            collectionsLink,
            numbersFolder(),
          ]),
          cta: newOrder,
        };
      // Government Bidding's coordinators (docs/PLAN.md 16.6): their bids are all in the Bidding app
      // (the bidding team, 3 Dec 2026: "they are all in bidding"); here their orders and money.
      if (me.channel?.code === "BID")
        return {
          // Their numbers are their calls and the day's sales (no scorecard yet).
          ...desk([home, ordersLink("My orders"), collectionsLink, numbersFolder([], false)]),
          cta: newOrder,
        };
      // CLIDP (Sales and Marketing, docs/PLAN.md 16.5): bulk to distributors under their listings.
      if (b2bRole(me) === "clidp")
        return {
          ...desk([
            home,
            folder(
              "Accounts",
              Building2,
              [
                { to: "/clidp/road", label: "Pharmacies and distributors", icon: Building2 },
                myCustomersLink(me, Building2),
                toCallLink(me),
                { to: "/clidp/listings", label: "Listings", icon: FileText },
                // What the accounts owe sits with the accounts (22 Nov: loose links grouped).
                collectionsLink,
              ],
              "Accounts",
            ),
            ordersLink("My orders"),
            numbersFolder([], false),
          ]),
          cta: newOrder,
        };
      // MD Telesales Anesthesia (inside the Hospital Division): hospitals and doctors by phone.
      if (me.channel?.code === "TS" && me.business === "HOSP")
        return {
          ...desk([
            home,
            toCallLink(me, "Call"),
            ordersLink("My orders"),
            folder("Customers", Building2, [myCustomersLink(me, Building2), collectionsLink], "Customers"),
            callsLink,
            numbersFolder(),
          ]),
          cta: newOrder,
        };
      // MD Telesales Oncology (the Prescription Business): care groups, refills, orders, the number
      // (docs/PLAN.md 16.2).
      if (me.channel?.code === "TS" && me.business === "RX")
        return {
          ...desk([
            home,
            { ...toCallLink(me, "Refills"), icon: Pill },
            ordersLink("My orders"),
            folder("Patients", Users, [myCustomersLink(me, Users)], "Patients"),
            callsLink,
            numbersFolder(),
          ]),
          cta: newOrder,
        };
      // An Rx CHC: the doctors' day of the Rx CHC Play Book (docs/PLAN.md 16.2). Telesales take
      // the orders and hold the sales targets; the CHC builds the doctors.
      if (me.channel?.code === "RX")
        return {
          // My orders right under "Visit a doctor" (Aryan, 19 Nov); no Care groups (28 Nov).
          ...desk([
            home,
            ordersLink("My orders"),
            // His doctors and all his customers (Aryan, 29 Nov): his prescriptions are a part of My
            // doctors now, not a link of their own (/rx/business stays for the heads' pages).
            folder(
              "Doctors",
              Stethoscope,
              [
                { to: "/rx/doctors", label: "My doctors", icon: Stethoscope },
                // The doctors' tiers above plan the route; this is every customer, hospitals and KBLs too.
                customersLink("All my customers", Building2),
              ],
              "Doctors",
            ),
            // His visits to the doctors (Aryan, 29 Nov: to him a "call" is a phone call; these are visits).
            fieldFolder("Visits", "My visits"),
            // His refills, as the Online desk has them in its menu (Aryan, 29 Nov: "do the same for
            // the MedRep"): his doctors and the patients whose last order he sold (decision 9), with
            // the Next refills tab of the days set by hand on his orders (decision 17). After Visits,
            // so the phone's bottom bar keeps Home, Orders, Doctors and Visits.
            { to: "/to-call", label: "Refills due", icon: Pill, badge: "refills", short: "Refills" },
            // His guarantee-letter patients, worked by PAP (29 Nov, the walk: the page was reached only
            // from the order form's letter band): a line of its own, right after his refills (Aryan, 29 Nov).
            { to: "/pap", label: "My patients with PAP", icon: HeartHandshake },
            // What his customers owe, Collections' one split (29 Nov, the walk: the Home's "To
            // collect" opened nothing and Collections was in no menu).
            folder("My numbers", Gauge, [{ to: "/my/score", label: "My score", icon: Gauge }, salesLink, collectionsLink], "Numbers"),
          ]),
          cta: newOrder,
          // Visit a doctor opens My day: Start working, the visits, Stop working (Aryan, 20 Nov; named
          // for what it is on 29 Nov: a visit, not a call).
          cta2: { to: "/field", label: "Visit a doctor" },
        };
      // A PAP MedRep's patients come as cases (the guarantee letter's road), not plain orders.
      const pap = papPerson(me);
      return {
        ...desk([
          home,
          ...(pap
            ? [
                { to: "/pap", label: "PAP cases", icon: HeartHandshake, short: "Cases" },
                // The letters' money after the delivery: she marks what came in (26 Nov). Named as the
                // page names itself (29 Nov, the re-check: "GL money" opened "Guarantee letters").
                { to: "/finance/gl", label: "Guarantee letters", icon: Banknote, short: "Letters" },
              ]
            : []),
          ordersLink("My orders"),
          // A PAP MedRep in seat-words' words; any other in the plain ones (a Modern Trade MedRep's
          // seat-words say "Chains", the COO's desk's words, not theirs).
          folder(
            pap ? "Patients" : "Customers",
            pap ? Users : MapPin,
            pap
              ? [customersLink(seatWords(me).myCustomers, Users, "patient"), toCallLink(me)]
              : [
                  customersLink("My area", MapPin),
                  { to: "/to-call", label: "Customers to call", icon: PhoneCall, badge: "refills" },
                ],
            pap ? "Patients" : "Customers",
          ),
          fieldFolder("Visits", "My visits"),
          numbersFolder(),
        ]),
        // PAP brings orders only by a guarantee letter (Aryan, 29 Nov: "she can't place orders, she
        // is only a way to bring letter orders"): her button starts a PAP case, whose letter order
        // she places from the case; no plain "Create New Order".
        cta: pap ? { to: "/pap?new=1", label: "New PAP case", short: "New case" } : newOrder,
      };
    }
    case "management":
      // One common screen for the whole of Management (Aryan, 18 Nov): the desk's work first (its
      // people with their Start sit right under it in the menu), then what it looks things up in.
      return {
        key: "desk",
        label: me.roleLabel,
        icon: ClipboardCheck,
        tone: "bg-brand text-white",
        groups: [
          {
            items: [
              // Home is the desk: every order to approve, each with its person's name. (Team figures
              // sits at the foot of Look up, as on Dispatch's menu: deskFor.)
              { ...home, label: "Orders to approve", icon: ClipboardCheck, badge: "awaiting", short: "Approve" },
              // What stopped: one folder (Aryan) for the lists.
              folder(
                "Stopped orders",
                TriangleAlert,
                [
                  { to: "/orders/sent-back", label: "Sent back", icon: Undo2, badge: "sentBack" },
                  { to: "/on-hold", label: "On hold", icon: TriangleAlert, badge: "flagged" },
                  // Orders that haven't moved for two days at Finance or Dispatch, to chase.
                  { to: "/orders?stuck=1", label: "Stuck over 2 days", icon: Timer, badge: "stuck" },
                  { to: "/returns?status=requested", label: "Returns to approve", icon: PackageX, badge: "returnsToApprove" },
                  // Goods Dispatch has checked, for Management to credit: counted as the page's
                  // "Checked: to credit" (29 Nov, R6: only To decide counted them).
                  { to: "/returns?status=checked", label: "Returns to credit", icon: PackageX, badge: "returnsToCredit" },
                ],
                "Stopped",
              ),
              // Customers a MedRep added from the field that nobody has checked yet.
              {
                to: "/customers?review=1",
                label: "Customers to check",
                icon: UserPlus,
                badge: "customers",
                short: "To check",
              },
              // Management decides a rep's sample request when the lead is away: it had the right
              // and no door (7 Dec). The CEO and the Admin open the same page from Field.
              { to: "/field/samples", label: "Samples & gifts", icon: Gift, badge: "samplesToDecide", short: "Samples" },
            ],
          },
          {
            title: "Look up",
            items: [
              { to: "/orders", label: "All orders", icon: ClipboardList, short: "Orders" },
              // The quotations the business orders are made from (PLAN 38): read here; the sellers work them.
              { to: "/quotations", label: "Quotations", icon: FileText },
              stockLink,
              folder(
                "Customers",
                Users,
                [
                  // Every kind in one list (29 Nov, the office pages' check: a drugstore waited in
                  // Customers to check and no link reached it once checked).
                  { to: "/customers", label: "All customers", icon: Users },
                  { to: "/hospitals", label: "Hospitals", icon: Building2 },
                  { to: "/doctors", label: "Doctors", icon: Stethoscope },
                  { to: "/patients", label: "Patients", icon: User },
                ],
                "Customers",
              ),
              // Every report Management opens in one list: the ones shared with it, the ready-made
              // ones and the report maker (PLAN 39).
              { to: "/reports", label: "All reports", icon: BarChart3, short: "Reports" },
              { to: "/reports/find", label: "Look it up", icon: Search },
            ],
          },
        ],
      };
    case "team_lead":
    case "manager":
      // Modern Trade's COO (docs/PLAN.md 16.7): nobody under her; she looks after the chains.
      if (me.role === "manager" && me.channel?.code === "MT")
        return {
          ...desk([
            home,
            { to: "/mt/chains", label: "Chains", icon: Building2, short: "Chains" },
            { to: "/mt/listings", label: "Listings", icon: FileText },
            ordersLink("Orders"),
            { to: "/collections", label: "Collections", icon: HandCoins },
            { to: "/targets", label: "Targets", icon: Target },
          ]),
          icon: Users,
          cta: newOrder,
        };
      // The Government Bidding Admin as a team lead (the bidding team, 3 Dec 2026): like an admin, what
      // happened after Angel's and Hazel's bids, and the papers after the bid (the abstract, the lowest
      // calculated bid, the NOA, delivery, receiving). Finding, recording and preparing bids, and the
      // finder, are the Bidding app's.
      if (me.role === "team_lead" && me.channel?.code === "BID")
        return {
          cta: newOrder,
          ...desk([
            home,
            folder(
              "Bids",
              FileText,
              [
                { to: "/tenders/report", label: "Bid results", icon: BarChart3 },
                { to: "/tenders?view=finishing", label: "After the bid", icon: ListChecks },
                { to: "/company-papers", label: "Documents", icon: ClipboardCheck },
              ],
              "Bids",
            ),
            ordersLink("Team orders"),
            { to: "/collections", label: "Collections", icon: HandCoins },
            folder(
              "My team",
              Users,
              [
                { to: "/my-team", label: "Whole team", icon: Users, teams: true, short: "Team" },
                { to: "/hr/attendance", label: "Attendance Today", icon: CalendarClock },
                // The HR Portal's names, which the supervisors already know (11 Dec): Leave Requests and Form
                // Requests, each with its own count, as on HR's menu.
                { to: "/hr/leave", label: "Leave Requests", icon: CalendarDays, badge: "leaveRequests" },
                { to: "/hr/leave?of=forms", label: "Form Requests", icon: ClipboardList, badge: "formRequests" },
              ],
              "Team",
            ),
            { to: "/customers", label: "Agencies & hospitals", icon: Building2 },
          ]),
          icon: Users,
        };
      // The B2B Sales Coach (and the district coach): the NBD pipeline, the CRR accounts, hand-overs.
      if (me.role === "team_lead" && me.channel?.code === "B2B")
        return {
          cta: newOrder,
          ...desk([
            home,
            folder(
              "My team",
              Users,
              [
                { to: "/my-team", label: "Whole team", icon: Users, teams: true, short: "Team" },
                { to: "/team-scores", label: "Scorecards", icon: Gauge },
              ],
              "Team",
            ),
            ordersLink("Team orders"),
            { to: "/targets", label: "Targets", icon: Target },
            { to: "/collections", label: "Collections", icon: HandCoins },
            folder(
              "Team attendance",
              CalendarClock,
              [
                { to: "/hr/attendance", label: "Attendance Today", icon: CalendarClock },
                // The HR Portal's names, which the supervisors already know (11 Dec): Leave Requests and Form
                // Requests, each with its own count, as on HR's menu.
                { to: "/hr/leave", label: "Leave Requests", icon: CalendarDays, badge: "leaveRequests" },
                { to: "/hr/leave?of=forms", label: "Form Requests", icon: ClipboardList, badge: "formRequests" },
              ],
              "Attendance",
            ),
            { to: "/customers", label: "Accounts", icon: Building2 },
            { to: "/my/score", label: "My score", icon: Gauge, short: "Score" },
          ]),
          icon: Users,
        };
      // The Sales & Marketing Mentor: B2B (and Bidding and CLIDP as they are built).
      if (me.role === "manager" && me.channel?.code === "B2B")
        return {
          cta: newOrder,
          ...desk([
            home,
            { to: "/my-team", label: "Whole business", icon: Users, teams: true, short: "Business" },
            folder(
              "Tenders",
              FileText,
              [
                { to: "/tenders", label: "Tenders", icon: FileText },
                { to: "/tenders/finder", label: "Tender finder", icon: Search },
                { to: "/tenders/report", label: "Bid report", icon: FileText },
              ],
              "Tenders",
            ),
            { to: "/clidp/road", label: "CLIDP pharmacies", icon: Building2 },
            { to: "/team-scores", label: "Scorecards", icon: Gauge, short: "Scores" },
            { to: "/targets", label: "Targets", icon: Target },
            { to: "/collections", label: "Collections", icon: HandCoins },
            ordersLink("Business orders"),
            folder(
              "Attendance",
              CalendarClock,
              [
                { to: "/hr/attendance", label: "Attendance Today", icon: CalendarClock },
                // The HR Portal's names, which the supervisors already know (11 Dec): Leave Requests and Form
                // Requests, each with its own count, as on HR's menu.
                { to: "/hr/leave", label: "Leave Requests", icon: CalendarDays, badge: "leaveRequests" },
                { to: "/hr/leave?of=forms", label: "Form Requests", icon: ClipboardList, badge: "formRequests" },
              ],
              "Attendance",
            ),
            { to: "/customers", label: "Accounts", icon: Building2 },
          ]),
          icon: Users,
        };
      // The Sales Coach of MD Telesales: the team's number, the groups answered in time, refills.
      if (me.role === "team_lead" && me.channel?.code === "TS" && me.business === "RX")
        return {
          cta: newOrder,
          ...desk([
            home,
            // Her HQs (both channels are hers on the sheet photo, 27 Nov, PLAN 257).
            { to: "/headquarters", label: "Headquarters", icon: MapPin, short: "HQs" },
            folder(
              "My team",
              Users,
              [
                { to: "/my-team", label: "Whole team", icon: Users, teams: true, short: "Team" },
                { to: "/team-scores", label: "Scorecards", icon: Gauge },
              ],
              "Team",
            ),
            // Prescription sales merged into Headquarters (Aryan, 28 Nov: "they repeat"; PLAN 263).
            { to: "/to-call", label: "Refills due", icon: Pill, badge: "refills", short: "Refills" },
            // A coach who leads RX Business's field CHCs too (Honey, 19 Nov's sheet): their visits.
            // No "Field team" (Aryan, 27 Nov: it repeated other pages; see the Country Mentor's).
            ...(me.divisions?.includes("RX Business") ? [folder("Team visits", CalendarCheck, teamFieldItems(), "Visits")] : []),
            ordersLink("Team orders"),
            { to: "/targets", label: "Targets", icon: Target },
            { to: "/collections", label: "Collections", icon: HandCoins },
            folder(
              "Team attendance",
              CalendarClock,
              [
                { to: "/hr/attendance", label: "Attendance Today", icon: CalendarClock },
                // The HR Portal's names, which the supervisors already know (11 Dec): Leave Requests and Form
                // Requests, each with its own count, as on HR's menu.
                { to: "/hr/leave", label: "Leave Requests", icon: CalendarDays, badge: "leaveRequests" },
                { to: "/hr/leave?of=forms", label: "Form Requests", icon: ClipboardList, badge: "formRequests" },
              ],
              "Attendance",
            ),
            { to: "/customers", label: "Patients & doctors", icon: Users },
            // Her teams' patients' refills (the Online desk's and her MedReps'), as the Country Mentor
            // has them (29 Nov, the full check: her Refills due holds the doctors and businesses, and the
            // patients' page was reached only by typing its address). No count beside it, as his.
            { to: PATIENT_REFILLS, label: "Patients' refills", icon: Pill },
            { to: "/my/score", label: "My score", icon: Gauge, short: "Score" },
          ]),
          icon: Users,
        };
      // The TeleSales Sales Coach (anesthesia, inside the Hospital Division; Reynan, 19 Nov's sheet):
      // a team that sells by phone (no visits), and the Government Account's tenders he runs.
      if (me.role === "team_lead" && me.channel?.code === "TS" && me.business === "HOSP")
        return {
          cta: newOrder,
          ...desk([
            home,
            { to: "/to-call", label: "Customers to call", icon: PhoneCall, badge: "refills", short: "Call" },
            ordersLink("Team orders"),
            folder(
              "My team",
              Users,
              [
                { to: "/my-team", label: "Whole team", icon: Users, teams: true, short: "Team" },
                { to: "/team-scores", label: "Scorecards", icon: Gauge },
                { to: "/my/score", label: "My score", icon: Gauge },
              ],
              "Team",
            ),
            folder(
              "Tenders",
              FileText,
              [
                { to: "/tenders", label: "Tenders", icon: FileText },
                { to: "/tenders/finder", label: "Tender finder", icon: Search },
                { to: "/tenders/report", label: "Bid report", icon: FileText },
                { to: "/company-papers", label: "Documents", icon: ClipboardCheck },
              ],
              "Tenders",
            ),
            { to: "/targets", label: "Targets", icon: Target },
            { to: "/collections", label: "Collections", icon: HandCoins },
            folder(
              "Team attendance",
              CalendarClock,
              [
                { to: "/hr/attendance", label: "Attendance Today", icon: CalendarClock },
                // The HR Portal's names, which the supervisors already know (11 Dec): Leave Requests and Form
                // Requests, each with its own count, as on HR's menu.
                { to: "/hr/leave", label: "Leave Requests", icon: CalendarDays, badge: "leaveRequests" },
                { to: "/hr/leave?of=forms", label: "Form Requests", icon: ClipboardList, badge: "formRequests" },
              ],
              "Attendance",
            ),
            { to: "/customers", label: "Hospitals & doctors", icon: Building2 },
          ]),
          icon: Users,
        };
      // The Country Mentor, head of the Prescription business: field and telesales together.
      if (me.role === "manager" && me.channel?.code === "RX")
        return {
          cta: newOrder,
          ...desk([
            home,
            // The HQs, the main thing (Aryan, 27 Nov, PLAN 257): each, who works it, what it sold.
            { to: "/headquarters", label: "Headquarters", icon: MapPin, short: "HQs" },
            // No "Field team" (Aryan, 27 Nov: "what is it showing? things repeat"): its visits and
            // coverage are the Visits report's (Field visits), its new doctors and letters
            // Prescription sales' and the Scorecards', its groups Care groups'; and it counted the
            // CHCs' own tiers, which nobody keeps, so it was all zeros. The page stays at its address.
            // Prescription sales merged into Headquarters (Aryan, 28 Nov: "Home and it repeat";
            // PLAN 263): the doctors' counts and the top doctors are on Headquarters now.
            // Team numbers (PLAN 272-273): Whole business first, its pictures of the team's month as he
            // liked them (Aryan, 28 Nov: "so much data showed there visually, it looked very good, why
            // did you remove it? bring it back"); then Sales vs target (each HQ's target, sold, balance,
            // today, as the sheet, with Targets and Sales performance a press away), Scorecards and
            // Calls. Every one shows the same numbers.
            { to: "/my-team", label: "Whole business", icon: Users, teams: true, short: "Business" },
            { to: "/sales-vs-target", label: "Sales vs target", icon: Target, short: "Sales" },
            { to: "/team-scores", label: "Scorecards", icon: Gauge, short: "Scores" },
            { to: "/collections", label: "Collections", icon: HandCoins },
            ordersLink("Business orders"),
            // Three pages, not eleven (Aryan, 28 Nov: "are this many needed? how many repeat?",
            // PLAN 270; "what is the difference between Team today and Where the team is?", 271):
            // Team today holds what waits for him, where each one is now and their places today,
            // and links to the visits, tour plans, expenses, follow-ups, visit reports and customers;
            // My own day is its button. The pages stay at their addresses.
            folder(
              "Field visits",
              CalendarCheck,
              [
                { to: "/field/team", label: "Team today", icon: Users },
                { to: "/field/report", label: "Visits report", icon: BarChart3 },
                { to: "/field/samples", label: "Samples & gifts", icon: Gift, badge: "samplesToDecide" },
              ],
              "Visits",
            ),
            folder(
              "Attendance",
              CalendarClock,
              [
                { to: "/hr/attendance", label: "Attendance Today", icon: CalendarClock },
                // The HR Portal's names, which the supervisors already know (11 Dec): Leave Requests and Form
                // Requests, each with its own count, as on HR's menu.
                { to: "/hr/leave", label: "Leave Requests", icon: CalendarDays, badge: "leaveRequests" },
                { to: "/hr/leave?of=forms", label: "Form Requests", icon: ClipboardList, badge: "formRequests" },
              ],
              "Attendance",
            ),
            // The Directory's Doctors (Aryan, 30 Nov): every doctor of his teams' HQs, one bar each,
            // the HQ with who works it today.
            { to: "/rx/doctors", label: "Doctors", icon: Stethoscope, lookUp: true },
            // The Directory's Patients (30 Nov): every patient of his teams, each with their doctor,
            // prescription, refill, 12 months and letter.
            { to: "/customers?kind=patient", label: "Patients", icon: UserRound, lookUp: true },
            { to: "/customers", label: "Doctors & patients", icon: Users },
            { to: "/hospitals/country", label: "Every hospital", icon: Building2 },
            // His team's patients' refills, by HQ (28 Nov, the flow: only the Home's card opened them),
            // beside his customers under Look up. No count beside it: the menu's refills count is the
            // doctors' and businesses' list, not the patients'. Named as the page and the Home's card
            // name it (29 Nov, the full check: the menu said "Refills due" over "Patients' refills").
            { to: PATIENT_REFILLS, label: "Patients' refills", icon: Pill },
            // And his doctors' and businesses' refills beside it, with that count, named as the page
            // names them (29 Nov, the re-check: no menu or Home link opened them).
            { to: "/to-call", label: seatWords(me).toCall, icon: PhoneCall, badge: "refills", lookUp: true },
          ]),
          icon: Users,
        };
      // A District Sales Coach of the Hospital Division: the coach's day (docs/PLAN.md 16.1).
      if (me.role === "team_lead" && me.channel?.code === "HOSP")
        return {
          ...desk([
            home,
            folder(
              "My team",
              Users,
              [
                { to: "/my-team", label: "Whole team", icon: Users, teams: true, short: "Team" },
                { to: "/team-scores", label: "Scorecards", icon: Gauge },
              ],
              "Team",
            ),
            { to: "/huddle", label: "Team huddle", icon: Megaphone, short: "Huddle" },
            { to: "/hospital-board", label: "Hospitals", icon: Building2 },
            { to: "/to-call", label: "Hospitals to call", icon: PhoneCall, badge: "refills" },
            { to: "/collections", label: "Collections", icon: HandCoins },
            ordersLink("Team orders"),
            folder("Team visits", CalendarCheck, teamFieldItems(true), "Visits"),
            { to: "/targets", label: "Targets", icon: Target },
            folder(
              "Team attendance",
              CalendarClock,
              [
                { to: "/hr/attendance", label: "Attendance Today", icon: CalendarClock },
                // The HR Portal's names, which the supervisors already know (11 Dec): Leave Requests and Form
                // Requests, each with its own count, as on HR's menu.
                { to: "/hr/leave", label: "Leave Requests", icon: CalendarDays, badge: "leaveRequests" },
                { to: "/hr/leave?of=forms", label: "Form Requests", icon: ClipboardList, badge: "formRequests" },
              ],
              "Attendance",
            ),
            { to: "/customers", label: "Hospitals & doctors", icon: Building2 },
            { to: "/my/score", label: "My score", icon: Gauge, short: "Score" },
          ]),
          icon: Users,
          cta: newOrder,
        };
      // The Business Mentor, head of the Hospital Division: the division's month (docs/PLAN.md 16.1).
      if (me.role === "manager" && me.channel?.code === "HOSP")
        return {
          cta: newOrder,
          ...desk([
            home,
            folder(
              "Teams",
              Users,
              [
                { to: "/my-team", label: "Whole division", icon: Users, teams: true },
                { to: "/huddle", label: "Team huddle", icon: Megaphone },
              ],
              "Teams",
            ),
            { to: "/team-scores", label: "Scorecards", icon: Gauge, short: "Scores" },
            { to: "/targets", label: "Targets", icon: Target },
            { to: "/collections", label: "Collections", icon: HandCoins },
            { to: "/hospital-board", label: "Hospitals", icon: Building2 },
            { to: "/to-call", label: "Hospitals to call", icon: PhoneCall, badge: "refills" },
            // The two tender links in one folder (22 Nov: what can be grouped, grouped). No tender
            // finder here: it is the bidding line's (docs/PLAN.md 24), and the API refuses it.
            folder(
              "Government tenders",
              FileText,
              [
                { to: "/tenders", label: "Tenders", icon: FileText },
                { to: "/tenders/report", label: "Bid report", icon: FileText },
              ],
              "Tenders",
            ),
            ordersLink("Division orders"),
            folder("Visits", CalendarCheck, teamFieldItems(), "Visits"),
            folder(
              "Attendance",
              CalendarClock,
              [
                { to: "/hr/attendance", label: "Attendance Today", icon: CalendarClock },
                // The HR Portal's names, which the supervisors already know (11 Dec): Leave Requests and Form
                // Requests, each with its own count, as on HR's menu.
                { to: "/hr/leave", label: "Leave Requests", icon: CalendarDays, badge: "leaveRequests" },
                { to: "/hr/leave?of=forms", label: "Form Requests", icon: ClipboardList, badge: "formRequests" },
              ],
              "Attendance",
            ),
            { to: "/customers", label: "Hospitals & doctors", icon: Building2 },
            { to: "/hospitals/country", label: "Every hospital", icon: Building2 },
          ]),
          icon: Users,
        };
      // Home is the team's month: each person against their target.
      return {
        ...desk([
          home,
          // A lead seated over PAP sees its orders waiting for Management (Management approves them, 22 Nov).
          ...(me.channel?.code === "PAP"
            ? [
                {
                  to: "/orders?stage=management",
                  label: "PAP orders with Management",
                  icon: ClipboardCheck,
                  short: "Approve",
                },
              ]
            : []),
          // The team's call list and orders first (19 Nov: the day's work on top).
          { to: "/to-call", label: seatWords(me).toCall, icon: PhoneCall, badge: "refills", short: "Call" },
          ordersLink("Team orders"),
          folder(
            "My team",
            Users,
            [
              { to: "/my-team", label: "Whole team", icon: Users, teams: true, short: "Team" },
              { to: "/team-scores", label: "Scorecards", icon: Gauge },
              { to: "/my/score", label: "My score", icon: Gauge },
            ],
            "Team",
          ),
          folder("Team visits", CalendarCheck, teamFieldItems(true), "Visits"),
          { to: "/targets", label: "Targets", icon: Target },
          folder(
            "Team attendance",
            CalendarClock,
            [
              { to: "/hr/attendance", label: "Attendance Today", icon: CalendarClock },
              // The HR Portal's names, which the supervisors already know (11 Dec): Leave Requests and Form
              // Requests, each with its own count, as on HR's menu.
              { to: "/hr/leave", label: "Leave Requests", icon: CalendarDays, badge: "leaveRequests" },
              { to: "/hr/leave?of=forms", label: "Form Requests", icon: ClipboardList, badge: "formRequests" },
            ],
            "Attendance",
          ),
          customers,
        ]),
        icon: Users,
        cta: newOrder,
      };
    case "online":
      // Leads & enquiries is the desk: every order starts as a case there.
      return {
        ...desk(
          [
            // The B2C CHC's day (docs/PLAN.md 16.3): Home is the morning pulse and the waiting replies.
            home,
            { to: "/leads", label: "Leads & enquiries", icon: Inbox, short: "Leads" },
            { to: "/inbox", label: "Inbox", icon: MessagesSquare, badge: "inbox" },
            // Their guarantee-letter cases, which the PAP person works (22 Nov), named as the page
            // names them (29 Nov, the full check: "With PAP" opened "My patients with PAP").
            { to: "/pap", label: "My patients with PAP", icon: HeartHandshake },
            { to: "/to-call", label: "Refills due", icon: Pill, badge: "refills", short: "Refills" },
            { to: "/orders", label: "My orders", icon: ClipboardList },
            // The patients and their points in one folder (22 Nov: a flat list of twelve links).
            folder(
              "Patients",
              Users,
              [
                { to: "/customers", label: "Patients", icon: Users },
                { to: "/points", label: "Points", icon: Gift },
              ],
              "Patients",
            ),
            { to: "/my/score", label: "My score", icon: Gauge, short: "Score" },
            // Where the desk's business came from: each website, each page, what was typed in (15 Dec).
            { to: "/reports/app/online", label: "Online reports", icon: BarChart3, also: ["/reports/online/business"] },
          ],
          Inbox,
        ),
        cta: { to: "/leads?new=1", label: "New lead" },
      };
    case "finance":
      // Domain-clustered Finance workspace: Living Overview dashboard at Home, then grouped
      // dropdowns for AR, AP, Expenses/Payroll, Banking, and Accounting & BIR.
      return {
        key: "desk",
        label: me.roleLabel,
        icon: HandCoins,
        tone: "bg-brand text-white",
        tabs: [
          { to: APP_HOME, label: "Dashboard", icon: LayoutDashboard, short: "Home" },
          { to: "/finance", label: "Orders to check", icon: ClipboardCheck, badge: "finance", short: "To check" },
          { to: "/finance/collect", label: "Money to collect", icon: Wallet, badge: "latePayments", short: "To collect" },
          { to: "/books/bills?view=unpaid", label: "Bills & EWT", icon: Receipt, short: "Bills" },
          { to: "/books/bir/readiness", label: "BIR readiness & TAMP", icon: ShieldCheck, short: "BIR" },
        ],
        groups: [
          {
            items: [
              ...financeClusters(APP_HOME, true),
              { to: "/desk/team", label: "Team figures", icon: BarChart3, short: "Team" },
            ],
          },
          {
            title: "Look up",
            items: [
              { to: "/orders", label: "All orders", icon: ClipboardList },
              { to: "/finance/mine", label: "Confirmations by this login", icon: CheckCheck },
              { to: "/medicines", label: "Inventory", icon: Boxes },
            ],
          },
        ],
      };
    case "dispatch":
      // Its own work first (the board is its Home), then what it looks up and moves.
      return {
        key: "desk",
        label: me.roleLabel,
        icon: Truck,
        tone: "bg-brand text-white",
        groups: [
          {
            // The warehouse's own work in the order it is done (Aryan, 19 Nov): what came for
            // dispatch, what is on the road, what was delivered (cash on delivery noted there);
            // then the holds and the returns. Home holds the three, one tab each.
            items: [
              { ...home, label: "To pack & ship", icon: PackageCheck, badge: "dispatch", short: "Pack" },
              { to: "/home?tab=road", label: "On the road", icon: Truck, badge: "onTheWay", short: "Road" },
              { to: "/home?tab=done", label: "Delivered", icon: CheckCheck, short: "Done" },
              {
                to: "/dispatch/hold",
                label: "On hold",
                icon: TriangleAlert,
                badge: "dispatchHeld",
              },
              { to: "/returns?status=approved", label: "Returns to check", icon: PackageX, badge: "returnsToCheck" },
            ],
          },
          {
            // Every order is a look-up of its own, apart from the day's work.
            title: "Look up",
            items: [
              { to: "/orders", label: "All orders", icon: ClipboardList },
              // Shipments left Dispatch's menu (1 Dec, the order walk): its On the road and Delivered
              // are the Home's own tabs; the page stays for the CEO's look at Dispatch.
              stockLink,
              { to: "/customers", label: "Customers", icon: Users },
              { to: "/reports/app/dispatch", label: "Dispatch reports", icon: BarChart3 },
            ],
          },
        ],
      };
    case "hr":
      // HR's Home is its dashboard (4 Dec 2026); People is the first page of its menu.
      return {
        // HR's menu in groups (4 Dec 2026), as Finance's: its dashboard first, then people, time,
        // pay, the organisation, and papers.
        key: "desk",
        label: seatWords(me).desk,
        tone: "bg-brand text-white",
        // A phone's bottom bar: HR's daily pages.
        // The names are the HR Portal's (hr.getmeds.ph), which HR already knows (10 Dec 2026,
        // docs/HR-PLAN.md step 7): HR Dashboard, Employees, DTR, Leave Requests, Form Requests.
        tabs: [
          { to: APP_HOME, label: "HR Dashboard", icon: LayoutDashboard, short: "Home" },
          { to: "/hr/people", label: "Employees", icon: Users },
          { to: "/hr/attendance", label: "Attendance Today", icon: CalendarClock, short: "Today" },
          { to: "/hr/leave", label: "Leave Requests", icon: CalendarDays, badge: "leave", short: "Requests" },
          { to: "/hr/payroll", label: "Payroll", icon: Wallet },
        ],
        // Eight links in three groups (PLAN 52, UI guide, 23 Dec 2026: "sobra ka mag spread ng tabs"):
        // a subset of a list is a filter on it (New Hires is Employees' own view), pages about one
        // thing are tabs over each of them. HR's own pages (12 Dec's My Workspace) are in the
        // account menu now, as everyone's. Every page of the old menu is still a tab or a view here.
        groups: [
          { title: "General", items: [{ ...home, label: "Dashboard", icon: LayoutDashboard, short: "Home" }] },
          {
            title: "People",
            items: [
              { to: "/hr/people", label: "Employees", icon: Users, also: ["/hr/import-export"] },
              tabbed({ label: "Requests", icon: Inbox, badge: "leaveRequests" }, [
                { to: "/hr/leave", label: "Leave", icon: CalendarDays, badge: "leaveRequests" },
                { to: "/hr/leave?of=forms", label: "Forms", icon: ClipboardList, badge: "formRequests" },
                // People who asked for an account on the sign-in page: HR confirms them (PLAN 35).
                { to: "/hr/sign-ups", label: "Account access", icon: UserPlus, badge: "signUps" },
              ]),
              tabbed({ label: "Time & Attendance", icon: CalendarClock }, [
                { to: "/hr/attendance", label: "Today", icon: CalendarClock },
                { to: "/hr/timekeeping", label: "Timesheets (DTR)", icon: FileSpreadsheet },
                { to: "/hr/schedules", label: "Schedules", icon: Timer },
                { to: "/hr/holidays", label: "Holidays", icon: CalendarHeart },
              ]),
              tabbed({ label: "Payroll", icon: Wallet }, [
                { to: "/hr/payroll", label: "Pay runs", icon: Wallet },
                // A finished month's sales incentives onto the next payroll (main, 20 Dec).
                { to: "/incentives", label: "Incentives", icon: BadgePercent },
                // Salary changes and payrolls sent to the CEO, and the answers (1 Dec).
                { to: "/approvals", label: "Approvals", icon: BadgeCheck },
              ]),
            ],
          },
          {
            title: "Organization",
            items: [
              // The org chart is HR's (PLAN 34); Order Approvers stays HR's to set (PLAN 35, 1 Dec).
              tabbed({ label: "Organization", icon: Network }, [
                { to: "/people", label: "Org chart", icon: Network },
                { to: "/people?tab=seats", label: "Designations", icon: Armchair },
                { to: "/vacant-seats", label: "Vacant", icon: UserX },
                { to: "/hr/positions", label: "Job titles", icon: Briefcase },
                { to: "/hr/channels", label: "Sales channels", icon: Radio },
                { to: "/people?tab=areas", label: "Territories", icon: MapPin },
                { to: "/approvers", label: "Order approvers", icon: ShieldCheck },
              ]),
              { to: "/hr/documents", label: "Documents", icon: FileText },
              // "Reports" here are HR's figures; the HR Portal's incident reports are a form (Requests).
              tabbed({ label: "Reports", icon: BarChart3 }, [
                { to: "/hr/reports", label: "HR reports", icon: BarChart3 },
                { to: "/hr/report", label: "Attendance", icon: BarChart3 },
                // Make one's own and look a person up (PLAN 46).
                { to: "/reports/app/hr", label: "Custom", icon: FileBarChart },
              ]),
            ],
          },
        ],
        icon: Users,
      };
    case "staff":
      // The office staff (Digital Marketing, IT): their Home is their work log, written when they
      // like (Aryan, 17 Nov: optional). No stock, no customers.
      return {
        key: "desk",
        label: seatWords(me).desk,
        icon: NotebookPen,
        tone: "bg-brand text-white",
        groups: [{ items: [{ ...home, label: "My work log", icon: NotebookPen }] }],
      };
    case "regulatory":
      // In-licensing & Regulatory (docs/PLAN.md 16.9): the pipeline and the FDA registrations, their
      // own team's first; the medicines list to look things up; the work log if they want it.
      const mentorLogs = /mentor/i.test(me.title ?? "") ? [{ to: "/work-logs", label: "Team's work logs", icon: NotebookPen }] : [];
      return {
        ...desk(
          /in-?licens/i.test(me.title ?? "")
            ? [
                home,
                { to: "/regulatory/pipeline", label: "Pipeline", icon: FlaskConical },
                { to: "/regulatory/registrations", label: "Registrations (CPRs)", icon: ShieldCheck, short: "CPRs" },
                { to: "/work-log", label: "My work log", icon: NotebookPen },
                ...mentorLogs,
              ]
            : [
                home,
                { to: "/regulatory/registrations", label: "Registrations (CPRs)", icon: ShieldCheck, short: "CPRs" },
                { to: "/regulatory/pipeline", label: "Pipeline", icon: FlaskConical },
                { to: "/work-log", label: "My work log", icon: NotebookPen },
                ...mentorLogs,
              ],
          FlaskConical,
        ),
      };
    case "inventory":
      return inventoryApp(me);
    case "admin":
      // The Admin login's desk is the Admin panel: setting the company up, apart from the CEO.
      return adminPanel(me);
    case "ceo":
      return withoutRepeats({
        key: "desk",
        label: me.roleLabel,
        icon: LayoutGrid,
        tone: "bg-brand text-white",
        groups: [
          {
            items: [
              home,
              // The month against the target, the CEO's first look (Aryan, 18 Nov).
              { to: "/key-reports/target-sheet", label: "Target sheet", icon: Target },
              // Each channel as its own app: a press opens all of its data (Aryan, 19 Nov).
              { to: "/divisions", label: "Divisions", icon: LayoutGrid },
              // The one place that says who is under whom, and where it is changed (Aryan, 20 Nov);
              // every other screen reads it.
              { to: "/company/sales", label: "Company tree", icon: Network },
              // The whole company as one live flow: enquiries, people, the order line, stock,
              // returns and money, each box opening its lists (Aryan, 8 Dec).
              { to: "/company/flow", label: "Company flow", icon: Workflow },
              folder(
                "Company",
                Network,
                [
                  { to: "/my-team", label: "Company view", icon: BarChart3, teams: true },
                  // Who heads and manages what is said in one place, the Company tree above (Aryan,
                  // 22 Nov: "the same thing is repeated in many places; it must be in one"): the
                  // Admin panel's Channels and the second chart are no longer listed here. The tree
                  // has the same chart ("Org chart") and every team ("Every team"); Channels is
                  // HR's page (30 Nov).
                  { to: "/company/map", label: "Map", icon: MapPin },
                  // Every place in the company and who sits there now (Aryan, 7 Dec: "one place I
                  // go to, where the place is the big thing, not the people's names"); HR changes it.
                  { to: "/people?tab=seats", label: "Seats & who sits there", icon: Armchair },
                  { to: "/vacant-seats", label: "Vacant seats", icon: UserX },
                  // The people at a glance, and the CEO's yes where money moves (1 Dec): HR prepares.
                  { to: "/people-overview", label: "People", icon: Users },
                  { to: "/approvals", label: "Approvals", icon: BadgeCheck, badge: "payApprovals" },
                  // Which Management person approves which Division's orders: the CEO's (1 Dec).
                  { to: "/approvers", label: "Who approves what", icon: ShieldCheck },
                  { to: "/audit", label: "Activity log", icon: ScrollText },
                ],
                "Company",
              ),
              mastersFolder(),
            ],
          },
          // Reports, in one place (Aryan, 7 Dec: "the reports are not easy to reach; the side menu is
          // odd and messy"): "All reports" lists every report there is, with a search and stars, and
          // "Create a report" is the report maker. Under them, the reports that matter most (18 Nov:
          // every customer, every channel), the company's calls and the day's sales performance. The
          // old CRM's report names (ten lists that open nothing) left the menu: they are one line at
          // the foot of All reports.
          {
            title: "Reports",
            items: [
              { to: "/reports", label: "All reports", icon: BarChart3 },
              { to: "/reports/find", label: "Look it up", icon: Search },
              { to: "/reports/new", label: "Create a report", icon: FilePlus2 },
              { to: "/key-reports/customers", label: "Top customers", icon: Users },
              { to: "/key-reports/channels", label: "Sales by channel", icon: Network },
              { to: "/sales-performance", label: "Sales performance", icon: TrendingUp },
              { to: "/calls", label: "Calls", icon: PhoneCall },
              { to: "/custom-report", label: "Person report", icon: FileBarChart },
            ],
          },
          {
            title: "Apps",
            // Each app opens under its own name here: the sidebar stays the CEO's. The Reports app's
            // other pages (scorecards, collections, tenders…) are "More reports": the group above is
            // "Reports", and one name for two things was part of the mess.
            items: appsFor(me).map((app) =>
              folder(
                app.key === "reports" ? "More reports" : app.label,
                app.icon,
                app.groups.flatMap((group) => group.items),
              ),
            ),
          },
        ],
      });
  }
}

/** The CEO's Apps folders hold every app whole; a link already in the groups above them isn't
 *  said again inside a folder (Aryan, 23 Nov: "one thing shows twice in the side menu"). It stays
 *  where it was first: no page is taken away. */
function withoutRepeats(space: Space): Space {
  const apps = space.groups.find((group) => group.title === "Apps");
  if (!apps) return space;
  const above = new Set(space.groups.filter((group) => group !== apps).flatMap((group) => allItems(group.items).map((item) => item.to)));
  return {
    ...space,
    groups: space.groups.map((group) =>
      group !== apps
        ? group
        : {
            ...group,
            items: group.items.flatMap((app) => {
              // Nor twice across the folders: a page two apps share stays in the first. A folder
              // inside an app's folder (Finance's "Accounting & BIR") keeps its own pages by the
              // same rule, and shows as a folder (7 Dec: it showed as one link, and its pages,
              // the money reports among them, could not be reached from the CEO's menu).
              const keep = (items: MenuItem[]): MenuItem[] =>
                items.flatMap((child) => {
                  if (child.children) {
                    const inner = keep(child.children);
                    return inner.length ? [{ ...child, children: inner, to: inner[0]?.to ?? child.to }] : [];
                  }
                  if (above.has(child.to)) return [];
                  above.add(child.to);
                  return [child];
                });
              const kept = keep(app.children ?? []);
              // An app whose every page is already above (the Customers app: All customers,
              // Hospitals, Doctors, Patients are the "Customers" folder at the top) isn't a second
              // folder of the same name with the same four links (7 Dec).
              // An app left with one page of its own is that page, by its own name: the Customers app
              // kept only "Customer reports" and showed as a second "Customers" folder beside the
              // first (20 Dec, the audit).
              const only = kept.length === 1 && !kept[0]?.children ? kept[0] : undefined;
              if (only) return [only];
              return kept.length ? [{ ...app, children: kept, to: kept[0]?.to ?? app.to }] : [];
            }),
          },
    ),
  };
}

/** The Admin panel, the Admin login's own desk: where the company is set up (its channels, who
 *  heads each, the teams with their leads and MedReps, the areas, the asks for people, targets
 *  and the company's details), apart from the CEO's figures. The apps stay as folders, to look. */
/** The permission behind the Access pages (access/catalogue.ts). */
const ACCESS_VIEW = "iam.roles_permissions.view";

/** The menu without the links whose permission the person doesn't hold (5 Dec 2026, phase D);
 *  a folder left empty goes too. `held` null: not known yet, nothing hidden. */
export function withPermissions(space: Space, held: ReadonlySet<string> | null): Space {
  if (!held) return space;
  const keep = (items: MenuItem[]): MenuItem[] =>
    items
      .filter((item) => !item.permission || held.has(item.permission))
      .map((item) => (item.children ? { ...item, children: keep(item.children) } : item))
      .filter((item) => !item.children || item.children.length > 0)
      // A tabbed link keeps only the tabs the person may open, and opens the first of them.
      .map((item) => {
        if (!item.tabs) return item;
        const tabs = keep(item.tabs);
        return { ...item, tabs, to: tabs[0]?.to ?? item.to };
      })
      .filter((item) => !item.tabs || item.tabs.length > 0);
  return { ...space, groups: space.groups.map((group) => ({ ...group, items: keep(group.items) })).filter((group) => group.items.length > 0) };
}

/** The apps the Admin may give on top (PLAN 45, @2mg/api GIVABLE_APPS) that live inside a desk's
 *  menu: their folder under "Given to you". Books and Bidding have their own place. */
const GIVEN_DOORS: Record<string, (me: Me) => Space> = {
  management: ordersApp,
  finance: () => financeApp,
  dispatch: () => dispatchApp,
  inventory: inventoryApp,
  online: () => onlineApp,
  hr: () => hrApp,
};

/** The person's menu with, at its foot, a folder for each app the Admin gave them on top of their
 *  own (App access, PLAN 45): "Given to you". Apps are given by name, never brought by a role (the
 *  user, 9 Dec: "apps should be given to them"); a role given on top adds permissions only. A link
 *  their own menu already lists isn't said twice. Their portal keeps to their own things. */
export function withGivenApps(me: Me, space: Space): Space {
  // An app that came with a role opens as its own place (/open/<app>), not as a folder here.
  const apps = (me.apps ?? []).filter((key) => !me.roleApps?.includes(key)).flatMap((key) => (GIVEN_DOORS[key] ? [GIVEN_DOORS[key]] : []));
  if (!apps.length || space.key === "portal") return space;
  const listed = new Set(allItems(space.groups.flatMap((group) => group.items)).map((item) => item.to));
  const seen = new Set<string>();
  const folders = apps.flatMap((made) => {
    const app = made(me);
    if (seen.has(app.key)) return [];
    seen.add(app.key);
    // A desk's own team figures stay with its seats (the server reads them by the seat): not listed.
    const links = app.groups
      .flatMap((group) => group.items)
      .filter((item) => !item.to.startsWith("/desk/team") && (item.children || !listed.has(item.to)));
    return links.length ? [folder(app.label, app.icon, links)] : [];
  });
  return folders.length ? { ...space, groups: [...space.groups, { title: "Given to you", items: folders }] } : space;
}

function adminPanel(me: Me): Space {
  void me;
  return {
    key: "desk",
    label: "Admin Console",
    icon: Settings,
    tone: "bg-slate-700 text-white",
    // Eight links in three groups (PLAN 52 and 53), each one's pages as tabs over them. Company flow
    // left this menu; the Company chart came back as the Admin's own page (24 Dec 2026). Every page of the old menu is still a tab here.
    groups: [
      {
        title: "General",
        items: [
          // The Admin's Home: users online, sign-ins, account security, the system (30 Nov).
          { to: APP_HOME, label: "Dashboard", icon: LayoutDashboard },
          // The one place people are added, moved and taken off, with their logins (PLAN 53, Aryan, 24 Dec).
          { to: "/admin/company", label: "Company chart", icon: Network, hint: "People, their logins, who is under whom, and which area each one handles", also: ["/admin/start-fresh"] },
          // Users: each login and its sign-in security.
          { to: "/admin/accounts", label: "Users", icon: KeyRound, hint: "Every user account and its sign-in security" },
        ],
      },
      {
        title: "Security",
        items: [
          // Access (5 Dec 2026, docs/architecture-v2/17), worded for a new Admin (9 Dec).
          tabbed({ label: "Access Control", icon: ShieldCheck, hint: "Who can see and do what" }, [
            { to: "/admin/roles", label: "Roles", icon: ShieldCheck, permission: ACCESS_VIEW, hint: "Set what each role can see and do" },
            { to: "/admin/assignments", label: "Assignments", icon: UserCog, permission: ACCESS_VIEW, hint: "See one person's roles, or give them an extra one" },
            { to: "/admin/groups", label: "Groups", icon: Users, permission: ACCESS_VIEW, hint: "Give a role to several people at once" },
            { to: "/admin/apps", label: "App access", icon: LayoutGrid, permission: "iam.app_access.view", hint: "Give apps on top of a person's own department" },
            { to: "/admin/permission-sets", label: "Permission sets", icon: Layers, permission: ACCESS_VIEW, hint: "Ready-made lists of permissions to add to a role" },
            { to: "/admin/data-access", label: "Data access", icon: ListFilter, permission: ACCESS_VIEW, hint: "Keep a role to one area, channel or team" },
            { to: "/admin/policies", label: "Policies", icon: Ban, permission: ACCESS_VIEW, hint: "Refuse an action outright, or after hours" },
            { to: "/admin/reviews", label: "Reviews", icon: ClipboardCheck, permission: ACCESS_VIEW, hint: "Go through who has extra roles: keep or remove" },
          ]),
          // The company's security policy (PLAN 45): passwords, locks, sign-in length, two-step.
          { to: "/admin/security", label: "Security", icon: Lock, permission: "iam.security_policy.view", hint: "Passwords, locks, how long a sign-in lasts, two-step" },
          tabbed({ label: "Audit", icon: History, hint: "Who did what, and what was removed" }, [
            { to: "/audit", label: "Activity log", icon: History, permission: "audit.audit.view", hint: "Who did what, and when" },
            // What the Admin removed waits here: restored, or deleted for good with their password.
            { to: "/admin/recycle-bin", label: "Recycle bin", icon: Trash2, permission: "iam.recycle_bin.delete", hint: "Bring back what was removed, or delete it for good" },
          ]),
        ],
      },
      {
        title: "System",
        items: [
          tabbed({ label: "Settings", icon: SlidersHorizontal, hint: "The company's details, sales rules and connections" }, [
            { to: "/settings", label: "Company", icon: Building2 },
            // Each app's own settings (PLAN 45): fields, dropdown lists and rules the form follows.
            { to: "/settings/apps/orders", label: "Orders", icon: SlidersHorizontal, permission: "sales.settings.manage", hint: "Fields, dropdown lists and rules of the order form" },
            { to: "/admin/customer-form", label: "Customer form", icon: SlidersHorizontal, permission: "crm.customer_form.update", hint: "The questions each Customer Type is asked" },
            { to: "/channels", label: "Online pages & mail", icon: Radio },
            { to: "/calls", label: "Calls", icon: PhoneCall },
          ]),
          tabbed({ label: "System Health", icon: Gauge, hint: "Data checks and slow screens" }, [
            // The data checked against itself: every bill, payment, return and shelf adds up.
            { to: "/admin/data-checks", label: "Data checks", icon: ShieldCheck },
            { to: "/admin/slow-screens", label: "Performance", icon: Gauge },
          ]),
        ],
      },
    ],
  };
}

/** The Bidding app (2 Dec 2026): Government Bidding's own menu, whoever of its team signed in at
 *  the Bidding tile (a coachee, its Admin, its Sales Admin). Everything the government bidding
 *  system did: the tenders from posting to payment, the robot's finder, how the bids went, the
 *  company's papers. Their own department keeps its menu when they sign in there. */
export const biddingSpace = (me: Me): Space => {
  // Aljean alone looks for the tenders, Jimmy as her back-up (the bidding team, 3 Dec 2026); the
  // coordinators work the bids handed to them. The team's admins by their seat's title, as the
  // API reads them (tenders/service.ts runsBiddingSql): Jimmy the Government Bidding Admin
  // Assistant, Aljean the Sales Admin Assistant (HR's sheet, 4 Dec 2026).
  const admin = /admin/i.test(me.title ?? "");
  const finds = me.role !== "medrep" || admin;
  // Aljean (the Sales Admin Assistant) has her old system's sidebar (the bidding team, 3 Dec
  // 2026: "this is what she should look like only").
  if (me.role === "management" || /sales admin/i.test(me.title ?? "")) return aljeanBidding;
  return {
  key: "bidding",
  label: "Bidding",
  icon: Gavel,
  tone: "bg-orange-600 text-white",
  ...(finds ? { cta: { to: "/tenders", label: "Record a tender" } } : {}),
  groups: [
    {
      items: [
        { to: "/bidding", label: "Home", icon: House },
        // The team's process (2 Dec 2026): the Sales Admin finds and hands out, each coordinator works
        // their hospitals' bids, Jimmy finishes them (abstract, NOA, delivery).
        ...(finds ? [{ to: "/tenders/finder", label: "Tender finder", icon: Search }] : []),
        { to: "/tenders?view=mine", label: "My bids", icon: FileText },
        { to: "/tenders", label: "All tenders", icon: FileText },
        { to: "/tenders?view=finishing", label: "Finishing", icon: ListChecks },
        { to: "/bidding/hospitals", label: "Assigned persons", icon: Building2 },
        { to: "/tenders/report", label: "Bid report", icon: BarChart3 },
        { to: "/company-papers", label: "Documents", icon: ClipboardCheck },
        messagesLink,
      ],
    },
  ],
  };
};

/** Aljean's Bidding menu: her old bidding system's sidebar, its groups and names, each link on the
 *  CRM's page that does it (the bidding team, 3 Dec 2026). No Messages, no Home: the old system had
 *  neither. Its My Opportunities, Award Notices, Abstract of Bids and Report Log have no page here
 *  yet (docs/PLAN.md 24): they come in when they are built. */
const aljeanBidding: Space = {
  key: "bidding",
  label: "Bidding",
  icon: Gavel,
  tone: "bg-orange-600 text-white",
  groups: [
    { title: "Tenders", items: [{ to: "/tenders/finder", label: "Bid Match", icon: LayoutGrid }] },
    {
      title: "Screening & Matching",
      items: [{ to: "/bidding/screened", label: "Screened Tenders", icon: CheckCheck }],
    },
    {
      title: "Catalog Management",
      items: [
        // The medicines the robot looks for (generic, brand, dosage, stock); our hospitals the
        // hospital list.
        { to: "/bidding/products", label: "Product List", icon: Pill },
        { to: "/hospitals", label: "Hospital List", icon: Building2 },
        { to: "/bidding/hospitals", label: "Assigned Persons", icon: UserCheck },
      ],
    },
    {
      title: "History & Logs",
      items: [
        { to: "/tenders/finder?view=all&source=philgeps", label: "PhilGEPS History", icon: ScrollText },
        { to: "/tenders/finder?view=all&source=ps", label: "PS-PhilGEPS History", icon: ScrollText },
      ],
    },
  ],
};

/** The menu for the page that is open: an app's while inside it, else the person's desk. */
export function spaceFor(me: Me, pathname: string): Space {
  // Everyone's own pages, HR's too, open in the Employee portal's menu (PLAN 52, 23 Dec 2026: HR's
  // My Workspace left HR's sidebar for the account menu; 12 Dec had kept HR's sidebar there); so do
  // a supervisor's team pages, where their My Team is (HR-PLAN step 7.14).
  if (hasPortal(me) && (inPortal(pathname) || inTeamPortal(me, pathname))) return portalSpace(me);
  const space = withPortalBack(me, appSpaceFor(me, pathname));
  return hasPap(me) ? space : withoutPap(space);
}

// ------------------------------------------------------------------ the employee portal

/** Each person's own place (4 Dec 2026): where they land after signing in. Their own HR things
 *  (profile, leave and forms, payslips, papers) and, under Workspace, the apps they may open. */
export const PORTAL = "/me";
const PORTAL_PATHS = ["/me/leave", "/me/payslips", "/me/documents", "/profile"];
export const inPortal = (path: string): boolean =>
  path === PORTAL || PORTAL_PATHS.some((one) => path === one || path.startsWith(`${one}/`));
/** A supervisor's team pages (Attendance Today, Leave Requests, Form Requests) open in the Employee
 *  portal, where their My Team is, not in the app they work in (the user, 22 Dec: a Head clicking
 *  Leave Requests found herself in Sales Hub). HR and the CEO keep them in HR's own menu. */
export const inTeamPortal = (me: Pick<Me, "role">, path: string): boolean =>
  me.role !== "hr" && me.role !== "ceo" && underAny(path, TEAM_PORTAL_PATHS);

/** Who has no portal (5 Dec 2026): the Admin, the system's keeper, isn't an employee with leave
 *  and pay here; it opens Administration straight away. */
export const hasPortal = (me: Pick<Me, "role">): boolean => me.role !== "admin";

/** Where a sign-in opens: the person's portal; the Admin, their app. */
export const startOf = (me: Pick<Me, "role">): string => (hasPortal(me) ? PORTAL : APP_HOME);

/** HR keeps the CEO's and the Admin's leave and pay: they ask for none here. */
export const ownsHrSelf = (me: Pick<Me, "role">): boolean => me.role !== "ceo" && me.role !== "admin";

/** Who opens Books: the ledger (Finance, the CEO, the Admin) or the purchases (Inventory, Management). */
const BOOKS_ROLES: Role[] = ["finance", "ceo", "admin", "inventory", "management"];

/** An app's own logo where a menu draws an icon (4 Dec 2026: the Workspace links show each app's
 *  official logo, as the portal's cards do). */
// The CRM and Field have no drawn logo yet: an icon of their own.
const LOGO_ICONS = new Map<string, LucideIcon>([
  ["crm", Users],
  ["field", MapPin],
]);
function logoIcon(key: string): LucideIcon {
  const known = LOGO_ICONS.get(key);
  if (known) return known;
  const made = forwardRef<HTMLImageElement, { size?: number | string; className?: string }>(({ size = 18, className }, ref) =>
    createElement("img", {
      ref,
      src: heroLogo(key),
      alt: "",
      "aria-hidden": "true",
      width: size,
      height: size,
      style: { width: size, height: size },
      className: `shrink-0 object-contain ${className ?? ""}`,
    }),
  );
  made.displayName = `Logo(${key})`;
  LOGO_ICONS.set(key, made as unknown as LucideIcon);
  return made as unknown as LucideIcon;
}

/** The apps a person may open, in their portal's Workspace: their own desk first, then Books, then
 *  each app given on top (PLAN 45): with a role given on top (its own app: opening it moves this
 *  sign-in there, working in that role, /open/<app>) or by name on App access (its pages, as a door). */
export function workspaceApps(me: Me): (MenuItem & { key: string; about: string })[] {
  const seatRole = me.seatRole ?? me.role;
  const own = WORKSPACES.find((one) => one.roles.includes(seatRole)) ?? workspaceOf(me);
  const here = workspaceOf(me).key;
  const roleApps = me.roleApps ?? [];
  const tile = (key: string) => WORKSPACES.find((one) => one.key === key);
  // A seller's own apps are Sales Hub and the CRM (PLAN 49), and Field for whoever works the field
  // or leads field people (PLAN 50): a field MedRep's are Field and Sales Hub (their customers are
  // in Field). Each opens this sign-in there, the one open now goes home.
  const ownKeys = !SELLER_ROLES.includes(seatRole)
    ? [own.key]
    : me.field
      ? seatRole === "medrep"
        ? ["field", "saleshub"]
        : ["saleshub", "crm", "field"]
      : ["saleshub", "crm"];
  const given = [...new Set(me.apps ?? [])].filter((key) => !ownKeys.includes(key) && (key !== "books" || roleApps.includes(key)));
  const owned = SELLER_ROLES.includes(seatRole)
    ? ownKeys.flatMap((key) => {
        const one = tile(key);
        return one ? [{ key, to: key === here && !me.seatRole ? APP_HOME : `/open/${key}`, label: one.label, icon: logoIcon(key), about: one.about }] : [];
      })
    : [{ key: own.key, to: me.seatRole ? `/open/${own.key}` : APP_HOME, label: own.label, icon: logoIcon(own.key), about: own.about || "Your daily work" }];
  return [
    // Their own desk; from an app worked in another role, it takes them back to their seat's.
    ...owned,
    ...((BOOKS_ROLES.includes(seatRole) || (me.apps?.includes("books") && !roleApps.includes("books"))) && own.key !== "books"
      ? [{ key: "books", to: "/books", label: "Books", icon: logoIcon("books"), about: "Accounts, banking, purchases, reports" }]
      : []),
    ...given.flatMap((key) => {
      const one = tile(key);
      if (!one) return [];
      if (roleApps.includes(key)) return [{ key, to: key === here ? APP_HOME : `/open/${key}`, label: one.label, icon: logoIcon(key), about: one.about }];
      if (key === "bidding") return [{ key, to: "/bidding", label: one.label, icon: logoIcon(key), about: one.about }];
      const app = GIVEN_DOORS[key]?.(me);
      const to = app?.groups[0]?.items[0]?.to;
      return app && to ? [{ key, to, label: app.label, icon: logoIcon(key), about: one.about }] : [];
    }),
    // Less the apps the company doesn't have (PLAN 51, our control panel's switches).
  ].filter((one) => !me.appsOff?.includes(one.key));
}

export function portalSpace(me: Me): Space {
  const self = ownsHrSelf(me);
  // The HR Portal's My Workspace, its names and order, which the employees already know (the user,
  // 14 Dec 2026). My Attendance and My DTR join as each is built (docs/HR-PLAN.md step 7.5); My Profile
  // the HR Portal never had in its sidebar, kept last.
  const mine: MenuItem[] = [
    { to: PORTAL, label: "My Dashboard", icon: House, short: "Home" },
    ...(self
      ? [
          { to: "/me/payslips", label: "My Payslips", icon: ReceiptText, short: "Payslips" },
          { to: "/me/leave", label: "My Leave", icon: CalendarDays, short: "Leave" },
          { to: "/me/leave?of=forms", label: "Request a Form", icon: ClipboardList, short: "Forms" },
          { to: "/me/documents", label: "My Documents", icon: FileText, short: "Papers" },
        ]
      : []),
    { to: "/profile", label: "My Profile", icon: UserRound, short: "Profile" },
  ];
  const apps = workspaceApps(me).map(({ key: _key, about: _about, ...item }) => item);
  // A lead's or head's team leave and attendance approvals sit here, not in Sales Hub or CRM
  // (PLAN 47, step 5): the links their seller menu had, once each.
  const seller = SELLER_ROLES.includes(me.role) && me.role !== "medrep";
  const sellerTeam = seller
    ? allItems(deskFor(me).groups.flatMap((group) => group.items))
        .filter((item) => !item.children && sellerSectionOf(me, item.to) === "portal")
        .filter((item, at, every) => every.findIndex((other) => other.to === item.to) === at)
    : [];
  // Anyone named in someone's Reports to (or as their second approver) is their supervisor, whatever
  // their role (the HR Portal's rule; the user, 21 Dec: "visible to all supervisors added to the
  // employee as reports to"): Leave Requests and Form Requests, each with its own count. HR and the
  // CEO have them in their own menus already.
  const teamLinks: MenuItem[] =
    sellerTeam.length || !me.supervises || me.role === "hr" || me.role === "ceo"
      ? sellerTeam
      : [
          { to: "/hr/leave", label: "Leave Requests", icon: CalendarDays, badge: "leaveRequests", short: "Requests" },
          { to: "/hr/leave?of=forms", label: "Form Requests", icon: ClipboardList, badge: "formRequests", short: "Forms" },
        ];
  return {
    key: "portal",
    label: "Employee portal",
    icon: User,
    tone: "bg-brand text-white",
    // "My Team" as the HR Portal names a supervisor's section (its sidebar's names, 11 Dec).
    groups: [{ title: "My Workspace", items: mine }, ...(teamLinks.length ? [{ title: "My Team", items: teamLinks }] : []), { title: "Workspace", items: apps }],
    tabs: [...mine.slice(0, 4), { ...(apps[0] as MenuItem), short: "Work" }],
  };
}

/** Inside an app, the way back to the person's portal on top of its menu (a desk's shared screen
 *  is nobody's: none). */
function withPortalBack(me: Me, space: Space): Space {
  if (!hasPortal(me) || space.back) return space;
  return { ...space, back: { to: PORTAL, label: "Employee portal" } };
}

function appSpaceFor(me: Me, pathname: string): Space {
  // Signed in at the Bidding tile: Bidding's menu on every page.
  if (me.workspace === "bidding") return biddingSpace(me);
  // Bidding given on top by the Admin (PLAN 45): its own menu on its pages.
  if (me.apps?.includes("bidding") && under(pathname, ["/bidding"])) return biddingSpace(me);
  // A seller's Sales Hub or CRM, the one this sign-in opened (PLAN 47, 49); a page of the other one
  // shows its own app's menu.
  const desk = SELLER_ROLES.includes(me.role) ? sellerSpaceAt(me, pathname) : withMarketing(me, deskFor(me));
  // The CEO's and the Admin's sidebar holds every app as a folder: it never swaps for another,
  // but for the Admin panel, which is its own place.
  if (me.role === "admin") return desk;
  // The CEO sees the business (docs/PLAN.md 34): its own sidebar everywhere, the chart read only.
  if (me.role === "ceo") return desk;
  // A page the person's own sidebar lists (Management's "Medicines & stock", say) keeps that
  // sidebar: following one's own link never swaps the menu for another app's.
  const listed = desk.groups.some((group) =>
    allItems(group.items).some((item) => {
      const path = item.to.split("?")[0] ?? "";
      return path !== APP_HOME && (pathname === path || pathname.startsWith(`${path}/`));
    }),
  );
  if (listed) return desk;
  if (me.role === "management" && under(pathname, INVENTORY_PATHS))
    return { ...inventoryApp(me), back: { to: APP_HOME, label: `Back to ${me.roleLabel}` } };
  return desk;
}

/** Whether a page of a folder (or the folder's own) is open: it then shows unfolded. A filtered
 *  link (/orders?stuck=1) counts only on that list with that filter, not on every order. A link
 *  open only as a parent path (My day at /field, on /field/clients) doesn't count when a deeper
 *  link anywhere in the menu is the page (All my customers in another folder: 25 Nov, two
 *  folders lit at once). */
export function folderOpen(
  item: MenuItem,
  location: { pathname: string; search: string },
  every: { to: string }[] = [],
): boolean {
  const deeperElsewhere = (path: string) =>
    every.some((other) => {
      const otherPath = other.to.split("?")[0] ?? "";
      return (
        otherPath.startsWith(`${path}/`) &&
        (location.pathname === otherPath || location.pathname.startsWith(`${otherPath}/`))
      );
    });
  const asked = (query: string) => {
    const now = new URLSearchParams(location.search);
    return [...new URLSearchParams(query)].every(([key, value]) => now.get(key) === value);
  };
  // A plain link isn't the page where a filtered link to the same page is, as linkOpen has it
  // (29 Nov: Customers to check, /customers?review=1, lit Management's Customers folder too once
  // its All customers, /customers, was in it).
  const filteredElsewhere = (path: string) =>
    every.some((other) => {
      const [otherPath, otherQuery] = other.to.split("?");
      return otherPath === path && Boolean(otherQuery) && asked(otherQuery as string);
    });
  return allItems(item.children ?? [item]).some((one) => {
    const [path = "", query] = one.to.split("?");
    if (path === APP_HOME) return false;
    if (query) return location.pathname === path && asked(query);
    if (location.pathname === path) return !filteredElsewhere(path);
    return location.pathname.startsWith(`${path}/`) && !deeperElsewhere(path);
  });
}
