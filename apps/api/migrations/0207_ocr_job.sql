-- Files read in the background (PLAN 44, 9 Dec): any module hands a file in (a PO, a receipt, a
-- scanned letter) and its text comes back, with every word's box and a searchable PDF. Each
-- company's own database holds its own; only the person who handed one in sees it. Nothing is
-- deleted: a failed read stays, with why.
create table ocr_job (
  id bigserial primary key,
  by_person bigint not null references person(id),
  -- What it is for, by the module that handed it in ("orders.po", "books.bill"…), and the kind of
  -- paper when the scan-and-fill should work out its fields.
  purpose text,
  kind text,
  lang text not null default 'eng',
  file_name text not null,
  file_mime text not null,
  file_size integer not null,
  file_data bytea,
  file_key text,
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  tries integer not null default 0,
  next_try_at timestamptz not null default now(),
  error text,
  engine text check (engine in ('text_layer', 'trulyfreeocr', 'tesseract_js')),
  page_count integer,
  had_text_layer boolean not null default false,
  text text,
  pages jsonb,
  pdf_size integer,
  pdf_data bytea,
  pdf_key text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  -- The text, searchable by words.
  search tsvector generated always as (to_tsvector('simple', coalesce(text, ''))) stored
);
--> statement-breakpoint
create index ocr_job_waiting on ocr_job (next_try_at) where status = 'queued';
--> statement-breakpoint
create index ocr_job_person on ocr_job (by_person, created_at desc);
--> statement-breakpoint
create index ocr_job_search on ocr_job using gin (search);
