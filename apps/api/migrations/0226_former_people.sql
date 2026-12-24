-- A fresh start (docs/PLAN.md 53, Aryan, 24 Dec 2026: "delete all the people, real ones come on 1 January").
-- A person removed then keeps only a name, on the chats and the log they wrote: no login, no email,
-- no record, and in no list of people.
alter table person add column if not exists former boolean not null default false;
