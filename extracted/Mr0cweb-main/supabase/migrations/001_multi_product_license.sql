-- =============================================================================
-- MR0C License Manager - Multi-product migration
-- Safe migration: does NOT drop existing tables or delete license data.
-- Run this in Supabase SQL Editor (or via supabase db push).
-- =============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Products table (dynamic product catalog)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id text NOT NULL UNIQUE,
  name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT products_product_id_format CHECK (
    product_id ~ '^[a-z0-9][a-z0-9\-_]{1,62}[a-z0-9]$'
  )
);

CREATE INDEX IF NOT EXISTS idx_products_is_active ON public.products (is_active);

-- ---------------------------------------------------------------------------
-- 2. Ensure license_keys exists (compatible with old schema)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.license_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  product text DEFAULT 'both',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  device_limit integer NOT NULL DEFAULT 1 CHECK (device_limit BETWEEN 1 AND 1000),
  expires_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Add new columns for activation-on-first-use model (safe ALTER)
ALTER TABLE public.license_keys
  ADD COLUMN IF NOT EXISTS duration_seconds bigint,
  ADD COLUMN IF NOT EXISTS is_permanent boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS activated_at timestamptz,
  ADD COLUMN IF NOT EXISTS notes text;

-- Backfill duration_seconds from existing expires_at when possible
-- (approximate remaining lifetime at migration time for already-active keys)
UPDATE public.license_keys
SET
  is_permanent = (expires_at IS NULL),
  duration_seconds = CASE
    WHEN expires_at IS NULL THEN NULL
    WHEN activated_at IS NOT NULL THEN GREATEST(0, EXTRACT(EPOCH FROM (expires_at - activated_at))::bigint)
    WHEN created_at IS NOT NULL AND expires_at > created_at
      THEN GREATEST(0, EXTRACT(EPOCH FROM (expires_at - created_at))::bigint)
    ELSE 2592000 -- default 30 days if unknown
  END
WHERE duration_seconds IS NULL AND is_permanent = false;

-- For keys that already have expires_at in the past/future but no activated_at,
-- treat created_at as activation so existing keys keep working.
UPDATE public.license_keys
SET activated_at = COALESCE(activated_at, created_at)
WHERE expires_at IS NOT NULL AND activated_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_license_keys_status ON public.license_keys (status);
CREATE INDEX IF NOT EXISTS idx_license_keys_key ON public.license_keys (key);
CREATE INDEX IF NOT EXISTS idx_license_keys_activated_at ON public.license_keys (activated_at);

