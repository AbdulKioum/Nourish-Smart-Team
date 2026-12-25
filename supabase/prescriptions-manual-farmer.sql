-- Manual farmer entry on prescriptions (2026-12-25): owner/mobile/address
-- snapshot stored on the prescription, farmer_id may be null.
alter table public.prescriptions
  add column if not exists owner_name text,
  add column if not exists mobile text,
  add column if not exists address text;
