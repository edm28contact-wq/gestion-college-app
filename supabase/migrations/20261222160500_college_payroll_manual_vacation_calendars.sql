-- Périodes de vacances saisies manuellement pour la préparation des paies.
-- Un calendrier annuel versionné par année scolaire ; accès uniquement au backend authentifié.
create table if not exists public.college_payroll_vacation_calendars (
 school_year integer primary key check (school_year between 2020 and 2100),
 periods jsonb not null default '[]'::jsonb check (jsonb_typeof(periods)='array'),
 version integer not null default 1 check (version>=1),
 updated_at timestamptz not null default now(),
 updated_by text not null default ''
);
alter table public.college_payroll_vacation_calendars enable row level security;
revoke all on table public.college_payroll_vacation_calendars from public, anon, authenticated;
grant select,insert,update,delete on table public.college_payroll_vacation_calendars to service_role;
comment on table public.college_payroll_vacation_calendars is 'Périodes de vacances payées ou non payées par année scolaire, saisies par le responsable des salaires ; modification authentifiée et versionnée via personnel-planning.';
