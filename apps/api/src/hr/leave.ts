// Leave asked for by people themselves. A request waits for the people in the person's Reports To
// (picked by HR on the record, up to five; else whom the chart puts above them and the second
// approver; HR when that is nobody, the CEO or the Admin): the first of them to decide closes it. HR may decide any (its backup). Vacation and sick leave
// come from the year's credits: the opening days (regular employees 10 VL and 10 SL; probationary
// staff, part-timers and interns ask for leave without pay) plus HR's adjustments (credits.ts),
// less what was used; a request past what is left is refused with what is left. Vacation leave
// needs 7 days' notice; sick leave of two days or more needs a medical certificate; a request
// carries up to five proof files. Overlapping leave is refused. The person cancels a request; an
// approved leave not started yet they revoke (kept, its days come back); HR cancels or revokes
// any. The approvers and the person are told under Messages. What HR records itself
// (attendance.ts) is approved as recorded and not held to the notice.

import { bytesOf, type KeptFile, keepFile } from "../files/store";
import { sql } from "drizzle-orm";
import { type Database, rows } from "../db/index";
import { Refusal, lookingOnly } from "../http";
import { addDays, todayManila } from "../inventory/rules";
import { clean, iso, type Runner } from "../inventory/service";
import { notify, peopleIn } from "../notify/service";
import type { Role } from "../people/roles";
import type {
  Classification,
  LeaveBalance,
  LeaveDay,
  LeaveCreditLine,
  LeaveKind,
  LeaveLine,
  LeaveList,
  LeaveStatus,
  Me,
  MyLeave,
} from "../types";
import {
  ATTENDANCE_ALL_ROLES,
  ATTENDANCE_WRITE_ROLES,
  schedulesOf,
} from "./attendance";
import { countDays, keepLeaveDays, leaveDatesSql, splitUnpaid } from "./leave-days";
import { holidaysOf } from "./holidays";
import {
  earliestVl,
  LEAVE_FILES_MAX,
  leaveStartRefusal,
  ledger,
  OTHER_DAYS_BACK,
  SL_DAYS_BACK,
  SL_PROOF_FROM_DAYS,
  VL_NOTICE_DAYS,
} from "./leave-rules";
import { DEFAULT_SCHEDULE, isWorkDay } from "./work-time";

const KINDS: LeaveKind[] = ["vl", "sl", "lwop", "ml", "other"];
/** What a person files themselves: the HR Portal's kinds ("other" is HR's to record). */
const ASKED_KINDS: LeaveKind[] = ["vl", "sl", "lwop", "ml"];
/** Days one request may hold. */
const DATES_MAX = 60;
/** Days a year by how a person is employed; leave without pay and other have no limit. */
export const LEAVE_DAYS: Record<Classification, { vl: number; sl: number }> = {
  regular: { vl: 10, sl: 10 },
  probationary: { vl: 0, sl: 0 },
  part_time: { vl: 0, sl: 0 },
  intern: { vl: 0, sl: 0 },
};
export const LEAD_ROLES: Role[] = ["team_lead", "manager"];
export const KIND_WORDS: Record<LeaveKind, string> = {
  vl: "vacation leave",
  sl: "sick leave",
  lwop: "leave without pay",
  ml: "maternity / paternity leave",
  other: "leave",
};
const FILE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "application/pdf",
];
export const LEAVE_FILE_MAX_BYTES = 10 * 1024 * 1024;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** How far ahead leave may be asked for, in days. */
const LATEST_AHEAD = 180;

export type LeaveFile = { name: string; mime: string; bytes: Uint8Array };

const dayWords = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-PH", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
export const spanWords = (from: string, to: string) =>
  from === to ? dayWords(from) : `${dayWords(from)} – ${dayWords(to)}`;

type Named = { id: number; name: string };

/**
 * Whom a person's requests go to, in order (the HR Portal's Reports To, 22 Dec 2026): the people HR
 * picked on the record (a supervisor and up to four more), or, when nobody was picked, whom the
 * company chart puts above them and the second approver HR named. Never the CEO or the Admin, the
 * person themselves, or anyone not at work; `first` null: the requests go to HR. Picked people all
 * get the request; the first of them to decide closes it.
 */
export async function approversOf(db: Runner, personId: number): Promise<{ first: Named | null; others: Named[]; picked: boolean }> {
  const picked = await rows<Named & { ok: boolean }>(
    db,
    sql`select b.id::int as id, b.name, (b.active and b.role not in ('ceo', 'admin')) as ok
      from hr_approver a join person b on b.id = a.approver_id
      where a.person_id = ${personId} and b.id <> ${personId} order by a.place`,
  );
  if (picked.length) {
    const fit = picked.filter((one) => one.ok).map(({ id, name }) => ({ id, name }));
    return { first: fit[0] ?? null, others: fit.slice(1), picked: true };
  }
  const [boss] = await rows<Named>(
    db,
    sql`select b.id::int as id, b.name from person p join person b on b.id = p.reports_to
      where p.id = ${personId} and b.active and b.role not in ('ceo', 'admin')`,
  );
  const [second] = await rows<Named>(
    db,
    sql`select s.id::int as id, s.name from employee e join person s on s.id = e.second_approver_id
      where e.person_id = ${personId} and s.active and s.id <> ${personId}`,
  );
  return {
    first: boss ?? null,
    others: second && second.id !== boss?.id ? [second] : [],
    picked: false,
  };
}

