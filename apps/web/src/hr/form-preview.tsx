// The HR Portal's Word form shown in the page (its FilePreview): before sending, "Preview — not
// sent yet" (nothing saved); a filed form, signed so far, with a Download button.

import type { ApiError, FormInput } from "@2mg/api/types";
import { renderAsync } from "docx-preview";
import { Download } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ApiFailure } from "../api";
import { Button, Dialog, Problem } from "../ui";

/** The Word file from the API, or the refusal it answered with. */
async function wordFile(path: string, body?: FormInput): Promise<{ blob: Blob; name: string }> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: body ? "POST" : "GET",
      credentials: "include",
      headers: body ? { "content-type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiFailure(0, "offline", "Can't reach the server. Check your connection and try again.");
  }
  if (!response.ok) {
    const error = ((await response.json().catch(() => null)) as Partial<ApiError> | null)?.error;
    throw new ApiFailure(
      response.status,
      error?.code ?? "failed",
      error?.message ?? `The server answered ${response.status}.`,
      error?.field,
      error?.fields,
    );
  }
  const name = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "Form.docx";
  return { blob: await response.blob(), name };
}

/** Checks a form as it would be sent and returns its Word file (nothing is saved). */
export const previewForm = (input: FormInput) => wordFile("/api/hr/forms/preview", input);

export function WordForm({
  title,
  load,
  onClose,
  downloadable = false,
}: {
  title: string;
  load: () => Promise<{ blob: Blob; name: string }>;
  onClose: () => void;
  downloadable?: boolean;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const [file, setFile] = useState<{ blob: Blob; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Opened once: a caller may pass a new function on every render.
  const first = useRef(load);
  useEffect(() => {
    let alive = true;
    first
      .current()
      .then(async (found) => {
        if (!alive || !holder.current) return;
        setFile(found);
        await renderAsync(found.blob, holder.current, undefined, {
          className: "docx",
          inWrapper: true,
          ignoreLastRenderedPageBreak: true,
        });
      })
      .catch((failure: unknown) => {
        if (alive) setError(failure instanceof Error ? failure.message : "Could not open the form.");
      });
    return () => {
      alive = false;
    };
  }, []);
  const download = () => {
    if (!file) return;
    const url = URL.createObjectURL(file.blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    link.click();
    URL.revokeObjectURL(url);
  };
  return (
    <Dialog title={title} sub={file?.name} onClose={onClose} wide>
      <div className="flex flex-col gap-3">
        <Problem message={error} />
        {!file && !error && <p className="text-sm text-slate-500">Opening the form…</p>}
        {/* Pictures keep the size the Word form gives them: the page's own "no wider than its box"
            rule drew the floating e-signatures 0 wide, so they vanished (the user, 23 Dec). */}
        <div
          ref={holder}
          className="max-h-[70vh] overflow-auto rounded-lg bg-slate-100 [&_.docx-wrapper]:bg-slate-100 [&_.docx-wrapper]:p-2 [&_img]:max-w-none"
        />
        {downloadable && file && (
          <div className="flex justify-end">
            <Button onClick={download}>
              <Download size={14} /> Download
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  );
}

/** A filed form's Word file, signed so far. */
export const formFile = (id: number) => () => wordFile(`/api/hr/forms/${id}/docx`);
