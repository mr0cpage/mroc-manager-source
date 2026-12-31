# MR0C License Manager v2

Multi-product License Key management dashboard.

Built with **Next.js 15 + TypeScript + Supabase (PostgreSQL)**. Deployable to Vercel.

## Features

- Dynamic product catalog (not hardcoded Website/Extension)
- One key can entitle many products
- Duration input: days / hours / minutes / seconds or permanent
- License clock starts only on **first successful activation**
- Server-side device limit with race-safe registration
- Admin: create / lock / unlock / delete / renew / change device limit
- Product CRUD with delete protection when licenses exist
- Downloadable AI Integration Guide
- Dark modern SaaS dashboard, responsive

## Environment variables (unchanged)

```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
```

## Setup

### 1. Database migration

In Supabase **SQL Editor**, run:

```
supabase/migrations/001_multi_product_license.sql
```

This migration is additive:

- Does not drop existing `license_keys` rows
- Adds `products`, `license_key_products`, `license_devices`
- Adds duration / activation columns
- Migrates old `product` values (`both` / `website` / `extension`) into the new relation
- Creates / replaces `validate_license_device` RPC

### 2. Admin user

Authentication → Users → create user → set **app_metadata**:

```json
{"role":"admin"}
```

### 3. Local

```bash
cp .env.example .env.local
# fill the three variables
npm install
npm run dev
```

### 4. Vercel

Push to GitHub, import project, set the same three env vars, deploy.

## Validate API

```
POST /api/license/validate
```

```json
{
  "key": "MR0C-...",
  "product_id": "mr0c-extension",
  "device_id": "stable-device-id",
  "device_name": "My Device"
}
```

See `public/AI_LICENSE_INTEGRATION.txt` for full integration docs.

## Deploy notes after upgrade

1. Backup current source and (optional) export license table.
2. Overlay this project on your repo.
3. Run the migration SQL once on Supabase.
4. `npm install` if needed.
5. `npm run build` locally to verify.
6. Deploy to Vercel (env vars already configured).

Admin login mechanism is unchanged (`app_metadata.role === "admin"`).

## Shortlink Manager

Apply, in order, in the Supabase SQL Editor:

1. `supabase/migrations/003_license_shortlinks.sql` — adds one shortlink record per License Key.
2. `supabase/migrations/004_shortlink_public_pages.sql` — adds a random `public_id` (used by `/key/[publicId]`) and a `source` column (`manual` or `link4m`) to the same table. Additive only: existing rows are preserved and backfilled with a generated `public_id`.

The Admin sidebar's **Shortlink Manager** now has three things:

1. **Generate Shortlinks (Link4m)** — enter a quantity and click **Generate Shortlinks**. The dashboard fetches that many License Keys that don't have a shortlink yet (`GET /api/shortlinks/pending`), then, one key at a time, calls `POST /api/shortlinks/generate-one`, which:
   - mints a random `public_id` (not a sequential database id),
   - builds that key's destination page `{site}/key/{public_id}`,
   - calls the Link4m API **from the server only** (`LINK4M_API_TOKEN` never reaches the browser),
   - and on success — and only on success — saves the shortlink.
   If you ask for more than are actually available, the UI shows the real unlinked count and only generates that many. Each key is attempted once (no infinite retry); a key that fails is simply left unlinked and will be picked up again next time you generate. Progress, per-item success/failure, and the newly created links are all shown live in the UI.
2. **Import already-created short URLs** — unchanged manual/bulk import, one row per line (`LICENSE_KEY | URL`). Existing records are never overwritten.
3. **License / shortlink inventory table** — now also shows each key's destination page URL (`key_page_url`), its source (manual vs Link4m), and a button to open the shortlink directly, alongside the existing copy button.

### Public key display page — `/key/[publicId]`

Each shortlink (manual or Link4m) points at `https://<your-domain>/key/<publicId>`, a public page that shows only that one License Key — full key, a Copy button with a "KEY COPIED!" confirmation (with a non-Clipboard-API fallback), and a dark neon MR0C-themed card. It shows nothing else: no admin data, no device data, no other keys. `publicId` is a random 32-character token, unrelated to the row's database id, so it can't be guessed by incrementing a counter. If the key is revoked or expired, the page says so instead of pretending it's valid.

### Bulk delete (License Keys tab)

The License Keys table now has a checkbox per row, a "select all" checkbox in the header, and a **Delete Selected** button that appears once at least one row is checked. It calls a new `DELETE /api/keys/bulk` endpoint (admin-only, separate from the existing single-key `DELETE /api/keys?id=...`, which is untouched) with the list of ids, deletes them in one statement, confirms before deleting, and shows how many were actually removed.

### New environment variable

```
LINK4M_API_TOKEN=          # required for "Generate Shortlinks"
NEXT_PUBLIC_SITE_URL=      # optional; defaults to the request's own origin
```

Add `LINK4M_API_TOKEN` (and optionally `NEXT_PUBLIC_SITE_URL`) in Vercel → Project → Settings → Environment Variables, then redeploy. Nothing else changes about the existing three Supabase variables.

### Files changed / added for this update

- `supabase/migrations/004_shortlink_public_pages.sql` (new)
- `src/lib/publicId.ts`, `src/lib/link4m.ts`, `src/lib/siteUrl.ts` (new)
- `src/lib/supabase/server.ts` — added `createServiceClient()`
- `src/lib/admin.ts` — now reuses `createServiceClient()` (behavior unchanged)
- `src/app/api/keys/bulk/route.ts` (new — bulk delete)
- `src/app/api/shortlinks/pending/route.ts` (new)
- `src/app/api/shortlinks/generate-one/route.ts` (new)
- `src/app/api/shortlinks/route.ts` — GET now also returns `public_id`/`source`/`key_page_url`; manual import now also assigns a `public_id`
- `src/app/key/[publicId]/page.tsx`, `src/app/key/[publicId]/KeyDisplay.tsx` (new — public key page)
- `src/components/Dashboard.tsx` — bulk-select/delete UI on the Keys tab; Link4m generation UI + extended table on the Shortlinks tab
- `src/app/globals.css` — small addition: `.progress-track` / `.progress-fill`
- `.env.example` — added `LINK4M_API_TOKEN`, `NEXT_PUBLIC_SITE_URL`

**Not run in this environment:** `npm install`, `npm run build`, and `next lint` require network access to fetch packages, which wasn't available here. Please run them locally or in CI before deploying — the usual `npm install && npm run build` — to confirm there are no type errors in your exact dependency versions.

## Getkey Custom

Run `supabase/migrations/005_getkey_custom.sql` once in the same Supabase project used by both MR0C SV Key and the public `M_HUBgetkey` website.

After deployment, sign in to MR0C SV Key as an admin and open **Getkey Custom** in the sidebar. From there the owner can:

- Enable or disable the public GETKEY site.
- Choose **Link4M** mode (randomly return an existing `license_shortlinks` row whose `source = 'link4m'`).
- Choose **Key Free** mode (return only enabled keys explicitly placed in `getkey_free_pool`).
- Add an existing SV Key License Key to the public free pool, enable/disable it, or remove it from the pool. Removing it does not delete the underlying License Key.

The public `M_HUBgetkey` website is intentionally user-facing only. It has no owner dashboard or owner configuration API; it reads the shared settings and free-key allowlist from Supabase on the server. Keep `SUPABASE_SERVICE_ROLE_KEY` server-only in both deployments.
