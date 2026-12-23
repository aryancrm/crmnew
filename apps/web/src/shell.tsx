// The frame every signed-in screen sits in: the top bar, the role's menu down the left on a
// desk, the same menu as a tab bar on a phone.

import { watchFormDrafts } from "./drafts";
import { Avatar } from "./account/avatar";
import { LookingBar } from "./account/acting";
import { EmailReminder, TwoStepReminder } from "./account/two-step-reminder";
import { useIdleSignOut } from "./account/idle";
import { TwoStepFirst } from "./account/two-step-first";
import { heroLogo } from "./portal/hero-logos";
import { WORKSPACES, workspaceOf } from "./workspaces";
import type {
  Decisions,
  FixList,
  FormList,
  LeaveList,
  Me,
  OrderDashboard,
  OrgMenuUnit,
} from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  CalendarDays,
  ClipboardList,
  FileText,
  ReceiptText,
  ArrowLeftRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  CirclePlus,
  KeyRound,
  Palette,
  LogOut,
  Menu,
  PanelLeft,
  Plus,
  ShieldCheck,
  UserPlus,
  UserRound,
  X,
} from "lucide-react";
import { type CSSProperties, type RefObject, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { PageProblem } from "./page-problem";
import { api } from "./api";
import { useCompany } from "./companies";
import { LeavesArrow, useLeavesTo } from "./app-switch";
import { ME, onlineDesk, useMe, useMyPermissions } from "./auth";
import { PublicHome } from "./account/public-home";
import { forget, markSignedOut, noteSignedIn, type Remembered, RememberedRow, useRemembered } from "./account/remembered";
import { SignedOut } from "./account/signed-out";
import { SignOutDialog } from "./account/sign-out-dialog";
import { LiveLocationSender } from "./field/live-sender";
import { useAreaNames } from "./team/hq-name";
import { UndoConfirmBar } from "./finance/undo";
import { MyDayButton } from "./hr/parts";
import { DayGate } from "./me/day-start";
import { allItems, APP_HOME, type Badge, folderOpen, hasPortal, inPortal, withGivenApps, withPermissions, type MenuGroup, type MenuItem, PORTAL, spaceFor, workspaceApps } from "./menus";
import { SectionTabs } from "./section-tabs";
import { LEDGER_ROLES } from "./books/kinds";
import { QuickCreate } from "./books/shell";
import { DepartmentsMenu } from "./account/departments-menu";
import { CommandMenu } from "./command-menu";
import { Button } from "./components/ui/button";
import { Separator } from "./components/ui/separator";
import { THEMES, useAppliedTheme, useTheme } from "./theme";
import { Toasts } from "./toast";

/** The accounts signed in on this browser (GET /api/auth/accounts), the one in use first. */
export type AccountsOnBrowser = {
  /** `key`: "<Org ID>:<person>", whichever company the account is (27 Nov); `company` its code. */
  accounts: {
    key: string;
    id: number;
    name: string;
    email: string | null;
    title: string | null;
    roleLabel: string;
    photo: number | null;
    company: string | null;
    current: boolean;
  }[];
  max: number;
};
import { unreadIn, useUpdates } from "./updates";

export function Shell() {
  const me = useMe();
  const permissions = useMyPermissions();
  const held = permissions.data ? new Set([...permissions.data.all, ...permissions.data.scoped]) : null;
  const queries = useQueryClient();
  // The company, when the server has several: its code beside Bishnoi One's name.
  const company = useCompany();
  const navigate = useNavigate();
  // Nothing else is asked for until they have chosen their own password.
  const ready = Boolean(me.data && !me.data.mustChangePassword && !me.data.twoStepRequired);
  // Areas named by their map places when the CEO switched to the map (30 Nov, the HQ switch).
  const namesRead = useAreaNames(ready);
  useIdleSignOut(me.data?.viewedBy ? undefined : me.data?.idleMinutes, () => void leaveNow(queries, navigate));
  const location = useLocation();
  const leavesTo = useLeavesTo();
  const [drawer, setDrawer] = useState(false);
  // The theme picked in the account menu, on <html> while the app is shown (theme.ts).
  const [theme] = useTheme();
  // Every form keeps a draft on this device while its person is signed in (drafts.ts).
  const draftsFor = me.data && !me.data.viewedBy ? `${company?.code ?? "one"}:${me.data.id}` : null;
  useEffect(() => watchFormDrafts(draftsFor), [draftsFor]);
  useEffect(() => () => watchFormDrafts(null), []);
  useAppliedTheme(theme);
  // On a computer the menu button hides the sidebar for more room, and the choice is kept.
  const wide = useWide();
  const [folded, setFolded] = useState(() => {
    try {
      return localStorage.getItem("crm:sidebar") === "hidden";
    } catch {
      return false;
    }
  });
  const fold = (hide: boolean) => {
    setFolded(hide);
    try {
      localStorage.setItem("crm:sidebar", hide ? "hidden" : "shown");
    } catch {
      // A private window keeps it for this visit only.
    }
  };
  // The counts beside the sidebar's links (a MedRep's Sent back, Inventory's requests too).
  const counted = [
    "management",
    "finance",
    "dispatch",
    "admin",
    "ceo",
    "medrep",
    "inventory",
  ].includes(me.data?.role ?? "");
  const badges = useQuery({
    queryKey: ["orders", "dashboard"],
    queryFn: () => api<OrderDashboard>("/api/orders/dashboard"),
    enabled: ready && counted,
  });
  // Conversations with something unread, beside Messages.
  const messages = useQuery({
    queryKey: ["messages"],
    queryFn: () => api<{ unread: number }>("/api/messages"),
    enabled: ready,
    refetchInterval: () => (document.visibilityState === "visible" ? 30_000 : false),
  });
  // Conversations waiting for a reply (and new email senders), beside the Inbox.
  const chats = useQuery({
    queryKey: ["inbox", "count"],
    queryFn: () => api<{ needs: number; held: number }>("/api/inbox/count"),
    enabled: ready && (onlineDesk(me.data) || ["admin", "ceo"].includes(me.data?.role ?? "")),
    refetchInterval: () => (document.visibilityState === "visible" ? 30_000 : false),
  });

  // Customers whose refill is due now or within two days, beside Refills due / Customers to call.
  const refills = useQuery({
    queryKey: ["refills-waiting"],
    queryFn: () => api<{ soon: number; due: number }>("/api/my/refills-waiting"),
    enabled: ready && ["medrep", "online", "team_lead", "manager"].includes(me.data?.role ?? ""),
    staleTime: 5 * 60_000,
  });

  if (me.isPending) return <Centered>Loading…</Centered>;
  if (me.isError)
    return (
      <Centered>
        <div className="text-center">
          <div className="font-semibold">Can't reach the server</div>
          <div className="mt-1 text-ink-2">{me.error.message}</div>
          <button
            type="button"
            onClick={() => me.refetch()}
            className="mt-4 h-10 rounded-[10px] bg-brand px-4 text-sm font-semibold text-white"
          >
            Try again
          </button>
        </div>
      </Centered>
    );
  // Nobody signed in: the home page at the root (5 Dec 2026), the sign-in anywhere else.
  if (!me.data) return location.pathname === "/" ? <PublicHome /> : <SignedOut />;
  // The company's home page at "/" for everyone, signed in too (11 Dec 2026, the developer: "we just
  // want to see the home; don't enforce too much"): a person's own dashboard is at /home.
  if (location.pathname === "/") return <PublicHome />;
  if (me.data.mustChangePassword)
    return location.pathname === "/password" ? (
      <div className="flex min-h-dvh items-center bg-ground p-6">
        <Outlet />
      </div>
    ) : (
      <Navigate to="/password" replace />
    );
  // The company asks their role to use two-step sign-in (PLAN 45): nothing else opens until it is on.
  if (me.data.twoStepRequired) return <TwoStepFirst />;

  // Links needing a permission the person doesn't hold are hidden (phase D, menus.ts withPermissions).
  // A role given on top of their seat: the apps it opens, in a folder each ("Given to you").
  const space = withGivenApps(me.data, withPermissions(spaceFor(me.data, location.pathname), held));
  const flat = space.groups.flatMap((group) => group.items);
  const menuBadges = {
    ...(badges.data
      ? {
          ...badges.data.attention,
          finance: badges.data.attention.toConfirm + badges.data.attention.toInvoice,
          dispatch: badges.data.attention.toPack + badges.data.attention.toShip,
          dispatchHeld: badges.data.attention.heldByDispatch,
        }
      : {}),
    inbox: (chats.data?.needs ?? 0) + (chats.data?.held ?? 0),
    messages: messages.data?.unread ?? 0,
    refills: (refills.data?.soon ?? 0) + (refills.data?.due ?? 0),
  } as Record<Badge, number>;
  // The workspace this person signed in to (MedReps, Finance…): its logo and name head the sidebar.
  const home = workspaceOf(me.data);
  // The mark goes to the person's portal (4 Dec 2026); a desk's shared screen has none: its desk.
  const homeTo = hasPortal(me.data) ? PORTAL : APP_HOME;
  const headLabel = space.key === "portal" ? "Employee portal" : home.label;
  // The portal is no one app's: Bishnoi One's own mark; an app shows its own logo.
  const headLogo = space.key === "portal" ? "/brand/bishnoi-one-mark.png" : heroLogo(home.key);
  const role = roleWords(me.data);
  // Midnight's dark sidebar sets shadcn's sidebar colours for itself (see MIDNIGHT_SIDEBAR).
  const sidebarLook = theme === "midnight" ? MIDNIGHT_SIDEBAR : undefined;
  const menu = (onPick?: () => void, rail = false) => (
    <div className="flex min-h-full flex-col">
      {rail ? (
        // The rail: the mark (home), the desk's first action as a button, then the links' icons.
        <NavLink to={homeTo} end aria-label={`Bishnoi One ${headLabel}, home`} title={`Bishnoi One ${headLabel}`} className="mx-auto mt-3 mb-2 flex size-10 items-center justify-center rounded-lg hover:bg-slate-100">
          <img src={headLogo} alt="" className="size-7 object-contain" />
        </NavLink>
      ) : (
        // On top, as a company switcher (UI guide 3): the mark, Bishnoi One and the company's code,
        // the app under it. It goes home; the apps themselves are in the top bar's launcher.
        <div className="flex items-center gap-1 p-2">
          <NavLink
            to={homeTo}
            end
            onClick={onPick}
            aria-label="Bishnoi One home"
            title={company?.name ?? "2MG Inc."}
            className="sidebar-fade flex min-w-0 flex-1 items-center gap-2 rounded-md p-2 text-left hover:bg-slate-100"
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white ring-1 ring-slate-200">
              <img src={headLogo} alt="" className="size-6 object-contain" />
            </span>
            <span className="grid min-w-0 flex-1 leading-tight">
              <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-slate-900">
                <span className="truncate">Bishnoi One</span>
                {company && (
                  <span title={company.name} className="rounded-md bg-brand-tint px-1.5 py-0.5 text-[10.5px] leading-none font-semibold text-brand">
                    {company.code}
                  </span>
                )}
              </span>
              <span className="truncate text-xs text-muted-foreground">{space.label}</span>
            </span>
          </NavLink>
          {/* On a phone the drawer closes here too (a press beside it closes it as well). */}
          {!wide && (
            <Button variant="ghost" size="icon-sm" aria-label="Close the menu" onClick={() => setDrawer(false)} className="text-slate-600 hover:bg-slate-100">
              <X aria-hidden="true" />
            </Button>
          )}
        </div>
      )}
      {rail ? (
        <>
          {space.cta && (
            <NavLink
              to={space.cta.to}
              title={space.cta.label}
              aria-label={space.cta.label}
              className="mx-auto mb-2 flex size-9 items-center justify-center rounded-md bg-primary text-primary-foreground hover:bg-brand-dark"
            >
              <CirclePlus size={18} aria-hidden="true" />
            </NavLink>
          )}
          <MenuList groups={space.groups} badges={menuBadges} rail onExpand={() => fold(false)} />
        </>
      ) : (
        <div className="sidebar-fade">
          {space.cta && (
            <NavLink
              to={space.cta.to}
              onClick={onPick}
              // The desk's main action, blue, its words centred (Aryan, 24 Nov and 1 Dec).
              className="mx-3 mt-1 mb-2 flex h-9 items-center justify-center gap-2 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground shadow-xs hover:bg-brand-dark"
            >
              <CirclePlus size={16} aria-hidden="true" /> {space.cta.label}
            </NavLink>
          )}
          {space.cta2 && (
            <NavLink
              to={space.cta2.to}
              onClick={onPick}
              className="mx-3 mb-2 flex h-9 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 shadow-xs hover:bg-slate-100"
            >
              <CirclePlus size={15} aria-hidden="true" className="text-slate-400" /> {space.cta2.label}
            </NavLink>
          )}
          {/* The phone's menu: Start / End my day under Create New Order (Aryan, 1 Dec); a computer has
              it in the top bar. */}
          {onPick && (
            <div className="mx-3 mb-2">
              <MyDayButton inMenu />
            </div>
          )}
          {space.back && (
            <NavLink
              to={space.back.to}
              onClick={onPick}
              className="mx-3 mb-1 flex h-8 items-center gap-2 rounded-md px-2 text-sm font-medium text-brand-dark hover:bg-slate-100"
            >
              <ArrowLeft size={15} aria-hidden="true" /> {space.back.label}
            </NavLink>
          )}
          <MenuList groups={space.groups} onPick={onPick} badges={menuBadges} />
        </div>
      )}
      {/* At the foot, the person signed in (UI guide 3): it opens the same account menu as the
          top bar's circle; it stays in sight while the links scroll. */}
      <div className={`sticky bottom-0 mt-auto bg-sidebar ${rail ? "py-2" : "p-2"}`}>
        <Account me={me.data} role={role} place="side" rail={rail} onPick={onPick} />
      </div>
    </div>
  );
  const viewer = me.data?.viewedBy;
  return (
    <div className="flex min-h-dvh flex-col">
      {viewer && me.data && <LookingBar me={me.data} />}
      {/* A session still open on a new working day: Start my day first (5 Dec 2026). */}
      {me.data && <DayGate me={me.data} />}
      {me.data && !me.data.viewedBy && <RememberHere />}

      <div className="flex min-w-0 flex-1">
        <aside
          aria-label={`${space.label} menu`}
          // Folded, it narrows to a rail of icons; the width slides between the two (Aryan, 24 Nov).
          style={sidebarLook}
          className={`app-sidebar sticky top-[var(--looking-bar,0px)] hidden print:!hidden h-[calc(100dvh-var(--looking-bar,0px))] shrink-0 sidebar-scroll overflow-x-hidden overflow-y-auto overscroll-contain border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-300 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none md:block ${folded ? "w-[72px]" : "w-64"}`}
        >
          {menu(undefined, wide && folded)}
        </aside>
        {/* The top bar sits over the page only; the sidebar runs the full height beside it. */}
        <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-[var(--looking-bar,0px)] z-30 flex h-14 print:hidden shrink-0 items-center gap-2 bg-white px-3 md:gap-3 md:border-b md:border-border md:px-4">
          {wide ? (
            <>
              {/* On a computer: the sidebar's toggle (folds it to its rail of icons, or opens it). */}
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={folded ? "Open the menu" : "Fold the menu"}
                title={folded ? "Open the menu" : "Fold the menu"}
                aria-expanded={!folded}
                onClick={() => fold(!folded)}
                className="-ml-1 text-slate-600"
              >
                <PanelLeft aria-hidden="true" />
              </Button>
              <Separator orientation="vertical" className="data-[orientation=vertical]:h-4" />
            </>
          ) : (
            // On a phone the menu button and the name sit here.
            <>
              <Button variant="ghost" size="icon" aria-label="Menu" aria-expanded={drawer} onClick={() => setDrawer(true)} className="size-10 text-slate-600">
                <Menu className="size-5" aria-hidden="true" />
              </Button>
              <NavLink to={APP_HOME} aria-label="Bishnoi One home" className="flex shrink-0 items-center gap-2">
                {/* No mark on a phone (Aryan, 1 Dec); the name shows from sm up. */}
                <span className="hidden text-[15px] font-semibold tracking-tight text-slate-900 sm:inline">Bishnoi One</span>
                {company && (
                  <span title={company.name} className="rounded-md bg-brand-tint px-1.5 py-0.5 text-[11px] leading-none font-semibold text-brand">
                    {company.code}
                  </span>
                )}
              </NavLink>
            </>
          )}
          {/* Search: one command menu for the app's pages and for people and records (⌘K / Ctrl+K). */}
          <CommandMenu groups={space.groups} />
          <div className="flex shrink-0 items-center gap-2 sm:ml-auto md:gap-3">
            {LEDGER_ROLES.includes(me.data.role) && !location.pathname.startsWith("/books") && <QuickCreate />}
            {/* The person's working day: when it started, Start / End my day. Not the CEO's: the boss is
                outside HR's day (1 Dec). On a phone it is in the side menu instead (Aryan, 1 Dec). */}
            {wide && me.data.role !== "ceo" && <MyDayButton />}
            <LiveLocationSender />
            {/* Every system, as on the sign-in page, left of the profile (Aryan, 1 Dec): another one
                signs this person out and opens its sign-in, as the old MedReps switch did. */}
            <SystemsMenu current={workspaceOf(me.data).key} />
            {/* Always the person signed in: a desk shares its queue, never a login. Under a seller's or
                a lead's name, their own job (roleWords), not the role's word. */}
            {/* The account menu lives at the sidebar's foot (the developer, 23 Dec 2026: one place);
                on a phone, where the sidebar is a drawer, the avatar stays here. */}
            <div className="md:hidden">
              <Account me={me.data} role={role} />
            </div>
          </div>
        </header>
        {me.data && <EmailReminder me={me.data} />}
        {me.data && <TwoStepReminder me={me.data} />}
        <main className="app-content min-w-0 flex-1 bg-white px-4 pt-4 pb-24 md:px-10 md:pt-8 md:pb-12 print:p-0">
          {/* The way back sits in the page, as on a team's page: a small ‹ and where you are. */}
          {/* A person's visits and expenses too (Aryan, 28 Nov: "once it opens there is no back
              button"): they were left out to draw their own, and never did. */}
          {location.pathname !== APP_HOME &&
            !OWN_BACK.some((test) => test.test(location.pathname)) &&
            !isMainPage(space, location.pathname) && (
            <PageBack trail={trailOf(space, location.pathname, location.search)} />
          )}
          {/* The page once the area names are read, so none draws an HQ by the wrong name. */}
          {/* Pages under one sidebar link, as tabs over each of them (PLAN 52). */}
          <SectionTabs space={space} />
          {namesRead ? (
            <PageProblem at={location.pathname + location.search}>
              <Outlet />
            </PageProblem>
          ) : null}
          <UndoConfirmBar />
          <Toasts />
        </main>
        </div>
      </div>

      {drawer && (
        <div className="fixed inset-0 z-40 md:hidden">
          <button
            type="button"
            aria-label="Close menu"
            className="absolute inset-0 bg-slate-900/45"
            onClick={() => setDrawer(false)}
          />
          <aside
            aria-label={`${space.label} menu`}
            style={sidebarLook}
            className="app-sidebar absolute inset-y-0 left-0 sidebar-scroll w-[264px] max-w-[85vw] overflow-y-auto overscroll-contain bg-sidebar text-sidebar-foreground shadow-pop"
          >
            {menu(() => setDrawer(false))}
          </aside>
        </div>
      )}

      <nav
        aria-label="Shortcuts"
        // Its real height (the phone's home-bar room included) as --bottom-nav, so a page's own
        // bottom bar (New order's Place order) sits right on top of it, no gap (Aryan, 1 Dec).
        ref={(node) => {
          if (!node) return;
          const set = () => document.documentElement.style.setProperty("--bottom-nav", `${node.offsetHeight}px`);
          set();
          const watch = new ResizeObserver(set);
          watch.observe(node);
          return () => watch.disconnect();
        }}
        className="fixed inset-x-0 bottom-0 z-20 flex items-end print:hidden border-t border-slate-200 bg-white px-2 pt-1 pb-[max(0.375rem,env(safe-area-inset-bottom))] md:hidden"
      >
        {(() => {
          // With a main action (the MedRep's New order) it sits raised in the middle of the bar, the
          // tabs either side of it, as phone apps do.
          const tabs = (space.tabs ?? flat).slice(0, space.cta ? 4 : 5);
          const half = Math.ceil(tabs.length / 2);
          const openOf = linkOpen(location, flat);
          const tab = (item: (typeof flat)[number]) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={
                item.to === APP_HOME ||
                item.to.includes("?") ||
                ["/inventory", "/customers", "/reports", "/orders"].includes(item.to)
              }
              className={({ isActive }) =>
                `flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] ${
                  (item.children
                    ? folderOpen(item, location, allItems(flat))
                    : openOf(item.to, isActive) || Boolean(item.also?.includes(location.pathname)))
                    ? "font-semibold text-brand"
                    : "text-slate-500"
                }`
              }
            >
              <item.icon size={20} strokeWidth={1.8} aria-hidden="true" />
              <span className="flex max-w-full items-center px-1">
                <span className="truncate">{item.short ?? item.label}</span>
                {leavesTo(item.to) && <LeavesArrow app={leavesTo(item.to) as string} size={11} />}
              </span>
            </NavLink>
          );
          return (
            <>
              {tabs.slice(0, space.cta ? half : tabs.length).map(tab)}
              {space.cta && (
                <NavLink
                  to={space.cta.to}
                  aria-label={space.cta.label}
                  className="flex min-w-0 flex-1 flex-col items-center justify-end gap-0.5 text-[11px] font-semibold text-brand"
                >
                  {/* Raised in the middle of the bar; flat on its own page, where the page's own
                      bottom button (Place order) sits just above the bar. */}
                  {({ isActive }) => (
                    <>
                      <span
                        className={`flex items-center justify-center rounded-full bg-brand text-white ${
                          isActive ? "size-7" : "-mt-7 size-14 shadow-lg ring-[5px] ring-white"
                        }`}
                      >
                        <Plus size={isActive ? 18 : 28} strokeWidth={2.4} aria-hidden="true" />
                      </span>
                      <span className="max-w-full truncate px-1">{space.cta?.short ?? space.cta?.label}</span>
                    </>
                  )}
                </NavLink>
              )}
              {space.cta && tabs.slice(half).map(tab)}
            </>
          );
        })()}
      </nav>
    </div>
  );
}

