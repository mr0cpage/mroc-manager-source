-- MR0C Shortlink public key pages + Link4m auto-generation support.
-- Purely additive: no existing license_shortlinks rows are dropped or
-- modified beyond backfilling the two new columns below.

alter table public.license_shortlinks
  add column if not exists public_id text,
  add column if not exists source text not null default 'manual';

alter table public.license_shortlinks
  drop constraint if exists license_shortlinks_source_check;
alter table public.license_shortlinks
  add constraint license_shortlinks_source_check
  check (source in ('manual', 'link4m'));

-- Backfill a random, unguessable public_id for any row created before this
-- migration (manually-imported links). gen_random_bytes comes from pgcrypto,
-- already enabled on this project (it backs gen_random_uuid() in schema.sql).
update public.license_shortlinks
set public_id = encode(gen_random_bytes(16), 'hex')
where public_id is null;

alter table public.license_shortlinks
  alter column public_id set not null;

alter table public.license_shortlinks
  drop constraint if exists license_shortlinks_public_id_unique;
alter table public.license_shortlinks
  add constraint license_shortlinks_public_id_unique unique (public_id);

alter table public.license_shortlinks
  drop constraint if exists license_shortlinks_public_id_format;
alter table public.license_shortlinks
  add constraint license_shortlinks_public_id_format
  check (public_id ~ '^[a-f0-9]{16,64}$');

create index if not exists license_shortlinks_public_id_idx
  on public.license_shortlinks (public_id);

-- RLS is unchanged (enabled, no anon/authenticated policies). The admin API
-- routes use the service-role client after requireAdmin(). The new public
-- page at /key/[publicId] also reads with the service-role client, but only
-- ever by the exact public_id in the URL, and only returns the License Key
-- text + status to the browser — never this table's internal columns.
