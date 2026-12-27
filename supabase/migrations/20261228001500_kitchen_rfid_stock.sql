-- A scan is an ephemeral product selection, never a stock movement.
create table if not exists public.kitchen_rfid_stock_scans (
 tablet_id integer not null references public.kitchen_rfid_readers(tablet_id) on delete cascade,
 event_id text not null,
 product_id uuid not null references public.products(id) on delete cascade,
 link_version integer,
 legacy_tag_id uuid references public.product_nfc_tags(id) on delete cascade,
 observed_at timestamptz not null default now(),
 check ((link_version is null) <> (legacy_tag_id is null)),
 primary key(tablet_id,event_id)
);
create index if not exists kitchen_rfid_stock_scans_recent on public.kitchen_rfid_stock_scans(tablet_id,observed_at desc);
alter table public.kitchen_rfid_stock_scans enable row level security;
revoke all on public.kitchen_rfid_stock_scans from public,anon,authenticated;
grant select,insert,update,delete on public.kitchen_rfid_stock_scans to service_role;
create or replace function public.kitchen_rfid_product_allowed(p_device integer,p_product uuid,p_version integer,p_legacy uuid) returns boolean
language sql stable security invoker set search_path=public,pg_temp as $$
 select exists(
 select 1 from kitchen_tablet_settings t
 join applications a on a.id::text=t.display_settings->'suite'->>'stock_app' and a.active
 join application_products ap on ap.application_id=a.id and ap.product_id=p_product and ap.active
 join products p on p.id=ap.product_id and p.category_id=a.category_id and p.active
 join categories c on c.id=p.category_id and c.active and c.code='alimentaire' and c.app_mode in ('sortie','sortie_inventaire')
 where t.id=p_device and t.display_settings->'suite'->'pages' ? 'Stocks'
 and t.display_settings->'suite'->'stock_write'='true'::jsonb
 and ((p_legacy is null and p_version is not null and p.exit_link_version=p_version)
 or (p_version is null and p_legacy is not null and exists(select 1 from product_nfc_tags nt where nt.id=p_legacy and nt.product_id=p.id and nt.active)))
 );
$$;
create or replace function public.kitchen_rfid_product_scan(p_token text,p_event text,p_product uuid,p_version integer,p_legacy uuid) returns text
language plpgsql security invoker set search_path=public,pg_temp as $$
declare r kitchen_rfid_readers%rowtype;
begin
 select * into r from kitchen_rfid_readers where token_hash=p_token and active for update;
 if not found then return 'denied'; end if;
 update kitchen_rfid_readers set last_seen_at=now(),candidate_hash=null,candidate_event=null,candidate_at=null where tablet_id=r.tablet_id;
 if not kitchen_rfid_product_allowed(r.tablet_id,p_product,p_version,p_legacy) then return 'product_disabled'; end if;
 insert into kitchen_rfid_stock_scans(tablet_id,event_id,product_id,link_version,legacy_tag_id)
 values(r.tablet_id,p_event,p_product,p_version,p_legacy) on conflict do nothing;
 return 'product';
end $$;
create or replace function public.kitchen_rfid_latest_stock(p_device integer)
returns table(product_id uuid,event_id text,name text,expires_at timestamptz)
language sql stable security invoker set search_path=public,pg_temp as $$
 select s.product_id,s.event_id,p.name,s.observed_at+interval '2 minutes'
 from kitchen_rfid_stock_scans s join kitchen_rfid_readers r on r.tablet_id=s.tablet_id and r.active
 join products p on p.id=s.product_id
 where s.tablet_id=p_device and s.observed_at>now()-interval '2 minutes'
 and kitchen_rfid_product_allowed(s.tablet_id,s.product_id,s.link_version,s.legacy_tag_id)
 order by s.observed_at desc limit 1
$$;
revoke all on function public.kitchen_rfid_product_allowed(integer,uuid,integer,uuid),public.kitchen_rfid_product_scan(text,text,uuid,integer,uuid),public.kitchen_rfid_latest_stock(integer) from public,anon,authenticated;
grant execute on function public.kitchen_rfid_product_allowed(integer,uuid,integer,uuid),public.kitchen_rfid_product_scan(text,text,uuid,integer,uuid),public.kitchen_rfid_latest_stock(integer) to service_role;
select cron.schedule('kitchen-rfid-stock-retention','*/15 * * * *',$job$delete from public.kitchen_rfid_stock_scans where observed_at<now()-interval '15 minutes';$job$);
