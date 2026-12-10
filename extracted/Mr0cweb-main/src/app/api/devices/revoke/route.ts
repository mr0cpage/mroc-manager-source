import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";

// POST /api/devices/revoke  { id: license_devices.id }
// Revokes ONE device. The device row is kept (for audit/history) but marked
// revoked, so validate_license_device() will reject that exact device_id
// from now on. Does not touch the License itself or any other device.
export async function POST(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;

  const body = await request.json().catch(() => ({}));
  const id = typeof body.id === "string" ? body.id : "";

  if (!id) {
    return NextResponse.json({ error: "Thiếu ID thiết bị." }, { status: 400 });
  }

  const { data: existing, error: fetchErr } = await gate.admin!.db
    .from("license_devices")
    .select("id, revoked")
    .eq("id", id)
    .single();

  if (fetchErr || !existing) {
    return NextResponse.json(
      { error: "Không tìm thấy thiết bị." },
      { status: 404 }
    );
  }

  if (existing.revoked) {
    return NextResponse.json({ ok: true, already_revoked: true });
  }

  const { data, error } = await gate.admin!.db
    .from("license_devices")
    .update({ revoked: true, revoked_at: new Date().toISOString() })
    .eq("id", id)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, device: data });
}
