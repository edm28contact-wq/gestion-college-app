-- Répartition du travail : dates de vacances et multiples salariés.
ALTER TABLE public.kitchen_task_rules ADD COLUMN IF NOT EXISTS assigned_staff uuid[] NULL;
CREATE TABLE IF NOT EXISTS public.kitchen_task_vacations (
 start_date date PRIMARY KEY,
 end_date date NOT NULL,
 CONSTRAINT kitchen_task_vacations_valid_range CHECK(end_date>=start_date)
);
ALTER TABLE public.kitchen_task_vacations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.kitchen_task_vacations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.kitchen_task_vacations TO service_role;
CREATE OR REPLACE FUNCTION public.kitchen_task_assignees(p_day date)
RETURNS TABLE(task_id uuid,assigned_staff uuid[])
LANGUAGE sql STABLE SET search_path TO ''
AS $assignees$
 select t.id, case
 when v.task_id is not null and v.assigned_staff is not null then v.assigned_staff
 when coalesce(v.assigned_to,t.assigned_to) is not null then array[coalesce(v.assigned_to,t.assigned_to)]
 else '{}'::uuid[] end
 from public.kitchen_tasks t
 left join lateral (
  select r.* from public.kitchen_task_rules r
  where r.task_id=t.id and ((r.single_day and r.effective_on=p_day) or (not r.single_day and r.effective_on<=p_day))
  order by r.single_day desc,r.effective_on desc limit 1
 ) v on true
 where (t.created_at at time zone 'Europe/Paris')::date<=p_day
