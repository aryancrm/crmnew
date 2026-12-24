// A person's own leave and forms: the vacation and sick leave left this year (with HR's
// adjustments), asking for leave (up to five papers, such as a medical certificate; vacation leave
// a week ahead), filing official business, work from home, overtime (with its type; a team lead
// files it for someone under them too), the daily accomplishment report or an incident report,
// asking for a day of their attendance to be put right, their signature for the printouts, and
// what they asked for with whoever decided it. Approved leave is revoked before it starts; a form
// is revoked until decided, and one HR returned is sent again fixed.

import type {
  AttendanceToday,
  EodActivity,
  FixLine,
  FormInput,
  FormKind,
  FormLine,
  FormStatus,
  IncidentType,
  LeaveKind,
  LeaveLine,
  MyLeave,
  OtType,
} from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BriefcaseBusiness, CalendarPlus, Camera, Clock, FileText, ImageUp, PenLine, Plus, Printer, Sunrise, Sunset, X } from "lucide-react";
import { type FormEvent, Fragment, type ReactNode, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ApiFailure, api } from "../api";
import { useMe } from "../auth";
import { FIELD } from "../org/dialogs";
import { smaller } from "../photo";
import { STRIP } from "../home/figures";
import { TickRing } from "../sellers/my-score";
import { Ring } from "../team/charts";
import { useHqNames } from "../team/hq-name";
import { manilaToday } from "../team/range";
import { Button, CARD, Dialog, Label, PageHead, PageState, Pager, Problem, Tabs, useAction, usePaged } from "../ui";
import { LEAVE_WORDS } from "./attendance-report";
import { FixDialog, FixLineRow } from "./corrections";
import { WordForm, formFile, previewForm } from "./form-preview";
import { LeaveDayPicker, type PickedDay, totalOf } from "./leave-day-picker";
import { DateInput, TimeInput } from "../pickers";
import { type DayKind, overtimeOf } from "@2mg/api/leave-rules";
import { SignatureDialog } from "./signature";
import { EmptyState } from "../no-results";

/** A second action beside the blue one: outlined, on white. */
const OUTLINED = "border border-slate-200 bg-white";

