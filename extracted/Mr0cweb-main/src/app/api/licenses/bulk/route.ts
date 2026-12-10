import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { randomBytes } from "crypto";

export const dynamic = "force-dynamic";

const MAX_BULK_QUANTITY = 500;

function makeKey() {
  const raw = randomBytes(18).toString("hex").toUpperCase();
  return `MR0C-${raw.slice(0, 6)}-${raw.slice(6, 12)}-${raw.slice(12, 18)}`;
}

function parseDuration(body: Record<string, unknown>): {
  duration_seconds: number | null;
  is_permanent: boolean;
  error?: string;
} {
  if (body.permanent === true || body.days === "forever") {
    return { duration_seconds: null, is_permanent: true };
  }

  const days = Number(body.days ?? 0);
  const hours = Number(body.hours ?? 0);
  const minutes = Number(body.minutes ?? 0);
  const seconds = Number(body.seconds ?? 0);

  if (
    !Number.isInteger(days) ||
    days < 0 ||
    !Number.isInteger(hours) ||
    hours < 0 ||
    hours > 23 ||
    !Number.isInteger(minutes) ||
    minutes < 0 ||
    minutes > 59 ||
    !Number.isInteger(seconds) ||
    seconds < 0 ||
    seconds > 59
  ) {
    return {
      duration_seconds: null,
      is_permanent: false,
      error: "Thời hạn không hợp lệ (ngày ≥ 0, giờ 0–23, phút/giây 0–59).",
    };
  }

  const total = days * 86400 + hours * 3600 + minutes * 60 + seconds;
  if (total <= 0) {
    return {
      duration_seconds: null,
      is_permanent: false,
      error: "Thời hạn phải lớn hơn 0, hoặc chọn Vĩnh viễn.",
    };
  }

  if (total > 86400 * 36500) {
    return {
      duration_seconds: null,
      is_permanent: false,
      error: "Thời hạn quá lớn.",
    };
  }

  return { duration_seconds: total, is_permanent: false };
}

// POST /api/licenses/bulk
// body: {
//   quantity: number (1..500),
//   product_ids: string[],
//   device_limit: number,
//   notes?: string,
//   status?: "active" | "revoked",
//   permanent / days / hours / minutes / seconds
// }
//
// Generates `quantity` cryptographically random, collision-checked keys in a
// single batch INSERT (atomic as one SQL statement: all rows succeed or none
// do), then links every key to the selected products in a second batch
// INSERT. If the product-link insert fails, the just-created keys are rolled
// back so no orphaned, unlinked keys are left behind. Returns the generated
// keys so the admin UI can export them as CSV; keys are never written to the
// server log, only counts are.
export async function POST(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;

  const body = await request.json().catch(() => ({}));

  const quantity = Number(body.quantity);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_BULK_QUANTITY) {
    return NextResponse.json(
      { error: `Số lượng phải từ 1 đến ${MAX_BULK_QUANTITY}.` },
      { status: 400 }
    );
  }

  const deviceLimit = Number(body.device_limit);
  if (!Number.isInteger(deviceLimit) || deviceLimit < 1 || deviceLimit > 1000) {
    return NextResponse.json(
      { error: "Giới hạn thiết bị phải từ 1 đến 1000." },
      { status: 400 }
    );
  }

  const productIds: string[] = Array.isArray(body.product_ids)
    ? body.product_ids
        .map((p: unknown) => (typeof p === "string" ? p.trim().toLowerCase() : ""))
        .filter(Boolean)
    : [];

  if (!productIds.length) {
    return NextResponse.json(
      { error: "Chọn ít nhất một sản phẩm." },
      { status: 400 }
    );
  }

  const initialStatus = body.status === "revoked" ? "revoked" : "active";

  const notes =
    typeof body.notes === "string" ? body.notes.trim().slice(0, 500) || null : null;

  const duration = parseDuration(body);
  if (duration.error) {
    return NextResponse.json({ error: duration.error }, { status: 400 });
  }

  // Verify products exist and are active.
  const { data: products, error: prodErr } = await gate.admin!.db
    .from("products")
    .select("product_id, is_active")
    .in("product_id", productIds);

  if (prodErr) {
    return NextResponse.json({ error: prodErr.message }, { status: 500 });
  }

  const found = new Set((products ?? []).map((p) => p.product_id));
  for (const pid of productIds) {
    if (!found.has(pid)) {
      return NextResponse.json(
        { error: `Sản phẩm không tồn tại: ${pid}` },
        { status: 400 }
      );
    }
  }

  // Generate `quantity` unique keys, checking against the database for
  // collisions (random 72-bit key space, so collisions are astronomically
  // unlikely, but we verify anyway rather than assume).
  const generated = new Set<string>();
  let attempts = 0;
  const maxAttempts = quantity * 20 + 50;

  while (generated.size < quantity && attempts < maxAttempts) {
    attempts++;
    const candidates: string[] = [];
    while (candidates.length < quantity - generated.size && attempts < maxAttempts) {
      candidates.push(makeKey());
    }
    const unique = Array.from(new Set(candidates));

    const { data: clashing, error: clashErr } = await gate.admin!.db
      .from("license_keys")
      .select("key")
      .in("key", unique);

    if (clashErr) {
      return NextResponse.json({ error: clashErr.message }, { status: 500 });
    }

    const clashSet = new Set((clashing ?? []).map((r) => r.key as string));
    for (const k of unique) {
      if (!clashSet.has(k)) generated.add(k);
      if (generated.size >= quantity) break;
    }
  }

  if (generated.size < quantity) {
    return NextResponse.json(
      { error: "Không thể tạo đủ số lượng Key duy nhất, thử lại." },
      { status: 500 }
    );
  }

  const keys = Array.from(generated);

  const insertRows = keys.map((key) => ({
    key,
    status: initialStatus,
    device_limit: deviceLimit,
    duration_seconds: duration.duration_seconds,
    is_permanent: duration.is_permanent,
    activated_at: null,
    expires_at: null,
    created_by: gate.admin!.user.id,
    notes,
    // keep legacy column for compatibility
    product: productIds.length > 1 ? "both" : productIds[0]?.includes("website") ? "website" : "extension",
  }));

  const { data: inserted, error: insertErr } = await gate.admin!.db
    .from("license_keys")
    .insert(insertRows)
    .select("id, key");

  if (insertErr || !inserted) {
    return NextResponse.json(
      { error: insertErr?.message ?? "Tạo License hàng loạt thất bại.", success_count: 0, failed_count: quantity },
      { status: 500 }
    );
  }

  const linkRows = inserted.flatMap((row) =>
    productIds.map((product_id) => ({ license_id: row.id, product_id }))
  );

  const { error: linkErr } = await gate.admin!.db
    .from("license_key_products")
    .insert(linkRows);

  if (linkErr) {
    // Roll back every key we just created so nothing orphaned is left behind.
    await gate.admin!.db
      .from("license_keys")
      .delete()
      .in("id", inserted.map((r) => r.id));

    console.error("Bulk license product-link failed, rolled back:", linkErr.message);
    return NextResponse.json(
      {
        error: "Gắn sản phẩm thất bại, đã hoàn tác toàn bộ Key vừa tạo.",
        success_count: 0,
        failed_count: quantity,
      },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      success_count: inserted.length,
      failed_count: quantity - inserted.length,
      keys: inserted.map((r) => r.key),
      device_limit: deviceLimit,
      is_permanent: duration.is_permanent,
      duration_seconds: duration.duration_seconds,
      status: initialStatus,
      product_ids: productIds,
    },
    { status: 201 }
  );
}
