-- How late a train was at a station, and which platform it now uses. One row per person and train, or per person, train and station.
alter table notes drop constraint notes_kind_check;
alter table notes add constraint notes_kind_check check (kind in ('ORDER','SIDE','STOP','STATUS','WRONG','CROWD','LATE','PLATFORM'));
