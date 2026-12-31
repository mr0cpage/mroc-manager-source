-- Getkey Custom: settings shared with the public M_HUBgetkey site.
-- Run once in the same Supabase project used by svmanager.indevs.in.
create table if not exists public.getkey_settings (
  id integer primary key default 1 check (id = 1),
  mode text not null default 'link4m' check (mode in ('link4m', 'key_free')),
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.getkey_settings (id, mode, enabled)
values (1, 'link4m', true)
on conflict (id) do nothing;

create table if not exists public.getkey_free_pool (
  license_key text primary key,
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.getkey_settings enable row level security;
alter table public.getkey_free_pool enable row level security;
revoke all on public.getkey_settings from anon, authenticated;
revoke all on public.getkey_free_pool from anon, authenticated;