/** Whom a person's request waits for first (null: HR). */
export async function approverOf(db: Runner, personId: number): Promise<Named | null> {
  return (await approversOf(db, personId)).first;
}

/** The second approver: the next one in Reports To (never the person, never the first again). */
export async function secondApproverOf(db: Runner, personId: number, firstId: number | null): Promise<Named | null> {
  return (await approversOf(db, personId)).others.find((one) => one.id !== firstId) ?? null;
}

/** The approvers after the second (Reports To's places 3 to 5). */
export async function moreApproversOf(db: Runner, personId: number): Promise<Named[]> {
  return (await approversOf(db, personId)).others.slice(1);
}

/** Whether anyone at work reports to this person (on the company chart, or picked in their Reports
 *  To): then they are a supervisor, whatever their role (the HR Portal's rule: whoever is named in
 *  someone's Reports To decides their requests). */
export async function hasReports(db: Runner, me: Me): Promise<boolean> {
  return (
    (
      await rows<{ id: number }>(
        db,
        sql`select id::int as id from person where reports_to = ${me.id} and active and id <> ${me.id}
          union all select a.person_id::int from hr_approver a join person q on q.id = a.person_id
            where a.approver_id = ${me.id} and q.active
          limit 1`,
      )
    ).length > 0
  );
}

/** The people who picked this person in their Reports To (SQL, for the lists' scope). */
export const pickedBy = (meId: number) => sql`(select a.person_id from hr_approver a where a.approver_id = ${meId})`;

/** Whether `personId` is in `leadId`'s team, down the line. */
export async function inTeamOf(db: Runner, leadId: number, personId: number): Promise<boolean> {
  return (
    (
      await rows<{ id: number }>(
        db,
        sql`with recursive team as (select id from person where id = ${leadId}
            union all select q.id from person q join team t on q.reports_to = t.id)
          select id::int as id from team where id = ${personId} and id <> ${leadId}`,
      )
    ).length > 0
  );
}

/** The working days each line takes, and those without pay, in one go (each person's schedule,
 *  the holidays), from the line's exact days. */
export async function withDays<T extends { personId: number; from: string; to: string; dates: LeaveDay[] }>(
  db: Runner,
  lines: T[],
): Promise<(T & { days: number; unpaidDays: number })[]> {
  if (!lines.length) return [];
  const first = lines.reduce((low, one) => (one.from < low ? one.from : low), lines[0]?.from ?? "");
  const last = lines.reduce((high, one) => (one.to > high ? one.to : high), lines[0]?.to ?? "");
  const people = [...new Set(lines.map((one) => one.personId))];
  // Each person's own holidays: the national ones and their town's.
  const [schedules, holidays] = await Promise.all([
    schedulesOf(db, people),
    holidaysOf(db, people, first, last),
  ]);
  return lines.map((one) => {
    const counted = countDays(
      one.dates,
      schedules.get(one.personId) ?? DEFAULT_SCHEDULE,
      new Set((holidays.get(one.personId) ?? new Map()).keys()),
    );
    return { ...one, days: counted.days, unpaidDays: counted.unpaid };
  });
}

type Row = Omit<
  LeaveLine,
  "days" | "unpaidDays" | "canDecide" | "canCancel" | "canRevoke" | "canPrint" | "person"
> & {
  personId: number;
  personName: string;
  team: string | null;
  approverId: number | null;
  secondApproverId: number | null;
  moreIds: number[];
  decidedById: number | null;
};

const lineColumns = (
  today: string,
) => sql`l.id::int as id, l.person_id::int as "personId", p.name as "personName",
  (select u.name from seat_holder h join seat s on s.id = h.seat_id and s.active join org_unit u on u.id = s.unit_id
    where h.person_id = p.id and h.kind = 'holder' and h.starts_on <= ${today}::date
      and (h.ends_on is null or h.ends_on >= ${today}::date) order by h.starts_on, h.id limit 1) as team,
  l.kind, to_char(l.from_day, 'YYYY-MM-DD') as "from", to_char(l.to_day, 'YYYY-MM-DD') as "to",
  l.half_day as "halfDay", ${leaveDatesSql("l")} as dates, l.reason, l.status, l.approver_id::int as "approverId", a.name as approver,
  l.second_approver_id::int as "secondApproverId", l.more_approver_ids::int[] as "moreIds",
  nullif(concat_ws(', ', s2.name, (select string_agg(x.name, ', ' order by u.n) from unnest(l.more_approver_ids) with ordinality u(id, n)
    join person x on x.id = u.id)), '') as "secondApprover",
  l.decided_by::int as "decidedById", d.name as "decidedBy", ${iso("l.decided_at")} as "decidedAt", l.decision_note as "decisionNote",
  m.name as "madeBy", ${iso("l.made_at")} as "madeAt",
  rv.name as "revokedBy", ${iso("l.revoked_at")} as "revokedAt", l.revoke_reason as "revokeReason",
  case when l.file_data is null and l.file_key is null
    then (select json_build_object('name', f.name, 'mime', f.mime) from leave_file f where f.leave_id = l.id order by f.id limit 1)
    else json_build_object('name', l.file_name, 'mime', l.file_mime) end as file,
  coalesce((select json_agg(json_build_object('id', f.id::int, 'name', f.name, 'mime', f.mime) order by f.id)
    from leave_file f where f.leave_id = l.id), '[]'::json) as files`;

