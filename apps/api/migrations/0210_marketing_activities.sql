-- Marketing activities (MKTG), as the old Getmeds system had them (docs/FROM-GETMEDS-SYSTEM.md 1; the
-- developer, 11 Dec 2026: "the forms of the Sales Hub are in the getmeds-system"): a seller asks for a
-- fund for an activity (a breakfast, a dine out, a sponsorship), up the line for approval, Finance
-- releases it (a journal in our own books), the seller liquidates it with the receipts, Finance posts
-- the liquidation and it closes. Money in whole centavos.

-- The departments a request is charged to: a list the Admin keeps (the user, 9 Dec: "make it
-- configurable"), started from the old Zoho list. A closed one stays on the requests that used it.
create table ma_department (
  id bigint generated always as identity primary key,
  name text not null check (length(btrim(name)) between 1 and 80),
  active boolean not null default true,
  -- A tagged client's commitment date = the activity's end date + this many months (1 to 24).
  commitment_months integer not null default 3 check (commitment_months between 1 and 24),
  made_at timestamptz not null default now()
);
--> statement-breakpoint
create unique index ma_department_once on ma_department (lower(name));
--> statement-breakpoint
insert into ma_department (name) values
  ('MSA'), ('B2C'), ('Pharmacy'), ('Admin'), ('Executives'), ('Finance'), ('HR'), ('Bidding'), ('Procurement'),
  ('Regulatory'), ('Business Development'), ('B2B CRR'), ('B2B NBD'), ('Telesales'), ('CLIP'), ('DSWD/PCSO'),
  ('STC'), ('MODERN TRADE'), ('B&B'), ('MD TELESALES');
--> statement-breakpoint

-- A team's department: locked on the form for the team's people (the Admin may still pick another).
create table ma_department_unit (
  unit_id bigint primary key references org_unit (id),
  department_id bigint not null references ma_department (id),
  set_by bigint references person (id),
  set_at timestamptz not null default now()
);
--> statement-breakpoint

-- Who approves, in order. scope '*' = every team without its own; 'unit:<id>' = a team's own (its
-- people and the teams under it). kind: team_lead / head = up the requester's line; management =
-- anyone of Management; person = a named person. applies_to: who files (medrep, team_lead, head,
-- other); null = everyone. No amount limits (the old system had none).
create table ma_route_step (
  id bigint generated always as identity primary key,
  scope text not null check (scope = '*' or scope ~ '^unit:[0-9]+$'),
  n integer not null check (n between 1 and 8),
  label text not null check (length(btrim(label)) between 1 and 60),
  kind text not null check (kind in ('team_lead', 'head', 'management', 'person')),
  person_id bigint references person (id),
  applies_to text[],
  check (kind <> 'person' or person_id is not null),
  unique (scope, n)
);
--> statement-breakpoint
insert into ma_route_step (scope, n, label, kind) values ('*', 1, 'Team Lead', 'team_lead'), ('*', 2, 'Head', 'head');
--> statement-breakpoint

create sequence ma_number start 1;
--> statement-breakpoint

