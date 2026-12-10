// Two-stage OCR & plug-and-play AI Vision extractor:
// - Free Local Mode (default, ₱0 cost): the one reader, engine.ts (a PDF's own text; scans and photos
//   by the document reader, TrulyFreeOCR, or tesseract.js here without it).
// - AI Vision Mode (when GEMINI_API_KEY or OPENAI_API_KEY is set in apps/api/.env): multimodal structured JSON.

import type { Database } from "../db/index";
import type { OcrDocKind, OcrProviderKind, OcrResult } from "../types";
import { preprocessImage, ReadFailed, readDocument, readerUrl } from "./engine";
import { type AiExtractedDraft, groundOcrExtraction } from "./ground";

export function ocrEngineStatus(): { aiConfigured: boolean; provider: string; freeLocalAvailable: true; reader: boolean } {
  const reader = Boolean(readerUrl());
  if (process.env.GEMINI_API_KEY?.trim()) {
    return { aiConfigured: true, provider: "gemini", freeLocalAvailable: true, reader };
  }
  if (process.env.OPENAI_API_KEY?.trim()) {
    return { aiConfigured: true, provider: "openai", freeLocalAvailable: true, reader };
  }
  return { aiConfigured: false, provider: "local", freeLocalAvailable: true, reader };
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

  // The file read once, by the one reader (engine.ts): a typed PDF's own text, else the document
  // reader on a scan or a photo. A paid AI, when set, may still look at it below.
  const read = isPdf || isImage ? await readDocument(file).catch((error) => (error instanceof ReadFailed ? null : Promise.reject(error))) : null;
  if (isPdf) {
    rawText = read?.text ?? "";
    if (read?.hadTextLayer && rawText.length >= 60) {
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

  if (!aiDraft && read && !read.hadTextLayer) {
    rawText = read.text;
    provider = read.engine === "trulyfreeocr" ? "local_trulyfreeocr" : "local_tesseract";
  }

  return groundOcrExtraction(db, {
    kind: input.kind,
    rawText,
    provider,
    aiConfigured: status.aiConfigured,
    aiDraft,
  });
}
