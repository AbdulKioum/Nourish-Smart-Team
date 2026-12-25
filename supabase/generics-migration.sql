-- Generic details for Medicine Info (Medex-style generic pages), 2026-12-25.
create table if not exists public.generics (
  id bigint generated always as identity primary key,
  name text not null unique,
  therapeutic_class text,
  indications text,
  pharmacology text,
  dosage text,
  interaction text,
  contraindications text,
  side_effects text,
  pregnancy_lactation text,
  precautions text,
  overdose_effects text,
  storage_conditions text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.generics enable row level security;
drop policy if exists "Allow all for authenticated users" on public.generics;
create policy "Allow all for authenticated users" on public.generics
  for all to authenticated using (true) with check (true);
