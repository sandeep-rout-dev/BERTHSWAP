-- A room belongs to one plan or one party. For a plan, everyone chooses how far chat may go; the lowest choice counts.
create table room_members (run_id uuid not null references runs on delete cascade, room uuid not null, holder text not null, level text not null check (level in ('OFF', 'PRESETS', 'TEXT')), muted boolean not null default false, primary key (room, holder));
create table messages (
  id uuid primary key, run_id uuid not null references runs on delete cascade, room uuid not null, holder text not null, at timestamptz not null,
  preset text, text text, note text, ends_at timestamptz, seq bigint generated always as identity, check (num_nonnulls(preset, text, note) = 1)
);
create index room_messages on messages (room, seq);
create table polls (id uuid primary key, run_id uuid not null references runs on delete cascade, party_id uuid not null references parties on delete cascade, question text not null, options jsonb not null, at timestamptz not null);
create table votes (poll_id uuid not null references polls on delete cascade, holder text not null, option int not null, primary key (poll_id, holder));
create table feedback (plan_id uuid not null, run_id uuid not null references runs on delete cascade, holder text not null, answer text not null check (answer in ('GOOD', 'MIXED', 'BAD')), primary key (plan_id, holder));
alter table shares add column opened_at timestamptz[] not null default '{}';
-- The practice train clock: when it was started and how many train minutes pass in a real minute.
alter table runs add column travel jsonb;
