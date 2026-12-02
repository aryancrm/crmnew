// Two-stage OCR & plug-and-play AI Vision extractor:
// - Free Local Mode (default, ₱0 cost): unpdf for digital PDFs + sharp preprocessing & tesseract.js for photos.
// - AI Vision Mode (when GEMINI_API_KEY or OPENAI_API_KEY is set in apps/api/.env): multimodal structured JSON.

import sharp from "sharp";
import { createWorker, type Worker } from "tesseract.js";
import { extractText } from "unpdf";
import type { Database } from "../db/index";
import type { OcrDocKind, OcrProviderKind, OcrResult } from "../types";
import { type AiExtractedDraft, groundOcrExtraction } from "./ground";

let tesseractWorker: Promise<Worker> | null = null;
function getWorker(): Promise<Worker> {
  if (!tesseractWorker) {
    tesseractWorker = createWorker("eng").catch((err) => {
      tesseractWorker = null;
      throw err;
    });
  }
  return tesseractWorker;
}

export function ocrEngineStatus(): { aiConfigured: boolean; provider: string; freeLocalAvailable: true } {
  if (process.env.GEMINI_API_KEY?.trim()) {
    return { aiConfigured: true, provider: "gemini", freeLocalAvailable: true };
  }
  if (process.env.OPENAI_API_KEY?.trim()) {
    return { aiConfigured: true, provider: "openai", freeLocalAvailable: true };
  }
  return { aiConfigured: false, provider: "local", freeLocalAvailable: true };
}

export async function extractPdfTextLocal(bytes: Uint8Array): Promise<string> {
  try {
    const out = await extractText(bytes, { mergePages: true });
    return (Array.isArray(out.text) ? out.text.join("\n") : String(out.text ?? "")).trim();
  } catch {
    return "";
  }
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

export async function extractImageTextLocal(bytes: Uint8Array): Promise<string> {
  try {
    const worker = await getWorker();
    const { buffer } = await preprocessImage(bytes);
    const first = await worker.recognize(buffer);
    const t1 = (first.data.text ?? "").trim();
    if (t1.replace(/\s+/g, "").length >= 40) return t1;

    // Fallback pass with local adaptive contrast (helps on thermal receipts photographed on dark surfaces).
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

const VISION_PROMPT = (kind: OcrDocKind) => `You are an expert Philippine accounting clerk extracting structured fields from a ${kind}.
Rules:
- Read every digit carefully. Ignore BIR Printer ATP/OCN/PTU accreditation TINs at the bottom footer; only return the actual supplier/customer TIN.
- If the document is an itemized receipt or Petty Cash Voucher with multiple particulars, return EVERY row separately in "lines" (evaluate simple expressions like "199 + 216" into ratePesos) so each row can be tagged to its own expense account.
- Return valid JSON ONLY matching this TypeScript shape (use null when not visible):
{
  "partyName": string | null,
  "tin": string | null,
  "docNumber": string | null,
  "reference": string | null,
  "docDate": "YYYY-MM-DD" | null,
  "dueDate": "YYYY-MM-DD" | null,
  "subTotalPesos": number | null,
  "vatPesos": number | null,
  "ewtPesos": number | null,
  "totalPesos": number | null,
  "vatKind": "vat" | "zero" | "exempt" | "none" | null,
  "purchaseType": "other_goods" | "services" | "capital_goods" | "importation" | null,
  "atcCode": string | null,
  "paymentMethod": "bank" | "cash" | "check" | "ewallet" | "other" | null,
  "bankOrWalletName": string | null,
  "glAgency": "pcso" | "dswd" | "ovp" | "op" | null,
  "patientName": string | null,
  "lines": [{ "description": string, "qty": number, "ratePesos": number, "taxPct": number }],
  "bankRows": [{ "date": "YYYY-MM-DD", "description": string, "reference": string | null, "amountPesos": number }],
  "rawText": string
}`;

async function callGeminiVision(
  bytes: Uint8Array,
  mime: string,
  kind: OcrDocKind,
  model = "gemini-2.5-flash",
): Promise<(AiExtractedDraft & { rawText?: string }) | null> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: VISION_PROMPT(kind) },
            { inline_data: { mime_type: mime, data: Buffer.from(bytes).toString("base64") } },
          ],
        },
      ],
      generationConfig: { responseMimeType: "application/json", temperature: 0.1 },
    }),
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const raw = json.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AiExtractedDraft & { rawText?: string };
  } catch {
    return null;
  }
}

async function callOpenAiVision(
  bytes: Uint8Array,
  mime: string,
  kind: OcrDocKind,
): Promise<(AiExtractedDraft & { rawText?: string }) | null> {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key || !mime.startsWith("image/")) return null;
  const dataUrl = `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      response_format: { type: "json_object" },
      temperature: 0.1,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: VISION_PROMPT(kind) },
            { type: "image_url", image_url: { url: dataUrl } },
          ],
        },
      ],
    }),
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const raw = json.choices?.[0]?.message?.content;
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AiExtractedDraft & { rawText?: string };
  } catch {
    return null;
  }
}

export async function extractDocument(
  db: Database,
  input: { kind: OcrDocKind; file?: { name: string; mime: string; bytes: Uint8Array }; text?: string },
): Promise<OcrResult> {
  const status = ocrEngineStatus();

  if (input.text !== undefined) {
    return groundOcrExtraction(db, {
      kind: input.kind,
      rawText: input.text,
      provider: "local_text",
      aiConfigured: status.aiConfigured,
    });
  }

  const file = input.file!;
  const isPdf = file.mime === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  const isImage = file.mime.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(file.name);

  let rawText = "";
  let provider: OcrProviderKind = isPdf ? "local_pdf" : "local_tesseract";
  let aiDraft: (AiExtractedDraft & { rawText?: string }) | null = null;

  if (isPdf) {
    rawText = await extractPdfTextLocal(file.bytes);
    if (rawText.length >= 60) {
      const localResult = await groundOcrExtraction(db, {
        kind: input.kind,
        rawText,
        provider: "local_pdf",
        aiConfigured: status.aiConfigured,
      });
      if (localResult.confidence === "high" || !status.aiConfigured) {
        return localResult;
      }
    }
  }

  if (status.aiConfigured && (isPdf || isImage)) {
    const prepped = isImage ? await preprocessImage(file.bytes).catch(() => null) : null;
    const sendBytes = prepped?.buffer ?? file.bytes;
    const sendMime = prepped?.mime ?? (isPdf ? "application/pdf" : file.mime || "image/png");
    if (status.provider === "gemini") {
      aiDraft = await callGeminiVision(sendBytes, sendMime, input.kind, "gemini-2.5-flash");
      provider = "gemini";
    } else if (status.provider === "openai" && isImage) {
      aiDraft = await callOpenAiVision(sendBytes, sendMime, input.kind);
      provider = "openai";
    }
    if (aiDraft?.rawText && !rawText) rawText = aiDraft.rawText;
  }

  if (!aiDraft && !rawText && isImage) {
    rawText = await extractImageTextLocal(file.bytes);
    provider = "local_tesseract";
  }

  return groundOcrExtraction(db, {
    kind: input.kind,
    rawText,
    provider,
    aiConfigured: status.aiConfigured,
    aiDraft,
  });
}
