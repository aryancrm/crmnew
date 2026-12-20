// What the API sends and takes. The web app imports these types, so the two can't drift.
// Kept in parts by area in ./api-types/ (15 Dec 2026); every screen and route still imports from here.

export * from "./api-types/core";
export * from "./api-types/inventory";
export * from "./api-types/buying";
export * from "./api-types/customers";
export * from "./api-types/overview";
export * from "./api-types/reports";
export * from "./api-types/orders";
export * from "./api-types/finance";
export * from "./api-types/dispatch";
export * from "./api-types/targets";
export * from "./api-types/online";
export * from "./api-types/conversations";
export * from "./api-types/settings";
export * from "./api-types/org";
export * from "./api-types/team";
export * from "./api-types/messages";
export * from "./api-types/speed";
export * from "./api-types/hr-time";
export * from "./api-types/hr-timekeeping";
export * from "./api-types/hr-people";
export * from "./api-types/field";
export * from "./api-types/hr-leave";
export * from "./api-types/hr-documents";
export * from "./api-types/payroll";
export * from "./api-types/returns";
export * from "./api-types/checks";
export * from "./api-types/regulatory";
export * from "./api-types/books";
export * from "./api-types/samples";
export * from "./api-types/complaints";
export * from "./api-types/sales-calls";
export * from "./api-types/account";
export * from "./api-types/ocr";
export * from "./api-types/access";
export * from "./api-types/crm";
export * from "./api-types/incentives";
export type { Role } from "./people/roles";
// ---- HR: working hours and attendance. Times are ISO; days "YYYY-MM-DD" (Manila). ----

export type { WorkSchedule } from "./hr/work-time";
export type { PayAttendance, PayLine } from "./hr/pay-rules";
// ---------------------------------------------------------------- the report maker (docs/PLAN.md 39)

export type { FieldKind as ReportFieldKind, ReportAsk, ReportCatalog, ReportColumn, ReportFilter, ReportFindHit, ReportOp, ReportResult, ReportRow, SavedReport } from "./reports/ask";
export type { WebsiteBoard, WebsiteMedicine } from "./online/catalog";
export type { BusinessOrder, BusinessPerson, BusinessPlace, BusinessWay, OnlineBusiness } from "./online/business";
export type { LineSheetKind, SheetLine } from "./inventory/line-sheet";
export type { BatchDetail } from "./inventory/batch-detail";
export type { ConsignmentPage } from "./inventory/consignment";
