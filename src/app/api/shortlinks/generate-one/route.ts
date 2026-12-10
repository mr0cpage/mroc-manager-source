import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { makePublicId } from "@/lib/publicId";
import { shortenWithLink4m } from "@/lib/link4m";
import { resolveSiteOrigin } from "@/lib/siteUrl";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// POST /api/shortlinks/generate-one
// body: { license_id: string }
//
// Creates exactly one Link4m shortlink for one License Key that does not
// already have one:
//   1. Mint a random public_id (not the database id).
//   2. Build its destination page URL: {site}/key/{public_id}.
//   3. Call Link4m once (server-side, LINK4M_API_TOKEN never reaches the
//      client). No automatic retry — a failure here is reported to the
//      client as one failed item; the admin can re-run generation and this
//      key will be picked up again since no shortlink was ever saved for it.
//   4. Only on success, insert the shortlink row.
//
// Called once per key by the client (see the Shortlink Manager UI) instead
// of looping server-side, so the browser gets real per-item progress and no
// single request risks a serverless timeout on a large batch.
export async function POST(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;

  const body = await request.json().catch(() => ({}));
  const licenseId = typeof body.license_id === "string" ? body.license_id : "";
  if (!licenseId) {
    return NextResponse.json({ error: "Thiếu license_id." }, { status: 400 });
  }

  const db = gate.admin!.db;

  const { data: key, error: keyError } = await db
    .from("license_keys")
    .select("id,key")
    .eq("id", licenseId)
    .single();

  if (keyError || !key) {
    return NextResponse.json({ error: "Không tìm thấy License Key." }, { status: 404 });
  }

  const { data: existing } = await db
    .from("license_shortlinks")
    .select("short_url")
    .eq("license_id", licenseId)
    .maybeSingle();

  if (existing) {
    return NextResponse.json(
      { error: "Key này đã có Shortlink, bỏ qua.", key: key.key, short_url: existing.short_url },
      { status: 409 }
    );
  }

  const publicId = makePublicId();
  const destinationUrl = `${resolveSiteOrigin(request)}/key/${publicId}`;

  const result = await shortenWithLink4m(destinationUrl);
  if (!result.ok) {
    return NextResponse.json({ error: result.error, key: key.key }, { status: 502 });
  }

  const { data: inserted, error: insertError } = await db
    .from("license_shortlinks")
    .insert({
      license_id: licenseId,
      public_id: publicId,
      short_url: result.shortUrl,
      source: "link4m",
      created_by: gate.admin!.user.id,
    })
    .select("license_id, short_url, public_id, created_at")
    .single();

  if (insertError || !inserted) {
    // Covers the race where two admins generate for the same key at once —
    // the unique constraint on license_id rejects the second insert.
    return NextResponse.json(
      { error: insertError?.message ?? "Không thể lưu Shortlink.", key: key.key },
      { status: 500 }
    );
  }

  return NextResponse.json({
    key: key.key,
    short_url: inserted.short_url,
    public_id: inserted.public_id,
    key_page_url: destinationUrl,
    created_at: inserted.created_at,
  });
}
