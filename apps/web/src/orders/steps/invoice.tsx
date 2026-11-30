// An order's invoice in place on its page (Aryan, 29 Nov: "pressing the order number should bring its
// invoice right there, everything there"): the invoice as it prints (its number, date, lines, VAT,
// totals), its payments received and what is still owed, with Print, drawn by the Invoices page's own
// view (finance/invoices.tsx) without leaving the order. The invoice's number is said here, on the
// invoice itself; the rest of the order's page names it "the invoice".

import { Route, Routes, useLocation } from "react-router-dom";
import { Invoice } from "../../finance/invoices";
import { RecordInPlace } from "../sales-order";

export function InvoiceInPlace({ invoiceId }: { invoiceId: number }) {
  // The Invoices page reads its invoice from its address: it is drawn here on an address under this
  // order's (the order's own stays as it is), with no way back of its own (the order's page has it).
  const here = useLocation().pathname.replace(/\/$/, "");
  return (
    <RecordInPlace.Provider value={true}>
      <section aria-label="The invoice">
        <Routes location={`${here}/invoice/${invoiceId}`}>
          <Route path="invoice/:id" element={<Invoice />} />
        </Routes>
      </section>
    </RecordInPlace.Provider>
  );
}
