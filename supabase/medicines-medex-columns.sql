-- Medex-style information sections for Medicine Info (2026-12-25).
-- All sections exist for every medicine; blank when no data is known.
alter table public.medicines
  add column if not exists strength text,
  add column if not exists price text,
  add column if not exists therapeutic_class text,
  add column if not exists pharmacology text,
  add column if not exists interaction text,
  add column if not exists contraindications text,
  add column if not exists side_effects text,
  add column if not exists pregnancy_lactation text,
  add column if not exists precautions text,
  add column if not exists overdose_effects text,
  add column if not exists withdrawal_period text,
  add column if not exists storage_conditions text;