/** Whether a menu link is the open page. A link with a filter ("Sent back to me" is
 *  /orders?stage=sent_back) is open only with that filter, and then its plain sibling (My orders)
 *  isn't; other links are as the router says. */
function linkOpen(location: { pathname: string; search: string }, items: { to: string }[]) {
  const filtered = (to: string) => {
    const [path, query] = to.split("?");
    if (!query || location.pathname !== path) return false;
    const now = new URLSearchParams(location.search);
    return [...new URLSearchParams(query)].every(([key, value]) => now.get(key) === value);
  };
  // A deeper sibling that is open (Visit plan at /visits/plan) closes its parent path (/visits).
  const deeper = (to: string) =>
    items.some((other) => {
      const path = other.to.split("?")[0] ?? "";
      return (
        path.startsWith(`${to}/`) &&
        (location.pathname === path || location.pathname.startsWith(`${path}/`))
      );
    });
  return (to: string, isActive: boolean) =>
    to.includes("?")
      ? filtered(to)
      : isActive &&
        !deeper(to) &&
        !items.some((other) => other.to.startsWith(`${to}?`) && filtered(other.to));
}

/** Pages that draw their own way back (a team's page, a record's crumbs, an order, a case). */
const OWN_BACK = [
  /^\/books(\/|$)/,
  /^\/admin\/channels\/\d+/,
  /^\/hr\/attendance\/\d+/,
  /^\/hr\/people\/\d+/,
  /^\/my-team/,
  /^\/customers\/\d+/,
  /^\/orders\/\d+/,
  /^\/leads\/\d+/,
  /^\/messages\/\d+/,
  // Edge-to-edge pages with their own title and tabs (the trail above them was covered: Aryan,
  // 19 Nov, "Messages is cut off at the top on every screen").
  /^\/messages$/,
  /^\/company$/,
  // My territory / the Territory Map: no ‹ above the map (Aryan, 2 Dec).
  /^\/places$/,
  // My day: its own title, no trail above it (Aryan, 27 Nov).
  /^\/field$/,
  // The portal's Home is a home: no way back above it (4 Dec 2026).
  /^\/me$/,
];