export const LEAVE_STATUS: Record<LeaveLine["status"], { word: string; tone: string }> = {
  asked: { word: "Pending", tone: "bg-amber-50 text-amber-800 ring-amber-200" },
  approved: { word: "Approved", tone: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  refused: { word: "Rejected", tone: "bg-rose-50 text-rose-700 ring-rose-200" },
  cancelled: { word: "Cancelled", tone: "bg-slate-100 text-slate-600 ring-slate-200" },
  revoked: { word: "Revoked", tone: "bg-slate-100 text-slate-600 ring-slate-200" },
};
export const FORM_STATUS: Record<FormStatus, { word: string; tone: string }> = {
  ...LEAVE_STATUS,
  returned: { word: "Returned for Revision", tone: "bg-orange-50 text-orange-800 ring-orange-200" },
};
export const spanWords = (from: string, to: string) => {
  const one = (day: string) =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString("en-PH", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
  return from === to ? one(from) : `${one(from)} – ${one(to)}`;
};
export const daysWords = (line: LeaveLine) =>
  (line.days === 0.5 ? "half a day" : `${line.days} ${line.days === 1 ? "day" : "days"}`) +
  (line.unpaidDays ? ` (${line.unpaidDays} without pay)` : "");
/** A leave's days: one stretch as "Mon, 15 Dec – Fri, 19 Dec", else each picked day (14 Dec 2026). */
export const datesWords = (line: Pick<LeaveLine, "from" | "to" | "dates">) => {
  const dates = line.dates ?? [];
  const span = Math.round((Date.parse(`${line.to}T00:00:00Z`) - Date.parse(`${line.from}T00:00:00Z`)) / 86_400_000) + 1;
  if (!dates.length || (dates.length === span && !dates.some((one) => one.half && dates.length > 1)))
    return spanWords(line.from, line.to);
  return dates
    .map((one) =>
      new Date(`${one.day}T00:00:00Z`).toLocaleDateString("en-PH", { day: "numeric", month: "short", timeZone: "UTC" }) +
      (one.half ? " (half)" : ""),
    )
    .join(", ");
};
const LEAD_ROLES = ["team_lead", "manager"];
/** What a person files, in the HR Portal's words and order. */
const ASK_KINDS: LeaveKind[] = ["vl", "sl", "lwop", "ml"];
const ASK_WORDS: Record<LeaveKind, string> = {
  vl: "Vacation Leave",
  sl: "Sick Leave",
  lwop: "Leave Without Pay (Unpaid)",
  ml: "Maternity / Paternity",
  other: "Other",
};
const dayWords = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/** A leave's papers as links: its first one (older rows) or each proof file. */
export function LeavePapers({ line }: { line: LeaveLine }) {
  const papers = line.files.length
    ? line.files.map((one) => ({ key: one.id, name: one.name, href: `/api/hr/leave/${line.id}/files/${one.id}` }))
    : line.file
      ? [{ key: 0, name: line.file.name, href: `/api/hr/leave/${line.id}/file` }]
      : [];
  if (!papers.length) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
      {papers.map((one) => (
        <a
          key={one.key}
          href={one.href}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
        >
          <FileText size={12} /> {one.name}
        </a>
      ))}
    </div>
  );
}

export function PrintLink({ to }: { to: string }) {
  return (
    <Link
      to={to}
      className="inline-flex h-8 items-center gap-1.5 rounded-[10px] px-2.5 text-[13px] font-semibold text-slate-600 hover:bg-slate-100"
    >
      <Printer size={14} /> Print
    </Link>
  );
}

/** My Leave › History's chips, in the HR Portal's order (All, Waiting, Approved, Denied), with our
 *  pills' words; then the two the HR Portal folds into All: cancelled and revoked. */
const HISTORY_VIEWS = ["all", "asked", "approved", "refused", "cancelled", "revoked"] as const;
type HistoryView = (typeof HISTORY_VIEWS)[number];

export function MyLeavePage() {
  const me = useMe().data;
  const [params] = useSearchParams();
  const query = useQuery({
    queryKey: ["leave", "mine"],
    queryFn: () => api<MyLeave>("/api/hr/leave/mine"),
  });
  // Two pages of the portal, with the HR Portal's names (the user, 14 Dec): My Leave (/me/leave) and
  // Request a Form (/me/leave?of=forms: forms and days to fix).
  const formsOnly = params.get("of") === "forms";
  const [asking, setAsking] = useState(params.get("new") === "1");
  const [filing, setFiling] = useState<{ kind: FormKind; head: boolean } | null>(null);
  const [formsView, setFormsView] = useState<FormsView>("forms");
  const [fixing, setFixing] = useState(false);
  const fixes = useQuery({
    queryKey: ["leave", "fixes", "mine"],
    queryFn: () => api<{ lines: FixLine[] }>("/api/hr/fixes/mine"),
  });
  const forms = useQuery({
    queryKey: ["leave", "forms", "mine"],
    queryFn: () => api<{ lines: FormLine[] }>("/api/hr/forms/mine"),
  });
  const data = query.data;
  // The HR Portal's two tabs (the user, 22 Dec: "copy the HR portal on their different tab for the
  // status of the leave"): My Leave (the credits and what still waits) and History (every leave,
  // with a chip for each status). The chips say what the pills say (15 Dec: Pending, Rejected).
  const [tab, setTab] = useState<"leave" | "history">(params.get("tab") === "history" ? "history" : "leave");
  const [view, setView] = useState<HistoryView>("all");
  const lines = data?.lines ?? [];
  const waiting = lines.filter((line) => line.status === "asked");
  const history = view === "all" ? lines : lines.filter((line) => line.status === view);
  // Ten at a time, as the HR Portal's My Leave (the user, 12 Dec: no long lists).
  const creditsPaged = usePaged(data?.credits ?? [], "", 10);
  const leavePaged = usePaged(waiting, "", 10);
  const historyPaged = usePaged(history, view, 10);
  const formLines = forms.data?.lines ?? [];
  const inView = (key: FormsView) =>
    key === "incident"
      ? formLines.filter((line) => line.kind === "incident")
      : formLines.filter((line) => line.kind !== "incident" && line.status === key);
  const formsPaged = usePaged(formsView === "forms" ? [] : inView(formsView), formsView, 20);
  const fixesPaged = usePaged(fixes.data?.lines ?? [], "", 10);
  if (!data) return <PageState query={query} what="your leave" />;
  const b = data.balances;
  // The tiles as My Hospitals' (Aryan, 27 Nov): touching, each its own colour; the days left in
  // My Score's circle of lines, white on the colour.
  const card = (label: string, balance: MyLeave["balances"]["vl"], tone: string) => (
    <div className={`flex items-center gap-4 p-4 ${tone}`}>
      <TickRing share={balance.allotted ? balance.left / balance.allotted : 0} color="#ffffff" track="rgba(255,255,255,0.35)" size={76}>
        <div className="text-[22px] leading-none font-medium tabular-nums">{balance.left}</div>
        {balance.allotted > 0 && <div className="mt-0.5 text-[10px] opacity-85">of {balance.allotted}</div>}
      </TickRing>
      <div className="min-w-0 text-sm">
        <div className="font-medium">{label} left</div>
        {balance.allotted ? (
          <div className="text-xs opacity-85">
            of {balance.allotted} this year · {balance.used} taken
            {balance.asked ? ` · ${balance.asked} waiting` : ""}
            {balance.adjusted
              ? ` · ${balance.adjusted > 0 ? "+" : "−"}${Math.abs(balance.adjusted)} by HR`
              : ""}
          </div>
        ) : (
          <div className="text-xs opacity-85">None while on probation</div>
        )}
      </div>
    </div>
  );
  return (
    <div className="flex flex-col gap-4">
      <PageHead
        title={formsOnly ? "Request a Form" : "My Leave"}
        sub={
          formsOnly
            ? "Pick a form, fill it in, and it goes straight to your supervisor. You'll be told here and in the bell once it's decided."
            : `${data.year} · your requests go to ${data.approver}${data.secondApprover ? ` and ${data.secondApprover}` : ""}`
        }
        actions={
          // Actions, not tabs (5 Dec: a tab changes the page, a button does something): each page's
          // usual one is the blue button (File a leave; File a form, Ask to fix a day beside it).
          formsOnly ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => setFixing(true)} className={OUTLINED}>
                <Clock size={15} aria-hidden="true" /> Ask to fix a day
              </Button>
            </div>
          ) : (
            <Button variant="primary" onClick={() => setAsking(true)}>
              <CalendarPlus size={15} aria-hidden="true" /> File a leave
            </Button>
          )
        }
      />
      {!formsOnly && (
        <Tabs<"leave" | "history">
          value={tab}
          onChange={setTab}
          tabs={[
            { key: "leave", label: "My Leave" },
            { key: "history", label: lines.length ? `History (${lines.length})` : "History" },
          ]}
        />
      )}
      {!formsOnly && tab === "leave" && (
        <>
      <div className="grid overflow-hidden rounded-2xl md:grid-cols-3 md:rounded-none">
        {card("Vacation leave", b.vl, STRIP[0] ?? "")}
        {card("Sick leave", b.sl, STRIP[3] ?? "")}
        <div className={`flex flex-col justify-center p-4 ${STRIP[4]}`}>
          <div className="text-xs font-medium opacity-85">Leave without pay</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {b.lwop.used}
          </div>
          <div className="mt-1 text-xs opacity-85">
            days taken{b.lwop.asked ? ` · ${b.lwop.asked} waiting` : ""}
          </div>
        </div>
      </div>
      {data.credits.length > 0 && (
        <section className={`${CARD} overflow-hidden`}>
          <h2 className="border-b border-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-900">
            HR's changes to your {data.year} credits
          </h2>
          <ul className="divide-y divide-slate-100 text-sm">
            {creditsPaged.shown.map((one) => (
              <li key={one.id} className="flex flex-wrap justify-between gap-2 px-4 py-2">
                <span>
                  <span className="font-semibold tabular-nums">
                    {one.days > 0 ? "+" : ""}
                    {one.days} {one.kind.toUpperCase()}
                  </span>{" "}
                  <span className="text-slate-700">{one.reason}</span>
                  {one.reversedBy ? <span className="text-xs text-slate-500"> · reversed</span> : null}
                </span>
                <span className="text-xs text-slate-500">{one.by}</span>
              </li>
            ))}
          </ul>
          <Pager paged={creditsPaged} />
        </section>
      )}
      <section className={`${CARD} overflow-hidden`}>
        <h2 className="border-b border-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-900">Waiting for a decision</h2>
        <ul className="divide-y divide-slate-100">
          {leavePaged.shown.map((line) => (
            <MyLine key={line.id} line={line} />
          ))}
          {waiting.length === 0 && (
            <li>
              <EmptyState title="No pending requests.">
                {lines.length
                  ? "Every leave you filed has its answer: see History."
                  : "Leave you file with File a leave shows here until it is decided, then under History."}
              </EmptyState>
            </li>
          )}
        </ul>
        <Pager paged={leavePaged} />
      </section>
        </>
      )}
      {!formsOnly && tab === "history" && (
        <section className={`${CARD} overflow-hidden`}>
          <div className="border-b border-slate-100 px-3 py-2.5">
            <Tabs<HistoryView>
              wrap
              value={view}
              onChange={setView}
              tabs={HISTORY_VIEWS.map((key) => ({
                key,
                label: key === "all" ? "All" : LEAVE_STATUS[key].word,
                count: key === "all" ? lines.length : lines.filter((line) => line.status === key).length,
              }))}
            />
          </div>
          <ul className="divide-y divide-slate-100">
            {historyPaged.shown.map((line) => (
              <MyLine key={line.id} line={line} />
            ))}
            {history.length === 0 && (
              <li>
                <EmptyState title={lines.length ? "No records found." : "No leave filed yet."}>
                  {lines.length ? null : "Press File a leave: it takes under a minute, and you'll see the decision here."}
                </EmptyState>
              </li>
            )}
          </ul>
          <Pager paged={historyPaged} />
        </section>
      )}
      {formsOnly && (
        <>
      <Tabs<FormsView>
        value={formsView}
        onChange={setFormsView}
        wrap
        tabs={FORMS_VIEWS.filter((one) => one.key !== "cancelled" || inView("cancelled").length).map((one) => ({
          key: one.key,
          label: one.label,
          count: one.key === "forms" ? undefined : inView(one.key).length,
        }))}
      />
      {formsView === "forms" ? (
        <section className={`${CARD} overflow-hidden`}>
          <ul className="divide-y divide-slate-100">
            {FORM_CARDS.filter((card) => !card.head || LEAD_ROLES.includes(me?.role ?? "")).map((card) => (
              <li key={card.key} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sky-50 text-sky-700" aria-hidden="true">
                  <card.icon size={16} />
                </span>
                <div className="min-w-40 flex-1">
                  <div className="font-semibold text-slate-900">{card.label}</div>
                  <div className="text-sm text-slate-600">{card.about}</div>
                  <div className="text-xs text-slate-500">
                    No form to download: fill in the details, preview the filled-in form, then send. The system writes and signs it for you.
                  </div>
                </div>
                <Button variant="primary" onClick={() => setFiling({ kind: card.kind, head: Boolean(card.head) })}>
                  Send
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <section className={`${CARD} overflow-hidden`}>
          <ul className="divide-y divide-slate-100">
            {formsPaged.shown.map((line) => (
              <FormLineRow key={line.id} line={line} approver={data.secondApprover ? `${data.approver}, also ${data.secondApprover}` : data.approver} />
            ))}
            {forms.data && formsPaged.shown.length === 0 && (
              <li>
                <EmptyState title="No records found.">Forms you send from the Forms tab appear here.</EmptyState>
              </li>
            )}
          </ul>
          <Pager paged={formsPaged} />
        </section>
      )}
      <section className={`${CARD} overflow-hidden`}>
        <h2 className="border-b border-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-900">
          Attendance Corrections
        </h2>
        <ul className="divide-y divide-slate-100">
          {fixesPaged.shown.map((line) => (
            <FixLineRow key={line.id} line={line} />
          ))}
          {fixes.data && fixes.data.lines.length === 0 && (
            <li className="px-4 py-6 text-center text-sm text-slate-500">
              None asked this year. Missed a time in or out? Ask to fix the day.
            </li>
          )}
        </ul>
        <Pager paged={fixesPaged} />
      </section>
        </>
      )}
      {asking && <AskDialog mine={data} onClose={() => setAsking(false)} />}
      {fixing && <FixDialog approver={data.approver} onClose={() => setFixing(false)} />}
      {filing && (
        <FormDialog approver={data.secondApprover ? `${data.approver}, also ${data.secondApprover}` : data.approver} start={filing.kind} head={filing.head} onClose={() => setFiling(null)} />
      )}
    </div>
  );
}

/** When something happened, as a day (Manila). */
const onDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Manila" });

/** One leave as the HR Portal's card (the user, 22 Dec: "it has a view details"): what, when, how
 *  long and where it stands, filed when and with whom; Details opens the whole of it. */
function MyLine({ line }: { line: LeaveLine }) {
  const [open, setOpen] = useState(false);
  const status = LEAVE_STATUS[line.status];
  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-slate-900">{LEAVE_WORDS[line.kind]} leave</span>
          <span className="text-slate-700">{datesWords(line)}</span>
          <span className="text-xs text-slate-500">{daysWords(line)}</span>
          <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1 ${status.tone}`}>{status.word}</span>
        </div>
        <div className="text-xs text-slate-500">
          {[
            `filed ${onDay(line.madeAt)}`,
            line.status === "asked"
              ? `with ${line.approver ?? "HR"}${line.secondApprover ? ` or ${line.secondApprover}` : ""}`
              : line.decidedAt
                ? `${status.word.toLowerCase()} ${onDay(line.decidedAt)}`
                : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </div>
      </div>
      <Button small className={OUTLINED} onClick={() => setOpen(true)}>
        Details
      </Button>
      {open && <LeaveDetails line={line} onClose={() => setOpen(false)} />}
    </li>
  );
}

/** The whole leave, as the HR Portal's details window: its days, pay, reason, papers, when it was
 *  filed, whom it went to and the decision; the buttons under it (cancel while it waits, take back
 *  approved leave before it starts, print), each asking first. With `who` it is a supervisor's or
 *  HR's look at someone's leave (Leave Requests): the person on top, Approve and Reject with a
 *  reason when it is theirs to decide (the user, 22 Dec: Vanessa couldn't view the leave). */
export function LeaveDetails({
  line,
  onClose,
  who,
}: {
  line: LeaveLine;
  onClose: () => void;
  who?: { name: string; team: string | null; month: string };
}) {
  const queries = useQueryClient();
  const action = useAction();
  const [asking, setAsking] = useState<"cancel" | "revoke" | "reject" | null>(null);
  const [reason, setReason] = useState("");
  const status = LEAVE_STATUS[line.status];
  const act = (path: string, body: unknown = {}) =>
    action.run(async () => {
      await api(`/api/hr/leave/${line.id}/${path}`, { body });
      await queries.invalidateQueries({ queryKey: ["leave"] });
      onClose();
    });
  const paid = Math.max(0, line.days - line.unpaidDays);
  const row = (label: string, value: ReactNode) => (
    <div className="grid gap-1 py-2 sm:grid-cols-[9rem_1fr] sm:gap-3">
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className="text-sm text-slate-800">{value}</dd>
    </div>
  );
  return (
    <Dialog title={`${ASK_WORDS[line.kind]}`} onClose={onClose} busy={action.busy}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        {who && (
          <span className="min-w-0 text-sm text-slate-800">
            <strong>{who.name}</strong>
            {who.team ? <span className="text-slate-500"> · {who.team}</span> : null}{" "}
            <Link to={who.month} className="text-xs font-semibold text-emerald-700 hover:underline">
              Attendance month
            </Link>
          </span>
        )}
        <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1 ${status.tone} ${who ? "ml-auto" : ""}`}>
          {status.word}
        </span>
      </div>
      <dl className="divide-y divide-slate-100">
        {row(
          "Dates",
          <>
            {datesWords(line)} · {daysWords(line)}
            {line.dates.length > 1 && (
              <ul className="mt-1 flex flex-wrap gap-1.5">
                {line.dates.map((one) => (
                  <li key={one.day} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700">
                    {dayWords(one.day)}
                    {one.half ? " · half" : ""}
                    {one.unpaid ? " · without pay" : ""}
                  </li>
                ))}
              </ul>
            )}
          </>,
        )}
        {line.unpaidDays > 0 &&
          row(
            "Pay",
            <>
              <strong>{line.unpaidDays} without pay</strong>
              {line.kind === "vl" || line.kind === "sl" ? ` · ${paid} charged to ${LEAVE_WORDS[line.kind].toLowerCase()} leave credits` : ""}
              <div className="text-xs text-slate-500">
                The credits did not cover the whole request; the rest was agreed as leave without pay when it was filed.
              </div>
            </>,
          )}
        {row("Reason", line.reason ? `“${line.reason}”` : "—")}
        {row(
          line.files.length > 1 ? "Documents" : "Document",
          line.files.length || line.file ? <LeavePapers line={line} /> : <span className="text-slate-500">none attached</span>,
        )}
        {row("Filed", `${onDay(line.madeAt)}${line.madeBy ? ` by ${line.madeBy}` : ""}`)}
        {row("Routed to", `${line.approver ?? "HR"}${line.secondApprover ? `, also ${line.secondApprover}` : ""}`)}
        {line.decidedAt &&
          row(
            "Decision",
            <>
              <strong>{status.word}</strong>
              {line.decidedBy ? ` by ${line.decidedBy}` : ""} on {onDay(line.decidedAt)}
              {line.decisionNote ? ` — “${line.decisionNote}”` : ""}
            </>,
          )}
        {line.revokedAt &&
          row(
            "Revoked",
            `${line.revokedBy ? `by ${line.revokedBy} ` : ""}on ${onDay(line.revokedAt)}${line.revokeReason ? ` — “${line.revokeReason}”` : ""}`,
          )}
      </dl>

      {asking === "cancel" && (
        <div className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          <strong>Cancel this leave request?</strong> It is kept as cancelled and its days are free again; to take them
          off after all, file again.
        </div>
      )}
      {asking === "reject" && (
        <div className="mt-3 flex flex-col gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-900">
          <strong>Reject this leave?</strong>
          <span>{who?.name ?? "The person"} is told, with your reason.</span>
          <Label text="Reason for rejection">
            <textarea className={FIELD} rows={2} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
          </Label>
        </div>
      )}
      {asking === "revoke" && (
        <div className="mt-3 flex flex-col gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          <strong>Revoke this approved leave?</strong>
          <span>
            It is kept as revoked, its days go back to {who ? "the person's" : "your"} credits, and whom it went to is told.
          </span>
          <Label text="Why (optional)">
            <textarea
              className={FIELD}
              rows={2}
              maxLength={500}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </Label>
        </div>
      )}
      <Problem message={action.problem?.message} />

      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        {asking ? (
          <>
            <Button className={OUTLINED} disabled={action.busy} onClick={() => setAsking(null)}>
              Keep it
            </Button>
            <Button
              variant="primary"
              disabled={action.busy || (asking === "reject" && !reason.trim())}
              onClick={() =>
                asking === "cancel"
                  ? act("cancel")
                  : asking === "reject"
                    ? act("decide", { approve: false, note: reason.trim() })
                    : act("revoke", { reason: reason.trim() || null })
              }
            >
              {asking === "cancel" ? "Cancel request" : asking === "reject" ? "Reject" : "Revoke leave"}
            </Button>
          </>
        ) : (
          <>
            {line.canPrint && <PrintLink to={`/hr/print/leave/${line.id}`} />}
            {line.canDecide && (
              <>
                <Button className={OUTLINED} onClick={() => setAsking("reject")}>
                  Reject
                </Button>
                <Button variant="primary" disabled={action.busy} onClick={() => act("decide", { approve: true, note: null })}>
                  Approve
                </Button>
              </>
            )}
            {line.canRevoke && (
              <Button className={OUTLINED} onClick={() => setAsking("revoke")}>
                Revoke leave
              </Button>
            )}
            {!line.canRevoke && line.canCancel && !line.canDecide && (
              <Button className={OUTLINED} onClick={() => setAsking("cancel")}>
                Cancel request
              </Button>
            )}
            <Button variant="primary" onClick={onClose}>
              Close
            </Button>
          </>
        )}
      </div>
    </Dialog>
  );
}

