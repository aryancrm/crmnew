// Finance's old addresses, after its rebuild (29 Nov, Aryan: "Yes, build it"): every link from
// before (a menu, the CEO's cards, Javed's Money tab, a message, an order's page, a bookmark) still
// lands on the right list, with the same filter.
// - Due payments (/collect) and Customers owe (/owed) are Money to collect (/finance/collect): by
//   customer for Customers owe; Due payments' Collected tab is Money received.
// - Payments received (/payments) is Money received (/finance/received).
// - Prepaid orders (/finance/prepaid) is Orders to check with its "Paid in advance" chip on.
// - Refunds owed (/refunds) is Refunds & returns (/returns), on the money to give back.

import type { ReactNode } from "react";
import { Navigate, Route, useLocation, useSearchParams } from "react-router-dom";
import { useMe } from "../auth";

/** Money to collect and Money received: FA's pages (the one list of what is still to come, and of
 *  what came in), at these two addresses. */
export const COLLECT = "/finance/collect";
export const RECEIVED = "/finance/received";
/** Refunds & returns, the one page for returns and the money to give back. */
export const REFUNDS = "/returns";

/** Where an old address now is, its filter kept (the search after the address, "?way=gl"). `home`
 *  is where the person's Orders to check is: Finance's own Home ("/home"), anyone else's "/finance".
 *  Null: not an old address. */
export function movedTo(pathname: string, search: string, home: "/home" | "/finance"): string | null {
  const asked = new URLSearchParams(search);
  const to = (path: string, changes: Record<string, string | null> = {}) => {
    const next = new URLSearchParams(asked);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    const query = next.toString();
    return query ? `${path}?${query}` : path;
  };
  switch (pathname.replace(/\/+$/, "") || "/") {
    case "/collect":
      // Its Collected tab (a month's money in) is Money received; its Due tab is Money to collect.
      return asked.get("tab") === "collected" ? to(RECEIVED, { tab: null }) : to(COLLECT, { tab: null });
    case "/owed": {
      // Customers owe: Money to collect by customer, or by seller or by team where its address said
      // so (`by`); Money to collect reads its `by` and `only` as they are.
      const by = asked.get("by");
      return to(COLLECT, by && by !== "customer" ? {} : { view: "customer" });
    }
    case "/payments":
      return to(RECEIVED);
    case "/finance/prepaid":
      return to(home, { terms: "advance" });
    case "/refunds":
      return to(REFUNDS, { status: "refunds" });
    default:
      return null;
  }
}

/** The old addresses, as the router's paths (each one `movedTo` knows). */
export const OLD_FINANCE_ADDRESSES = ["collect", "owed", "payments", "finance/prepaid", "refunds"] as const;

/** Their routes, for the router (main.tsx) and its test: each opens MovedTo. */
export const oldFinanceRoutes = () =>
  OLD_FINANCE_ADDRESSES.map((path) => <Route key={path} path={path} element={<MovedTo />} />);

/** Books' frame keeps its Finance links: its Customers Owe is Money to collect by customer, unless
 *  its address asks for another grouping. */
export function ByCustomer({ children }: { children: ReactNode }) {
  const [params] = useSearchParams();
  if (params.get("view") || params.get("by")) return <>{children}</>;
  const next = new URLSearchParams(params);
  next.set("view", "customer");
  return <Navigate to={`?${next.toString()}`} replace />;
}

/** An old address's page: straight on to where it is now (the way back skips it). */
export function MovedTo() {
  const location = useLocation();
  const me = useMe();
  // Prepaid orders opens the person's own Orders to check: Finance's Home, the CEO's and the
  // Admin's Finance app. Wait for who it is (a moment, read once for the whole app).
  if (location.pathname.startsWith("/finance/prepaid") && me.isPending) return null;
  const home = me.data?.role === "finance" ? "/home" : "/finance";
  const next = movedTo(location.pathname, location.search, home);
  return next ? <Navigate to={next} replace /> : null;
}
