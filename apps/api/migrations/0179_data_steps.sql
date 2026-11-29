-- One-time data steps (Aryan, 29 Nov: "if you removed them on local, why not on live? whatever
-- changes on local must be done on live"). A change to the data itself (not to the code) is a step
-- the server runs by itself, once, on every server when the update goes out: the local copy and the
-- live servers get the same, and nothing is done by hand on one of them only (db/data-steps.ts).
-- Each step's outcome is kept: done (never again), or failed with why (tried again at the next start).
create table if not exists data_step (
  name text primary key,
  outcome text not null,
  log text,
  ran_at timestamptz not null default now()
);
