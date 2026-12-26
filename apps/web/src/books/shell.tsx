// Unified CRM-styled surface for all Books & BIR screens (replaces the separate dark Zoho shell).
// Keeps Zoho's proven UX (scoped "/" search, "+" Quick Create menu, full-height split panes) while
// sitting natively inside the main CRM <Shell /> with CRM typography, borders, and brand accents.

import { ChevronDown, Plus, Search } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link, Navigate, Outlet, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { placesOrders, useMe } from "../auth";
import { SignedOut } from "../account/signed-out";
import { BOOK_ROLES as SAVES, kindByPath, LEDGER_ROLES } from "./kinds";
import { APP_HOME } from "../menus";

const BOOK_ROLES = ["inventory", "management", "finance", "ceo", "admin"];

export function BooksShell() {
  const me = useMe();
  const location = useLocation();
  const segment = location.pathname.split("/")[2] ?? "";
  if (me.isPending) return null;
  if (!me.data) return <SignedOut />;
  if (!BOOK_ROLES.includes(me.data.role)) return <Navigate to={APP_HOME} replace />;
  const ledger = LEDGER_ROLES.includes(me.data.role);
  const listName =
    segment === "home"
      ? "Books"
      : segment === "vendors"
        ? "Vendors"
        : segment === "customers"
          ? "Customers"
          : segment === "items"
            ? "Items"
            : segment === "accounts"
              ? "Chart of Accounts"
              : segment === "locking"
                ? "Transaction Locking"
                : segment === "bankstatement" || segment === "reconcile" || segment === "banking"
                  ? "Banking"
                  : segment === "bir"
                    ? "BIR & Tax"
                    : segment === "reports"
                      ? "Reports"
                      : (kindByPath(segment)?.plural ?? "Purchases");

  return (
    <div className="-mx-4 -mt-6 -mb-24 flex h-[calc(100dvh-64px-var(--reminders,0px)-var(--looking-bar,0px))] flex-col bg-ground/40 md:-mx-6 md:-mb-10 print:m-0 print:h-auto print:bg-white">
      <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 md:px-6 print:hidden">
        <TopSearch listName={listName} />
        <div className="ml-auto flex items-center gap-2">
          {ledger && <QuickCreate />}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden bg-white print:overflow-visible">
        <Outlet />
      </div>
    </div>
  );
}

/** "Search in Bills ( / )": the open list, searched by number, reference or name; "/" jumps here. */
function TopSearch({ listName }: { listName: string }) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [text, setText] = useState(params.get("q") ?? "");
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => setText(params.get("q") ?? ""), [params]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === "/" && !(event.target instanceof HTMLInputElement) && !(event.target instanceof HTMLTextAreaElement)) {
        event.preventDefault();
        box.current?.focus();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <form
      className="flex h-8 w-[420px] min-w-0 items-center rounded-lg border border-slate-200 bg-slate-50/80 transition-colors focus-within:border-brand focus-within:bg-white focus-within:ring-2 focus-within:ring-brand/15"
      onSubmit={(event) => {
        event.preventDefault();
        const list = location.pathname.split("/").slice(0, 3).join("/");
        const next = new URLSearchParams(params);
        if (text.trim()) next.set("q", text.trim());
        else next.delete("q");
        next.delete("page");
        if (list !== location.pathname) navigate(`${list}?${next}`);
        else setParams(next);
      }}
    >
      <span className="flex h-full items-center gap-0.5 border-r border-slate-200 px-2.5 text-slate-400">
        <Search size={14} aria-hidden="true" />
        <ChevronDown size={11} aria-hidden="true" />
      </span>
      <input
        ref={box}
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={`Search in ${listName} ( / )`}
        aria-label={`Search in ${listName}`}
        className="h-full min-w-0 flex-1 bg-transparent px-2.5 text-[13px] text-slate-900 outline-none placeholder:text-slate-400"
      />
    </form>
  );
}

