// The company chart: the CEO's Org chart, the circles (Aryan, 11 Dec 2026: "take this one off, put
// the CEO's there, this design everywhere the small boxes were"). Heads on top, their teams, the
// managers and every person under them with how far they are against the month's target; find,
// open all, heads only, zoom and the whole screen as on the CEO's Company tree. ?unit= draws one
// team. Change teams stays a press away.

import { Link, useSearchParams } from "react-router-dom";
import { SalesTreePage } from "../company/sales-tree";

export function OrgChartPage() {
  const [params] = useSearchParams();
  return (
    <SalesTreePage
      unitId={params.get("unit")}
      startLook="chart"
      title="Company chart"
      actions={
        <Link to="/people" className="inline-flex h-9 items-center rounded-lg px-3 text-[13px] font-semibold text-emerald-700 hover:bg-emerald-50">
          Change teams
        </Link>
      }
    />
  );
}
