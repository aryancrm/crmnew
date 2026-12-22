-- The apps a company doesn't have (PLAN 51, 22 Dec 2026, the developer: a company takes only the apps
-- it pays for). Kept as the ones switched off, so every company on the list today, and every new one,
-- has all of them until an app is switched off in our control panel. Nothing of its data is touched.

alter table company add column apps_off text[] not null default '{}';
