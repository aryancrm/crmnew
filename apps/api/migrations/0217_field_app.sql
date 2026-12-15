-- Field, an app of its own for the field (PLAN 50, 14 Dec 2026): who opens it. A MedRep whose seat
-- works in the field, and a lead or head with field people anywhere under them (four levels down
-- the reporting line at most; person_reports_to keeps it quick).
create or replace function in_field_team(p_person bigint) returns boolean
language sql stable as $$
  select case
    when p.role = 'medrep' then coalesce(person_works(p.id) = 'field', false)
    when p.role in ('team_lead', 'manager') then exists (
      with recursive under as (
        select u.id, 1 as depth from person u where u.reports_to = p.id and u.active
        union all
        select q.id, under.depth + 1 from person q join under on q.reports_to = under.id
          where q.active and under.depth < 4
      )
      select 1 from under where person_works(under.id) = 'field')
    else false end
  from person p where p.id = p_person
$$;
