-- A paired tablet may start only a technical MEATER path; no HACCP record is written.
create or replace function public.kitchen_meater_path_start_manual(p_slot integer, p_actor text, p_session_hash text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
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
    perform 1 from public.kitchen_tablet_settings where id=1 and session_hash=p_session_hash and session_expires_at>clock_timestamp() for share;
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
end $$;
revoke all on function public.kitchen_meater_path_start_manual(integer,text,text) from public, anon, authenticated;
grant execute on function public.kitchen_meater_path_start_manual(integer,text,text) to service_role;
