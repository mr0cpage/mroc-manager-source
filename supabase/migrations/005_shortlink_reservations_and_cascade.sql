-- Fix shortlink lifecycle safely.
-- Existing shortlinks remain ready and unchanged. A reservation row is created
-- before calling Link4m, so concurrent requests cannot call the provider twice
-- for the same license. Failed/uncertain attempts remain reserved for manual
-- reconciliation instead of being retried automatically.

begin;

alter table public.license_shortlinks
  add column if not exists status text not null default 'ready';

alter table public.license_shortlinks
  drop constraint if exists license_shortlinks_status_check;
alter table public.license_shortlinks
  add constraint license_shortlinks_status_check
  check (status in ('pending', 'ready', 'failed'));

alter table public.license_shortlinks
  alter column short_url drop not null;

alter table public.license_shortlinks
  drop constraint if exists license_shortlinks_license_id_fkey;
alter table public.license_shortlinks
  add constraint license_shortlinks_license_id_fkey
  foreign key (license_id) references public.license_keys(id) on delete cascade;

create index if not exists license_shortlinks_status_idx
  on public.license_shortlinks(status);

commit;
