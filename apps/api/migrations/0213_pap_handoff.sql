-- A guarantee-letter patient handed to PAP comes with the whole order form (12 Dec, the developer):
-- the customer, the medicines, delivery and the letter's own details, so PAP doesn't ask again.
alter table lead add column cash_added integer check (cash_added >= 0);
--> statement-breakpoint
alter table lead add column fulfilment text check (fulfilment in ('pickup', 'deliver'));
--> statement-breakpoint
alter table lead add column handoff jsonb;
