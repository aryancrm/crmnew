// The one place a file's text is read (docs/PLAN.md 44). Every module that needs words out of a
// paper, a photo, a screenshot or a scanned PDF asks here: the scan-and-fill on the finance and
// books forms (vision.ts), the read-in-the-background jobs (jobs.ts), and whatever comes next.
//
// How it reads, cheapest first, all on our own servers and free:
// 1. A PDF that already has text inside: that text, at once (unpdf). It is already searchable.
// 2. A scanned PDF, a photo or a screenshot: the document reader (workers/ocr, TrulyFreeOCR with
//    Tesseract) when OCR_URL is set. It gives the text, every word with its box and confidence,
//    and a searchable copy of the PDF.
// 3. Without the reader: a photo or screenshot is read here with tesseract.js (text only); a
//    scanned PDF can't be, and says so.

import sharp from "sharp";
import { createWorker, type Worker } from "tesseract.js";
import { extractText, getDocumentProxy } from "unpdf";
import type { IncomingFile } from "../files/store";
import { Refusal } from "../http";
import type { OcrEngineKind, OcrPage } from "../types";

export type ReadOut = {
  text: string;
  /** Every word with its box, per page (the reader only; [] otherwise). */
  pages: OcrPage[];
  pageCount: number;
  /** A searchable copy (the reader on a scan or a photo); null when the file is already searchable or no reader. */
  searchablePdf: Uint8Array | null;
  engine: OcrEngineKind;
  /** The file already carried its text (a PDF made on a computer). */
  hadTextLayer: boolean;
};

/** A read that failed: `retry` when trying again later may work (the reader busy, down or slow). */
export class ReadFailed extends Error {
  constructor(
    message: string,
    readonly retry: boolean,
  ) {
    super(message);
  }
}

export const READ_MAX_BYTES = 15 * 1024 * 1024;
const PDF = "application/pdf";
const PICTURE = /^image\/(png|jpeg|webp|gif|bmp|tiff|avif|heic|heif)$/i;
/** What the reader takes as it is; any other picture is turned into PNG first. */
const READER_PICTURE = /^image\/(png|jpeg|tiff|bmp|gif)$/i;
/** A page with fewer letters than this is taken for a scan, not a typed PDF. */
const TEXT_PER_PAGE = 25;

export const readerUrl = (): string | null => process.env.OCR_URL?.trim().replace(/\/+$/, "") || null;

/** The kinds of file a read takes (the type the browser sent, or the name's ending). */
export function readableType(file: { name: string; mime: string }): "pdf" | "picture" | null {
  if (file.mime === PDF || /\.pdf$/i.test(file.name)) return "pdf";
  if (PICTURE.test(file.mime) || /\.(png|jpe?g|webp|gif|bmp|tiff?|avif|heic|heif)$/i.test(file.name)) return "picture";
  return null;
}

export async function readerStatus(): Promise<{ configured: boolean; up: boolean; languages: string[]; busy: number; waiting: number }> {
  const url = readerUrl();
  if (!url) return { configured: false, up: false, languages: [], busy: 0, waiting: 0 };
  try {
    const res = await fetch(`${url}/health`, { signal: AbortSignal.timeout(4000) });
    const body = (await res.json()) as { languages?: string[]; busy?: number; waiting?: number };
    return { configured: true, up: res.ok, languages: body.languages ?? [], busy: body.busy ?? 0, waiting: body.waiting ?? 0 };
  } catch {
    return { configured: true, up: false, languages: [], busy: 0, waiting: 0 };
  }
}

/** Reads a file's text: see the top of this file for the order. */
export async function readDocument(file: IncomingFile, opts: { lang?: string } = {}): Promise<ReadOut> {
  const type = readableType(file);
  if (!type) throw new Refusal(400, "invalid", "Send a PDF, a photo or a screenshot to read.", "file");
  if (file.bytes.byteLength === 0) throw new Refusal(400, "invalid", "That file is empty.", "file");
  if (file.bytes.byteLength > READ_MAX_BYTES) throw new Refusal(400, "invalid", "That file is over 15 MB.", "file");
  const lang = opts.lang ?? "eng";

  if (type === "pdf") {
    const layer = await pdfTextLayer(file.bytes);
    if (layer.text.replace(/\s+/g, "").length >= TEXT_PER_PAGE * Math.max(1, layer.pageCount))
      return { text: layer.text, pages: [], pageCount: layer.pageCount, searchablePdf: null, engine: "text_layer", hadTextLayer: true };
    if (readerUrl()) return { ...(await askReader(file.bytes, PDF, file.name, lang)), hadTextLayer: false };
    if (layer.text.trim())
      return { text: layer.text, pages: [], pageCount: layer.pageCount, searchablePdf: null, engine: "text_layer", hadTextLayer: true };
    throw new ReadFailed("This PDF is a scan; reading scans needs the document reader, which isn't switched on here.", false);
  }

  if (readerUrl()) {
    const picture = READER_PICTURE.test(file.mime) && !/jpe?g/i.test(file.mime)
      ? { bytes: file.bytes, mime: file.mime }
      : { bytes: new Uint8Array(await sharp(file.bytes, { limitInputPixels: 60_000_000 }).rotate().png().toBuffer()), mime: "image/png" };
    return { ...(await askReader(picture.bytes, picture.mime, file.name, lang)), hadTextLayer: false };
  }
  const text = await readPictureHere(file.bytes);
  return { text, pages: [], pageCount: 1, searchablePdf: null, engine: "tesseract_js", hadTextLayer: false };
}

