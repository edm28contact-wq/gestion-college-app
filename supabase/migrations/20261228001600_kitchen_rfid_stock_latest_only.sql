-- Never fall back to an older selection when the newest label has been revoked.
create or replace function public.kitchen_rfid_latest_stock(p_device integer)
returns table(product_id uuid,event_id text,name text,expires_at timestamptz)
language sql stable security invoker set search_path=public,pg_temp as $$
 select s.product_id,s.event_id,p.name,s.observed_at+interval '2 minutes'
 from (select * from kitchen_rfid_stock_scans
       where tablet_id=p_device and observed_at>now()-interval '2 minutes'
       order by observed_at desc,event_id desc limit 1) s
 join kitchen_rfid_readers r on r.tablet_id=s.tablet_id and r.active
 join products p on p.id=s.product_id
 where kitchen_rfid_product_allowed(s.tablet_id,s.product_id,s.link_version,s.legacy_tag_id)
$$;
