-- ============================================================
-- Smart Team: doctor profile fields on users
-- Adds degree / BVC reg. no. / designation / mobile so the
-- prescription doctor block can use the prescribing user's own
-- info. Run AFTER prescription-migration.sql (any time before
-- filling these fields in Users; the app saves users fine
-- without this file — the new fields simply do not persist).
-- Rerunnable: every column uses IF NOT EXISTS. designation may
-- already exist; adding it again is a no-op.
-- ============================================================

alter table public.users add column if not exists degree text;
alter table public.users add column if not exists bvc_reg_no text;
alter table public.users add column if not exists designation text;
alter table public.users add column if not exists mobile text;