/** The HR Portal's "File a leave" (the user, 14 Dec 2026): the type, the days picked on a calendar
 *  (each whole or half), the reason, papers; days past the credits go without pay once agreed. */
function AskDialog({ mine, onClose }: { mine: MyLeave; onClose: () => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const today = manilaToday();
  // A paid type with less than half a day left can't be filed (the HR Portal's rule): greyed out,
  // and the types that can be filed come first.
  const short = (key: LeaveKind) =>
    (key === "vl" || key === "sl") && (mine.balances[key].allotted === 0 || mine.balances[key].left < 0.5);
  const options = ASK_KINDS.map((key) => ({ key, off: short(key) })).sort((a, b) => Number(a.off) - Number(b.off));
  const [kind, setKind] = useState<LeaveKind>(options.find((one) => !one.off)?.key ?? "lwop");
  const [picked, setPicked] = useState<PickedDay[]>([]);
  const [reason, setReason] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [agreed, setAgreed] = useState(false);
  const min = kind === "vl" ? mine.rules.earliestVl : mine.rules.earliest;
  const days = totalOf(picked);
  const needProof = kind === "sl" && days >= mine.rules.slProofFromDays;
  // Asked first: days past the credits go without pay on the same request.
  const unpaid = action.problem?.field === "unpaid" ? Number(action.problem.fields?.unpaid ?? 0) : 0;
  const reset = () => setAgreed(false);
  function pickKind(next: LeaveKind) {
    setKind(next);
    reset();
    // Days the new type can't take go: vacation leave's notice.
    const first = next === "vl" ? mine.rules.earliestVl : mine.rules.earliest;
    setPicked((now) => now.filter((one) => one.day >= first));
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    const done = await action.run(async () => {
      if (!picked.length) throw new ApiFailure(400, "invalid", "Pick at least one date.", "dates");
      if (!reason.trim()) throw new ApiFailure(400, "invalid", "Please enter the reason for your leave.", "reason");
      if (needProof && !files.length)
        throw new ApiFailure(400, "invalid", `Sick leave of ${mine.rules.slProofFromDays} days or more needs a medical certificate.`, "file");
      const body = new FormData();
      body.set("kind", kind);
      body.set("dates", JSON.stringify(picked));
      body.set("reason", reason.trim());
      if (unpaid && agreed) body.set("acceptUnpaid", "true");
      for (const file of files) body.append("file", await smaller(file));
      await api("/api/hr/leave/request", { body });
    });
    if (done) {
      await queries.invalidateQueries({ queryKey: ["leave"] });
      onClose();
    }
  }
  const goesTo = mine.approver !== "HR";
  return (
    <Dialog
      title="File a leave"
      sub={
        goesTo
          ? `Sent to ${mine.approver}${mine.secondApprover ? ` and ${mine.secondApprover}` : ""}, your supervisor on record, with a copy to HR. You will be told once it is approved or denied.`
          : "Sent to HR. You will be told once it is approved or denied."
      }
      onClose={onClose}
      busy={action.busy}
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="rounded-lg border-l-4 border-sky-400 bg-sky-50 px-3 py-2.5 text-sm text-slate-700">
          {goesTo ? (
            <>
              <span className="text-slate-500">Goes to </span>
              <strong className="text-slate-900">{mine.approver}</strong>
              {mine.approverTitle ? <span className="text-slate-500"> · {mine.approverTitle}</span> : null}
              <span className="text-slate-500"> · your supervisor on record. HR gets a copy.</span>
            </>
          ) : (
            <>
              <span className="text-slate-500">No supervisor on your record, so this goes to </span>
              <strong className="text-slate-900">HR</strong>
            </>
          )}
        </div>
        <Label text="Type" error={action.at("kind")}>
          <select value={kind} onChange={(event) => pickKind(event.target.value as LeaveKind)} className={FIELD}>
            {options.map(({ key, off }) => (
              <option key={key} value={key} disabled={off}>
                {ASK_WORDS[key]}
                {off
                  ? " — Insufficient leave"
                  : key === "vl"
                    ? ` — ${mine.balances.vl.left} left · file ${mine.rules.vlNoticeDays} days ahead`
                    : key === "sl"
                      ? ` — ${mine.balances.sl.left} left`
                      : ""}
              </option>
            ))}
          </select>
          <span className="text-xs text-slate-600">
            {kind === "vl"
              ? `Vacation leave needs ${mine.rules.vlNoticeDays} days' notice — earliest start ${dayWords(mine.rules.earliestVl)}.`
              : "Past dates can be filed, up to a month back."}
          </span>
        </Label>
        {kind === "vl" && (
          <div role="note" className="rounded-lg border-l-4 border-amber-400 bg-amber-50 px-3 py-2.5 text-sm text-slate-800">
            <strong>Vacation leave is filed at least {mine.rules.vlNoticeDays} days ahead.</strong> You can only pick dates from{" "}
            <strong>{dayWords(mine.rules.earliestVl)}</strong> onward.
          </div>
        )}
        <div>
          <LeaveDayPicker
            value={picked}
            onChange={(next) => {
              setPicked(next);
              reset();
            }}
            today={today}
            min={min}
            max={mine.rules.latest}
            minReason={
              kind === "vl"
                ? `Vacation leave needs ${mine.rules.vlNoticeDays} days' notice: the first day you can pick is ${dayWords(mine.rules.earliestVl)}`
                : "More than a month back"
            }
            workDays={mine.workDays}
            holidays={mine.holidays}
          />
          {action.at("dates") && <p className="mt-1 text-xs text-rose-700">{action.at("dates")}</p>}
        </div>
        <Label text="Reason *" error={action.at("reason")}>
          <textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={3}
            maxLength={1000}
            className={FIELD}
            placeholder={kind === "sl" ? "Illness or injury, e.g. fever and flu since Monday" : "Reason for the leave, e.g. family event in Cebu"}
          />
        </Label>
        <Label
          text={`Supporting document${needProof ? " *" : " (optional)"}`}
          error={action.at("file")}
        >
          <span className="flex flex-wrap items-center gap-2">
            {files.length < mine.rules.filesMax && (
              <span className="inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] border border-line bg-white px-3 py-2 text-[13px] font-semibold text-slate-700 shadow-sm hover:bg-hover">
                <Camera size={15} /> {files.length ? "Add another document" : "Attach a PDF or photo"}
                <input
                  type="file"
                  multiple
                  accept="image/*,application/pdf"
                  className="sr-only"
                  onChange={(event) =>
                    setFiles((now) => [...now, ...Array.from(event.target.files ?? [])].slice(0, mine.rules.filesMax))
                  }
                />
              </span>
            )}
            {files.map((file, index) => (
              <span key={`${file.name}-${index}`} className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-700">
                {file.name}
                <button
                  type="button"
                  aria-label={`Take off ${file.name}`}
                  onClick={() => setFiles((now) => now.filter((_, at) => at !== index))}
                  className="text-slate-400 hover:text-rose-700"
                >
                  <X size={12} />
                </button>
              </span>
            ))}
          </span>
          <span className="text-xs text-slate-600">
            {kind === "sl"
              ? needProof
                ? "Medical certificate, PDF or photo, up to 10 MB each"
                : `Optional for one day. Sick leave of ${mine.rules.slProofFromDays} days or more needs a medical certificate`
              : "PDF or photo of proof if you have one (ticket, invitation, letter), up to 10 MB each"}
            . Up to {mine.rules.filesMax} documents.
          </span>
        </Label>
        {kind === "sl" && (
          <div className="rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-700">
            <strong>Hand the original medical certificate to HR on the day you return to the office.</strong> The photo you
            attach here lets your supervisor decide now; the original is what goes on file.
          </div>
        )}
        {unpaid > 0 && (
          <div className="rounded-lg border-l-4 border-amber-400 bg-amber-50 px-3 py-2.5 text-sm text-slate-800">
            <p>
              {action.problem?.message} If you continue,{" "}
              <strong>
                {unpaid} {unpaid === 1 ? "day" : "days"} will be filed without pay
              </strong>{" "}
              on this same request: no salary for {unpaid === 1 ? "that day" : "those days"}. Or pick fewer days to fit what is left.
            </p>
            <label className="mt-2 flex items-center gap-2">
              <input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} className="size-4 accent-amber-600" />
              I understand and want to file them without pay
            </label>
          </div>
        )}
        <Problem message={unpaid ? null : action.general(["kind", "dates", "reason", "file"])} />
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={action.busy || (unpaid > 0 && !agreed)}>
            {action.busy
              ? "Filing…"
              : unpaid > 0
                ? `File with ${unpaid} ${unpaid === 1 ? "day" : "days"} without pay`
                : "Submit request"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export const FORM_WORDS: Record<FormKind, string> = {
  ob: "Official Business",
  wfh: "Work From Home",
  ot: "Overtime Form",
  eod: "Daily Accomplishment Report",
  incident: "Incident Report",
};
/** The HR Portal's Request a Form cards, in its order, with its words. */
const FORM_CARDS: { key: string; kind: FormKind; head?: boolean; label: string; about: string; icon: typeof FileText }[] = [
  { key: "ob", kind: "ob", label: "Official Business", about: "For official business outside the office — client visits, errands, fieldwork.", icon: BriefcaseBusiness },
  { key: "ot", kind: "ot", label: "Overtime Form", about: "File your overtime before you render it. Your supervisor signs it; HR can return it to be fixed.", icon: Clock },
  {
    key: "ot_head",
    kind: "ot",
    head: true,
    label: "Overtime Form (Head Requisition)",
    about: "For heads: file overtime for someone you are borrowing. You sign for the employee and as head, then it goes to HR.",
    icon: Clock,
  },
  { key: "wfh", kind: "wfh", label: "Work From Home", about: "A daily accomplishment report for a day worked from home or in the field.", icon: BriefcaseBusiness },
  { key: "eod", kind: "eod", label: "Daily Accomplishment Report", about: "What you worked on today, sent to HR and the reviewers at the end of the day.", icon: BriefcaseBusiness },
  { key: "incident", kind: "incident", label: "Incident Report", about: "Report a workplace incident (safety, conduct, or property) to your supervisor and HR.", icon: FileText },
];
/** The HR Portal's chips on Request a Form. */
type FormsView = "forms" | "asked" | "approved" | "refused" | "returned" | "revoked" | "cancelled" | "incident";
const FORMS_VIEWS: { key: FormsView; label: string }[] = [
  { key: "forms", label: "Forms" },
  { key: "asked", label: "Waiting" },
  { key: "approved", label: "Approved" },
  { key: "refused", label: "Denied" },
  { key: "returned", label: "Returned" },
  { key: "revoked", label: "Revoked" },
  { key: "cancelled", label: "Cancelled" },
  { key: "incident", label: "Incident reports" },
];
export const OT_WORDS: Record<OtType, string> = {
  regular: "Regular Day",
  rest: "Rest Day",
  legal: "Legal Holiday",
  special: "Special Non-Working Holiday",
  rest_legal: "Rest Day Falling on Legal Holiday",
  rest_special: "Rest Day Falling on Special Holiday",
  broken: "Broken Time",
};
const INCIDENT_TYPES: IncidentType[] = ["Safety / Accident", "Misconduct", "Property Damage", "Security", "Other"];
const hoursWords = (minutes: number) =>
  minutes % 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes / 60}h`;
export const formWhen = (line: FormLine) =>
  `${spanWords(line.day, line.day)}${line.from ? ` · ${clockOf(line.from)} – ${line.to ? clockOf(line.to) : ""} (${hoursWords(line.minutes)}${line.nightMinutes ? `, ${hoursWords(line.nightMinutes)} at night` : ""})` : ""}`;

/** A form as a line: what, when, where it stands, who decided it, and what can be done with it. */
export function FormLineRow({
  line,
  showPerson = false,
  approver = null,
}: {
  line: FormLine;
  showPerson?: boolean;
  /** Whom the person's own forms go to (to send a returned one again). */
  approver?: string | null;
}) {
  const queries = useQueryClient();
  const action = useAction();
  const [refusing, setRefusing] = useState<"refuse" | "return" | null>(null);
  const [resending, setResending] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [note, setNote] = useState("");
  // On Leave & forms the person shows after their HQ, "TAFT · Marwin Dy" (28 Nov).
  const { named } = useHqNames();
  const status =
    line.kind === "incident" && line.status === "approved"
      ? { word: "Taken in", tone: FORM_STATUS.approved.tone }
      : FORM_STATUS[line.status];
  const done = () => queries.invalidateQueries({ queryKey: ["leave"] });
  const post = (path: string, body: unknown = {}) =>
    action.run(async () => {
      await api(`/api/hr/forms/${line.id}/${path}`, { body });
      await done();
    });
  return (
    <li className="flex flex-col gap-2 px-4 py-3 lg:flex-row lg:items-start lg:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          {showPerson && <span className="font-semibold text-slate-900">{named(line.person.id, line.person.name)}</span>}
          <span className={showPerson ? "text-slate-700" : "font-semibold text-slate-900"}>
            {FORM_WORDS[line.kind]}
            {line.otType ? ` (${OT_WORDS[line.otType].toLowerCase()})` : ""}
          </span>
          <span className="text-slate-700">{formWhen(line)}</span>
          <span
            className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1 ${status.tone}`}
          >
            {status.word}
          </span>
        </div>
        <div className="text-xs text-slate-500">
          {[
            showPerson ? line.person.team : null,
            !showPerson && line.person.name && line.headBy && line.headBy !== line.person.name
              ? `for ${line.person.name}`
              : null,
            line.headBy ? `filed by ${line.headBy}` : null,
            line.place,
            line.reason,
            line.status === "asked" ? `with ${line.approver ?? "HR"}${line.secondApprover ? ` or ${line.secondApprover}` : ""}` : null,
            line.decidedBy && line.status !== "asked" ? `by ${line.decidedBy}` : null,
            line.revoked
              ? `revoked by ${line.revoked.by} (was ${line.revoked.from === "returned" ? "returned" : "waiting"} at ${line.revoked.stage === "hr" ? "HR" : "the approver"})`
              : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </div>
        {line.details && "activities" in line.details && (
          <ul className="mt-1 text-xs text-slate-600">
            {line.details.activities.map((one, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the activities are fixed as filed.
              <li key={index}>
                {one.timeIn && clockOf(one.timeIn)} – {one.timeOut && clockOf(one.timeOut)} · {one.details}
                {one.location ? ` · ${one.location}` : ""}
              </li>
            ))}
          </ul>
        )}
        {line.details && "stops" in line.details && (
          <ul className="mt-1 text-xs text-slate-600">
            {line.details.dayWeight === 0.5 && <li>Half day</li>}
            {line.details.stops.map((one, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the stops are fixed as filed.
              <li key={index}>
                Stop {index + 1}: {one.from ? `${one.from} → ` : ""}
                {one.to} · {one.purpose} · leaves {one.departure && clockOf(one.departure)}
                {one.return ? `, back ${clockOf(one.return)}` : ""}
              </li>
            ))}
          </ul>
        )}
        {line.details && "persons" in line.details && (
          <div className="mt-1 text-xs text-slate-600">
            {line.details.type}
            {line.details.otherText ? `: ${line.details.otherText}` : ""} · {line.details.time && clockOf(line.details.time)} at{" "}
            {line.details.location} · involved: {line.details.persons} · done: {line.details.action}
          </div>
        )}
        {line.status === "returned" && line.returnNote && (
          <div className="mt-1 text-xs text-orange-800">To fix: {line.returnNote}</div>
        )}
        {line.decisionNote && <div className="mt-1 text-xs text-rose-700">{line.decisionNote}</div>}
        <Problem message={action.problem?.message} />
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {refusing ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void (refusing === "return"
                ? post("return", { note: note || null })
                : post("decide", { approve: false, note: note || null }));
            }}
            className="flex items-center gap-2"
          >
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder={refusing === "return" ? "What to revise" : "Reason for rejection"}
              className="h-8 w-48 rounded-lg border border-slate-300 px-2 text-sm"
            />
            <Button small type="submit" disabled={action.busy}>
              {refusing === "return" ? "Return for revision" : "Reject"}
            </Button>
            <Button small variant="quiet" onClick={() => setRefusing(null)}>
              <X size={14} />
            </Button>
          </form>
        ) : (
          <>
            {line.canDecide && (
              <>
                <Button
                  small
                  variant="primary"
                  disabled={action.busy}
                  onClick={() => post("decide", { approve: true, note: null })}
                >
                  {line.kind === "incident" ? "Mark taken in" : "Approve"}
                </Button>
                {line.kind !== "incident" && (
                  <Button small onClick={() => setRefusing("refuse")}>
                    Reject
                  </Button>
                )}
              </>
            )}
            {line.canReturn && (
              <Button small variant="quiet" onClick={() => setRefusing("return")}>
                Return to fix
              </Button>
            )}
          </>
        )}
        {line.status !== "cancelled" && (
          <Button small variant="quiet" onClick={() => setViewing(true)}>
            <FileText size={14} /> View form
          </Button>
        )}
        {line.canPrint && <PrintLink to={`/hr/print/form/${line.id}`} />}
        {line.canResend && (
          <Button small variant="primary" onClick={() => setResending(true)}>
            Fix and send again
          </Button>
        )}
        {line.canRevoke && (
          <Button small variant="quiet" disabled={action.busy} onClick={() => post("revoke")}>
            Revoke
          </Button>
        )}
        {line.canCancel && !line.canDecide && !line.canRevoke && (
          <Button small variant="quiet" disabled={action.busy} onClick={() => post("cancel")}>
            Cancel it
          </Button>
        )}
      </div>
      {resending && (
        <FormDialog approver={approver ?? line.approver ?? "HR"} line={line} onClose={() => setResending(false)} />
      )}
      {viewing && (
        <WordForm
          title={FORM_WORDS[line.kind]}
          load={formFile(line.id)}
          onClose={() => setViewing(false)}
          downloadable
        />
      )}
    </li>
  );
}

