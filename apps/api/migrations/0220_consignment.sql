-- Stock at pharmacies (16 Dec, Aryan): we give medicine to pharmacies and drugstores, they pay
-- for what they sell, billed on their report of what sold; we take stock back when we run short.
-- Each pharmacy is a warehouse of its own, tied to the customer it is: what is there is still ours
-- (its value, its expiry), but never "physically available" and never picked to ship an order.
-- A warehouse is ours (own), at a pharmacy (consignment), or not for sale (held: expired, damaged).
alter table warehouse add column kind text not null default 'own' check (kind in ('own', 'consignment', 'held'));
--> statement-breakpoint
alter table warehouse add column customer_id bigint references customer (id);
--> statement-breakpoint
-- One warehouse for each pharmacy.
create unique index warehouse_one_per_customer on warehouse (customer_id) where customer_id is not null;
--> statement-breakpoint
-- Zoho's two: its Consignment warehouse (pharmacies' stock, before each pharmacy had its own) and
-- Expired stocks. Their exact names; any other is changed on the Consignment page.
update warehouse set kind = 'consignment' where upper(trim(name)) = 'CONSIGNMENT WAREHOUSE';
--> statement-breakpoint
update warehouse set kind = 'held' where upper(trim(name)) = 'EXPIRED STOCKS';
--> statement-breakpoint
-- A pharmacy's report of what it sold is its order: it ships from the pharmacy's warehouse.
alter table sales_order add column consignment_warehouse_id bigint references warehouse (id);
