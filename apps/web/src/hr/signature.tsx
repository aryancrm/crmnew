// A person's own e-signature, drawn with a finger or the mouse or uploaded as a photo of a
// signature on paper (the paper made transparent), kept as a PNG and placed above their name on
// their leave and forms. Drawing or uploading again replaces it (the old one stays on record for
// papers already signed). On My Profile, as the HR Portal's "Profile → My e-signature".

import type { MySignature } from "@2mg/api/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ImageUp, PenLine } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { Button, CARD, Dialog, Problem, useAction } from "../ui";
import { signatureFromPhoto, trimmedPng } from "./signature-photo";

type Way = "draw" | "upload";

/** The person's signature box: theirs as saved, and buttons to draw or upload one. */
export function MySignatureCard({ inProfile = false }: { inProfile?: boolean }) {
  const query = useQuery({
    queryKey: ["signature"],
    queryFn: () => api<MySignature>("/api/hr/signature"),
  });
  const [way, setWay] = useState<Way | null>(null);
  const signature = query.data?.signature ?? null;
  return (
    <section
      className={
        inProfile
          ? "flex min-w-0 flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
          : `${CARD} flex flex-wrap items-center justify-between gap-3 p-4`
      }
    >
      <div className="min-w-0">
        <div className={inProfile ? "text-base font-semibold text-ink" : "text-sm font-semibold text-slate-900"}>
          {inProfile ? "My e-signature" : "Your signature"}
        </div>
        <div className="text-xs text-slate-500">
          {signature
            ? "Placed above your name on your leave and forms."
            : "Add it once: it is placed above your name on your leave and forms, and needed to send a form."}
        </div>
      </div>
      <div className={inProfile ? "flex flex-col items-start gap-3" : "flex items-center gap-3"}>
        {signature ? (
          <img
            src={signature.image}
            alt="Your signature"
            className={`${inProfile ? "h-24 w-full" : "h-12 max-w-48"} rounded-lg border border-slate-200 bg-white object-contain`}
          />
        ) : (
          inProfile && (
            <div className="grid h-24 w-full place-items-center rounded-lg border border-dashed border-slate-300 text-xs text-slate-500">
              No e-signature yet
            </div>
          )
        )}
        <div className="flex flex-wrap gap-2">
          <Button small onClick={() => setWay("draw")}>
            <PenLine size={14} /> {signature ? "Draw a new one" : "Draw my signature"}
          </Button>
          <Button small onClick={() => setWay("upload")}>
            <ImageUp size={14} /> Upload a photo
          </Button>
        </div>
      </div>
      {way && <SignatureDialog start={way} onClose={() => setWay(null)} />}
    </section>
  );
}

