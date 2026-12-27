-- Credential and badge hashes remain server-only. Presence observations are not timesheets.
create table if not exists public.kitchen_rfid_readers (
 tablet_id integer primary key references public.kitchen_tablet_settings(id) on delete cascade,
 token_hash text not null unique, active boolean not null default true,
 last_seen_at timestamptz, candidate_hash text, candidate_event text, candidate_at timestamptz
);
create table if not exists public.kitchen_rfid_secret (
 id integer primary key check(id=1), secret text not null
);
insert into public.kitchen_rfid_secret values(1,gen_random_uuid()::text||gen_random_uuid()::text) on conflict do nothing;
create table if not exists public.kitchen_rfid_badges (
 badge_hash text primary key, staff_id uuid not null references public.kitchen_staff(id) on delete cascade,
 created_at timestamptz not null default now()
);
create table if not exists public.kitchen_rfid_events (
 tablet_id integer not null references public.kitchen_rfid_readers(tablet_id) on delete cascade,
 event_id text not null, staff_id uuid references public.kitchen_staff(id) on delete set null,
 badge_hash text, observed_at timestamptz not null default now(),
 primary key(tablet_id,event_id)
);
create index if not exists kitchen_rfid_recent on public.kitchen_rfid_events(tablet_id,observed_at desc);
alter table public.kitchen_rfid_readers enable row level security;
alter table public.kitchen_rfid_secret enable row level security;
alter table public.kitchen_rfid_badges enable row level security;
alter table public.kitchen_rfid_events enable row level security;
revoke all on public.kitchen_rfid_readers,public.kitchen_rfid_secret,public.kitchen_rfid_badges,public.kitchen_rfid_events from public,anon,authenticated;
grant select,insert,update,delete on public.kitchen_rfid_readers,public.kitchen_rfid_secret,public.kitchen_rfid_badges,public.kitchen_rfid_events to service_role;
create or replace function public.kitchen_rfid_scan(p_token text,p_badge text,p_event text) returns text
language plpgsql security invoker set search_path=public,pg_temp as $$
declare r kitchen_rfid_readers%rowtype; s uuid; existing uuid;
begin
 select * into r from kitchen_rfid_readers where token_hash=p_token and active for update;
 if not found then return 'denied'; end if;
 update kitchen_rfid_readers set last_seen_at=now() where tablet_id=r.tablet_id;
 if p_event is null then return 'online'; end if;
 select staff_id into existing from kitchen_rfid_events where tablet_id=r.tablet_id and event_id=p_event;
 if found then return case when existing is null then 'unknown' else 'accepted' end; end if;
 select b.staff_id into s from kitchen_rfid_badges b join kitchen_staff k on k.id=b.staff_id
 join college_personnel p on p.id=k.personnel_id where b.badge_hash=p_badge and k.active and not p.archived;
 insert into kitchen_rfid_events(tablet_id,event_id,staff_id,badge_hash) values(r.tablet_id,p_event,s,case when s is not null then p_badge end);
 if s is null then update kitchen_rfid_readers set candidate_hash=p_badge,candidate_event=p_event,candidate_at=now() where tablet_id=r.tablet_id; end if;
 return case when s is null then 'unknown' else 'accepted' end;
end $$;
create or replace function public.kitchen_rfid_assign(p_tablet integer,p_event text,p_staff uuid) returns boolean
language plpgsql security invoker set search_path=public,pg_temp as $$
declare r kitchen_rfid_readers%rowtype;
begin
 select * into r from kitchen_rfid_readers where tablet_id=p_tablet and active for update;
 if not found or r.candidate_hash is null or r.candidate_event is distinct from p_event or r.candidate_at < now()-interval '2 minutes' then return false; end if;
 if not exists(select 1 from kitchen_staff k join college_personnel p on p.id=k.personnel_id where k.id=p_staff and k.active and not p.archived) then return false; end if;
 insert into kitchen_rfid_badges(badge_hash,staff_id) values(r.candidate_hash,p_staff) on conflict do nothing;
 if not found then return false; end if;
 update kitchen_rfid_readers set candidate_hash=null,candidate_event=null,candidate_at=null where tablet_id=p_tablet;
 return true;
end $$;
revoke all on function public.kitchen_rfid_scan(text,text,text),public.kitchen_rfid_assign(integer,text,uuid) from public,anon,authenticated;
grant execute on function public.kitchen_rfid_scan(text,text,text),public.kitchen_rfid_assign(integer,text,uuid) to service_role;
-- Automated deletion via existing pg_cron extension; unknown scans expire in one day.
select cron.schedule('kitchen-rfid-retention','17 3 * * *', $job$
delete from public.kitchen_rfid_events where observed_at < now()-interval '30 days' or (staff_id is null and observed_at < now()-interval '1 day');
update public.kitchen_rfid_readers set candidate_hash=null,candidate_event=null,candidate_at=null where candidate_at < now()-interval '2 minutes';
$job$);
