// A selling person's monthly scorecard, as their playbook writes it: the total out of 100 in a
// ring, each KPI with its figure, its band and what reaches the next band; the last 12 locked
// months as bars with their average and the increment it comes to. A locked month's figure can
// be questioned (the lead answers). A lead opens a team member's card with ?person=.

import type { MyScore, ScoreCard } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Lock, MessageSquareWarning, Radio, TriangleAlert } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { Ring } from "../team/charts";
import { hqOfSeat, withHq } from "../team/hq-name";
import { Button, CARD, Dialog, dayLabel, Field, PageHead, PageState, Problem, useAction, useOpenOnPress } from "../ui";

export const shiftMonth = (month: string, by: number) => {
  const [year, m] = month.split("-").map(Number) as [number, number];
  const date = new Date(Date.UTC(year, m - 1 + by, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
};
export const monthLabel = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-PH", { month: "long", year: "numeric", timeZone: "UTC" });

/** Green from 85, amber from 60, red below: the playbooks' increment bands. */
export const toneOf = (percent: number | null) =>
  percent === null ? "#94a3b8" : percent >= 85 ? "#10b981" : percent >= 60 ? "#f59e0b" : "#ef4444";

export function MonthPicker({ month, today, onChange }: { month: string; today: string; onChange: (month: string) => void }) {
  const latest = today.slice(0, 7);
  return (
    <div className="inline-flex items-center gap-1">
      <button type="button" className="rounded-lg p-1.5 hover:bg-slate-100" onClick={() => onChange(shiftMonth(month, -1))} aria-label="Month before">
        <ChevronLeft className="size-4" />
      </button>
      <span className="min-w-32 text-center text-[13px] font-semibold text-slate-800">{monthLabel(month)}</span>
      <button
        type="button"
        className="rounded-lg p-1.5 hover:bg-slate-100 disabled:opacity-30"
        disabled={month >= latest}
        onClick={() => onChange(shiftMonth(month, 1))}
        aria-label="Month after"
      >
        <ChevronRight className="size-4" />
      </button>
    </div>
  );
}

/** A KPI's figure. A count keeps its tenth when it has one (29 Nov, the walk: "Calls a field day"
 *  read 2 for 1.5, beside "At 2: 9 points" with 0 points; Javed's Visits report says 1.5). */
const figure = (value: number | null, unit: "%" | "days" | "count") =>
  value === null
    ? "—"
    : unit === "%"
      ? `${value.toFixed(value < 10 && value % 1 ? 1 : 0)}%`
      : unit === "days"
        ? `${Math.round(value)} days`
        : String(Math.round(value * 10) / 10);

/** The list a KPI counted, to open from its row (29 Nov, the walk: My score's rows opened nothing):
 *  the doctors and prescriptions for an Rx CHC's own card, the month's visits and plan for the
 *  field's (anyone's, with ?person=). Nothing for a figure with no list of its own. */
function listOf(recipe: string, key: string, month: string, person: string | null, mine: boolean): string | null {
  const whose = person ? `person=${person}&` : "";
  if (recipe === "field") {
    if (key === "calls") return `/visits?${whose}month=${month}`;
    if (key === "frequency" || key === "coverage") return `/field/plan?view=customers&${whose}month=${month}`;
    if (key === "tour") return `/field/plan?${whose}month=${month}`;
    if (key === "reports") return `/field/reports?view=attendance${person ? `&person=${person}` : ""}`;
    return null;
  }
  if (recipe === "rx" && mine) {
    if (key === "nbd" || key === "crr") return "/rx/business";
    if (key === "pap") return "/pap";
    if (key === "ccf") return "/rx/doctors";
  }
  // PAP's own card (29 Nov: her own work as counts): her cases and their letters on PAP cases, the
  // letter orders and their claims on her Guarantee letters.
  if (recipe === "pap" && mine) {
    if (key === "cases" || key === "pap") return "/pap";
    if (key === "orders" || key === "claims" || key === "paid") return "/finance/gl";
  }
  return null;
}

function KpiRow({ kpi, to, onQuestion }: { kpi: ScoreCard["kpis"][number]; to?: string | null; onQuestion?: () => void }) {
  const open = useOpenOnPress();
  const gate = kpi.weight === 0;
  const passed = gate && kpi.band === "Pass";
  // A KPI shown but not weighed (Field's day reports, PLAN 50) fills by its value.
  const share =
    gate || !kpi.weight ? (kpi.value === null ? 0 : Math.min(1, kpi.value / 100)) : kpi.points === null ? 0 : kpi.points / kpi.weight;
  const color = gate ? (passed ? "bg-emerald-500" : "bg-red-500") : kpi.points === null ? "bg-slate-200" : share >= 0.8 ? "bg-emerald-500" : share >= 0.4 ? "bg-amber-400" : "bg-red-500";
  return (
    <div
      onClick={to ? open(to) : undefined}
      className={`flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:gap-4 ${to ? "cursor-pointer hover:bg-slate-50/70" : ""}`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          {to ? (
            <Link to={to} className="text-[13.5px] font-semibold text-slate-900 hover:underline">
              {kpi.label}
            </Link>
          ) : (
            <span className="text-[13.5px] font-semibold text-slate-900">{kpi.label}</span>
          )}
          {kpi.band && <span className="text-[11.5px] font-medium text-slate-500">{kpi.band}</span>}
        </div>
        <div className="mt-0.5 text-[12px] text-slate-500">{kpi.note || kpi.how}</div>
        {kpi.next && (kpi.points !== null || gate) && (
          <div className="mt-0.5 text-[11.5px] text-emerald-700">
            {kpi.unit === "days" ? `At ${kpi.next.value} days or less` : kpi.unit === "count" ? `At ${kpi.next.value}` : `At ${kpi.next.value}%`}: {kpi.next.points} points
          </div>
        )}
      </div>
      <div className="flex items-center gap-4 sm:w-72">
        <div className="w-20 text-right text-[15px] font-bold text-slate-900 tabular-nums">{figure(kpi.value, kpi.unit)}</div>
        <div className="flex-1">
          <div className="h-2 overflow-hidden rounded-full bg-slate-100">
            <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.round(share * 100)}%` }} />
          </div>
          <div className="mt-1 text-right text-[11.5px] text-slate-500 tabular-nums">
            {gate ? (kpi.band ?? "") : kpi.points === null ? "nothing to measure yet" : `${kpi.points} of ${kpi.weight}`}
          </div>
        </div>
        {onQuestion && (
          <button type="button" onClick={onQuestion} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title="Question this figure">
            <MessageSquareWarning className="size-4" />
          </button>
        )}
      </div>
    </div>
  );
}

export function YearBars({ history }: { history: { month: string; percent: number }[] }) {
  if (!history.length) return <div className="text-[12.5px] text-slate-500">No month locked yet.</div>;
  return (
    <div className="flex h-28 items-end gap-1.5">
      {history.map((one) => (
        <div key={one.month} className="flex flex-1 flex-col items-center gap-1" title={`${monthLabel(one.month)}: ${one.percent}`}>
          <span className="text-[10.5px] text-slate-500 tabular-nums">{one.percent}</span>
          <div className="w-full rounded-t-md" style={{ height: `${Math.max(4, one.percent * 0.8)}px`, background: toneOf(one.percent) }} />
          <span className="text-[10px] text-slate-400">{monthLabel(one.month).slice(0, 3)}</span>
        </div>
      ))}
    </div>
  );
}

export function MyScorePage() {
  const [params, setParams] = useSearchParams();
  const person = params.get("person");
  const month = params.get("month") ?? "";
  const query = useQuery({
    queryKey: ["scores", person, month],
    queryFn: () => api<MyScore>(`/api/scores?${new URLSearchParams({ ...(person ? { personId: person } : {}), ...(month ? { month } : {}) })}`),
  });
  const [asking, setAsking] = useState<string | null>(null);
  const data = query.data;
  if (!data) return <PageState query={query} what="the scorecard" />;
  const card = data.card;
  const pick = (next: string) => {
    const copy = new URLSearchParams(params);
    copy.set("month", next);
    setParams(copy, { replace: true });
  };
  // A seller's HQ first ("TAFT · Marwin Dy"), never the territory's Zoho-era name ("RX | TAFT");
  // a lead (a lead's own card) by name (PLAN 265).
  const lead = card?.recipe === "lead" || card?.recipe === "team";
  const hq = hqOfSeat({ lead, area: data.area ? { name: data.area } : null, person: { name: data.name } });

  return (
    <div className="mx-auto max-w-screen-2xl">
      <PageHead
        title={data.mine ? "My score" : withHq(hq, data.name)}
        // The card's name once when it is the seat's own ("TAFT · Rx CHC · Rx CHC Play Book", 28 Nov).
        sub={[
          data.mine ? hq : null,
          data.seat,
          card ? (card.label === data.seat ? card.source : `${card.label} · ${card.source}`) : data.field ? "Field work" : null,
        ]
          .filter(Boolean)
          .join(" · ")}
        actions={<MonthPicker month={data.month} today={data.today} onChange={pick} />}
      />
      {!card && !data.field ? (
        <div className={`${CARD} p-6 text-[13.5px] text-slate-600`}>
          No scorecard for {monthLabel(data.month)}: a card starts once there is a target, a sale, an order or a field day to
          measure.
        </div>
      ) : (
        <>
          {card && <CardBlock card={card} person={person} mine={data.mine} onQuestion={data.mine && !card.live ? setAsking : undefined} />}
          {data.field && (
            <>
              <h2 className="mt-6 mb-2 text-[14px] font-semibold text-slate-900">
                Field work <span className="font-normal text-slate-500">· {data.field.source}</span>
              </h2>
              <CardBlock card={data.field} person={person} mine={data.mine} onQuestion={data.mine && !data.field.live ? setAsking : undefined} />
            </>
          )}
        </>
      )}
      <section className={`${CARD} mb-4 p-5`}>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-[14px] font-semibold text-slate-900">The last 12 locked months</h2>
          <div className="text-[13px] text-slate-600">
            {data.average === null ? (
              "No average yet"
            ) : (
              <>
                Average <b className="text-slate-900">{data.average}</b> · {data.increment?.label} · increment{" "}
                <b className="text-slate-900">{data.increment?.percent}%</b>
              </>
            )}
            {data.pip && <span className="ml-2 rounded-full bg-red-50 px-2 py-0.5 text-[11.5px] font-semibold text-red-800">Improvement plan</span>}
          </div>
        </div>
        <YearBars history={data.history} />
      </section>
      {data.disputes.length > 0 && <Disputes disputes={data.disputes} canAnswer={!data.mine} />}
      {asking && (card ?? data.field) && (
        <AskDialog
          month={(card ?? data.field)?.month as string}
          kpi={[...(card?.kpis ?? []), ...(data.field?.kpis ?? [])].find((kpi) => kpi.key === asking)}
          onClose={() => setAsking(null)}
        />
      )}
    </div>
  );
}

/** The score as a circle of thin lines (Aryan, 27 Nov, after the tiles' lines): 60 short lines
 *  round the circle, the share reached drawn longer in the score's colour, the rest short and grey. */
export function TickRing({
  share,
  color,
  size,
  track = "#dbe2ea",
  children,
}: {
  share: number | null;
  color: string;
  size: number;
  /** The short lines' colour (a soft white on a coloured tile). */
  track?: string;
  children: ReactNode;
}) {
  const ticks = 60;
  const lit = Math.round(Math.max(0, Math.min(1, share ?? 0)) * ticks);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
        {Array.from({ length: ticks }, (_, i) => {
          const on = i < lit;
          const angle = (i / ticks) * 2 * Math.PI - Math.PI / 2;
          const outer = 48;
          const inner = on ? 38 : 42;
          return (
            <line
              // biome-ignore lint/suspicious/noArrayIndexKey: a fixed circle of lines
              key={i}
              x1={50 + inner * Math.cos(angle)}
              y1={50 + inner * Math.sin(angle)}
              x2={50 + outer * Math.cos(angle)}
              y2={50 + outer * Math.sin(angle)}
              stroke={on ? color : track}
              strokeWidth={on ? 2.4 : 1.8}
              strokeLinecap="round"
            />
          );
        })}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>{children}</div>
      </div>
    </div>
  );
}

/** The score's picture in the portal's four colours, as My Orders' parcel (Aryan, 27 Nov): a target,
 *  its rings blue, yellow and red, a green arrow in its centre. */
function ScorePicture() {
  return (
    <svg viewBox="0 0 48 48" className="size-16 shrink-0" aria-hidden="true">
      <circle cx="22" cy="26" r="18" fill="#1d9fda" stroke="#111827" strokeWidth="1.5" />
      <circle cx="22" cy="26" r="12" fill="#f5c400" stroke="#111827" strokeWidth="1.5" />
      <circle cx="22" cy="26" r="6" fill="#e8505b" stroke="#111827" strokeWidth="1.5" />
      <path d="M22 26L40 8" stroke="#111827" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M40 8l-1 6 5-1-4-5z" fill="#22b378" stroke="#111827" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M37 6l3 2-2 3-3-2z" fill="#22b378" stroke="#111827" strokeWidth="1.2" strokeLinejoin="round" />
      <circle cx="22" cy="26" r="2" fill="#111827" />
    </svg>
  );
}

/** One card: its total in a ring, running or locked, any cap, then each KPI with its band; a KPI
 *  with a list of its own opens it. */
function CardBlock({ card, onQuestion, person = null, mine = false }: { card: ScoreCard; onQuestion?: (kpi: string) => void; person?: string | null; mine?: boolean }) {
  return (
    <>
      {/* The picture on the left, the words in the middle, the ring on the right (Aryan, 27 Nov). */}
      {/* A soft gradient through the five colours (Aryan, 27 Nov), light enough for the black words. */}
      <section
        className={`${CARD} mb-4 grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-3 sm:rounded-none! bg-[linear-gradient(100deg,#dbeafe_0%,#fef9c3_25%,#fee2e2_50%,#dcfce7_75%,#ffedd5_100%)] p-4 sm:flex sm:flex-row sm:gap-5 sm:p-5`}
      >
        {/* On a phone: the picture and the ring side by side on top, the words across below them. */}
        <ScorePicture />
        <div className="col-span-2 row-start-2 min-w-0 flex-1 text-sm leading-relaxed text-slate-900 sm:text-[15px]">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            {card.live ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#1d9fda] px-2.5 py-0.5 text-[11.5px] font-semibold text-white">
                <Radio className="size-3" /> Running, to {card.upTo.slice(8)} {monthLabel(card.month).split(" ")[0]}
              </span>
            ) : (
              // A month over but not locked yet says so (29 Nov, the walk: "Locked on" with no date).
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11.5px] font-semibold text-slate-700">
                <Lock className="size-3" /> {card.lockedOn ? `Locked on ${dayLabel(card.lockedOn)}` : "Not locked yet"}
              </span>
            )}
            {card.capped && (
              <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11.5px] font-semibold text-red-800">
                <TriangleAlert className="size-3" /> Capped at {card.total}: {card.kpis.find((kpi) => kpi.weight === 0 && kpi.band !== "Pass") ? "coverage below the gate" : "IST scored nothing"}
              </span>
            )}
            {card.source.startsWith("Interim") && (
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11.5px] font-semibold text-amber-800">Interim weights</span>
            )}
          </div>
          {/* The two sentences run on as one line (Aryan, 27 Nov). */}
          <p>
            {card.max < 100 && <>KPIs with nothing to measure are left out: {card.max} points were in play. </>}
            {card.live && "It locks on the 1st; no one changes it by hand after that."}
            {!card.live && !card.lockedOn && "Worked out from the figures as they stand; it is kept once the month is locked."}
          </p>
        </div>
        <div className="col-start-2 row-start-1">
          <TickRing share={card.max ? card.total / 100 : null} color={toneOf(card.percent)} size={100}>
            <div className="text-[30px] leading-none font-medium tracking-tight text-slate-900 tabular-nums">{card.total}</div>
            <div className="mt-0.5 text-[10.5px] font-medium text-slate-500">of {card.max}</div>
          </TickRing>
        </div>
      </section>
      <section className={`${CARD} mb-4 divide-y divide-slate-100`}>
        {card.kpis.map((kpi) => (
          <KpiRow key={kpi.key} kpi={kpi} to={listOf(card.recipe, kpi.key, card.month, person, mine)} onQuestion={onQuestion ? () => onQuestion(kpi.key) : undefined} />
        ))}
      </section>
    </>
  );
}

