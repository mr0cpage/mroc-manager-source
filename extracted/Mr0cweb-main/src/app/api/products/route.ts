import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;

  const q = request.nextUrl.searchParams.get("q")?.trim().toLowerCase();
  const statusFilter = request.nextUrl.searchParams.get("status"); // "active" | "disabled" | null

  const { data, error } = await gate.admin!.db
    .from("products")
    .select("*")
    .order("created_at", { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  let products = data ?? [];

  if (q) {
    products = products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.product_id.toLowerCase().includes(q)
    );
  }

  if (statusFilter === "active") {
    products = products.filter((p) => p.is_active);
  } else if (statusFilter === "disabled") {
    products = products.filter((p) => !p.is_active);
  }

  // Attach related counts (license entitlements, registered devices).
  const productIds = products.map((p) => p.product_id);
  let licenseCountMap = new Map<string, Set<string>>();
  let deviceCountMap = new Map<string, number>();

  if (productIds.length) {
    const { data: links } = await gate.admin!.db
      .from("license_key_products")
      .select("product_id, license_id")
      .in("product_id", productIds);

    for (const l of links ?? []) {
      const pid = l.product_id as string;
      if (!licenseCountMap.has(pid)) licenseCountMap.set(pid, new Set());
      licenseCountMap.get(pid)!.add(l.license_id as string);
    }

    const licenseIds = Array.from(
      new Set((links ?? []).map((l) => l.license_id as string))
    );

    if (licenseIds.length) {
      const { data: devices } = await gate.admin!.db
        .from("license_devices")
        .select("license_id")
        .in("license_id", licenseIds)
        .eq("revoked", false);

      // Map license_id -> device count, then fold into product_id via links.
      const deviceByLicense = new Map<string, number>();
      for (const d of devices ?? []) {
        const lid = d.license_id as string;
        deviceByLicense.set(lid, (deviceByLicense.get(lid) ?? 0) + 1);
      }
      for (const l of links ?? []) {
        const pid = l.product_id as string;
        const lid = l.license_id as string;
        const count = deviceByLicense.get(lid) ?? 0;
        deviceCountMap.set(pid, (deviceCountMap.get(pid) ?? 0) + count);
      }
    }
  }

  const enriched = products.map((p) => ({
    ...p,
    license_count: licenseCountMap.get(p.product_id)?.size ?? 0,
    device_count: deviceCountMap.get(p.product_id) ?? 0,
  }));

  return NextResponse.json({ products: enriched });
}

export async function POST(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;

  const body = await request.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim() : "";
  let productId =
    typeof body.product_id === "string"
      ? body.product_id.trim().toLowerCase()
      : "";
  const description =
    typeof body.description === "string" ? body.description.trim().slice(0, 2000) || null : null;
  const currentVersion =
    typeof body.current_version === "string"
      ? body.current_version.trim().slice(0, 40) || null
      : null;

  if (!name || name.length > 120) {
    return NextResponse.json(
      { error: "Tên sản phẩm không hợp lệ (1–120 ký tự)." },
      { status: 400 }
    );
  }

  if (!productId) {
    productId = name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64);
  }

  if (!/^[a-z0-9][a-z0-9\-_]{1,62}[a-z0-9]$/.test(productId)) {
    return NextResponse.json(
      {
        error:
          "product_id phải 3–64 ký tự, chỉ gồm a-z, 0-9, -, _, bắt đầu và kết thúc bằng chữ/số.",
      },
      { status: 400 }
    );
  }

  const { data, error } = await gate.admin!.db
    .from("products")
    .insert({
      name,
      product_id: productId,
      description,
      current_version: currentVersion,
      is_active: body.is_active !== false,
    })
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "product_id đã tồn tại." },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ product: data }, { status: 201 });
}
