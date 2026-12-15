-- The new-customer form, all three systems together (12 Dec, the developer: "Yes do it, finish it").
-- From getmeds-system: a person's title, first and last name; a delivery address of its own (none:
-- the address); a business's contact person. From ovio: each Customer Type's own questions (a
-- doctor's department, patients a day, top molecules; a hospital's oncology profile; B2B's trade
-- profile; BID's PhilGEPS), kept in `profile` by the field's key, and the list of those questions
-- in customer_question, which the Admin keeps (add, rename, hide, require) without new programming.

alter table customer add column if not exists title text;
--> statement-breakpoint
alter table customer add column if not exists first_name text;
--> statement-breakpoint
alter table customer add column if not exists last_name text;
--> statement-breakpoint
alter table customer add column if not exists delivery_address text;
--> statement-breakpoint
alter table customer add column if not exists contact_name text;
--> statement-breakpoint
alter table customer add column if not exists contact_role text;
--> statement-breakpoint
alter table customer add column if not exists contact_phone text;
--> statement-breakpoint
alter table customer add column if not exists profile jsonb not null default '{}'::jsonb;
--> statement-breakpoint

create table if not exists customer_question (
  id serial primary key,
  -- Where its answer is kept in customer.profile; made once from its first label, never changed.
  key text not null unique,
  label text not null,
  -- text, long_text, number, money (whole centavos), date, phone, choice, multi_choice
  type text not null check (type in ('text', 'long_text', 'number', 'money', 'date', 'phone', 'choice', 'multi_choice')),
  section text not null default 'More about them',
  options text[] not null default '{}',
  -- The Customer Types it is asked of; none: every type.
  kinds text[] not null default '{}',
  -- The Divisions whose people are asked it; none: every Division.
  divisions text[] not null default '{}',
  required boolean not null default false,
  hidden boolean not null default false,
  help text,
  sort integer not null default 0,
  -- Came with the CRM (from ovio's forms): renamed or hidden, never deleted.
  standard boolean not null default false,
  created_at timestamptz not null default now(),
  changed_by integer references person(id)
);
--> statement-breakpoint

insert into customer_question (key, label, type, section, options, kinds, help, sort, standard) values
  -- What kind each is, finer than the Customer Type (ovio's types per Division).
  ('doctor_type', 'Type of doctor', 'choice', 'The customer', '{Doctor,Oncologist,Fellow,Resident}', '{doctor}', null, 10, true),
  ('hospital_type', 'Type of hospital', 'choice', 'The customer', '{Hospital,"Cancer center","Dialysis center","Government hospital"}', '{hospital}', null, 11, true),
  ('drugstore_type', 'Type of drugstore', 'choice', 'The customer', '{Drugstore,"Drugstore chain"}', '{drugstore}', null, 12, true),
  ('distributor_type', 'Type of distributor', 'choice', 'The customer', '{Distributor,Wholesaler}', '{distributor}', null, 13, true),
  ('government_type', 'Type of government buyer', 'choice', 'The customer', '{"Government hospital","DOH office",LGU}', '{government}', null, 14, true),
  -- Every business and doctor (ovio's Rx form): how much they matter.
  ('category', 'Category', 'choice', 'The customer', '{"A: top priority","B: regular","C: occasional"}', '{doctor,hospital,drugstore,distributor,government}', null, 20, true),
  ('potential', 'Business potential (₱ a month)', 'money', 'The customer', '{}', '{doctor,hospital,drugstore,distributor,government}', 'Roughly how much business they could bring, in pesos a month.', 21, true),
  ('landline', 'Landline', 'phone', 'The customer', '{}', '{doctor,hospital,drugstore,distributor,government}', null, 22, true),
  -- A doctor (ovio's people fields and Professional profiling).
  ('department', 'Department', 'choice', 'The doctor', '{"Medical oncology",Hematology,Urology,"Gynecologic oncology",Nephrology,"Surgical oncology","Uro-oncology","Pediatric oncology","Pediatric hematology",Other}', '{doctor}', null, 30, true),
  ('patients_per_day', 'Patients per day', 'number', 'The doctor', '{}', '{doctor}', 'About how many patients they see a day.', 32, true),
  ('products_of_interest', 'Our products they are interested in', 'long_text', 'The doctor', '{}', '{doctor}', null, 33, true),
  ('molecule_1', 'Top molecule 1', 'text', 'The doctor', '{}', '{doctor}', null, 34, true),
  ('molecule_1_patients', 'Patients a week (molecule 1)', 'number', 'The doctor', '{}', '{doctor}', null, 35, true),
  ('molecule_2', 'Top molecule 2', 'text', 'The doctor', '{}', '{doctor}', null, 36, true),
  ('molecule_2_patients', 'Patients a week (molecule 2)', 'number', 'The doctor', '{}', '{doctor}', null, 37, true),
  ('molecule_3', 'Top molecule 3', 'text', 'The doctor', '{}', '{doctor}', null, 38, true),
  ('molecule_3_patients', 'Patients a week (molecule 3)', 'number', 'The doctor', '{}', '{doctor}', null, 39, true),
  -- A person (ovio's Personal section): a doctor's, and a patient's birthday and gender. A doctor's
  -- qualification and gender are the field-work profile's (customer_field, 0129), not asked twice.
  ('gender', 'Gender', 'choice', 'Personal', '{Male,Female}', '{patient}', null, 50, true),
  ('birthday', 'Date of birth', 'date', 'Personal', '{}', '{doctor,patient}', null, 51, true),
  ('marital_status', 'Marital status', 'choice', 'Personal', '{Single,Married,Widowed,Separated}', '{doctor}', null, 52, true),
  ('anniversary', 'Wedding anniversary', 'date', 'Personal', '{}', '{doctor}', null, 53, true),
  ('interests', 'Interests and hobbies', 'long_text', 'Personal', '{}', '{doctor}', 'Their life outside work: family, sports, what they enjoy.', 54, true),
  -- A hospital (HOS's oncology profile).
  ('cancer_patients', 'Cancer patients a month', 'number', 'Oncology profile', '{}', '{hospital}', 'About how many cancer patients they treat a month.', 60, true),
  ('cancer_types', 'Cancer types treated', 'multi_choice', 'Oncology profile', '{Breast,Lung,Colorectal,Prostate,Liver,Cervical,Ovarian,Blood,Lymphoma,Kidney,Bladder,Stomach,Other}', '{hospital}', null, 61, true),
  ('formulary', 'Our products on their formulary', 'long_text', 'Oncology profile', '{}', '{hospital}', null, 62, true),
  -- A drugstore or distributor (B2B's trade profile).
  ('monthly_volume', 'Monthly volume (₱)', 'money', 'Trade profile', '{}', '{drugstore,distributor}', 'About how much they buy from us a month, in pesos.', 70, true),
  ('products_carried', 'Our products they carry', 'long_text', 'Trade profile', '{}', '{drugstore,distributor}', null, 71, true),
  -- A government buyer (BID).
  ('procurement_office', 'Procurement office', 'text', 'Bidding', '{}', '{government}', 'The office that runs their bids (BAC secretariat, supply office).', 80, true),
  ('philgeps', 'PhilGEPS reference', 'text', 'Bidding', '{}', '{government}', 'Their number on PhilGEPS, to find their bid notices.', 81, true)
on conflict (key) do nothing;
