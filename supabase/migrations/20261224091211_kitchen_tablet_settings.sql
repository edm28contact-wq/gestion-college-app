-- Dedicated, revocable read-only display credentials. Only the server can access this table.
create table public.kitchen_tablet_settings (
  id integer primary key check (id = 1),
  alarm_enabled boolean not null default true,
  pair_hash text check (pair_hash is null or pair_hash ~ '^[0-9a-f]{64}$'),
  pair_expires_at timestamptz,
  session_hash text check (session_hash is null or session_hash ~ '^[0-9a-f]{64}$'),
  session_expires_at timestamptz,
  check ((pair_hash is null) = (pair_expires_at is null)),
  check ((session_hash is null) = (session_expires_at is null))
);
alter table public.kitchen_tablet_settings enable row level security;
revoke all on table public.kitchen_tablet_settings from public, anon, authenticated;
grant select, update, insert on table public.kitchen_tablet_settings to service_role;
insert into public.kitchen_tablet_settings(id) values (1);
