-- What passengers tell each other about trains and stations. Who said it is kept only so that each person counts once, and is never shown.
create table landmarks (id text primary key, station text not null, platform text not null, kind text not null, at_m int not null check (at_m between 0 and 1500), created_at timestamptz not null);
create index landmarks_at on landmarks (station, platform);
create table notes (account uuid not null references accounts on delete cascade, kind text not null check (kind in ('ORDER','SIDE','STOP','STATUS','WRONG')), subject text not null, value text not null, at timestamptz not null, primary key (account, kind, subject));
create index notes_about on notes (kind, subject);
