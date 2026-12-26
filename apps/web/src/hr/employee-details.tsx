// An employee's details on HR's page of them, as the HR Portal's "View details" shows them (the
// user, 22 Dec 2026: "copy that exact one"): the same four tabs (Employment, Personal & Contact,
// Credits, Compensation & IDs), the same cards, fields and names in the same order, "Nothing to
// show yet" for an empty one, and Edit changing them in place with Save and Cancel on top. What it
// asks before saving is what the HR Portal asked: the employee ID, the first and the last name.
// Reports To is the HR Portal's too: a supervisor and up to four more approvers, each getting the
// person's leave and forms, the first to decide closing it.
//
// Drawn inside the employee record of PLAN 52 (24 Dec 2026, the two joined): the record's left
// sub-menu picks the part shown, its head and its other parts (User account, Documents, Leave,
// History) are the page's; these are the three parts HR fills in, edited together.

import type {
  CivilStatus,
  Classification,
  Gender,
  HrPerson,
  HrPersonPay,
  HrPositions,
  HrRecordInput,
  PaperStatus,
  WorkArrangement,
} from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Briefcase,
  ClipboardList,
  Clock,
  DoorOpen,
  Eye,
  EyeOff,
  GraduationCap,
  IdCard,
  Lock,
  Mail,
  Pencil,
  Phone,
  ShieldCheck,
  Users,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { ComboPick, PickNote, type PickRow } from "../combo-pick";
import { FIELD } from "../org/dialogs";
import { sayNext } from "../toast";
import { Button, Dialog, Problem, peso, useAction } from "../ui";
import { PasswordStep } from "../admin/account-actions";
import { type WorkTown, WorkTownPicker } from "./work-town";

const CLASS: Record<Classification, string> = {
  probationary: "Probationary",
  regular: "Regular",
  part_time: "Part-time",
  intern: "Intern",
};
const GENDER: Record<Gender, string> = { male: "Male", female: "Female", other: "Other" };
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
const PAPER: Record<PaperStatus, string> = { done: "Done", pending: "Pending" };
/** The HR Portal's reasons for leaving; "Other" is typed. */
const SEPARATION_REASONS = ["Resigned", "Immediate Resignation", "AWOL", "End of Contract", "Terminated"];
const APPROVERS_MAX = 5;
const EMAILS_MAX = 3;

const EMPTY = "No records yet";
const longDay = (day: string | null) =>
  day
    ? new Date(`${day}T00:00:00Z`).toLocaleDateString("en-PH", {
        year: "numeric",
        month: "long",
        day: "numeric",
        timeZone: "UTC",
      })
    : null;
const manilaToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
/** "6 years, 3 months" between two days; null when either is missing. */
function tenure(from: string | null, to: string | null): string | null {
  if (!from || !to || to < from) return null;
  const [fy, fm, fd] = from.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = to.split("-").map(Number) as [number, number, number];
  let months = (ty - fy) * 12 + (tm - fm);
  if (td < fd) months -= 1;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const parts: string[] = [];
  if (years) parts.push(`${years} year${years === 1 ? "" : "s"}`);
  if (rest || !years) parts.push(`${rest} month${rest === 1 ? "" : "s"}`);
  return parts.join(", ");
}
/** Whole years since a day (the age from the birthdate). */
function yearsSince(day: string | null): number | null {
  if (!day) return null;
  const today = manilaToday();
  const years = Number(today.slice(0, 4)) - Number(day.slice(0, 4)) - (today.slice(5) < day.slice(5) ? 1 : 0);
  return years >= 0 ? years : null;
}
/** "07:00" → "7:00 AM". */
const clock = (value: string) => {
  const [hour = 0, minute = 0] = value.split(":").map(Number);
  return `${((hour + 11) % 12) + 1}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
};
/** Pesos typed → whole centavos; empty stays empty. */
const centavos = (typed: string) => {
  const value = typed.replace(/[₱,\s]/g, "");
  return value === "" ? null : Math.round(Number(value) * 100);
};
const pesosOf = (value: number | null) => (value === null ? "" : String(value / 100));
const emailsOf = (value: string | null) => (value ?? "").split("/").map((one) => one.trim()).filter(Boolean);

/** Everything the record's Edit changes, as typed. */
type Form = {
  employeeCode: string;
  firstName: string;
  middleName: string;
  lastName: string;
  department: string;
  position: string;
  classification: Classification;
  hireDate: string;
  regularizedOn: string;
  trainingDate: string;
  reportsTo: string[];
  newDesignation: string;
  positionCategory: string;
  contractStatus: string;
  jobDescriptionStatus: string;
  companyRulesStatus: string;
  workArrangement: string;
  jobDescription: string;
  leftReason: string;
  leftOn: string;
  zohoEmail: string[];
  workEmail: string[];
  personalEmail: string[];
  contactNumber: string;
  mobile: string;
  birthDate: string;
  gender: string;
  civilStatus: string;
  citizenship: string;
  spouseName: string;
  fatherName: string;
  motherName: string;
  address: string;
  currentAddress: string;
  education: string;
  school: string;
  course: string;
  emergencyName: string;
  emergencyRelation: string;
  emergencyPhone: string;
  companyPhone: string;
  issuedEquipment: string;
  salary: string;
  allowance: string;
  bankName: string;
  bankAccount: string;
  sss: string;
  philhealth: string;
  pagibig: string;
  tin: string;
  noSss: boolean;
  noPhilhealth: boolean;
  noPagibig: boolean;
  noTax: boolean;
};

function formOf(data: HrPerson): Form {
  const r = data.record;
  const box = (value: string | null) => {
    const list = emailsOf(value);
    return list.length ? list : [""];
  };
  return {
    employeeCode: r.employeeCode ?? "",
    firstName: r.firstName,
    middleName: r.middleName ?? "",
    lastName: r.lastName,
    department: r.department ?? "",
    position: r.position ?? "",
    classification: r.classification,
    hireDate: r.hireDate,
    regularizedOn: r.regularizedOn ?? "",
    trainingDate: r.trainingDate ?? "",
    reportsTo: data.reportsTo.people.length ? data.reportsTo.people.map((one) => String(one.id)) : [""],
    newDesignation: r.newDesignation ?? "",
    positionCategory: r.positionCategory ?? "",
    contractStatus: r.contractStatus ?? "",
    jobDescriptionStatus: r.jobDescriptionStatus ?? "",
    companyRulesStatus: r.companyRulesStatus ?? "",
    workArrangement: r.workArrangement ?? "",
    jobDescription: r.jobDescription ?? "",
    leftReason: r.leftReason ?? "",
    leftOn: r.leftOn ?? "",
    zohoEmail: box(r.zohoEmail),
    workEmail: box(r.workEmail),
    personalEmail: box(r.personalEmail),
    contactNumber: r.contactNumber ?? "",
    mobile: r.mobile ?? "",
    birthDate: r.birthDate ?? "",
    gender: r.gender ?? "",
    civilStatus: r.civilStatus ?? "",
    citizenship: r.citizenship ?? "",
    spouseName: r.spouseName ?? "",
    fatherName: r.fatherName ?? "",
    motherName: r.motherName ?? "",
    address: r.address ?? "",
    currentAddress: r.currentAddress ?? "",
    education: r.education ?? "",
    school: r.school ?? "",
    course: r.course ?? "",
    emergencyName: r.emergencyName ?? "",
    emergencyRelation: r.emergencyRelation ?? "",
    emergencyPhone: r.emergencyPhone ?? "",
    companyPhone: r.companyPhone ?? "",
    issuedEquipment: r.issuedEquipment ?? "",
    salary: pesosOf(r.salary),
    allowance: pesosOf(r.allowance),
    bankName: r.bankName ?? "",
    bankAccount: r.bankAccount ?? "",
    sss: r.sss ?? "",
    philhealth: r.philhealth ?? "",
    pagibig: r.pagibig ?? "",
    tin: r.tin ?? "",
    noSss: r.payExempt?.sss ?? false,
    noPhilhealth: r.payExempt?.philhealth ?? false,
    noPagibig: r.payExempt?.pagibig ?? false,
    noTax: r.payExempt?.tax ?? false,
  };
}

/** What Save sends: the whole record as the form holds it. The pay, bank and government IDs only
 *  when they were shown after the password (`withPay`): never sent, they stay as they are. */
function bodyOf(form: Form, data: HrPerson, workTown: WorkTown, withPay = false): HrRecordInput {
  const text = (value: string) => value.trim() || null;
  const emails = (list: string[]) => list.map((one) => one.trim()).filter(Boolean).join(" / ") || null;
  const left = data.stage === "left";
  return {
    employeeCode: text(form.employeeCode),
    firstName: form.firstName.trim(),
    middleName: text(form.middleName),
    lastName: form.lastName.trim(),
    reportsTo: form.reportsTo.filter(Boolean).map(Number),
    company: data.record.company,
    classification: form.classification,
    position: text(form.position),
    department: text(form.department),
    hireDate: form.hireDate,
    regularizedOn: text(form.regularizedOn),
    trainingDate: text(form.trainingDate),
    newDesignation: text(form.newDesignation),
    positionCategory: text(form.positionCategory),
    contractStatus: (text(form.contractStatus) as PaperStatus | null) ?? null,
    jobDescriptionStatus: (text(form.jobDescriptionStatus) as PaperStatus | null) ?? null,
    companyRulesStatus: (text(form.companyRulesStatus) as PaperStatus | null) ?? null,
    workArrangement: (text(form.workArrangement) as WorkArrangement | null) ?? null,
    workTown: workTown?.town ?? null,
    workProvince: workTown?.province ?? null,
    jobDescription: text(form.jobDescription),
    ...(left ? { leftReason: text(form.leftReason), leftOn: text(form.leftOn) } : {}),
    zohoEmail: emails(form.zohoEmail),
    workEmail: emails(form.workEmail),
    personalEmail: emails(form.personalEmail),
    contactNumber: text(form.contactNumber),
    mobile: text(form.mobile),
    birthDate: text(form.birthDate),
    gender: (text(form.gender) as Gender | null) ?? null,
    civilStatus: (text(form.civilStatus) as CivilStatus | null) ?? null,
    citizenship: text(form.citizenship),
    spouseName: text(form.spouseName),
    fatherName: text(form.fatherName),
    motherName: text(form.motherName),
    address: text(form.address),
    currentAddress: text(form.currentAddress),
    education: text(form.education),
    school: text(form.school),
    course: text(form.course),
    emergencyName: text(form.emergencyName),
    emergencyRelation: text(form.emergencyRelation),
    emergencyPhone: text(form.emergencyPhone),
    companyPhone: text(form.companyPhone),
    issuedEquipment: text(form.issuedEquipment),
    ...(data.record.payExempt && withPay
      ? {
          salary: centavos(form.salary),
          allowance: centavos(form.allowance),
          bankName: text(form.bankName),
          bankAccount: text(form.bankAccount),
          sss: text(form.sss),
          philhealth: text(form.philhealth),
          pagibig: text(form.pagibig),
          tin: text(form.tin),
        }
      : {}),
    ...(data.record.payExempt
      ? {
          noSss: form.noSss,
          noPhilhealth: form.noPhilhealth,
          noPagibig: form.noPagibig,
          noTax: form.noTax,
        }
      : {}),
  };
}

/** The words for each field, for the "Save these changes?" box (22 Dec, the user: "there should be a
 *  confirmation to all edits"), and the tab each is on, to open when a save is refused there. */
const FIELD_WORDS: Record<string, [string, Tab]> = {
  employeeCode: ["Employee ID", "employment"],
  firstName: ["First Name", "employment"],
  middleName: ["Middle Name", "employment"],
  lastName: ["Last Name", "employment"],
  reportsTo: ["Reports To", "employment"],
  classification: ["Classification", "employment"],
  position: ["Position", "employment"],
  department: ["Department", "employment"],
  hireDate: ["Date Hired", "employment"],
  regularizedOn: ["Regularization Date", "employment"],
  trainingDate: ["Training Date", "employment"],
  newDesignation: ["New Designation", "employment"],
  positionCategory: ["Position Category", "employment"],
  contractStatus: ["Contract", "employment"],
  jobDescriptionStatus: ["Job Description", "employment"],
  companyRulesStatus: ["Company Rules", "employment"],
  workArrangement: ["Work Arrangement", "employment"],
  workTown: ["Territory", "employment"],
  workProvince: ["Territory", "employment"],
  jobDescription: ["Job Description Notes", "employment"],
  leftReason: ["Reason for Leaving", "employment"],
  leftOn: ["Last Day", "employment"],
  zohoEmail: ["Company mailbox", "personal"],
  workEmail: ["Work Email", "personal"],
  personalEmail: ["Personal Email", "personal"],
  contactNumber: ["Contact Number", "personal"],
  mobile: ["Mobile", "personal"],
  birthDate: ["Birthdate", "personal"],
  gender: ["Gender", "personal"],
  civilStatus: ["Marital Status", "personal"],
  citizenship: ["Citizenship", "personal"],
  spouseName: ["Spouse", "personal"],
  fatherName: ["Father", "personal"],
  motherName: ["Mother", "personal"],
  address: ["Home Address", "personal"],
  currentAddress: ["Current Address", "personal"],
  education: ["Education", "personal"],
  school: ["School", "personal"],
  course: ["Course", "personal"],
  emergencyName: ["Emergency Contact", "personal"],
  emergencyRelation: ["Emergency Contact's Relation", "personal"],
  emergencyPhone: ["Emergency Contact's Number", "personal"],
  companyPhone: ["Company Issued No.", "personal"],
  issuedEquipment: ["Issued Equipment", "personal"],
  salary: ["Salary", "comp"],
  allowance: ["Allowance", "comp"],
  bankName: ["Bank", "comp"],
  bankAccount: ["Bank Account", "comp"],
  sss: ["SSS", "comp"],
  philhealth: ["PhilHealth", "comp"],
  pagibig: ["Pag-IBIG", "comp"],
  tin: ["TIN", "comp"],
  noSss: ["No SSS", "comp"],
  noPhilhealth: ["No PhilHealth", "comp"],
  noPagibig: ["No Pag-IBIG", "comp"],
  noTax: ["No tax", "comp"],
};

/** The fields changed from what is saved, in words (each once). */
function changedWords(before: HrRecordInput, after: HrRecordInput): string[] {
  const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const keys = Object.keys(after) as (keyof HrRecordInput)[];
  const words = keys.filter((key) => !same(before[key], after[key])).map((key) => FIELD_WORDS[key]?.[0] ?? key);
  return [...new Set(words)];
}

// ------------------------------------------------------------------ The pieces

function Card({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-900">
        <span className="text-emerald-700">{icon}</span>
        {title}
      </h3>
      {children}
    </section>
  );
}

function Grid({ children }: { children: ReactNode }) {
  return <dl className="grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2">{children}</dl>;
}

/** A field as read: its label, then the value or "No records yet". */
function Shown({ label, children, full }: { label: string; children?: ReactNode; full?: boolean }) {
  const empty = children === null || children === undefined || children === "";
  return (
    <div className={`flex min-w-0 flex-col gap-0.5 ${full ? "sm:col-span-2" : ""}`}>
      <dt className="text-slate-500">{label}</dt>
      <dd className={`break-words ${empty ? "text-slate-400" : "font-medium text-slate-900"}`}>{empty ? EMPTY : children}</dd>
    </div>
  );
}

/** A field as typed while editing. */
function Typed({
  label,
  error,
  children,
  full,
  required,
}: {
  label: string;
  error?: string;
  children: ReactNode;
  full?: boolean;
  required?: boolean;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control comes in as the children.
    <label className={`flex min-w-0 flex-col gap-1 ${full ? "sm:col-span-2" : ""}`}>
      <span className="text-xs font-semibold text-slate-600">
        {label}
        {required && <span className="text-rose-700"> *</span>}
      </span>
      {children}
      {error && <span className="text-xs font-medium text-rose-700">{error}</span>}
    </label>
  );
}

function Badge({ status }: { status: PaperStatus | null }) {
  const done = status === "done";
  return (
    <span
      className={`inline-flex rounded-md px-1.5 py-0.5 text-xs font-semibold ring-1 ${
        done ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-amber-50 text-amber-800 ring-amber-200"
      }`}
    >
      {done ? "✓ Done" : "Pending"}
    </span>
  );
}

function EmailLinks({ value }: { value: string | null }) {
  const list = emailsOf(value);
  if (!list.length) return null;
  return (
    <span className="flex flex-col gap-0.5">
      {list.map((one) => (
        <a key={one} href={`mailto:${one}`} className="inline-flex items-center gap-1.5 font-semibold text-sky-700 hover:underline">
          <Mail size={13} aria-hidden="true" />
          {one}
        </a>
      ))}
    </span>
  );
}

/** An email box: up to three addresses, mail goes to the first (the HR Portal's). */
function EmailBox({
  label,
  list,
  onChange,
  error,
}: {
  label: string;
  list: string[];
  onChange: (list: string[]) => void;
  error?: string;
}) {
  const extra = ["Second address", "Third address"];
  return (
    <Typed label={label} error={error}>
      <div className="flex flex-col gap-2">
        {list.map((one, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the boxes are in a fixed order.
          <div key={index} className="flex items-center gap-2">
            <input
              type="email"
              value={one}
              placeholder={index ? extra[index - 1] : undefined}
              onChange={(event) => onChange(list.map((x, j) => (j === index ? event.target.value : x)))}
              className={`${FIELD} min-w-0 flex-1`}
            />
            {index > 0 && (
              <Button small variant="quiet" onClick={() => onChange(list.filter((_, j) => j !== index))}>
                Remove
              </Button>
            )}
          </div>
        ))}
        {list.length < EMAILS_MAX && (list[0] ?? "").trim() && (
          <Button small variant="quiet" className="self-start" onClick={() => onChange([...list, ""])}>
            + Add another email
          </Button>
        )}
      </div>
    </Typed>
  );
}

/** Reports To while editing: a search box (22 Dec, the user: "make it a search bar"); the first one
 *  picked is the supervisor, then up to four more approvers, shown as tags in that order. */
function ReportsToPicker({
  list,
  choices,
  onChange,
  error,
}: {
  list: string[];
  choices: HrPerson["approverChoices"];
  onChange: (list: string[]) => void;
  error?: string;
}) {
  const [typed, setTyped] = useState("");
  const picked = list.filter(Boolean);
  const full = picked.length >= APPROVERS_MAX;
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  const found = choices.filter((person) => words.every((word) => person.name.toLowerCase().includes(word)));
  const SHOWN = 30;
  const rows: PickRow[] = found.slice(0, SHOWN).map((person) => ({ key: String(person.id), title: person.name, label: person.name }));
  const nameOf = (id: string) => choices.find((person) => String(person.id) === id)?.name ?? "Someone no longer on the list";
  return (
    <Typed label="Reports To" error={error} full>
      <ComboPick
        rows={rows}
        query={typed}
        onQuery={setTyped}
        picked={picked.map((id, at) => ({ key: id, label: at === 0 ? `${nameOf(id)} (supervisor)` : nameOf(id) }))}
        onToggle={(row) => {
          if (picked.includes(row.key)) onChange(picked.filter((id) => id !== row.key));
          else if (!full) onChange([...picked, row.key]);
        }}
        label="Search who they report to"
        placeholder={full ? `${APPROVERS_MAX} picked: remove one to pick another` : picked.length ? "Search another approver" : "Search a name"}
        footer={
          full ? (
            <PickNote>Up to {APPROVERS_MAX}: remove one to pick another.</PickNote>
          ) : found.length === 0 ? (
            <PickNote>No one by that name.</PickNote>
          ) : found.length > SHOWN ? (
            <PickNote>Showing the first {SHOWN} of {found.length}: type more of the name.</PickNote>
          ) : null
        }
      />
      <span className="text-xs text-slate-500">
        The first one picked is the supervisor; each one gets their leave and forms, and the first to decide closes it. Left empty, it follows
        the company chart.
      </span>
    </Typed>
  );
}

function SeparationReason({ value, onChange, error }: { value: string; onChange: (value: string) => void; error?: string }) {
  const [typing, setTyping] = useState(() => value !== "" && !SEPARATION_REASONS.includes(value));
  return (
    <Typed label="Reason for Leaving" error={error}>
      {typing ? (
        <>
          <input value={value} onChange={(event) => onChange(event.target.value)} placeholder="Reason for leaving" className={FIELD} />
          <button
            type="button"
            onClick={() => {
              setTyping(false);
              onChange("");
            }}
            className="self-start text-xs font-semibold text-emerald-700 hover:underline"
          >
            Choose from list instead
          </button>
        </>
      ) : (
        <select
          value={value}
          onChange={(event) => {
            if (event.target.value === "other") {
              setTyping(true);
              onChange("");
            } else onChange(event.target.value);
          }}
          className={FIELD}
        >
          <option value="">—</option>
          {SEPARATION_REASONS.map((one) => (
            <option key={one}>{one}</option>
          ))}
          <option value="other">Other</option>
        </select>
      )}
    </Typed>
  );
}

// ------------------------------------------------------------------ The details

export type Tab = "employment" | "personal" | "comp";

const PART_ABOUT: Record<Tab, string> = {
  employment: "Managed by HR. The Administrator can view.",
  personal: "How to reach them, their family and schooling, and who to call in an emergency.",
  comp: "Salary, bank and government IDs.",
};

export function EmployeeDetails({
  data,
  part,
  onPart,
  hidden = false,
  editAsked = 0,
  onEditing,
  actions,
  onChangeSchedule,
}: {
  data: HrPerson;
  /** The part the record's sub-menu shows. */
  part: Tab;
  /** Opens another part (after saving; to the field a refused save names). */
  onPart: (part: Tab) => void;
  /** Another part of the record is open: kept, not shown, so nothing typed is lost. */
  hidden?: boolean;
  /** Goes up by one each time Edit is pressed outside these parts (the Overview's). */
  editAsked?: number;
  /** Told when editing starts and ends, so the page says so on its other parts. */
  onEditing?: (editing: boolean) => void;
  /** The Employment part's other buttons (Reassign designation, Move, Schedule), beside Edit. */
  actions?: ReactNode;
  /** Change schedule (Time In / Time Out), when HR may. */
  onChangeSchedule?: () => void;
}) {
  const queries = useQueryClient();
  const action = useAction();
  // The pay, bank and government IDs: asked from the server with the reader's own password (26 Dec
  // 2026, the developer: "needing password of the user, sensitive"), forgotten on Hide and on save.
  const [paid, setPaid] = useState<HrPersonPay | null>(null);
  const [askPay, setAskPay] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another person's record forgets them.
  useEffect(() => setPaid(null), [data.personId]);
  const full: HrPerson = paid ? { ...data, record: { ...data.record, ...paid } } : data;
  const r = full.record;
  const tab = part;
  const setTab = onPart;
  const [form, setForm] = useState<Form | null>(null);
  const [workTown, setWorkTown] = useState<WorkTown>(null);
  const [sensitive, setSensitive] = useState(false);
  const editing = form !== null;
  const positions = useQuery({
    queryKey: ["hr", "positions"],
    queryFn: () => api<HrPositions>("/api/hr/positions"),
    enabled: editing,
  });
  const offered = (positions.data?.positions ?? []).filter((one) => !one.archived || one.name === r.position);
  const pay = r.payExempt !== null;
  const tabs: [Tab, string][] = [
    ["employment", "Employment details"],
    ["personal", "Personal & contact"],
    ...(pay ? ([["comp", "Compensation & IDs"]] as [Tab, string][]) : []),
  ];

  // Asked first (22 Dec, the user): Save shows what changed; Cancel with changes asks before dropping them.
  const [asking, setAsking] = useState<"save" | "drop" | null>(null);
  const savedTown: WorkTown = r.workTown && r.workProvince ? { town: r.workTown, province: r.workProvince } : null;
  const changed = form ? changedWords(bodyOf(formOf(full), data, savedTown, Boolean(paid)), bodyOf(form, data, workTown, Boolean(paid))) : [];
  function start() {
    setForm(formOf(full));
    setWorkTown(savedTown);
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new press of Edit starts it.
  useEffect(() => {
    if (editAsked > 0 && data.can.edit && !form) start();
  }, [editAsked]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the change of state is told.
  useEffect(() => onEditing?.(editing), [editing]);
  function cancel() {
    if (changed.length) setAsking("drop");
    else setForm(null);
  }
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((now) => (now ? { ...now, [key]: value } : now));
  async function save() {
    if (!form) return;
    const body = bodyOf(form, data, workTown, Boolean(paid));
    // Reports To is saved only when HR changed it: sending the company chart's supervisor back would
    // fix them as picked, and the person's requests would stop following a later move (24 Dec).
    if (JSON.stringify(body.reportsTo) === JSON.stringify(data.reportsTo.people.map((one) => one.id))) delete body.reportsTo;
    const payMoved = pay && Boolean(paid) && ((body.salary ?? null) !== r.salary || (body.allowance ?? null) !== r.allowance);
    sayNext(`/api/hr/people/${data.personId}`, payMoved ? "Saved · the pay change waits for the CEO's yes" : null);
    const done = await action.run(() => api(`/api/hr/people/${data.personId}`, { method: "PATCH", body }));
    setAsking(null);
    if (done) {
      await queries.invalidateQueries({ queryKey: ["hr"] });
      await queries.invalidateQueries({ queryKey: ["me"] });
      setForm(null);
      setPaid(null);
      setSensitive(false);
      setTab("employment");
    }
  }

  /** Asks the server for the pay, bank and IDs with the reader's own password; an open form gets them too. */
  async function reveal(password: string) {
    const got = await api<HrPersonPay>(`/api/hr/people/${data.personId}/pay`, { method: "POST", body: { password } });
    setPaid(got);
    setSensitive(true);
    const filled = formOf({ ...data, record: { ...data.record, ...got } });
    setForm((now) =>
      now
        ? {
            ...now,
            salary: filled.salary,
            allowance: filled.allowance,
            bankName: filled.bankName,
            bankAccount: filled.bankAccount,
            sss: filled.sss,
            philhealth: filled.philhealth,
            pagibig: filled.pagibig,
            tin: filled.tin,
          }
        : now,
    );
  }

  // A field: read, or typed while editing.
  const text = (key: keyof Form, label: string, shown: ReactNode, more?: { full?: boolean; required?: boolean; type?: string; placeholder?: string }) =>
    form ? (
      <Typed key={key} label={label} error={action.at(key)} full={more?.full} required={more?.required}>
        <input
          type={more?.type ?? "text"}
          value={form[key] as string}
          placeholder={more?.placeholder}
          onChange={(event) => set(key, event.target.value as never)}
          className={FIELD}
          inputMode={key === "salary" || key === "allowance" ? "decimal" : undefined}
        />
      </Typed>
    ) : (
      <Shown key={key} label={label} full={more?.full}>
        {shown}
      </Shown>
    );
  const pick = (key: keyof Form, label: string, choices: Record<string, string>, shown: ReactNode, blank = "—") =>
    form ? (
      <Typed key={key} label={label} error={action.at(key)}>
        <select value={form[key] as string} onChange={(event) => set(key, event.target.value as never)} className={FIELD}>
          {blank !== "" && <option value="">{blank}</option>}
          {Object.entries(choices).map(([value, words]) => (
            <option key={value} value={value}>
              {words}
            </option>
          ))}
        </select>
      </Typed>
    ) : (
      <Shown key={key} label={label}>
        {shown}
      </Shown>
    );

  const stageWord = data.stage === "left" ? "Inactive" : data.stage === "joining" ? "Joining" : "Active";
  const lengthNow = tenure(r.hireDate, r.leftOn ?? manilaToday());

  return (
    <section className="flex flex-col gap-5" hidden={hidden}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-900">{tabs.find(([key]) => key === tab)?.[1]}</h2>
          <p className="text-sm text-slate-500">{PART_ABOUT[tab]}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {editing ? (
            <>
              <Button small onClick={cancel} disabled={action.busy}>
                Cancel
              </Button>
              <Button small variant="primary" onClick={() => (changed.length ? setAsking("save") : setForm(null))} disabled={action.busy}>
                {action.busy ? "Saving…" : "Save"}
              </Button>
            </>
          ) : (
            <>
              {tab === "employment" && actions}
              {data.can.edit ? (
                <Button small onClick={start}>
                  <Pencil size={14} /> Edit
                </Button>
              ) : (
                <ViewOnly />
              )}
            </>
          )}
        </div>
      </div>
      {editing && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-800">
          <Pencil size={13} /> Editing the record: remember to save. One Save covers all its parts.
        </div>
      )}
      {editing && action.problem && (
        // A refused save says so on top, whichever tab the field is on, with a link to it (22 Dec:
        // "why when I saved it, I was still in this window?").
        <div>
          <Problem
            message={(() => {
              const where = FIELD_WORDS[action.problem.field ?? ""]?.[1];
              const tabName = where && where !== tab ? tabs.find(([key]) => key === where)?.[1] : undefined;
              return `Not saved: ${action.problem.message}${tabName ? ` (in ${tabName})` : ""}`;
            })()}
          />
        </div>
      )}
      {asking === "save" && (
        <Dialog small title="Save these changes?" sub={data.name} onClose={() => setAsking(null)} busy={action.busy}>
          <p className="text-slate-600">
            {changed.length === 1 ? "1 field changed:" : `${changed.length} fields changed:`} {changed.join(", ")}.
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <Button onClick={() => setAsking(null)} disabled={action.busy}>
              Keep editing
            </Button>
            <Button variant="primary" onClick={() => void save()} disabled={action.busy}>
              {action.busy ? "Saving…" : "Save"}
            </Button>
          </div>
        </Dialog>
      )}
      {asking === "drop" && (
        <Dialog small title="Discard your changes?" sub={data.name} onClose={() => setAsking(null)}>
          <p className="text-slate-600">
            {changed.length === 1 ? "1 field changed" : `${changed.length} fields changed`} and not saved: {changed.join(", ")}.
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <Button onClick={() => setAsking(null)}>Keep editing</Button>
            <Button
              variant="danger"
              onClick={() => {
                setAsking(null);
                setForm(null);
              }}
            >
              Discard
            </Button>
          </div>
        </Dialog>
      )}
      <div className="flex flex-col gap-4">
        {tab === "employment" && (
          <>
            {data.stage === "left" && (
              <Card icon={<DoorOpen size={14} />} title="Separation">
                {!form && (
                  <p className="mb-4 text-sm text-slate-600">
                    <strong>No longer with the company</strong>
                    {r.leftReason ? ` · ${r.leftReason}` : ""}
                    {r.leftOn ? ` · last day ${longDay(r.leftOn)}` : " · last day not recorded"}
                    {tenure(r.hireDate, r.leftOn) ? ` · ${tenure(r.hireDate, r.leftOn)} with the company` : ""}
                  </p>
                )}
                <Grid>
                  {form ? (
                    <SeparationReason value={form.leftReason} onChange={(value) => set("leftReason", value)} error={action.at("leftReason")} />
                  ) : (
                    <Shown label="Reason for Leaving">{r.leftReason}</Shown>
                  )}
                  {text("leftOn", "Last Day of Employment", longDay(r.leftOn), { type: "date" })}
                  {!form && <Shown label="Length of Service">{tenure(r.hireDate, r.leftOn) ?? "Needs both dates"}</Shown>}
                </Grid>
              </Card>
            )}

            <Card icon={<IdCard size={14} />} title="Name & ID">
              <Grid>
                {text("employeeCode", "Employee ID", r.employeeCode, { required: true })}
                {text("lastName", "Last Name", r.lastName, { required: true })}
                {text("firstName", "First Name", r.firstName, { required: true })}
                {text("middleName", "Middle Name", r.middleName)}
              </Grid>
            </Card>

            <Card icon={<Briefcase size={14} />} title="Employment">
              <Grid>
                {text("department", "Department", r.department)}
                {form ? (
                  <Typed label="Position" error={action.at("position")}>
                    <select value={form.position} onChange={(event) => set("position", event.target.value)} className={FIELD}>
                      <option value="">None</option>
                      {r.position && !offered.some((one) => one.name === r.position) && <option value={r.position}>{r.position}</option>}
                      {offered.map((one) => (
                        <option key={one.id} value={one.name}>
                          {one.name}
                          {one.archived ? " (archived)" : ""}
                        </option>
                      ))}
                    </select>
                    <span className="text-xs text-slate-500">
                      Not on the list? Add it in{" "}
                      <Link to="/hr/positions" className="text-emerald-700 underline">
                        Positions
                      </Link>
                      .
                    </span>
                  </Typed>
                ) : (
                  <Shown label="Position">{r.position}</Shown>
                )}
                {pick("classification", "Classification", CLASS, CLASS[r.classification], "")}
                {text("hireDate", "Date Hired", longDay(r.hireDate), { type: "date" })}
                {text("regularizedOn", "Regularization Date", longDay(r.regularizedOn), { type: "date" })}
                {text("trainingDate", "Training Date", longDay(r.trainingDate), { type: "date" })}
                {!form && <Shown label="Tenure">{lengthNow}</Shown>}
                {!form && <Shown label="Employment Status">{stageWord}</Shown>}
                {form ? (
                  <ReportsToPicker
                    list={form.reportsTo}
                    choices={data.approverChoices}
                    onChange={(list) => set("reportsTo", list)}
                    error={action.at("reportsTo")}
                  />
                ) : (
                  <Shown label="Reports To">
                    {data.reportsTo.people.length
                      ? `${data.reportsTo.people.map((one) => one.name).join(", ")}${data.reportsTo.picked ? "" : " (company chart)"}`
                      : "HR (nobody below the CEO)"}
                  </Shown>
                )}
                {text("newDesignation", "New Designation", r.newDesignation)}
                {text("positionCategory", "Position Category", r.positionCategory)}
                {(form || r.jobDescription) &&
                  (form ? (
                    <Typed label="Job Description Notes" error={action.at("jobDescription")} full>
                      <textarea
                        value={form.jobDescription}
                        onChange={(event) => set("jobDescription", event.target.value)}
                        className={`${FIELD} min-h-20`}
                        maxLength={2000}
                      />
                    </Typed>
                  ) : (
                    <Shown label="Job Description Notes" full>
                      {r.jobDescription}
                    </Shown>
                  ))}
              </Grid>
            </Card>

            <Card icon={<ClipboardList size={14} />} title="Onboarding Documents">
              <Grid>
                {pick("contractStatus", "Employment Contract", PAPER, <Badge status={r.contractStatus} />)}
                {pick("jobDescriptionStatus", "Job Description", PAPER, <Badge status={r.jobDescriptionStatus} />)}
                {pick("companyRulesStatus", "Company Rules", PAPER, <Badge status={r.companyRulesStatus} />)}
              </Grid>
            </Card>

            <Card icon={<Clock size={14} />} title="Schedule & Location">
              <Grid>
                <Shown label="Time In">{clock(data.schedule.start)}{data.schedule.id === null ? " (default)" : ""}</Shown>
                <Shown label="Time Out">{clock(data.schedule.end)}{data.schedule.id === null ? " (default)" : ""}</Shown>
                {pick("workArrangement", "Work Arrangement", ARRANGEMENT, r.workArrangement ? ARRANGEMENT[r.workArrangement] : null)}
                {form ? (
                  <Typed label="Territory (work town; their local holidays follow it)" error={action.at("workTown")}>
                    <WorkTownPicker value={workTown} onChange={setWorkTown} />
                  </Typed>
                ) : (
                  <Shown label="Territory">
                    {r.workTown
                      ? `${r.workTown}, ${r.workProvince}`
                      : r.holidayPlace
                        ? `Not set: local holidays follow ${r.holidayPlace.town ?? r.holidayPlace.province} (the seat's area)`
                        : null}
                  </Shown>
                )}
              </Grid>
              {onChangeSchedule && !form && (
                <div className="mt-4">
                  <Button small onClick={onChangeSchedule}>
                    <Pencil size={14} /> Change Time In / Time Out
                  </Button>
                </div>
              )}
            </Card>
          </>
        )}

        {tab === "personal" && (
          <>
            <Card icon={<Mail size={14} />} title="Contact">
              <Grid>
                {form ? (
                  <>
                    <EmailBox label="Company mailbox" list={form.zohoEmail} onChange={(list) => set("zohoEmail", list)} error={action.at("zohoEmail")} />
                    <EmailBox label="Work Email" list={form.workEmail} onChange={(list) => set("workEmail", list)} error={action.at("workEmail")} />
                    <EmailBox
                      label="Personal Email"
                      list={form.personalEmail}
                      onChange={(list) => set("personalEmail", list)}
                      error={action.at("personalEmail")}
                    />
                    {text("contactNumber", "Contact Number", null, { type: "tel", placeholder: "0917 555 0101" })}
                    {text("mobile", "Mobile Number", null, { type: "tel", placeholder: "0917 555 0101" })}
                  </>
                ) : (
                  <>
                    <Shown label="Company mailbox">
                      <EmailLinks value={r.zohoEmail} />
                    </Shown>
                    <Shown label="Work Email">
                      <EmailLinks value={r.workEmail} />
                    </Shown>
                    <Shown label="Personal Email">
                      <EmailLinks value={r.personalEmail} />
                    </Shown>
                    <Shown label="Contact Number">
                      {(r.contactNumber ?? r.mobile) && (
                        <a href={`tel:${r.contactNumber ?? r.mobile}`} className="inline-flex items-center gap-1.5 font-semibold text-sky-700 hover:underline">
                          <Phone size={13} aria-hidden="true" />
                          {r.contactNumber ?? r.mobile}
                        </a>
                      )}
                    </Shown>
                    {/* The second number was typed but never shown (24 Dec). */}
                    {r.contactNumber && r.mobile && r.mobile !== r.contactNumber && (
                      <Shown label="Mobile Number">
                        <a href={`tel:${r.mobile}`} className="inline-flex items-center gap-1.5 font-semibold text-sky-700 hover:underline">
                          <Phone size={13} aria-hidden="true" />
                          {r.mobile}
                        </a>
                      </Shown>
                    )}
                  </>
                )}
              </Grid>
            </Card>

            <Card icon={<Users size={14} />} title="Personal">
              <Grid>
                {text("birthDate", "Birthdate", longDay(r.birthDate), { type: "date" })}
                {pick("gender", "Gender", GENDER, r.gender ? GENDER[r.gender] : null)}
                {pick("civilStatus", "Marital Status", CIVIL, r.civilStatus ? CIVIL[r.civilStatus] : null)}
                {text("citizenship", "Citizenship", r.citizenship, { placeholder: "Filipino" })}
                {!form && <Shown label="Age">{yearsSince(r.birthDate)}</Shown>}
                {text("spouseName", "Name of Spouse", r.spouseName)}
                {text("fatherName", "Father's Name", r.fatherName)}
                {text("motherName", "Mother's Name", r.motherName)}
                {text("address", "Home / Complete Address", r.address, { full: true })}
                {text("currentAddress", "Current Address", r.currentAddress, { full: true })}
              </Grid>
            </Card>

            <Card icon={<GraduationCap size={14} />} title="Education">
              <Grid>
                {text("education", "Highest Attainment", r.education, { placeholder: "College" })}
                {text("school", "School", r.school)}
                {text("course", "Course / Degree", r.course, { placeholder: "BS Pharmacy" })}
              </Grid>
            </Card>

            <Card icon={<Phone size={14} />} title="Emergency Contact">
              <Grid>
                {text("emergencyName", "Contact Person", r.emergencyName)}
                {text("emergencyRelation", "Relationship", r.emergencyRelation, { placeholder: "Mother" })}
                {text("emergencyPhone", "Contact Details", r.emergencyPhone, { type: "tel", placeholder: "0917 555 0101" })}
              </Grid>
            </Card>

            <Card icon={<ClipboardList size={14} />} title="Company Assets">
              <Grid>
                {text("companyPhone", "Company Issued No.", r.companyPhone, { type: "tel", placeholder: "0917 555 0101" })}
                {text("issuedEquipment", "Issued Equipment", r.issuedEquipment, { placeholder: "Laptop, company phone" })}
              </Grid>
            </Card>
          </>
        )}

        {tab === "comp" && pay && (
          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4 sm:px-5">
              <span className="grid size-9 place-items-center rounded-lg bg-slate-900 text-white">
                <Lock size={16} />
              </span>
              <div className="flex min-w-0 flex-1 flex-col">
                <strong className="text-sm text-slate-900">Sensitive Information</strong>
                <span className="text-xs text-slate-500">Salary · Bank · Government IDs</span>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
                <ShieldCheck size={12} /> Protected
              </span>
            </div>
            <div className="p-4 sm:px-5">
              {!form && paid && sensitive ? (
                <Button
                  small
                  onClick={() => {
                    setSensitive(false);
                    setPaid(null);
                  }}
                  aria-expanded
                >
                  <EyeOff size={14} /> Hide Sensitive Information
                </Button>
              ) : !paid ? (
                <>
                  <Button small onClick={() => setAskPay(true)} aria-expanded={false}>
                    <Eye size={14} /> Show Sensitive Information
                  </Button>
                  <p className="mt-2 text-xs text-slate-500">
                    {form ? "To change the salary, bank or IDs, show them first. " : ""}Your password is asked first.
                  </p>
                </>
              ) : null}
              {askPay && (
                <PasswordStep
                  sub="Type the password you signed in with to see the salary, bank and government IDs."
                  label="Your password"
                  button="Show"
                  onClose={() => setAskPay(false)}
                  run={reveal}
                  onDone={() => setAskPay(false)}
                  onOther={() => setAskPay(false)}
                />
              )}
              {paid && (sensitive || form) && (
                <div className="mt-4 flex flex-col gap-5">
                  <div>
                    <h4 className="mb-3 text-xs font-bold tracking-wider text-slate-400 uppercase">Compensation</h4>
                    <Grid>
                      {text("salary", "Basic Salary (monthly)", r.salary !== null ? peso(r.salary) : null)}
                      {text("allowance", "Allowance (monthly)", r.allowance !== null ? peso(r.allowance) : null)}
                      {text("bankName", "Bank Name", r.bankName)}
                      {text("bankAccount", "Bank Account", r.bankAccount)}
                    </Grid>
                    {form && <p className="mt-2 text-xs text-slate-500">A new salary or allowance waits for the CEO's yes.</p>}
                  </div>
                  <div>
                    <h4 className="mb-3 text-xs font-bold tracking-wider text-slate-400 uppercase">Government IDs</h4>
                    <Grid>
                      {text("sss", "SSS Number", r.sss)}
                      {text("philhealth", "PhilHealth", r.philhealth)}
                      {text("pagibig", "Pag-IBIG (HDMF)", r.pagibig)}
                      {text("tin", "TIN", r.tin)}
                    </Grid>
                  </div>
                </div>
              )}
              <div className="mt-5 border-t border-slate-100 pt-4 text-sm text-slate-600">
                {form ? (
                  <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <legend className="mb-1 text-xs font-semibold text-slate-600">Exempt from (left unticked, it's deducted on the payslip as usual)</legend>
                    {(
                      [
                        ["noSss", "SSS"],
                        ["noPhilhealth", "PhilHealth"],
                        ["noPagibig", "Pag-IBIG"],
                        ["noTax", "Withholding tax"],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key} className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={form[key]}
                          onChange={(event) => set(key, event.target.checked)}
                          className="size-4 accent-emerald-600"
                        />
                        {label}
                      </label>
                    ))}
                  </fieldset>
                ) : (
                  (() => {
                    const exempt = r.payExempt
                      ? (
                          [
                            ["sss", "SSS"],
                            ["philhealth", "PhilHealth"],
                            ["pagibig", "Pag-IBIG"],
                            ["tax", "Withholding tax"],
                          ] as const
                        )
                          .filter(([key]) => r.payExempt?.[key])
                          .map(([, label]) => label)
                      : [];
                    return exempt.length ? `Exempt from ${exempt.join(", ")}` : "Deducted on the payslip — no exemptions";
                  })()
                )}
              </div>
            </div>
          </section>
        )}
      </div>
    </section>
  );
}

/** Said where a reader has no Edit (26 Dec 2026, the developer: "wala man lang notice saan man lang
 *  makapag edit"): who keeps it, and to ask them. */
export function ViewOnly({ who = "HR" }: { who?: string }) {
  return (
    <span
      title={`${who} keeps this. Ask ${who} to change it.`}
      className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground"
    >
      <Lock size={13} aria-hidden="true" /> View only · {who} edits this
    </span>
  );
}