const fromLines = sql`from person_leave l join person p on p.id = l.person_id join person m on m.id = l.made_by
  left join person a on a.id = l.approver_id left join person d on d.id = l.decided_by
  left join person s2 on s2.id = l.second_approver_id left join person rv on rv.id = l.revoked_by`;

type Deciders = { personId: number; approverId: number | null; secondApproverId: number | null; moreIds: number[] };
/** Whether this person is one of whom a leave went to (any of its approvers). */
const named = (line: Deciders, id: number) =>
  line.approverId === id || line.secondApproverId === id || (line.moreIds ?? []).includes(id);

/** Whom it waits for decides it (the first approver or the second, whoever is first), never the
 *  person themselves, never while looking as someone; HR and the Admin decide any. */
function mayDecide(me: Me, line: Deciders & { status: string }) {
  if (line.status !== "asked" || lookingOnly(me) || me.id === line.personId) return false;
  return (
    named(line, me.id) ||
    ATTENDANCE_WRITE_ROLES.includes(me.role)
  );
}
function mayCancel(
  me: Me,
  line: { personId: number; status: string; from: string },
  today: string,
) {
  if (lookingOnly(me)) return false;
  if (ATTENDANCE_WRITE_ROLES.includes(me.role))
    return line.status === "asked" || line.status === "approved";
  return (
    me.id === line.personId &&
    (line.status === "asked" || (line.status === "approved" && line.from > today))
  );
}
/** Approved leave is revoked by the person until its first day, by HR any time. */
function mayRevoke(
  me: Me,
  line: { personId: number; status: string; from: string },
  today: string,
) {
  if (lookingOnly(me) || line.status !== "approved") return false;
  return ATTENDANCE_WRITE_ROLES.includes(me.role) || (me.id === line.personId && line.from > today);
}

/** Who opens a leave's papers and its printout: the person, whom it went to or who decided it,
 *  the leads above the person, HR, the CEO and the Admin. */
export async function mayReadLeave(
  db: Runner,
  me: Me,
  line: Deciders & { decidedById: number | null },
): Promise<boolean> {
  if (
    me.id === line.personId ||
    named(line, me.id) ||
    me.id === line.decidedById ||
    ATTENDANCE_ALL_ROLES.includes(me.role)
  )
    return true;
  return inTeamOf(db, me.id, line.personId);
}

async function toLines(db: Runner, me: Me, found: Row[], teamView = false): Promise<LeaveLine[]> {
  const today = todayManila();
  return (await withDays(db, found)).map(
    ({ personId, personName, team, approverId, secondApproverId, moreIds, decidedById, ...one }) => ({
      ...one,
      person: { id: personId, name: personName, team },
      canDecide: mayDecide(me, { personId, approverId, secondApproverId, moreIds, status: one.status }),
      canCancel: mayCancel(me, { personId, status: one.status, from: one.from }, today),
      canRevoke: mayRevoke(me, { personId, status: one.status, from: one.from }, today),
      // The lists already hold only what this person may read (a supervisor's team, everyone for HR).
      canPrint:
        one.status === "approved" &&
        (me.id === personId ||
          named({ personId, approverId, secondApproverId, moreIds }, me.id) ||
          me.id === decidedById ||
          ATTENDANCE_ALL_ROLES.includes(me.role) ||
          teamView),
    }),
  );
}

/** HR's adjustments to a person's credits for a year, by kind, in half days. */
async function adjustmentsOf(db: Runner, personId: number, year: number) {
  const found = await rows<{ kind: "vl" | "sl"; halves: number }>(
    db,
    sql`select kind, half_days::int as halves from leave_credit where person_id = ${personId} and year = ${year}`,
  );
  return {
    vl: found.filter((one) => one.kind === "vl").map((one) => one.halves / 2),
    sl: found.filter((one) => one.kind === "sl").map((one) => one.halves / 2),
  };
}