/** The pages My day's cards open (Aryan, 2 Dec): main pages like the menu's own, some not in the
 *  menu (Holidays, Follow-ups, Day report). */
const CARD_PAGES = new Set(["/field/holidays", "/field/follow-ups", "/field/day-report"]);

/** A main page: one the menu (or a My day card) opens straight. It needs no ‹ and no trail; the way
 *  back shows only on a page opened from inside one (Aryan, 2 Dec: "it will only show when the user
 *  navigates inside that page"). */
function isMainPage(space: { groups: MenuGroup[] }, pathname: string): boolean {
  if (CARD_PAGES.has(pathname)) return true;
  // A tab's page is a menu page too (PLAN 52): its way back is the tabs, not a trail.
  return space.groups.some((group) =>
    group.items.some((item) => [item, ...(item.children ?? []), ...(item.tabs ?? [])].some((one) => one.to.split("?")[0] === pathname)),
  );
}

/** "Orders › All orders": where the open page sits in the sidebar (the closest link). */
function trailOf(space: { groups: MenuGroup[] }, pathname: string, search = ""): string[] {
  const asked = new URLSearchParams(search);
  let best: { length: number; fit: number; trail: string[] } = { length: 0, fit: -1, trail: [] };
  const consider = (item: MenuItem, parent?: MenuItem) => {
    const [path = "", query = ""] = item.to.split("?");
    if (path === APP_HOME || !(pathname === path || pathname.startsWith(`${path}/`))) return;
    // Two links to one page told apart by their ?query (29 Nov, the re-check: Honey's Patients'
    // refills, /to-call?kind=patient, read "Refills due"; Javed's /to-call read "Patients' refills"):
    // the link whose whole query the address carries, then a plain link, then any other.
    const wanted = [...new URLSearchParams(query)];
    const fit = !wanted.length ? 1 : wanted.every(([key, value]) => asked.get(key) === value) ? 2 : 0;
    if (path.length > best.length || (path.length === best.length && fit > best.fit))
      best = { length: path.length, fit, trail: parent ? [parent.label, item.label] : [item.label] };
  };
  for (const group of space.groups)
    for (const item of group.items) {
      // A folder's own address is its first page's: that page names itself under the folder
      // ("Stopped orders › Sent back"), never the folder alone (29 Nov, the re-check).
      if (!item.children) consider(item);
      for (const child of item.children ?? []) consider(child, item);
    }
  return best.trail;
}

