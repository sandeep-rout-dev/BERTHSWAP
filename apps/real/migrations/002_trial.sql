-- Alerts by e-mail are a choice. The address is kept locked with a key that is not in this database, and is deleted when alerts are turned off.
alter table accounts add column mailbox text;
create table alerts (id bigint generated always as identity primary key, account uuid not null references accounts on delete cascade, plan uuid not null references plans on delete cascade, what text not null check (what in ('ASKED','AGREED','CALLED_OFF')), created_at timestamptz not null, tries int not null default 0, next_at timestamptz not null, unique (account, plan, what));
create table invites (code_mac text primary key, uses int not null check (uses >= 0), expires_at timestamptz not null);
-- For the trial's results. A word and a day, nothing about who.
create table tally (day date not null, what text not null);
