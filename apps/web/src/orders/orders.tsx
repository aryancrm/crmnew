// The log of every order (Management, Finance, Dispatch, CEO) and a MedRep's "My orders":
// one table with search and filters.

import { Plus } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { placesOrders, useMe } from "../auth";
import { PRIMARY_SM } from "../look";
import { OrdersTable } from "./parts";
import { MyOrdersPage } from "../sellers/medrep-home";
import { OrdersToCheck } from "./board";

export function Orders() {
  const me = useMe().data;
  const [params] = useSearchParams();
  // The Online desk: her own orders, and the desk's on their own tab (29 Nov, the full check).
  if (me?.role === "online") return <OnlineDeskOrders />;
  // A MedRep's (and a team's) own orders are the same cards Management sees.
  if (me && ["medrep", "team_lead", "manager"].includes(me.role)) return <MyOrdersPage />;
  const mine = me?.role === "medrep";
  const team = me?.role === "team_lead" || me?.role === "manager";
  const places = placesOrders(me);
  // Stuck over two days at any desk (the CEO's and Management's link): the list, filtered.
  if (!mine && !team && params.get("stuck") === "1")
    return (
      <div className="mx-auto max-w-screen-2xl">
        <h1 className="text-[28px] font-semibold tracking-tight text-ink">Stuck over 2 days</h1>
        <p className="mt-1 mb-4 text-sm text-ink-2">
          Orders that haven't moved from the step they are at for more than 48 hours, at any desk.
        </p>
        <OrdersTable title="Stuck orders" />
      </div>
    );
  // Management, Finance, Dispatch, the CEO: every order, drawn as Orders to check (Cards, Table, Board).
  if (!mine && !team) return <OrdersToCheck key="all" all />;
  return (
    <div className="mx-auto max-w-screen-2xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] font-semibold tracking-tight text-ink">
          {mine ? "My orders" : team ? "Team orders" : "All orders"}
        </h1>
        {places && (
          <Link to="/orders/new" className={PRIMARY_SM}>
            <Plus className="size-4" /> New order
          </Link>
        )}
      </div>
      <OrdersTable title="Orders" />
    </div>
  );
}

/**
 * The Online desk's orders, two lists (29 Nov, the full check: Mary Jane's "My orders" held
 * Rachelle's orders too, "All 7" beside her Home's 5): My orders, the ones credited to her seat,
 * counted as her Home counts them; and the desk's orders, every enquiry's order on the desk, which
 * she may open, each with whoever sold it, on its own tab, never counted as hers.
 */
function OnlineDeskOrders() {
  const [params] = useSearchParams();
  const desk = params.get("desk") === "1";
  const tab = (on: boolean) =>
    `-mb-px border-b-2 px-3 py-2 text-[13px] font-semibold transition-colors ${
      on ? "border-brand text-slate-900" : "border-transparent text-slate-500 hover:text-slate-800"
    }`;
  return (
    <div className="mx-auto max-w-screen-2xl">
      <nav aria-label="Whose orders" className="mb-4 flex gap-1 border-b border-slate-200">
        <Link to="/orders" aria-current={desk ? undefined : "page"} className={tab(!desk)}>
          My orders
        </Link>
        <Link to="/orders?desk=1" aria-current={desk ? "page" : undefined} className={tab(desk)}>
          The desk's orders
        </Link>
      </nav>
      {desk ? (
        <>
          <h1 className="text-[28px] font-semibold tracking-tight text-ink">The desk's orders</h1>
          <p className="mt-1 mb-4 text-sm text-ink-2">
            Every enquiry's order on the Online desk, whoever on the desk sold it. Yours are under My
            orders too.
          </p>
          <OrdersTable title="The desk's orders" keep={["desk"]} sellerLabel="Sold by" />
        </>
      ) : (
        <MyOrdersPage />
      )}
    </div>
  );
}