const blankActivity = (): EodActivity => ({
  timeIn: "",
  timeOut: "",
  location: null,
  details: "",
  deadline: null,
  remarks: null,
});
type StopRow = { from: string; to: string; purpose: string; departure: string; return: string };
const blankStop = (): StopRow => ({ from: "", to: "", purpose: "", departure: "", return: "" });
const OB_STOPS_MAX = 15;
const ACTIVITIES_MAX = 200;
const NO_ONE = "No one else";
const plusDays = (day: string, days: number) => {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
};
const isSunday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() === 0;
const clockOf = (time: string) => {
  const [h, m] = time.split(":").map(Number) as [number, number];
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
const hoursOf = (minutes: number) => {
  const h = minutes / 60;
  return `${Number.isInteger(h) ? h : h.toFixed(1)}h`;
};

/** The HR Portal's words at the top of each form. */
const FORM_INTRO: Record<Exclude<FormKind, "ot">, string> = {
  ob: "One OB form covers one day: list every stop. Send it before the payroll cut-off (the 10th or the 25th) so the day is not counted as an absence. The system writes the form with your e-signature; your supervisor signs it when they approve.",
  wfh: "List what you worked on that day. The system writes the Daily Accomplishment Report with your e-signature; your superior signs it when they approve.",
  eod: "List what you worked on today. The system writes the Daily Accomplishment Report with your e-signature and sends it to HR; whoever reviews it signs it when they approve. It does not change your attendance.",
  incident:
    "Describe what happened. The system writes the Incident Report with your e-signature and sends it straight to HR. It does not affect your attendance.",
};
/** The Overtime Form's words, with the person's own working hours. */
const otIntro = (workStart: string, workEnd: string) =>
  `Fill in the details below. The system writes the Overtime Form with your e-signature; your supervisor signs it, and HR can return it to be fixed. ${clockOf(workEnd)} to 10 PM and 6 AM to ${clockOf(workStart)} count as regular overtime, 10 PM to 6 AM as night differential. The minimum is 1 hour, then 30-minute steps. 9 hours or more is less 1 hour for lunch.`;
const HEAD_INTRO =
  "For overtime by someone you are borrowing. Choose the employee, then fill in the details. The form carries their name; your e-signature goes on the Employee and Superior lines, and it goes straight to HR. The same overtime rules apply.";

/** One step of a form, as the HR Portal: "Step N · Label *"; the step to answer next is boxed,
 *  with what it needs. */
function Step({
  n,
  label,
  hint,
  current,
  children,
}: {
  n: number | null;
  label: string;
  hint: string;
  current: number;
  children: ReactNode;
}) {
  const open = n !== null && current === n;
  return (
    <div
      className={`flex flex-col gap-1.5 ${open ? "rounded-xl border border-slate-200 border-l-[3px] border-l-brand bg-white p-3.5" : ""}`}
    >
      <span className={`text-xs font-semibold ${open ? "text-brand" : "text-slate-600"}`}>
        {n !== null ? `Step ${n} · ` : ""}
        {label}
        <span className="text-rose-600"> *</span>
      </span>
      {open && <span className="text-xs font-semibold text-brand">Required: {hint}</span>}
      {children}
    </div>
  );
}
const Helper = ({ children }: { children: ReactNode }) => <span className="text-xs text-slate-500">{children}</span>;
/** A field inside a stop or an activity card: its name, a red * when required. */
const Cell = ({ label, need = false, wide = false, children }: { label: string; need?: boolean; wide?: boolean; children: ReactNode }) => (
  <label className={`flex min-w-0 flex-col gap-1 ${wide ? "sm:col-span-2" : ""}`}>
    <span className="text-xs font-semibold text-slate-600">
      {label}
      {need && <span className="text-rose-600"> *</span>}
    </span>
    {children}
  </label>
);
/** A card of a repeating list (Stop N, Activity N), with Remove when there is more than one. */
function RowCard({ title, onRemove, children }: { title: string; onRemove: (() => void) | null; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-slate-900">{title}</span>
        {onRemove && (
          <Button small variant="quiet" onClick={onRemove}>
            Remove
          </Button>
        )}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">{children}</div>
    </div>
  );
}

/** The Incident Report's Persons involved: coworkers picked by name, or No one else. */
function PersonsPicker({
  picked,
  onChange,
}: {
  picked: string[];
  onChange: (next: string[]) => void;
}) {
  const people = useQuery({
    queryKey: ["forms", "coworkers"],
    queryFn: () => api<{ id: number; name: string }[]>("/api/hr/forms/coworkers"),
  });
  const [typed, setTyped] = useState("");
  const [open, setOpen] = useState(false);
  const none = picked.includes(NO_ONE);
  const words = typed.trim().toLowerCase();
  const choices = [
    ...(picked.length ? [] : [NO_ONE]),
    ...(people.data ?? []).map((one) => one.name).filter((name) => !picked.includes(name)),
  ]
    .filter((name) => !words || name.toLowerCase().includes(words))
    .slice(0, 50);
  const pick = (name: string) => {
    onChange(name === NO_ONE ? [NO_ONE] : [...picked.filter((one) => one !== NO_ONE), name]);
    setTyped("");
    setOpen(false);
  };
  return (
    <div className="flex flex-col gap-1.5">
      {picked.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {picked.map((name) => (
            <span key={name} className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2.5 py-1 text-xs font-semibold text-brand">
              {name}
              <button
                type="button"
                aria-label={`Take ${name} off`}
                onClick={() => onChange(picked.filter((one) => one !== name))}
                className="rounded-full hover:bg-brand/15"
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
      {!none && (
        <div className="relative">
          <input
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            className={FIELD}
            placeholder={picked.length ? "Add another person…" : "Type a name or choose…"}
          />
          {open && choices.length > 0 && (
            <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
              {choices.map((name) => (
                <li key={name}>
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => pick(name)}
                    className={`block w-full px-3 py-1.5 text-left text-sm hover:bg-slate-50 ${name === NO_ONE ? "font-semibold text-slate-900" : "text-slate-700"}`}
                  >
                    {name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <Helper>
        {none
          ? "No one else was involved."
          : picked.length
            ? `${picked.length} chosen. Add as many as needed.`
            : "You can choose more than one person."}
      </Helper>
    </div>
  );
}

/** Filing a form, or sending a returned one again fixed (its kind and person stay): the HR
 *  Portal's steps, questions and words, form by form. */
function FormDialog({
  approver,
  line,
  start,
  head: headCard = false,
  onClose,
}: {
  approver: string;
  line?: FormLine;
  /** The card it was opened from (Request a Form): that form. */
  start?: FormKind;
  /** Head Requisition: overtime for someone the lead borrows. */
  head?: boolean;
  onClose: () => void;
}) {
  const queries = useQueryClient();
  const action = useAction();
  const me = useMe().data;
  const today = manilaToday();
  // Head Requisition: from its card, or a returned one the head sends again.
  const head = headCard || Boolean(line?.headBy);
  const kind: FormKind = line?.kind ?? start ?? "ob";
  const details = line?.details ?? null;
  const incidentWas = details && "persons" in details ? details : null;
  const obWas = details && "stops" in details ? details : null;
  const [day, setDay] = useState(line?.day ?? "");
  const [from, setFrom] = useState(line?.from ?? "");
  const [to, setTo] = useState(line?.to ?? "");
  const [reason, setReason] = useState(kind === "ob" ? "" : (line?.reason ?? ""));
  // "" = the date's own type of overtime (Regular Day, Rest Day, a holiday…); the only other
  // choice is Broken Time, as on the HR Portal.
  const [otType, setOtType] = useState<"" | "broken">(line?.otType === "broken" ? "broken" : "");
  const [forPerson, setForPerson] = useState(head && line ? String(line.person.id) : "");
  const [dayWeight, setDayWeight] = useState<1 | 0.5>(obWas?.dayWeight ?? 1);
  const [stops, setStops] = useState<StopRow[]>(
    obWas
      ? obWas.stops.map((one) => ({ from: one.from ?? "", to: one.to, purpose: one.purpose, departure: one.departure, return: one.return ?? "" }))
      : [blankStop()],
  );
  const [activities, setActivities] = useState<EodActivity[]>(
    details && "activities" in details ? details.activities : [blankActivity()],
  );
  const [incident, setIncident] = useState({
    time: incidentWas?.time ?? "",
    location: incidentWas?.location ?? "",
    type: (incidentWas?.type ?? "") as IncidentType | "",
    otherText: incidentWas?.otherText ?? "",
    action: incidentWas?.action ?? "",
  });
  const [persons, setPersons] = useState<string[]>(
    incidentWas ? (incidentWas.persons === NO_ONE || incidentWas.persons === "None" ? [NO_ONE] : incidentWas.persons.split(", ").filter(Boolean)) : [],
  );
  const team = useQuery({
    queryKey: ["attendance", "today", "team"],
    queryFn: () => api<AttendanceToday>("/api/hr/attendance"),
    enabled: head && !line,
  });
  const otDay = useQuery({
    queryKey: ["leave", "overtime-day", day, forPerson],
    queryFn: () =>
      api<{ dayKind: OtType; label: string; workStart: string; workEnd: string }>(
        `/api/hr/forms/overtime-day?day=${day}${forPerson ? `&for=${forPerson}` : ""}`,
      ),
    enabled: kind === "ot" && /^\d{4}-\d{2}-\d{2}$/.test(day) && (!head || Boolean(forPerson)),
  });
  // A regular day's overtime is before work (morning: it ends when the schedule starts) or after
  // it (afternoon: it starts when the schedule ends), as the HR Portal's Step 3; chosen, not assumed.
  const [half, setHalf] = useState<"" | "am" | "pm">(
    line?.kind === "ot" && line.otType === "regular" && line.from && line.to ? (line.from < line.to && line.to <= "12:00" ? "am" : "pm") : "",
  );
  const regular = kind === "ot" && otType === "" && otDay.data?.dayKind === "regular";
  useEffect(() => {
    if (!regular || !otDay.data || !half) return;
    const { workStart, workEnd } = otDay.data;
    if (half === "pm") {
      setFrom(workEnd);
      setTo((now) => (now > workEnd ? now : ""));
    } else {
      setTo(workStart);
      setFrom((now) => (now && now < workStart ? now : ""));
    }
  }, [regular, half, otDay.data]);
  // Every form carries the filer's e-signature: none saved yet, it is added here first (HR Portal).
  const signature = useQuery({
    queryKey: ["signature"],
    queryFn: () => api<{ signature: { image: string } | null }>("/api/hr/signature"),
  });
  const unsigned = Boolean(signature.data && !signature.data.signature);
  const [drawing, setDrawing] = useState<"draw" | "upload" | null>(null);
  // As the HR Portal: Confirm, check the answers, preview the filled-in form, then send.
  const [checked, setChecked] = useState(false);
  const [previewing, setPreviewing] = useState<FormInput | null>(null);
  const usedStops = stops.filter((one) => Object.values(one).some((value) => value.trim()));
  const usedActivities = activities.filter(
    (one) => one.timeIn || one.timeOut || one.details.trim() || one.location || one.deadline || one.remarks,
  );
  const personsText = persons.join(", ");
  const input = (): FormInput => ({
    kind,
    day,
    from: kind === "ot" ? from : null,
    to: kind === "ot" ? to : null,
    reason: kind === "incident" ? reason : kind === "ob" ? "" : reason,
    otType: kind === "ot" && otType ? otType : null,
    forPersonId: kind === "ot" && head && forPerson ? Number(forPerson) : null,
    stops:
      kind === "ob"
        ? usedStops.map((one) => ({
            from: one.from.trim() || null,
            to: one.to,
            purpose: one.purpose,
            departure: one.departure,
            return: one.return || null,
          }))
        : null,
    dayWeight: kind === "ob" ? dayWeight : null,
    activities: kind === "eod" || kind === "wfh" ? usedActivities : null,
    incident:
      kind === "incident"
        ? {
            time: incident.time,
            location: incident.location,
            type: incident.type as IncidentType,
            otherText: incident.otherText,
            persons: personsText,
            action: incident.action,
          }
        : null,
  });
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!checked) {
      setChecked(true);
      return;
    }
    const done = await action.run(() => api(line ? `/api/hr/forms/${line.id}/resend` : "/api/hr/forms", { body: input() }));
    if (done) {
      await queries.invalidateQueries({ queryKey: ["leave"] });
      onClose();
    } else setChecked(false);
  }
  const toHr = kind === "eod" || kind === "incident" || head;

  // ── The date rules (HR Portal) ──
  const keptDay = line?.day;
  const minDay =
    kind === "incident" ? plusDays(today, -30) : kind === "ot" ? plusDays(today, -7) : today;
  const dateOk =
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    (day === keptDay ||
      (day >= minDay && (kind !== "incident" || day <= today) && (kind === "ot" || kind === "incident" || !isSunday(day))));
  const dateProblem =
    !day || dateOk
      ? null
      : kind === "incident"
        ? day > today
          ? "The incident date cannot be in the future."
          : "Incidents are reported within 30 days. Talk to HR about anything older."
        : kind === "ot"
          ? "Overtime is filed before it happens. An emergency can be filed within the week after it."
          : day < today
            ? "File it for today or a later date."
            : "That date is a Sunday.";

  // ── Overtime: its hours, worked out as the server will ──
  const worked =
    kind === "ot" && otDay.data && /^\d\d:\d\d$/.test(from) && /^\d\d:\d\d$/.test(to)
      ? overtimeOf({ from, to, dayKind: otDay.data.dayKind as DayKind, workStart: otDay.data.workStart, workEnd: otDay.data.workEnd })
      : null;
  const timesOk = Boolean(worked && !("error" in worked));

  // ── Each step answered or not, in order: the first unanswered is the one boxed ──
  const stopReady = (one: StopRow) => Boolean(one.to.trim() && one.purpose.trim() && one.departure && (!one.return || one.return > one.departure));
  const activityReady = (one: EodActivity) => Boolean(one.timeIn && one.timeOut && one.details.trim());
  const steps: [string, boolean][] =
    kind === "ob"
      ? [
          ["Date of OB", dateOk],
          ["Itinerary", usedStops.length > 0 && usedStops.every(stopReady)],
        ]
      : kind === "wfh" || kind === "eod"
        ? [
            ["Date", dateOk],
            ["General purpose / project", Boolean(reason.trim())],
            ["Activities", usedActivities.length > 0 && usedActivities.every(activityReady)],
          ]
        : kind === "incident"
          ? [
              ["Date of incident", dateOk],
              ["Time of incident", Boolean(incident.time)],
              ["Location of incident", Boolean(incident.location.trim())],
              ["Type of incident", Boolean(incident.type) && (incident.type !== "Other" || Boolean(incident.otherText.trim()))],
              ["Description of incident", Boolean(reason.trim())],
              ["Persons involved", persons.length > 0],
              ["Immediate action taken", Boolean(incident.action.trim())],
            ]
          : [
              ["Date of overtime", dateOk],
              ["Type of OT", Boolean(otDay.data)],
              ...(regular ? ([["Before or after work", Boolean(half)]] as [string, boolean][]) : []),
              ["Time of overtime", timesOk],
              ["Reason for overtime", Boolean(reason.trim())],
            ];
  const current = steps.findIndex(([, ok]) => !ok) + 1;
  const missing = [
    ...(unsigned ? ["Your e-signature"] : []),
    ...(head && !forPerson ? ["Employee you are borrowing"] : []),
    ...steps.filter(([, ok]) => !ok).map(([label]) => label),
  ];

  /** What was typed, as the HR Portal's "Check your answers". */
  const answers = (): [string, string][] => {
    const list: [string, string][] = [];
    if (head) list.push(["Employee", team.data?.people.find((one) => String(one.personId) === forPerson)?.name ?? line?.person.name ?? ""]);
    if (kind === "ob") {
      list.push(["Date of OB", `${dayWords(day)} (${dayWeight === 0.5 ? "half day" : "whole day"})`]);
      usedStops.forEach((one, at) =>
        list.push([
          `Stop ${at + 1}`,
          `${one.from ? `${one.from} → ` : ""}${one.to} · ${one.purpose} · leaves ${one.departure ? clockOf(one.departure) : ""}${one.return ? `, back ${clockOf(one.return)}` : ""}`,
        ]),
      );
    }
    if (kind === "wfh" || kind === "eod") {
      list.push(["Date", dayWords(day)], ["Purpose / project", reason]);
      usedActivities.forEach((one, at) =>
        list.push([
          `Activity ${at + 1}`,
          [
            `${one.timeIn ? clockOf(one.timeIn) : ""} – ${one.timeOut ? clockOf(one.timeOut) : ""}`,
            one.details,
            one.location,
            one.deadline ? `deadline ${one.deadline}` : null,
            one.remarks,
          ]
            .filter(Boolean)
            .join(" · "),
        ]),
      );
    }
    if (kind === "incident")
      list.push(
        ["Date of incident", dayWords(day)],
        ["Time of incident", incident.time ? clockOf(incident.time) : ""],
        ["Location of incident", incident.location],
        ["Type of incident", incident.type === "Other" ? `Other: ${incident.otherText}` : incident.type],
        ["Description of incident", reason],
        ["Persons involved", personsText],
        ["Immediate action taken", incident.action],
      );
    if (kind === "ot") {
      list.push(["Date of overtime", dayWords(day)], ["Type of OT", otType ? OT_WORDS[otType] : (otDay.data?.label ?? "")]);
      if (regular) list.push(["Before or after work", half === "am" ? "Morning (before work)" : "Afternoon (after work)"]);
      list.push(["From – To", from && to ? `${clockOf(from)} – ${clockOf(to)}` : ""]);
      if (worked && !("error" in worked)) list.push(["Total hours", hoursOf(worked.minutes)]);
      list.push(["Reason for overtime", reason]);
    }
    return list;
  };
  const setActivity = (index: number, patch: Partial<EodActivity>) =>
    setActivities((now) => now.map((one, at) => (at === index ? { ...one, ...patch } : one)));
  const setStop = (index: number, patch: Partial<StopRow>) =>
    setStops((now) => now.map((one, at) => (at === index ? { ...one, ...patch } : one)));
  const intro = line
    ? `Change your answers, then send it again. The form is written again with your e-signature and goes to ${toHr ? "HR" : approver}.`
    : head
      ? HEAD_INTRO
      : kind === "ot"
        ? otIntro(otDay.data?.workStart ?? "07:00", otDay.data?.workEnd ?? "16:00")
        : FORM_INTRO[kind];
  const dayStart = otDay.data?.workStart ?? "07:00";
  // The overtime time boxes: on a regular day one end is the edge of the schedule.
  const sTime = regular ? 4 : 3;

  return (
    <Dialog
      title={line ? `Edit — ${head ? "Overtime Form (Head Requisition)" : FORM_WORDS[kind]}` : head ? "Overtime Form (Head Requisition)" : FORM_WORDS[kind]}
      sub={`It goes to ${toHr ? "HR" : approver}.`}
      onClose={onClose}
      busy={action.busy}
      wide={kind === "eod" || kind === "wfh" || kind === "ob"}
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        {checked && (
          <div className="flex flex-col gap-2">
            <div className="text-sm font-semibold text-slate-900">Check your answers</div>
            <dl className="grid grid-cols-[10rem_1fr] gap-x-3 gap-y-1.5 rounded-lg border border-slate-200 p-3 text-sm">
              {answers().map(([label, value]) => (
                <Fragment key={label}>
                  <dt className="text-slate-500">{label}</dt>
                  <dd className="whitespace-pre-wrap text-slate-900">{value || "—"}</dd>
                </Fragment>
              ))}
            </dl>
          </div>
        )}
        {unsigned && !checked && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-amber-900">Add your e-signature first</div>
              <div className="text-xs text-amber-800">
                Every form carries it above your name. Draw it or upload a photo of it once here; it is
                kept in{" "}
                <Link to="/profile" className="font-semibold underline">
                  My Profile
                </Link>{" "}
                for all your forms.
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button small variant="primary" onClick={() => setDrawing("draw")}>
                <PenLine size={14} /> Draw my signature
              </Button>
              <Button small onClick={() => setDrawing("upload")}>
                <ImageUp size={14} /> Upload a photo
              </Button>
            </div>
          </div>
        )}
        <div className={checked ? "hidden" : "flex flex-col gap-4"}>
          <p className="rounded-lg bg-slate-50 px-3 py-2.5 text-xs leading-relaxed text-slate-600">{intro}</p>

          {head && (
            <Step n={null} label="Employee you are borrowing" hint="" current={current}>
              {line ? (
                <div className={`${FIELD} bg-slate-50`}>{line.person.name}</div>
              ) : (
                <select value={forPerson} onChange={(event) => setForPerson(event.target.value)} className={FIELD}>
                  <option value="" disabled>
                    {team.isLoading ? "Loading…" : "Choose the employee…"}
                  </option>
                  {(team.data?.people ?? [])
                    .filter((one) => one.personId !== me?.id)
                    .map((one) => (
                      <option key={one.personId} value={one.personId}>
                        {one.name}
                      </option>
                    ))}
                </select>
              )}
              {action.at("forPersonId") && <span className="text-xs text-rose-700">{action.at("forPersonId")}</span>}
            </Step>
          )}

          {/* Step 1: the date, on every form. */}
          <Step
            n={1}
            label={kind === "ob" ? "Date of OB" : kind === "incident" ? "Date of incident" : kind === "ot" ? "Date of overtime" : "Date"}
            hint={kind === "incident" ? "pick the date of the incident." : "pick the date."}
            current={current}
          >
            <DateInput value={day} onChange={setDay} min={keptDay && keptDay < minDay ? keptDay : minDay} max={kind === "incident" ? today : undefined} />
            <Helper>
              {kind === "incident"
                ? "Today or up to 30 days back."
                : kind === "ot"
                  ? "File it before the overtime. An emergency can be filed within the week after it."
                  : "Today or a later date."}
            </Helper>
            {(dateProblem ?? action.at("day")) && <span className="text-xs text-rose-700">{dateProblem ?? action.at("day")}</span>}
            {kind === "ob" && (
              <select
                aria-label="How long"
                value={String(dayWeight)}
                onChange={(event) => setDayWeight(event.target.value === "0.5" ? 0.5 : 1)}
                className={`${FIELD} mt-1`}
              >
                <option value="1">Whole day</option>
                <option value="0.5">Half day</option>
              </select>
            )}
          </Step>

          {kind === "ob" && (
            <Step n={2} label="Itinerary" hint="add each stop: where you are going, why, and when you leave." current={current}>
              {stops.map((one, index) => (
                <RowCard
                  // biome-ignore lint/suspicious/noArrayIndexKey: stops are edited in place.
                  key={index}
                  title={`Stop ${index + 1}`}
                  onRemove={stops.length > 1 ? () => setStops((now) => now.filter((_, at) => at !== index)) : null}
                >
                  <Cell label="From">
                    <input value={one.from} maxLength={300} onChange={(event) => setStop(index, { from: event.target.value })} className={FIELD} placeholder="e.g. Office" />
                  </Cell>
                  <Cell label="To (destination)" need>
                    <input value={one.to} maxLength={300} onChange={(event) => setStop(index, { to: event.target.value })} className={FIELD} placeholder="e.g. BIR Makati" />
                  </Cell>
                  <Cell label="Purpose" need wide>
                    <input value={one.purpose} maxLength={300} onChange={(event) => setStop(index, { purpose: event.target.value })} className={FIELD} placeholder="e.g. Submit the monthly report" />
                  </Cell>
                  <Cell label="Departure" need>
                    <TimeInput value={one.departure} startAt={dayStart} onChange={(departure) => setStop(index, { departure })} />
                  </Cell>
                  <Cell label="Return">
                    <TimeInput value={one.return} startAt={one.departure || dayStart} onChange={(back) => setStop(index, { return: back })} />
                  </Cell>
                </RowCard>
              ))}
              {stops.length < OB_STOPS_MAX && (
                <div>
                  <Button small onClick={() => setStops((now) => [...now, blankStop()])}>
                    <Plus size={14} /> Add another stop
                  </Button>
                </div>
              )}
              {action.at("stops") && <span className="text-xs text-rose-700">{action.at("stops")}</span>}
            </Step>
          )}

          {(kind === "wfh" || kind === "eod") && (
            <>
              <Step n={2} label="General purpose / project" hint="what the day was for." current={current}>
                <input value={reason} onChange={(event) => setReason(event.target.value)} className={FIELD} placeholder="e.g. HR portal improvements" />
                {action.at("reason") && <span className="text-xs text-rose-700">{action.at("reason")}</span>}
              </Step>
              <Step n={3} label="Activities" hint="add what you worked on, with the time in and time out." current={current}>
                {activities.map((one, index) => (
                  <RowCard
                    // biome-ignore lint/suspicious/noArrayIndexKey: activities are edited in place.
                    key={index}
                    title={`Activity ${index + 1}`}
                    onRemove={activities.length > 1 ? () => setActivities((now) => now.filter((_, at) => at !== index)) : null}
                  >
                    <Cell label="Time in" need>
                      <TimeInput value={one.timeIn} startAt={dayStart} onChange={(timeIn) => setActivity(index, { timeIn })} />
                    </Cell>
                    <Cell label="Time out" need>
                      <TimeInput value={one.timeOut} startAt={one.timeIn || dayStart} onChange={(timeOut) => setActivity(index, { timeOut })} />
                    </Cell>
                    <Cell label="Details of project / activities" need wide>
                      <textarea rows={2} value={one.details} onChange={(event) => setActivity(index, { details: event.target.value })} className={`${FIELD} h-auto py-2`} placeholder="What you worked on" />
                    </Cell>
                    <Cell label="Location">
                      <input value={one.location ?? ""} onChange={(event) => setActivity(index, { location: event.target.value || null })} className={FIELD} placeholder="e.g. Home" />
                    </Cell>
                    <Cell label="Deadline">
                      <input value={one.deadline ?? ""} onChange={(event) => setActivity(index, { deadline: event.target.value || null })} className={FIELD} placeholder="e.g. Oct 10" />
                    </Cell>
                    <Cell label="Remarks" wide>
                      <input value={one.remarks ?? ""} onChange={(event) => setActivity(index, { remarks: event.target.value || null })} className={FIELD} placeholder="e.g. Done" />
                    </Cell>
                  </RowCard>
                ))}
                {activities.length < ACTIVITIES_MAX && (
                  <div>
                    <Button small onClick={() => setActivities((now) => [...now, blankActivity()])}>
                      <Plus size={14} /> Add another activity
                    </Button>
                  </div>
                )}
                {action.at("activities") && <span className="text-xs text-rose-700">{action.at("activities")}</span>}
              </Step>
            </>
          )}

          {kind === "incident" && (
            <>
              <Step n={2} label="Time of incident" hint="enter the time it happened." current={current}>
                <TimeInput value={incident.time} startAt="07:00" onChange={(time) => setIncident({ ...incident, time })} />
              </Step>
              <Step n={3} label="Location of incident" hint="where it happened." current={current}>
                <input
                  value={incident.location}
                  maxLength={200}
                  onChange={(event) => setIncident({ ...incident, location: event.target.value })}
                  className={FIELD}
                  placeholder="e.g. Warehouse, 2nd floor"
                />
              </Step>
              <Step n={4} label="Type of incident" hint="choose the type." current={current}>
                <select
                  value={incident.type}
                  onChange={(event) => setIncident({ ...incident, type: event.target.value as IncidentType })}
                  className={FIELD}
                >
                  <option value="" disabled>
                    Select here…
                  </option>
                  {INCIDENT_TYPES.map((one) => (
                    <option key={one}>{one}</option>
                  ))}
                </select>
                {incident.type === "Other" && (
                  <input
                    value={incident.otherText}
                    maxLength={120}
                    onChange={(event) => setIncident({ ...incident, otherText: event.target.value })}
                    className={`${FIELD} mt-1`}
                    placeholder="What kind of incident?"
                  />
                )}
              </Step>
              <Step n={5} label="Description of incident" hint="describe what happened." current={current}>
                <textarea rows={4} value={reason} onChange={(event) => setReason(event.target.value)} className={`${FIELD} h-auto py-2`} placeholder="What happened, in order" />
              </Step>
              <Step n={6} label="Persons involved" hint="choose everyone involved, or No one else." current={current}>
                <PersonsPicker picked={persons} onChange={setPersons} />
                {action.at("persons") && <span className="text-xs text-rose-700">{action.at("persons")}</span>}
              </Step>
              <Step n={7} label="Immediate action taken" hint={'what was done right away (write "None" if nothing).'} current={current}>
                <textarea rows={2} value={incident.action} onChange={(event) => setIncident({ ...incident, action: event.target.value })} className={`${FIELD} h-auto py-2`} />
              </Step>
            </>
          )}

          {kind === "ot" && (
            <>
              <Step n={2} label="Type of OT" hint="choose the type of overtime." current={current}>
                <select
                  value={otDay.data ? otType : "none"}
                  disabled={!otDay.data}
                  onChange={(event) => {
                    setOtType(event.target.value as "" | "broken");
                    setHalf("");
                    setFrom("");
                    setTo("");
                  }}
                  className={FIELD}
                >
                  {!otDay.data && <option value="none">{day ? "Checking the date…" : "Choose the date first…"}</option>}
                  {otDay.data && <option value="">{otDay.data.label}</option>}
                  {otDay.data && <option value="broken">{OT_WORDS.broken}</option>}
                </select>
                {otType === "broken" && <Helper>Broken Time: enter your own From and To. The same rules apply.</Helper>}
                {action.at("otType") && <span className="text-xs text-rose-700">{action.at("otType")}</span>}
              </Step>
              {regular && otDay.data && (
                <Step n={3} label="Before or after work" hint="choose morning or afternoon." current={current}>
                  <div role="radiogroup" aria-label="Before or after work" className="grid grid-cols-2 gap-3">
                    {(
                      [
                        ["am", Sunrise, "Morning", `Before work, ends at ${clockOf(otDay.data.workStart)}`],
                        ["pm", Sunset, "Afternoon", `After work, starts at ${clockOf(otDay.data.workEnd)}`],
                      ] as const
                    ).map(([key, Icon, title, note]) => {
                      const picked = half === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          role="radio"
                          aria-checked={picked}
                          onClick={() => setHalf(key)}
                          className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition ${
                            picked ? "border-brand bg-brand/5 ring-2 ring-brand/15" : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                          }`}
                        >
                          <span className={`grid size-8 shrink-0 place-items-center rounded-full ${picked ? "bg-brand text-white" : "bg-slate-100 text-slate-500"}`}>
                            <Icon className="size-4" />
                          </span>
                          <span className="flex min-w-0 flex-col">
                            <span className={`text-sm font-semibold ${picked ? "text-slate-900" : "text-slate-700"}`}>{title}</span>
                            <span className="text-xs text-slate-500">{note}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </Step>
              )}
              <Step n={sTime} label="Time of overtime" hint="enter the time." current={current}>
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1">
                    <TimeInput
                      value={from}
                      step={30}
                      startAt={regular && half === "am" ? "00:00" : otDay.data?.workEnd}
                      disabled={!otDay.data || (regular && half !== "am")}
                      onChange={setFrom}
                    />
                    <Helper>from</Helper>
                  </label>
                  <label className="flex flex-col gap-1">
                    <TimeInput
                      value={to}
                      step={30}
                      startAt={from || otDay.data?.workEnd}
                      disabled={!otDay.data || (regular && half !== "pm")}
                      onChange={setTo}
                    />
                    <Helper>to</Helper>
                  </label>
                </div>
                {worked && "error" in worked && (
                  <span className="text-xs text-rose-700">{worked.error} After the first hour, overtime counts in 30-minute steps.</span>
                )}
                {worked && !("error" in worked) && (
                  <span className="text-sm text-slate-700">
                    Total: <strong>{hoursOf(worked.minutes)}</strong>
                    {worked.nightMinutes ? ` (${hoursOf(worked.minutes - worked.nightMinutes)} regular, ${hoursOf(worked.nightMinutes)} night differential)` : ""}
                    {worked.lunchMinutes ? ". Less 1 hour for lunch." : ""}
                  </span>
                )}
                {(action.at("to") ?? action.at("from")) && <span className="text-xs text-rose-700">{action.at("to") ?? action.at("from")}</span>}
              </Step>
              <Step n={sTime + 1} label="Reason for overtime" hint="state the specific operational necessity." current={current}>
                <textarea rows={3} value={reason} onChange={(event) => setReason(event.target.value)} className={`${FIELD} h-auto py-2`} placeholder="e.g. Month-end inventory count" />
                {action.at("reason") && <span className="text-xs text-rose-700">{action.at("reason")}</span>}
              </Step>
            </>
          )}
        </div>
        <Problem
          message={action.general(["day", "from", "to", "reason", "otType", "forPersonId", "stops", "activities", "persons"])}
        />
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
          {!checked && missing.length > 0 && (
            <span className="mr-auto text-xs text-slate-500">
              Still needed: <span className="font-medium text-slate-700">{missing.join(", ")}</span>
            </span>
          )}
          {checked ? (
            <>
              <Button onClick={() => setChecked(false)} disabled={action.busy}>
                Edit answers
              </Button>
              <Button onClick={() => setPreviewing(input())} disabled={action.busy}>
                Preview form
              </Button>
            </>
          ) : (
            <Button onClick={onClose} disabled={action.busy}>
              Cancel
            </Button>
          )}
          <Button
            type="submit"
            variant="primary"
            disabled={action.busy || (!checked && missing.length > 0)}
            title={!checked && missing.length ? "Answer every step first" : undefined}
          >
            {!checked ? "Confirm" : action.busy ? "Sending…" : line ? "Send again" : "Send"}
          </Button>
        </div>
      </form>
      {drawing && <SignatureDialog start={drawing} onClose={() => setDrawing(null)} />}
      {previewing && <WordForm title="Preview — not sent yet" load={() => previewForm(previewing)} onClose={() => setPreviewing(null)} />}
    </Dialog>
  );
}
