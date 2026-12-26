// Create order, its state: what it keeps, what it works out, and how it places the order.
import { api } from "../../api";
import { useMe } from "../../auth";
import { NO_PROOF_REASONS } from "../../finance/no-proof";
import { medicineLabel } from "../../inventory/names";
import { hasPap } from "../../menus";
import { PAPER_ACCEPT, smaller, uploadPaper } from "../../photo";
import { choicesOf, useAppConfig } from "../../settings/app-config";
import { hqName } from "../../team/hq-name";
import { count, dayLabel, peso, timeLabel, useAction } from "../../ui";
import { nextDeliveryDay, papersAskedIn } from "../form-helps";
import { EMPTY_FILL, FILLS, type FillKey, type FillPaper } from "./customer-pick";
import { AGENCY_OF_SOURCE, type Draft, GL_SOURCES, type Line, NEED_ALIAS, PAPERS, type Relief, USUAL, centavos, typeOf, draftKey, exVat, manilaToday, needSay, plainName, poOptional, readDraft, reliefOf } from "./kit";
import { readRules } from "@2mg/api/app-settings";
import { DIVISION_BUYERS, NO_SUB_DIVISION, ORDER_SOURCES, type OrderTypeKey, PAP_DIVISIONS, PAP_PROGRAMS, PAYMENT_TERMS, REFERRAL_SOURCE, RX_DIVISIONS, divisionOf, divisionRule, isPatientType, subDivisionOfArea, termsOfLabel } from "@2mg/api/divisions";
import { lineAmount, priceText, typedPrice } from "@2mg/api/price";
import { bundleShares, forDivision, promoPrice } from "@2mg/api/promo";
import type { Catalogue, CatalogueBundle, CatalogueRow, CustomerDetail, CustomerList, DoctorHq, InventoryList, InvoiceFrom, NoProofReason, OrderAssignment, OrderDetail, OrderForList, OrderInput, OrderUsual, PaperKind, QuotationDetail } from "@2mg/api/types";
import { DEFAULT_SCHEDULE, type WorkSchedule } from "@2mg/api/work-time";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, FileCheck2 } from "lucide-react";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";

