-- MR0C Shortlink inventory (manual import/record keeping only).
-- No provider calls are made by this migration or the application module.
create table if not exists public.license_shortlinks (
  id uuid primary key default gen_random_uuid(),
  license_id uuid not null references public.license_keys(id) on delete restrict,
  short_url text not null check (short_url ~ '^https?://'),
  created_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint license_shortlinks_one_per_license unique (license_id),
  constraint license_shortlinks_unique_url unique (short_url)
);

create index if not exists license_shortlinks_created_at_idx
  on public.license_shortlinks (created_at desc);

alter table public.license_shortlinks enable row level security;
-- Access is performed only by the server using the service-role client after requireAdmin().
-- No anon/authenticated policies are intentionally created.
