# The document reader

Reads the text of scanned PDFs, photos and screenshots for Bishnoi One (docs/PLAN.md 44):
[TrulyFreeOCR](https://github.com/msmarkgu/TrulyFreeOCR) (Apache-2.0, a fixed commit, see the
Dockerfile) with Tesseract (English and Filipino), behind `server.mjs`. CPU only, no paid service,
no internet once built. The API is its only caller (`apps/api/src/ocr/engine.ts`).

- `POST /ocr?lang=eng&pdf=1` with the file's bytes (`content-type` its type, `authorization: Bearer
  <OCR_TOKEN>`) → `{ text, pages: [{ page, width, height, words: [{ word, x1, y1, x2, y2, confidence }] }], pdf, ms }`
  (`pdf` is the searchable PDF in base64).
- `GET /health` → `{ ok, engine, busy, waiting, languages }`.

Build and run: `docker build -f workers/ocr/Dockerfile -t crmnew-ocr .` from the repository root, or
`docker compose up -d ocr` (see `docker-compose.yml`); the API gets `OCR_URL=http://ocr:4300` and the
same `OCR_TOKEN`. Settings are at the top of `server.mjs`.

On a developer's computer without Docker: Java 21 and Tesseract (with `eng.traineddata`), the jar built
with Gradle 8 (`gradle shadowJar` in a TrulyFreeOCR checkout), then
`OCR_OPEN=1 JAVA=… OCR_JAR=…/trulyfreeocr.jar OCR_SETTINGS=…/settings.jsonc TESSERACT=…/tesseract TESSDATA=…/tessdata node server.mjs`
and `OCR_URL=http://localhost:4300` for the API.
