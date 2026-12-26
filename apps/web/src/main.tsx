import { MedicineRequestsPage } from "./inventory/requests";
import { CleanUpPage } from "./crm/clean-up";
import { CrmTodayPage } from "./crm/today";
import { DealsPage } from "./crm/deals";
import { hasPap, readsMarketing } from "./menus";
import "@fontsource-variable/inter";
import "@fontsource/poppins/300.css";
import "@fontsource/poppins/400.css";
import "@fontsource/poppins/500.css";
import "@fontsource/poppins/600.css";
import "@fontsource/poppins/700.css";
import "./site-fonts.css";
import { ApiFailure } from "./api";
import { AppSwitch } from "./app-switch";
import { placesOrders, readsOnlineDesk, readsQuotations } from "./auth";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { lazy, StrictMode, Suspense, useLayoutEffect } from "react";
import { Analytics } from "@vercel/analytics/react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigationType } from "react-router-dom";
import { AdminChannelPage, AdminChannelsPage } from "./admin/channels";
import { ApproversPage } from "./org/approvers";
import { ApprovalsPage } from "./hr/approvals";
import { PeopleOverviewPage } from "./hr/overview";
import { AdminDataChecks } from "./admin/data-checks";
import { AdminSlowScreens } from "./admin/slow-screens";
import { AttendanceMonthPage, AttendancePage } from "./hr/attendance";
import { AttendanceReportPage } from "./hr/attendance-report";
import { ChangePassword } from "./account/change-password";
import { ProfilePage } from "./account/profile";
import { SignUp } from "./account/sign-up";
import { Welcome } from "./account/welcome";
import { AdminSignUps } from "./admin/sign-ups";
import { GroupsPage, PoliciesPage, ReviewPage, ReviewsPage } from "./access/governance-pages";
import { RecycleBinPage } from "./access/recycle-bin";
import { AssignmentsPage, DataAccessPage, SetPage } from "./access/pages";
import { AdminAccountsPage } from "./admin/accounts";
import { CompanyChartPage } from "./admin/company-chart";
import { StartFreshPage } from "./admin/start-fresh";
import { ChannelsPage } from "./online/channels";
import { Customer } from "./customers/customer";
import { Customers } from "./customers/customers";
import { FieldCalendarPage } from "./field/calendar";
import { FieldLivePage } from "./field/live";
import { FieldReportPage } from "./field/report";
import { TodayPage } from "./field/today";
import { FieldDashboardPage } from "./field/dashboard";
import { Home } from "./home/home";
import { HrNewEmployeePage, HrPeoplePage, HrPersonPage } from "./hr/people";
import { HrPositionsPage } from "./hr/positions";
import { VacantSeatsPage } from "./org/vacant-seats";
import { HrSchedulesPage } from "./hr/schedules";
import { HrHolidaysPage } from "./hr/holidays";
import { TimekeepingPage } from "./hr/timekeeping";
import { InboxPage } from "./online/inbox";
import { Inventory } from "./inventory/inventory";
import { InventoryOverview } from "./inventory/overview";
import { Invoice, Invoices } from "./finance/invoices";
import { LeadPage } from "./online/lead";
import { WebsiteOrderPage } from "./online/website-order";
import { LeadsDesk } from "./online/leads";
import { LeaveListPage } from "./hr/leave-list";
import { VlConversionPage } from "./hr/credits";
import { DocumentPaperPage, DocumentsPage, MyDocumentsPage } from "./hr/documents";
import { PrintPage } from "./hr/print";
import { ReportPage as HrReportPage, ReportsPage as HrReportsPage } from "./hr/reports";
import { ImportPage, SheetsPage } from "./hr/sheets";
import { Login } from "./account/login";
import { ChooseSystem } from "./account/choose-system";
import { PortalHome } from "./me/portal";
import { AboutRoute } from "./portal/about-page";
import { SolutionRoute, SolutionsRoute } from "./portal/solutions-page";
import { SystemRoute, SystemsRoute } from "./portal/systems-page";
import { GuideRoute, HelpRoute } from "./portal/help-page";
import { ArticleRoute, ContactRoute } from "./portal/contact-page";
import { Medicine } from "./inventory/medicine";
import { Medicines } from "./inventory/medicines";
import { MessagesPage } from "./messages/messages";
import { Moves } from "./inventory/moves";
import { Pharmacies } from "./inventory/pharmacies";
import { MyConfirmations } from "./finance/my-confirmations";
import { MyLeavePage } from "./hr/my-leave";
import { MyPayslipsPage } from "./hr/my-payslips";
import { PhilippinesMapPage } from "./places/ph-map";
import { HospitalMasterPage } from "./places/hospital-master";
import { MyTeamPage, TeamSeatPage } from "./team/my-team";
import { SalesTreePage } from "./company/sales-tree";
import { CompanyFlowPage } from "./company/flow";
import { HeadquartersPage } from "./team/headquarters";
// The Online desk's enquiries a head's Home counts, as one list (28 Nov).
import { OnlineDeskPage } from "./team/health";
import { HqEditPage } from "./team/hq-edit";
import { SalesVsTargetPage } from "./team/sales-target";
import { DivisionsPage } from "./company/divisions";
import { StockReportPage } from "./inventory/stock-report";
import { WebsitePage } from "./inventory/website";
import { NotBuilt, OnlyFor } from "./home/not-built";
import { Order } from "./orders/order";
import { MarketingApproveLink } from "./marketing/approve-link";
import { MarketingDetail } from "./marketing/detail";
import { MarketingForm } from "./marketing/form";
import { MarketingList } from "./marketing/list";
import { MarketingSettings } from "./marketing/settings";
import { QuotationPage } from "./quotations/quotation";
import { QuotationForm } from "./quotations/quotation-form";
import { QuotationPrintPage } from "./quotations/quotation-print";
import { QuotationsPage } from "./quotations/quotations";
import { OrderNew } from "./orders/order-new";
import { Orders } from "./orders/orders";
import { OrdersToCheck } from "./orders/board";
import { OrgPage } from "./org/teams";
import { OrgChartPage } from "./org/chart-page";
import { GlMoneyPage } from "./finance/gl";
import { PromosPage } from "./finance/promos";
import { FinanceHome } from "./finance/home";
import { MoneyToCollectPage } from "./finance/collect";
import { MoneyReceivedPage } from "./finance/received";
import { ReimbursementsPage } from "./finance/reimbursements";
import { PayrollGlPage } from "./finance/payroll-gl";
import { DeskPersonPage } from "./desk/person";
import { DeskReportPage } from "./desk/report";
import { PayRatesPage, PayrollMonthPage, PayrollPage } from "./hr/payroll";
import { IncentivesPage } from "./kpis/incentives";
import { PointsAccountPage, PointsPage } from "./customers/points";
import { Purchase } from "./buying/purchase";
import { Purchases } from "./buying/purchases";
import { PurchasesBoard } from "./buying/board";
import { OldReportsRedirect, ZohoReportsPage } from "./company/zoho-reports";
import { KeyReportPage } from "./company/key-report";
import { TargetSheetPage } from "./company/target-sheet";
import { DocListPage, DocPage, NewBillOrCredit, NewVendorPayment } from "./buying/docs";
import { NewPurchaseOrder, PurchaseOrderPage, PurchaseOrdersPage } from "./buying/orders";
import { VendorPage as BuyingVendor, VendorsPage as BuyingVendors } from "./buying/vendors";
import { ChannelsReport } from "./company/reports";
import { Reports } from "./company/reports-centre";
import { ReportMakerPage } from "./company/report-maker";
import { LookUpPage } from "./company/look-up";
import { AppReportsPage } from "./company/app-reports";
import { OnlineBusinessPage } from "./online/business";
import { CustomReportPage } from "./company/custom-report";
import { ByCustomer, oldFinanceRoutes } from "./finance/old-addresses";
import { RefundsAndReturns } from "./finance/refunds";
import { SalesOrderPage } from "./orders/sales-order";
import { CustomerPoPage } from "./orders/purchase-order";
import { SettingsPage } from "./admin/settings";
import { AppSettingsPage } from "./admin/app-settings";
import { SecurityPage } from "./admin/security";
import { AppAccessPage } from "./admin/apps";
import { AppPermissionsPage, RoleDetailPage, RolesListPage } from "./access/control";
import { CustomerFormPage } from "./admin/customer-form";
import { OpenApp } from "./account/open-app";
import { AddressSlip, DeliveryReceipt, Shipments } from "./dispatch/shipments";
import { SpeedPage } from "./desk/speed";
import { StatementPage } from "./finance/statement";
import { Suppliers } from "./buying/suppliers";
import { MyScorePage } from "./sellers/my-score";
import { TeamScoresPage } from "./team/team-scores";
import { CollectionsPage } from "./sellers/collections";
import { HuddlePage } from "./sellers/huddle";
import { AccountsPage, B2bTeamPage, ProspectsPage } from "./sellers/b2b";
import { MtChainsPage, MtListingsPage } from "./sellers/mt";
import { WorkLogPage, WorkLogsPage } from "./hr/work-log";
import { PipelinePage, RegistrationsPage, RegulatoryReportPage } from "./regulatory/regulatory";
import { BooksIndex, BooksShell } from "./books/shell";
import { BookListPage } from "./books/list";
import { VendorsPage } from "./books/vendors";
import { CustomersPage } from "./books/customers";
import { ItemsPage, PriceListsPage } from "./books/items";
import { AccountsPage as ChartOfAccountsPage, BankingPage } from "./books/accounts";
import { ReportsPage } from "./books/reports";
import { DecisionsPage } from "./messages/decisions";
import { AuditPage } from "./admin/audit";
import { BatchTracePage } from "./inventory/batch-trace";
import { CustomersImportPage } from "./customers/spreadsheet";
import { MySamplesPage, TeamSamplesPage } from "./inventory/samples";
import { ComplaintsPage } from "./regulatory/complaints";
import { BillFromOrderPage, NewBillPage, NewPaymentPage, NewReceiptPage, NewPurchaseOrderPage, NewVendorCreditPage, NewVendorPage, ReceivePage } from "./books/forms";
import { BankStatementPage, ReconcilePage } from "./books/bank";
import { BirCertificatesPage } from "./books/bir/certificates";
import { BirReadinessPage } from "./books/bir/readiness";
import { BirReturnsPage } from "./books/bir/returns";
import { BirSettingsPage } from "./books/bir/settings";
import { BooksHome } from "./books/home";
import { LockingPage, NewCreditNotePage, NewDepositPage, NewExpensePage, NewJournalPage, NewTransferPage } from "./books/ledger";
import { BidReportPage } from "./sellers/bid-report";
import { BiddingAppHome } from "./sellers/bidding-home";
import { BidHospitalsPage } from "./sellers/bid-hospitals";
import { BidProductsPage } from "./sellers/bid-products";
import { BidScreenedPage } from "./sellers/bid-screened";
import { FoundTenderPage, TenderFinderPage } from "./sellers/tender-finder";
import { CompanyPapersPage, TenderPage, TendersPage } from "./sellers/tenders";
import { ClidpListingsPage, ClidpTeamPage } from "./sellers/clidp";
import { ClidpRoadPage } from "./sellers/clidp-road";
import { HospitalsPage } from "./sellers/hospitals";
import { RxBusinessPage } from "./sellers/rx-business";
import { RxDoctorsPage, RxFieldPage } from "./sellers/rx";
import { Targets } from "./team/targets";
import { Calls } from "./sellers/calls";
import { SalesPerformancePage } from "./company/sales-performance";
import { ToCallPage } from "./customers/to-call";
import { TeamSalesPage } from "./team/team";
import { VisitPlanPage } from "./field/visit-plan";
import { MrClientPage, MrClientsPage } from "./mr/clients";
import { MrDayReportPage } from "./mr/day-report";
import { MrExpensesPage } from "./mr/expenses";
import { MrMapPage } from "./mr/map";
import { MrPlanPage } from "./mr/plan";
import { MrFollowUpsPage, MrHolidaysPage, MrReportsPage } from "./mr/reports";
import { MrVisitPage } from "./mr/visit";
import { MrVisitsPage } from "./mr/visits";
import { TeamHome as FieldTeamPage } from "./mr/team";
import { AccountPage, Shell } from "./shell";
import "./styles.css";

