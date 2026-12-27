-- Additive migration: retain the original tablet (id=1), pairing and all settings.
alter table public.kitchen_tablet_settings drop constraint kitchen_tablet_settings_id_check;
alter table public.kitchen_tablet_settings add constraint kitchen_tablet_settings_id_check check (id between 1 and 99);
alter table public.kitchen_tablet_settings add column device_name text not null default 'Tablette principale' check (length(btrim(device_name)) between 1 and 80);
create sequence public.kitchen_tablet_device_ids start 2 maxvalue 99 no cycle;
alter table public.kitchen_tablet_settings alter column id set default nextval('public.kitchen_tablet_device_ids');
revoke all on sequence public.kitchen_tablet_device_ids from public,anon,authenticated;
grant usage,select on sequence public.kitchen_tablet_device_ids to service_role;
create unique index kitchen_tablet_unique_pair_hash on public.kitchen_tablet_settings(pair_hash) where pair_hash is not null;
create unique index kitchen_tablet_unique_session_hash on public.kitchen_tablet_settings(session_hash) where session_hash is not null;

alter table public.kitchen_pms_records add column photo_path text, add column photo_sha256 text, add column photo_bytes integer;
alter table public.kitchen_pms_records add constraint kitchen_pms_photo_integrity check (
 (photo_path is null and photo_sha256 is null and photo_bytes is null) or
 (photo_path is not null and photo_sha256 is not null and photo_bytes is not null and length(photo_path)<220 and photo_sha256 ~ '^[0-9a-f]{64}$' and photo_bytes between 100 and 350000)
);
create table public.kitchen_tablet_reports (
 period text not null check(period in ('day','week','month')),
 start_date date not null, end_date date not null check(end_date>=start_date),
 created_at timestamptz not null default now(), pdf_base64 text not null check(length(pdf_base64) between 100 and 400000),
 primary key(period,start_date)
);
alter table public.kitchen_tablet_reports enable row level security;
revoke all on public.kitchen_tablet_reports from public,anon,authenticated;
grant select,insert on public.kitchen_tablet_reports to service_role;
create function public.kitchen_tablet_pms_counts(p_start date,p_end date) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('total',count(*),'alerts',count(*) filter(where result='alert'),'photos',count(*) filter(where photo_path is not null))
 from public.kitchen_pms_records
 where observed_at>=(p_start::timestamp at time zone 'Europe/Paris')
 and observed_at<(p_end::timestamp at time zone 'Europe/Paris') and p_end>p_start and p_end-p_start<=32
