import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { makePublicId } from "@/lib/publicId";
import { shortenWithLink4m } from "@/lib/link4m";
import { resolveSiteOrigin } from "@/lib/siteUrl";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Reserve the unique license_id row BEFORE calling Link4m. The database's
// unique constraint makes this a cross-instance lock: concurrent requests
// cannot both reach the provider for the same key.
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

  const publicId = makePublicId();
  const destinationUrl = `${resolveSiteOrigin(request)}/key/${publicId}`;

  // This insert is the atomic claim. A concurrent request loses on the
  // existing UNIQUE(license_id) constraint and must not call Link4m.
  const { error: reserveError } = await db
    .from("license_shortlinks")
    .insert({
      license_id: licenseId,
      public_id: publicId,
      short_url: null,
      status: "pending",
      source: "link4m",
      created_by: gate.admin!.user.id,
    });

  if (reserveError) {
    const { data: existing } = await db
      .from("license_shortlinks")
      .select("short_url,status")
      .eq("license_id", licenseId)
      .maybeSingle();

    return NextResponse.json(
      {
        error: existing?.status === "ready"
          ? "Key này đã có Shortlink, không tạo lại."
          : "Key này đang được xử lý hoặc có lần tạo trước chưa được xác minh. Không tự động thử lại để tránh tạo link trùng.",
        key: key.key,
        short_url: existing?.short_url ?? null,
      },
      { status: 409 }
    );
  }

  const result = await shortenWithLink4m(destinationUrl);
  if (!result.ok) {
    // Keep the reservation. A timeout/network error can be ambiguous: the
    // provider may have created the URL even if our server did not receive
    // the response. Retaining the row prevents a dangerous duplicate retry.
    await db
      .from("license_shortlinks")
      .update({ status: "failed" })
      .eq("license_id", licenseId)
      .eq("public_id", publicId);

    return NextResponse.json({
      error: result.error,
      key: key.key,
      needs_manual_reconciliation: true,
    }, { status: 502 });
  }

  // If this DB update fails after Link4m succeeded, the pending reservation
  // remains and blocks retries. This is intentional: never call Link4m again
  // automatically for a provider-created URL that may already exist.
  const { data: updated, error: updateError } = await db
    .from("license_shortlinks")
    .update({ short_url: result.shortUrl, status: "ready" })
    .eq("license_id", licenseId)
    .eq("public_id", publicId)
    .select("license_id,short_url,public_id,created_at")
    .single();

  if (updateError || !updated) {
    return NextResponse.json({
      error: "Link4m đã tạo URL nhưng không thể cập nhật database. Reservation được giữ để tránh tạo link trùng; cần đối soát thủ công.",
      key: key.key,
      needs_manual_reconciliation: true,
    }, { status: 500 });
  }

  return NextResponse.json({
    key: key.key,
    short_url: updated.short_url,
    public_id: updated.public_id,
    key_page_url: destinationUrl,
    created_at: updated.created_at,
  });
}
