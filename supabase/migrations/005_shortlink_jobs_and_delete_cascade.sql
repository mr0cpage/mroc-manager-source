-- Durable Link4m generation claims and safe License Key deletion.
-- Apply once in Supabase SQL Editor after the existing 004 migration.

create table if not exists public.license_shortlink_jobs (
  id uuid primary key default gen_random_uuid(),
  license_id uuid not null unique references public.license_keys(id) on delete cascade,
  public_id text not null unique check (public_id ~ '^[a-f0-9]{16,64}$'),
  status text not null check (status in ('processing', 'uncertain', 'needs_reconcile', 'completed')),
  short_url text null check (short_url is null or short_url ~ '^https?://'),
  last_error text null,
  created_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists license_shortlink_jobs_status_idx
  on public.license_shortlink_jobs(status);

alter table public.license_shortlink_jobs enable row level security;
-- No client policies: server-only service role access after requireAdmin().

-- A License Key may be deleted without being blocked by its internal
-- shortlink inventory row. The provider URL itself is external and cannot
-- be recalled; its public key page will return 404 after the key is deleted.
alter table public.license_shortlinks
  drop constraint if exists license_shortlinks_license_id_fkey;

alter table public.license_shortlinks
  add constraint license_shortlinks_license_id_fkey
  foreign key (license_id) references public.license_keys(id) on delete cascade;