$$;
revoke all on function public.kitchen_tablet_pms_counts(date,date) from public,anon,authenticated;
grant execute on function public.kitchen_tablet_pms_counts(date,date) to service_role;
CREATE OR REPLACE FUNCTION public.kitchen_meater_path_start_manual(p_slot integer, p_actor text, p_session_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  s public.kitchen_meater_settings%rowtype;
  p public.kitchen_meater_probes%rowtype;
  r public.kitchen_meater_paths%rowtype;
  stamp timestamptz;
  cold numeric;
  cold_time timestamptz;
  warning text;
begin
  if p_slot is null or p_slot not between 1 and 12 or p_actor is null or length(p_actor) not between 1 and 160 then
    return jsonb_build_object('error','Sonde invalide','code',400);
  end if;
  if p_actor='tablet-meater' then
    perform 1 from public.kitchen_tablet_settings where session_hash=p_session_hash and session_expires_at>clock_timestamp() for share;
    if not found then return jsonb_build_object('error','Jumelage expiré ou révoqué','code',401);end if;
  elsif p_session_hash is not null then
    return jsonb_build_object('error','Autorisation invalide','code',403);
  end if;
  select * into s from public.kitchen_meater_settings where id=1 for update;
  if not found or s.vault_secret_id is null or s.enabled then
    return jsonb_build_object('error','Suivi technique MEATER non disponible','code',409);
  end if;
  select * into p from public.kitchen_meater_probes where slot=p_slot;
  if not found then return jsonb_build_object('error','Sonde non associée','code',404);end if;
  if exists(select 1 from public.kitchen_meater_links l join public.kitchen_reheats h on h.id=l.reheat_id where l.device_id=p.device_id and l.detached_at is null and h.status='en_cours') then
    return jsonb_build_object('error','Sonde déjà associée à un cycle HACCP actif','code',409);
  end if;
  select * into r from public.kitchen_meater_paths where device_id=p.device_id and status in ('armed','running') for update;
  stamp:=clock_timestamp();
  if r.status='running' then
    return jsonb_build_object('id',r.id,'slot',r.slot,'status',r.status,'started_at',r.started_at,'deadline_at',r.deadline_at,'existing',true,'now',stamp);
  end if;
  if s.last_error is not null or s.last_ok_at is null or s.last_ok_at<stamp-interval '30 seconds' or s.last_ok_at>stamp+interval '2 seconds'
     or not p.present or p.measured_at is null or p.measured_at>stamp or p.measured_at<stamp-interval '30 seconds' or p.internal_c is null then
    return jsonb_build_object('error','Sonde non disponible : attendre une mesure récente','code',409);
  end if;
  if p.internal_c < -10 or p.internal_c >= 65 then
    return jsonb_build_object('error','Température initiale hors plage : vérifier la sonde et le plat','code',409);
  end if;
  if p.internal_c<10 then cold:=p.internal_c;cold_time:=p.measured_at;
  else warning:='Départ manuel à 10 °C ou plus : température froide non confirmée.';end if;
  if r.id is null then
    insert into public.kitchen_meater_paths(device_id,label,slot,armed_by,armed_at,status,started_at,deadline_at,trigger_c,cold_c,cold_at,heating,hot_c,hot_at,last_measure_at,last_record_at,last_c,last_ambient_c,reason)
    values(p.device_id,coalesce(p.label,'Sonde '||p.slot),p.slot,p_actor,stamp,'running',stamp,stamp+interval '1 hour',p.internal_c,cold,cold_time,p.internal_c>=10,case when p.internal_c>=10 then p.internal_c end,case when p.internal_c>=10 then p.measured_at end,p.measured_at,p.measured_at,p.internal_c,p.ambient_c,warning)
    returning * into r;
  else
    update public.kitchen_meater_paths set armed_by=p_actor,armed_at=stamp,status='running',started_at=stamp,deadline_at=stamp+interval '1 hour',trigger_c=p.internal_c,cold_c=cold,cold_at=cold_time,heating=p.internal_c>=10,hot_c=case when p.internal_c>=10 then p.internal_c end,hot_at=case when p.internal_c>=10 then p.measured_at end,last_measure_at=p.measured_at,last_record_at=p.measured_at,last_c=p.internal_c,last_ambient_c=p.ambient_c,reason=warning
    where id=r.id returning * into r;
  end if;
  -- Preserve the real sensor timestamp, rather than inventing a measurement at the click.
  insert into public.kitchen_meater_path_samples(path_id,measured_at,internal_c,ambient_c,event)
  values(r.id,p.measured_at,p.internal_c,p.ambient_c,'trigger') on conflict do nothing;
  return jsonb_build_object('id',r.id,'slot',r.slot,'status',r.status,'started_at',r.started_at,'deadline_at',r.deadline_at,'existing',false,'warning',warning,'now',stamp);
end $function$;
revoke all on function public.kitchen_meater_path_start_manual(integer,text,text) from public,anon,authenticated;
grant execute on function public.kitchen_meater_path_start_manual(integer,text,text) to service_role;


-- Submitted holiday work is separate from payroll and requires administrative approval.
create table public.kitchen_holiday_work (
  staff_id uuid not null,
  period_start date not null,
  period_end date not null check(period_end>period_start and period_end-period_start<=93),
  work_days jsonb not null check(jsonb_typeof(work_days)='array' and jsonb_array_length(work_days)<=93),
  status text not null default 'pending' check(status in ('pending','approved','rejected')),
  revision integer not null default 1 check(revision>0),
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  change_days jsonb check(change_days is null or (jsonb_typeof(change_days)='array' and jsonb_array_length(change_days)<=93)),
  change_requested_at timestamptz,
  check ((change_days is null and change_requested_at is null) or (change_days is not null and change_requested_at is not null and status='approved')),
  primary key(staff_id,period_start,period_end)
);
alter table public.kitchen_holiday_work enable row level security;
revoke all on public.kitchen_holiday_work from public,anon,authenticated;
grant select,insert,update on public.kitchen_holiday_work to service_role;