function AskDialog({ month, kpi, onClose }: { month: string; kpi?: ScoreCard["kpis"][number]; onClose: () => void }) {
  const queries = useQueryClient();
  const action = useAction();
  const [note, setNote] = useState("");
  if (!kpi) return null;
  return (
    <Dialog title={`Question ${kpi.label.split(" ·")[0]}`} sub={`${monthLabel(month)} · your lead answers`} onClose={onClose} busy={action.busy}>
      <Field label="What looks wrong" error={action.at("note")}>
        {(props) => <textarea {...props} className="field min-h-24" value={note} onChange={(event) => setNote(event.target.value)} />}
      </Field>
      <Problem message={action.general(["note"])} />
      <div className="mt-3 flex justify-end">
        <Button
          variant="primary"
          disabled={action.busy}
          onClick={() =>
            void action.run(async () => {
              await api("/api/scores/disputes", { method: "POST", body: { month, kpi: kpi.key, note } });
              await queries.invalidateQueries({ queryKey: ["scores"] });
              onClose();
            })
          }
        >
          Send to my lead
        </Button>
      </div>
    </Dialog>
  );
}

export function Disputes({ disputes, canAnswer }: { disputes: MyScore["disputes"]; canAnswer: boolean }) {
  const queries = useQueryClient();
  const action = useAction();
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const answer = (id: number, upheld: boolean) =>
    void action.run(async () => {
      await api(`/api/scores/disputes/${id}/answer`, { method: "POST", body: { upheld, answer: answers[id] ?? "" } });
      await queries.invalidateQueries({ queryKey: ["scores"] });
    });
  return (
    <section className={`${CARD} mb-4`}>
      <h2 className="border-b border-slate-100 px-4 py-3 text-[14px] font-semibold text-slate-900">Questions on the figures</h2>
      <Problem message={action.problem?.message} />
      <div className="divide-y divide-slate-100">
        {disputes.map((one) => (
          <div key={one.id} className="px-4 py-3 text-[13px]">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span>
                <b className="text-slate-900">{one.person}</b> · {one.kpi.toUpperCase()} · {monthLabel(one.month)}
              </span>
              <span className={`text-[11.5px] font-semibold ${one.state === "open" ? "text-amber-700" : one.state === "upheld" ? "text-emerald-700" : "text-slate-500"}`}>
                {one.state === "open" ? "Waiting for the lead" : one.state === "upheld" ? "Upheld" : "Turned down"}
              </span>
            </div>
            <div className="mt-1 text-slate-700">{one.note}</div>
            {one.answer && (
              <div className="mt-1 text-slate-500">
                {one.answeredBy}: {one.answer}
              </div>
            )}
            {canAnswer && one.state === "open" && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  className="field h-8 min-w-60 flex-1 text-[12.5px]"
                  placeholder="Your answer"
                  value={answers[one.id] ?? ""}
                  onChange={(event) => setAnswers((old) => ({ ...old, [one.id]: event.target.value }))}
                />
                <Button small disabled={action.busy} onClick={() => answer(one.id, true)}>
                  Upheld: fix the source
                </Button>
                <Button small disabled={action.busy} onClick={() => answer(one.id, false)}>
                  Turn down
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
