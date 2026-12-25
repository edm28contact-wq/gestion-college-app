-- Maintain existing pairing and alarm preferences. The saved schedule is opt-in.
alter table public.kitchen_tablet_settings
 add column power_mode text not null default 'on' check(power_mode in ('on','schedule','staff','standby')),
 add column power_schedule jsonb not null default '[{"day":0,"start":450,"end":990},{"day":1,"start":450,"end":990},{"day":2,"start":450,"end":990},{"day":3,"start":450,"end":990},{"day":4,"start":450,"end":990}]'::jsonb check(jsonb_typeof(power_schedule)='array'),
 add column power_revision integer not null default 0 check(power_revision>=0),
 add column power_until bigint not null default 0 check(power_until>=0);