/** Quick create menu: start any Finance/Books transaction from anywhere in one click. */
const QUICK: { group: string; items: { label: string; to: string; hint: string }[] }[] = [
  {
    group: "Sales & AR",
    items: [
      { label: "New Order (Invoice)", to: "/orders/new", hint: "Customer sale" },
      { label: "Payment Received", to: "/books/paymentsreceived/new", hint: "Record customer collection" },
      { label: "Credit Note", to: "/books/creditnotes/new", hint: "Return or price adjustment" },
    ],
  },
  {
    group: "Purchases & AP",
    items: [
      { label: "Bill (with BIR)", to: "/books/bills/new", hint: "Supplier invoice & 2307" },
      { label: "Expense", to: "/books/expenses/new", hint: "Receipts & petty cash" },
      { label: "Payment Made", to: "/books/paymentsmade/new", hint: "Pay vendor bills" },
      { label: "Vendor Credit", to: "/books/vendorcredits/new", hint: "Supplier credit memo" },
      { label: "Purchase Order", to: "/books/purchaseorders/new", hint: "Order stock from vendor" },
      { label: "Vendor", to: "/books/vendors/new", hint: "Add supplier profile" },
    ],
  },
  {
    group: "Banking",
    items: [
      { label: "Transfer Fund", to: "/books/transfers/new", hint: "Move money across accounts" },
      { label: "Deposit", to: "/books/deposits/new", hint: "Other income or capital" },
    ],
  },
  {
    group: "Accounting",
    items: [{ label: "Manual Journal", to: "/books/journals/new", hint: "Adjusting debit & credit" }],
  },
];

export function QuickCreate() {
  const [open, setOpen] = useState(false);
  // An order is placed by a seller (the order form's own rule): Books' people get no link to a
  // form that would say "No such page" (19 Dec walk).
  const me = useMe().data;
  const sells = placesOrders(me);
  // And only the forms this person may save (25 Dec 2026, the whole check: the CEO, who reads the
  // books, filled a bill and was refused; Finance was offered a purchase order, Inventory's).
  const may = (roles: readonly string[]) => roles.includes(me?.role ?? "");
  const makes = (to: string) =>
    to === "/orders/new" ? sells : to.includes("/purchaseorders/") ? may(SAVES.order) : /\/(bills|vendors)\//.test(to) ? may(SAVES.bill) : may(SAVES.pay);
  const groups = QUICK.map((group) => ({ ...group, items: group.items.filter((item) => makes(item.to)) })).filter((group) => group.items.length > 0);
  const location = useLocation();
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => setOpen(false), [location.pathname]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);
  if (groups.length === 0) return null;
  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label="Quick create"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-brand px-3 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-dark"
      >
        <Plus size={15} /> Quick create
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-2 grid w-[min(780px,92vw)] gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xl sm:grid-cols-2 lg:grid-cols-4">
          {groups.map((group) => (
            <div key={group.group} className="min-w-0">
              <div className="mb-2 border-b border-slate-100 pb-1 text-[10.5px] font-semibold tracking-wider text-slate-400 uppercase">
                {group.group}
              </div>
              <ul className="space-y-1">
                {group.items.map((item) => (
                  <li key={item.to}>
                    <Link
                      to={item.to}
                      className="group flex items-start gap-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-brand-tint/60"
                    >
                      <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded bg-brand-tint text-brand transition-colors group-hover:bg-brand group-hover:text-white">
                        <Plus size={11} />
                      </span>
                      <span className="min-w-0">
                        <span className="block whitespace-nowrap text-[13px] font-medium text-slate-800 group-hover:text-brand-dark">
                          {item.label}
                        </span>
                        <span className="block text-[11px] text-slate-400">{item.hint}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** /books: Finance, the CEO and the Admin open Books' Home; Inventory and Management their purchases. */
export function BooksIndex() {
  const me = useMe();
  if (!me.data) return null;
  return <Navigate to={LEDGER_ROLES.includes(me.data.role) ? "/books/home" : "/books/purchaseorders"} replace />;
}

/** Kept as a pass-through in case anything wraps a CRM page inside Books. */
export function InBooks({ children }: { children: ReactNode }) {
  const me = useMe();
  if (me.data && !LEDGER_ROLES.includes(me.data.role)) return <Navigate to={APP_HOME} replace />;
  return <div className="h-full overflow-y-auto bg-white p-4 sm:p-6">{children}</div>;
}
