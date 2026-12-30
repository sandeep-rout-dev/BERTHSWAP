-- Who is looking after an item, and notes that are never edited. `ref` is a plan or a case of the same run.
create table desk (run_id uuid not null references runs on delete cascade, ref uuid not null, owner text, done boolean not null default false, primary key (run_id, ref));
create table desk_notes (seq bigint generated always as identity primary key, run_id uuid not null references runs on delete cascade, ref uuid not null, author text not null, text text not null, at timestamptz not null);
create trigger desk_notes_write_once before update or delete on desk_notes for each row execute function write_once();
alter table cases drop constraint cases_state_check;
alter table cases add constraint cases_state_check check (state in ('RECEIVED', 'RESOLVED', 'APPEALED'));
alter table cases add column appeal text;
