-- The place is the big thing, the person is who sits there now (docs/PLAN.md 41, 7 Dec 2026). An
-- office seat's area was typed after whoever sat there when the list was made ("B2B | LONIE"), so
-- pages named the place after a person, and still did after she left. Such an area is marked here
-- (a one-time step marks the ones there today, db/data-steps.ts), and every screen says its seat's
-- desk in its place ("Desk b2b5", the seat's own login ID). No name is matched by guess. A new
-- name given to the area (HR's Areas, the head's Headquarters) is a name of its own again.

alter table area add column person_named boolean not null default false;
