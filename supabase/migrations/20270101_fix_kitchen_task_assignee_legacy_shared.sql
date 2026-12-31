CREATE OR REPLACE FUNCTION public.kitchen_task_assignees(p_day date)
 RETURNS TABLE(task_id uuid, assigned_staff uuid[])
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select t.id, case
 when v.task_id is not null and v.assigned_staff is not null then v.assigned_staff
 when v.task_id is not null then case when v.assigned_to is not null then array[v.assigned_to] else '{}'::uuid[] end
 when t.assigned_to is not null then array[t.assigned_to]
 else '{}'::uuid[] end
 from public.kitchen_tasks t
 left join lateral (
  select r.* from public.kitchen_task_rules r
  where r.task_id=t.id and ((r.single_day and r.effective_on=p_day) or (not r.single_day and r.effective_on<=p_day))
  order by r.single_day desc,r.effective_on desc limit 1
 ) v on true
 where (t.created_at at time zone 'Europe/Paris')::date<=p_day
$function$
;