// Bishnoi One's control panel (the companies on it): its own small page, loaded only when opened.
const ControlApp = lazy(() => import("./control/control"));

const queries = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: true,
      staleTime: 15_000,
      // A refusal (not allowed, not found, wrong input) won't change on asking again: say it at once.
      retry: (failures, error) =>
        !(error instanceof ApiFailure && error.status >= 400 && error.status < 500) && failures < 3,
    },
  },
});

/** A page opened by a press starts at its top (Aryan, 7 Dec: "Top customers opens somewhere in
 *  the middle and I have to scroll up"): the page before was scrolled down and the new one kept
 *  that place. Back and Forward keep where the person was; a filter or tab on the same page
 *  (only the ?… changes) doesn't jump; a link to a part of a page (#…) goes to that part. */
function StartAtTop() {
  const { pathname, hash } = useLocation();
  const how = useNavigationType();
  useLayoutEffect(() => {
    if (how !== "POP" && !hash) window.scrollTo(0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);
  return null;
}

/** A date, time or month box opens its calendar or list when clicked anywhere on it, not only on
 *  the small icon (the user, 22 Dec: "The calendar should pop up when clicked the whole
 *  placeholder"). Every such box in the app, so no screen has to remember it. */
document.addEventListener("click", (event) => {
  const box = event.target;
  if (!(box instanceof HTMLInputElement)) return;
  if (!["date", "time", "month", "datetime-local", "week"].includes(box.type)) return;
  if (box.disabled || box.readOnly) return;
  try {
    box.showPicker();
  } catch {
    // An older browser without showPicker, or one that refuses it here: the icon still works.
  }
});

/** A file dropped anywhere outside a box made for it does nothing. Without this the browser
 *  opens the file in place of the app and whatever was being filled in is lost (the user,
 *  23 Dec: a signature photo dragged onto the upload box replaced the page). Boxes that take a
 *  dropped file handle the drop themselves and stop it before it reaches here. */
for (const kind of ["dragover", "drop"] as const)
  window.addEventListener(kind, (event) => {
    const fileBox = event.target instanceof HTMLInputElement && event.target.type === "file";
    if (!fileBox && event.dataTransfer?.types.includes("Files")) event.preventDefault();
  });

const root = document.getElementById("root");
if (!root) throw new Error("No #root element.");

createRoot(root).render(
  <StrictMode>
    {/* Vercel Web Analytics: page views and visitors, on Vercel's own address only (Aryan, 20 Nov): our own
        server has no such counter, and asking it for one put a hidden error on every page. */}
    {location.hostname.endsWith(".vercel.app") && <Analytics />}
    <QueryClientProvider client={queries}>
      <BrowserRouter>
        <StartAtTop />
        <Routes>
          <Route
            path="/control/*"
            element={
              <Suspense fallback={null}>
                <ControlApp />
              </Suspense>
            }
          />
          <Route path="/login/:dept?" element={<Login />} />
          <Route path="/signup/:dept?" element={<SignUp />} />
          <Route path="/about" element={<AboutRoute />} />
          <Route path="/solutions" element={<SolutionsRoute />} />
          <Route path="/solutions/:slug" element={<SolutionRoute />} />
          <Route path="/systems" element={<SystemsRoute />} />
          <Route path="/systems/:key" element={<SystemRoute />} />
          <Route path="/help" element={<HelpRoute />} />
          <Route path="/help/:slug" element={<GuideRoute />} />
          <Route path="/contact" element={<ContactRoute />} />
          <Route path="/articles/:slug" element={<ArticleRoute />} />
          <Route path="/signin" element={<ChooseSystem />} />
          <Route path="/welcome" element={<Welcome />} />
          {/* A leave or form as the paper HR files, outside the frame so it prints clean. */}
          <Route path="/hr/print/leave/:id" element={<PrintPage key="leave" of="leave" />} />
          <Route path="/hr/print/form/:id" element={<PrintPage key="form" of="form" />} />
          <Route path="/hr/documents/:id" element={<DocumentPaperPage />} />
          {/* A marketing activity's emailed approval link: no sign-in, the link is its key. */}
          <Route path="/approve/mktg/:token" element={<MarketingApproveLink />} />
          <Route element={<Shell />}>
            {/* All Books & BIR screens now render natively inside the CRM Shell (zero dark Zoho sidebar). */}
            <Route path="books" element={<BooksShell />}>
              <Route index element={<BooksIndex />} />
              <Route path="home" element={<BooksHome />} />
              <Route path="finance/checks" element={<Navigate to="/finance" replace />} />
              <Route path="finance/owed" element={<Navigate to="/finance/collect" replace />} />
              <Route path="finance/invoices" element={<Navigate to="/invoices" replace />} />
              <Route path="finance/payments" element={<Navigate to="/finance/received" replace />} />
              <Route path="finance/refunds" element={<Navigate to="/returns" replace />} />
              <Route path="finance/returns" element={<Navigate to="/returns" replace />} />
              <Route path="vendors/new" element={<NewVendorPage />} />
              <Route path="purchaseorders/new" element={<NewPurchaseOrderPage />} />
              <Route path="purchaseorders/:id/receive" element={<ReceivePage />} />
              <Route path="purchaseorders/:id/bill" element={<BillFromOrderPage />} />
              <Route path="bills/new" element={<NewBillPage />} />
              <Route path="paymentsmade/new" element={<NewPaymentPage />} />
              <Route path="paymentsreceived/new" element={<NewReceiptPage />} />
              <Route path="vendorcredits/new" element={<NewVendorCreditPage />} />
              <Route path="expenses/new" element={<NewExpensePage />} />
              <Route path="journals/new" element={<NewJournalPage />} />
              <Route path="transfers/new" element={<NewTransferPage />} />
              <Route path="deposits/new" element={<NewDepositPage />} />
              <Route path="creditnotes/new" element={<NewCreditNotePage />} />
              <Route path="locking" element={<LockingPage />} />
              <Route path="bankstatement" element={<BankStatementPage />} />
              <Route path="reconcile" element={<ReconcilePage />} />
              <Route path="items" element={<ItemsPage />} />
              <Route path="items/:id" element={<ItemsPage />} />
              <Route path="pricelists" element={<PriceListsPage />} />
              <Route path="customers" element={<CustomersPage />} />
              <Route path="customers/:id" element={<CustomersPage />} />
              <Route path="vendors" element={<VendorsPage />} />
              <Route path="vendors/:id" element={<VendorsPage />} />
              <Route path="accounts" element={<ChartOfAccountsPage />} />
              <Route path="accounts/:id" element={<ChartOfAccountsPage />} />
              <Route path="banking" element={<BankingPage />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="reports/:report" element={<ReportsPage />} />
              <Route path="bir" element={<Navigate to="/books/bir/readiness" replace />} />
              <Route path="bir/readiness" element={<BirReadinessPage />} />
              <Route path="bir/returns" element={<BirReturnsPage />} />
              <Route path="bir/certificates" element={<BirCertificatesPage />} />
              <Route path="bir/settings" element={<BirSettingsPage />} />
              <Route path=":list" element={<BookListPage />} />
              <Route path=":list/:id" element={<BookListPage />} />
            </Route>
            <Route index element={<Home />} />
            {/* A person's own Home (11 Dec 2026): "/" is the company's home page, for everyone. */}
            <Route path="home" element={<Home />} />
            <Route path="password" element={<ChangePassword />} />
            <Route path="account" element={<AccountPage />} />
            <Route path="profile/:section?" element={<ProfilePage />} />
            <Route path="hr/sign-ups" element={<AdminSignUps />} />
            <Route path="admin/sign-ups" element={<Navigate to="/hr/sign-ups" replace />} />
            <Route path="admin/company" element={<CompanyChartPage />} />
            <Route path="admin/start-fresh" element={<StartFreshPage />} />
            <Route path="admin/accounts" element={<AdminAccountsPage />} />
            <Route path="admin/access" element={<Navigate to="/admin/roles" replace />} />
            {/* Access Control in two pages (26 Dec 2026): App permissions and Roles. */}
            <Route path="admin/app-permissions" element={<AppPermissionsPage />} />
            <Route path="admin/roles" element={<RolesListPage />} />
            <Route path="admin/roles/:code" element={<RoleDetailPage />} />
            <Route path="admin/permission-sets" element={<Navigate to="/admin/app-permissions" replace />} />
            <Route path="admin/permission-sets/:id" element={<SetPage />} />
            <Route path="admin/assignments" element={<AssignmentsPage />} />
            <Route path="admin/data-access" element={<DataAccessPage />} />
            <Route path="admin/groups" element={<GroupsPage />} />
            <Route path="admin/policies" element={<PoliciesPage />} />
            <Route path="admin/recycle-bin" element={<RecycleBinPage />} />
            <Route path="admin/reviews" element={<ReviewsPage />} />
            <Route path="admin/reviews/:id" element={<ReviewPage />} />
            <Route path="inventory" element={<Inventory />} />
            <Route path="medicines" element={<Medicines />} />
            <Route path="medicines/:id" element={<Medicine />} />
            <Route path="hospitals" element={<Customers key="hospital" kind="hospital" />} />
            <Route path="hospitals/country" element={<HospitalMasterPage />} />
            <Route path="doctors" element={<Customers key="doctor" kind="doctor" />} />
            <Route path="patients" element={<Customers key="patient" kind="patient" />} />
            <Route path="customers" element={<Customers key="all" />} />
            <Route path="customers/:id" element={<Customer />} />
            <Route path="customers/:id/statement" element={<StatementPage />} />
            <Route path="crm/clean-up" element={<CleanUpPage />} />
            <Route path="crm/today" element={<CrmTodayPage />} />
            <Route path="crm/deals" element={<DealsPage />} />
            <Route path="my/area" element={<Customers key="mine" mine />} />
            <Route path="inbox" element={<OnlyFor allow={readsOnlineDesk}><InboxPage /></OnlyFor>} />
            <Route path="channels" element={<ChannelsPage />} />
            <Route path="points" element={<PointsPage />} />
            <Route path="points/:id" element={<PointsAccountPage key="points" />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="settings/apps/:app" element={<AppSettingsPage />} />
            <Route path="admin/security" element={<SecurityPage />} />
            <Route path="admin/apps" element={<AppAccessPage />} />
            <Route path="admin/customer-form" element={<CustomerFormPage />} />
            <Route path="open/:key" element={<OpenApp />} />
            <Route path="leads" element={<OnlyFor allow={readsOnlineDesk}><LeadsDesk /></OnlyFor>} />
            <Route path="pap" element={<OnlyFor allow={hasPap}><LeadsDesk key="pap" desk="pap" /></OnlyFor>} />
            <Route path="leads/:id" element={<LeadPage key="lead" />} />
            <Route path="website-order" element={<WebsiteOrderPage />} />
            <Route path="orders" element={<Orders />} />
            <Route path="orders/new" element={<OnlyFor allow={placesOrders}><OrderNew /></OnlyFor>} />
            <Route path="orders/:id/fix" element={<OrderNew key="fix" fix />} />
            <Route path="orders/:id/change" element={<OrderNew key="change" change />} />
            <Route path="orders/:id/sales-order" element={<SalesOrderPage />} />
            <Route path="orders/:id/purchase-order" element={<CustomerPoPage />} />
            <Route path="orders/:id" element={<Order />} />
            {/* Marketing activities (MKTG, from the old Getmeds system): asked, approved up the line, released, liquidated. */}
            <Route path="marketing" element={<OnlyFor allow={readsMarketing}><MarketingList /></OnlyFor>} />
            <Route path="marketing/new" element={<OnlyFor allow={readsMarketing}><MarketingForm key="new" /></OnlyFor>} />
            <Route path="marketing/settings" element={<OnlyFor allow={(me) => me.role === "admin"}><MarketingSettings /></OnlyFor>} />
            <Route path="marketing/:id" element={<OnlyFor allow={readsMarketing}><MarketingDetail /></OnlyFor>} />
            <Route path="marketing/:id/resubmit" element={<OnlyFor allow={readsMarketing}><MarketingForm key="resubmit" /></OnlyFor>} />
            {/* A business's quotations (PLAN 38): written, answered, made into a sales order. */}
            <Route path="quotations" element={<OnlyFor allow={readsQuotations}><QuotationsPage /></OnlyFor>} />
            <Route path="quotations/new" element={<OnlyFor allow={placesOrders}><QuotationForm key="new" mode="new" /></OnlyFor>} />
            <Route path="quotations/:id" element={<OnlyFor allow={readsQuotations}><QuotationPage /></OnlyFor>} />
            <Route path="quotations/:id/edit" element={<OnlyFor allow={placesOrders}><QuotationForm key="edit" mode="edit" /></OnlyFor>} />
            <Route path="quotations/:id/revise" element={<OnlyFor allow={placesOrders}><QuotationForm key="revise" mode="revise" /></OnlyFor>} />
            <Route path="quotations/:id/print" element={<OnlyFor allow={readsQuotations}><QuotationPrintPage /></OnlyFor>} />
            <Route path="orders/check" element={<OrdersToCheck key="needs" />} />
            <Route path="on-hold" element={<OrdersToCheck key="hold" defaultTab="hold" />} />
            <Route
              path="orders/sent-back"
              element={<OrdersToCheck key="sent" defaultTab="sent" />}
            />
            <Route path="finance/overview" element={<FinanceHome />} />
            <Route path="finance" element={<OrdersToCheck key="finance" desk="finance" />} />
            <Route path="dispatch" element={<OrdersToCheck key="dispatch" desk="dispatch" />} />
            <Route
              path="dispatch/hold"
              element={<OrdersToCheck key="dispatch-hold" desk="dispatch" defaultTab="hold" />}
            />
            <Route path="shipments" element={<Shipments />} />
            <Route path="orders/:id/receipt" element={<DeliveryReceipt />} />
            <Route path="orders/:id/address" element={<AddressSlip />} />
            <Route path="invoices" element={<Invoices />} />
            <Route path="invoices/:id" element={<Invoice />} />
            {/* Finance's old addresses (29 Nov, Finance rebuilt): /payments, /owed, /collect,
                /finance/prepaid and /refunds, each on to its new place with its filter kept
                (finance/old-addresses.tsx). */}
            {oldFinanceRoutes()}
            {/* Money to collect (once Due payments and Customers owe) and Money received (once Payments
                received and Due payments' Collected), FA's pages. */}
            <Route path="finance/collect" element={<MoneyToCollectPage />} />
            <Route path="finance/received" element={<MoneyReceivedPage />} />
            <Route path="desk/team" element={<DeskReportPage />} />
            <Route path="desk/person/:id" element={<DeskPersonPage />} />
            <Route path="finance/gl" element={<GlMoneyPage />} />
            <Route path="finance/promos" element={<PromosPage />} />
            <Route path="finance/reimbursements" element={<ReimbursementsPage />} />
            <Route path="finance/payroll" element={<PayrollGlPage />} />
            <Route path="finance/mine" element={<MyConfirmations />} />
            {/* Refunds & returns: the returns by where they stand and the money to give back, one page. */}
            <Route path="returns" element={<RefundsAndReturns />} />
            <Route path="decisions" element={<DecisionsPage />} />
            <Route path="audit" element={<AuditPage />} />
            <Route path="inventory/trace" element={<BatchTracePage />} />
            <Route path="customers/import" element={<CustomersImportPage />} />
            <Route path="me/samples" element={<MySamplesPage />} />
            <Route path="field/samples" element={<TeamSamplesPage />} />
            <Route path="complaints" element={<ComplaintsPage />} />
            <Route path="inventory/overview" element={<InventoryOverview />} />
            <Route path="inventory/requests" element={<MedicineRequestsPage />} />
            <Route path="targets" element={<Targets />} />
            <Route path="incentives" element={<IncentivesPage />} />
            <Route path="calls" element={<Calls />} />
            <Route path="sales-performance" element={<SalesPerformancePage />} />
            <Route path="my/score" element={<MyScorePage />} />
            <Route path="to-call" element={<ToCallPage />} />
            <Route path="collections" element={<CollectionsPage />} />
            <Route path="huddle" element={<HuddlePage />} />
            <Route path="rx/doctors" element={<RxDoctorsPage />} />
            <Route path="rx/field" element={<RxFieldPage />} />
            <Route path="b2b/prospects" element={<ProspectsPage />} />
            <Route path="b2b/accounts" element={<AccountsPage />} />
            <Route path="b2b/team" element={<B2bTeamPage />} />
            <Route path="clidp/listings" element={<ClidpListingsPage />} />
            <Route path="clidp/road" element={<ClidpRoadPage />} />
            <Route path="hospital-board" element={<HospitalsPage />} />
            <Route path="rx/business" element={<RxBusinessPage />} />
            <Route path="bidding" element={<BiddingAppHome />} />
            <Route path="bidding/hospitals" element={<BidHospitalsPage />} />
            <Route path="bidding/products" element={<BidProductsPage />} />
            <Route path="bidding/screened" element={<BidScreenedPage />} />
            <Route path="tenders" element={<TendersPage />} />
            <Route path="tenders/report" element={<BidReportPage />} />
            <Route path="tenders/finder" element={<TenderFinderPage />} />
            <Route path="tenders/finder/:id" element={<FoundTenderPage />} />
            <Route path="tenders/:id" element={<TenderPage />} />
            <Route path="company-papers" element={<CompanyPapersPage />} />
            <Route path="mt/chains" element={<MtChainsPage />} />
            <Route path="mt/listings" element={<MtListingsPage />} />
            <Route path="work-log" element={<WorkLogPage />} />
            <Route path="work-logs" element={<WorkLogsPage />} />
            <Route path="regulatory/pipeline" element={<PipelinePage />} />
            <Route path="regulatory/registrations" element={<RegistrationsPage />} />
            <Route path="reports/regulatory" element={<RegulatoryReportPage />} />
            <Route path="clidp/team" element={<ClidpTeamPage />} />
            <Route path="team-scores" element={<TeamScoresPage />} />
            <Route path="team" element={<TeamSalesPage />} />
            <Route path="company" element={<OrgChartPage />} />
            {/* The old map of the HQs' typed towns gave way to the Philippines map (30 Nov). */}
            <Route path="company/map" element={<Navigate to="/places" replace />} />
            <Route path="places" element={<PhilippinesMapPage />} />
            <Route path="company/sales" element={<SalesTreePage />} />
            <Route path="company/flow" element={<CompanyFlowPage />} />
            <Route path="headquarters" element={<HeadquartersPage />} />
            <Route path="headquarters/edit" element={<HqEditPage />} />
            <Route path="online-desk" element={<OnlineDeskPage />} />
            <Route path="sales-vs-target" element={<SalesVsTargetPage />} />
            <Route path="divisions" element={<DivisionsPage />} />
            <Route path="inventory/stock-report" element={<StockReportPage />} />
            <Route path="inventory/website" element={<WebsitePage />} />
            <Route path="people" element={<OrgPage />} />
            <Route path="approvers" element={<ApproversPage />} />
            <Route path="approvals" element={<ApprovalsPage />} />
            <Route path="people-overview" element={<PeopleOverviewPage />} />
            <Route path="hr/people" element={<HrPeoplePage />} />
            <Route path="hr/people/new" element={<HrNewEmployeePage />} />
            <Route path="hr/people/:id" element={<HrPersonPage key="person" />} />
            <Route path="hr/positions" element={<HrPositionsPage />} />
            <Route path="vacant-seats" element={<VacantSeatsPage />} />
            <Route path="hr/schedules" element={<HrSchedulesPage />} />
            <Route path="hr/holidays" element={<HrHolidaysPage />} />
            <Route path="hr/attendance" element={<AttendancePage />} />
            <Route path="hr/report" element={<AttendanceReportPage />} />
            <Route path="hr/timekeeping" element={<TimekeepingPage />} />
            <Route path="hr/leave" element={<LeaveListPage />} />
            <Route path="hr/leave/conversion" element={<VlConversionPage />} />
            <Route path="hr/documents" element={<DocumentsPage />} />
            <Route path="hr/import-export" element={<SheetsPage />} />
            <Route path="hr/reports" element={<HrReportsPage />} />
            <Route path="hr/reports/:key" element={<HrReportPage key="hr-report" />} />
            <Route path="hr/import/:kind" element={<ImportPage key="import" />} />
            <Route path="me" element={<PortalHome />} />
            <Route path="me/documents" element={<MyDocumentsPage />} />
            <Route path="me/leave" element={<MyLeavePage />} />
            <Route path="me/payslips" element={<MyPayslipsPage />} />
            <Route path="me/payslips/:month" element={<MyPayslipsPage />} />
            <Route path="hr/payroll" element={<PayrollPage />} />
            <Route path="hr/payroll/rates" element={<PayRatesPage />} />
            <Route path="hr/payroll/:month" element={<PayrollMonthPage key="month" />} />
            {/* The field (SEFMED's work in the MedRep's pages, docs/PLAN.md 22). */}
            <Route path="visits" element={<MrVisitsPage />} />
            <Route path="visits/:id" element={<MrVisitPage key="visit" />} />
            <Route path="visits/plan" element={<VisitPlanPage />} />
            <Route path="visits/calendar" element={<FieldCalendarPage />} />
            <Route path="visits/expenses" element={<MrExpensesPage />} />
            <Route path="field" element={<TodayPage />} />
            <Route path="field/numbers" element={<FieldDashboardPage />} />
            <Route path="field/team" element={<FieldTeamPage />} />
            <Route path="field/plan" element={<MrPlanPage />} />
            <Route path="field/clients" element={<MrClientsPage />} />
            <Route path="field/clients/:id" element={<MrClientPage key="client" />} />
            <Route path="field/day-report" element={<MrDayReportPage />} />
            <Route path="field/reports" element={<MrReportsPage />} />
            <Route path="field/follow-ups" element={<MrFollowUpsPage />} />
            <Route path="field/holidays" element={<MrHolidaysPage />} />
            <Route path="field/map" element={<MrMapPage />} />
            <Route path="field/live" element={<FieldLivePage />} />
            <Route path="field/report" element={<FieldReportPage />} />
            <Route path="hr/attendance/:id" element={<AttendanceMonthPage key="month" />} />
            <Route path="hr/channels" element={<AdminChannelsPage />} />
            <Route path="hr/channels/:id" element={<AdminChannelPage />} />
            {/* Its old address (the Admin panel's, until 30 Nov). */}
            <Route path="admin/channels/*" element={<Navigate to="/hr/channels" replace />} />
            <Route path="admin/data-checks" element={<AdminDataChecks />} />
            <Route path="admin/slow-screens" element={<AdminSlowScreens />} />
            <Route path="my-team" element={<MyTeamPage />} />
            <Route path="messages" element={<MessagesPage />} />
            <Route path="speed" element={<SpeedPage />} />
            <Route path="messages/:id" element={<MessagesPage />} />
            <Route path="my-team/seat/:id" element={<TeamSeatPage />} />
            <Route path="custom-report" element={<CustomReportPage />} />
            <Route path="reports" element={<Reports />} />
            <Route path="reports/new" element={<ReportMakerPage />} />
            <Route path="reports/find" element={<LookUpPage />} />
            <Route path="reports/app/:app" element={<AppReportsPage />} />
            <Route path="reports/online/business" element={<OnlineBusinessPage />} />
            <Route path="reports/saved/:id" element={<ReportMakerPage />} />
            <Route path="reports/channels" element={<ChannelsReport />} />
            <Route path="adjustments" element={<Moves key="adjust" kind="adjust" />} />
            <Route path="transfers" element={<Moves key="transfer" kind="transfer" />} />
            <Route path="inventory/pharmacies" element={<Pharmacies />} />
            <Route path="receives" element={<Moves key="receive" kind="receive" />} />
            {/* One road for buying (Aryan, 18 Nov): Purchases (vendors, purchase orders, receives,
                bills, payments, vendor credits), which hold Zoho's history too. The first purchase
                pages' few orders still open by their number. */}
            {/* The CEO's key reports, in the CRM's frame (the books' report page). */}
            <Route path="key-reports/target-sheet" element={<TargetSheetPage />} />
            <Route path="key-reports/:report" element={<KeyReportPage />} />
            <Route path="old-reports" element={<ZohoReportsPage />} />
            <Route path="old-reports/:group" element={<ZohoReportsPage />} />
            <Route path="zoho-reports" element={<Navigate to="/old-reports" replace />} />
            <Route path="zoho-reports/:group" element={<OldReportsRedirect />} />
            <Route path="purchases" element={<PurchasesBoard />} />
            <Route path="purchases/new" element={<Navigate to="/purchases/orders/new" replace />} />
            <Route path="purchases/orders" element={<PurchaseOrdersPage />} />
            <Route path="purchases/orders/new" element={<NewPurchaseOrder />} />
            <Route path="purchases/orders/:id" element={<PurchaseOrderPage />} />
            <Route path="purchases/vendors" element={<BuyingVendors />} />
            <Route path="purchases/vendors/:id" element={<BuyingVendor />} />
            <Route path="purchases/receives" element={<DocListPage key="purchase_receive" kind="purchase_receive" />} />
            <Route path="purchases/receives/:id" element={<DocPage key="purchase_receive" kind="purchase_receive" />} />
            <Route path="purchases/bills" element={<DocListPage key="bill" kind="bill" />} />
            <Route path="purchases/bills/new" element={<NewBillOrCredit key="bill" kind="bill" />} />
            <Route path="purchases/bills/:id" element={<DocPage key="bill" kind="bill" />} />
            <Route path="purchases/payments" element={<DocListPage key="vendor_payment" kind="vendor_payment" />} />
            <Route path="purchases/payments/new" element={<NewVendorPayment />} />
            <Route path="purchases/payments/:id" element={<DocPage key="vendor_payment" kind="vendor_payment" />} />
            <Route path="purchases/credits" element={<DocListPage key="vendor_credit" kind="vendor_credit" />} />
            <Route path="purchases/credits/new" element={<NewBillOrCredit key="vendor_credit" kind="vendor_credit" />} />
            <Route path="purchases/credits/:id" element={<DocPage key="vendor_credit" kind="vendor_credit" />} />
            <Route path="purchases/old" element={<Purchases />} />
            <Route path="purchases/:id" element={<Purchase />} />
            <Route path="suppliers" element={<Navigate to="/purchases/vendors" replace />} />
            <Route path="suppliers/old" element={<Suppliers />} />
            <Route path="*" element={<NotBuilt />} />
          </Route>
        </Routes>
        <AppSwitch />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
