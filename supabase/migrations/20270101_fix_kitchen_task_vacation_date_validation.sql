CREATE OR REPLACE FUNCTION public.kitchen_task_vacations_save(p_periods jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare item jsonb; a date; b date; n integer := 0;
begin
 if jsonb_typeof(p_periods)<>'array' or jsonb_array_length(p_periods)>35 then raise exception 'Calendrier invalide';end if;
 for item in select value from jsonb_array_elements(p_periods) loop
  if (item->>'start_date') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or (item->>'end_date') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Date invalide';end if;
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
$function$
;