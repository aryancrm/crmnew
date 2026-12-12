// The company's flow, live (Aryan, 8 Dec: "our whole company in that look, as one chart, the
// people, the orders, PAP, HR, stock coming in, Messenger and the websites, returns, all of it in
// one place"; and then: "RX Business comes, not Javed, and the MedReps behind it; the whole screen;
// not one thing of the company missed"). Drawn as a workflow on a dark board that fills the window:
// enquiries come in on the top left, the stock and the returns above the order line, the order line
// across the middle (placed → Management → Finance → Dispatch → delivered → money), what stops an
// order under it, and below, the company itself: the CEO, HR and the seats, and every business and
// department of the company tree as a frame named after the place, its lines and teams inside.
//
// Every box shows its live figure; pressed, it opens a panel with its lines, and each line opens
// the very list it counts (the server reads each from that list's own function: overview/flow.ts).
// The board pans (drag, or scroll) and zooms (pinch, ctrl + scroll, or the buttons); "Fit" shows it
// all. A box nobody may read here says so and opens nothing.

import type { CompanyFlow, FlowLine, FlowNode, FlowPlace } from "@2mg/api/types";
import { useQuery } from "@tanstack/react-query";
import {
  Armchair,
  ArrowLeft,
  ArrowRight,
  Boxes,
  Briefcase,
  Building2,
  ChevronRight,
  CircleCheck,
  CircleDollarSign,
  ClipboardCheck,
  Crown,
  Expand,
  GitBranch,
  Globe,
  HandHeart,
  Headset,
  type LucideIcon,
  Maximize,
  MessageCircle,
  Minimize,
  Minus,
  OctagonPause,
  Package,
  PackageCheck,
  PackagePlus,
  PhoneCall,
  Plus,
  RefreshCw,
  ShoppingCart,
  Truck,
  Undo2,
  UserRoundPlus,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { exactPeso, shortPeso } from "../ceo";
import { PageState } from "../ui";
import { APP_HOME } from "../menus";

/** A box's side, where a line leaves or arrives. */
type Side = "l" | "r" | "t" | "b";
type Pt = { x: number; y: number };

type Box = {
  key: string;
  x: number;
  y: number;
  /** Its size on the board (a place inside a frame is smaller). */
  size: number;
  title: string;
  icon: LucideIcon;
  /** The box's colour: its icon and its count. */
  color: string;
  /** Where the work starts (a workflow's trigger shape: round on the left). */
  start?: boolean;
  /** What happens here, in one plain line. */
  hint: string;
  /** The box's own page ("": none, its lines open its lists). */
  to: string;
  /** A place of the company tree (its figures are the place's). */
  place?: FlowPlace;
};

type Line = {
  from: Pt;
  to: Pt;
  fromSide: Side;
  toSide: Side;
  /** The boxes it joins (to light it when one is picked). */
  ends: string[];
  /** What the line carries, said on it ("12 waiting"). */
  says?: { n: number; words: string } | null;
  /** A road taken when something stops (held, sent back): drawn dashed. */
  dashed?: boolean;
  tone?: Tone;
  /** Drawn without its moving dot (the company's lines: who is under whom, not work moving). */
  still?: boolean;
};

type Frame = { key: string; x: number; y: number; w: number; h: number; title: string; sub?: string; color: string; open?: string };

const S = 96; // a box's size on the board
const SP = 80; // a place's box inside its frame

/** The boxes of the work: where it comes in, the order line, the stock, the money. */
const WORK: Omit<Box, "size">[] = [
  // Enquiries come in.
  { key: "chat", x: 0, y: 0, title: "Messenger & social", icon: MessageCircle, color: "#4f8cff", start: true, hint: "Chats from Messenger, Facebook and Instagram land on the Online desk.", to: "" },
  { key: "web", x: 0, y: 170, title: "Websites", icon: Globe, color: "#22b8cf", start: true, hint: "Orders and questions from the 2MG and Caps & Pills websites.", to: "" },
  { key: "other", x: 0, y: 340, title: "Calls, email, walk-in", icon: PhoneCall, color: "#a78bfa", start: true, hint: "Calls, emails, walk-ins and referrals the desk types in.", to: "" },
  { key: "desk", x: 260, y: 170, title: "Online desk", icon: Headset, color: "#ff6d5a", hint: "Answers every enquiry, quotes, takes the prescription and turns it into an order.", to: "/leads" },
  { key: "pap", x: 520, y: 0, title: "PAP", icon: HandHeart, color: "#f472b6", hint: "How guarantee-letter orders are processed, from the desk and from the MedReps.", to: "/pap" },
  // The stock, above the order line: it comes in, sits on the shelf, Dispatch packs from it.
  { key: "buying", x: 1300, y: 20, title: "Stock coming in", icon: PackagePlus, color: "#facc15", start: true, hint: "Purchase orders to suppliers, received into the warehouse, then billed.", to: "/purchases" },
  { key: "stock", x: 1560, y: 20, title: "Stock on the shelf", icon: Boxes, color: "#facc15", hint: "Every medicine by batch and expiry; Dispatch packs from here.", to: "/inventory" },
  { key: "returns", x: 2340, y: 20, title: "Returns", icon: Undo2, color: "#fb923c", hint: "Management decides, Dispatch checks the goods, the bill is credited, the stock goes back.", to: "/returns" },
  // The order line.
  { key: "placed", x: 780, y: 340, title: "Orders placed", icon: ShoppingCart, color: "#34d399", hint: "Every order: from the field, the office, the Online desk and PAP.", to: "/orders" },
  { key: "mgmt", x: 1040, y: 340, title: "Management", icon: ClipboardCheck, color: "#60a5fa", hint: "Checks price, stock, papers and what the customer owes; approves or holds.", to: "/orders?status=pending_approval" },
  { key: "finance", x: 1300, y: 340, title: "Finance", icon: Wallet, color: "#60a5fa", hint: "Confirms the payment or the credit and makes the invoice.", to: "/orders?status=finance_check" },
  { key: "pack", x: 1560, y: 340, title: "Dispatch: to pack", icon: Package, color: "#60a5fa", hint: "Picks the batches that expire first and packs the box.", to: "/orders?status=ready_for_dispatch" },
  { key: "packed", x: 1820, y: 340, title: "Packed", icon: PackageCheck, color: "#60a5fa", hint: "Packed and waiting for the courier or our rider.", to: "/orders?status=packing" },
  { key: "road", x: 2080, y: 340, title: "On the way", icon: Truck, color: "#60a5fa", hint: "With the courier or rider, tracking number on the order.", to: "/orders?status=shipped" },
  { key: "delivered", x: 2340, y: 340, title: "Delivered", icon: CircleCheck, color: "#3fb950", hint: "Received by the customer, the signed receipt on the order.", to: "/orders?status=completed" },
  { key: "money", x: 2600, y: 340, title: "Money in", icon: CircleDollarSign, color: "#3fb950", hint: "What customers owe us, what is past due, and refunds to give back.", to: "/finance/collect" },
  { key: "stopped", x: 1170, y: 590, title: "Held or sent back", icon: OctagonPause, color: "#f87171", hint: "Held by a desk with a reason, sent back to the seller to fix, or stuck too long.", to: "/orders?tab=hold" },
  // The company: the CEO, and HR who fills the seats.
  { key: "ceo", x: 0, y: 860, title: "CEO", icon: Crown, color: "#fbbf24", start: true, hint: "Sets the targets, decides who approves what, says yes where money moves.", to: "/company/sales" },
  { key: "hr", x: 0, y: 1070, title: "HR: people", icon: UserRoundPlus, color: "#c084fc", start: true, hint: "Hires, takes a person out of a seat and puts the next one in; attendance and leave.", to: "/people-overview" },
  { key: "seats", x: 0, y: 1280, title: "Every seat", icon: Armchair, color: "#c084fc", hint: "Every place in the company and who sits there now.", to: "/people?tab=seats" },
];

const count = (flow: CompanyFlow, key: string) => flow.nodes[key]?.count ?? 0;
const say = (n: number, one: string, many: string) => ({ n, words: `${n.toLocaleString("en-PH")} ${n === 1 ? one : many}` });

/** The lines of the work, by the boxes they join. */
const WORK_LINES: { from: string; to: string; fromSide?: Side; toSide?: Side; says?: (flow: CompanyFlow) => { n: number; words: string }; dashed?: boolean; tone?: Tone }[] = [
  { from: "chat", to: "desk", says: (f) => say(count(f, "chat"), "enquiry", "enquiries") },
  { from: "web", to: "desk", says: (f) => say(count(f, "web"), "enquiry", "enquiries") },
  { from: "other", to: "desk", says: (f) => say(count(f, "other"), "enquiry", "enquiries") },
  { from: "desk", to: "pap", says: (f) => say(f.edges.deskToPap, "handed to PAP", "handed to PAP") },
  { from: "desk", to: "placed", says: (f) => say(f.edges.deskToOrders, "became an order", "became orders") },
  { from: "pap", to: "placed" },
  { from: "placed", to: "mgmt", says: (f) => say(count(f, "mgmt"), "waiting", "waiting") },
  { from: "mgmt", to: "finance", says: (f) => say(count(f, "finance"), "at Finance", "at Finance") },
  { from: "finance", to: "pack", says: (f) => say(count(f, "pack"), "to pack", "to pack") },
  { from: "pack", to: "packed", says: (f) => say(count(f, "packed"), "packed", "packed") },
  { from: "packed", to: "road", says: (f) => say(count(f, "road"), "on the way", "on the way") },
  { from: "road", to: "delivered", says: (f) => say(count(f, "delivered"), "delivered", "delivered") },
  { from: "delivered", to: "money" },
  { from: "mgmt", to: "stopped", fromSide: "b", toSide: "t", dashed: true, tone: "red" },
  { from: "finance", to: "stopped", fromSide: "b", toSide: "t", dashed: true, tone: "red" },
  {
    from: "stopped",
    to: "placed",
    fromSide: "l",
    toSide: "b",
    dashed: true,
    tone: "amber",
    says: (f) => say(f.nodes.stopped?.lines.find((one) => one.to === "/orders?tab=sent")?.count ?? 0, "sent back", "sent back"),
  },
  { from: "buying", to: "stock", says: (f) => say(count(f, "buying"), "to receive", "to receive") },
  { from: "stock", to: "pack", fromSide: "b", toSide: "t" },
  { from: "delivered", to: "returns", fromSide: "t", toSide: "b", says: (f) => say(count(f, "returns"), "coming back", "coming back") },
  { from: "returns", to: "stock", fromSide: "l", toSide: "r" },
  { from: "returns", to: "money", fromSide: "r", toSide: "t", dashed: true },
  { from: "ceo", to: "hr", fromSide: "b", toSide: "t", tone: "gold" },
  { from: "hr", to: "seats", fromSide: "b", toSide: "t" },
];

/** Soft frames behind the work's boxes, as notes on the board. */
const WORK_FRAMES: Frame[] = [
  { key: "f-enquiries", x: -50, y: -80, w: 700, h: 580, title: "Enquiries come in", color: "79,140,255" },
  { key: "f-stock", x: 1250, y: -60, w: 470, h: 250, title: "Stock", color: "250,204,21" },
  { key: "f-orders", x: 730, y: 270, w: 2000, h: 230, title: "The order line", color: "96,165,250" },
];

/** What each kind of place is, in one line, and how it looks. */
const KIND: Record<FlowPlace["kind"], { icon: LucideIcon; color: string; rgb: string; hint: string }> = {
  company: { icon: Building2, color: "#fbbf24", rgb: "251,191,36", hint: "The company." },
  business: { icon: Briefcase, color: "#34d399", rgb: "52,211,153", hint: "A business: its lines and teams, and the seats in each." },
  line: { icon: GitBranch, color: "#2dd4bf", rgb: "45,212,191", hint: "A line of the business, with its seats." },
  team: { icon: Users, color: "#2dd4bf", rgb: "45,212,191", hint: "A team and its seats." },
  department: { icon: Building2, color: "#c084fc", rgb: "192,132,252", hint: "A department of the office, with its seats." },
};

/** The work a place's seats do, as the boxes of the work that show it (its panel says them). */
const WORK_OF: Record<string, string[]> = {
  management: ["mgmt", "stopped"],
  finance: ["finance", "money"],
  dispatch: ["pack", "packed", "road"],
  inventory: ["stock", "buying"],
  hr: ["hr"],
  online: ["desk"],
};

const PLACE_TOP = 800; // where the company's places start, under the order line
const RIGHT = 2760; // the board's right edge for the places
const CELL_W = 190;
const CELL_H = 165;
const PAD = 22;
const HEAD = 70;

/** The board: the work's boxes and lines, and the company's places laid out under them. */
function lay(flow: CompanyFlow) {
  const boxes: Box[] = WORK.map((one) => ({ ...one, size: S }));
  const frames: Frame[] = [...WORK_FRAMES];
  // A top place with lines and teams inside has no box of its own: its frame's head opens this.
  const heads: Box[] = [];
  const byKey = new Map(boxes.map((one) => [one.key, one]));
  const lines: Line[] = [];
  const join = (a: Box, b: Box, fromSide: Side, toSide: Side, more: Partial<Line> = {}) =>
    lines.push({ from: point(a, fromSide), to: point(b, toSide), fromSide, toSide, ends: [a.key, b.key], ...more });
  for (const one of WORK_LINES) {
    const a = byKey.get(one.from);
    const b = byKey.get(one.to);
    if (a && b) join(a, b, one.fromSide ?? "r", one.toSide ?? "l", { says: one.says?.(flow) ?? null, dashed: one.dashed, tone: one.tone });
  }

  // Every top place a frame, packed in rows; its lines and teams inside, in the tree's order. The
  // businesses first, two boxes a row inside, so they sit in one row under the order line and
  // their lines rise to it without crossing another frame; the departments in the rows under them.
  const tops = [
    ...flow.places.filter((one) => one.depth === 0 && one.kind === "business"),
    ...flow.places.filter((one) => one.depth === 0 && one.kind !== "business"),
  ];
  let business = true;
  let x = 230;
  let y = PLACE_TOP;
  let rowH = 0;
  const placed = byKey.get("placed") as Box;
  for (const top of tops) {
    const inside = flow.places.filter((one) => one.top === top.id && one.depth > 0);
    const items = inside.length ? inside : [top];
    const cols = Math.min(items.length, top.kind === "business" ? 2 : 4);
    const rows = Math.ceil(items.length / cols);
    const w = PAD * 2 + cols * CELL_W;
    const h = HEAD + rows * CELL_H;
    // The departments start a row of their own.
    if ((x + w > RIGHT && x > 230) || (business && top.kind !== "business" && x > 230)) {
      x = 230;
      y += rowH + 40;
      rowH = 0;
    }
    business = top.kind === "business";
    const kind = KIND[top.kind];
    frames.push({ key: `f-${top.id}`, x, y, w, h, title: top.name, sub: top.sub, color: kind.rgb, open: `place-${top.id}` });
    const inBox = new Map<number, Box>();
    const boxOf = (place: FlowPlace, i: number): Box => ({
        key: `place-${place.id}`,
        x: x + PAD + (i % cols) * CELL_W + (CELL_W - SP) / 2,
        y: y + HEAD + Math.floor(i / cols) * CELL_H,
        size: SP,
        title: place.name,
        icon: KIND[place.kind].icon,
        color: KIND[place.kind].color,
        hint: KIND[place.kind].hint,
        to: `/people?tab=seats&in=${place.id}`,
        place,
      });
    items.forEach((place, i) => {
      const box = boxOf(place, i);
      boxes.push(box);
      inBox.set(place.id, box);
    });
    if (inside.length) heads.push(boxOf(top, 0));
    // A team under a line: the line joined to it, inside the frame.
    for (const place of inside) {
      const parent = place.parentId === null ? undefined : inBox.get(place.parentId);
      const child = inBox.get(place.id);
      if (!parent || !child) continue;
      const below = child.y > parent.y + 20;
      join(parent, child, below ? "b" : "r", below ? "t" : "l", { tone: "idle", still: true });
    }
    // Every business's sellers place orders.
    if (top.kind === "business") {
      lines.push({ from: { x: x + w / 2, y }, to: point(placed, "b"), fromSide: "t", toSide: "b", ends: [`place-${top.id}`, "placed"], tone: "live" });
    }
    x += w + 40;
    rowH = Math.max(rowH, h);
  }
  return { boxes, frames, lines, heads };
}

const point = (box: Box, side: Side): Pt =>
  side === "l"
    ? { x: box.x, y: box.y + box.size / 2 }
    : side === "r"
      ? { x: box.x + box.size, y: box.y + box.size / 2 }
      : side === "t"
        ? { x: box.x + box.size / 2, y: box.y }
        : { x: box.x + box.size / 2, y: box.y + box.size };
const away = (side: Side, d: number) => (side === "l" ? { x: -d, y: 0 } : side === "r" ? { x: d, y: 0 } : side === "t" ? { x: 0, y: -d } : { x: 0, y: d });

/** The curve of a line, and its middle (for the words on it). */
function curve(line: Line) {
  const p = line.from;
  const q = line.to;
  const d = Math.max(50, Math.hypot(q.x - p.x, q.y - p.y) / 2.6);
  const c1 = away(line.fromSide, d);
  const c2 = away(line.toSide, d);
  const p1 = { x: p.x + c1.x, y: p.y + c1.y };
  const p2 = { x: q.x + c2.x, y: q.y + c2.y };
  const mid = { x: (p.x + 3 * p1.x + 3 * p2.x + q.x) / 8, y: (p.y + 3 * p1.y + 3 * p2.y + q.y) / 8 };
  return { d: `M ${p.x} ${p.y} C ${p1.x} ${p1.y}, ${p2.x} ${p2.y}, ${q.x} ${q.y}`, mid };
}

type View = { x: number; y: number; z: number };
const clampZ = (z: number) => Math.min(2, Math.max(0.08, z));

const figure = (one: FlowNode | undefined) =>
  !one?.seen || one.count === null ? null : one.money ? shortPeso(one.count) : one.count.toLocaleString("en-PH");

const TONE = { live: "#3fb950", idle: "#4b4d63", red: "#f87171", amber: "#f5b544", gold: "#8a7440" } as const;
type Tone = keyof typeof TONE;

export function CompanyFlowPage() {
  const query = useQuery({
    queryKey: ["company", "flow"],
    queryFn: () => api<CompanyFlow>("/api/company/flow"),
    refetchInterval: 60_000,
    placeholderData: (previous) => previous,
  });
  const navigate = useNavigate();
  const board = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, z: 0.4 });
  const [picked, setPicked] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  const fitted = useRef(false);
  const flow = query.data;
  const laid = useMemo(() => (flow ? lay(flow) : null), [flow]);

  const fit = useCallback(() => {
    const el = board.current;
    if (!el || !laid) return;
    const xs = [...laid.boxes.map((b) => b.x), ...laid.frames.map((f) => f.x)];
    const ys = [...laid.boxes.map((b) => b.y), ...laid.frames.map((f) => f.y)];
    const right = Math.max(...laid.boxes.map((b) => b.x + b.size + 60), ...laid.frames.map((f) => f.x + f.w));
    const bottom = Math.max(...laid.boxes.map((b) => b.y + b.size + 60), ...laid.frames.map((f) => f.y + f.h));
    const bound = { x: Math.min(...xs), y: Math.min(...ys), w: right - Math.min(...xs), h: bottom - Math.min(...ys) };
    const { width, height } = el.getBoundingClientRect();
    const pad = 24;
    const z = clampZ(Math.min((width - pad * 2) / bound.w, (height - pad * 2) / bound.h));
    setView({ z, x: (width - bound.w * z) / 2 - bound.x * z, y: (height - bound.h * z) / 2 - bound.y * z });
  }, [laid]);

  // Fit once the board and its figures are there.
  useEffect(() => {
    if (fitted.current || !laid || !board.current) return;
    fitted.current = true;
    fit();
  }, [laid, fit]);

  // Zoom around a point of the board.
  const zoomAt = useCallback((factor: number, cx?: number, cy?: number) => {
    const el = board.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = cx ?? rect.width / 2;
    const py = cy ?? rect.height / 2;
    setView((now) => {
      const z = clampZ(now.z * factor);
      const k = z / now.z;
      return { z, x: px - (px - now.x) * k, y: py - (py - now.y) * k };
    });
  }, []);

  // Scroll pans; pinch (or ctrl + scroll) zooms. Not passive, so the page itself doesn't scroll.
  useEffect(() => {
    const el = board.current;
    if (!el) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      if (event.ctrlKey || event.metaKey) zoomAt(Math.exp(-event.deltaY * 0.01), event.clientX - rect.left, event.clientY - rect.top);
      else setView((now) => ({ ...now, x: now.x - event.deltaX, y: now.y - event.deltaY }));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [zoomAt]);

  // The browser's own full screen (no address bar, no tabs), on a press.
  useEffect(() => {
    const changed = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);
  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => undefined);
  };

  // Dragging the board pans it; two fingers pinch. A press that hardly moves is a press.
  const pointers = useRef(new Map<number, Pt>());
  const gesture = useRef<{ moved: number; pinch: number | null }>({ moved: 0, pinch: null });
  const down = (event: ReactPointerEvent) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 1) gesture.current = { moved: 0, pinch: null };
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current.pinch = Math.hypot((a?.x ?? 0) - (b?.x ?? 0), (a?.y ?? 0) - (b?.y ?? 0));
    }
  };
  const move = (event: ReactPointerEvent) => {
    const last = pointers.current.get(event.pointerId);
    if (!last) return;
    const dx = event.clientX - last.x;
    const dy = event.clientY - last.y;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    gesture.current.moved += Math.abs(dx) + Math.abs(dy);
    if (gesture.current.moved > 4 && !board.current?.hasPointerCapture(event.pointerId)) board.current?.setPointerCapture(event.pointerId);
    if (pointers.current.size === 2 && gesture.current.pinch) {
      const [a, b] = [...pointers.current.values()];
      const apart = Math.hypot((a?.x ?? 0) - (b?.x ?? 0), (a?.y ?? 0) - (b?.y ?? 0));
      const rect = board.current?.getBoundingClientRect();
      zoomAt(apart / gesture.current.pinch, ((a?.x ?? 0) + (b?.x ?? 0)) / 2 - (rect?.left ?? 0), ((a?.y ?? 0) + (b?.y ?? 0)) / 2 - (rect?.top ?? 0));
      gesture.current.pinch = apart;
      return;
    }
    setView((now) => ({ ...now, x: now.x + dx, y: now.y + dy }));
  };
  const up = (event: ReactPointerEvent) => {
    pointers.current.delete(event.pointerId);
    if (board.current?.hasPointerCapture(event.pointerId)) board.current.releasePointerCapture(event.pointerId);
  };
  const press = (key: string) => {
    if (gesture.current.moved > 6) return;
    setPicked((now) => (now === key ? null : key));
  };

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPicked(null);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  const box = picked ? [...(laid?.boxes ?? []), ...(laid?.heads ?? [])].find((one) => one.key === picked) : undefined;
  const at = flow ? new Date(flow.at).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" }) : null;
  const back = () => (window.history.length > 1 ? navigate(-1) : navigate(APP_HOME));

  return (
    // The whole window, over the menu (Aryan, 8 Dec: "the full screen"); Back returns to the app.
    <div className="fixed inset-0 z-[60] flex flex-col bg-[#14151c] text-[#e6e7ef]">
      <header className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 border-b border-[#2a2b38] px-3 py-2 sm:px-4">
        <button
          type="button"
          onClick={back}
          className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-semibold text-[#c9cbd8] hover:bg-[#23242f] hover:text-white"
        >
          <ArrowLeft className="size-4" /> Back
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-[16px] leading-tight font-semibold sm:text-[17px]">Company flow</h1>
          <p className="hidden truncate text-[12px] text-[#8a8ca0] sm:block">
            How work moves through the company, live. Press any box or place to see its figures; each figure opens its list.
          </p>
        </div>
        {flow && (
          <span className="hidden items-center gap-2 rounded-lg border border-[#2f4a36] bg-[#1f2a23] px-2.5 py-1.5 text-[12px] text-[#b6e3c0] md:flex">
            <span className="size-2 animate-pulse rounded-full bg-[#3fb950]" />
            Live · read at {at}
          </span>
        )}
        <button
          type="button"
          onClick={() => query.refetch()}
          className="flex h-9 items-center gap-2 rounded-lg border border-[#3a3b4c] bg-[#22232e] px-3 text-[13px] font-semibold text-[#d6d8e4] hover:bg-[#2c2d3b]"
        >
          <RefreshCw className={`size-4 ${query.isFetching ? "animate-spin" : ""}`} /> <span className="hidden sm:inline">Read again</span>
        </button>
        <button
          type="button"
          onClick={toggleFull}
          className="flex h-9 items-center gap-2 rounded-lg border border-[#3a3b4c] bg-[#22232e] px-3 text-[13px] font-semibold text-[#d6d8e4] hover:bg-[#2c2d3b]"
        >
          {full ? <Minimize className="size-4" /> : <Expand className="size-4" />}
          <span className="hidden sm:inline">{full ? "Leave full screen" : "Full screen"}</span>
        </button>
      </header>

      <div
        ref={board}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        role="application"
        aria-label="The company's flow. Drag to move around, pinch or use the buttons to zoom."
        className="relative min-h-0 flex-1 touch-none overflow-hidden bg-[#1b1c25] select-none"
        style={{
          backgroundImage: "radial-gradient(circle, #3a3b4c 1px, transparent 1.2px)",
          backgroundSize: `${22 * view.z}px ${22 * view.z}px`,
          backgroundPosition: `${view.x}px ${view.y}px`,
          cursor: "grab",
        }}
      >
        {!flow || !laid ? (
          <div className="absolute inset-0 grid place-items-center">
            <div className="rounded-lg bg-white p-4 text-slate-800">
              <PageState query={query} what="the company's flow" />
            </div>
          </div>
        ) : (
          <div className="absolute top-0 left-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
            {/* The company's own label over its places. */}
            <span className="absolute text-[22px] font-semibold tracking-wide whitespace-nowrap text-[#fbbf24]/80" style={{ left: -40, top: PLACE_TOP - 70 }}>
              The company: every business and department, by its place
            </span>
            {laid.frames.map((frame) => (
              <div
                key={frame.key}
                className="absolute rounded-2xl"
                style={{
                  left: frame.x,
                  top: frame.y,
                  width: frame.w,
                  height: frame.h,
                  background: `rgba(${frame.color},0.06)`,
                  border: `1px solid rgba(${frame.color},${picked && picked === frame.open ? 0.8 : 0.24})`,
                }}
              >
                {frame.open ? (
                  // A place's frame opens when its head is pressed (the whole head, not only the name).
                  <button
                    type="button"
                    onClick={() => frame.open && press(frame.open)}
                    className="absolute inset-x-0 top-0 flex h-14 items-start gap-2 rounded-t-2xl px-4 pt-3 text-left hover:bg-white/[0.03]"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[16px] font-semibold" style={{ color: `rgba(${frame.color},0.95)` }}>
                        {frame.title}
                      </span>
                      <span className="block text-[12px] text-[#8a8ca0]">{frame.sub}</span>
                    </span>
                    <ChevronRight className="mt-1 size-4 text-[#6b6d80]" />
                  </button>
                ) : (
                  <span className="absolute top-3 left-4 text-[15px] font-semibold tracking-wide" style={{ color: `rgba(${frame.color},0.85)` }}>
                    {frame.title}
                  </span>
                )}
              </div>
            ))}

            <svg className="absolute top-0 left-0 overflow-visible" width={1} height={1} aria-hidden="true">
              <defs>
                {(Object.keys(TONE) as Tone[]).map((tone) => (
                  <marker key={tone} id={`flow-arrow-${tone}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                    <path d="M 0 0 L 10 5 L 0 10 z" fill={TONE[tone]} />
                  </marker>
                ))}
              </defs>
              {laid.lines.map((line, i) => {
                const { d, mid } = curve(line);
                const says = line.says ?? null;
                const live = says ? says.n > 0 : true;
                const tone: Tone = line.tone ?? (live ? "live" : "idle");
                const lit = picked !== null && line.ends.includes(picked);
                return (
                  // biome-ignore lint/suspicious/noArrayIndexKey: the lines are laid out once per reading, in one order
                  <g key={i} opacity={picked && !lit ? 0.3 : 1}>
                    <path
                      d={d}
                      fill="none"
                      stroke={TONE[tone]}
                      strokeWidth={lit ? 3 : 2}
                      strokeDasharray={line.dashed ? "7 6" : undefined}
                      markerEnd={`url(#flow-arrow-${tone})`}
                    />
                    {live && !line.dashed && !line.still && tone === "live" && (
                      <circle r="4" fill={TONE[tone]} className="flow-dot">
                        <animateMotion dur="2.6s" repeatCount="indefinite" path={d} />
                      </circle>
                    )}
                    {says && (
                      <g transform={`translate(${mid.x}, ${mid.y})`}>
                        <rect x={-(says.words.length * 3.4 + 10)} y={-11} width={says.words.length * 6.8 + 20} height={22} rx={11} fill="#1b1c25" stroke={TONE[tone]} strokeOpacity={0.5} />
                        <text textAnchor="middle" y={4} fontSize="12" fill={live ? "#d6d8e4" : "#8a8ca0"} fontFamily="inherit">
                          {says.words}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </svg>

            {laid.boxes.map((one) => {
              const data = one.place ?? flow.nodes[one.key];
              const big = figure(data);
              const on = picked === one.key;
              const size = one.size;
              return (
                <button
                  key={one.key}
                  type="button"
                  onClick={() => press(one.key)}
                  aria-label={`${one.title}${big ? `: ${big} ${data?.sub ?? ""}` : ""}. Open its figures.`}
                  aria-pressed={on}
                  className="group absolute flex flex-col items-center outline-none"
                  style={{ left: one.x, top: one.y, width: size }}
                >
                  <span
                    className="relative grid place-items-center border-2 bg-[#2a2b38] shadow-[0_6px_20px_rgba(0,0,0,0.35)] transition group-hover:bg-[#323345] group-focus-visible:ring-4 group-focus-visible:ring-[#ff6d5a]/40"
                    style={{
                      width: size,
                      height: size,
                      borderRadius: one.start ? `${size / 2 - 4}px 14px 14px ${size / 2 - 4}px` : 14,
                      borderColor: on ? "#ff6d5a" : data?.seen ? "#4b4d63" : "#3a3b4c",
                    }}
                  >
                    <one.icon className={one.place ? "size-8" : "size-10"} style={{ color: data?.seen === false ? "#5d5f73" : one.color }} strokeWidth={1.7} />
                    {/* The joins on its sides, as on a workflow. */}
                    <span className="absolute top-1/2 -left-[6px] size-[10px] -translate-y-1/2 rounded-full border-2 border-[#4b4d63] bg-[#1b1c25]" />
                    <span className="absolute top-1/2 -right-[6px] size-[10px] -translate-y-1/2 rounded-full border-2 border-[#4b4d63] bg-[#1b1c25]" />
                    {big !== null && (
                      <span
                        className="absolute -top-3 -right-3 min-w-7 rounded-full px-2 py-0.5 text-[13px] leading-5 font-bold text-[#14151c] shadow"
                        style={{ background: one.color }}
                      >
                        {one.place ? `${big}/${one.place.lines[0]?.count ?? 0}` : big}
                      </span>
                    )}
                  </span>
                  <span className="mt-2 w-44 text-center text-[13px] leading-tight font-semibold text-[#e6e7ef]">{one.title}</span>
                  <span className="mt-0.5 w-44 text-center text-[11px] leading-tight text-[#8a8ca0]">
                    {data?.seen === false ? "Not yours to see" : data?.sub}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* The zoom buttons, bottom left, as on a workflow board. */}
        <div className="absolute bottom-3 left-3 flex gap-1.5" onPointerDown={(event) => event.stopPropagation()}>
          {(
            [
              ["Fit the whole flow", Maximize, fit],
              ["Zoom in", Plus, () => zoomAt(1.25)],
              ["Zoom out", Minus, () => zoomAt(0.8)],
            ] as const
          ).map(([label, Icon, act]) => (
            <button
              key={label}
              type="button"
              onClick={act}
              title={label}
              aria-label={label}
              className="grid size-9 place-items-center rounded-lg border border-[#3a3b4c] bg-[#2a2b38] text-[#d6d8e4] hover:bg-[#34364a]"
            >
              <Icon className="size-4" />
            </button>
          ))}
        </div>

        {box && flow && <Panel box={box} node={box.place ?? flow.nodes[box.key]} flow={flow} close={() => setPicked(null)} />}
      </div>
    </div>
  );
}

const LINE_TONE: Record<NonNullable<FlowLine["tone"]>, string> = {
  warn: "text-[#f5b544]",
  bad: "text-[#f87171]",
  good: "text-[#3fb950]",
};

/** A box opened: what happens there, its big figure, and each line opening its list. A place also
 *  says the work its seats do (Management's frame: the orders waiting for approval). */
function Panel({ box, node, flow, close }: { box: Box; node: FlowNode | undefined; flow: CompanyFlow; close: () => void }) {
  const big = figure(node);
  const place = box.place;
  // A department's desks' work, and the Online desk's and PAP's on their own places; never the
  // whole desk's count under a business that only has one desk seat in it.
  const workKeys = !place
    ? []
    : place.kind === "department"
      ? [...new Set(place.jobs.flatMap((job) => WORK_OF[job] ?? []))]
      : place.channel === "ONLINE"
        ? ["desk"]
        : place.channel === "PAP"
          ? ["pap"]
          : [];
  const work = workKeys.flatMap((key) => {
    const one = flow.nodes[key];
    const first = one?.seen ? one.lines[0] : undefined;
    const title = WORK.find((w) => w.key === key)?.title ?? key;
    return first ? [{ ...first, label: `${title}: ${first.label}` }] : [];
  });
  return (
    <aside
      onPointerDown={(event) => event.stopPropagation()}
      aria-label={box.title}
      className="absolute inset-x-0 bottom-0 z-10 max-h-[72%] overflow-y-auto rounded-t-2xl border border-[#3a3b4c] bg-[#22232e] text-[#e6e7ef] shadow-2xl sm:inset-x-auto sm:top-3 sm:right-3 sm:bottom-auto sm:max-h-[calc(100%-1.5rem)] sm:w-[360px] sm:rounded-2xl"
    >
      <div className="flex items-start gap-3 border-b border-[#33344a] p-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#2a2b38]" style={{ color: box.color }}>
          <box.icon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold">{box.title}</h2>
          <p className="mt-0.5 text-[12.5px] leading-snug text-[#a3a5b8]">{box.hint}</p>
        </div>
        <button type="button" onClick={close} aria-label="Close" className="grid size-8 place-items-center rounded-lg text-[#a3a5b8] hover:bg-[#2f3040] hover:text-white">
          <X className="size-4" />
        </button>
      </div>
      {node?.seen === false ? (
        <p className="p-4 text-[13px] text-[#a3a5b8]">This part is not yours to see.</p>
      ) : (
        <>
          {big !== null && (
            <div className="px-4 pt-4">
              <div className="text-[30px] leading-none font-bold" style={{ color: box.color }} title={node?.money && node.count !== null ? exactPeso(node.count) : undefined}>
                {big}
              </div>
              <div className="mt-1 text-[12.5px] text-[#a3a5b8]">{node?.sub}</div>
            </div>
          )}
          <Lines title={place ? "Seats" : "Output"} lines={node?.lines ?? []} />
          {work.length > 0 && <Lines title="Their work now" lines={work} />}
          {box.to && (
            <div className="border-t border-[#33344a] p-3">
              <Link
                to={box.to}
                className="flex h-10 items-center justify-center gap-2 rounded-lg bg-[#ff6d5a] text-[13.5px] font-semibold text-white hover:bg-[#ff5a44]"
              >
                {place ? `Open ${box.title}'s seats` : `Open ${box.title}`} <ArrowRight className="size-4" />
              </Link>
            </div>
          )}
        </>
      )}
    </aside>
  );
}

function Lines({ title, lines }: { title: string; lines: FlowLine[] }) {
  return (
    <>
      <p className="px-4 pt-4 pb-1 text-[11px] font-semibold tracking-wider text-[#8a8ca0] uppercase">{title}</p>
      <ul className="px-2 pb-2">
        {lines.map((line) => (
          <li key={`${line.label}-${line.to}`}>
            <Link to={line.to} className="flex min-h-11 items-center gap-3 rounded-lg px-2 py-2 text-[13.5px] hover:bg-[#2f3040]">
              <span className="min-w-0 flex-1">{line.label}</span>
              {line.count !== null && (
                <span
                  className={`font-semibold tabular-nums ${line.count && line.tone ? LINE_TONE[line.tone] : line.count ? "text-white" : "text-[#6b6d80]"}`}
                  title={line.money ? exactPeso(line.count) : undefined}
                >
                  {line.money ? shortPeso(line.count) : line.count.toLocaleString("en-PH")}
                </span>
              )}
              <ChevronRight className="size-4 shrink-0 text-[#6b6d80]" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
