// biome-ignore-all lint/a11y/useSemanticElements: The interactive journey stops are SVG groups; HTML buttons cannot be nested inside SVG geometry.
// The case as a map, brought over from the old CRM (frontend/components/lead-journey.tsx), the
// papers first (Aryan, 27 Nov: "the documents are checked first of all"): from the enquiry the
// prescription is checked straight on (a regular sale, and a guarantee letter's), or the senior /
// PWD ID and Rx below; then the conversation and the quotation; a guarantee letter then goes up
// through the agency (apply, then the letter verified) — and the roads meet again at the order
// and its delivery. The road this patient is on is drawn in colour, the others
// stay faint; a stop opens the step it belongs to. Its stops come from the old journey rules
// (`@2mg/api/journey`), fed by the case.

import { AGENCY_SHORT, type JourneyStopKey, journeyStops, quotationStale } from "@2mg/api/journey";
import { Check, ChevronRight } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { peso, timeLabel } from "../ui";

type Row = Record<string, unknown>;

type Stop = {
  key: string;
  x: number;
  y: number;
  label: string;
  hint?: string;
  href?: string;
  detail?: string;
  documents?: string[];
  state: "done" | "current" | "todo";
};

// Compact branching map; the main road joins the three payment routes.
// the agency road above, the discount road below. After the delivery the GL
// road walks on (photo sent, claim, paid); the others end at Paid.
const MAIN_Y = 110;
const TOP_Y = 44;
const BOTTOM_Y = 180;
const X = {
  enquiry: 55,
  rx: 190,
  docs: 190,
  talk: 325,
  quote: 460,
  apply: 590,
  verified: 720,
  order: 850,
  packed: 960,
  pickup: 1070,
  photo: 1180,
  claim: 1290,
  paid: 1400,
  /** Paid, on the roads that end at the delivery's payment. */
  paidShort: 1180,
};
/** The map's height: room under the discount road for its name. */
const HEIGHT = 262;

const VIA: Record<string, string> = {
  email: "email",
  hand: "hand",
  messenger: "Messenger",
  other: "another way",
};

/** A saved date ("2026-11-05") as "5 Nov 2026". */
const shortDay = (d: unknown) =>
  d
    ? new Date(`${String(d).slice(0, 10)}T00:00:00+08:00`).toLocaleDateString("en-PH", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Manila",
      })
    : "";

