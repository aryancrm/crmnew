-- The old organisation chart's last trace (Aryan, 28 Nov: "the work also ran on the organisation
-- chart, with URO and Bone Care, the hierarchy on their basis; I removed it completely; now the
-- hierarchy is built on the Headquarters"). Its boxes went on 27-28 Nov (PLAN 256); the channel row
-- the Uro & Onco Care box left behind stayed, with nobody, no team, no territory and no order on it.
-- It goes only when nothing points at it.
delete from channel c
where c.code = 'URO'
  and not exists (select 1 from person p where p.channel_id = c.id)
  and not exists (select 1 from org_unit u where u.channel_id = c.id)
  and not exists (select 1 from area a where a.channel_id = c.id)
  and not exists (select 1 from sales_order o where o.channel_id = c.id);
