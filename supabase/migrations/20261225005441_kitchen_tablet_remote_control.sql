-- Add remote display preferences and bounded operational telemetry; preserve pairing and current alarm.
alter table public.kitchen_tablet_settings
 add column display_settings jsonb not null default '{"mode":"swipe","page":"A","cycle_seconds":30,"show_empty":true,"history":true,"brightness":0,"volume":0,"orientation":"auto"}'::jsonb,
 add column settings_revision integer not null default 0 check(settings_revision>=0),
 add column refresh_revision integer not null default 0 check(refresh_revision>=0),
 add column last_seen_at timestamptz,
 add column reported_status jsonb,
 add constraint kitchen_tablet_display_object check(jsonb_typeof(display_settings)='object'),
 add constraint kitchen_tablet_report_object check(reported_status is null or jsonb_typeof(reported_status)='object');
