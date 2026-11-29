// One customer (a hospital, a doctor, a buyer or a patient), laid out as the old CRM's case page:
// the head card with who they are, who looks after them up the line and how they buy, a glance
// at their buying inside it, then their parts on the left (orders, medicines, money, enquiries,
// doctors, details, activity) with the open one on the right. Everything comes from one read.

import { RefillCard } from "./refill";
import { RefillFlow, refillFrom, refillsList } from "./refill-flow";
import { ActionBar, NextCard, useCustomerWork } from "./customer-work";
import { FieldPanel } from "../mr/clients";
import { useMenuLabel } from "../mr/parts";
import type {
  CustomerCredit,
  CustomerFiles,
  CustomerPage,
  CustomerPaperKind,
  CustomerPrices,
  Me,
} from "@2mg/api/types";
import { CHECK_TITLE, listTitle } from "./customers";
import { toCallTitle } from "./to-call";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity as ActivityIcon,
  Banknote,
  Check,
  ClipboardList,
  FileText,
  HeartHandshake,
  Inbox,
  Mail,
  MapPin,
  Paperclip,
  Phone,
  PhoneCall,
  Pill as PillIcon,
  Plus,
  ShoppingBag,
  Stethoscope,
  UserRound,
} from "lucide-react";
import { Fragment, type ReactNode, useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import type { CustomerList } from "@2mg/api/types";
import { medicineLabel } from "../inventory/names";
import { api } from "../api";
import { EmptyState, NoInvoicesArt } from "../no-results";
import { placesOrders, useMe } from "../auth";
import { CustomerDialog } from "./dialog";
import { PricesGiven } from "./prices";
import { PAPER_ACCEPT } from "../photo";
import { givenAndKept, wentBack } from "../finance/money";
import { besideBalance } from "../finance/parts";
import {
  type BadgeTone,
  CodeChip,
  ContactLine,
  Crumbs,
  Glance,
  HeadBox,
  HeadButton,
  HeadLine,
  KindBadge,
  PlacePill,
  RecordHead,
  SectionPanel,
  SideCard,
  SideRows,
  StatePill,
} from "../record";
import {
  Button,
  count,
  Dialog,
  dayLabel,
  PageState,
  Problem,
  peso,
  timeLabel,
  useAction,
  useOpenOnPress,
  manilaDay,
} from "../ui";

const KIND_TONE: Record<string, BadgeTone> = {
  hospital: "teal",
  doctor: "violet",
  patient: "sky",
  pharmacy: "amber",
  distributor: "amber",
  clinic: "emerald",
};
const LIST_OF: Record<string, [string, string]> = {
  hospital: ["Hospitals", "/hospitals"],
  doctor: ["Doctors", "/doctors"],
  patient: ["Patients", "/patients"],
};

/** The page a customer was opened from, in the words its menu or tile uses (29 Nov, the walk: the
 *  way back went to /doctors, /patients or /hospitals, pages not in a MedRep's menu). */
const FROM_WORDS: [RegExp, string][] = [
  [/^\/rx\/doctors/, "My doctors"],
  [/^\/rx\/business/, "My doctors"],
  [/^\/field\/clients/, "All my customers"],
  [/^\/field\/plan/, "Tour plan"],
  [/^\/field/, "My day"],
  [/^\/visits\/\d+/, "The visit"],
  [/^\/visits/, "My visits"],
  [/^\/orders\/\d+/, "The order"],
  [/^\/orders/, "My orders"],
  [/^\/collections/, "Collections"],
  [/^\/to-call/, "Refills due"],
  [/^\/calls/, "Calls"],
  [/^\/sales-performance/, "Sales performance"],
  [/^\/customers\/\d+/, "The customer before"],
  [/^\/(customers|my\/area)/, "Customers"],
  [/^\/doctors/, "Doctors"],
  [/^\/patients/, "Patients"],
  [/^\/hospitals/, "Hospitals"],
  [/^\/headquarters/, "Headquarters"],
  [/^\/my-team/, "Their page"],
  [/^\/leads\/\d+/, "The case"],
  [/^\/(pap|leads)/, "The cases"],
  [/^\/messages/, "Messages"],
  [/^\/$/, "Home"],
];
const fromWords = (from: string) => FROM_WORDS.find(([test]) => test.test(from))?.[1] ?? "Back";

/** The way back to a list, in the words its title says (29 Nov, the full check): a customers list
 *  by its own title (the menu's name for it: "All patients", "Patients & doctors"; the kind picked;
 *  Management's check), and the patients' refills by theirs; any other page as FROM_WORDS says. */
function backWords(me: Me | null | undefined, from: string, kinds: CustomerPage["kinds"]): string {
  const [path = "", search = ""] = from.split("?");
  const asked = new URLSearchParams(search);
  if (path === "/customers" || path === "/my/area") {
    if (path === "/customers" && asked.get("review") === "1") return CHECK_TITLE;
    return listTitle(me, { mine: path === "/my/area", kindPlural: kinds.find((one) => one.key === asked.get("kind"))?.plural });
  }
  if (path === "/to-call") return toCallTitle(me, asked.get("kind"));
  return fromWords(from);
}
/** All my customers' tab for each kind (its KOLs are the doctors, its KBLs the firms). */
const FIELD_TAB: Record<string, string> = { doctor: "doctor", hospital: "hospital", patient: "patient", drugstore: "firm", distributor: "firm" };

const day = (iso: string) => dayLabel(manilaDay(iso));


export function Customer() {
  const me = useMe().data;
  const id = Number(useParams().id);
  // Opened from Refills due: the page leads with the refill call and goes back to that list.
  const fromRefills = refillFrom(useSearchParams()[0]);
  // Where it was opened from (29 Nov, the walk): its one way back goes there.
  const from = (useLocation().state as { from?: string } | null)?.from ?? null;
  const queries = useQueryClient();
  const action = useAction();
  const [editing, setEditing] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const query = useQuery({
    queryKey: ["customers", "one", id, "page"],
    queryFn: () => api<CustomerPage>(`/api/customers/${id}/page`),
  });
  // Their orders before this CRM (Zoho), shared with "Prices given" below: an old customer's
  // tiles say what they bought there too, not "none yet".
  const before = useQuery({
    queryKey: ["customers", "prices", id],
    queryFn: () => api<CustomerPrices>(`/api/customers/${id}/prices`),
  }).data?.past;

  // What this seller does with them, on this page (medrep branch, 25 Nov): the buttons, What's
  // next and the field's side, read before the page draws.
  const work = useCustomerWork(me ?? undefined, query.data, id);

  const data = query.data;
  if (!data) return <PageState query={query} what="this customer" />;
  const { customer, can, totals } = data;
  const kind = data.kinds.find((entry) => entry.key === customer.kind);
  const patient = customer.kind === "patient";
  // The way back (29 Nov): where it was opened from; else the person's own list of customers (a
  // field seller's All my customers on this kind's tab, a head's "Doctors & patients"), never a
  // second list outside their menu.
  const [listLabel, listTo] = from
    ? [backWords(me, from, data.kinds), from]
    : work.seller === "rx" || work.seller === "field" || work.seller === "pap"
      ? ["All my customers", `/field/clients${FIELD_TAB[customer.kind] ? `?kind=${FIELD_TAB[customer.kind]}` : ""}`]
      : work.seller === "lead" || me?.role === "online"
        ? [backWords(me, `/customers?kind=${customer.kind}`, data.kinds), `/customers?kind=${customer.kind}`]
        : (LIST_OF[customer.kind] ?? ["Customers", "/customers"]);
  /** Where this page is: the pages it opens come back here. */
  const here = `/customers/${customer.id}`;

  async function review() {
    const done = await action.run(async () => {
      await api(`/api/customers/${customer.id}/review`, { method: "POST" });
    });
    if (done) await queries.invalidateQueries({ queryKey: ["customers"] });
  }

  // A guarantee-letter patient pays by the letter, named as any way is ("Guarantee letter · PCSO"),
  // never its order's fixed days (Aryan, 29 Nov: "it is just one way").
  const pays =
    customer.letter ??
    (customer.paymentTerms === "days"
      ? `${customer.paymentDays} days`
      : customer.paymentTerms === "cod"
        ? "On delivery"
        : "In advance");
  const creditLeft = customer.creditLimit ? Math.max(0, customer.creditLimit - totals.owed) : null;

  const missing = !customer.phone || !customer.email || !(customer.address || customer.city);

  // The parts of the page in the order this seller works them (medrep branch, 25 Nov): in the
  // field, the field's side first; a PAP officer (or anyone on a patient) the cases first; by
  // phone, when they reorder first. Everyone else as before.
  const refillCard = (data.refill.lastOn || data.refill.setOn) && (
    <RefillCard refill={data.refill} post={`/api/customers/${customer.id}/refill`} />
  );
  const refillFirst = work.seller === "phone" && Boolean(refillCard);
  const doctorsFirst = customer.kind === "hospital" && (work.seller === "field" || work.seller === "lead");
  // A doctor's patients, right beside what he bought (29 Nov, decision 8).
  const sentPart: [string, ReactNode][] = data.sent ? [["sent", <SentPatients key="sent" data={data} />]] : [];
  // A customer known only from before this CRM: what they were given, at what price, their old
  // orders, invoices and payments come first (Aryan, 23 Nov: the office opened Zoho's Sales for
  // exactly this); the two empty "no orders yet" panels would only hide them.
  const buying: [string, ReactNode][] =
    data.totals.orders === 0
      ? [
          ["prices", <PricesGiven key="prices" customerId={customer.id} hq={customer.hq} />],
          ["orders", <Orders key="orders" data={data} before={before?.orders} />],
          ...sentPart,
        ]
      : [
          ["orders", <Orders key="orders" data={data} before={before?.orders} />],
          ...sentPart,
          ["medicines", <Medicines key="medicines" data={data} />],
          ["prices", <PricesGiven key="prices" customerId={customer.id} hq={customer.hq} />],
        ];
  const fieldPart: [string, ReactNode][] = work.field ? [["field", <FieldPanel key="field" data={work.field} />]] : [];
  const casesPart: [string, ReactNode][] =
    data.cases && (patient || data.cases.length > 0) ? [["cases", <Cases key="cases" data={data} />]] : [];
  const moneyPart: [string, ReactNode][] = [["money", <Money key="money" data={data} />]];
  // A patient's guarantee-letter cases (29 Nov): first on their page, with "Hand to PAP" when none is open.
  const papPart: [string, ReactNode][] = patient ? [["pap", <PapCases key="pap" data={data} handOver={work.can.order && HAND_OVER.includes(me?.role ?? "") && me?.channel?.code !== "PAP"} />]] : [];
  // The calls logged with them (29 Nov, the walk: a call logged here showed nowhere on the page).
  const callsPart: [string, ReactNode][] =
    data.calls && (data.calls.count > 0 || work.can.call) ? [["calls", <PhoneCalls key="calls" data={data} onLog={work.can.call ? () => work.run("call") : undefined} />]] : [];
  // A patient's next refill and orders come near the top, on a phone too (29 Nov, the flow pass).
  const patientRefill: [string, ReactNode][] = patient && refillCard ? [["refill", refillCard]] : [];
  const leftParts: [string, ReactNode][] =
    patient
      ? [...papPart, ...patientRefill, ...buying, ...callsPart, ...moneyPart, ...casesPart]
      : work.seller === "pap"
        ? [...casesPart, ...buying, ...moneyPart, ...fieldPart, ...callsPart]
        : work.seller === "phone"
          ? [...(refillFirst ? ([["refill", refillCard]] as [string, ReactNode][]) : []), ...callsPart, ...buying, ...moneyPart, ...casesPart, ...fieldPart]
          : [...fieldPart, ...callsPart, ...buying, ...moneyPart, ...casesPart];

  return (
    <div className="mx-auto max-w-screen-2xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Crumbs list={fromRefills ? "Refills due" : listLabel} to={fromRefills ? refillsList(fromRefills) : listTo} />
        <ActionBar actions={work.actions} run={work.run} field={work.field} customerId={customer.id} name={customer.name} />
      </div>

      <RecordHead
        name={customer.name}
        chips={
          <>
            {customer.code && <CodeChip>{customer.code}</CodeChip>}
            <KindBadge tone={KIND_TONE[customer.kind] ?? "slate"}>
              {kind?.label ?? customer.kind}
            </KindBadge>
            {/* Its HQ, never the territory's whole name (28 Nov). */}
            {(customer.channel || customer.hq) && (
              <PlacePill title="The channel and HQ it belongs to">
                {[customer.channel, customer.hq].filter(Boolean).join(" · ")}
              </PlacePill>
            )}
            {/* Management checks a new customer's papers once: said only while it waits (Aryan,
                19 Nov: "Checked: who checks, why?"). */}
            {customer.review === "to_review" && <StatePill tone="warn">New: Management checks it</StatePill>}
            {customer.licenceState === "expired" && (
              <StatePill tone="bad">Licence expired</StatePill>
            )}
            {customer.licenceState === "soon" && (
              <StatePill tone="warn">Licence expires soon</StatePill>
            )}
            {can.add && (
              <HeadButton icon={ClipboardList} onClick={() => setEditing(true)} missing={missing}>
                Edit details
              </HeadButton>
            )}
          </>
        }
        lines={
          <>
            <HeadLine>
              {/* Added, then the first order, each named (29 Nov, the walk: "Customer since 29 Nov"
                  read against "Added by Marwin Dy · 28 Nov"). */}
              <span className="shrink-0 text-slate-400">
                Added {day(customer.addedAt)}
                {totals.firstOrderAt ? ` · first order ${day(totals.firstOrderAt)}` : ""}
              </span>
              <span className="inline-flex min-w-0 flex-wrap items-center gap-1.5">
                <UserRound className="size-3.5 text-slate-400" />
                <span className="text-slate-400">Looked after by</span>
                {data.line.length > 0 ? (
                  data.line.map((person, index) => (
                    <span key={person.name} className="inline-flex items-center gap-1.5">
                      {index > 0 && <span className="text-slate-300">›</span>}
                      <span className="font-medium text-slate-700">{person.name}</span>
                      {person.title && <span className="text-slate-400">({person.title})</span>}
                    </span>
                  ))
                ) : (
                  <span className="font-medium text-slate-700">Nobody yet</span>
                )}
              </span>
              {/* Both sellers see them (docs/PLAN.md 29): who visits, who calls and takes the orders. */}
              {(data.sellers.field || data.sellers.office) && (
                <span className="inline-flex min-w-0 flex-wrap items-center gap-1.5">
                  {data.sellers.field && (
                    <>
                      <span className="text-slate-400">Visits:</span>
                      <span className="font-medium text-slate-700">{data.sellers.field}</span>
                    </>
                  )}
                  {data.sellers.field && data.sellers.office && <span className="text-slate-300">·</span>}
                  {data.sellers.office && (
                    <>
                      <span className="text-slate-400">Calls and orders:</span>
                      <span className="font-medium text-slate-700">{data.sellers.office}</span>
                    </>
                  )}
                </span>
              )}
            </HeadLine>
            <ContactLine>
              {customer.phone && (
                <a
                  href={`tel:${customer.phone.replace(/[^\d+]/g, "")}`}
                  className="inline-flex items-center gap-1 font-medium text-slate-800 hover:text-emerald-700"
                >
                  <Phone className="size-3.5 text-slate-400" />
                  {customer.phone}
                </a>
              )}
              {customer.email ? (
                <a
                  href={`mailto:${customer.email}`}
                  className="inline-flex min-w-0 items-center gap-1 hover:text-emerald-700"
                >
                  <Mail className="size-3.5 shrink-0 text-slate-400" />
                  <span className="truncate">{customer.email}</span>
                </a>
              ) : (
                can.add && (
                  <button
                    type="button"
                    onClick={() => setEditing(true)}
                    className="inline-flex items-center gap-1 font-medium text-emerald-800 hover:underline"
                  >
                    <Mail className="size-3.5 shrink-0 text-slate-400" />
                    Add email
                  </button>
                )
              )}
              {(customer.address || customer.city) && (
                <span className="inline-flex min-w-0 items-center gap-1">
                  <MapPin className="size-3.5 shrink-0 text-slate-400" />
                  <span className="truncate">
                    {[customer.address, customer.city].filter(Boolean).join(", ")}
                  </span>
                  {work.directionsHref && (
                    <a
                      href={work.directionsHref}
                      target="_blank"
                      rel="noreferrer"
                      className="ml-1 shrink-0 font-semibold text-emerald-800 hover:underline"
                    >
                      Directions
                    </a>
                  )}
                </span>
              )}
              {customer.kind === "doctor" && customer.specialty && (
                <span className="text-slate-500">{customer.specialty}</span>
              )}
              {customer.worksAt && customer.worksAtId ? (
                <Link
                  to={`/customers/${customer.worksAtId}`}
                  state={{ from: here }}
                  className="font-medium text-emerald-800 hover:underline"
                >
                  Works at {customer.worksAt}
                </Link>
              ) : (
                // Where a doctor works, a press away (29 Nov: "Hospital not known" on every doctor).
                customer.kind === "doctor" &&
                can.add &&
                !me?.viewedBy && (
                  <button type="button" onClick={() => setEditing(true)} className="font-medium text-emerald-800 hover:underline">
                    Works at: add his hospital
                  </button>
                )
              )}
              {/* The doctor who sent a patient (29 Nov). */}
              {patient && data.sentBy && (
                <Link to={`/customers/${data.sentBy.id}`} state={{ from: here }} className="font-medium text-emerald-800 hover:underline">
                  Sent by {data.sentBy.name}
                </Link>
              )}
            </ContactLine>
          </>
        }
        right={
          <HeadBox
            cells={
              patient
                ? // Not Owed and Paid again: "Their medicines and money" below has them (29 Nov, the
                  // walk); their next refill instead, near the top on a phone.
                  [
                    {
                      label: "Points",
                      value: data.points ? data.points.balance.toLocaleString("en-PH") : "—",
                    },
                    { label: "Pays", value: <span className="block leading-tight whitespace-normal">{pays}</span> },
                    {
                      label: "Next refill",
                      value: <span className="block leading-tight whitespace-normal">{data.refill.nextOn ? dayLabel(data.refill.nextOn) : "Not set"}</span>,
                    },
                  ]
                : [
                    // The words wrap in the box, not cut (29 Nov, the walk: "In advan…" on a phone).
                    { label: "Pays", value: <span className="block leading-tight whitespace-normal">{pays}</span> },
                    {
                      label: "Credit limit",
                      value: customer.creditLimit ? peso(customer.creditLimit) : "None",
                    },
                    {
                      label: "Credit left",
                      value: creditLeft === null ? "—" : peso(creditLeft),
                      tone: creditLeft !== null && creditLeft <= 0 ? "bad" : undefined,
                    },
                  ]
            }
            note={
              customer.review === "to_review" && can.manage ? (
                <Button
                  small
                  variant="primary"
                  onClick={review}
                  disabled={action.busy}
                  className="h-6 px-2 text-[11px]"
                >
                  <Check className="size-3.5" /> Mark checked
                </Button>
              ) : customer.licenceNo ? (
                <span className="truncate">
                  {customer.kind === "doctor" ? "PRC" : "LTO"} {customer.licenceNo}
                  {customer.licenceExpires
                    ? ` · valid until ${dayLabel(customer.licenceExpires)}`
                    : ""}
                </span>
              ) : (
                <span className="truncate text-slate-400">Customer no. {customer.code}</span>
              )
            }
          />
        }
      >
        {fromRefills ? (
          <RefillFlow data={data} state={fromRefills} onCall={() => work.run("call")} canOrder={work.can.order} />
        ) : (
          work.seller !== "desk" && <NextCard flat steps={work.steps} run={work.run} bar={work.actions} />
        )}
        <Glance
          title={patient ? "Their medicines and money" : "Their buying"}
          // A doctor's patients beside what he bought, a press away (29 Nov, decision 8): the
          // figure is the panel's and My prescriptions' referral row's.
          actions={
            data.sent && data.sent.year.orders > 0 ? (
              <a href="#sent" className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-[12px] font-semibold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100">
                <HeartHandshake className="size-3.5" aria-hidden="true" />
                Patients he sent: {peso(data.sent.year.value)} · {count(data.sent.year.orders)} {data.sent.year.orders === 1 ? "order" : "orders"}, 12 months
              </a>
            ) : undefined
          }
          tiles={[
            // The old system's orders count in the big number (26 Nov: "Orders 0 · ₱0" read as a new
            // customer though they had bought three times); the small line says how many were there.
            {
              label: "Orders",
              value: count(totals.orders + (before?.orders ?? 0)),
              sub: before?.orders
                ? totals.orders
                  ? `${count(before.orders)} in the old system`
                  : `all in the old system${before.lastOn ? `, last ${day(before.lastOn)}` : ""}`
                : totals.lastOrderAt
                  ? `last ${day(totals.lastOrderAt)}`
                  : "none yet",
            },
            {
              label: "Bought",
              value: peso(totals.bought + (before?.bought ?? 0)),
              sub: before?.bought
                ? totals.bought
                  ? `${peso(before.bought)} in the old system`
                  : "all in the old system"
                : "all orders",
            },
            {
              label: "Paid",
              value: peso(totals.paid),
              tone: "good",
              // What was paid in the old system isn't kept here; said so, not read as nothing paid. A
              // guarantee letter's rest the company let go is not paid: said apart (29 Nov, R5).
              sub:
                [before?.orders ? "in this system" : null, (totals.letGo ?? 0) > 0 ? `${peso(totals.letGo ?? 0)} let go` : null]
                  .filter(Boolean)
                  .join(" · ") || undefined,
            },
            {
              label: "Owed now",
              value: peso(totals.owed),
              tone: totals.owed > 0 ? "warn" : undefined,
            },
            {
              label: "Overdue",
              value: peso(totals.overdue),
              tone: totals.overdue > 0 ? "bad" : undefined,
            },
            {
              label: "Medicines",
              value: count(data.medicines.length),
              sub: data.medicines[0]
                ? `latest ${data.medicines[0].name}`
                : before?.orders
                  ? "old orders: see Prices given"
                  : undefined,
            },
          ]}
        />
      </RecordHead>
      <Problem message={action.problem?.message} />

      {/* Everything on one page, as the medicine page: their buying on the left, money, details
          and what happened on the right; the parts in the order this seller works them (25 Nov). */}
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[2_1_34rem] flex-col gap-4">
          {leftParts.map(([key, part]) => (
            <Fragment key={key}>{part}</Fragment>
          ))}
        </div>
        <div className="flex min-w-0 flex-[1_1_20rem] flex-col gap-4">
          {doctorsFirst && <Doctors data={data} canAdd={can.add && !me?.viewedBy} />}
          {/* Statement of account sits once, under ⋯ More at the top (29 Nov, the walk: it was there
              and here); this card stays for a patient's credit left and Finance's terms. */}
          {((patient && customer.creditLimit) || can.credit) && (
            <SideCard title="Money">
              {/* Bought, paid and owed are Their buying's figures (this CRM's and the earlier
                  system's together), and credit left is in the box at the top: said once, not again
                  here with this CRM's alone (28 Nov: ₱3.8M bought there, ₱0 here). A patient's head
                  box has no credit left, so theirs stays. */}
              {patient && customer.creditLimit ? (
                <SideRows
                  rows={[["Credit left", peso(creditLeft ?? 0), (creditLeft ?? 0) <= 0 ? "bad" : undefined]]}
                />
              ) : null}
              {can.credit && (
                <button
                  type="button"
                  onClick={() => setTermsOpen(true)}
                  className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Change terms or credit limit
                </button>
              )}
            </SideCard>
          )}
          {!refillFirst && !patient && refillCard}
          {me && ["finance", "admin", "ceo", "management"].includes(me.role) && (
            <CreditCard customerId={customer.id} />
          )}
          <Details data={data} />
          {["hospital", "distributor", "drugstore"].includes(customer.kind) && (
            // What's next's "Papers" scrolls here.
            <div id="papers" className="scroll-mt-20">
              <LicencePapers data={data} />
            </div>
          )}
          {customer.kind === "hospital" && !doctorsFirst && <Doctors data={data} canAdd={can.add && !me?.viewedBy} />}
          <FilesPanel customerId={customer.id} kind={customer.kind} canAdd={can.add && !me?.viewedBy} />
          <Activity data={data} />
        </div>
      </div>

      {termsOpen && (
        <TermsDialog
          id={customer.id}
          name={customer.name}
          terms={customer.paymentTerms}
          days={customer.paymentDays}
          limit={customer.creditLimit}
          onClose={() => setTermsOpen(false)}
        />
      )}
      {work.dialogs}
      {editing && (
        <CustomerDialog
          can={can}
          kinds={data.kinds}
          detail={data}
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  );
}

const PILL = "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold";
const statusTone = (status: string) =>
  status === "completed"
    ? "bg-emerald-50 text-emerald-700"
    : status === "cancelled"
      ? "bg-slate-100 text-slate-500"
      : status === "on_hold" || status === "exception"
        ? "bg-rose-50 text-rose-700"
        : "bg-sky-50 text-sky-700";
const invoiceTone = (tone: string) =>
  tone === "bad"
    ? "bg-rose-50 text-rose-700"
    : tone === "good"
      ? "bg-emerald-50 text-emerald-700"
      : tone === "warn"
        ? "bg-amber-50 text-amber-800"
        : "bg-slate-100 text-slate-600";

function Orders({ data, before }: { data: CustomerPage; before?: number }) {
  // The count says what the list under it holds (29 Nov, the walk: "Orders · 3" stood over 4 rows,
  // the cancelled one among them): the orders, then the cancelled ones apart, folded, never lost.
  const live = data.orders.filter((order) => order.status !== "cancelled");
  const cancelled = data.orders.filter((order) => order.status === "cancelled");
  // An order's row opens the order itself (29 Nov, the full check: an Online desk order opened its
  // enquiry); its case is under Enquiries.
  const row = (order: CustomerPage["orders"][number]) => (
    <li key={order.id}>
      <Link
        to={`/orders/${order.id}`}
        state={{ from: `/customers/${data.customer.id}` }}
        className={`flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-slate-50 sm:px-5 ${order.status === "cancelled" ? "opacity-70" : ""}`}
      >
                <div className="w-28 shrink-0">
                  <div className="text-sm font-semibold text-slate-900">{order.code}</div>
                  <div className="text-[11px] text-slate-500">{day(order.at)}</div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm text-slate-700">{order.medicines ?? "—"}</div>
                  <div className="text-[11px] text-slate-500">
                    MedRep {order.medrep}
                    {order.raisedBy !== order.medrep ? ` · placed by ${order.raisedBy}` : ""}
                    {/* How it is paid, a guarantee letter one way among the others (29 Nov). */}
                    {order.way ? ` · ${order.way}` : ""}
                  </div>
                </div>
                <span className="w-24 shrink-0 text-right text-sm font-semibold text-slate-900 tabular-nums">
                  {peso(order.total)}
                </span>
                <span className={`${PILL} ${statusTone(order.status)}`}>{order.statusLabel}</span>
                {order.invoice && (
                  <span className={`${PILL} ${invoiceTone(order.invoice.state.tone)}`}>
                    {order.invoice.state.word}
                  </span>
                )}
      </Link>
    </li>
  );
  return (
    <SectionPanel
      icon={ShoppingBag}
      title={`Orders · ${count(data.totals.orders)}${before ? ` · ${count(before)} more in the old system` : ""}`}
      flush
    >
      {live.length === 0 ? (
        <div className="p-4 sm:p-5">
          <div className="rounded-xl border border-dashed border-slate-200">
            <EmptyState title={before ? "No order here yet." : "No orders yet."}>
              {before ? "Their orders in the old system are under Prices given." : "Their orders show here once one is placed."}
            </EmptyState>
          </div>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">{live.map(row)}</ul>
      )}
      {cancelled.length > 0 && (
        <details className="border-t border-slate-100">
          <summary className="cursor-pointer px-4 py-2.5 text-xs font-semibold text-slate-500 hover:text-slate-800 sm:px-5">
            Cancelled · {count(cancelled.length)} (not counted above)
          </summary>
          <ul className="divide-y divide-slate-100 border-t border-slate-100">{cancelled.map(row)}</ul>
        </details>
      )}
    </SectionPanel>
  );
}

/** The patients a doctor sent (Aryan, 29 Nov, decision 8: "a doctor's own page shows the patients
 *  he sent, beside what he bought, with their money"): the orders naming him as the doctor who sent
 *  the patient, a guarantee letter's among them, as My prescriptions' and Headquarters' "Doctor
 *  referral" rows count them (this month, the last 12 months, not paid yet: their figures), each
 *  HQ's part when more than one; each order with its patient, its HQ, its value and where its money
 *  stands. A row opens its order; the patient's name opens the patient. */
function SentPatients({ data }: { data: CustomerPage }) {
  const open = useOpenOnPress();
  const sent = data.sent;
  if (!sent) return null;
  const here = `/customers/${data.customer.id}`;
  const monthName = new Date(`${sent.month}-01T00:00:00Z`).toLocaleDateString("en-PH", { month: "long", timeZone: "UTC" });
  const orders = (n: number) => `${count(n)} ${n === 1 ? "order" : "orders"}`;
  // Where an order's money stands, in the words of a doctor's history (29 Nov).
  const state = (order: NonNullable<CustomerPage["sent"]>["orders"][number]) =>
    order.orderId !== null && !order.invoiced
      ? { word: "not invoiced yet", tone: "text-slate-500" }
      : order.pending >= 100
        ? { word: `${peso(order.pending)} not paid yet`, tone: "font-semibold text-amber-700" }
        : order.orderId !== null
          ? { word: "paid", tone: "text-emerald-700" }
          : null;
  return (
    // The head's "Patients he sent" lands here.
    <div id="sent" className="scroll-mt-24">
      <SectionPanel icon={HeartHandshake} title={`Patients he sent · ${orders(sent.year.orders)} in 12 months`} flush>
        {sent.year.orders === 0 ? (
          <div className="p-4 sm:p-5">
            <div className="rounded-xl border border-dashed border-slate-200">
              <EmptyState title="No patient sent in the last 12 months.">
                An order naming him as the doctor who sent the patient shows here, with its money.
              </EmptyState>
            </div>
          </div>
        ) : (
          <>
            <dl className="grid grid-cols-3 border-b border-slate-100">
              <div className="min-w-0 border-r border-slate-100 px-3 py-3 sm:px-4">
                <dt className="text-[11px] leading-tight font-semibold text-slate-500">{monthName}</dt>
                <dd className="mt-0.5 text-[15px] font-bold tracking-tight text-slate-900 tabular-nums sm:text-lg">{peso(sent.thisMonth.value)}</dd>
                <div className="text-[11px] text-slate-500">{orders(sent.thisMonth.orders)}</div>
              </div>
              <div className="min-w-0 border-r border-slate-100 px-3 py-3 sm:px-4">
                <dt className="text-[11px] leading-tight font-semibold text-slate-500">Last 12 months</dt>
                <dd className="mt-0.5 text-[15px] font-bold tracking-tight text-slate-900 tabular-nums sm:text-lg">{peso(sent.year.value)}</dd>
                <div className="text-[11px] text-slate-500">
                  {orders(sent.year.orders)} · {count(sent.year.patients)} {sent.year.patients === 1 ? "patient" : "patients"}
                </div>
              </div>
              <div className="min-w-0 px-3 py-3 sm:px-4">
                <dt className="text-[11px] leading-tight font-semibold text-slate-500">Not paid yet</dt>
                <dd
                  className={`mt-0.5 text-[15px] font-bold tracking-tight tabular-nums sm:text-lg ${sent.pending >= 100 ? "text-amber-700" : "text-slate-900"}`}
                >
                  {peso(sent.pending >= 100 ? sent.pending : 0)}
                </dd>
                {/* What waits for approval isn't invoiced yet: apart, never in "not paid yet". */}
                <div className="text-[11px] text-slate-500">{sent.waiting > 0 ? `${peso(sent.waiting)} more not invoiced yet` : "invoiced, unpaid"}</div>
              </div>
            </dl>
            {sent.hqs.length > 1 && (
              <p className="border-b border-slate-100 px-4 py-2 text-[12px] text-slate-600 sm:px-5">
                Through{" "}
                {sent.hqs
                  .map((one) => `${one.hq ?? one.person ?? "no HQ"} ${peso(one.value)} (${orders(one.orders)})`)
                  .join(" · ")}
              </p>
            )}
            <ul className="divide-y divide-slate-100">
              {sent.orders.map((order) => {
                const money = state(order);
                return (
                  // The patient's name whole, the order's value and where it stands on the right,
                  // on a phone too (one card a row).
                  <li
                    key={`${order.code}-${order.day}`}
                    onClick={order.orderId ? open(`/orders/${order.orderId}`) : undefined}
                    className={`flex items-start gap-3 px-4 py-3 sm:px-5 ${order.orderId ? "cursor-pointer hover:bg-slate-50" : ""}`}
                  >
                    <div className="min-w-0 flex-1">
                      {order.patientId && order.patient ? (
                        <Link
                          to={`/customers/${order.patientId}`}
                          state={{ from: here }}
                          className="text-sm font-semibold break-words text-emerald-800 hover:underline"
                        >
                          {order.patient}
                        </Link>
                      ) : (
                        <span className="text-sm font-semibold text-slate-700">{order.patient ?? "—"}</span>
                      )}
                      <div className="text-[11.5px] text-slate-500">
                        {order.code} · {day(order.day)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {[order.letter ? "Guarantee letter" : "Referral", order.hq, order.person].filter(Boolean).join(" · ")}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1 text-right">
                      <span className="text-sm font-semibold text-slate-900 tabular-nums">{peso(order.value)}</span>
                      <span className={`${PILL} max-w-[9.5rem] bg-sky-50 text-right leading-tight whitespace-normal text-sky-700`}>{order.status}</span>
                      {money && <span className={`text-[11.5px] ${money.tone}`}>{money.word}</span>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
        {sent.older.orders > 0 && (
          <p className="border-t border-slate-100 px-4 py-2.5 text-[12px] text-slate-500 sm:px-5">
            {orders(sent.older.orders)} ({peso(sent.older.value)}) before {day(sent.since)}: not in the figures above.
          </p>
        )}
      </SectionPanel>
    </div>
  );
}

function Medicines({ data }: { data: CustomerPage }) {
  return (
    <SectionPanel
      icon={PillIcon}
      title={`Medicines bought · ${count(data.medicines.length)}`}
      flush
    >
      {data.medicines.length === 0 ? (
        <div className="p-4 sm:p-5">
          <div className="rounded-xl border border-dashed border-slate-200">
            <EmptyState title="Nothing bought yet.">The medicines they buy show here.</EmptyState>
          </div>
        </div>
      ) : (
        <>
        {/* On a phone one line a medicine, nothing slid off to the side (29 Nov, the walk). */}
        <ul className="divide-y divide-slate-100 sm:hidden">
          {data.medicines.map((medicine) => (
            <li key={medicine.id}>
              <Link to={`/medicines/${medicine.id}`} className="flex items-start justify-between gap-3 px-4 py-2.5 text-sm hover:bg-slate-50">
                <span className="min-w-0">
                  <span className="block font-semibold break-words text-slate-900">{medicine.label ?? medicineLabel(medicine.name, medicine.strength)}</span>
                  <span className="text-[11.5px] text-slate-500">
                    {count(medicine.qty)} pieces{medicine.freeQty ? ` (${count(medicine.freeQty)} free)` : ""} · {count(medicine.times)}{" "}
                    {medicine.times === 1 ? "order" : "orders"} · last {day(medicine.lastAt)}
                    {medicine.lastPrice !== null ? ` · ${peso(medicine.lastPrice)} a piece` : ""}
                  </span>
                </span>
                <b className="shrink-0 tabular-nums">{peso(medicine.amount)}</b>
              </Link>
            </li>
          ))}
        </ul>
        <div className="hidden overflow-x-auto sm:block">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/60 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                <th className="px-4 py-2.5 sm:px-5">Medicine</th>
                <th className="px-3 py-2.5 text-right">Orders</th>
                <th className="px-3 py-2.5 text-right">Pieces</th>
                <th className="px-3 py-2.5 text-right">Last price</th>
                <th className="px-3 py-2.5 text-right">Amount</th>
                <th className="px-4 py-2.5 sm:px-5">Last bought</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.medicines.map((medicine) => (
                <tr key={medicine.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 sm:px-5">
                    <Link
                      to={`/medicines/${medicine.id}`}
                      className="font-semibold text-slate-900 hover:text-emerald-700"
                    >
                      {medicine.label ?? medicineLabel(medicine.name, medicine.strength)}
                    </Link>
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{count(medicine.times)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {count(medicine.qty)}
                    {medicine.freeQty ? (
                      <span className="text-[11px] text-emerald-700">
                        {" "}
                        ({count(medicine.freeQty)} free)
                      </span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {medicine.lastPrice !== null ? peso(medicine.lastPrice) : "—"}
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                    {peso(medicine.amount)}
                  </td>
                  <td className="px-4 py-2.5 text-slate-500 sm:px-5">{day(medicine.lastAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}
    </SectionPanel>
  );
}

/** Their invoices, and their payments with what went back to them (exported for its test). */
export function Money({ data }: { data: CustomerPage }) {
  const refunds = data.refunds ?? [];
  const back = givenAndKept(refunds);
  // Their payments and what went back to them, newest first (on one day what went back after the money in).
  const moves = [
    ...data.payments.map((payment) => ({ kind: "payment" as const, day: payment.paidOn, payment })),
    ...refunds.map((refund) => ({ kind: "back" as const, day: refund.refundedOn, refund })),
  ].sort((a, b) => (a.day !== b.day ? (a.day < b.day ? 1 : -1) : a.kind === b.kind ? 0 : a.kind === "back" ? -1 : 1));
  return (
    <>
      <SectionPanel icon={FileText} title={`Invoices · ${count(data.invoices.length)}`} flush>
        {data.invoices.length === 0 ? (
          <div className="p-4 sm:p-5">
            <div className="rounded-xl border border-dashed border-slate-200">
            <EmptyState title="No invoices yet.">Their invoices show here as soon as there are any.</EmptyState>
          </div>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {data.invoices.map((invoice) => (
              <li key={invoice.id}>
                <Link
                  to={`/invoices/${invoice.id}`}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-slate-50 sm:px-5"
                >
                  <div className="w-32 shrink-0">
                    <div className="text-sm font-semibold text-slate-900">{invoice.code}</div>
                    <div className="text-[11px] text-slate-500">
                      {dayLabel(invoice.issuedOn)} · {invoice.orderCode}
                    </div>
                  </div>
                  {/* Its way, and the day it is due by (a guarantee letter's the agency hasn't paid
                      has none: it pays when it pays, 29 Nov). */}
                  <div className="min-w-0 flex-1 text-xs text-slate-500">
                    {[invoice.way, invoice.noDueDay ? null : `Due ${dayLabel(invoice.dueOn)}`].filter(Boolean).join(" · ")}
                  </div>
                  <span className="w-24 text-right text-sm tabular-nums text-slate-700">
                    {peso(invoice.total)}
                  </span>
                  {/* What is still owed; nothing owed says so once, the pill beside it saying how
                      (paid, settled with a letter's rest let go, cancelled): never "Paid | Paid"
                      (29 Nov, R5). */}
                  <span
                    className={`w-24 text-right text-sm font-semibold tabular-nums ${invoice.balance > 0 ? "text-rose-700" : "text-emerald-700"}`}
                  >
                    {invoice.balance > 0 ? peso(invoice.balance) : "Nothing owed"}
                  </span>
                  <span className={`${PILL} ${invoiceTone(invoice.state.tone)}`}>
                    {besideBalance(invoice.state).word}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </SectionPanel>
      <SectionPanel
        icon={Banknote}
        // What went back to them is listed with their payments, each as it is (29 Nov, R6: money given
        // back showed only in Activity): the payments less it are their "Paid".
        title={[
          `Payments received · ${count(data.payments.length)}`,
          ...(back.given.n ? [`given back · ${count(back.given.n)}`] : []),
          ...(back.kept.n ? [`kept as credit · ${count(back.kept.n)}`] : []),
        ].join(" · ")}
        flush
      >
        {moves.length === 0 ? (
          <div className="p-4 sm:p-5">
            <div className="rounded-xl border border-dashed border-slate-200">
            <EmptyState title="No payments yet.">Payments received from them show here.</EmptyState>
          </div>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {moves.map((move) =>
              move.kind === "payment" ? (
                <li
                  key={`payment-${move.payment.id}`}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm sm:px-5"
                >
                  <span className="w-28 shrink-0 text-slate-500">{dayLabel(move.payment.paidOn)}</span>
                  <span className="min-w-0 flex-1 text-slate-700">
                    {move.payment.methodLabel}
                    {move.payment.reference ? ` · ${move.payment.reference}` : ""}
                    <span className="text-xs text-slate-400"> · by {move.payment.by}</span>
                  </span>
                  <Link
                    to={`/invoices/${move.payment.invoiceId}`}
                    className="text-xs font-medium text-blue-700 hover:underline"
                  >
                    {move.payment.invoiceCode}
                  </Link>
                  <span className="w-24 text-right font-semibold text-emerald-700 tabular-nums">
                    {peso(move.payment.amount)}
                  </span>
                </li>
              ) : (
                <li
                  key={`back-${move.refund.id}`}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm sm:px-5"
                >
                  <span className="w-28 shrink-0 text-slate-500">{dayLabel(move.refund.refundedOn)}</span>
                  <span className="min-w-0 flex-1 text-slate-700">
                    {wentBack(move.refund)}
                    {move.refund.reference ? ` · ${move.refund.reference}` : ""}
                    <span className="text-xs text-slate-400"> · by {move.refund.by}</span>
                  </span>
                  <Link
                    to={`/invoices/${move.refund.invoiceId}`}
                    className="text-xs font-medium text-blue-700 hover:underline"
                  >
                    {move.refund.invoiceCode}
                  </Link>
                  <span className="w-24 text-right font-semibold text-slate-600 tabular-nums">
                    −{peso(move.refund.amount)}
                  </span>
                </li>
              ),
            )}
          </ul>
        )}
      </SectionPanel>
    </>
  );
}

function Cases({ data }: { data: CustomerPage }) {
  const cases = data.cases ?? [];
  return (
    <SectionPanel icon={Inbox} title={`Enquiries · ${count(cases.length)}`} flush>
      {cases.length === 0 ? (
        <div className="p-4 sm:p-5">
          <div className="rounded-xl border border-dashed border-slate-200">
            <EmptyState title="No enquiries on their number.">Enquiries from their phone number show here.</EmptyState>
          </div>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {cases.map((item) => (
            <li key={item.id}>
              <Link
                to={`/leads/${item.id}`}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-slate-50 sm:px-5"
              >
                <div className="w-28 shrink-0">
                  <div className="text-sm font-semibold text-slate-900">{item.code}</div>
                  <div className="text-[11px] text-slate-500">{day(item.at)}</div>
                </div>
                <div className="min-w-0 flex-1 truncate text-sm text-slate-700">
                  {item.request ?? "—"}
                </div>
                {item.owner && <span className="text-xs text-slate-500">{item.owner}</span>}
                {item.orderCode && (
                  <span className={`${PILL} bg-sky-50 text-sky-700`}>{item.orderCode}</span>
                )}
                <span
                  className={`${PILL} ${item.state === "lost" ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`}
                >
                  {item.state === "lost" ? "Lost" : "Open"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </SectionPanel>
  );
}

/** Who hands a patient to PAP (the API's HAND_OVER_ROLES; PAP itself starts its own cases). */
const HAND_OVER = ["medrep", "team_lead", "manager", "online"];

/** A patient's guarantee-letter cases at PAP (29 Nov, the walk: his page showed only a file row
 *  "Online case · ENQ-00015"): where each stands, what comes next, the agency, the doctor who sent
 *  him and its order, each opening the case. "Hand to PAP" when no case is open: the order form's
 *  own hand-over, with the patient filled in. */
function PapCases({ data, handOver }: { data: CustomerPage; handOver: boolean }) {
  const cases = data.papCases ?? [];
  const open = cases.some((one) => one.state === "open");
  if (cases.length === 0 && !handOver) return null;
  const here = `/customers/${data.customer.id}`;
  return (
    <SectionPanel
      icon={HeartHandshake}
      title={`Guarantee letter · PAP${cases.length ? ` · ${count(cases.length)}` : ""}`}
      flush
      actions={
        handOver && !open ? (
          <Link
            // The doctor who sent him goes along (?doctor=), for the window's "Doctor who sent them".
            to={`/orders/new?customer=${data.customer.id}&pap=1${data.sentBy ? `&doctor=${data.sentBy.id}` : ""}`}
            state={{ from: here }}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <HeartHandshake className="size-3.5" /> Hand to PAP
          </Link>
        ) : undefined
      }
    >
      {cases.length === 0 ? (
        <p className="px-4 py-3 text-sm text-slate-500 sm:px-5">
          No case at PAP. A patient paying by a guarantee letter goes to PAP: Hand to PAP, and PAP gets the letter. The sale stays yours.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {cases.map((one) => (
            <li key={one.id} className="px-4 py-3 sm:px-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <Link to={`/leads/${one.id}`} state={{ from: here }} className="font-semibold text-slate-900 hover:underline">
                  {one.code}
                  {one.agency ? ` · ${one.agency.toUpperCase()}` : ""}
                </Link>
                <span
                  className={`${PILL} ${one.state === "lost" ? "bg-rose-50 text-rose-700" : one.state === "open" ? "bg-sky-50 text-sky-700" : "bg-emerald-50 text-emerald-700"}`}
                >
                  {one.step ?? (one.state === "lost" ? "Lost" : "Open")}
                </span>
              </div>
              {one.next && <div className="mt-0.5 text-[13px] text-slate-700">Next: {one.next}</div>}
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-slate-500">
                {one.doctor && one.doctorId && (
                  <Link to={`/customers/${one.doctorId}`} state={{ from: here }} className="font-medium text-emerald-800 hover:underline">
                    Sent by {one.doctor}
                  </Link>
                )}
                {one.orderId && one.orderCode && (
                  <Link to={`/orders/${one.orderId}`} state={{ from: here }} className="hover:underline">
                    Order {one.orderCode}
                  </Link>
                )}
                {one.by && <span>PAP: {one.by}</span>}
                {one.handedBy && <span>Handed over by {one.handedBy}</span>}
                <span>{day(one.at)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </SectionPanel>
  );
}

const CALL_WORDS: Record<string, string> = {
  reached: "Talked",
  ordered: "Ordered",
  call_back: "Call back",
  no_answer: "No answer",
  not_interested: "Not interested",
  won_back: "Won back",
};

/** The phone calls logged with them (29 Nov, the walk: "Log a call" here saved a call that showed
 *  nowhere on the page): who called, what came of it, when to call next; all of them on Calls. */
function PhoneCalls({ data, onLog }: { data: CustomerPage; onLog?: () => void }) {
  const calls = data.calls ?? { count: 0, rows: [] };
  // The calls page as the person's menu names it ("My phone calls" for an Rx CHC).
  const callsPage = useMenuLabel("/calls", "Calls");
  return (
    <SectionPanel
      icon={PhoneCall}
      title={`Phone calls · ${count(calls.count)}`}
      flush
      actions={
        onLog ? (
          <button type="button" onClick={onLog} className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:underline">
            <Plus className="size-3.5" /> Log a call
          </button>
        ) : undefined
      }
    >
      {calls.rows.length === 0 ? (
        <p className="px-4 py-3 text-sm text-slate-500 sm:px-5">
          No call logged with them yet. A call logged here shows here and with all your calls on{" "}
          <Link to="/calls" className="font-semibold text-emerald-800 hover:underline">
            {callsPage}
          </Link>
          .
        </p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {calls.rows.map((call) => (
            <li key={call.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-4 py-2.5 text-sm sm:px-5">
              <span className="w-28 shrink-0 text-[12px] text-slate-500 tabular-nums">{dayLabel(call.at.slice(0, 10))} {call.at.slice(11)}</span>
              <span className="min-w-0 flex-1">
                <span className="font-medium text-slate-900">{CALL_WORDS[call.outcome] ?? call.outcome}</span>
                {call.person && <span className="text-slate-500"> · {call.person}</span>}
                {call.note && <span className="block text-slate-600">{call.note}</span>}
              </span>
              {call.nextOn && <span className="text-[12px] text-slate-500">call next {dayLabel(call.nextOn)}</span>}
            </li>
          ))}
        </ul>
      )}
      {calls.rows.length > 0 && (
        <Link to="/calls" className="block border-t border-slate-100 px-4 py-2.5 text-xs font-semibold text-emerald-800 hover:bg-slate-50 sm:px-5">
          {callsPage}: every customer →
        </Link>
      )}
    </SectionPanel>
  );
}

function Doctors({ data, canAdd }: { data: CustomerPage; canAdd: boolean }) {
  const [adding, setAdding] = useState(false);
  return (
    <SectionPanel
      icon={Stethoscope}
      title={`Doctors here · ${count(data.doctors.length)}`}
      flush
      actions={
        // A doctor tied to this hospital from here (29 Nov, the walk: "Doctors here · 0" with no
        // way to add one; his own page has "Works at" too).
        canAdd ? (
          <button type="button" onClick={() => setAdding(true)} className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:underline">
            <Plus className="size-3.5" /> Add a doctor here
          </button>
        ) : undefined
      }
    >
      {data.doctors.length === 0 ? (
        <div className="p-4 sm:p-5">
          <div className="rounded-xl border border-dashed border-slate-200">
            <EmptyState art={<NoInvoicesArt size={72} />} title="No doctor tied to this hospital yet.">
              {canAdd ? "Add a doctor here, or say where a doctor works on his own page." : "Doctors who work here show here."}
            </EmptyState>
          </div>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {data.doctors.map((doctor) => (
            <li key={doctor.id}>
              <Link
                to={`/customers/${doctor.id}`}
                state={{ from: `/customers/${data.customer.id}` }}
                className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-slate-50 sm:px-5"
              >
                <span className="font-semibold text-slate-900">{doctor.name}</span>
                {doctor.specialty && <span className="text-slate-500">{doctor.specialty}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {adding && <AddDoctorHere hospital={data.customer} onClose={() => setAdding(false)} />}
    </SectionPanel>
  );
}

/** Ties one of the person's doctors to this hospital (his "Works at"). */
function AddDoctorHere({ hospital, onClose }: { hospital: CustomerPage["customer"]; onClose: () => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const [find, setFind] = useState("");
  const found = useQuery({
    queryKey: ["customers", "list", "doctor", find.trim(), "works-at"],
    queryFn: () => api<CustomerList>(`/api/customers?kind=doctor&q=${encodeURIComponent(find.trim())}`),
  });
  const rows = found.data?.rows ?? [];
  async function pick(doctorId: number) {
    const done = await action.run(() => api(`/api/customers/${doctorId}/works-at`, { body: { hospitalId: hospital.id } }));
    if (done) {
      // His page and his field details ("Hospital / firm") both read it.
      await Promise.all([queries.invalidateQueries({ queryKey: ["customers"] }), queries.invalidateQueries({ queryKey: ["mr"] })]);
      onClose();
    }
  }
  return (
    <Dialog title={`A doctor who works at ${hospital.name}`} sub="Pick one of your doctors; his page then says where he works." onClose={onClose} busy={action.busy}>
      <div className="flex flex-col gap-3">
        <input
          className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
          placeholder="Search a doctor by name or PRC number"
          aria-label="Search a doctor"
          value={find}
          onChange={(event) => setFind(event.target.value)}
        />
        <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
          {rows.length === 0 && (
            <li className="px-3 py-3 text-sm text-slate-500">{found.isPending ? "Reading…" : "No doctor matches. Try another name or number."}</li>
          )}
          {rows.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                disabled={action.busy || row.worksAt === hospital.name}
                onClick={() => void pick(row.id)}
                className="flex w-full items-baseline justify-between gap-2 px-3 py-2.5 text-left text-sm hover:bg-slate-50 disabled:opacity-60"
              >
                <span className="min-w-0">
                  <span className="block font-semibold text-slate-900">{row.name}</span>
                  <span className="text-[11.5px] text-slate-500">
                    {[row.prc ? `PRC ${row.prc}` : null, row.specialty, row.worksAt ? `works at ${row.worksAt}` : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="shrink-0 text-xs font-semibold text-emerald-800">{row.worksAt === hospital.name ? "Here" : "Add"}</span>
              </button>
            </li>
          ))}
        </ul>
        <Problem message={action.problem?.message} />
      </div>
    </Dialog>
  );
}

const PAPER_NAMES: { kind: CustomerPaperKind; label: string }[] = [
  { kind: "bir_2303", label: "BIR 2303" },
  { kind: "lto_permit", label: "LTO permit" },
  { kind: "business_permit", label: "Business permit" },
];

/** A licensed customer's papers (the hub's three) and what of its list is still missing:
 *  Management checks the customer with it; anyone who looks after it can add a paper. */
function LicencePapers({ data }: { data: CustomerPage }) {
  const queries = useQueryClient();
  const action = useAction();
  async function add(kind: CustomerPaperKind, file: File) {
    await action.run(async () => {
      const form = new FormData();
      form.set("kind", kind);
      form.set("file", file);
      await api(`/api/customers/${data.customer.id}/papers`, { body: form });
    });
    await queries.invalidateQueries({ queryKey: ["customers"] });
  }
  return (
    <SectionPanel icon={Paperclip} title="Licence and papers">
      {data.missing.length > 0 ? (
        <div className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <b>Missing:</b> {data.missing.join(", ")}
        </div>
      ) : (
        <div className="mb-2 text-xs text-good">Licence and papers complete.</div>
      )}
      <ul className="flex flex-col">
        {PAPER_NAMES.map((paper) => {
          const kept = data.papers.filter((one) => one.kind === paper.kind);
          const latest = kept.at(-1);
          return (
            <li
              key={paper.kind}
              className="flex items-center justify-between gap-3 border-b border-slate-100 py-2 text-sm last:border-b-0"
            >
              <span className="min-w-0">
                <span className="block text-slate-900">{paper.label}</span>
                {latest && (
                  <a
                    href={`/api/customer-papers/${latest.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="block truncate text-xs text-brand hover:underline"
                  >
                    {latest.name} · {latest.by}, {timeLabel(latest.at)}
                  </a>
                )}
              </span>
              <label className="inline-flex h-8 shrink-0 cursor-pointer items-center rounded-lg px-2 text-xs font-semibold text-brand hover:bg-brand-tint">
                {latest ? "Add newer" : "Attach"}
                <input
                  type="file"
                  accept={PAPER_ACCEPT}
                  className="sr-only"
                  disabled={action.busy}
                  onChange={(event) => {
                    const chosen = event.target.files?.[0];
                    if (chosen) void add(paper.kind, chosen);
                    event.target.value = "";
                  }}
                />
              </label>
            </li>
          );
        })}
      </ul>
      <Problem message={action.problem?.message} />
    </SectionPanel>
  );
}

function Details({ data }: { data: CustomerPage }) {
  const { customer } = data;
  const rows: [string, ReactNode][] = [
    ["Customer no.", customer.code],
    ["Kind", data.kinds.find((entry) => entry.key === customer.kind)?.label ?? customer.kind],
    ["Phone", customer.phone],
    ["Email", customer.email],
    ["Address", customer.address],
    ["City", customer.city],
    // Its HQ, never the territory's whole name (28 Nov).
    [
      "HQ",
      customer.hq
        ? `${customer.hq}${customer.channel ? ` · ${customer.channel}` : ""}`
        : customer.area
          ? customer.channel
          : "No HQ",
    ],
    ["MedRep", customer.medrep],
    ["Specialty", customer.specialty],
    ["Works at", customer.worksAt],
    // A doctor's PRC number shows once, in the box at the top (29 Nov, the walk: three times).
    [customer.kind === "doctor" ? "PRC licence" : "Licence to operate", customer.kind === "doctor" ? null : customer.licenceNo],
    ["Licence owner", customer.licenceOwner],
    ["LTO type", customer.ltoType],
    ["Licence issued", customer.licenceIssued ? dayLabel(customer.licenceIssued) : null],
    ["Licence valid until", customer.licenceExpires ? dayLabel(customer.licenceExpires) : null],
    ["TIN", customer.tin],
    [
      "Pays",
      // A guarantee-letter patient by the letter, never "60 days after delivery" (29 Nov).
      customer.letter ??
        (customer.paymentTerms === "days"
          ? `${customer.paymentDays} days after delivery`
          : customer.paymentTerms === "cod"
            ? "Cash on delivery"
            : "In advance"),
    ],
    ["Credit limit", customer.creditLimit ? peso(customer.creditLimit) : null],
    ["Added by", `${customer.addedBy} · ${timeLabel(customer.addedAt)}`],
    ["Checked by", customer.reviewedBy],
    ["Note", customer.note],
  ];
  const shown = rows.filter(([, value]) => value !== null && value !== undefined && value !== "");
  return (
    <SectionPanel icon={ClipboardList} title="Details">
      <dl className="flex flex-col">
        {shown.map(([label, value]) => (
          <div
            key={label}
            className="flex justify-between gap-4 border-b border-slate-100 py-2 text-sm last:border-b-0"
          >
            <dt className="shrink-0 text-slate-500">{label}</dt>
            <dd className="min-w-0 text-right font-medium break-words text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
    </SectionPanel>
  );
}

function Activity({ data }: { data: CustomerPage }) {
  return (
    <SectionPanel icon={ActivityIcon} title="Activity on their orders">
      {data.events.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200">
            <EmptyState art={<NoInvoicesArt size={72} />} title="Nothing yet.">What happens on their orders shows here.</EmptyState>
          </div>
      ) : (
        <ol className="flex flex-col gap-3">
          {data.events.map((event) => (
            <li key={event.id} className="text-[13px] leading-snug">
              <div className="text-slate-700">
                <Link
                  to={`/orders/${event.orderId}`}
                  className="font-semibold text-slate-900 hover:text-emerald-700"
                >
                  {event.orderCode}
                </Link>{" "}
                {event.message}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-400">
                {event.by} · {timeLabel(event.at)}
              </div>
            </li>
          ))}
        </ol>
      )}
    </SectionPanel>
  );
}

/** Finance or Management sets how a customer pays: in advance, on delivery, or on credit with its
 *  days, and the credit limit. New orders take these; placed orders keep theirs. */
function TermsDialog({
  id,
  name,
  terms,
  days,
  limit,
  onClose,
}: {
  id: number;
  name: string;
  terms: string;
  days: number | null;
  limit: number | null;
  onClose: () => void;
}) {
  const action = useAction();
  const queries = useQueryClient();
  const [paymentTerms, setTerms] = useState(terms || "advance");
  const [paymentDays, setDays] = useState(days ? String(days) : "30");
  const [credit, setCredit] = useState(limit ? String(limit / 100) : "");
  async function save() {
    const done = await action.run(() =>
      api(`/api/customers/${id}/credit`, {
        body: {
          paymentTerms,
          paymentDays: paymentTerms === "days" ? Number(paymentDays) || null : null,
          creditLimit: credit.trim() ? Math.round(Number(credit) * 100) : null,
        },
      }),
    );
    if (done) {
      await queries.invalidateQueries({ queryKey: ["customers"] });
      onClose();
    }
  }
  const field =
    "h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-emerald-600 focus:outline-none";
  return (
    <Dialog
      title={`How ${name} pays`}
      sub="New orders take these; orders already placed keep their own."
      onClose={onClose}
      busy={action.busy}
    >
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600">Payment terms</span>
          <select
            value={paymentTerms}
            onChange={(event) => setTerms(event.target.value)}
            className={field}
          >
            <option value="advance">Pays in advance</option>
            <option value="cod">Cash on delivery</option>
            <option value="days">On credit</option>
          </select>
        </label>
        {paymentTerms === "days" && (
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-600">Days to pay, from delivery</span>
            <input
              value={paymentDays}
              onChange={(event) => setDays(event.target.value)}
              inputMode="numeric"
              className={field}
            />
          </label>
        )}
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-600">
            Credit limit (₱, empty for none)
          </span>
          <input
            value={credit}
            onChange={(event) => setCredit(event.target.value)}
            inputMode="decimal"
            className={field}
            placeholder="No limit"
          />
        </label>
        <Problem message={action.problem?.message} />
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} disabled={action.busy}>
            {action.busy ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** The customer's credit: Zoho's open credit notes and money kept from a bill, used on an invoice
 *  by Finance (the order's Paid step). Shown only when there is some. */
function CreditCard({ customerId }: { customerId: number }) {
  const query = useQuery({
    queryKey: ["finance", "credit", customerId],
    queryFn: () => api<CustomerCredit>(`/api/customers/${customerId}/credit`),
  });
  const credit = query.data;
  if (!credit || credit.total === 0) return null;
  return (
    <section className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 shadow-sm">
      <h2 className="text-sm font-semibold text-slate-900">Credit · {peso(credit.total)}</h2>
      <p className="mt-0.5 text-[12px] text-slate-600">
        Theirs to use on an invoice (Finance, on the order's Paid step).
      </p>
      <ul className="mt-2 flex flex-col gap-1 text-[13px]">
        {credit.sources.map((one) => (
          <li key={`${one.kind}:${one.id}`} className="flex justify-between gap-2">
            <span>
              {one.kind === "zoho" ? `Credit note ${one.number}` : `Kept from ${one.number}`}
              <span className="block text-[11px] text-slate-500">{dayLabel(one.day)}</span>
            </span>
            <b className="tabular-nums">{peso(one.left)}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}

const FILE_FROM: Record<CustomerFiles["files"][number]["source"], string> = {
  customer: "Customer's papers",
  order: "Order",
  case: "Online case",
  sample: "Samples given",
};
/** Every file about the customer in one list (ERP phase 4): their papers, their orders' papers,
 *  their cases' files, the doctor's acknowledgements of samples; each opens in a new tab. */
/** What may be uploaded on a customer's own page (26 Nov: "walang upload files dito?"): a patient's
 *  prescription and valid ID, a business's papers, and any other file. */
const UPLOAD_KINDS: Record<string, [CustomerPaperKind, string][]> = {
  patient: [
    ["prescription", "Prescription"],
    ["valid_id", "Valid ID"],
    ["other", "Other file"],
  ],
  business: [
    ["bir_2303", "BIR 2303"],
    ["lto_permit", "LTO permit"],
    ["business_permit", "Business permit"],
    ["other", "Other file"],
  ],
  other: [["other", "Other file"]],
};

function FilesPanel({ customerId, kind, canAdd }: { customerId: number; kind: string; canAdd: boolean }) {
  const queries = useQueryClient();
  const action = useAction();
  const kinds =
    UPLOAD_KINDS[kind === "patient" ? "patient" : ["hospital", "distributor", "drugstore"].includes(kind) ? "business" : "other"] ?? [];
  const [what, setWhat] = useState<CustomerPaperKind>(kinds[0]?.[0] ?? "other");
  const query = useQuery({
    queryKey: ["customers", "files", customerId],
    queryFn: () => api<CustomerFiles>(`/api/customers/${customerId}/files`),
  });
  // A business's licence papers are listed once, in "Licence and papers" (29 Nov, the walk: twice).
  const licensed = ["hospital", "distributor", "drugstore"].includes(kind);
  const files = (query.data?.files ?? []).filter(
    (file) => !(licensed && file.source === "customer" && ["bir_2303", "lto_permit", "business_permit"].includes(file.kind)),
  );
  async function upload(file: File) {
    const done = await action.run(async () => {
      const form = new FormData();
      form.set("kind", what);
      form.set("file", file);
      await api(`/api/customers/${customerId}/papers`, { body: form });
    });
    if (done) await queries.invalidateQueries({ queryKey: ["customers"] });
  }
  return (
    <SectionPanel icon={Paperclip} title={`Files${files.length ? ` (${files.length})` : ""}`}>
      {canAdd && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <select
            aria-label="What file"
            value={what}
            onChange={(event) => setWhat(event.target.value as CustomerPaperKind)}
            className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700"
          >
            {kinds.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-brand hover:bg-brand-tint">
            <Paperclip className="size-3.5" /> {action.busy ? "Uploading…" : "Upload a photo or PDF"}
            <input
              type="file"
              accept={PAPER_ACCEPT}
              className="sr-only"
              disabled={action.busy}
              onChange={(event) => {
                const chosen = event.target.files?.[0];
                if (chosen) void upload(chosen);
                event.target.value = "";
              }}
            />
          </label>
          <Problem message={action.problem?.message} />
        </div>
      )}
      {!files.length &&
        (query.isPending ? (
          <p className="text-sm text-slate-500">Reading…</p>
        ) : (
          <EmptyState art={<NoInvoicesArt size={72} />} title="No file yet.">
            {licensed
              ? "Their orders' and cases' files and sample acknowledgements show here; the licence papers are in their own box."
              : "Their papers, their orders' and cases' files and sample acknowledgements show here."}
          </EmptyState>
        ))}
      <ul className="divide-y divide-slate-100">
        {files.slice(0, 50).map((file) => (
          <li key={file.url} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2 text-sm">
            <a href={file.url} target="_blank" rel="noreferrer" className="min-w-0 truncate font-medium text-brand hover:underline">
              {file.name}
            </a>
            <span className="text-xs text-slate-500">
              {FILE_FROM[file.source]} · {file.kind.replace(/_/g, " ")}
              {file.record && file.link && (
                <>
                  {" · "}
                  <Link to={file.link} className="hover:underline">
                    {file.record}
                  </Link>
                </>
              )}{" "}
              {/* The day in Manila, as the orders say it (29 Nov: it read the phone's own clock). */}
              · {file.by} · {new Date(file.at.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00")).toLocaleDateString("en-PH", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Manila" })}
            </span>
          </li>
        ))}
      </ul>
    </SectionPanel>
  );
}
