import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";

// POST /api/devices/revoke-all  { license_id }
// Revokes every NON-revoked device currently registered on one License.
// Does not delete rows, does not touch the License itself, does not affect
// devices on any other License.
export async function POST(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;

  const body = await request.json().catch(() => ({}));
  const licenseId = typeof body.license_id === "string" ? body.license_id : "";

  if (!licenseId) {
    return NextResponse.json({ error: "Thiếu license_id." }, { status: 400 });
  }

  const { data: license, error: licErr } = await gate.admin!.db
    .from("license_keys")
    .select("id")
    .eq("id", licenseId)
    .single();

  if (licErr || !license) {
    return NextResponse.json(
      { error: "Không tìm thấy license." },
      { status: 404 }
    );
  }

  const { data, error } = await gate.admin!.db
    .from("license_devices")
    .update({ revoked: true, revoked_at: new Date().toISOString() })
    .eq("license_id", licenseId)
    .eq("revoked", false)
    .select("id");

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, revoked_count: data?.length ?? 0 });
}
