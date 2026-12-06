-- The Admin's recycle bin (5 Dec 2026). What the Admin adds and then removes (a custom role, a
-- permission set, a group, a policy, a pair of roles kept apart) waits here: restored, or deleted for
-- good after the Admin types their password again. Nothing with history is lost: a role or a group
-- that past grants point to stays as a row, retired for good; only its place in the bin ends.
create table public.recycle_bin (
  id           bigint generated always as identity primary key,
  kind         text not null check (kind in ('role', 'set', 'group', 'policy', 'pair')),
  -- The thing's own key: a role's code, a set's, group's or policy's id, a pair's "a|b".
  ref          text not null,
  label        text not null,
  -- What restoring needs (a policy's row, a pair's reason, the roles a set was on).
  detail       jsonb not null default '{}'::jsonb,
  removed_at   timestamptz not null default now(),
  removed_by   bigint references public.person (id),
  restored_at  timestamptz,
  restored_by  bigint references public.person (id),
  purged_at    timestamptz,
  purged_by    bigint references public.person (id),
  check (restored_at is null or purged_at is null)
);
--> statement-breakpoint
create unique index recycle_bin_waiting on public.recycle_bin (kind, ref) where restored_at is null and purged_at is null;
--> statement-breakpoint
-- A set in the bin is kept, off every role, until it is restored or deleted for good.
alter table authz.permission_set add column retired_at timestamptz;
