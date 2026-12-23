// The visit, as it happens (15 Dec 2026, from the approved mock, Desktop/field-mock): one short report
// in cards, every answer a tap. Purpose, each medicine with the doctor's answer, samples from the
// rep's own stock, when to come back, then photos (taken right here or uploaded) and a note.
// Finish visit closes the call through the same /close as the full report; what the short report
// doesn't ask is worked out from what it has (met; promotional or both; business when an order was
// placed at the visit; productive with an order or when the doctor already prescribes, else the
// lead decides, "will prescribe" too, 22 Dec 2026). The full report (stock, competitors, the business expected) stays one tap away.
// What is typed is kept on the device until the visit is finished, so a weak signal loses nothing.

import type { CloseCallInput, Meeting, MrHome, Objective, Reaction, VisitPage } from "@2mg/api/mr";
import { MEETING_WORDS, OBJECTIVE_WORDS, OBJECTIVES } from "@2mg/api/mr";
import { useQueryClient } from "@tanstack/react-query";
import { Calendar, Camera, Check, CheckCircle2, ChevronLeft, CloudUpload, FileText, Loader2, Plus, RotateCw, ShoppingCart, TriangleAlert, Upload, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { GiveSamplesDialog } from "../inventory/samples";
import { StartWorkingDialog } from "../mr/home";
import { Problem, useAction } from "../ui";
import { clockOf, distanceWords, shiftDay, whereAmI } from "../mr/parts";

type Line = { medicineId: number; name: string; reaction: Reaction | null };
type Kept = { purpose: string; lines: Line[]; nextDay: string | null; note: string };

const ANSWERS: { key: Reaction; word: string; tone: string }[] = [
  { key: "will_prescribe", word: "Will prescribe", tone: "border-emerald-700 bg-emerald-700 text-white" },
  { key: "prescribes", word: "Already prescribes", tone: "border-emerald-700 bg-emerald-700 text-white" },
  { key: "needs_info", word: "Needs info", tone: "border-amber-400 bg-amber-50 text-amber-800" },
  { key: "not_interested", word: "Not interested", tone: "border-slate-500 bg-slate-100 text-slate-800" },
];
const AWAY: { label: string; days: number }[] = [
  { label: "1 week", days: 7 },
  { label: "2 weeks", days: 14 },
  { label: "1 month", days: 30 },
];
const CARD = "rounded-2xl border border-slate-200 bg-white px-3.5 py-3";
const storeKey = (id: number) => `field-visit-${id}`;

function readKept(id: number): Kept | null {
  try {
    const raw = localStorage.getItem(storeKey(id));
    return raw ? (JSON.parse(raw) as Kept) : null;
  } catch {
    return null;
  }
}

export function VisitNow({ data, onFullReport }: { data: VisitPage; onFullReport: () => void }) {
  const v = data.visit;
  const c = data.client;
  const navigate = useNavigate();
  const queries = useQueryClient();
  const action = useAction();
  const kept = readKept(v.id);
  const [purpose, setPurpose] = useState(kept?.purpose ?? v.objectives[0] ?? "");
  const [lines, setLines] = useState<Line[]>(
    kept?.lines ??
      v.products.map((one) => ({ medicineId: one.medicineId, name: one.name ?? data.medicines.find((m) => m.id === one.medicineId)?.name ?? "", reaction: one.reaction })),
  );
  const [nextDay, setNextDay] = useState<string | null>(kept?.nextDay ?? v.nextDay);
  const [note, setNote] = useState(kept?.note ?? v.notes ?? "");
  const [noting, setNoting] = useState(Boolean(kept?.note || v.notes));
  const [finding, setFinding] = useState(false);
  const [find, setFind] = useState("");
  const [giving, setGiving] = useState(false);
  const [notSeen, setNotSeen] = useState(false);
  const [picking, setPicking] = useState(false);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
  const camera = useRef<HTMLInputElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const here = Boolean(v.checkedInAt);

  // Kept on the device as it is typed.
  useEffect(() => {
    try {
      localStorage.setItem(storeKey(v.id), JSON.stringify({ purpose, lines, nextDay, note } satisfies Kept));
    } catch {
      // A full or blocked storage only loses the keeping, never the visit.
    }
  }, [v.id, purpose, lines, nextDay, note]);

  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!v.checkedInAt) return;
    const tick = () => setElapsed(Math.max(0, Math.floor((Date.now() - new Date(v.checkedInAt as string).getTime()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [v.checkedInAt]);
  const timer = `${String(Math.floor(elapsed / 60)).padStart(2, "0")}:${String(elapsed % 60).padStart(2, "0")}`;

  const refresh = () => queries.invalidateQueries({ queryKey: ["mr"] });
  // I'm here starts the day too when it hasn't started (15 Dec: it used to say "Start working first"):
  // with the tour plan's work and towns, or the Start working questions when the plan names none.
  const [starting, setStarting] = useState(false);
  const arrive = () =>
    action.run(async () => {
      const home = await queries.fetchQuery({ queryKey: ["mr", "home"], queryFn: () => api<MrHome>("/api/mr/home"), staleTime: 0 });
      if (!home.day) {
        if (!home.plannedWork || home.plannedCities.length === 0) {
          setStarting(true);
          return;
        }
        const started = await whereAmI();
        await api("/api/mr/day/start", {
          body: { workType: home.plannedWork, workNote: null, cities: home.plannedCities, workingWith: [], place: started.place, accuracy: started.accuracy },
        });
      }
      const { place } = await whereAmI();
      await api(`/api/mr/visits/${v.id}/check-in`, { body: { place } });
      await refresh();
    });
  // Each photo or file shows how it is going (15 Dec): sending (with its own spinner), then sent (a green
  // tick, from the visit itself), or not sent with "Try again". Several can go at once.
  const [sending, setSending] = useState<{ key: number; file: File; failed: string | null }[]>([]);
  const [justSent, setJustSent] = useState<number[]>([]);
  const send = async (key: number, file: File) => {
    setSending((all) => all.map((one) => (one.key === key ? { ...one, failed: null } : one)));
    const body = new FormData();
    body.set("file", file);
    try {
      const before = new Set(v.files.map((one) => one.id));
      await api(`/api/mr/visits/${v.id}/files`, { body });
      const fresh = await queries.fetchQuery({ queryKey: ["mr", "visit", v.id], queryFn: () => api<VisitPage>(`/api/mr/visits/${v.id}`), staleTime: 0 });
      const added = fresh?.visit.files.filter((one) => !before.has(one.id)).map((one) => one.id) ?? [];
      setJustSent((all) => [...all, ...added]);
      setSending((all) => all.filter((one) => one.key !== key));
    } catch (error) {
      const said = error instanceof Error && error.message ? error.message : "It didn't go through.";
      setSending((all) => all.map((one) => (one.key === key ? { ...one, failed: said } : one)));
    }
  };
  const addFile = (file: File | undefined) => {
    if (!file) return;
    const key = Date.now() + Math.random();
    setSending((all) => [...all, { key, file, failed: null }]);
    void send(key, file);
  };
  const takeOrder = () =>
    action.run(async () => {
      navigate(`/orders/new?customer=${c.id}&visit=${v.id}`);
    });
  const finish = (meeting: Meeting) =>
    action.run(async () => {
      const met = meeting === "met";
      const { place } = await whereAmI();
      const answered = lines.filter((one) => one.reaction);
      // Productive (22 Dec 2026): yes with an order or a doctor who already prescribes; a doctor who
      // only says they will prescribe stays pending, and the team lead decides.
      const prescribes = answered.some((one) => one.reaction === "prescribes");
      const ordered = data.placed.length > 0;
      const body: CloseCallInput = {
        meeting,
        objectives: purpose ? [purpose] : met ? [] : ["business_call"],
        products: met ? lines.map((one) => ({ medicineId: one.medicineId, promoted: true, reaction: one.reaction })) : [],
        nature: met ? (ordered ? "both" : "promotional") : null,
        outcome: ordered ? "business" : "none",
        productive: !met ? "no" : ordered || prescribes ? "yes" : "pending",
        notes: note.trim() || null,
        nextDay,
        place,
      };
      await api(`/api/mr/visits/${v.id}/close`, { body });
      localStorage.removeItem(storeKey(v.id));
      await refresh();
      navigate("/field");
    });

  const found = find.trim()
    ? data.medicines.filter((one) => one.name.toLowerCase().includes(find.trim().toLowerCase()) && !lines.some((line) => line.medicineId === one.id)).slice(0, 6)
    : [];
  const ready = here && purpose !== "" && lines.every((one) => one.reaction);
  const sub = [c.specialty ?? c.detail, c.worksAt?.name ?? c.city].filter(Boolean).join(" · ");

  const purposeCard = (
    <label className={`${CARD} flex h-12 items-center justify-between gap-3 py-0`}>
      <span className="text-[13.5px] text-slate-500">Purpose</span>
      <select
        value={purpose}
        onChange={(event) => setPurpose(event.target.value)}
        className="min-w-0 flex-1 appearance-none bg-transparent text-right text-[14.5px] font-semibold text-slate-900 outline-none"
        aria-label="Purpose of the visit"
      >
        <option value="">Pick the purpose</option>
        {OBJECTIVES.map((one) => (
          <option key={one} value={one}>{OBJECTIVE_WORDS[one as Objective]}</option>
        ))}
      </select>
    </label>
  );

  const medicinesCard = (
    <section className={CARD}>
      <Head title="Medicines discussed" note={lines.length ? "Their answer" : undefined} />
      {lines.map((line) => (
        <div key={line.medicineId} className="border-t border-slate-200 py-2">
          <div className="flex items-center justify-between gap-2">
            <b className="truncate text-[14.5px] font-semibold text-slate-900">{line.name}</b>
            <button
              type="button"
              aria-label={`Remove ${line.name}`}
              onClick={() => setLines((all) => all.filter((one) => one.medicineId !== line.medicineId))}
              className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X size={15} />
            </button>
          </div>
          <div className="mt-1.5 grid grid-cols-2 gap-1.5" role="radiogroup" aria-label={`How they took ${line.name}`}>
            {ANSWERS.map((answer) => {
              const on = line.reaction === answer.key;
              return (
                <button
                  key={answer.key}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setLines((all) => all.map((one) => (one.medicineId === line.medicineId ? { ...one, reaction: answer.key } : one)))}
                  className={`h-9 rounded-[10px] border-[1.5px] text-[13px] transition-colors ${on ? `${answer.tone} font-semibold` : "border-slate-300 font-medium text-slate-600 hover:border-slate-400"}`}
                >
                  {answer.word}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {finding ? (
        <div className="border-t border-slate-200 pt-2">
          <input
            autoFocus
            value={find}
            onChange={(event) => setFind(event.target.value)}
            placeholder="Type a medicine"
            aria-label="Find a medicine"
            className="h-10 w-full rounded-xl border-[1.5px] border-slate-300 px-3 text-sm outline-none focus:border-sky-600"
          />
          {found.map((one) => (
            <button
              key={one.id}
              type="button"
              onClick={() => {
                setLines((all) => [...all, { medicineId: one.id, name: [one.name, one.strength].filter(Boolean).join(" "), reaction: null }]);
                setFind("");
                setFinding(false);
              }}
              className="block w-full rounded-lg px-2 py-2 text-left text-sm hover:bg-slate-50"
            >
              {[one.name, one.strength].filter(Boolean).join(" ")}
            </button>
          ))}
        </div>
      ) : (
        <button type="button" onClick={() => setFinding(true)} className={`flex w-full items-center gap-2 pt-2 text-sm font-semibold text-sky-700 ${lines.length ? "border-t border-slate-200" : ""}`}>
          <Plus size={16} /> Add a medicine
        </button>
      )}
    </section>
  );

  const samplesCard = (
    <section className={CARD}>
      <Head title="Samples given" note={data.samplesGiven.length ? undefined : `You hold ${data.samplesHeld}`} />
      {data.samplesGiven.map((one) => (
        <div key={`${one.medicineId}-${one.kind}`} className="flex items-center justify-between border-t border-slate-200 py-2 text-sm">
          <span className="font-semibold text-slate-900">{one.name}</span>
          <span className="text-slate-600">{one.qty} {one.kind === "gifts" ? "gifts" : "samples"}</span>
        </div>
      ))}
      <button type="button" onClick={() => setGiving(true)} className={`flex w-full items-center gap-2 pt-2 text-sm font-semibold text-sky-700 ${data.samplesGiven.length ? "border-t border-slate-200" : ""}`}>
        <Plus size={16} /> Give samples
      </button>
    </section>
  );

  const nextCard = (
    <section className={CARD}>
      <Head title="Next visit" note={nextDay ? dayWords(nextDay) : "None set"} />
      <div className="grid grid-cols-4 gap-1.5">
        {AWAY.map((one) => {
          const day = shiftDay(today, one.days);
          const on = nextDay === day;
          return (
            <Chip key={one.label} on={on} onClick={() => setNextDay(on ? null : day)}>
              {one.label}
            </Chip>
          );
        })}
        <Chip on={Boolean(nextDay) && !AWAY.some((one) => shiftDay(today, one.days) === nextDay)} onClick={() => setPicking((open) => !open)}>
          <Calendar size={15} /> Pick
        </Chip>
      </div>
      {picking && (
        <input
          type="date"
          aria-label="Next visit day"
          min={shiftDay(today, 1)}
          max={shiftDay(today, 60)}
          value={nextDay ?? ""}
          onChange={(event) => setNextDay(event.target.value || null)}
          className="mt-2 h-10 w-full rounded-xl border-[1.5px] border-slate-300 px-3 text-sm"
        />
      )}
    </section>
  );

  const filesCard = (
    <section className="flex flex-col gap-2">
      {(v.files.length > 0 || sending.length > 0) && (
        <div className={`${CARD} flex flex-col gap-2`}>
          <div className="flex items-center justify-between text-[13px]">
            <span className="font-semibold text-slate-900">Photos and files</span>
            <span className="text-slate-500">
              {sending.some((one) => !one.failed) ? "Sending…" : `${v.files.length} of 6 · saved to this visit`}
            </span>
          </div>
          <ul className="flex flex-col gap-1.5">
            {v.files.map((one) => (
              <li key={one.id}>
                <a
                  href={`/api/mr/visits/${v.id}/files/${one.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className={`flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-[13px] hover:bg-slate-50 ${justSent.includes(one.id) ? "tag-in" : ""}`}
                >
                  {one.mime.startsWith("image/") ? (
                    <img src={`/api/mr/visits/${v.id}/files/${one.id}`} alt="" className="size-10 shrink-0 rounded-lg object-cover ring-1 ring-slate-200" />
                  ) : (
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500"><FileText size={18} /></span>
                  )}
                  <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{one.name}</span>
                  <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 size={15} /> Uploaded
                  </span>
                </a>
              </li>
            ))}
            {sending.map((one) => (
              <li key={one.key} className={`flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-[13px] ${one.failed ? "bg-red-50" : ""}`}>
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500">
                  {one.failed ? <TriangleAlert size={18} className="text-red-600" /> : <Loader2 size={18} className="animate-spin motion-reduce:animate-none" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-slate-800">{one.file.name}</span>
                  <span className={`block text-xs ${one.failed ? "text-red-700" : "text-slate-500"}`}>{one.failed ?? "Uploading…"}</span>
                </span>
                {one.failed && (
                  <span className="flex shrink-0 items-center gap-1">
                    <button type="button" className="flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-sky-700 hover:bg-white" onClick={() => void send(one.key, one.file)}>
                      <RotateCw size={14} /> Try again
                    </button>
                    <button type="button" aria-label={`Drop ${one.file.name}`} className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-white" onClick={() => setSending((all) => all.filter((x) => x.key !== one.key))}>
                      <X size={14} />
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {noting && (
        <textarea
          autoFocus={!note}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="What to remember about this visit"
          aria-label="Note"
          rows={3}
          className="w-full rounded-2xl border-[1.5px] border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-sky-600"
        />
      )}
      <div className="grid grid-cols-3 gap-1.5">
        <Extra onClick={() => camera.current?.click()} disabled={!here || v.files.length + sending.length >= 6}><Camera size={16} /> Take photo</Extra>
        <Extra onClick={() => upload.current?.click()} disabled={!here || v.files.length + sending.length >= 6}><Upload size={16} /> Upload</Extra>
        <Extra onClick={() => setNoting(true)} disabled={noting}><FileText size={16} /> Note</Extra>
      </div>
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(event) => { addFile(event.target.files?.[0]); event.target.value = ""; }} />
      <input ref={upload} type="file" accept="image/*,application/pdf" className="hidden" onChange={(event) => { addFile(event.target.files?.[0]); event.target.value = ""; }} />
    </section>
  );

  return (
    <div className="-mx-4 -mt-2 flex min-h-[calc(100vh-120px)] flex-col bg-slate-100 sm:mx-auto sm:max-w-5xl sm:rounded-2xl sm:ring-1 sm:ring-slate-200">
      <header className="border-b border-slate-200 bg-white px-4 pt-3 pb-3 sm:rounded-t-2xl sm:px-6">
        <div className="flex items-center gap-2.5">
          <Link to="/field" aria-label="Back to today" className="-ml-1 rounded-lg p-1 text-slate-700 hover:bg-slate-100">
            <ChevronLeft size={22} />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[17px] font-semibold tracking-tight text-slate-900 sm:text-[20px]">{c.name}</h1>
            <p className="truncate text-[12.5px] text-slate-500">{sub}</p>
          </div>
          {here && (
            <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-[#0d2230] px-3 py-1.5 text-[13px] font-semibold text-white tabular-nums">
              <span className="size-2 rounded-full bg-emerald-400" />
              {timer}
            </span>
          )}
        </div>
        {here && (
          <div className="mt-2 flex items-center gap-1.5 text-[12.5px] font-medium text-emerald-700">
            <Check size={14} strokeWidth={2.5} />
            <span className="truncate">
              Checked in {clockOf(v.checkedInAt)}
              {v.distanceM !== null ? ` · ${distanceWords(v.distanceM)} away` : ""}
              {v.workingWith.length ? ` · with ${v.workingWith.map((one) => one.name).join(", ")}` : ""}
            </span>
            <span className="ml-auto flex shrink-0 items-center gap-1 font-normal text-slate-500">
              <CloudUpload size={14} /> Saved
            </span>
          </div>
        )}
      </header>

      {!here ? (
        <div className="flex flex-1 flex-col gap-3 p-3 sm:p-6">
          <div className={`${CARD} py-4`}>
            <p className="text-[14.5px] font-semibold text-slate-900">Not checked in yet</p>
            <p className="mt-0.5 text-[13px] text-slate-600">Press I'm here when you reach {c.name}. Your place is kept with the visit.</p>
            <button type="button" disabled={action.busy || !data.can.checkIn} onClick={arrive} className="mt-3 h-[52px] w-full rounded-[14px] bg-sky-600 text-base font-semibold text-white hover:bg-sky-700 disabled:opacity-50">
              {action.busy ? "One moment…" : "I'm here"}
            </button>
            {!data.can.checkIn && <p className="mt-2 text-[12.5px] text-slate-500">I'm here works on the visit's day, after Start my day on Today.</p>}
          </div>
          <Problem message={action.problem?.message} />
        </div>
      ) : (
        <>
          <div className="grid flex-1 content-start gap-2 p-3 sm:grid-cols-[1.1fr_1fr] sm:gap-3.5 sm:p-6">
            <div className="flex flex-col gap-2 sm:gap-3">
              {purposeCard}
              {medicinesCard}
            </div>
            <div className="flex flex-col gap-2 sm:gap-3">
              {samplesCard}
              {nextCard}
              {filesCard}
              <div className="flex flex-wrap gap-x-4 gap-y-1 px-1 pt-1 text-[13px] font-semibold text-sky-700">
                {data.can.book && (
                  <button type="button" onClick={takeOrder} className="flex items-center gap-1.5 hover:underline">
                    <ShoppingCart size={14} /> {data.placed.length ? "Take another order" : "Take an order"}
                  </button>
                )}
                <button type="button" onClick={onFullReport} className="hover:underline">Full report</button>
              </div>
            </div>
          </div>
          <footer className="sticky bottom-[var(--bottom-nav,0px)] flex flex-col gap-2 border-t border-slate-200 bg-white px-4 pt-3 pb-4 sm:flex-row sm:items-center sm:rounded-b-2xl sm:px-6">
            <Problem message={action.problem?.message} />
            {!ready && (
              <p className="text-[12.5px] text-slate-500 sm:flex-1">
                {!purpose ? "Pick the purpose" : "Give each medicine their answer"} to finish.
              </p>
            )}
            <div className="flex gap-2 sm:ml-auto">
              <button type="button" onClick={() => setNotSeen(true)} className="h-[52px] shrink-0 rounded-[14px] border-[1.5px] border-slate-300 px-4 text-[15px] font-semibold text-slate-900 hover:bg-slate-50">
                Couldn't see them
              </button>
              <button
                type="button"
                disabled={!ready || action.busy}
                onClick={() => finish("met")}
                className="flex h-[52px] flex-1 items-center justify-center gap-2 rounded-[14px] bg-emerald-700 px-6 text-base font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 sm:w-60 sm:flex-none"
              >
                <Check size={18} /> {action.busy ? "Finishing…" : "Finish visit"}
              </button>
            </div>
          </footer>
        </>
      )}

      {starting && (
        <StartWorkingDialog
          onClose={() => {
            setStarting(false);
            // Once the day is started there, the check-in goes on by itself; closed without starting, nothing.
            void queries.fetchQuery({ queryKey: ["mr", "home"], queryFn: () => api<MrHome>("/api/mr/home"), staleTime: 0 }).then((home) => {
              if (home.day) arrive();
            });
          }}
        />
      )}
      {giving && <GiveSamplesDialog visitId={v.id} doctor={c.name} onClose={() => setGiving(false)} />}
      {notSeen && <NotSeenSheet name={c.name} busy={action.busy} onPick={(meeting) => finish(meeting)} onClose={() => setNotSeen(false)} />}
    </div>
  );
}

function NotSeenSheet({ name, busy, onPick, onClose }: { name: string; busy: boolean; onPick: (meeting: Meeting) => void; onClose: () => void }) {
  const [picked, setPicked] = useState<Meeting | null>(null);
  const options: Meeting[] = ["not_met", "unavailable", "cancelled"];
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#0d2230]/50 sm:items-center" role="dialog" aria-modal aria-label={`Couldn't see ${name}`}>
      <div className="w-full max-w-md rounded-t-3xl bg-white px-5 pt-3 pb-6 sm:rounded-2xl">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300 sm:hidden" />
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-[19px] font-semibold tracking-tight text-slate-900">You came but couldn't see them</h2>
            <p className="text-[13px] text-slate-500">{name} · the visit is closed as not met</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-slate-500 hover:bg-slate-100">
            <X size={20} />
          </button>
        </div>
        <div className="mt-2 divide-y divide-slate-200">
          {options.map((one) => (
            <label key={one} className="flex h-[52px] cursor-pointer items-center gap-3 text-[15px] font-medium text-slate-900">
              <input type="radio" name="met" className="size-5 accent-slate-900" checked={picked === one} onChange={() => setPicked(one)} />
              {MEETING_WORDS[one]}
            </label>
          ))}
        </div>
        <button
          type="button"
          disabled={!picked || busy}
          onClick={() => picked && onPick(picked)}
          className="mt-4 h-[54px] w-full rounded-[14px] bg-[#0d2230] text-base font-semibold text-white disabled:opacity-50"
        >
          Close the visit
        </button>
      </div>
    </div>
  );
}

function Head({ title, note }: { title: string; note?: string }) {
  return (
    <div className="mb-1.5 flex items-baseline justify-between">
      <b className="text-[13.5px] font-semibold text-slate-900">{title}</b>
      {note && <span className="text-xs text-slate-500">{note}</span>}
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`flex h-9 items-center justify-center gap-1 rounded-[10px] border-[1.5px] text-[13px] ${on ? "border-[#0d2230] bg-[#0d2230] font-semibold text-white" : "border-slate-300 font-medium text-slate-800 hover:border-slate-400"}`}
    >
      {children}
    </button>
  );
}

function Extra({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex h-10 items-center justify-center gap-1.5 rounded-[10px] border-[1.5px] border-dashed border-slate-300 bg-white text-[13px] font-semibold text-sky-700 hover:bg-sky-50 disabled:opacity-40"
    >
      {children}
    </button>
  );
}

const dayWords = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-PH", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
