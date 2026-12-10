// Generic, product-agnostic prompt template that an Admin can download and
// hand to an AI assistant (Claude, Grok, ChatGPT, Cursor, etc.) to integrate
// the MR0C License API into ANY product's existing source code.
//
// This file is intentionally static and contains no reference to any
// specific product. The Admin fills in PRODUCT NAME / PRODUCT ID themselves
// after downloading, and nothing here ever creates a Product or a License
// Key — it is pure text.

export const PRODUCT_INTEGRATION_PROMPT_FILENAME =
  "MR0C-PRODUCT-INTEGRATION-PROMPT.txt";

export const PRODUCT_INTEGRATION_PROMPT = `================================================================================
MR0C LICENSE MANAGER — PRODUCT INTEGRATION PROMPT (GENERIC TEMPLATE)
================================================================================

This is a ready-to-send prompt for an AI coding assistant (Claude, Grok,
ChatGPT, Cursor, etc.). Fill in Section A below, then send this ENTIRE file
together with your product's existing source code.

--------------------------------------------------------------------------------
A. PRODUCT INFORMATION — FILL IN BEFORE SENDING
--------------------------------------------------------------------------------

PRODUCT NAME: [NHẬP TÊN SẢN PHẨM]
PRODUCT ID:   [NHẬP PRODUCT_ID]

Do NOT invent or change these two values. They must match EXACTLY what is (or
will be) registered as a Product in MR0C License Manager (Section D).

--------------------------------------------------------------------------------
B. MR0C LICENSE API
--------------------------------------------------------------------------------

API URL:
  POST https://mrocmanager.vercel.app/api/license/validate

Request body (JSON):

{
  "key": "USER_LICENSE_KEY",
  "product_id": "[PRODUCT_ID]",
  "device_id": "STABLE_DEVICE_ID",
  "device_name": "DEVICE_NAME"
}

Field notes:
- key: the license key string the end user enters into your app.
- product_id: must be EXACTLY the PRODUCT ID filled in Section A. Never
  hardcode a different value, and never let it be edited by the end user.
- device_id: a stable, unique identifier for this device/installation. It
  must remain the same across app restarts and updates.
- device_name: optional human-readable label for the device (for the
  Admin's Device Manager view).

Response (success):
{
  "valid": true,
  "message": "License valid",
  "expires_at": "2027-01-15T10:30:00.000Z",
  "product_id": "[PRODUCT_ID]",
  "activated_at": "2026-12-10T08:00:00.000Z",
  "is_permanent": false,
  "device_limit": 2
}

Response (failure):
{
  "valid": false,
  "message": "Human-readable reason",
  "code": "expired" | "revoked" | "device_limit" | "product_not_entitled"
         | "product_not_found" | "product_disabled" | "not_found"
         | "missing_params" | "server_error"
}

Always check the boolean "valid" field. Treat any non-2xx HTTP status as a
failed validation as well.

--------------------------------------------------------------------------------
C. INSTRUCTIONS FOR THE AI ASSISTANT
--------------------------------------------------------------------------------

You are integrating a license-check system into an EXISTING application.
Follow these rules exactly:

1. Read and analyze the ENTIRE existing source code before making any change.
   Find the application's real startup/initialization point.
2. Integrate the License API described in Section B into the application.
3. Use EXACTLY the PRODUCT ID provided in Section A as the product_id sent
   to the API. Do not invent, rename, auto-generate, or hardcode a different
   product_id anywhere in the code.
4. Implement a STABLE device_id generator appropriate for this platform:
   - Browser / web app: UUID stored in localStorage or IndexedDB.
   - Browser extension: UUID stored in extension storage (not regenerated
     on every start).
   - Desktop app (Electron / Tauri / native): a machine-bound ID, or a UUID
     persisted in the app's user-data directory on first run.
   - Mobile app: a UUID persisted in secure/local storage.
   Never use a value that changes on every request, or a user-editable field
   alone, or a value that changes after an app update.
5. Build (or extend) a license input / activation UI appropriate to this
   application: an input field for the key, an "Activate" action, and a
   clear status/result display.
6. Call POST /api/license/validate with the fields from Section B and parse
   the JSON response.
7. If "valid" is false for any reason — including wrong product
   (product_not_entitled), expired, revoked, or device_limit exceeded — the
   application must be treated as NOT licensed for this product. Show the
   server's "message" when present, otherwise a mapped generic message per
   "code".
8. Do NOT allow access to protected/premium features: on any error, before
   the first successful validation, or after a failed validation. Never
   silently treat the license as valid.
9. Preserve every existing feature of the application exactly as it is today.
   Do not remove, rename, or break anything that already works.
10. NEVER place a Supabase Service Role Key, admin password, or any other
    server-side secret in client-side code. The license key itself is the
    only credential the client ever sends.
11. Return the COMPLETE content of every file you modify and every new file
    you create. No partial snippets, no "...", no omitted sections, no
    placeholders left for the user to fill in (other than the PRODUCT_ID
    constant, which must equal Section A).
12. List explicitly which files were modified and which files are new.
13. If the environment supports it, package the final result as a ZIP.

--------------------------------------------------------------------------------
D. REGISTERING THIS PRODUCT IN MR0C LICENSE MANAGER
--------------------------------------------------------------------------------

After finishing the integration, tell the user to also register the product
inside MR0C License Manager (Products page → "Thêm sản phẩm" / Create
Product), using the EXACT SAME values as Section A:

  Product Name: [NHẬP TÊN SẢN PHẨM]
  Product ID:   [NHẬP PRODUCT_ID]

These two values must match character-for-character:
- what was entered in Section A of this prompt,
- what is hardcoded as PRODUCT_ID in the integrated source code,
- what the Admin types into the Manager's "Thêm sản phẩm" form.

If the Product ID differs anywhere in this chain, license validation for
this product will fail even with an otherwise valid key, because the server
checks entitlement by exact product_id match.

This prompt does not create a Product or a License Key by itself — it is a
plain instruction document for a human or AI integrator.

================================================================================
END OF PROMPT
================================================================================
`;
