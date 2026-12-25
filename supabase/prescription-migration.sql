-- ============================================================
-- Smart Team: Prescription + Medicine Info feature — database foundation
-- Creates 3 tables: medicines, prescriptions, prescription_items
-- Run order: run THIS file first, then medicines-seed-incepta.sql.
-- Rerunnable: tables/indexes use IF NOT EXISTS, policies are dropped
-- and recreated. Nothing in the existing app breaks without this file;
-- the new Prescription / Medicine Info pages simply need these tables.
-- Language rule (Abdul, 2026-12-25): Medicine Info is in ENGLISH -
-- ingredients, indications, pack_sizes and dose_*_en are English.
-- dose_*_bn keeps the Bengali dose text for the prescription dose
-- line (and advice), so farmers can understand.
-- ============================================================

create table if not exists public.medicines (
  id bigint generated always as identity primary key,
  company text not null,
  trade_name text not null,
  generic_name text,
  form text,
  type text not null default 'medicine' check (type in ('medicine','vaccine')),
  categories text[] not null default '{}',
  ingredients text,
  indications text,
  dose_poultry_en text,
  dose_poultry_bn text,
  dose_cattle_en text,
  dose_cattle_bn text,
  dose_fish_en text,
  dose_fish_bn text,
  pack_sizes text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Unique key so seed inserts can use ON CONFLICT DO NOTHING.
-- COALESCE because form is null for some products (e.g. vaccines).
create unique index if not exists medicines_company_trade_form_uidx
  on public.medicines (company, trade_name, (coalesce(form, '')));

create index if not exists medicines_trade_name_idx on public.medicines (trade_name);
create index if not exists medicines_generic_name_idx on public.medicines (generic_name);
create index if not exists medicines_company_idx on public.medicines (company);

create table if not exists public.prescriptions (
  id bigint generated always as identity primary key,
  farmer_id bigint references public.farmers (id) on delete set null,
  shed_id bigint references public.farmer_sheds (id) on delete set null,
  prescription_date date not null default current_date,
  species text,
  quantity text,
  age_avg_wt text,
  ss text,
  td text,
  advice text,
  doctor_name text,
  doctor_info text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists prescriptions_farmer_id_idx on public.prescriptions (farmer_id);
create index if not exists prescriptions_created_by_idx on public.prescriptions (created_by);

create table if not exists public.prescription_items (
  id bigint generated always as identity primary key,
  prescription_id bigint not null references public.prescriptions (id) on delete cascade,
  medicine_id bigint references public.medicines (id) on delete set null,
  serial int not null,
  medicine_name text not null,
  dose_text text,
  note text
);

create index if not exists prescription_items_prescription_id_idx
  on public.prescription_items (prescription_id);

-- RLS: same pattern as the rest of the app
-- (one "Allow all for authenticated users" policy per table).
alter table public.medicines enable row level security;
alter table public.prescriptions enable row level security;
alter table public.prescription_items enable row level security;

drop policy if exists "Allow all for authenticated users" on public.medicines;
create policy "Allow all for authenticated users"
  on public.medicines
  for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists "Allow all for authenticated users" on public.prescriptions;
create policy "Allow all for authenticated users"
  on public.prescriptions
  for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists "Allow all for authenticated users" on public.prescription_items;
create policy "Allow all for authenticated users"
  on public.prescription_items
  for all
  to authenticated
  using (true)
  with check (true);
