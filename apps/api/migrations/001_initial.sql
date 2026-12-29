-- One run is one isolated demo. Deleting the run deletes everything in it.
create extension if not exists btree_gist;

create table runs (
  id uuid primary key,
  seed text not null,
  revision int not null,
  mode text not null default 'OPEN' check (mode in ('OPEN', 'PAUSED', 'FROZEN')),
  policy jsonb not null,
  created_at timestamptz not null,
  last_active_at timestamptz not null,
  ends_at timestamptz not null
);
create table run_charts (run_id uuid not null references runs on delete cascade, revision int not null, chart jsonb not null, primary key (run_id, revision));

-- What the ticket says.
create table allocations (
  run_id uuid not null references runs on delete cascade, id text not null,
  holder text not null, reference text not null, coach_id text, berth int, legs int4range not null, status text not null,
  primary key (run_id, id)
);
-- Who sits where in the demo. The two exclusion rules are the last line of defence against a double booking.
create table assignments (
  run_id uuid not null references runs on delete cascade, allocation_id text not null,
  holder text not null, resource text not null, legs int4range not null, shared boolean not null, plan_id uuid,
  primary key (run_id, allocation_id),
  constraint one_rider_per_berth exclude using gist (run_id with =, resource with =, legs with &&) where (not shared) deferrable initially deferred,
  constraint one_berth_per_rider exclude using gist (run_id with =, holder with =, legs with &&) deferrable initially deferred
);

create table entitlements (run_id uuid not null references runs on delete cascade, allocation_id text not null, code_hash text not null, primary key (run_id, allocation_id));
create table otps (run_id uuid not null references runs on delete cascade, contact text not null, code text not null, expires_at timestamptz not null, tries int not null default 0, primary key (run_id, contact));
create table sessions (
  token_hash text primary key, run_id uuid not null references runs on delete cascade,
  role text not null check (role in ('passenger', 'reviewer', 'moderator', 'operator', 'auditor')),
  actor text not null, holder text, expires_at timestamptz not null
);
create table memberships (run_id uuid not null references runs on delete cascade, allocation_id text not null, holder text not null, approaches text not null default 'OPEN' check (approaches in ('OPEN', 'NONE')), revoked_at timestamptz, primary key (run_id, allocation_id));

create table requests (
  id uuid primary key, run_id uuid not null references runs on delete cascade, allocation_id text not null, holder text not null,
  state text not null check (state in ('DRAFT', 'ACTIVE', 'PAUSED', 'WITHDRAWN', 'FULFILLED', 'ARCHIVED')),
  revision int not null, wish jsonb not null, sequence bigint generated always as identity, eligible_since timestamptz
);
create unique index one_live_request on requests (run_id, allocation_id) where state in ('ACTIVE', 'PAUSED');
create table declined (run_id uuid not null references runs on delete cascade, allocation_id text not null, resource text not null, primary key (run_id, allocation_id, resource));
create table watches (id uuid primary key, run_id uuid not null references runs on delete cascade, allocation_id text not null, holder text not null, wish jsonb not null, matched_at timestamptz, expires_at timestamptz not null);
create table blocks (run_id uuid not null references runs on delete cascade, blocker text not null, blocked text not null, primary key (run_id, blocker, blocked));

create table parties (id uuid primary key, run_id uuid not null references runs on delete cascade, goals jsonb not null, all_or_none boolean not null);
create table party_members (party_id uuid not null references parties on delete cascade, run_id uuid not null references runs on delete cascade, allocation_id text not null, primary key (run_id, allocation_id));
create table invites (code_hash text primary key, run_id uuid not null references runs on delete cascade, kind text not null check (kind in ('PARTY', 'SWAP')), party_id uuid references parties on delete cascade, allocation_id text not null, expires_at timestamptz not null, used_at timestamptz);

-- A new version of a plan is a new row. Old versions and their consents are never reused.
create table plans (
  id uuid not null, version int not null, run_id uuid not null references runs on delete cascade,
  state text not null, digest text not null, body jsonb not null, run_revision int not null, review boolean not null,
  created_at timestamptz not null, expires_at timestamptz not null, ready_by timestamptz, handover_by timestamptz, superseded boolean not null default false,
  primary key (id, version)
);
create index live_plans on plans (run_id, state);
create table plan_members (
  plan_id uuid not null, version int not null, run_id uuid not null references runs on delete cascade, allocation_id text not null, holder text not null,
  request_id uuid, request_revision int,
  decision text check (decision in ('ACCEPTED', 'DECLINED', 'WITHDRAWN')), decided_at timestamptz, ready_at timestamptz,
  report text check (report in ('MOVED', 'NOT_MOVED', 'NEEDS_HELP')), reported_at timestamptz,
  primary key (plan_id, version, allocation_id), foreign key (plan_id, version) references plans on delete cascade
);

create table idempotency (run_id uuid not null references runs on delete cascade, principal text not null, operation text not null, key text not null, payload_hash text not null, status int not null, reply jsonb not null, primary key (run_id, principal, operation, key));
-- Written in the same transaction as the change it reports. Clients read it by cursor.
create table outbox (seq bigint generated always as identity primary key, run_id uuid not null references runs on delete cascade, audience text not null, type text not null, ref text, at timestamptz not null);
create index outbox_reader on outbox (run_id, audience, seq);
create table inbox (id uuid primary key, run_id uuid not null references runs on delete cascade, holder text not null, type text not null, ref text, dedupe text not null, read boolean not null default false, deleted boolean not null default false, at timestamptz not null, unique (run_id, holder, dedupe));
create table audit (seq bigint generated always as identity primary key, run_id uuid not null references runs on delete cascade, at timestamptz not null, actor text not null, action text not null, plan_id uuid, plan_version int, detail jsonb not null);
create table cases (id uuid primary key, run_id uuid not null references runs on delete cascade, holder text not null, kind text not null, text text not null, plan_id uuid, state text not null default 'RECEIVED' check (state in ('RECEIVED', 'RESOLVED')), note text, at timestamptz not null);
create table shares (id uuid primary key, run_id uuid not null references runs on delete cascade, holder text not null, allocation_id text not null, token_hash text not null unique, expires_at timestamptz not null, revoked_at timestamptz, views int not null default 0);

-- Tickets and the audit trail are write-once. Rows go only when their whole demo is deleted, which arrives as a cascade.
create function write_once() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then return old; end if;
  raise exception '% cannot be changed', tg_table_name;
end $$;
create trigger allocations_write_once before update or delete on allocations for each row execute function write_once();
create trigger charts_write_once before update or delete on run_charts for each row execute function write_once();
create trigger audit_write_once before update or delete on audit for each row execute function write_once();
