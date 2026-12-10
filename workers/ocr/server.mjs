// The document reader (docs/PLAN.md 44): a small HTTP door in front of TrulyFreeOCR
// (github.com/msmarkgu/TrulyFreeOCR, Apache-2.0), which reads scanned PDFs and photos with
// Tesseract on the CPU and writes a searchable PDF. Offline once built: no paid service, no GPU.
//
// The API is its only caller (apps/api/src/ocr/engine.ts): it sends a file's bytes and gets back
// the text, every word with its box and confidence, and the searchable PDF. Nothing is kept here:
// each file is read in its own temporary folder, removed when the answer is sent.
//
//   POST /ocr?lang=eng&pdf=1   body: the file's bytes; content-type: its type; x-file-name: its name
//        → 200 { text, pages: [{ page, width, height, words: [{ word, x1, y1, x2, y2, confidence }] }],
//                pdf: base64 | null, ms }
//   GET  /health → { ok, engine, busy, waiting, languages }
//
// Settings (environment): OCR_TOKEN (the key the API sends, required unless OCR_OPEN=1 on a
// developer's computer), PORT (4300), OCR_CONCURRENCY (files read at once, 1), OCR_QUEUE (files
// waiting at most, 8), OCR_TIMEOUT_MS (300000), OCR_MAX_BYTES (15 MB), OCR_JAR, JAVA, OCR_JAVA_OPTS,
// TESSERACT, TESSDATA, OCR_SETTINGS.

import { spawn } from "node:child_process";
import { timingSafeEqual } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

const env = process.env;
const PORT = Number(env.PORT ?? 4300);
const TOKEN = env.OCR_TOKEN ?? "";
const OPEN = env.OCR_OPEN === "1";
const CONCURRENCY = Math.max(1, Number(env.OCR_CONCURRENCY ?? 1));
const QUEUE = Math.max(0, Number(env.OCR_QUEUE ?? 8));
const TIMEOUT_MS = Number(env.OCR_TIMEOUT_MS ?? 300_000);
const MAX_BYTES = Number(env.OCR_MAX_BYTES ?? 15 * 1024 * 1024);
const JAR = env.OCR_JAR ?? "/opt/trulyfreeocr/trulyfreeocr.jar";
const JAVA = env.JAVA ?? "java";
const JAVA_OPTS = (env.OCR_JAVA_OPTS ?? "-Xmx1g -Djava.awt.headless=true").split(/\s+/).filter(Boolean);
const TESSERACT = env.TESSERACT ?? "/usr/bin/tesseract";
const TESSDATA = env.TESSDATA ?? env.TESSDATA_PREFIX ?? "/usr/share/tesseract-ocr/5/tessdata";
const SETTINGS = env.OCR_SETTINGS ?? "/opt/trulyfreeocr/settings.jsonc";

if (!TOKEN && !OPEN) {
  console.error("ocr: set OCR_TOKEN (the key the API sends), or OCR_OPEN=1 on a developer's computer.");
  process.exit(1);
}

/** What TrulyFreeOCR reads, by type: the API turns anything else (WebP, HEIC) into PNG first. */
const EXT = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/tiff": "tif",
  "image/bmp": "bmp",
  "image/gif": "gif",
};
const LANG = /^[a-z_]{3,8}(\+[a-z_]{3,8}){0,3}$/;

// ---- One file at a time (or OCR_CONCURRENCY): the rest wait in line, and a full line says so.
let busy = 0;
const waiting = [];
function slot() {
  if (busy < CONCURRENCY) {
    busy++;
    return Promise.resolve();
  }
  if (waiting.length >= QUEUE) return null;
  return new Promise((resolve) => waiting.push(resolve));
}
function release() {
  const next = waiting.shift();
  if (next) next();
  else busy--;
}

function run(cmd, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, stdio: ["ignore", "pipe", "pipe"], env: { ...env, TESSDATA_PREFIX: TESSDATA } });
    let out = "";
    const keep = (chunk) => {
      out = (out + chunk).slice(-4000);
    };
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(Object.assign(new Error("Reading took too long."), { code: "timeout" }));
    }, TIMEOUT_MS);
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(out);
      else reject(Object.assign(new Error(lastLine(out) || `The reader stopped (${code}).`), { code: "failed" }));
    });
  });
}

