import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { makePublicId } from "@/lib/publicId";
import { shortenWithLink4m } from "@/lib/link4m";
import { resolveSiteOrigin } from "@/lib/siteUrl";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// A durable job row is created BEFORE contacting Link4m. The unique
// license_id constraint prevents concurrent requests from making two
// provider calls for the same key. Any ambiguous outcome stays blocked;
// never automatically retry a request that may already have reached Link4m.
export async function POST(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;

  const body = await request.json().catch(() => ({}));
  const licenseId = typeof body.license_id === "string" ? body.license_id : "";
  if (!licenseId) return NextResponse.json({ error: "Thiếu license_id." }, { status: 400 });

  const db = gate.admin!.db;
  const { data: key, error: keyError } = await db
    .from("license_keys").select("id,key").eq("id", licenseId).maybeSingle();
  if (keyError || !key) return NextResponse.json({ error: "Không tìm thấy License Key." }, { status: 404 });

  const { data: existing } = await db
    .from("license_shortlinks").select("short_url").eq("license_id", licenseId).maybeSingle();
  if (existing) {
    return NextResponse.json({ error: "Key này đã có Shortlink, bỏ qua.", key: key.key, short_url: existing.short_url }, { status: 409 });
  }

  const publicId = makePublicId();
  const { error: claimError } = await db.from("license_shortlink_jobs").insert({
    license_id: licenseId,
    public_id: publicId,
    status: "processing",
    created_by: gate.admin!.user.id,
  });

  if (claimError) {
    const { data: job } = await db.from("license_shortlink_jobs")
      .select("status,short_url").eq("license_id", licenseId).maybeSingle();
    return NextResponse.json({
      error: job?.status === "needs_reconcile"
        ? "Yêu cầu trước đã tạo URL nhưng chưa lưu được Shortlink. Key đang bị khóa để tránh tạo trùng; cần xử lý thủ công."
        : "Key này đã có yêu cầu tạo Shortlink hoặc đang được xử lý. Không gửi yêu cầu Link4m lần thứ hai.",
      key: key.key,
      job_status: job?.status ?? "processing",
      short_url: job?.short_url ?? null,
    }, { status: 409 });
  }

  const destinationUrl = `${resolveSiteOrigin(request)}/key/${publicId}`;
  const result = await shortenWithLink4m(destinationUrl);

  if (!result.ok) {
    // Even a timeout/network failure is ambiguous: Link4m may have created
    // the URL before the response was lost. Fail closed; no automatic retry.
    await db.from("license_shortlink_jobs")
      .update({ status: "uncertain", last_error: result.error })
      .eq("license_id", licenseId);
    return NextResponse.json({
      error: result.error + " Yêu cầu được khóa để tránh tạo link trùng; hãy kiểm tra Link4m trước khi xử lý tiếp.",
      key: key.key,
      job_status: "uncertain",
    }, { status: 502 });
  }

  // Persist the provider URL in the job first. If the following insert fails,
  // the exact URL is retained for reconciliation and will not be regenerated.
  const { error: saveJobError } = await db.from("license_shortlink_jobs")
    .update({ status: "needs_reconcile", short_url: result.shortUrl })
    .eq("license_id", licenseId);
  if (saveJobError) {
    return NextResponse.json({
      error: "Link4m đã tạo URL nhưng không lưu được trạng thái. Job vẫn bị khóa để tránh tạo link thứ hai.",
      key: key.key,
      job_status: "processing",
    }, { status: 500 });
  }

  const { data: inserted, error: insertError } = await db.from("license_shortlinks")
    .insert({
      license_id: licenseId,
      public_id: publicId,
      short_url: result.shortUrl,
      source: "link4m",
      created_by: gate.admin!.user.id,
    })
    .select("license_id,short_url,public_id,created_at")
    .single();

  if (insertError || !inserted) {
    return NextResponse.json({
      error: "Link4m đã tạo URL nhưng database chưa lưu được Shortlink. URL đã được giữ trong job để khôi phục, không gọi Link4m lại.",
      key: key.key,
      short_url: result.shortUrl,
      job_status: "needs_reconcile",
    }, { status: 500 });
  }

  await db.from("license_shortlink_jobs")
    .update({ status: "completed", last_error: null })
    .eq("license_id", licenseId);

  return NextResponse.json({
    key: key.key,
    short_url: inserted.short_url,
    public_id: inserted.public_id,
    key_page_url: destinationUrl,
    created_at: inserted.created_at,
  });
}
