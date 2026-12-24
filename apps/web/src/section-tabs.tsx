// The tabs over a page that is one of several under one sidebar link (PLAN 52, UI guide, 23 Dec
// 2026): Time & Attendance's Today, Timesheets, Schedules and Holidays, the Admin Console's Access
// Control and the rest. Drawn by the shell from the menu itself (menus.ts `tabbed`), so a page
// needs nothing of its own and the tabs never drift from the sidebar.

import { NavLink, useLocation } from "react-router-dom";
import { type MenuGroup, tabsHere } from "./menus";

export function SectionTabs({ space }: { space: { groups: MenuGroup[] } }) {
  const location = useLocation();
  const here = tabsHere(space, location.pathname, location.search);
  if (!here) return null;
  return (
    <nav aria-label="Pages of this section" className="mb-4 overflow-x-auto [scrollbar-width:none] print:hidden">
      <div role="tablist" className="inline-flex gap-0.5 rounded-lg bg-slate-100 p-1">
        {here.tabs.map((tab) => {
          const picked = tab.to === here.at;
          return (
            <NavLink
              key={tab.to}
              to={tab.to}
              role="tab"
              aria-selected={picked}
              title={tab.hint}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[13px] font-medium whitespace-nowrap transition-colors ${
                picked ? "bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.12)]" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <tab.icon size={15} aria-hidden="true" className={picked ? "text-brand-dark" : "text-slate-400"} />
              {tab.label}
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}
