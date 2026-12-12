-- The Website price list and offers for website orders (Aryan, 13 Dec: "every price and every
-- offer is set in the CRM; give the website its own price list here; a Christmas offer reaches a
-- website order only when it is made for the website").
-- A medicine's Website price sits with its other prices (medicine_price); an offer may be for
-- "website": it is then taken only by orders that came from a website, which take no other.
alter table medicine_price drop constraint medicine_price_buyer_type_check;
--> statement-breakpoint
alter table medicine_price add constraint medicine_price_buyer_type_check check (
  buyer_type in ('patient', 'hospital', 'doctor', 'distributor', 'drugstore', 'bidding', 'website')
);
--> statement-breakpoint
alter table offer drop constraint offer_buyer_kind_check;
--> statement-breakpoint
alter table offer add constraint offer_buyer_kind_check check (
  buyer_kind in ('hospital', 'doctor', 'patient', 'drugstore', 'distributor', 'government', 'website')
);
--> statement-breakpoint
-- An order that came from a website: priced from the Website list, takes the website's offers,
-- and is asked for nothing the website doesn't take (a plain order's ID).
alter table sales_order add column website boolean not null default false;
--> statement-breakpoint
update sales_order o set website = true
  where exists (select 1 from lead l where l.id = o.lead_id and l.case_type = 'website_order');
