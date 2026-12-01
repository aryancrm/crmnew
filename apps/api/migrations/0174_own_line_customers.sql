-- Customers a team lead or a head added himself before the "own line" rule move into his own line,
-- in no HQ, as the ones he adds now do (Aryan, 28 Nov: "His own line"; 29 Nov: "Yes"). Before that
-- rule a customer he added fell in whichever HQ's towns named its city (Javed's hospital in Quezon
-- City went to the Hospital team's HQ there). Only what is surely his own moves:
-- - added by a team lead or a head who holds a lead seat with no HQ today (his own line);
-- - sitting in an HQ (a seller's seat's area, never a lead's) whose towns name its city: it fell
--   there by its town, nobody put it there by hand;
-- - nobody else's work with it: no order of this CRM in any state (as the buyer or as the doctor
--   named on it) sold or placed by anyone else or counted on any seat but a lead's own; no history
--   from Zoho; no visit, doctors' list, samples, call, follow-up, care group, request, PAP or Online
--   desk case of anyone else; no B2B, CLIDP, Modern Trade, hospital or points account. A customer a
--   MedRep sells to never moves.
-- Only the customer's HQ is emptied: nothing is deleted, and its orders keep their seats, so no
-- figure counted by an order's seat changes.
update customer c set area_id = null
where c.area_id is not null
  and exists (
    select 1 from person p
      join seat_holder h on h.person_id = p.id and h.kind = 'holder'
        and h.starts_on <= (now() at time zone 'Asia/Manila')::date
        and (h.ends_on is null or h.ends_on >= (now() at time zone 'Asia/Manila')::date)
      join seat s on s.id = h.seat_id and s.active and s.lead and s.area_id is null
    where p.id = c.added_by and p.active and p.role in ('team_lead', 'manager'))
  and exists (select 1 from seat s where s.area_id = c.area_id and not s.lead)
  and not exists (select 1 from seat s where s.area_id = c.area_id and s.lead)
  and exists (select 1 from area a where a.id = c.area_id
    and exists (select 1 from unnest(a.cities) as town where lower(trim(town)) = lower(trim(c.city))))
  and not exists (
    select 1 from sales_order o where (o.customer_id = c.id or o.doctor_id = c.id)
      and (o.medrep_id is distinct from c.added_by or o.raised_by is distinct from c.added_by
        or (o.seat_id is not null and not exists (select 1 from seat s where s.id = o.seat_id and s.lead and s.area_id is null))))
  and not exists (select 1 from past_order x where x.customer_id = c.id)
  and not exists (select 1 from past_invoice x where x.customer_id = c.id)
  and not exists (select 1 from past_payment x where x.customer_id = c.id)
  and not exists (select 1 from book_doc x where x.customer_id = c.id)
  and not exists (select 1 from zoho_contact x where x.customer_id = c.id)
  and not exists (select 1 from visit x where x.customer_id = c.id and x.person_id is distinct from c.added_by)
  and not exists (
    select 1 from doctor_list x where x.customer_id = c.id
      and (x.set_by is distinct from c.added_by or not exists (select 1 from seat s where s.id = x.seat_id and s.lead and s.area_id is null)))
  and not exists (select 1 from sample_move x where x.customer_id = c.id and x.person_id is distinct from c.added_by)
  and not exists (select 1 from account_call x where x.customer_id = c.id and x.by_person is distinct from c.added_by)
  and not exists (select 1 from field_follow_up x where x.customer_id = c.id and x.person_id is distinct from c.added_by)
  and not exists (select 1 from field_prescribing x where x.customer_id = c.id and x.by_person is distinct from c.added_by)
  and not exists (select 1 from care_group x where x.doctor_id = c.id and x.enrolled_by is distinct from c.added_by)
  and not exists (select 1 from medicine_request_ask x where x.customer_id = c.id and x.person_id is distinct from c.added_by)
  and not exists (
    select 1 from lead x where (x.customer_id = c.id or x.doctor_id = c.id)
      and coalesce(x.origin_person_id, x.created_by) is distinct from c.added_by)
  and not exists (select 1 from b2b_account x where x.customer_id = c.id)
  and not exists (select 1 from clidp_account x where x.customer_id = c.id)
  and not exists (select 1 from clidp_listing x where x.customer_id = c.id)
  and not exists (select 1 from mt_listing x where x.customer_id = c.id)
  and not exists (select 1 from hospital_accreditation x where x.customer_id = c.id and x.by_person is distinct from c.added_by)
  and not exists (select 1 from hospital_formulary x where x.customer_id = c.id and x.by_person is distinct from c.added_by)
  and not exists (select 1 from points_account x where x.customer_id = c.id);
