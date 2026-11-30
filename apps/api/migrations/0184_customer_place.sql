-- A customer's town and barangay picked from the PSA's list, not typed (Aryan, 30 Nov 2026: "people
-- type the places themselves; use these places everywhere"; PLACES-PLAN.md phase B). Kept as PSGC
-- codes; `city` keeps the words shown (the picked town, "City of Tarlac, Tarlac", or what was typed
-- before), so lists and searches go on as they were. Nothing is read in by itself: an old customer
-- keeps its typed town until a person picks its place.

alter table customer add column town_code text check (town_code ~ '^[0-9]{10}$');
--> statement-breakpoint
alter table customer add column barangay_code text check (barangay_code ~ '^[0-9]{10}$');
--> statement-breakpoint
alter table customer add constraint customer_barangay_in_town check (barangay_code is null or town_code is not null);