create table ma_request (
  id bigint generated always as identity primary key,
  -- MKTG-0001; its liquidation is LIQ- with the same number. Never reused.
  number integer not null unique default nextval('ma_number'),
  round integer not null default 1,
  status text not null default 'pending_approval' check (status in (
    'pending_approval', 'returned', 'rejected', 'withdrawn', 'for_finance', 'advance_posted',
    'liquidation_submitted', 'awaiting_receipt', 'closed')),
  requester_id bigint not null references person (id),
  -- Who files, for the route's steps: medrep, team_lead, head, other.
  level text not null check (level in ('medrep', 'team_lead', 'head', 'other')),
  department_id bigint not null references ma_department (id),
  area text,
  date_needed date,
  types text[] not null,
  title text not null,
  purpose text not null,
  description text not null,
  personnel_included text,
  target_client text not null,
  target_location text not null,
  attendees integer not null check (attendees between 0 and 1000000),
  start_date date not null,
  end_date date not null check (end_date >= start_date),
  -- Asked for, and (when a Head approved another amount) what was approved.
  fund_requested bigint not null check (fund_requested > 0),
  fund_approved bigint check (fund_approved > 0),
  fund_reason text,
  returns_pct numeric(5, 2) not null default 0 check (returns_pct between 0 and 100),
  roi_remarks text not null,
  request_type text not null default 'cash_advance' check (request_type in ('cash_advance', 'reimbursement', 'sponsorship')),
  bank_account_name text,
  bank_account_number text,
  bank_name text,
  -- Finance: its note when it returned the request, the release and its journal.
  finance_note text,
  released_at timestamptz,
  released_by bigint references person (id),
  released_amount bigint,
  advance_doc_id bigint,
  made_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
--> statement-breakpoint
create index ma_request_requester on ma_request (requester_id);
--> statement-breakpoint
create index ma_request_status on ma_request (status);
--> statement-breakpoint

-- Each round's steps, worked out when filed (or resubmitted). A step nobody fits is skipped with why.
create table ma_step (
  id bigint generated always as identity primary key,
  request_id bigint not null references ma_request (id),
  round integer not null,
  n integer not null,
  label text not null,
  kind text not null,
  person_id bigint references person (id),
  status text not null check (status in ('waiting', 'pending', 'approved', 'returned', 'rejected', 'skipped', 'cancelled')),
  skip_reason text,
  decided_by bigint references person (id),
  decided_at timestamptz,
  note text,
  via text check (via in ('app', 'email')),
  unique (request_id, round, n)
);
--> statement-breakpoint

-- The emailed one-time link of a step (kept as a hash), valid 7 days; a resend ends the old one.
create table ma_link (
  id bigint generated always as identity primary key,
  step_id bigint not null references ma_step (id),
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  ended_at timestamptz,
  made_at timestamptz not null default now()
);
--> statement-breakpoint

-- The clients the activity is for, each with the sales target they commit to.
create table ma_client (
  id bigint generated always as identity primary key,
  request_id bigint not null references ma_request (id),
  customer_id bigint not null references customer (id),
  target bigint not null check (target > 0),
  commitment_date date not null,
  unique (request_id, customer_id)
);
--> statement-breakpoint

-- The expected return: products, their selling price (VAT in), discount and quantity; the list price,
-- VAT and cost kept as they were when filed.
create table ma_product (
  id bigint generated always as identity primary key,
  request_id bigint not null references ma_request (id),
  n integer not null,
  medicine_id bigint references medicine (id),
  name text not null,
  price bigint not null check (price >= 0),
  discount_pct numeric(5, 2) not null default 0 check (discount_pct between 0 and 100),
  qty numeric(14, 2) not null check (qty >= 0),
  vat_pct numeric(5, 2) not null default 0,
  unit_cost bigint,
  unique (request_id, n)
);
--> statement-breakpoint

-- Attachments: the request's, a reimbursement's receipt, a sponsorship's acknowledgement letter, the
-- liquidation's receipts. Bytes through files/store.ts.
create table ma_file (
  id bigint generated always as identity primary key,
  request_id bigint not null references ma_request (id),
  kind text not null check (kind in ('request', 'receipt', 'acknowledgement', 'liquidation')),
  name text not null,
  mime text not null,
  size integer not null,
  data bytea,
  key text,
  by_person bigint references person (id),
  made_at timestamptz not null default now()
);
--> statement-breakpoint
create index ma_file_request on ma_file (request_id);
--> statement-breakpoint

-- Everything that happened to a request, in order; never changed.
create table ma_event (
  id bigint generated always as identity primary key,
  request_id bigint not null references ma_request (id),
  round integer,
  action text not null,
  by_person bigint references person (id),
  by_name text,
  as_label text,
  via text,
  note text,
  at timestamptz not null default now()
);
--> statement-breakpoint
create index ma_event_request on ma_event (request_id, id);
--> statement-breakpoint

-- The liquidation of a released fund: once, straight to Finance.
create table ma_liquidation (
  request_id bigint primary key references ma_request (id),
  status text not null default 'submitted' check (status in ('submitted', 'returned', 'posted')),
  spent bigint not null check (spent >= 0),
  remarks text,
  submitted_by bigint references person (id),
  submitted_at timestamptz not null default now(),
  returned_note text,
  returned_by bigint references person (id),
  returned_at timestamptz,
  doc_id bigint,
  posted_by bigint references person (id),
  posted_at timestamptz
);
