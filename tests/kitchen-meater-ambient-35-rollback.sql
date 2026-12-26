-- Integration test: execute the entire transaction in one isolated test session.
-- Uses an unoccupied slot 12 and must end with ROLLBACK; no real records are committed.
begin;
do $qa$
declare
  dev text:='qa-ambient35-20261226';
  g uuid; t timestamptz:=clock_timestamp()-interval '25 seconds';
  first_id uuid; second_id uuid; n integer;
  r public.kitchen_meater_paths%rowtype;
begin
  if exists(select 1 from public.kitchen_meater_probes where slot=12 or device_id=dev) then raise exception 'slot QA unavailable';end if;
  select generation into g from public.kitchen_meater_settings where id=1 and not enabled and vault_secret_id is not null for update;
  if not found then raise exception 'technical mode unavailable';end if;
  insert into public.kitchen_meater_probes(device_id,slot,label,present,internal_c,ambient_c,measured_at,technical_generation,technical_last_measure_at)
  values(dev,12,'QA TEMPORAIRE',true,20,34,t,g,t-interval '1 second');
  update public.kitchen_meater_settings set last_error=null,last_ok_at=clock_timestamp() where id=1;
  if exists(select 1 from public.kitchen_meater_paths where device_id=dev) then raise exception 'Unexpected start at 34';end if;
  update public.kitchen_meater_probes set ambient_c=35,measured_at=t+interval '1 second' where device_id=dev;
  update public.kitchen_meater_settings set last_ok_at=clock_timestamp() where id=1;
  if exists(select 1 from public.kitchen_meater_paths where device_id=dev) then raise exception 'Unexpected start at 35';end if;
  update public.kitchen_meater_probes set ambient_c=35.1,measured_at=t+interval '2 seconds' where device_id=dev;
  update public.kitchen_meater_settings set last_ok_at=clock_timestamp() where id=1;
  select * into r from public.kitchen_meater_paths where device_id=dev;
  if not found or r.status<>'running' or r.armed_by<>'auto-ambient35' or r.started_at<>t+interval '2 seconds' or r.deadline_at<>t+interval '1 hour 2 seconds' or r.cold_c is not null then raise exception 'Bad 35.1 start';end if;
  first_id:=r.id;
  if not exists(select 1 from public.kitchen_meater_path_samples where path_id=first_id and event='trigger' and measured_at=t+interval '2 seconds' and ambient_c=35.1) then raise exception 'Initial real measurement missing';end if;
  update public.kitchen_meater_probes set ambient_c=60,measured_at=t+interval '3 seconds' where device_id=dev;
  update public.kitchen_meater_settings set last_ok_at=clock_timestamp() where id=1;
  if not exists(select 1 from public.kitchen_meater_paths where id=first_id and started_at=t+interval '2 seconds' and status='running') then raise exception 'Chronometer restarted';end if;
  update public.kitchen_meater_probes set internal_c=65,ambient_c=90,measured_at=t+interval '4 seconds' where device_id=dev;
  update public.kitchen_meater_settings set last_ok_at=clock_timestamp() where id=1;
  if not exists(select 1 from public.kitchen_meater_paths where id=first_id and status='target' and reached_c=65) then raise exception 'Target not recorded';end if;
  update public.kitchen_meater_probes set internal_c=25,ambient_c=45,measured_at=t+interval '5 seconds' where device_id=dev;
  update public.kitchen_meater_settings set last_ok_at=clock_timestamp() where id=1;
  if (select count(*) from public.kitchen_meater_paths where device_id=dev)<>1 then raise exception 'Hot restart after target';end if;
  update public.kitchen_meater_probes set ambient_c=31,measured_at=t+interval '6 seconds' where device_id=dev;
  update public.kitchen_meater_settings set last_ok_at=clock_timestamp() where id=1;
  update public.kitchen_meater_probes set ambient_c=36,measured_at=t+interval '7 seconds' where device_id=dev;
  update public.kitchen_meater_settings set last_ok_at=clock_timestamp() where id=1;
  if (select count(*) from public.kitchen_meater_paths where device_id=dev)<>1 then raise exception 'Hysteresis failed';end if;
  update public.kitchen_meater_probes set ambient_c=30,measured_at=t+interval '8 seconds' where device_id=dev;
  update public.kitchen_meater_settings set last_ok_at=clock_timestamp() where id=1;
  update public.kitchen_meater_probes set ambient_c=36,measured_at=t+interval '9 seconds' where device_id=dev;
  update public.kitchen_meater_settings set last_ok_at=clock_timestamp() where id=1;
  select id into second_id from public.kitchen_meater_paths where device_id=dev and status='running';
  if not found or second_id=first_id then raise exception 'New cooling cycle failed';end if;
  perform public.kitchen_meater_path_cancel(second_id,'qa');
  update public.kitchen_meater_probes set ambient_c=80,measured_at=t+interval '10 seconds' where device_id=dev;
  update public.kitchen_meater_settings set last_ok_at=clock_timestamp() where id=1;
  if exists(select 1 from public.kitchen_meater_paths where device_id=dev and status in ('armed','running')) then raise exception 'Hot restart after cancellation';end if;
  update public.kitchen_meater_probes set ambient_c=30,measured_at=t+interval '11 seconds' where device_id=dev;
  update public.kitchen_meater_settings set last_ok_at=clock_timestamp() where id=1;
  update public.kitchen_meater_probes set internal_c=65,ambient_c=50,measured_at=t+interval '12 seconds' where device_id=dev;
  update public.kitchen_meater_settings set last_ok_at=clock_timestamp() where id=1;
  if (select count(*) from public.kitchen_meater_paths where device_id=dev)<>1 then raise exception 'Warm target incorrectly starts';end if;
  -- Test old samples independently of the already-consumed latch.
  update public.kitchen_meater_probes set technical_ambient_latched=false,technical_last_measure_at=t-interval '45 seconds',internal_c=25,ambient_c=50,measured_at=t-interval '20 seconds' where device_id=dev;
  update public.kitchen_meater_settings set last_ok_at=clock_timestamp() where id=1;
  if (select count(*) from public.kitchen_meater_paths where device_id=dev)<>1 then raise exception 'Stale ambient reading starts';end if;
  -- A fresh low-core path still works unchanged, even though ambient < 35.
  insert into public.kitchen_meater_paths(device_id,label,slot,armed_by,armed_at) values(dev,'QA TEMPORAIRE',12,'auto-meater',t+interval '13 seconds');
  update public.kitchen_meater_probes set internal_c=5,ambient_c=18,measured_at=t+interval '13 seconds' where device_id=dev;
  update public.kitchen_meater_settings set last_ok_at=clock_timestamp() where id=1;
  select * into r from public.kitchen_meater_paths where device_id=dev and status='running';
  if not found or r.armed_by<>'auto-meater' or r.started_at<>t+interval '13 seconds' then raise exception 'Low-core auto regression';end if;
  update public.kitchen_meater_probes set internal_c=15,ambient_c=45,measured_at=t+interval '14 seconds' where device_id=dev;
  update public.kitchen_meater_settings set last_ok_at=clock_timestamp() where id=1;
  if not exists(select 1 from public.kitchen_meater_paths where id=r.id and started_at=t+interval '13 seconds' and armed_by='auto-meater') then raise exception 'Ambient override on cold-start path';end if;
end $qa$;
select 'PASS: 34/35 no start; 35.1 start; real sample; no reset; target; no hot duplicate; hysteresis; rearm; cancel; stale; already-hot refusal; original cold auto' as result;
rollback;
