# The document reader (docs/PLAN.md 44): TrulyFreeOCR (Apache-2.0) with Tesseract, behind server.mjs.
# Build from the repository root:   docker build -f workers/ocr/Dockerfile -t crmnew-ocr .
# Everything is fetched while building; once built it reads files with no internet, no GPU.

# 1. TrulyFreeOCR's jar, from a fixed commit (a new one is taken on purpose, by changing it here).
# TrulyFreeOCR's repository leaves out Gradle's wrapper jar: Gradle 8 (as its bootstrap uses) builds it.
FROM gradle:8.10.2-jdk21 AS jar
ARG TRULYFREEOCR_COMMIT=679411c428a7956233d71e5c285ff27b5c04c3bb
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /src
RUN git init -q . && git remote add origin https://github.com/msmarkgu/TrulyFreeOCR.git \
 && git fetch -q --depth 1 origin "$TRULYFREEOCR_COMMIT" && git checkout -q FETCH_HEAD \
 && gradle --no-daemon -q shadowJar \
 && cp build/trulyfreeocr.jar /trulyfreeocr.jar && cp settings.jsonc /settings.jsonc && cp LICENSE /LICENSE && cp NOTICE.md /NOTICE.md

# 2. The reader: Java to run the jar, Tesseract with English and Filipino, Node for the door.
FROM eclipse-temurin:21-jre-noble
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-eng tesseract-ocr-fil \
 && rm -rf /var/lib/apt/lists/*
COPY --from=node:24-slim /usr/local/bin/node /usr/local/bin/node
COPY --from=jar /trulyfreeocr.jar /settings.jsonc /LICENSE /NOTICE.md /opt/trulyfreeocr/
COPY workers/ocr/server.mjs /opt/ocr/server.mjs
ENV PORT=4300 \
    OCR_JAR=/opt/trulyfreeocr/trulyfreeocr.jar \
    OCR_SETTINGS=/opt/trulyfreeocr/settings.jsonc \
    TESSERACT=/usr/bin/tesseract \
    TESSDATA=/usr/share/tesseract-ocr/5/tessdata
USER ubuntu
EXPOSE 4300
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4300)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "/opt/ocr/server.mjs"]