/** HR's lines on a person's credits for a year, newest first. */
export async function creditLines(db: Runner, personId: number, year: number): Promise<LeaveCreditLine[]> {
  return rows<LeaveCreditLine>(
    db,
    sql`select c.id::int as id, c.year, c.kind, c.half_days::float / 2 as days, c.reason, p.name as by,
        ${iso("c.made_at")} as at, c.reverses::int as reverses,
        (select r.id::int from leave_credit r where r.reverses = c.id) as "reversedBy"
      from leave_credit c join person p on p.id = c.made_by
      where c.person_id = ${personId} and c.year = ${year} order by c.made_at desc, c.id desc`,
  );
}

/** A year's VL and SL for a person, as a ledger: the opening days, HR's adjustments, used
 *  (approved), asked, left; and leave without pay taken. */
export async function balancesOf(
  db: Runner,
  personId: number,
  year: number,
  classification: Classification,
  except: number | null = null,
) {
  const [found, adjustments] = await Promise.all([
    rows<{
      kind: LeaveKind;
      status: LeaveStatus;
      personId: number;
      from: string;
      to: string;
      dates: LeaveDay[];
    }>(
      db,
      sql`select kind, status, person_id::int as "personId", to_char(from_day, 'YYYY-MM-DD') as "from",
          to_char(to_day, 'YYYY-MM-DD') as "to", ${leaveDatesSql("person_leave")} as dates
        from person_leave where person_id = ${personId} and status in ('asked', 'approved')
          and extract(year from from_day) = ${year} ${except ? sql`and id <> ${except}` : sql``}`,
    ),
    adjustmentsOf(db, personId, year),
  ]);
  const counted = await withDays(db, found);
  // A paid kind counts its paid days; days without pay count as leave without pay, whatever the kind.
  const sum = (kind: LeaveKind, status: LeaveStatus) =>
    counted
      .filter((one) => one.status === status)
      .reduce(
        (total, one) =>
          total +
          (kind === "lwop"
            ? one.kind === "lwop"
              ? one.days
              : one.unpaidDays
            : one.kind === kind
              ? one.days - one.unpaidDays
              : 0),
        0,
      );
  const balance = (kind: "vl" | "sl"): LeaveBalance => {
    const line = ledger({
      opening: LEAVE_DAYS[classification][kind],
      adjustments: adjustments[kind],
      used: sum(kind, "approved"),
      asked: sum(kind, "asked"),
    });
    return {
      allotted: line.total,
      opening: line.opening,
      adjusted: line.adjusted,
      used: line.used,
      asked: line.asked,
      left: line.left,
    };
  };
  return {
    vl: balance("vl"),
    sl: balance("sl"),
    lwop: { used: sum("lwop", "approved"), asked: sum("lwop", "asked") },
  };
}

export async function classificationOf(db: Runner, personId: number): Promise<Classification> {
  const [found] = await rows<{ classification: Classification }>(
    db,
    sql`select classification from employee where person_id = ${personId}`,
  );
  return found?.classification ?? "probationary";
}

export async function myLeave(db: Database, me: Me, askedYear?: number | null): Promise<MyLeave> {
  const today = todayManila();
  const year =
    askedYear && askedYear > 2000 && askedYear < 2100 ? askedYear : Number(today.slice(0, 4));
  const classification = await classificationOf(db, me.id);
  const reportsTo = await approversOf(db, me.id);
  const approver = reportsTo.first;
  // The days the calendar offers: a month back (the most any kind goes back) to six months ahead.
  const earliest = addDays(today, -Math.max(SL_DAYS_BACK, OTHER_DAYS_BACK));
  const latest = addDays(today, LATEST_AHEAD);
  const [balances, credits, schedules, holidays, title, found] = await Promise.all([
    balancesOf(db, me.id, year, classification),
    creditLines(db, me.id, year),
    schedulesOf(db, [me.id]),
    holidaysOf(db, [me.id], earliest, latest),
    approver
      ? rows<{ title: string | null }>(db, sql`select title from person where id = ${approver.id}`)
      : Promise.resolve([]),
    rows<Row>(
      db,
      sql`select ${lineColumns(today)} ${fromLines}
        where l.person_id = ${me.id} and (extract(year from l.from_day) = ${year} or l.to_day >= ${today}::date)
        order by l.from_day desc, l.id desc`,
    ),
  ]);
  return {
    year,
    classification,
    balances,
    approver: approver?.name ?? "HR",
    approverTitle: title[0]?.title ?? null,
    // Everyone else in their Reports To, in order.
    secondApprover: reportsTo.others.map((one) => one.name).join(", ") || null,
    credits,
    rules: {
      vlNoticeDays: VL_NOTICE_DAYS,
      earliestVl: earliestVl(today),
      slProofFromDays: SL_PROOF_FROM_DAYS,
      filesMax: LEAVE_FILES_MAX,
      earliest,
      latest,
    },
    workDays: (schedules.get(me.id) ?? DEFAULT_SCHEDULE).days,
    holidays: [...(holidays.get(me.id) ?? new Map())].map(([day, one]) => ({ day, name: one.name })),
    lines: await toLines(db, me, found),
  };
}

