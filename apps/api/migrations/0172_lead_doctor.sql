-- The doctor who sent a guarantee-letter patient (Codex's review for Aryan, 28 Nov): an Rx CHC hands
-- the patient to PAP, PAP places the order, and the order names that doctor, so it counts on the
-- HQ's referral list (a guarantee letter is a referral's, and a referral names its doctor, PLAN 31).
alter table lead add column if not exists doctor_id bigint references customer (id);
