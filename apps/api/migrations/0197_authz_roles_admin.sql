-- Authorization phase B (5 Dec 2026): presets and given roles' reasons.
-- A preset is a ready-made, read-only permission set shipped with the code (src/access/presets.ts).
alter table authz.permission_set add column preset boolean not null default false;
--> statement-breakpoint
-- Why a role was given on top of the seat's (shown on the person, kept with the grant).
alter table authz.account_role add column reason text;