/** Days past the credits left: the request isn't filed until the person agrees to file them
 *  without pay (the HR Portal's way); `fields.unpaid` says how many. */
export const SPLIT_CODE = "split";

/** A person asks for leave on the days they pick (each whole or half, as the HR Portal), with up
 *  to five proof files. Days past the credits left go without pay on the same request, once the
 *  person agrees (`acceptUnpaid`). */
export async function requestLeave(
  db: Database,
  me: Me,
  input: {
    kind: LeaveKind;
    dates: { day: string; half?: boolean }[];
    reason?: string | null;
    acceptUnpaid?: boolean;
  },
  incoming: LeaveFile | LeaveFile[] | null,
): Promise<{ id: number }> {
  if (lookingOnly(me)) throw new Refusal(403, "not_allowed", "Look-only: nothing changes.");
  if (me.role === "ceo" || me.role === "admin")
    throw new Refusal(403, "not_allowed", "The CEO's and the Admin's leave is recorded by HR.");
  if (!ASKED_KINDS.includes(input.kind))
    throw new Refusal(400, "invalid", "Pick the type of leave.", "kind");
  const files = incoming === null ? [] : Array.isArray(incoming) ? incoming : [incoming];
  const today = todayManila();
  const asked = Array.isArray(input.dates) ? input.dates : [];
  if (!asked.length) throw new Refusal(400, "invalid", "Pick at least one date.", "dates");
  if (asked.length > DATES_MAX)
    throw new Refusal(400, "invalid", `Pick at most ${DATES_MAX} days at a time.`, "dates");
  const byDay = new Map<string, boolean>();
  for (const one of asked) {
    if (typeof one?.day !== "string" || !DAY.test(one.day))
      throw new Refusal(400, "invalid", "Pick the days on the calendar.", "dates");
    byDay.set(one.day, Boolean(one.half));
  }
  const picked = [...byDay].sort(([a], [b]) => (a < b ? -1 : 1));
  const from = picked[0]?.[0] as string;
  const to = picked[picked.length - 1]?.[0] as string;
  if (from < addDays(today, -Math.max(SL_DAYS_BACK, OTHER_DAYS_BACK)) || to > addDays(today, LATEST_AHEAD))
    throw new Refusal(400, "invalid", "Ask for days from a month back to six months ahead.", "dates");
  const late = leaveStartRefusal(input.kind, from, today);
  if (late) throw new Refusal(400, "invalid", late, "dates");
  if (from.slice(0, 4) !== to.slice(0, 4))
    throw new Refusal(400, "invalid", "Ask for each year's days on their own.", "dates");
  const reason = clean(input.reason) ?? null;
  // The reason is asked of every leave, as in the HR Portal.
  if (!reason) throw new Refusal(400, "invalid", "Say the reason for the leave.", "reason");
  if (files.length > LEAVE_FILES_MAX)
    throw new Refusal(400, "invalid", `Attach at most ${LEAVE_FILES_MAX} files.`, "file");
  for (const file of files) {
    if (!FILE_TYPES.includes(file.mime))
      throw new Refusal(400, "invalid", "Attach photos or PDFs.", "file");
    if (file.bytes.byteLength === 0 || file.bytes.byteLength > LEAVE_FILE_MAX_BYTES)
      throw new Refusal(400, "invalid", "A file is empty or over 10 MB.", "file");
  }
  const classification = await classificationOf(db, me.id);
  // Only working days are kept: a rest day or a holiday needs no leave.
  const [schedules, holidays] = await Promise.all([
    schedulesOf(db, [me.id]),
    holidaysOf(db, [me.id], from, to),
  ]);
  const schedule = schedules.get(me.id) ?? DEFAULT_SCHEDULE;
  const holidaySet = new Set((holidays.get(me.id) ?? new Map()).keys());
  let dates: LeaveDay[] = picked
    .filter(([day]) => isWorkDay(day, schedule, holidaySet))
    .map(([day, half]) => ({ day, half, unpaid: false }));
  if (!dates.length)
    throw new Refusal(400, "invalid", "Those days are rest days or holidays: no leave needed.", "dates");
  const days = countDays(dates, schedule, holidaySet).days;
  if (input.kind === "sl" && days >= SL_PROOF_FROM_DAYS && !files.length)
    throw new Refusal(
      400,
      "invalid",
      `Sick leave of ${SL_PROOF_FROM_DAYS} days or more needs a medical certificate (a photo or a PDF).`,
      "file",
    );
  const first = dates[0]?.day as string;
  const last = dates[dates.length - 1]?.day as string;
  const reportsTo = await approversOf(db, me.id);
  const approver = reportsTo.first;
  const second = reportsTo.others[0] ?? null;
  const more = reportsTo.others.slice(1);
  // Kept before the transaction, so a slow upload never holds a lock.
  const kept: KeptFile[] = [];
  for (const file of files)
    kept.push(await keepFile("leave", { ...file, name: file.name.trim().slice(0, 120) || "paper" }));
  const made = await db.transaction(async (tx) => {
    await tx.execute(sql`select id from person where id = ${me.id} for update`);
    const [overlap] = await rows<{ day: string }>(
      tx,
      sql`select to_char(d.day, 'YYYY-MM-DD') as day
        from person_leave l join person_leave_day d on d.leave_id = l.id
        where l.person_id = ${me.id} and l.status in ('asked', 'approved')
          and d.day in (${sql.join(
            dates.map((one) => sql`${one.day}::date`),
            sql`, `,
          )})
        order by d.day limit 1`,
    );
    if (overlap)
      throw new Refusal(409, "taken", `You already have leave on ${spanWords(overlap.day, overlap.day)}.`, "dates");
    if (input.kind === "vl" || input.kind === "sl") {
      const balance = (await balancesOf(tx, me.id, Number(first.slice(0, 4)), classification))[input.kind];
      if (!balance.allotted)
        throw new Refusal(
          400,
          "invalid",
          `${classification === "probationary" ? "On probation" : "As you are employed"} there is no ${KIND_WORDS[input.kind]}: ask for leave without pay.`,
          "kind",
        );
      if (days > balance.left) {
        const split = splitUnpaid(dates, balance.left);
        const unpaid = countDays(split, schedule, holidaySet).unpaid;
        if (!input.acceptUnpaid)
          throw new Refusal(
            409,
            SPLIT_CODE,
            `Only ${balance.left} ${balance.left === 1 ? "day" : "days"} of ${KIND_WORDS[input.kind]} are left this year: ${unpaid} ${unpaid === 1 ? "day" : "days"} would be filed without pay.`,
            "unpaid",
            { unpaid: String(unpaid) },
          );
        dates = split;
      }
    }
    const halfDay = dates.length === 1 && Boolean(dates[0]?.half);
    const [line] = await rows<{ id: number }>(
      tx,
      sql`insert into person_leave (person_id, kind, from_day, to_day, half_day, reason, status, approver_id,
          second_approver_id, more_approver_ids, made_by)
        values (${me.id}, ${input.kind}, ${first}::date, ${last}::date, ${halfDay}, ${reason},
          'asked', ${approver?.id ?? null}, ${second?.id ?? null},
          ${`{${more.map((one) => one.id).join(",")}}`}::bigint[], ${me.id})
        returning id::int as id`,
    );
    const id = line?.id as number;
    await keepLeaveDays(tx, id, dates);
    for (const file of kept)
      await tx.execute(
        sql`insert into leave_file (leave_id, name, mime, size, data, key)
          values (${id}, ${file.name}, ${file.mime}, ${file.size}, ${file.data}, ${file.key})`,
      );
    const unpaid = countDays(dates, schedule, holidaySet).unpaid;
    await notify(tx, {
      to: [
        ...(approver ? [approver.id] : await peopleIn(tx, ["hr"])),
        ...(second ? [second.id] : []),
        ...more.map((one) => one.id),
      ],
      kind: "leave_request",
      title: `${me.name} asks for ${KIND_WORDS[input.kind]}: ${datesWords(dates)}${unpaid ? ` (${unpaid} without pay)` : ""}`,
      body: reason,
      link: "/hr/leave?view=waiting",
      key: `leave:${id}:asked`,
    });
    return { id };
  });
  return made;
}

