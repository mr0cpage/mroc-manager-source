import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const { data, error } = await gate.admin!.db.from("getkey_free_pool")
    .select("license_key,enabled,created_at").order("created_at", { ascending: false }).limit(500);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ keys: data ?? [] });
}

export async function POST(request: Request) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const body = await request.json().catch(() => ({}));
  const licenseKey = typeof body.license_key === "string" ? body.license_key.trim() : "";
  if (!licenseKey || licenseKey.length > 200) {
    return NextResponse.json({ error: "License Key không hợp lệ." }, { status: 400 });
  }
  const db = gate.admin!.db;
  const { data: license, error: licenseError } = await db.from("license_keys")
    .select("key").eq("key", licenseKey).maybeSingle();
  if (licenseError) return NextResponse.json({ error: licenseError.message }, { status: 500 });
  if (!license) return NextResponse.json({ error: "License Key không tồn tại trong SV Key." }, { status: 404 });
  const { error } = await db.from("getkey_free_pool")
    .upsert({ license_key: licenseKey, enabled: true }, { onConflict: "license_key" });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, message: "Đã thêm Key vào danh sách Key Free công khai." });
}

export async function PATCH(request: Request) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const body = await request.json().catch(() => ({}));
  const licenseKey = typeof body.license_key === "string" ? body.license_key.trim() : "";
  if (!licenseKey || typeof body.enabled !== "boolean") {
    return NextResponse.json({ error: "Thiếu License Key hoặc trạng thái." }, { status: 400 });
  }
  const { error } = await gate.admin!.db.from("getkey_free_pool")
    .update({ enabled: body.enabled }).eq("license_key", licenseKey);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}

export async function DELETE(request: Request) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const body = await request.json().catch(() => ({}));
  const licenseKey = typeof body.license_key === "string" ? body.license_key.trim() : "";
  if (!licenseKey) return NextResponse.json({ error: "Thiếu License Key." }, { status: 400 });
  const { error } = await gate.admin!.db.from("getkey_free_pool").delete().eq("license_key", licenseKey);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