export function LeadJourney({
  lead,
  rx,
  gl,
  order,
  files = [],
  times = {},
  onOpenDocuments,
  onOpenQuotation,
  onOpenClaim,
  onOpenAgency,
  onOpenDelivery,
  actions,
  channelLabel = null,
  worker = "PAP",
  watching = false,
}: {
  /** Where the case came from (Messenger, the 2MG website, a call). */
  channelLabel?: string | null;
  /** Who works the case ("PAP", "The Online desk"), named when someone else reads it. */
  worker?: string;
  /** The reader follows the case and doesn't work it (the MedRep who handed the patient over):
   *  each stop's line says who does it, not "do it" (29 Nov, the walk: the steps spoke to Marwin as
   *  if he were the PAP officer). */
  watching?: boolean;
  lead: Row;
  rx: Row | null;
  gl: Row | null;
  order: Row | null;
  files?: {
    id: string;
    name: string;
    kind: string | null;
    status: string;
    mime?: string;
    createdAt?: string | Date;
  }[];
  /** When a stop happened (Philippine time shown), by stop key. */
  times?: Record<string, Date | string | undefined>;
  onOpenDocuments?: (kind?: string) => void;
  onOpenQuotation?: () => void;
  onOpenClaim?: () => void;
  onOpenAgency?: (tab: "letter" | "claim") => void;
  onOpenDelivery?: () => void;
  /** Case tools belong beside the map, rather than another hidden navigation area. */
  actions?: ReactNode;
}) {
  // A stop opens the step it belongs to.
  const selectStop = (key: string) => {
    if (["apply", "verified"].includes(key)) {
      if (lead.assistance === "gl") onOpenAgency?.("letter");
      return;
    }
    if (["photo", "claim", "paid"].includes(key)) return onOpenClaim?.();
    if (key === "order" || key === "packed" || key === "pickup") return onOpenDelivery?.();
    if (key === "rx" || key === "docs") return onOpenDocuments?.();
    onOpenQuotation?.();
  };
  const s = String(lead.state ?? "new");
  const lost = s === "lost";
  const quoted = !quotationStale(lead) && Boolean(String(lead.quote ?? "").trim());
  const talked = quoted || ["replied", "quoted", "docs", "ordered"].includes(s);
  // Over-the-counter only (or a business order): the rules say no Rx is needed.
  const rxNotNeeded = lead.rx_needed === false;
  const rxDone = rxNotNeeded || (rx !== null && ["approved", "ordered"].includes(String(rx.state)));
  const glState = gl ? String(gl.state) : null;
  const glDone =
    glState !== null && ["verified", "billed", "paid", "disputed", "closed"].includes(glState);
  const road: "agency" | "discount" | "regular" =
    lead.assistance === "gl"
      ? "agency"
      : ["senior", "pwd"].includes(String(lead.assistance))
        ? "discount"
        : "regular";
  const agency = AGENCY_SHORT[String(gl?.agency ?? lead.agency ?? "")] ?? "DSWD / PCSO / OVP / OP";
  // One ID for senior citizens and PWDs (18 Nov): either card.
  const docsApproved = files.some(
    (file) => (file.kind === "osca_id" || file.kind === "pwd_id") && file.status === "approved",
  );

  const pickedUp = order?.state === "delivered";
  const claimed = ["billed", "paid", "disputed", "closed"].includes(glState ?? "");
  const settled =
    road === "agency" ? ["paid", "closed"].includes(glState ?? "") : lead.road_step === "done";
  // The GL claim after the hand-over: the photo of the patient with the
  // medicine, sent to the agency (a claim billed before this was recorded
  // counts as sent), then the claim, then the agency's money.
  const photoOnFile = files.some(
    (file) => file.kind === "pickup_photo" && file.status === "approved",
  );
  const photoSentOn = gl?.claim_sent_on ? String(gl.claim_sent_on) : "";
  const photoSentVia = VIA[String(gl?.claim_sent_via ?? "")] ?? "";
  const photoSent = Boolean(photoSentOn) || claimed;
  const quoteSent = quoted && Boolean(lead.quote_sent_via);

  // The flow as the desk runs it: inquiry → quotation in progress → quotation
  // sent → (the client applies; the GL is awarded; the GL and the papers reach
  // the office) → order → delivery with proof → invoice and payment. The stops,
  // their words, what is done and which one is current come from the shared
  // journey (`@bishnoi/platform/journey`, the website admin reads the same);
  // this adds where each is drawn, its hint and where it leads.
  const where: Record<JourneyStopKey, { x: number; y: number }> = {
    enquiry: { x: X.enquiry, y: MAIN_Y },
    talk: { x: X.talk, y: MAIN_Y },
    quote: { x: X.quote, y: MAIN_Y },
    apply: { x: X.apply, y: TOP_Y },
    docs: { x: X.docs, y: BOTTOM_Y },
    rx: { x: X.rx, y: MAIN_Y },
    verified: { x: X.verified, y: TOP_Y },
    order: { x: X.order, y: MAIN_Y },
    packed: { x: X.packed, y: MAIN_Y },
    pickup: { x: X.pickup, y: MAIN_Y },
    photo: { x: X.photo, y: MAIN_Y },
    claim: { x: X.claim, y: MAIN_Y },
    paid: { x: road === "agency" ? X.paid : X.paidShort, y: MAIN_Y },
  };
  // Each line as a thing to do for whoever works the case, and as who does it for whoever follows it.
  const does = (todo: string, said: string) => (watching ? said : todo);
  // An order still in the office (29 Nov): where it waits, in the same words for everyone.
  const orderState = order ? String(order.state ?? "") : "";
  const office =
    orderState === "placed"
      ? "Management checks it"
      : orderState === "approved"
        ? "Finance checks it"
        : orderState === "held"
          ? "on hold"
          : orderState === "draft"
            ? "sent back to fix"
            : null;
  const letterAmount = gl?.amount === null || gl?.amount === undefined ? null : Number(gl.amount);
  const hints: Partial<Record<JourneyStopKey, string | undefined>> = {
    enquiry: channelLabel ?? "Enquiry",
    talk: talked ? undefined : does("reply to them", `${worker} replies`),
    quote: quoteSent
      ? "with the patient"
      : quoted
        ? "medicines & prices ready"
        : "medicines, quantity & price",
    apply:
      road !== "agency"
        ? undefined
        : gl
          ? gl.applied_on
            ? String(gl.applied_on)
            : undefined
          : "with our quotation",
    verified:
      road !== "agency"
        ? undefined
        : glState === "applying"
          ? gl?.expected_on
            ? `expected ${shortDay(gl.expected_on)}`
            : "waiting on the agency"
          : glState === "rejected"
            ? "rejected"
            : glState === "pending"
              ? does("check the letter", `${worker} checks the letter`)
              : glDone
                ? // What the letter approves (29 Nov: it said ₱0 when no amount reached the chart).
                  letterAmount !== null
                  ? peso(letterAmount)
                  : "letter in"
                : undefined,
    docs:
      road !== "discount"
        ? undefined
        : docsApproved
          ? undefined
          : order
            ? "checked on the order"
            : does("check it first", `${worker} checks it first`),
    rx: rxNotNeeded ? "not needed" : rxDone ? "on file" : "prescription to file",
    order: order
      ? [String(order.code ?? ""), office].filter(Boolean).join(" · ")
      : road === "agency"
        ? glDone
          ? does("claim the medicine", `${worker} places the order`)
          : undefined
        : // Ready only once there is a quotation to order from (6 Dec: it said "ready to place"
          // as soon as the prescription was filed, before any medicine was quoted), the prescription
          // is in, and on the discount road the senior citizen or PWD ID too.
          quoted && rxDone && (road !== "discount" || docsApproved)
          ? does("ready to place", `${worker} places it`)
          : undefined,
    // Packing, the delivery and the money are the office's, for every case's order as the order
    // page says (the re-check, 29 Nov: the case told the Online desk "pack the medicines", "hand
    // over, take the photo" and "record payment", Dispatch's and Finance's jobs): who does them,
    // whoever reads it. The desk's own steps keep their "do it" words.
    packed: order?.packed_by__name
      ? `by ${String(order.packed_by__name)}`
      : order?.state === "confirmed" && !order.packed_at
        ? "Dispatch packs it"
        : undefined,
    pickup: pickedUp
      ? road === "agency"
        ? photoOnFile
          ? "photo on file"
          : does("photo needed", `${worker} takes the photo`)
        : "delivered"
      : order && !office
        ? road === "discount" && !docsApproved
          ? "documents first"
          : road === "agency"
            ? "Dispatch delivers it"
            : "Dispatch delivers it, with the photo"
        : undefined,
    photo: photoSent
      ? photoSentOn
        ? [shortDay(photoSentOn), photoSentVia].filter(Boolean).join(" · ")
        : "sent"
      : pickedUp
        ? photoOnFile
          ? does(`send it to ${agency}`, `${worker} sends it to ${agency}`)
          : does("take the hand-over photo", `${worker} takes the hand-over photo`)
        : undefined,
    claim: claimed
      ? String(gl?.claim_ref ?? "") || "submitted"
      : photoSent
        ? does("submit the claim", `${worker} sends the claim`)
        : undefined,
    paid:
      road === "agency"
        ? settled
          ? // Settled, never "paid", where the company let the rest go (29 Nov, R5).
            Number(gl?.let_go ?? 0) > 0
            ? `${peso(Number(gl?.let_go))} let go`
            : "agency paid"
          : claimed
            ? `waiting for ${agency}`
            : undefined
        : settled
          ? "payment received"
          : pickedUp
            ? "Finance records the money"
            : undefined,
  };
  const journey = journeyStops({
    lead,
    rx,
    gl,
    order,
    approved: files
      .filter((file) => file.status === "approved" && file.kind)
      .map((f) => String(f.kind)),
  });
  const stops: Stop[] = journey.map((stop) => ({
    key: stop.key,
    ...where[stop.key],
    label: stop.label,
    hint: hints[stop.key],
    state: stop.state,
  }));
  // Keep the compact buttons and keyboard order consistent with the drawn route.
  stops.sort((a, b) => a.x - b.x);
  const at = (k: string) => stops.find((x) => x.key === k) as Stop;
  // When each stop happened: what the case passes, plus the letter's own claim dates.
  const stopTimes: Record<string, Date | string | undefined> = {
    ...times,
    verified: times.verified ?? times.awarded,
    packed: times.packed ?? (order?.packed_at ? String(order.packed_at) : undefined),
    ...(road === "agency"
      ? {
          photo: photoSentOn || undefined,
          claim: gl?.claim_submitted_on ? String(gl.claim_submitted_on) : undefined,
          paid: gl?.claim_paid_on ? String(gl.claim_paid_on) : undefined,
        }
      : {}),
  };
  const mapWidth = (road === "agency" ? X.paid : X.paidShort) + 60;
  const onRoad = (k: string) => journey.find((stop) => stop.key === k)?.onRoad ?? true;

  // The roads: a segment is lit once the stop it leaves is done and the stop it
  // leads to is reached (done or current), so the line fills up to where the
  // case stands — the same saved road step the rail below highlights.
  const line = (from: Stop, to: Stop) => {
    if (from.y === to.y) return `M ${from.x} ${from.y} L ${to.x} ${to.y}`;
    const mid = (from.x + to.x) / 2;
    return `M ${from.x} ${from.y} C ${mid} ${from.y}, ${mid} ${to.y}, ${to.x} ${to.y}`;
  };
  const reached = (from: string, to: string) =>
    at(from).state === "done" && at(to).state !== "todo";
  type Lane = "agency" | "discount" | "regular";
  // A piece of road and the roads that walk it ("main" is every road's).
  const seg = (from: string, to: string, lanes: Lane[] | "main") => ({
    d: line(at(from), at(to)),
    lanes,
    lit: reached(from, to),
  });
  const roads: { d: string; lanes: Lane[] | "main"; lit: boolean }[] = [
    // The papers first: the prescription straight on (regular, and a guarantee letter's), the
    // senior / PWD ID and Rx below.
    seg("enquiry", "rx", ["regular", "agency"]),
    seg("rx", "talk", ["regular", "agency"]),
    seg("enquiry", "docs", ["discount"]),
    seg("docs", "talk", ["discount"]),
    seg("talk", "quote", "main"),
    // After the quotation a guarantee letter goes up through the agency; the others straight on.
    seg("quote", "apply", ["agency"]),
    seg("apply", "verified", ["agency"]),
    seg("verified", "order", ["agency"]),
    seg("quote", "order", ["regular", "discount"]),
    seg("order", "packed", "main"),
    seg("packed", "pickup", "main"),
    ...(road === "agency"
      ? [
          seg("pickup", "photo", "main"),
          seg("photo", "claim", "main"),
          seg("claim", "paid", "main"),
        ]
      : [seg("pickup", "paid", "main")]),
  ];
  const roadOn = (lanes: (typeof roads)[number]["lanes"]) => lanes === "main" || lanes.includes(road);

  const journeyColor =
    road === "agency"
      ? "stroke-violet-600"
      : road === "discount"
        ? "stroke-amber-500"
        : "stroke-emerald-600";
  const journeyLabelColor =
    road === "agency"
      ? "fill-violet-700"
      : road === "discount"
        ? "fill-amber-700"
        : "fill-emerald-700";

  return (
    <div className="mt-3 overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <h2 className="text-xs font-bold uppercase tracking-wider text-stone-500">
          Case journey
          {lost && (
            <span className="ml-2 font-medium normal-case tracking-normal text-rose-700">
              Marked lost
            </span>
          )}
        </h2>
        <div className="flex flex-wrap items-center gap-3">{actions}</div>
      </div>
      {!lost && (
        <>
          {/* Phones: the same road as a row of stops. */}
          <div
            role="group"
            className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 bg-slate-50/50 px-4 py-3 sm:hidden"
            aria-label="Case journey steps"
          >
            {stops
              .filter((stop) => onRoad(stop.key))
              .map((stop, i) => {
                const at = stopTimes[stop.key];
                return (
                  <Fragment key={stop.key}>
                    {i > 0 && (
                      <ChevronRight aria-hidden="true" className="size-3 shrink-0 text-slate-300" />
                    )}
                    <button
                      type="button"
                      onClick={() => selectStop(stop.key)}
                      className={`inline-flex flex-col items-start gap-0.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${stop.state === "current" ? "border-amber-300 bg-amber-50 text-amber-900" : "border-slate-200 text-slate-600"}`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        {stop.state === "done" ? (
                          <Check className="size-3 text-emerald-700" />
                        ) : (
                          <span
                            className={`size-1.5 rounded-full ${stop.state === "current" ? "bg-amber-500" : "bg-slate-300"}`}
                          />
                        )}
                        {stop.label}
                      </span>
                      {/* On a phone too, the stop where the case stands says what happens there, and
                          the letter its amount (29 Nov: only the computer's map showed them). */}
                      {stop.hint && (stop.state === "current" || stop.key === "verified") ? (
                        <span className="pl-4 text-[10px] leading-tight font-normal text-slate-500">
                          {stop.hint}
                        </span>
                      ) : null}
                      {at && stop.state !== "todo" ? (
                        <span className="pl-4 text-[9px] font-normal leading-none text-slate-400">
                          {timeLabel(String(at))}
                        </span>
                      ) : null}
                    </button>
                  </Fragment>
                );
              })}
          </div>
          <div className="hidden border-t border-slate-100 bg-slate-50/50 px-3 py-1 sm:block">
            <svg
              viewBox={`0 0 ${mapWidth} ${HEIGHT}`}
              // One scale on every road (the shorter roads' map is narrower,
              // not drawn larger): at most 0.9 px per unit, as before.
              style={{ maxWidth: Math.round(mapWidth * 0.9) }}
              className="mx-auto block h-auto w-full"
              role="group"
              aria-label="Case journey. Select a stop to open its step."
            >
              <title>The patient's journey</title>
              {/* road names */}
              <text
                x={36}
                y={25}
                textAnchor="start"
                className={`text-[11px] font-semibold uppercase tracking-wider ${road === "agency" ? journeyLabelColor : "fill-slate-400"}`}
              >
                Guarantee letter
              </text>
              <text
                x={36}
                y={HEIGHT - 10}
                textAnchor="start"
                className={`text-[11px] font-semibold uppercase tracking-wider ${road === "discount" ? journeyLabelColor : "fill-slate-400"}`}
              >
                Senior / PWD discount
              </text>
              <text
                x={(X.quote + X.order) / 2}
                y={MAIN_Y - 24}
                textAnchor="middle"
                className={`text-[11px] font-semibold uppercase tracking-wider ${road === "regular" ? journeyLabelColor : "fill-slate-400"}`}
              >
                Regular
              </text>
              {roads.map((r) => (
                <path
                  key={r.d}
                  d={r.d}
                  fill="none"
                  strokeWidth={r.lit ? 3 : 2}
                  strokeLinecap="round"
                  className={
                    r.lit && roadOn(r.lanes)
                      ? journeyColor
                      : roadOn(r.lanes)
                        ? "stroke-slate-300"
                        : "stroke-slate-200"
                  }
                  strokeDasharray={roadOn(r.lanes) ? undefined : "4 6"}
                />
              ))}
              {stops.map((st) => {
                const faint = !onRoad(st.key);
                const r = st.state === "current" ? 17 : 14;
                return (
                  <g
                    key={st.key}
                    role="button"
                    tabIndex={0}
                    aria-label={`${st.label}, ${faint ? "alternate route" : st.state}${st.hint ? `. ${st.hint}` : ""}`}
                    onClick={() => selectStop(st.key)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        selectStop(st.key);
                      }
                    }}
                    className={`cursor-pointer transition-opacity ${faint ? "opacity-70" : ""} focus:outline-none`}
                  >
                    <title>
                      {st.label}
                      {stopTimes[st.key] && st.state !== "todo"
                        ? ` · ${timeLabel(String(stopTimes[st.key]))}`
                        : ""}
                    </title>
                    {st.state === "current" && (
                      <circle cx={st.x} cy={st.y} r={r + 6} className="fill-amber-100" />
                    )}
                    <circle
                      cx={st.x}
                      cy={st.y}
                      r={r}
                      className={
                        st.state === "done"
                          ? "fill-brand stroke-brand"
                          : st.state === "current"
                            ? "fill-white stroke-amber-500"
                            : "fill-white stroke-stone-300"
                      }
                      strokeWidth={2.5}
                    />
                    {st.state === "done" && (
                      <path
                        d={`M ${st.x - 6} ${st.y} l 4 4 l 8 -8`}
                        fill="none"
                        className="stroke-white"
                        strokeWidth={2.5}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )}
                    <text
                      x={st.x}
                      y={st.y + (st.y === TOP_Y ? -26 : 34)}
                      textAnchor="middle"
                      className={`text-[11px] font-semibold ${
                        st.state === "done"
                          ? "fill-ink"
                          : st.state === "current"
                            ? "fill-amber-700"
                            : "fill-slate-500"
                      }`}
                    >
                      {st.label}
                    </text>
                    {(st.hint || st.key === "talk") && (
                      <text
                        x={st.x}
                        y={st.y + (st.y === TOP_Y ? -12 : 50)}
                        textAnchor="middle"
                        className="fill-slate-500 text-[9px]"
                      >
                        {st.hint ?? (st.key === "talk" ? "patient conversation" : "")}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </>
      )}
    </div>
  );
}