/** A leave's days in words: one stretch as "15 Dec – 19 Dec", else each day ("15, 17 Dec"). */
export function datesWords(dates: readonly LeaveDay[]): string {
  const first = dates[0]?.day;
  const last = dates[dates.length - 1]?.day;
  if (!first || !last) return "";
  const span = Math.round((Date.parse(`${last}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / 86_400_000) + 1;
  if (span === dates.length) return spanWords(first, last);
  return dates.map((one) => dayWords(one.day) + (one.half ? " (half)" : "")).join(", ");
}

/** An approver (the first, the second, or HR) approves a request or refuses it with a word; the
 *  first of them to decide closes it. */
export async function decideLeave(
  db: Database,
  me: Me,
  leaveId: number,
  input: { approve: boolean; note?: string | null },
): Promise<void> {
  const note = clean(input.note) ?? null;
  if (!input.approve && !note)
    throw new Refusal(400, "invalid", "Say why it can't be given.", "note");
  await db.transaction(async (tx) => {
    const [line] = await rows<
      Deciders & { status: string; kind: LeaveKind; from: string; to: string }
    >(
      tx,
      sql`select person_id::int as "personId", approver_id::int as "approverId",
          second_approver_id::int as "secondApproverId", more_approver_ids::int[] as "moreIds", status, kind,
          to_char(from_day, 'YYYY-MM-DD') as "from", to_char(to_day, 'YYYY-MM-DD') as "to"
        from person_leave where id = ${leaveId} for update`,
    );
    if (!line) throw new Refusal(404, "not_found", "No such leave.");
    if (line.status !== "asked")
      throw new Refusal(409, "invalid", "That leave isn't waiting for a decision.");
    if (!mayDecide(me, line))
      throw new Refusal(
        403,
        "not_allowed",
        "Leave is decided by the people in the person's Reports To, or HR.",
      );
    await tx.execute(
      sql`update person_leave set status = ${input.approve ? "approved" : "refused"}, decided_by = ${me.id},
          decided_at = now(), decision_note = ${note}
        where id = ${leaveId}`,
    );
    await notify(tx, {
      to: [line.personId],
      kind: input.approve ? "leave_approved" : "leave_refused",
      title: `Your ${KIND_WORDS[line.kind]} (${spanWords(line.from, line.to)}) was ${input.approve ? "approved" : "not approved"} by ${me.name}`,
      body: note,
      link: "/me/leave",
      key: `leave:${leaveId}:decided`,
    });
  });
}

/** Cancels a request, or approved leave not started yet; HR cancels any. Kept, marked cancelled. */
export async function cancelLeave(db: Database, me: Me, leaveId: number): Promise<void> {
  await db.transaction(async (tx) => {
    const [line] = await rows<{ personId: number; status: string; from: string }>(
      tx,
      sql`select person_id::int as "personId", status, to_char(from_day, 'YYYY-MM-DD') as "from"
        from person_leave where id = ${leaveId} for update`,
    );
    if (!line) throw new Refusal(404, "not_found", "That leave isn't on record.");
    if (!mayCancel(me, line, todayManila()))
      throw new Refusal(
        403,
        "not_allowed",
        me.id === line.personId
          ? "Leave that has started is cancelled by HR."
          : "Only the person or HR cancels leave.",
      );
    await tx.execute(
      sql`update person_leave set status = 'cancelled', cancelled_by = ${me.id}, cancelled_at = now()
        where id = ${leaveId}`,
    );
  });
}

/** Takes back approved leave: the person until its first day, HR any time. Kept, marked revoked
 *  with who, when and why; its days come back to the year's credits. Whom it went to is told. */
export async function revokeLeave(
  db: Database,
  me: Me,
  leaveId: number,
  input: { reason?: string | null },
): Promise<void> {
  if (lookingOnly(me)) throw new Refusal(403, "not_allowed", "Look-only: nothing changes.");
  const reason = clean(input.reason) ?? null;
  await db.transaction(async (tx) => {
    const [line] = await rows<
      Deciders & { status: string; kind: LeaveKind; from: string; to: string; name: string }
    >(
      tx,
      sql`select l.person_id::int as "personId", l.approver_id::int as "approverId",
          l.second_approver_id::int as "secondApproverId", l.more_approver_ids::int[] as "moreIds", l.status, l.kind, p.name,
          to_char(l.from_day, 'YYYY-MM-DD') as "from", to_char(l.to_day, 'YYYY-MM-DD') as "to"
        from person_leave l join person p on p.id = l.person_id where l.id = ${leaveId} for update of l`,
    );
    if (!line) throw new Refusal(404, "not_found", "That leave isn't on record.");
    if (line.status !== "approved")
      throw new Refusal(409, "invalid", "Only approved leave is revoked: cancel a request instead.");
    if (!mayRevoke(me, line, todayManila()))
      throw new Refusal(
        403,
        "not_allowed",
        me.id === line.personId
          ? "Leave that has started is revoked by HR."
          : "Only the person or HR revokes leave.",
      );
    await tx.execute(
      sql`update person_leave set status = 'revoked', revoked_by = ${me.id}, revoked_at = now(),
          revoke_reason = ${reason} where id = ${leaveId}`,
    );
    const told = [line.approverId, line.secondApproverId, ...(line.moreIds ?? []), line.personId].filter(
      (id): id is number => id !== null && id !== me.id,
    );
    if (told.length)
      await notify(tx, {
        to: told,
        kind: "leave_revoked",
        title: `${line.name}'s ${KIND_WORDS[line.kind]} (${spanWords(line.from, line.to)}) was revoked by ${me.name}`,
        body: reason,
        link: told.includes(line.personId) ? "/me/leave" : "/hr/leave?view=revoked",
        key: `leave:${leaveId}:revoked`,
      });
  });
}

