-- A company's own email domain is optional (4 Dec 2026): many companies have none, their people use
-- Gmail, Yahoo and the like. The company's login ID is then any email. A company without a domain
-- signs its short seat logins in with its Org ID after the @ (hos1@749607).

alter table company alter column login_domain drop not null;
