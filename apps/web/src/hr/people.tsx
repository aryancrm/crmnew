// HR's desk: People (everyone's employee record, HR's Home), one person's page, and Add employee.
// HR adds a joiner into a vacant seat with the login email and password HR made for them and
// hands them over; the system sends nothing. Leaving keeps the record.

import { areaPlace } from "../team/hq-name";
import { sayNext } from "../toast";
import type {
  CivilStatus,
  Classification,
  Company,
  Gender,
  HrHistory,
  HrPaperKind,
  HrPapers,
  HrPositions,
  WorkArrangement,
  HrPeople,
  HrPerson,
  HrPersonRow,
  HrRecordInput,
  HrSchedules,
  JoinerForm,
  JoinerMade,
} from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useOwnCompanyName } from "../companies";
import {
  ArrowRightLeft,
  Repeat,
  Check,
  ChevronLeft,
  Copy,
  Download,
  FilePlus,
  FileText,
  KeyRound,
  Pencil,
  Search,
  Upload,
  UserPlus,
  UserRound,
  UserX,
} from "lucide-react";
import { type FormEvent, type ReactNode, useMemo, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { Avatar } from "../account/avatar";
import { api } from "../api";
import { useMe } from "../auth";
import { FIELD } from "../org/dialogs";
import { RowMenu } from "../admin/accounts";
import { ReassignDialog } from "./reassign-dialog";
import { smaller } from "../photo";
import { LeaveCreditsBox } from "./credits";
import { weekdaysWords } from "./schedules";
import { type WorkTown, WorkTownPicker } from "./work-town";
import {
  Button,
  CARD,
  Dialog,
  PageHead,
  PageState,
  Pager,
  Problem,
  peso,
  useAction,
  usePaged,
} from "../ui";
import { findRows } from "../close-match";
import { EmptyState, NoResults } from "../no-results";
import { Notice } from "../notice";
import { PhoneInput } from "../phone-input";


const CLASS: Record<Classification, string> = {
  probationary: "Probationary",
  regular: "Regular",
  part_time: "Part-time",
  intern: "Intern",
};
const manilaToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(
    new Date(),
  );
const dayWords = (day: string | null) =>
  day
    ? new Date(`${day}T00:00:00Z`).toLocaleDateString("en-PH", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })
    : "—";
const when = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat("en-PH", {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
        timeZone: "Asia/Manila",
      }).format(new Date(iso))
    : "Not yet";
/** Pesos typed on a form → whole centavos; empty stays empty. */
const centavos = (typed: string) => {
  const value = typed.replace(/[₱,\s]/g, "");
  return value === "" ? null : Math.round(Number(value) * 100);
};
const pesosOf = (value: number | null) =>
  value === null ? "" : String(value / 100);
/** A password HR can read out: 10 letters and digits, no look-alikes. */
function makePassword(): string {
  const letters = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (byte) => letters[byte % letters.length]).join("");
}

function Label({
  text,
  error,
  children,
}: {
  text: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control comes in as the children.
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-xs font-semibold text-slate-600">{text}</span>
      {children}
      {error && (
        <span className="text-xs font-medium text-rose-700">{error}</span>
      )}
    </label>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
        {title}
      </legend>
      {children}
    </fieldset>
  );
}

