// Reading a file's text, for any screen (PLAN 44): the file is handed in to /api/ocr/jobs, read in
// the background by the document reader, and asked about until it is done. The screen fills its
// fields from the answer; the person checks them and changes what is wrong.

import type { OcrDocKind, OcrJob } from "@2mg/api/types";
import { useCallback, useRef, useState } from "react";
import { api } from "../api";

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** A read waits this long at most on the screen (the reader's own limit is five minutes). */
const LONGEST = 6 * 60 * 1000;

/** Hands a file in and waits for its read. Resolves with the job, done or failed. */
export async function readFile(
  file: File,
  opts: { purpose?: string; kind?: OcrDocKind; lang?: string; stopped?: () => boolean } = {},
): Promise<OcrJob> {
  const form = new FormData();
  form.set("file", file);
  if (opts.purpose) form.set("purpose", opts.purpose);
  if (opts.kind) form.set("kind", opts.kind);
  if (opts.lang) form.set("lang", opts.lang);
  let job = await api<OcrJob>("/api/ocr/jobs", { method: "POST", body: form });
  const started = Date.now();
  while ((job.status === "queued" || job.status === "running") && Date.now() - started < LONGEST && !opts.stopped?.()) {
    await pause(job.status === "queued" ? 1500 : 1000);
    job = await api<OcrJob>(`/api/ocr/jobs/${job.id}`);
  }
  return job;
}

/** One read at a time for a field or a form: the latest file wins, an older answer is dropped. */
export function useReadFile(opts: { purpose?: string; kind?: OcrDocKind; lang?: string } = {}) {
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<OcrJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);
  const { purpose, kind, lang } = opts;

  const read = useCallback(
    async (file: File): Promise<OcrJob | null> => {
      const mine = ++latest.current;
      setBusy(true);
      setError(null);
      try {
        const done = await readFile(file, { purpose, kind, lang, stopped: () => mine !== latest.current });
        if (mine !== latest.current) return null;
        setJob(done);
        if (done.status === "failed") setError(done.error ?? "It couldn't be read.");
        else if (done.status !== "done") setError("It is still being read; type it in for now.");
        return done.status === "done" ? done : null;
      } catch (failure) {
        if (mine === latest.current) setError(failure instanceof Error ? failure.message : "It couldn't be read.");
        return null;
      } finally {
        if (mine === latest.current) setBusy(false);
      }
    },
    [purpose, kind, lang],
  );

  const clear = useCallback(() => {
    latest.current++;
    setBusy(false);
    setJob(null);
    setError(null);
  }, []);

  return { read, busy, job, error, clear };
}
