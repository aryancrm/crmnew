-- The full check, 29 Nov 2026 (the Online desk's walks, I1b #11-12 and I3 #12).
--
-- 1. A medicine's name with its strength, said once, for a list made in SQL: the database's twin of
--    medicineLabel (apps/api/src/inventory/rules.ts, apps/web/src/inventory/names.ts). Some names
--    already carry the strength ("AnnaGet 1mg" with "1mg" read "AnnaGet 1mg 1mg" on the quotation):
--    the strength is added only when the name doesn't end with it nor has it as its own words; a
--    name ending in the strength's number ("AzaGet 200" with "200mg") takes the strength in its
--    place. The data stays as Inventory typed it. No medicine (a name that is null, as from a left
--    join with none) gives null, as `m.name || ' ' || m.strength` did, so a list's coalesce to the
--    line's own words still works.
create or replace function medicine_label(name text, strength text) returns text
language plpgsql immutable as $$
declare
  named text := regexp_replace(coalesce(name, ''), '^\s+|\s+$', '', 'g');
  strong text := regexp_replace(coalesce(strength, ''), '^\s+|\s+$', '', 'g');
  target text;
  words text[];
  run text;
  lead text;
begin
  if name is null then
    return null;
  end if;
  if strong = '' then
    return named;
  end if;
  target := lower(regexp_replace(strong, '\s+', '', 'g'));
  if right(lower(regexp_replace(named, '\s+', '', 'g')), length(target)) = target then
    return named;
  end if;
  -- The strength as the name's own words, anywhere in it (never a part of another number).
  words := regexp_split_to_array(lower(named), '\s+');
  for i in 1 .. coalesce(array_length(words, 1), 0) loop
    run := '';
    for j in i .. array_length(words, 1) loop
      exit when length(run) >= length(target);
      run := run || words[j];
    end loop;
    if run = target then
      return named;
    end if;
  end loop;
  lead := substring(strong from '^[0-9]+(?:[.,][0-9]+)?');
  if lead is not null and (named = lead or right(named, length(lead) + 1) = ' ' || lead) then
    return regexp_replace(
      regexp_replace(left(named, length(named) - length(lead)), '\s+$', '') || ' ' || strong,
      '^\s+|\s+$', '', 'g');
  end if;
  return named || ' ' || strong;
end $$;
--> statement-breakpoint
-- 2. The quotations being worked on cases, saved with the strength said twice: each such line says
--    its medicine as the label does. Only a line whose words are exactly its medicine's name and
--    strength joined changes; a quotation already sent keeps its own copy (quotation_link).
update lead l set quote_lines = (
    select jsonb_agg(
      case when m.id is not null and q.line->>'medicine' = m.name || coalesce(' ' || m.strength, '')
        then jsonb_set(q.line, '{medicine}', to_jsonb(medicine_label(m.name, m.strength)))
        else q.line end
      order by q.n)
    from jsonb_array_elements(l.quote_lines) with ordinality as q(line, n)
      left join medicine m on m.id = (q.line->>'medicineId')::bigint)
where jsonb_typeof(l.quote_lines) = 'array'
  and exists (
    select 1 from jsonb_array_elements(l.quote_lines) as q(line)
      join medicine m on m.id = (q.line->>'medicineId')::bigint
    where q.line->>'medicine' = m.name || coalesce(' ' || m.strength, '')
      and q.line->>'medicine' <> medicine_label(m.name, m.strength));
--> statement-breakpoint
-- 3. Patients a case filed "Pays in advance" whatever they paid (online/service.ts patientOf filed
--    every new patient so until 29 Nov): filed now as their orders are paid, only where it is
--    certain:
--    - made by a case: the case that made them says "<name> added as a customer." in its activity,
--      by the one who filed them; never a customer from Zoho, nor one with Zoho's history;
--    - still filed "in advance";
--    - every order of theirs (in any state) on one and the same terms, and not in advance: cash on
--      delivery (→ cash on delivery), or a guarantee letter's 60 days (→ 60 days, as the letter's
--      order is filed).
--    A patient whose orders disagree, or who has none, stays as filed.
update customer c set payment_terms = t.terms, payment_days = t.days
from (
  select o.customer_id, min(o.payment_terms) as terms, min(o.payment_days) as days
  from sales_order o
  group by o.customer_id
  having count(distinct o.payment_terms) = 1
    and count(distinct coalesce(o.payment_days, -1)) = 1
    and min(o.payment_terms) <> 'advance'
    and (min(o.payment_terms) = 'days') = (min(o.payment_days) is not null)
) t
where t.customer_id = c.id
  and c.kind = 'patient'
  and c.payment_terms = 'advance'
  and c.zoho_id is null
  and exists (
    select 1 from lead l join lead_event e on e.lead_id = l.id
    where l.customer_id = c.id and e.kind = 'status' and e.message like '% added as a customer.'
      and e.by_person is not distinct from c.added_by)
  and not exists (select 1 from past_order x where x.customer_id = c.id)
  and not exists (select 1 from past_invoice x where x.customer_id = c.id)
  and not exists (select 1 from book_doc x where x.customer_id = c.id)
  and not exists (select 1 from zoho_contact x where x.customer_id = c.id);
