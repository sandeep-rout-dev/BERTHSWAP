-- Real trips. No name, phone number, e-mail address or PNR is stored: only keyed fingerprints of the last two.
create table accounts (id uuid primary key default gen_random_uuid(), email_mac text not null unique, agreed_at timestamptz not null, last_seen timestamptz not null, closed boolean not null default false);
create table codes (email_mac text primary key, code_mac text not null, tries int not null default 0, expires_at timestamptz not null);
create table sessions (token_hash text primary key, account uuid not null references accounts on delete cascade, expires_at timestamptz not null);
create table trips (
  id uuid primary key default gen_random_uuid(), ref uuid not null unique default gen_random_uuid(), account uuid not null references accounts on delete cascade,
  train text not null check (train ~ '^[0-9]{5}$'), day date not null, board text not null, alight text not null check (alight <> board), class text not null,
  coach text not null, berth int not null check (berth between 1 and 99), kind text not null, pnr_mac text not null,
  mode text not null check (mode in ('LOOKING','ASK_ME','PAUSED')), want_kinds text[] not null default '{}', want_coach text, want_near int,
  check (want_near is null or want_coach is not null),
  agreed boolean not null default false, created_at timestamptz not null);
-- One claim per berth on the same trip, and one place per person on the same train.
create unique index one_claim on trips (train, day, board, alight, class, coach, berth);
create unique index one_place on trips (account, train, day, board, alight);
create index by_pnr on trips (pnr_mac);
create table plans (
  id uuid primary key default gen_random_uuid(), trip_key text not null, state text not null check (state in ('ASKING','AGREED','ENDED')), reason text,
  auto boolean not null, created_at timestamptz not null, expires_at timestamptz not null, ended_at timestamptz);
create table moves (
  plan uuid not null references plans on delete cascade, trip uuid not null references trips on delete cascade, takes uuid references trips on delete set null, -- the other person may leave; this one must still learn that it ended
  asked_first boolean not null default false, answer text check (answer in ('YES','NO')), outcome text check (outcome in ('DONE','PROBLEM')), agreed boolean not null default false,
  primary key (plan, trip), unique (plan, takes), check (trip <> takes), check (not agreed or (answer = 'YES' and takes is not null)));
-- Even if the code were wrong, nobody can be in two agreed swaps and no berth can be promised twice.
create unique index one_agreed_swap on moves (trip) where agreed;
create unique index one_agreed_taker on moves (takes) where agreed;
create table refusals (taker uuid not null references trips on delete cascade, giver uuid not null references trips on delete cascade, primary key (taker, giver));
create table blocks (account uuid not null references accounts on delete cascade, other uuid not null references accounts on delete cascade, primary key (account, other));
create table reports (id uuid primary key default gen_random_uuid(), number bigint generated always as identity (start with 1001), account uuid references accounts on delete set null, plan uuid, about text not null, words text not null, created_at timestamptz not null, answer text, answered_at timestamptz);