/** Whether this person is named anyone's second approver (so they see those people's leave). */
export async function isSecondApprover(db: Runner, me: Me) {
  return (
    (
      await rows<{ id: number }>(
        db,
        sql`select e.person_id::int as id from employee e join person p on p.id = e.person_id
          where e.second_approver_id = ${me.id} and p.active
          union all select a.person_id::int from hr_approver a join person q on q.id = a.person_id
            where a.approver_id = ${me.id} and q.active
          limit 1`,
      )
    ).length > 0
  );
}

/**
 * Leave for HR (everyone), the CEO and Management (everyone, to read), a supervisor (their team,
 * down the line: a team lead or head, or anyone someone reports to, whatever their role) and a
 * second approver (the people who name them). `view` waiting: what this person decides; else every
 * line of a status, newest first; `month` narrows to that month.
 */
export async function leaveList(
  db: Database,
  me: Me,
  asked: { view?: string | null; month?: string | null },
): Promise<LeaveList> {
  const everyone = ATTENDANCE_ALL_ROLES.includes(me.role) || me.role === "management";
  const lead = !everyone && (LEAD_ROLES.includes(me.role) || (await hasReports(db, me)));
  const second = !everyone && (await isSecondApprover(db, me));
  if (!everyone && !lead && !second)
    throw new Refusal(403, "not_allowed", "Leave lists are for HR, supervisors and the CEO.");
  const today = todayManila();
  const team = lead
    ? sql`l.person_id in (with recursive team as (select id from person where id = ${me.id}
        union all select q.id from person q join team t on q.reports_to = t.id) select id from team where id <> ${me.id})
        or l.person_id in ${pickedBy(me.id)}`
    : sql`false`;
  const scope = everyone
    ? sql`true`
    : sql`(${team} or l.second_approver_id = ${me.id} or l.approver_id = ${me.id} or ${me.id} = any(l.more_approver_ids))`;
  const month = asked.month && /^\d{4}-\d{2}$/.test(asked.month) ? asked.month : null;
  const inMonth = month
    ? sql`and l.from_day <= (${`${month}-01`}::date + interval '1 month' - interval '1 day') and l.to_day >= ${`${month}-01`}::date`
    : sql``;
  const found = await rows<Row>(
    db,
    sql`select ${lineColumns(today)} ${fromLines}
      where ${scope} ${inMonth} order by l.from_day desc, l.id desc limit 500`,
  );
  const lines = await toLines(db, me, found, lead);
  const view = asked.view ?? "waiting";
  const shown =
    view === "waiting"
      ? lines.filter((one) => one.canDecide)
      : ["asked", "approved", "refused", "cancelled", "revoked"].includes(view)
        ? lines.filter((one) => one.status === view)
        : lines;
  return {
    lines: shown,
    counts: {
      waiting: lines.filter((one) => one.canDecide).length,
      asked: lines.filter((one) => one.status === "asked").length,
      approved: lines.filter((one) => one.status === "approved").length,
      refused: lines.filter((one) => one.status === "refused").length,
      cancelled: lines.filter((one) => one.status === "cancelled").length,
      revoked: lines.filter((one) => one.status === "revoked").length,
    },
    mine: lines.filter((one) => one.canDecide).length,
  };
}

