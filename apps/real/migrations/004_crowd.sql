-- How full a coach is, given by someone in it. One row per person and train, so nobody can be in two coaches at once.
alter table notes drop constraint notes_kind_check;
alter table notes add constraint notes_kind_check check (kind in ('ORDER','SIDE','STOP','STATUS','WRONG','CROWD'));