const lastLine = (text) =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => /error|exception|fail/i.test(line))
    .pop()
    ?.slice(0, 300) ?? "";

/** Reads one file: TrulyFreeOCR writes the searchable PDF, the text and the words' boxes. */
async function read(bytes, ext, lang) {
  const dir = await mkdtemp(join(tmpdir(), "ocr-"));
  try {
    const input = join(dir, `in.${ext}`);
    await writeFile(input, bytes);
    await run(
      JAVA,
      [
        ...JAVA_OPTS,
        "-jar",
        JAR,
        input,
        "-o",
        join(dir, "out.pdf"),
        "--txt-output",
        join(dir, "out.txt"),
        "--bbox-output",
        join(dir, "out.json"),
        "--lang",
        lang,
        "--tesseract-path",
        TESSERACT,
        "--tessdata-dir",
        TESSDATA,
        "--native-dir",
        join(dir, "no-jbig2"),
        "--settings",
        SETTINGS,
        "--threads",
        "1",
      ],
      dir,
    );
    const [text, json, pdf] = await Promise.all([
      readFile(join(dir, "out.txt"), "utf8").catch(() => ""),
      readFile(join(dir, "out.json"), "utf8").catch(() => "[]"),
      readFile(join(dir, "out.pdf")).catch(() => null),
    ]);
    return { text, pages: JSON.parse(json), pdf };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

function send(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json", "content-length": Buffer.byteLength(text) });
  res.end(text);
}

function allowed(req) {
  if (OPEN && !TOKEN) return true;
  const given = Buffer.from(String(req.headers.authorization ?? "").replace(/^Bearer\s+/i, ""));
  const want = Buffer.from(TOKEN);
  return given.length === want.length && timingSafeEqual(given, want);
}

async function body(req) {
  const parts = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BYTES) throw Object.assign(new Error("That file is too big to read."), { status: 413 });
    parts.push(chunk);
  }
  return Buffer.concat(parts);
}

async function languages() {
  try {
    return (await readdir(TESSDATA)).filter((f) => f.endsWith(".traineddata")).map((f) => f.replace(/\.traineddata$/, ""));
  } catch {
    return [];
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://ocr");
  try {
    if (req.method === "GET" && url.pathname === "/health")
      return send(res, 200, { ok: true, engine: "trulyfreeocr", busy, waiting: waiting.length, languages: await languages() });
    if (req.method !== "POST" || url.pathname !== "/ocr") return send(res, 404, { error: "Not here." });
    if (!allowed(req)) return send(res, 401, { error: "Wrong key." });

    const type = String(req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
    const ext = EXT[type];
    if (!ext) return send(res, 415, { error: "Send a PDF or a PNG, JPEG, TIFF, BMP or GIF picture." });
    const lang = url.searchParams.get("lang") || "eng";
    if (!LANG.test(lang)) return send(res, 400, { error: "That language code isn't one." });
    const bytes = await body(req);
    if (bytes.length === 0) return send(res, 400, { error: "That file is empty." });

    const wait = slot();
    if (!wait) return send(res, 503, { error: "The reader is full; try again in a minute." });
    await wait;
    const started = Date.now();
    try {
      const out = await read(bytes, ext, lang);
      return send(res, 200, {
        text: out.text,
        pages: out.pages,
        pdf: url.searchParams.get("pdf") === "0" || !out.pdf ? null : out.pdf.toString("base64"),
        ms: Date.now() - started,
      });
    } finally {
      release();
    }
  } catch (error) {
    const status = error?.status ?? (error?.code === "timeout" ? 504 : 500);
    console.error(`ocr: ${error?.message ?? error}`);
    if (!res.headersSent) send(res, status, { error: error?.message ?? "The reader couldn't read that file." });
  }
});

server.requestTimeout = TIMEOUT_MS + 60_000;
server.listen(PORT, () => console.log(`ocr: listening on :${PORT} (${CONCURRENCY} at once, ${QUEUE} waiting at most)`));
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => server.close(() => process.exit(0)));
