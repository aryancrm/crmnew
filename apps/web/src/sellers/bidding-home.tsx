// The Bidding app's Home (2 Dec 2026): what the government bidding team has on today, the way the
// bidding system opened: bids due this week, prices to approve, what waits for its award, what is
// won and still to deliver, accept, bill and be paid; then how the bids have gone.

import { Link } from "react-router-dom";
import { PageHead } from "../ui";
import { BidReportCard } from "./bid-report";
import { BiddingHome } from "./tenders";

export function BiddingAppHome() {
  return (
    <div className="space-y-4">
      <PageHead
        title="Bidding"
        sub="Government tenders, from the notice to the payment"
        actions={
          <Link
            to="/tenders/finder"
            className="inline-flex min-h-10 items-center rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-medium text-slate-700 hover:border-brand hover:text-brand-dark"
          >
            Open the tender finder
          </Link>
        }
      />
      <BiddingHome />
      <BidReportCard />
    </div>
  );
}