const STAGE: Record<HrPersonRow["stage"], { word: string; tone: string }> = {
  active: {
    word: "Active",
    tone: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  },
  joining: { word: "Joining", tone: "bg-sky-50 text-sky-800 ring-sky-200" },
  left: { word: "Left", tone: "bg-slate-100 text-slate-600 ring-slate-200" },
};
function StagePill({
  stage,
  hireDate,
}: {
  stage: HrPersonRow["stage"];
  hireDate?: string;
}) {
  const one = STAGE[stage];
  return (
    <span
      className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1 ${one.tone}`}
    >
      {one.word}
      {stage === "joining" && hireDate ? ` ${dayWords(hireDate)}` : ""}
    </span>
  );
}

type View = "all" | "working" | "joining" | "missing" | "left";

// ------------------------------------------------------------------ People (HR's Home)

/** A link drawn as the plain Button (Import, Export beside Add employee). */
const LINK_BUTTON =
  "inline-flex h-10 items-center justify-center gap-2 rounded-[10px] px-4 text-sm font-semibold whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 pointer-coarse:h-11";

export function HrPeoplePage() {
  // Employed by the company itself: one company per database since the separation (26 Nov night).
  const ownName = useOwnCompanyName();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  // Everyone first, working or not, as the HR Portal's Employees list (the user, 12 Dec: "have a
  // general list of employees, do not just put the working ones").
  const view = (params.get("view") as View | null) ?? "all";
  const stage = view === "working" ? "" : view;
  const query = useQuery({
    queryKey: ["hr", "people", stage],
    queryFn: () =>
      api<HrPeople>(`/api/hr/people${stage ? `?stage=${stage}` : ""}`),
    placeholderData: (previous) => previous,
  });
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(params.get("new") === "1");
  const data = query.data;
  const words = q.trim().toLowerCase();
  // Exact matches first, then names one letter off: "cedric" finds "Cendric" (the user, 12 Dec).
  const rows = findRows(
    data?.rows ?? [],
    words,
    (one) => `${one.name} ${one.employeeCode ?? ""} ${one.position ?? ""} ${one.team ?? ""} ${one.loginId ?? ""}`,
  );
  // Twenty at a time, as the HR Portal's Employees list (the user, 12 Dec).
  const paged = usePaged(rows, `${view}|${words}`);
  if (!data) return <PageState query={query} what="people" />;
  const setView = (next: View) => {
    const out = new URLSearchParams(params);
    if (next === "all") out.delete("view");
    else out.set("view", next);
    setParams(out, { replace: true });
  };

  return (
    <div
      className={`flex flex-col gap-4 ${query.isPlaceholderData ? "opacity-60" : ""}`}
    >
      <PageHead
        title="Employees"
        sub={`Everyone with an Employee ID, and their designation · ${data.counts.active} active · ${ownName}`}
        actions={
          data.can.add && (
            <>
              {/* The employees sheet in and out, with its columns matched (HR > Import & export). */}
              <a href="/api/hr/export/people.xlsx" download className={LINK_BUTTON}>
                <Download size={14} aria-hidden="true" /> Export
              </a>
              <Link to="/hr/import/people" className={LINK_BUTTON}>
                <Upload size={14} aria-hidden="true" /> Import
              </Link>
              <Button variant="primary" onClick={() => setAdding(true)}>
                <UserPlus size={16} /> Add employee
              </Button>
            </>
          )
        }
      />

      <section className={`${CARD} overflow-hidden`}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          {/* A subset of the list is a filter, not a page of its own (PLAN 52, UI guide). */}
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative flex items-center">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 text-slate-400"
              />
              <input
                value={q}
                onChange={(event) => setQ(event.target.value)}
                placeholder="Filter employees..."
                aria-label="Filter employees"
                className="h-9 w-64 max-w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-sm"
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-500">
              Status
              <select
                value={view}
                onChange={(event) => setView(event.target.value as View)}
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-800"
              >
                <option value="all">All ({data.counts.active + data.counts.left})</option>
                <option value="working">Active ({data.counts.active})</option>
                <option value="joining">New hires ({data.counts.joining})</option>
                <option value="missing">Incomplete records ({data.counts.missing})</option>
                <option value="left">Separated ({data.counts.left})</option>
              </select>
            </label>
          </div>
          <span className="text-xs text-slate-500">{paged.total} employees</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                <th className="px-4 py-2">Employee</th>
                <th className="px-3 py-2">Designation</th>
                <th className="px-3 py-2">Company</th>
                <th className="px-3 py-2">Date hired</th>
                <th className="px-3 py-2">Work email</th>
                <th className="px-3 py-2">Status</th>
                <th className="w-12 px-3 py-2">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paged.shown.map((one) => (
                <tr
                  key={one.personId}
                  onClick={() => navigate(`/hr/people/${one.personId}`)}
                  className="cursor-pointer hover:bg-slate-50/70"
                >
                  <td className="px-4 py-2.5">
                    <Link
                      to={`/hr/people/${one.personId}`}
                      onClick={(event) => event.stopPropagation()}
                      className="font-semibold text-slate-900 hover:text-emerald-700"
                    >
                      {one.name}
                    </Link>
                    <div className="text-xs text-slate-500">
                      {one.employeeCode ?? "No Employee ID"}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="text-slate-800">
                      {one.position ?? one.roleLabel}
                    </div>
                    <div className="text-xs text-slate-500">
                      {one.team ?? "No designation"}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-slate-700">
                    {ownName}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    {one.stage === "active" ? (
                      <span className="text-slate-700 tabular-nums">
                        {dayWords(one.hireDate)}
                      </span>
                    ) : (
                      <StagePill stage={one.stage} hireDate={one.hireDate} />
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="text-slate-700">{one.loginId ?? "—"}</div>
                    {one.login === "new" && (
                      <div className="text-xs text-amber-700">
                        Not signed in yet
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-xs">
                    {one.missing.length ? (
                      <span
                        className="text-amber-700"
                        title={one.missing.join(", ")}
                      >
                        {one.missing.length} missing
                      </span>
                    ) : (
                      <span className="text-emerald-700">Complete</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right" onClick={(event) => event.stopPropagation()}>
                    {/* The row's actions (PLAN 52): each opens the record with its step ready. */}
                    <RowMenu
                      label={`Actions for ${one.name}`}
                      items={[
                        { icon: UserRound, label: "View profile", onSelect: () => navigate(`/hr/people/${one.personId}`) },
                        one.stage !== "left" && one.team
                          ? { icon: Repeat, label: "Reassign designation", onSelect: () => navigate(`/hr/people/${one.personId}?do=reassign`) }
                          : null,
                        one.stage !== "left"
                          ? { icon: UserX, label: "Separate employee", danger: true, onSelect: () => navigate(`/hr/people/${one.personId}?do=separate`) }
                          : null,
                      ]}
                    />
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7}>
                    {words ? (
                      <NoResults title="Nobody here.">Check the spelling, or clear the search.</NoResults>
                    ) : (
                      <EmptyState title="Nobody here.">Employees with this status show here. Try another status.</EmptyState>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Pager paged={paged} />
      </section>
      {adding && data.can.add && (
        <NewJoinerDialog
          onClose={() => {
            setAdding(false);
            if (params.get("new")) {
              const out = new URLSearchParams(params);
              out.delete("new");
              setParams(out, { replace: true });
            }
          }}
        />
      )}
    </div>
  );
}

// ------------------------------------------------------------------ New joiner

/** HR's Add employee form; from the Teams page it opens on the seat just picked or made. */
export function NewJoinerDialog({ onClose, seatId }: { onClose: () => void; seatId?: number }) {
  const queries = useQueryClient();
  const navigate = useNavigate();
  const action = useAction();
  const form = useQuery({
    queryKey: ["hr", "joiner-form"],
    queryFn: () => api<JoinerForm>("/api/hr/joiners/form"),
  });
  const [values, setValues] = useState({
    name: "",
    mobile: "",
    company: "2mg" as Company,
    employeeCode: "",
    seatId: seatId ? String(seatId) : "",
    startsOn: manilaToday(),
    classification: "probationary" as Classification,
    position: "",
    salary: "",
    allowance: "",
    loginEmail: "",
    accountId: "",
  });
  const [added, setAdded] = useState<JoinerMade | null>(null);
  const set = (next: Partial<typeof values>) =>
    setValues((now) => ({ ...now, ...next }));
  const [parts, setParts] = useState({ first: "", middle: "", last: "", suffix: "" });
  const setPart = (next: Partial<typeof parts>) => {
    const all = { ...parts, ...next };
    setParts(all);
    set({ name: [all.first, all.middle, all.last, all.suffix].map((one) => one.trim()).filter(Boolean).join(" ") });
  };
  const teams = useMemo(() => {
    const byTeam = new Map<string, JoinerForm["seats"]>();
    for (const seat of form.data?.seats ?? [])
      byTeam.set(seat.team, [...(byTeam.get(seat.team) ?? []), seat]);
    return [...byTeam];
  }, [form.data]);
  const seat = form.data?.seats.find((one) => String(one.id) === values.seatId);

  async function submit(event: FormEvent) {
    event.preventDefault();
    await action.run(async () => {
      const made = await api<JoinerMade>(
        "/api/hr/joiners",
        {
          body: {
            ...values,
            loginEmail: values.accountId ? null : values.loginEmail.trim() || null,
            accountId: Number(values.accountId) || null,
            seatId: Number(values.seatId) || 0,
            employeeCode: values.employeeCode || null,
            position: values.position || null,
            salary: centavos(values.salary),
            allowance: centavos(values.allowance),
          },
        },
      );
      setAdded(made);
      await queries.invalidateQueries({ queryKey: ["hr"] });
      // The seat they took shows them at once on the chart and the seat list (7 Dec: it stayed "Empty" until a reload).
      await queries.invalidateQueries({ queryKey: ["org"] });
    });
  }

  if (added)
    return (
      <HandOver
        name={values.name}
        loginEmail={added.loginEmail ?? ""}
        password={added.password}
        byAdmin={!added.password}
        onClose={onClose}
        onOpen={() => {
          onClose();
          navigate(`/hr/people/${added.personId}`);
        }}
      />
    );

  const { at } = action;
  return (
    <Dialog
      title="Add employee"
      sub="Fields marked * are required. The designation brings its territory, customers and work email. Their user account is created with it."
      onClose={onClose}
      busy={action.busy}
      wide
    >
      <form onSubmit={submit} className="flex flex-col gap-5">
        <Section title="Personal information">
          <div className="grid gap-3 sm:grid-cols-2">
            {/* The legal name in its parts (PLAN 52); the record keeps it as one name. */}
            <Label text="First name *" error={at("name")}>
              <input value={parts.first} onChange={(event) => setPart({ first: event.target.value })} className={FIELD} placeholder="Juan" />
            </Label>
            <Label text="Middle name" error={undefined}>
              <input value={parts.middle} onChange={(event) => setPart({ middle: event.target.value })} className={FIELD} placeholder="Santos" />
            </Label>
            <Label text="Last name *" error={undefined}>
              <input value={parts.last} onChange={(event) => setPart({ last: event.target.value })} className={FIELD} placeholder="Dela Cruz" />
            </Label>
            <Label text="Suffix" error={undefined}>
              <select value={parts.suffix} onChange={(event) => setPart({ suffix: event.target.value })} className={FIELD}>
                {["", "Jr.", "Sr.", "II", "III", "IV"].map((one) => (
                  <option key={one} value={one}>
                    {one || "None"}
                  </option>
                ))}
              </select>
            </Label>
            <Label text="Mobile *" error={at("mobile")}>
              <PhoneInput aria-label="Mobile" value={values.mobile} onValue={(mobile) => set({ mobile })} className={FIELD} />
            </Label>
          </div>
        </Section>
        <Section title="Employment details">
          <Label
            text="Designation *"
            error={
              at("seatId") ??
              (form.isError ? "The seats couldn't load." : undefined)
            }
          >
            <select
              value={values.seatId}
              onChange={(event) => set({ seatId: event.target.value })}
              className={FIELD}
            >
              <option value="">
                {form.data && !form.data.seats.length
                  ? "No vacant designation: add one in Organization first"
                  : "Select a vacant designation"}
              </option>
              {teams.map(([team, seats]) => (
                <optgroup key={team} label={team}>
                  {seats.map((one) => (
                    <option key={one.id} value={one.id}>
                      {[areaPlace(one.area), one.title].filter(Boolean).join(" · ")}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </Label>
          <div className="grid gap-3 sm:grid-cols-3">
            <Label text="Date hired *" error={at("startsOn")}>
              <input
                type="date"
                value={values.startsOn}
                onChange={(event) => set({ startsOn: event.target.value })}
                className={FIELD}
              />
            </Label>
            <Label text="Employment type *" error={at("classification")}>
              <select
                value={values.classification}
                onChange={(event) =>
                  set({ classification: event.target.value as Classification })
                }
                className={FIELD}
              >
                {Object.entries(CLASS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Label text="Employee ID *" error={at("employeeCode")}>
              <input
                value={values.employeeCode}
                onChange={(event) => set({ employeeCode: event.target.value })}
                className={FIELD}
                placeholder="2MG-0123"
              />
            </Label>
            <Label text="Job title" error={at("position")}>
              <input
                value={values.position}
                onChange={(event) => set({ position: event.target.value })}
                className={FIELD}
                placeholder={seat?.title ?? "From the designation"}
              />
            </Label>
          </div>
        </Section>
        <Section title="Compensation (monthly; seen by HR, the Administrator and the CEO)">
          <div className="grid gap-3 sm:grid-cols-2">
            <Label text="Salary (₱)" error={at("salary")}>
              <input
                value={values.salary}
                onChange={(event) => set({ salary: event.target.value })}
                className={FIELD}
                inputMode="decimal"
                placeholder="25,000"
              />
            </Label>
            <Label text="Allowance (₱)" error={at("allowance")}>
              <input
                value={values.allowance}
                onChange={(event) => set({ allowance: event.target.value })}
                className={FIELD}
                inputMode="decimal"
                placeholder="3,000"
              />
            </Label>
          </div>
        </Section>
        {/* Their login is made here (4 Dec 2026): any email, Gmail and the like too. */}
        <Section title="User account">
          <Label text="Work email *" error={at("loginEmail") ?? at("accountId")}>
            <input
              type="email"
              value={values.accountId ? "" : values.loginEmail}
              onChange={(event) => set({ loginEmail: event.target.value, accountId: "" })}
              disabled={Boolean(values.accountId)}
              className={FIELD}
              placeholder="juan.delacruz@gmail.com"
              autoComplete="off"
            />
          </Label>
          <p className="mt-1.5 text-xs text-slate-500">
            Their work email or their own (Gmail, Yahoo…). You get a one-time password to hand them; they choose their
            own when they first sign in.
          </p>
          {(form.data?.accounts.length ?? 0) > 0 && (
            <Label text="Or give them a user account the Administrator already made" error={undefined}>
              <select
                value={values.accountId}
                onChange={(event) => set({ accountId: event.target.value })}
                className={FIELD}
              >
                <option value="">No, create a new user account</option>
                {(form.data?.accounts ?? []).map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.email ?? account.label}
                    {account.label && account.label !== account.email ? ` · ${account.label}` : ""}
                  </option>
                ))}
              </select>
            </Label>
          )}
        </Section>
        <Problem
          message={action.general([
            "name",
            "mobile",
            "seatId",
            "startsOn",
            "company",
            "classification",
            "employeeCode",
            "position",
            "salary",
            "allowance",
            "loginEmail",
            "accountId",
          ])}
        />
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={action.busy}>
            {action.busy ? "Adding…" : "Add employee"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** What HR hands over: the login email and the password HR typed. */
function HandOver({
  name,
  loginEmail,
  password,
  byAdmin,
  onClose,
  onOpen,
}: {
  name: string;
  loginEmail: string;
  password: string | null;
  /** The account is the Admin's: its password comes from the Admin. */
  byAdmin?: boolean;
  onClose: () => void;
  onOpen?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const text = [
    name,
    `Login email: ${loginEmail}`,
    password ? `Password: ${password}` : null,
    `Open: ${window.location.origin}`,
  ]
    .filter(Boolean)
    .join("\n");
  return (
    <Dialog
      title={`${name}'s login`}
      sub="Hand these over to them yourself."
      onClose={onClose}
    >
      <div className="flex flex-col gap-4">
        <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-sm">
          <dt className="text-slate-500">Login email</dt>
          <dd className="font-semibold text-slate-900 select-all">
            {loginEmail}
          </dd>
          {byAdmin && !password && (
            <>
              <dt className="text-slate-500">Password</dt>
              <dd className="text-slate-700">The one-time password the Admin gave with the account</dd>
            </>
          )}
          {password && (
            <>
              <dt className="text-slate-500">Password</dt>
              <dd className="font-mono font-semibold tracking-wide text-slate-900 select-all">
                {password}
              </dd>
            </>
          )}
        </dl>
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button
            onClick={async () => {
              await navigator.clipboard?.writeText(text).catch(() => undefined);
              setCopied(true);
            }}
          >
            {copied ? <Check size={16} /> : <Copy size={16} />}{" "}
            {copied ? "Copied" : "Copy"}
          </Button>
          <Button variant="primary" onClick={onOpen ?? onClose}>
            {onOpen ? "Open their record" : "Done"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

// ------------------------------------------------------------------ One person

/** A record section's anchor: "Employment details" → "employment-details". */
const sectionId = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, "-");

export function HrPersonPage() {
  const ownName = useOwnCompanyName();
  const { id } = useParams();
  const me = useMe().data;
  const navigate = useNavigate();
  const query = useQuery({
    queryKey: ["hr", "person", id],
    queryFn: () => api<HrPerson>(`/api/hr/people/${id}`),
  });
  const [asked] = useSearchParams();
  const [open, setOpen] = useState<"edit" | "login" | "left" | "schedule" | "move" | "reassign" | null>(
    asked.get("do") === "reassign" ? "reassign" : asked.get("do") === "separate" ? "left" : null,
  );
  const data = query.data;
  if (!data) return <PageState query={query} what="the record" />;
  const mine = me?.id === data.personId;
  const r = data.record;
  const facts = (rows: [string, ReactNode][]) => (
    <dl className="grid content-start gap-x-8 gap-y-4 text-sm sm:grid-cols-2">
      {rows.map(([label, value]) => (
        <div key={label} className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-slate-500">{label}</dt>
          <dd
            className={`break-words ${value ? "font-medium text-slate-900" : "text-slate-400"}`}
          >
            {value || "—"}
          </dd>
        </div>
      ))}
    </dl>
  );
  const box = (title: string, body: ReactNode, action?: ReactNode) => (
    <section id={sectionId(title)} className={`${CARD} scroll-mt-20 overflow-hidden`}>
      <div className="flex min-h-11 items-center justify-between gap-2 border-b border-slate-100 px-4 py-2">
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        {action}
      </div>
      {body}
    </section>
  );
  const shown = (value: string | null) => value ?? null;
  const section = (
    title: string,
    about: string,
    body: ReactNode,
    action?: ReactNode,
  ) => (
    <section id={sectionId(title)} className="grid scroll-mt-20 gap-x-10 gap-y-4 py-7 md:grid-cols-[15rem_1fr]">
      <div className="flex flex-col items-start gap-1">
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        <p className="text-sm text-pretty text-slate-500">{about}</p>
        {action && <div className="mt-2">{action}</div>}
      </div>
      {body}
    </section>
  );

  return (
    <div className="flex flex-col gap-4">
      <nav
        aria-label="Where you are"
        className="flex items-center gap-1.5 text-xs text-slate-500"
      >
        <button
          type="button"
          onClick={() =>
            window.history.length > 1 ? navigate(-1) : navigate("/hr/people")
          }
          aria-label="Back"
          className="mr-1 grid size-6 place-items-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm hover:border-emerald-300 hover:text-emerald-700"
        >
          <ChevronLeft className="size-3.5" />
        </button>
        {!mine && (
          <>
            <Link to="/hr/people" className="hover:text-slate-800">
              People
            </Link>
            <span aria-hidden="true" className="text-slate-300">
              ›
            </span>
          </>
        )}
        <span className="font-medium text-slate-700">
          {mine ? "My record" : data.name}
        </span>
      </nav>
      <article className={`${CARD} overflow-hidden`}>
        <div
          aria-hidden="true"
          className="m-2 h-24 rounded-xl bg-gradient-to-br from-emerald-100 via-teal-50 to-sky-100 sm:h-32"
        />
        <div className="px-5 pb-6 sm:px-8">
          <div className="-mt-14 flex flex-wrap items-end justify-between gap-3 sm:-mt-16">
            <span className="rounded-full bg-white p-1 shadow-[0_2px_8px_rgb(15_23_42/0.08)]">
              <Avatar person={{ id: data.personId, name: data.name, photo: data.photo }} size="lg" />
            </span>
            {(data.can.edit || data.can.leave || data.can.back || data.can.login) && (
              <div className="flex flex-wrap items-center gap-2">
                {data.can.edit && (
                  <Button onClick={() => setOpen("edit")}>
                    <Pencil size={15} /> Edit record
                  </Button>
                )}
                {/* The login, here with the rest (7 Dec: it was only at the page's foot). */}
                {data.can.login && (
                  <Button onClick={() => setOpen("login")}>
                    <KeyRound size={15} /> Login
                  </Button>
                )}
                {data.can.edit && (
                  <Link
                    to={`/hr/documents?person=${data.personId}`}
                    className="inline-flex h-10 items-center gap-2 rounded-[10px] px-4 text-sm font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <FileText size={15} /> Documents
                  </Link>
                )}
                {/* The designation to a successor in one step (PLAN 52): separated, successor seated,
                    the work email to the Administrator. */}
                {data.can.leave && data.seat && (
                  <Button variant="primary" onClick={() => setOpen("reassign")}>
                    <Repeat size={15} /> Reassign designation
                  </Button>
                )}
                {data.can.leave && (
                  <Button onClick={() => setOpen("move")}>
                    <ArrowRightLeft size={15} /> Move
                  </Button>
                )}
                {data.can.leave && (
                  <Button variant="danger" onClick={() => setOpen("left")}>
                    Separate employee
                  </Button>
                )}
                {data.can.back && <BackAtWork personId={data.personId} />}
              </div>
            )}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <h1 className="text-[22px] sm:text-[24px] leading-tight font-semibold tracking-tight text-balance text-slate-900">
              {data.name}
            </h1>
            <StagePill stage={data.stage} hireDate={r.hireDate} />
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {[r.position ?? data.roleLabel, data.seat?.team, ownName]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <dl className="mt-6 grid grid-cols-2 gap-y-5 border-b border-slate-100 pb-6 sm:grid-cols-4">
            {(
              [
                ["Employee ID", r.employeeCode],
                ["Login ID", data.loginId],
                ["Reports to", data.seat?.boss ?? null],
                ["Started", dayWords(r.hireDate)],
              ] as [string, string | null][]
            ).map(([label, value], index) => (
              <div
                key={label}
                className={`flex min-w-0 flex-col gap-1 ${index % 2 ? "border-l border-slate-100 pl-5" : "pr-5"} ${index === 2 ? "sm:border-l sm:pl-5" : ""} ${index === 1 ? "sm:pr-5" : ""}`}
              >
                <dt className="text-sm text-slate-500">{label}</dt>
                <dd
                  className={`truncate text-lg tabular-nums ${value ? "font-semibold text-slate-900" : "text-amber-700"}`}
                  title={value ?? undefined}
                >
                  {value ?? "Not set"}
                </dd>
                {label === "Login ID" && data.can.login && (
                  <button
                    type="button"
                    onClick={() => setOpen("login")}
                    className="self-start text-[13px] font-semibold text-[#c2410c] hover:underline"
                  >
                    Change or give to someone
                  </button>
                )}
              </div>
            ))}
          </dl>
          {data.missing.length > 0 && data.stage !== "left" && (
            <Notice className="mt-5" icon={FileText} title="Missing on the record">
              {data.missing.join(", ")}.
            </Notice>
          )}
          {/* The record's parts in a left sub-menu (PLAN 52, UI guide): each opens its section. */}
          <div className="mt-2 grid gap-x-8 lg:grid-cols-[12rem_1fr]">
          <nav aria-label="Parts of the record" className="hidden lg:block">
            <ul className="sticky top-20 flex flex-col gap-0.5 pt-7">
              {["Employment details", "Contact", "Personal", ...(data.can.edit || mine ? ["Compensation and IDs"] : []), "User account", ...(data.history.length > 0 || data.career.length > 0 ? ["Job history"] : [])].map((title) => (
                <li key={title}>
                  <button
                    type="button"
                    onClick={() => document.getElementById(sectionId(title))?.scrollIntoView({ behavior: "smooth", block: "start" })}
                    className="flex h-9 w-full items-center rounded-lg px-3 text-left text-[13px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  >
                    {title}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          <div className="min-w-0 divide-y divide-slate-100">
            {section(
              "Employment details",
              "Their designation, schedule and where they work.",
              facts([
                [
                  "Designation",
                  data.seat ? `${data.seat.title} · ${data.seat.team}` : "No seat",
                ],
                ["Channel", data.seat?.channel ?? null],
                ["Area", data.seat?.area ?? null],
                [
                  "Schedule",
                  `${data.schedule.name}${data.schedule.id === null ? " (company default)" : ""} · ${data.schedule.start}–${data.schedule.end}, ${weekdaysWords(data.schedule.days)}`,
                ],
                ["Employed as", CLASS[r.classification]],
                ["Works", r.workArrangement ? ARRANGEMENT[r.workArrangement] : null],
                [
                  "Work town",
                  r.workTown
                    ? `${r.workTown}, ${r.workProvince}`
                    : r.holidayPlace
                      ? `Not set: local holidays follow ${r.holidayPlace.town ?? r.holidayPlace.province} (the seat's area)`
                      : null,
                ],
                ["Company phone", r.companyPhone],
                ["Equipment", r.issuedEquipment],
                ["Job description", r.jobDescription],
                [
                  "Regular since",
                  r.regularizedOn ? dayWords(r.regularizedOn) : null,
                ],
                ...(data.stage === "left"
                  ? ([
                      ["Left", dayWords(r.leftOn)],
                      ["Why", r.leftReason],
                    ] as [string, ReactNode][])
                  : []),
              ]),
              data.can.schedule && (
                <Button small onClick={() => setOpen("schedule")}>
                  <Pencil size={14} /> Change schedule
                </Button>
              ),
            )}
            {section(
              "Contact",
              "How to reach them, and who to call in an emergency.",
              facts([
                ["Mobile", r.mobile],
                ["Personal email", r.personalEmail],
                ["Birthday", r.birthDate ? dayWords(r.birthDate) : null],
                ["Address", r.address],
                [
                  "Emergency",
                  r.emergencyName
                    ? `${r.emergencyName}${r.emergencyRelation ? ` (${r.emergencyRelation})` : ""}${r.emergencyPhone ? ` · ${r.emergencyPhone}` : ""}`
                    : null,
                ],
              ]),
            )}
            {section(
              "Personal",
              "Family and schooling, as on their papers.",
              facts([
                ["Gender", r.gender ? GENDER[r.gender] : null],
                ["Civil status", r.civilStatus ? CIVIL[r.civilStatus] : null],
                ["Citizenship", r.citizenship],
                ["Spouse", r.spouseName],
                ["Parents", [r.fatherName, r.motherName].filter(Boolean).join(" · ") || null],
                [
                  "Education",
                  [r.education, r.course, r.school].filter(Boolean).join(" · ") || null,
                ],
              ]),
            )}
            {(data.can.edit || mine) &&
              section(
                "Compensation and IDs",
                mine ? "Only you and HR see this." : "Only HR and they see this.",
                facts([
                  [
                    "Salary",
                    r.salary !== null ? `${peso(r.salary)} a month` : null,
                  ],
                  [
                    "Allowance",
                    r.allowance !== null ? `${peso(r.allowance)} a month` : null,
                  ],
                  [
                    "Bank",
                    [r.bankName, r.bankAccount].filter(Boolean).join(" · ") || null,
                  ],
                  ["SSS", shown(r.sss)],
                  ["PhilHealth", shown(r.philhealth)],
                  ["Pag-IBIG", shown(r.pagibig)],
                  ["TIN", shown(r.tin)],
                  [
                    "Not covered",
                    r.payExempt
                      ? (
                          [
                            ["sss", "SSS"],
                            ["philhealth", "PhilHealth"],
                            ["pagibig", "Pag-IBIG"],
                            ["tax", "Tax"],
                          ] as const
                        )
                          .filter(([key]) => r.payExempt?.[key])
                          .map(([, label]) => label)
                          .join(", ") || null
                      : null,
                  ],
                ]),
              )}
            {section(
              "User account",
              "How they sign in to Bishnoi One.",
              facts([
                ["Login ID", data.loginId],
                [
                  "Last signed in",
                  data.login === "off" ? "Switched off" : when(data.lastSignIn),
                ],
              ]),
              data.can.login && (
                <Button small onClick={() => setOpen("login")}>
                  <KeyRound size={14} /> Change login
                </Button>
              ),
            )}
          </div>
          </div>
        </div>
      </article>
      {(data.history.length > 0 || data.career.length > 0) &&
        box(
          "Job history",
          <>
          {data.career.length > 0 && (
            <ol className="divide-y divide-slate-100 border-b border-slate-100 text-sm">
              {data.career.map((one, index) => (
                <li key={`${one.at}-${index}`} className="flex flex-wrap justify-between gap-2 px-4 py-2.5">
                  <span className="text-slate-900">{one.what}</span>
                  <span className="text-xs text-slate-500 tabular-nums">{whenFull(one.at)}</span>
                </li>
              ))}
            </ol>
          )}
          {data.history.length > 0 && (
          <h3 className="px-4 pt-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Seats held</h3>
          )}
          <ul className="divide-y divide-slate-100 text-sm">
            {data.history.map((one) => (
              <li
                key={`${one.title}-${one.from}`}
                className="flex flex-wrap justify-between gap-2 px-4 py-2.5"
              >
                <span className="text-slate-900">
                  {one.title}{" "}
                  <span className="text-slate-500">· {one.team}</span>
                </span>
                <span className="text-xs text-slate-500 tabular-nums">
                  {dayWords(one.from)} – {one.to ? dayWords(one.to) : "now"}
                  {one.why && one.to ? ` · ${one.why}` : ""}
                </span>
              </li>
            ))}
          </ul>
          </>,
        )}
      {(mine || (me && TRAIL_ROLES.includes(me.role))) && (
        <HrPaperList personId={data.personId} name={data.name} />
      )}
      {me && TRAIL_ROLES.includes(me.role) && data.role !== "admin" && (
        <LeaveCreditsBox personId={data.personId} />
      )}
      {me && TRAIL_ROLES.includes(me.role) && (
        <HrTrail personId={data.personId} />
      )}
      {open === "edit" && (
        <RecordDialog person={data} onClose={() => setOpen(null)} />
      )}
      {open === "login" && (
        <LoginDialog person={data} onClose={() => setOpen(null)} />
      )}
      {open === "move" && <MoveDialog person={data} onClose={() => setOpen(null)} />}
      {open === "reassign" && <ReassignDialog person={data} onClose={() => setOpen(null)} />}
      {open === "left" && (
        <LeftDialog person={data} onClose={() => setOpen(null)} />
      )}
      {open === "schedule" && (
        <ScheduleDialog person={data} onClose={() => setOpen(null)} />
      )}
    </div>
  );
}

/** HR gives the person a work schedule (a shift), or puts them back on the company's default. */
function ScheduleDialog({ person, onClose }: { person: HrPerson; onClose: () => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const list = useQuery({
    queryKey: ["hr", "schedules"],
    queryFn: () => api<HrSchedules>("/api/hr/schedules"),
  });
  const [picked, setPicked] = useState<string>(person.schedule.id === null ? "" : String(person.schedule.id));
  const offered = (list.data?.schedules ?? []).filter((one) => !one.archived && !one.isDefault);
  const fallback = list.data?.schedules.find((one) => one.isDefault);
  async function submit(event: FormEvent) {
    event.preventDefault();
    const done = await action.run(() =>
      api(`/api/hr/people/${person.personId}/schedule`, {
        body: { scheduleId: picked ? Number(picked) : null },
      }),
    );
    if (done) {
      await Promise.all([
        queries.invalidateQueries({ queryKey: ["hr"] }),
        queries.invalidateQueries({ queryKey: ["attendance"] }),
      ]);
      onClose();
    }
  }
  return (
    <Dialog
      title={`${person.name}'s schedule`}
      sub="Late and undertime count on it, and which days are rest days. New shifts are added under Schedules."
      onClose={onClose}
      busy={action.busy}
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Label text="Schedule" error={action.at("scheduleId")}>
          <select value={picked} onChange={(event) => setPicked(event.target.value)} className={FIELD}>
            <option value="">
              {fallback
                ? `${fallback.name} (company default) · ${fallback.start}–${fallback.end}, ${weekdaysWords(fallback.days)}`
                : "Company default"}
            </option>
            {offered.map((one) => (
              <option key={one.id} value={one.id}>
                {one.name} · {one.start}–{one.end}, {weekdaysWords(one.days)}
              </option>
            ))}
          </select>
        </Label>
        {list.isError && <Problem message="Couldn't load the schedules." />}
        <Problem message={action.general(["scheduleId"])} />
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={action.busy || !list.data}>
            {action.busy ? "Saving…" : "Save"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

// ------------------------------------------------------------------ A person's papers

const sizeWords = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** The contract, IDs, certificates…: kept ones first, taken-off ones folded away below. HR adds and
 *  takes off; the person reads their own. */
function HrPaperList({ personId, name }: { personId: number; name: string }) {
  const query = useQuery({
    queryKey: ["hr", "person", String(personId), "papers"],
    queryFn: () => api<HrPapers>(`/api/hr/people/${personId}/papers`),
  });
  const [adding, setAdding] = useState(false);
  const [archiving, setArchiving] = useState<HrPapers["papers"][number] | null>(null);
  const [showOld, setShowOld] = useState(false);
  const data = query.data;
  const kept = data?.papers.filter((one) => !one.archived) ?? [];
  const old = data?.papers.filter((one) => one.archived) ?? [];
  const row = (paper: HrPapers["papers"][number]) => (
    <li key={paper.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
      <div className="min-w-0">
        <a
          href={`/api/hr/papers/${paper.id}/file`}
          target="_blank"
          rel="noreferrer"
          className="font-medium text-slate-900 hover:text-emerald-700 hover:underline"
        >
          {paper.title}
        </a>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">{paper.kindLabel}</span>
          {paper.expiresOn && (
            <span
              className={
                paper.expiry === "expired"
                  ? "font-medium text-rose-700"
                  : paper.expiry === "soon"
                    ? "font-medium text-amber-700"
                    : undefined
              }
            >
              {paper.expiry === "expired" ? "Expired" : "Good until"} {dayWords(paper.expiresOn)}
            </span>
          )}
          <span>
            {sizeWords(paper.fileSize)} · {paper.addedBy}, {dayWords(paper.addedAt.slice(0, 10))}
          </span>
          {paper.archived && (
            <span>
              Taken off by {paper.archived.by}: {paper.archived.reason}
            </span>
          )}
        </div>
      </div>
      {!paper.archived && data?.can.archive && (
        <Button small onClick={() => setArchiving(paper)}>
          Take off
        </Button>
      )}
    </li>
  );
  return (
    <section className={`${CARD} overflow-hidden`}>
      <div className="flex min-h-11 items-center justify-between gap-2 border-b border-slate-100 px-4 py-2">
        <h2 className="text-sm font-semibold text-slate-900">Papers</h2>
        {data?.can.add && (
          <Button small onClick={() => setAdding(true)}>
            <FilePlus size={14} /> Add paper
          </Button>
        )}
      </div>
      {query.isError ? (
        <p className="px-4 py-3 text-sm text-red-700">Couldn't load the papers.</p>
      ) : !data ? (
        <p className="px-4 py-3 text-sm text-slate-500">Loading…</p>
      ) : (
        <>
          {kept.length === 0 ? (
            <p className="px-4 py-3 text-sm text-slate-500">
              No papers yet{data.can.add ? ": add the contract, IDs and certificates here." : "."}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">{kept.map(row)}</ul>
          )}
          {old.length > 0 && (
            <div className="border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowOld(!showOld)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                {showOld ? "Hide" : "Show"} {old.length} taken off
              </button>
              {showOld && <ul className="divide-y divide-slate-100 bg-slate-50/60">{old.map(row)}</ul>}
            </div>
          )}
        </>
      )}
      {adding && data && (
        <AddPaperDialog personId={personId} name={name} kinds={data.kinds} onClose={() => setAdding(false)} />
      )}
      {archiving && <ArchivePaperDialog paper={archiving} onClose={() => setArchiving(null)} />}
    </section>
  );
}

function AddPaperDialog({
  personId,
  name,
  kinds,
  onClose,
}: {
  personId: number;
  name: string;
  kinds: HrPapers["kinds"];
  onClose: () => void;
}) {
  const queries = useQueryClient();
  const action = useAction();
  const [kind, setKind] = useState<HrPaperKind>("contract");
  const [title, setTitle] = useState("");
  const [expiresOn, setExpiresOn] = useState("");
  const [file, setFile] = useState<File | null>(null);
  async function submit(event: FormEvent) {
    event.preventDefault();
    const done = await action.run(async () => {
      const body = new FormData();
      body.set("kind", kind);
      body.set("title", title.trim());
      if (expiresOn) body.set("expiresOn", expiresOn);
      if (file) body.set("file", file.type.startsWith("image/") ? await smaller(file) : file);
      await api(`/api/hr/people/${personId}/papers`, { body });
    });
    if (done) {
      await queries.invalidateQueries({ queryKey: ["hr"] });
      onClose();
    }
  }
  return (
    <Dialog title={`Add a paper to ${name}'s record`} sub="A PDF, a photo or a Word file, up to 10 MB." onClose={onClose} busy={action.busy}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Label text="Kind *" error={action.at("kind")}>
            <select value={kind} onChange={(event) => setKind(event.target.value as HrPaperKind)} className={FIELD}>
              {kinds.map((one) => (
                <option key={one.key} value={one.key}>
                  {one.label}
                </option>
              ))}
            </select>
          </Label>
          <Label text="Good until (if it expires)" error={action.at("expiresOn")}>
            <input type="date" value={expiresOn} onChange={(event) => setExpiresOn(event.target.value)} className={FIELD} />
          </Label>
        </div>
        <Label text="Name *" error={action.at("title")}>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className={FIELD}
            placeholder="Employment contract 2026"
            maxLength={120}
          />
        </Label>
        <Label text="File *" error={action.at("file")}>
          <span className="flex flex-wrap items-center gap-2">
            <span className="inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] border border-line bg-white px-3 py-2 text-[13px] font-semibold text-slate-700 shadow-sm hover:bg-hover">
              <FilePlus size={15} /> {file ? "Another file" : "Pick the file"}
              <input
                type="file"
                accept="application/pdf,image/*,.docx"
                className="sr-only"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              />
            </span>
            <span className="truncate text-xs text-slate-600">{file ? file.name : "None"}</span>
          </span>
        </Label>
        <Problem message={action.general(["kind", "title", "expiresOn", "file"])} />
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={action.busy}>
            {action.busy ? "Adding…" : "Add paper"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function ArchivePaperDialog({ paper, onClose }: { paper: HrPapers["papers"][number]; onClose: () => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const [reason, setReason] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    const done = await action.run(() => api(`/api/hr/papers/${paper.id}/archive`, { body: { reason } }));
    if (done) {
      await queries.invalidateQueries({ queryKey: ["hr"] });
      onClose();
    }
  }
  return (
    <Dialog
      title={`Take off "${paper.title}"`}
      sub="It stays on file as taken off, with your reason; nothing is deleted."
      onClose={onClose}
      busy={action.busy}
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Label text="Why *" error={action.at("reason")}>
          <input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            className={FIELD}
            placeholder="Replaced by the signed one"
            maxLength={300}
          />
        </Label>
        <Problem message={action.general(["reason"])} />
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" disabled={action.busy}>
            {action.busy ? "Saving…" : "Take off"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

// ------------------------------------------------------------------ HR's trail on a person

/** Who reads a person's trail (the API checks the same). */
const TRAIL_ROLES = ["hr", "ceo", "admin"];
const TRAIL_SHOWN = 8;
const whenFull = (iso: string) =>
  new Intl.DateTimeFormat("en-PH", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Manila",
  }).format(new Date(iso));

/** Every change to the record, newest first: who, when, what, and each field's before and after
 *  (pay, bank, government numbers and the birth date only as "changed"). */
function HrTrail({ personId }: { personId: number }) {
  const query = useQuery({
    queryKey: ["hr", "person", String(personId), "history"],
    queryFn: () => api<HrHistory>(`/api/hr/people/${personId}/history`),
  });
  const [all, setAll] = useState(false);
  const lines = query.data?.lines ?? [];
  const shownLines = all ? lines : lines.slice(0, TRAIL_SHOWN);
  return (
    <section className={`${CARD} overflow-hidden`}>
      <div className="flex min-h-11 items-center justify-between gap-2 border-b border-slate-100 px-4 py-2">
        <h2 className="text-sm font-semibold text-slate-900">Changes</h2>
        <span className="text-xs text-slate-500">Who changed what, kept for good</span>
      </div>
      {query.isError ? (
        <p className="px-4 py-3 text-sm text-red-700">Couldn't load the changes.</p>
      ) : query.isPending ? (
        <p className="px-4 py-3 text-sm text-slate-500">Loading…</p>
      ) : lines.length === 0 ? (
        <p className="px-4 py-3 text-sm text-slate-500">
          No changes written down yet. Every change from now on shows here.
        </p>
      ) : (
        <>
          <ol className="divide-y divide-slate-100 text-sm">
            {shownLines.map((line, index) => (
              <li key={`${line.at}-${index}`} className="px-4 py-2.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="font-medium text-slate-900">{line.what}</span>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {line.by} · {whenFull(line.at)}
                  </span>
                </div>
                {line.changes.length > 0 && (
                  <ul className="mt-1 space-y-0.5 text-xs text-slate-600">
                    {line.changes.map((change) => (
                      <li key={change.field}>
                        <span className="text-slate-500">{change.label}:</span>{" "}
                        {change.hidden ? (
                          <span className="italic">changed (not shown)</span>
                        ) : (
                          <>
                            {change.from === null ? (
                              <span className="text-slate-400">empty</span>
                            ) : (
                              <span className="line-through decoration-slate-300">{change.from}</span>
                            )}{" "}
                            → <span className="text-slate-900">{change.to ?? "empty"}</span>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
          {lines.length > TRAIL_SHOWN && (
            <div className="border-t border-slate-100 px-4 py-2">
              <button
                type="button"
                onClick={() => setAll(!all)}
                className="text-xs font-medium text-emerald-700 hover:text-emerald-800"
              >
                {all ? "Show fewer" : `Show all ${lines.length}`}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ HR's dialogs on a person

const RECORD_TEXT: [keyof HrRecordInput, string, string?][] = [
  ["employeeCode", "Employee ID"],
  ["position", "Position"],
  ["department", "Department"],
  ["mobile", "Mobile", "0917 555 0101"],
  ["personalEmail", "Personal email", "name@gmail.com"],
  ["address", "Address"],
  ["emergencyName", "Emergency contact"],
  ["emergencyRelation", "Their relation", "Mother"],
  ["emergencyPhone", "Emergency mobile"],
  ["bankName", "Bank"],
  ["bankAccount", "Account number"],
  ["sss", "SSS"],
  ["philhealth", "PhilHealth"],
  ["pagibig", "Pag-IBIG"],
  ["tin", "TIN"],
  // 15 on: personal and work details (HR's portal kept them).
  ["citizenship", "Citizenship", "Filipino"],
  ["spouseName", "Spouse"],
  ["fatherName", "Father"],
  ["motherName", "Mother"],
  ["education", "Highest education", "College"],
  ["school", "School"],
  ["course", "Course", "BS Pharmacy"],
  ["companyPhone", "Company phone", "0917 555 0101"],
  ["issuedEquipment", "Issued equipment", "Laptop, company phone"],
  ["jobDescription", "Job description"],
];
const GENDER: Record<Gender, string> = { female: "Female", male: "Male" };
const CIVIL: Record<CivilStatus, string> = {
  single: "Single",
  married: "Married",
  widowed: "Widowed",
  separated: "Separated",
};
const ARRANGEMENT: Record<WorkArrangement, string> = {
  office: "Office",
  field: "Field",
  hybrid: "Hybrid",
  remote: "Remote",
};

function RecordDialog({
  person,
  onClose,
}: {
  person: HrPerson;
  onClose: () => void;
}) {
  const queries = useQueryClient();
  const action = useAction();
  const r = person.record;
  const [text, setText] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      RECORD_TEXT.map(([key]) => [
        key,
        (r[key as keyof typeof r] as string | null) ?? "",
      ]),
    ),
  );
  const [company, setCompany] = useState<Company>(r.company);
  const [classification, setClassification] = useState<Classification>(
    r.classification,
  );
  const [days, setDays] = useState({
    hireDate: r.hireDate,
    regularizedOn: r.regularizedOn ?? "",
    birthDate: r.birthDate ?? "",
  });
  const [pay, setPay] = useState({
    salary: pesosOf(r.salary),
    allowance: pesosOf(r.allowance),
  });
  const [choice, setChoice] = useState({
    gender: r.gender ?? "",
    civilStatus: r.civilStatus ?? "",
    workArrangement: r.workArrangement ?? "",
  });
  const [workTown, setWorkTown] = useState<WorkTown>(
    r.workTown && r.workProvince ? { town: r.workTown, province: r.workProvince } : null,
  );
  const positions = useQuery({
    queryKey: ["hr", "positions"],
    queryFn: () => api<HrPositions>("/api/hr/positions"),
  });
  const offered = (positions.data?.positions ?? []).filter(
    (one) => !one.archived || one.name === r.position,
  );
  const [exempt, setExempt] = useState(
    r.payExempt ?? {
      sss: false,
      philhealth: false,
      pagibig: false,
      tax: false,
    },
  );

  async function submit(event: FormEvent) {
    event.preventDefault();
    const body: HrRecordInput = {
      company,
      classification,
      hireDate: days.hireDate,
      regularizedOn: days.regularizedOn || null,
      birthDate: days.birthDate || null,
      salary: centavos(pay.salary),
      allowance: centavos(pay.allowance),
      gender: (choice.gender || null) as Gender | null,
      civilStatus: (choice.civilStatus || null) as CivilStatus | null,
      workArrangement: (choice.workArrangement || null) as WorkArrangement | null,
      workTown: workTown?.town ?? null,
      workProvince: workTown?.province ?? null,
      ...(r.payExempt
        ? {
            noSss: exempt.sss,
            noPhilhealth: exempt.philhealth,
            noPagibig: exempt.pagibig,
            noTax: exempt.tax,
          }
        : {}),
    };
    for (const [key] of RECORD_TEXT)
      (body as Record<string, string | null>)[key] = text[key]?.trim() || null;
    // A new salary or allowance waits for the CEO's yes (1 Dec): said on saving.
    const payMoved = (body.salary ?? null) !== (r?.salary ?? null) || (body.allowance ?? null) !== (r?.allowance ?? null);
    sayNext(`/api/hr/people/${person.personId}`, payMoved ? "Saved · the pay change waits for the CEO's yes" : null);
    const done = await action.run(() =>
      api(`/api/hr/people/${person.personId}`, { method: "PATCH", body }),
    );
    if (done) {
      await queries.invalidateQueries({ queryKey: ["hr"] });
      onClose();
    }
  }
  const input = (key: string, label: string, placeholder?: string) => (
    <Label key={key} text={label} error={action.at(key)}>
      <input
        value={text[key] ?? ""}
        onChange={(event) =>
          setText((now) => ({ ...now, [key]: event.target.value }))
        }
        className={FIELD}
        placeholder={placeholder}
      />
    </Label>
  );
  const pick = (from: number, to: number) =>
    RECORD_TEXT.slice(from, to).map(([key, label, placeholder]) =>
      input(key, label, placeholder),
    );
  const select = <K extends keyof typeof choice>(
    key: K,
    label: string,
    options: Record<string, string>,
  ) => (
    <Label key={key} text={label} error={action.at(key)}>
      <select
        value={choice[key]}
        onChange={(event) => setChoice((now) => ({ ...now, [key]: event.target.value }))}
        className={FIELD}
      >
        <option value="">Not said</option>
        {Object.entries(options).map(([value, words]) => (
          <option key={value} value={value}>
            {words}
          </option>
        ))}
      </select>
    </Label>
  );

  return (
    <Dialog
      title={`${person.name}'s record`}
      onClose={onClose}
      busy={action.busy}
      wide
    >
      <form onSubmit={submit} className="flex flex-col gap-5">
        <Section title="Job">
          <div className="grid gap-3 sm:grid-cols-3">
            <Label text="Employed as" error={action.at("classification")}>
              <select
                value={classification}
                onChange={(event) =>
                  setClassification(event.target.value as Classification)
                }
                className={FIELD}
              >
                {Object.entries(CLASS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Label>
            {pick(0, 1)}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Label text="Position" error={action.at("position")}>
              <select
                value={text.position ?? ""}
                onChange={(event) => setText((now) => ({ ...now, position: event.target.value }))}
                className={FIELD}
              >
                <option value="">None</option>
                {r.position && !offered.some((one) => one.name === r.position) && (
                  <option value={r.position}>{r.position}</option>
                )}
                {offered.map((one) => (
                  <option key={one.id} value={one.name}>
                    {one.name}
                    {one.archived ? " (archived)" : ""}
                  </option>
                ))}
              </select>
              <span className="mt-1 block text-xs text-slate-500">
                Not on the list? Add it in <Link to="/hr/positions" className="text-emerald-700 underline">Positions</Link>.
              </span>
            </Label>
            {pick(2, 3)}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {select("workArrangement", "Works", ARRANGEMENT)}
            {pick(22, 24)}
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-xs font-semibold text-slate-600">Work town (their local holidays follow it)</span>
            <WorkTownPicker value={workTown} onChange={setWorkTown} />
            {!workTown && r.holidayPlace?.from === "area" && (
              <span className="text-xs text-slate-500">
                Empty: their seat's area's first city counts ({r.holidayPlace.town ?? r.holidayPlace.province}).
              </span>
            )}
            {action.at("workTown") && (
              <span className="text-xs font-medium text-rose-700">{action.at("workTown")}</span>
            )}
          </div>
          <Label text="Job description" error={action.at("jobDescription")}>
            <textarea
              value={text.jobDescription ?? ""}
              onChange={(event) => setText((now) => ({ ...now, jobDescription: event.target.value }))}
              className={`${FIELD} min-h-20`}
              maxLength={2000}
            />
          </Label>
          <div className="grid gap-3 sm:grid-cols-2">
            <Label text="Hired on" error={action.at("hireDate")}>
              <input
                type="date"
                value={days.hireDate}
                onChange={(event) =>
                  setDays((now) => ({ ...now, hireDate: event.target.value }))
                }
                className={FIELD}
              />
            </Label>
            <Label text="Regular since" error={action.at("regularizedOn")}>
              <input
                type="date"
                value={days.regularizedOn}
                onChange={(event) =>
                  setDays((now) => ({
                    ...now,
                    regularizedOn: event.target.value,
                  }))
                }
                className={FIELD}
              />
            </Label>
          </div>
        </Section>
        <Section title="Contact">
          <div className="grid gap-3 sm:grid-cols-2">
            {pick(3, 5)}
            <Label text="Birthday" error={action.at("birthDate")}>
              <input
                type="date"
                value={days.birthDate}
                onChange={(event) =>
                  setDays((now) => ({ ...now, birthDate: event.target.value }))
                }
                className={FIELD}
              />
            </Label>
            {pick(5, 6)}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">{pick(6, 9)}</div>
        </Section>
        <Section title="Personal">
          <div className="grid gap-3 sm:grid-cols-3">
            {select("gender", "Gender", GENDER)}
            {select("civilStatus", "Civil status", CIVIL)}
            {pick(15, 16)}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">{pick(16, 19)}</div>
          <div className="grid gap-3 sm:grid-cols-3">{pick(19, 22)}</div>
        </Section>
        <Section title="Pay and IDs">
          <div className="grid gap-3 sm:grid-cols-2">
            <Label text="Salary (₱ a month)" error={action.at("salary")}>
              <input
                value={pay.salary}
                onChange={(event) =>
                  setPay((now) => ({ ...now, salary: event.target.value }))
                }
                className={FIELD}
                inputMode="decimal"
              />
            </Label>
            <Label text="Allowance (₱ a month)" error={action.at("allowance")}>
              <input
                value={pay.allowance}
                onChange={(event) =>
                  setPay((now) => ({ ...now, allowance: event.target.value }))
                }
                className={FIELD}
                inputMode="decimal"
              />
            </Label>
            {pick(9, 11)}
          </div>
          <div className="grid gap-3 sm:grid-cols-4">{pick(11, 15)}</div>
          {r.payExempt && (
            <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-700">
              <legend className="mb-1 text-xs font-semibold text-slate-600">
                Not covered on payslips (a foreign national, Pag-IBIG waived)
              </legend>
              {(
                [
                  ["sss", "No SSS"],
                  ["philhealth", "No PhilHealth"],
                  ["pagibig", "No Pag-IBIG"],
                  ["tax", "No withholding tax"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={exempt[key]}
                    onChange={(event) =>
                      setExempt((now) => ({
                        ...now,
                        [key]: event.target.checked,
                      }))
                    }
                    className="size-4 accent-emerald-600"
                  />
                  {label}
                </label>
              ))}
            </fieldset>
          )}
        </Section>
        <Problem
          message={action.general([
            "company",
            "classification",
            "hireDate",
            "regularizedOn",
            "birthDate",
            "salary",
            "allowance",
            "gender",
            "civilStatus",
            "workArrangement",
            "workTown",
            "workProvince",
            ...RECORD_TEXT.map(([key]) => key),
          ])}
        />
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={action.busy}>
            {action.busy ? "Saving…" : "Save"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function LoginDialog({
  person,
  onClose,
}: {
  person: HrPerson;
  onClose: () => void;
}) {
  const queries = useQueryClient();
  const action = useAction();
  const [email, setEmail] = useState(person.loginId ?? "");
  const [password, setPassword] = useState("");
  const [done, setDone] = useState<{
    loginEmail: string;
    password: string | null;
  } | null>(null);
  // Give this login ID to someone else (7 Dec): the people working here, but this one.
  const [mode, setMode] = useState<"change" | "give">("change");
  const [toId, setToId] = useState("");
  const [given, setGiven] = useState<string | null>(null);
  const others = useQuery({
    queryKey: ["hr", "people", "active"],
    queryFn: () => api<HrPeople>("/api/hr/people?stage=active"),
    enabled: mode === "give",
  });
  const choices = (others.data?.rows ?? []).filter((one) => one.personId !== person.personId);
  async function give(event: FormEvent) {
    event.preventDefault();
    const to = choices.find((one) => String(one.personId) === toId);
    await action.run(async () => {
      const answer = await api<{ loginEmail: string; to: string }>(`/api/hr/people/${person.personId}/login/give`, {
        body: { toPersonId: Number(toId) || 0 },
      });
      await queries.invalidateQueries({ queryKey: ["hr"] });
      setGiven(`${answer.to ?? to?.name} now signs in with ${answer.loginEmail}.`);
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const emailChanged = email.trim().toLowerCase() !== (person.loginId ?? "");
    await action.run(async () => {
      const answer = await api<{ loginEmail: string | null }>(
        `/api/hr/people/${person.personId}/login`,
        {
          body: {
            email: emailChanged ? email : null,
            password: password || null,
          },
        },
      );
      await queries.invalidateQueries({ queryKey: ["hr"] });
      setDone({
        loginEmail: answer.loginEmail ?? email,
        password: password || null,
      });
    });
  }
  if (given)
    return (
      <Dialog title="Login given" sub={given} onClose={onClose}>
        <p className="text-sm text-slate-600">
          {person.name} was signed out and has no login email now. Give them a new one here when they need it.
        </p>
        <div className="mt-4 flex justify-end border-t border-slate-100 pt-4">
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </div>
      </Dialog>
    );
  if (done)
    return (
      <HandOver
        name={person.name}
        loginEmail={done.loginEmail}
        password={done.password}
        onClose={onClose}
      />
    );
  return (
    <Dialog
      title={`${person.name}'s login`}
      sub={
        person.can.password
          ? "A new password signs them out everywhere and works once: they then choose their own."
          : "The email they sign in with. A new password is the Admin's to give."
      }
      onClose={onClose}
      busy={action.busy}
    >
      <div role="tablist" className="mb-4 inline-flex rounded-lg bg-slate-100 p-1 text-sm font-semibold">
        {(
          [
            ["change", "Change it"],
            ["give", "Give to someone else"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={mode === key}
            onClick={() => setMode(key)}
            className={`rounded-md px-3 py-1.5 ${mode === key ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {mode === "give" ? (
        <form onSubmit={give} className="flex flex-col gap-4">
          <p className="text-sm text-slate-600">
            <span className="font-semibold text-slate-900">{person.loginId ?? "No login email"}</span> moves to the person you pick: they
            sign in with it from now on (their own old one is let go). {person.name} is signed out and has no login email until you give
            them a new one.
          </p>
          <Label text="Give it to" error={action.at("toPersonId")}>
            <select value={toId} onChange={(event) => setToId(event.target.value)} className={FIELD}>
              <option value="">{others.isPending ? "Loading people…" : "Pick a person"}</option>
              {choices.map((one) => (
                <option key={one.personId} value={one.personId}>
                  {one.name}
                  {one.position ? ` · ${one.position}` : ""}
                </option>
              ))}
            </select>
          </Label>
          <Problem message={action.general(["toPersonId"])} />
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Button onClick={onClose} disabled={action.busy}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={action.busy || !toId || !person.loginId}>
              {action.busy ? "Giving…" : "Give the login"}
            </Button>
          </div>
        </form>
      ) : (
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Label text="Login email" error={action.at("loginEmail")}>
          <input
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className={FIELD}
            type="email"
            autoComplete="off"
          />
        </Label>
        {person.can.password && (
        <Label text="New password" error={action.at("password")}>
          <div className="flex gap-2">
            <input
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className={`${FIELD} min-w-0 flex-1 font-mono`}
              autoComplete="new-password"
              placeholder="Leave empty to keep theirs"
            />
            <Button small onClick={() => setPassword(makePassword())}>
              Make one
            </Button>
          </div>
        </Label>
        )}
        <Problem message={action.general(["loginEmail", "password"])} />
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={action.busy}>
            {action.busy ? "Saving…" : "Save login"}
          </Button>
        </div>
      </form>
      )}
    </Dialog>
  );
}

const MOVE_KINDS: { key: "transfer" | "promotion" | "demotion" | "lateral"; label: string }[] = [
  { key: "transfer", label: "Transfer" },
  { key: "promotion", label: "Promotion" },
  { key: "demotion", label: "Demotion" },
  { key: "lateral", label: "Lateral move" },
];

/** HR moves someone to a vacant seat (another division, team, role or area). The seat decides
 *  their work, boss and email ID from the day picked; what they sold stays with the old seat, each
 *  order keeping the email ID it was sold as. Written in the Changes and the Job history. */
function MoveDialog({ person, onClose }: { person: HrPerson; onClose: () => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const form = useQuery({
    queryKey: ["hr", "joiners", "form"],
    queryFn: () => api<JoinerForm>("/api/hr/joiners/form"),
  });
  const [values, setValues] = useState({
    seatId: "",
    kind: "transfer" as (typeof MOVE_KINDS)[number]["key"],
    startsOn: manilaToday(),
    keepOther: false,
    reason: "",
  });
  const set = (next: Partial<typeof values>) => setValues((now) => ({ ...now, ...next }));
  const teams = useMemo(() => {
    const byTeam = new Map<string, JoinerForm["seats"]>();
    for (const seat of form.data?.seats ?? []) byTeam.set(seat.team, [...(byTeam.get(seat.team) ?? []), seat]);
    return [...byTeam];
  }, [form.data]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    const done = await action.run(() =>
      api(`/api/hr/people/${person.personId}/move`, {
        body: { ...values, seatId: Number(values.seatId) || 0 },
      }),
    );
    if (done) {
      await queries.invalidateQueries({ queryKey: ["hr"] });
      onClose();
    }
  }
  return (
    <Dialog
      title={`Move ${person.name}`}
      sub="To a vacant seat. Their work, team, boss and email ID follow the new seat from the day picked; their past sales stay with the old seat."
      onClose={onClose}
      busy={action.busy}
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Label text="To the seat *" error={action.at("seatId")}>
          <select value={values.seatId} onChange={(event) => set({ seatId: event.target.value })} className={FIELD}>
            <option value="">
              {form.data && !form.data.seats.length ? "No vacant seat: add one on the Org chart first" : "Pick a vacant seat"}
            </option>
            {teams.map(([team, seats]) => (
              <optgroup key={team} label={team}>
                {seats.map((one) => (
                  <option key={one.id} value={one.id}>
                    {[areaPlace(one.area), one.title].filter(Boolean).join(" · ")}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </Label>
        <div className="grid gap-3 sm:grid-cols-2">
          <Label text="Kind of move *" error={action.at("kind")}>
            <select
              value={values.kind}
              onChange={(event) => set({ kind: event.target.value as typeof values.kind })}
              className={FIELD}
            >
              {MOVE_KINDS.map((one) => (
                <option key={one.key} value={one.key}>
                  {one.label}
                </option>
              ))}
            </select>
          </Label>
          <Label text="From" error={action.at("startsOn")}>
            <input
              type="date"
              value={values.startsOn}
              onChange={(event) => set({ startsOn: event.target.value })}
              className={FIELD}
            />
          </Label>
        </div>
        <Label text="Why *" error={action.at("reason")}>
          <input
            value={values.reason}
            onChange={(event) => set({ reason: event.target.value })}
            className={FIELD}
            placeholder="Moved from B2C to B2B"
          />
        </Label>
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={values.keepOther}
            onChange={(event) => set({ keepOther: event.target.checked })}
            className="mt-0.5 size-4 accent-emerald-600"
          />
          <span>
            Keep their current seat too
            <span className="block text-xs text-slate-500">They hold both seats (two areas), each with its own quota.</span>
          </span>
        </label>
        <Problem message={action.general(["seatId", "kind", "startsOn", "reason"])} />
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={action.busy}>
            {action.busy ? "Saving…" : "Move"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function LeftDialog({
  person,
  onClose,
}: {
  person: HrPerson;
  onClose: () => void;
}) {
  const queries = useQueryClient();
  const action = useAction();
  const [lastDay, setLastDay] = useState(manilaToday());
  const [reason, setReason] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    const done = await action.run(() =>
      api(`/api/hr/people/${person.personId}/left`, {
        body: { lastDay, reason },
      }),
    );
    if (done) {
      await queries.invalidateQueries({ queryKey: ["hr"] });
      onClose();
    }
  }
  return (
    <Dialog
      title={`Separate ${person.name}`}
      sub="Their user account stops and their designation falls vacant. The record is kept."
      onClose={onClose}
      busy={action.busy}
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Label text="Last day" error={action.at("lastDay")}>
            <input
              type="date"
              value={lastDay}
              max={manilaToday()}
              onChange={(event) => setLastDay(event.target.value)}
              className={FIELD}
            />
          </Label>
          <Label text="Why *" error={action.at("reason")}>
            <input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className={FIELD}
              placeholder="Resigned"
            />
          </Label>
        </div>
        <Problem message={action.general(["lastDay", "reason"])} />
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={onClose} disabled={action.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" disabled={action.busy}>
            {action.busy ? "Saving…" : "Separate employee"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Marked as left by mistake, or rehired: their login works again; a seat is given from Teams &
 *  people (they show there as "no seat"). */
function BackAtWork({ personId }: { personId: number }) {
  const action = useAction();
  const queries = useQueryClient();
  async function back() {
    if (
      await action.run(async () => {
        await api(`/api/hr/people/${personId}/back`, { body: {} });
      })
    )
      await queries.invalidateQueries();
  }
  return (
    <>
      <Button onClick={back} disabled={action.busy}>
        {action.busy ? "Saving…" : "Back at work"}
      </Button>
      {action.problem && <span className="text-xs text-rose-700">{action.problem.message}</span>}
    </>
  );
}
