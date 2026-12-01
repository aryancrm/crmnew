-- Aryan, 29 Nov morning, on the test items: "why archive them? delete them" (only the stock and
-- medicine data and the Leads & Enquiries enquiries are real; the rest is extra). The test items go:
-- the four 0175 archived and the 28 more test-looking ones the walk found. Each is known by its name
-- and its code (Zoho's SKU, its first word) together, as in 0175, so another product with the same
-- code or the same name is never touched; one with no code, by its name.
-- First every one comes off the lists (archived); then each is deleted with its own catalogue rows
-- (prices, offers, SKU names, price changes, promos, stock news, canvass, its batches and their
-- stock and costs), and the Books' and tender finder's links to it are let go (their rows keep their
-- own words). One that something real still points at (an order, a stock move, a sample, a purchase,
-- a return, a complaint…) can't go: it stays archived, off every list, and nothing of it is lost.
-- Each statement may run again and changes nothing more.
create temporary table test_item (name text not null, code text) on commit drop;
--> statement-breakpoint
insert into test_item (name, code) values
  ('afdsfsdftest', 'GM-2660'), ('testtrigya', 'SDDS23'), ('trigya item test', '3232'), ('trigya test 12', 'GM-2696'),
  ('afdsfsdftest', null), ('testtrigya', null), ('trigya item test', null), ('trigya test 12', null),
  ('innovation test', 'GM-2516'),
  ('sunny test 19 jan 22 tetsttdhjdsd', 'GM-2866'),
  ('sunny test 21jan22', 'GM-2870'),
  ('test', 'GM-2671'),
  ('test 01/sept', 'GM-2664'),
  ('test 16/06/2021', 'GM-2519'),
  ('test 26 august', 'GM-3004'),
  ('test 26 test tre', 'GM-3010'),
  ('test itdgfh', 'GM-2575'),
  ('test item aman', 'TEST'),
  ('test item aman test', 'TEST'),
  ('test items', 'GM-2407'),
  ('test sunny3 feb', 'GM-2884'),
  ('test trigya', 'GM-2694'),
  ('test trigya 14/07', 'GM-2513'),
  ('test trigya new', 'GM-2404'),
  ('test08/06/21', 'GM-2449'),
  ('test11 new', 'GM-3413'),
  ('test18', 'GM-2555'),
  ('test2', 'GM-2672'),
  ('test21', 'GM-3003'),
  ('test24june', 'GM-2567'),
  ('test24june2', '111'),
  ('testadd', 'GM-2659'),
  ('testgffg', 'GM-2514'),
  ('testitem', 'GM-3858'),
  ('testnbdcmcfb', 'GM-2779'),
  ('tissue', 'TEST12');
--> statement-breakpoint
create temporary table test_item_id on commit drop as
  select m.id from medicine m join test_item t on lower(btrim(m.name)) = t.name
    and ((t.code is not null and upper(split_part(btrim(coalesce(m.sku, '')), ' ', 1)) = t.code)
      or (t.code is null and nullif(btrim(m.sku), '') is null));
--> statement-breakpoint
update medicine set active = false where active and id in (select id from test_item_id);
--> statement-breakpoint
do $$
declare
  one record;
begin
  for one in select id from test_item_id order by id loop
    begin
      update book_item set medicine_id = null where medicine_id = one.id;
      update book_line set medicine_id = null where medicine_id = one.id;
      update tender_found_line set medicine_id = null where medicine_id = one.id;
      delete from stock where batch_id in (select b.id from batch b where b.medicine_id = one.id);
      delete from batch_cost_change where batch_id in (select b.id from batch b where b.medicine_id = one.id);
      delete from batch where medicine_id = one.id;
      delete from medicine_price where medicine_id = one.id;
      delete from offer where medicine_id = one.id;
      delete from medicine_sku where medicine_id = one.id;
      delete from price_change where medicine_id = one.id;
      delete from promo where medicine_id = one.id;
      delete from stock_news where medicine_id = one.id;
      delete from medicine_canvass where medicine_id = one.id;
      delete from medicine where id = one.id;
    exception when foreign_key_violation then
      -- Something real points at it: everything above for this one is undone, and it stays archived.
      null;
    end;
  end loop;
end $$;