/** A PDF's own text and its number of pages (empty text for a scan or a broken file). */
export async function pdfTextLayer(bytes: Uint8Array): Promise<{ text: string; pageCount: number }> {
  try {
    const doc = await getDocumentProxy(new Uint8Array(bytes));
    const out = await extractText(doc, { mergePages: true });
    return { text: String(out.text ?? "").trim(), pageCount: out.totalPages ?? doc.numPages ?? 1 };
  } catch {
    return { text: "", pageCount: 0 };
  }
}

async function askReader(bytes: Uint8Array, mime: string, name: string, lang: string): Promise<Omit<ReadOut, "hadTextLayer">> {
  const url = readerUrl()!;
  let res: Response;
  try {
    res = await fetch(`${url}/ocr?lang=${encodeURIComponent(lang)}&pdf=1`, {
      method: "POST",
      headers: {
        "content-type": mime,
        "x-file-name": encodeURIComponent(name).slice(0, 200),
        ...(process.env.OCR_TOKEN ? { authorization: `Bearer ${process.env.OCR_TOKEN}` } : {}),
      },
      body: new Uint8Array(bytes),
      signal: AbortSignal.timeout(Number(process.env.OCR_TIMEOUT_MS ?? 330_000)),
    });
  } catch {
    throw new ReadFailed("The document reader didn't answer.", true);
  }
  const body = (await res.json().catch(() => ({}))) as { text?: string; pages?: OcrPage[]; pdf?: string | null; error?: string };
  if (!res.ok)
    throw new ReadFailed(body.error ?? `The document reader refused (${res.status}).`, res.status === 503 || res.status === 504 || res.status >= 500);
  const pages = Array.isArray(body.pages) ? body.pages : [];
  const lines = textFromWords(pages);
  return {
    text: lines || (body.text ?? "").replace(/^page \d+\s*\n=+\s*$/gim, "").trim(),
    pages,
    pageCount: Math.max(pages.length, 1),
    searchablePdf: body.pdf ? new Uint8Array(Buffer.from(body.pdf, "base64")) : null,
    engine: "trulyfreeocr",
  };
}

/**
 * The page's lines again, from its words' boxes: the reader's own text runs a page into one line,
 * and the forms' fields are found line by line (a PO number, a total at a line's end). Words whose
 * middles are within half a word's height are on one line, read left to right; a wide gap (a
 * table's next column) keeps two spaces. Pages are parted by a blank line.
 */
export function textFromWords(pages: OcrPage[]): string {
  return pages
    .map((page) => {
      const words = page.words
        .filter((word) => word.word.trim())
        .map((word) => ({ ...word, mid: (word.y1 + word.y2) / 2, h: Math.max(1, word.y2 - word.y1) }))
        .sort((a, b) => a.mid - b.mid);
      const lines: { mid: number; h: number; words: typeof words }[] = [];
      for (const word of words) {
        const line = lines.at(-1);
        if (line && Math.abs(line.mid - word.mid) <= Math.max(line.h, word.h) * 0.5) {
          line.words.push(word);
          line.mid = line.words.reduce((sum, w) => sum + w.mid, 0) / line.words.length;
          line.h = line.words.reduce((sum, w) => sum + w.h, 0) / line.words.length;
        } else lines.push({ mid: word.mid, h: word.h, words: [word] });
      }
      return lines
        .map((line) => {
          const sorted = line.words.sort((a, b) => a.x1 - b.x1);
          return sorted
            .map((word, i) => (i === 0 ? "" : word.x1 - sorted[i - 1]!.x2 > line.h * 1.5 ? "  " : " ") + word.word)
            .join("");
        })
        .join("\n");
    })
    .filter(Boolean)
    .join("\n\n");
}

// ---- Without the reader: a picture read on the API's own computer (tesseract.js), text only.

let tesseractWorker: Promise<Worker> | null = null;
function localWorker(): Promise<Worker> {
  if (!tesseractWorker) {
    tesseractWorker = createWorker("eng").catch((err) => {
      tesseractWorker = null;
      throw err;
    });
  }
  return tesseractWorker;
}

export async function preprocessImage(bytes: Uint8Array): Promise<{ buffer: Buffer; mime: "image/png" }> {
  const base = sharp(bytes).rotate().grayscale();
  const meta = await base.metadata().catch(() => ({ width: 0 }));
  const targetWidth = Math.max(meta.width ?? 0, 1600);
  const buffer = await base
    .resize({ width: targetWidth, withoutEnlargement: false, kernel: "lanczos3" })
    .sharpen()
    .png()
    .toBuffer();
  return { buffer, mime: "image/png" };
}

/** A photo's text read here; a second, higher-contrast pass when the first finds little (thermal receipts). */
export async function readPictureHere(bytes: Uint8Array): Promise<string> {
  try {
    const worker = await localWorker();
    const { buffer } = await preprocessImage(bytes);
    const first = await worker.recognize(buffer);
    const t1 = (first.data.text ?? "").trim();
    if (t1.replace(/\s+/g, "").length >= 40) return t1;
    const boosted = await sharp(bytes)
      .rotate()
      .grayscale()
      .resize({ width: 1800, withoutEnlargement: false, kernel: "lanczos3" })
      .clahe({ width: 32, height: 32 })
      .sharpen()
      .png()
      .toBuffer();
    const second = await worker.recognize(boosted);
    const t2 = (second.data.text ?? "").trim();
    return t2.length > t1.length ? t2 : t1;
  } catch {
    return "";
  }
}