$assignees$;
REVOKE ALL ON FUNCTION public.kitchen_task_assignees(date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.kitchen_task_assignees(date) TO service_role;
CREATE OR REPLACE FUNCTION public.kitchen_task_vacations_save(p_periods jsonb)
RETURNS integer LANGUAGE plpgsql SET search_path TO ''
AS $periods$
declare item jsonb; a date; b date; n integer := 0;
begin
 if jsonb_typeof(p_periods)<>'array' or jsonb_array_length(p_periods)>35 then raise exception 'Calendrier invalide';end if;
 for item in select value from jsonb_array_elements(p_periods) loop
  if (item->>'start_date') !~ '^\\d{4}-\\d{2}-\\d{2}$' or (item->>'end_date') !~ '^\\d{4}-\\d{2}-\\d{2}$' then raise exception 'Date invalide';end if;
  a := (item->>'start_date')::date; b := (item->>'end_date')::date;
  if b<a or b>a+85 then raise exception 'Période de vacances invalide';end if;
  n:=n+1;
 end loop;
 if exists(select 1 from jsonb_array_elements(p_periods) x group by x->>'start_date' having count(*)>1) then raise exception 'Dates de départ en double';end if;
 delete from public.kitchen_task_vacations;
 insert into public.kitchen_task_vacations(start_date,end_date)
 select (x->>'start_date')::date,(x->>'end_date')::date from jsonb_array_elements(p_periods) x;
 return n;
end
$periods$;
REVOKE ALL ON FUNCTION public.kitchen_task_vacations_save(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.kitchen_task_vacations_save(jsonb) TO service_role;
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
  if cardinality(v_staff)>12 or exists(select 1 from unnest(v_staff) id left join public.kitchen_staff s on s.id=id where s.id is null or not s.active) then return jsonb_build_object('error','Selection de salaries invalide','status',400);end if;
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
CREATE OR REPLACE FUNCTION public.kitchen_task_calendar(p_day date)
 RETURNS TABLE(id uuid, label text, assigned_to uuid, active boolean, created_at timestamp with time zone, description text, instructions text, scheduled_time time without time zone, weekdays integer[], starts_on date, ends_on date, priority text, recurrence text, scheduled boolean, effective_on date, single_day boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select t.id,coalesce(v.label,t.label),case when v.task_id is null then t.assigned_to else v.assigned_to end,
 coalesce(v.active,t.active),t.created_at,coalesce(v.description,''),coalesce(v.instructions,''),v.scheduled_time,
 coalesce(v.weekdays,array[1,2,3,4,5,6,7]),coalesce(v.starts_on,(t.created_at at time zone 'Europe/Paris')::date),v.ends_on,
 coalesce(v.priority,'normal'),coalesce(v.recurrence,'daily'),
 coalesce(v.active,t.active) and (
 case when v.single_day then true
 when v.task_id is null then (t.created_at at time zone 'Europe/Paris')::date<=p_day
 else p_day>=v.starts_on and (v.ends_on is null or p_day<=v.ends_on)
 and case v.recurrence when 'once' then p_day=v.starts_on when 'weekly' then extract(isodow from p_day)::int=any(v.weekdays)
 when 'monthly' then extract(day from p_day)<=7 and extract(isodow from p_day)::int=any(v.weekdays)
 when 'on_demand' then false when 'vacation' then exists(select 1 from public.kitchen_task_vacations vac where p_day=vac.start_date-(case extract(isodow from vac.start_date)::int when 1 then 3 when 7 then 2 when 6 then 1 else 1 end) and vac.start_date>=v.starts_on) else true end
 end
 ),
 v.effective_on,coalesce(v.single_day,false)
 from public.kitchen_tasks t
 left join lateral (
  select r.* from public.kitchen_task_rules r where r.task_id=t.id
  and ((r.single_day and r.effective_on=p_day) or (not r.single_day and r.effective_on<=p_day))
  order by r.single_day desc,r.effective_on desc limit 1
 ) v on true
 where (t.created_at at time zone 'Europe/Paris')::date<=p_day
 order by coalesce(v.scheduled_time,'23:59:59'::time),coalesce(v.label,t.label),t.id
$function$
;
CREATE OR REPLACE FUNCTION public.kitchen_task_validate_photo(p_task_id uuid, p_agent uuid, p_day date, p_path text, p_sha256 text, p_bytes integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_today date:=(now() at time zone 'Europe/Paris')::date; v_task record; v_check public.kitchen_task_checks%rowtype;
begin
 if p_day is distinct from v_today then return jsonb_build_object('error','La date a changé. Actualisez les tâches.','status',409);end if;
 if p_path is null or p_sha256 is null or p_bytes is null or p_sha256 !~ '^[0-9a-f]{64}$' or p_bytes not between 100 and 350000 or p_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' then
  return jsonb_build_object('error','Photo obligatoire ou invalide','status',400);end if;
 if not exists(select 1 from public.kitchen_staff where id=p_agent and active) then return jsonb_build_object('error','Agent non autorisé','status',403);end if;
 perform 1 from public.kitchen_tasks where id=p_task_id for update;
 if not found then return jsonb_build_object('error','Tâche introuvable','status',404);end if;
 select * into v_task from public.kitchen_task_calendar(v_today) where id=p_task_id;
 if not found or not(v_task.scheduled or(v_task.active and v_task.recurrence='on_demand' and v_today>=v_task.starts_on and(v_task.ends_on is null or v_today<=v_task.ends_on))) then return jsonb_build_object('error','Tâche non programmée aujourd’hui','status',409);end if;
 if v_task.assigned_to is not null and v_task.assigned_to<>p_agent then return jsonb_build_object('error','Accès non autorisé','status',403);end if;
 if exists(select 1 from public.kitchen_task_assignees(v_today) a where a.task_id=p_task_id and cardinality(a.assigned_staff)>0 and not p_agent=any(a.assigned_staff)) then return jsonb_build_object('error','Accès non autorisé','status',403);end if;
 select * into v_check from public.kitchen_task_checks where task_id=p_task_id and performed_on=v_today;
 if found then return jsonb_build_object('error','Tâche déjà validée aujourd’hui','status',409);end if;
 if exists(select 1 from public.kitchen_task_checks where photo_sha256=p_sha256) then return jsonb_build_object('error','Cette photo a déjà été utilisée. Prenez une nouvelle photo.','status',409);end if;
 insert into public.kitchen_task_checks(task_id,performed_on,performed_by,photo_path,photo_sha256,photo_bytes)
 values(p_task_id,v_today,p_agent,p_path,p_sha256,p_bytes) returning * into v_check;
 return jsonb_build_object('check',to_jsonb(v_check)-'photo_path'-'photo_sha256');
exception when unique_violation then return jsonb_build_object('error','Tâche déjà validée ou photo déjà utilisée. Actualisez.','status',409);
when check_violation then return jsonb_build_object('error','Preuve photographique introuvable ou invalide. Reprenez la photo.','status',409);
end $function$
;