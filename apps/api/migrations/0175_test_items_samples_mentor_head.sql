-- Aryan's decisions of 29 Nov (15 and 14). Each statement may run again and changes nothing more.
--
-- 15. The test items come off every list, archived, never deleted: what was kept on them stays
-- (afdsfsdftest sdsd GM-2660, Testtrigya, Trigya Item Test, Trigya Test 12). The non-medicines are
-- never given as a sample (Advan Ice Bag, Cake Roll, the breast pump): still sold, still a gift.
-- Each is known by its code (Zoho's SKU, its first word: GM-2660 of "GM-2660 ( SDSD ) ( TABLET )")
-- and its name together, so another company's product with the same code is never touched; one
-- with no code, by its name. "Cake Roll" is both cake rolls on the list: "Cake Roll w/ Cover"
-- (GM-2239) and "Packaging : Cake Roll with Cover-Styro" (GM-4353).
update medicine set active = false
where active
  and ((lower(btrim(name)), upper(split_part(btrim(coalesce(sku, '')), ' ', 1))) in (
      ('afdsfsdftest', 'GM-2660'),
      ('testtrigya', 'SDDS23'),
      ('trigya item test', '3232'),
      ('trigya test 12', 'GM-2696'))
    or (nullif(btrim(sku), '') is null and lower(btrim(name)) in ('afdsfsdftest', 'testtrigya', 'trigya item test', 'trigya test 12')));
--> statement-breakpoint
update medicine set no_samples = true
where not no_samples
  and ((lower(btrim(name)), upper(split_part(btrim(coalesce(sku, '')), ' ', 1))) in (
      ('advan ice bag', 'GM-4193'),
      ('cake roll w/ cover', 'GM-2239'),
      ('packaging : cake roll with cover-styro', 'GM-4353'),
      ('babyflo plastic breast pump 1''s', 'GM-1117'))
    or (nullif(btrim(sku), '') is null
      and lower(btrim(name)) in ('advan ice bag', 'cake roll w/ cover', 'packaging : cake roll with cover-styro', 'babyflo plastic breast pump 1''s')));
--> statement-breakpoint
-- 14. "Country Mentor" is no expense head for a MedRep: it comes off the MedReps' list of heads and
-- stays on the list of the leads and heads it belongs to (0173 had taken it off everyone's, before
-- this decision). Every expense already filed under it keeps its head.
alter table field_expense_head add column if not exists for_medreps boolean not null default true;
--> statement-breakpoint
update field_expense_head set active = true, for_medreps = false where code = 'country_mentor';
