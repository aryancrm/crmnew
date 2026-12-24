// The one list of medicines, seen four ways (14 Dec: three menu items listed the same 248
// medicines): prices and details, the stock in each warehouse, every batch. One switch on each.

import { NavLink } from "react-router-dom";
import { useMe } from "../auth";

const VIEWS = [
  { to: "/medicines", label: "Prices & details" },
  { to: "/inventory", label: "By warehouse" },
  { to: "/inventory/stock-report", label: "By batch" },
  // What the company's website shows of each (14 Dec): the website's own list of the same medicines.
  { to: "/inventory/website", label: "On the website", roles: ["inventory", "management", "ceo", "admin"] },
] as const;

export function StockViews() {
  // Dispatch's Medicines & stock is the batch list alone (29 Nov): no other way to see it.
  const role = useMe().data?.role;
  if (role === "dispatch") return null;
  return (
    <nav aria-label="See the medicines" className="flex max-w-full gap-0.5 self-start overflow-x-auto rounded-lg bg-slate-100 p-1 [scrollbar-width:none]">
      {VIEWS.filter((view) => !("roles" in view) || (role && (view.roles as readonly string[]).includes(role))).map((view) => (
        <NavLink
          key={view.to}
          to={view.to}
          end
          className={({ isActive }) =>
            `rounded-md px-3 py-1.5 text-[13px] font-semibold whitespace-nowrap ${
              isActive ? "bg-white text-ink shadow-sm" : "text-ink-2 hover:text-ink"
            }`
          }
        >
          {view.label}
        </NavLink>
      ))}
    </nav>
  );
}
