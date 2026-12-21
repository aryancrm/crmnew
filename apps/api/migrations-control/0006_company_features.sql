-- Extras a company has or not, switched in our control panel (11 Dec 2026, the developer: "PAP is an
-- exclusive feature for our company; not all companies will have PAP"). The first: 'pap', the
-- Patient Assistance Program (guarantee letters worked by a PAP person). Every company on the list
-- today keeps what it has (PAP on); a company added from now starts without, and is given it in the panel.

alter table company add column features text[] not null default '{}';
--> statement-breakpoint
update company set features = array['pap'];
