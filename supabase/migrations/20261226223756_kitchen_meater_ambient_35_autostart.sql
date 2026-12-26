-- Preserve one ambient trigger per heating exposure, independent of the under-10 C path.
alter table public.kitchen_meater_probes add column if not exists technical_ambient_latched boolean not null default false;

CREATE OR REPLACE FUNCTION public.kitchen_meater_path_after_poll()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare p public.kitchen_meater_probes%rowtype; stamp timestamptz:=clock_timestamp(); available boolean; new_measure boolean; path public.kitchen_meater_paths%rowtype; warning text;
begin
 if new.enabled or new.vault_secret_id is null or new.last_error is not null or new.last_ok_at is null or new.last_ok_at is not distinct from old.last_ok_at then return new;end if;
 for p in select * from public.kitchen_meater_probes d where d.slot between 1 and 12 or exists(select 1 from public.kitchen_meater_paths r where r.device_id=d.device_id and r.status in ('armed','running')) loop
  available:=p.present and p.internal_c is not null and p.measured_at is not null and p.measured_at<=stamp and p.measured_at>=stamp-interval '120 seconds';
  if p.technical_generation is distinct from new.generation then
   -- Establish a baseline on a successful reply, never infer a removal from existing cached data.
   update public.kitchen_meater_probes set technical_generation=new.generation,technical_missing_since=case when available then null else stamp end,technical_last_measure_at=p.measured_at where device_id=p.device_id;
  elsif not available then
   if p.technical_missing_since is null then
    update public.kitchen_meater_probes set technical_missing_since=stamp where device_id=p.device_id;
   end if;
  else
   new_measure:=p.technical_last_measure_at is null or p.measured_at>p.technical_last_measure_at;
   if new_measure and (p.technical_missing_since is null or p.measured_at>=p.technical_missing_since-interval '1 second') then
    if p.technical_missing_since is not null and p.slot between 1 and 12 and not exists(select 1 from public.kitchen_meater_links l join public.kitchen_reheats r on r.id=l.reheat_id where l.device_id=p.device_id and l.detached_at is null and r.status='en_cours') then
     insert into public.kitchen_meater_paths(device_id,label,slot,armed_by,armed_at)
     values(p.device_id,coalesce(p.label,'Sonde '||p.slot),p.slot,'auto-meater',p.measured_at)
     on conflict (device_id) where status in ('armed','running') do nothing;
    end if;
    -- Consume a fresh hot-ambient threshold only once per heat exposure.
    -- A network gap never rearms it; cool ambient readings do.
    if p.slot between 1 and 12 and p.measured_at>=stamp-interval '30 seconds'
      and p.ambient_c between -10 and 550 then
     if p.ambient_c<=30 and p.technical_ambient_latched then
      update public.kitchen_meater_probes set technical_ambient_latched=false where device_id=p.device_id;
     elsif p.ambient_c>35 and not p.technical_ambient_latched then
      update public.kitchen_meater_probes set technical_ambient_latched=true where device_id=p.device_id;
      if p.internal_c>=-10 and p.internal_c<65 and not exists(
       select 1 from public.kitchen_meater_links l join public.kitchen_reheats h on h.id=l.reheat_id
       where l.device_id=p.device_id and l.detached_at is null and h.status='en_cours'
      ) then
       select * into path from public.kitchen_meater_paths where device_id=p.device_id and status in ('armed','running') for update;
       if not found or path.status='armed' then
        -- A confirmed new reading is the actual start, even if a cold start was missed.
        -- Never fabricate evidence of a cold initial temperature.
        warning:=case when p.internal_c<10 then 'Départ auto · ambiante > 35 °C' else 'Ambiante > 35 °C · froid non confirmé' end;
        if path.id is null then
         insert into public.kitchen_meater_paths(device_id,label,slot,armed_by,armed_at,status,started_at,deadline_at,trigger_c,cold_c,cold_at,heating,hot_c,hot_at,last_measure_at,last_record_at,last_c,last_ambient_c,reason)
         values(p.device_id,coalesce(p.label,'Sonde '||p.slot),p.slot,'auto-ambient35',p.measured_at,'running',p.measured_at,p.measured_at+interval '1 hour',p.internal_c,case when p.internal_c<10 then p.internal_c end,case when p.internal_c<10 then p.measured_at end,p.internal_c>=10,case when p.internal_c>=10 then p.internal_c end,case when p.internal_c>=10 then p.measured_at end,p.measured_at,p.measured_at,p.internal_c,p.ambient_c,warning)
         returning * into path;
        else
         update public.kitchen_meater_paths set armed_by='auto-ambient35',armed_at=p.measured_at,status='running',started_at=p.measured_at,deadline_at=p.measured_at+interval '1 hour',trigger_c=p.internal_c,cold_c=case when p.internal_c<10 then p.internal_c end,cold_at=case when p.internal_c<10 then p.measured_at end,heating=p.internal_c>=10,hot_c=case when p.internal_c>=10 then p.internal_c end,hot_at=case when p.internal_c>=10 then p.measured_at end,last_measure_at=p.measured_at,last_record_at=p.measured_at,last_c=p.internal_c,last_ambient_c=p.ambient_c,reason=warning
         where id=path.id returning * into path;
        end if;
        insert into public.kitchen_meater_path_samples values(path.id,p.measured_at,p.internal_c,p.ambient_c,'trigger') on conflict do nothing;
       end if;
      end if;
     end if;
    end if;
    update public.kitchen_meater_probes set technical_last_measure_at=p.measured_at,technical_missing_since=null where device_id=p.device_id;
   end if;
  end if;
  if available then
   perform public.kitchen_meater_path_ingest(p.device_id,p.measured_at,p.internal_c,p.ambient_c,stamp);
  end if;
 end loop;
 return new;
exception when others then
 raise warning 'MEATER parcours ingestion failed: %',SQLSTATE;
 return new;
end $function$;

