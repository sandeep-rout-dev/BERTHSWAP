-- A saved search result, so that pages stay the same while requests change. Entries name bookings, so they never leave the server.
create table board_searches (
  id uuid primary key, run_id uuid not null references runs on delete cascade, holder text not null, allocation_id text not null,
  entries jsonb not null, expires_at timestamptz not null
);
alter table memberships add column alerts jsonb not null default '{"mode":"ALL","quiet":null}';
