-- Run once in the school's Supabase SQL editor. No demo records or credentials.
begin;
create schema if not exists sk_private;
revoke all on schema sk_private from public,anon,authenticated;
create table if not exists sk_private.staff_access(user_id uuid primary key references auth.users(id) on delete cascade);
create table if not exists sk_private.school(singleton boolean primary key default true check(singleton),revision bigint not null default 0, data jsonb);
insert into sk_private.school(singleton) values(true) on conflict do nothing;
create table if not exists sk_private.changes(revision bigint primary key,actor uuid not null,at timestamptz default now());
create table if not exists sk_private.enrolments(session_year int, student_id int, class_id int not null,roll int check(roll>0),details jsonb not null,primary key(session_year,student_id),unique(session_year,class_id,roll));
create table if not exists sk_private.entries(session_year int,entry_no int,student_id int not null,receipt text unique,amount bigint not null,details jsonb not null,actor uuid not null,created_at timestamptz default now(),primary key(session_year,entry_no));
alter table sk_private.staff_access enable row level security;
alter table sk_private.school enable row level security;
alter table sk_private.changes enable row level security;
alter table sk_private.enrolments enable row level security;
alter table sk_private.entries enable row level security;
revoke all on all tables in schema sk_private from public,anon,authenticated;
create or replace function public.sk_read() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from sk_private.staff_access where user_id=auth.uid()) then raise exception 'School access required';end if;
 return (select jsonb_build_object('revision',revision,'data',data) from sk_private.school where singleton);
end $$;
create or replace function public.sk_write(expected bigint,payload jsonb) returns bigint language plpgsql security definer set search_path='' as $$
declare rev bigint; previous jsonb; yr record; t jsonb; i int; old_count int;
begin
 if not exists(select 1 from sk_private.staff_access where user_id=auth.uid()) then raise exception 'School access required';end if;
 select revision,data into rev,previous from sk_private.school where singleton for update;
 if rev is distinct from expected then raise exception 'Another staff member saved changes. Reload and try again.';end if;
 if jsonb_typeof(payload->'years') is distinct from 'object' or not (payload ? 'next') or (payload->>'next')::int<coalesce((previous->>'next')::int,1) then raise exception 'Invalid school data';end if;
 if exists(select 1 from jsonb_object_keys(previous->'years') k where not ((payload->'years') ? k)) then raise exception 'Cannot remove a session';end if;
 for yr in select * from jsonb_each(payload->'years') loop
  if jsonb_typeof(yr.value->'events') is distinct from 'array' or jsonb_typeof(yr.value->'students') is distinct from 'array' then raise exception 'Invalid session';end if;
  if exists(select 1 from sk_private.enrolments e where e.session_year=yr.key::int and not exists(select 1 from jsonb_array_elements(yr.value->'students') s where (s->>'id')::int=e.student_id)) then raise exception 'Cannot remove students';end if;
  delete from sk_private.enrolments where session_year=yr.key::int;
  insert into sk_private.enrolments select yr.key::int,(s->>'id')::int,(s->>'c')::int,nullif((s->>'roll')::int,0),s from jsonb_array_elements(yr.value->'students') s;
  old_count:=coalesce(jsonb_array_length(previous->'years'->yr.key->'events'),0);
  if jsonb_array_length(yr.value->'events')<old_count then raise exception 'Cannot delete ledger entries';end if;
  i:=0;
  for t in select value from jsonb_array_elements(yr.value->'events') loop
   i:=i+1;
   if i<=old_count then
    if t is distinct from (previous->'years'->yr.key->'events'->(i-1)) then raise exception 'Use a reversal to correct an entry';end if;
   else
    if (t->>'no')::int is distinct from i or not exists(select 1 from sk_private.enrolments where session_year=yr.key::int and student_id=(t->>'id')::int) then raise exception 'Invalid ledger entry';end if;
    insert into sk_private.entries(session_year,entry_no,student_id,receipt,amount,details,actor) values(yr.key::int,i,(t->>'id')::int,t->>'ref',(t->>'delta')::bigint,t,auth.uid());
   end if;
  end loop;
 end loop;
 if exists(select 1 from sk_private.entries group by session_year,student_id having sum(amount)<0) then raise exception 'Negative student balance';end if;
 update sk_private.school set data=payload,revision=rev+1 where singleton;
 insert into sk_private.changes(revision,actor) values(rev+1,auth.uid());
 return rev+1;
end $$;
revoke all on function public.sk_read(),public.sk_write(bigint,jsonb) from public,anon,authenticated;
grant execute on function public.sk_read(),public.sk_write(bigint,jsonb) to authenticated;
commit;
-- After creating a verified staff account, add its UUID in the SQL editor:
-- insert into sk_private.staff_access(user_id) values ('STAFF-UUID-HERE');

