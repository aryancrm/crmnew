import type { Me } from "@2mg/api/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ME } from "../auth";
import { NewBillPage, NewPaymentPage, NewPurchaseOrderPage, NewReceiptPage, NewVendorCreditPage, NewVendorPage } from "../books/forms";
import { NewCreditNotePage, NewDepositPage, NewExpensePage, NewJournalPage, NewTransferPage } from "../books/ledger";
import { QuickCreate } from "../books/shell";
import { ConfirmPaymentDialog, RecordPaymentDialog } from "./parts";

const finance = { id: 654, name: "Test Finance", email: "fiona@2mg.test", role: "finance", roleLabel: "Finance" } as unknown as Me;

const render = (node: React.ReactNode) => {
  const qc = new QueryClient();
  qc.setQueryData(ME, finance);
  qc.setQueryData(["books", "choices"], {
    today: "2026-12-01",
    vendors: [],
    warehouses: [],
    medicines: [],
    accounts: ["Utilities Expense"],
    modes: ["Bank Transfer"],
    paidThrough: ["Cash in Bank - BDO"],
    next: { purchaseOrder: "PO-1", receive: "PR-1", payment: "1", vendorCredit: "DN-1" },
    receivedOrders: [],
  });
  qc.setQueryData(["books", "ledger-choices"], {
    today: "2026-12-01",
    accounts: [{ id: 1, name: "Utilities Expense", code: "6020", type: "expense", parent: null }],
    moneyAccounts: [{ name: "Cash in Bank - BDO", type: "bank" }],
    taxes: [],
    options: {},
    people: [],
    vendors: [],
    next: { expense: "EXP-1", journal: "EN-1", transfer: "TRF-1", deposit: "DEP-1", creditNote: "CN-1", refund: "RF-1" },
    locks: [],
  });
  return renderToString(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
};

describe("Smart OCR UI across Finance & Books forms", () => {
  it("renders Smart Scan & Auto-Fill on New Bill and New Expense", () => {
    expect(render(<NewBillPage />)).toContain("Smart Scan &amp; Auto-Fill");
    expect(render(<NewExpensePage />)).toContain("Smart Scan &amp; Auto-Fill");
  });

  it("renders Smart Scan Transfer Slip / 2307 inside AR Confirm and Record Payment dialogs", () => {
    expect(render(<ConfirmPaymentDialog orderId={1} code="2MG-1" customer="C1" total={10000} onClose={() => {}} />)).toContain("Smart Scan Transfer Slip");
    expect(render(<RecordPaymentDialog invoiceId={1} code="INV-1" balance={10000} orderId={1} proofs={[]} onClose={() => {}} />)).toContain("Smart Scan Slip or Form 2307");
  });

  it("renders redesigned card-based Quick Create screens and QuickCreate menu cleanly", () => {
    expect(render(<QuickCreate />)).toContain("Quick create");
    expect(render(<NewTransferPage />)).toContain("Account Movement");
    expect(render(<NewDepositPage />)).toContain("Deposit Accounts");
    expect(render(<NewJournalPage />)).toContain("Journal Lines (Debits &amp; Credits)");
    expect(render(<NewVendorPage />)).toContain("Vendor Identity &amp; BIR TIN");
    expect(render(<NewPurchaseOrderPage />)).toContain("Supplier &amp; Delivery Details");
    expect(render(<NewVendorCreditPage />)).toContain("Supplier &amp; Credit Details");
    expect(render(<NewPaymentPage />)).toContain("Apply to Unpaid Bills");
    expect(render(<NewReceiptPage />)).toContain("Apply to Open Invoices");
    expect(render(<NewCreditNotePage />)).toContain("Credited Items");
  });
});
