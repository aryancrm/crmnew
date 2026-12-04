-- A control panel login ID can be anything without spaces, an email too (4 Dec 2026: the user
-- asked to remove the "2 to 32 small letters…" rule). Still kept in small letters, 2 to 120 long.

alter table control_person drop constraint if exists control_person_login_id_check;
--> statement-breakpoint
alter table control_person add constraint control_person_login_id_check
  check (login_id ~ '^\S{2,120}$' and login_id = lower(login_id));
