-- "Country Mentor" came in with the old field app's list of expense heads, but it is a job title,
-- not an expense (Aryan, 29 Nov). It is no longer offered; any expense already filed under it
-- keeps its head, so nothing with history changes.
update field_expense_head set active = false where code = 'country_mentor';
