// Unified CRM-styled surface for all Books & BIR screens (replaces the separate dark Zoho shell).
// Keeps Zoho's proven UX (scoped "/" search, "+" Quick Create menu, full-height split panes) while
// sitting natively inside the main CRM <Shell /> with CRM typography, borders, and brand accents.

import { ChevronDown, Plus, Search } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link, Navigate, Outlet, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useMe } from "../auth";
import { SignedOut } from "../account/signed-out";
import { kindByPath, LEDGER_ROLES } from "./kinds";

const BOOK_ROLES = ["inventory", "management", "finance", "ceo", "admin"];

export function BooksShell() {
  const me = useMe();
  const location = useLocation();
  const segment = location.pathname.split("/")[2] ?? "";
  if (me.isPending) return null;
  if (!me.data) return <SignedOut />;
  if (!BOOK_ROLES.includes(me.data.role)) return <Navigate to="/" replace />;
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
    <div className="-mx-4 -mt-6 -mb-24 flex h-[calc(100dvh-56px)] flex-col bg-ground/40 md:-mx-8 md:-mb-10 print:m-0 print:h-auto print:bg-white">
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
      className="flex h-8 w-[min(420px,62vw)] items-center rounded-lg border border-slate-200 bg-slate-50/80 transition-colors focus-within:border-brand focus-within:bg-white focus-within:ring-2 focus-within:ring-brand/15"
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
const QUICK: { group: string; items: [string, string][] }[] = [
  { group: "Sales & AR", items: [["New Order (invoice)", "/orders/new"], ["Payment Received", "/books/paymentsreceived/new"], ["Credit Note", "/books/creditnotes/new"]] },
  { group: "Purchases & AP", items: [["Bill (with BIR)", "/books/bills/new"], ["Expense", "/books/expenses/new"], ["Payment Made", "/books/paymentsmade/new"], ["Vendor Credit", "/books/vendorcredits/new"], ["Purchase Order", "/books/purchaseorders/new"], ["Vendor", "/books/vendors/new"]] },
  { group: "Banking", items: [["Transfer Fund", "/books/transfers/new"], ["Deposit", "/books/deposits/new"]] },
  { group: "Accounting", items: [["Manual Journal", "/books/journals/new"]] },
];

export function QuickCreate() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname]);
  return (
    <div className="relative">
      <button
        type="button"
        aria-label="Quick create"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand px-3 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-dark"
      >
        <Plus size={15} /> Quick create
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-2 grid w-[min(580px,90vw)] gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xl sm:grid-cols-4">
          {QUICK.map((group) => (
            <div key={group.group}>
              <div className="mb-1.5 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">{group.group}</div>
              <ul className="space-y-1.5">
                {group.items.map(([label, to]) => (
                  <li key={to}>
                    <Link to={to} className="flex items-center gap-1 text-[13px] text-slate-700 hover:text-brand-dark">
                      <Plus size={12} className="text-brand" /> {label}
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
  if (me.data && !LEDGER_ROLES.includes(me.data.role)) return <Navigate to="/" replace />;
  return <div className="h-full overflow-y-auto bg-white p-4 sm:p-6">{children}</div>;
}