/** The same words, whatever their spaces and capitals. */
const sameWords = (one: string, other: string) =>
  one.replace(/\s+/g, " ").trim().toLowerCase() === other.replace(/\s+/g, " ").trim().toLowerCase();

/** The trail as shown: its last part left out when the page's own title says the same. */
export const trailShown = (trail: string[], title: string | null): string[] => {
  const last = trail[trail.length - 1];
  return last !== undefined && title !== null && sameWords(last, title) ? trail.slice(0, -1) : trail;
};

/** The open page's own title (its first heading), read as the page draws it: it comes after the
 *  page's data, and changes with the page. */
function usePageTitle(near: RefObject<HTMLElement | null>): string | null {
  const [title, setTitle] = useState<string | null>(null);
  useLayoutEffect(() => {
    const page = near.current?.parentElement;
    if (!page) return;
    const read = () => setTitle(page.querySelector("h1")?.textContent ?? null);
    read();
    const watch = new MutationObserver(read);
    watch.observe(page, { childList: true, subtree: true, characterData: true });
    return () => watch.disconnect();
  }, [near]);
  return title;
}

/** A small round ‹ (to the page before, else Home) and where the page sits. The page's own title
 *  isn't said twice: the trail's last part is left out when the title right under it says the same
 *  (29 Nov, the office pages' check: "Speed" over Speed, "Calls" over Calls, "Shipments" over
 *  Shipments). */
function PageBack({ trail }: { trail: string[] }) {
  const navigate = useNavigate();
  const self = useRef<HTMLElement>(null);
  const shown = trailShown(trail, usePageTitle(self));
  return (
    <nav
      ref={self}
      aria-label="Where you are"
      // Computer only: on a phone its own back button does this (Aryan, 1 Dec).
      className="mb-3 hidden flex-wrap items-center gap-1 text-xs text-slate-500 md:flex print:hidden"
    >
      <button
        type="button"
        onClick={() =>
          (window.history.state as { idx?: number } | null)?.idx ? navigate(-1) : navigate(APP_HOME)
        }
        aria-label="Back"
        title="Back to the page before"
        className="mr-1 grid size-8 place-items-center rounded-full border border-slate-200 bg-white text-slate-500 hover:border-emerald-300 hover:text-emerald-700"
      >
        <ChevronLeft className="size-4" />
      </button>
      {shown.map((part, n) => (
        <span key={part} className="flex items-center gap-1">
          {n > 0 && <ChevronRight className="size-3" />}
          <span className={n === shown.length - 1 ? "font-semibold text-slate-700" : ""}>
            {part}
          </span>
        </span>
      ))}
    </nav>
  );
}

/** A count beside a menu link: a small filled blue circle, the number white and centred in it
 *  (Aryan, 24 Nov; smaller since 26 Nov). Two digits widen it a little. */
const COUNT = "inline-grid h-4 min-w-4 shrink-0 place-items-center rounded-full bg-[#1d9fda] px-[3px] text-[9.5px] leading-none font-semibold text-white tabular-nums";
const PILL = (_badge: Badge) => COUNT;

