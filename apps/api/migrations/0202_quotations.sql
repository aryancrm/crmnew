-- A business's quotation (Aryan, 7 Dec 2026: "for a B2B bulk order, say a big hospital, the
-- customer first sends what they need; we write back our quotation with our rates; they approve it
-- or ask for the rate to go up or down; then it becomes an order and its work goes forward").
--
-- The words: what we send the customer is our QUOTATION; when they agree it becomes our SALES
-- ORDER (sales_order, the same order line as every other order); the paper the hospital sends us
-- is THEIR purchase order, whose number and file are kept on the quotation and go onto the order.
--
-- Numbered 0202 so it sits after the team's 0195-0201 whichever is merged first; it needs nothing
-- of theirs.
create table quotation (
  id bigint generated always as identity primary key,
  -- QT-000001, from the counter, in the transaction that makes it.
  code text unique,
  customer_id bigint not null references customer (id),
  -- Whose quotation it is (the seller), and who typed it.
  seller_id bigint not null references person (id),
  raised_by bigint not null references person (id),
  -- draft: being written, not sent yet. sent: with the customer. revise: they asked for another
  -- rate. accepted: they agreed. ordered: it is a sales order. refused: they said no.
  -- cancelled: we took it back. Nothing is deleted.
  status text not null default 'draft'
    check (status in ('draft', 'sent', 'revise', 'accepted', 'ordered', 'refused', 'cancelled')),
  -- The newest version's number (quotation_version.n).
  version integer not null default 1,
  -- What the customer asked for, in their words, and their own reference for it.
  asked text,
  their_ref text,
  -- Their purchase order's number, once they agree.
  customer_po text,
  -- The sales order it became.
  order_id bigint references sales_order (id),
  closed_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
--> statement-breakpoint
create index quotation_customer on quotation (customer_id, id desc);
--> statement-breakpoint
create index quotation_seller on quotation (seller_id, id desc);
--> statement-breakpoint
create unique index quotation_order on quotation (order_id) where order_id is not null;
--> statement-breakpoint

-- Every version of a quotation, kept: the first, and one more each time the rates change after
-- the customer saw them. A version that was sent is never changed again.
create table quotation_version (
  id bigint generated always as identity primary key,
  quotation_id bigint not null references quotation (id),
  n integer not null,
  -- [{medicineId, name, qty, priceKind, listPrice, unitPrice, reason, free, vat}], centavos.
  lines jsonb not null,
  total bigint not null,
  -- The last day our rates hold.
  valid_until date not null,
  payment_term text,
  delivery_address text,
  -- Our note to the customer, printed on it.
  note text,
  made_by bigint not null references person (id),
  made_at timestamptz not null default now(),
  sent_at timestamptz,
  sent_via text,
  sent_by bigint references person (id),
  -- What the customer said to this version, and who wrote it down.
  answer text check (answer in ('accepted', 'asked', 'refused')),
  answer_note text,
  answered_at timestamptz,
  answered_by bigint references person (id),
  unique (quotation_id, n)
);
--> statement-breakpoint

-- The customer's own papers on a quotation: what they sent asking for rates, and their purchase
-- order. Bytes through src/files/store.ts (the row or the bucket), as every file.
create table quotation_file (
  id bigint generated always as identity primary key,
  quotation_id bigint not null references quotation (id),
  kind text not null check (kind in ('request', 'po')),
  name text not null,
  mime text not null,
  size integer not null check (size > 0),
  data bytea,
  store_key text,
  by_person bigint not null references person (id),
  at timestamptz not null default now(),
  active boolean not null default true,
  constraint quotation_file_has_bytes check (data is not null or store_key is not null)
);
--> statement-breakpoint
create index quotation_file_quotation on quotation_file (quotation_id) where active;
--> statement-breakpoint

-- What happened to a quotation, one line each, with who and when.
create table quotation_event (
  id bigint generated always as identity primary key,
  quotation_id bigint not null references quotation (id),
  at timestamptz not null default now(),
  by_person bigint references person (id),
  message text not null
);
--> statement-breakpoint
create index quotation_event_quotation on quotation_event (quotation_id, id);
--> statement-breakpoint
insert into counter (name, value) values ('quotation', 0) on conflict (name) do nothing;
