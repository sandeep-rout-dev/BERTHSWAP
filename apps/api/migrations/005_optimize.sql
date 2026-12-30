-- One answer of the optimizer, kept so that it can be explained and sent later. `mark` is the fingerprint of everything it was based on.
create table optimizations (
  id uuid primary key, run_id uuid not null references runs on delete cascade, revision int not null, mark text not null, at timestamptz not null,
  body jsonb not null, plans jsonb
);
