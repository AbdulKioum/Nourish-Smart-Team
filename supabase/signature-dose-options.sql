-- Doctor signature + structured dose options (2026-12-26).
alter table public.users add column if not exists signature text;
alter table public.prescriptions add column if not exists signature text;
alter table public.medicines add column if not exists dose_options jsonb;