type LeaveReaders = Deciders & { decidedById: number | null };
const readersColumns = sql`l.person_id::int as "personId", l.approver_id::int as "approverId",
  l.second_approver_id::int as "secondApproverId", l.decided_by::int as "decidedById"`;

/** A leave's first paper: the one kept on the leave itself (rows from before several files), else
 *  the first proof file; for whoever may read it (the person, whom it went to, their leads, HR,
 *  the CEO, Management). */
export async function leaveFile(db: Database, me: Me, leaveId: number): Promise<LeaveFile> {
  const [line] = await rows<
    LeaveReaders & { name: string; mime: string; data: Uint8Array | null; key: string | null }
  >(
    db,
    sql`select ${readersColumns}, coalesce(l.file_name, f.name) as name, coalesce(l.file_mime, f.mime) as mime,
        case when l.file_data is null and l.file_key is null then f.data else l.file_data end as data,
        case when l.file_data is null and l.file_key is null then f.key else l.file_key end as key
      from person_leave l left join lateral (select name, mime, data, key from leave_file
        where leave_id = l.id order by id limit 1) f on true
      where l.id = ${leaveId}`,
  );
  if (!line || (!line.data && !line.key)) throw new Refusal(404, "not_found", "No paper with this leave.");
  if (!(await mayReadLeave(db, me, line)))
    throw new Refusal(403, "not_allowed", "That paper isn't yours to see.");
  return { name: line.name, mime: line.mime, bytes: await bytesOf(line) };
}

/** One of a leave's proof files, for whoever may read the leave. */
export async function leaveProof(
  db: Database,
  me: Me,
  leaveId: number,
  fileId: number,
): Promise<LeaveFile> {
  const [line] = await rows<
    LeaveReaders & { name: string; mime: string; data: Uint8Array | null; key: string | null }
  >(
    db,
    sql`select ${readersColumns}, f.name, f.mime, f.data, f.key
      from leave_file f join person_leave l on l.id = f.leave_id where f.id = ${fileId} and f.leave_id = ${leaveId}`,
  );
  if (!line) throw new Refusal(404, "not_found", "No such file with this leave.");
  if (!(await mayReadLeave(db, me, line)))
    throw new Refusal(403, "not_allowed", "That paper isn't yours to see.");
  return { name: line.name, mime: line.mime, bytes: await bytesOf(line) };
}
