-- An enquiry's town and barangay picked from the PSA's list, as a customer's (0184; Aryan, 30 Nov
-- 2026, PLACES-PLAN.md phase B). `city` keeps the words shown; the codes go to the customer it
-- becomes. An enquiry typed before keeps its words until a person picks its place.

alter table lead add column town_code text check (town_code ~ '^[0-9]{10}$');
--> statement-breakpoint
alter table lead add column barangay_code text check (barangay_code ~ '^[0-9]{10}$');
--> statement-breakpoint
alter table lead add constraint lead_barangay_in_town check (barangay_code is null or town_code is not null);