function MenuList({
  groups,
  onPick,
  badges,
  rail = false,
  onExpand,
}: {
  groups: MenuGroup[];
  onPick?: () => void;
  badges?: Record<Badge, number>;
  /** Folded on a computer: each link is its icon only, its name on hover. */
  rail?: boolean;
  /** Opens the sidebar again (a folder pressed in the rail). */
  onExpand?: () => void;
}) {
  const location = useLocation();
  const leavesTo = useLeavesTo();
  const listId = useId();
  const every = allItems(groups.flatMap((group) => group.items));
  const openOf = linkOpen(location, every);
  // Folders the person unfolded or folded by hand; the rest follow the page that is open.
  const [folded, setFolded] = useState<Record<string, boolean>>({});

  // The teams listed under Company (the CEO) or My team (a lead), read once.
  const wantsTeams = every.some((item) => item.teams);
  const teams = useQuery({
    queryKey: ["org", "menu"],
    queryFn: () => api<{ units: OrgMenuUnit[] }>("/api/org/menu"),
    enabled: wantsTeams,
    staleTime: 5 * 60_000,
  });
  // Leave waiting for this person's decision (a team lead's, HR's) counts beside Leave; HR's Leave
  // Requests and Form Requests count their own part (10 Dec).
  const wantsLeave = every.some(
    (item) => item.badge === "leave" || item.badge === "leaveRequests" || item.badge === "formRequests",
  );
  const leave = useQuery({
    queryKey: ["leave", "list", "waiting", null],
    queryFn: () => api<LeaveList>("/api/hr/leave/list?view=waiting"),
    enabled: wantsLeave,
    staleTime: 60_000,
  });
  const forms = useQuery({
    queryKey: ["leave", "forms", "waiting", null],
    queryFn: () => api<FormList>("/api/hr/forms/list?view=waiting"),
    enabled: wantsLeave,
    staleTime: 60_000,
  });
  const fixes = useQuery({
    queryKey: ["leave", "fixes", "waiting", null],
    queryFn: () => api<FixList>("/api/hr/fixes/list?view=waiting"),
    enabled: wantsLeave,
    staleTime: 60_000,
  });
  // Who signed up and waits for the Admin.
  // The CEO's approvals where money moves (1 Dec): salary changes and payrolls waiting.
  const payWaiting = useQuery({
    queryKey: ["hr", "approvals", "count"],
    queryFn: () => api<{ changes: number; releases: number }>("/api/hr/approvals/count"),
    enabled: every.some((item) => item.badge === "payApprovals"),
    staleTime: 30_000,
    refetchInterval: () => (document.visibilityState === "visible" ? 60_000 : false),
  });
  const signUps = useQuery({
    queryKey: ["sign-ups", "count"],
    queryFn: () => api<{ waiting: number }>("/api/sign-ups/count"),
    enabled: every.some((item) => item.badge === "signUps"),
    staleTime: 30_000,
    refetchInterval: () => (document.visibilityState === "visible" ? 60_000 : false),
  });
  // Everything waiting on the person, beside To decide.
  const decisions = useQuery({
    queryKey: ["decisions"],
    queryFn: () => api<Decisions>("/api/decisions"),
    staleTime: 60_000,
    refetchInterval: () => (document.visibilityState === "visible" ? 120_000 : false),
  });
  // The asks for people, regions and areas waiting (the CEO's) count beside Requests.
  const news = useUpdates();
  const counts = (
    badges
      ? {
          ...badges,
          payApprovals: (payWaiting.data?.changes ?? 0) + (payWaiting.data?.releases ?? 0),
          signUps: signUps.data?.waiting ?? 0,
          important: unreadIn(news.data, "important"),
          updates: unreadIn(news.data, "updates"),
          leave:
            (leave.data?.counts.waiting ?? 0) +
            (forms.data?.counts.waiting ?? 0) +
            (fixes.data?.counts.waiting ?? 0),
          leaveRequests: (leave.data?.counts.waiting ?? 0) + (fixes.data?.counts.waiting ?? 0),
          formRequests: forms.data?.counts.waiting ?? 0,
          decisions: decisions.data?.total ?? 0,
        }
      : undefined
  ) as Record<Badge, number> | undefined;
  const unitHere =
    location.pathname === "/my-team" ? Number(new URLSearchParams(location.search).get("unit")) : 0;
  const teamLinks = () => {
    const units = teams.data?.units ?? [];
    const tops = units.filter((unit) => unit.level === 0);
    // One box led (and it is the whole team): its own boxes straight under "Whole team".
    const shown = tops.length === 1 ? units.filter((unit) => unit.level === 1) : tops;
    const openTop = units.find((unit) => unit.id === unitHere)?.topId;
    return shown.flatMap((unit) => {
      const kids =
        tops.length > 1 && unit.id === openTop
          ? units.filter((one) => one.level === 1 && one.topId === unit.id)
          : [];
      return [unit, ...kids].map((one) => {
        const deep = one.level === 1 && tops.length > 1;
        const on = one.id === unitHere;
        return (
          <NavLink
            key={`team-${one.id}`}
            to={`/my-team?unit=${one.id}`}
            onClick={onPick}
            className={`relative flex h-7 items-center gap-2 rounded-md pr-2 text-[12px] transition-colors ${
              deep ? "pl-7" : "pl-4"
            } ${on ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground" : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"}`}
          >
            <span
              aria-hidden="true"
              className={`size-1.5 shrink-0 rounded-full ${on ? "bg-[#1784b5]" : deep ? "bg-slate-300" : "bg-slate-400"}`}
            />
            <span className="flex-1 truncate">{one.name}</span>
            {one.people > 0 && (
              <span className="text-[10.5px] text-slate-400 tabular-nums">{one.people}</span>
            )}
          </NavLink>
        );
      });
    });
  };

  const link = (item: MenuItem, inner = false) => {
    // "Company view" / "Whole team" isn't lit while one of the teams under it is open.
    const lit = (isActive: boolean) =>
      (openOf(item.to, isActive) || Boolean(item.also?.includes(location.pathname))) && !(item.teams && unitHere);
    const leaves = leavesTo(item.to);
    if (rail)
      return (
        <NavLink
          key={item.to}
          to={item.to}
          title={item.hint ? `${item.label}: ${item.hint}` : item.label}
          aria-label={item.hint ? `${item.label}: ${item.hint}` : item.label}
          end={item.to === APP_HOME || item.to.includes("?")}
          onClick={onPick}
          className={({ isActive }) =>
            `relative mx-auto flex size-9 items-center justify-center rounded-md transition-colors ${
              lit(isActive) ? "bg-sidebar-accent text-[#1784b5]" : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            }`
          }
        >
          <item.icon size={18} aria-hidden="true" />
          {item.badge && counts && counts[item.badge] > 0 && (
            <span aria-hidden="true" className="absolute top-1 right-1 size-2 rounded-full bg-[#1d9fda] ring-2 ring-sidebar" />
          )}
        </NavLink>
      );
    return (
      <NavLink
        key={item.to}
        to={item.to}
        title={leaves ? `${item.label}: opens ${leaves}` : item.hint}
        end={
          item.to === APP_HOME ||
          item.to.includes("?") ||
          [
            "/inventory",
            "/customers",
            "/reports",
            "/orders",
            "/finance",
            "/dispatch",
            "/people",
          ].includes(item.to)
        }
        onClick={onPick}
        className={({ isActive }) =>
          // shadcn's sidebar item (UI guide 3): icon and label, 36px high with room around them
          // (23 Dec: "masyadong siksik"), the current one on the sidebar's accent fill.
          `group relative flex h-9 items-center gap-2.5 rounded-md px-2.5 transition-colors ${
            inner ? "text-[13px]" : "text-sm"
          } ${
            lit(isActive)
              ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
              : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
          }`
        }
      >
        {({ isActive }) => (
          <>
            <item.icon
              size={16}
              className={
                lit(isActive) ? "shrink-0 text-[#1784b5]" : "shrink-0 text-slate-500 group-hover:text-slate-700"
              }
              aria-hidden="true"
            />
            <span className="flex-1 truncate">
              {item.label}
              {/* What the page is for, read out with its name (shown on hover as its title). */}
              {item.hint && <span className="sr-only">: {item.hint}</span>}
            </span>
            {item.badge && counts && counts[item.badge] > 0 && (
              <span className={PILL(item.badge)}>{counts[item.badge]}</span>
            )}
            {leaves && <LeavesArrow app={leaves} size={15} className="text-slate-500 group-hover:text-brand-dark" />}
          </>
        )}
      </NavLink>
    );
  };

  const folder = (item: MenuItem) => {
    const here = folderOpen(item, location, every);
    const open = folded[item.label] ?? here;
    // In the rail a folder is its icon; pressing it opens the sidebar with the folder open.
    if (rail)
      return (
        <button
          key={`folder-${item.label}`}
          type="button"
          title={item.label}
          aria-label={`${item.label}: open the menu`}
          onClick={() => {
            setFolded((now) => ({ ...now, [item.label]: true }));
            onExpand?.();
          }}
          className={`mx-auto flex size-9 items-center justify-center rounded-md transition-colors ${
            here ? "bg-sidebar-accent text-[#1784b5]" : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          }`}
        >
          <item.icon size={18} aria-hidden="true" />
        </button>
      );
    const id = `${listId}-${item.label.replace(/\W+/g, "-")}`;
    // Folded, it still says what waits inside.
    const waiting = allItems(item.children ?? []).reduce(
      (sum, one) => sum + (one.badge && counts ? (counts[one.badge] ?? 0) : 0),
      0,
    );
    return (
      <div key={`folder-${item.label}`} className="flex flex-col">
        <button
          type="button"
          title={item.hint}
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          // A ⌄ only opens and closes its list: going somewhere is a press on what is in it.
          onClick={(event) => {
            setFolded((now) => ({ ...now, [item.label]: !open }));
            const box = event.currentTarget.parentElement;
            // Opened near the foot of the menu, its list would be out of sight.
            if (!open) requestAnimationFrame(() => box?.scrollIntoView({ block: "nearest" }));
          }}
          className={`group flex h-9 items-center gap-2.5 rounded-md px-2.5 text-left text-sm transition-colors ${
            here
              ? "font-medium text-slate-900 hover:bg-slate-100"
              : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
          }`}
        >
          <item.icon
            size={16}
            className={here ? "shrink-0 text-[#1784b5]" : "shrink-0 text-slate-500 group-hover:text-slate-700"}
            aria-hidden="true"
          />
          <span className="flex-1 truncate">{item.label}</span>
          {!open && waiting > 0 && (
            <span className={COUNT}>{waiting}</span>
          )}
          <ChevronDown
            size={15}
            className={`text-slate-400 transition-transform ${open ? "" : "-rotate-90"}`}
            aria-hidden="true"
          />
        </button>
        {open && (
          <div id={id} className="menu-list mt-0.5 mb-1 ml-[15px] flex flex-col gap-0.5 border-l border-slate-200 pl-2">
            {(item.children ?? []).flatMap((child) =>
              // A folder inside a folder (the CEO's Finance › Accounting & BIR) is a folder there
              // too: its pages stay reachable (7 Dec).
              child.children ? [folder(child)] : child.teams ? [link(child, true), ...teamLinks()] : [link(child, true)],
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-2 px-3 pb-6">
      {groups.map((group, index) => (
        <div key={group.title ?? index} className={`flex flex-col ${rail ? "gap-1" : "gap-1"}`}>
          {/* In the rail a group's name is a short line between its icons. */}
          {rail && (group.title || group.divider) && <div className="mx-3 my-2 h-px bg-slate-200" aria-hidden="true" />}
          {/* A group's title: small grey words over its links (UI guide 3). */}
          {!rail && group.title && (
            <div className="px-2.5 pt-4 pb-1.5 text-xs font-medium text-muted-foreground">
              {group.title}
            </div>
          )}
          {!rail && group.divider && <div className="mx-2 mt-3 mb-1.5 h-px bg-slate-200" aria-hidden="true" />}
          {group.items.map((item) => (item.children ? folder(item) : link(item)))}
        </div>
      ))}
    </div>
  );
}

/** What the profile circle opens: the account in use, Switch, My profile, Security, the theme, Change
 *  password, the other accounts on this browser, Add another account and Sign out (asked first). On a
 *  computer it drops down from the circle; on a phone it is its own page, /account (Aryan, 1 Dec). */
function AccountPanel({ me, role, onDone, page = false }: { me: Me; role: string; onDone: () => void; page?: boolean }) {
  const [theme, setTheme] = useTheme();
  const navigate = useNavigate();
  const queries = useQueryClient();
  // The accounts on this browser (26 Nov: "like Google: add an account, then switch").
  const accounts = useQuery({
    queryKey: ["auth", "accounts"],
    queryFn: () => api<AccountsOnBrowser>("/api/auth/accounts"),
    enabled: !me.viewedBy,
  }).data;
  // Remembered here once signed out or expired (5 Dec 2026, "like Google"): not a desk's shared
  // screen, nor someone looked at.
  const remembers = !me.viewedBy;
  useEffect(() => {
    if (remembers && accounts) noteSignedIn(accounts.accounts);
  }, [accounts, remembers]);
  const remembered = useRemembered(accounts ? accounts.accounts.map((one) => one.key) : null).filter(() => remembers);
  const signInAgain = (one: Remembered) => {
    onDone();
    navigate("/signin?add=1", { state: { loginId: one.email ?? "" } });
  };
  async function signOut() {
    if (remembers) markSignedOut(accounts?.accounts.map((one) => one.key) ?? []);
    await leaveNow(queries, navigate);
  }
  const others = accounts?.accounts.filter((one) => !one.current) ?? [];
  const mine = accounts?.accounts.find((one) => one.current);
  // Accounts of more than one company here: each says whose it is.
  const companies = new Set(accounts?.accounts.map((one) => one.company)).size > 1;
  const [switching, setSwitching] = useState<string | null>(null);
  // Sign out asks first, in a box (1 Dec).
  const [askingOut, setAskingOut] = useState(false);
  /** Signs one account out of this browser (27 Nov); the one in use: the next one opens. */
  async function remove(key: string) {
    if (remembers) markSignedOut([key]);
    setSwitching(key);
    try {
      const { me: now } = await api<{ me: Me | null }>("/api/auth/accounts/remove", { body: { key } });
      if (key === mine?.key) window.location.assign(now ? "/me" : "/signin");
      else await queries.invalidateQueries({ queryKey: ["auth", "accounts"] });
    } finally {
      setSwitching(null);
    }
  }
  async function switchTo(key: string) {
    setSwitching(key);
    try {
      const { me: now } = await api<{ me: Me }>("/api/auth/switch", { body: { key } });
      // The whole app opens afresh as the other account: nothing of this one's stays on screen.
      window.location.assign(now ? "/me" : "/signin");
    } catch {
      setSwitching(null);
      await queries.invalidateQueries({ queryKey: ["auth", "accounts"] });
    }
  }
  const addAccount = () => {
    onDone();
    // A sign-in form at once (the front page opened before, 1 Dec); any account may be added there:
    // it opens in its own department.
    navigate("/signin?add=1");
  };
  const askOut = me.viewedBy ? (
    null
  ) : askingOut ? (
    <SignOutDialog
      accounts={accounts?.accounts.length ? accounts.accounts : [{ key: "me", id: me.id, name: me.name, email: me.email, title: null, roleLabel: role, photo: null, company: null, current: true }]}
      onClose={() => setAskingOut(false)}
      signOutAll={signOut}
      remove={remove}
    />
  ) : null;
  const companyTag = (company: string | null | undefined) =>
    companies && company ? <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-px text-[10px] font-semibold text-slate-600">{company}</span> : null;

  // The phone's Account page (Aryan, 1 Dec): flat like My profile, no grey frame or boxes; each row
  // says what is inside it, and Sign out sits under Change password.
  if (page) {
    const row = "flex w-full items-center gap-3 py-3 text-left disabled:opacity-60";
    // Plain icons, no circle behind, near-black (Aryan, 1 Dec).
    const tile = "grid size-10 shrink-0 place-items-center text-slate-800";
    const go = <ChevronRight size={17} className="shrink-0 text-slate-300" aria-hidden="true" />;
    return (
      <div className="flex flex-col">
        <div className="flex items-center gap-3 pb-4">
          <Avatar person={me} size="md" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[17px] font-semibold text-slate-900">{me.name}</div>
            {/* The job first, then the email (Aryan, 1 Dec): "MedRep | ryan@…". */}
            <div className="truncate text-[13px] text-slate-500">
              {role}
              {me.email ? ` | ${me.email}` : ""}
            </div>
          </div>
        </div>
        <div className="flex flex-col divide-y divide-slate-100 border-t border-slate-100">
          {!me.viewedBy && (
            <>
              <button type="button" onClick={() => navigate("/profile")} className={row}>
                <span className={tile}><UserRound size={18} aria-hidden="true" /></span>
                <RowWords title="My profile" sub="Your name, photo, contact and work details" />
                {go}
              </button>
              <button type="button" onClick={() => navigate("/profile/security")} className={row}>
                <span className={tile}><ShieldCheck size={18} aria-hidden="true" /></span>
                <RowWords
                  title={
                    <span className="flex items-center gap-2">
                      Security
                      <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold text-white ${me.twoStep ? "bg-emerald-600" : "bg-amber-600"}`}>
                        {me.twoStep ? "2FA on" : "2FA off"}
                      </span>
                    </span>
                  }
                  sub="Two-step sign-in and where you are signed in"
                />
                {go}
              </button>
            </>
          )}
          <div className="py-3">
            <div className="flex items-center gap-3">
              <span className={tile}><Palette size={18} aria-hidden="true" /></span>
              <RowWords title="Theme" sub="How the app looks: light, dark, or a dark menu only" />
            </div>
            <div role="radiogroup" aria-label="Theme" className="mt-2.5 ml-[3.25rem] flex gap-0.5 rounded-lg bg-slate-100 p-1">
              {THEMES.map((one) => (
                <button
                  key={one.key}
                  type="button"
                  role="radio"
                  aria-checked={theme === one.key}
                  onClick={() => setTheme(one.key)}
                  className={`flex-1 rounded-md px-2 py-1.5 text-[12.5px] transition-colors ${
                    theme === one.key ? "bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.12)]" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {one.label}
                </button>
              ))}
            </div>
          </div>
          <button type="button" onClick={() => navigate("/password")} className={row}>
            <span className={tile}><KeyRound size={18} aria-hidden="true" /></span>
            <RowWords title="Change password" sub="Choose a new password for signing in" />
            {go}
          </button>
          <button
            type="button"
            disabled={switching !== null}
            // Asked first, account by account (1 Dec); someone looking as them simply leaves.
            onClick={() => (me.viewedBy ? void signOut() : setAskingOut(true))}
            className={row}
          >
            <span className={tile}><LogOut size={18} aria-hidden="true" /></span>
            <RowWords
              title={<span className="text-rose-600">{others.length && !me.viewedBy ? "Sign out of all accounts" : "Sign out"}</span>}
              sub={others.length && !me.viewedBy ? "Every account on this phone, or pick which" : "Sign out of this phone"}
            />
          </button>
        </div>

        {!me.viewedBy && (
          <div className="mt-5 flex flex-col">
            <div className="pb-1 text-[13px] font-semibold text-slate-900">{others.length ? "Switch to" : "Other accounts"}</div>
            <div className="flex flex-col divide-y divide-slate-100">
              {others.map((one) => (
                <div key={one.key} className="flex items-center">
                  <button type="button" disabled={switching !== null} onClick={() => void switchTo(one.key)} className={row}>
                    <Avatar person={one} />
                    <RowWords
                      title={
                        <>
                          {switching === one.key ? "Opening…" : one.name}
                          {companyTag(one.company)}
                        </>
                      }
                      sub={one.email ?? one.title ?? one.roleLabel}
                    />
                  </button>
                  <button
                    type="button"
                    disabled={switching !== null}
                    onClick={() => void remove(one.key)}
                    aria-label={`Sign ${one.name} out of this phone`}
                    className="grid size-10 shrink-0 place-items-center rounded-full text-slate-400 hover:text-rose-600 disabled:opacity-60"
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>
              ))}
              {remembered.map((one) => (
                <div key={one.key} className="-mx-4">
                  <RememberedRow one={one} companyTag={companyTag(one.company)} onSignIn={() => signInAgain(one)} onRemove={() => forget(one.key)} />
                </div>
              ))}
              {(accounts?.accounts.length ?? 1) < (accounts?.max ?? 5) && (
                <button type="button" onClick={addAccount} className={row}>
                  <span className={tile}><UserPlus size={18} aria-hidden="true" /></span>
                  <RowWords title="Add another account" sub="Keep another login on this phone and switch between them" />
                  {go}
                </button>
              )}
            </div>
          </div>
        )}
        {askOut}
      </div>
    );
  }

  // On a computer: laid out as Google's account switcher (27 Nov): the account in use on top with
  // Switch in the same row, the other accounts below (press to switch, x to remove), Add another
  // account, and Sign out (asked first) at the foot.
  return (
    <>
      <div className="rounded-2xl bg-white p-3">
        <div className="flex items-center gap-3">
          <Avatar person={me} size="md" />
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold">{me.name}</div>
            <div className="truncate text-xs text-ink-2">{me.email ?? role}</div>
            {me.email && <div className="truncate text-xs text-ink-2">{role}</div>}
          </div>
          {!me.viewedBy && (
            <button
              type="button"
              role="menuitem"
              disabled={switching !== null}
              // Another account here: it opens at once (the first below, when several); none yet:
              // add one. The others are always listed below, to pick (1 Dec).
              onClick={() => {
                const next = others[0];
                if (next) void switchTo(next.key);
                else addAccount();
              }}
              title={others[0] ? `Switch to ${others[0].name}` : "Add an account to switch to"}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-line-soft px-3 text-xs font-semibold text-ink-2 hover:bg-hover disabled:opacity-60"
            >
              <ArrowLeftRight size={14} aria-hidden="true" /> Switch
            </button>
          )}
        </div>
        <div className="mt-2 flex flex-col border-t border-line-soft pt-1">
          {/* Someone looking as them doesn't get their profile. */}
          {!me.viewedBy && (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onDone();
                  navigate("/profile");
                }}
                className="flex h-10 w-full items-center gap-3 rounded-lg px-2 text-left hover:bg-hover"
              >
                <UserRound size={16} aria-hidden="true" /> My profile
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onDone();
                  navigate("/profile/security");
                }}
                className="flex h-10 w-full items-center gap-3 rounded-lg px-2 text-left hover:bg-hover"
              >
                <ShieldCheck size={16} aria-hidden="true" />
                <span className="flex-1">Security</span>
                <span className={`text-xs font-semibold ${me.twoStep ? "text-good" : "text-warn"}`}>{me.twoStep ? "2FA on" : "2FA off"}</span>
              </button>
              {/* Everyone's own HR pages (PLAN 52, 23 Dec 2026): here for every employee, so no
                  department's sidebar carries them (HR's My Workspace moved here). */}
              {hasPortal(me) && (
                <div className="mt-1 border-t border-line-soft pt-1">
                  {[
                    { to: "/me/payslips", label: "My payslips", icon: ReceiptText },
                    { to: "/me/leave", label: "My leave", icon: CalendarDays },
                    { to: "/me/leave?of=forms", label: "Request a form", icon: ClipboardList },
                    { to: "/me/documents", label: "My documents", icon: FileText },
                  ].map((one) => (
                    <button
                      key={one.to}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onDone();
                        navigate(one.to);
                      }}
                      className="flex h-10 w-full items-center gap-3 rounded-lg px-2 text-left hover:bg-hover"
                    >
                      <one.icon size={16} aria-hidden="true" /> {one.label}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
          {/* The theme (Aryan, 26 Nov): Light, Dark, or Midnight (only the sidebar dark). */}
          <div className="flex items-center gap-3 px-2 pt-1 pb-1.5">
            <Palette size={16} aria-hidden="true" />
            <span className="flex-1">Theme</span>
          </div>
          <div role="radiogroup" aria-label="Theme" className="mx-2 mb-1.5 flex gap-0.5 rounded-lg bg-slate-100 p-1">
            {THEMES.map((one) => (
              <button
                key={one.key}
                type="button"
                role="radio"
                aria-checked={theme === one.key}
                onClick={() => setTheme(one.key)}
                className={`flex-1 rounded-md px-2 py-1.5 text-[12px] transition-colors ${
                  theme === one.key ? "bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.12)]" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {one.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onDone();
              navigate("/password");
            }}
            className="flex h-10 w-full items-center gap-3 rounded-lg px-2 text-left hover:bg-hover"
          >
            <KeyRound size={16} aria-hidden="true" /> Change password
          </button>
          {me.viewedBy && (
            <button type="button" role="menuitem" onClick={signOut} className="flex h-10 w-full items-center gap-3 rounded-lg px-2 text-left hover:bg-hover">
              <LogOut size={16} aria-hidden="true" /> Sign out
            </button>
          )}
        </div>
      </div>

      {!me.viewedBy && (
        <div className="mt-1.5 overflow-hidden rounded-2xl bg-white">
          {others.length > 0 && <div className="px-4 pt-2.5 pb-1 text-[11px] font-semibold tracking-wide text-ink-2 uppercase">Switch to</div>}
          {others.map((one) => (
            <div key={one.key} className="group flex items-center hover:bg-hover">
              <button
                type="button"
                role="menuitem"
                disabled={switching !== null}
                onClick={() => void switchTo(one.key)}
                title={`Switch to ${one.name}`}
                className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-4 py-2 text-left disabled:opacity-60"
              >
                <Avatar person={one} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">
                    {switching === one.key ? "Opening…" : one.name}
                    {companyTag(one.company)}
                  </span>
                  <span className="block truncate text-xs text-ink-2">{one.email ?? one.title ?? one.roleLabel}</span>
                </span>
              </button>
              {/* Sign this account out of this browser: it stays listed, "Signed out" (5 Dec 2026). */}
              <button
                type="button"
                role="menuitem"
                disabled={switching !== null}
                onClick={() => void remove(one.key)}
                aria-label={`Sign ${one.name} out of this browser`}
                title="Sign out of this browser (it stays listed)"
                className="mr-2 grid size-9 shrink-0 place-items-center rounded-full text-slate-400 hover:bg-white hover:text-rose-600 disabled:opacity-60"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          ))}
          {remembered.map((one) => (
            <div key={one.key} className="border-t border-line-soft">
              <RememberedRow one={one} companyTag={companyTag(one.company)} onSignIn={() => signInAgain(one)} onRemove={() => forget(one.key)} />
            </div>
          ))}
          {(accounts?.accounts.length ?? 1) < (accounts?.max ?? 5) && (
            <button
              type="button"
              role="menuitem"
              onClick={addAccount}
              className={`flex h-12 w-full items-center gap-3 px-4 text-left hover:bg-hover ${others.length ? "border-t border-line-soft" : ""}`}
            >
              <span className="grid size-9 place-items-center rounded-full bg-slate-100">
                <UserPlus size={16} aria-hidden="true" />
              </span>
              Add another account
            </button>
          )}
          {/* Below Add another account: Sign out alone, or of every account here; asked first. */}
          <button
            type="button"
            role="menuitem"
            onClick={() => setAskingOut(true)}
            className="flex h-11 w-full items-center justify-center gap-2 border-t border-line-soft text-left font-medium hover:bg-hover"
          >
            <LogOut size={15} aria-hidden="true" /> {others.length ? "Sign out of all accounts" : "Sign out"}
          </button>
        </div>
      )}
      {askOut}
    </>
  );
}

/** Remembers the accounts signed in on this browser as soon as they are (5 Dec 2026), so one whose
 *  session runs out later is still listed, as "Session expired". */
function RememberHere() {
  const accounts = useQuery({ queryKey: ["auth", "accounts"], queryFn: () => api<AccountsOnBrowser>("/api/auth/accounts") }).data;
  useEffect(() => {
    if (accounts) noteSignedIn(accounts.accounts);
  }, [accounts]);
  return null;
}

/** A row's name and, under it, what is inside (the phone's Account page). */
function RowWords({ title, sub }: { title: React.ReactNode; sub: React.ReactNode }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block text-[15px] font-medium text-slate-900">{title}</span>
      <span className="block text-[12.5px] leading-snug text-slate-500">{sub}</span>
    </span>
  );
}

/** Under the person's name: a seller's or a lead's own job (PH Country Mentor, District Sales Coach,
 *  Hospital CHC), not the role's word: a head and a team lead share one role. */
const roleWords = (me: Me) => (["team_lead", "manager", "medrep"].includes(me.role) && me.title ? me.title : me.roleLabel);

/** The phone's Account page: the profile circle's menu as a page of its own (Aryan, 1 Dec). */
export function AccountPage() {
  const me = useMe().data;
  if (!me) return null;
  return (
    <div className="mx-auto max-w-md">
      <h1 className="mb-4 text-[22px] leading-tight font-semibold tracking-tight text-slate-900 sm:text-[24px]">Account</h1>
      <AccountPanel page me={me} role={roleWords(me)} onDone={() => undefined} />
    </div>
  );
}

/** Midnight (theme.ts): the sidebar near-black. styles.css darkens its greys inside .app-sidebar, but
 *  shadcn's sidebar names (bg-sidebar, bg-sidebar-accent, text-muted-foreground) are worked out once
 *  on <html>, so the sidebar sets its own: the current item a soft blue glow, its grey words light. */
const MIDNIGHT_SIDEBAR = {
  "--color-sidebar": "#0b1120",
  "--color-sidebar-foreground": "#d6dce7",
  "--color-sidebar-accent": "rgb(29 159 218 / 0.18)",
  "--color-sidebar-accent-foreground": "#f5f7fb",
  "--color-sidebar-border": "#1a2236",
  "--color-muted-foreground": "#9aa5ba",
} as CSSProperties;

/** The account menu's two doors: the circle in the top bar, and the person at the sidebar's foot
 *  (UI guide 3). Both open the same menu; on a phone both open the Account page instead. */
function Account({
  me,
  role,
  place = "top",
  rail = false,
  onPick,
}: {
  me: Me;
  role: string;
  place?: "top" | "side";
  /** The sidebar folded to its rail: the circle only. */
  rail?: boolean;
  /** Closes the phone's drawer on the way to the Account page. */
  onPick?: () => void;
}) {
  const [open, setOpen] = useState(false);
  // From the sidebar's foot the menu opens beside the sidebar, its foot level with the button's,
  // drawn over the page (the sidebar's own box would clip it).
  const [at, setAt] = useState<{ left: number; bottom: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const wide = useWide();
  // The sidebar's menu is drawn on the page itself (a portal), so it keeps the page's light
  // colours when the sidebar is dark (Midnight); the top bar's stays where it is.
  const portal = (node: React.ReactNode) => (place === "side" ? createPortal(node, document.body) : node);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (
        event instanceof KeyboardEvent
          ? event.key === "Escape"
          : !box.current?.contains(event.target as Node) && !menu.current?.contains(event.target as Node)
      )
        setOpen(false);
    };
    // A menu placed by the button's position closes when the window changes size.
    const away = () => setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    if (place === "side") window.addEventListener("resize", away);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
      window.removeEventListener("resize", away);
    };
  }, [open, place]);

  const press = (event: React.MouseEvent<HTMLButtonElement>) => {
    // On a phone the Account page opens instead of the menu.
    if (!wide) {
      onPick?.();
      navigate("/account");
      return;
    }
    if (place === "side") {
      const spot = event.currentTarget.getBoundingClientRect();
      setAt({ left: spot.right + 8, bottom: Math.max(8, window.innerHeight - spot.bottom) });
    }
    setOpen((value) => !value);
  };

  // Two-step sign-in still off: a dot that stays until it is on (docs/PLAN.md 34).
  const circle = (
    <span className="relative">
      <Avatar person={me} />
      {me.twoStep === false && !me.viewedBy && (
        <span aria-label="Two-step sign-in is off" className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-amber-500 ring-2 ring-white" />
      )}
    </span>
  );

  return (
    <div ref={box} className="relative">
      {place === "side" ? (
        <button
          type="button"
          aria-haspopup={wide ? "menu" : undefined}
          aria-expanded={wide ? open : undefined}
          onClick={press}
          title={rail ? `${me.name}, ${role}` : undefined}
          aria-label={`${me.name}, ${role}`}
          className={`flex items-center gap-2 rounded-md text-left transition-colors hover:bg-slate-100 ${open ? "bg-slate-100" : ""} ${
            rail ? "mx-auto size-10 justify-center" : "w-full p-2"
          }`}
        >
          {circle}
          {!rail && (
            <>
              <span className="grid min-w-0 flex-1 leading-tight">
                <span className="truncate text-sm font-semibold text-slate-900">{me.name}</span>
                <span className="truncate text-xs text-muted-foreground">{me.email ?? role}</span>
              </span>
              <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </>
          )}
        </button>
      ) : (
        <Button
          variant="ghost"
          aria-haspopup={wide ? "menu" : undefined}
          aria-expanded={wide ? open : undefined}
          onClick={press}
          className={`h-10 gap-1.5 rounded-full px-1 sm:rounded-lg ${open ? "bg-accent" : ""}`}
          aria-label={`${me.name}, ${role}`}
        >
          {circle}
          <ChevronDown size={15} className="hidden text-slate-400 sm:block" aria-hidden="true" />
        </Button>
      )}
      {open && wide && (
        // Laid out as Google's account switcher (27 Nov): the account in use on top with its own Sign
        // out in the same row, the other accounts on this browser below (press to switch, x to
        // remove), Add another account, and Sign out of all accounts at the foot.
        // Never taller than the window: it scrolls inside (10 Dec 2026, several accounts ran off the foot).
        portal(
        <div
          ref={menu}
          role="menu"
          style={place === "side" && at ? { left: at.left, bottom: at.bottom } : undefined}
          className={`w-[21rem] overflow-y-auto overscroll-contain rounded-3xl bg-slate-100 p-2 text-left text-[13px] font-normal text-ink shadow-pop ${
            place === "side" ? "fixed z-50 max-h-[calc(100dvh-1rem)]" : "absolute right-0 mt-2 max-h-[calc(100dvh-5rem)]"
          }`}
        >
          <AccountPanel me={me} role={role} onDone={() => setOpen(false)} />
        </div>,
        )
      )}
    </div>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-full items-center justify-center p-6 text-ink-2">{children}</div>
  );
}

/** True on a screen wide enough for the sidebar (the phone opens the menu as a drawer). */
function useWide(): boolean {
  const query = "(min-width: 768px)";
  const [wide, setWide] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const change = () => setWide(media.matches);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  return wide;
}

/** While the CEO (or the Admin) looks as someone: whose screens these are, and the way back. */
/** The CEO (or the Admin) starts looking as someone, then the app opens as they see it. */
export async function lookAs(personId: number): Promise<void> {
  await api(`/api/auth/view/${personId}`, { method: "POST" });
  window.location.href = APP_HOME;
}

/** Signing out at once (Aryan, 19 Nov: "Sign out takes time"): the screen goes to the sign-in
 *  first and nobody on it reads again; the session ends on the server meanwhile. Clearing every
 *  read while the old screen was still open made each of its boxes read once more first. */
async function leaveNow(queries: ReturnType<typeof useQueryClient>, navigate: ReturnType<typeof useNavigate>, to = "/signin") {
  const ending = api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
  await queries.cancelQueries();
  queries.setQueryData(ME, null);
  // Out of this system, still inside the company: its systems again (Aryan, 27 Nov).
  navigate(to, { replace: true });
  await ending;
  queries.removeQueries({ predicate: (query) => query.queryKey[0] !== ME[0] });
}

/** The apps launcher in the top bar (4 Dec 2026): the person's portal and the apps they may open,
 *  switched to at once; its foot adds another account. A desk's shared screen (no portal) keeps
 *  every system, each opening its own sign-in beside this one. */
function SystemsMenu({ current }: { current: string }) {
  const navigate = useNavigate();
  const queries = useQueryClient();
  const location = useLocation();
  const me = useMe().data;
  if (me) {
    const apps = workspaceApps(me);
    const portal = hasPortal(me);
    const here = inPortal(location.pathname) ? "portal" : location.pathname.startsWith("/books") ? "books" : current;
    return (
      <DepartmentsMenu
        dots
        current={here}
        title="Your apps"
        systems={[
          ...(portal ? [{ key: "portal", label: "Employee portal", logo: "/brand/bishnoi-one-mark.png" }] : []),
          ...apps.map((one) => ({ key: one.key, label: one.label })),
          // Every other app too (10 Dec 2026): it opens that app's sign-in, which lets in only a
          // login that may open it.
          ...WORKSPACES.filter((one) => !apps.some((mine) => mine.key === one.key)).map((one) => ({ key: one.key, label: one.label })),
        ]}
        homeLabel="Add another account"
        onPick={(key) => {
          if (key === null) return navigate("/signin?add=1");
          if (key === "portal") return navigate(PORTAL);
          const app = apps.find((one) => one.key === key);
          if (app) navigate(app.to);
          else navigate(`/login/${key}?switch=1`);
        }}
      />
    );
  }
  return (
    <DepartmentsMenu
      dots
      current={current}
      homeLabel="Sign out and see every system"
      onPick={(key) => {
        if (key === current) return;
        if (key) navigate(`/login/${key}?add=1`);
        else void leaveNow(queries, navigate, "/signin");
      }}
    />
  );
}
