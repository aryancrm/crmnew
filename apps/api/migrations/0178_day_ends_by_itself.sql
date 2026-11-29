-- A day left open ends by itself at midnight, Manila (Aryan, 29 Nov 2026: "a day never stopped: no
-- telling anyone, it simply turns off by itself at midnight"). A field day nobody stopped (no day
-- report sent) is closed by the server's own timer (companies/start.ts, mr/day.ts endDaysLeftOpen):
-- it ends at the midnight after its day, its report stays not sent, and it is marked here so every
-- page can say "Ended by itself at midnight". Nobody is told.
alter table field_day add column ended_by_itself boolean not null default false;
--> statement-breakpoint
alter table field_day add constraint field_day_ended_by_itself_check
  check (not ended_by_itself or ended_at is not null);
