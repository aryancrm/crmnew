-- Delivery options (19 Dec 2026, Aryan: "complete integration of the online website"): the list
-- the website's checkout offers (name, fee, free from an amount, which areas), kept here by the
-- Admin and sent to every website with a stock link (its /api/crm/delivery, as the old CRM did).
-- Nothing is ever deleted: an option no longer offered is switched off, so a website order placed
-- with it still reads right. Money in whole centavos.
create table delivery_option (
  id bigint generated always as identity primary key,
  -- The website knows an option by this, never changed once made.
  code text not null unique,
  name text not null,
  description text,
  fee integer not null check (fee >= 0),
  -- Free when the medicines come to this much or more; null: never free.
  free_above integer check (free_above > 0),
  -- metro_manila and/or outside_metro_manila.
  areas text[] not null default '{}',
  active boolean not null default true,
  sort integer not null default 0,
  updated_by bigint references person (id),
  updated_at timestamptz not null default now()
);
--> statement-breakpoint
-- The option and the area a website order was placed with, as the website sent them.
alter table web_order add column delivery jsonb;
