-- Read-only aggregate of stored probe data. No manual or invalidated cold readings.
create or replace function public.kitchen_tablet_history(p_period text, p_offset integer)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  period_step interval;
  local_start timestamp;
  local_end timestamp;
  from_at timestamptz;
  until_at timestamptz;
begin
  if p_period is null or p_offset is null or p_offset < 0 or
     not ((p_period = 'day' and p_offset <= 365) or
          (p_period = 'week' and p_offset <= 52) or
          (p_period = 'month' and p_offset <= 12)) then
    raise exception 'Invalid history period' using errcode = '22023';
  end if;
  period_step := case p_period when 'day' then interval '1 day'
    when 'week' then interval '1 week' else interval '1 month' end;
  local_start := date_trunc(p_period, now() at time zone 'Europe/Paris') - p_offset * period_step;
  local_end := local_start + period_step;
  from_at := local_start at time zone 'Europe/Paris';
  until_at := least(local_end at time zone 'Europe/Paris', now());

  return (
    with probes as (
      select device_id, slot, label from public.kitchen_meater_probes where slot between 1 and 12
    ), meater_measurements as (
      select p.device_id, count(*) as readings, min(s.internal_c) as min_c,
        round(avg(s.internal_c), 2) as mean_c, max(s.internal_c) as max_c
      from public.kitchen_meater_path_samples s
      join public.kitchen_meater_paths p on p.id=s.path_id
      join probes v on v.device_id=p.device_id
      where s.measured_at >= from_at and s.measured_at < until_at
        and s.internal_c is not null and p.status <> 'cancelled'
      group by p.device_id
    ), meater_results as (
      select p.device_id,
        count(*) filter (where p.status='target' and p.reached_c>=65) as targets,
        count(*) filter (where p.status='expired') as expired
      from public.kitchen_meater_paths p join probes v on v.device_id=p.device_id
      where p.finished_at >= from_at and p.finished_at < until_at
        and p.status in ('target','expired')
      group by p.device_id
    ), rooms as (
      select id,label,room_number from public.kitchen_cold_rooms
      where archived_at is null and deleted_at is null
    ), cold_measurements as (
      select r.room_id, count(*) as readings, min(r.temperature_c) as min_c,
        round(avg(r.temperature_c),2) as mean_c, max(r.temperature_c) as max_c,
        count(*) filter (where r.is_alert is true) as alerts
      from public.kitchen_cold_readings r join rooms v on v.id=r.room_id
      where r.measured_at >= from_at and r.measured_at < until_at
        and r.source='govee_cloud' and r.invalidated_at is null and r.temperature_c is not null
      group by r.room_id
    )
    select jsonb_build_object(
      'period',p_period,'offset',p_offset,
      'start_date',local_start::date,'end_date',(local_end-interval '1 day')::date,
      'meater',coalesce((select jsonb_agg(jsonb_build_object(
        'slot',v.slot,'label',v.label,'readings',coalesce(m.readings,0),
        'min_c',m.min_c,'mean_c',m.mean_c,'max_c',m.max_c,
        'targets',coalesce(r.targets,0),'expired',coalesce(r.expired,0)
      ) order by v.slot) from probes v left join meater_measurements m using(device_id)
      left join meater_results r using(device_id)), '[]'::jsonb),
      'govee',coalesce((select jsonb_agg(jsonb_build_object(
        'room_id',v.id,'label',v.label,'readings',coalesce(m.readings,0),
        'min_c',m.min_c,'mean_c',m.mean_c,'max_c',m.max_c,'alerts',coalesce(m.alerts,0)
      ) order by v.room_number,v.id) from rooms v left join cold_measurements m on m.room_id=v.id), '[]'::jsonb)
    )
  );
end;
$$;
revoke all on function public.kitchen_tablet_history(text,integer) from public, anon, authenticated;
grant execute on function public.kitchen_tablet_history(text,integer) to service_role;

-- One-shot diagnostic alarm command, independent of production alarm preferences.
alter table public.kitchen_tablet_settings
 add column alarm_test_revision integer not null default 0 check(alarm_test_revision>=0),
 add column alarm_test_until timestamptz;
