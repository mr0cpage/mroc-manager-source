import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";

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
      error: "Thời hạn không hợp lệ.",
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

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;

  const { id } = await context.params;

  const { data: key, error } = await gate.admin!.db
    .from("license_keys")
    .select("*")
    .eq("id", id)
    .single();

  if (error || !key) {
    return NextResponse.json({ error: "Không tìm thấy key." }, { status: 404 });
  }

  const { data: links } = await gate.admin!.db
    .from("license_key_products")
    .select("product_id, products(id, product_id, name, is_active)")
    .eq("license_id", id);

  const { data: devices } = await gate.admin!.db
    .from("license_devices")
    .select("*")
    .eq("license_id", id)
    .order("first_seen_at", { ascending: true });

  const products = (links ?? [])
    .map((l) => {
      const p = (l as { products?: unknown }).products;
      if (!p || Array.isArray(p)) return null;
      return p as { id: string; product_id: string; name: string; is_active: boolean };
    })
    .filter(Boolean);

  return NextResponse.json({
    key: {
      ...key,
      products,
      product_ids: products.map((p) => p!.product_id),
      devices_used: devices?.length ?? 0,
      devices: devices ?? [],
    },
  });
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;

  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const updates: Record<string, unknown> = {};

  // Change device limit
  if (body.device_limit !== undefined) {
    const limit = Number(body.device_limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000) {
      return NextResponse.json(
        { error: "Giới hạn phải từ 1 đến 1000." },
        { status: 400 }
      );
    }
    updates.device_limit = limit;
  }

  // Renew / extend duration
  // action: "renew" with duration fields
  if (body.action === "renew" || body.days !== undefined || body.permanent !== undefined) {
    const duration = parseDuration(body);
    if (duration.error) {
      return NextResponse.json({ error: duration.error }, { status: 400 });
    }

    const { data: current, error: fetchErr } = await gate.admin!.db
      .from("license_keys")
      .select("*")
      .eq("id", id)
      .single();

    if (fetchErr || !current) {
      return NextResponse.json({ error: "Không tìm thấy key." }, { status: 404 });
    }

    const now = new Date();

    if (duration.is_permanent) {
      updates.is_permanent = true;
      updates.duration_seconds = null;
      updates.expires_at = null;
      // do not clear activated_at
    } else if (!current.activated_at) {
      // Not yet activated: update granted duration only
      updates.is_permanent = false;
      updates.duration_seconds = duration.duration_seconds;
      updates.expires_at = null;
    } else {
      // Already activated
      updates.is_permanent = false;
      const addSeconds = duration.duration_seconds!;
      const currentExpiry = current.expires_at
        ? new Date(current.expires_at)
        : now;

      // If expired, extend from now; else add to current expiry
      const base = currentExpiry > now ? currentExpiry : now;
      const newExpiry = new Date(base.getTime() + addSeconds * 1000);
      updates.expires_at = newExpiry.toISOString();

      // Keep duration_seconds as original grant + this extension for reference
      const prevDur = current.duration_seconds ?? 0;
      updates.duration_seconds = prevDur + addSeconds;
    }
  }

  // Update product entitlements
  if (Array.isArray(body.product_ids)) {
    const productIds: string[] = body.product_ids
      .map((p: unknown) => (typeof p === "string" ? p.trim().toLowerCase() : ""))
      .filter(Boolean);

    if (!productIds.length) {
      return NextResponse.json(
        { error: "Phải có ít nhất một sản phẩm." },
        { status: 400 }
      );
    }

    const { data: products, error: prodErr } = await gate.admin!.db
      .from("products")
      .select("product_id")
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

    await gate.admin!.db
      .from("license_key_products")
      .delete()
      .eq("license_id", id);

    const { error: linkErr } = await gate.admin!.db
      .from("license_key_products")
      .insert(productIds.map((product_id) => ({ license_id: id, product_id })));

    if (linkErr) {
      return NextResponse.json({ error: linkErr.message }, { status: 500 });
    }
  }

  if (!Object.keys(updates).length && !Array.isArray(body.product_ids)) {
    return NextResponse.json({ error: "Không có thay đổi." }, { status: 400 });
  }

  let data = null;
  if (Object.keys(updates).length) {
    const result = await gate.admin!.db
      .from("license_keys")
      .update(updates)
      .eq("id", id)
      .select("*")
      .single();

    if (result.error) {
      return NextResponse.json({ error: result.error.message }, { status: 500 });
    }
    data = result.data;
  } else {
    const result = await gate.admin!.db
      .from("license_keys")
      .select("*")
      .eq("id", id)
      .single();
    data = result.data;
  }

  return NextResponse.json({ key: data });
}
