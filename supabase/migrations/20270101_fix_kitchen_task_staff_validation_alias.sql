CREATE OR REPLACE FUNCTION public.kitchen_task_save(p_task_id uuid, p_day date, p_single_day boolean, p_config jsonb, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 v_today date := (now() at time zone 'Europe/Paris')::date;
 v_id uuid := p_task_id;
 v_label text := btrim(p_config->>'label');
 v_assigned uuid := nullif(p_config->>'assigned_to','')::uuid;
 v_staff uuid[] := case when jsonb_typeof(p_config->'assigned_staff')='array' then array(select distinct j::uuid from jsonb_array_elements_text(p_config->'assigned_staff') j order by j::uuid) else null end;
 v_active boolean := (p_config->>'active')::boolean;
 v_start date := (p_config->>'starts_on')::date;
 v_end date := nullif(p_config->>'ends_on','')::date;
 v_days integer[] := array(select distinct d::integer from jsonb_array_elements_text(p_config->'weekdays') d order by d::integer);
 v_rec text := p_config->>'recurrence';
begin
 if p_day is null or p_day<v_today or p_day>v_today+3650 or p_single_day is null or
 v_label is null or char_length(v_label) not between 3 and 100 or v_active is null or v_start is null or
 (v_end is not null and v_end<v_start) or v_rec is null or v_rec not in ('daily','weekly','once','monthly','on_demand','vacation') or
 cardinality(v_days)=0 or (v_rec='monthly' and cardinality(v_days)<>1) or not(v_days <@ array[1,2,3,4,5,6,7]) or array_position(v_days,null) is not null
 then return jsonb_build_object('error','Paramètres de tâche invalides','status',400); end if;
 if v_staff is not null then
  if cardinality(v_staff)>12 or exists(select 1 from unnest(v_staff) as member(staff_id) left join public.kitchen_staff s on s.id=member.staff_id where s.id is null or not s.active) then return jsonb_build_object('error','Selection de salaries invalide','status',400);end if;
  v_assigned := case when cardinality(v_staff)=1 then v_staff[1] else null end;
 end if;
 if v_assigned is not null and not exists(select 1 from public.kitchen_staff where id=v_assigned and active)
 then return jsonb_build_object('error','Agent actif introuvable','status',400); end if;
 perform pg_advisory_xact_lock(26784,927);
 if v_id is not null then
  perform 1 from public.kitchen_tasks where id=v_id for update;
  if not found then return jsonb_build_object('error','Tâche introuvable','status',404); end if;
  if exists(select 1 from public.kitchen_task_checks where task_id=v_id and performed_on>=p_day and (not p_single_day or performed_on=p_day))
  then return jsonb_build_object('error','Une validation existe pour cette période. Choisissez une date ultérieure.','status',409); end if;
 elsif p_single_day then
  return jsonb_build_object('error','Créer une tâche avant de modifier une occurrence','status',400);
 end if;
 if exists(select 1 from public.kitchen_tasks t where t.id is distinct from v_id and lower(btrim(t.label))=lower(v_label))
 or exists(select 1 from public.kitchen_task_rules r where r.task_id is distinct from v_id and lower(btrim(r.label))=lower(v_label))
 then return jsonb_build_object('error','Ce libellé est déjà utilisé par une autre tâche','status',409); end if;
 if v_id is null then
  insert into public.kitchen_tasks(label,assigned_to,active) values(v_label,v_assigned,false) returning id into v_id;
 end if;
 if not p_single_day then
  delete from public.kitchen_task_rules where task_id=v_id and effective_on>=p_day;
 end if;
 insert into public.kitchen_task_rules(task_id,effective_on,single_day,label,assigned_to,active,description,instructions,scheduled_time,weekdays,starts_on,ends_on,priority,recurrence,changed_by,assigned_staff)
 values(v_id,p_day,p_single_day,v_label,v_assigned,v_active,coalesce(p_config->>'description',''),coalesce(p_config->>'instructions',''),nullif(p_config->>'scheduled_time','')::time,v_days,v_start,v_end,p_config->>'priority',v_rec,p_actor,v_staff)
 on conflict(task_id,effective_on,single_day) do update set label=excluded.label,assigned_to=excluded.assigned_to,active=excluded.active,description=excluded.description,instructions=excluded.instructions,scheduled_time=excluded.scheduled_time,weekdays=excluded.weekdays,starts_on=excluded.starts_on,ends_on=excluded.ends_on,priority=excluded.priority,recurrence=excluded.recurrence,changed_by=excluded.changed_by,assigned_staff=excluded.assigned_staff,changed_at=now();
 return jsonb_build_object('task_id',v_id,'effective_on',p_day,'single_day',p_single_day);
exception when unique_violation then return jsonb_build_object('error','Tâche déjà existante','status',409);
end
$function$
;