/** Draw the signature, or upload a photo of it; saved as the person's e-signature. */
export function SignatureDialog({ onClose, start = "draw" }: { onClose: () => void; start?: Way }) {
  const queries = useQueryClient();
  const action = useAction();
  const [way, setWay] = useState<Way>(start);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  // Upload: the cleaned-up photo, shown before it is saved.
  const picker = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [reading, setReading] = useState(false);
  const [photoProblem, setPhotoProblem] = useState<string | null>(null);
  const [over, setOver] = useState(false);

  useEffect(() => {
    if (way !== "draw") return;
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    context.lineWidth = 2.5;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = "#0f172a";
    setDrawn(false);
  }, [way]);
  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo.url);
  }, [photo]);

  const point = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) / box.width) * event.currentTarget.width,
      y: ((event.clientY - box.top) / box.height) * event.currentTarget.height,
    };
  };
  const clear = () => {
    const element = canvas.current;
    element?.getContext("2d")?.clearRect(0, 0, element.width, element.height);
    setDrawn(false);
  };
  const choose = async (file: File | undefined) => {
    if (picker.current) picker.current.value = "";
    if (!file) return;
    setPhotoProblem(null);
    setReading(true);
    try {
      const blob = await signatureFromPhoto(file);
      setPhoto({ blob, url: URL.createObjectURL(blob) });
    } catch (failure) {
      setPhoto(null);
      setPhotoProblem(failure instanceof Error ? failure.message : "The photo couldn't be read.");
    } finally {
      setReading(false);
    }
  };
  const save = () =>
    action.run(async () => {
      let blob: Blob | null = null;
      if (way === "upload") blob = photo?.blob ?? null;
      else if (canvas.current) blob = await trimmedPng(canvas.current);
      if (!blob) throw new Error("Add your signature first.");
      if (blob.size > 1024 * 1024) throw new Error("The signature image is over 1 MB. Use a smaller photo.");
      const body = new FormData();
      body.set("file", new File([blob], "signature.png", { type: "image/png" }));
      await api("/api/hr/signature", { body });
      await queries.invalidateQueries({ queryKey: ["signature"] });
      onClose();
    });
  const ready = way === "draw" ? drawn : Boolean(photo);

  return (
    <Dialog
      title="My e-signature"
      sub={way === "draw" ? "Sign inside the box with your mouse or finger." : "A clear photo of your signature in dark ink on white paper."}
      onClose={onClose}
      busy={action.busy}
    >
      <div className="flex flex-col gap-3">
        <div role="tablist" aria-label="How to add it" className="flex gap-1 rounded-lg bg-slate-100 p-1">
          {(
            [
              ["draw", PenLine, "Draw"],
              ["upload", ImageUp, "Upload a photo"],
            ] as const
          ).map(([key, Icon, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={way === key}
              onClick={() => setWay(key)}
              disabled={action.busy}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold ${
                way === key ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
        {way === "draw" ? (
          <canvas
            ref={canvas}
            width={600}
            height={200}
            aria-label="Signature box"
            className="h-40 w-full touch-none rounded-xl border border-dashed border-slate-300 bg-white"
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              last.current = point(event);
            }}
            onPointerMove={(event) => {
              const from = last.current;
              const context = event.currentTarget.getContext("2d");
              if (!from || !context) return;
              const to = point(event);
              context.beginPath();
              context.moveTo(from.x, from.y);
              context.lineTo(to.x, to.y);
              context.stroke();
              last.current = to;
              setDrawn(true);
            }}
            onPointerUp={() => {
              last.current = null;
            }}
            onPointerLeave={() => {
              last.current = null;
            }}
          />
        ) : (
          <div className="flex flex-col gap-2">
            <input
              ref={picker}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(event) => void choose(event.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => picker.current?.click()}
              disabled={reading || action.busy}
              onDragOver={(event) => {
                event.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setOver(false);
                void choose(event.dataTransfer.files[0]);
              }}
              className={`grid h-40 w-full place-items-center overflow-hidden rounded-xl border border-dashed p-3 hover:border-brand ${
                over ? "border-brand bg-brand/5" : "border-slate-300 bg-white"
              }`}
            >
              {reading ? (
                <span className="text-sm text-slate-500">Cleaning up the photo…</span>
              ) : photo ? (
                <img src={photo.url} alt="Your signature from the photo" className="max-h-[8.5rem] max-w-full object-contain" />
              ) : (
                <span className="flex flex-col items-center gap-1 text-sm text-slate-500">
                  <ImageUp size={22} className="text-slate-400" />
                  <span className="font-semibold text-brand">Choose a photo or drop it here</span>
                  <span className="text-xs">JPG or PNG. The paper is removed; only the ink is kept.</span>
                </span>
              )}
            </button>
            {photo && (
              <p className="text-xs text-slate-500">This is how it will appear on your forms. Not right? Choose another photo.</p>
            )}
          </div>
        )}
        <Problem message={photoProblem ?? action.problem?.message} />
        <div className="flex justify-between gap-2 border-t border-slate-100 pt-4">
          {way === "draw" ? (
            <Button variant="quiet" onClick={clear} disabled={action.busy || !drawn}>
              Clear
            </Button>
          ) : (
            <Button variant="quiet" onClick={() => picker.current?.click()} disabled={action.busy || reading || !photo}>
              Choose another photo
            </Button>
          )}
          <div className="flex gap-2">
            <Button onClick={onClose} disabled={action.busy}>
              Cancel
            </Button>
            <Button variant="primary" onClick={save} disabled={action.busy || reading || !ready}>
              {action.busy ? "Saving…" : "Save signature"}
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
