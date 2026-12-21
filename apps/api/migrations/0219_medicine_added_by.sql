-- Who added each medicine to the list (16 Dec, Aryan: "on which date which person put the medicine
-- in"). The date was kept already (created_at); the person from now on. Those added before show
-- their date only.
alter table medicine add column created_by bigint references person (id);
