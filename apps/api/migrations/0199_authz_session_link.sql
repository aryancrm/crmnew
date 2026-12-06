-- Central sign-in (5 Dec 2026, phase E, docs/architecture-v2/16 §2.2): a company session opened by a
-- central sign-in, linked to its bishnoi_control iam.session. An unlinked session is a legacy one.
-- Gone with its company session (sign-out, expiry); public.session itself is not changed.
create table authz.session_link (
  session_id          bigint primary key references public.session (id) on delete cascade,
  central_session_id  uuid not null,
  linked_at           timestamptz not null default now()
);
