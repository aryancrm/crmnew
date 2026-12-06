-- The desks' common password is taken off (7 Dec, the developer: one account per person, so every
-- desk action has a name on it). Management, Finance and Dispatch sign in with their own login; it
-- lasts the working day, and a shared computer switches between the accounts signed in on it.
-- The password's hash goes, and any desk screen still open ends. The session.desk column stays
-- (old sessions' history); nothing opens one now.
delete from setting where key = 'desk_password';
--> statement-breakpoint
delete from session where desk is not null;