-- ---------------------------------------------------------------------------
-- 3. Many-to-many: license <-> products
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.license_key_products (
  license_id uuid NOT NULL REFERENCES public.license_keys(id) ON DELETE CASCADE,
  product_id text NOT NULL REFERENCES public.products(product_id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (license_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_lkp_product_id ON public.license_key_products (product_id);

-- ---------------------------------------------------------------------------
-- 4. Device registrations
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.license_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  license_id uuid NOT NULL REFERENCES public.license_keys(id) ON DELETE CASCADE,
  device_id text NOT NULL,
  device_name text,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (license_id, device_id)
);

CREATE INDEX IF NOT EXISTS idx_license_devices_license ON public.license_devices (license_id);
CREATE INDEX IF NOT EXISTS idx_license_devices_device ON public.license_devices (device_id);

-- ---------------------------------------------------------------------------
-- 5. Seed default products (idempotent)
-- ---------------------------------------------------------------------------
INSERT INTO public.products (product_id, name, is_active)
VALUES
  ('mr0c-website', 'MR0C Website', true),
  ('mr0c-extension', 'MR0C Extension', true)
ON CONFLICT (product_id) DO NOTHING;

-- Migrate old product column into license_key_products
INSERT INTO public.license_key_products (license_id, product_id)
SELECT lk.id, 'mr0c-website'
FROM public.license_keys lk
WHERE COALESCE(lk.product, 'both') IN ('both', 'website')
ON CONFLICT DO NOTHING;

INSERT INTO public.license_key_products (license_id, product_id)
SELECT lk.id, 'mr0c-extension'
FROM public.license_keys lk
WHERE COALESCE(lk.product, 'both') IN ('both', 'extension')
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------------
-- 6. Row Level Security - no public access
-- ---------------------------------------------------------------------------
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.license_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.license_key_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.license_devices ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.products FROM anon, authenticated;
REVOKE ALL ON public.license_keys FROM anon, authenticated;
REVOKE ALL ON public.license_key_products FROM anon, authenticated;
REVOKE ALL ON public.license_devices FROM anon, authenticated;

-- Service role bypasses RLS; all admin + validate access goes through service role.

-- ---------------------------------------------------------------------------
-- 7. Atomic validate + activate + device register function
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_license_device(
  p_key text,
  p_product_id text,
  p_device_id text,
  p_device_name text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_license public.license_keys%ROWTYPE;
  v_product public.products%ROWTYPE;
  v_device_count integer;
  v_existing_device public.license_devices%ROWTYPE;
  v_now timestamptz := now();
  v_expires timestamptz;
  v_has_product boolean;
BEGIN
  -- Normalize inputs
  p_key := upper(trim(p_key));
  p_product_id := lower(trim(p_product_id));
  p_device_id := trim(p_device_id);

  IF p_key IS NULL OR p_key = '' OR length(p_key) > 100 THEN
    RETURN jsonb_build_object('valid', false, 'message', 'Missing or invalid license key', 'code', 'missing_params');
  END IF;

  IF p_product_id IS NULL OR p_product_id = '' OR length(p_product_id) > 64 THEN
    RETURN jsonb_build_object('valid', false, 'message', 'Missing or invalid product_id', 'code', 'missing_params');
  END IF;

  IF p_device_id IS NULL OR p_device_id = '' OR length(p_device_id) > 128 THEN
    RETURN jsonb_build_object('valid', false, 'message', 'Missing or invalid device_id', 'code', 'missing_params');
  END IF;

  -- Lock license row to prevent race on first activation / device limit
  SELECT * INTO v_license
  FROM public.license_keys
  WHERE key = p_key
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', false, 'message', 'License key not found', 'code', 'not_found');
  END IF;

  IF v_license.status <> 'active' THEN
    RETURN jsonb_build_object('valid', false, 'message', 'License is revoked or locked', 'code', 'revoked');
  END IF;

  -- Product must exist and be active
  SELECT * INTO v_product
  FROM public.products
  WHERE product_id = p_product_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', false, 'message', 'Product not found', 'code', 'product_not_found');
  END IF;

  IF NOT v_product.is_active THEN
    RETURN jsonb_build_object('valid', false, 'message', 'Product is disabled', 'code', 'product_disabled');
  END IF;

  -- Key must be entitled for this product
  SELECT EXISTS (
    SELECT 1 FROM public.license_key_products
    WHERE license_id = v_license.id AND product_id = p_product_id
  ) INTO v_has_product;

  IF NOT v_has_product THEN
    RETURN jsonb_build_object('valid', false, 'message', 'License is not valid for this product', 'code', 'product_not_entitled');
  END IF;

  -- First activation: start the clock
  IF v_license.activated_at IS NULL THEN
    IF v_license.is_permanent THEN
      UPDATE public.license_keys
      SET activated_at = v_now, expires_at = NULL
      WHERE id = v_license.id
      RETURNING * INTO v_license;
    ELSE
      IF v_license.duration_seconds IS NULL OR v_license.duration_seconds <= 0 THEN
        RETURN jsonb_build_object('valid', false, 'message', 'License has invalid duration', 'code', 'invalid_duration');
      END IF;
      UPDATE public.license_keys
      SET
        activated_at = v_now,
        expires_at = v_now + (v_license.duration_seconds || ' seconds')::interval
      WHERE id = v_license.id
      RETURNING * INTO v_license;
    END IF;
  END IF;

  -- Expiration check (after possible activation)
  IF NOT v_license.is_permanent AND v_license.expires_at IS NOT NULL AND v_license.expires_at <= v_now THEN
    RETURN jsonb_build_object(
      'valid', false,
      'message', 'License has expired',
      'code', 'expired',
      'expires_at', v_license.expires_at
    );
  END IF;

  -- Device handling
  SELECT * INTO v_existing_device
  FROM public.license_devices
  WHERE license_id = v_license.id AND device_id = p_device_id
  FOR UPDATE;

  IF FOUND THEN
    UPDATE public.license_devices
    SET
      last_seen_at = v_now,
      device_name = COALESCE(NULLIF(trim(p_device_name), ''), device_name)
    WHERE id = v_existing_device.id;
  ELSE
    SELECT count(*) INTO v_device_count
    FROM public.license_devices
    WHERE license_id = v_license.id;

    IF v_device_count >= v_license.device_limit THEN
      RETURN jsonb_build_object(
        'valid', false,
        'message', 'Device limit reached',
        'code', 'device_limit',
        'device_limit', v_license.device_limit,
        'devices_used', v_device_count
      );
    END IF;

    INSERT INTO public.license_devices (license_id, device_id, device_name, first_seen_at, last_seen_at)
    VALUES (
      v_license.id,
      p_device_id,
      NULLIF(trim(COALESCE(p_device_name, '')), ''),
      v_now,
      v_now
    );
  END IF;

  v_expires := CASE WHEN v_license.is_permanent THEN NULL ELSE v_license.expires_at END;

  RETURN jsonb_build_object(
    'valid', true,
    'message', 'License valid',
    'expires_at', v_expires,
    'product_id', p_product_id,
    'activated_at', v_license.activated_at,
    'is_permanent', v_license.is_permanent,
    'device_limit', v_license.device_limit
  );
END;
$$;

REVOKE ALL ON FUNCTION public.validate_license_device(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_license_device(text, text, text, text) TO service_role;

-- Keep old 3-arg signature working by wrapping (product defaults handled in app)
-- Drop previous 3-arg if exists and recreate as compatibility shim only if needed.
-- New validate route always passes product_id.

COMMIT;
