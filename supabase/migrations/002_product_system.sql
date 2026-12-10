-- =============================================================================
-- MR0C License Manager - Migration 002
-- Phase 2 (Core): Product metadata + Device revoke support.
--
-- SAFE / ADDITIVE ONLY:
--   - No DROP TABLE.
--   - No deletion of existing license_keys or license_devices rows.
--   - validate_license_device is replaced with the SAME signature
--     (text, text, text, text) so every existing caller keeps working.
--     The only behavior change: a device row that an Admin has revoked via
--     the new Device Manager can no longer validate, and revoked devices no
--     longer count against device_limit for NEW device registrations.
-- Run this in Supabase SQL Editor (or via supabase db push) AFTER 001.
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Product metadata (Section 1 / Section 3 of the master prompt)
-- ---------------------------------------------------------------------------
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS current_version text;

-- ---------------------------------------------------------------------------
-- 2. Device revoke support (Section 5 - Device Manager)
-- ---------------------------------------------------------------------------
ALTER TABLE public.license_devices
  ADD COLUMN IF NOT EXISTS revoked boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS revoked_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_license_devices_revoked
  ON public.license_devices (revoked);

-- ---------------------------------------------------------------------------
-- 3. validate_license_device: same signature, revoke-aware.
--    - If the device_id for this license already exists and is revoked,
--      reject with code 'device_revoked'. The License itself, and every
--      other device on it, is untouched.
--    - Device limit is counted against NON-revoked devices only, so a
--      revoked device frees its slot for a different device_id.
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

  -- Device handling (revoke-aware)
  SELECT * INTO v_existing_device
  FROM public.license_devices
  WHERE license_id = v_license.id AND device_id = p_device_id
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing_device.revoked THEN
      RETURN jsonb_build_object(
        'valid', false,
        'message', 'This device has been revoked by the administrator',
        'code', 'device_revoked'
      );
    END IF;

    UPDATE public.license_devices
    SET
      last_seen_at = v_now,
      device_name = COALESCE(NULLIF(trim(p_device_name), ''), device_name)
    WHERE id = v_existing_device.id;
  ELSE
    SELECT count(*) INTO v_device_count
    FROM public.license_devices
    WHERE license_id = v_license.id AND revoked = false;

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

COMMIT;
