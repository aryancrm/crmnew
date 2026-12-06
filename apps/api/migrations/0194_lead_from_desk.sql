-- A case the Online desk hands to PAP stays the desk's enquiry (Aryan, 29 Nov: "PAP is only a way
-- orders come: those enquiries and orders count"). Until now that was known by its agent
-- (origin_person_id); a case nobody on the desk owned (a website order, an old Messenger enquiry)
-- left the desk's sight once handed over. Kept on the case itself (6 Dec, before the desk's 291
-- guarantee-letter cases on live move to the PAP person).
alter table lead add column from_desk boolean not null default false;
--> statement-breakpoint
update lead l set from_desk = true
  where l.desk = 'pap' and exists (select 1 from person dp where dp.id = l.origin_person_id
    and (dp.role in ('online', 'admin') or (dp.role = 'medrep' and dp.channel_id = (select id from channel where code = 'ONLINE'))));