export type OrderNewProps = {
  fix?: boolean;
  /** Management changing a placed order before approving it. */
  change?: boolean;
};
/** Everything the order form keeps and works out before the medicines are loaded. */
export function useOrderForm({ fix = false, change: management = false }: OrderNewProps) {
  const me = useMe().data;
  const navigate = useNavigate();
  const queries = useQueryClient();
  const action = useAction();
  const [params] = useSearchParams();
  // Fixing an order Management sent back: the same form, filled from the order.
  const routeId = useParams().id;
  // Management changing a placed order before approving it: the same form again.
  const fixId = fix || management ? Number(routeId) || null : null;
  const fixing = useQuery({
    queryKey: ["orders", "one", fixId],
    queryFn: () => api<OrderDetail>(`/api/orders/${fixId}`),
    enabled: Boolean(fixId),
  });
  // Made from an accepted quotation (docs/PLAN.md 38): the form opens filled from it, the customer,
  // medicines, pieces, rates and terms, and the order keeps the quotation's number.
  const quotationId = fixId ? null : Number(params.get("quotation")) || null;
  const quoted = useQuery({
    queryKey: ["quotations", "one", quotationId],
    queryFn: () => api<QuotationDetail>(`/api/quotations/${quotationId}`),
    enabled: Boolean(quotationId),
  });
  const sentBack = fix ? fixing.data?.order : undefined;
  const changing = management ? fixing.data?.order : undefined;
  const [answer, setAnswer] = useState("");
  // This form's own mark: Place order pressed twice is one order (orders/placing.ts placeOnce).
  const [press] = useState(() => `${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const catalogue = useQuery({
    queryKey: ["inventory", "medicines"],
    queryFn: () => api<Catalogue>("/api/inventory/medicines"),
  });
  const stock = useQuery({
    queryKey: ["inventory", "list"],
    queryFn: () => api<InventoryList>("/api/inventory"),
  });

  const [customerId, setCustomerId] = useState<number | null>(
    Number(params.get("customer")) || null,
  );
  // Add order on a field visit (docs/PLAN.md 22): the order joins the call, then back to it.
  const visitId = fixId ? null : Number(params.get("visit")) || null;
  const [findCustomer, setFindCustomer] = useState("");
  // A team lead (or Management) places the order in one of their MedReps' names: the MedRep of
  // the customer's area unless they pick another; nobody picked = their own (an empty seat's).
  // Opened from a person's page (?for=, 28 Nov, the walk: New order on TAFT · Marwin Dy opened the
  // head's own form, his Division and no HQ): that person, when this account may order for them.
  const forPerson = fixId ? null : Number(params.get("for")) || null;
  const [medrepId, setMedrepId] = useState<number | null>(null);
  const [medrepTouched, setMedrepTouched] = useState(false);
  const forWhom = useQuery({
    queryKey: ["orders", "for", customerId],
    queryFn: () => api<OrderForList>(`/api/orders/for${customerId ? `?customerId=${customerId}` : ""}`),
    // A new order asks whose it is first, before the customer (28 Nov, Aryan's "Yes, start": the
    // lead set the customer, then scrolled down for the person, then back up to see the Division
    // and HQ follow): read at once for a lead or head. A MedRep's too, for a colleague they cover (9 Dec,
    // the old hub's rule); the Online desk's never.
    enabled:
      (Boolean(customerId) || Boolean(forPerson) || !fixId) && Boolean(me) && me?.role !== "online" && !fix,
    // The person picked stays while the customer's own MedRep is read (the list is the same), so
    // the Division and HQ don't jump back to the lead's own for a moment.
    placeholderData: (previous) => previous,
  });
  useEffect(() => {
    if (medrepTouched) return;
    if (forPerson && forWhom.data?.medreps.some((rep) => rep.id === forPerson)) setMedrepId(forPerson);
    else if (!forPerson || forWhom.data) setMedrepId(forWhom.data?.suggested ?? null);
  }, [forWhom.data, medrepTouched, forPerson]);
  const [askedCustomer, setAskedCustomer] = useState("");
  const [adding, setAdding] = useState(false);
  // The customer list opens on the Division's usual buyers; every customer is one click away.
  const [everyKind, setEveryKind] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setAskedCustomer(findCustomer.trim()), 250);
    return () => clearTimeout(timer);
  }, [findCustomer]);
  const customers = useQuery({
    queryKey: ["customers", "pick", askedCustomer],
    queryFn: () => api<CustomerList>(`/api/customers?q=${encodeURIComponent(askedCustomer)}`),
    enabled: !customerId,
  });
  const customer = useQuery({
    queryKey: ["customers", "one", customerId],
    queryFn: () => api<CustomerDetail>(`/api/customers/${customerId}`),
    enabled: Boolean(customerId),
  });
  const picked = customer.data?.customer;
  // What the customer's file still lacks for an order (12 Dec, the developer: the customer is added
  // with what is known; its order asks for the rest and puts it on the same file, never twice).
  const [fill, setFill] = useState<Record<FillKey, string>>(EMPTY_FILL);
  const [fillPapers, setFillPapers] = useState<Partial<Record<FillPaper, File>>>({});
  useEffect(() => {
    setFill(EMPTY_FILL);
    setFillPapers({});
  }, [customerId]);
  const lacks = (customer.data?.missing ?? [])
    .map((label) => FILLS.find((one) => one.label === label))
    .filter((one): one is (typeof FILLS)[number] => Boolean(one));
  const stillLacks = lacks.filter((one) =>
    one.paper ? !fillPapers[one.key as FillPaper] : !fill[one.key as FillKey]?.trim(),
  );
  // What a new order for this customer starts with (29 Nov, the walk's flow ideas): their last order's
  // payment terms, source and doctor, and this seller's own usual terms at the top of the list.
  const usual = useQuery({
    queryKey: ["orders", "usual", customerId ?? 0],
    queryFn: () => api<OrderUsual>(`/api/orders/usual${customerId ? `?customerId=${customerId}` : ""}`),
    enabled: Boolean(me) && !fixId,
    staleTime: 60_000,
  });
  const lastOrder = usual.data?.last ?? null;
  // Their senior citizen's or PWD's ID from their last such order (4 Dec, the team's feedback: an
  // existing client isn't asked for it every time): filled in again, and changed as any field.
  const reliefOnFile = usual.data?.relief ?? null;
  // The company's working days and holidays: "Date needed" starts on the next delivery day.
  const calendar = useQuery({
    queryKey: ["work-calendar"],
    queryFn: () => api<{ schedule: WorkSchedule; holidays: string[] }>("/api/hr/calendar"),
    staleTime: 60 * 60_000,
    enabled: !fixId,
  });
  // The Documents part lists only the papers the order asks for; "Another paper" opens the rest.
  const [morePapers, setMorePapers] = useState(false);
  const standing = customer.data?.standing;

  const [lines, setLines] = useState<Line[]>([]);
  const [findMedicine, setFindMedicine] = useState("");
  const [askingMedicine, setAskingMedicine] = useState(false);
  const [address, setAddress] = useState("");
  const [receiver, setReceiver] = useState("");
  const [receiverPhone, setReceiverPhone] = useState("");
  // What the picked customer filled into the receiver, so the next customer may replace it.
  const receiverFilled = useRef({ name: "", phone: "" });
  const [expectedOn, setExpectedOn] = useState("");
  const [customerPo, setCustomerPo] = useState("");
  // A bidding order: the tender whose award it delivers (one of the customer's awards with no order).
  const [tenderId, setTenderId] = useState<number | null>(null);
  // The hub's "Customer remarks": what Management reads with the order (needed, as in the hub).
  const [note, setNote] = useState("");
  // The Orders app's settings (PLAN 45): the Admin's lists, the fields asked or hidden, the rules.
  const orderSettings = useAppConfig("orders");
  const sourceChoices = choicesOf(orderSettings.data, "source", ORDER_SOURCES);
  const termChoices = choicesOf(orderSettings.data, "payment_term", PAYMENT_TERMS);
  const programChoices = choicesOf(orderSettings.data, "pap_program", PAP_PROGRAMS);
  // Where the order came from: the hub's Source list (needed). Opened from a doctor's page's "New
  // order ▾" (?source=, 29 Nov, the doctor master): the way picked there, his clinic's or a patient's
  // he sent, changed as any other choice.
  const [source, setSource] = useState(() => {
    const asked = !fix && !management ? params.get("source") : null;
    return asked && (ORDER_SOURCES as readonly string[]).includes(asked) ? asked : "";
  });
  // The hub's last step: a Confirm window, and "why are you proceeding?" when a medicine is short.
  const [confirming, setConfirming] = useState(false);
  // The "Hand to PAP" window (a guarantee-letter patient, 22 Nov).
  const [handing, setHanding] = useState(false);
  // A guarantee-letter patient handed to PAP comes with the whole form and the letter's details
  // (12 Dec, the developer): its agency, number, date and amount, the cash they add, pick up or deliver.
  const [glAgency, setGlAgency] = useState("");
  const [glDate, setGlDate] = useState("");
  const [cashAdded, setCashAdded] = useState("");
  const [fulfilment, setFulfilment] = useState<"" | "pickup" | "deliver">("");
  const [stockReason, setStockReason] = useState("");
  const [invoiceFrom, setInvoiceFrom] = useState<InvoiceFrom>("2mg");
  const [doctor, setDoctor] = useState<{ id: number; name: string } | null>(null);
  // A doctor not in the CRM yet is added right here (2 Dec: a referral needs its doctor, and a
  // new doctor could not be named, so the order could not be placed).
  const [addingDoctor, setAddingDoctor] = useState(false);
  // Where the doctor saw the patient, when he sits in more than one HQ (Aryan, 30 Nov: the HQ is the
  // base; the order counts for that HQ's person). Empty: the rule picks (yours when it is one of his,
  // else his own).
  const [doctorAreaId, setDoctorAreaId] = useState<number | null>(null);
  const doctorHqs = useQuery({
    queryKey: ["customers", doctor?.id ?? 0, "hqs"],
    queryFn: () => api<{ hqs: DoctorHq[] }>(`/api/customers/${doctor?.id}/hqs`),
    enabled: Boolean(doctor?.id),
  });
  // Another doctor starts with no pick; an order opened to fix keeps the HQ it named.
  const keptDoctorArea = useRef<{ doctor: number; area: number } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only another doctor resets the pick
  useEffect(() => {
    const kept = keptDoctorArea.current;
    setDoctorAreaId(kept && kept.doctor === doctor?.id ? kept.area : null);
  }, [doctor?.id]);
  const [findDoctor, setFindDoctor] = useState("");
  const [papers, setPapers] = useState<Partial<Record<PaperKind, File>>>({});
  // The order's type, picked first (Aryan, 19 Nov: "the MedRep knows whose order it is; pick it
  // first, as the Online case's GL, PWD and Regular, and the whole order follows it"): its papers,
  // the SC/PWD price and the PO follow it. A patient's type with a hospital or a doctor as the
  // customer is an order for one patient: its prescription and the patient's ID go with it, and
  // Management checks them as on a patient's own order.
  // Opened as a hand-over (a patient's page's "Hand to PAP": ?pap=1, 29 Nov): a guarantee letter.
  const [orderType, setOrderType] = useState<OrderTypeKey | null>(() =>
    !fix && !management && params.get("pap") === "1" ? "gl" : null,
  );
  const patientOrder = Boolean(picked && picked.kind !== "patient" && isPatientType(orderType));
  const [patientName, setPatientName] = useState("");
  // A senior citizen's or PWD's ID shown (RA 9994, RA 10754), on any order: 20% off and no VAT,
  // or a promo without VAT when lower, never both. Their OSCA / PWD ID number goes on the invoice.
  const [relief, setRelief] = useState<Relief | null>(null);
  // A guarantee letter's order may be a senior citizen's or PWD's too (12 Dec, the developer): the
  // letter is a tick, Patient or Senior / PWD stays picked beside it.
  const [glSenior, setGlSenior] = useState(false);
  const seniorOrder = orderType === "senior_pwd" || (orderType === "gl" && glSenior);
  // An advance order without its slip says why (the hub's rule): Finance reads it.
  const [noProof, setNoProof] = useState<NoProofReason | "">("");
  const [noProofNote, setNoProofNote] = useState("");
  const [noProofAsk, setNoProofAsk] = useState(false);
  const [draftNote, setDraftNote] = useState<string | null>(null);
  // The switch at the top: to Management and to Finance before Dispatch. Off unless asked, or
  // unless something is wrong on the order (then Management is locked on).
  // A field MedRep's order goes to Management by default (Management completes and approves it).
  const [askManagement, setAskManagement] = useState<boolean | null>(null);
  const toManagement = askManagement ?? me?.role === "medrep";
  const setToManagement = (on: boolean) => setAskManagement(on);
  // Who chooses whether Management and Finance check their own order (the API reads no one else's).
  const switches = me?.role === "admin";
  // The hub's Division, Sub-division and the Payment Terms agreed with the customer.
  const [division, setDivision] = useState<string | null>(null);
  const [subDivision, setSubDivision] = useState<string | null>(null);
  // The hub's Headquarter (null: the Division's own), a prescription Division's order's reason for
  // having no prescription, and a guarantee letter's programme, which is its Source (19 Nov, evening).
  const [headquarter, setHeadquarter] = useState<string | null>(null);
  const [noRxReason, setNoRxReason] = useState("");
  const [program, setProgram] = useState("");
  // The letter's number and approved amount, when it is already in (else written on the order later).
  const [glNumber, setGlNumber] = useState("");
  const [glAmount, setGlAmount] = useState("");
  const [paymentTerm, setPaymentTerm] = useState("");
  // "Next refill" (Aryan, 29 Nov, decision 17: "keep it manual, no system rhythm"): the day typed by
  // the seller, never suggested, and a note; on placing it is the customer's refill set by hand.
  const [refillOn, setRefillOn] = useState("");
  const [refillNote, setRefillNote] = useState("");
  // How the terms are given: from the list, as a number of days, or as a date to pay by.
  const [termMode, setTermMode] = useState<"list" | "__days" | "__date">("list");
  // A lead ordering in a MedRep's name books it under that MedRep's channel and area.
  const forRep = forWhom.data?.can
    ? forWhom.data.medreps.find((rep) => rep.id === medrepId)
    : undefined;
  // The order's Division starts as its person's own and may be any other (Aryan, 19 Nov, evening:
  // "universal, as the hub's: a hospital MedRep who gets a prescription order picks that Division
  // and the fields follow"); it still counts for its MedRep. Management and the Admin, ordering for
  // nobody in particular, pick one.
  const anyDivision = me ? ["management", "admin", "ceo"].includes(me.role) && !forRep : false;
  // The Divisions are the sales tracker's eight channels (Aryan, 19 Nov); a hub word (an older
  // draft's) is read as its channel.
  const ownDivisions = (
    forRep ? forRep.divisions : (me?.divisions ?? (me?.channel?.division ? [me.channel.division] : []))
  )
    .map(divisionOf)
    .filter((one): one is string => Boolean(one));
  // Their own marked; every channel one press away.
  const ownChips: readonly string[] = anyDivision ? [] : ownDivisions;
  const ownDivision = ownDivisions[0] ?? "";
  // The General part is the account's (26 Nov, the backend developer; it replaces "any other a pick
  // away"): a seller orders in their account's Divisions only; another Division's order is placed
  // from an account of that Division (Add another account, then switch). The API refuses it too.
  const lockedDivisions = !anyDivision && ownDivisions.length > 0;
  // What the account holds on the company's tree (27 Nov: "each account has its assigned Division and
  // Sub-division; one may handle several"): one shows as it is, several in a searchable list.
  const assignments =
    useQuery({
      queryKey: ["orders", "assignments", forRep?.id ?? 0],
      queryFn: () =>
        api<{ assignments: OrderAssignment[] }>(`/api/orders/assignments${forRep ? `?medrep=${forRep.id}` : ""}`),
      enabled: Boolean(me) && lockedDivisions && !fixId,
    }).data?.assignments ?? [];
  const askedDivision = divisionOf(division);
  const pickedAssignment =
    lockedDivisions && !fixId && assignments.length
      ? (assignments.find((one) => one.division === askedDivision && one.subDivision === subDivision) ??
        assignments.find((one) => one.division === askedDivision) ??
        assignments[0])
      : null;
  const pickedDivision =
    pickedAssignment?.division ??
    // An order being fixed keeps the Division it was placed in.
    ((askedDivision && (!lockedDivisions || fixId || ownDivisions.includes(askedDivision)) ? askedDivision : null) ?? ownDivision);
  // The account's own Sub-division (its team, CRR or NBD, or its place), when it has one: fixed like
  // the Division (27 Nov, the backend developer: "he is a CRR already, it should be recorded").
  const accountSub =
    pickedAssignment?.subDivision ||
    (lockedDivisions && !fixId && pickedDivision === ownDivision
      ? subDivisionOfArea(ownDivision, forRep ? forRep.area : me?.area?.name, forRep ? null : me?.title)
      : "");
  const pickedSubDivision =
    accountSub ||
    (subDivision ??
      (pickedDivision
        ? subDivisionOfArea(pickedDivision, forRep ? forRep.area : me?.area?.name, forRep ? null : me?.title)
        : ""));
  // The hub's rule for the Division (and a guarantee letter's order in its five Divisions): a fixed
  // Sub-division shows as it is, B2B's is CRR or NBD; the Headquarter starts as the Division's.
  const pap = orderType === "gl" && PAP_DIVISIONS.includes(pickedDivision);
  // A guarantee letter is picked in the Source (14 Dec, the developer: "one setup"): an agency
  // (PCSO, DSWD…) as a patient's source in a PAP Division makes it a guarantee letter's order.
  const canGl = picked?.kind === "patient" && PAP_DIVISIONS.includes(pickedDivision) && !management;
  const glSources = canGl ? sourceChoices.filter((name) => GL_SOURCES.includes(name)) : [];
  const otherSources = sourceChoices.filter((name) => !glSources.includes(name));
  function pickSource(name: string) {
    setSource(name);
    if (!canGl) return;
    if (GL_SOURCES.includes(name)) {
      if (orderType !== "gl") {
        setGlSenior(orderType === "senior_pwd");
        setOrderType("gl");
        setHeadquarter(null);
      }
      setProgram(programChoices.includes(name) ? name : "Other");
      const agency = AGENCY_OF_SOURCE[name];
      if (agency) setGlAgency(agency);
    } else if (orderType === "gl") {
      setOrderType(glSenior ? "senior_pwd" : "patient");
      setProgram("");
      setHeadquarter(null);
    }
  }
  const rule = divisionRule(pickedDivision, pap);
  // RX Business has no Sub-division, and its Headquarter is the MedRep's own HQ, filled by itself
  // (Aryan, 28 Nov: "the hierarchy is built on the Headquarters"; PLAN 31): TAFT for Marwin.
  const noSub = NO_SUB_DIVISION.includes(pickedDivision);
  const sentSub = noSub
    ? ""
    : (rule?.sub ??
      (rule?.subOptions ? (rule.subOptions.includes(pickedSubDivision) ? pickedSubDivision : "") : pickedSubDivision));
  const ownArea = forRep ? forRep.area : (me?.area?.name ?? null);
  const ownHq = rule?.ownHq && ownArea ? hqName(ownArea, forRep ? forRep.name : (me?.name ?? null)) : null;
  const shownHq = ownHq ?? headquarter ?? rule?.hq ?? "";
  // The doctor's HQ, when the order names a doctor (not on the Online desk's, which keeps its own):
  // the one he sits in, or the one picked where he saw the patient.
  const doctorHqList = doctor && me?.role !== "online" ? (doctorHqs.data?.hqs ?? []) : [];
  const doctorHqPicked =
    doctorHqList.length === 1 ? doctorHqList[0] : doctorHqList.find((one) => one.areaId === doctorAreaId);
  const doctorHqShown = doctorHqPicked
    ? `${doctorHqPicked.hq} · ${doctorHqPicked.holder ?? "vacant"} · the doctor's`
    : doctorHqList.length > 1
      ? "The doctor's: pick where he saw the patient"
      : null;
  // A prescription Division's order (RX Business, MD Telesales) carries the prescription, or says why.
  const rxDivision = RX_DIVISIONS.includes(pickedDivision);
  /** Another Division (or type) picked: its own Sub-division and Headquarter, as the hub does. */
  const divisionPicked = (name: string) => {
    setDivision(name);
    setSubDivision(name === ownDivision ? null : "");
    setHeadquarter(null);
    if (orderType === "gl" && !PAP_DIVISIONS.includes(name)) setOrderType(null);
  };
  // A customer picked: the order type follows their kind (12 Dec). A patient starts as Patient; a
  // business picks With their PO or No PO. An order being fixed or approved keeps its own.
  // Since 15 Dec it is set by the kind, never picked: a hospital's or a government's is With their PO,
  // any other business's No PO; a patient's stays Patient, Senior / PWD or a guarantee letter.
  useEffect(() => {
    if (!picked || fixId || management) return;
    if (picked.kind === "patient") {
      if (!isPatientType(orderType)) {
        setOrderType("patient");
        setRelief(null);
        setProgram("");
      }
    } else if (poOptional(picked.kind) && (orderType === "po" || orderType === "no_po")) {
      // A doctor's order keeps the tick: with their PO or without.
    } else if (orderType !== typeOf(picked.kind)) {
      setOrderType(typeOf(picked.kind));
      setRelief(null);
      setProgram("");
    }
  }, [picked?.id, picked?.kind, orderType]);
  // The customers shown: the Division's usual buyers, unless every customer is asked for.
  const divisionKinds = DIVISION_BUYERS[pickedDivision] ?? null;
  // A business's order type never lists patients (19 Nov).
  const allCustomerRows = customers.data?.rows ?? [];
  const kindRows =
    divisionKinds && !everyKind
      ? allCustomerRows.filter((row) => divisionKinds.includes(row.kind))
      : allCustomerRows;
  const otherKinds = allCustomerRows.length - kindRows.length;
  // Finance checks every order unless Management switches it off (Aryan, 17 Nov).
  const [toFinance, setToFinance] = useState(true);
  const doctors = useQuery({
    queryKey: ["customers", "doctors", findDoctor.trim()],
    queryFn: () =>
      api<CustomerList>(`/api/customers?kind=doctor&q=${encodeURIComponent(findDoctor.trim())}`),
    enabled: !doctor && findDoctor.trim().length >= 1,
  });
  // Whether this seller may add a doctor, and the kinds the add window knows.
  const doctorBook = useQuery({
    queryKey: ["customers", "doctors", "can-add"],
    queryFn: () => api<CustomerList>(`/api/customers?kind=doctor`),
    enabled: !doctor,
    staleTime: 5 * 60_000,
  });
  const canAddDoctor = Boolean(
    doctorBook.data?.can.add && doctorBook.data.kinds.some((entry) => entry.key === "doctor"),
  );

  // An order placed at a visit to a doctor names that doctor (Aryan, 23 Nov: the order is made
  // right there on the call): if the buyer is then changed to the doctor's patient, the doctor stays.
  const doctorFromVisit = useRef(false);
  useEffect(() => {
    if (!visitId || doctorFromVisit.current || !picked) return;
    doctorFromVisit.current = true;
    if (picked.kind === "doctor") setDoctor((now) => now ?? { id: picked.id, name: picked.name });
  }, [visitId, picked]);

  // A draft saved on this device comes back when the form is opened again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only once, when the person is known
  useEffect(() => {
    // Not on an order started for one person either (28 Nov): a saved draft is someone else's order;
    // nor on one started for a doctor's patient (?doctor=, the doctor master's "A patient he sent").
    if (!me || params.get("customer") || params.get("doctor") || params.get("quotation") || forPerson || fix) return;
    draftReady.current = true;
    const draft = readDraft(me.id);
    if (!draft) return;
    setCustomerId(draft.customerId);
    setLines(draft.lines);
    setReceiver(draft.receiver);
    setReceiverPhone(draft.receiverPhone);
    setExpectedOn(draft.expectedOn);
    setCustomerPo(draft.customerPo);
    setNote(draft.note);
    if (draft.division !== undefined) setDivision(draft.division);
    if (draft.subDivision !== undefined) setSubDivision(draft.subDivision);
    if (draft.headquarter !== undefined) setHeadquarter(draft.headquarter);
    if (draft.paymentTerm !== undefined) {
      setPaymentTerm(draft.paymentTerm);
      if (draft.paymentTerm.startsWith("Pays by ")) setTermMode("__date");
      else if (/^\d+ days$/.test(draft.paymentTerm) && !PAYMENT_TERMS.includes(draft.paymentTerm as (typeof PAYMENT_TERMS)[number]))
        setTermMode("__days");
    }
    if (draft.source !== undefined) setSource(draft.source);
    if (draft.orderType !== undefined) setOrderType(draft.orderType);
    if (draft.glSenior !== undefined) setGlSenior(draft.glSenior);
    if (draft.program !== undefined) setProgram(draft.program);
    if (draft.glAgency !== undefined) setGlAgency(draft.glAgency);
    if (draft.glNumber !== undefined) setGlNumber(draft.glNumber);
    if (draft.glDate !== undefined) setGlDate(draft.glDate);
    if (draft.glAmount !== undefined) setGlAmount(draft.glAmount);
    if (draft.cashAdded !== undefined) setCashAdded(draft.cashAdded);
    if (draft.fulfilment !== undefined) setFulfilment(draft.fulfilment);
    if (draft.relief !== undefined) setRelief(draft.relief);
    setInvoiceFrom(draft.invoiceFrom);
    setDoctor(draft.doctor);
    restoredAddress.current = draft.address;
    setDraftNote(
      `Draft from ${timeLabel(draft.savedAt)} brought back. Photos aren't kept in a draft.`,
    );
  }, [me?.id]);
  const restoredAddress = useRef<string | null>(null);
  // Saved by itself a moment after each change (12 Dec, the developer: a lost connection or a
  // reload loses nothing), once any draft has come back; never on an order being fixed or one
  // started for someone else. Only this browser: nothing is sent to the server.
  const draftReady = useRef(false);
  const filled = useRef(false);
  useEffect(() => {
    const data = fixing.data;
    if (!data || filled.current) return;
    filled.current = true;
    const { order, items } = data;
    setCustomerId(order.customerId);
    setLines(
      items.map((item, index) => ({
        key: index + 1,
        medicineId: item.medicineId,
        priceKind: item.priceKind,
        qty: item.qty,
        // A bundle's line keeps its bundle: its price is the set's share, not typed (12 Dec).
        lower: !item.free && !item.relief && !item.bundleId && item.unitPrice !== item.listPrice,
        given:
          !item.free && !item.relief && !item.bundleId && item.unitPrice !== item.listPrice
            ? priceText(item.unitPrice)
            : "",
        reason: item.relief || item.bundleId ? "" : (item.reason ?? ""),
        free: item.free,
        ...(item.relief ? { kept: item.unitPrice } : {}),
        ...(item.bundleId ? { bundleId: item.bundleId } : {}),
      })),
    );
    setRelief(
      order.relief
        ? { kind: order.relief.kind, idNo: order.relief.idNo ?? "", name: order.relief.name ?? "" }
        : null,
    );
    restoredAddress.current = order.deliveryAddress ?? "";
    setReceiver(order.receiver ?? "");
    setReceiverPhone(order.receiverPhone ?? "");
    setExpectedOn(order.expectedOn && order.expectedOn >= manilaToday() ? order.expectedOn : "");
    setCustomerPo(order.customerPo ?? "");
    setNote(order.note ?? "");
    setInvoiceFrom(order.invoiceFrom);
    keptDoctorArea.current = order.doctorId && order.doctorAreaId ? { doctor: order.doctorId, area: order.doctorAreaId } : null;
    setDoctor(order.doctorId && order.doctor ? { id: order.doctorId, name: order.doctor } : null);
    if (order.division) setDivision(order.division);
    if (order.subDivision) setSubDivision(order.subDivision);
    setPaymentTerm(order.paymentTerm ?? "");
    setTermMode(
      order.paymentTerm?.startsWith("Pays by ")
        ? "__date"
        : order.paymentTerm && /^\d+ days$/.test(order.paymentTerm) && !PAYMENT_TERMS.includes(order.paymentTerm as (typeof PAYMENT_TERMS)[number])
          ? "__days"
          : "list",
    );
    setSource(order.source ?? "");
    setHeadquarter(order.headquarter ?? null);
    setNoRxReason(order.noRxReason ?? "");
    if ((PAP_PROGRAMS as readonly string[]).includes(order.source ?? "")) setProgram(order.source ?? "");
    setStockReason(order.stockReason ?? "");
    // An order placed before types: worked out from what it carries.
    setOrderType(
      order.type ??
        (order.relief
          ? "senior_pwd"
          : order.customerKind === "patient" || order.patientOrder
            ? "patient"
            : order.customerPo
              ? "po"
              : "no_po"),
    );
    setGlSenior(order.type === "gl" && Boolean(order.relief));
    setPatientName(order.patientName ?? "");
    // Cash on delivery's "on payment terms" is what the form fills by itself now: left to it, so the
    // fix form says "Not needed · pays on delivery" as the new form does (29 Nov).
    setNoProof(order.noProofReason === "on_terms" && order.paymentTerms === "cod" ? "" : (order.noProofReason ?? ""));
    setNoProofNote(order.noProofNote === "Pays on delivery" ? "" : (order.noProofNote ?? ""));
  }, [fixing.data]);

  // The quotation's newest version fills the form once, when it and the price list are read. A
  // rate that isn't today's list price stays as quoted, with its reason (the quotation's own, or
  // "As quoted"), so the order's rates are the ones the customer accepted.
  const fromQuotation = useRef(false);
  useEffect(() => {
    const data = quoted.data;
    const current = data?.versions[0];
    if (!data || !current || !catalogue.data || fromQuotation.current) return;
    fromQuotation.current = true;
    const prices = new Map(catalogue.data.rows.map((row) => [row.id, row.prices as Record<string, number | undefined>]));
    setCustomerId(data.quotation.customerId);
    setLines(
      current.lines.map((line, index) => {
        const today = prices.get(line.medicineId)?.[line.priceKind];
        const lower = !line.free && (line.unitPrice !== line.listPrice || (today !== undefined && today !== line.unitPrice));
        return {
          key: index + 1,
          medicineId: line.medicineId,
          priceKind: line.priceKind,
          qty: line.qty,
          lower,
          given: lower ? priceText(line.unitPrice) : "",
          reason: line.free ? (line.reason ?? "Free") : lower ? line.reason || `As quoted on ${data.quotation.code}` : "",
          free: line.free,
        };
      }),
    );
    if (data.quotation.customerPo) setCustomerPo(data.quotation.customerPo);
    if (data.quotation.customerPo || data.files.some((file) => file.kind === "po")) setOrderType("po");
    if (current.paymentTerm) {
      setPaymentTerm(current.paymentTerm);
      setTermMode(
        current.paymentTerm.startsWith("Pays by ")
          ? "__date"
          : /^\d+ days$/.test(current.paymentTerm) && !PAYMENT_TERMS.includes(current.paymentTerm as (typeof PAYMENT_TERMS)[number])
            ? "__days"
            : "list",
      );
    }
    if (current.deliveryAddress) restoredAddress.current = current.deliveryAddress;
    if (current.note) setNote(current.note);
  }, [quoted.data, catalogue.data]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: saved when any of the form's own values change
  useEffect(() => {
    if (fixId || management) return;
    const timer = window.setTimeout(saveDraft, 700);
    return () => window.clearTimeout(timer);
  }, [customerId, lines, address, receiver, receiverPhone, expectedOn, customerPo, note, invoiceFrom, doctor, pickedDivision, pickedSubDivision, headquarter, paymentTerm, source, orderType, glSenior, program, glAgency, glNumber, glDate, glAmount, cashAdded, fulfilment, relief]);
  function saveDraft() {
    if (!me || !draftReady.current) return;
    if (!customerId && !lines.length) return;
    const draft: Draft = {
      savedAt: new Date().toISOString(),
      customerId,
      lines,
      address,
      receiver,
      receiverPhone,
      expectedOn,
      customerPo,
      note,
      invoiceFrom,
      doctor,
      division: pickedDivision,
      subDivision: pickedSubDivision,
      headquarter,
      paymentTerm,
      source,
      orderType,
      glSenior,
      program,
      glAgency,
      glNumber,
      glDate,
      glAmount,
      cashAdded,
      fulfilment,
      relief,
    };
    try {
      localStorage.setItem(draftKey(me.id), JSON.stringify(draft));
      setDraftNote(`Saved on this device at ${timeLabel(draft.savedAt)}. Photos aren't kept in a draft.`);
    } catch {
      setDraftNote("This device couldn't keep the draft.");
    }
  }
  function discardDraft() {
    if (me) localStorage.removeItem(draftKey(me.id));
    setDraftNote(null);
    setCustomerId(null);
    setLines([]);
    setAddress("");
    setReceiver("");
    setReceiverPhone("");
    setExpectedOn("");
    setCustomerPo("");
    setNote("");
    setSource("");
    setInvoiceFrom("2mg");
    setDoctor(null);
    setPapers({});
    // A fresh form fills again from the next customer's last order and the next delivery day.
    autoFilled.current = { customer: null, paymentTerm: "", source: "", doctorId: null };
    setFilledFrom(null);
    dateFilled.current = false;
  }
  // The delivery address starts as the customer's own (or the draft's).
  useEffect(() => {
    if (!picked) return;
    setAddress(
      restoredAddress.current ??
        // Their own delivery address when they keep one (12 Dec), else their address.
        (picked.deliveryAddress ||
        (picked.address &&
        picked.city &&
        picked.address.toLowerCase().endsWith(picked.city.toLowerCase())
          ? picked.address
          : [picked.address, picked.city].filter(Boolean).join(", "))),
    );
    restoredAddress.current = null;
    // Who receives it comes from the customer too (12 Dec, the developer): a business's person to
    // call, else the customer, and their number. What someone typed over it stays; what the last
    // customer filled in gives way to this one's.
    const name = picked.contactName || picked.name || "";
    const phone = picked.contactPhone || picked.phone || "";
    const was = receiverFilled.current;
    setReceiver((now) => (!now || now === was.name ? name : now));
    setReceiverPhone((now) => (!now || now === was.phone ? phone : now));
    receiverFilled.current = { name, phone };
    // No proof of payment is asked by the order's own terms now, not the customer's file (29 Nov,
    // the walk): see `proofReason` below.
  }, [picked]);

  // The doctor who sent the patient, when the page that opened the form knows him (a patient's
  // page's "Hand to PAP": ?doctor=<id>, 29 Nov): read by his record, filled in over the last
  // order's doctor.
  const doctorParam = fix || management ? null : Number(params.get("doctor")) || null;
  const askedDoctor = useQuery({
    queryKey: ["customers", "one", doctorParam],
    queryFn: () => api<CustomerDetail>(`/api/customers/${doctorParam}`),
    enabled: Boolean(doctorParam),
  });
  const doctorFromParam = useRef(false);
  useEffect(() => {
    if (doctorFromParam.current || !askedDoctor.data) return;
    doctorFromParam.current = true;
    const one = askedDoctor.data.customer;
    if (one.kind === "doctor") setDoctor({ id: one.id, name: one.name });
  }, [askedDoctor.data]);

  // The customer's last order fills what the form would ask again (29 Nov, the walk's flow ideas:
  // about six presses an order): its payment terms, its source and the doctor named on it, each
  // only where nothing is chosen yet, and each one changed as any other choice. Picking another
  // customer fills from theirs, over what the first one's filled and nobody changed.
  const autoFilled = useRef<{ customer: number | null; paymentTerm: string; source: string; doctorId: number | null }>({
    customer: null,
    paymentTerm: "",
    source: "",
    doctorId: null,
  });
  const [filledFrom, setFilledFrom] = useState<{ code: string; on: string; what: string[] } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once each customer's last order is read
  useEffect(() => {
    if (fixId || management || !picked || !usual.data || usual.isFetching) return;
    if (autoFilled.current.customer === picked.id) return;
    const before = autoFilled.current;
    const last = usual.data.last;
    const free = <T,>(now: T, auto: T, empty: T) => now === empty || (before.customer !== null && now === auto);
    const what: string[] = [];
    const next = { customer: picked.id, paymentTerm: "", source: "", doctorId: null as number | null };
    if (last?.paymentTerm && free(paymentTerm, before.paymentTerm, "")) {
      setPaymentTerm(last.paymentTerm);
      setTermMode(
        last.paymentTerm.startsWith("Pays by ")
          ? "__date"
          : /^\d+ days$/.test(last.paymentTerm) && !PAYMENT_TERMS.includes(last.paymentTerm as (typeof PAYMENT_TERMS)[number])
            ? "__days"
            : "list",
      );
      next.paymentTerm = last.paymentTerm;
      what.push("payment terms");
    } else if (!last && before.customer !== null && paymentTerm === before.paymentTerm && before.paymentTerm) {
      setPaymentTerm("");
      setTermMode("list");
    }
    // Not on an order from a visit: how a visit's order starts (dispense or not) waits for Aryan.
    if (!visitId && last?.source && sourceChoices.includes(last.source) && free(source, before.source, "")) {
      setSource(last.source);
      next.source = last.source;
      what.push("source");
    }
    // The doctor who sent the patient (a referral), never the doctor buying for himself.
    if (last?.doctor && !doctorParam && picked.kind !== "doctor" && free(doctor?.id ?? null, before.doctorId, null)) {
      setDoctor(last.doctor);
      next.doctorId = last.doctor.id;
      what.push("doctor");
    }
    autoFilled.current = next;
    setFilledFrom(last && what.length ? { code: last.code, on: last.placedOn, what } : null);
  }, [picked?.id, usual.data, usual.isFetching]);

  // On picking a customer (12 Dec, the developer): what they still owe is said before anything
  // else, and someone who ordered before may have their last order filled in whole (its medicines,
  // address, receiver and the rest) or start a new one.
  const [asking, setAsking] = useState<number | null>(null);
  const askedFor = useRef<number | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once each customer's last order is read
  useEffect(() => {
    if (fixId || management || quotationId || !picked || !usual.data || usual.isFetching) return;
    if (askedFor.current === picked.id) return;
    askedFor.current = picked.id;
    const repeatable = Boolean(usual.data.last?.items.length) && lines.length === 0;
    if (picked.owed > 0 || repeatable) setAsking(picked.id);
  }, [picked?.id, usual.data, usual.isFetching]);
  function repeatLast() {
    const last = usual.data?.last;
    if (!last) return;
    setLines(
      last.items.flatMap((item, at) => {
        const row = byId.get(item.medicineId);
        if (!row) return [];
        const kinds = pricesOf(row).map((price) => price.kind);
        return [
          {
            key: at + 1,
            medicineId: row.id,
            priceKind: kinds.includes(item.priceKind) ? item.priceKind : (kinds[0] ?? ""),
            qty: item.qty,
            lower: false,
            given: "",
            reason: "",
            beforeBuyer: false,
          },
        ];
      }),
    );
    if (last.deliveryAddress) setAddress(last.deliveryAddress);
    if (last.receiver) setReceiver(last.receiver);
    if (last.receiverPhone) setReceiverPhone(last.receiverPhone);
    if (last.note) setNote(last.note);
    if (last.type) setOrderType(last.type as OrderTypeKey);
  }

  // A Senior / PWD order for someone whose ID is on an earlier order: it comes filled in (4 Dec, the
  // team's feedback), the law's price on the lines as when Senior or PWD is pressed.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once the type and their ID are known
  useEffect(() => {
    if (fixId || management || !picked || !seniorOrder || relief || !reliefOnFile) return;
    setRelief({ kind: reliefOnFile.kind, idNo: reliefOnFile.idNo, name: reliefOnFile.name || (picked.kind === "patient" ? picked.name : patientName) });
    setLines((all) => all.map((line) => (line.free ? line : { ...line, lower: false, given: "", reason: "" })));
  }, [orderType, picked?.id, reliefOnFile?.idNo]);

  // From a patient's page's "Hand to PAP" (?pap=1): the hand-over window opens by itself, the
  // patient filled in, once they are read (29 Nov; the card's button stays for a second try). Who
  // hands over is as `handsToPap` below says (before the page's early returns, as hooks must be).
  const papAsked = useRef(params.get("pap") === "1");
  useEffect(() => {
    if (!papAsked.current || !picked || orderType !== "gl" || fix || management) return;
    if (!me || !["medrep", "team_lead", "manager", "online"].includes(me.role) || me.channel?.code === "PAP") return;
    // After their last order is read, so the doctor who sent them comes filled in too (and the
    // doctor the page named, when it named one).
    if (!usual.isFetched && !usual.isError) return;
    if (doctorParam && !askedDoctor.isFetched && !askedDoctor.isError) return;
    // The whole form is filled first now (12 Dec): the window opens on "Hand to PAP".
    papAsked.current = false;
  }, [picked, orderType, me, fix, management, usual.isFetched, usual.isError, doctorParam, askedDoctor.isFetched, askedDoctor.isError]);

  // "Date needed" starts on the next delivery day (29 Nov, the walk's flow ideas); changed as before.
  const dateFilled = useRef(false);
  useEffect(() => {
    if (fixId || management || dateFilled.current || expectedOn) return;
    if (!calendar.data && !calendar.isError) return;
    dateFilled.current = true;
    setExpectedOn(
      nextDeliveryDay(manilaToday(), calendar.data?.schedule ?? DEFAULT_SCHEDULE, new Set(calendar.data?.holidays ?? [])),
    );
  }, [calendar.data, calendar.isError, expectedOn, fixId, management]);

  const medicines = catalogue.data?.rows ?? [];
  const byId = useMemo(() => new Map(medicines.map((row) => [row.id, row])), [medicines]);
  const stockOf = (id: number) => stock.data?.medicines.find((row) => row.id === id);
  // A patient buys (their own order, or one for one patient through a hospital or a doctor): the
  // patient's price, or "Other price" with its reason (Aryan, 29 Nov, decision 11: "why say the
  // distributor price separately? We give the patient some other price: it goes in Other price, and
  // only there a reason must be written"). The Distributor, Doctor, Hospital and Drugstore prices
  // aren't offered; the patients' offers and a running promo stay. The API keeps the same rule.
  const patientPrices = isPatientType(orderType) || picked?.kind === "patient" || patientOrder;
  /** Whose prices and offers the lines take: the patient's on a patient's order. */
  const buyerKind: string | null = patientPrices ? "patient" : (picked?.kind ?? null);
  /** The offer running for this buyer on a medicine: one for their kind first, else every
   *  buyer's (the server picks the same). */
  // Only Finance's promos given to this order's Division, or to every Division (12 Dec).
  const offerOf = (row: CatalogueRow) => {
    const here = (row.offers ?? []).filter((one) => forDivision(one.divisions, pickedDivision));
    return here.find((one) => buyerKind && one.buyerKind === buyerKind) ?? here.find((one) => one.buyerKind === null) ?? null;
  };
  /** The buyer's own price of a medicine: what a % or ₱ off promo and a bundle's share start from. */
  const ownPriceOf = (row: CatalogueRow) => {
    const kind = patientPrices ? "patient" : picked ? USUAL[picked.kind] : (divisionKinds?.[0] ?? "patient");
    return (row.prices as Record<string, number | undefined>)[kind] ?? row.prices.patient;
  };
  const pricesOf = (row: CatalogueRow) => {
    const usual = patientPrices ? "patient" : picked ? USUAL[picked.kind] : "";
    const offer = offerOf(row);
    const options = [
      // An offer's own price (the Christmas offers' "customer pays") comes first.
      ...(offer && promoPrice(offer, ownPriceOf(row)) !== null
        ? [{ kind: "offer", label: offer.name, amount: promoPrice(offer, ownPriceOf(row)) as number }]
        : []),
      ...(catalogue.data?.buyerTypes ?? [])
        .filter(
          (type) =>
            row.prices[type.key] !== undefined &&
            (!patientPrices || type.key === "patient") &&
            // Only the Division's own prices (12 Dec: teams don't share pricing), and the customer's own kind.
            (!divisionKinds || divisionKinds.includes(type.key) || type.key === usual),
        )
        .map((type) => ({
          kind: type.key as string,
          label: type.label,
          amount: row.prices[type.key] as number,
        })),
      ...(row.promo
        ? [
            {
              kind: "promo",
              label: `Promo to ${dayLabel(row.promo.endsOn)}`,
              amount: row.promo.amount,
            },
          ]
        : []),
    ];
    // The customer's own kind of price first, then the promo, then the rest.
    return options.sort(
      (a, b) =>
        Number(b.kind === "offer") - Number(a.kind === "offer") ||
        Number(b.kind === usual) - Number(a.kind === usual) ||
        Number(b.kind === "promo") - Number(a.kind === "promo"),
    );
  };
  const listOf = (line: Line) => {
    if (line.priceKind === "bundle") return bundleEach(line);
    const row = byId.get(line.medicineId);
    return row ? (pricesOf(row).find((option) => option.kind === line.priceKind)?.amount ?? 0) : 0;
  };
  // Finance's bundles running for this Division (12 Dec), and a bundle line's share of the set's
  // price, worked out as the server does (orders/promo-price.ts).
  const bundlesHere = (catalogue.data?.bundles ?? []).filter((bundle) => forDivision(bundle.divisions, pickedDivision));
  const bundleEach = (line: Line) => {
    const bundle = catalogue.data?.bundles.find((one) => one.id === line.bundleId);
    if (!bundle) return 0;
    const shares = bundleShares(
      bundle.price,
      bundle.items.map((item) => {
        const row = byId.get(item.medicineId);
        return (row ? (ownPriceOf(row) ?? 0) : 0) * item.qty;
      }),
    );
    const at = bundle.items.findIndex((item) => item.medicineId === line.medicineId);
    const item = bundle.items[at];
    return item ? Math.round(((shares[at] ?? 0) / item.qty) * 10_000) / 10_000 : 0;
  };
  /** Adds a bundle: its medicines, one set, in place of any line of them already on the order. */
  function addBundle(bundle: CatalogueBundle) {
    setLines((all) => {
      const kept = all.filter((line) => !bundle.items.some((item) => item.medicineId === line.medicineId));
      let key = Math.max(0, ...all.map((line) => line.key));
      return [
        ...kept,
        ...bundle.items.map((item) => ({
          key: ++key,
          medicineId: item.medicineId,
          priceKind: "bundle",
          qty: item.qty,
          lower: false,
          given: "",
          reason: "",
          bundleId: bundle.id,
        })),
      ];
    });
  }
  /** A bundle's sets on the order: one more or one less, for all its medicines together. */
  function bundleSets(line: Line, more: boolean) {
    const bundle = catalogue.data?.bundles.find((one) => one.id === line.bundleId);
    const item = bundle?.items.find((one) => one.medicineId === line.medicineId);
    if (!bundle || !item) return;
    const sets = Math.max(1, Math.round(line.qty / item.qty) + (more ? 1 : -1));
    setLines((all) =>
      all.map((one) => {
        const part = one.bundleId === bundle.id ? bundle.items.find((it) => it.medicineId === one.medicineId) : undefined;
        return part ? { ...one, qty: part.qty * sets } : one;
      }),
    );
  }
  // A line at a price no longer offered (the order became a patient's after its medicines were
  // added): it moves to the first one offered, the patient's price (29 Nov, decision 11).
  // biome-ignore lint/correctness/useExhaustiveDependencies: when whose prices they are changes
  useEffect(() => {
    if (!catalogue.data) return;
    setLines((all) => {
      let moved = false;
      const now = all.map((line) => {
        const row = byId.get(line.medicineId);
        const options = row ? pricesOf(row) : [];
        if (line.priceKind === "bundle" || !row || !options.length || options.some((option) => option.kind === line.priceKind)) return line;
        moved = true;
        return { ...line, priceKind: options[0]?.kind ?? line.priceKind };
      });
      return moved ? now : all;
    });
  }, [patientPrices, buyerKind, catalogue.data, lines.length]);
  // Each medicine starts at the customer's own kind of price (12 Dec, the developer: "a doctor, it
  // must be the doctor price"): picking or changing the customer moves every line to theirs, unless
  // a price was picked or typed for it by hand. The list stays open to pick another.
  const buyerBefore = useRef<string | null | undefined>(undefined);
  // biome-ignore lint/correctness/useExhaustiveDependencies: when whose prices they are changes
  useEffect(() => {
    if (!catalogue.data) return;
    const was = buyerBefore.current;
    buyerBefore.current = buyerKind;
    if (was === undefined || was === buyerKind || !buyerKind || fixId || management) return;
    setLines((all) =>
      all.map((line) => {
        if (line.priceKind === "bundle" || line.free || line.lower || line.pricePicked) return { ...line, beforeBuyer: false };
        const row = byId.get(line.medicineId);
        const first = row ? pricesOf(row)[0] : undefined;
        return first ? { ...line, priceKind: first.kind, beforeBuyer: false } : line;
      }),
    );
  }, [buyerKind, catalogue.data]);
  // Any order whose buyer shows a senior citizen's or PWD's ID takes their price (Aryan, 17 Nov).
  const withRelief = Boolean(relief);
  // An SC/PWD line: the lowest of the law's price (the patient price less VAT and 20%), a promo
  // without VAT, or the price it keeps.
  const reliefBase = (line: Line) => byId.get(line.medicineId)?.prices.patient ?? listOf(line);
  const reliefEach = (line: Line) => {
    const row = byId.get(line.medicineId);
    if (!row) return 0;
    const options = [reliefOf(reliefBase(line), row.vat)];
    if (row.promo) options.push(exVat(row.promo.amount, row.vat));
    if (line.kept !== undefined) options.push(line.kept);
    return Math.min(...options);
  };
  /** The free pieces an offer adds to a paid line, worked out as the server does (Buy X Take Y:
   *  Y for every X bought); none with an SC/PWD price (the law: never both). */
  const offerTakes = (medicineId: number) => {
    const row = byId.get(medicineId);
    const offer = row ? offerOf(row) : null;
    return offer && offer.take > 0 && !withRelief ? offer : null;
  };
  const offerFree = (line: Line) => {
    const offer = line.free ? null : offerTakes(line.medicineId);
    return offer ? Math.floor(line.qty / offer.buy) * offer.take : 0;
  };
  const eachOf = (line: Line) =>
    line.free
      ? 0
      : withRelief
        ? reliefEach(line)
        : line.lower && line.given.trim()
          ? typedPrice(line.given)
          : listOf(line);
  const change = (key: number, changes: Partial<Line>) =>
    setLines((all) => all.map((line) => (line.key === key ? { ...line, ...changes } : line)));

  function addMedicine(row: CatalogueRow) {
    const first = pricesOf(row)[0];
    setLines((all) => [
      ...all,
      {
        key: Math.max(0, ...all.map((line) => line.key)) + 1,
        medicineId: row.id,
        priceKind: first?.kind ?? "",
        qty: row.packSize,
        lower: false,
        given: "",
        reason: "",
        beforeBuyer: !buyerKind,
      },
    ]);
    setFindMedicine("");
  }

  // A guarantee-letter patient's file carries his letter's terms: his own plain order starts on cash
  // on delivery (29 Nov, Aryan's answers), as the API places it.
  const letterPatient = usual.data?.letter != null && orderType !== "gl" && !fixId && !management;
  // How this order is paid, as its payment terms say (picked, or else the customer's file).
  const orderTerms: "advance" | "cod" | "days" | null = paymentTerm.trim()
    ? termsOfLabel(paymentTerm).terms
    : letterPatient
      ? "cod"
      : (picked?.paymentTerms ?? null);
  const listTotal = lines.reduce((sum, line) => sum + lineAmount(line.qty, listOf(line)), 0);
  const total = lines.reduce((sum, line) => sum + lineAmount(line.qty, eachOf(line)), 0);
  const warnings: string[] = [];
  for (const line of lines) {
    const row = byId.get(line.medicineId);
    if (!row) continue;
    const name = medicineLabel(row.name, row.strength);
    if (line.free)
      warnings.push(`${name} × ${count(line.qty)} given free (${line.reason.trim() || "promo"})`);
    if (line.qty > row.free)
      warnings.push(
        `${name} is short by ${count(line.qty - row.free)}${row.promised ? ` (${count(row.promised)} of the shelf already promised to other orders)` : ""}`,
      );
    if (!withRelief && line.lower && eachOf(line) < listOf(line))
      warnings.push(`${name} is ${peso(listOf(line) - eachOf(line))} below the price, each`);
    if (!withRelief && line.lower && eachOf(line) > listOf(line))
      warnings.push(`${name} is ${peso(eachOf(line) - listOf(line))} above the price, each`);
  }
  if (withRelief)
    warnings.push(
      `${relief?.kind === "pwd" ? "PWD" : "Senior citizen"} discount: 20% off and no VAT (or a promo, never both)`,
    );
  if (picked?.review === "to_review")
    warnings.push("This customer is new: Management hasn't checked its details yet");
  if (picked?.licenceState === "expired") warnings.push("The customer's licence has expired");
  // The order's own terms (picked on the form, else the customer's file), not only the file (29 Nov,
  // the walk: with cash on delivery picked, the review said "this customer pays in advance").
  if (orderTerms === "advance" && !papers.payment_proof)
    warnings.push("No proof of payment yet, and this order is paid in advance");
  // What sends it to Management whatever the switch says (short stock is Dispatch's).
  const checkReasons = warnings.filter(
    (warning) =>
      !warning.includes(" is short by ") &&
      (toFinance ? !warning.startsWith("No proof of payment") : true),
  );

  // The "what is left" marks (13 Dec): kept above the early returns, as hooks must be.
  const formRef = useRef<HTMLFormElement>(null);
  const [tried, setTried] = useState(false);
  const [unplaced, setUnplaced] = useState<string[]>([]);
  const [marked, setMarked] = useState(0);
  // Once tried, the marks follow what is typed: a field filled loses its red.
  // markMissing is worked out once the medicines are in (orderView); the page hands it here.
  const marking = useRef<() => unknown>(() => null);
  useEffect(() => {
    if (tried) marking.current();
  });
  return { fix, management, me, navigate, queries, action, params, routeId, fixId, fixing, quotationId, quoted, sentBack, changing, press, answer, setAnswer, catalogue, stock, customerId, setCustomerId, visitId, findCustomer, setFindCustomer, forPerson, medrepId, setMedrepId, medrepTouched, setMedrepTouched, forWhom, askedCustomer, setAskedCustomer, adding, setAdding, everyKind, setEveryKind, customers, customer, picked, fill, setFill, fillPapers, setFillPapers, lacks, stillLacks, usual, lastOrder, reliefOnFile, calendar, morePapers, setMorePapers, standing, lines, setLines, findMedicine, setFindMedicine, askingMedicine, setAskingMedicine, address, setAddress, receiver, setReceiver, receiverPhone, setReceiverPhone, receiverFilled, expectedOn, setExpectedOn, customerPo, setCustomerPo, tenderId, setTenderId, note, setNote, orderSettings, sourceChoices, termChoices, programChoices, source, setSource, confirming, setConfirming, handing, setHanding, glAgency, setGlAgency, glDate, setGlDate, cashAdded, setCashAdded, fulfilment, setFulfilment, stockReason, setStockReason, invoiceFrom, setInvoiceFrom, doctor, setDoctor, addingDoctor, setAddingDoctor, doctorAreaId, setDoctorAreaId, doctorHqs, keptDoctorArea, findDoctor, setFindDoctor, papers, setPapers, orderType, setOrderType, patientOrder, patientName, setPatientName, relief, setRelief, glSenior, setGlSenior, seniorOrder, noProof, setNoProof, noProofNote, setNoProofNote, noProofAsk, setNoProofAsk, draftNote, setDraftNote, askManagement, setAskManagement, toManagement, setToManagement, switches, division, setDivision, subDivision, setSubDivision, headquarter, setHeadquarter, noRxReason, setNoRxReason, program, setProgram, glNumber, setGlNumber, glAmount, setGlAmount, paymentTerm, setPaymentTerm, refillOn, setRefillOn, refillNote, setRefillNote, termMode, setTermMode, forRep, anyDivision, ownDivisions, ownChips, ownDivision, lockedDivisions, assignments, askedDivision, pickedAssignment, pickedDivision, accountSub, pickedSubDivision, pap, canGl, glSources, otherSources, pickSource, rule, noSub, sentSub, ownArea, ownHq, shownHq, doctorHqList, doctorHqPicked, doctorHqShown, rxDivision, divisionPicked, divisionKinds, allCustomerRows, kindRows, otherKinds, toFinance, setToFinance, doctors, doctorBook, canAddDoctor, doctorFromVisit, restoredAddress, draftReady, filled, fromQuotation, saveDraft, discardDraft, doctorParam, askedDoctor, doctorFromParam, autoFilled, filledFrom, setFilledFrom, asking, setAsking, askedFor, repeatLast, papAsked, dateFilled, medicines, byId, stockOf, patientPrices, buyerKind, offerOf, ownPriceOf, pricesOf, listOf, bundlesHere, bundleEach, addBundle, bundleSets, buyerBefore, withRelief, reliefBase, reliefEach, offerTakes, offerFree, eachOf, change, addMedicine, letterPatient, orderTerms, listTotal, total, warnings, checkReasons, formRef, tried, setTried, unplaced, setUnplaced, marked, setMarked, marking };
}
/** What the form works out once the medicines and the stock are in. */
export function orderView(a: ReturnType<typeof useOrderForm>) {
  const { action, address, answer, byId, catalogue, customer, customerId, customerPo, customers, division, doctor, doctorAreaId, eachOf, expectedOn, fill, fillPapers, fixId, fixing, forWhom, formRef, fulfilment, glAgency, glAmount, glDate, glNumber, headquarter, invoiceFrom, lacks, lastOrder, letterPatient, lines, management, me, medrepId, navigate, noProof, noProofAsk, noProofNote, noRxReason, note, offerTakes, orderSettings, orderTerms, orderType, pap, papers, params, patientName, patientOrder, paymentTerm, picked, press, pickedDivision, program, queries, quotationId, quoted, receiver, receiverPhone, refillNote, refillOn, relief, rxDivision, seniorOrder, sentBack, sentSub, setConfirming, setHanding, setMarked, setNoProof, setNoProofAsk, setNoProofNote, setPapers, setStockReason, setTried, setUnplaced, shownHq, source, standing, stillLacks, stock, stockReason, subDivision, switches, tenderId, toFinance, toManagement, usual, visitId, withRelief } = a;
  if (!catalogue.data || !stock.data) throw new Error("The medicines aren't loaded yet.");

  // The field says why there is no proof of payment on any order (the hub's rule; Management
  // doesn't). A customer on credit or cash on delivery starts as "on payment terms".
  const asksProof = !management && me?.role !== "management";
  // Only terms paid before delivery ask for a proof (the developer, 14 Dec: "not every term is paid
  // right away"): advance, cash, due on receipt, and a down payment's first part. Cash on delivery
  // and credit ask nothing; the order goes "on payment terms".
  const termText = paymentTerm.trim().toLowerCase();
  const paysFirst = orderTerms === "advance" || /\bdp\b|down ?payment|partial/.test(termText);
  const proofMissing = asksProof && paysFirst && !papers.payment_proof;
  // Why there is no slip, by the order's own terms unless the seller says otherwise (29 Nov, the walk:
  // a cash-on-delivery order still asked for a proof of payment or a reason; Finance's step says it
  // isn't needed). Cash on delivery: "Pays on delivery", asked of nobody; credit: on payment terms.
  // Only a prefill: the seller can pick another reason, and attach a slip when there is one.
  const autoReason: NoProofReason | "" = !paysFirst && (orderTerms === "cod" || orderTerms === "days") ? "on_terms" : "";
  const proofReason: NoProofReason | "" = noProof || autoReason;
  const proofNote = noProofNote.trim() || (!noProof && orderTerms === "cod" ? "Pays on delivery" : "");
  const paysOnDelivery = !noProof && orderTerms === "cod" && !paysFirst;
  const forPatient = isPatientType(orderType) || picked?.kind === "patient" || patientOrder;
  // "Next refill" is asked on a patient's order and a doctor's own buying (29 Nov, decision 17), on a
  // new order (not a fix, nor Management's change).
  const refillAsked = !fixId && !management && Boolean(picked && (picked.kind === "patient" || picked.kind === "doctor"));
  // What a sent-back order already has on file counts (its prescription stays on the order).
  const onFile = new Set((fixing.data?.papers ?? []).map((paper) => paper.kind));
  // The papers Management named when it sent the order back, not on the order yet.
  const sentBackFor = sentBack
    ? papersAskedIn(sentBack.sentBackReason ?? sentBack.flagReason).filter((kind) => !onFile.has(kind))
    : [];
  // What the customer has on their own file and lasts (27 Nov): an ID, a business's papers. A
  // prescription is for one order's medicines, so it is asked each time.
  const lasting: PaperKind[] =
    picked?.kind === "patient"
      ? ["valid_id", "senior_id", "bir_2303", "lto_permit", "business_permit"]
      : ["bir_2303", "lto_permit", "business_permit"];
  const onTheirFile = new Set(
    (customer.data?.papers ?? [])
      .map((paper) => paper.kind as string as PaperKind)
      .filter((kind) => lasting.includes(kind)),
  );
  // A business's paper still missing from their file (the hub's list): offered on the order.
  const theyLack = (paper: { kind: PaperKind; label: string; business?: boolean }) =>
    Boolean(paper.business) && paper.kind !== "po" && Boolean(customer.data?.missing.includes(paper.label));
  // Whenever a patient buys, the prescription is needed (Aryan, 17 Nov). The type's own papers
  // are asked for too (19 Nov): Management's Documents check reads them; only the prescription
  // keeps the order from going.
  const paperNeeded = (kind: PaperKind) =>
    (kind === "prescription" && (forPatient || rxDivision)) ||
    // A patient's order carries the patient's ID, as its type says ("Prescription and the patient's
    // ID"): its own slot, not under "+ Another paper" (29 Nov, the walk: Management sent one back
    // for the ID the form never showed).
    (kind === "valid_id" && orderType === "patient") ||
    (kind === "senior_id" && seniorOrder) ||
    (kind === "gl" && orderType === "gl") ||
    (kind === "po" && orderType === "po") ||
    // What Management sent the order back for shows first on the fix form (29 Nov, the walk's ideas).
    sentBackFor.includes(kind);
  // The papers the Documents part lists without being asked: the needed ones, and the proof of
  // payment (or why there is none), which the field says on every order.
  const paperAsked = (kind: PaperKind) => paperNeeded(kind) || (kind === "payment_proof" && asksProof);
  const shortLines = lines.filter((line) => {
    const row = byId.get(line.medicineId);
    return row ? line.qty > row.free : false;
  });
  // What still keeps the order from going (the hub's "Missing: …"): Management changing an
  // order isn't held by it.
  /** The delivery address is only the customer's town (or its words), no house or street. */
  const townOnlyAddress = (() => {
    const typed = address.trim().toLowerCase().replace(/[\s,.]+/g, " ").trim();
    if (!typed) return false;
    const town = (picked?.city ?? "").toLowerCase().replace(/[\s,.]+/g, " ").trim();
    return Boolean(town) && (typed === town || town.startsWith(typed));
  })();
  // The Admin's settings read against the order as it is (PLAN 45): fields hidden or asked, and
  // what a rule refuses. The server reads the same and refuses the same.
  const paperIn = (kind: PaperKind) => Boolean(papers[kind]) || onFile.has(kind) || onTheirFile.has(kind);
  const verdict = readRules(
    "orders",
    orderSettings.data ?? { fields: {}, rules: [] },
    {
      customerKind: picked?.kind ?? null,
      orderType,
      division: pickedDivision || null,
      subDivision,
      source,
      paymentTerm,
      deliveryAddress: address,
      receiver,
      receiverPhone,
      note,
      expectedOn,
      customerPo,
      doctor: Boolean(doctor),
      patientName,
      program: orderType === "gl" ? program : null,
      glNumber,
      glAmount: glAmount.trim() ? Number(glAmount) : null,
      nextRefill: refillOn,
      "paper.prescription": paperIn("prescription"),
      "paper.valid_id": paperIn("valid_id"),
      "paper.senior_id": paperIn("senior_id"),
      "paper.gl": paperIn("gl"),
      "paper.po": paperIn("po"),
      "paper.payment_proof": paperIn("payment_proof"),
    },
    "form",
  );
  const shown = (key: string) => !verdict.hidden.has(key);
  const asked = (key: string) => verdict.required.has(key);
  const papPatient =
    me?.role === "medrep" && me.channel?.code === "PAP" && hasPap(me) && picked?.kind === "patient";
  // PAP is a process one person looks after (Aryan, 22 Nov): a guarantee-letter patient from any
  // channel is handed to PAP, who gets the quotations and the letter; the sale stays the seller's.
  const handsToPap =
    orderType === "gl" &&
    !fixId &&
    !management &&
    !papPatient &&
    // A company without PAP (our control panel's switch): its sellers place the letter's order themselves.
    hasPap(me) &&
    Boolean(me && ["medrep", "team_lead", "manager", "online"].includes(me.role) && me.channel?.code !== "PAP");
  const builtIn: string[] = management
    ? []
    : [
        ...(customerId ? [] : ["Customer"]),
        ...(handsToPap
          ? [
              ...(glAgency ? [] : ["Agency"]),
              ...(glNumber.trim() ? [] : ["GL #"]),
              ...(glDate ? [] : ["GL date"]),
              ...(glAmount.trim() && Number.isFinite(centavos(glAmount)) ? [] : ["GL amount"]),
              ...(fulfilment ? [] : ["Pick up or deliver"]),
            ]
          : []),
        ...(fixId ? [] : stillLacks.map((one) => `Customer's ${one.label}`)),
        ...(pickedDivision ? [] : ["Division"]),
        ...(orderType ? [] : ["Order type"]),
        // A patient's own order is one of the patient types (19 Nov).
        ...(orderType && !isPatientType(orderType) && picked?.kind === "patient"
          ? ["A patient's order type (Patient, Senior / PWD or Guarantee letter)"]
          : []),
        ...(seniorOrder && !relief ? ["Senior citizen or PWD"] : []),
        ...(orderType === "po" && !customerPo.trim() ? ["Their PO number"] : []),
        // A guarantee letter's order: its programme and the letter itself (the hub's PAP rule).
        ...(pap && !handsToPap && !program ? ["Programme (DSWD, PCSO…)"] : []),
        ...(orderType === "gl" && !papers.gl && !onFile.has("gl") ? ["Guarantee letter"] : []),
        // Only the town is no address a courier delivers to (1 Dec, the order walk: "City of Tarlac,
        // Tarlac" went to Dispatch with no street). An empty one is asked as the settings say.
        ...(address.trim() && townOnlyAddress && !(handsToPap && fulfilment === "pickup") ? ["Delivery address"] : []),
        // A referral names its doctor (Aryan, 28 Nov, PLAN 31).
        ...(source === REFERRAL_SOURCE && !doctor ? ["The doctor who sent them"] : []),
        ...(lines.length ? [] : ["At least one medicine"]),
        ...(lines.some((line) => !line.free && !withRelief && line.lower && !line.reason.trim())
          ? ["Why the price is different"]
          : []),
        ...(patientOrder && picked?.kind !== "patient" && !patientName.trim()
          ? ["The patient's name"]
          : []),
        ...(withRelief && !relief?.idNo.trim() ? ["SC / PWD ID number"] : []),
        // Whenever a patient buys, the prescription goes with the order (Aryan, 17 Nov).
        ...(forPatient && !papers.prescription && !onFile.has("prescription")
          ? ["Prescription"]
          : []),
        // And the patient's ID on a patient's order, unless it is on their file already (29 Nov, the
        // walk: Management sends the order back without it; the form now says so first).
        ...(orderType === "patient" && !papers.valid_id && !onFile.has("valid_id") && !onTheirFile.has("valid_id")
          ? ["Patient's ID"]
          : []),
        // A prescription Division's order (the hub's rule): the prescription, or why there is none.
        ...(rxDivision && !forPatient && !papers.prescription && !onFile.has("prescription") && !noRxReason.trim()
          ? ["Prescription (or why there is none)"]
          : []),
        ...(proofMissing &&
        !onFile.has("payment_proof") &&
        (!proofReason || (proofReason === "other" && !noProofNote.trim()))
          ? ["Proof of payment (or why there is none)"]
          : []),
        ...(fixId && !answer.trim() ? ["Your answer to Management"] : []),
      ];
  // What the settings ask beyond the system's own checks (a paper the system asks already is
  // said once), then what a rule refuses.
  const missing: string[] = management
    ? []
    : [
        ...builtIn,
        ...verdict.missing
          // Picked up from us (a hand-over to PAP): no delivery address or receiver to ask.
          .filter((one) => !(handsToPap && fulfilment === "pickup" && ["deliveryAddress", "receiver", "receiverPhone"].includes(one.key)))
          .map((one) => one.label.replace(/ \(paper\)$/, ""))
          .filter((label) => !builtIn.some((said) => said === label || said.startsWith(label))),
        ...verdict.blocks.map((message) => `Rule: ${message}`),
      ];
  // What is left is marked on the form itself (13 Dec, the developer: no "Missing" list): placing
  // with something missing marks each of those fields red and scrolls up to the first one. Done on
  // the device only; nothing is sent.
  function markMissing(): HTMLElement | null {
    const form = formRef.current;
    if (!form) return null;
    form.querySelectorAll("[data-missing]").forEach((one) => one.removeAttribute("data-missing"));
    form.querySelectorAll("[data-missing-say]").forEach((one) => one.removeAttribute("data-missing-say"));
    const named = Array.from(form.querySelectorAll<HTMLElement>("[data-need]"));
    const names = (one: HTMLElement) => (one.dataset.need ?? "").split("|").map(plainName).filter(Boolean);
    const left: string[] = [];
    // The order type is asked once a customer is picked, so it isn't said before that.
    const asked = missing.includes("Customer") ? missing.filter((item) => !NEED_ALIAS[item]) : missing;
    for (const item of asked) {
      const want = plainName(NEED_ALIAS[item] ?? item);
      const found =
        named.find((one) => names(one).some((have) => have === want)) ??
        named.find((one) => names(one).some((have) => have.startsWith(want) || want.startsWith(have)));
      if (!found) {
        left.push(item);
        continue;
      }
      // A field's name: its whole field is marked (the label around it, or the group it heads).
      const box = found.tagName === "SPAN" ? (found.closest("label") ?? found.parentElement ?? found) : found;
      const row = found.hasAttribute("data-need-row");
      box.setAttribute("data-missing", needSay(want, row));
      // A paper row's line goes under the paper's name, inside the row.
      if (row && !want.startsWith("proof of payment")) found.firstElementChild?.setAttribute("data-missing-say", needSay(want, row));
    }
    setUnplaced((before) => (before.join("\n") === left.join("\n") ? before : left));
    setMarked(form.querySelectorAll("[data-missing]").length);
    return form.querySelector<HTMLElement>("[data-missing]");
  }
  function showMissing() {
    setTried(true);
    const first = markMissing();
    if (!first) return;
    first.scrollIntoView({ behavior: "smooth", block: "center" });
    // The cursor goes into a plain field; a search box is only scrolled to, so its list doesn't
    // open over the other marks.
    const field = first.querySelector<HTMLElement>("input:not([type=file]):not([type=hidden]), select, textarea, button");
    if (field && field.getAttribute("role") !== "combobox") field.focus({ preventScroll: true });
  }
  // A PAP MedRep's patient is paid by a guarantee letter: that starts as a PAP case, where the
  // quotation, the application, the letter and the claim are tracked.
  function submit(event: FormEvent) {
    event.preventDefault();
    if (papPatient && !fixId) {
      navigate("/pap?new=1");
      return;
    }
    if (handsToPap) {
      if (!missing.length) setHanding(true);
      else showMissing();
      return;
    }
    if (missing.length) {
      if (missing.some((item) => item.startsWith("Proof of payment"))) setNoProofAsk(true);
      showMissing();
      return;
    }
    // Management changing an order saves at once; the field confirms what goes (the hub's window).
    if (management) void place();
    else {
      // Fixing a sent-back order: the answer just written to Management is also why it goes on short
      // (6 Dec, the walk: the same thing was asked twice); it can still be changed in the window.
      if (fixId && shortLines.length > 0 && !stockReason.trim() && answer.trim()) setStockReason(answer.trim());
      setConfirming(true);
    }
  }
  async function place() {
    let id = 0;
    const body: OrderInput = {
      customerId: customerId ?? 0,
      ...(quotationId ? { quotationId } : {}),
      // The day the seller typed for their next refill (decision 17), on a new order only.
      nextRefill: refillAsked && refillOn ? { on: refillOn, note: refillNote.trim() || null } : null,
      ...(forWhom.data?.can ? { medrepId } : {}),
      items: lines.filter((line) => !(line.free && offerTakes(line.medicineId))).map((line) => ({
        medicineId: line.medicineId,
        qty: line.qty,
        priceKind: line.priceKind,
        // An SC/PWD line sends the price it keeps (or none), a bundle's none: the API works the rest out.
        unitPrice: withRelief ? (line.free ? 0 : line.kept) : line.priceKind === "bundle" ? null : eachOf(line),
        reason: line.free ? line.reason || "Free" : !withRelief && line.lower ? line.reason : null,
        free: Boolean(line.free),
        ...(line.bundleId ? { bundleId: line.bundleId } : {}),
      })),
      relief: withRelief && relief
        ? { kind: relief.kind, idNo: relief.idNo.trim() || null, name: relief.name.trim() || null }
        : null,
      deliveryAddress: address,
      receiver,
      receiverPhone,
      expectedOn: expectedOn || null,
      customerPo,
      note,
      invoiceFrom,
      doctorId: doctor?.id ?? null,
      doctorAreaId: doctor ? doctorAreaId : null,
      tenderId: (customer.data?.standing.awards ?? []).some((award) => award.id === tenderId) ? tenderId : null,
      // The field sends no choice: Management checks it and decides about Finance on approving.
      // Only the Admin's switch is read (the API's ORDER_MANAGE_ROLES; Management places none).
      ...(switches ? { checks: { management: toManagement, finance: toFinance } } : {}),
      division: pickedDivision || null,
      subDivision: sentSub || null,
      headquarter: shownHq.trim() || null,
      ...(orderType === "gl"
        ? {
            glNumber: glNumber.trim() || null,
            glAmount: glAmount.trim() && Number.isFinite(centavos(glAmount)) ? centavos(glAmount) : null,
          }
        : {}),
      noRxReason:
        rxDivision && !forPatient && !papers.prescription && !onFile.has("prescription")
          ? noRxReason.trim() || null
          : null,
      paymentTerm: paymentTerm.trim() || null,
      type: orderType,
      patientOrder,
      patientName: patientOrder ? patientName.trim() || null : null,
      noProofReason: asksProof && !papers.payment_proof && proofReason ? proofReason : null,
      noProofNote: asksProof && !papers.payment_proof && proofReason ? proofNote || null : null,
      source: source || null,
      stockReason: shortLines.length ? stockReason.trim() || null : null,
    };
    const done = await action.run(async () => {
      // What the customer lacked goes onto their file first: the order then finds it there.
      if (!fixId && customerId && (lacks.length || (!picked?.address && address.trim()))) {
        const typed: Record<string, string> = Object.fromEntries(Object.entries(fill).filter(([, value]) => value.trim()));
        // A customer added without a street address gets the order's delivery address as theirs.
        if (!picked?.address && address.trim()) typed.address = address.trim();
        if (Object.keys(typed).length) await api(`/api/customers/${customerId}/complete`, { body: typed });
        for (const [kind, file] of Object.entries(fillPapers) as [FillPaper, File][]) {
          const form = new FormData();
          form.set("kind", kind);
          form.set("file", await smaller(file));
          await api(`/api/customers/${customerId}/papers`, { body: form });
        }
        await queries.invalidateQueries({ queryKey: ["customers", "one", customerId] });
      }
      if (fixId) {
        await api(`/api/orders/${fixId}/${management ? "change" : "revise"}`, {
          body: { ...body, answer },
        });
        id = fixId;
      } else
        id = (await api<{ id: number }>("/api/orders", { body: { ...body, ...(visitId ? { visitId } : {}), press } })).id;
    });
    if (!done) {
      setConfirming(false);
      return;
    }
    // The order is placed; now its papers. One that fails can be added again on the order.
    const failed: string[] = [];
    for (const [kind, file] of Object.entries(papers) as [PaperKind, File][]) {
      try {
        await uploadPaper(id, kind, file);
      } catch {
        failed.push(PAPERS.find((paper) => paper.kind === kind)?.label ?? kind);
      }
    }
    if (me && !fixId) localStorage.removeItem(draftKey(me.id));
    await queries.invalidateQueries({ queryKey: ["orders"] });
    if (visitId && !failed.length) {
      await queries.invalidateQueries({ queryKey: ["mr"] });
      navigate(`/visits/${visitId}`, { replace: true });
      return;
    }
    // A refill call's order (refill-flow.tsx): back to the same list, for the next one.
    const refills = !fixId && params.get("from") === "refills" ? params.get("state") : null;
    if (refills && !failed.length) {
      navigate(`/to-call?state=${refills}`, { replace: true, state: { placed: { orderId: id } } });
      return;
    }
    navigate(`/orders/${id}`, {
      replace: true,
      state: failed.length
        ? {
            paperProblem: `The order is ${fixId ? "sent again" : "placed"}, but ${failed.join(" and ")} didn't upload. Add it again under Papers.`,
          }
        : null,
    });
  }

  const kindLabel = picked
    ? customer.data?.kinds.find((kind) => kind.key === picked.kind)?.label
    : "";
  const terms = picked
    ? letterPatient
      ? "Cash on delivery"
      : picked.paymentTerms === "days"
        ? `${picked.paymentDays} days after delivery`
        : picked.paymentTerms === "cod"
          ? "Cash on delivery"
          : "Pays in advance"
    : "";
  // The terms first in the list: the customer's last order's, then the seller's most used (29 Nov).
  const usualTerms = [
    ...new Set(
      [lastOrder?.paymentTerm, ...(usual.data?.myTerms ?? [])].filter(
        (one): one is string => Boolean(one?.trim()) && !one?.startsWith("Pays by "),
      ),
    ),
  ].slice(0, 5);
  const lineError = (index: number, name: string) => action.at(`items.${index}.${name}`);
  /** One paper's row: its name, whether it is needed or on file, and Add photo. */
  const renderPaper = (paper: (typeof PAPERS)[number]) => {
              const file = papers[paper.kind];
              const theirs = !onFile.has(paper.kind) && onTheirFile.has(paper.kind);
              // Their purchase order's file sits on the quotation this order is made from: it
              // comes onto the order by itself, so it isn't asked for again (PLAN 38).
              const onQuotation =
                paper.kind === "po" && Boolean(quotationId) && Boolean(quoted.data?.files.some((one) => one.kind === "po"));
              const already = onFile.has(paper.kind) || theirs || onQuotation;
              // Whenever a patient buys, the prescription is needed (Aryan, 17 Nov).
              // The type's own papers are asked for too (19 Nov): Management's Documents check
              // reads them; only the prescription keeps the order from going.
              const needed = paperNeeded(paper.kind);
              return (
                <div
                  key={paper.kind}
                  data-need={paper.label}
                  data-need-row=""
                  className="flex min-h-13 items-center justify-between gap-3 border-b border-slate-100 px-4 py-2 last:border-b-0"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] text-slate-900">
                      {paper.label}
                      {needed && !file && !already && (
                        <span className="ml-2 rounded bg-bad-tint px-1.5 py-0.5 text-[10px] font-semibold text-bad">
                          {sentBackFor.includes(paper.kind) ? "Management asked for it" : "Needed"}
                        </span>
                      )}
                      {already && !file && (
                        <span className="ml-2 text-[11px] text-good">
                          {onQuotation ? "On the quotation: it comes onto the order by itself" : theirs ? "On their file already" : "On the order already"}
                        </span>
                      )}
                      {theyLack(paper) && !file && (
                        <span className="ml-2 text-[11px] text-ink-2">Missing from their file</span>
                      )}
                    </div>
                    {paper.kind === "payment_proof" && asksProof && !file && !already && paysOnDelivery && (
                        // Cash on delivery: nothing to ask (29 Nov), in Finance's own words; a slip
                        // can still be added when they paid first.
                        <div id="no-proof" className="mt-0.5 text-[12px] text-ink-2">
                          <span className="font-semibold text-good">Not needed</span> · pays on delivery
                        </div>
                      )}
                    {/* The reason's note and the warning stay under the name; the reason itself is
                        on the right, beside Add photo (Aryan, 1 Dec). */}
                    {paper.kind === "payment_proof" && asksProof && !file && !already && !paysOnDelivery && (proofReason || noProofAsk) && (
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          {proofReason && (
                            <input
                              aria-label="A word for Finance"
                              value={noProofNote}
                              maxLength={300}
                              onChange={(event) => setNoProofNote(event.target.value)}
                              placeholder={
                                proofReason === "other"
                                  ? "Say what (needed)"
                                  : "A word for Finance (optional)"
                              }
                              className={`h-8 min-w-40 flex-1 rounded-lg border bg-white px-2 text-xs ${noProofAsk && proofReason === "other" && !noProofNote.trim() ? "border-rose-400" : "border-slate-200"}`}
                            />
                          )}
                          {noProofAsk && (
                            <span className="w-full text-[11px] text-rose-700">
                              Add the proof, or say why it isn't here yet
                            </span>
                          )}
                        </div>
                      )}
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                  {paper.kind === "payment_proof" && asksProof && !file && !already && !paysOnDelivery && (
                    <select
                      id="no-proof"
                      aria-label="Why there is no proof yet"
                      value={proofReason}
                      onChange={(event) => {
                        setNoProof(event.target.value as NoProofReason | "");
                        setNoProofAsk(false);
                      }}
                      className={`h-8 max-w-48 rounded-lg border bg-white select-arrow pl-2 pr-8 text-xs ${noProofAsk && !proofReason ? "border-rose-400" : "border-slate-200"}`}
                    >
                      <option value="">Why no proof yet?</option>
                      {NO_PROOF_REASONS.map((one) => (
                        <option key={one.value} value={one.value}>
                          {one.label}
                        </option>
                      ))}
                    </select>
                  )}
                  {file ? (
                    <div className="flex min-w-0 items-center gap-2 text-xs">
                      <FileCheck2 className="size-4 shrink-0 text-emerald-600" />
                      <span
                        className="max-w-40 truncate font-semibold text-emerald-700"
                        title={file.name}
                      >
                        {file.name}
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove the ${paper.label.toLowerCase()}`}
                        onClick={() => setPapers((all) => ({ ...all, [paper.kind]: undefined }))}
                        className="grid size-7 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        <span aria-hidden="true">×</span>
                      </button>
                    </div>
                  ) : (
                    <label className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50">
                      <Camera className="size-4" /> Add photo
                      <input
                        type="file"
                        accept={PAPER_ACCEPT}
                        className="sr-only"
                        onChange={(event) => {
                          const chosen = event.target.files?.[0];
                          if (chosen) setPapers((all) => ({ ...all, [paper.kind]: chosen }));
                          event.target.value = "";
                        }}
                      />
                    </label>
                  )}
                  </div>
                </div>
              );
            };
  const proofPaper = PAPERS.find((paper) => paper.kind === "payment_proof") as (typeof PAPERS)[number];

  return { asksProof, termText, paysFirst, proofMissing, autoReason, proofReason, proofNote, paysOnDelivery, forPatient, refillAsked, onFile, sentBackFor, lasting, onTheirFile, theyLack, paperNeeded, paperAsked, shortLines, townOnlyAddress, paperIn, verdict, shown, asked, papPatient, handsToPap, builtIn, missing, markMissing, showMissing, submit, place, kindLabel, terms, usualTerms, lineError, renderPaper, proofPaper };
}
/** The whole form, handed to each of its parts. */
export type OrderForm = ReturnType<typeof useOrderForm> & ReturnType<typeof orderView>;
