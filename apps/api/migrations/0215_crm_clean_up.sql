-- The CRM's clean-up (PLAN 49, step 4): a customer merged into another is kept, switched off, and
-- points at the one kept (nothing is deleted: its history moved to that one). A customer handed to
-- another seller, or merged, is written in its moves as a move by the map or the town is.
alter table customer add column if not exists merged_into bigint references customer (id);
--> statement-breakpoint
alter table customer_move drop constraint if exists customer_move_why_check;
--> statement-breakpoint
alter table customer_move add constraint customer_move_why_check check (why in ('map', 'town', 'hand', 'merge'));
