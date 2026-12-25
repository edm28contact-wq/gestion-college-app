-- Additive settings: preserves existing pairing, alarm and power plan.
alter table public.kitchen_tablet_settings
 add column remote_revision integer not null default 0 check(remote_revision>=0),
 add column remote_command jsonb check(remote_command is null or jsonb_typeof(remote_command)='object'),
 add column vacation_overrides jsonb check(vacation_overrides is null or jsonb_typeof(vacation_overrides)='array');
